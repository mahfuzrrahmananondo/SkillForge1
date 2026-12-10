import vm from 'vm';
import type { AssignmentTestCase, TestExecutionResult } from '../db/schema.ts';

function normalizeOutput(output: string): string {
  return output
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((line) => line.trimEnd())
    .join('\n')
    .trim();
}

function createIoSandbox(stdinText: string) {
  const stdoutChunks: string[] = [];
  const rawInput = stdinText.replace(/\r\n/g, '\n');
  const tokens = rawInput.trim().length > 0 ? rawInput.trim().split(/\s+/) : [];
  let tokenIdx = 0;
  const lines = rawInput.split('\n');
  let lineIdx = 0;

  const readToken = (): string | null => {
    if (tokenIdx >= tokens.length) return null;
    return tokens[tokenIdx++];
  };

  const readNumber = (): number | null => {
    const t = readToken();
    if (t === null) return null;
    const n = Number(t);
    return Number.isNaN(n) ? null : n;
  };

  const readLine = (): string => {
    if (lineIdx >= lines.length) return '';
    return lines[lineIdx++];
  };

  const writeOut = (text: string) => {
    stdoutChunks.push(text);
  };

  const formatPrintf = (fmt: string, args: unknown[]): string => {
    let i = 0;
    return fmt.replace(/%(?:lld|ld|d|i|u|llu|f|lf|s|c|%)/g, (spec) => {
      if (spec === '%%') return '%';
      const val = args[i++];
      if (val === undefined) return '';
      if (spec === '%s' || spec === '%c') return String(val);
      if (spec === '%f' || spec === '%lf') return Number(val).toFixed(6);
      return String(Math.trunc(Number(val)));
    });
  };

  return {
    getOutput: () => stdoutChunks.join(''),
    globals: {
      __rawInput: rawInput,
      __readToken: readToken,
      __readNumber: readNumber,
      __readLine: readLine,
      __writeOut: writeOut,
      __formatPrintf: formatPrintf,
      Math,
      Number,
      String,
      Boolean,
      Array,
      Object,
      Map,
      Set,
      JSON,
      INT_MAX: 2147483647,
      INT_MIN: -2147483648,
      LLONG_MAX: 9007199254740991,
      LLONG_MIN: -9007199254740991,
      max: (...args: number[]) => Math.max(...args),
      min: (...args: number[]) => Math.min(...args),
      abs: (x: number) => Math.abs(x),
      sqrt: (x: number) => Math.sqrt(x),
      pow: (a: number, b: number) => Math.pow(a, b),
      floor: (x: number) => Math.floor(x),
      ceil: (x: number) => Math.ceil(x),
      __sortVec: (arr: unknown[]) => {
        arr.sort((a: any, b: any) => (a < b ? -1 : a > b ? 1 : 0));
      },
      __reverseVec: (arr: unknown[]) => {
        arr.reverse();
      },
      __makeVec: (size: number, initVal: unknown = 0) =>
        Array.from({ length: Math.max(0, Math.trunc(size)) }, () =>
          typeof initVal === 'object' && initVal !== null
            ? JSON.parse(JSON.stringify(initVal))
            : initVal
        ),
    },
  };
}

function protectLiterals(code: string): {
  masked: string;
  literals: string[];
} {
  const literals: string[] = [];
  const masked = code.replace(
    /"""[\s\S]*?"""|'''[\s\S]*?'''|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/g,
    (match) => {
      const idx = literals.length;
      literals.push(match);
      return `__STR_LIT_${idx}__`;
    }
  );
  return { masked, literals };
}

function restoreLiterals(code: string, literals: string[]): string {
  return code.replace(/__STR_LIT_(\d+)__/g, (_m, idx) => literals[Number(idx)] ?? '""');
}

export function transpileCppToJs(source: string): string {
  // Strip C/C++ comments first
  let cleaned = source
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\/\/.*$/gm, '');

  const { masked, literals } = protectLiterals(cleaned);
  let code = masked;

  // Remove preprocessor directives & namespace boilerplate
  code = code.replace(/^\s*#.*$/gm, '');
  code = code.replace(/\busing\s+namespace\s+std\s*;/g, '');
  code = code.replace(/\bios(?:_base)?::sync_with_stdio\s*\([^)]*\)\s*;/g, '');
  code = code.replace(/\bcin\.tie\s*\([^)]*\)\s*;/g, '');
  code = code.replace(/\bcout\.tie\s*\([^)]*\)\s*;/g, '');
  code = code.replace(/\bnullptr\b/g, 'null');
  code = code.replace(/\bstd::/g, '');

  // Transform scanf("%d...", &a, &b)
  code = code.replace(
    /\bscanf\s*\(\s*(__STR_LIT_\d+__)\s*((?:,\s*&?[A-Za-z_][A-Za-z0-9_.\[\]]*\s*)+)\)/g,
    (_m, _fmt, rest) => {
      const targets = rest
        .split(',')
        .map((s: string) => s.trim().replace(/^&/, ''))
        .filter(Boolean);
      const reads = targets
        .map((t: string) => `((__tmp = __readNumber()) !== null ? ((${t} = __tmp), true) : false)`)
        .join(' && ');
      return `(${reads})`;
    }
  );

  // Transform printf(...)
  code = code.replace(
    /\bprintf\s*\(\s*(__STR_LIT_\d+__)(?:\s*,\s*([^)]*))?\)/g,
    (_m, fmt, args) =>
      `__writeOut(__formatPrintf(${fmt}, [${args ? args : ''}]))`
  );

  // Transform cin >> var1 >> var2 inside conditions or statements
  code = code.replace(
    /\bcin\s*((?:>>\s*[A-Za-z_][A-Za-z0-9_.\[\]]*\s*)+)/g,
    (_m, chain) => {
      const vars = chain
        .split('>>')
        .map((s: string) => s.trim())
        .filter(Boolean);
      const reads = vars
        .map((v: string) => `((__tmp = __readNumber()) !== null ? ((${v} = __tmp), true) : false)`)
        .join(' && ');
      return `(${reads})`;
    }
  );

  // Transform getline(cin, s)
  code = code.replace(
    /\bgetline\s*\(\s*cin\s*,\s*([A-Za-z_][A-Za-z0-9_]*)\s*\)/g,
    '((($1 = __readLine()), true))'
  );

  // Transform cout << a << b << endl;
  code = code.replace(/\bcout\s*((?:<<[^;]+)+);/g, (_m, chain) => {
    const parts = chain
      .split('<<')
      .map((p: string) => p.trim())
      .filter(Boolean)
      .map((p: string) => (p === 'endl' ? '"\\n"' : `String(${p})`));
    return `__writeOut(${parts.join(' + ')});`;
  });

  // Transform sort(v.begin(), v.end()) & reverse(v.begin(), v.end())
  code = code.replace(
    /\bsort\s*\(\s*([A-Za-z_][A-Za-z0-9_]*)\.begin\s*\(\s*\)\s*,\s*\1\.end\s*\(\s*\)\s*\)/g,
    '__sortVec($1)'
  );
  code = code.replace(
    /\breverse\s*\(\s*([A-Za-z_][A-Za-z0-9_]*)\.begin\s*\(\s*\)\s*,\s*\1\.end\s*\(\s*\)\s*\)/g,
    '__reverseVec($1)'
  );

  // Vector / STL method aliases
  code = code.replace(/\.push_back\s*\(/g, '.push(');
  code = code.replace(/\.pop_back\s*\(\s*\)/g, '.pop()');
  code = code.replace(/\.size\s*\(\s*\)/g, '.length');
  code = code.replace(/\.empty\s*\(\s*\)/g, '.length === 0');
  code = code.replace(/\.back\s*\(\s*\)/g, '.at(-1)');

  // Range-based for loop: for (auto x : vec)
  code = code.replace(
    /\bfor\s*\(\s*(?:const\s+)?(?:auto|int|long\s+long|long|double|float|char|string|bool)\s*&?\s*([A-Za-z_][A-Za-z0-9_]*)\s*:\s*([^)]+)\)/g,
    'for (let $1 of $2)'
  );

  // Vector declarations: vector<T> name(n, init) or vector<T> name(n) or vector<T> name = {...} or vector<T> name;
  code = code.replace(
    /\bvector\s*<[^>]+>\s+([A-Za-z_][A-Za-z0-9_]*)\s*\(\s*([^,)]+)\s*,\s*([^)]+)\s*\)/g,
    'let $1 = __makeVec($2, $3)'
  );
  code = code.replace(
    /\bvector\s*<[^>]+>\s+([A-Za-z_][A-Za-z0-9_]*)\s*\(\s*([^)]+)\s*\)/g,
    'let $1 = __makeVec($2, 0)'
  );
  code = code.replace(
    /\bvector\s*<[^>]+>\s+([A-Za-z_][A-Za-z0-9_]*)\s*=\s*\{([^}]*)\}/g,
    'let $1 = [$2]'
  );
  code = code.replace(
    /\bvector\s*<[^>]+>\s+([A-Za-z_][A-Za-z0-9_]*)\s*(?=[,;])/g,
    'let $1 = []'
  );

  // Function definitions (primitive / void / vector return types)
  const typePattern =
    '(?:unsigned\\s+|signed\\s+|const\\s+)*(?:long\\s+long|long\\s+double|int|long|float|double|char|bool|string|void|auto|vector\\s*<[^>]+>)';
  const funcRegex = new RegExp(
    `\\b${typePattern}\\s+([A-Za-z_][A-Za-z0-9_]*)\\s*\\(([^)]*)\\)\\s*\\{`,
    'g'
  );
  code = code.replace(funcRegex, (_m, fname, params) => {
    const cleanParams = params
      .split(',')
      .map((p: string) => p.trim())
      .filter(Boolean)
      .map((p: string) => {
        const parts = p.replace(/&/g, '').trim().split(/\s+/);
        return parts[parts.length - 1].replace(/\[\]/g, '');
      })
      .join(', ');
    return `function ${fname}(${cleanParams}) {`;
  });

  // C array declarations: int arr[100]; or char buf[256];
  code = code.replace(
    new RegExp(`\\b${typePattern}\\s+([A-Za-z_][A-Za-z0-9_]*)\\s*\\[\\s*([^\\]]+)\\s*\\]`, 'g'),
    'let $1 = __makeVec($2, 0)'
  );

  // Numeric casts: (long long)x -> Number(x)
  code = code.replace(
    /\(\s*(?:long\s+long|int|long|double|float)\s*\)/g,
    'Number'
  );

  // Integer literals with LL/ULL suffix: 1000000000000LL -> 1000000000000
  code = code.replace(/\b(\d+)(?:ULL|LL|UL|U|L)\b/gi, '$1');

  // Variable declarations (single or comma-separated): long long a = 1, b = 2;
  const varDeclRegex = new RegExp(
    `\\b${typePattern}\\s+([A-Za-z_][A-Za-z0-9_]*(?:\\s*=\\s*[^,;]+)?(?:\\s*,\\s*[A-Za-z_][A-Za-z0-9_]*(?:\\s*=\\s*[^,;]+)?)*)`,
    'g'
  );
  code = code.replace(varDeclRegex, 'let $1');

  // Restore string/char literals and add main() invocation
  const restored = restoreLiterals(code, literals);
  return `let __tmp = null;\n${restored}\nif (typeof main === 'function') { main(); }\n`;
}

export function transpilePythonToJs(source: string): string {
  // Strip # comments outside strings via literal masking
  const { masked, literals } = protectLiterals(source);
  const lines = masked.replace(/#.*$/gm, '').split('\n');

  const outLines: string[] = [
    'const __pyLines = __rawInput.length ? __rawInput.split("\\n") : [];',
    'const sys = { stdin: { read: () => __rawInput, readline: () => __readLine() } };',
    'const input = () => __readLine();',
    'const len = (x) => x.length;',
    'const abs = (x) => Math.abs(x);',
    'const int = (x) => Math.trunc(Number(x));',
    'const float = (x) => Number(x);',
    'const str = (x) => String(x);',
    'const list = (it) => Array.from(it);',
    'const map = (fn, it) => Array.from(it).map((v) => fn(v));',
    'const min = (...a) => (a.length === 1 && Array.isArray(a[0]) ? Math.min(...a[0]) : Math.min(...a));',
    'const max = (...a) => (a.length === 1 && Array.isArray(a[0]) ? Math.max(...a[0]) : Math.max(...a));',
    'const sum = (a) => a.reduce((acc, v) => acc + v, 0);',
    'const sorted = (a) => [...a].sort((x, y) => (x < y ? -1 : x > y ? 1 : 0));',
    'const range = (start, stop, step = 1) => {',
    '  if (stop === undefined) { stop = start; start = 0; }',
    '  const res = [];',
    '  if (step > 0) { for (let i = start; i < stop; i += step) res.push(i); }',
    '  else if (step < 0) { for (let i = start; i > stop; i += step) res.push(i); }',
    '  return res;',
    '};',
    'const bisect = {',
    '  bisect_left: (arr, x) => {',
    '    let lo = 0, hi = arr.length;',
    '    while (lo < hi) { const mid = (lo + hi) >> 1; if (arr[mid] < x) lo = mid + 1; else hi = mid; }',
    '    return lo;',
    '  }',
    '};',
    'const __pyStr = (a) => (a === null || a === undefined ? "None" : a === true ? "True" : a === false ? "False" : String(a));',
    'const print = (...args) => __writeOut(args.map(__pyStr).join(" ") + "\\n");',
  ];

  const blockStack: Array<{ indent: number; isFunc: boolean }> = [
    { indent: 0, isFunc: false },
  ];
  const declaredVarsStack: Set<string>[] = [new Set()];

  const closeIndentsTo = (targetIndent: number) => {
    while (
      blockStack.length > 1 &&
      blockStack[blockStack.length - 1].indent > targetIndent
    ) {
      const popped = blockStack.pop()!;
      if (popped.isFunc) {
        declaredVarsStack.pop();
      }
      outLines.push(' '.repeat(blockStack[blockStack.length - 1].indent) + '}');
    }
  };

  const transformExpr = (expr: string): string => {
    let e = expr.trim();
    e = e.replace(/\bTrue\b/g, 'true');
    e = e.replace(/\bFalse\b/g, 'false');
    e = e.replace(/\bNone\b/g, 'null');
    e = e.replace(/\band\b/g, '&&');
    e = e.replace(/\bor\b/g, '||');
    e = e.replace(/\bnot\s+/g, '!');
    e = e.replace(/\.strip\(\)/g, '.trim()');
    e = e.replace(/\.splitlines\(\)/g, '.split(/\\r?\\n/)');
    e = e.replace(/\.split\(\)/g, '.trim().split(/\\s+/).filter(Boolean)');
    e = e.replace(/\.append\(/g, '.push(');
    // Floor division a // b
    e = e.replace(
      /(\([^)]+\)|[A-Za-z0-9_.\[\]]+)\s*\/\/\s*(\([^)]+\)|[A-Za-z0-9_.\[\]]+)/g,
      'Math.floor(($1) / ($2))'
    );
    // List comprehension: [int(x) for x in raw[1].split()]
    e = e.replace(
      /\[\s*([^[\]]+?)\s+for\s+([A-Za-z_][A-Za-z0-9_]*)\s+in\s+([^[\]]+?)\s*\]/g,
      '($3).map(($2) => ($1))'
    );
    // Inline ternary: A if COND else B
    const ternaryMatch = e.match(/^(.+?)\s+if\s+(.+?)\s+else\s+(.+)$/);
    if (ternaryMatch) {
      e = `((${ternaryMatch[2]}) ? (${ternaryMatch[1]}) : (${ternaryMatch[3]}))`;
    }
    return e;
  };

  for (const rawLine of lines) {
    if (!rawLine.trim()) continue;
    const indent = rawLine.match(/^ */)?.[0].length ?? 0;
    const trimmed = rawLine.trim();

    if (/^(import|from)\s+/.test(trimmed)) continue;
    if (trimmed === 'if __name__ == "__main__":' || trimmed === 'if __name__ == __STR_LIT_0__:') {
      const mainLit = literals[0];
      if (trimmed.includes('__STR_LIT_') && (mainLit === '"__main__"' || mainLit === "'__main__'")) {
        closeIndentsTo(indent);
        outLines.push('if (true) {');
        blockStack.push({ indent: indent + 4, isFunc: false });
        continue;
      }
    }

    closeIndentsTo(indent);

    if (trimmed === 'pass') continue;

    // Function definition
    const defMatch = trimmed.match(/^def\s+([A-Za-z_][A-Za-z0-9_]*)\s*\(([^)]*)\)\s*:$/);
    if (defMatch) {
      const fnName = defMatch[1];
      const params = defMatch[2];
      outLines.push(`${' '.repeat(indent)}function ${fnName}(${params}) {`);
      blockStack.push({ indent: indent + 4, isFunc: true });
      const scopeVars = new Set(
        params
          .split(',')
          .map((p) => p.trim().split('=')[0].trim())
          .filter(Boolean)
      );
      declaredVarsStack.push(scopeVars);
      continue;
    }

    // Control flow headers
    if (trimmed.startsWith('if ') && trimmed.endsWith(':')) {
      const cond = transformExpr(trimmed.slice(3, -1));
      if (cond.includes('__name__') && cond.includes('__STR_LIT_')) {
        outLines.push(`${' '.repeat(indent)}if (true) {`);
      } else {
        outLines.push(`${' '.repeat(indent)}if (${cond}) {`);
      }
      blockStack.push({ indent: indent + 4, isFunc: false });
      continue;
    }

    if (trimmed.startsWith('elif ') && trimmed.endsWith(':')) {
      const cond = transformExpr(trimmed.slice(5, -1));
      outLines.push(`${' '.repeat(indent)}else if (${cond}) {`);
      blockStack.push({ indent: indent + 4, isFunc: false });
      continue;
    }

    if (trimmed === 'else:') {
      outLines.push(`${' '.repeat(indent)}else {`);
      blockStack.push({ indent: indent + 4, isFunc: false });
      continue;
    }

    if (trimmed.startsWith('while ') && trimmed.endsWith(':')) {
      const cond = transformExpr(trimmed.slice(6, -1));
      outLines.push(`${' '.repeat(indent)}while (${cond}) {`);
      blockStack.push({ indent: indent + 4, isFunc: false });
      continue;
    }

    const forMatch = trimmed.match(/^for\s+([A-Za-z_][A-Za-z0-9_]*)\s+in\s+(.+):$/);
    if (forMatch) {
      const iterVar = forMatch[1];
      const iterable = transformExpr(forMatch[2]);
      const scope = declaredVarsStack[declaredVarsStack.length - 1];
      const prefix = scope.has(iterVar) ? '' : 'let ';
      scope.add(iterVar);
      outLines.push(`${' '.repeat(indent)}for (${prefix}${iterVar} of ${iterable}) {`);
      blockStack.push({ indent: indent + 4, isFunc: false });
      continue;
    }

    // Simple tuple unpacking: a, b = x, y
    const tupleAssign = trimmed.match(
      /^([A-Za-z_][A-Za-z0-9_]*(?:\s*,\s*[A-Za-z_][A-Za-z0-9_]*)+)\s*=\s*(.+)$/
    );
    if (tupleAssign) {
      const lhsVars = tupleAssign[1].split(',').map((v) => v.trim());
      const rhsExpr = transformExpr(tupleAssign[2]);
      const scope = declaredVarsStack[declaredVarsStack.length - 1];
      const needsLet = lhsVars.some((v) => !scope.has(v));
      lhsVars.forEach((v) => scope.add(v));
      outLines.push(
        `${' '.repeat(indent)}${needsLet ? 'let ' : ''}[${lhsVars.join(', ')}] = [${rhsExpr}];`
      );
      continue;
    }

    // Variable assignment: x = expr
    const assignMatch = trimmed.match(/^([A-Za-z_][A-Za-z0-9_]*)\s*=\s*([^=].*)$/);
    if (assignMatch) {
      const varName = assignMatch[1];
      const rhsExpr = transformExpr(assignMatch[2]);
      const scope = declaredVarsStack[declaredVarsStack.length - 1];
      const prefix = scope.has(varName) ? '' : 'let ';
      scope.add(varName);
      outLines.push(`${' '.repeat(indent)}${prefix}${varName} = ${rhsExpr};`);
      continue;
    }

    // Statement
    outLines.push(`${' '.repeat(indent)}${transformExpr(trimmed)};`);
  }

  closeIndentsTo(0);
  return restoreLiterals(outLines.join('\n'), literals);
}

export function executeInVmFallback(
  sourceCode: string,
  language: string,
  testCases: AssignmentTestCase[]
): {
  results: TestExecutionResult[];
  functionalScore: number;
  executionTimeMs: number;
  memoryKb: number;
  compileError?: string;
} {
  let jsProgram = '';
  try {
    if (language === 'cpp' || language === 'c') {
      jsProgram = transpileCppToJs(sourceCode);
    } else if (language === 'python') {
      jsProgram = transpilePythonToJs(sourceCode);
    } else {
      return {
        results: testCases.map((tc) => ({
          testId: tc.id,
          name: tc.name,
          passed: false,
          isHidden: tc.isHidden,
          executionMs: 0,
          actualOutput: '',
          expectedOutput: normalizeOutput(tc.expectedOutput),
          error: `Unsupported fallback runtime for "${language}".`,
        })),
        functionalScore: 0,
        executionTimeMs: 0,
        memoryKb: 0,
        compileError: `Unsupported language: ${language}`,
      };
    }

    // Compile syntax check once
    new vm.Script(jsProgram);
  } catch (syntaxErr: any) {
    const msg = `Compilation / Syntax Error: ${syntaxErr.message}`;
    return {
      results: testCases.map((tc) => ({
        testId: tc.id,
        name: tc.name,
        passed: false,
        isHidden: tc.isHidden,
        executionMs: 0,
        actualOutput: '',
        expectedOutput: normalizeOutput(tc.expectedOutput),
        error: msg,
      })),
      functionalScore: 0,
      executionTimeMs: 0,
      memoryKb: 0,
      compileError: msg,
    };
  }

  const results: TestExecutionResult[] = [];
  let totalMs = 0;

  for (const tc of testCases) {
    const sandbox = createIoSandbox(tc.input);
    const start = performance.now();
    let errText: string | undefined;

    try {
      const script = new vm.Script(jsProgram);
      script.runInNewContext(sandbox.globals, { timeout: 2000 });
    } catch (err: any) {
      errText = err?.message?.includes('Script execution timed out')
        ? 'Time Limit Exceeded (2000ms)'
        : err?.message || 'Runtime Error';
    }

    const elapsed = Math.round((performance.now() - start) * 10) / 10;
    totalMs += elapsed;
    const actual = normalizeOutput(sandbox.getOutput());
    const expected = normalizeOutput(tc.expectedOutput);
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

  const baseMemKb = language === 'python' ? 9420 : 1840;
  const memoryKb = Math.round(baseMemKb + sourceCode.length * 0.4);

  return {
    results,
    functionalScore,
    executionTimeMs: avgMs,
    memoryKb,
  };
}
