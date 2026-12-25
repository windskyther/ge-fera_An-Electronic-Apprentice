import {
  appendMessage,
  applyExamDiagnosis,
  applyExtractionPatch,
  computeBrainDiff,
  serializeBrainForExam,
  traceRuleOrigins,
  type TracedOrigin,
} from './brain/reducer.js';
import {
  ApprenticeChatReplySchema,
  ApprenticeExamAnswerSchema,
  BrainExtractionPatchSchema,
  DocumentOutlineSchema,
  ExamDiagnosisSchema,
  GeneratedQuestionListSchema,
  type ApprenticeBrain,
  type ApprenticeChatReply,
  type ApprenticeExamAnswer,
  type BrainExtractionPatch,
  type ExamDiagnosis,
  type ExamQuestion,
  type StudentLevel,
  type TeachingImageAttachment,
  type TeachingMessage,
} from './brain/schema.js';
import {
  formatViolationFeedback,
  verifyExamGroundedness,
  type GroundednessReport,
} from './brain/verifier.js';
import {
  buildStudyMaterialDigest,
  type DocumentKeyPoint,
  type ReferenceDocument,
  type ReferenceExcerpt,
} from './documents/chunker.js';
import type { LLMClient } from './llm/client.js';
import {
  buildApprenticeExamMessages,
  buildApprenticeTeachMessages,
  buildBrainQuestionGeneratorMessages,
  buildDocumentOutlineMessages,
  buildExaminerDiagnosisMessages,
  buildExtractorMessages,
  buildFoundationGeneratorMessages,
  buildQuestionGeneratorMessages,
} from './prompts/index.js';

export interface TeachTurnResult {
  brain: ApprenticeBrain;
  studentMessage: TeachingMessage;
  apprenticeMessage: TeachingMessage;
  patch: BrainExtractionPatch;
  apprenticeReply: ApprenticeChatReply;
}

export interface ExamTurnResult {
  brain: ApprenticeBrain;
  answer: ApprenticeExamAnswer;
  groundedness: GroundednessReport;
  retriesUsed: number;
  diagnosis: ExamDiagnosis;
  tracedOrigins: TracedOrigin;
}

export class ApprenticeEngine {
  private readonly llm: LLMClient;

  constructor(llm: LLMClient) {
    this.llm = llm;
  }

  /**
   * Teaching loop:
   * 1. Record student message
   * 2. Run Extractor -> patch ApprenticeBrain (preserving flaws & gaps)
   * 3. Run Apprentice (Teach mode) -> generate literal paraphrase & follow-up question
   */
  async teach(
    brain: ApprenticeBrain,
    studentText: string,
    options?: {
      onReplyStream?: (partialReply: string) => void;
      signal?: AbortSignal;
      images?: TeachingImageAttachment[];
    }
  ): Promise<TeachTurnResult> {
    const images = options?.images && options.images.length > 0 ? options.images : undefined;
    const effectiveText = studentText.trim() || (images ? '（附带讲解图片）' : '');
    const step1 = appendMessage(brain, 'student', effectiveText, Date.now(), undefined, {
      images,
    });

    const extractMessages = buildExtractorMessages(step1.brain, effectiveText, images);
    const patch = await this.llm.completeJson(extractMessages, BrainExtractionPatchSchema, {
      temperature: 0.1,
      signal: options?.signal,
    });

    const patchedBrain = applyExtractionPatch(step1.brain, patch, step1.message.id);
    const isolatedView = serializeBrainForExam(patchedBrain);

    // Pass short recent context ONLY in Free-Talk teaching mode (Exam mode remains 100% isolated)
    const recentHistory =
      patchedBrain.sessionMode === 'freetalk' ? brain.messages.slice(-4) : [];
    const teachMessages = buildApprenticeTeachMessages(
      isolatedView,
      effectiveText,
      recentHistory,
      images
    );
    const apprenticeReply = await this.llm.completeJson(teachMessages, ApprenticeChatReplySchema, {
      temperature: patchedBrain.sessionMode === 'freetalk' ? 0.8 : 0.7,
      streamField: options?.onReplyStream ? 'reply' : undefined,
      onStreamText: options?.onReplyStream,
      signal: options?.signal,
    });

    const diff = computeBrainDiff(brain, patchedBrain);
    const hasDiff =
      diff.addedConceptIds.length > 0 ||
      diff.updatedConceptIds.length > 0 ||
      diff.addedRuleIds.length > 0 ||
      diff.updatedRuleIds.length > 0 ||
      diff.removedRuleIds.length > 0 ||
      diff.resolvedGapCount > 0;

    const openGaps = patchedBrain.gaps.filter((g) => !g.resolved);
    const openGapById = new Map(openGaps.map((g) => [g.id, g]));
    const openGapByNormQ = new Map(
      openGaps.map((g) => [g.question.trim().toLowerCase().replace(/\s+/g, ' '), g.id])
    );

    const turnGapIds: string[] = [];
    if (apprenticeReply.focusedGapId && openGapById.has(apprenticeReply.focusedGapId)) {
      turnGapIds.push(apprenticeReply.focusedGapId);
    }
    for (const incomingGap of patch.upsertGaps) {
      const matchedId =
        (incomingGap.id && openGapById.has(incomingGap.id) ? incomingGap.id : undefined) ??
        openGapByNormQ.get(incomingGap.question.trim().toLowerCase().replace(/\s+/g, ' '));
      if (matchedId && !turnGapIds.includes(matchedId)) {
        turnGapIds.push(matchedId);
      }
    }

    const step2 = appendMessage(
      patchedBrain,
      'apprentice',
      apprenticeReply.reply,
      Date.now(),
      turnGapIds,
      { brainDiff: hasDiff ? diff : undefined }
    );

    return {
      brain: step2.brain,
      studentMessage: step1.message,
      apprenticeMessage: step2.message,
      patch,
      apprenticeReply,
    };
  }

  /**
   * Exam loop with Two-Layer Anti-Leakage Defense:
   * Layer 1: Isolated Brain JSON + Grounded CoT Prompt
   * Layer 2: Deterministic code-level ID verifier + automatic strict retry on violation
   * Followed by Examiner grading & deterministic trace-back to exact student messages.
   */
  async takeExam(
    brain: ApprenticeBrain,
    question: ExamQuestion,
    options: { maxLeakageRetries?: number; referenceExcerpts?: ReferenceExcerpt[] } = {}
  ): Promise<ExamTurnResult> {
    const maxLeakageRetries = options.maxLeakageRetries ?? 1;
    const referenceExcerpts = options.referenceExcerpts ?? [];
    const isolatedBrain = serializeBrainForExam(brain);

    let answer!: ApprenticeExamAnswer;
    let groundedness!: GroundednessReport;
    let retriesUsed = 0;
    let feedback: string | undefined;

    for (let attempt = 0; attempt <= maxLeakageRetries; attempt++) {
      // Student strictly receives ONLY IsolatedExamBrainView — NEVER reference documents!
      const examMessages = buildApprenticeExamMessages(isolatedBrain, question.prompt, feedback);
      answer = await this.llm.completeJson(examMessages, ApprenticeExamAnswerSchema, {
        temperature: 0.1,
      });
      groundedness = verifyExamGroundedness(isolatedBrain, answer);

      if (groundedness.isGrounded || attempt === maxLeakageRetries) {
        break;
      }
      retriesUsed += 1;
      feedback = formatViolationFeedback(groundedness);
    }

    const diagnosisMessages = buildExaminerDiagnosisMessages(
      isolatedBrain,
      question,
      answer,
      referenceExcerpts
    );
    const rawDiagnosis = await this.llm.completeJson(diagnosisMessages, ExamDiagnosisSchema, {
      temperature: 0.1,
    });

    // Deterministic score <-> isCorrect alignment to avoid harsh/contradictory verdicts
    // (e.g. 75/100 marked false for minor wording, or abstention marked true)
    let normalizedScore = rawDiagnosis.score;
    let normalizedIsCorrect = rawDiagnosis.isCorrect;
    if (!answer.canAnswer) {
      normalizedIsCorrect = false;
      normalizedScore = Math.min(normalizedScore, 20);
    } else if (normalizedScore >= 70 && !normalizedIsCorrect) {
      normalizedIsCorrect = true;
    } else if (normalizedScore < 60 && normalizedIsCorrect) {
      normalizedIsCorrect = false;
    }

    // Only blame all cited rules/concepts as fallback on genuine failure (< 60),
    // never over-penalize passing or mild partial-credit answers
    const effectiveBlamedRuleIds = normalizedIsCorrect
      ? []
      : rawDiagnosis.blamedRuleIds.length > 0
        ? rawDiagnosis.blamedRuleIds
        : normalizedScore < 60
          ? groundedness.citedRuleIds
          : [];
    const effectiveBlamedConceptIds = normalizedIsCorrect
      ? []
      : rawDiagnosis.blamedConceptIds.length > 0
        ? rawDiagnosis.blamedConceptIds
        : normalizedScore < 60
          ? groundedness.citedConceptIds
          : [];

    const normalizedDiagnosis: ExamDiagnosis = {
      ...rawDiagnosis,
      isCorrect: normalizedIsCorrect,
      score: normalizedScore,
      misconceptionSummary: normalizedIsCorrect ? null : rawDiagnosis.misconceptionSummary,
      blamedRuleIds: effectiveBlamedRuleIds,
      blamedConceptIds: effectiveBlamedConceptIds,
    };

    const tracedOrigins = traceRuleOrigins(
      brain,
      effectiveBlamedRuleIds,
      effectiveBlamedConceptIds
    );

    const updatedBrain = applyExamDiagnosis(
      brain,
      normalizedDiagnosis,
      groundedness.citedConceptIds
    );

    return {
      brain: updatedBrain,
      answer,
      groundedness,
      retriesUsed,
      diagnosis: normalizedDiagnosis,
      tracedOrigins,
    };
  }

  /**
   * Generates misconception-probing exam questions from arbitrary study notes or textbook text.
   */
  async generateQuestions(
    subject: string,
    studyMaterial: string,
    count = 3
  ): Promise<ExamQuestion[]> {
    const messages = buildQuestionGeneratorMessages(subject, studyMaterial, count);
    const result = await this.llm.completeJson(messages, GeneratedQuestionListSchema, {
      temperature: 0.4,
    });
    return result.questions.map((q, idx) => ({
      ...q,
      id: q.id || `gen_q${idx + 1}_${Date.now()}`,
    }));
  }

  /**
   * Generates targeted misconception-probing exam question(s) directly from
   * what has been discussed so far in the explicit brain graph (zero study notes needed).
   */
  async generateQuestionsFromBrain(
    brain: ApprenticeBrain,
    count = 1,
    referenceExcerpts: ReferenceExcerpt[] = []
  ): Promise<ExamQuestion[]> {
    const isolatedBrain = serializeBrainForExam(brain);
    const messages = buildBrainQuestionGeneratorMessages(isolatedBrain, count, referenceExcerpts);
    const result = await this.llm.completeJson(messages, GeneratedQuestionListSchema, {
      temperature: 0.4,
    });
    return result.questions.map((q, idx) => ({
      ...q,
      id: `live_q${idx + 1}_${Date.now()}`,
    }));
  }

  /**
   * Extracts a concise 5~10 item knowledge-point outline from an uploaded document
   * once at import time so real-time coverage diff needs zero extra LLM calls.
   */
  async extractDocumentOutline(
    subject: string,
    doc: Pick<ReferenceDocument, 'fileName' | 'chunks'>
  ): Promise<DocumentKeyPoint[]> {
    const digest = buildStudyMaterialDigest([doc], '', 6500);
    if (!digest.trim()) return [];
    const messages = buildDocumentOutlineMessages(subject, doc.fileName, digest);
    const result = await this.llm.completeJson(messages, DocumentOutlineSchema, {
      temperature: 0.2,
    });
    return result.keyPoints.slice(0, 12).map((kp, idx) => ({
      id: kp.id || `kp${idx + 1}`,
      title: kp.title.trim(),
      summary: kp.summary.trim(),
      location: kp.location.trim() || '文档正文',
    }));
  }

  /**
   * Seeds initial prerequisite foundation nodes for intermediate / advanced students
   * without leaking the core target misconception of the topic.
   */
  async seedFoundation(
    brain: ApprenticeBrain,
    level: Exclude<StudentLevel, 'beginner'>,
    studyMaterial = ''
  ): Promise<ApprenticeBrain> {
    const messages = buildFoundationGeneratorMessages(brain.subject, level, studyMaterial);
    const patch = await this.llm.completeJson(messages, BrainExtractionPatchSchema, {
      temperature: 0.2,
    });
    return applyExtractionPatch(brain, patch, null, Date.now(), 'foundation');
  }
}
