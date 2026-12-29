import { computeGraphMasteryScore } from '../brain/reducer.js';
import type {
  ApprenticeBrain,
  ConceptNode,
  KnowledgeGap,
  LearnedRule,
} from '../brain/schema.js';
import type { Course } from './types.js';

export interface CourseExamSessionInput {
  id: string;
  title: string;
  brain: ApprenticeBrain;
}

export interface CourseCompositeBrainResult {
  brain: ApprenticeBrain;
  includedSessions: Array<{
    id: string;
    title: string;
    conceptCount: number;
    ruleCount: number;
  }>;
  conceptOriginMap: Record<string, { sessionId: string; sessionTitle: string }>;
  ruleOriginMap: Record<string, { sessionId: string; sessionTitle: string }>;
}

/**
 * Merges multiple Electronic Student sessions belonging to one Course into a temporary,
 * namespaced composite ApprenticeBrain for comprehensive cross-topic closed-book testing.
 */
export function buildCourseCompositeBrain(
  course: Course,
  sessions: CourseExamSessionInput[]
): CourseCompositeBrainResult {
  const learnedSessions = sessions.filter(
    (s) => s.brain.concepts.length > 0 || s.brain.rules.length > 0
  );

  const concepts: ConceptNode[] = [];
  const rules: LearnedRule[] = [];
  const gaps: KnowledgeGap[] = [];
  const conceptOriginMap: Record<string, { sessionId: string; sessionTitle: string }> = {};
  const ruleOriginMap: Record<string, { sessionId: string; sessionTitle: string }> = {};
  const includedSessions: CourseCompositeBrainResult['includedSessions'] = [];

  for (const s of learnedSessions) {
    const conceptIdMap = new Map<string, string>();
    for (const c of s.brain.concepts) {
      const namespacedId = `${s.id}__${c.id}`;
      conceptIdMap.set(c.id, namespacedId);
      conceptOriginMap[namespacedId] = { sessionId: s.id, sessionTitle: s.title };
      concepts.push({
        ...c,
        id: namespacedId,
        sourceMessageIds: c.sourceMessageIds.map((mid) => `${s.id}__${mid}`),
      });
    }

    for (const r of s.brain.rules) {
      const namespacedId = `${s.id}__${r.id}`;
      ruleOriginMap[namespacedId] = { sessionId: s.id, sessionTitle: s.title };
      rules.push({
        ...r,
        id: namespacedId,
        relatedConceptIds: r.relatedConceptIds.map((cid) => conceptIdMap.get(cid) ?? `${s.id}__${cid}`),
        sourceMessageIds: r.sourceMessageIds.map((mid) => `${s.id}__${mid}`),
      });
    }

    for (const g of s.brain.gaps) {
      if (!g.resolved) {
        gaps.push({
          ...g,
          id: `${s.id}__${g.id}`,
          question: `[${s.title}] ${g.question}`,
        });
      }
    }

    includedSessions.push({
      id: s.id,
      title: s.title,
      conceptCount: s.brain.concepts.length,
      ruleCount: s.brain.rules.length,
    });
  }

  const baseBrain: ApprenticeBrain = {
    id: `composite_${course.id}`,
    subject: `${course.name} · 综合模拟考`,
    apprenticeName: learnedSessions[0]?.brain.apprenticeName || '小悟',
    studentLevel: learnedSessions[0]?.brain.studentLevel || 'intermediate',
    sessionMode: 'structured',
    concepts,
    rules,
    gaps,
    messages: [],
    masteryScore: 0,
    version: 1,
  };

  return {
    brain: {
      ...baseBrain,
      masteryScore: computeGraphMasteryScore(baseBrain),
    },
    includedSessions,
    conceptOriginMap,
    ruleOriginMap,
  };
}

/**
 * Maps blamed concept/rule IDs from a composite exam diagnosis back to their original
 * study sessions so learners know exactly which chapter/topic needs reinforcement.
 */
export function resolveWeakSessionsFromDiagnosis(
  blamedConceptIds: string[],
  blamedRuleIds: string[],
  composite: CourseCompositeBrainResult
): Array<{ sessionId: string; sessionTitle: string }> {
  const seen = new Set<string>();
  const result: Array<{ sessionId: string; sessionTitle: string }> = [];

  for (const cid of blamedConceptIds) {
    const origin = composite.conceptOriginMap[cid];
    if (origin && !seen.has(origin.sessionId)) {
      seen.add(origin.sessionId);
      result.push(origin);
    }
  }
  for (const rid of blamedRuleIds) {
    const origin = composite.ruleOriginMap[rid];
    if (origin && !seen.has(origin.sessionId)) {
      seen.add(origin.sessionId);
      result.push(origin);
    }
  }

  return result;
}
