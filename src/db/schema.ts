import { relations } from 'drizzle-orm';
import {
  boolean,
  integer,
  jsonb,
  pgTable,
  real,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

export interface AssignmentTestCase {
  id: string;
  name: string;
  input: string;
  expectedOutput: string;
  isHidden: boolean;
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

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  displayName: text('display_name').notNull(),
  studentId: text('student_id').notNull().default('2241081000'),
  role: text('role').notNull().default('instructor'),
  batch: text('batch').notNull().default('Batch 61[E]'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const assignments = pgTable('assignments', {
  id: serial('id').primaryKey(),
  title: text('title').notNull(),
  courseCode: text('course_code').notNull(),
  description: text('description').notNull(),
  language: text('language').notNull(),
  starterCode: text('starter_code').notNull(),
  testCases: jsonb('test_cases').$type<AssignmentTestCase[]>().notNull(),
  weightTest: real('weight_test').notNull().default(0.5),
  weightPlagiarism: real('weight_plagiarism').notNull().default(0.25),
  weightPeer: real('weight_peer').notNull().default(0.25),
  plagiarismThreshold: real('plagiarism_threshold').notNull().default(70),
  dueDate: text('due_date').notNull(),
  createdByUid: text('created_by_uid').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const submissions = pgTable('submissions', {
  id: serial('id').primaryKey(),
  assignmentId: integer('assignment_id')
    .references(() => assignments.id, { onDelete: 'cascade' })
    .notNull(),
  authorUid: text('author_uid').notNull(),
  authorName: text('author_name').notNull(),
  authorStudentId: text('author_student_id').notNull(),
  blindAlias: text('blind_alias').notNull(),
  language: text('language').notNull(),
  sourceCode: text('source_code').notNull(),
  astTokens: jsonb('ast_tokens').$type<string[]>().notNull(),
  astSummary: jsonb('ast_summary').$type<AstSummary>().notNull(),
  testResults: jsonb('test_results').$type<TestExecutionResult[]>().notNull(),
  functionalScore: real('functional_score').notNull().default(0),
  executionTimeMs: real('execution_time_ms').notNull().default(0),
  memoryKb: real('memory_kb').notNull().default(0),
  maxPlagiarismIndex: real('max_plagiarism_index').notNull().default(0),
  peerReviewAverage: real('peer_review_average'),
  compositeGrade: real('composite_grade').notNull().default(0),
  isFlaggedPlagiarism: boolean('is_flagged_plagiarism').notNull().default(false),
  submittedAt: timestamp('submitted_at').defaultNow().notNull(),
});

export const plagiarismMatches = pgTable('plagiarism_matches', {
  id: serial('id').primaryKey(),
  assignmentId: integer('assignment_id')
    .references(() => assignments.id, { onDelete: 'cascade' })
    .notNull(),
  submissionAId: integer('submission_a_id')
    .references(() => submissions.id, { onDelete: 'cascade' })
    .notNull(),
  submissionBId: integer('submission_b_id')
    .references(() => submissions.id, { onDelete: 'cascade' })
    .notNull(),
  similarityIndex: real('similarity_index').notNull(),
  sharedTokensCount: integer('shared_tokens_count').notNull(),
  unionTokensCount: integer('union_tokens_count').notNull(),
  sharedTokensSample: jsonb('shared_tokens_sample').$type<string[]>().notNull(),
  isFlagged: boolean('is_flagged').notNull().default(false),
  computedAt: timestamp('computed_at').defaultNow().notNull(),
});

export const peerReviews = pgTable('peer_reviews', {
  id: serial('id').primaryKey(),
  assignmentId: integer('assignment_id')
    .references(() => assignments.id, { onDelete: 'cascade' })
    .notNull(),
  submissionId: integer('submission_id')
    .references(() => submissions.id, { onDelete: 'cascade' })
    .notNull(),
  reviewerUid: text('reviewer_uid').notNull(),
  reviewerAlias: text('reviewer_alias').notNull(),
  status: text('status').notNull().default('assigned'),
  correctnessScore: integer('correctness_score'),
  efficiencyScore: integer('efficiency_score'),
  modularityScore: integer('modularity_score'),
  readabilityScore: integer('readability_score'),
  totalScore: real('total_score'),
  feedback: text('feedback'),
  obeTag: text('obe_tag').notNull().default('PO-10: Communication'),
  assignedAt: timestamp('assigned_at').defaultNow().notNull(),
  completedAt: timestamp('completed_at'),
});

export const assignmentsRelations = relations(assignments, ({ many }) => ({
  submissions: many(submissions),
  plagiarismMatches: many(plagiarismMatches),
  peerReviews: many(peerReviews),
}));

export const submissionsRelations = relations(submissions, ({ one, many }) => ({
  assignment: one(assignments, {
    fields: [submissions.assignmentId],
    references: [assignments.id],
  }),
  peerReviews: many(peerReviews),
}));

export const peerReviewsRelations = relations(peerReviews, ({ one }) => ({
  assignment: one(assignments, {
    fields: [peerReviews.assignmentId],
    references: [assignments.id],
  }),
  submission: one(submissions, {
    fields: [peerReviews.submissionId],
    references: [submissions.id],
  }),
}));
