import { count } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  assignments,
  peerReviews,
  plagiarismMatches,
  submissions,
  users,
} from '../db/schema.ts';
import { computeJaccardSimilarity, extractAstTokens } from './astEngine.ts';
import { executeCodeAgainstTests } from './executionEngine.ts';
import { computeCompositeGrade } from './peerRouter.ts';

let seedingPromise: Promise<void> | null = null;

export async function ensureSeededDatabase(currentUserUid: string) {
  if (seedingPromise) {
    return seedingPromise;
  }

  seedingPromise = (async () => {
    try {
      const [{ value: assignmentCount }] = await db
        .select({ value: count() })
        .from(assignments);

      if (assignmentCount > 0) {
        return;
      }

      await runSeed(currentUserUid);
    } finally {
      seedingPromise = null;
    }
  })();

  return seedingPromise;
}

async function runSeed(currentUserUid: string) {

  const cohortMembers = [
    {
      uid: 'seed-mahfuzur-2241081005',
      email: 'mahfuzur.2241081005@se.edu',
      displayName: 'Mahfuzur Rahman',
      studentId: '2241081005',
      role: 'student',
      batch: 'Batch 61[E]',
    },
    {
      uid: 'seed-suchita-2241081077',
      email: 'suchita.2241081077@se.edu',
      displayName: 'Suchita Biswas',
      studentId: '2241081077',
      role: 'student',
      batch: 'Batch 61[E]',
    },
    {
      uid: 'seed-rahim-2241081177',
      email: 'rahim.2241081177@se.edu',
      displayName: 'Md Rahim Ahmmed',
      studentId: '2241081177',
      role: 'student',
      batch: 'Batch 61[E]',
    },
    {
      uid: 'seed-sunit-2241081161',
      email: 'sunit.2241081161@se.edu',
      displayName: 'Sunit Mondol',
      studentId: '2241081161',
      role: 'student',
      batch: 'Batch 61[E]',
    },
  ];

  for (const member of cohortMembers) {
    await db
      .insert(users)
      .values(member)
      .onConflictDoNothing({ target: users.uid });
  }

  const insertedAssignments = await db
    .insert(assignments)
    .values([
      {
        title: 'Lab 01: Binary Search & Boundary Verification',
        courseCode: 'SE-302',
        description:
          'Read an integer target and a sorted space-separated array from stdin. Output the 0-based index of the target or -1 if absent. Must run in O(log n) time and handle empty or single-element arrays.',
        language: 'python',
        starterCode: `import sys\n\ndef binary_search(nums, target):\n    # Implement O(log n) binary search\n    pass\n\nif __name__ == "__main__":\n    lines = sys.stdin.read().strip().splitlines()\n    target = int(lines[0].strip())\n    nums = list(map(int, lines[1].split())) if len(lines) > 1 and lines[1].strip() else []\n    print(binary_search(nums, target))`,
        testCases: [
          {
            id: 'bs-1',
            name: 'Standard Midpoint Match',
            input: '9\n-1 0 3 5 9 12',
            expectedOutput: '4',
            isHidden: false,
          },
          {
            id: 'bs-2',
            name: 'Target Not Found',
            input: '2\n-1 0 3 5 9 12',
            expectedOutput: '-1',
            isHidden: false,
          },
          {
            id: 'bs-3',
            name: 'Empty Array Edge Case',
            input: '5\n',
            expectedOutput: '-1',
            isHidden: true,
          },
          {
            id: 'bs-4',
            name: 'Single Element Match',
            input: '7\n7',
            expectedOutput: '0',
            isHidden: true,
          },
        ],
        weightTest: 0.5,
        weightPlagiarism: 0.25,
        weightPeer: 0.25,
        plagiarismThreshold: 70,
        dueDate: '2026-12-18',
        createdByUid: currentUserUid,
      },
      {
        title: 'Lab 02: Balanced Brackets AST Validator',
        courseCode: 'SE-302',
        description:
          'Given a string containing parentheses (), brackets [], and braces {}, determine if the input string is syntactically balanced using a stack. Print VALID or INVALID.',
        language: 'javascript',
        starterCode: `const fs = require('fs');\n\nfunction isBalanced(expr) {\n  // Implement stack-based delimiter verification\n  return false;\n}\n\nconst input = fs.readFileSync(0, 'utf8').trim();\nconsole.log(isBalanced(input) ? 'VALID' : 'INVALID');`,
        testCases: [
          {
            id: 'bb-1',
            name: 'Nested Delimiters',
            input: '{[()]}',
            expectedOutput: 'VALID',
            isHidden: false,
          },
          {
            id: 'bb-2',
            name: 'Mismatched Closing Token',
            input: '([)]',
            expectedOutput: 'INVALID',
            isHidden: false,
          },
          {
            id: 'bb-3',
            name: 'Unclosed Prefix',
            input: '((({}[]',
            expectedOutput: 'INVALID',
            isHidden: true,
          },
          {
            id: 'bb-4',
            name: 'Sequential Siblings',
            input: '()[]{}',
            expectedOutput: 'VALID',
            isHidden: true,
          },
        ],
        weightTest: 0.5,
        weightPlagiarism: 0.25,
        weightPeer: 0.25,
        plagiarismThreshold: 70,
        dueDate: '2026-12-24',
        createdByUid: currentUserUid,
      },
      {
        title: 'Lab 03: Kadane Maximum Subarray Sum',
        courseCode: 'SE-304',
        description:
          'Read N followed by N integers from stdin in C++. Compute and print the maximum contiguous subarray sum in O(N) time complexity.',
        language: 'cpp',
        starterCode: `#include <iostream>\n#include <vector>\n#include <algorithm>\nusing namespace std;\n\nint main() {\n    int n;\n    if (!(cin >> n)) return 0;\n    vector<long long> vals(n);\n    for (int i = 0; i < n; ++i) cin >> vals[i];\n    // Compute max subarray sum\n    cout << 0 << "\\n";\n    return 0;\n}`,
        testCases: [
          {
            id: 'kd-1',
            name: 'Mixed Positive & Negative',
            input: '9\n-2 1 -3 4 -1 2 1 -5 4',
            expectedOutput: '6',
            isHidden: false,
          },
          {
            id: 'kd-2',
            name: 'All Negative Sequence',
            input: '4\n-8 -3 -6 -2',
            expectedOutput: '-2',
            isHidden: true,
          },
          {
            id: 'kd-3',
            name: 'Single Element',
            input: '1\n42',
            expectedOutput: '42',
            isHidden: true,
          },
        ],
        weightTest: 0.55,
        weightPlagiarism: 0.25,
        weightPeer: 0.2,
        plagiarismThreshold: 70,
        dueDate: '2026-12-30',
        createdByUid: currentUserUid,
      },
    ])
    .returning();

  const lab1 = insertedAssignments[0];

  // Seed 4 cohort submissions on Lab 01 (including 1 variable-renamed structural clone >70% AST similarity)
  const seededCodes = [
    {
      member: cohortMembers[0],
      blindAlias: 'Candidate-1005',
      code: `import sys

def binary_search(nums, target):
    left = 0
    right = len(nums) - 1
    while left <= right:
        mid = (left + right) // 2
        if nums[mid] == target:
            return mid
        elif nums[mid] < target:
            left = mid + 1
        else:
            right = mid - 1
    return -1

if __name__ == "__main__":
    lines = sys.stdin.read().strip().splitlines()
    target = int(lines[0].strip())
    nums = list(map(int, lines[1].split())) if len(lines) > 1 and lines[1].strip() else []
    print(binary_search(nums, target))`,
    },
    {
      member: cohortMembers[1],
      blindAlias: 'Candidate-1077',
      // Distinct recursive implementation -> low structural AST overlap with iterative version
      code: `import sys

def search_recursive(seq, key, start, end):
    if start > end:
        return -1
    pivot = start + (end - start) // 2
    if seq[pivot] == key:
        return pivot
    if seq[pivot] > key:
        return search_recursive(seq, key, start, pivot - 1)
    return search_recursive(seq, key, pivot + 1, end)

def main():
    raw = sys.stdin.read().splitlines()
    if not raw:
        return
    needle = int(raw[0])
    items = [int(x) for x in raw[1].split()] if len(raw) > 1 and raw[1].strip() else []
    print(search_recursive(items, needle, 0, len(items) - 1))

main()`,
    },
    {
      member: cohortMembers[2],
      blindAlias: 'Candidate-1177',
      // Structural clone of Mahfuzur's iterative code with variable renaming!
      code: `import sys

def find_element(arr, key):
    low = 0
    high = len(arr) - 1
    while low <= high:
        center = (low + high) // 2
        if arr[center] == key:
            return center
        elif arr[center] < key:
            low = center + 1
        else:
            high = center - 1
    return -1

if __name__ == "__main__":
    rows = sys.stdin.read().strip().splitlines()
    key = int(rows[0].strip())
    arr = list(map(int, rows[1].split())) if len(rows) > 1 and rows[1].strip() else []
    print(find_element(arr, key))`,
    },
    {
      member: cohortMembers[3],
      blindAlias: 'Candidate-1161',
      // Distinct lower-bound scan approach (fails one or slower, different AST)
      code: `import bisect
import sys

def locate_index(data, goal):
    pos = bisect.bisect_left(data, goal)
    if pos < len(data) and data[pos] == goal:
        return pos
    return -1

if __name__ == "__main__":
    buf = sys.stdin.read().splitlines()
    goal = int(buf[0])
    data = list(map(int, buf[1].split())) if len(buf) > 1 and buf[1].strip() else []
    print(locate_index(data, goal))`,
    },
  ];

  const createdSubs = [];
  for (const item of seededCodes) {
    const exec = executeCodeAgainstTests(item.code, 'python', lab1.testCases, true);
    const ast = extractAstTokens(item.code, 'python', lab1.starterCode);

    const [inserted] = await db
      .insert(submissions)
      .values({
        assignmentId: lab1.id,
        authorUid: item.member.uid,
        authorName: item.member.displayName,
        authorStudentId: item.member.studentId,
        blindAlias: item.blindAlias,
        language: 'python',
        sourceCode: item.code,
        astTokens: ast.shingles,
        astSummary: ast.summary,
        testResults: exec.results,
        functionalScore: exec.functionalScore,
        executionTimeMs: exec.executionTimeMs,
        memoryKb: exec.memoryKb,
        maxPlagiarismIndex: 0,
        peerReviewAverage: null,
        compositeGrade: 0,
        isFlaggedPlagiarism: false,
      })
      .returning();

    createdSubs.push(inserted);
  }

  // Pairwise AST similarity matrix computation
  const maxSimById = new Map<number, number>();
  for (let i = 0; i < createdSubs.length; i++) {
    for (let j = i + 1; j < createdSubs.length; j++) {
      const a = createdSubs[i];
      const b = createdSubs[j];
      const sim = computeJaccardSimilarity(a.astTokens, b.astTokens);
      const flagged = sim.similarityIndex > lab1.plagiarismThreshold;

      await db.insert(plagiarismMatches).values({
        assignmentId: lab1.id,
        submissionAId: a.id,
        submissionBId: b.id,
        similarityIndex: sim.similarityIndex,
        sharedTokensCount: sim.sharedTokensCount,
        unionTokensCount: sim.unionTokensCount,
        sharedTokensSample: sim.sharedTokensSample,
        isFlagged: flagged,
      });

      maxSimById.set(a.id, Math.max(maxSimById.get(a.id) ?? 0, sim.similarityIndex));
      maxSimById.set(b.id, Math.max(maxSimById.get(b.id) ?? 0, sim.similarityIndex));
    }
  }

  // Double-blind peer review assignments (2 designated peers per submission, plus 1 assigned to the signed-in user so Peer Review Studio is immediately actionable!)
  await db.insert(peerReviews).values([
    {
      assignmentId: lab1.id,
      submissionId: createdSubs[0].id,
      reviewerUid: cohortMembers[1].uid,
      reviewerAlias: 'Reviewer-01',
      status: 'completed',
      correctnessScore: 25,
      efficiencyScore: 24,
      modularityScore: 22,
      readabilityScore: 24,
      totalScore: 95,
      feedback:
        'Clean iterative O(log n) implementation. Handles empty inputs safely before indexing; consider extracting midpoint calculation as (left + (right - left) // 2) for overflow safety in typed languages.',
      completedAt: new Date(),
    },
    {
      assignmentId: lab1.id,
      submissionId: createdSubs[0].id,
      reviewerUid: cohortMembers[3].uid,
      reviewerAlias: 'Reviewer-02',
      status: 'completed',
      correctnessScore: 25,
      efficiencyScore: 23,
      modularityScore: 22,
      readabilityScore: 23,
      totalScore: 93,
      feedback:
        'Passes all boundary cases cleanly with minimal memory footprint. Naming is clear and control flow has low cyclomatic complexity.',
      completedAt: new Date(),
    },
    {
      assignmentId: lab1.id,
      submissionId: createdSubs[1].id,
      reviewerUid: cohortMembers[0].uid,
      reviewerAlias: 'Reviewer-01',
      status: 'completed',
      correctnessScore: 25,
      efficiencyScore: 22,
      modularityScore: 24,
      readabilityScore: 25,
      totalScore: 96,
      feedback:
        'Strong recursive decomposition with explicit base case and overflow-safe pivot arithmetic. Note O(log n) call stack space compared to iterative loop.',
      completedAt: new Date(),
    },
    {
      assignmentId: lab1.id,
      submissionId: createdSubs[1].id,
      reviewerUid: currentUserUid,
      reviewerAlias: 'Reviewer-02',
      status: 'assigned',
    },
    {
      assignmentId: lab1.id,
      submissionId: createdSubs[2].id,
      reviewerUid: currentUserUid,
      reviewerAlias: 'Reviewer-01',
      status: 'assigned',
    },
    {
      assignmentId: lab1.id,
      submissionId: createdSubs[3].id,
      reviewerUid: cohortMembers[1].uid,
      reviewerAlias: 'Reviewer-01',
      status: 'completed',
      correctnessScore: 24,
      efficiencyScore: 23,
      modularityScore: 21,
      readabilityScore: 22,
      totalScore: 90,
      feedback:
        'Clever use of Python standard bisect_left module for O(log n) lookup. Verify whether standard library helpers are permitted for algorithm lab credit.',
      completedAt: new Date(),
    },
  ]);

  // Update plagiarism scores, peer review averages, and composite grades
  const peerAvgMap = new Map<number, number | null>([
    [createdSubs[0].id, 94],
    [createdSubs[1].id, 96],
    [createdSubs[2].id, null],
    [createdSubs[3].id, 90],
  ]);

  const { eq } = await import('drizzle-orm');
  for (const sub of createdSubs) {
    const maxPlag = maxSimById.get(sub.id) ?? 0;
    const peerAvg = peerAvgMap.get(sub.id) ?? null;
    const composite = computeCompositeGrade({
      functionalScore: sub.functionalScore,
      maxPlagiarismIndex: maxPlag,
      peerReviewAverage: peerAvg,
      weightTest: lab1.weightTest,
      weightPlagiarism: lab1.weightPlagiarism,
      weightPeer: lab1.weightPeer,
    });

    await db
      .update(submissions)
      .set({
        maxPlagiarismIndex: maxPlag,
        isFlaggedPlagiarism: maxPlag > lab1.plagiarismThreshold,
        peerReviewAverage: peerAvg,
        compositeGrade: composite,
      })
      .where(eq(submissions.id, sub.id));
  }
}
