export function computeCompositeGrade(params: {
  functionalScore: number;
  maxPlagiarismIndex: number;
  peerReviewAverage: number | null;
  weightTest: number;
  weightPlagiarism: number;
  weightPeer: number;
}): number {
  const {
    functionalScore,
    maxPlagiarismIndex,
    peerReviewAverage,
    weightTest,
    weightPlagiarism,
    weightPeer,
  } = params;

  const integrityScore = Math.max(0, 100 - maxPlagiarismIndex);
  const peerScore = peerReviewAverage ?? 0;

  // Formula from SkillForge Proposal Section 3:
  // Final Grade G = (w1 * Functional Test Score) + (w2 * (100 - Plagiarism Index)) + (w3 * Peer Review Average)
  const raw =
    weightTest * functionalScore +
    weightPlagiarism * integrityScore +
    weightPeer * peerScore;

  return Math.round(Math.max(0, Math.min(100, raw)) * 10) / 10;
}

export function generateBlindAlias(submissionIdHint: number | string): string {
  const code = String(submissionIdHint).padStart(4, '0');
  return `Candidate-${code}`;
}

export function selectPeerReviewers<
  T extends { uid: string; role: string }
>(
  authorUid: string,
  candidates: T[],
  existingCounts: Map<string, number>,
  count = 2
): T[] {
  const eligible = candidates
    .filter((u) => u.uid !== authorUid)
    .sort(
      (a, b) =>
        (existingCounts.get(a.uid) ?? 0) - (existingCounts.get(b.uid) ?? 0)
    );

  return eligible.slice(0, count);
}
