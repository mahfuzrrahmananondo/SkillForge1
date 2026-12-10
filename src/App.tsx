import { useCallback, useEffect, useState } from 'react';
import { Check, Link2, LogOut } from 'lucide-react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { apiRequest } from './lib/api';
import { SignInView } from './components/SignInView';
import { WorkspaceOverview } from './components/WorkspaceOverview';
import { CodeWorkbench } from './components/CodeWorkbench';
import { PlagiarismInspector } from './components/PlagiarismInspector';
import { PeerReviewStudio } from './components/PeerReviewStudio';
import { GradebookView } from './components/GradebookView';
import type { Assignment, UserRole } from './types/skillforge';

type TabKey = 'overview' | 'workbench' | 'plagiarism' | 'peer-review' | 'gradebook';

function AuthenticatedWorkspace() {
  const { profile, signOut, getToken, updateProfile } = useAuth();
  const [activeTab, setActiveTab] = useState<TabKey>(() => {
    const params = new URLSearchParams(window.location.search);
    const t = params.get('tab') as TabKey | null;
    if (t && ['overview', 'workbench', 'plagiarism', 'peer-review', 'gradebook'].includes(t)) {
      return t;
    }
    return 'overview';
  });
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [selectedAssignmentId, setSelectedAssignmentId] = useState<number | null>(() => {
    const params = new URLSearchParams(window.location.search);
    const lab = Number(params.get('lab'));
    return Number.isFinite(lab) && lab > 0 ? lab : null;
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [switchingRole, setSwitchingRole] = useState(false);
  const [copiedLabLink, setCopiedLabLink] = useState(false);

  const loadAssignments = useCallback(async () => {
    setError(null);
    try {
      const token = await getToken();
      const data = await apiRequest<{ assignments: Assignment[] }>(
        '/api/assignments',
        token
      );
      setAssignments(data.assignments);
      setSelectedAssignmentId((prev) =>
        prev && data.assignments.some((a) => a.id === prev)
          ? prev
          : data.assignments[0]?.id ?? null
      );
    } catch (err: any) {
      setError(err.message || 'Unable to load course assignments.');
    } finally {
      setLoading(false);
    }
  }, [getToken]);

  useEffect(() => {
    loadAssignments();
  }, [loadAssignments]);

  const handleRoleChange = async (role: UserRole) => {
    setSwitchingRole(true);
    try {
      await updateProfile({ role });
    } finally {
      setSwitchingRole(false);
    }
  };

  const selectedAssignment =
    assignments.find((a) => a.id === selectedAssignmentId) ?? assignments[0] ?? null;

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      {/* Strict 3-zone Top Bar Contract */}
      <header className="bg-white border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-6 py-3.5 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={() => setActiveTab('overview')}
            className="text-xl font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 font-display cursor-pointer"
          >
            SkillForge
          </button>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium">
            {(
              [
                { id: 'overview', label: 'Overview' },
                { id: 'workbench', label: 'Workbench' },
                { id: 'plagiarism', label: 'AST Plagiarism' },
                { id: 'peer-review', label: 'Peer Review' },
                { id: 'gradebook', label: 'Gradebook' },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`py-1 transition-colors whitespace-nowrap shrink-0 border-b-2 cursor-pointer ${
                  activeTab === item.id
                    ? 'text-blue-700 border-blue-700'
                    : 'text-slate-600 border-transparent hover:text-slate-900'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>

          <button
            type="button"
            onClick={signOut}
            className="inline-flex items-center gap-2 px-3.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign out</span>
          </button>
        </div>

        {/* Mobile Nav Row */}
        <div className="md:hidden border-t border-slate-100 px-4 py-2 flex items-center gap-4 overflow-x-auto text-xs font-medium">
          {(
            [
              { id: 'overview', label: 'Overview' },
              { id: 'workbench', label: 'Workbench' },
              { id: 'plagiarism', label: 'AST Plagiarism' },
              { id: 'peer-review', label: 'Peer Review' },
              { id: 'gradebook', label: 'Gradebook' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`py-1 whitespace-nowrap shrink-0 ${
                activeTab === item.id ? 'text-blue-700 font-semibold' : 'text-slate-600'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </header>

      {/* Workspace Context Toolbar (Assignment + RBAC Role Switcher) */}
      <div className="bg-white border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-6 py-2.5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <label
              htmlFor="active-assignment"
              className="text-xs font-medium text-slate-500 whitespace-nowrap"
            >
              Active Lab:
            </label>
            <select
              id="active-assignment"
              value={selectedAssignment?.id ?? ''}
              onChange={(e) => setSelectedAssignmentId(Number(e.target.value))}
              className="text-xs font-medium text-slate-900 bg-slate-50 border border-slate-200 rounded-md px-2.5 py-1.5 max-w-xs sm:max-w-md truncate focus:outline-none focus:border-blue-700"
            >
              {assignments.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.courseCode} — {a.title}
                </option>
              ))}
            </select>
            {selectedAssignment && (
              <button
                type="button"
                onClick={async () => {
                  const url = `${window.location.origin}/?lab=${selectedAssignment.id}&tab=${activeTab}`;
                  await navigator.clipboard.writeText(url);
                  setCopiedLabLink(true);
                  setTimeout(() => setCopiedLabLink(false), 2000);
                }}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
                title="Copy direct shareable link to this lab"
              >
                {copiedLabLink ? (
                  <Check className="w-3.5 h-3.5 text-emerald-700" />
                ) : (
                  <Link2 className="w-3.5 h-3.5 text-slate-500" />
                )}
                <span>{copiedLabLink ? 'Link Copied' : 'Copy Lab Link'}</span>
              </button>
            )}
          </div>

          <div className="flex items-center gap-3 flex-wrap">
            <span className="text-xs text-slate-500 hidden sm:inline">
              {profile?.displayName} · {profile?.email}
            </span>
            <div className="flex items-center gap-1 p-0.5 bg-slate-100 rounded-md">
              {(['student', 'instructor', 'admin'] as const).map((roleOption) => (
                <button
                  key={roleOption}
                  type="button"
                  disabled={switchingRole}
                  onClick={() => handleRoleChange(roleOption)}
                  className={`px-2.5 py-1 text-xs font-medium rounded transition-colors capitalize whitespace-nowrap shrink-0 cursor-pointer ${
                    profile?.role === roleOption
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {roleOption}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Main Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-6 py-8">
        {error && (
          <div className="mb-6 p-4 bg-red-50 border border-red-200 rounded-xl text-sm text-red-700">
            {error}
          </div>
        )}

        {loading ? (
          <div className="space-y-4">
            <div className="h-24 bg-white border border-slate-200 rounded-xl animate-pulse" />
            <div className="h-64 bg-white border border-slate-200 rounded-xl animate-pulse" />
          </div>
        ) : (
          <>
            {activeTab === 'overview' && (
              <WorkspaceOverview
                assignments={assignments}
                selectedAssignmentId={selectedAssignment?.id ?? null}
                onSelectAssignment={(id) => setSelectedAssignmentId(id)}
                onOpenWorkbench={(id) => {
                  setSelectedAssignmentId(id);
                  setActiveTab('workbench');
                }}
                onAssignmentCreated={loadAssignments}
              />
            )}

            {activeTab === 'workbench' && (
              <CodeWorkbench
                assignment={selectedAssignment}
                onSubmissionComplete={loadAssignments}
              />
            )}

            {activeTab === 'plagiarism' && (
              <PlagiarismInspector assignment={selectedAssignment} />
            )}

            {activeTab === 'peer-review' && (
              <PeerReviewStudio
                assignment={selectedAssignment}
                onReviewSubmitted={loadAssignments}
              />
            )}

            {activeTab === 'gradebook' && (
              <GradebookView
                assignment={selectedAssignment}
                onWeightsUpdated={loadAssignments}
              />
            )}
          </>
        )}
      </main>

      <footer className="border-t border-slate-200 bg-white">
        <div className="max-w-7xl mx-auto px-6 py-4 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-500">
          <span>SkillForge Academic Platform · Software Engineering Lab (Batch 61[E])</span>
          <span>Mahfuzur Rahman · Suchita Biswas · Md Rahim Ahmmed · Sunit Mondol</span>
        </div>
      </footer>
    </div>
  );
}

function AppShell() {
  const { firebaseUser, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="text-sm font-medium text-slate-600">
          Initializing SkillForge workspace...
        </div>
      </div>
    );
  }

  return firebaseUser ? <AuthenticatedWorkspace /> : <SignInView />;
}

export default function App() {
  return (
    <AuthProvider>
      <AppShell />
    </AuthProvider>
  );
}
