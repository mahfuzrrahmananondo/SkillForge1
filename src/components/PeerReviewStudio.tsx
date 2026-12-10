import React, { useEffect, useState } from 'react';
import { CheckCircle2, Clock, RefreshCw, ShieldCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiRequest } from '../lib/api';
import type {
  AssignedPeerReview,
  Assignment,
  PeerAuditItem,
  ReceivedPeerReview,
} from '../types/skillforge';

interface PeerReviewStudioProps {
  assignment: Assignment | null;
  onReviewSubmitted: () => Promise<void>;
}

export function PeerReviewStudio({
  assignment,
  onReviewSubmitted,
}: PeerReviewStudioProps) {
  const { getToken } = useAuth();
  const [subTab, setSubTab] = useState<'assigned' | 'received' | 'audit'>('assigned');
  const [assignedToMe, setAssignedToMe] = useState<AssignedPeerReview[]>([]);
  const [receivedOnMine, setReceivedOnMine] = useState<ReceivedPeerReview[]>([]);
  const [auditQueue, setAuditQueue] = useState<PeerAuditItem[]>([]);
  const [isStaff, setIsStaff] = useState(false);
  const [selectedReviewId, setSelectedReviewId] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [routing, setRouting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Rubric state
  const [correctness, setCorrectness] = useState(22);
  const [efficiency, setEfficiency] = useState(21);
  const [modularity, setModularity] = useState(20);
  const [readability, setReadability] = useState(22);
  const [feedback, setFeedback] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const loadReviews = async () => {
    setLoading(true);
    setError(null);
    try {
      const token = await getToken();
      const data = await apiRequest<{
        assignedToMe: AssignedPeerReview[];
        receivedOnMine: ReceivedPeerReview[];
        auditQueue: PeerAuditItem[];
        isStaff: boolean;
      }>('/api/peer-reviews', token);
      setAssignedToMe(data.assignedToMe);
      setReceivedOnMine(data.receivedOnMine);
      setAuditQueue(data.auditQueue);
      setIsStaff(data.isStaff);

      if (data.assignedToMe.length > 0 && !selectedReviewId) {
        const pending = data.assignedToMe.find((r) => r.status === 'assigned');
        setSelectedReviewId((pending ?? data.assignedToMe[0]).id);
      }
    } catch (err: any) {
      setError(err.message || 'Failed to load peer review queue');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadReviews();
  }, []);

  const selectedReview =
    assignedToMe.find((r) => r.id === selectedReviewId) ?? assignedToMe[0] ?? null;

  useEffect(() => {
    if (!selectedReview) return;
    if (selectedReview.status === 'completed') {
      setCorrectness(selectedReview.correctnessScore ?? 20);
      setEfficiency(selectedReview.efficiencyScore ?? 20);
      setModularity(selectedReview.modularityScore ?? 20);
      setReadability(selectedReview.readabilityScore ?? 20);
      setFeedback(selectedReview.feedback ?? '');
    } else {
      setCorrectness(22);
      setEfficiency(21);
      setModularity(20);
      setReadability(22);
      setFeedback('');
    }
    setSuccessMsg(null);
  }, [selectedReview?.id]);

  const handleSubmitRubric = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedReview) return;
    setError(null);
    setSuccessMsg(null);

    if (feedback.trim().length < 25) {
      setError(
        'PO-10 Mandatory Feedback: Please write at least 25 characters of constructive technical critique.'
      );
      return;
    }

    setSubmitting(true);
    try {
      const token = await getToken();
      await apiRequest(`/api/peer-reviews/${selectedReview.id}/submit`, token, {
        method: 'POST',
        body: JSON.stringify({
          correctnessScore: correctness,
          efficiencyScore: efficiency,
          modularityScore: modularity,
          readabilityScore: readability,
          feedback: feedback.trim(),
        }),
      });
      setSuccessMsg(
        `Evaluation submitted for ${selectedReview.submission?.blindAlias}. Composite grade updated.`
      );
      await loadReviews();
      await onReviewSubmitted();
    } catch (err: any) {
      setError(err.message || 'Failed to submit peer review');
    } finally {
      setSubmitting(false);
    }
  };

  const handleAutoRoute = async () => {
    if (!assignment) return;
    setRouting(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const token = await getToken();
      const res = await apiRequest<{ newlyAssigned: number }>(
        `/api/assignments/${assignment.id}/route-peers`,
        token,
        { method: 'POST' }
      );
      setSuccessMsg(
        `Double-blind router assigned ${res.newlyAssigned} new peer review task(s) for ${assignment.courseCode}.`
      );
      await loadReviews();
    } catch (err: any) {
      setError(err.message || 'Failed to route peer reviews');
    } finally {
      setRouting(false);
    }
  };

  const totalRubric = correctness + efficiency + modularity + readability;

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <span>Double-Blind Peer Review Engine</span>
            <span aria-hidden="true">·</span>
            <span>PO-10: Written Engineering Communication</span>
            <span aria-hidden="true">·</span>
            <span>2 Designated Peers per Submission</span>
          </div>
          <h1 className="text-xl font-bold text-slate-900">
            Double-Blind Peer Review Studio
          </h1>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
          <button
            type="button"
            onClick={() => setSubTab('assigned')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              subTab === 'assigned'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Assigned to Me ({assignedToMe.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('received')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              subTab === 'received'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Feedback Received ({receivedOnMine.length})
          </button>
          {isStaff && (
            <button
              type="button"
              onClick={() => setSubTab('audit')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                subTab === 'audit'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Routing Queue ({auditQueue.length})
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="p-4 bg-red-50 border border-red-200 rounded-xl text-sm text-red-700">
          {error}
        </div>
      )}
      {successMsg && (
        <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-xl text-sm text-emerald-800">
          {successMsg}
        </div>
      )}

      {loading ? (
        <div className="bg-white border border-slate-200 rounded-xl p-8 space-y-3">
          <div className="h-5 w-48 bg-slate-100 rounded animate-pulse" />
          <div className="h-48 w-full bg-slate-100 rounded animate-pulse" />
        </div>
      ) : subTab === 'assigned' ? (
        assignedToMe.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-2">
            <ShieldCheck className="w-8 h-8 text-slate-400 mx-auto" />
            <p className="text-sm font-medium text-slate-800">
              No blind peer reviews are currently assigned to your account.
            </p>
            <p className="text-xs text-slate-500">
              Submissions from cohort peers are routed automatically when new solutions arrive.
            </p>
          </div>
        ) : (
          <div className="grid lg:grid-cols-12 gap-6 items-start">
            {/* Queue + Blind Code Viewer */}
            <div className="lg:col-span-7 space-y-4">
              <div className="flex flex-wrap gap-2">
                {assignedToMe.map((rev) => (
                  <button
                    key={rev.id}
                    type="button"
                    onClick={() => setSelectedReviewId(rev.id)}
                    className={`px-3.5 py-2 text-xs font-medium rounded-lg border transition-colors flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer ${
                      rev.id === selectedReview?.id
                        ? 'border-blue-700 bg-blue-50 text-blue-900'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {rev.status === 'completed' ? (
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700" />
                    ) : (
                      <Clock className="w-3.5 h-3.5 text-amber-600" />
                    )}
                    <span>{rev.submission?.blindAlias || `Submission #${rev.submissionId}`}</span>
                    <span className="text-slate-400">·</span>
                    <span className="font-mono tabular-nums">
                      {rev.status === 'completed' ? `${rev.totalScore}/100` : 'Pending'}
                    </span>
                  </button>
                ))}
              </div>

              {selectedReview?.submission && (
                <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                  <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 bg-slate-50">
                    <div>
                      <div className="text-sm font-semibold text-slate-900">
                        {selectedReview.submission.blindAlias} — Author Identity Redacted
                      </div>
                      <div className="text-xs text-slate-500">
                        {selectedReview.courseCode} · {selectedReview.assignmentTitle} ·{' '}
                        {selectedReview.submission.language.toUpperCase()}
                      </div>
                    </div>
                    <div className="text-xs font-mono tabular-nums text-slate-700">
                      Tests: {selectedReview.submission.passedTests}/
                      {selectedReview.submission.totalTests} ({selectedReview.submission.functionalScore}
                      %) · Complexity {selectedReview.submission.astSummary.cyclomaticComplexity}
                    </div>
                  </div>
                  <pre className="p-5 bg-slate-950 text-slate-100 font-mono text-xs leading-6 overflow-x-auto max-h-[460px]">
                    {selectedReview.submission.sourceCode}
                  </pre>
                </div>
              )}
            </div>

            {/* Right: OBE Rubric Form */}
            <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
              <div className="flex items-center justify-between border-b border-slate-200 pb-3">
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    OBE Evaluation Rubric
                  </h2>
                  <p className="text-xs text-slate-500">
                    Role: {selectedReview?.reviewerAlias} · Blind Peer Assessment
                  </p>
                </div>
                <div className="text-lg font-mono font-bold text-blue-700 tabular-nums">
                  {totalRubric} / 100
                </div>
              </div>

              <form onSubmit={handleSubmitRubric} className="space-y-4">
                {[
                  {
                    label: 'Correctness & Edge Cases',
                    value: correctness,
                    setter: setCorrectness,
                    hint: 'Handles boundary conditions and meets functional specification.',
                  },
                  {
                    label: 'Algorithmic Efficiency',
                    value: efficiency,
                    setter: setEfficiency,
                    hint: 'Time and space complexity relative to optimal asymptotic bound.',
                  },
                  {
                    label: 'Modularity & Structure',
                    value: modularity,
                    setter: setModularity,
                    hint: 'Clean function decomposition and low nesting depth.',
                  },
                  {
                    label: 'Documentation & Readability',
                    value: readability,
                    setter: setReadability,
                    hint: 'Intent-revealing naming, consistent formatting, and clarity.',
                  },
                ].map((criterion) => (
                  <div key={criterion.label} className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <label className="font-semibold text-slate-800">
                        {criterion.label}
                      </label>
                      <span className="font-mono font-semibold text-slate-900 tabular-nums">
                        {criterion.value} / 25
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={25}
                      value={criterion.value}
                      onChange={(e) => criterion.setter(Number(e.target.value))}
                      className="w-full accent-blue-700 cursor-pointer"
                    />
                    <p className="text-[11px] text-slate-500">{criterion.hint}</p>
                  </div>
                ))}

                <div className="space-y-1.5 pt-2 border-t border-slate-200">
                  <div className="flex items-center justify-between text-xs">
                    <label className="font-semibold text-slate-800">
                      Mandatory Engineering Feedback (PO-10)
                    </label>
                    <span className="font-mono text-slate-500 tabular-nums">
                      {feedback.trim().length} / 25 min chars
                    </span>
                  </div>
                  <textarea
                    rows={4}
                    required
                    value={feedback}
                    onChange={(e) => setFeedback(e.target.value)}
                    placeholder="Comment on asymptotic complexity, edge-case handling, and structural improvements..."
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                  />
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 transition-colors disabled:opacity-60 cursor-pointer"
                >
                  {submitting
                    ? 'Recording Review...'
                    : selectedReview?.status === 'completed'
                      ? 'Update Blind Review'
                      : 'Submit Double-Blind Review'}
                </button>
              </form>
            </div>
          </div>
        )
      ) : subTab === 'received' ? (
        receivedOnMine.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-600">
            No peer reviews have been completed on your submissions yet.
          </div>
        ) : (
          <div className="grid md:grid-cols-2 gap-5">
            {receivedOnMine.map((rev) => (
              <div
                key={rev.id}
                className="bg-white border border-slate-200 rounded-xl p-5 space-y-3"
              >
                <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                  <div>
                    <div className="text-sm font-semibold text-slate-900">
                      {rev.reviewerAlias} · {rev.assignmentTitle}
                    </div>
                    <div className="text-xs text-slate-500">{rev.obeTag}</div>
                  </div>
                  <div className="text-base font-mono font-bold text-blue-700 tabular-nums">
                    {rev.totalScore} / 100
                  </div>
                </div>
                <div className="grid grid-cols-4 gap-2 text-xs font-mono tabular-nums text-slate-700">
                  <div>Correct: {rev.correctnessScore}/25</div>
                  <div>Effic: {rev.efficiencyScore}/25</div>
                  <div>Modul: {rev.modularityScore}/25</div>
                  <div>Read: {rev.readabilityScore}/25</div>
                </div>
                <p className="text-sm text-slate-700 leading-relaxed">{rev.feedback}</p>
              </div>
            ))}
          </div>
        )
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Cohort Double-Blind Routing Queue
              </h2>
              <p className="text-xs text-slate-500">
                Verifies that every submission has two anonymous peer evaluators assigned.
              </p>
            </div>
            {assignment && (
              <button
                type="button"
                onClick={handleAutoRoute}
                disabled={routing}
                className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>
                  {routing ? 'Routing...' : `Auto-Route Missing Peers (${assignment.courseCode})`}
                </span>
              </button>
            )}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs text-slate-500">
                  <th className="py-2.5 pr-4 font-medium">Assignment</th>
                  <th className="py-2.5 pr-4 font-medium">Blind Submission</th>
                  <th className="py-2.5 pr-4 font-medium">Reviewer Alias</th>
                  <th className="py-2.5 pr-4 font-medium">Status</th>
                  <th className="py-2.5 pr-4 font-medium text-right">Score</th>
                  <th className="py-2.5 font-medium">PO-10 Critique</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {auditQueue.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-50">
                    <td className="py-3 pr-4 text-slate-900 font-medium">
                      {item.assignmentTitle}
                    </td>
                    <td className="py-3 pr-4 font-mono text-xs text-slate-700">
                      {item.submissionAlias}
                    </td>
                    <td className="py-3 pr-4 font-mono text-xs text-slate-700">
                      {item.reviewerAlias}
                    </td>
                    <td className="py-3 pr-4 text-xs">
                      <span
                        className={`font-medium ${
                          item.status === 'completed' ? 'text-emerald-700' : 'text-amber-700'
                        }`}
                      >
                        {item.status === 'completed' ? 'Completed' : 'Assigned'}
                      </span>
                    </td>
                    <td className="py-3 pr-4 text-right font-mono tabular-nums text-slate-900">
                      {item.totalScore !== null ? `${item.totalScore.toFixed(1)}` : '—'}
                    </td>
                    <td className="py-3 text-xs text-slate-600 max-w-md truncate">
                      {item.feedback || 'Awaiting peer review'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
