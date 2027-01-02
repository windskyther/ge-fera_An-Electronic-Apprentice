import { create } from 'zustand';
import {
  ApprenticeBrainSchema,
  ApprenticeEngine,
  CaptureEngine,
  DemoSimulatorClient,
  OpenAICompatibleClient,
  StudyAssistEngine,
  StudyRouterEngine,
  appendMessage,
  applyExtractionPatch,
  buildStudyMaterialDigest,
  buildCourseCompositeBrain,
  computeGraphMasteryScore,
  createEmptyBrain,
  createReviewCard,
  deleteConceptFromBrain,
  deleteRuleFromBrain,
  detectCaptureConflict,
  detectNativeWebSearchProvider,
  enqueueSyncEnvelope,
  isAbortError,
  mergeWorkspaceSnapshot,
  performWebSearch,
  parseTrailingCourseSuggestion,
  polishStudioArtifactWithLLM,
  resolveCaptureConflict,
  resolveWeakSessionsFromDiagnosis,
  retrieveRelevantExcerpts,
  scheduleNextReview,
  searchKnowledgeBase,
  updateConceptInBrain,
  updateRuleInBrain,
  type AssistMode,
  type CaptureKind,
  type ConflictResolutionStrategy,
  type Course,
  type CourseCategory,
  type ExamQuestion,
  type HelpLevel,
  type HomeAnswerStyle,
  type HomeChatMessage,
  type HomeExplicitContextRef,
  type HomeResolvedContext,
  type HomeRouteActionBadge,
  type LLMClient,
  type NodeStatus,
  type ParsedDocumentDraft,
  type ReferenceDocument,
  type ReviewCard,
  type ReviewQuality,
  type SketchCheckResult,
  type StudentLevel,
  type StudyAnnotation,
  type StudyAssistResult,
  type StudyArtifact,
  type StudyCapture,
  type StudyConnection,
  type SyncConflictItem,
  type SyncEnvelope,
  type TeachingImageAttachment,
  type WorkspaceSyncPayload,
} from '@core/index.js';
import { PRESET_SCENARIOS } from '../presets/index.js';
import { buildStarterCourseBundles } from '../presets/courses.js';
import {
  broadcastCrossWindowSync,
  getPlatformFetch,
  getWebSearchFetch,
  isCapacitorNativeRuntime,
  isTauriRuntime,
} from '../platform/desktop.js';
import {
  DEFAULT_SETTINGS,
  db,
  type AppSettings,
  type DocumentBlobRecord,
  type ExamRecord,
  type HomeConversation,
  type StudySession,
} from './db.js';
import { z } from 'zod';

export type AppView = 'today' | 'courses' | 'reader' | 'apprentice' | 'hub';
export type WorkspaceTab = 'chat' | 'exam';

export interface StorageBreakdown {
  totalBytes: number;
  pdfBytes: number;
  imageBytes: number;
  dataBytes: number;
  counts: {
    courses: number;
    documents: number;
    captures: number;
    sessions: number;
    conversations: number;
    reviewCards: number;
  };
}

export interface CourseExamItemResult {
  question: ExamQuestion & { sourceSessionId?: string; sourceSessionTitle?: string };
  examRecord?: ExamRecord;
  weakSessions: Array<{ sessionId: string; sessionTitle: string }>;
}

export interface StreamingCaptureState {
  id: string;
  courseId: string;
  title: string;
  mediaDataUrl: string;
  markdown: string;
}

interface AppState {
  initialized: boolean;

  // Core ge-fēra Study Hub entities
  courses: Course[];
  documents: ReferenceDocument[];
  annotations: StudyAnnotation[];
  captures: StudyCapture[];
  connections: StudyConnection[];
  dismissedConnectionKeys: string[];
  reviewCards: ReviewCard[];
  dismissedReviewIds: string[];
  artifacts: StudyArtifact[];
  homeConversations: HomeConversation[];
  activeHomeConversationId: string | null;
  homeMessages: HomeChatMessage[];
  syncOfflineQueue: SyncEnvelope[];
  syncConflicts: SyncConflictItem[];

  // Signature Electronic Apprentice entities
  sessions: StudySession[];
  settings: AppSettings;

  // Active navigation & workspace selections
  activeView: AppView;
  activeCourseId: string | null;
  activeDocumentId: string | null;
  readerTargetLocation: string | null;
  activeSessionId: string | null;
  activeCaptureId: string | null;
  activeTab: WorkspaceTab;

  // UI transient states
  isTeaching: boolean;
  isExamining: boolean;
  isGeneratingQuestions: boolean;
  isExtractingOutline: boolean;
  isAssistingReader: boolean;
  routingHomeByConv: Record<string, boolean>;
  homeRoutingStageByConv: Record<string, 'searching' | 'thinking'>;
  streamingHomeReplyByConv: Record<string, string>;
  isAnalyzingCapture: boolean;
  streamingCapture: StreamingCaptureState | null;
  streamingTeachingReply: string;
  errorBanner: string | null;

  // Cross-panel highlight & traceback states
  highlightedMessageId: string | null;
  highlightedNodeId: string | null;
  activeBlamedRuleIds: string[];
  activeBlamedConceptIds: string[];
  selectedQuestionId: string | null;
  draftTeachingText: string;

  // Lifecycle & Navigation
  init: (preferredSessionId?: string | null) => Promise<void>;
  syncFromStorage: () => Promise<void>;
  setActiveView: (view: AppView) => void;
  setActiveTab: (tab: WorkspaceTab) => void;
  setDraftTeachingText: (text: string) => void;
  clearError: () => void;

  // Home AI Orchestrator Chat (Multi-Conversation)
  sendHomeMessage: (
    text: string,
    files?: Array<{
      draft: ParsedDocumentDraft;
      binaryBlob?: Omit<DocumentBlobRecord, 'documentId'>;
    }>,
    images?: Array<{
      fileName: string;
      dataUrl: string;
    }>,
    options?: {
      webSearch?: boolean;
      contextRefs?: HomeExplicitContextRef[];
      answerStyle?: HomeAnswerStyle;
    }
  ) => Promise<void>;
  selectHomeConversation: (conversationId: string) => void;
  startNewHomeConversation: () => void;
  togglePinHomeConversation: (conversationId: string) => Promise<void>;
  renameHomeConversation: (conversationId: string, title: string) => Promise<void>;
  deleteHomeConversation: (conversationId: string) => Promise<void>;
  stopHomeMessage: (conversationId?: string) => void;
  regenerateHomeMessage: (
    conversationId?: string,
    options?: {
      webSearch?: boolean;
      contextRefs?: HomeExplicitContextRef[];
      answerStyle?: HomeAnswerStyle;
    }
  ) => Promise<void>;
  editAndResendHomeMessage: (
    messageId: string,
    newContent: string,
    options?: {
      webSearch?: boolean;
      contextRefs?: HomeExplicitContextRef[];
      answerStyle?: HomeAnswerStyle;
    }
  ) => Promise<void>;
  clearHomeMessages: () => Promise<void>;
  // Cross-device Sync & Studio
  buildWorkspaceSnapshot: (options?: {
    requestReply?: boolean;
    includeLargeMedia?: boolean;
  }) => WorkspaceSyncPayload;
  receiveSyncEnvelope: (envelope: SyncEnvelope) => Promise<string>;
  resolveSyncConflict: (conflictId: string, strategy: ConflictResolutionStrategy) => Promise<void>;
  queueSyncEnvelope: (envelope: SyncEnvelope) => void;
  setSyncOfflineQueue: (queue: SyncEnvelope[]) => void;
  saveStudioArtifact: (artifact: StudyArtifact) => Promise<void>;
  polishStudioArtifact: (params: {
    artifact: StudyArtifact;
    courseName: string;
  }) => Promise<StudyArtifact>;
  generateCourseExamQuestions: (
    courseId: string,
    count?: number
  ) => Promise<Array<ExamQuestion & { sourceSessionId?: string; sourceSessionTitle?: string }>>;
  runCourseExamQuestion: (
    courseId: string,
    question: ExamQuestion & { sourceSessionId?: string; sourceSessionTitle?: string }
  ) => Promise<CourseExamItemResult>;

  // Course & Library actions
  selectCourse: (courseId: string) => void;
  createCourse: (params: {
    name: string;
    code?: string;
    category: CourseCategory;
    accentColor?: string;
    description?: string;
  }) => Promise<Course>;
  updateCourse: (
    courseId: string,
    patch: Partial<Pick<Course, 'name' | 'category' | 'accentColor' | 'description'>>
  ) => Promise<void>;
  deleteCourse: (courseId: string) => Promise<void>;
  openDocumentInReader: (documentId: string, location?: string | null) => void;
  addDocumentsToCourse: (
    courseId: string,
    items: Array<{ draft: ParsedDocumentDraft; binaryBlob?: Omit<DocumentBlobRecord, 'documentId'> }>
  ) => Promise<ReferenceDocument[]>;
  getDocumentBlob: (documentId: string) => Promise<Blob | null>;
  removeDocument: (documentId: string) => Promise<void>;

  // Reader Annotations, Quick Captures & AI Assist
  assistReaderSelection: (params: {
    courseId: string;
    documentId: string;
    location: string;
    selectedText: string;
    surroundingContext?: string;
    mode: AssistMode;
    helpLevel: Exclude<HelpLevel, 'L3'>;
    userQuestion?: string;
  }) => Promise<StudyAssistResult>;
  addAnnotation: (
    params: Omit<StudyAnnotation, 'id' | 'createdAt' | 'updatedAt'> & { addToReview?: boolean }
  ) => Promise<StudyAnnotation>;
  updateAnnotation: (
    annotationId: string,
    patch: Partial<
      Pick<StudyAnnotation, 'quote' | 'note' | 'translation' | 'explanation' | 'isTerm' | 'kind' | 'location'>
    >
  ) => Promise<void>;
  deleteAnnotation: (annotationId: string) => Promise<void>;
  addConnection: (
    params: Omit<StudyConnection, 'id' | 'createdAt'>
  ) => Promise<StudyConnection>;
  deleteConnection: (connectionId: string) => Promise<void>;
  dismissAutoConnection: (connectionKey: string) => void;
  addQuickNoteCapture: (params: {
    courseId: string;
    title: string;
    extractedMarkdown: string;
    linkedDocLocation?: string;
    kind?: CaptureKind;
    mediaDataUrl?: string;
  }) => Promise<StudyCapture>;
  openCaptureInspector: (captureId: string | null) => void;
  captureBoardImage: (params: {
    courseId: string;
    imageDataUrl: string;
    fileName?: string;
    kind?: Extract<CaptureKind, 'board_photo' | 'problem_photo' | 'sketch'>;
    hintText?: string;
    linkedDocLocation?: string;
    openInspector?: boolean;
    onStreamMarkdown?: (partial: string) => void;
    signal?: AbortSignal;
  }) => Promise<StudyCapture>;
  updateCapture: (
    captureId: string,
    patch: Partial<
      Pick<StudyCapture, 'title' | 'extractedMarkdown' | 'uncertainSpans' | 'uncertainDetails' | 'verified'>
    >
  ) => Promise<void>;
  checkHandwritingSketch: (params: {
    courseId: string;
    documentId?: string;
    imageDataUrl: string;
    helpLevel: Exclude<HelpLevel, 'L3'>;
    userNote?: string;
  }) => Promise<SketchCheckResult>;
  launchApprenticeFromCapture: (captureId: string) => Promise<StudySession | null>;
  deleteCapture: (captureId: string) => Promise<void>;
  gradeReviewCard: (cardId: string, quality: ReviewQuality) => Promise<void>;
  dismissReviewCard: (cardId: string) => void;
  deleteReviewCard: (cardId: string) => Promise<void>;
  updateReviewCard: (
    cardId: string,
    patch: Partial<Pick<ReviewCard, 'courseId' | 'frontPrompt' | 'backReference'>>
  ) => Promise<void>;
  addReviewCardFromChat: (params: {
    courseId: string;
    frontPrompt: string;
    backReference: string;
    sourceLocation?: string;
  }) => Promise<ReviewCard>;
  importReviewCards: (
    cards: Array<{ courseId: string; frontPrompt: string; backReference: string }>
  ) => Promise<number>;

  // Launch Electronic Apprentice directly from Course / Document / Selection
  launchApprenticeFromDocument: (params: {
    courseId: string;
    documentId: string;
    focusTitle?: string;
    focusExcerpt?: string;
    location?: string;
    studentLevel?: StudentLevel;
  }) => Promise<StudySession>;

  // Electronic Apprentice actions (100% preserved)
  selectSession: (id: string) => void;
  createSessionFromPreset: (
    presetId: string,
    studentLevel?: StudentLevel,
    courseId?: string
  ) => Promise<StudySession>;
  createFreeTalkSession: (params?: {
    apprenticeName?: string;
    initialMessage?: string;
    courseId?: string;
  }) => Promise<StudySession>;
  createCustomSession: (params: {
    subject: string;
    apprenticeName: string;
    studentLevel: StudentLevel;
    studyNotes: string;
    courseId?: string;
    documents?: ParsedDocumentDraft[];
  }) => Promise<StudySession>;
  attachDocumentsToSession: (
    sessionId: string,
    drafts: ParsedDocumentDraft[]
  ) => Promise<ReferenceDocument[]>;
  extractOutlinesForSession: (sessionId: string) => Promise<void>;
  extractOutlinesForCourse: (courseId: string) => Promise<void>;
  deleteSession: (id: string) => Promise<void>;
  togglePinSession: (sessionId: string) => Promise<void>;
  renameSession: (sessionId: string, title: string) => Promise<void>;
  setSessionCourse: (sessionId: string, courseId: string | undefined) => Promise<void>;
  updateBrainConcept: (
    sessionId: string,
    conceptId: string,
    patch: { label?: string; understanding?: string; status?: NodeStatus }
  ) => Promise<void>;
  deleteBrainConcept: (sessionId: string, conceptId: string) => Promise<void>;
  updateBrainRule: (
    sessionId: string,
    ruleId: string,
    patch: { statement?: string; condition?: string }
  ) => Promise<void>;
  deleteBrainRule: (sessionId: string, ruleId: string) => Promise<void>;
  resetActiveSession: () => Promise<void>;
  resetSessionsByIds: (ids: string[]) => Promise<void>;

  sendTeaching: (text: string, images?: TeachingImageAttachment[]) => Promise<void>;
  stopTeaching: () => void;
  runExam: (question: ExamQuestion) => Promise<ExamRecord | null>;
  generateExamQuestionFromBrain: () => Promise<ExamQuestion | null>;
  addCustomQuestion: (question: ExamQuestion) => Promise<void>;
  updateExamQuestion: (
    questionId: string,
    patch: { prompt: string; referenceAnswer: string }
  ) => Promise<void>;
  deleteExamQuestion: (questionId: string) => Promise<void>;
  runAllUnpassedExams: () => Promise<void>;
  selectQuestion: (questionId: string) => void;

  focusMessage: (messageId: string) => void;
  clearHighlightedMessage: () => void;
  focusGraphNode: (nodeId: string | null) => void;

  updateSettings: (patch: Partial<Omit<AppSettings, 'id'>>) => Promise<void>;
  switchApiProfile: (profileId: string) => Promise<void>;
  testConnection: (
    candidate: Pick<AppSettings, 'baseUrl' | 'apiKey' | 'model'>
  ) => Promise<{ ok: boolean; message: string }>;

  exportActiveSessionJson: () => string | null;
  importSessionJson: (rawJson: string) => Promise<StudySession>;
  getStorageBreakdown: () => Promise<StorageBreakdown>;
  exportFullWorkspaceJson: () => string;
  importFullWorkspaceJson: (rawJson: string) => Promise<string>;
}

const DEFAULT_ACCENTS: Record<CourseCategory, string> = {
  stem: '#b45309',
  language: '#4338ca',
  humanities: '#9f1239',
  general: '#0f766e',
};

const DISMISSED_REVIEWS_KEY = 'gf_dismissed_review_ids';
const DISMISSED_CONNECTIONS_KEY = 'gf_dismissed_connection_keys';
const SYNC_QUEUE_KEY = 'gf_sync_offline_queue';

function loadSyncQueue(): SyncEnvelope[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(SYNC_QUEUE_KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(parsed) ? (parsed as SyncEnvelope[]) : [];
  } catch {
    return [];
  }
}

function saveSyncQueue(queue: SyncEnvelope[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(SYNC_QUEUE_KEY, JSON.stringify(queue));
  } catch {
    // ignore storage errors
  }
}

function loadStringList(key: string): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(key);
    const parsed = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function saveStringList(key: string, ids: string[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, JSON.stringify(ids));
  } catch {
    // ignore storage errors
  }
}

function loadDismissedReviewIds(): string[] {
  return loadStringList(DISMISSED_REVIEWS_KEY);
}

function saveDismissedReviewIds(ids: string[]): void {
  saveStringList(DISMISSED_REVIEWS_KEY, ids);
}

function deriveConversationTitle(
  text: string,
  attachments?: Array<{ fileName: string; fileType: string }>,
  isEn = false
): string {
  const cleaned = text
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/[$#*`_>~]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (cleaned) {
    return cleaned.length > 24 ? `${cleaned.slice(0, 24)}…` : cleaned;
  }
  const firstFile = attachments?.[0]?.fileName?.trim();
  if (firstFile) {
    return firstFile.length > 24 ? `${firstFile.slice(0, 24)}…` : firstFile;
  }
  return isEn ? 'New Chat' : '新对话';
}

function buildClient(settings: AppSettings): LLMClient {
  if (settings.mode === 'demo' || !settings.baseUrl.trim()) {
    return new DemoSimulatorClient();
  }
  return new OpenAICompatibleClient({
    baseUrl: settings.baseUrl,
    apiKey: settings.apiKey,
    model: settings.model,
    visionModel: settings.visionModel,
    // Always keep on-device PII redaction enabled
    privacyRedact: true,
    temperature: settings.temperature,
    fetchImpl: getPlatformFetch(),
  });
}

function createPresetSessionObject(
  presetId: string,
  studentLevel: StudentLevel = 'intermediate',
  courseId?: string
): StudySession {
  const preset = PRESET_SCENARIOS.find((p) => p.id === presetId) ?? PRESET_SCENARIOS[0];
  const now = Date.now();
  const id = `sess_${now}_${Math.random().toString(36).slice(2, 6)}`;
  let brain = createEmptyBrain(preset.subject, preset.apprenticeName, id, studentLevel);
  if (studentLevel !== 'beginner') {
    brain = applyExtractionPatch(brain, preset.foundations[studentLevel], null, now, 'foundation');
  }
  return {
    id,
    courseId,
    title: preset.subject,
    presetId: preset.id,
    brain,
    questions: preset.questions.map((q) => ({ ...q })),
    examHistory: [],
    lastEmotion: 'curious',
    createdAt: now,
    updatedAt: now,
  };
}

const deletedHomeConvIds = new Set<string>();
const homeAbortControllers = new Map<string, AbortController>();
let teachAbortController: AbortController | null = null;

interface HomeRoutingTurnParams {
  targetConvId: string;
  text: string;
  files: Array<{
    draft: ParsedDocumentDraft;
    binaryBlob?: Omit<DocumentBlobRecord, 'documentId'>;
  }>;
  images: Array<{
    fileName: string;
    dataUrl: string;
  }>;
  previousMessages: HomeChatMessage[];
  updatedConvWithUser: HomeConversation;
  options?: {
    webSearch?: boolean;
    contextRefs?: HomeExplicitContextRef[];
    answerStyle?: HomeAnswerStyle;
  };
}

async function runHomeConversationTurn(
  get: () => AppState,
  set: (
    partial:
      | AppState
      | Partial<AppState>
      | ((state: AppState) => AppState | Partial<AppState>)
  ) => void,
  params: HomeRoutingTurnParams
): Promise<void> {
  const { targetConvId, text, files, images, previousMessages, updatedConvWithUser, options } =
    params;

  const controller = new AbortController();
  homeAbortControllers.set(targetConvId, controller);

  const persistAssistantMsg = async (assistantMsg: HomeChatMessage) => {
    if (deletedHomeConvIds.has(targetConvId)) return;
    const latestConv =
      get().homeConversations.find((c) => c.id === targetConvId) ?? updatedConvWithUser;
    const finalConv: HomeConversation = {
      ...latestConv,
      messages: [...latestConv.messages, assistantMsg],
      updatedAt: assistantMsg.timestamp,
    };
    await db.homeConversations.put(finalConv);
    set((state) => {
      if (deletedHomeConvIds.has(targetConvId)) return {};
      const nextStreaming = { ...state.streamingHomeReplyByConv };
      delete nextStreaming[targetConvId];
      return {
        homeConversations: [
          finalConv,
          ...state.homeConversations.filter((c) => c.id !== targetConvId),
        ],
        homeMessages:
          state.activeHomeConversationId === targetConvId ? finalConv.messages : state.homeMessages,
        streamingHomeReplyByConv: nextStreaming,
      };
    });
    void broadcastCrossWindowSync();
  };

  try {
    const stateSnap = get();
    const isEn = stateSnap.settings.language === 'en';

    // Resolve ONLY explicit @course / @document references into grounded context excerpts
    const resolveExplicitContexts = (): HomeResolvedContext[] => {
      const resolved: HomeResolvedContext[] = [];
      if (!options?.contextRefs || options.contextRefs.length === 0) return resolved;
      for (const ref of options.contextRefs) {
        if (ref.kind === 'document') {
          const doc = stateSnap.documents.find((d) => d.id === ref.id);
          if (!doc) continue;
          const retrieved = retrieveRelevantExcerpts([doc], text || doc.fileName, 3);
          const excerpts =
            retrieved.length > 0
              ? retrieved.map((r) => `[${r.location}] ${r.text.slice(0, 420)}`)
              : doc.chunks.slice(0, 2).map((c) => `[${c.location}] ${c.text.slice(0, 420)}`);
          if (excerpts.length > 0) {
            resolved.push({ kind: 'document', id: doc.id, label: doc.fileName, excerpts });
          }
        } else {
          const cDocs = stateSnap.documents.filter(
            (d) => d.courseId === ref.id && d.sessionId === ''
          );
          const retrieved =
            cDocs.length > 0 ? retrieveRelevantExcerpts(cDocs, text || ref.label, 3) : [];
          const excerpts = retrieved.map(
            (r) => `[${r.fileName} · ${r.location}] ${r.text.slice(0, 360)}`
          );
          const recentAnns = stateSnap.annotations
            .filter((a) => a.courseId === ref.id)
            .slice(0, 2)
            .map((a) => `[批注 · ${a.location}] ${a.quote}${a.note ? `：${a.note}` : ''}`);
          const recentCaps = stateSnap.captures
            .filter((c) => c.courseId === ref.id)
            .slice(0, 2)
            .map((c) => `[速记 · ${c.title}] ${c.extractedMarkdown.slice(0, 280)}`);
          const combined = [...excerpts, ...recentAnns, ...recentCaps].slice(0, 5);
          resolved.push({
            kind: 'course',
            id: ref.id,
            label: ref.label,
            excerpts: combined.length > 0 ? combined : ['（该课程暂无已沉淀资料）'],
          });
        }
      }
      return resolved;
    };

    // Multimodal image path when images are attached without document files
    if (images.length > 0 && files.length === 0) {
      const lowerText = text.toLowerCase();
      const explicitCourseRef = options?.contextRefs?.find((r) => r.kind === 'course');
      // NEVER fall back to activeCourseId or courses[0] — only bind when explicitly referenced
      const explicitCourse =
        (explicitCourseRef
          ? stateSnap.courses.find((c) => c.id === explicitCourseRef.id)
          : undefined) ??
        (lowerText
          ? stateSnap.courses.find((c) => {
              const name = c.name.trim().toLowerCase();
              return name.length >= 2 && lowerText.includes(name);
            })
          : undefined);

      const wantsArchiveCapture =
        Boolean(explicitCourse) &&
        (!text || /识别|转录|归档|存到|保存|板书核对|ocr|transcribe|save|archive|capture/i.test(text));

      set((state) => ({
        homeRoutingStageByConv: {
          ...state.homeRoutingStageByConv,
          [targetConvId]: 'thinking',
        },
      }));

      // Only invoke structured CaptureEngine + save into course when user explicitly picked that course & wants capture/OCR
      if (explicitCourse && wantsArchiveCapture) {
        const isProblem = /题|解|算|证明|错|problem|solve|proof|exercise/i.test(text);
        const createdCaptures: StudyCapture[] = [];
        for (let idx = 0; idx < images.length; idx += 1) {
          const img = images[idx];
          if (controller.signal.aborted) throw new DOMException('Aborted', 'AbortError');
          const cap = await get().captureBoardImage({
            courseId: explicitCourse.id,
            imageDataUrl: img.dataUrl,
            fileName: img.fileName,
            kind: isProblem ? 'problem_photo' : 'board_photo',
            hintText: text || undefined,
            openInspector: false,
            signal: controller.signal,
            onStreamMarkdown:
              idx === 0
                ? (partial) => {
                    if (deletedHomeConvIds.has(targetConvId)) return;
                    set((state) => ({
                      streamingHomeReplyByConv: {
                        ...state.streamingHomeReplyByConv,
                        [targetConvId]: partial,
                      },
                    }));
                  }
                : undefined,
          });
          createdCaptures.push(cap);
        }

        const firstCap = createdCaptures[0];
        const pendingCount = firstCap?.uncertainDetails?.length ?? firstCap?.uncertainSpans.length ?? 0;
        const replyLines: string[] = [];
        if (firstCap) {
          replyLines.push(`**${firstCap.title}**`);
          replyLines.push('');
          replyLines.push(firstCap.extractedMarkdown);
          if (pendingCount > 0) {
            replyLines.push('');
            replyLines.push(
              isEn
                ? `${pendingCount} uncertain span(s) flagged for review.`
                : `已标出 ${pendingCount} 处存疑符号，可点下方核对修正。`
            );
          }
        }

        const actions: HomeRouteActionBadge[] = [];
        if (firstCap) {
          actions.push({
            target: 'capture',
            label:
              pendingCount > 0
                ? isEn
                  ? `Inspect (${pendingCount})`
                  : `核对板书 (${pendingCount})`
                : isEn
                  ? 'Inspect Board'
                  : '核对板书',
            courseId: explicitCourse.id,
            captureId: firstCap.id,
          });
        }
        actions.push({
          target: 'course',
          label: explicitCourse.name || (isEn ? 'Course' : '查看课程'),
          courseId: explicitCourse.id,
        });

        await persistAssistantMsg({
          id: `hm_a_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
          role: 'assistant',
          content: replyLines.join('\n'),
          actions,
          timestamp: Date.now(),
        });
        return;
      }

      // Default: direct streaming multimodal Q&A grounded strictly on the image(s) + explicit @contexts (no unrelated course!)
      const explicitContexts = resolveExplicitContexts();
      const router = new StudyRouterEngine(buildClient(stateSnap.settings));
      const rawReply = await router.answerWithImages(
        {
          userText: text,
          images,
          language: stateSnap.settings.language,
          explicitContexts: explicitContexts.length > 0 ? explicitContexts : undefined,
          existingCourseNames: !explicitCourse
            ? stateSnap.courses.map((c) => c.name)
            : undefined,
          answerStyle: options?.answerStyle,
          recentMessages: previousMessages.slice(-6).map((m) => ({
            role: m.role,
            content: m.content,
          })),
        },
        {
          signal: controller.signal,
          onReplyStream: (partialReply) => {
            if (deletedHomeConvIds.has(targetConvId)) return;
            set((state) => ({
              streamingHomeReplyByConv: {
                ...state.streamingHomeReplyByConv,
                [targetConvId]: partialReply,
              },
            }));
          },
        }
      );

      if (controller.signal.aborted) throw new DOMException('Aborted', 'AbortError');
      const { cleanText, suggestedCourse } = parseTrailingCourseSuggestion(rawReply);
      const actions: HomeRouteActionBadge[] = [];
      if (explicitCourse) {
        actions.push({
          target: 'course',
          label: explicitCourse.name,
          courseId: explicitCourse.id,
        });
      } else if (suggestedCourse) {
        const scLower = suggestedCourse.name.toLowerCase();
        const alreadyExists = stateSnap.courses.some((c) => {
          const cLower = c.name.trim().toLowerCase();
          return cLower === scLower || cLower.includes(scLower) || scLower.includes(cLower);
        });
        if (!alreadyExists) {
          actions.push({
            target: 'create_course',
            label: isEn
              ? `Create Course · ${suggestedCourse.name}`
              : `新建课程 · ${suggestedCourse.name}`,
            suggestedCourse,
          });
        }
      }
      await persistAssistantMsg({
        id: `hm_a_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
        role: 'assistant',
        content: cleanText,
        actions: actions.length > 0 ? actions : undefined,
        timestamp: Date.now(),
      });
      return;
    }

    const courseDocs = stateSnap.documents.filter((d) => d.sessionId === '');
    const searchQuery = [text, ...files.map((f) => f.draft.fileName)].join(' ').trim();
    const knowledgeHits = searchQuery
      ? searchKnowledgeBase(
          searchQuery,
          {
            courses: stateSnap.courses,
            documents: courseDocs.length > 0 ? courseDocs : stateSnap.documents,
            annotations: stateSnap.annotations,
            captures: stateSnap.captures,
            sessions: stateSnap.sessions,
          },
          { topK: 4, minScore: 1.05 }
        )
      : [];

    const webSearchEnabled = Boolean(options?.webSearch);
    const nativeProvider = detectNativeWebSearchProvider(stateSnap.settings.baseUrl);
    const hasCustomSearchKey = Boolean(stateSnap.settings.searchApiKey?.trim());
    // Run pre-search for DeepSeek (uses official /v1/tools/search), non-native endpoints, Demo mode, or custom search keys
    const shouldFetchWeb =
      webSearchEnabled &&
      Boolean(text) &&
      (hasCustomSearchKey ||
        nativeProvider === 'deepseek' ||
        !nativeProvider ||
        stateSnap.settings.mode === 'demo');

    if (shouldFetchWeb) {
      set((state) => ({
        homeRoutingStageByConv: {
          ...state.homeRoutingStageByConv,
          [targetConvId]: 'searching',
        },
      }));
    }

    const webResults = shouldFetchWeb
      ? await performWebSearch({
          query: text,
          language: stateSnap.settings.language,
          searchApiKey: stateSnap.settings.searchApiKey,
          llmBaseUrl: stateSnap.settings.mode === 'live' ? stateSnap.settings.baseUrl : undefined,
          llmApiKey: stateSnap.settings.mode === 'live' ? stateSnap.settings.apiKey : undefined,
          preferNativeHttp: isTauriRuntime() || isCapacitorNativeRuntime(),
          useDevProxy: Boolean(import.meta.env.DEV),
          fetchImpl: getWebSearchFetch(),
          limit: 4,
          signal: controller.signal,
        })
      : [];

    if (controller.signal.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }

    // Enable provider-native server-side web search tool when provider supports it and no pre-fetched results already ground the prompt
    const enableNativeSearchTool =
      webSearchEnabled &&
      Boolean(nativeProvider) &&
      (nativeProvider !== 'deepseek' || webResults.length === 0);

    set((state) => ({
      homeRoutingStageByConv: {
        ...state.homeRoutingStageByConv,
        [targetConvId]: enableNativeSearchTool ? 'searching' : 'thinking',
      },
    }));

    // Resolve explicit @course / @document references into grounded context excerpts
    const explicitContexts: HomeResolvedContext[] = [];
    if (options?.contextRefs && options.contextRefs.length > 0) {
      for (const ref of options.contextRefs) {
        if (ref.kind === 'document') {
          const doc = stateSnap.documents.find((d) => d.id === ref.id);
          if (!doc) continue;
          const retrieved = retrieveRelevantExcerpts([doc], text || doc.fileName, 3);
          const excerpts =
            retrieved.length > 0
              ? retrieved.map((r) => `[${r.location}] ${r.text.slice(0, 420)}`)
              : doc.chunks.slice(0, 2).map((c) => `[${c.location}] ${c.text.slice(0, 420)}`);
          if (excerpts.length > 0) {
            explicitContexts.push({ kind: 'document', id: doc.id, label: doc.fileName, excerpts });
          }
        } else {
          const cDocs = stateSnap.documents.filter(
            (d) => d.courseId === ref.id && d.sessionId === ''
          );
          const retrieved =
            cDocs.length > 0 ? retrieveRelevantExcerpts(cDocs, text || ref.label, 3) : [];
          const excerpts = retrieved.map(
            (r) => `[${r.fileName} · ${r.location}] ${r.text.slice(0, 360)}`
          );
          const recentAnns = stateSnap.annotations
            .filter((a) => a.courseId === ref.id)
            .slice(0, 2)
            .map((a) => `[批注 · ${a.location}] ${a.quote}${a.note ? `：${a.note}` : ''}`);
          const recentCaps = stateSnap.captures
            .filter((c) => c.courseId === ref.id)
            .slice(0, 2)
            .map((c) => `[速记 · ${c.title}] ${c.extractedMarkdown.slice(0, 280)}`);
          const combined = [...excerpts, ...recentAnns, ...recentCaps].slice(0, 5);
          explicitContexts.push({
            kind: 'course',
            id: ref.id,
            label: ref.label,
            excerpts: combined.length > 0 ? combined : ['（该课程暂无已沉淀资料）'],
          });
        }
      }
    }

    const router = new StudyRouterEngine(buildClient(stateSnap.settings));
    const decision = await router.route(
      {
        userText: text,
        language: stateSnap.settings.language,
        attachedFiles: files.map((f) => ({
          fileName: f.draft.fileName,
          fileType: f.draft.fileType,
          excerpt: f.draft.chunks
            .slice(0, 2)
            .map((c) => c.text)
            .join('\n')
            .slice(0, 600),
        })),
        courses: stateSnap.courses,
        documents: stateSnap.documents,
        sessions: stateSnap.sessions.map((s) => ({
          id: s.id,
          courseId: s.courseId,
          title: s.title,
          masteryScore: s.brain.masteryScore,
        })),
        knowledgeHits,
        explicitContexts: explicitContexts.length > 0 ? explicitContexts : undefined,
        answerStyle: options?.answerStyle,
        webSearch: enableNativeSearchTool,
        webResults,
        recentMessages: previousMessages.slice(-4).map((m) => ({
          role: m.role,
          content: m.content,
        })),
      },
      {
        signal: controller.signal,
        onReplyStream: (partial) => {
          if (deletedHomeConvIds.has(targetConvId) || controller.signal.aborted) return;
          set((state) => ({
            homeRoutingStageByConv:
              state.homeRoutingStageByConv[targetConvId] === 'thinking'
                ? state.homeRoutingStageByConv
                : { ...state.homeRoutingStageByConv, [targetConvId]: 'thinking' },
            streamingHomeReplyByConv: {
              ...state.streamingHomeReplyByConv,
              [targetConvId]: partial,
            },
          }));
        },
      }
    );

    // 1. Resolve or create target course (stay on Home until message is rendered)
    let resolvedCourseId: string | undefined =
      decision.targetCourseId && get().courses.some((c) => c.id === decision.targetCourseId)
        ? decision.targetCourseId
        : undefined;

    if (decision.newCourse?.name) {
      const prevView = get().activeView;
      const created = await get().createCourse({
        name: decision.newCourse.name,
        code: decision.newCourse.code,
        category: decision.newCourse.category,
      });
      resolvedCourseId = created.id;
      // Restore whatever view the user is currently on so background chats never hijack navigation
      set({ activeView: prevView });
    }

    if (!resolvedCourseId) {
      resolvedCourseId = get().activeCourseId ?? get().courses[0]?.id;
    }

    // 2. Import any attached files into the resolved course
    let importedDocId: string | undefined;
    if (files.length > 0 && resolvedCourseId) {
      const imported = await get().addDocumentsToCourse(resolvedCourseId, files);
      importedDocId = imported[0]?.id;
    }

    // 2b. Analyze any attached images alongside files
    let capturedId: string | undefined;
    if (images.length > 0 && resolvedCourseId) {
      for (const img of images) {
        const cap = await get().captureBoardImage({
          courseId: resolvedCourseId,
          imageDataUrl: img.dataUrl,
          fileName: img.fileName,
          kind: 'board_photo',
          hintText: text || undefined,
          openInspector: false,
        });
        if (!capturedId) capturedId = cap.id;
      }
    }

    // 3. Save quick note if requested
    if (decision.saveNote && resolvedCourseId) {
      await get().addQuickNoteCapture({
        courseId: resolvedCourseId,
        title: decision.saveNote.title,
        extractedMarkdown: decision.saveNote.contentMarkdown,
      });
    }

    // 4. Prepare route actions & optional auto-navigation target
    const actions: HomeRouteActionBadge[] = [];
    let pendingNavigation: (() => void) | null = null;

    if (capturedId) {
      actions.push({
        target: 'capture',
        label: isEn ? 'Inspect Board' : '核对板书',
        courseId: resolvedCourseId,
        captureId: capturedId,
      });
    }

    const validTargetDocId =
      importedDocId ??
      (decision.targetDocumentId && get().documents.some((d) => d.id === decision.targetDocumentId)
        ? decision.targetDocumentId
        : undefined);

    const validTargetSessionId =
      decision.targetSessionId && get().sessions.some((s) => s.id === decision.targetSessionId)
        ? decision.targetSessionId
        : undefined;

    if (decision.route === 'reader') {
      const fallbackCourseDoc = resolvedCourseId
        ? get().documents.find((d) => d.courseId === resolvedCourseId && d.sessionId === '')?.id
        : undefined;
      const docId = validTargetDocId ?? fallbackCourseDoc ?? get().documents[0]?.id;
      if (docId) {
        actions.push({
          target: 'reader',
          label: decision.actionLabel || (isEn ? 'Open Reader' : '打开精读'),
          courseId: resolvedCourseId,
          documentId: docId,
          location: decision.targetLocation,
        });
        if (decision.autoNavigate) {
          pendingNavigation = () => get().openDocumentInReader(docId, decision.targetLocation);
        }
      }
    } else if (decision.route === 'apprentice') {
      let sessionId = validTargetSessionId;
      if (!sessionId) {
        if (validTargetDocId && resolvedCourseId) {
          const prevView = get().activeView;
          const launched = await get().launchApprenticeFromDocument({
            courseId: resolvedCourseId,
            documentId: validTargetDocId,
            focusTitle: decision.apprenticeTopic ?? undefined,
            location: decision.targetLocation ?? undefined,
          });
          sessionId = launched.id;
          set({ activeView: prevView });
        } else {
          const prevView = get().activeView;
          const created = await get().createFreeTalkSession({
            courseId: resolvedCourseId,
            initialMessage: decision.apprenticeStarterMessage ?? undefined,
          });
          sessionId = created.id;
          if (decision.apprenticeTopic && created.title === '自由漫谈') {
            const renamed: StudySession = {
              ...created,
              title: decision.apprenticeTopic,
              brain: { ...created.brain, subject: decision.apprenticeTopic },
            };
            await db.sessions.put(renamed);
            set((s) => ({
              sessions: s.sessions.map((item) => (item.id === renamed.id ? renamed : item)),
            }));
          }
          set({ activeView: prevView });
        }
      }
      actions.push({
        target: 'apprentice',
        label: decision.actionLabel || (isEn ? 'Teach Student' : '去教小悟'),
        courseId: resolvedCourseId,
        sessionId,
      });
      if (decision.autoNavigate && sessionId) {
        const targetId = sessionId;
        pendingNavigation = () => get().selectSession(targetId);
      }
    } else if (decision.route === 'course' && resolvedCourseId) {
      const cid = resolvedCourseId;
      actions.push({
        target: 'course',
        label: decision.actionLabel || (isEn ? 'View Course' : '查看课程'),
        courseId: cid,
      });
      if (importedDocId) {
        actions.push({
          target: 'reader',
          label: isEn ? 'Open Reader' : '打开精读',
          courseId: cid,
          documentId: importedDocId,
        });
      }
      if (decision.autoNavigate) {
        pendingNavigation = () => get().selectCourse(cid);
      }
    } else if (decision.route === 'none' && validTargetDocId && decision.actionLabel) {
      actions.push({
        target: 'reader',
        label: decision.actionLabel,
        courseId: resolvedCourseId,
        documentId: validTargetDocId,
        location: decision.targetLocation,
      });
    }

    // Only attach citations explicitly confirmed as relevant by the router LLM (deduped against actions)
    const actionDocIds = new Set(
      actions.map((a) => a.documentId).filter((id): id is string => Boolean(id))
    );
    const actionSessionIds = new Set(
      actions.map((a) => a.sessionId).filter((id): id is string => Boolean(id))
    );
    const approvedIndices = Array.from(new Set(decision.relevantHitIndices ?? []));
    const citations = approvedIndices
      .map((idx) => knowledgeHits[idx - 1])
      .filter((h): h is NonNullable<typeof h> => Boolean(h && (h.documentId || h.sessionId)))
      .filter((h) => {
        if (h.documentId && actionDocIds.has(h.documentId)) return false;
        if (h.sessionId && actionSessionIds.has(h.sessionId)) return false;
        return true;
      })
      .slice(0, 2)
      .map((h) => ({
        title: h.title,
        courseId: h.courseId,
        documentId: h.documentId,
        sessionId: h.sessionId,
        location: h.location,
      }));

    // Only attach web sources explicitly confirmed as strongly relevant by the router LLM
    const approvedWebIndices = Array.from(new Set(decision.relevantWebIndices ?? []));
    const seenWebUrls = new Set<string>();
    const webSourcesList: Array<{ title: string; url: string }> = [];
    for (const idx of approvedWebIndices) {
      const hit = webResults[idx - 1];
      if (!hit || !hit.url || seenWebUrls.has(hit.url)) continue;
      seenWebUrls.add(hit.url);
      webSourcesList.push({ title: hit.title, url: hit.url });
      if (webSourcesList.length >= 3) break;
    }
    const webSources = webSourcesList.length > 0 ? webSourcesList : undefined;

    const assistantMsg: HomeChatMessage = {
      id: `hm_a_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
      role: 'assistant',
      content: decision.reply,
      actions: actions.length > 0 ? actions : undefined,
      citations: citations.length > 0 ? citations : undefined,
      webSources,
      timestamp: Date.now(),
    };

    await persistAssistantMsg(assistantMsg);

    if (
      pendingNavigation &&
      get().activeHomeConversationId === targetConvId &&
      get().activeView === 'today'
    ) {
      const nav = pendingNavigation;
      window.setTimeout(() => {
        if (get().activeHomeConversationId === targetConvId) {
          nav();
        }
      }, 280);
    }
  } catch (err) {
    if (isAbortError(err, controller.signal)) {
      const partial = (get().streamingHomeReplyByConv[targetConvId] ?? '').trim();
      if (partial && !deletedHomeConvIds.has(targetConvId)) {
        await persistAssistantMsg({
          id: `hm_a_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
          role: 'assistant',
          content: partial,
          timestamp: Date.now(),
        });
      }
      return;
    }
    if (get().activeHomeConversationId === targetConvId) {
      set({
        errorBanner: `请求失败：${err instanceof Error ? err.message : String(err)}`,
      });
    }
  } finally {
    if (homeAbortControllers.get(targetConvId) === controller) {
      homeAbortControllers.delete(targetConvId);
    }
    set((state) => {
      const nextRouting = { ...state.routingHomeByConv };
      const nextStage = { ...state.homeRoutingStageByConv };
      const nextStreaming = { ...state.streamingHomeReplyByConv };
      delete nextRouting[targetConvId];
      delete nextStage[targetConvId];
      delete nextStreaming[targetConvId];
      return {
        routingHomeByConv: nextRouting,
        homeRoutingStageByConv: nextStage,
        streamingHomeReplyByConv: nextStreaming,
      };
    });
  }
}

export const useAppStore = create<AppState>((set, get) => ({
  initialized: false,

  courses: [],
  documents: [],
  annotations: [],
  captures: [],
  connections: [],
  dismissedConnectionKeys: loadStringList(DISMISSED_CONNECTIONS_KEY),
  reviewCards: [],
  dismissedReviewIds: loadDismissedReviewIds(),
  artifacts: [],
  homeConversations: [],
  activeHomeConversationId: null,
  homeMessages: [],
  syncOfflineQueue: loadSyncQueue(),
  syncConflicts: [],
  sessions: [],
  settings: DEFAULT_SETTINGS,

  activeView: 'today',
  activeCourseId: null,
  activeDocumentId: null,
  readerTargetLocation: null,
  activeSessionId: null,
  activeCaptureId: null,
  activeTab: 'chat',

  isTeaching: false,
  isExamining: false,
  isGeneratingQuestions: false,
  isExtractingOutline: false,
  isAssistingReader: false,
  routingHomeByConv: {},
  homeRoutingStageByConv: {},
  streamingHomeReplyByConv: {},
  isAnalyzingCapture: false,
  streamingCapture: null,
  streamingTeachingReply: '',
  errorBanner: null,

  highlightedMessageId: null,
  highlightedNodeId: null,
  activeBlamedRuleIds: [],
  activeBlamedConceptIds: [],
  selectedQuestionId: null,
  draftTeachingText: '',

  init: async (preferredSessionId) => {
    if (get().initialized) return;
    const rawSavedSettings = await db.settings.get('default');
    const savedSettings: AppSettings = { ...DEFAULT_SETTINGS, ...rawSavedSettings, id: 'default' };
    try {
      window.localStorage.setItem('gf_theme', savedSettings.theme ?? 'light');
    } catch {
      // ignore storage errors
    }

    let [
      rawCourses,
      rawSessions,
      savedDocs,
      savedAnnotations,
      savedCaptures,
      savedConnections,
      savedReviewCards,
      savedArtifacts,
      savedHomeConversations,
      legacyHomeMessages,
    ] = await Promise.all([
      db.courses.orderBy('updatedAt').reverse().toArray(),
      db.sessions.orderBy('updatedAt').reverse().toArray(),
      db.documents.orderBy('createdAt').reverse().toArray(),
      db.annotations.orderBy('createdAt').reverse().toArray(),
      db.captures.orderBy('createdAt').reverse().toArray(),
      db.connections.orderBy('createdAt').reverse().toArray(),
      db.reviewCards.orderBy('nextReviewAt').toArray(),
      db.artifacts.orderBy('updatedAt').reverse().toArray(),
      db.homeConversations.orderBy('updatedAt').reverse().toArray(),
      db.homeMessages.orderBy('timestamp').toArray(),
    ]);

    // Smooth v4 -> v5 migration: preserve legacy single home chat as a saved conversation
    if (savedHomeConversations.length === 0 && legacyHomeMessages.length > 0) {
      const firstUser = legacyHomeMessages.find((m) => m.role === 'user') ?? legacyHomeMessages[0];
      const migratedConv: HomeConversation = {
        id: `hconv_${firstUser.timestamp}_${Math.random().toString(36).slice(2, 6)}`,
        title: deriveConversationTitle(
          firstUser.content,
          firstUser.attachments,
          savedSettings.language === 'en'
        ),
        messages: legacyHomeMessages,
        createdAt: legacyHomeMessages[0].timestamp,
        updatedAt: legacyHomeMessages[legacyHomeMessages.length - 1].timestamp,
      };
      await Promise.all([db.homeConversations.put(migratedConv), db.homeMessages.clear()]);
      savedHomeConversations = [migratedConv];
    }

    // Seed starter courses on brand-new install or upgrade from v0.3.0
    if (rawCourses.length === 0) {
      const bundles = buildStarterCourseBundles();
      const seedCourses = bundles.map((b) => b.course);
      const seedDocs = bundles.flatMap((b) => b.documents);
      const seedAnns = bundles.flatMap((b) => b.annotations);
      const seedReviews = bundles.flatMap((b) => b.reviewCards);

      await Promise.all([
        db.courses.bulkPut(seedCourses),
        db.documents.bulkPut(seedDocs),
        db.annotations.bulkPut(seedAnns),
        db.reviewCards.bulkPut(seedReviews),
      ]);

      rawCourses = seedCourses;
      savedDocs = [...seedDocs, ...savedDocs];
      savedAnnotations = [...seedAnns, ...savedAnnotations];
      savedReviewCards = [...seedReviews, ...savedReviewCards];

      // Also seed 1 linked STEM Electronic Apprentice preset session if none exist
      if (rawSessions.length === 0) {
        const csStarter = createPresetSessionObject('preset_recursion', 'intermediate', 'course_stem_csnet');
        await db.sessions.put(csStarter);
        rawSessions = [csStarter];
      }
    }

    // Smooth v2 -> v3 migration: attach orphan sessions/docs to a valid course and backfill mastery
    const defaultCourseId = rawCourses[0]?.id;
    const migratedSessions: StudySession[] = [];
    const sessions = rawSessions.map((s) => {
      const hasGraph = s.brain.concepts.length > 0 || s.brain.rules.length > 0;
      const needsMastery = s.brain.masteryScore === 0 && hasGraph;
      const needsCourse = !s.courseId && Boolean(defaultCourseId);
      if (needsMastery || needsCourse) {
        const updated: StudySession = {
          ...s,
          courseId: s.courseId ?? defaultCourseId,
          brain: needsMastery
            ? { ...s.brain, masteryScore: computeGraphMasteryScore(s.brain) }
            : s.brain,
        };
        migratedSessions.push(updated);
        return updated;
      }
      return s;
    });
    if (migratedSessions.length > 0) {
      await db.sessions.bulkPut(migratedSessions);
    }

    const sessionCourseMap = new Map(sessions.map((s) => [s.id, s.courseId]));
    const migratedDocs: ReferenceDocument[] = [];
    const documents = savedDocs.map((d) => {
      if (!d.courseId && defaultCourseId) {
        const resolvedCourse = (d.sessionId ? sessionCourseMap.get(d.sessionId) : undefined) ?? defaultCourseId;
        const updated: ReferenceDocument = { ...d, courseId: resolvedCourse };
        migratedDocs.push(updated);
        return updated;
      }
      return d;
    });
    if (migratedDocs.length > 0) {
      await db.documents.bulkPut(migratedDocs);
    }

    const picked =
      (preferredSessionId ? sessions.find((s) => s.id === preferredSessionId) : undefined) ??
      sessions[0] ??
      null;
    const latestExam = picked ? picked.examHistory[picked.examHistory.length - 1] : undefined;

    const initialHomeConv = savedHomeConversations[0] ?? null;

    set({
      initialized: true,
      settings: savedSettings,
      courses: rawCourses,
      sessions,
      documents,
      annotations: savedAnnotations,
      captures: savedCaptures,
      connections: savedConnections,
      reviewCards: savedReviewCards,
      artifacts: savedArtifacts,
      homeConversations: savedHomeConversations,
      activeHomeConversationId: initialHomeConv?.id ?? null,
      homeMessages: initialHomeConv?.messages ?? [],
      activeCourseId: rawCourses[0]?.id ?? null,
      activeDocumentId: documents[0]?.id ?? null,
      activeSessionId: picked?.id ?? null,
      selectedQuestionId: picked?.questions[0]?.id ?? null,
      activeView: preferredSessionId ? 'apprentice' : 'today',
      activeBlamedRuleIds:
        latestExam && !latestExam.diagnosis.isCorrect ? latestExam.diagnosis.blamedRuleIds : [],
      activeBlamedConceptIds:
        latestExam && !latestExam.diagnosis.isCorrect ? latestExam.diagnosis.blamedConceptIds : [],
    });
  },

  syncFromStorage: async () => {
    if (
      get().isTeaching ||
      get().isExamining ||
      get().isGeneratingQuestions ||
      Object.keys(get().routingHomeByConv).length > 0
    ) {
      return;
    }
    const rawSavedSettings = await db.settings.get('default');
    const savedSettings: AppSettings = { ...DEFAULT_SETTINGS, ...rawSavedSettings, id: 'default' };
    const [
      courses,
      sessions,
      savedDocs,
      annotations,
      captures,
      connections,
      reviewCards,
      artifacts,
      homeConversations,
    ] = await Promise.all([
      db.courses.orderBy('updatedAt').reverse().toArray(),
      db.sessions.orderBy('updatedAt').reverse().toArray(),
      db.documents.orderBy('createdAt').reverse().toArray(),
      db.annotations.orderBy('createdAt').reverse().toArray(),
      db.captures.orderBy('createdAt').reverse().toArray(),
      db.connections.orderBy('createdAt').reverse().toArray(),
      db.reviewCards.orderBy('nextReviewAt').toArray(),
      db.artifacts.orderBy('updatedAt').reverse().toArray(),
      db.homeConversations.orderBy('updatedAt').reverse().toArray(),
    ]);
    const currentId = get().activeSessionId;
    const active =
      (currentId ? sessions.find((s) => s.id === currentId) : undefined) ?? sessions[0] ?? null;
    const latestExam = active ? active.examHistory[active.examHistory.length - 1] : undefined;
    const currentHomeId = get().activeHomeConversationId;
    const activeHomeConv = currentHomeId
      ? homeConversations.find((c) => c.id === currentHomeId) ?? null
      : null;

    const currentSettings = get().settings;
    const settingsUnchanged = JSON.stringify(savedSettings) === JSON.stringify(currentSettings);

    set({
      settings: settingsUnchanged ? currentSettings : savedSettings,
      courses,
      sessions,
      documents: savedDocs,
      annotations,
      captures,
      connections,
      reviewCards,
      artifacts,
      homeConversations,
      activeHomeConversationId: activeHomeConv?.id ?? (currentHomeId ? null : null),
      homeMessages: activeHomeConv?.messages ?? [],
      activeCourseId:
        courses.find((c) => c.id === get().activeCourseId)?.id ?? courses[0]?.id ?? null,
      activeSessionId: active?.id ?? null,
      selectedQuestionId:
        active?.questions.find((q) => q.id === get().selectedQuestionId)?.id ??
        active?.questions[0]?.id ??
        null,
      activeBlamedRuleIds:
        latestExam && !latestExam.diagnosis.isCorrect ? latestExam.diagnosis.blamedRuleIds : [],
      activeBlamedConceptIds:
        latestExam && !latestExam.diagnosis.isCorrect ? latestExam.diagnosis.blamedConceptIds : [],
    });
  },

  setActiveView: (view) => set({ activeView: view, errorBanner: null }),
  setActiveTab: (tab) => set({ activeTab: tab }),
  setDraftTeachingText: (text) => set({ draftTeachingText: text }),
  clearError: () => set({ errorBanner: null }),

  selectHomeConversation: (conversationId) => {
    const conv = get().homeConversations.find((c) => c.id === conversationId);
    if (!conv) return;
    set({
      activeHomeConversationId: conv.id,
      homeMessages: conv.messages,
      activeView: 'today',
      errorBanner: null,
    });
  },

  startNewHomeConversation: () => {
    set({
      activeHomeConversationId: null,
      homeMessages: [],
      activeView: 'today',
      errorBanner: null,
    });
  },

  togglePinHomeConversation: async (conversationId) => {
    const conv = get().homeConversations.find((c) => c.id === conversationId);
    if (!conv) return;
    const updated: HomeConversation = { ...conv, pinned: !conv.pinned };
    await db.homeConversations.put(updated);
    set((state) => ({
      homeConversations: state.homeConversations.map((c) => (c.id === conversationId ? updated : c)),
    }));
    void broadcastCrossWindowSync();
  },

  renameHomeConversation: async (conversationId, title) => {
    const cleanTitle = title.trim();
    if (!cleanTitle) return;
    const conv = get().homeConversations.find((c) => c.id === conversationId);
    if (!conv) return;
    const updated: HomeConversation = { ...conv, title: cleanTitle, updatedAt: Date.now() };
    await db.homeConversations.put(updated);
    set((state) => ({
      homeConversations: state.homeConversations.map((c) => (c.id === conversationId ? updated : c)),
    }));
    void broadcastCrossWindowSync();
  },

  deleteHomeConversation: async (conversationId) => {
    deletedHomeConvIds.add(conversationId);
    homeAbortControllers.get(conversationId)?.abort();
    homeAbortControllers.delete(conversationId);
    await db.homeConversations.delete(conversationId);
    const remaining = get().homeConversations.filter((c) => c.id !== conversationId);
    const wasActive = get().activeHomeConversationId === conversationId;
    const nextActive = wasActive ? remaining[0] ?? null : null;
    set((state) => {
      const nextRouting = { ...state.routingHomeByConv };
      const nextStage = { ...state.homeRoutingStageByConv };
      const nextStreaming = { ...state.streamingHomeReplyByConv };
      delete nextRouting[conversationId];
      delete nextStage[conversationId];
      delete nextStreaming[conversationId];
      return {
        homeConversations: remaining,
        activeHomeConversationId: wasActive ? nextActive?.id ?? null : state.activeHomeConversationId,
        homeMessages: wasActive ? nextActive?.messages ?? [] : state.homeMessages,
        routingHomeByConv: nextRouting,
        homeRoutingStageByConv: nextStage,
        streamingHomeReplyByConv: nextStreaming,
      };
    });
    void broadcastCrossWindowSync();
  },

  clearHomeMessages: async () => {
    // Starts a fresh conversation while keeping prior conversations saved in history
    get().startNewHomeConversation();
  },

  queueSyncEnvelope: (envelope) => {
    set((state) => {
      const next = enqueueSyncEnvelope(state.syncOfflineQueue, envelope);
      saveSyncQueue(next);
      return { syncOfflineQueue: next };
    });
  },

  setSyncOfflineQueue: (queue) => {
    saveSyncQueue(queue);
    set({ syncOfflineQueue: queue });
  },

  buildWorkspaceSnapshot: (options) => {
    const state = get();
    const includeLargeMedia = options?.includeLargeMedia ?? true;
    return {
      requestReply: options?.requestReply ?? false,
      courses: state.courses,
      documents: state.documents,
      annotations: state.annotations,
      connections: state.connections,
      captures: state.captures.map((c) =>
        !includeLargeMedia && c.mediaDataUrl && c.mediaDataUrl.length > 260_000
          ? { ...c, mediaDataUrl: undefined }
          : c
      ),
      sessions: state.sessions.map((s) => ({
        id: s.id,
        courseId: s.courseId,
        linkedDocumentId: s.linkedDocumentId,
        linkedCaptureId: s.linkedCaptureId,
        linkedLocation: s.linkedLocation,
        title: s.title,
        pinned: s.pinned,
        mode: s.mode,
        presetId: s.presetId,
        brain: includeLargeMedia
          ? s.brain
          : {
              ...s.brain,
              messages: s.brain.messages.map((m) =>
                m.images && m.images.some((img) => img.dataUrl.length > 120_000)
                  ? { ...m, images: undefined }
                  : m
              ),
            },
        questions: s.questions,
        createdAt: s.createdAt,
        updatedAt: s.updatedAt,
      })),
      reviewCards: state.reviewCards,
      artifacts: state.artifacts,
      homeConversations: state.homeConversations.map((conv) => ({
        id: conv.id,
        title: conv.title,
        messages: includeLargeMedia
          ? conv.messages
          : conv.messages.map((m) =>
              m.images && m.images.some((img) => img.dataUrl.length > 120_000)
                ? { ...m, images: undefined }
                : m
            ),
        pinned: conv.pinned,
        createdAt: conv.createdAt,
        updatedAt: conv.updatedAt,
      })),
    };
  },

  receiveSyncEnvelope: async (envelope) => {
    const isEn = get().settings.language === 'en';
    if (envelope.kind === 'workspace_sync' && envelope.workspace) {
      const localSnap = get().buildWorkspaceSnapshot({ includeLargeMedia: true });
      const res = mergeWorkspaceSnapshot(localSnap, envelope.workspace);

      // Reconstruct full StudySession objects while preserving local examHistory/lastEmotion
      const existingSessionMap = new Map(get().sessions.map((s) => [s.id, s]));
      const toFullSession = (snap: WorkspaceSyncPayload['sessions'][number]): StudySession => {
        const prev = existingSessionMap.get(snap.id);
        return {
          id: snap.id,
          courseId: snap.courseId,
          linkedDocumentId: snap.linkedDocumentId,
          linkedCaptureId: snap.linkedCaptureId,
          linkedLocation: snap.linkedLocation,
          title: snap.title,
          pinned: snap.pinned ?? prev?.pinned,
          mode: snap.mode ?? prev?.mode,
          presetId: snap.presetId,
          brain: snap.brain,
          questions: snap.questions,
          examHistory: prev?.examHistory ?? [],
          lastEmotion: prev?.lastEmotion ?? 'curious',
          createdAt: snap.createdAt ?? prev?.createdAt ?? snap.updatedAt,
          updatedAt: snap.updatedAt,
        };
      };

      const changedFullSessions = res.changedSessions.map(toFullSession);
      const mergedFullSessions = res.sessions.map(toFullSession);

      await Promise.all([
        res.changedCourses.length ? db.courses.bulkPut(res.changedCourses) : Promise.resolve(),
        res.changedDocuments.length ? db.documents.bulkPut(res.changedDocuments) : Promise.resolve(),
        res.changedAnnotations.length ? db.annotations.bulkPut(res.changedAnnotations) : Promise.resolve(),
        res.changedConnections.length ? db.connections.bulkPut(res.changedConnections) : Promise.resolve(),
        res.changedCaptures.length ? db.captures.bulkPut(res.changedCaptures) : Promise.resolve(),
        changedFullSessions.length ? db.sessions.bulkPut(changedFullSessions) : Promise.resolve(),
        res.changedReviewCards.length ? db.reviewCards.bulkPut(res.changedReviewCards) : Promise.resolve(),
        res.changedArtifacts.length ? db.artifacts.bulkPut(res.changedArtifacts) : Promise.resolve(),
        res.changedConversations.length
          ? db.homeConversations.bulkPut(res.changedConversations)
          : Promise.resolve(),
      ]);

      set((state) => {
        const mergedConflicts = [...state.syncConflicts];
        for (const c of res.conflicts) {
          const idx = mergedConflicts.findIndex((x) => x.entityId === c.entityId);
          if (idx >= 0) mergedConflicts[idx] = c;
          else mergedConflicts.unshift(c);
        }
        const activeConv = state.activeHomeConversationId
          ? res.homeConversations.find((c) => c.id === state.activeHomeConversationId)
          : null;
        return {
          courses: res.courses,
          documents: res.documents,
          annotations: res.annotations,
          connections: res.connections,
          captures: res.captures,
          sessions: mergedFullSessions,
          reviewCards: res.reviewCards,
          artifacts: res.artifacts,
          homeConversations: res.homeConversations,
          homeMessages: activeConv ? activeConv.messages : state.homeMessages,
          syncConflicts: mergedConflicts,
        };
      });

      void broadcastCrossWindowSync();

      if (res.conflicts.length > 0) {
        return isEn
          ? `Synced with ${res.conflicts.length} conflict(s)`
          : `同步完成，${res.conflicts.length} 条板书需合并`;
      }
      if (res.addedCount > 0 || res.updatedCount > 0) {
        return isEn
          ? `Synced (+${res.addedCount}, ${res.updatedCount} updated)`
          : `同步完成（+${res.addedCount} 新增，${res.updatedCount} 更新）`;
      }
      return isEn ? 'Already up to date' : '双端数据已是最新';
    }

    if (envelope.kind === 'capture_push' && envelope.capture) {
      const incoming = envelope.capture;
      const fallbackCourseId = get().activeCourseId ?? get().courses[0]?.id ?? incoming.courseId;
      const resolvedCourseId = get().courses.some((c) => c.id === incoming.courseId)
        ? incoming.courseId
        : fallbackCourseId;
      const normalized: StudyCapture = { ...incoming, courseId: resolvedCourseId };
      const existing = get().captures.find((c) => c.id === normalized.id);
      const conflict = detectCaptureConflict(existing, normalized);
      if (conflict) {
        set((state) => ({
          syncConflicts: [
            conflict,
            ...state.syncConflicts.filter((x) => x.entityId !== conflict.entityId),
          ],
        }));
        return isEn
          ? `Conflict detected on "${normalized.title}" — open Sync to merge`
          : `「${normalized.title}」存在双端冲突，请点击合并`;
      }
      await db.captures.put(normalized);
      set((state) => ({
        captures: [normalized, ...state.captures.filter((c) => c.id !== normalized.id)],
        activeCaptureId: normalized.id,
      }));
      void broadcastCrossWindowSync();
      return isEn
        ? `Received board note: ${normalized.title}`
        : `已收到板书：${normalized.title}`;
    }

    if (envelope.kind === 'session_snapshot' && envelope.sessionSnapshot) {
      const snap = envelope.sessionSnapshot;
      const targetCourseId = get().courses.some((c) => c.id === snap.courseId)
        ? snap.courseId
        : get().activeCourseId ?? get().courses[0]?.id;
      const session: StudySession = {
        id: snap.id,
        courseId: targetCourseId,
        title: snap.title,
        presetId: snap.presetId,
        brain: snap.brain,
        questions: snap.questions,
        examHistory: [],
        lastEmotion: 'curious',
        createdAt: snap.updatedAt,
        updatedAt: Date.now(),
      };
      await db.sessions.put(session);
      set((state) => ({
        sessions: [session, ...state.sessions.filter((s) => s.id !== session.id)],
        activeSessionId: session.id,
        activeView: 'apprentice',
      }));
      void broadcastCrossWindowSync();
      return isEn
        ? `Received AI Student brain: ${session.title}`
        : `已接收小悟大脑：${session.title}`;
    }

    if (envelope.kind === 'handoff_state' && envelope.handoff) {
      const h = envelope.handoff;
      if (h.activeView === 'reader' && h.documentId) {
        const doc =
          get().documents.find((d) => d.id === h.documentId) ??
          (h.documentName
            ? get().documents.find((d) => d.fileName === h.documentName)
            : undefined);
        if (doc) {
          get().openDocumentInReader(doc.id, h.location ?? null);
          return isEn ? `Resumed reading: ${doc.fileName}` : `已接力精读：${doc.fileName}`;
        }
      }
      if (h.activeView === 'apprentice' && h.sessionId) {
        const sess =
          get().sessions.find((s) => s.id === h.sessionId) ??
          (h.sessionTitle ? get().sessions.find((s) => s.title === h.sessionTitle) : undefined);
        if (sess) {
          get().selectSession(sess.id);
          return isEn ? `Resumed topic: ${sess.title}` : `已接力小悟：${sess.title}`;
        }
      }
      if (h.courseId && get().courses.some((c) => c.id === h.courseId)) {
        get().selectCourse(h.courseId);
        return isEn ? 'Resumed course workspace' : '已接力课程空间';
      }
      return isEn ? 'Synced handoff state' : '已同步跨端进度';
    }

    return isEn ? 'Synced payload' : '已同步数据';
  },

  resolveSyncConflict: async (conflictId, strategy) => {
    const conflict = get().syncConflicts.find((c) => c.id === conflictId);
    if (!conflict) return;
    const local = get().captures.find((c) => c.id === conflict.entityId);
    const resolved = local
      ? resolveCaptureConflict(local, conflict.remoteCapture, strategy)
      : conflict.remoteCapture;
    await db.captures.put(resolved);
    set((state) => ({
      captures: [resolved, ...state.captures.filter((c) => c.id !== resolved.id)],
      syncConflicts: state.syncConflicts.filter((c) => c.id !== conflictId),
    }));
    void broadcastCrossWindowSync();
  },

  saveStudioArtifact: async (artifact) => {
    await db.artifacts.put(artifact);
    set((state) => ({
      artifacts: [artifact, ...state.artifacts.filter((a) => a.id !== artifact.id)],
    }));
    void broadcastCrossWindowSync();
  },

  polishStudioArtifact: async ({ artifact, courseName }) => {
    const client = buildClient(get().settings);
    const polished = await polishStudioArtifactWithLLM(client, {
      artifact,
      courseName,
      language: get().settings.language,
    });
    await get().saveStudioArtifact(polished);
    return polished;
  },

  generateCourseExamQuestions: async (courseId, count = 3) => {
    const course = get().courses.find((c) => c.id === courseId);
    if (!course) return [];
    const courseSessions = get().sessions.filter((s) => s.courseId === courseId);
    const composite = buildCourseCompositeBrain(course, courseSessions);
    if (composite.includedSessions.length === 0) return [];

    const courseDocs = get().documents.filter((d) => d.courseId === courseId && d.sessionId === '');
    const engine = new ApprenticeEngine(buildClient(get().settings));
    const results: Array<ExamQuestion & { sourceSessionId?: string; sourceSessionTitle?: string }> = [];

    if (composite.includedSessions.length === 1) {
      const only = composite.includedSessions[0];
      const refExcerpts = retrieveRelevantExcerpts(courseDocs, composite.brain.subject, 4);
      const generated = await engine.generateQuestionsFromBrain(
        composite.brain,
        count,
        refExcerpts
      );
      for (const q of generated) {
        results.push({
          ...q,
          id: `cex_${Date.now()}_${results.length}_${Math.random().toString(36).slice(2, 5)}`,
          sourceSessionId: only.id,
          sourceSessionTitle: only.title,
        });
      }
      return results;
    }

    const targets = [...composite.includedSessions]
      .sort((a, b) => b.conceptCount + b.ruleCount - (a.conceptCount + a.ruleCount))
      .slice(0, count);

    for (let i = 0; i < count; i += 1) {
      const target = targets[i % targets.length];
      const fullSess = courseSessions.find((s) => s.id === target.id);
      if (!fullSess) continue;
      const refExcerpts = retrieveRelevantExcerpts(courseDocs, fullSess.title, 3);
      const generated = await engine.generateQuestionsFromBrain(fullSess.brain, 1, refExcerpts);
      const first = generated[0];
      if (!first) continue;
      if (results.some((r) => r.prompt.trim() === first.prompt.trim())) continue;
      results.push({
        ...first,
        id: `cex_${Date.now()}_${i}_${Math.random().toString(36).slice(2, 5)}`,
        sourceSessionId: target.id,
        sourceSessionTitle: target.title,
      });
    }

    return results;
  },

  runCourseExamQuestion: async (courseId, question) => {
    const course = get().courses.find((c) => c.id === courseId);
    if (!course) {
      return { question, weakSessions: [] };
    }
    const courseSessions = get().sessions.filter((s) => s.courseId === courseId);
    const composite = buildCourseCompositeBrain(course, courseSessions);
    const courseDocs = get().documents.filter((d) => d.courseId === courseId && d.sessionId === '');
    const refExcerpts = retrieveRelevantExcerpts(courseDocs, question.prompt, 4);

    const engine = new ApprenticeEngine(buildClient(get().settings));
    const turn = await engine.takeExam(composite.brain, question, {
      referenceExcerpts: refExcerpts,
    });
    const weakSessions = resolveWeakSessionsFromDiagnosis(
      turn.diagnosis.blamedConceptIds,
      turn.diagnosis.blamedRuleIds,
      composite
    );

    const examRecord: ExamRecord = {
      id: `cex_rec_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
      question,
      answer: turn.answer,
      groundedness: turn.groundedness,
      retriesUsed: turn.retriesUsed,
      diagnosis: turn.diagnosis,
      tracedOrigins: turn.tracedOrigins,
      timestamp: Date.now(),
    };

    return {
      question,
      examRecord,
      weakSessions,
    };
  },

  sendHomeMessage: async (rawText, files = [], images = [], options) => {
    const text = rawText.trim();
    if (!text && files.length === 0 && images.length === 0) return;

    const existingConv = get().activeHomeConversationId
      ? get().homeConversations.find((c) => c.id === get().activeHomeConversationId) ?? null
      : null;
    // Only block duplicate sends within the same conversation; other/new conversations run in parallel
    if (existingConv && get().routingHomeByConv[existingConv.id]) return;

    const now = Date.now();
    const isEnInit = get().settings.language === 'en';
    const combinedAttachments: Array<{ fileName: string; fileType: string }> = [
      ...files.map((f) => ({ fileName: f.draft.fileName, fileType: f.draft.fileType })),
      ...images.map((img) => ({ fileName: img.fileName, fileType: 'image' })),
    ];
    const userMsg: HomeChatMessage = {
      id: `hm_u_${now}_${Math.random().toString(36).slice(2, 5)}`,
      role: 'user',
      content: text,
      attachments: combinedAttachments.length > 0 ? combinedAttachments : undefined,
      images:
        images.length > 0
          ? images.map((img) => ({ fileName: img.fileName, dataUrl: img.dataUrl }))
          : undefined,
      timestamp: now,
    };

    const previousMessages = existingConv?.messages ?? [];
    const targetConvId =
      existingConv?.id ?? `hconv_${now}_${Math.random().toString(36).slice(2, 6)}`;
    deletedHomeConvIds.delete(targetConvId);

    const updatedConvWithUser: HomeConversation = existingConv
      ? {
          ...existingConv,
          messages: [...existingConv.messages, userMsg],
          updatedAt: now,
        }
      : {
          id: targetConvId,
          title: deriveConversationTitle(text, userMsg.attachments, isEnInit),
          messages: [userMsg],
          createdAt: now,
          updatedAt: now,
        };

    set((state) => ({
      homeConversations: [
        updatedConvWithUser,
        ...state.homeConversations.filter((c) => c.id !== targetConvId),
      ],
      activeHomeConversationId: targetConvId,
      homeMessages: updatedConvWithUser.messages,
      routingHomeByConv: { ...state.routingHomeByConv, [targetConvId]: true },
      streamingHomeReplyByConv: { ...state.streamingHomeReplyByConv, [targetConvId]: '' },
      errorBanner: null,
    }));
    await db.homeConversations.put(updatedConvWithUser);

    await runHomeConversationTurn(get, set, {
      targetConvId,
      text,
      files,
      images,
      previousMessages,
      updatedConvWithUser,
      options,
    });
  },

  stopHomeMessage: (conversationId) => {
    const convId = conversationId ?? get().activeHomeConversationId;
    if (convId) {
      homeAbortControllers.get(convId)?.abort();
    }
  },

  regenerateHomeMessage: async (conversationId, options) => {
    const convId = conversationId ?? get().activeHomeConversationId;
    if (!convId || get().routingHomeByConv[convId]) return;
    const conv = get().homeConversations.find((c) => c.id === convId);
    if (!conv) return;
    let lastUserIdx = -1;
    for (let i = conv.messages.length - 1; i >= 0; i--) {
      if (conv.messages[i].role === 'user') {
        lastUserIdx = i;
        break;
      }
    }
    if (lastUserIdx < 0) return;

    const lastUserMsg = conv.messages[lastUserIdx];
    const previousMessages = conv.messages.slice(0, lastUserIdx);
    const trimmedMessages = conv.messages.slice(0, lastUserIdx + 1);
    const updatedConvWithUser: HomeConversation = {
      ...conv,
      messages: trimmedMessages,
      updatedAt: Date.now(),
    };

    set((state) => ({
      homeConversations: [
        updatedConvWithUser,
        ...state.homeConversations.filter((c) => c.id !== convId),
      ],
      homeMessages:
        state.activeHomeConversationId === convId ? trimmedMessages : state.homeMessages,
      routingHomeByConv: { ...state.routingHomeByConv, [convId]: true },
      streamingHomeReplyByConv: { ...state.streamingHomeReplyByConv, [convId]: '' },
      errorBanner: null,
    }));
    await db.homeConversations.put(updatedConvWithUser);

    await runHomeConversationTurn(get, set, {
      targetConvId: convId,
      text: lastUserMsg.content,
      files: [],
      images: lastUserMsg.images ?? [],
      previousMessages,
      updatedConvWithUser,
      options,
    });
  },

  editAndResendHomeMessage: async (messageId, newContent, options) => {
    const convId = get().activeHomeConversationId;
    if (!convId || get().routingHomeByConv[convId]) return;
    const conv = get().homeConversations.find((c) => c.id === convId);
    if (!conv) return;
    const msgIdx = conv.messages.findIndex((m) => m.id === messageId && m.role === 'user');
    if (msgIdx < 0) return;

    const trimmed = newContent.trim();
    if (!trimmed) return;

    const previousMessages = conv.messages.slice(0, msgIdx);
    const editedUserMsg: HomeChatMessage = {
      ...conv.messages[msgIdx],
      content: trimmed,
      timestamp: Date.now(),
    };
    const trimmedMessages = [...previousMessages, editedUserMsg];
    const isEn = get().settings.language === 'en';
    const nextTitle =
      msgIdx === 0
        ? deriveConversationTitle(trimmed, editedUserMsg.attachments, isEn)
        : conv.title;
    const updatedConvWithUser: HomeConversation = {
      ...conv,
      title: nextTitle,
      messages: trimmedMessages,
      updatedAt: editedUserMsg.timestamp,
    };

    set((state) => ({
      homeConversations: [
        updatedConvWithUser,
        ...state.homeConversations.filter((c) => c.id !== convId),
      ],
      homeMessages:
        state.activeHomeConversationId === convId ? trimmedMessages : state.homeMessages,
      routingHomeByConv: { ...state.routingHomeByConv, [convId]: true },
      streamingHomeReplyByConv: { ...state.streamingHomeReplyByConv, [convId]: '' },
      errorBanner: null,
    }));
    await db.homeConversations.put(updatedConvWithUser);

    await runHomeConversationTurn(get, set, {
      targetConvId: convId,
      text: trimmed,
      files: [],
      images: editedUserMsg.images ?? [],
      previousMessages,
      updatedConvWithUser,
      options,
    });
  },

  selectCourse: (courseId) => {
    const course = get().courses.find((c) => c.id === courseId);
    if (!course) return;
    const firstDoc = get().documents.find((d) => d.courseId === courseId);
    set({
      activeCourseId: courseId,
      activeDocumentId: firstDoc?.id ?? get().activeDocumentId,
      activeView: 'courses',
      errorBanner: null,
    });
  },

  createCourse: async ({ name, code, category, accentColor, description }) => {
    const now = Date.now();
    const course: Course = {
      id: `course_${now}_${Math.random().toString(36).slice(2, 6)}`,
      name: name.trim() || '未命名课程',
      code: code?.trim() || undefined,
      category,
      accentColor: accentColor || DEFAULT_ACCENTS[category],
      description: description?.trim() || '',
      createdAt: now,
      updatedAt: now,
    };
    await db.courses.put(course);
    set((state) => ({
      courses: [course, ...state.courses],
      activeCourseId: course.id,
      activeView: 'courses',
      errorBanner: null,
    }));
    void broadcastCrossWindowSync();
    return course;
  },

  updateCourse: async (courseId, patch) => {
    const existing = get().courses.find((c) => c.id === courseId);
    if (!existing) return;
    const updated: Course = {
      ...existing,
      ...(patch.name !== undefined ? { name: patch.name.trim() || existing.name } : {}),
      ...(patch.category !== undefined ? { category: patch.category } : {}),
      ...(patch.accentColor !== undefined ? { accentColor: patch.accentColor } : {}),
      ...(patch.description !== undefined ? { description: patch.description.trim() } : {}),
      updatedAt: Date.now(),
    };
    await db.courses.put(updated);
    set((state) => ({
      courses: state.courses.map((c) => (c.id === courseId ? updated : c)),
    }));
    void broadcastCrossWindowSync();
  },

  deleteCourse: async (courseId) => {
    const courseDocs = get().documents.filter((d) => d.courseId === courseId);
    const docIds = courseDocs.map((d) => d.id);
    await Promise.all([
      db.courses.delete(courseId),
      db.documents.where('courseId').equals(courseId).delete(),
      ...docIds.map((id) => db.documentBlobs.delete(id)),
      db.annotations.where('courseId').equals(courseId).delete(),
      db.captures.where('courseId').equals(courseId).delete(),
      db.reviewCards.where('courseId').equals(courseId).delete(),
      db.artifacts.where('courseId').equals(courseId).delete(),
    ]);
    set((state) => {
      const nextCourses = state.courses.filter((c) => c.id !== courseId);
      return {
        courses: nextCourses,
        documents: state.documents.filter((d) => d.courseId !== courseId),
        annotations: state.annotations.filter((a) => a.courseId !== courseId),
        captures: state.captures.filter((c) => c.courseId !== courseId),
        reviewCards: state.reviewCards.filter((r) => r.courseId !== courseId),
        artifacts: state.artifacts.filter((a) => a.courseId !== courseId),
        activeCourseId:
          state.activeCourseId === courseId ? nextCourses[0]?.id ?? null : state.activeCourseId,
        activeDocumentId: docIds.includes(state.activeDocumentId ?? '')
          ? null
          : state.activeDocumentId,
      };
    });
    void broadcastCrossWindowSync();
  },

  openDocumentInReader: (documentId, location = null) => {
    const doc = get().documents.find((d) => d.id === documentId);
    if (!doc) return;
    set({
      activeDocumentId: doc.id,
      activeCourseId: doc.courseId ?? get().activeCourseId,
      readerTargetLocation: location,
      activeView: 'reader',
      errorBanner: null,
    });
  },

  addDocumentsToCourse: async (courseId, items) => {
    if (items.length === 0) return [];
    const docs: ReferenceDocument[] = items.map(({ draft }) => ({
      ...draft,
      sessionId: '',
      courseId,
    }));
    const blobRecords: DocumentBlobRecord[] = items
      .filter((item) => Boolean(item.binaryBlob))
      .map((item) => ({
        documentId: item.draft.id,
        blob: item.binaryBlob!.blob,
        mimeType: item.binaryBlob!.mimeType,
        size: item.binaryBlob!.size,
      }));

    await Promise.all([
      db.documents.bulkPut(docs),
      blobRecords.length > 0 ? db.documentBlobs.bulkPut(blobRecords) : Promise.resolve(),
      db.courses.update(courseId, { updatedAt: Date.now() }),
    ]);

    set((state) => ({
      documents: [...docs, ...state.documents],
      courses: state.courses.map((c) => (c.id === courseId ? { ...c, updatedAt: Date.now() } : c)),
      activeDocumentId: docs[0]?.id ?? state.activeDocumentId,
      errorBanner: null,
    }));
    void broadcastCrossWindowSync();
    void get().extractOutlinesForCourse(courseId);
    return docs;
  },

  getDocumentBlob: async (documentId) => {
    const rec = await db.documentBlobs.get(documentId);
    return rec?.blob ?? null;
  },

  removeDocument: async (documentId) => {
    await Promise.all([db.documents.delete(documentId), db.documentBlobs.delete(documentId)]);
    set((state) => ({
      documents: state.documents.filter((d) => d.id !== documentId),
      activeDocumentId: state.activeDocumentId === documentId ? null : state.activeDocumentId,
    }));
    void broadcastCrossWindowSync();
  },

  assistReaderSelection: async ({
    courseId,
    documentId,
    location,
    selectedText,
    surroundingContext,
    mode,
    helpLevel,
    userQuestion,
  }) => {
    set({ isAssistingReader: true, errorBanner: null });
    try {
      const course = get().courses.find((c) => c.id === courseId);
      const doc = get().documents.find((d) => d.id === documentId);
      const assistEngine = new StudyAssistEngine(buildClient(get().settings));
      return await assistEngine.assistSelection({
        courseName: course?.name ?? (get().settings.language === 'en' ? 'Course' : '学习资料'),
        documentTitle: doc?.fileName ?? (get().settings.language === 'en' ? 'Document' : '当前文档'),
        location,
        selectedText,
        surroundingContext,
        mode,
        helpLevel,
        userQuestion,
        language: get().settings.language,
      });
    } finally {
      set({ isAssistingReader: false });
    }
  },

  addAnnotation: async ({ addToReview = false, ...rest }) => {
    const now = Date.now();
    const annotation: StudyAnnotation = {
      ...rest,
      id: `ann_${now}_${Math.random().toString(36).slice(2, 6)}`,
      createdAt: now,
      updatedAt: now,
    };
    await db.annotations.put(annotation);

    let createdCard: ReviewCard | null = null;
    if (addToReview) {
      createdCard = createReviewCard({
        courseId: annotation.courseId,
        sourceType: 'annotation',
        sourceId: annotation.id,
        frontPrompt: annotation.isTerm
          ? `术语/概念回顾：${annotation.quote}`
          : `核心摘录回顾：${annotation.quote.slice(0, 90)}`,
        backReference:
          annotation.note ||
          annotation.explanation ||
          annotation.translation ||
          '请回到原文档复习上下文细节。',
        sourceLocation: `${annotation.documentName ?? '文档'} · ${annotation.location}`,
        dueNow: false,
        now,
      });
      await db.reviewCards.put(createdCard);
    }

    set((state) => ({
      annotations: [annotation, ...state.annotations],
      reviewCards: createdCard ? [...state.reviewCards, createdCard] : state.reviewCards,
    }));
    void broadcastCrossWindowSync();
    return annotation;
  },

  updateAnnotation: async (annotationId, patch) => {
    const existing = get().annotations.find((a) => a.id === annotationId);
    if (!existing) return;
    const updated: StudyAnnotation = {
      ...existing,
      ...patch,
      updatedAt: Date.now(),
    };
    await db.annotations.put(updated);
    set((state) => ({
      annotations: state.annotations.map((a) => (a.id === annotationId ? updated : a)),
    }));
    void broadcastCrossWindowSync();
  },

  deleteAnnotation: async (annotationId) => {
    await db.annotations.delete(annotationId);
    set((state) => ({
      annotations: state.annotations.filter((a) => a.id !== annotationId),
    }));
    void broadcastCrossWindowSync();
  },

  addConnection: async (params) => {
    const now = Date.now();
    const conn: StudyConnection = {
      ...params,
      id: `conn_${now}_${Math.random().toString(36).slice(2, 6)}`,
      createdAt: now,
    };
    await db.connections.put(conn);
    set((state) => ({
      connections: [conn, ...state.connections],
    }));
    void broadcastCrossWindowSync();
    return conn;
  },

  deleteConnection: async (connectionId) => {
    await db.connections.delete(connectionId);
    set((state) => ({
      connections: state.connections.filter((c) => c.id !== connectionId),
    }));
    void broadcastCrossWindowSync();
  },

  dismissAutoConnection: (connectionKey) => {
    set((state) => {
      if (state.dismissedConnectionKeys.includes(connectionKey)) return state;
      const next = [...state.dismissedConnectionKeys, connectionKey];
      saveStringList(DISMISSED_CONNECTIONS_KEY, next);
      return { dismissedConnectionKeys: next };
    });
  },

  addQuickNoteCapture: async ({
    courseId,
    title,
    extractedMarkdown,
    linkedDocLocation,
    kind = 'quick_note',
    mediaDataUrl,
  }) => {
    const now = Date.now();
    const isEn = get().settings.language === 'en';
    const capture: StudyCapture = {
      id: `cap_${now}_${Math.random().toString(36).slice(2, 6)}`,
      courseId,
      kind,
      title: title.trim() || (isEn ? 'Quick Note' : '课堂随手记'),
      rawText: extractedMarkdown.trim(),
      extractedMarkdown: extractedMarkdown.trim(),
      mediaDataUrl,
      uncertainSpans: [],
      uncertainDetails: [],
      verified: true,
      linkedDocLocation,
      createdAt: now,
      updatedAt: now,
    };
    await Promise.all([
      db.captures.put(capture),
      db.courses.update(courseId, { updatedAt: now }),
    ]);
    set((state) => ({
      captures: [capture, ...state.captures],
      courses: state.courses.map((c) => (c.id === courseId ? { ...c, updatedAt: now } : c)),
    }));
    void broadcastCrossWindowSync();
    return capture;
  },

  openCaptureInspector: (captureId) => set({ activeCaptureId: captureId }),

  captureBoardImage: async ({
    courseId,
    imageDataUrl,
    fileName,
    kind = 'board_photo',
    hintText,
    linkedDocLocation,
    openInspector = true,
    onStreamMarkdown,
    signal,
  }) => {
    const isEn = get().settings.language === 'en';
    const streamId = `stream_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`;
    set({
      isAnalyzingCapture: true,
      errorBanner: null,
      ...(openInspector
        ? {
            activeCaptureId: null,
            streamingCapture: {
              id: streamId,
              courseId,
              title: fileName || (isEn ? 'Board Capture' : '板书识别'),
              mediaDataUrl: imageDataUrl,
              markdown: '',
            },
          }
        : {}),
    });
    try {
      const course = get().courses.find((c) => c.id === courseId);
      const engine = new CaptureEngine(buildClient(get().settings));
      const analysis = await engine.analyzeBoardImage(
        {
          imageDataUrl,
          fileName,
          courseName: course?.name,
          kind,
          hintText,
          language: get().settings.language,
        },
        {
          signal,
          onStreamMarkdown: (partial) => {
            onStreamMarkdown?.(partial);
            if (openInspector) {
              set((state) =>
                state.streamingCapture && state.streamingCapture.id === streamId
                  ? {
                      streamingCapture: {
                        ...state.streamingCapture,
                        markdown: partial,
                      },
                    }
                  : {}
              );
            }
          },
        }
      );

      const now = Date.now();
      const capture: StudyCapture = {
        id: `cap_${now}_${Math.random().toString(36).slice(2, 6)}`,
        courseId,
        kind,
        title: analysis.title,
        rawText: analysis.extractedMarkdown,
        extractedMarkdown: analysis.extractedMarkdown,
        mediaDataUrl: imageDataUrl,
        uncertainSpans: analysis.uncertainDetails.map((d) => d.snippet),
        uncertainDetails: analysis.uncertainDetails,
        verified: analysis.uncertainDetails.length === 0,
        linkedDocLocation,
        createdAt: now,
        updatedAt: now,
      };

      await Promise.all([
        db.captures.put(capture),
        db.courses.update(courseId, { updatedAt: now }),
      ]);
      set((state) => ({
        captures: [capture, ...state.captures],
        courses: state.courses.map((c) => (c.id === courseId ? { ...c, updatedAt: now } : c)),
        activeCaptureId: openInspector ? capture.id : state.activeCaptureId,
        streamingCapture:
          state.streamingCapture?.id === streamId ? null : state.streamingCapture,
      }));
      void broadcastCrossWindowSync();
      return capture;
    } catch (err) {
      if (!isAbortError(err, signal)) {
        set({
          errorBanner: `${isEn ? 'Capture failed: ' : '识别失败：'}${
            err instanceof Error ? err.message : String(err)
          }`,
        });
      }
      throw err;
    } finally {
      set((state) => ({
        isAnalyzingCapture: false,
        streamingCapture:
          state.streamingCapture?.id === streamId ? null : state.streamingCapture,
      }));
    }
  },

  updateCapture: async (captureId, patch) => {
    const existing = get().captures.find((c) => c.id === captureId);
    if (!existing) return;
    const updated: StudyCapture = {
      ...existing,
      ...patch,
      updatedAt: Date.now(),
    };
    await db.captures.put(updated);
    set((state) => ({
      captures: state.captures.map((c) => (c.id === captureId ? updated : c)),
    }));
    void broadcastCrossWindowSync();
  },

  checkHandwritingSketch: async ({ courseId, documentId, imageDataUrl, helpLevel, userNote }) => {
    set({ isAnalyzingCapture: true, errorBanner: null });
    try {
      const course = get().courses.find((c) => c.id === courseId);
      const doc = documentId ? get().documents.find((d) => d.id === documentId) : undefined;
      const isEn = get().settings.language === 'en';
      const engine = new CaptureEngine(buildClient(get().settings));
      return await engine.checkHandwritingSketch({
        imageDataUrl,
        courseName: course?.name ?? (isEn ? 'Course' : '课程'),
        documentTitle: doc?.fileName,
        helpLevel,
        userNote,
        language: get().settings.language,
      });
    } finally {
      set({ isAnalyzingCapture: false });
    }
  },

  launchApprenticeFromCapture: async (captureId) => {
    const capture = get().captures.find((c) => c.id === captureId);
    if (!capture) return null;
    const isEn = get().settings.language === 'en';
    const now = Date.now();
    const id = `sess_${now}_${Math.random().toString(36).slice(2, 6)}`;
    let brain = createEmptyBrain(capture.title, '小悟', id, 'intermediate');

    const materialDigest = `[${isEn ? 'Board Capture' : '板书/草稿'} · ${capture.title}]\n${capture.extractedMarkdown}`;
    let questions: ExamQuestion[] = [];
    set({ isGeneratingQuestions: true, errorBanner: null });
    try {
      const engine = new ApprenticeEngine(buildClient(get().settings));
      const [qRes, fRes] = await Promise.allSettled([
        engine.generateQuestions(capture.title, materialDigest, 2),
        engine.seedFoundation(brain, 'intermediate', materialDigest),
      ]);
      if (qRes.status === 'fulfilled') questions = qRes.value;
      if (fRes.status === 'fulfilled') brain = fRes.value;
    } catch {
      // fallback below
    } finally {
      set({ isGeneratingQuestions: false });
    }

    if (questions.length === 0) {
      questions = [
        {
          id: `cap_q1_${now}`,
          prompt: isEn
            ? `Based on "${capture.title}", what hidden assumption or boundary condition makes the key derivation valid?`
            : `结合「${capture.title}」的板书推导，去掉隐含前提后该结论还成立吗？请说明边界条件。`,
          referenceAnswer: isEn
            ? 'State the core formula accurately and specify its exact boundary condition.'
            : '需准确复述核心公式，并说明成立的隐含前提与适用边界。',
          keyPoints: isEn
            ? ['Core derivation accurate', 'Boundary conditions explicit']
            : ['核心公式准确', '边界前提清晰'],
          targetMisconception: isEn
            ? 'Memorizing the final formula without checking boundary assumptions'
            : '只抄下结论而忽略推导前提',
          sourceCitation: capture.title,
        },
      ];
    }

    const session: StudySession = {
      id,
      courseId: capture.courseId,
      linkedCaptureId: capture.id,
      linkedLocation: capture.linkedDocLocation,
      title: capture.title,
      presetId: null,
      brain,
      questions,
      examHistory: [],
      lastEmotion: 'curious',
      createdAt: now,
      updatedAt: now,
    };

    // Mount synthetic reference document from capture text so Examiner can reference & cite it
    const syntheticDocId = `doc_cap_${now}_${Math.random().toString(36).slice(2, 5)}`;
    const syntheticDoc: ReferenceDocument = {
      id: syntheticDocId,
      sessionId: id,
      courseId: capture.courseId,
      fileName: `${capture.title}.md`,
      fileType: 'text',
      pageCount: 1,
      totalChars: capture.extractedMarkdown.length,
      chunks: [
        {
          id: `chunk_${now}_1`,
          documentId: syntheticDocId,
          index: 0,
          location: capture.linkedDocLocation || (isEn ? 'Board Capture' : '板书原稿'),
          text: capture.extractedMarkdown,
        },
      ],
      createdAt: now,
    };

    await Promise.all([db.sessions.put(session), db.documents.put(syntheticDoc)]);

    set((state) => ({
      sessions: [session, ...state.sessions],
      documents: [syntheticDoc, ...state.documents],
      activeSessionId: session.id,
      activeCourseId: capture.courseId,
      activeCaptureId: null,
      activeView: 'apprentice',
      activeTab: 'chat',
      selectedQuestionId: session.questions[0]?.id ?? null,
      draftTeachingText: isEn
        ? `Let me walk you through "${capture.title}" from the board:`
        : `我刚整理了「${capture.title}」的板书，我用自己的话给你讲一遍：`,
      highlightedMessageId: null,
      highlightedNodeId: null,
      activeBlamedRuleIds: [],
      activeBlamedConceptIds: [],
    }));
    void broadcastCrossWindowSync();
    return session;
  },

  deleteCapture: async (captureId) => {
    await db.captures.delete(captureId);
    set((state) => ({
      captures: state.captures.filter((c) => c.id !== captureId),
      activeCaptureId: state.activeCaptureId === captureId ? null : state.activeCaptureId,
    }));
    void broadcastCrossWindowSync();
  },

  gradeReviewCard: async (cardId, quality) => {
    const target = get().reviewCards.find((c) => c.id === cardId);
    if (!target) return;
    const updated = scheduleNextReview(target, quality);
    await db.reviewCards.put(updated);
    set((state) => ({
      reviewCards: state.reviewCards
        .map((c) => (c.id === cardId ? updated : c))
        .sort((a, b) => a.nextReviewAt - b.nextReviewAt),
    }));
    void broadcastCrossWindowSync();
  },

  dismissReviewCard: (cardId) => {
    set((state) => {
      if (state.dismissedReviewIds.includes(cardId)) return state;
      const next = [...state.dismissedReviewIds, cardId];
      saveDismissedReviewIds(next);
      return { dismissedReviewIds: next };
    });
  },

  deleteReviewCard: async (cardId) => {
    await db.reviewCards.delete(cardId);
    set((state) => ({
      reviewCards: state.reviewCards.filter((c) => c.id !== cardId),
    }));
    void broadcastCrossWindowSync();
  },

  updateReviewCard: async (cardId, patch) => {
    const existing = get().reviewCards.find((c) => c.id === cardId);
    if (!existing) return;
    const updated: ReviewCard = {
      ...existing,
      ...(patch.courseId ? { courseId: patch.courseId } : {}),
      ...(patch.frontPrompt !== undefined ? { frontPrompt: patch.frontPrompt.trim() } : {}),
      ...(patch.backReference !== undefined ? { backReference: patch.backReference.trim() } : {}),
      updatedAt: Date.now(),
    };
    await db.reviewCards.put(updated);
    set((state) => ({
      reviewCards: state.reviewCards.map((c) => (c.id === cardId ? updated : c)),
    }));
    void broadcastCrossWindowSync();
  },

  addReviewCardFromChat: async ({ courseId, frontPrompt, backReference, sourceLocation }) => {
    const now = Date.now();
    const isEn = get().settings.language === 'en';
    const card = createReviewCard({
      courseId,
      sourceType: 'capture',
      sourceId: `chat_${now}`,
      frontPrompt,
      backReference,
      sourceLocation: sourceLocation || (isEn ? 'AI Chat' : 'AI 对话'),
      dueNow: false,
      now,
    });
    await db.reviewCards.put(card);
    set((state) => ({
      reviewCards: [...state.reviewCards, card].sort((a, b) => a.nextReviewAt - b.nextReviewAt),
    }));
    void broadcastCrossWindowSync();
    return card;
  },

  importReviewCards: async (incoming) => {
    if (incoming.length === 0) return 0;
    const now = Date.now();
    const isEn = get().settings.language === 'en';
    const seen = new Set(
      get().reviewCards.map(
        (c) =>
          `${c.courseId}::${c.frontPrompt.trim().toLowerCase()}::${c.backReference
            .trim()
            .toLowerCase()}`
      )
    );
    const created: ReviewCard[] = [];
    for (let i = 0; i < incoming.length; i += 1) {
      const item = incoming[i];
      const front = item.frontPrompt.trim();
      const back = item.backReference.trim();
      if (!item.courseId || !front || !back) continue;
      const key = `${item.courseId}::${front.toLowerCase()}::${back.toLowerCase()}`;
      if (seen.has(key)) continue;
      seen.add(key);
      created.push(
        createReviewCard({
          courseId: item.courseId,
          sourceType: 'capture',
          sourceId: `csv_${now}_${i}`,
          frontPrompt: front,
          backReference: back,
          sourceLocation: isEn ? 'CSV Import' : 'CSV 导入',
          dueNow: true,
          now: now + i,
        })
      );
    }
    if (created.length === 0) return 0;
    await db.reviewCards.bulkPut(created);
    set((state) => ({
      reviewCards: [...state.reviewCards, ...created].sort(
        (a, b) => a.nextReviewAt - b.nextReviewAt
      ),
    }));
    void broadcastCrossWindowSync();
    return created.length;
  },

  launchApprenticeFromDocument: async ({
    courseId,
    documentId,
    focusTitle,
    focusExcerpt,
    location,
    studentLevel = 'intermediate',
  }) => {
    const course = get().courses.find((c) => c.id === courseId);
    const doc = get().documents.find((d) => d.id === documentId);
    const subjectTitle =
      focusTitle?.trim() ||
      (doc ? `${course?.name ? `${course.name.split('·')[0].trim()} · ` : ''}${doc.fileName.replace(/\.(pdf|docx|txt|md)$/i, '')}` : course?.name ?? '精读费曼排雷');

    const now = Date.now();
    const id = `sess_${now}_${Math.random().toString(36).slice(2, 6)}`;
    let brain = createEmptyBrain(subjectTitle, '小悟', id, studentLevel);

    const studyNotes = focusExcerpt?.trim()
      ? `[精读聚焦片段 · ${doc?.fileName ?? ''} ${location ?? ''}]\n${focusExcerpt.trim()}`
      : '';
    const materialDigest = buildStudyMaterialDigest(doc ? [doc] : [], studyNotes, 5500);

    let questions: ExamQuestion[] = [];
    set({ isGeneratingQuestions: true, errorBanner: null });
    try {
      const engine = new ApprenticeEngine(buildClient(get().settings));
      const [qRes, fRes] = await Promise.allSettled([
        materialDigest.trim()
          ? engine.generateQuestions(subjectTitle, materialDigest, 2)
          : Promise.resolve([] as ExamQuestion[]),
        studentLevel !== 'beginner'
          ? engine.seedFoundation(brain, studentLevel, materialDigest)
          : Promise.resolve(brain),
      ]);
      if (qRes.status === 'fulfilled') questions = qRes.value;
      if (fRes.status === 'fulfilled') brain = fRes.value;
    } catch {
      // fallback question below
    } finally {
      set({ isGeneratingQuestions: false });
    }

    if (questions.length === 0) {
      questions = [
        {
          id: `reader_q1_${now}`,
          prompt: focusExcerpt
            ? `基于刚精读的「${location || doc?.fileName || subjectTitle}」，如果去掉默认成立条件，你对这段核心机制的理解还适用吗？请说明边界。`
            : `请结合「${subjectTitle}」的核心原理，判断一个常见反直觉边界场景。`,
          referenceAnswer: '需准确运用核心概念，并指出成立的隐含前提与适用边界。',
          keyPoints: ['核心原理表述清晰', '准确说明适用边界'],
          targetMisconception: '只看懂文字推导却忽略边界前提',
          sourceCitation: doc ? `${doc.fileName}${location ? ` · ${location}` : ''}` : null,
        },
      ];
    }

    // Clone reference doc link to this session so Examiner & Coverage Diff work seamlessly
    const session: StudySession = {
      id,
      courseId,
      linkedDocumentId: doc?.id,
      linkedLocation: location,
      title: subjectTitle,
      presetId: null,
      brain,
      questions,
      examHistory: [],
      lastEmotion: 'curious',
      createdAt: now,
      updatedAt: now,
    };

    const linkedDocCopy: ReferenceDocument | null = doc
      ? {
          ...doc,
          id: `doc_link_${now}_${Math.random().toString(36).slice(2, 5)}`,
          sessionId: id,
          courseId,
        }
      : null;

    await Promise.all([
      db.sessions.put(session),
      linkedDocCopy ? db.documents.put(linkedDocCopy) : Promise.resolve(),
    ]);

    set((state) => ({
      sessions: [session, ...state.sessions],
      documents: linkedDocCopy ? [linkedDocCopy, ...state.documents] : state.documents,
      activeSessionId: session.id,
      activeCourseId: courseId,
      activeView: 'apprentice',
      activeTab: 'chat',
      selectedQuestionId: session.questions[0]?.id ?? null,
      draftTeachingText: focusExcerpt
        ? `我刚读完「${location || doc?.fileName}」，我用自己的话给你讲讲这部分核心逻辑：`
        : '',
      highlightedMessageId: null,
      highlightedNodeId: null,
      activeBlamedRuleIds: [],
      activeBlamedConceptIds: [],
    }));
    void broadcastCrossWindowSync();
    return session;
  },

  selectSession: (id) => {
    const session = get().sessions.find((s) => s.id === id);
    if (!session) return;
    const latestExam = session.examHistory[session.examHistory.length - 1];
    set({
      activeSessionId: id,
      activeCourseId: session.courseId ?? get().activeCourseId,
      activeView: 'apprentice',
      selectedQuestionId: session.questions[0]?.id ?? null,
      highlightedMessageId: null,
      highlightedNodeId: null,
      activeBlamedRuleIds:
        latestExam && !latestExam.diagnosis.isCorrect ? latestExam.diagnosis.blamedRuleIds : [],
      activeBlamedConceptIds:
        latestExam && !latestExam.diagnosis.isCorrect ? latestExam.diagnosis.blamedConceptIds : [],
      errorBanner: null,
    });
  },

  createSessionFromPreset: async (presetId, studentLevel = 'intermediate', courseId) => {
    const targetCourseId = courseId ?? get().activeCourseId ?? get().courses[0]?.id;
    const session = createPresetSessionObject(presetId, studentLevel, targetCourseId);
    await db.sessions.put(session);
    set((state) => ({
      sessions: [session, ...state.sessions],
      activeSessionId: session.id,
      activeView: 'apprentice',
      selectedQuestionId: session.questions[0]?.id ?? null,
      activeTab: 'chat',
      highlightedMessageId: null,
      highlightedNodeId: null,
      activeBlamedRuleIds: [],
      activeBlamedConceptIds: [],
      errorBanner: null,
    }));
    void broadcastCrossWindowSync();
    return session;
  },

  createFreeTalkSession: async (params = {}) => {
    const trimmedName = params.apprenticeName?.trim() || '小悟';
    const now = Date.now();
    const id = `sess_ft_${now}_${Math.random().toString(36).slice(2, 6)}`;
    const brain = createEmptyBrain('自由漫谈', trimmedName, id, 'intermediate', 'freetalk');
    const session: StudySession = {
      id,
      courseId: params.courseId ?? get().activeCourseId ?? get().courses[0]?.id,
      title: '自由漫谈',
      mode: 'freetalk',
      presetId: null,
      brain,
      questions: [],
      examHistory: [],
      lastEmotion: 'curious',
      createdAt: now,
      updatedAt: now,
    };

    await db.sessions.put(session);
    set((state) => ({
      sessions: [session, ...state.sessions],
      activeSessionId: session.id,
      activeView: 'apprentice',
      selectedQuestionId: null,
      activeTab: 'chat',
      highlightedMessageId: null,
      highlightedNodeId: null,
      activeBlamedRuleIds: [],
      activeBlamedConceptIds: [],
      errorBanner: null,
    }));
    void broadcastCrossWindowSync();

    if (params.initialMessage && params.initialMessage.trim()) {
      await get().sendTeaching(params.initialMessage.trim());
    }
    return get().sessions.find((s) => s.id === id) ?? session;
  },

  createCustomSession: async ({
    subject,
    apprenticeName,
    studentLevel,
    studyNotes,
    courseId,
    documents: docDrafts = [],
  }) => {
    const trimmedSubject = subject.trim() || '自定义学科课题';
    const trimmedName = apprenticeName.trim() || '小悟';
    const targetCourseId = courseId ?? get().activeCourseId ?? get().courses[0]?.id;
    const now = Date.now();
    const id = `sess_${now}_${Math.random().toString(36).slice(2, 6)}`;

    const attachedDocs: ReferenceDocument[] = docDrafts.map((d) => ({
      ...d,
      sessionId: id,
      courseId: targetCourseId,
    }));
    const materialDigest = buildStudyMaterialDigest(attachedDocs, studyNotes);

    let brain = createEmptyBrain(trimmedSubject, trimmedName, id, studentLevel);
    let questions: ExamQuestion[] = [];
    const needsLlmPrep = Boolean(materialDigest.trim()) || studentLevel !== 'beginner';

    if (needsLlmPrep) {
      set({ isGeneratingQuestions: true, errorBanner: null });
      const engine = new ApprenticeEngine(buildClient(get().settings));
      const errors: string[] = [];

      const [qRes, fRes] = await Promise.allSettled([
        materialDigest.trim()
          ? engine.generateQuestions(trimmedSubject, materialDigest, 3)
          : Promise.resolve([] as ExamQuestion[]),
        studentLevel !== 'beginner'
          ? engine.seedFoundation(brain, studentLevel, materialDigest)
          : Promise.resolve(brain),
      ]);

      if (qRes.status === 'fulfilled') {
        questions = qRes.value;
      } else {
        errors.push(`自动出题失败：${qRes.reason instanceof Error ? qRes.reason.message : String(qRes.reason)}`);
      }

      if (fRes.status === 'fulfilled') {
        brain = fRes.value;
      } else {
        errors.push(`前置知识初始化失败：${fRes.reason instanceof Error ? fRes.reason.message : String(fRes.reason)}`);
      }

      if (errors.length > 0) {
        set({ errorBanner: errors.join('；') });
      }
      set({ isGeneratingQuestions: false });
    }

    if (questions.length === 0) {
      questions = [
        {
          id: `custom_q1_${now}`,
          prompt: `请结合「${trimmedSubject}」的核心原理，判断一个常见反直觉场景并说明成立的边界条件。`,
          referenceAnswer: '需准确运用核心概念，并指出适用前提条件。',
          keyPoints: ['核心原理表述准确', '明确适用边界'],
          targetMisconception: '忽略前提条件机械套用',
        },
      ];
    }

    const session: StudySession = {
      id,
      courseId: targetCourseId,
      title: trimmedSubject,
      presetId: null,
      brain,
      questions,
      examHistory: [],
      lastEmotion: 'curious',
      createdAt: now,
      updatedAt: now,
    };

    await db.sessions.put(session);
    if (attachedDocs.length > 0) {
      await db.documents.bulkPut(attachedDocs);
    }
    set((state) => ({
      sessions: [session, ...state.sessions],
      documents: [...attachedDocs, ...state.documents],
      activeSessionId: session.id,
      activeView: 'apprentice',
      selectedQuestionId: session.questions[0]?.id ?? null,
      activeTab: 'chat',
      highlightedMessageId: null,
      highlightedNodeId: null,
      activeBlamedRuleIds: [],
      activeBlamedConceptIds: [],
    }));
    void broadcastCrossWindowSync();
    if (attachedDocs.length > 0) {
      void get().extractOutlinesForSession(session.id);
    }
    return session;
  },

  attachDocumentsToSession: async (sessionId, drafts) => {
    if (drafts.length === 0) return [];
    const session = get().sessions.find((s) => s.id === sessionId);
    const docs: ReferenceDocument[] = drafts.map((d) => ({
      ...d,
      sessionId,
      courseId: session?.courseId ?? get().activeCourseId ?? undefined,
    }));
    await db.documents.bulkPut(docs);
    set((state) => ({
      documents: [...docs, ...state.documents],
      errorBanner: null,
    }));
    void broadcastCrossWindowSync();
    void get().extractOutlinesForSession(sessionId);
    return docs;
  },

  extractOutlinesForSession: async (sessionId) => {
    const session = get().sessions.find((s) => s.id === sessionId);
    const pendingDocs = get().documents.filter(
      (d) => d.sessionId === sessionId && (!d.outline || d.outline.length === 0)
    );
    if (!session || pendingDocs.length === 0 || get().isExtractingOutline) return;

    set({ isExtractingOutline: true });
    try {
      const engine = new ApprenticeEngine(buildClient(get().settings));
      const results = await Promise.allSettled(
        pendingDocs.map(async (doc) => ({
          doc,
          outline: await engine.extractDocumentOutline(session.title, doc),
        }))
      );

      const updatedDocs: ReferenceDocument[] = [];
      for (const r of results) {
        if (r.status === 'fulfilled' && r.value.outline.length > 0) {
          updatedDocs.push({ ...r.value.doc, outline: r.value.outline });
        }
      }

      if (updatedDocs.length > 0) {
        await db.documents.bulkPut(updatedDocs);
        const updatedMap = new Map(updatedDocs.map((d) => [d.id, d]));
        set((state) => ({
          documents: state.documents.map((d) => updatedMap.get(d.id) ?? d),
        }));
        void broadcastCrossWindowSync();
      }
    } finally {
      set({ isExtractingOutline: false });
    }
  },

  extractOutlinesForCourse: async (courseId) => {
    const course = get().courses.find((c) => c.id === courseId);
    const pendingDocs = get().documents.filter(
      (d) => d.courseId === courseId && (!d.outline || d.outline.length === 0)
    );
    if (!course || pendingDocs.length === 0 || get().isExtractingOutline) return;

    set({ isExtractingOutline: true });
    try {
      const engine = new ApprenticeEngine(buildClient(get().settings));
      const results = await Promise.allSettled(
        pendingDocs.map(async (doc) => ({
          doc,
          outline: await engine.extractDocumentOutline(course.name, doc),
        }))
      );

      const updatedDocs: ReferenceDocument[] = [];
      for (const r of results) {
        if (r.status === 'fulfilled' && r.value.outline.length > 0) {
          updatedDocs.push({ ...r.value.doc, outline: r.value.outline });
        }
      }

      if (updatedDocs.length > 0) {
        await db.documents.bulkPut(updatedDocs);
        const updatedMap = new Map(updatedDocs.map((d) => [d.id, d]));
        set((state) => ({
          documents: state.documents.map((d) => updatedMap.get(d.id) ?? d),
        }));
        void broadcastCrossWindowSync();
      }
    } finally {
      set({ isExtractingOutline: false });
    }
  },

  deleteSession: async (id) => {
    await Promise.all([
      db.sessions.delete(id),
      db.documents.where('sessionId').equals(id).delete(),
    ]);
    const remaining = get().sessions.filter((s) => s.id !== id);
    const remainingDocs = get().documents.filter((d) => d.sessionId !== id);
    if (remaining.length === 0) {
      set({
        sessions: [],
        documents: remainingDocs,
        activeSessionId: null,
        selectedQuestionId: null,
        highlightedMessageId: null,
        highlightedNodeId: null,
        activeBlamedRuleIds: [],
        activeBlamedConceptIds: [],
      });
      void broadcastCrossWindowSync();
      return;
    }
    const nextActive =
      get().activeSessionId === id
        ? remaining[0]
        : remaining.find((s) => s.id === get().activeSessionId) ?? remaining[0];
    set({
      sessions: remaining,
      documents: remainingDocs,
      activeSessionId: nextActive.id,
      selectedQuestionId: nextActive.questions[0]?.id ?? null,
    });
    void broadcastCrossWindowSync();
  },

  resetActiveSession: async () => {
    const activeId = get().activeSessionId;
    if (!activeId) return;
    await get().resetSessionsByIds([activeId]);
  },

  resetSessionsByIds: async (ids) => {
    const idSet = new Set(ids);
    if (idSet.size === 0) return;
    const now = Date.now();
    const updatedSessions: StudySession[] = [];
    const nextSessions = get().sessions.map((s) => {
      if (!idSet.has(s.id)) return s;
      const level = s.brain.studentLevel ?? 'beginner';
      const sessionMode = s.brain.sessionMode ?? s.mode ?? 'structured';
      const resetSubject = sessionMode === 'freetalk' ? '自由漫谈' : s.brain.subject;
      let freshBrain = createEmptyBrain(resetSubject, s.brain.apprenticeName, s.id, level, sessionMode);
      if (s.presetId && level !== 'beginner') {
        const preset = PRESET_SCENARIOS.find((p) => p.id === s.presetId);
        if (preset) {
          freshBrain = applyExtractionPatch(
            freshBrain,
            preset.foundations[level],
            null,
            now,
            'foundation'
          );
        }
      }
      const cleared: StudySession = {
        ...s,
        title: sessionMode === 'freetalk' ? '自由漫谈' : s.title,
        brain: freshBrain,
        questions: sessionMode === 'freetalk' ? [] : s.questions,
        examHistory: [],
        lastEmotion: 'curious',
        updatedAt: now,
      };
      updatedSessions.push(cleared);
      return cleared;
    });

    await db.sessions.bulkPut(updatedSessions);
    const activeWasCleared = Boolean(get().activeSessionId && idSet.has(get().activeSessionId!));

    set((state) => ({
      sessions: nextSessions,
      highlightedMessageId: activeWasCleared ? null : state.highlightedMessageId,
      highlightedNodeId: activeWasCleared ? null : state.highlightedNodeId,
      activeBlamedRuleIds: activeWasCleared ? [] : state.activeBlamedRuleIds,
      activeBlamedConceptIds: activeWasCleared ? [] : state.activeBlamedConceptIds,
      errorBanner: null,
    }));
    void broadcastCrossWindowSync();
  },

  togglePinSession: async (sessionId) => {
    const target = get().sessions.find((s) => s.id === sessionId);
    if (!target) return;
    const updated: StudySession = { ...target, pinned: !target.pinned };
    await db.sessions.put(updated);
    set((state) => ({
      sessions: state.sessions.map((s) => (s.id === sessionId ? updated : s)),
    }));
    void broadcastCrossWindowSync();
  },

  renameSession: async (sessionId, title) => {
    const clean = title.trim();
    if (!clean) return;
    const target = get().sessions.find((s) => s.id === sessionId);
    if (!target) return;
    const updated: StudySession = {
      ...target,
      title: clean,
      brain: { ...target.brain, subject: clean },
      updatedAt: Date.now(),
    };
    await db.sessions.put(updated);
    set((state) => ({
      sessions: state.sessions.map((s) => (s.id === sessionId ? updated : s)),
    }));
    void broadcastCrossWindowSync();
  },

  setSessionCourse: async (sessionId, courseId) => {
    const target = get().sessions.find((s) => s.id === sessionId);
    if (!target) return;
    const updated: StudySession = {
      ...target,
      courseId,
      updatedAt: Date.now(),
    };
    await db.sessions.put(updated);
    set((state) => ({
      sessions: state.sessions.map((s) => (s.id === sessionId ? updated : s)),
    }));
    void broadcastCrossWindowSync();
  },

  updateBrainConcept: async (sessionId, conceptId, patch) => {
    const target = get().sessions.find((s) => s.id === sessionId);
    if (!target) return;
    const nextBrain = updateConceptInBrain(target.brain, conceptId, patch);
    if (nextBrain === target.brain) return;
    const updated: StudySession = {
      ...target,
      brain: nextBrain,
      updatedAt: Date.now(),
    };
    await db.sessions.put(updated);
    set((state) => ({
      sessions: state.sessions.map((s) => (s.id === sessionId ? updated : s)),
      activeBlamedConceptIds:
        patch.status && patch.status !== 'flawed'
          ? state.activeBlamedConceptIds.filter((id) => id !== conceptId)
          : state.activeBlamedConceptIds,
    }));
    void broadcastCrossWindowSync();
  },

  deleteBrainConcept: async (sessionId, conceptId) => {
    const target = get().sessions.find((s) => s.id === sessionId);
    if (!target) return;
    const nextBrain = deleteConceptFromBrain(target.brain, conceptId);
    if (nextBrain === target.brain) return;
    const updated: StudySession = {
      ...target,
      brain: nextBrain,
      updatedAt: Date.now(),
    };
    await db.sessions.put(updated);
    set((state) => ({
      sessions: state.sessions.map((s) => (s.id === sessionId ? updated : s)),
      activeBlamedConceptIds: state.activeBlamedConceptIds.filter((id) => id !== conceptId),
      highlightedNodeId: state.highlightedNodeId === conceptId ? null : state.highlightedNodeId,
    }));
    void broadcastCrossWindowSync();
  },

  updateBrainRule: async (sessionId, ruleId, patch) => {
    const target = get().sessions.find((s) => s.id === sessionId);
    if (!target) return;
    const nextBrain = updateRuleInBrain(target.brain, ruleId, patch);
    if (nextBrain === target.brain) return;
    const updated: StudySession = {
      ...target,
      brain: nextBrain,
      updatedAt: Date.now(),
    };
    await db.sessions.put(updated);
    set((state) => ({
      sessions: state.sessions.map((s) => (s.id === sessionId ? updated : s)),
    }));
    void broadcastCrossWindowSync();
  },

  deleteBrainRule: async (sessionId, ruleId) => {
    const target = get().sessions.find((s) => s.id === sessionId);
    if (!target) return;
    const nextBrain = deleteRuleFromBrain(target.brain, ruleId);
    if (nextBrain === target.brain) return;
    const updated: StudySession = {
      ...target,
      brain: nextBrain,
      updatedAt: Date.now(),
    };
    await db.sessions.put(updated);
    set((state) => ({
      sessions: state.sessions.map((s) => (s.id === sessionId ? updated : s)),
      activeBlamedRuleIds: state.activeBlamedRuleIds.filter((id) => id !== ruleId),
      highlightedNodeId: state.highlightedNodeId === ruleId ? null : state.highlightedNodeId,
    }));
    void broadcastCrossWindowSync();
  },

  sendTeaching: async (rawText, images = []) => {
    const text = rawText.trim();
    const validImages = images.length > 0 ? images : undefined;
    const active = get().sessions.find((s) => s.id === get().activeSessionId);
    if ((!text && !validImages) || !active || get().isTeaching) return;

    const effectiveText =
      text || (get().settings.language === 'en' ? '(Attached image)' : '（附带讲解图片）');
    const originalBrain = active.brain;
    const optimisticStep = appendMessage(originalBrain, 'student', effectiveText, Date.now(), undefined, {
      images: validImages,
    });
    const optimisticSession: StudySession = {
      ...active,
      brain: optimisticStep.brain,
      updatedAt: Date.now(),
    };

    set((state) => ({
      isTeaching: true,
      streamingTeachingReply: '',
      errorBanner: null,
      draftTeachingText: '',
      highlightedMessageId: null,
      sessions: state.sessions.map((s) => (s.id === active.id ? optimisticSession : s)),
    }));

    const controller = new AbortController();
    teachAbortController = controller;
    try {
      const engine = new ApprenticeEngine(buildClient(get().settings));
      const res = await engine.teach(originalBrain, effectiveText, {
        signal: controller.signal,
        images: validImages,
        onReplyStream: (partial) => {
          if (!controller.signal.aborted) {
            set({ streamingTeachingReply: partial });
          }
        },
      });
      const nextTitle =
        res.brain.sessionMode === 'freetalk' &&
        res.brain.subject &&
        res.brain.subject !== '自由漫谈'
          ? res.brain.subject
          : active.title;
      const updated: StudySession = {
        ...active,
        title: nextTitle,
        brain: res.brain,
        lastEmotion: res.apprenticeReply.emotion,
        updatedAt: Date.now(),
      };
      await db.sessions.put(updated);

      const survivingRuleIds = new Set(updated.brain.rules.map((r) => r.id));
      const stillFlawedConceptIds = new Set(
        updated.brain.concepts.filter((c) => c.status === 'flawed').map((c) => c.id)
      );
      set((state) => ({
        sessions: [updated, ...state.sessions.filter((s) => s.id !== updated.id)],
        streamingTeachingReply: '',
        activeBlamedRuleIds: state.activeBlamedRuleIds.filter((id) => survivingRuleIds.has(id)),
        activeBlamedConceptIds: state.activeBlamedConceptIds.filter((id) =>
          stillFlawedConceptIds.has(id)
        ),
        highlightedMessageId: null,
      }));
      void broadcastCrossWindowSync();
    } catch (err) {
      if (isAbortError(err, controller.signal)) {
        set((state) => ({
          sessions: state.sessions.map((s) => (s.id === active.id ? active : s)),
          draftTeachingText: text,
        }));
      } else {
        set((state) => ({
          sessions: state.sessions.map((s) => (s.id === active.id ? active : s)),
          draftTeachingText: text,
          errorBanner: `授课请求失败：${err instanceof Error ? err.message : String(err)}`,
        }));
      }
    } finally {
      if (teachAbortController === controller) {
        teachAbortController = null;
      }
      set({ isTeaching: false, streamingTeachingReply: '' });
    }
  },

  stopTeaching: () => {
    teachAbortController?.abort();
  },

  runExam: async (question) => {
    const active = get().sessions.find((s) => s.id === get().activeSessionId);
    if (!active || get().isExamining) return null;

    set({ isExamining: true, errorBanner: null });
    try {
      const engine = new ApprenticeEngine(buildClient(get().settings));
      // Pull BOTH session-attached docs AND parent course docs for Examiner citation grounding!
      const sessionDocs = get().documents.filter(
        (d) =>
          d.sessionId === active.id ||
          (active.courseId && d.courseId === active.courseId && d.sessionId === '')
      );
      const referenceExcerpts =
        sessionDocs.length > 0
          ? retrieveRelevantExcerpts(
              sessionDocs,
              `${question.prompt} ${question.referenceAnswer} ${question.keyPoints.join(' ')}`,
              3
            )
          : [];
      const res = await engine.takeExam(active.brain, question, { referenceExcerpts });
      const record: ExamRecord = {
        id: `exam_${Date.now()}`,
        question,
        answer: res.answer,
        groundedness: res.groundedness,
        retriesUsed: res.retriesUsed,
        diagnosis: res.diagnosis,
        tracedOrigins: res.tracedOrigins,
        timestamp: Date.now(),
      };

      const updated: StudySession = {
        ...active,
        brain: res.brain,
        examHistory: [...active.examHistory, record],
        lastEmotion: res.diagnosis.isCorrect ? 'aha' : res.answer.emotion,
        updatedAt: Date.now(),
      };
      await db.sessions.put(updated);

      // Automatically feed uncovered misconceptions into SM-2 Review Queue!
      let autoReviewCard: ReviewCard | null = null;
      if (!res.diagnosis.isCorrect && active.courseId) {
        const duplicateExists = get().reviewCards.some(
          (rc) => rc.sourceType === 'brain_flaw' && rc.frontPrompt === question.prompt
        );
        if (!duplicateExists) {
          autoReviewCard = createReviewCard({
            courseId: active.courseId,
            sourceType: 'brain_flaw',
            sourceId: record.id,
            frontPrompt: question.prompt,
            backReference: `${res.diagnosis.misconceptionSummary ? `错因：${res.diagnosis.misconceptionSummary}\n` : ''}纠偏提示：${res.diagnosis.suggestedTeachingHint}`,
            sourceLocation: res.diagnosis.documentReference || active.title,
            dueNow: true,
          });
          await db.reviewCards.put(autoReviewCard);
        }
      }

      set((state) => ({
        sessions: [updated, ...state.sessions.filter((s) => s.id !== updated.id)],
        reviewCards: autoReviewCard ? [autoReviewCard, ...state.reviewCards] : state.reviewCards,
        activeBlamedRuleIds: res.diagnosis.isCorrect ? [] : res.diagnosis.blamedRuleIds,
        activeBlamedConceptIds: res.diagnosis.isCorrect ? [] : res.diagnosis.blamedConceptIds,
      }));
      void broadcastCrossWindowSync();
      return record;
    } catch (err) {
      set({
        errorBanner: `考试判卷失败：${err instanceof Error ? err.message : String(err)}`,
      });
      return null;
    } finally {
      set({ isExamining: false });
    }
  },

  generateExamQuestionFromBrain: async () => {
    const active = get().sessions.find((s) => s.id === get().activeSessionId);
    if (!active || get().isGeneratingQuestions || get().isExamining) return null;
    if (active.brain.concepts.length === 0 && active.brain.rules.length === 0) {
      set({ errorBanner: '请先在对话里聊几句，再按当前内容现出考题。' });
      return null;
    }

    set({ isGeneratingQuestions: true, errorBanner: null });
    try {
      const engine = new ApprenticeEngine(buildClient(get().settings));
      const sessionDocs = get().documents.filter(
        (d) =>
          d.sessionId === active.id ||
          (active.courseId && d.courseId === active.courseId && d.sessionId === '')
      );
      const brainQuery = [
        active.brain.subject,
        ...active.brain.concepts.map((c) => `${c.label} ${c.understanding}`),
        ...active.brain.rules.map((r) => r.statement),
      ].join(' ');
      const referenceExcerpts =
        sessionDocs.length > 0 ? retrieveRelevantExcerpts(sessionDocs, brainQuery, 3) : [];
      const generated = await engine.generateQuestionsFromBrain(
        active.brain,
        1,
        referenceExcerpts
      );
      const nextQuestion = generated[0];
      if (!nextQuestion) return null;

      const updated: StudySession = {
        ...active,
        questions: [...active.questions, nextQuestion],
        updatedAt: Date.now(),
      };
      await db.sessions.put(updated);
      set((state) => ({
        sessions: state.sessions.map((s) => (s.id === updated.id ? updated : s)),
        selectedQuestionId: nextQuestion.id,
      }));
      void broadcastCrossWindowSync();
      return nextQuestion;
    } catch (err) {
      set({
        errorBanner: `现出考题失败：${err instanceof Error ? err.message : String(err)}`,
      });
      return null;
    } finally {
      set({ isGeneratingQuestions: false });
    }
  },

  addCustomQuestion: async (question) => {
    const active = get().sessions.find((s) => s.id === get().activeSessionId);
    if (!active) return;
    const updated: StudySession = {
      ...active,
      questions: [...active.questions, question],
      updatedAt: Date.now(),
    };
    await db.sessions.put(updated);
    set((state) => ({
      sessions: state.sessions.map((s) => (s.id === updated.id ? updated : s)),
      selectedQuestionId: question.id,
    }));
    void broadcastCrossWindowSync();
  },

  updateExamQuestion: async (questionId, patch) => {
    const active = get().sessions.find((s) => s.id === get().activeSessionId);
    if (!active) return;
    const nextPrompt = patch.prompt.trim();
    const nextRef = patch.referenceAnswer.trim();
    if (!nextPrompt) return;
    const updated: StudySession = {
      ...active,
      questions: active.questions.map((q) =>
        q.id === questionId
          ? {
              ...q,
              prompt: nextPrompt,
              referenceAnswer: nextRef || q.referenceAnswer,
            }
          : q
      ),
      updatedAt: Date.now(),
    };
    await db.sessions.put(updated);
    set((state) => ({
      sessions: state.sessions.map((s) => (s.id === updated.id ? updated : s)),
    }));
    void broadcastCrossWindowSync();
  },

  deleteExamQuestion: async (questionId) => {
    const active = get().sessions.find((s) => s.id === get().activeSessionId);
    if (!active) return;
    const remaining = active.questions.filter((q) => q.id !== questionId);
    const updated: StudySession = {
      ...active,
      questions: remaining,
      updatedAt: Date.now(),
    };
    await db.sessions.put(updated);
    set((state) => ({
      sessions: state.sessions.map((s) => (s.id === updated.id ? updated : s)),
      selectedQuestionId:
        state.selectedQuestionId === questionId
          ? remaining[0]?.id ?? null
          : state.selectedQuestionId,
    }));
    void broadcastCrossWindowSync();
  },

  runAllUnpassedExams: async () => {
    const active = get().sessions.find((s) => s.id === get().activeSessionId);
    if (!active || get().isExamining) return;
    const unpassed = active.questions.filter(
      (q) => !active.examHistory.some((r) => r.question.id === q.id && r.diagnosis.isCorrect)
    );
    for (const q of unpassed) {
      set({ selectedQuestionId: q.id });
      await get().runExam(q);
      if (get().errorBanner) break;
    }
  },

  selectQuestion: (questionId) => set({ selectedQuestionId: questionId }),

  focusMessage: (messageId) =>
    set({
      activeView: 'apprentice',
      activeTab: 'chat',
      highlightedMessageId: messageId,
    }),

  clearHighlightedMessage: () => set({ highlightedMessageId: null }),

  focusGraphNode: (nodeId) => set({ highlightedNodeId: nodeId }),

  updateSettings: async (patch) => {
    const next: AppSettings = { ...get().settings, ...patch, id: 'default' };
    try {
      window.localStorage.setItem('gf_theme', next.theme ?? 'light');
    } catch {
      // ignore storage errors
    }
    await db.settings.put(next);
    set({ settings: next, errorBanner: null });
    void broadcastCrossWindowSync();
  },

  switchApiProfile: async (profileId) => {
    const current = get().settings;
    const profile = current.apiProfiles?.find((p) => p.id === profileId);
    if (!profile) return;
    const next: AppSettings = {
      ...current,
      id: 'default',
      mode: 'live',
      activeApiProfileId: profile.id,
      baseUrl: profile.baseUrl,
      apiKey: profile.apiKey,
      model: profile.model,
      visionModel: profile.visionModel ?? '',
      searchApiKey: profile.searchApiKey ?? '',
    };
    await db.settings.put(next);
    set({ settings: next, errorBanner: null });
    void broadcastCrossWindowSync();
  },

  testConnection: async ({ baseUrl, apiKey, model }) => {
    try {
      const client = new OpenAICompatibleClient({
        baseUrl,
        apiKey,
        model,
        temperature: 0,
        fetchImpl: getPlatformFetch(),
      });
      const pingSchema = z.object({
        ok: z.preprocess(
          (v) =>
            typeof v === 'boolean'
              ? v
              : typeof v === 'string'
                ? v.trim().toLowerCase() === 'true'
                : true,
          z.boolean()
        ),
      });
      await client.completeJson(
        [
          { role: 'system', content: '请只返回一个合法 JSON 对象：{"ok": true}，不要输出任何其他内容。' },
          { role: 'user', content: 'ping' },
        ],
        pingSchema,
        { maxRetries: 1 }
      );
      const isEn = get().settings.language === 'en';
      return {
        ok: true,
        message: isEn
          ? `Connected! Model "${model}" returned valid structured JSON.`
          : `连接成功！模型 ${model} 可正常输出结构化 JSON。`,
      };
    } catch (err) {
      return {
        ok: false,
        message: err instanceof Error ? err.message : String(err),
      };
    }
  },

  exportActiveSessionJson: () => {
    const active = get().sessions.find((s) => s.id === get().activeSessionId);
    if (!active) return null;
    return JSON.stringify(
      {
        format: 'electronic-apprentice-session-v1',
        exportedAt: new Date().toISOString(),
        session: active,
      },
      null,
      2
    );
  },

  importSessionJson: async (rawJson) => {
    const parsed = JSON.parse(rawJson) as { session?: StudySession; brain?: unknown };
    const candidate = parsed.session ?? (parsed as unknown as StudySession);
    const validBrain = ApprenticeBrainSchema.parse(candidate.brain);
    const hasGraph = validBrain.concepts.length > 0 || validBrain.rules.length > 0;
    const masteryScore =
      validBrain.masteryScore === 0 && hasGraph
        ? computeGraphMasteryScore(validBrain)
        : validBrain.masteryScore;
    const now = Date.now();
    const id = `sess_imp_${now}`;
    const imported: StudySession = {
      id,
      courseId: candidate.courseId ?? get().activeCourseId ?? get().courses[0]?.id,
      title: candidate.title || validBrain.subject,
      presetId: candidate.presetId ?? null,
      brain: { ...validBrain, id, masteryScore },
      questions: Array.isArray(candidate.questions) ? candidate.questions : [],
      examHistory: Array.isArray(candidate.examHistory) ? candidate.examHistory : [],
      lastEmotion: candidate.lastEmotion ?? 'curious',
      createdAt: now,
      updatedAt: now,
    };
    await db.sessions.put(imported);
    set((state) => ({
      sessions: [imported, ...state.sessions],
      activeSessionId: imported.id,
      activeView: 'apprentice',
      selectedQuestionId: imported.questions[0]?.id ?? null,
      activeTab: 'chat',
      errorBanner: null,
    }));
    void broadcastCrossWindowSync();
    return imported;
  },

  getStorageBreakdown: async () => {
    const state = get();
    let pdfBytes = 0;
    try {
      const blobs = await db.documentBlobs.toArray();
      for (const rec of blobs) {
        pdfBytes += rec.size || rec.blob?.size || 0;
      }
    } catch {
      // ignore blob read errors
    }

    let imageBytes = 0;
    for (const cap of state.captures) {
      if (cap.mediaDataUrl) imageBytes += cap.mediaDataUrl.length;
    }
    for (const sess of state.sessions) {
      for (const msg of sess.brain.messages) {
        if (!msg.images) continue;
        for (const img of msg.images) {
          imageBytes += img.dataUrl?.length ?? 0;
        }
      }
    }

    const strippedPayload = {
      courses: state.courses,
      documents: state.documents,
      annotations: state.annotations,
      connections: state.connections,
      captures: state.captures.map((c) => (c.mediaDataUrl ? { ...c, mediaDataUrl: undefined } : c)),
      sessions: state.sessions.map((s) => ({
        ...s,
        brain: {
          ...s.brain,
          messages: s.brain.messages.map((m) => (m.images ? { ...m, images: undefined } : m)),
        },
      })),
      reviewCards: state.reviewCards,
      artifacts: state.artifacts,
      homeConversations: state.homeConversations,
    };
    const encoder = typeof TextEncoder !== 'undefined' ? new TextEncoder() : null;
    const jsonStr = JSON.stringify(strippedPayload);
    const dataBytes = encoder ? encoder.encode(jsonStr).byteLength : jsonStr.length;

    return {
      totalBytes: pdfBytes + imageBytes + dataBytes,
      pdfBytes,
      imageBytes,
      dataBytes,
      counts: {
        courses: state.courses.length,
        documents: state.documents.length,
        captures: state.captures.length,
        sessions: state.sessions.length,
        conversations: state.homeConversations.length,
        reviewCards: state.reviewCards.length,
      },
    };
  },

  exportFullWorkspaceJson: () => {
    const workspace = get().buildWorkspaceSnapshot({ includeLargeMedia: true });
    return JSON.stringify(
      {
        format: 'ge-fera-workspace-backup-v1',
        exportedAt: new Date().toISOString(),
        workspace,
      },
      null,
      2
    );
  },

  importFullWorkspaceJson: async (rawJson) => {
    const parsed = JSON.parse(rawJson) as Record<string, unknown> | null;
    if (!parsed || typeof parsed !== 'object') {
      throw new Error('Invalid backup JSON');
    }
    const candidate =
      parsed.workspace && typeof parsed.workspace === 'object'
        ? (parsed.workspace as Partial<WorkspaceSyncPayload>)
        : (parsed as Partial<WorkspaceSyncPayload>);
    const normalized: WorkspaceSyncPayload = {
      requestReply: false,
      courses: Array.isArray(candidate.courses) ? candidate.courses : [],
      documents: Array.isArray(candidate.documents) ? candidate.documents : [],
      annotations: Array.isArray(candidate.annotations) ? candidate.annotations : [],
      connections: Array.isArray(candidate.connections) ? candidate.connections : [],
      captures: Array.isArray(candidate.captures) ? candidate.captures : [],
      sessions: Array.isArray(candidate.sessions) ? candidate.sessions : [],
      reviewCards: Array.isArray(candidate.reviewCards) ? candidate.reviewCards : [],
      artifacts: Array.isArray(candidate.artifacts) ? candidate.artifacts : [],
      homeConversations: Array.isArray(candidate.homeConversations)
        ? candidate.homeConversations
        : [],
    };
    const envelope: SyncEnvelope = {
      id: `backup_${Date.now()}`,
      kind: 'workspace_sync',
      sourceDevice: 'Backup',
      createdAt: Date.now(),
      workspace: normalized,
    };
    return await get().receiveSyncEnvelope(envelope);
  },
}));
