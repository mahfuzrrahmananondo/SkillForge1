import 'dotenv/config';
import express from 'express';
import path from 'path';
import { and, desc, eq } from 'drizzle-orm';
import { db } from './src/db/index.ts';
import {
  assignments,
  peerReviews,
  plagiarismMatches,
  submissions,
  users,
} from './src/db/schema.ts';
import { getOrCreateUser, updateUserProfile } from './src/db/users.ts';
import { requireAuth, type AuthRequest } from './src/middleware/auth.ts';
import { computeJaccardSimilarity, extractAstTokens } from './src/server/astEngine.ts';
import { executeCodeAgainstTests } from './src/server/executionEngine.ts';
import {
  computeCompositeGrade,
  generateBlindAlias,
  selectPeerReviewers,
} from './src/server/peerRouter.ts';
import { ensureSeededDatabase } from './src/server/seedData.ts';

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3000;

  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.get('/skillforge-project.zip', (_req, res) => {
    const zipPath = path.resolve(process.cwd(), 'public', 'skillforge-project.zip');
    res.download(zipPath, 'skillforge-project.zip');
  });

  // 1. Authenticated User & Bootstrap
  app.get('/api/me', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const email = req.user!.email || `${uid}@skillforge.edu`;
      const name = (req.user!.name as string | undefined) || email.split('@')[0];

      const user = await getOrCreateUser(uid, email, name);
      await ensureSeededDatabase(uid);

      res.json({ user });
    } catch (error: any) {
      console.error('Error in GET /api/me:', error);
      res.status(500).json({ error: error.message || 'Failed to load profile' });
    }
  });

  app.patch('/api/me/profile', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const { role, studentId, displayName, batch } = req.body ?? {};
      const updates: Record<string, string> = {};

      if (role !== undefined) {
        if (!['student', 'instructor', 'admin'].includes(role)) {
          return res.status(400).json({ error: 'Invalid role selection.' });
        }
        updates.role = role;
      }
      if (typeof studentId === 'string' && studentId.trim().length >= 3) {
        updates.studentId = studentId.trim().slice(0, 24);
      }
      if (typeof displayName === 'string' && displayName.trim().length >= 2) {
        updates.displayName = displayName.trim().slice(0, 64);
      }
      if (typeof batch === 'string' && batch.trim().length >= 2) {
        updates.batch = batch.trim().slice(0, 32);
      }

      const updated = await updateUserProfile(uid, updates);
      res.json({ user: updated });
    } catch (error: any) {
      console.error('Error in PATCH /api/me/profile:', error);
      res.status(500).json({ error: error.message || 'Failed to update profile' });
    }
  });

  // 2. Assignments CRUD & Weights
  app.get('/api/assignments', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      await ensureSeededDatabase(uid);

      const allAssignments = await db
        .select()
        .from(assignments)
        .orderBy(assignments.id);

      const allSubmissions = await db.select().from(submissions);

      const payload = allAssignments.map((a) => {
        const subList = allSubmissions.filter((s) => s.assignmentId === a.id);
        const mySub = subList.find((s) => s.authorUid === uid) ?? null;
        const flaggedCount = subList.filter((s) => s.isFlaggedPlagiarism).length;

        return {
          ...a,
          testCases: a.testCases.map((tc) => ({
            ...tc,
            input: tc.isHidden ? '[Hidden Test Input]' : tc.input,
            expectedOutput: tc.isHidden ? '[Hidden Expected Output]' : tc.expectedOutput,
          })),
          stats: {
            submissionCount: subList.length,
            flaggedCount,
            myFunctionalScore: mySub?.functionalScore ?? null,
            myCompositeGrade: mySub?.compositeGrade ?? null,
          },
        };
      });

      res.json({ assignments: payload });
    } catch (error: any) {
      console.error('Error in GET /api/assignments:', error);
      res.status(500).json({ error: error.message || 'Failed to fetch assignments' });
    }
  });

  app.post('/api/assignments', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const [currentUser] = await db
        .select()
        .from(users)
        .where(eq(users.uid, uid))
        .limit(1);

      if (!currentUser || !['instructor', 'admin'].includes(currentUser.role)) {
        return res
          .status(403)
          .json({ error: 'Only instructors or admins can create assignments.' });
      }

      const {
        title,
        courseCode,
        description,
        language,
        starterCode,
        testCases,
        weightTest,
        weightPlagiarism,
        weightPeer,
        plagiarismThreshold,
        dueDate,
      } = req.body ?? {};

      if (!title || !description || !language || !Array.isArray(testCases) || testCases.length === 0) {
        return res.status(400).json({ error: 'Missing required assignment fields or test cases.' });
      }

      const w1 = Number(weightTest ?? 0.5);
      const w2 = Number(weightPlagiarism ?? 0.25);
      const w3 = Number(weightPeer ?? 0.25);
      const sum = w1 + w2 + w3;
      if (Math.abs(sum - 1) > 0.02) {
        return res.status(400).json({ error: 'Composite weights (w1 + w2 + w3) must sum to 1.00.' });
      }

      const [created] = await db
        .insert(assignments)
        .values({
          title: String(title).trim(),
          courseCode: String(courseCode || 'SE-302').trim(),
          description: String(description).trim(),
          language: String(language).trim(),
          starterCode: String(starterCode || ''),
          testCases,
          weightTest: w1,
          weightPlagiarism: w2,
          weightPeer: w3,
          plagiarismThreshold: Number(plagiarismThreshold ?? 70),
          dueDate: String(dueDate || '2026-12-31'),
          createdByUid: uid,
        })
        .returning();

      res.status(201).json({ assignment: created });
    } catch (error: any) {
      console.error('Error in POST /api/assignments:', error);
      res.status(500).json({ error: error.message || 'Failed to create assignment' });
    }
  });

  app.patch('/api/assignments/:id/weights', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const assignmentId = Number(req.params.id);
      const [currentUser] = await db
        .select()
        .from(users)
        .where(eq(users.uid, uid))
        .limit(1);

      if (!currentUser || !['instructor', 'admin'].includes(currentUser.role)) {
        return res.status(403).json({ error: 'Instructor or admin role required.' });
      }

      const w1 = Number(req.body.weightTest);
      const w2 = Number(req.body.weightPlagiarism);
      const w3 = Number(req.body.weightPeer);
      const threshold = Number(req.body.plagiarismThreshold ?? 70);

      if (Math.abs(w1 + w2 + w3 - 1) > 0.02) {
        return res.status(400).json({ error: 'Weights w1 + w2 + w3 must sum to 1.00.' });
      }

      const [updatedAssignment] = await db
        .update(assignments)
        .set({
          weightTest: w1,
          weightPlagiarism: w2,
          weightPeer: w3,
          plagiarismThreshold: threshold,
        })
        .where(eq(assignments.id, assignmentId))
        .returning();

      if (!updatedAssignment) {
        return res.status(404).json({ error: 'Assignment not found.' });
      }

      // Recalculate plagiarism flags & composite grades for all submissions
      const subs = await db
        .select()
        .from(submissions)
        .where(eq(submissions.assignmentId, assignmentId));

      for (const sub of subs) {
        const flagged = sub.maxPlagiarismIndex > threshold;
        const composite = computeCompositeGrade({
          functionalScore: sub.functionalScore,
          maxPlagiarismIndex: sub.maxPlagiarismIndex,
          peerReviewAverage: sub.peerReviewAverage,
          weightTest: w1,
          weightPlagiarism: w2,
          weightPeer: w3,
        });
        await db
          .update(submissions)
          .set({ isFlaggedPlagiarism: flagged, compositeGrade: composite })
          .where(eq(submissions.id, sub.id));
      }

      const matches = await db
        .select()
        .from(plagiarismMatches)
        .where(eq(plagiarismMatches.assignmentId, assignmentId));
      for (const m of matches) {
        await db
          .update(plagiarismMatches)
          .set({ isFlagged: m.similarityIndex > threshold })
          .where(eq(plagiarismMatches.id, m.id));
      }

      res.json({ assignment: updatedAssignment });
    } catch (error: any) {
      console.error('Error in PATCH /api/assignments/:id/weights:', error);
      res.status(500).json({ error: error.message || 'Failed to update weights' });
    }
  });

  // 3. Isolated Sandbox Execution (Public Tests Preview)
  app.post('/api/assignments/:id/run', requireAuth, async (req: AuthRequest, res) => {
    try {
      const assignmentId = Number(req.params.id);
      const { sourceCode, language } = req.body ?? {};

      const [assignment] = await db
        .select()
        .from(assignments)
        .where(eq(assignments.id, assignmentId))
        .limit(1);

      if (!assignment) {
        return res.status(404).json({ error: 'Assignment not found.' });
      }

      const lang = String(language || assignment.language);
      const code = String(sourceCode ?? '');

      const execSummary = executeCodeAgainstTests(code, lang, assignment.testCases, false);
      const ast = extractAstTokens(code, lang, assignment.starterCode);

      res.json({
        execution: execSummary,
        astSummary: ast.summary,
        astTokenPreview: ast.tokens.slice(0, 60),
      });
    } catch (error: any) {
      console.error('Error in POST /api/assignments/:id/run:', error);
      res.status(500).json({ error: error.message || 'Execution failed' });
    }
  });

  // 4. Full Evaluation Submission + AST Plagiarism Scan + Double-Blind Peer Routing
  app.post('/api/assignments/:id/submit', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const assignmentId = Number(req.params.id);
      const { sourceCode, language } = req.body ?? {};

      const [assignment] = await db
        .select()
        .from(assignments)
        .where(eq(assignments.id, assignmentId))
        .limit(1);

      if (!assignment) {
        return res.status(404).json({ error: 'Assignment not found.' });
      }

      const [currentUser] = await db
        .select()
        .from(users)
        .where(eq(users.uid, uid))
        .limit(1);

      const authorName = currentUser?.displayName || req.user!.email || 'Scholar';
      const authorStudentId = currentUser?.studentId || '2241081000';
      const lang = String(language || assignment.language);
      const code = String(sourceCode ?? '');

      // Step A: Execute all public + hidden unit tests
      const exec = executeCodeAgainstTests(code, lang, assignment.testCases, true);
      // Step B: Parse AST & static lint metrics (excluding starter boilerplate)
      const ast = extractAstTokens(code, lang, assignment.starterCode);

      // Step C: Upsert user's submission for this assignment
      const existingSubs = await db
        .select()
        .from(submissions)
        .where(
          and(
            eq(submissions.assignmentId, assignmentId),
            eq(submissions.authorUid, uid)
          )
        )
        .limit(1);

      let savedSub;
      if (existingSubs.length > 0) {
        const [updated] = await db
          .update(submissions)
          .set({
            language: lang,
            sourceCode: code,
            astTokens: ast.shingles,
            astSummary: ast.summary,
            testResults: exec.results,
            functionalScore: exec.functionalScore,
            executionTimeMs: exec.executionTimeMs,
            memoryKb: exec.memoryKb,
            submittedAt: new Date(),
          })
          .where(eq(submissions.id, existingSubs[0].id))
          .returning();
        savedSub = updated;
      } else {
        const tempAlias = generateBlindAlias(Math.floor(1000 + Math.random() * 8999));
        const [inserted] = await db
          .insert(submissions)
          .values({
            assignmentId,
            authorUid: uid,
            authorName,
            authorStudentId,
            blindAlias: tempAlias,
            language: lang,
            sourceCode: code,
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
        savedSub = inserted;
      }

      // Step D: Recompute pairwise AST Plagiarism Matrix for this assignment
      await db
        .delete(plagiarismMatches)
        .where(eq(plagiarismMatches.assignmentId, assignmentId));

      const allSubs = await db
        .select()
        .from(submissions)
        .where(eq(submissions.assignmentId, assignmentId));

      const maxSimBySubId = new Map<number, number>();
      for (let i = 0; i < allSubs.length; i++) {
        for (let j = i + 1; j < allSubs.length; j++) {
          const subA = allSubs[i];
          const subB = allSubs[j];
          const sim = computeJaccardSimilarity(subA.astTokens, subB.astTokens);
          const flagged = sim.similarityIndex > assignment.plagiarismThreshold;

          await db.insert(plagiarismMatches).values({
            assignmentId,
            submissionAId: subA.id,
            submissionBId: subB.id,
            similarityIndex: sim.similarityIndex,
            sharedTokensCount: sim.sharedTokensCount,
            unionTokensCount: sim.unionTokensCount,
            sharedTokensSample: sim.sharedTokensSample,
            isFlagged: flagged,
          });

          maxSimBySubId.set(
            subA.id,
            Math.max(maxSimBySubId.get(subA.id) ?? 0, sim.similarityIndex)
          );
          maxSimBySubId.set(
            subB.id,
            Math.max(maxSimBySubId.get(subB.id) ?? 0, sim.similarityIndex)
          );
        }
      }

      // Step E: Route double-blind peer reviews if none exist for this submission
      const existingReviews = await db
        .select()
        .from(peerReviews)
        .where(eq(peerReviews.submissionId, savedSub.id));

      if (existingReviews.length === 0) {
        const allUsers = await db.select().from(users);
        const allAssignReviews = await db
          .select()
          .from(peerReviews)
          .where(eq(peerReviews.assignmentId, assignmentId));

        const reviewCountMap = new Map<string, number>();
        for (const r of allAssignReviews) {
          reviewCountMap.set(r.reviewerUid, (reviewCountMap.get(r.reviewerUid) ?? 0) + 1);
        }

        const chosenPeers = selectPeerReviewers(uid, allUsers, reviewCountMap, 2);
        for (let idx = 0; idx < chosenPeers.length; idx++) {
          await db.insert(peerReviews).values({
            assignmentId,
            submissionId: savedSub.id,
            reviewerUid: chosenPeers[idx].uid,
            reviewerAlias: `Reviewer-0${idx + 1}`,
            status: 'assigned',
          });
        }
      }

      // Step F: Update all submissions' max plagiarism & composite grade
      for (const s of allSubs) {
        const maxPlag = maxSimBySubId.get(s.id) ?? 0;
        const flagged = maxPlag > assignment.plagiarismThreshold;
        const composite = computeCompositeGrade({
          functionalScore: s.functionalScore,
          maxPlagiarismIndex: maxPlag,
          peerReviewAverage: s.peerReviewAverage,
          weightTest: assignment.weightTest,
          weightPlagiarism: assignment.weightPlagiarism,
          weightPeer: assignment.weightPeer,
        });

        const [updatedS] = await db
          .update(submissions)
          .set({
            maxPlagiarismIndex: maxPlag,
            isFlaggedPlagiarism: flagged,
            compositeGrade: composite,
          })
          .where(eq(submissions.id, s.id))
          .returning();

        if (s.id === savedSub.id) {
          savedSub = updatedS;
        }
      }

      res.json({
        submission: savedSub,
        compileError: exec.compileError,
      });
    } catch (error: any) {
      console.error('Error in POST /api/assignments/:id/submit:', error);
      res.status(500).json({ error: error.message || 'Submission failed' });
    }
  });

  // 5. Submissions & Gradebook
  app.get('/api/assignments/:id/submissions', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const assignmentId = Number(req.params.id);

      const [currentUser] = await db
        .select()
        .from(users)
        .where(eq(users.uid, uid))
        .limit(1);

      const isStaff = currentUser && ['instructor', 'admin'].includes(currentUser.role);

      const rows = await db
        .select()
        .from(submissions)
        .where(eq(submissions.assignmentId, assignmentId))
        .orderBy(desc(submissions.submittedAt));

      const sanitized = rows.map((row) => {
        const isMine = row.authorUid === uid;
        if (isStaff || isMine) {
          return {
            ...row,
            testResults: isStaff
              ? row.testResults
              : row.testResults.map((tr) =>
                  tr.isHidden
                    ? {
                        ...tr,
                        actualOutput: tr.passed ? 'Matched' : 'Mismatch',
                        expectedOutput: '[Hidden]',
                      }
                    : tr
                ),
          };
        }
        return {
          ...row,
          authorUid: 'redacted',
          authorName: row.blindAlias,
          authorStudentId: 'Blind',
          sourceCode: '// Redacted under double-blind policy outside peer review assignments',
          testResults: [],
        };
      });

      res.json({ submissions: sanitized });
    } catch (error: any) {
      console.error('Error in GET /api/assignments/:id/submissions:', error);
      res.status(500).json({ error: error.message || 'Failed to fetch submissions' });
    }
  });

  // 6. AST Plagiarism Matrix & Pairwise Inspector
  app.get('/api/assignments/:id/plagiarism', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const assignmentId = Number(req.params.id);

      const [currentUser] = await db
        .select()
        .from(users)
        .where(eq(users.uid, uid))
        .limit(1);
      const isStaff = currentUser && ['instructor', 'admin'].includes(currentUser.role);

      const subs = await db
        .select()
        .from(submissions)
        .where(eq(submissions.assignmentId, assignmentId))
        .orderBy(submissions.id);

      const matches = await db
        .select()
        .from(plagiarismMatches)
        .where(eq(plagiarismMatches.assignmentId, assignmentId))
        .orderBy(desc(plagiarismMatches.similarityIndex));

      const nodes = subs.map((s) => ({
        id: s.id,
        label: isStaff || s.authorUid === uid ? s.authorName : s.blindAlias,
        studentId: isStaff || s.authorUid === uid ? s.authorStudentId : 'Blind',
        blindAlias: s.blindAlias,
        language: s.language,
        tokenCount: s.astTokens.length,
        astSummary: s.astSummary,
        maxPlagiarismIndex: s.maxPlagiarismIndex,
        isFlaggedPlagiarism: s.isFlaggedPlagiarism,
        sourceCode: isStaff || s.authorUid === uid ? s.sourceCode : null,
        astTokensSample: s.astTokens.slice(0, 40),
      }));

      res.json({ nodes, matches, isStaff: Boolean(isStaff) });
    } catch (error: any) {
      console.error('Error in GET /api/assignments/:id/plagiarism:', error);
      res.status(500).json({ error: error.message || 'Failed to fetch plagiarism matrix' });
    }
  });

  // 7. Double-Blind Peer Review Studio
  app.get('/api/peer-reviews', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const [currentUser] = await db
        .select()
        .from(users)
        .where(eq(users.uid, uid))
        .limit(1);

      const allReviews = await db
        .select()
        .from(peerReviews)
        .orderBy(desc(peerReviews.assignedAt));
      const allSubs = await db.select().from(submissions);
      const allAssigns = await db.select().from(assignments);

      const subMap = new Map(allSubs.map((s) => [s.id, s]));
      const assignMap = new Map(allAssigns.map((a) => [a.id, a]));

      // Reviews assigned TO the current user (author identity is STRICTLY blinded!)
      const assignedToMe = allReviews
        .filter((r) => r.reviewerUid === uid)
        .map((r) => {
          const sub = subMap.get(r.submissionId);
          const assign = assignMap.get(r.assignmentId);
          return {
            ...r,
            assignmentTitle: assign?.title || 'Lab Assignment',
            courseCode: assign?.courseCode || 'SE-302',
            submission: sub
              ? {
                  id: sub.id,
                  blindAlias: sub.blindAlias,
                  language: sub.language,
                  sourceCode: sub.sourceCode,
                  astSummary: sub.astSummary,
                  functionalScore: sub.functionalScore,
                  executionTimeMs: sub.executionTimeMs,
                  passedTests: sub.testResults.filter((t) => t.passed).length,
                  totalTests: sub.testResults.length,
                }
              : null,
          };
        });

      // Reviews received ON the current user's submissions (reviewer identity is STRICTLY blinded!)
      const mySubIds = new Set(
        allSubs.filter((s) => s.authorUid === uid).map((s) => s.id)
      );
      const receivedOnMine = allReviews
        .filter((r) => mySubIds.has(r.submissionId) && r.status === 'completed')
        .map((r) => {
          const assign = assignMap.get(r.assignmentId);
          const sub = subMap.get(r.submissionId);
          return {
            id: r.id,
            assignmentId: r.assignmentId,
            assignmentTitle: assign?.title || 'Lab Assignment',
            blindAlias: sub?.blindAlias || 'Submission',
            reviewerAlias: r.reviewerAlias,
            correctnessScore: r.correctnessScore,
            efficiencyScore: r.efficiencyScore,
            modularityScore: r.modularityScore,
            readabilityScore: r.readabilityScore,
            totalScore: r.totalScore,
            feedback: r.feedback,
            obeTag: r.obeTag,
            completedAt: r.completedAt,
          };
        });

      // Instructor/Admin audit view of routing queue
      const isStaff = currentUser && ['instructor', 'admin'].includes(currentUser.role);
      const auditQueue = isStaff
        ? allReviews.map((r) => {
            const sub = subMap.get(r.submissionId);
            const assign = assignMap.get(r.assignmentId);
            return {
              id: r.id,
              assignmentTitle: assign?.title || 'Lab',
              submissionAlias: sub?.blindAlias || `#${r.submissionId}`,
              reviewerAlias: r.reviewerAlias,
              status: r.status,
              totalScore: r.totalScore,
              feedback: r.feedback,
              completedAt: r.completedAt,
            };
          })
        : [];

      res.json({ assignedToMe, receivedOnMine, auditQueue, isStaff: Boolean(isStaff) });
    } catch (error: any) {
      console.error('Error in GET /api/peer-reviews:', error);
      res.status(500).json({ error: error.message || 'Failed to fetch peer reviews' });
    }
  });

  app.post('/api/peer-reviews/:id/submit', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const reviewId = Number(req.params.id);
      const {
        correctnessScore,
        efficiencyScore,
        modularityScore,
        readabilityScore,
        feedback,
      } = req.body ?? {};

      const [review] = await db
        .select()
        .from(peerReviews)
        .where(eq(peerReviews.id, reviewId))
        .limit(1);

      if (!review) {
        return res.status(404).json({ error: 'Peer review task not found.' });
      }
      if (review.reviewerUid !== uid) {
        return res.status(403).json({ error: 'You are not assigned to this blind review.' });
      }

      const c = Number(correctnessScore);
      const e = Number(efficiencyScore);
      const m = Number(modularityScore);
      const r = Number(readabilityScore);

      if ([c, e, m, r].some((v) => Number.isNaN(v) || v < 0 || v > 25)) {
        return res.status(400).json({ error: 'Each rubric criterion must be scored between 0 and 25.' });
      }

      const cleanFeedback = String(feedback ?? '').trim();
      if (cleanFeedback.length < 25) {
        return res.status(400).json({
          error: 'PO-10 Mandatory Feedback: Please provide at least 25 characters of constructive engineering feedback.',
        });
      }

      const totalScore = c + e + m + r;

      const [updatedReview] = await db
        .update(peerReviews)
        .set({
          status: 'completed',
          correctnessScore: Math.round(c),
          efficiencyScore: Math.round(e),
          modularityScore: Math.round(m),
          readabilityScore: Math.round(r),
          totalScore,
          feedback: cleanFeedback,
          completedAt: new Date(),
        })
        .where(eq(peerReviews.id, reviewId))
        .returning();

      // Recalculate submission peerReviewAverage and compositeGrade
      const siblingReviews = await db
        .select()
        .from(peerReviews)
        .where(
          and(
            eq(peerReviews.submissionId, review.submissionId),
            eq(peerReviews.status, 'completed')
          )
        );

      const avg =
        siblingReviews.length > 0
          ? Math.round(
              (siblingReviews.reduce((acc, item) => acc + (item.totalScore ?? 0), 0) /
                siblingReviews.length) *
                10
            ) / 10
          : null;

      const [sub] = await db
        .select()
        .from(submissions)
        .where(eq(submissions.id, review.submissionId))
        .limit(1);
      const [assign] = await db
        .select()
        .from(assignments)
        .where(eq(assignments.id, review.assignmentId))
        .limit(1);

      if (sub && assign) {
        const composite = computeCompositeGrade({
          functionalScore: sub.functionalScore,
          maxPlagiarismIndex: sub.maxPlagiarismIndex,
          peerReviewAverage: avg,
          weightTest: assign.weightTest,
          weightPlagiarism: assign.weightPlagiarism,
          weightPeer: assign.weightPeer,
        });

        await db
          .update(submissions)
          .set({ peerReviewAverage: avg, compositeGrade: composite })
          .where(eq(submissions.id, sub.id));
      }

      res.json({ review: updatedReview });
    } catch (error: any) {
      console.error('Error in POST /api/peer-reviews/:id/submit:', error);
      res.status(500).json({ error: error.message || 'Failed to submit peer review' });
    }
  });

  app.post('/api/assignments/:id/route-peers', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const assignmentId = Number(req.params.id);

      const [currentUser] = await db
        .select()
        .from(users)
        .where(eq(users.uid, uid))
        .limit(1);
      if (!currentUser || !['instructor', 'admin'].includes(currentUser.role)) {
        return res.status(403).json({ error: 'Instructor or admin role required.' });
      }

      const subs = await db
        .select()
        .from(submissions)
        .where(eq(submissions.assignmentId, assignmentId));
      const allUsers = await db.select().from(users);
      const existingReviews = await db
        .select()
        .from(peerReviews)
        .where(eq(peerReviews.assignmentId, assignmentId));

      const loadMap = new Map<string, number>();
      for (const r of existingReviews) {
        loadMap.set(r.reviewerUid, (loadMap.get(r.reviewerUid) ?? 0) + 1);
      }

      let newlyAssigned = 0;
      for (const sub of subs) {
        const subReviews = existingReviews.filter((r) => r.submissionId === sub.id);
        const needed = 2 - subReviews.length;
        if (needed <= 0) continue;

        const alreadyReviewing = new Set(subReviews.map((r) => r.reviewerUid));
        const eligiblePool = allUsers.filter(
          (u) => u.uid !== sub.authorUid && !alreadyReviewing.has(u.uid)
        );
        const chosen = selectPeerReviewers(sub.authorUid, eligiblePool, loadMap, needed);

        for (let i = 0; i < chosen.length; i++) {
          const aliasIdx = subReviews.length + i + 1;
          await db.insert(peerReviews).values({
            assignmentId,
            submissionId: sub.id,
            reviewerUid: chosen[i].uid,
            reviewerAlias: `Reviewer-0${aliasIdx}`,
            status: 'assigned',
          });
          loadMap.set(chosen[i].uid, (loadMap.get(chosen[i].uid) ?? 0) + 1);
          newlyAssigned++;
        }
      }

      res.json({ newlyAssigned });
    } catch (error: any) {
      console.error('Error in POST /api/assignments/:id/route-peers:', error);
      res.status(500).json({ error: error.message || 'Failed to route peer reviews' });
    }
  });

  // Vite / Static serving
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`SkillForge server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start SkillForge server:', err);
  process.exit(1);
});
