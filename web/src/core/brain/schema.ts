import { z } from 'zod';

// --- Resilient Coercion Helpers for Open-Source / Self-Hosted LLMs ---

function coerceBoolean(fallback = false) {
  return z.preprocess((v) => {
    if (typeof v === 'boolean') return v;
    if (typeof v === 'number') return v !== 0;
    if (typeof v === 'string') {
      const s = v.trim().toLowerCase();
      if (['true', 'yes', '1', '是', '正确'].includes(s)) return true;
      if (['false', 'no', '0', '否', '错误'].includes(s)) return false;
    }
    return fallback;
  }, z.boolean());
}

function coerceConfidence(fallback = 0.5) {
  return z.preprocess((v) => {
    const n = typeof v === 'number' ? v : typeof v === 'string' ? Number(v.replace('%', '').trim()) : NaN;
    if (!Number.isFinite(n)) return fallback;
    const normalized = n > 1 && n <= 100 ? n / 100 : n;
    return Math.max(0, Math.min(1, normalized));
  }, z.number().min(0).max(1));
}

function coerceScore(fallback = 0) {
  return z.preprocess((v) => {
    const n = typeof v === 'number' ? v : typeof v === 'string' ? Number(v.replace(/[^\d.-]/g, '')) : NaN;
    if (!Number.isFinite(n)) return fallback;
    return Math.round(Math.max(0, Math.min(100, n)));
  }, z.number().min(0).max(100));
}

function nullishString(fallback = '') {
  return z.preprocess((v) => {
    if (v == null) return fallback;
    if (typeof v === 'string') return v.trim() || fallback;
    if (typeof v === 'number' || typeof v === 'boolean') return String(v);
    return fallback;
  }, z.string());
}

function nonEmptyString(fallback: string) {
  return z.preprocess((v) => {
    if (typeof v === 'string' && v.trim().length > 0) return v.trim();
    if (typeof v === 'number' || typeof v === 'boolean') return String(v);
    return fallback;
  }, z.string().min(1));
}

function nullableString() {
  return z.preprocess((v) => {
    if (v == null) return null;
    if (typeof v === 'string') return v.trim() ? v.trim() : null;
    return String(v);
  }, z.string().nullable());
}

function resilientStringArray() {
  return z.preprocess((v) => {
    if (v == null) return [];
    if (Array.isArray(v)) {
      return v
        .map((item) => (typeof item === 'string' ? item.trim() : item == null ? '' : String(item)))
        .filter(Boolean);
    }
    if (typeof v === 'string' && v.trim()) return [v.trim()];
    return [];
  }, z.array(z.string()));
}

function nullishArray<T extends z.ZodTypeAny>(itemSchema: T) {
  return z.preprocess((v) => (Array.isArray(v) ? v : []), z.array(itemSchema));
}

function normalizeNodeStatus(raw: unknown): 'vague' | 'flawed' | 'solid' {
  if (typeof raw !== 'string') return 'vague';
  const s = raw.trim().toLowerCase();
  if (['solid', 'clear', 'good', 'mastered', '扎实', '清晰', '掌握', '正确'].includes(s)) return 'solid';
  if (['flawed', 'wrong', 'error', 'mistake', '错误', '误区', '漏洞', '存疑', '偏差'].includes(s)) return 'flawed';
  return 'vague';
}

function normalizeTeachEmotion(
  raw: unknown
): 'curious' | 'confused' | 'taking_notes' | 'aha' | 'confident' {
  if (typeof raw !== 'string') return 'curious';
  const s = raw.trim().toLowerCase();
  if (['confused', 'puzzled', 'doubt', '疑惑', '困惑', '不懂'].includes(s)) return 'confused';
  if (['taking_notes', 'notes', 'recording', '记笔记', '记录', '认真'].includes(s)) return 'taking_notes';
  if (['aha', 'enlightened', 'happy', '顿悟', '明白', '豁然开朗'].includes(s)) return 'aha';
  if (['confident', 'sure', '自信', '肯定'].includes(s)) return 'confident';
  return 'curious';
}

function normalizeExamEmotion(raw: unknown): 'confident' | 'unsure' | 'stuck' {
  if (typeof raw !== 'string') return 'unsure';
  const s = raw.trim().toLowerCase();
  if (['confident', 'sure', '自信'].includes(s)) return 'confident';
  if (['stuck', 'blank', 'confused', '不会', '卡壳', '空白'].includes(s)) return 'stuck';
  return 'unsure';
}

// --- Core Domain Schemas ---

export const NodeStatusSchema = z.enum(['vague', 'flawed', 'solid']);
export type NodeStatus = z.infer<typeof NodeStatusSchema>;

export const StudentLevelSchema = z.enum(['beginner', 'intermediate', 'advanced']);
export type StudentLevel = z.infer<typeof StudentLevelSchema>;

export const SessionModeSchema = z.enum(['structured', 'freetalk']);
export type SessionMode = z.infer<typeof SessionModeSchema>;

export const NodeOriginSchema = z.enum(['taught', 'foundation']);
export type NodeOrigin = z.infer<typeof NodeOriginSchema>;

export const ApprenticeEmotionSchema = z.enum([
  'curious',
  'confused',
  'taking_notes',
  'aha',
  'confident',
  'unsure',
  'stuck',
]);
export type ApprenticeEmotion = z.infer<typeof ApprenticeEmotionSchema>;

export const ConceptNodeSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  understanding: z.string().min(1),
  confidence: z.number().min(0).max(1),
  status: NodeStatusSchema,
  origin: NodeOriginSchema.default('taught'),
  sourceMessageIds: z.array(z.string()).default([]),
  updatedAt: z.number().int().nonnegative(),
});
export type ConceptNode = z.infer<typeof ConceptNodeSchema>;

export const LearnedRuleSchema = z.object({
  id: z.string().min(1),
  statement: z.string().min(1),
  condition: z.string().default('未说明适用边界'),
  origin: NodeOriginSchema.default('taught'),
  relatedConceptIds: z.array(z.string()).default([]),
  sourceMessageIds: z.array(z.string()).default([]),
  updatedAt: z.number().int().nonnegative(),
});
export type LearnedRule = z.infer<typeof LearnedRuleSchema>;

export const KnowledgeGapSchema = z.object({
  id: z.string().min(1),
  question: z.string().min(1),
  relatedConceptIds: z.array(z.string()).default([]),
  resolved: z.boolean().default(false),
});
export type KnowledgeGap = z.infer<typeof KnowledgeGapSchema>;

export const TeachingBrainDiffSchema = z.object({
  addedConceptIds: z.array(z.string()).default([]),
  updatedConceptIds: z.array(z.string()).default([]),
  addedRuleIds: z.array(z.string()).default([]),
  updatedRuleIds: z.array(z.string()).default([]),
  removedRuleIds: z.array(z.string()).default([]),
  resolvedGapCount: z.number().int().nonnegative().default(0),
  addedGapCount: z.number().int().nonnegative().default(0),
});
export type TeachingBrainDiff = z.infer<typeof TeachingBrainDiffSchema>;

export const TeachingImageAttachmentSchema = z.object({
  fileName: z.string().min(1),
  dataUrl: z.string().min(1),
});
export type TeachingImageAttachment = z.infer<typeof TeachingImageAttachmentSchema>;

export const TeachingMessageSchema = z.object({
  id: z.string().min(1),
  role: z.enum(['student', 'apprentice']),
  content: z.string().min(1),
  timestamp: z.number().int().nonnegative(),
  gapIds: z.array(z.string()).optional(),
  brainDiff: TeachingBrainDiffSchema.optional(),
  images: z.array(TeachingImageAttachmentSchema).optional(),
});
export type TeachingMessage = z.infer<typeof TeachingMessageSchema>;

export const ApprenticeBrainSchema = z.object({
  id: z.string().min(1),
  subject: z.string().min(1),
  apprenticeName: z.string().min(1).default('小悟'),
  studentLevel: StudentLevelSchema.default('beginner'),
  sessionMode: SessionModeSchema.default('structured'),
  concepts: z.array(ConceptNodeSchema).default([]),
  rules: z.array(LearnedRuleSchema).default([]),
  gaps: z.array(KnowledgeGapSchema).default([]),
  messages: z.array(TeachingMessageSchema).default([]),
  masteryScore: z.number().min(0).max(100).default(0),
  version: z.number().int().nonnegative().default(0),
});
export type ApprenticeBrain = z.infer<typeof ApprenticeBrainSchema>;

// --- Resilient Structured LLM Output Schemas ---

const OptionalIdSchema = z.preprocess(
  (v) => (typeof v === 'string' && v.trim().length > 0 ? v.trim() : undefined),
  z.string().min(1).optional()
);

export const BrainExtractionPatchSchema = z.object({
  upsertConcepts: nullishArray(
    z.object({
      id: OptionalIdSchema,
      label: nonEmptyString('未命名概念'),
      understanding: nonEmptyString('待进一步明确'),
      confidence: coerceConfidence(0.5),
      status: z.preprocess(normalizeNodeStatus, NodeStatusSchema),
    })
  ),
  upsertRules: nullishArray(
    z.object({
      id: OptionalIdSchema,
      statement: nonEmptyString('未提取到完整规则'),
      condition: nullishString('未说明适用边界'),
      relatedConceptLabels: resilientStringArray(),
    })
  ),
  removeRuleIds: resilientStringArray(),
  upsertGaps: nullishArray(
    z.object({
      id: OptionalIdSchema,
      question: nonEmptyString('适用边界尚不明确'),
      relatedConceptLabels: resilientStringArray(),
    })
  ),
  resolveGapIds: resilientStringArray(),
  suggestedTitle: nullableString().optional(),
  extractionNotes: nullishString(''),
});
export type BrainExtractionPatch = z.infer<typeof BrainExtractionPatchSchema>;

export const ApprenticeChatReplySchema = z.object({
  reply: nonEmptyString('嗯嗯听懂了一半，这块能再举个例子讲讲吗？'),
  emotion: z.preprocess(
    normalizeTeachEmotion,
    z.enum(['curious', 'confused', 'taking_notes', 'aha', 'confident'])
  ),
  focusedGapId: nullableString(),
  readyForExam: coerceBoolean(false),
});
export type ApprenticeChatReply = z.infer<typeof ApprenticeChatReplySchema>;

export const ExamReasoningStepSchema = z.object({
  step: nonEmptyString('基于已学规则推演'),
  usedRuleIds: resilientStringArray(),
  usedConceptIds: resilientStringArray(),
  isGuess: coerceBoolean(false),
});
export type ExamReasoningStep = z.infer<typeof ExamReasoningStepSchema>;

export const ApprenticeExamAnswerSchema = z.object({
  canAnswer: coerceBoolean(false),
  missingKnowledge: nullableString(),
  thoughtSteps: nullishArray(ExamReasoningStepSchema),
  finalAnswer: nonEmptyString('老师，这块内容还没教过我，我真做不出来。'),
  confidence: coerceConfidence(0.5),
  emotion: z.preprocess(normalizeExamEmotion, z.enum(['confident', 'unsure', 'stuck'])),
});
export type ApprenticeExamAnswer = z.infer<typeof ApprenticeExamAnswerSchema>;

export const ExamQuestionSchema = z.object({
  id: nonEmptyString(`q_${Date.now()}`),
  prompt: z.string().min(1),
  referenceAnswer: nonEmptyString('需结合核心概念与适用边界作答'),
  keyPoints: resilientStringArray(),
  targetMisconception: nullishString(''),
  sourceCitation: nullableString().optional(),
});
export type ExamQuestion = z.infer<typeof ExamQuestionSchema>;

export const GeneratedQuestionListSchema = z.object({
  questions: nullishArray(ExamQuestionSchema).refine((arr) => arr.length >= 1, {
    message: '至少需要生成 1 道考题',
  }),
});
export type GeneratedQuestionList = z.infer<typeof GeneratedQuestionListSchema>;

export const DocumentKeyPointItemSchema = z.object({
  id: OptionalIdSchema,
  title: nonEmptyString('核心知识点'),
  summary: nullishString(''),
  location: nullishString('文档正文'),
});

export const DocumentOutlineSchema = z.object({
  keyPoints: nullishArray(DocumentKeyPointItemSchema),
});
export type DocumentOutline = z.infer<typeof DocumentOutlineSchema>;

export const ExamDiagnosisSchema = z.object({
  isCorrect: coerceBoolean(false),
  score: coerceScore(0),
  verdict: nonEmptyString('已完成判卷'),
  misconceptionSummary: nullableString(),
  blamedRuleIds: resilientStringArray(),
  blamedConceptIds: resilientStringArray(),
  suggestedTeachingHint: nonEmptyString('请回到课堂补充关键概念和适用条件。'),
  documentReference: nullableString().optional(),
});
export type ExamDiagnosis = z.infer<typeof ExamDiagnosisSchema>;
