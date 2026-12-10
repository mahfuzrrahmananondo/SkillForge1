import { useState } from 'react';
import { ArrowRight, Code2, GitCompareArrows, Users } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export function SignInView() {
  const { signIn, authError } = useAuth();
  const [imgFailed, setImgFailed] = useState(false);
  const [signingIn, setSigningIn] = useState(false);

  const handleSignIn = async () => {
    setSigningIn(true);
    try {
      await signIn();
    } finally {
      setSigningIn(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <header className="border-b border-slate-200 bg-white">
        <div className="max-w-6xl mx-auto px-6 py-4 flex items-center justify-between gap-8">
          <span className="text-xl font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 font-display">
            SkillForge
          </span>
          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
            <a href="#pipeline" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
              Execution Runner
            </a>
            <a href="#pipeline" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
              AST Plagiarism
            </a>
            <a href="#pipeline" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
              Peer Review
            </a>
            <a href="#pipeline" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
              OBE Gradebook
            </a>
          </nav>
          <button
            onClick={handleSignIn}
            disabled={signingIn}
            className="inline-flex items-center gap-2.5 px-4 py-2 text-sm font-medium text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 disabled:opacity-60 cursor-pointer"
          >
            <svg className="w-4 h-4 shrink-0" viewBox="0 0 48 48" aria-hidden="true">
              <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
              <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
              <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
              <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
            </svg>
            <span>{signingIn ? 'Signing in...' : 'Sign in with Google'}</span>
          </button>
        </div>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto px-6 py-12 lg:py-16 flex flex-col justify-center">
        <div className="grid lg:grid-cols-12 gap-10 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-between space-y-8">
            <div className="space-y-5">
              <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
                <span>Software Engineering Lab</span>
                <span aria-hidden="true">·</span>
                <span>Batch 61[E]</span>
                <span aria-hidden="true">·</span>
                <span>Academic Code Evaluation</span>
              </div>

              <h1
                className="text-4xl lg:text-5xl font-bold tracking-tight text-slate-900 leading-tight"
                style={{ textWrap: 'balance' }}
              >
                Automated code evaluation, AST integrity, and blind peer review.
              </h1>

              <p className="text-base text-slate-600 leading-relaxed max-w-xl">
                SkillForge replaces manual grading queues with isolated multi-language unit test
                execution, structural Abstract Syntax Tree similarity indexing, and double-blind
                peer rubrics backed by PostgreSQL.
              </p>

              {authError && (
                <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">
                  {authError}
                </div>
              )}

              <div className="pt-2">
                <button
                  onClick={handleSignIn}
                  disabled={signingIn}
                  className="inline-flex items-center gap-3 px-5 py-3 text-sm font-semibold text-slate-900 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 shadow-xs transition-colors whitespace-nowrap shrink-0 disabled:opacity-60 cursor-pointer"
                >
                  <svg className="w-5 h-5 shrink-0" viewBox="0 0 48 48" aria-hidden="true">
                    <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
                    <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
                    <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
                    <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
                  </svg>
                  <span>{signingIn ? 'Authenticating...' : 'Sign in with Google'}</span>
                  <ArrowRight className="w-4 h-4 text-slate-500" />
                </button>
              </div>
            </div>

            <div id="pipeline" className="border-t border-slate-200 pt-6 grid sm:grid-cols-3 gap-6">
              <div className="space-y-1.5">
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                  <Code2 className="w-4 h-4 text-blue-700 shrink-0" />
                  <span>Isolated Runner</span>
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Sub-second execution for Python, JavaScript, C, and C++ against public and hidden test suites.
                </p>
              </div>
              <div className="space-y-1.5">
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                  <GitCompareArrows className="w-4 h-4 text-blue-700 shrink-0" />
                  <span>AST Tokenizer</span>
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Jaccard token similarity flags structural clones above 70% even after variable renaming.
                </p>
              </div>
              <div className="space-y-1.5">
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                  <Users className="w-4 h-4 text-blue-700 shrink-0" />
                  <span>Double-Blind Review</span>
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Routes anonymized submissions to two designated peers with OBE rubric grading.
                </p>
              </div>
            </div>
          </div>

          <div className="lg:col-span-6 flex">
            <div className="w-full bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col justify-between">
              {!imgFailed ? (
                <img
                  src="/src/assets/images/skillforge_ast_pipeline_1796824947654.jpg"
                  alt="Isometric Abstract Syntax Tree evaluation architecture diagram"
                  referrerPolicy="no-referrer"
                  onError={() => setImgFailed(true)}
                  className="w-full h-72 lg:h-full object-cover"
                />
              ) : (
                <div className="w-full h-72 lg:h-full bg-slate-100 flex flex-col items-center justify-center p-8 text-center">
                  <GitCompareArrows className="w-10 h-10 text-blue-700 mb-3" />
                  <p className="text-sm font-semibold text-slate-800">
                    SkillForge AST &amp; Execution Architecture
                  </p>
                </div>
              )}
              <div className="px-5 py-3.5 border-t border-slate-200 bg-white flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                <span>Team Batch 61[E]: Mahfuzur Rahman · Suchita Biswas · Md Rahim Ahmmed · Sunit Mondol</span>
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
