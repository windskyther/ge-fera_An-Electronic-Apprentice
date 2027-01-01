import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Brain,
  Camera,
  Check,
  Copy,
  Loader2,
  RefreshCw,
  RotateCw,
  Send,
  Unplug,
  Wifi,
  X,
} from 'lucide-react';
import {
  detectLocalDevice,
  flushOfflineQueue,
  formatPairingCode,
  normalizePairingCode,
  type ConflictResolutionStrategy,
  type HandoffStatePayload,
  type P2PCodeSyncClient,
  type P2PSyncSnapshot,
  type StudyCapture,
  type SyncConflictItem,
  type SyncEnvelope,
  type WorkspaceSyncPayload,
} from '@core/index.js';
import { useI18n } from '../../i18n/index.js';
import { isTauriRuntime } from '../../platform/desktop.js';
import type { StudySession } from '../../store/db.js';

export interface SyncRelayPanelProps {
  active: boolean;
  syncClient: P2PCodeSyncClient;
  syncState: P2PSyncSnapshot;
  currentHandoff: HandoffStatePayload;
  latestCapture: StudyCapture | null;
  activeSession: StudySession | null;
  offlineQueue: SyncEnvelope[];
  conflicts: SyncConflictItem[];
  buildWorkspaceSnapshot: (options?: {
    requestReply?: boolean;
    includeLargeMedia?: boolean;
  }) => WorkspaceSyncPayload;
  onQueueEnvelope: (envelope: SyncEnvelope) => void;
  onSetOfflineQueue: (queue: SyncEnvelope[]) => void;
  onResolveConflict: (conflictId: string, strategy: ConflictResolutionStrategy) => Promise<void>;
}

interface SyncRelayModalProps extends Omit<SyncRelayPanelProps, 'active'> {
  open: boolean;
  onClose: () => void;
}

export function SyncRelayPanel({
  active,
  syncClient,
  syncState,
  currentHandoff,
  latestCapture,
  activeSession,
  offlineQueue,
  conflicts,
  buildWorkspaceSnapshot,
  onQueueEnvelope,
  onSetOfflineQueue,
  onResolveConflict,
}: SyncRelayPanelProps) {
  const { lang, t } = useI18n();
  const [tab, setTab] = useState<'host' | 'join'>('host');
  const [joinCode, setJoinCode] = useState('');
  const [copied, setCopied] = useState(false);
  const [busyAction, setBusyAction] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);
  const prevActiveRef = useRef(false);
  const statusTimerRef = useRef<number | null>(null);

  const isConnected = syncState.status === 'connected';
  const localDev = detectLocalDevice(isTauriRuntime());

  const flashStatus = (msg: string) => {
    setStatusMsg(msg);
    if (statusTimerRef.current !== null) window.clearTimeout(statusTimerRef.current);
    statusTimerRef.current = window.setTimeout(() => {
      statusTimerRef.current = null;
      setStatusMsg(null);
    }, 3200);
  };

  useEffect(() => {
    const wasActive = prevActiveRef.current;
    prevActiveRef.current = active;
    if (active && !wasActive) {
      setErrMsg(null);
      setStatusMsg(null);
      if (tab === 'host' && syncClient.getSnapshot().status === 'idle') {
        void syncClient.startHosting().catch(() => {});
      }
    } else if (!active && wasActive) {
      // Free signaling socket if closed before any peer connected; keep live connections alive!
      const st = syncClient.getSnapshot().status;
      if (st === 'waiting' || st === 'signaling' || st === 'error') {
        void syncClient.disconnect();
      }
    }
  }, [active, tab, syncClient]);

  useEffect(() => {
    return () => {
      if (statusTimerRef.current !== null) window.clearTimeout(statusTimerRef.current);
    };
  }, []);

  const handleSwitchTab = (next: 'host' | 'join') => {
    if (next === tab) return;
    setTab(next);
    setErrMsg(null);
    if (isConnected) return;
    if (next === 'host') {
      void syncClient.startHosting().catch(() => {});
    } else {
      void syncClient.disconnect();
    }
  };

  const handleRefreshCode = () => {
    setErrMsg(null);
    setCopied(false);
    void syncClient.startHosting().catch(() => {});
  };

  const handleCopyCode = async () => {
    if (!syncState.code) return;
    try {
      await navigator.clipboard.writeText(syncState.code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // ignore clipboard blocked
    }
  };

  const handleJoinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const normalized = normalizePairingCode(joinCode);
    if (!normalized) {
      setErrMsg(lang === 'en' ? 'Enter a 6-digit code' : '请输入 6 位数字配对码');
      return;
    }
    setErrMsg(null);
    try {
      await syncClient.joinWithCode(normalized);
      setJoinCode('');
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : String(err));
    }
  };

  const handleDisconnect = async () => {
    setErrMsg(null);
    setStatusMsg(null);
    await syncClient.disconnect();
    if (tab === 'host') {
      void syncClient.startHosting().catch(() => {});
    }
  };

  const sendEnvelopeNow = async (envelope: SyncEnvelope, okLabel: string) => {
    setBusyAction(true);
    setErrMsg(null);
    try {
      const res = await syncClient.sendEnvelope(envelope);
      if (res.ok) {
        flashStatus(okLabel);
      } else {
        onQueueEnvelope(envelope);
        setErrMsg(
          lang === 'en' ? 'Saved to offline queue' : '对端未连接，已加入待续传队列'
        );
      }
    } finally {
      setBusyAction(false);
    }
  };

  const handleTwoWaySync = async () => {
    const env: SyncEnvelope = {
      id: `env_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      kind: 'workspace_sync',
      sourceDevice: localDev.name,
      createdAt: Date.now(),
      workspace: buildWorkspaceSnapshot({
        requestReply: true,
        includeLargeMedia: syncState.transportMode === 'p2p',
      }),
    };
    await sendEnvelopeNow(env, lang === 'en' ? 'Two-way sync sent' : '已发起双向同步');
  };

  const handleQuickPush = async (kind: 'handoff_state' | 'capture_push' | 'session_snapshot') => {
    const base = {
      id: `env_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      kind,
      sourceDevice: localDev.name,
      createdAt: Date.now(),
    };
    if (kind === 'handoff_state') {
      await sendEnvelopeNow(
        { ...base, handoff: currentHandoff },
        lang === 'en' ? 'View relayed' : '已接力当前页'
      );
      return;
    }
    if (kind === 'capture_push' && latestCapture) {
      await sendEnvelopeNow(
        { ...base, capture: latestCapture },
        lang === 'en' ? 'Board note sent' : '已发送最近板书'
      );
      return;
    }
    if (kind === 'session_snapshot' && activeSession) {
      await sendEnvelopeNow(
        {
          ...base,
          sessionSnapshot: {
            id: activeSession.id,
            courseId: activeSession.courseId,
            linkedDocumentId: activeSession.linkedDocumentId,
            linkedCaptureId: activeSession.linkedCaptureId,
            linkedLocation: activeSession.linkedLocation,
            title: activeSession.title,
            mode: activeSession.mode,
            presetId: activeSession.presetId,
            brain: activeSession.brain,
            questions: activeSession.questions,
            createdAt: activeSession.createdAt,
            updatedAt: activeSession.updatedAt,
          },
        },
        lang === 'en' ? 'AI Student synced' : '已同步小悟大脑'
      );
    }
  };

  const handleFlushQueue = async () => {
    if (offlineQueue.length === 0 || !isConnected) return;
    setBusyAction(true);
    setErrMsg(null);
    try {
      const res = await flushOfflineQueue(offlineQueue, syncClient);
      onSetOfflineQueue(res.remaining);
      if (res.sentIds.length > 0) {
        flashStatus(
          lang === 'en'
            ? `Sent ${res.sentIds.length} queued item(s)`
            : `已续传 ${res.sentIds.length} 条记录`
        );
      }
    } finally {
      setBusyAction(false);
    }
  };

  const visibleError = errMsg || (syncState.status === 'error' ? syncState.error : null);
  const joinDigitsValid = normalizePairingCode(joinCode) !== null;

  return (
    <div className="space-y-4">
      {statusMsg && (
            <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs text-emerald-900">
              <Check className="h-3.5 w-3.5 shrink-0" />
              <span>{statusMsg}</span>
            </div>
          )}

          {visibleError && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs text-rose-800">
              {visibleError}
            </div>
          )}

          {/* Conflict Resolution Diff Cards */}
          {conflicts.length > 0 && (
            <div className="space-y-3">
              {conflicts.map((conflict) => (
                <div
                  key={conflict.id}
                  className="rounded-2xl border border-amber-300 bg-amber-50/80 p-3.5 space-y-2.5"
                >
                  <div className="flex items-center gap-2 text-xs font-semibold text-amber-950">
                    <AlertTriangle className="h-4 w-4 shrink-0 text-amber-700" />
                    <span className="truncate">
                      {t.syncConflictTitle} · {conflict.title}
                    </span>
                  </div>
                  <div className="grid gap-2 sm:grid-cols-2">
                    <div className="rounded-xl border border-[#e7e0d9] bg-white p-2.5">
                      <div className="mb-1 text-[10.5px] font-semibold text-[#78716c]">
                        {t.syncKeepLocal}
                      </div>
                      <pre className="max-h-24 overflow-y-auto whitespace-pre-wrap font-mono text-[11px] text-[#1c1917]">
                        {conflict.localMarkdown}
                      </pre>
                    </div>
                    <div className="rounded-xl border border-amber-200 bg-white p-2.5">
                      <div className="mb-1 text-[10.5px] font-semibold text-amber-800">
                        {t.syncUseRemote}
                      </div>
                      <pre className="max-h-24 overflow-y-auto whitespace-pre-wrap font-mono text-[11px] text-[#1c1917]">
                        {conflict.remoteMarkdown}
                      </pre>
                    </div>
                  </div>
                  <div className="flex flex-wrap justify-end gap-1.5">
                    {(
                      [
                        { id: 'keep_local', label: t.syncKeepLocal },
                        { id: 'use_remote', label: t.syncUseRemote },
                        { id: 'merge_both', label: t.syncMergeBoth },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() =>
                          void onResolveConflict(conflict.id, opt.id as ConflictResolutionStrategy)
                        }
                        className={`rounded-full px-3 py-1 text-xs font-medium transition-colors cursor-pointer ${
                          opt.id === 'merge_both'
                            ? 'bg-[#1c1917] text-white hover:bg-[#332e2b]'
                            : 'border border-[#e7e0d9] bg-white text-[#1c1917] hover:border-[#1c1917]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Pairing Panel (Disconnected) */}
          {!isConnected ? (
            <div className="space-y-4">
              <div className="grid grid-cols-2 rounded-full bg-[#efe9e2] p-1">
                <button
                  type="button"
                  onClick={() => handleSwitchTab('host')}
                  className={`rounded-full py-1.5 text-xs font-medium transition-all cursor-pointer ${
                    tab === 'host'
                      ? 'bg-white text-[#1c1917] shadow-xs'
                      : 'text-[#78716c] hover:text-[#1c1917]'
                  }`}
                >
                  {t.syncTabHost}
                </button>
                <button
                  type="button"
                  onClick={() => handleSwitchTab('join')}
                  className={`rounded-full py-1.5 text-xs font-medium transition-all cursor-pointer ${
                    tab === 'join'
                      ? 'bg-white text-[#1c1917] shadow-xs'
                      : 'text-[#78716c] hover:text-[#1c1917]'
                  }`}
                >
                  {t.syncTabJoin}
                </button>
              </div>

              {tab === 'host' ? (
                <div className="flex flex-col items-center rounded-2xl border border-[#e7e0d9] bg-white px-5 py-7 copilot-card-shadow">
                  <button
                    type="button"
                    disabled={!syncState.code}
                    onClick={() => void handleCopyCode()}
                    className="group flex items-center gap-2 rounded-2xl px-4 py-2 transition-colors hover:bg-[#faf6f2] cursor-pointer disabled:cursor-default"
                  >
                    <span className="font-mono text-2xl sm:text-4xl font-bold tracking-[0.16em] sm:tracking-[0.18em] text-[#1c1917]">
                      {syncState.code ? formatPairingCode(syncState.code) : '--- ---'}
                    </span>
                  </button>

                  <div className="mt-4 flex items-center gap-2">
                    <button
                      type="button"
                      disabled={!syncState.code}
                      onClick={() => void handleCopyCode()}
                      className="inline-flex items-center gap-1.5 rounded-full border border-[#e7e0d9] bg-[#faf6f2] px-3 py-1.5 text-xs text-[#44403c] hover:border-[#1c1917] hover:text-[#1c1917] disabled:opacity-45 cursor-pointer"
                    >
                      {copied ? (
                        <Check className="h-3.5 w-3.5 text-emerald-600" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                      {copied
                        ? lang === 'en'
                          ? 'Copied'
                          : '已复制'
                        : lang === 'en'
                          ? 'Copy'
                          : '复制'}
                    </button>
                    <button
                      type="button"
                      disabled={syncState.status === 'signaling' || syncState.status === 'connecting'}
                      onClick={handleRefreshCode}
                      className="inline-flex items-center gap-1.5 rounded-full border border-[#e7e0d9] bg-[#faf6f2] px-3 py-1.5 text-xs text-[#44403c] hover:border-[#1c1917] hover:text-[#1c1917] disabled:opacity-45 cursor-pointer"
                    >
                      <RotateCw
                        className={`h-3.5 w-3.5 ${syncState.status === 'signaling' ? 'animate-spin' : ''}`}
                      />
                      {lang === 'en' ? 'Refresh' : '换一个'}
                    </button>
                  </div>

                  <div className="mt-5 flex items-center gap-2 text-xs text-[#78716c]">
                    {syncState.status === 'signaling' || syncState.status === 'connecting' ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin text-teal-700" />
                        <span>
                          {syncState.status === 'connecting' ? t.syncConnecting : t.syncSignaling}
                        </span>
                      </>
                    ) : syncState.status === 'waiting' ? (
                      <>
                        <span className="h-2 w-2 animate-pulse rounded-full bg-teal-600" />
                        <span>{t.syncWaitingPeer}</span>
                      </>
                    ) : null}
                  </div>
                </div>
              ) : (
                <form
                  onSubmit={(e) => void handleJoinSubmit(e)}
                  className="flex flex-col items-center gap-4 rounded-2xl border border-[#e7e0d9] bg-white px-5 py-7 copilot-card-shadow"
                >
                  <input
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    autoFocus
                    maxLength={7}
                    value={joinCode}
                    onChange={(e) => {
                      const digits = e.target.value.replace(/\D/g, '').slice(0, 6);
                      setJoinCode(formatPairingCode(digits));
                    }}
                    placeholder={t.syncCodePlaceholder}
                    className="w-full max-w-[240px] rounded-2xl border border-[#e7e0d9] bg-[#faf6f2] px-4 py-3 text-center font-mono text-2xl font-bold tracking-[0.22em] text-[#1c1917] placeholder:font-sans placeholder:text-sm placeholder:font-normal placeholder:tracking-normal placeholder:text-[#a8a29e] focus:border-[#1c1917] focus:bg-white focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={!joinDigitsValid || syncState.status === 'connecting'}
                    className="inline-flex w-full max-w-[240px] items-center justify-center gap-2 rounded-full bg-[#1c1917] px-5 py-2.5 text-xs font-medium text-white transition-colors hover:bg-[#332e2b] disabled:opacity-45 cursor-pointer"
                  >
                    {syncState.status === 'connecting' && (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    )}
                    {syncState.status === 'connecting' ? t.syncConnecting : t.syncPairBtn}
                  </button>
                </form>
              )}
            </div>
          ) : (
            /* Connected Actions Panel */
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2 rounded-2xl border border-[#e7e0d9] bg-white px-4 py-3 copilot-card-shadow">
                <div className="flex min-w-0 items-center gap-2.5">
                  <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-emerald-500" />
                  <span className="truncate text-sm font-semibold text-[#1c1917]">
                    {syncState.peer?.name || 'Peer'}
                  </span>
                  <span className="shrink-0 rounded-full bg-[#f3eeea] px-2 py-0.5 text-[10.5px] font-medium text-[#57534e]">
                    {syncState.transportMode === 'p2p' ? t.syncModeP2P : t.syncModeRelay}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => void handleDisconnect()}
                  className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[#e7e0d9] px-2.5 py-1 text-[11px] text-[#57534e] hover:border-rose-400 hover:text-rose-700 cursor-pointer"
                >
                  <Unplug className="h-3 w-3" />
                  {t.syncDisconnectBtn}
                </button>
              </div>

              <button
                type="button"
                disabled={busyAction}
                onClick={() => void handleTwoWaySync()}
                className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[#1c1917] px-4 py-3.5 text-xs font-medium text-white transition-colors hover:bg-[#332e2b] disabled:opacity-45 cursor-pointer"
              >
                <RefreshCw className={`h-4 w-4 ${busyAction ? 'animate-spin' : ''}`} />
                {t.syncAllNow}
              </button>

              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  disabled={busyAction}
                  onClick={() => void handleQuickPush('handoff_state')}
                  className="flex flex-col items-center justify-center gap-1.5 rounded-2xl border border-[#e7e0d9] bg-white px-2 py-3 text-[11.5px] font-medium text-[#1c1917] copilot-card-shadow hover:border-[#1c1917] disabled:opacity-45 transition-colors cursor-pointer"
                >
                  <Send className="h-3.5 w-3.5 text-teal-700" />
                  <span>{t.syncPushHandoff}</span>
                </button>
                <button
                  type="button"
                  disabled={busyAction || !latestCapture}
                  onClick={() => void handleQuickPush('capture_push')}
                  className="flex flex-col items-center justify-center gap-1.5 rounded-2xl border border-[#e7e0d9] bg-white px-2 py-3 text-[11.5px] font-medium text-[#1c1917] copilot-card-shadow hover:border-[#1c1917] disabled:opacity-45 transition-colors cursor-pointer"
                >
                  <Camera className="h-3.5 w-3.5 text-sky-700" />
                  <span>{t.syncPushBoard}</span>
                </button>
                <button
                  type="button"
                  disabled={busyAction || !activeSession}
                  onClick={() => void handleQuickPush('session_snapshot')}
                  className="flex flex-col items-center justify-center gap-1.5 rounded-2xl border border-[#e7e0d9] bg-white px-2 py-3 text-[11.5px] font-medium text-[#1c1917] copilot-card-shadow hover:border-[#1c1917] disabled:opacity-45 transition-colors cursor-pointer"
                >
                  <Brain className="h-3.5 w-3.5 text-amber-700" />
                  <span>{t.syncPushBrain}</span>
                </button>
              </div>
            </div>
          )}

          {/* Offline Retry Queue Strip */}
          {offlineQueue.length > 0 && (
            <div className="flex items-center justify-between gap-2 rounded-2xl border border-amber-200 bg-amber-50/75 px-4 py-2.5 text-xs text-amber-950">
              <span>{t.syncOfflineQueue(offlineQueue.length)}</span>
              <button
                type="button"
                disabled={busyAction || !isConnected}
                onClick={() => void handleFlushQueue()}
                className="rounded-full bg-[#1c1917] px-3 py-1 text-[11px] font-medium text-white hover:bg-[#332e2b] disabled:opacity-45 cursor-pointer"
              >
                {t.syncFlushQueue}
              </button>
            </div>
          )}
    </div>
  );
}

export function SyncRelayModal({
  open,
  onClose,
  ...panelProps
}: SyncRelayModalProps) {
  const { t } = useI18n();
  const [rendered, setRendered] = useState(open);
  const [isClosing, setIsClosing] = useState(false);
  const prevOpenRef = useRef(false);
  const closeTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const wasOpen = prevOpenRef.current;
    prevOpenRef.current = open;
    if (open && !wasOpen) {
      if (closeTimerRef.current !== null) {
        window.clearTimeout(closeTimerRef.current);
        closeTimerRef.current = null;
      }
      setIsClosing(false);
      setRendered(true);
    } else if (!open && wasOpen) {
      setIsClosing(true);
      if (closeTimerRef.current !== null) window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = window.setTimeout(() => {
        closeTimerRef.current = null;
        setRendered(false);
        setIsClosing(false);
      }, 210);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  useEffect(() => {
    return () => {
      if (closeTimerRef.current !== null) window.clearTimeout(closeTimerRef.current);
    };
  }, []);

  if (!rendered) return null;

  const isConnected = panelProps.syncState.status === 'connected';

  return (
    <div
      onClick={onClose}
      className={`${isClosing ? 'animate-ea-fade-out' : 'animate-ea-fade-in'} fixed inset-0 z-50 flex items-center justify-center bg-[#1c1917]/35 p-4 backdrop-blur-xs`}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`${isClosing ? 'animate-ea-modal-out' : 'animate-ea-modal'} flex max-h-[86vh] w-full max-w-md flex-col overflow-hidden rounded-3xl border border-[#e7e0d9] bg-[#faf6f2] shadow-2xl`}
      >
        <div className="flex shrink-0 items-center justify-between border-b border-[#e7e0d9] bg-white px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Wifi
              className={`h-4 w-4 ${isConnected ? 'text-emerald-600' : 'text-teal-700'}`}
              strokeWidth={2}
            />
            <h3 className="text-sm font-semibold text-[#1c1917]">{t.syncTitle}</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-1.5 text-[#78716c] hover:bg-[#f3eeea] hover:text-[#1c1917] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto p-5">
          <SyncRelayPanel active={open} {...panelProps} />
        </div>
      </div>
    </div>
  );
}
