import type { Assignment, Submission } from '../types/skillforge';

export interface ClassroomCourse {
  id: string;
  name: string;
  section?: string;
  courseState?: string;
  alternateLink?: string;
}

export interface ClassroomCourseWork {
  id: string;
  courseId: string;
  title: string;
  description?: string;
  alternateLink?: string;
  dueDate?: { year: number; month: number; day: number };
}

export async function fetchClassroomCourses(
  accessToken: string
): Promise<ClassroomCourse[]> {
  const res = await fetch(
    'https://classroom.googleapis.com/v1/courses?courseStates=ACTIVE&pageSize=20',
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  if (res.status === 401 || res.status === 403) {
    throw new Error('WORKSPACE_AUTH_REQUIRED');
  }
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err?.error?.message || 'Failed to fetch Google Classroom courses.');
  }
  const data = await res.json();
  return (data.courses as ClassroomCourse[]) || [];
}

export async function fetchClassroomCourseWork(
  accessToken: string,
  courseId: string
): Promise<ClassroomCourseWork[]> {
  const res = await fetch(
    `https://classroom.googleapis.com/v1/courses/${encodeURIComponent(courseId)}/courseWork?pageSize=25`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  if (res.status === 401 || res.status === 403) {
    throw new Error('WORKSPACE_AUTH_REQUIRED');
  }
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err?.error?.message || 'Failed to fetch coursework items.');
  }
  const data = await res.json();
  return (data.courseWork as ClassroomCourseWork[]) || [];
}

export async function exportGradebookToGoogleSheet(
  accessToken: string,
  assignment: Assignment,
  submissions: Submission[]
): Promise<{ spreadsheetId: string; spreadsheetUrl: string }> {
  const sheetTitle = `SkillForge Gradebook — ${assignment.courseCode}: ${assignment.title}`;

  // 1. Create spreadsheet
  const createRes = await fetch('https://sheets.googleapis.com/v4/spreadsheets', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      properties: {
        title: sheetTitle,
      },
    }),
  });

  if (createRes.status === 401 || createRes.status === 403) {
    throw new Error('WORKSPACE_AUTH_REQUIRED');
  }
  if (!createRes.ok) {
    const err = await createRes.json().catch(() => ({}));
    throw new Error(err?.error?.message || 'Failed to create Google Sheet.');
  }

  const created = await createRes.json();
  const spreadsheetId: string = created.spreadsheetId;
  const spreadsheetUrl: string = created.spreadsheetUrl;
  // Dynamically read the first sheet's actual title instead of hardcoding "Sheet1"
  const firstTabTitle: string =
    created.sheets?.[0]?.properties?.title || 'Sheet1';

  const headerRow = [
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
    'Execution Latency (ms)',
  ];

  const dataRows = submissions.map((s) => [
    s.authorName,
    s.authorStudentId,
    s.blindAlias,
    s.language.toUpperCase(),
    Number(s.functionalScore.toFixed(1)),
    Number(s.maxPlagiarismIndex.toFixed(1)),
    Number((100 - s.maxPlagiarismIndex).toFixed(1)),
    s.peerReviewAverage !== null ? Number(s.peerReviewAverage.toFixed(1)) : 'Pending',
    Number(s.compositeGrade.toFixed(1)),
    s.isFlaggedPlagiarism ? `Flagged (>${assignment.plagiarismThreshold}%)` : 'Verified',
    Number(s.executionTimeMs.toFixed(1)),
  ]);

  const encodedRange = encodeURIComponent(`'${firstTabTitle}'!A1`);
  const updateRes = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}/values/${encodedRange}?valueInputOption=USER_ENTERED`,
    {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        values: [headerRow, ...dataRows],
      }),
    }
  );

  if (!updateRes.ok) {
    const err = await updateRes.json().catch(() => ({}));
    throw new Error(err?.error?.message || 'Spreadsheet created, but writing rows failed.');
  }

  return { spreadsheetId, spreadsheetUrl };
}
