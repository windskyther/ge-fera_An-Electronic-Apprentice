import type {
  ApprenticeBrain,
  BrainExtractionPatch,
  ConceptNode,
  ExamDiagnosis,
  KnowledgeGap,
  LearnedRule,
  NodeOrigin,
  NodeStatus,
  SessionMode,
  StudentLevel,
  TeachingBrainDiff,
  TeachingImageAttachment,
  TeachingMessage,
} from './schema.js';

function normalizeLabel(label: string): string {
  return label.trim().toLowerCase().replace(/\s+/g, ' ');
}

function dedupeStrings(items: string[]): string[] {
  return Array.from(new Set(items.filter(Boolean)));
}

function isCanonicalId(prefix: string, id: string | undefined): id is string {
  return Boolean(id && new RegExp(`^${prefix}\\d+$`).test(id.trim()));
}

function isMachineSlug(text: string): boolean {
  return /^[a-z][a-z0-9]*(?:_[a-z0-9]+)+$/i.test(text.trim());
}

function nextId(prefix: string, existingIds: string[]): string {
  let max = 0;
  for (const id of existingIds) {
    const match = new RegExp(`^${prefix}(\\d+)$`).exec(id);
    if (match) {
      const n = Number(match[1]);
      if (n > max) max = n;
    }
  }
  return `${prefix}${max + 1}`;
}

export function createEmptyBrain(
  subject: string,
  apprenticeName = '小悟',
  id?: string,
  studentLevel: StudentLevel = 'beginner',
  sessionMode: SessionMode = 'structured'
): ApprenticeBrain {
  return {
    id: id ?? `brain_${Date.now()}`,
    subject: subject.trim(),
    apprenticeName: apprenticeName.trim() || '小悟',
    studentLevel,
    sessionMode,
    concepts: [],
    rules: [],
    gaps: [],
    messages: [],
    masteryScore: 0,
    version: 0,
  };
}

export function appendMessage(
  brain: ApprenticeBrain,
  role: 'student' | 'apprentice',
  content: string,
  timestamp = Date.now(),
  gapIds?: string[],
  extras?: {
    brainDiff?: TeachingBrainDiff;
    images?: TeachingImageAttachment[];
  }
): { brain: ApprenticeBrain; message: TeachingMessage } {
  const message: TeachingMessage = {
    id: nextId('m', brain.messages.map((m) => m.id)),
    role,
    content: content.trim(),
    timestamp,
    ...(gapIds !== undefined ? { gapIds: dedupeStrings(gapIds) } : {}),
    ...(extras?.brainDiff ? { brainDiff: extras.brainDiff } : {}),
    ...(extras?.images && extras.images.length > 0 ? { images: extras.images } : {}),
  };
  return {
    message,
    brain: {
      ...brain,
      messages: [...brain.messages, message],
    },
  };
}

/**
 * Computes a concise structural diff between two brain states so each apprentice reply
 * can display clickable Brain Diff pills directly in the teaching chat stream.
 */
export function computeBrainDiff(
  before: ApprenticeBrain,
  after: ApprenticeBrain
): TeachingBrainDiff {
  const beforeConcepts = new Map(before.concepts.map((c) => [c.id, c]));
  const addedConceptIds: string[] = [];
  const updatedConceptIds: string[] = [];

  for (const c of after.concepts) {
    const prev = beforeConcepts.get(c.id);
    if (!prev) {
      addedConceptIds.push(c.id);
    } else if (
      prev.label !== c.label ||
      prev.understanding !== c.understanding ||
      prev.status !== c.status ||
      prev.updatedAt !== c.updatedAt
    ) {
      updatedConceptIds.push(c.id);
    }
  }

  const beforeRules = new Map(before.rules.map((r) => [r.id, r]));
  const afterRuleIds = new Set(after.rules.map((r) => r.id));
  const addedRuleIds: string[] = [];
  const updatedRuleIds: string[] = [];
  const removedRuleIds: string[] = [];

  for (const r of after.rules) {
    const prev = beforeRules.get(r.id);
    if (!prev) {
      addedRuleIds.push(r.id);
    } else if (
      prev.statement !== r.statement ||
      prev.condition !== r.condition ||
      prev.updatedAt !== r.updatedAt
    ) {
      updatedRuleIds.push(r.id);
    }
  }
  for (const r of before.rules) {
    if (!afterRuleIds.has(r.id)) {
      removedRuleIds.push(r.id);
    }
  }

  const beforeGaps = new Map(before.gaps.map((g) => [g.id, g]));
  let resolvedGapCount = 0;
  let addedGapCount = 0;
  for (const g of after.gaps) {
    const prev = beforeGaps.get(g.id);
    if (!prev) {
      if (!g.resolved) addedGapCount += 1;
    } else if (!prev.resolved && g.resolved) {
      resolvedGapCount += 1;
    }
  }

  return {
    addedConceptIds,
    updatedConceptIds,
    addedRuleIds,
    updatedRuleIds,
    removedRuleIds,
    resolvedGapCount,
    addedGapCount,
  };
}

export function updateConceptInBrain(
  brain: ApprenticeBrain,
  conceptId: string,
  patch: {
    label?: string;
    understanding?: string;
    status?: NodeStatus;
    confidence?: number;
  },
  now = Date.now()
): ApprenticeBrain {
  let changed = false;
  const concepts = brain.concepts.map((c) => {
    if (c.id !== conceptId) return c;
    changed = true;
    const nextStatus = patch.status ?? c.status;
    let nextConfidence = patch.confidence ?? c.confidence;
    if (patch.confidence === undefined && patch.status !== undefined) {
      if (nextStatus === 'solid') nextConfidence = Math.max(c.confidence, 0.85);
      else if (nextStatus === 'flawed') nextConfidence = Math.min(c.confidence, 0.35);
    }
    return {
      ...c,
      label: patch.label !== undefined ? patch.label.trim() || c.label : c.label,
      understanding:
        patch.understanding !== undefined
          ? patch.understanding.trim() || c.understanding
          : c.understanding,
      status: nextStatus,
      confidence: Math.max(0, Math.min(1, nextConfidence)),
      updatedAt: now,
    };
  });
  if (!changed) return brain;
  const nextBrain: ApprenticeBrain = {
    ...brain,
    concepts,
    version: brain.version + 1,
  };
  return {
    ...nextBrain,
    masteryScore: computeGraphMasteryScore(nextBrain),
  };
}

export function deleteConceptFromBrain(
  brain: ApprenticeBrain,
  conceptId: string
): ApprenticeBrain {
  if (!brain.concepts.some((c) => c.id === conceptId)) return brain;
  const concepts = brain.concepts.filter((c) => c.id !== conceptId);
  const rules = brain.rules.map((r) => ({
    ...r,
    relatedConceptIds: r.relatedConceptIds.filter((id) => id !== conceptId),
  }));
  const gaps = brain.gaps.map((g) => ({
    ...g,
    relatedConceptIds: g.relatedConceptIds.filter((id) => id !== conceptId),
  }));
  const nextBrain: ApprenticeBrain = {
    ...brain,
    concepts,
    rules,
    gaps,
    version: brain.version + 1,
  };
  return {
    ...nextBrain,
    masteryScore: computeGraphMasteryScore(nextBrain),
  };
}

export function updateRuleInBrain(
  brain: ApprenticeBrain,
  ruleId: string,
  patch: {
    statement?: string;
    condition?: string;
  },
  now = Date.now()
): ApprenticeBrain {
  let changed = false;
  const rules = brain.rules.map((r) => {
    if (r.id !== ruleId) return r;
    changed = true;
    return {
      ...r,
      statement:
        patch.statement !== undefined ? patch.statement.trim() || r.statement : r.statement,
      condition:
        patch.condition !== undefined ? patch.condition.trim() || '未说明适用边界' : r.condition,
      updatedAt: now,
    };
  });
  if (!changed) return brain;
  const nextBrain: ApprenticeBrain = {
    ...brain,
    rules,
    version: brain.version + 1,
  };
  return {
    ...nextBrain,
    masteryScore: computeGraphMasteryScore(nextBrain),
  };
}

export function deleteRuleFromBrain(
  brain: ApprenticeBrain,
  ruleId: string
): ApprenticeBrain {
  if (!brain.rules.some((r) => r.id === ruleId)) return brain;
  const nextBrain: ApprenticeBrain = {
    ...brain,
    rules: brain.rules.filter((r) => r.id !== ruleId),
    version: brain.version + 1,
  };
  return {
    ...nextBrain,
    masteryScore: computeGraphMasteryScore(nextBrain),
  };
}

/**
 * Computes a dynamic 0..100 mastery score directly from the explicit brain graph:
 * - Blank beginner starts at 0%; intermediate foundation starts at ~15%; advanced at ~30%.
 * - Teaching progress (solid concepts, bounded rules, resolved gaps) smoothly raises mastery up to 65%.
 * - Any active `flawed` node caps teaching mastery at 35% until corrected.
 * - Exam verification pushes mastery into 70..100% upon passing.
 */
export function computeGraphMasteryScore(brain: ApprenticeBrain): number {
  const { concepts, rules, gaps, studentLevel } = brain;
  if (concepts.length === 0 && rules.length === 0) return 0;

  const taughtConcepts = concepts.filter((c) => c.origin !== 'foundation');
  const taughtRules = rules.filter((r) => r.origin !== 'foundation');
  const hasFlawed = concepts.some((c) => c.status === 'flawed');

  // Pre-class baseline for intermediate / advanced students with only foundation nodes
  if (taughtConcepts.length === 0 && taughtRules.length === 0) {
    if (studentLevel === 'advanced') return 30;
    if (studentLevel === 'intermediate') return 15;
    return 10;
  }

  const baseOffset = studentLevel === 'advanced' ? 30 : studentLevel === 'intermediate' ? 15 : 0;

  // Concept quality score (0..26)
  const conceptPoints = taughtConcepts.reduce((acc, c) => {
    const statusWeight = c.status === 'solid' ? 1 : c.status === 'vague' ? 0.6 : 0.15;
    return acc + statusWeight * (0.4 + 0.6 * c.confidence) * 11;
  }, 0);
  const conceptScore = Math.min(26, conceptPoints);

  // Rule & boundary clarity score (0..18)
  const rulePoints = taughtRules.reduce((acc, r) => {
    const hasBoundary = !r.condition.includes('未说明');
    return acc + (hasBoundary ? 9 : 5.5);
  }, 0);
  const ruleScore = Math.min(18, rulePoints);

  // Gap resolution score (0..18)
  const totalGaps = gaps.length;
  const resolvedGaps = gaps.filter((g) => g.resolved).length;
  const gapScore =
    totalGaps === 0
      ? 14
      : Math.round((resolvedGaps / totalGaps) * 18);

  const raw = Math.round(baseOffset + conceptScore + ruleScore + gapScore);
  const cap = hasFlawed ? 35 : 65;
  return Math.max(5, Math.min(cap, raw));
}

export function applyExtractionPatch(
  brain: ApprenticeBrain,
  patch: BrainExtractionPatch,
  sourceMessageId: string | null,
  now = Date.now(),
  origin: NodeOrigin = 'taught'
): ApprenticeBrain {
  const concepts: ConceptNode[] = brain.concepts.map((c) => ({
    ...c,
    sourceMessageIds: [...c.sourceMessageIds],
  }));

  const labelToConceptId = new Map<string, string>();
  for (const c of concepts) {
    labelToConceptId.set(normalizeLabel(c.label), c.id);
  }

  const explicitlyFlawedConceptIds = new Set<string>();
  for (const incoming of patch.upsertConcepts) {
    const norm = normalizeLabel(incoming.label);
    const existingIndex = concepts.findIndex(
      (c) => (incoming.id && c.id === incoming.id) || normalizeLabel(c.label) === norm
    );

    if (existingIndex >= 0) {
      const prev = concepts[existingIndex];
      const nextLabel =
        isMachineSlug(incoming.label) && !isMachineSlug(prev.label)
          ? prev.label
          : incoming.label.trim();
      concepts[existingIndex] = {
        ...prev,
        label: nextLabel,
        understanding: incoming.understanding.trim(),
        confidence: incoming.confidence,
        status: incoming.status,
        origin: origin === 'taught' ? 'taught' : prev.origin,
        sourceMessageIds: sourceMessageId
          ? dedupeStrings([...prev.sourceMessageIds, sourceMessageId])
          : prev.sourceMessageIds,
        updatedAt: now,
      };
      labelToConceptId.set(norm, prev.id);
      labelToConceptId.set(normalizeLabel(nextLabel), prev.id);
      if (incoming.status === 'flawed') explicitlyFlawedConceptIds.add(prev.id);
    } else {
      const id =
        isCanonicalId('c', incoming.id) && !concepts.some((c) => c.id === incoming.id)
          ? incoming.id
          : nextId('c', concepts.map((c) => c.id));
      concepts.push({
        id,
        label: incoming.label.trim(),
        understanding: incoming.understanding.trim(),
        confidence: incoming.confidence,
        status: incoming.status,
        origin,
        sourceMessageIds: sourceMessageId ? [sourceMessageId] : [],
        updatedAt: now,
      });
      labelToConceptId.set(norm, id);
      if (incoming.status === 'flawed') explicitlyFlawedConceptIds.add(id);
    }
  }

  const removeRuleSet = new Set(patch.removeRuleIds);
  const healedConceptIds = new Set<string>();
  for (const r of brain.rules) {
    if (removeRuleSet.has(r.id)) {
      for (const cid of r.relatedConceptIds) healedConceptIds.add(cid);
    }
  }

  // When a flawed rule is retracted/corrected (or replaced with solid concepts),
  // clear stale `flawed` flags on concepts whose erroneous rule was removed.
  const hasSolidCorrection =
    removeRuleSet.size > 0 && patch.upsertConcepts.some((c) => c.status === 'solid');
  for (let i = 0; i < concepts.length; i += 1) {
    const c = concepts[i];
    if (
      c.status === 'flawed' &&
      !explicitlyFlawedConceptIds.has(c.id) &&
      (healedConceptIds.has(c.id) || hasSolidCorrection)
    ) {
      concepts[i] = {
        ...c,
        status: 'vague',
        confidence: Math.max(c.confidence, 0.65),
        updatedAt: now,
      };
    }
  }
  const allKnownRuleIds = [...brain.rules.map((r) => r.id), ...patch.removeRuleIds];
  const rules: LearnedRule[] = brain.rules
    .filter((r) => !removeRuleSet.has(r.id))
    .map((r) => ({
      ...r,
      relatedConceptIds: [...r.relatedConceptIds],
      sourceMessageIds: [...r.sourceMessageIds],
    }));

  for (const incoming of patch.upsertRules) {
    const relatedConceptIds = dedupeStrings(
      incoming.relatedConceptLabels
        .map((lbl) => labelToConceptId.get(normalizeLabel(lbl)))
        .filter((id): id is string => Boolean(id))
    );

    const existingIndex = rules.findIndex(
      (r) =>
        (incoming.id && r.id === incoming.id) ||
        normalizeLabel(r.statement) === normalizeLabel(incoming.statement)
    );

    if (existingIndex >= 0) {
      const prev = rules[existingIndex];
      rules[existingIndex] = {
        ...prev,
        statement: incoming.statement.trim(),
        condition: incoming.condition.trim() || prev.condition,
        origin: origin === 'taught' ? 'taught' : prev.origin,
        relatedConceptIds: dedupeStrings([...prev.relatedConceptIds, ...relatedConceptIds]),
        sourceMessageIds: sourceMessageId
          ? dedupeStrings([...prev.sourceMessageIds, sourceMessageId])
          : prev.sourceMessageIds,
        updatedAt: now,
      };
    } else {
      const id =
        isCanonicalId('r', incoming.id) && !allKnownRuleIds.includes(incoming.id)
          ? incoming.id
          : nextId('r', [...allKnownRuleIds, ...rules.map((r) => r.id)]);
      allKnownRuleIds.push(id);
      rules.push({
        id,
        statement: incoming.statement.trim(),
        condition: incoming.condition.trim() || '未说明适用边界',
        origin,
        relatedConceptIds,
        sourceMessageIds: sourceMessageId ? [sourceMessageId] : [],
        updatedAt: now,
      });
    }
  }

  const resolveGapSet = new Set(patch.resolveGapIds);
  const gaps: KnowledgeGap[] = brain.gaps.map((g) => ({
    ...g,
    resolved: g.resolved || resolveGapSet.has(g.id),
    relatedConceptIds: [...g.relatedConceptIds],
  }));

  const MAX_OPEN_GAPS = 3;
  let openGapCount = gaps.filter((g) => !g.resolved).length;

  for (const incoming of patch.upsertGaps) {
    const relatedConceptIds = dedupeStrings(
      incoming.relatedConceptLabels
        .map((lbl) => labelToConceptId.get(normalizeLabel(lbl)))
        .filter((id): id is string => Boolean(id))
    );
    const existingIndex = gaps.findIndex(
      (g) =>
        (incoming.id && g.id === incoming.id) ||
        normalizeLabel(g.question) === normalizeLabel(incoming.question)
    );
    if (existingIndex >= 0) {
      const wasResolved = gaps[existingIndex].resolved;
      gaps[existingIndex] = {
        ...gaps[existingIndex],
        question: incoming.question.trim(),
        relatedConceptIds: dedupeStrings([
          ...gaps[existingIndex].relatedConceptIds,
          ...relatedConceptIds,
        ]),
        resolved: false,
      };
      if (wasResolved) openGapCount += 1;
    } else if (openGapCount < MAX_OPEN_GAPS) {
      const id =
        isCanonicalId('g', incoming.id) && !gaps.some((g) => g.id === incoming.id)
          ? incoming.id
          : nextId('g', gaps.map((g) => g.id));
      gaps.push({
        id,
        question: incoming.question.trim(),
        relatedConceptIds,
        resolved: false,
      });
      openGapCount += 1;
    }
  }

  const shouldAutoTitle =
    brain.sessionMode === 'freetalk' &&
    (!brain.subject || brain.subject === '自由漫谈') &&
    Boolean(patch.suggestedTitle && patch.suggestedTitle.trim().length >= 2);
  const nextSubject = shouldAutoTitle
    ? patch.suggestedTitle!.trim().slice(0, 24)
    : brain.subject;

  const nextBrain: ApprenticeBrain = {
    ...brain,
    subject: nextSubject,
    concepts,
    rules,
    gaps,
    version: brain.version + 1,
  };

  const graphScore = computeGraphMasteryScore(nextBrain);
  const hasFlawed = concepts.some((c) => c.status === 'flawed');
  const masteryScore = hasFlawed
    ? graphScore
    : brain.masteryScore > 65
      ? brain.masteryScore
      : graphScore;

  return {
    ...nextBrain,
    masteryScore,
  };
}

export function applyExamDiagnosis(
  brain: ApprenticeBrain,
  diagnosis: ExamDiagnosis,
  usedConceptIds: string[] = [],
  now = Date.now()
): ApprenticeBrain {
  const blamedConceptSet = new Set(diagnosis.blamedConceptIds);
  const blamedRuleSet = new Set(diagnosis.blamedRuleIds);
  const usedConceptSet = new Set(usedConceptIds);

  // Also flag concepts linked to blamed rules
  for (const rule of brain.rules) {
    if (blamedRuleSet.has(rule.id)) {
      for (const cid of rule.relatedConceptIds) {
        blamedConceptSet.add(cid);
      }
    }
  }

  const isPartialFail = !diagnosis.isCorrect && diagnosis.score >= 50;

  const concepts = brain.concepts.map((c) => {
    if (!diagnosis.isCorrect && blamedConceptSet.has(c.id)) {
      if (isPartialFail && c.status !== 'flawed') {
        return {
          ...c,
          status: 'vague' as const,
          confidence: Math.min(c.confidence, 0.6),
          updatedAt: now,
        };
      }
      return {
        ...c,
        status: 'flawed' as const,
        confidence: Math.min(c.confidence, 0.35),
        updatedAt: now,
      };
    }
    if (diagnosis.isCorrect && usedConceptSet.has(c.id)) {
      return {
        ...c,
        status: 'solid' as const,
        confidence: Math.max(c.confidence, diagnosis.score >= 85 ? 0.9 : 0.8),
        updatedAt: now,
      };
    }
    return c;
  });

  const provisional: ApprenticeBrain = {
    ...brain,
    concepts,
    version: brain.version + 1,
  };
  const graphScore = computeGraphMasteryScore(provisional);
  const basePassScore = Math.round(Math.max(graphScore, 60) * 0.25 + diagnosis.score * 0.75);
  const masteryScore = diagnosis.isCorrect
    ? Math.min(
        100,
        brain.masteryScore >= 70
          ? Math.max(basePassScore, Math.round(brain.masteryScore * 0.5 + diagnosis.score * 0.5))
          : basePassScore
      )
    : isPartialFail
      ? Math.min(65, Math.max(40, Math.round(Math.max(graphScore, 40) * 0.35 + diagnosis.score * 0.65)))
      : Math.min(40, Math.round(graphScore * 0.5 + diagnosis.score * 0.5));

  return {
    ...provisional,
    masteryScore,
  };
}

/**
 * Isolated snapshot of the apprentice's brain for Exam Mode.
 * Deliberately strips conversation history & external context to prevent pre-trained leakage.
 */
export interface IsolatedExamBrainView {
  subject: string;
  apprenticeName: string;
  studentLevel: StudentLevel;
  sessionMode: SessionMode;
  concepts: Array<{
    id: string;
    label: string;
    understanding: string;
    status: string;
    origin?: NodeOrigin;
  }>;
  rules: Array<{
    id: string;
    statement: string;
    condition: string;
    origin?: NodeOrigin;
    relatedConceptIds: string[];
  }>;
  unresolvedGaps: Array<{
    id: string;
    question: string;
  }>;
}

export function serializeBrainForExam(brain: ApprenticeBrain): IsolatedExamBrainView {
  return {
    subject: brain.subject,
    apprenticeName: brain.apprenticeName,
    studentLevel: brain.studentLevel ?? 'beginner',
    sessionMode: brain.sessionMode ?? 'structured',
    concepts: brain.concepts.map((c) => ({
      id: c.id,
      label: c.label,
      understanding: c.understanding,
      status: c.status,
      origin: c.origin,
    })),
    rules: brain.rules.map((r) => ({
      id: r.id,
      statement: r.statement,
      condition: r.condition,
      origin: r.origin,
      relatedConceptIds: r.relatedConceptIds,
    })),
    unresolvedGaps: brain.gaps
      .filter((g) => !g.resolved)
      .map((g) => ({
        id: g.id,
        question: g.question,
      })),
  };
}

export interface TracedOrigin {
  blamedRules: LearnedRule[];
  blamedConcepts: ConceptNode[];
  sourceMessages: TeachingMessage[];
}

/**
 * Deterministically maps blamed rule/concept IDs back to the exact student messages
 * that originally introduced or modified them.
 */
export function traceRuleOrigins(
  brain: ApprenticeBrain,
  blamedRuleIds: string[],
  blamedConceptIds: string[]
): TracedOrigin {
  const ruleSet = new Set(blamedRuleIds);
  const conceptSet = new Set(blamedConceptIds);

  const blamedRules = brain.rules.filter((r) => ruleSet.has(r.id));
  for (const rule of blamedRules) {
    for (const cid of rule.relatedConceptIds) {
      conceptSet.add(cid);
    }
  }
  const blamedConcepts = brain.concepts.filter((c) => conceptSet.has(c.id));

  const msgIds = new Set<string>();
  for (const r of blamedRules) {
    for (const mid of r.sourceMessageIds) msgIds.add(mid);
  }
  for (const c of blamedConcepts) {
    for (const mid of c.sourceMessageIds) msgIds.add(mid);
  }

  const sourceMessages = brain.messages.filter((m) => msgIds.has(m.id));
  return {
    blamedRules,
    blamedConcepts,
    sourceMessages,
  };
}
