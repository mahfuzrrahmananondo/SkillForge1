import { useEffect, useState } from 'react';
import { BookOpen, ExternalLink, Import, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiRequest } from '../lib/api';
import {
  ClassroomCourse,
  ClassroomCourseWork,
  fetchClassroomCourses,
  fetchClassroomCourseWork,
} from '../lib/workspaceApi';

interface ClassroomImportModalProps {
  onClose: () => void;
  onImported: () => Promise<void>;
}

export function ClassroomImportModal({
  onClose,
  onImported,
}: ClassroomImportModalProps) {
  const { workspaceToken, connectWorkspace, clearWorkspaceToken, getToken } = useAuth();
  const [courses, setCourses] = useState<ClassroomCourse[]>([]);
  const [selectedCourseId, setSelectedCourseId] = useState<string>('');
  const [courseWork, setCourseWork] = useState<ClassroomCourseWork[]>([]);
  const [language, setLanguage] = useState<'python' | 'javascript' | 'cpp' | 'c'>('python');
  const [loadingCourses, setLoadingCourses] = useState(false);
  const [loadingWork, setLoadingWork] = useState(false);
  const [importingId, setImportingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadCourses = async (tokenToUse: string) => {
    setLoadingCourses(true);
    setError(null);
    try {
      const list = await fetchClassroomCourses(tokenToUse);
      setCourses(list);
      if (list.length > 0) {
        setSelectedCourseId(list[0].id);
      }
    } catch (err: any) {
      if (err.message === 'WORKSPACE_AUTH_REQUIRED') {
        clearWorkspaceToken();
      } else {
        setError(err.message || 'Unable to load Google Classroom courses.');
      }
    } finally {
      setLoadingCourses(false);
    }
  };

  useEffect(() => {
    if (workspaceToken) {
      loadCourses(workspaceToken);
    }
  }, [workspaceToken]);

  useEffect(() => {
    if (!workspaceToken || !selectedCourseId) {
      setCourseWork([]);
      return;
    }
    let cancelled = false;

    async function loadWork() {
      setLoadingWork(true);
      setError(null);
      try {
        const items = await fetchClassroomCourseWork(workspaceToken!, selectedCourseId);
        if (!cancelled) setCourseWork(items);
      } catch (err: any) {
        if (!cancelled) {
          if (err.message === 'WORKSPACE_AUTH_REQUIRED') {
            clearWorkspaceToken();
          } else {
            setError(err.message || 'Unable to load coursework items.');
          }
        }
      } finally {
        if (!cancelled) setLoadingWork(false);
      }
    }

    loadWork();
    return () => {
      cancelled = true;
    };
  }, [workspaceToken, selectedCourseId]);

  const handleConnect = async () => {
    setError(null);
    const tok = await connectWorkspace();
    if (tok) {
      await loadCourses(tok);
    }
  };

  const handleImportItem = async (item: ClassroomCourseWork) => {
    setImportingId(item.id);
    setError(null);
    try {
      const idToken = await getToken();
      const course = courses.find((c) => c.id === selectedCourseId);
      const dueStr = item.dueDate
        ? `${item.dueDate.year}-${String(item.dueDate.month).padStart(2, '0')}-${String(
            item.dueDate.day
          ).padStart(2, '0')}`
        : '2026-12-30';

      const starterByLang: Record<string, string> = {
        python:
          'import sys\n\ndef solve():\n    data = sys.stdin.read().strip()\n    print(data)\n\nif __name__ == "__main__":\n    solve()',
        javascript:
          "const fs = require('fs');\nconst input = fs.readFileSync(0, 'utf8').trim();\nconsole.log(input);",
        cpp:
          '#include <iostream>\n#include <string>\nusing namespace std;\n\nint main() {\n    string s;\n    getline(cin, s);\n    cout << s << "\\n";\n    return 0;\n}',
        c:
          '#include <stdio.h>\n\nint main() {\n    char buf[256];\n    if (fgets(buf, sizeof(buf), stdin)) printf("%s", buf);\n    return 0;\n}',
      };

      await apiRequest('/api/assignments', idToken, {
        method: 'POST',
        body: JSON.stringify({
          title: item.title,
          courseCode: course?.section || course?.name?.slice(0, 12) || 'GC-LAB',
          description:
            item.description?.trim() ||
            `Imported from Google Classroom (${course?.name || 'Course'}). Implement the solution reading from stdin and printing expected output to stdout.`,
          language,
          starterCode: starterByLang[language],
          dueDate: dueStr,
          weightTest: 0.5,
          weightPlagiarism: 0.25,
          weightPeer: 0.25,
          plagiarismThreshold: 70,
          testCases: [
            {
              id: 'gc-1',
              name: 'Public Sample Case',
              input: 'sample',
              expectedOutput: 'sample',
              isHidden: false,
            },
            {
              id: 'gc-2',
              name: 'Hidden Boundary Case',
              input: 'skillforge',
              expectedOutput: 'skillforge',
              isHidden: true,
            },
          ],
        }),
      });

      await onImported();
      onClose();
    } catch (err: any) {
      setError(err.message || 'Failed to import Classroom assignment.');
    } finally {
      setImportingId(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-2xl max-h-[90vh] overflow-y-auto p-6 space-y-5">
        <div className="flex items-center justify-between border-b border-slate-200 pb-3">
          <div className="flex items-center gap-2">
            <BookOpen className="w-4 h-4 text-blue-700" />
            <h2 className="text-lg font-semibold text-slate-900">
              Import from Google Classroom
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-500 hover:text-slate-800 rounded-md cursor-pointer"
            aria-label="Close Classroom modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {error && (
          <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">
            {error}
          </div>
        )}

        {!workspaceToken ? (
          <div className="p-6 bg-slate-50 border border-slate-200 rounded-xl text-center space-y-3">
            <p className="text-sm text-slate-700">
              Connect your Google account to browse active Google Classroom courses and import
              coursework into SkillForge.
            </p>
            <button
              type="button"
              onClick={handleConnect}
              className="px-4 py-2 text-sm font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 transition-colors cursor-pointer"
            >
              Connect Google Classroom
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="grid sm:grid-cols-2 gap-4">
              <div className="space-y-1">
                <label className="block text-xs font-medium text-slate-700">
                  Google Classroom Course
                </label>
                <select
                  value={selectedCourseId}
                  onChange={(e) => setSelectedCourseId(e.target.value)}
                  disabled={loadingCourses || courses.length === 0}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  {courses.length === 0 ? (
                    <option value="">
                      {loadingCourses ? 'Loading courses...' : 'No active Classroom courses found'}
                    </option>
                  ) : (
                    courses.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} {c.section ? `(${c.section})` : ''}
                      </option>
                    ))
                  )}
                </select>
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-medium text-slate-700">
                  Target Execution Language
                </label>
                <select
                  value={language}
                  onChange={(e) => setLanguage(e.target.value as any)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="python">Python 3</option>
                  <option value="javascript">JavaScript (Node.js)</option>
                  <option value="cpp">C++ 17 (g++)</option>
                  <option value="c">C (gcc)</option>
                </select>
              </div>
            </div>

            <div className="border-t border-slate-200 pt-4 space-y-2">
              <div className="text-xs font-semibold text-slate-800">
                Coursework Assignments
              </div>

              {loadingWork ? (
                <div className="h-28 bg-slate-100 rounded-lg animate-pulse" />
              ) : courseWork.length === 0 ? (
                <p className="text-sm text-slate-500 py-4">
                  No coursework items found in this Google Classroom course.
                </p>
              ) : (
                <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                  {courseWork.map((item) => (
                    <div
                      key={item.id}
                      className="p-3.5 flex items-center justify-between gap-4"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="text-sm font-medium text-slate-900 truncate">
                          {item.title}
                        </div>
                        {item.description && (
                          <p className="text-xs text-slate-500 line-clamp-2">
                            {item.description}
                          </p>
                        )}
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        {item.alternateLink && (
                          <a
                            href={item.alternateLink}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="p-1.5 text-slate-500 hover:text-slate-900"
                            title="Open in Google Classroom"
                          >
                            <ExternalLink className="w-4 h-4" />
                          </a>
                        )}
                        <button
                          type="button"
                          onClick={() => handleImportItem(item)}
                          disabled={importingId === item.id}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <Import className="w-3.5 h-3.5" />
                          <span>{importingId === item.id ? 'Importing...' : 'Import Lab'}</span>
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
