import { useEffect, useState } from 'react';
import { Download, ExternalLink, FileSpreadsheet, SlidersHorizontal, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiRequest } from '../lib/api';
import { exportGradebookToGoogleSheet } from '../lib/workspaceApi';
import type { Assignment, Submission } from '../types/skillforge';

interface GradebookViewProps {
  assignment: Assignment | null;
  onWeightsUpdated: () => Promise<void>;
}

export function GradebookView({ assignment, onWeightsUpdated }: GradebookViewProps) {
  const { profile, getToken, workspaceToken, connectWorkspace, clearWorkspaceToken } = useAuth();
  const isStaff = profile && ['instructor', 'admin'].includes(profile.role);

  const [submissions, setSubmissions] = useState<Submission[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saveMsg, setSaveMsg] = useState<string | null>(null);
  const [showSheetsConfirm, setShowSheetsConfirm] = useState(false);
  const [exportingSheet, setExportingSheet] = useState(false);
  const [exportedSheetUrl, setExportedSheetUrl] = useState<string | null>(null);

  const [w1, setW1] = useState(0.5);
  const [w2, setW2] = useState(0.25);
  const [w3, setW3] = useState(0.25);
  const [threshold, setThreshold] = useState(70);
  const [savingWeights, setSavingWeights] = useState(false);

  const loadGradebook = async () => {
    if (!assignment) return;
    setLoading(true);
    setError(null);
    try {
      const token = await getToken();
      const data = await apiRequest<{ submissions: Submission[] }>(
        `/api/assignments/${assignment.id}/submissions`,
        token
      );
      setSubmissions(data.submissions);
    } catch (err: any) {
      setError(err.message || 'Failed to load gradebook');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!assignment) return;
    setW1(assignment.weightTest);
    setW2(assignment.weightPlagiarism);
    setW3(assignment.weightPeer);
    setThreshold(assignment.plagiarismThreshold);
    setSaveMsg(null);
    loadGradebook();
  }, [assignment?.id]);

  if (!assignment) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-600">
        Select an assignment to inspect the composite gradebook.
      </div>
    );
  }

  const handleSaveWeights = async () => {
    setError(null);
    setSaveMsg(null);
    const sum = w1 + w2 + w3;
    if (Math.abs(sum - 1) > 0.02) {
      setError(`Weights w1 + w2 + w3 must equal 1.00 (currently ${sum.toFixed(2)}).`);
      return;
    }

    setSavingWeights(true);
    try {
      const token = await getToken();
      await apiRequest(`/api/assignments/${assignment.id}/weights`, token, {
        method: 'PATCH',
        body: JSON.stringify({
          weightTest: w1,
          weightPlagiarism: w2,
          weightPeer: w3,
          plagiarismThreshold: threshold,
        }),
      });
      setSaveMsg('Composite grade weights updated and cohort grades recalculated.');
      await onWeightsUpdated();
      await loadGradebook();
    } catch (err: any) {
      setError(err.message || 'Failed to save weights');
    } finally {
      setSavingWeights(false);
    }
  };

  const handleExportCsv = () => {
    const headers = [
      'Student Name',
      'Student ID',
      'Blind Alias',
      'Language',
      'Functional Test Score (%)',
      'Max AST Similarity (%)',
      'Integrity Score (100 - P)',
      'Peer Review Avg (%)',
      'Composite Grade (G)',
      'Plagiarism Status',
      'Execution Time (ms)',
    ];
    const rows = submissions.map((s) => [
      `"${s.authorName.replace(/"/g, '""')}"`,
      s.authorStudentId,
      s.blindAlias,
      s.language,
      s.functionalScore.toFixed(1),
      s.maxPlagiarismIndex.toFixed(1),
      (100 - s.maxPlagiarismIndex).toFixed(1),
      s.peerReviewAverage !== null ? s.peerReviewAverage.toFixed(1) : 'Pending',
      s.compositeGrade.toFixed(1),
      s.isFlaggedPlagiarism ? 'Flagged' : 'Verified',
      s.executionTimeMs.toFixed(1),
    ]);
    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `skillforge_${assignment.courseCode.toLowerCase()}_gradebook.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleConfirmSheetsExport = async () => {
    setError(null);
    setExportedSheetUrl(null);
    setExportingSheet(true);
    try {
      let token = workspaceToken;
      if (!token) {
        token = await connectWorkspace();
      }
      if (!token) {
        setExportingSheet(false);
        return;
      }

      const result = await exportGradebookToGoogleSheet(token, assignment, submissions);
      setExportedSheetUrl(result.spreadsheetUrl);
      setShowSheetsConfirm(false);
      setSaveMsg('Composite gradebook exported to Google Sheets.');
    } catch (err: any) {
      if (err.message === 'WORKSPACE_AUTH_REQUIRED') {
        clearWorkspaceToken();
        setError('Google Sheets authorization expired. Please click Confirm & Export again to reconnect.');
      } else {
        setError(err.message || 'Failed to export gradebook to Google Sheets.');
      }
    } finally {
      setExportingSheet(false);
    }
  };

  const avgTest =
    submissions.length > 0
      ? submissions.reduce((a, s) => a + s.functionalScore, 0) / submissions.length
      : 0;
  const avgComposite =
    submissions.length > 0
      ? submissions.reduce((a, s) => a + s.compositeGrade, 0) / submissions.length
      : 0;
  const flaggedCount = submissions.filter((s) => s.isFlaggedPlagiarism).length;

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <span>{assignment.courseCode}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              G = ({assignment.weightTest.toFixed(2)}×T) + ({assignment.weightPlagiarism.toFixed(2)}×(100−P)) + ({assignment.weightPeer.toFixed(2)}×R)
            </span>
          </div>
          <h1 className="text-xl font-bold text-slate-900">
            Composite Gradebook — {assignment.title}
          </h1>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => setShowSheetsConfirm(true)}
            disabled={submissions.length === 0}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <FileSpreadsheet className="w-4 h-4" />
            <span>Export to Google Sheets</span>
          </button>

          <button
            type="button"
            onClick={handleExportCsv}
            disabled={submissions.length === 0}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>Export CSV</span>
          </button>
        </div>
      </div>

      {/* Summary KPI Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Cohort Submissions</div>
          <div className="text-2xl font-mono font-bold text-slate-900 tabular-nums mt-1">
            {submissions.length}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Mean Functional Score</div>
          <div className="text-2xl font-mono font-bold text-slate-900 tabular-nums mt-1">
            {avgTest.toFixed(1)}%
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">AST Plagiarism Flags</div>
          <div
            className={`text-2xl font-mono font-bold tabular-nums mt-1 ${
              flaggedCount > 0 ? 'text-red-700' : 'text-emerald-700'
            }`}
          >
            {flaggedCount}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Mean Composite Grade</div>
          <div className="text-2xl font-mono font-bold text-blue-700 tabular-nums mt-1">
            {avgComposite.toFixed(1)}
          </div>
        </div>
      </div>

      {error && (
        <div className="p-4 bg-red-50 border border-red-200 rounded-xl text-sm text-red-700">
          {error}
        </div>
      )}
      {saveMsg && (
        <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-xl text-sm text-emerald-800 flex flex-wrap items-center justify-between gap-3">
          <span>{saveMsg}</span>
          {exportedSheetUrl && (
            <a
              href={exportedSheetUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 font-semibold text-emerald-900 underline whitespace-nowrap"
            >
              <span>Open Google Sheet</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          )}
        </div>
      )}

      {/* Instructor Weight Configuration */}
      {isStaff && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <SlidersHorizontal className="w-4 h-4 text-blue-700" />
              <span>Composite Weight &amp; Threshold Calibration</span>
            </div>
            <div className="text-xs font-mono tabular-nums text-slate-600">
              Weight Sum:{' '}
              <span
                className={
                  Math.abs(w1 + w2 + w3 - 1) <= 0.02
                    ? 'text-emerald-700 font-semibold'
                    : 'text-red-700 font-semibold'
                }
              >
                {(w1 + w2 + w3).toFixed(2)}
              </span>{' '}
              (required 1.00)
            </div>
          </div>

          <div className="grid sm:grid-cols-4 gap-4 items-end">
            <div className="space-y-1">
              <label className="block text-xs font-medium text-slate-700">
                Functional Tests (w1): <span className="font-mono">{w1.toFixed(2)}</span>
              </label>
              <input
                type="number"
                step="0.05"
                min="0"
                max="1"
                value={w1}
                onChange={(e) => setW1(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg"
              />
            </div>
            <div className="space-y-1">
              <label className="block text-xs font-medium text-slate-700">
                AST Integrity (w2): <span className="font-mono">{w2.toFixed(2)}</span>
              </label>
              <input
                type="number"
                step="0.05"
                min="0"
                max="1"
                value={w2}
                onChange={(e) => setW2(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg"
              />
            </div>
            <div className="space-y-1">
              <label className="block text-xs font-medium text-slate-700">
                Peer Review (w3): <span className="font-mono">{w3.toFixed(2)}</span>
              </label>
              <input
                type="number"
                step="0.05"
                min="0"
                max="1"
                value={w3}
                onChange={(e) => setW3(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg"
              />
            </div>
            <div className="space-y-1">
              <label className="block text-xs font-medium text-slate-700">
                AST Flag Threshold (%)
              </label>
              <input
                type="number"
                min="30"
                max="95"
                value={threshold}
                onChange={(e) => setThreshold(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="button"
              onClick={handleSaveWeights}
              disabled={savingWeights}
              className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {savingWeights ? 'Recalculating...' : 'Save & Recalculate Cohort Grades'}
            </button>
          </div>
        </div>
      )}

      {/* High-Density Gradebook Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {loading ? (
          <div className="p-8 space-y-3">
            <div className="h-5 w-48 bg-slate-100 rounded animate-pulse" />
            <div className="h-36 w-full bg-slate-100 rounded animate-pulse" />
          </div>
        ) : submissions.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            No submissions recorded for this assignment yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs text-slate-500">
                  <th className="py-3 px-4 font-medium">Student / Alias</th>
                  <th className="py-3 px-4 font-medium">Student ID</th>
                  <th className="py-3 px-4 font-medium text-right">Tests (T)</th>
                  <th className="py-3 px-4 font-medium text-right">AST Overlap (P)</th>
                  <th className="py-3 px-4 font-medium text-right">Integrity (100−P)</th>
                  <th className="py-3 px-4 font-medium text-right">Peer Avg (R)</th>
                  <th className="py-3 px-4 font-medium text-right">Runtime</th>
                  <th className="py-3 px-4 font-medium text-right">Composite (G)</th>
                  <th className="py-3 px-4 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {submissions.map((sub) => (
                  <tr key={sub.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4 font-medium text-slate-900 whitespace-nowrap">
                      {sub.authorName}
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-slate-600 tabular-nums">
                      {sub.authorStudentId}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-900">
                      {sub.functionalScore.toFixed(1)}%
                    </td>
                    <td
                      className={`py-3 px-4 text-right font-mono tabular-nums ${
                        sub.isFlaggedPlagiarism
                          ? 'text-red-700 font-semibold'
                          : 'text-slate-700'
                      }`}
                    >
                      {sub.maxPlagiarismIndex.toFixed(1)}%
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                      {(100 - sub.maxPlagiarismIndex).toFixed(1)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                      {sub.peerReviewAverage !== null
                        ? `${sub.peerReviewAverage.toFixed(1)}%`
                        : 'Pending'}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-xs tabular-nums text-slate-500">
                      {sub.executionTimeMs.toFixed(1)} ms
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-bold tabular-nums text-blue-700">
                      {sub.compositeGrade.toFixed(1)}
                    </td>
                    <td className="py-3 px-4 text-xs whitespace-nowrap">
                      {sub.isFlaggedPlagiarism ? (
                        <span className="font-semibold text-red-700">Flagged (&gt;{assignment.plagiarismThreshold}%)</span>
                      ) : (
                        <span className="font-medium text-emerald-700">Verified</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Mandatory Confirmation Modal before creating Google Sheets file */}
      {showSheetsConfirm && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h2 className="text-base font-semibold text-slate-900">
                Confirm Google Sheets Export
              </h2>
              <button
                type="button"
                onClick={() => setShowSheetsConfirm(false)}
                className="p-1 text-slate-500 hover:text-slate-800 cursor-pointer"
                aria-label="Cancel export"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-sm text-slate-600 leading-relaxed">
              This will create a new Google Sheets spreadsheet in your Google Drive titled{' '}
              <span className="font-medium text-slate-900">
                &ldquo;SkillForge Gradebook — {assignment.courseCode}: {assignment.title}&rdquo;
              </span>{' '}
              and populate it with <span className="font-mono font-semibold">{submissions.length}</span>{' '}
              graded submission row(s).
            </p>
            <div className="flex justify-end gap-2.5 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setShowSheetsConfirm(false)}
                className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmSheetsExport}
                disabled={exportingSheet}
                className="px-4 py-2 text-sm font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-60 cursor-pointer"
              >
                {exportingSheet ? 'Creating Sheet...' : 'Confirm & Export'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
