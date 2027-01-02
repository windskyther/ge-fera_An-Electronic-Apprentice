import Dexie, { type EntityTable } from 'dexie';
import type {
  ApprenticeBrain,
  ApprenticeEmotion,
  ApprenticeExamAnswer,
  Course,
  ExamDiagnosis,
  ExamQuestion,
  GroundednessReport,
  HomeChatMessage,
  ReferenceDocument,
  ReviewCard,
  SessionMode,
  StudyAnnotation,
  StudyArtifact,
  StudyCapture,
  StudyConnection,
  TracedOrigin,
} from '@core/index.js';

export interface ExamRecord {
  id: string;
  question: ExamQuestion;
  answer: ApprenticeExamAnswer;
  groundedness: GroundednessReport;
  retriesUsed: number;
  diagnosis: ExamDiagnosis;
  tracedOrigins: TracedOrigin;
  timestamp: number;
}

export interface StudySession {
  id: string;
  courseId?: string;
  linkedDocumentId?: string;
  linkedCaptureId?: string;
  linkedLocation?: string;
  title: string;
  pinned?: boolean;
  mode?: SessionMode;
  presetId: string | null;
  brain: ApprenticeBrain;
  questions: ExamQuestion[];
  examHistory: ExamRecord[];
  lastEmotion: ApprenticeEmotion;
  createdAt: number;
  updatedAt: number;
}

export interface DocumentBlobRecord {
  documentId: string;
  blob: Blob;
  mimeType: string;
  size: number;
}

export interface HomeConversation {
  id: string;
  title: string;
  messages: HomeChatMessage[];
  pinned?: boolean;
  createdAt: number;
  updatedAt: number;
}

export type AppLanguage = 'zh' | 'en';
export type AppTheme = 'light' | 'dark' | 'system';
export type DesktopZoomMode = 'auto' | 'manual';

export interface ApiProfile {
  id: string;
  name: string;
  baseUrl: string;
  apiKey: string;
  model: string;
  visionModel?: string;
  searchApiKey?: string;
}

export interface AppSettings {
  id: 'default';
  language: AppLanguage;
  theme?: AppTheme;
  desktopZoomMode?: DesktopZoomMode;
  desktopZoom?: number;
  mode: 'demo' | 'live';
  baseUrl: string;
  apiKey: string;
  model: string;
  visionModel?: string;
  searchApiKey?: string;
  apiProfiles?: ApiProfile[];
  activeApiProfileId?: string;
  ttsVoiceURI?: string;
  ttsRate?: number;
  privacyRedact?: boolean;
  temperature: number;
}

export const DEFAULT_SETTINGS: AppSettings = {
  id: 'default',
  language: 'zh',
  theme: 'light',
  desktopZoomMode: 'auto',
  desktopZoom: 1,
  mode: 'demo',
  baseUrl: 'https://api.deepseek.com/v1',
  apiKey: '',
  model: 'deepseek-chat',
  visionModel: '',
  searchApiKey: '',
  ttsVoiceURI: '',
  ttsRate: 1.05,
  privacyRedact: true,
  temperature: 0.2,
};

class ApprenticeDatabase extends Dexie {
  sessions!: EntityTable<StudySession, 'id'>;
  settings!: EntityTable<AppSettings, 'id'>;
  documents!: EntityTable<ReferenceDocument, 'id'>;
  documentBlobs!: EntityTable<DocumentBlobRecord, 'documentId'>;
  courses!: EntityTable<Course, 'id'>;
  annotations!: EntityTable<StudyAnnotation, 'id'>;
  captures!: EntityTable<StudyCapture, 'id'>;
  reviewCards!: EntityTable<ReviewCard, 'id'>;
  artifacts!: EntityTable<StudyArtifact, 'id'>;
  homeMessages!: EntityTable<HomeChatMessage, 'id'>;
  homeConversations!: EntityTable<HomeConversation, 'id'>;
  connections!: EntityTable<StudyConnection, 'id'>;

  constructor() {
    super('ElectronicApprenticeDB');
    this.version(1).stores({
      sessions: 'id, updatedAt, presetId',
      settings: 'id',
    });
    this.version(2).stores({
      sessions: 'id, updatedAt, presetId',
      settings: 'id',
      documents: 'id, sessionId, createdAt',
    });
    this.version(3).stores({
      sessions: 'id, updatedAt, presetId, courseId',
      settings: 'id',
      documents: 'id, sessionId, courseId, createdAt',
      documentBlobs: 'documentId',
      courses: 'id, updatedAt, category',
      annotations: 'id, courseId, documentId, isTerm, createdAt',
      captures: 'id, courseId, kind, createdAt',
      reviewCards: 'id, courseId, nextReviewAt, sourceType',
      artifacts: 'id, courseId, kind, updatedAt',
    });
    this.version(4).stores({
      sessions: 'id, updatedAt, presetId, courseId',
      settings: 'id',
      documents: 'id, sessionId, courseId, createdAt',
      documentBlobs: 'documentId',
      courses: 'id, updatedAt, category',
      annotations: 'id, courseId, documentId, isTerm, createdAt',
      captures: 'id, courseId, kind, createdAt',
      reviewCards: 'id, courseId, nextReviewAt, sourceType',
      artifacts: 'id, courseId, kind, updatedAt',
      homeMessages: 'id, timestamp',
    });
    this.version(5).stores({
      sessions: 'id, updatedAt, presetId, courseId',
      settings: 'id',
      documents: 'id, sessionId, courseId, createdAt',
      documentBlobs: 'documentId',
      courses: 'id, updatedAt, category',
      annotations: 'id, courseId, documentId, isTerm, createdAt',
      captures: 'id, courseId, kind, createdAt',
      reviewCards: 'id, courseId, nextReviewAt, sourceType',
      artifacts: 'id, courseId, kind, updatedAt',
      homeMessages: 'id, timestamp',
      homeConversations: 'id, updatedAt',
    });
    this.version(6).stores({
      sessions: 'id, updatedAt, presetId, courseId',
      settings: 'id',
      documents: 'id, sessionId, courseId, createdAt',
      documentBlobs: 'documentId',
      courses: 'id, updatedAt, category',
      annotations: 'id, courseId, documentId, isTerm, createdAt',
      captures: 'id, courseId, kind, createdAt',
      reviewCards: 'id, courseId, nextReviewAt, sourceType',
      artifacts: 'id, courseId, kind, updatedAt',
      homeMessages: 'id, timestamp',
      homeConversations: 'id, updatedAt',
      connections: 'id, sourceDocumentId, createdAt',
    });
  }
}

export const db = new ApprenticeDatabase();
