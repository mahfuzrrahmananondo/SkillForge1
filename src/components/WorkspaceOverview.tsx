import React, { useState } from 'react';
import { BookOpen, Check, Link2, Plus, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiRequest } from '../lib/api';
import { ClassroomImportModal } from './ClassroomImportModal';
import type { Assignment, AssignmentTestCase } from '../types/skillforge';

interface WorkspaceOverviewProps {
  assignments: Assignment[];
  selectedAssignmentId: number | null;
  onSelectAssignment: (id: number) => void;
  onOpenWorkbench: (id: number) => void;
  onAssignmentCreated: () => Promise<void>;
}

export function WorkspaceOverview({
  assignments,
  selectedAssignmentId,
  onSelectAssignment,
  onOpenWorkbench,
  onAssignmentCreated,
}: WorkspaceOverviewProps) {
  const { profile, getToken } = useAuth();
  const isStaff = profile && ['instructor', 'admin'].includes(profile.role);

  const [showCreate, setShowCreate] = useState(false);
  const [showClassroom, setShowClassroom] = useState(false);
  const [copiedId, setCopiedId] = useState<number | null>(null);
  const [title, setTitle] = useState('');
  const [courseCode, setCourseCode] = useState('SE-302');
  const [language, setLanguage] = useState<'python' | 'javascript' | 'cpp' | 'c'>('python');
  const [description, setDescription] = useState('');
  const [starterCode, setStarterCode] = useState(
    'import sys\n\ndef solve():\n    data = sys.stdin.read().strip()\n    print(data)\n\nif __name__ == "__main__":\n    solve()'
  );
  const [dueDate, setDueDate] = useState('2026-12-30');
  const [weightTest, setWeightTest] = useState(0.5);
  const [weightPlagiarism, setWeightPlagiarism] = useState(0.25);
  const [weightPeer, setWeightPeer] = useState(0.25);
  const [testCases, setTestCases] = useState<AssignmentTestCase[]>([
    {
      id: 'tc-1',
      name: 'Public Sample Case',
      input: 'hello',
      expectedOutput: 'hello',
      isHidden: false,
    },
    {
      id: 'tc-2',
      name: 'Hidden Boundary Case',
      input: 'skillforge',
      expectedOutput: 'skillforge',
      isHidden: true,
    },
  ]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleAddTestCase = () => {
    setTestCases((prev) => [
      ...prev,
      {
        id: `tc-${prev.length + 1}`,
        name: `Test Case ${prev.length + 1}`,
        input: '',
        expectedOutput: '',
        isHidden: true,
      },
    ]);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const sum = weightTest + weightPlagiarism + weightPeer;
    if (Math.abs(sum - 1) > 0.02) {
      setError(`Weights w1 + w2 + w3 must equal 1.00 (currently ${sum.toFixed(2)}).`);
      return;
    }

    setSubmitting(true);
    try {
      const token = await getToken();
      await apiRequest('/api/assignments', token, {
        method: 'POST',
        body: JSON.stringify({
          title,
          courseCode,
          language,
          description,
          starterCode,
          dueDate,
          weightTest,
          weightPlagiarism,
          weightPeer,
          plagiarismThreshold: 70,
          testCases,
        }),
      });
      setShowCreate(false);
      setTitle('');
      setDescription('');
      await onAssignmentCreated();
    } catch (err: any) {
      setError(err.message || 'Failed to create assignment');
    } finally {
      setSubmitting(false);
    }
  };

  const selected =
    assignments.find((a) => a.id === selectedAssignmentId) ?? assignments[0] ?? null;

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-5">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <span>Software Engineering Lab</span>
            <span aria-hidden="true">·</span>
            <span>{profile?.batch || 'Batch 61[E]'}</span>
            <span aria-hidden="true">·</span>
            <span>{assignments.length} Active Lab Assignments</span>
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Course Assignments &amp; Evaluation Architecture
          </h1>
        </div>

        {isStaff && (
          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setShowClassroom(true)}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <BookOpen className="w-4 h-4 text-blue-700" />
              <span>Import from Classroom</span>
            </button>
            <button
              type="button"
              onClick={() => setShowCreate(true)}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>New Assignment</span>
            </button>
          </div>
        )}
      </div>

      {/* Assignment List */}
      <div className="grid lg:grid-cols-3 gap-5">
        {assignments.map((assign) => {
          const isSelected = selected?.id === assign.id;
          return (
            <div
              key={assign.id}
              onClick={() => onSelectAssignment(assign.id)}
              className={`bg-white border rounded-xl p-5 flex flex-col justify-between gap-4 cursor-pointer transition-colors ${
                isSelected
                  ? 'border-blue-700 ring-1 ring-blue-700/15'
                  : 'border-slate-200 hover:border-slate-300'
              }`}
            >
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                  <span>
                    {assign.courseCode} · {assign.language.toUpperCase()}
                  </span>
                  <span className="font-mono tabular-nums">Due {assign.dueDate}</span>
                </div>
                <h2 className="text-base font-semibold text-slate-900 leading-snug">
                  {assign.title}
                </h2>
                <p className="text-sm text-slate-600 line-clamp-3 leading-relaxed">
                  {assign.description}
                </p>
              </div>

              <div className="pt-4 border-t border-slate-100 flex items-center justify-between gap-2">
                <div className="text-xs text-slate-600 font-mono tabular-nums truncate">
                  {assign.stats.submissionCount} submissions
                  {assign.stats.flaggedCount > 0 && (
                    <span className="text-red-700 font-medium">
                      {' '}
                      · {assign.stats.flaggedCount} flagged
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={async (e) => {
                      e.stopPropagation();
                      const url = `${window.location.origin}/?lab=${assign.id}&tab=workbench`;
                      await navigator.clipboard.writeText(url);
                      setCopiedId(assign.id);
                      setTimeout(() => setCopiedId((c) => (c === assign.id ? null : c)), 2000);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    title="Copy shareable student invite link"
                  >
                    {copiedId === assign.id ? (
                      <Check className="w-3.5 h-3.5 text-emerald-700" />
                    ) : (
                      <Link2 className="w-3.5 h-3.5 text-slate-500" />
                    )}
                    <span>{copiedId === assign.id ? 'Copied' : 'Share Link'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onOpenWorkbench(assign.id);
                    }}
                    className="px-3 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Open Workbench
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Mathematical Formulation & OBE Alignment */}
      <div className="grid lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div className="space-y-1">
            <h3 className="text-base font-semibold text-slate-900">
              Composite Grade &amp; AST Formulation
            </h3>
            <p className="text-xs text-slate-500">
              Live weighting configured for {selected ? selected.courseCode : 'SE-302'}
            </p>
          </div>

          <div className="space-y-4 text-sm text-slate-700">
            <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-2">
              <div className="text-xs font-medium text-slate-500">
                Composite Grade Equation
              </div>
              <div className="font-mono text-xs sm:text-sm text-slate-900 leading-relaxed tabular-nums">
                G = ({selected ? selected.weightTest.toFixed(2) : '0.50'} × Test Score) + (
                {selected ? selected.weightPlagiarism.toFixed(2) : '0.25'} × (100 − AST
                Similarity)) + ({selected ? selected.weightPeer.toFixed(2) : '0.25'} × Peer
                Review Avg)
              </div>
            </div>

            <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-2">
              <div className="text-xs font-medium text-slate-500">
                Jaccard AST Similarity Index
              </div>
              <div className="font-mono text-xs sm:text-sm text-slate-900 leading-relaxed tabular-nums">
                Similarity = (|Tokens(A) ∩ Tokens(B)| / |Tokens(A) ∪ Tokens(B)|) × 100%
              </div>
              <div className="text-xs text-slate-600">
                Flag threshold: <span className="font-mono font-medium text-red-700">&gt; {selected?.plagiarismThreshold ?? 70}%</span> structural overlap
              </div>
            </div>
          </div>
        </div>

        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="space-y-1">
            <h3 className="text-base font-semibold text-slate-900">
              Outcome-Based Education (OBE) Mapping &amp; System Benchmark
            </h3>
            <p className="text-xs text-slate-500">
              Academic alignment across Software Engineering Lab program outcomes
            </p>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs text-slate-500">
                  <th className="py-2.5 pr-4 font-medium">PO Category</th>
                  <th className="py-2.5 pr-4 font-medium">Program Outcome</th>
                  <th className="py-2.5 font-medium">SkillForge Implementation</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-700">
                <tr>
                  <td className="py-3 pr-4 font-medium text-slate-900 whitespace-nowrap">
                    PO-2: Problem Analysis
                  </td>
                  <td className="py-3 pr-4">
                    Analyze complex engineering problems and evaluate solutions.
                  </td>
                  <td className="py-3">
                    Automated static code linting, cyclomatic complexity, and runtime profiling.
                  </td>
                </tr>
                <tr>
                  <td className="py-3 pr-4 font-medium text-slate-900 whitespace-nowrap">
                    PO-3: Design / Dev
                  </td>
                  <td className="py-3 pr-4">
                    Design architectures meeting academic operational requirements.
                  </td>
                  <td className="py-3">
                    Decoupled isolated execution runner, AST tokenizer, and PostgreSQL persistence.
                  </td>
                </tr>
                <tr>
                  <td className="py-3 pr-4 font-medium text-slate-900 whitespace-nowrap">
                    PO-10: Communication
                  </td>
                  <td className="py-3 pr-4">
                    Communicate effectively through written code reviews.
                  </td>
                  <td className="py-3">
                    Double-blind peer review rubric engine with mandatory constructive feedback.
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Create Assignment Modal */}
      {showCreate && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-2xl max-h-[90vh] overflow-y-auto p-6 space-y-5">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h2 className="text-lg font-semibold text-slate-900">
                Create Lab Assignment
              </h2>
              <button
                onClick={() => setShowCreate(false)}
                className="p-1.5 text-slate-500 hover:text-slate-800 rounded-md cursor-pointer"
                aria-label="Close modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreate} className="space-y-4">
              {error && (
                <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">
                  {error}
                </div>
              )}

              <div className="grid sm:grid-cols-3 gap-4">
                <div className="sm:col-span-2 space-y-1">
                  <label className="block text-xs font-medium text-slate-700">
                    Assignment Title
                  </label>
                  <input
                    type="text"
                    required
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Lab 04: Dijkstra Shortest Path"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-700">
                    Course Code
                  </label>
                  <input
                    type="text"
                    required
                    value={courseCode}
                    onChange={(e) => setCourseCode(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                  />
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-700">
                    Target Language
                  </label>
                  <select
                    value={language}
                    onChange={(e) => setLanguage(e.target.value as any)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-blue-700"
                  >
                    <option value="python">Python 3</option>
                    <option value="javascript">JavaScript (Node.js)</option>
                    <option value="cpp">C++ 17 (g++)</option>
                    <option value="c">C (gcc)</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-700">
                    Due Date
                  </label>
                  <input
                    type="date"
                    required
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-medium text-slate-700">
                  Problem Specification
                </label>
                <textarea
                  required
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Describe stdin/stdout contract, constraints, and algorithmic requirements..."
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-medium text-slate-700">
                  Starter Code Template
                </label>
                <textarea
                  rows={4}
                  value={starterCode}
                  onChange={(e) => setStarterCode(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                />
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-700">
                    Test Weight (w1)
                  </label>
                  <input
                    type="number"
                    step="0.05"
                    min="0"
                    max="1"
                    value={weightTest}
                    onChange={(e) => setWeightTest(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-700">
                    AST Integrity (w2)
                  </label>
                  <input
                    type="number"
                    step="0.05"
                    min="0"
                    max="1"
                    value={weightPlagiarism}
                    onChange={(e) => setWeightPlagiarism(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-700">
                    Peer Review (w3)
                  </label>
                  <input
                    type="number"
                    step="0.05"
                    min="0"
                    max="1"
                    value={weightPeer}
                    onChange={(e) => setWeightPeer(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="space-y-2 border-t border-slate-200 pt-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-800">
                    Unit Test Suite ({testCases.length} cases)
                  </span>
                  <button
                    type="button"
                    onClick={handleAddTestCase}
                    className="text-xs font-medium text-blue-700 hover:underline cursor-pointer"
                  >
                    + Add Test Case
                  </button>
                </div>

                <div className="space-y-2">
                  {testCases.map((tc, idx) => (
                    <div
                      key={tc.id}
                      className="grid sm:grid-cols-12 gap-2 p-2.5 bg-slate-50 border border-slate-200 rounded-lg items-center"
                    >
                      <input
                        type="text"
                        value={tc.name}
                        onChange={(e) => {
                          const next = [...testCases];
                          next[idx] = { ...tc, name: e.target.value };
                          setTestCases(next);
                        }}
                        placeholder="Case name"
                        className="sm:col-span-3 px-2 py-1.5 text-xs border border-slate-300 rounded bg-white"
                      />
                      <input
                        type="text"
                        value={tc.input}
                        onChange={(e) => {
                          const next = [...testCases];
                          next[idx] = { ...tc, input: e.target.value };
                          setTestCases(next);
                        }}
                        placeholder="stdin"
                        className="sm:col-span-4 px-2 py-1.5 text-xs font-mono border border-slate-300 rounded bg-white"
                      />
                      <input
                        type="text"
                        value={tc.expectedOutput}
                        onChange={(e) => {
                          const next = [...testCases];
                          next[idx] = { ...tc, expectedOutput: e.target.value };
                          setTestCases(next);
                        }}
                        placeholder="expected stdout"
                        className="sm:col-span-3 px-2 py-1.5 text-xs font-mono border border-slate-300 rounded bg-white"
                      />
                      <label className="sm:col-span-2 flex items-center gap-1.5 text-xs text-slate-700">
                        <input
                          type="checkbox"
                          checked={tc.isHidden}
                          onChange={(e) => {
                            const next = [...testCases];
                            next[idx] = { ...tc, isHidden: e.target.checked };
                            setTestCases(next);
                          }}
                        />
                        <span>Hidden</span>
                      </label>
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex justify-end gap-3 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setShowCreate(false)}
                  className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 text-sm font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-60 cursor-pointer"
                >
                  {submitting ? 'Saving...' : 'Publish Assignment'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showClassroom && (
        <ClassroomImportModal
          onClose={() => setShowClassroom(false)}
          onImported={onAssignmentCreated}
        />
      )}
    </div>
  );
}
