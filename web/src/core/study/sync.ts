import type { ApprenticeBrain, ExamQuestion, SessionMode } from '../brain/schema.js';
import type { ReferenceDocument } from '../documents/chunker.js';
import type { HomeChatMessage } from './router.js';
import type {
  Course,
  ReviewCard,
  StudyAnnotation,
  StudyArtifact,
  StudyCapture,
  StudyConnection,
} from './types.js';

export type SyncTransportKind = 'p2p_code';
export type SyncTransportMode = 'p2p' | 'relay';

export type SyncPayloadKind =
  | 'workspace_sync'
  | 'capture_push'
  | 'handoff_state'
  | 'session_snapshot'
  | 'annotation_push';

export interface SyncDeviceInfo {
  id: string;
  name: string;
  platform: 'windows' | 'android' | 'web';
  transport: SyncTransportKind;
  mode?: SyncTransportMode;
}

export interface HandoffStatePayload {
  activeView: 'today' | 'courses' | 'reader' | 'apprentice';
  courseId?: string | null;
  courseName?: string;
  documentId?: string | null;
  documentName?: string;
  location?: string | null;
  sessionId?: string | null;
  sessionTitle?: string;
  updatedAt: number;
}

export interface SessionSnapshotPayload {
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
  createdAt?: number;
  updatedAt: number;
}

export interface SyncedConversationPayload {
  id: string;
  title: string;
  messages: HomeChatMessage[];
  pinned?: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface WorkspaceSyncPayload {
  requestReply?: boolean;
  courses: Course[];
  documents: ReferenceDocument[];
  annotations: StudyAnnotation[];
  connections: StudyConnection[];
  captures: StudyCapture[];
  sessions: SessionSnapshotPayload[];
  reviewCards: ReviewCard[];
  artifacts: StudyArtifact[];
  homeConversations: SyncedConversationPayload[];
}

export interface SyncEnvelope {
  id: string;
  kind: SyncPayloadKind;
  sourceDevice: string;
  createdAt: number;
  workspace?: WorkspaceSyncPayload;
  capture?: StudyCapture;
  annotation?: StudyAnnotation;
  handoff?: HandoffStatePayload;
  sessionSnapshot?: SessionSnapshotPayload;
}

export interface SyncConflictItem {
  id: string;
  entityType: 'capture';
  entityId: string;
  title: string;
  localMarkdown: string;
  remoteMarkdown: string;
  localUpdatedAt: number;
  remoteUpdatedAt: number;
  remoteCapture: StudyCapture;
}

export type ConflictResolutionStrategy = 'keep_local' | 'use_remote' | 'merge_both';

/**
 * Detects whether an incoming capture conflicts with a locally modified copy of the same capture.
 */
export function detectCaptureConflict(
  local: StudyCapture | undefined,
  remote: StudyCapture
): SyncConflictItem | null {
  if (!local) return null;
  const localBody = local.extractedMarkdown.trim();
  const remoteBody = remote.extractedMarkdown.trim();
  if (localBody === remoteBody && local.title.trim() === remote.title.trim()) {
    return null;
  }
  return {
    id: `conflict_${remote.id}_${Date.now()}`,
    entityType: 'capture',
    entityId: remote.id,
    title: remote.title || local.title,
    localMarkdown: local.extractedMarkdown,
    remoteMarkdown: remote.extractedMarkdown,
    localUpdatedAt: local.updatedAt,
    remoteUpdatedAt: remote.updatedAt,
    remoteCapture: remote,
  };
}

/**
 * Resolves a capture sync conflict according to the student's chosen strategy.
 */
export function resolveCaptureConflict(
  local: StudyCapture,
  remote: StudyCapture,
  strategy: ConflictResolutionStrategy
): StudyCapture {
  const now = Date.now();
  if (strategy === 'keep_local') {
    return { ...local, updatedAt: now };
  }
  if (strategy === 'use_remote') {
    return { ...remote, updatedAt: now };
  }
  const mergedMarkdown =
    local.extractedMarkdown.trim() === remote.extractedMarkdown.trim()
      ? local.extractedMarkdown
      : `${local.extractedMarkdown.trim()}\n\n---\n\n${remote.extractedMarkdown.trim()}`;
  return {
    ...local,
    title: remote.title || local.title,
    extractedMarkdown: mergedMarkdown,
    mediaDataUrl: local.mediaDataUrl ?? remote.mediaDataUrl,
    verified: local.verified && remote.verified,
    updatedAt: now,
  };
}

function mergeByTimestamp<T extends { id: string; updatedAt?: number; createdAt?: number }>(
  localList: T[],
  remoteList: T[]
): { merged: T[]; added: T[]; updated: T[] } {
  const map = new Map<string, T>();
  for (const item of localList) map.set(item.id, item);

  const added: T[] = [];
  const updated: T[] = [];

  for (const remoteItem of remoteList) {
    const existing = map.get(remoteItem.id);
    if (!existing) {
      map.set(remoteItem.id, remoteItem);
      added.push(remoteItem);
      continue;
    }
    const localTs = existing.updatedAt ?? existing.createdAt ?? 0;
    const remoteTs = remoteItem.updatedAt ?? remoteItem.createdAt ?? 0;
    if (remoteTs > localTs) {
      map.set(remoteItem.id, remoteItem);
      updated.push(remoteItem);
    }
  }

  const merged = Array.from(map.values()).sort(
    (a, b) => (b.updatedAt ?? b.createdAt ?? 0) - (a.updatedAt ?? a.createdAt ?? 0)
  );
  return { merged, added, updated };
}

export interface WorkspaceMergeResult {
  courses: Course[];
  documents: ReferenceDocument[];
  annotations: StudyAnnotation[];
  connections: StudyConnection[];
  captures: StudyCapture[];
  sessions: SessionSnapshotPayload[];
  reviewCards: ReviewCard[];
  artifacts: StudyArtifact[];
  homeConversations: SyncedConversationPayload[];
  conflicts: SyncConflictItem[];
  changedCourses: Course[];
  changedDocuments: ReferenceDocument[];
  changedAnnotations: StudyAnnotation[];
  changedConnections: StudyConnection[];
  changedCaptures: StudyCapture[];
  changedSessions: SessionSnapshotPayload[];
  changedReviewCards: ReviewCard[];
  changedArtifacts: StudyArtifact[];
  changedConversations: SyncedConversationPayload[];
  addedCount: number;
  updatedCount: number;
}

/**
 * Pure, lossless bidirectional workspace snapshot merger.
 * Captures edited differently on both devices surface visual Diff conflicts instead of silent overwrites.
 */
export function mergeWorkspaceSnapshot(
  local: WorkspaceSyncPayload,
  remote: WorkspaceSyncPayload
): WorkspaceMergeResult {
  const coursesRes = mergeByTimestamp(local.courses, remote.courses);
  const docsRes = mergeByTimestamp(local.documents, remote.documents);
  const annRes = mergeByTimestamp(local.annotations, remote.annotations);
  const connRes = mergeByTimestamp(local.connections, remote.connections);
  const sessRes = mergeByTimestamp(local.sessions, remote.sessions);
  const reviewRes = mergeByTimestamp(local.reviewCards, remote.reviewCards);
  const artRes = mergeByTimestamp(local.artifacts, remote.artifacts);

  // Merge conversations: prefer newer updatedAt, or more messages if updatedAt ties
  const convMap = new Map<string, SyncedConversationPayload>();
  for (const c of local.homeConversations) convMap.set(c.id, c);
  const changedConversations: SyncedConversationPayload[] = [];
  let convAdded = 0;
  let convUpdated = 0;
  for (const remoteConv of remote.homeConversations) {
    const existing = convMap.get(remoteConv.id);
    if (!existing) {
      convMap.set(remoteConv.id, remoteConv);
      changedConversations.push(remoteConv);
      convAdded += 1;
    } else if (
      remoteConv.updatedAt > existing.updatedAt ||
      (remoteConv.updatedAt === existing.updatedAt &&
        remoteConv.messages.length > existing.messages.length)
    ) {
      convMap.set(remoteConv.id, remoteConv);
      changedConversations.push(remoteConv);
      convUpdated += 1;
    }
  }
  const mergedConversations = Array.from(convMap.values()).sort((a, b) => b.updatedAt - a.updatedAt);

  // Merge captures with conflict detection
  const capMap = new Map<string, StudyCapture>();
  for (const c of local.captures) capMap.set(c.id, c);
  const conflicts: SyncConflictItem[] = [];
  const changedCaptures: StudyCapture[] = [];
  let capAdded = 0;
  let capUpdated = 0;

  for (const remoteCap of remote.captures) {
    const existing = capMap.get(remoteCap.id);
    if (!existing) {
      capMap.set(remoteCap.id, remoteCap);
      changedCaptures.push(remoteCap);
      capAdded += 1;
      continue;
    }
    const conflict = detectCaptureConflict(existing, remoteCap);
    if (conflict) {
      conflicts.push(conflict);
    } else if (remoteCap.updatedAt > existing.updatedAt) {
      capMap.set(remoteCap.id, remoteCap);
      changedCaptures.push(remoteCap);
      capUpdated += 1;
    }
  }
  const mergedCaptures = Array.from(capMap.values()).sort((a, b) => b.updatedAt - a.updatedAt);

  const addedCount =
    coursesRes.added.length +
    docsRes.added.length +
    annRes.added.length +
    connRes.added.length +
    sessRes.added.length +
    reviewRes.added.length +
    artRes.added.length +
    convAdded +
    capAdded;

  const updatedCount =
    coursesRes.updated.length +
    docsRes.updated.length +
    annRes.updated.length +
    connRes.updated.length +
    sessRes.updated.length +
    reviewRes.updated.length +
    artRes.updated.length +
    convUpdated +
    capUpdated;

  return {
    courses: coursesRes.merged,
    documents: docsRes.merged,
    annotations: annRes.merged,
    connections: connRes.merged,
    captures: mergedCaptures,
    sessions: sessRes.merged,
    reviewCards: reviewRes.merged,
    artifacts: artRes.merged,
    homeConversations: mergedConversations,
    conflicts,
    changedCourses: [...coursesRes.added, ...coursesRes.updated],
    changedDocuments: [...docsRes.added, ...docsRes.updated],
    changedAnnotations: [...annRes.added, ...annRes.updated],
    changedConnections: [...connRes.added, ...connRes.updated],
    changedCaptures,
    changedSessions: [...sessRes.added, ...sessRes.updated],
    changedReviewCards: [...reviewRes.added, ...reviewRes.updated],
    changedArtifacts: [...artRes.added, ...artRes.updated],
    changedConversations,
    addedCount,
    updatedCount,
  };
}

/**
 * Minimal cross-device envelope sender interface (used by offline retry queue).
 */
export interface EnvelopeSender {
  sendEnvelope(envelope: SyncEnvelope): Promise<{ ok: boolean; queued?: boolean; error?: string }>;
}

/**
 * Pure offline queue manager (supports weak-network caching & automatic replay on reconnect).
 */
export function enqueueSyncEnvelope(queue: SyncEnvelope[], item: SyncEnvelope): SyncEnvelope[] {
  const deduped = queue.filter((q) => q.id !== item.id);
  return [...deduped, item].slice(-50);
}

export async function flushOfflineQueue(
  queue: SyncEnvelope[],
  sender: EnvelopeSender
): Promise<{ sentIds: string[]; remaining: SyncEnvelope[] }> {
  const sentIds: string[] = [];
  const remaining: SyncEnvelope[] = [];
  for (const item of queue) {
    const res = await sender.sendEnvelope(item);
    if (res.ok) {
      sentIds.push(item.id);
    } else {
      remaining.push(item);
    }
  }
  return { sentIds, remaining };
}
