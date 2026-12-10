import { useEffect, useState } from 'react';
import { AlertOctagon, CheckCircle2, GitCompareArrows } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiRequest } from '../lib/api';
import type { Assignment, PlagiarismMatch, PlagiarismNode } from '../types/skillforge';

interface PlagiarismInspectorProps {
  assignment: Assignment | null;
}

export function PlagiarismInspector({ assignment }: PlagiarismInspectorProps) {
  const { getToken } = useAuth();
  const [nodes, setNodes] = useState<PlagiarismNode[]>([]);
  const [matches, setMatches] = useState<PlagiarismMatch[]>([]);
  const [isStaff, setIsStaff] = useState(false);
  const [selectedMatchId, setSelectedMatchId] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!assignment) return;
    let cancelled = false;

    async function loadMatrix() {
      setLoading(true);
      setError(null);
      try {
        const token = await getToken();
        const data = await apiRequest<{
          nodes: PlagiarismNode[];
          matches: PlagiarismMatch[];
          isStaff: boolean;
        }>(`/api/assignments/${assignment!.id}/plagiarism`, token);
        if (cancelled) return;
        setNodes(data.nodes);
        setMatches(data.matches);
        setIsStaff(data.isStaff);
        if (data.matches.length > 0) {
          setSelectedMatchId(data.matches[0].id);
        } else {
          setSelectedMatchId(null);
        }
      } catch (err: any) {
        if (!cancelled) setError(err.message || 'Failed to load AST similarity matrix');
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    loadMatrix();
    return () => {
      cancelled = true;
    };
  }, [assignment?.id]);

  if (!assignment) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-600">
        Select an assignment to inspect pairwise AST structural similarity.
      </div>
    );
  }

  const nodeMap = new Map(nodes.map((n) => [n.id, n]));
  const findPair = (idA: number, idB: number) =>
    matches.find(
      (m) =>
        (m.submissionAId === idA && m.submissionBId === idB) ||
        (m.submissionAId === idB && m.submissionBId === idA)
    );

  const selectedMatch =
    matches.find((m) => m.id === selectedMatchId) ?? matches[0] ?? null;
  const nodeA = selectedMatch ? nodeMap.get(selectedMatch.submissionAId) ?? null : null;
  const nodeB = selectedMatch ? nodeMap.get(selectedMatch.submissionBId) ?? null : null;

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <span>{assignment.courseCode}</span>
            <span aria-hidden="true">·</span>
            <span>Jaccard 3-Gram AST Shingle Analysis</span>
            <span aria-hidden="true">·</span>
            <span>Flag Threshold &gt; {assignment.plagiarismThreshold}%</span>
          </div>
          <h1 className="text-xl font-bold text-slate-900">
            AST Plagiarism Detection Matrix — {assignment.title}
          </h1>
        </div>
        <div className="text-xs text-slate-600 font-mono tabular-nums">
          {nodes.length} Submissions · {matches.filter((m) => m.isFlagged).length} Flagged Pairs
        </div>
      </div>

      {error && (
        <div className="p-4 bg-red-50 border border-red-200 rounded-xl text-sm text-red-700">
          {error}
        </div>
      )}

      {loading ? (
        <div className="bg-white border border-slate-200 rounded-xl p-8 space-y-3">
          <div className="h-5 w-48 bg-slate-100 rounded animate-pulse" />
          <div className="h-40 w-full bg-slate-100 rounded animate-pulse" />
        </div>
      ) : nodes.length < 2 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-2">
          <GitCompareArrows className="w-8 h-8 text-slate-400 mx-auto" />
          <p className="text-sm font-medium text-slate-800">
            At least 2 submissions are required for pairwise AST comparison.
          </p>
          <p className="text-xs text-slate-500">
            Submit solutions in the Workbench tab to populate the similarity matrix.
          </p>
        </div>
      ) : (
        <div className="grid lg:grid-cols-12 gap-6 items-start">
          {/* Matrix Heatmap & Flagged Pairs List */}
          <div className="lg:col-span-6 space-y-5">
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-slate-900">
                  Pairwise Similarity Matrix
                </h2>
                <span className="text-xs text-slate-500">Click any cell to inspect AST overlap</span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr>
                      <th className="p-2 text-left text-slate-500 font-medium border-b border-slate-200">
                        Submission
                      </th>
                      {nodes.map((col) => (
                        <th
                          key={col.id}
                          className="p-2 text-center text-slate-700 font-medium border-b border-slate-200 max-w-[96px] truncate"
                          title={col.label}
                        >
                          {col.label.split(' ')[0]}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {nodes.map((row) => (
                      <tr key={row.id} className="border-b border-slate-100 last:border-b-0">
                        <td className="p-2 font-medium text-slate-800 whitespace-nowrap">
                          {row.label}
                        </td>
                        {nodes.map((col) => {
                          if (row.id === col.id) {
                            return (
                              <td
                                key={col.id}
                                className="p-2 text-center font-mono text-slate-300 bg-slate-50 tabular-nums"
                              >
                                —
                              </td>
                            );
                          }
                          const pair = findPair(row.id, col.id);
                          const val = pair?.similarityIndex ?? 0;
                          const flagged = pair?.isFlagged ?? false;
                          const isSelected = pair?.id === selectedMatch?.id;

                          return (
                            <td key={col.id} className="p-1 text-center">
                              <button
                                type="button"
                                onClick={() => pair && setSelectedMatchId(pair.id)}
                                className={`w-full py-2 px-1.5 rounded font-mono text-xs tabular-nums transition-colors cursor-pointer ${
                                  flagged
                                    ? 'bg-red-50 text-red-800 font-semibold hover:bg-red-100'
                                    : val >= 45
                                      ? 'bg-amber-50 text-amber-800 hover:bg-amber-100'
                                      : 'bg-slate-50 text-slate-700 hover:bg-slate-100'
                                } ${isSelected ? 'ring-2 ring-blue-700' : ''}`}
                              >
                                {val.toFixed(1)}%
                              </button>
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Ranked Pair Table */}
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
              <h2 className="text-sm font-semibold text-slate-900">
                Ranked Structural Comparisons
              </h2>
              <div className="divide-y divide-slate-100">
                {matches.map((m) => {
                  const a = nodeMap.get(m.submissionAId);
                  const b = nodeMap.get(m.submissionBId);
                  const active = m.id === selectedMatch?.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setSelectedMatchId(m.id)}
                      className={`w-full py-3 px-3 text-left flex items-center justify-between gap-3 rounded-lg transition-colors cursor-pointer ${
                        active ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                      }`}
                    >
                      <div className="space-y-0.5 min-w-0">
                        <div className="text-sm font-medium text-slate-900 truncate">
                          {a?.label || `#${m.submissionAId}`} vs {b?.label || `#${m.submissionBId}`}
                        </div>
                        <div className="text-xs text-slate-500 font-mono tabular-nums">
                          |A ∩ B| = {m.sharedTokensCount} · |A ∪ B| = {m.unionTokensCount}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        {m.isFlagged ? (
                          <span className="inline-flex items-center gap-1 text-xs font-semibold text-red-700 font-mono tabular-nums">
                            <AlertOctagon className="w-3.5 h-3.5" />
                            <span>{m.similarityIndex.toFixed(1)}% Flagged</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 font-mono tabular-nums">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>{m.similarityIndex.toFixed(1)}% Clear</span>
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Right: Detailed Structural AST Diff Inspector */}
          <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-5 space-y-5">
            {selectedMatch && nodeA && nodeB ? (
              <>
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 pb-4">
                  <div className="space-y-1">
                    <div className="text-xs text-slate-500">
                      Pairwise AST Structural Inspection
                    </div>
                    <h3 className="text-base font-bold text-slate-900">
                      {nodeA.label} ↔ {nodeB.label}
                    </h3>
                  </div>
                  <div
                    className={`text-sm font-mono font-bold tabular-nums ${
                      selectedMatch.isFlagged ? 'text-red-700' : 'text-emerald-700'
                    }`}
                  >
                    {selectedMatch.similarityIndex.toFixed(1)}%{' '}
                    {selectedMatch.isFlagged ? 'Flagged (>70%)' : 'Nominal'}
                  </div>
                </div>

                <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg space-y-1.5">
                  <div className="text-xs font-medium text-slate-600">
                    Jaccard Computation
                  </div>
                  <div className="font-mono text-xs text-slate-900 tabular-nums">
                    ({selectedMatch.sharedTokensCount} shared AST 3-grams /{' '}
                    {selectedMatch.unionTokensCount} union AST 3-grams) × 100% ={' '}
                    {selectedMatch.similarityIndex.toFixed(1)}%
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="text-xs font-semibold text-slate-800">
                    Shared Normalized Structural Patterns (Variable-Renaming Invariant)
                  </div>
                  <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg font-mono text-[11px] text-slate-700 leading-relaxed max-h-32 overflow-y-auto">
                    {selectedMatch.sharedTokensSample.length > 0
                      ? selectedMatch.sharedTokensSample.join('   ·   ')
                      : 'No shared structural 3-grams detected.'}
                  </div>
                </div>

                <div className="grid sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <div className="text-xs font-semibold text-slate-800">
                      {nodeA.label} ({nodeA.tokenCount} shingles)
                    </div>
                    <pre className="p-3 bg-slate-950 text-slate-100 rounded-lg font-mono text-[11px] leading-5 overflow-x-auto max-h-72">
                      {nodeA.sourceCode ??
                        '// Source redacted for non-staff viewers under double-blind policy.'}
                    </pre>
                  </div>
                  <div className="space-y-1.5">
                    <div className="text-xs font-semibold text-slate-800">
                      {nodeB.label} ({nodeB.tokenCount} shingles)
                    </div>
                    <pre className="p-3 bg-slate-950 text-slate-100 rounded-lg font-mono text-[11px] leading-5 overflow-x-auto max-h-72">
                      {nodeB.sourceCode ??
                        '// Source redacted for non-staff viewers under double-blind policy.'}
                    </pre>
                  </div>
                </div>

                {!isStaff && (
                  <p className="text-xs text-slate-500">
                    Note: Peer identities and source code are anonymized outside Instructor/Admin views.
                  </p>
                )}
              </>
            ) : (
              <p className="text-sm text-slate-500">
                Select a pair from the similarity matrix to inspect shared AST patterns.
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
