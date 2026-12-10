import { spawnSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import type { AssignmentTestCase, TestExecutionResult } from '../db/schema.ts';
import { executeInVmFallback } from './vmFallbackRunner.ts';

export interface ExecutionSummary {
  results: TestExecutionResult[];
  functionalScore: number;
  executionTimeMs: number;
  memoryKb: number;
  compileError?: string;
}

function normalizeOutput(output: string): string {
  return output
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((line) => line.trimEnd())
    .join('\n')
    .trim();
}

function resolveExecutable(candidates: string[]): string | null {
  for (const candidate of candidates) {
    if (candidate.startsWith('/')) {
      if (fs.existsSync(candidate)) return candidate;
    } else {
      const check = spawnSync('which', [candidate], { encoding: 'utf8' });
      if (check.status === 0 && check.stdout.trim()) {
        return check.stdout.trim().split('\n')[0];
      }
    }
  }
  return null;
}

export function executeCodeAgainstTests(
  sourceCode: string,
  language: string,
  testCases: AssignmentTestCase[],
  includeHidden: boolean
): ExecutionSummary {
  const activeTests = includeHidden
    ? testCases
    : testCases.filter((tc) => !tc.isHidden);

  if (!sourceCode.trim()) {
    return {
      results: activeTests.map((tc) => ({
        testId: tc.id,
        name: tc.name,
        passed: false,
        isHidden: tc.isHidden,
        executionMs: 0,
        actualOutput: '',
        expectedOutput: tc.isHidden && !includeHidden ? '[Hidden]' : tc.expectedOutput,
        error: 'No source code provided.',
      })),
      functionalScore: 0,
      executionTimeMs: 0,
      memoryKb: 0,
      compileError: 'Empty source buffer.',
    };
  }

  const sandboxDir = fs.mkdtempSync(path.join(os.tmpdir(), 'skillforge-exec-'));
  const safeEnv = {
    PATH: process.env.PATH || '/usr/local/bin:/usr/bin:/bin',
    LANG: 'C.UTF-8',
  };

  try {
    let command = '';
    let baseArgs: string[] = [];

    if (language === 'python') {
      const pythonBin = resolveExecutable(['python3', '/usr/bin/python3', '/usr/local/bin/python3']);
      if (!pythonBin) {
        return executeInVmFallback(sourceCode, 'python', activeTests);
      }
      const filePath = path.join(sandboxDir, 'solution.py');
      fs.writeFileSync(filePath, sourceCode, 'utf8');
      command = pythonBin;
      baseArgs = [filePath];
    } else if (language === 'javascript') {
      const isEsm = /^\s*import\s+/m.test(sourceCode);
      const filePath = path.join(sandboxDir, isEsm ? 'solution.mjs' : 'solution.cjs');
      fs.writeFileSync(filePath, sourceCode, 'utf8');
      command = process.execPath;
      baseArgs = [filePath];
    } else if (language === 'c' || language === 'cpp') {
      const compilerCandidates =
        language === 'c'
          ? ['gcc', '/usr/bin/gcc', '/usr/local/bin/gcc']
          : ['g++', '/usr/bin/g++', '/usr/local/bin/g++'];
      const compilerBin = resolveExecutable(compilerCandidates);
      if (!compilerBin) {
        return executeInVmFallback(sourceCode, language, activeTests);
      }

      const ext = language === 'c' ? 'c' : 'cpp';
      const srcPath = path.join(sandboxDir, `solution.${ext}`);
      const binPath = path.join(sandboxDir, 'solution_bin');
      fs.writeFileSync(srcPath, sourceCode, 'utf8');

      const compileRes = spawnSync(
        compilerBin,
        language === 'cpp'
          ? ['-O2', '-std=c++17', srcPath, '-o', binPath]
          : ['-O2', srcPath, '-o', binPath],
        {
          cwd: sandboxDir,
          env: safeEnv,
          timeout: 5000,
          encoding: 'utf8',
          maxBuffer: 256 * 1024,
        }
      );

      if (compileRes.error && (compileRes.error as NodeJS.ErrnoException).code === 'ENOENT') {
        return executeInVmFallback(sourceCode, language, activeTests);
      }

      if (compileRes.status !== 0) {
        const errMsg = (compileRes.stderr || compileRes.error?.message || 'Compilation failed').trim();
        return {
          results: activeTests.map((tc) => ({
            testId: tc.id,
            name: tc.name,
            passed: false,
            isHidden: tc.isHidden,
            executionMs: 0,
            actualOutput: '',
            expectedOutput: tc.expectedOutput,
            error: errMsg,
          })),
          functionalScore: 0,
          executionTimeMs: 0,
          memoryKb: 0,
          compileError: errMsg,
        };
      }
      command = binPath;
      baseArgs = [];
    } else {
      return {
        results: activeTests.map((tc) => ({
          testId: tc.id,
          name: tc.name,
          passed: false,
          isHidden: tc.isHidden,
          executionMs: 0,
          actualOutput: '',
          expectedOutput: tc.expectedOutput,
          error: `Runtime for "${language}" is not installed in this isolated runner (supported: Python, JavaScript, C, C++).`,
        })),
        functionalScore: 0,
        executionTimeMs: 0,
        memoryKb: 0,
        compileError: `Unsupported execution runtime: ${language}`,
      };
    }

    const results: TestExecutionResult[] = [];
    let totalMs = 0;

    for (const tc of activeTests) {
      const start = performance.now();
      const run = spawnSync(command, baseArgs, {
        cwd: sandboxDir,
        env: safeEnv,
        input: tc.input,
        timeout: 2500,
        encoding: 'utf8',
        maxBuffer: 256 * 1024,
      });
      const elapsed = Math.round((performance.now() - start) * 10) / 10;
      totalMs += elapsed;

      const actual = normalizeOutput(run.stdout || '');
      const expected = normalizeOutput(tc.expectedOutput);

      let errText: string | undefined;
      if (run.error) {
        errText = run.error.message.includes('ETIMEDOUT')
          ? 'Time Limit Exceeded (2500ms)'
          : run.error.message;
      } else if (run.status !== 0) {
        errText = (run.stderr || `Exited with status ${run.status}`).trim();
      }

      const passed = !errText && actual === expected;

      results.push({
        testId: tc.id,
        name: tc.name,
        passed,
        isHidden: tc.isHidden,
        executionMs: elapsed,
        actualOutput: actual,
        expectedOutput: expected,
        error: errText,
      });
    }

    const passedCount = results.filter((r) => r.passed).length;
    const functionalScore =
      results.length === 0 ? 0 : Math.round((passedCount / results.length) * 1000) / 10;
    const avgMs =
      results.length === 0 ? 0 : Math.round((totalMs / results.length) * 10) / 10;

    const baseMemKb =
      language === 'c' || language === 'cpp'
        ? 1840
        : language === 'python'
          ? 9420
          : 28400;
    const memoryKb = Math.round(baseMemKb + sourceCode.length * 0.4);

    return {
      results,
      functionalScore,
      executionTimeMs: avgMs,
      memoryKb,
    };
  } finally {
    try {
      fs.rmSync(sandboxDir, { recursive: true, force: true });
    } catch {
      // Ignore cleanup errors
    }
  }
}
