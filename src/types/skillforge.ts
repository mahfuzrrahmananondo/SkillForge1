export type UserRole = 'student' | 'instructor' | 'admin';

export interface UserProfile {
  id: number;
  uid: string;
  email: string;
  displayName: string;
  studentId: string;
  role: UserRole;
  batch: string;
}

export interface AssignmentTestCase {
  id: string;
  name: string;
  input: string;
  expectedOutput: string;
  isHidden: boolean;
}

export interface Assignment {
  id: number;
  title: string;
  courseCode: string;
  description: string;
  language: 'python' | 'javascript' | 'cpp' | 'c' | 'java';
  starterCode: string;
  testCases: AssignmentTestCase[];
  weightTest: number;
  weightPlagiarism: number;
  weightPeer: number;
  plagiarismThreshold: number;
  dueDate: string;
  stats: {
    submissionCount: number;
    flaggedCount: number;
    myFunctionalScore: number | null;
    myCompositeGrade: number | null;
  };
}

export interface TestExecutionResult {
  testId: string;
  name: string;
  passed: boolean;
  isHidden: boolean;
  executionMs: number;
  actualOutput: string;
  expectedOutput: string;
  error?: string;
}

export interface AstSummary {
  nodeCount: number;
  maxDepth: number;
  cyclomaticComplexity: number;
  uniqueTokenTypes: number;
  lintWarnings: string[];
}

export interface Submission {
  id: number;
  assignmentId: number;
  authorUid: string;
  authorName: string;
  authorStudentId: string;
  blindAlias: string;
  language: string;
  sourceCode: string;
  astTokens: string[];
  astSummary: AstSummary;
  testResults: TestExecutionResult[];
  functionalScore: number;
  executionTimeMs: number;
  memoryKb: number;
  maxPlagiarismIndex: number;
  peerReviewAverage: number | null;
  compositeGrade: number;
  isFlaggedPlagiarism: boolean;
  submittedAt: string;
}

export interface PlagiarismNode {
  id: number;
  label: string;
  studentId: string;
  blindAlias: string;
  language: string;
  tokenCount: number;
  astSummary: AstSummary;
  maxPlagiarismIndex: number;
  isFlaggedPlagiarism: boolean;
  sourceCode: string | null;
  astTokensSample: string[];
}

export interface PlagiarismMatch {
  id: number;
  assignmentId: number;
  submissionAId: number;
  submissionBId: number;
  similarityIndex: number;
  sharedTokensCount: number;
  unionTokensCount: number;
  sharedTokensSample: string[];
  isFlagged: boolean;
}

export interface AssignedPeerReview {
  id: number;
  assignmentId: number;
  submissionId: number;
  reviewerAlias: string;
  status: 'assigned' | 'completed';
  correctnessScore: number | null;
  efficiencyScore: number | null;
  modularityScore: number | null;
  readabilityScore: number | null;
  totalScore: number | null;
  feedback: string | null;
  obeTag: string;
  assignmentTitle: string;
  courseCode: string;
  submission: {
    id: number;
    blindAlias: string;
    language: string;
    sourceCode: string;
    astSummary: AstSummary;
    functionalScore: number;
    executionTimeMs: number;
    passedTests: number;
    totalTests: number;
  } | null;
}

export interface ReceivedPeerReview {
  id: number;
  assignmentId: number;
  assignmentTitle: string;
  blindAlias: string;
  reviewerAlias: string;
  correctnessScore: number | null;
  efficiencyScore: number | null;
  modularityScore: number | null;
  readabilityScore: number | null;
  totalScore: number | null;
  feedback: string | null;
  obeTag: string;
  completedAt: string | null;
}

export interface PeerAuditItem {
  id: number;
  assignmentTitle: string;
  submissionAlias: string;
  reviewerAlias: string;
  status: string;
  totalScore: number | null;
  feedback: string | null;
  completedAt: string | null;
}
