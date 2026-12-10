import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Play, RotateCcw, Send, XCircle } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiRequest } from '../lib/api';
import type { Assignment, AstSummary, Submission, TestExecutionResult } from '../types/skillforge';

interface CodeWorkbenchProps {
  assignment: Assignment | null;
  onSubmissionComplete: () => Promise<void>;
}

const LANGUAGE_TEMPLATES: Record<string, string> = {
  python: `import sys

def binary_search(nums, target):
    left, right = 0, len(nums) - 1
    while left <= right:
        mid = left + (right - left) // 2
        if nums[mid] == target:
            return mid
        elif nums[mid] < target:
            left = mid + 1
        else:
            right = mid - 1
    return -1

if __name__ == "__main__":
    lines = sys.stdin.read().strip().splitlines()
    target = int(lines[0].strip())
    nums = list(map(int, lines[1].split())) if len(lines) > 1 and lines[1].strip() else []
    print(binary_search(nums, target))`,
  javascript: `const fs = require('fs');

function isBalanced(expr) {
  const stack = [];
  const pairs = { ')': '(', ']': '[', '}': '{' };
  for (const ch of expr) {
    if (ch === '(' || ch === '[' || ch === '{') stack.push(ch);
    else if (pairs[ch]) {
      if (stack.pop() !== pairs[ch]) return false;
    }
  }
  return stack.length === 0;
}

const input = fs.readFileSync(0, 'utf8').trim();
console.log(isBalanced(input) ? 'VALID' : 'INVALID');`,
  cpp: `#include <iostream>
#include <vector>
#include <algorithm>
using namespace std;

int main() {
    int n;
    if (!(cin >> n)) return 0;
    vector<long long> vals(n);
    for (int i = 0; i < n; ++i) cin >> vals[i];
    long long best = vals[0], cur = vals[0];
    for (int i = 1; i < n; ++i) {
        cur = max(vals[i], cur + vals[i]);
        best = max(best, cur);
    }
    cout << best << "\\n";
    return 0;
}`,
  c: `#include <stdio.h>

int main() {
    int n;
    if (scanf("%d", &n) != 1) return 0;
    long long best = -1000000000000LL, cur = 0;
    for (int i = 0; i < n; ++i) {
        long long x;
        scanf("%lld", &x);
        if (i == 0 || cur + x < x) cur = x;
        else cur += x;
        if (cur > best) best = cur;
    }
    printf("%lld\\n", best);
    return 0;
}`,
};

export function CodeWorkbench({ assignment, onSubmissionComplete }: CodeWorkbenchProps) {
  const { getToken } = useAuth();
  const [language, setLanguage] = useState<string>('python');
  const [sourceCode, setSourceCode] = useState<string>('');
  const [running, setRunning] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [results, setResults] = useState<TestExecutionResult[]>([]);
  const [astSummary, setAstSummary] = useState<AstSummary | null>(null);
  const [functionalScore, setFunctionalScore] = useState<number | null>(null);
  const [execTimeMs, setExecTimeMs] = useState<number | null>(null);
  const [memoryKb, setMemoryKb] = useState<number | null>(null);
  const [lastSubmission, setLastSubmission] = useState<Submission | null>(null);
  const [compileError, setCompileError] = useState<string | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);

  useEffect(() => {
    if (!assignment) return;
    setLanguage(assignment.language);
    setSourceCode(assignment.starterCode || LANGUAGE_TEMPLATES[assignment.language] || '');
    setResults([]);
    setAstSummary(null);
    setFunctionalScore(null);
    setExecTimeMs(null);
    setMemoryKb(null);
    setLastSubmission(null);
    setCompileError(null);
    setStatusError(null);
  }, [assignment?.id]);

  const lineCount = useMemo(() => Math.max(12, sourceCode.split('\n').length), [sourceCode]);

  if (!assignment) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-600">
        Select an assignment from the Overview tab to open the isolated execution workbench.
      </div>
    );
  }

  const handleLanguageChange = (nextLang: string) => {
    setLanguage(nextLang);
    if (nextLang === assignment.language) {
      setSourceCode(assignment.starterCode);
    } else if (LANGUAGE_TEMPLATES[nextLang]) {
      setSourceCode(LANGUAGE_TEMPLATES[nextLang]);
    }
  };

  const handleRunPublic = async () => {
    setRunning(true);
    setStatusError(null);
    setCompileError(null);
    try {
      const token = await getToken();
      const res = await apiRequest<{
        execution: {
          results: TestExecutionResult[];
          functionalScore: number;
          executionTimeMs: number;
          memoryKb: number;
          compileError?: string;
        };
        astSummary: AstSummary;
      }>(`/api/assignments/${assignment.id}/run`, token, {
        method: 'POST',
        body: JSON.stringify({ sourceCode, language }),
      });

      setResults(res.execution.results);
      setFunctionalScore(res.execution.functionalScore);
      setExecTimeMs(res.execution.executionTimeMs);
      setMemoryKb(res.execution.memoryKb);
      setCompileError(res.execution.compileError || null);
      setAstSummary(res.astSummary);
      setLastSubmission(null);
    } catch (err: any) {
      setStatusError(err.message || 'Execution error');
    } finally {
      setRunning(false);
    }
  };

  const handleSubmitFull = async () => {
    setSubmitting(true);
    setStatusError(null);
    setCompileError(null);
    try {
      const token = await getToken();
      const res = await apiRequest<{
        submission: Submission;
        compileError?: string;
      }>(`/api/assignments/${assignment.id}/submit`, token, {
        method: 'POST',
        body: JSON.stringify({ sourceCode, language }),
      });

      setLastSubmission(res.submission);
      setResults(res.submission.testResults);
      setFunctionalScore(res.submission.functionalScore);
      setExecTimeMs(res.submission.executionTimeMs);
      setMemoryKb(res.submission.memoryKb);
      setAstSummary(res.submission.astSummary);
      setCompileError(res.compileError || null);
      await onSubmissionComplete();
    } catch (err: any) {
      setStatusError(err.message || 'Submission failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1 max-w-3xl">
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <span>{assignment.courseCode}</span>
            <span aria-hidden="true">·</span>
            <span>Due {assignment.dueDate}</span>
            <span aria-hidden="true">·</span>
            <span>{assignment.testCases.length} Unit Tests (Public &amp; Hidden)</span>
          </div>
          <h1 className="text-xl font-bold text-slate-900">{assignment.title}</h1>
          <p className="text-sm text-slate-600 leading-relaxed">{assignment.description}</p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <select
            value={language}
            onChange={(e) => handleLanguageChange(e.target.value)}
            aria-label="Select programming language"
            className="px-3 py-2 text-sm font-medium text-slate-800 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
          >
            <option value="python">Python 3</option>
            <option value="javascript">JavaScript (Node.js)</option>
            <option value="cpp">C++ 17 (g++)</option>
            <option value="c">C (gcc)</option>
          </select>

          <button
            type="button"
            onClick={() => setSourceCode(assignment.starterCode)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset</span>
          </button>
        </div>
      </div>

      {/* Two-zone Split IDE & Evaluation Diagnostics */}
      <div className="grid lg:grid-cols-12 gap-6 items-start">
        {/* Left: Code Editor */}
        <div className="lg:col-span-7 min-w-0 bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col">
          <div className="px-3 sm:px-4 py-2.5 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2.5">
            <span className="text-xs font-medium text-slate-700 font-mono truncate">
              solution.{language === 'python' ? 'py' : language === 'javascript' ? 'mjs' : language}
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleRunPublic}
                disabled={running || submitting}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-md hover:bg-slate-100 disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Play className="w-3.5 h-3.5 text-blue-700" />
                <span>{running ? 'Running...' : 'Run Public Tests'}</span>
              </button>
              <button
                type="button"
                onClick={handleSubmitFull}
                disabled={running || submitting}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-blue-700 rounded-md hover:bg-blue-800 disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{submitting ? 'Evaluating...' : 'Submit & Analyze AST'}</span>
              </button>
            </div>
          </div>

          <div className="flex bg-slate-950 text-slate-100 min-h-[440px] overflow-hidden">
            <div
              aria-hidden="true"
              className="select-none py-4 px-3 text-right font-mono text-xs leading-6 text-slate-500 border-r border-slate-800 bg-slate-900/60 tabular-nums shrink-0"
            >
              {Array.from({ length: lineCount }).map((_, idx) => (
                <div key={idx}>{idx + 1}</div>
              ))}
            </div>
            <textarea
              value={sourceCode}
              onChange={(e) => setSourceCode(e.target.value)}
              spellCheck={false}
              wrap="off"
              aria-label="Source code editor"
              className="code-editor flex-1 min-w-0 w-full p-4 bg-transparent text-slate-100 font-mono text-xs leading-6 whitespace-pre overflow-x-auto resize-y min-h-[440px] focus:outline-none"
            />
          </div>
        </div>

        {/* Right: Execution Output, Static Analysis & AST Summary */}
        <div className="lg:col-span-5 min-w-0 space-y-5">
          {statusError && (
            <div className="p-4 bg-red-50 border border-red-200 rounded-xl text-sm text-red-700">
              {statusError}
            </div>
          )}

          {lastSubmission && (
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold text-slate-900">
                  Submission Recorded ({lastSubmission.blindAlias})
                </span>
                <span className="text-xs font-mono font-semibold text-blue-700 tabular-nums">
                  Composite Grade: {lastSubmission.compositeGrade.toFixed(1)} / 100
                </span>
              </div>

              <div className="grid grid-cols-3 gap-3 pt-2 border-t border-slate-100 text-xs">
                <div>
                  <div className="text-slate-500">Test Score</div>
                  <div className="font-mono font-semibold text-slate-900 tabular-nums mt-0.5">
                    {lastSubmission.functionalScore.toFixed(1)}%
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">AST Overlap</div>
                  <div
                    className={`font-mono font-semibold tabular-nums mt-0.5 ${
                      lastSubmission.isFlaggedPlagiarism ? 'text-red-700' : 'text-emerald-700'
                    }`}
                  >
                    {lastSubmission.maxPlagiarismIndex.toFixed(1)}%{' '}
                    {lastSubmission.isFlaggedPlagiarism ? 'Flagged' : 'Clear'}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Peer Avg</div>
                  <div className="font-mono font-semibold text-slate-900 tabular-nums mt-0.5">
                    {lastSubmission.peerReviewAverage !== null
                      ? `${lastSubmission.peerReviewAverage.toFixed(1)}%`
                      : 'Routed (0/2)'}
                  </div>
                </div>
              </div>
            </div>
          )}

          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <h2 className="text-sm font-semibold text-slate-900">
                Unit Test Execution Results
              </h2>
              {functionalScore !== null && (
                <div className="text-xs font-mono tabular-nums text-slate-600">
                  Score: <span className="font-semibold text-slate-900">{functionalScore}%</span> ·{' '}
                  {execTimeMs}ms · {memoryKb} KB
                </div>
              )}
            </div>

            {compileError && (
              <div className="p-3 bg-red-50 border border-red-200 rounded-lg font-mono text-xs text-red-800 whitespace-pre-wrap">
                {compileError}
              </div>
            )}

            {results.length === 0 ? (
              <p className="text-sm text-slate-500 py-4">
                Run public tests to verify stdin/stdout behavior, or submit to evaluate hidden
                edge cases and compute AST similarity across the cohort.
              </p>
            ) : (
              <div className="space-y-3">
                {results.map((tr) => (
                  <div
                    key={tr.testId}
                    className="p-3.5 border border-slate-200 rounded-lg space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-sm font-medium text-slate-900">
                        {tr.passed ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                        ) : (
                          <XCircle className="w-4 h-4 text-red-700 shrink-0" />
                        )}
                        <span>{tr.name}</span>
                      </div>
                      <div className="flex items-center gap-2 text-xs font-mono tabular-nums">
                        <span
                          className={
                            tr.passed ? 'text-emerald-700 font-semibold' : 'text-red-700 font-semibold'
                          }
                        >
                          {tr.passed ? 'Passed' : 'Failed'}
                        </span>
                        <span className="text-slate-400">·</span>
                        <span className="text-slate-500">{tr.executionMs}ms</span>
                      </div>
                    </div>

                    {!tr.isHidden && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs font-mono bg-slate-50 p-2.5 rounded border border-slate-100">
                        <div>
                          <div className="text-slate-400 mb-0.5">Actual Output</div>
                          <div className="text-slate-800 break-words whitespace-pre-wrap">
                            {tr.error ? tr.error : tr.actualOutput || '(empty)'}
                          </div>
                        </div>
                        <div>
                          <div className="text-slate-400 mb-0.5">Expected Output</div>
                          <div className="text-slate-800 break-words whitespace-pre-wrap">
                            {tr.expectedOutput || '(empty)'}
                          </div>
                        </div>
                      </div>
                    )}
                    {tr.isHidden && (
                      <div className="text-xs text-slate-500">
                        Hidden verification test case · Output {tr.passed ? 'matched specification' : 'did not match'}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* PO-2 Static Linting & AST Complexity */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <h2 className="text-sm font-semibold text-slate-900">
              Static Code Analysis &amp; AST Complexity (PO-2)
            </h2>

            {!astSummary ? (
              <p className="text-xs text-slate-500">
                Execute or submit code to inspect normalized AST node count, nesting depth, and
                cyclomatic complexity.
              </p>
            ) : (
              <div className="space-y-3">
                <div className="grid grid-cols-4 gap-2 text-center border border-slate-200 rounded-lg p-3 bg-slate-50">
                  <div>
                    <div className="text-[11px] text-slate-500">AST Nodes</div>
                    <div className="text-sm font-mono font-semibold text-slate-900 tabular-nums">
                      {astSummary.nodeCount}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-500">Max Depth</div>
                    <div className="text-sm font-mono font-semibold text-slate-900 tabular-nums">
                      {astSummary.maxDepth}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-500">Cyclomatic</div>
                    <div className="text-sm font-mono font-semibold text-slate-900 tabular-nums">
                      {astSummary.cyclomaticComplexity}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-500">Token Types</div>
                    <div className="text-sm font-mono font-semibold text-slate-900 tabular-nums">
                      {astSummary.uniqueTokenTypes}
                    </div>
                  </div>
                </div>

                {astSummary.lintWarnings.length === 0 ? (
                  <div className="flex items-center gap-2 text-xs text-emerald-700 font-medium">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>No static linting warnings detected.</span>
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    {astSummary.lintWarnings.map((w, i) => (
                      <div key={i} className="flex items-start gap-2 text-xs text-amber-800">
                        <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
                        <span>{w}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
