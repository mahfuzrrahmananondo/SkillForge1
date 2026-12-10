import type { AstSummary } from '../db/schema.ts';

const CONTROL_KEYWORDS = new Set([
  'if',
  'elif',
  'else',
  'for',
  'while',
  'do',
  'switch',
  'case',
  'break',
  'continue',
  'return',
  'def',
  'function',
  'fn',
  'void',
  'int',
  'float',
  'double',
  'char',
  'bool',
  'boolean',
  'string',
  'str',
  'let',
  'const',
  'var',
  'class',
  'struct',
  'public',
  'private',
  'static',
  'try',
  'catch',
  'except',
  'finally',
  'throw',
  'raise',
  'import',
  'from',
  'include',
  'using',
  'namespace',
  'new',
  'in',
  'of',
  'and',
  'or',
  'not',
]);

const IO_BUILTINS = new Set([
  'print',
  'println',
  'printf',
  'scanf',
  'cin',
  'cout',
  'input',
  'console',
  'log',
  'readline',
  'split',
  'map',
  'len',
  'length',
  'push',
  'append',
  'sort',
  'range',
  'parseint',
  'math',
  'floor',
  'ceil',
  'abs',
  'min',
  'max',
]);

function stripComments(source: string, language: string): string {
  let cleaned = source;
  if (language === 'python') {
    cleaned = cleaned.replace(/#.*$/gm, '');
    cleaned = cleaned.replace(/"""[\s\S]*?"""|'''[\s\S]*?'''/g, '""');
  } else {
    cleaned = cleaned.replace(/\/\*[\s\S]*?\*\//g, '');
    cleaned = cleaned.replace(/\/\/.*$/gm, '');
  }
  return cleaned;
}

function normalizeToken(raw: string): string {
  const lower = raw.toLowerCase();

  if (lower === 'for' || lower === 'while' || lower === 'do') return 'LOOP_STMT';
  if (lower === 'if' || lower === 'elif' || lower === 'switch') return 'COND_BRANCH';
  if (lower === 'else' || lower === 'case') return 'COND_ALT';
  if (lower === 'def' || lower === 'function') return 'FUNC_DECL';
  if (lower === 'return') return 'RETURN_STMT';
  if (lower === 'break' || lower === 'continue') return 'FLOW_JUMP';
  if (lower === 'class' || lower === 'struct') return 'TYPE_DECL';
  if (lower === 'try' || lower === 'catch' || lower === 'except') return 'ERR_GUARD';
  if (
    ['int', 'float', 'double', 'char', 'bool', 'boolean', 'string', 'let', 'const', 'var', 'void'].includes(lower)
  ) {
    return 'VAR_DECL';
  }
  if (['true', 'false', 'null', 'none', 'nullptr'].includes(lower)) return 'CONST_LIT';
  if (['and', 'or', 'not', '&&', '||', '!'].includes(lower)) return 'OP_LOGIC';
  if (['==', '!=', '<=', '>=', '<', '>', '==='].includes(raw)) return 'OP_CMP';
  if (['+=', '-=', '*=', '/=', '='].includes(raw)) return 'OP_ASSIGN';
  if (['+', '-', '*', '/', '%', '//', '**'].includes(raw)) return 'OP_ARITH';
  if (raw === '{' || raw === ':') return 'BLOCK_OPEN';
  if (raw === '}') return 'BLOCK_CLOSE';
  if (raw === '[' || raw === ']') return 'INDEX_OP';
  if (raw === '(') return 'CALL_OPEN';
  if (raw === ')') return 'CALL_CLOSE';
  if (/^\d+(\.\d+)?$/.test(raw)) return 'NUM_LIT';
  if (/^["'`]/.test(raw)) return 'STR_LIT';
  if (IO_BUILTINS.has(lower)) return `BUILTIN_${lower.toUpperCase()}`;
  if (CONTROL_KEYWORDS.has(lower)) return `KW_${lower.toUpperCase()}`;

  // Structural normalization: alpha-rename all user identifiers to IDENT
  // so variable renaming plagiarism produces identical AST token sequences.
  return 'IDENT';
}

export function extractAstTokens(
  source: string,
  language: string,
  starterSource?: string
): {
  tokens: string[];
  shingles: string[];
  summary: AstSummary;
} {
  const withoutComments = stripComments(source, language);
  const tokenRegex =
    /===|!==|==|!=|<=|>=|\+=|-=|\*=|\/=|&&|\|\||\/\/|\*\*|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`|\b\d+(?:\.\d+)?\b|\b[A-Za-z_][A-Za-z0-9_]*\b|[{}()\[\]+\-*/%<>=!:]/g;

  const rawTokens = withoutComments.match(tokenRegex) ?? [];
  const normalized = rawTokens.map(normalizeToken);

  // Build structural 3-gram AST shingles (with occurrence index for multiset fidelity)
  const shingleCounts = new Map<string, number>();
  const allShingles: string[] = [];

  for (let i = 0; i <= normalized.length - 3; i++) {
    const gram = `${normalized[i]}>${normalized[i + 1]}>${normalized[i + 2]}`;
    const count = (shingleCounts.get(gram) ?? 0) + 1;
    shingleCounts.set(gram, count);
    allShingles.push(`${gram}#${count}`);
  }

  // Fallback for very short snippets
  if (allShingles.length === 0 && normalized.length > 0) {
    normalized.forEach((tok, idx) => allShingles.push(`${tok}#${idx + 1}`));
  }

  // Exclude instructor-provided starter boilerplate shingles (JPlag template exclusion)
  let uniqueShingles = allShingles;
  let isUnmodifiedTemplate = false;
  if (starterSource && starterSource.trim().length > 0) {
    const starterClean = stripComments(starterSource, language);
    const starterRaw = starterClean.match(tokenRegex) ?? [];
    const starterNorm = starterRaw.map(normalizeToken);
    const starterCounts = new Map<string, number>();
    const starterShingleSet = new Set<string>();
    for (let i = 0; i <= starterNorm.length - 3; i++) {
      const gram = `${starterNorm[i]}>${starterNorm[i + 1]}>${starterNorm[i + 2]}`;
      const count = (starterCounts.get(gram) ?? 0) + 1;
      starterCounts.set(gram, count);
      starterShingleSet.add(`${gram}#${count}`);
    }
    const filtered = allShingles.filter((s) => !starterShingleSet.has(s));
    if (filtered.length === 0 && allShingles.length > 0) {
      isUnmodifiedTemplate = true;
    }
    uniqueShingles = filtered;
  }

  // Static analysis & complexity metrics (PO-2: Problem Analysis)
  const lines = source.split('\n');
  let maxDepth = 0;
  let currentDepth = 0;
  let branchCount = 1;

  for (const tok of normalized) {
    if (tok === 'BLOCK_OPEN') {
      currentDepth++;
      if (currentDepth > maxDepth) maxDepth = currentDepth;
    } else if (tok === 'BLOCK_CLOSE') {
      currentDepth = Math.max(0, currentDepth - 1);
    }
    if (tok === 'COND_BRANCH' || tok === 'LOOP_STMT' || tok === 'OP_LOGIC') {
      branchCount++;
    }
  }

  // Python indentation depth estimation
  if (language === 'python') {
    for (const line of lines) {
      if (!line.trim() || line.trim().startsWith('#')) continue;
      const leadingSpaces = line.match(/^ */)?.[0].length ?? 0;
      const indentDepth = Math.ceil(leadingSpaces / 4);
      if (indentDepth > maxDepth) maxDepth = indentDepth;
    }
  }

  const lintWarnings: string[] = [];
  if (isUnmodifiedTemplate) {
    lintWarnings.push('Submission contains only starter template boilerplate; implement the solution body before submitting.');
  }
  const longLines = lines.filter((l) => l.length > 100).length;
  if (longLines > 0) {
    lintWarnings.push(`${longLines} line(s) exceed 100-character style boundary.`);
  }
  if (maxDepth >= 4) {
    lintWarnings.push(`High control-flow nesting depth (${maxDepth} levels); consider early returns.`);
  }
  if (branchCount >= 10) {
    lintWarnings.push(`Elevated cyclomatic complexity (${branchCount}); consider decomposing helper functions.`);
  }
  if (!source.trim()) {
    lintWarnings.push('Submission source buffer is empty.');
  }

  return {
    tokens: normalized,
    shingles: uniqueShingles,
    summary: {
      nodeCount: normalized.length,
      maxDepth: Math.max(1, maxDepth),
      cyclomaticComplexity: branchCount,
      uniqueTokenTypes: new Set(normalized).size,
      lintWarnings,
    },
  };
}

export function computeJaccardSimilarity(
  tokensA: string[],
  tokensB: string[]
): {
  similarityIndex: number;
  sharedTokensCount: number;
  unionTokensCount: number;
  sharedTokensSample: string[];
} {
  const setA = new Set(tokensA);
  const setB = new Set(tokensB);

  if (setA.size === 0 && setB.size === 0) {
    return {
      similarityIndex: 0,
      sharedTokensCount: 0,
      unionTokensCount: 0,
      sharedTokensSample: [],
    };
  }

  let intersection = 0;
  const sample: string[] = [];
  for (const item of setA) {
    if (setB.has(item)) {
      intersection++;
      if (sample.length < 18) {
        sample.push(item.replace(/#\d+$/, ''));
      }
    }
  }

  const union = setA.size + setB.size - intersection;
  const similarity = union === 0 ? 0 : Math.round((intersection / union) * 1000) / 10;

  return {
    similarityIndex: similarity,
    sharedTokensCount: intersection,
    unionTokensCount: union,
    sharedTokensSample: Array.from(new Set(sample)),
  };
}
