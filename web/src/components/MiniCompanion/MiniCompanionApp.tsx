import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  ArrowUp,
  ArrowUpRight,
  Brain,
  Check,
  ChevronDown,
  Globe,
  ImagePlus,
  Loader2,
  MessageCircle,
  Mic,
  Pin,
  Plus,
  Square,
  SunDim,
  X,
} from 'lucide-react';
import type { TeachingImageAttachment } from '@core/index.js';
import { useI18n } from '../../i18n/index.js';
import {
  ACCEPTED_IMAGE_EXTENSIONS,
  compressImageToDataUrl,
  extractClipboardImages,
  isSupportedImageFile,
} from '../../platform/image.js';
import { startVoiceDictation, type VoiceDictationController } from '../../platform/speech.js';
import {
  closeDesktopMiniWindow,
  getInitialSessionParam,
  startCurrentWindowDrag,
  subscribeCrossWindowSync,
} from '../../platform/desktop.js';
import { useAppStore } from '../../store/useAppStore.js';
import {
  ApprenticeMark,
  getKnowledgeStage,
} from '../ApprenticeAvatar/ApprenticeAvatar.js';
import { RichStudyText } from '../RichText/RichStudyText.js';
import { ImagePreviewModal, type PreviewImageItem } from '../Common/ImagePreviewModal.js';

type MiniMode = 'apprentice' | 'home';

const MINI_MODE_KEY = 'gf_mini_mode';
const MINI_OPACITY_KEY = 'gf_mini_opacity';
const WEB_SEARCH_KEY = 'gf_web_search_enabled';

function loadInitialMiniMode(): MiniMode {
  try {
    return window.localStorage.getItem(MINI_MODE_KEY) === 'home' ? 'home' : 'apprentice';
  } catch {
    return 'apprentice';
  }
}

function loadInitialMiniOpacity(): number {
  try {
    const raw = Number.parseFloat(window.localStorage.getItem(MINI_OPACITY_KEY) ?? '');
    if (Number.isFinite(raw)) {
      return Math.min(1, Math.max(0.45, raw));
    }
  } catch {
    // ignore storage errors
  }
  return 0.82;
}

function loadInitialWebSearch(): boolean {
  try {
    return window.localStorage.getItem(WEB_SEARCH_KEY) === '1';
  } catch {
    return false;
  }
}

export function MiniCompanionApp() {
  const {
    initialized,
    sessions,
    activeSessionId,
    homeConversations,
    activeHomeConversationId,
    homeMessages,
    routingHomeByConv,
    streamingHomeReplyByConv,
    settings,
    isTeaching,
    streamingTeachingReply,
    errorBanner,
    init,
    syncFromStorage,
    selectSession,
    createFreeTalkSession,
    sendTeaching,
    stopTeaching,
    selectHomeConversation,
    startNewHomeConversation,
    sendHomeMessage,
    stopHomeMessage,
    clearError,
  } = useAppStore();

  const [miniMode, setMiniMode] = useState<MiniMode>(loadInitialMiniMode);
  const [miniOpacity, setMiniOpacity] = useState<number>(loadInitialMiniOpacity);
  const [opacityPanelOpen, setOpacityPanelOpen] = useState(false);
  const [webSearchEnabled, setWebSearchEnabled] = useState<boolean>(loadInitialWebSearch);
  const [isDark, setIsDark] = useState<boolean>(() =>
    typeof document !== 'undefined' && document.documentElement.classList.contains('dark')
  );
  const [draft, setDraft] = useState('');
  const [topicMenuOpen, setTopicMenuOpen] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [stagedImages, setStagedImages] = useState<
    Array<{ id: string; fileName: string; dataUrl: string }>
  >([]);
  const [isCompressingImg, setIsCompressingImg] = useState(false);
  const [imagePreview, setImagePreview] = useState<{
    images: PreviewImageItem[];
    initialIndex: number;
  } | null>(null);
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const voiceCtrlRef = useRef<VoiceDictationController | null>(null);
  const { lang, t } = useI18n();

  useEffect(() => {
    const theme = settings.theme ?? 'light';
    const mql =
      typeof window !== 'undefined' && window.matchMedia
        ? window.matchMedia('(prefers-color-scheme: dark)')
        : null;
    const apply = () => {
      const dark = theme === 'dark' || (theme === 'system' && Boolean(mql?.matches));
      document.documentElement.classList.toggle('dark', dark);
      document.documentElement.style.colorScheme = dark ? 'dark' : 'light';
      setIsDark(dark);
    };
    apply();
    if (theme === 'system' && mql) {
      mql.addEventListener('change', apply);
      return () => mql.removeEventListener('change', apply);
    }
    return undefined;
  }, [settings.theme]);

  useEffect(() => {
    return () => {
      voiceCtrlRef.current?.stop();
    };
  }, []);

  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const dropdownRef = useRef<HTMLDivElement | null>(null);
  const prevContextRef = useRef<string | null>(null);
  const prevMsgCountRef = useRef<number>(0);

  useEffect(() => {
    void init(getInitialSessionParam());
  }, [init]);

  useEffect(() => {
    return subscribeCrossWindowSync(() => {
      void syncFromStorage();
    });
  }, [syncFromStorage]);

  useEffect(() => {
    if (!topicMenuOpen) return;
    const handleOutsideClick = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setTopicMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', handleOutsideClick);
    return () => window.removeEventListener('mousedown', handleOutsideClick);
  }, [topicMenuOpen]);

  const activeSession = sessions.find((s) => s.id === activeSessionId) ?? sessions[0] ?? null;
  const activeHomeConv = activeHomeConversationId
    ? homeConversations.find((c) => c.id === activeHomeConversationId) ?? null
    : null;
  const isHomeRouting = Boolean(
    activeHomeConversationId && routingHomeByConv[activeHomeConversationId]
  );
  const streamingHomeReply = activeHomeConversationId
    ? streamingHomeReplyByConv[activeHomeConversationId] ?? ''
    : '';
  const apprenticeMessages = activeSession?.brain.messages ?? [];
  const knowledgeStage = activeSession ? getKnowledgeStage(activeSession.brain) : 'blank';

  const contextKey =
    miniMode === 'home' ? `home:${activeHomeConversationId ?? 'new'}` : `app:${activeSession?.id ?? 'none'}`;
  const currentMsgCount = miniMode === 'home' ? homeMessages.length : apprenticeMessages.length;
  const currentBusy = miniMode === 'home' ? isHomeRouting : isTeaching;
  const currentStream = miniMode === 'home' ? streamingHomeReply : streamingTeachingReply;

  // Instant scroll to latest message on open, mode switch, or thread switch
  useLayoutEffect(() => {
    const switched = prevContextRef.current !== contextKey;
    prevContextRef.current = contextKey;

    if (switched) {
      prevMsgCountRef.current = currentMsgCount;
      setStagedImages([]);
      if (scrollContainerRef.current) {
        scrollContainerRef.current.scrollTop = scrollContainerRef.current.scrollHeight;
      }
    }
  }, [contextKey, currentMsgCount]);

  // Smooth scroll only when new messages arrive inside current context
  useEffect(() => {
    const grew =
      prevContextRef.current === contextKey &&
      (currentMsgCount > prevMsgCountRef.current || currentBusy || Boolean(currentStream));
    prevMsgCountRef.current = currentMsgCount;

    if (grew) {
      bottomRef.current?.scrollIntoView({ behavior: currentStream ? 'auto' : 'smooth' });
    }
  }, [contextKey, currentMsgCount, currentBusy, currentStream]);

  const switchMode = (next: MiniMode) => {
    if (next === miniMode) return;
    setMiniMode(next);
    setTopicMenuOpen(false);
    try {
      window.localStorage.setItem(MINI_MODE_KEY, next);
    } catch {
      // ignore
    }
  };

  const handleOpacityChange = (val: number) => {
    const clamped = Math.min(1, Math.max(0.45, Number(val.toFixed(2))));
    setMiniOpacity(clamped);
    try {
      window.localStorage.setItem(MINI_OPACITY_KEY, String(clamped));
    } catch {
      // ignore
    }
  };

  const toggleWebSearch = () => {
    setWebSearchEnabled((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(WEB_SEARCH_KEY, next ? '1' : '0');
      } catch {
        // ignore
      }
      return next;
    });
  };

  const toggleVoice = () => {
    if (isListening) {
      voiceCtrlRef.current?.stop();
      voiceCtrlRef.current = null;
      setIsListening(false);
      return;
    }
    const ctrl = startVoiceDictation({
      lang,
      onFinalSegment: (seg) => {
        setDraft((prev) => (prev.trim() ? `${prev.trim()} ${seg}` : seg));
      },
      onEnd: () => {
        setIsListening(false);
        voiceCtrlRef.current = null;
      },
      onError: () => {
        setIsListening(false);
        voiceCtrlRef.current = null;
      },
    });
    if (ctrl) {
      voiceCtrlRef.current = ctrl;
      setIsListening(true);
    }
  };

  const handleStageImages = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList).filter((f) => isSupportedImageFile(f));
    if (files.length === 0) return;
    setIsCompressingImg(true);
    const added: Array<{ id: string; fileName: string; dataUrl: string }> = [];
    for (const f of files) {
      try {
        const dataUrl = await compressImageToDataUrl(f);
        added.push({
          id: `mimg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          fileName: f.name || 'image.png',
          dataUrl,
        });
      } catch {
        // ignore invalid image
      }
    }
    if (added.length > 0) setStagedImages((prev) => [...prev, ...added]);
    setIsCompressingImg(false);
  };

  const handleSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (isListening) {
      voiceCtrlRef.current?.stop();
      voiceCtrlRef.current = null;
      setIsListening(false);
    }
    const text = draft.trim();
    if ((!text && stagedImages.length === 0) || currentBusy || isCompressingImg) return;
    const imgs: TeachingImageAttachment[] | undefined =
      stagedImages.length > 0
        ? stagedImages.map(({ fileName, dataUrl }) => ({ fileName, dataUrl }))
        : undefined;
    setDraft('');
    setStagedImages([]);

    if (miniMode === 'home') {
      await sendHomeMessage(text, [], imgs ?? [], { webSearch: webSearchEnabled });
      if (useAppStore.getState().errorBanner) setDraft(text);
      return;
    }

    if (!activeSession) {
      if (imgs) {
        await createFreeTalkSession();
        await sendTeaching(text, imgs);
      } else {
        await createFreeTalkSession({ initialMessage: text });
      }
    } else {
      await sendTeaching(text, imgs);
    }
    if (useAppStore.getState().errorBanner) {
      setDraft(text);
    }
  };

  const handleHeaderMouseDown = (e: React.MouseEvent<HTMLElement>) => {
    if (e.button !== 0) return;
    const target = e.target as HTMLElement;
    if (target.closest('button')) return;
    void startCurrentWindowDrag();
  };

  const shellBgStyle = {
    backgroundColor: isDark
      ? `rgba(23, 21, 19, ${miniOpacity})`
      : `rgba(250, 246, 242, ${miniOpacity})`,
  };

  if (!initialized) {
    return (
      <div className="h-screen w-screen p-1.5">
        <div
          style={shellBgStyle}
          className="flex h-full w-full items-center justify-center rounded-[22px] border border-[#1c1917]/12 backdrop-blur-xl"
        >
          <Loader2 className="h-4 w-4 animate-spin text-[#6e6760]" />
        </div>
      </div>
    );
  }

  return (
    <div className="h-screen w-screen p-1.5">
      <div
        style={shellBgStyle}
        className="flex h-full w-full flex-col overflow-hidden rounded-[22px] border border-[#1c1917]/[0.14] text-[#1c1917] backdrop-blur-xl shadow-[0_12px_32px_-8px_rgba(28,25,23,0.24),0_2px_8px_rgba(28,25,23,0.08)]"
      >
        {/* Draggable Translucent Header */}
        <header
          data-tauri-drag-region
          onMouseDown={handleHeaderMouseDown}
          className="relative z-20 flex shrink-0 cursor-move items-center justify-between gap-1.5 border-b border-[#1c1917]/[0.08] bg-white/[0.32] px-2.5 py-2 select-none"
        >
          <div ref={dropdownRef} className="relative min-w-0 flex-1">
            {miniMode === 'apprentice' ? (
              <>
                <button
                  type="button"
                  onClick={() => {
                    if (sessions.length > 0) setTopicMenuOpen((v) => !v);
                  }}
                  disabled={sessions.length === 0}
                  className="inline-flex max-w-full items-center gap-1.5 rounded-xl px-1.5 py-1 text-left transition-colors hover:bg-[#1c1917]/[0.06] disabled:cursor-default disabled:hover:bg-transparent cursor-pointer"
                >
                  <ApprenticeMark
                    emotion={activeSession?.lastEmotion ?? 'curious'}
                    stage={knowledgeStage}
                    isThinking={isTeaching}
                    size={20}
                  />
                  <span className="truncate text-[12.5px] font-semibold tracking-tight text-[#1c1917]">
                    {activeSession ? activeSession.title : t.miniFreeTalkTitle}
                  </span>
                  {sessions.length > 0 && (
                    <ChevronDown
                      className={`h-3 w-3 shrink-0 text-[#6e6760] transition-transform duration-200 ${
                        topicMenuOpen ? 'rotate-180' : ''
                      }`}
                    />
                  )}
                </button>

                {topicMenuOpen && sessions.length > 0 && (
                  <div className="animate-ea-modal absolute left-0 top-full mt-1.5 max-h-64 w-60 overflow-y-auto rounded-2xl border border-[#1c1917]/[0.12] bg-[#faf6f2]/[0.96] p-1.5 backdrop-blur-xl shadow-xl">
                    {[...sessions]
                      .sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)))
                      .map((s) => {
                        const active = s.id === activeSession?.id;
                        return (
                          <button
                            key={s.id}
                            type="button"
                            onClick={() => {
                              selectSession(s.id);
                              setTopicMenuOpen(false);
                            }}
                            className={`flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left text-xs transition-colors cursor-pointer ${
                              active
                                ? 'bg-[#1c1917] font-medium text-white'
                                : 'text-[#3f3a36] hover:bg-[#1c1917]/[0.07]'
                            }`}
                          >
                            <span className="flex min-w-0 items-center gap-1.5">
                              {s.pinned && <Pin className="h-2.5 w-2.5 shrink-0 text-amber-500" />}
                              <span className="truncate">{s.title}</span>
                            </span>
                            {active && <Check className="h-3.5 w-3.5 shrink-0" />}
                          </button>
                        );
                      })}
                  </div>
                )}
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => setTopicMenuOpen((v) => !v)}
                  className="inline-flex max-w-full items-center gap-1.5 rounded-xl px-1.5 py-1 text-left transition-colors hover:bg-[#1c1917]/[0.06] cursor-pointer"
                >
                  <MessageCircle className="h-4 w-4 shrink-0 text-teal-700" strokeWidth={2} />
                  <span className="truncate text-[12.5px] font-semibold tracking-tight text-[#1c1917]">
                    {activeHomeConv ? activeHomeConv.title : t.miniNewChat}
                  </span>
                  <ChevronDown
                    className={`h-3 w-3 shrink-0 text-[#6e6760] transition-transform duration-200 ${
                      topicMenuOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>

                {topicMenuOpen && (
                  <div className="animate-ea-modal absolute left-0 top-full mt-1.5 max-h-64 w-60 overflow-y-auto rounded-2xl border border-[#1c1917]/[0.12] bg-[#faf6f2]/[0.96] p-1.5 backdrop-blur-xl shadow-xl space-y-1">
                    <button
                      type="button"
                      onClick={() => {
                        startNewHomeConversation();
                        setTopicMenuOpen(false);
                      }}
                      className="flex w-full items-center gap-2 rounded-xl border border-dashed border-[#cfc6bd] bg-white/80 px-2.5 py-1.5 text-left text-xs font-medium text-[#1c1917] hover:border-[#1c1917] cursor-pointer"
                    >
                      <Plus className="h-3.5 w-3.5 shrink-0" />
                      <span>{t.miniNewChat}</span>
                    </button>
                    {[...homeConversations]
                      .sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)))
                      .map((conv) => {
                        const active = conv.id === activeHomeConversationId;
                        return (
                          <button
                            key={conv.id}
                            type="button"
                            onClick={() => {
                              selectHomeConversation(conv.id);
                              setTopicMenuOpen(false);
                            }}
                            className={`flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left text-xs transition-colors cursor-pointer ${
                              active
                                ? 'bg-[#1c1917] font-medium text-white'
                                : 'text-[#3f3a36] hover:bg-[#1c1917]/[0.07]'
                            }`}
                          >
                            <span className="flex min-w-0 items-center gap-1.5">
                              {conv.pinned && (
                                <Pin className="h-2.5 w-2.5 shrink-0 text-amber-500" />
                              )}
                              <span className="truncate">{conv.title}</span>
                            </span>
                            {active && <Check className="h-3.5 w-3.5 shrink-0" />}
                          </button>
                        );
                      })}
                  </div>
                )}
              </>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-1">
            {/* Compact Mode Switcher */}
            <div className="flex items-center rounded-full border border-[#1c1917]/[0.1] bg-white/[0.55] p-0.5">
              <button
                type="button"
                onClick={() => switchMode('apprentice')}
                title={t.miniModeApprentice}
                aria-label={t.miniModeApprentice}
                className={`flex h-6 w-6 items-center justify-center rounded-full transition-colors cursor-pointer ${
                  miniMode === 'apprentice'
                    ? 'bg-[#1c1917] text-amber-300'
                    : 'text-[#6e6760] hover:text-[#1c1917]'
                }`}
              >
                <Brain className="h-3 w-3" strokeWidth={2} />
              </button>
              <button
                type="button"
                onClick={() => switchMode('home')}
                title={t.miniModeChat}
                aria-label={t.miniModeChat}
                className={`flex h-6 w-6 items-center justify-center rounded-full transition-colors cursor-pointer ${
                  miniMode === 'home'
                    ? 'bg-[#1c1917] text-white'
                    : 'text-[#6e6760] hover:text-[#1c1917]'
                }`}
              >
                <MessageCircle className="h-3 w-3" strokeWidth={2} />
              </button>
            </div>

            {/* Opacity Slider Toggle */}
            <button
              type="button"
              onClick={() => setOpacityPanelOpen((v) => !v)}
              title={t.miniOpacityTitle}
              aria-label={t.miniOpacityTitle}
              className={`flex h-7 w-7 items-center justify-center rounded-full transition-colors cursor-pointer ${
                opacityPanelOpen
                  ? 'bg-[#1c1917]/[0.12] text-[#1c1917]'
                  : 'text-[#6e6760] hover:bg-[#1c1917]/[0.08] hover:text-[#1c1917]'
              }`}
            >
              <SunDim className="h-3.5 w-3.5" />
            </button>

            <button
              type="button"
              onClick={() => void closeDesktopMiniWindow()}
              title={t.miniCloseTitle}
              className="flex h-7 w-7 items-center justify-center rounded-full text-[#6e6760] transition-colors hover:bg-[#1c1917]/[0.08] hover:text-[#1c1917] active:scale-95 cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </header>

        {/* Opacity Strip */}
        {opacityPanelOpen && (
          <div className="animate-ea-fade-in flex shrink-0 items-center gap-2.5 border-b border-[#1c1917]/[0.08] bg-white/[0.42] px-3.5 py-2 text-[11px] text-[#57534e]">
            <SunDim className="h-3.5 w-3.5 shrink-0 text-[#6e6760]" />
            <input
              type="range"
              min={0.45}
              max={1}
              step={0.05}
              value={miniOpacity}
              onChange={(e) => handleOpacityChange(Number(e.target.value))}
              className="h-1.5 flex-1 accent-[#1c1917] cursor-pointer"
            />
            <span className="w-9 text-right font-mono text-[10.5px] text-[#1c1917]">
              {Math.round(miniOpacity * 100)}%
            </span>
          </div>
        )}

        {/* Compact Error Notice */}
        {errorBanner && (
          <div className="mx-3 mt-2 flex items-start justify-between gap-2 rounded-xl border border-rose-200/80 bg-white/90 px-3 py-1.5 text-[11px] leading-snug text-rose-800">
            <span className="break-words">{errorBanner}</span>
            <button
              type="button"
              onClick={clearError}
              className="mt-0.5 shrink-0 rounded p-0.5 text-rose-500 hover:bg-rose-50 cursor-pointer"
            >
              <X className="h-3 w-3" />
            </button>
          </div>
        )}

        {/* Scrollable Chat History */}
        <div
          ref={scrollContainerRef}
          className="min-h-0 flex-1 overflow-y-auto px-3.5 py-3.5 space-y-3.5"
        >
          {miniMode === 'apprentice' ? (
            apprenticeMessages.length === 0 && !isTeaching ? (
              <div className="flex h-full flex-col items-center justify-center px-4 text-center">
                <div className="animate-ea-float">
                  <ApprenticeMark
                    emotion={activeSession?.lastEmotion ?? 'curious'}
                    stage={knowledgeStage}
                    size={40}
                  />
                </div>
                <p className="mt-3 text-xs font-medium text-[#57534e]">
                  {activeSession
                    ? t.miniEmptyActive(activeSession.brain.apprenticeName)
                    : t.miniEmptyDefault}
                </p>
              </div>
            ) : (
              apprenticeMessages.map((msg) => {
                const isStudent = msg.role === 'student';
                if (isStudent) {
                  return (
                    <div key={msg.id} className="animate-ea-fade-up flex flex-col items-end gap-1.5">
                      {msg.images && msg.images.length > 0 && (
                        <div className="flex max-w-[85%] flex-wrap justify-end gap-1.5">
                          {msg.images.map((img, i) => (
                            <button
                              key={i}
                              type="button"
                              onClick={() =>
                                setImagePreview({ images: msg.images!, initialIndex: i })
                              }
                              title={t.imagePreviewTitle}
                              aria-label={img.fileName || t.imagePreviewTitle}
                              className="overflow-hidden rounded-xl border border-[#1c1917]/[0.12] bg-white/80 transition-transform hover:scale-[1.03] cursor-zoom-in"
                            >
                              <img
                                src={img.dataUrl}
                                alt={img.fileName}
                                className="h-16 w-auto max-w-[140px] object-cover"
                              />
                            </button>
                          ))}
                        </div>
                      )}
                      {msg.content && (
                        <div className="max-w-[85%] rounded-2xl rounded-br-md bg-[#1c1917]/[0.88] px-3 py-2 text-[13px] leading-relaxed text-white shadow-xs">
                          <p className="whitespace-pre-wrap break-words">{msg.content}</p>
                        </div>
                      )}
                    </div>
                  );
                }
                return (
                  <div key={msg.id} className="animate-ea-fade-up flex justify-start">
                    <div className="max-w-[88%] rounded-2xl rounded-bl-md border border-[#1c1917]/[0.08] bg-white/[0.78] px-3 py-2 text-[13px] leading-[1.65] text-[#1c1917] backdrop-blur-sm">
                      <RichStudyText content={msg.content} compact />
                    </div>
                  </div>
                );
              })
            )
          ) : homeMessages.length === 0 && !isHomeRouting ? (
            <div className="flex h-full flex-col items-center justify-center px-4 text-center">
              <MessageCircle className="h-8 w-8 text-teal-700/80" strokeWidth={1.6} />
              <p className="mt-3 text-xs font-medium text-[#57534e]">{t.miniChatEmpty}</p>
            </div>
          ) : (
            homeMessages.map((msg) => {
              if (msg.role === 'user') {
                return (
                  <div key={msg.id} className="animate-ea-fade-up flex flex-col items-end gap-1.5">
                    {msg.images && msg.images.length > 0 && (
                      <div className="flex max-w-[85%] flex-wrap justify-end gap-1.5">
                        {msg.images.map((img, i) => (
                          <button
                            key={i}
                            type="button"
                            onClick={() =>
                              setImagePreview({ images: msg.images!, initialIndex: i })
                            }
                            title={t.imagePreviewTitle}
                            aria-label={img.fileName || t.imagePreviewTitle}
                            className="overflow-hidden rounded-xl border border-[#1c1917]/[0.12] bg-white/80 transition-transform hover:scale-[1.03] cursor-zoom-in"
                          >
                            <img
                              src={img.dataUrl}
                              alt={img.fileName}
                              className="h-16 w-auto max-w-[140px] object-cover"
                            />
                          </button>
                        ))}
                      </div>
                    )}
                    {msg.content && (
                      <div className="max-w-[85%] rounded-2xl rounded-br-md bg-[#1c1917]/[0.88] px-3 py-2 text-[13px] leading-relaxed text-white shadow-xs">
                        <p className="whitespace-pre-wrap break-words">{msg.content}</p>
                      </div>
                    )}
                  </div>
                );
              }
              return (
                <div key={msg.id} className="animate-ea-fade-up flex flex-col items-start gap-1.5">
                  <div className="max-w-[90%] rounded-2xl rounded-bl-md border border-[#1c1917]/[0.08] bg-white/[0.78] px-3 py-2 text-[13px] leading-[1.65] text-[#1c1917] backdrop-blur-sm">
                    <RichStudyText content={msg.content} compact />
                  </div>
                  {msg.webSources && msg.webSources.length > 0 && (
                    <div className="flex max-w-[90%] flex-wrap gap-1">
                      {msg.webSources.map((src, idx) => (
                        <a
                          key={idx}
                          href={src.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded-full border border-teal-200/80 bg-teal-50/75 px-2 py-0.5 text-[10.5px] font-medium text-teal-900 hover:border-teal-600"
                        >
                          <Globe className="h-2.5 w-2.5 shrink-0 text-teal-700" />
                          <span className="max-w-[120px] truncate">{src.title}</span>
                          <ArrowUpRight className="h-2.5 w-2.5 shrink-0" />
                        </a>
                      ))}
                    </div>
                  )}
                </div>
              );
            })
          )}

          {currentBusy &&
            (currentStream ? (
              <div className="flex justify-start">
                <div className="max-w-[90%] rounded-2xl rounded-bl-md border border-[#1c1917]/[0.08] bg-white/[0.78] px-3 py-2 text-[13px] leading-[1.65] text-[#1c1917] backdrop-blur-sm space-y-1">
                  <RichStudyText content={currentStream} compact />
                  <span className="inline-block h-1.5 w-1.5 rounded-full bg-[#1c1917]/55 animate-pulse" />
                </div>
              </div>
            ) : (
              <div className="animate-ea-fade-up flex items-center gap-2 pl-0.5 text-[11px] text-[#6e6760]">
                <div className="flex items-center gap-1 rounded-full border border-[#1c1917]/[0.08] bg-white/80 px-2.5 py-1.5">
                  <span className="ea-dot-1 h-1.5 w-1.5 rounded-full bg-[#1c1917]" />
                  <span className="ea-dot-2 h-1.5 w-1.5 rounded-full bg-[#1c1917]" />
                  <span className="ea-dot-3 h-1.5 w-1.5 rounded-full bg-[#1c1917]" />
                </div>
              </div>
            ))}

          <div ref={bottomRef} />
        </div>

        {/* Minimal Translucent Input Bar */}
        <form onSubmit={(e) => void handleSubmit(e)} className="shrink-0 px-3 pt-1.5 pb-3">
          {stagedImages.length > 0 && (
            <div className="mb-1.5 flex flex-wrap gap-1.5 px-1">
              {stagedImages.map((img, idx) => (
                <span
                  key={img.id}
                  className="inline-flex items-center gap-1 rounded-full border border-[#1c1917]/[0.12] bg-white/[0.82] py-0.5 pr-1.5 pl-0.5 text-[10.5px] text-[#1c1917]"
                >
                  <button
                    type="button"
                    onClick={() => setImagePreview({ images: stagedImages, initialIndex: idx })}
                    title={t.imagePreviewTitle}
                    className="inline-flex min-w-0 items-center gap-1 cursor-zoom-in"
                  >
                    <img
                      src={img.dataUrl}
                      alt={img.fileName}
                      className="h-4 w-4 rounded-full object-cover"
                    />
                    <span className="max-w-[90px] truncate">{img.fileName}</span>
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setStagedImages((prev) => prev.filter((x) => x.id !== img.id));
                    }}
                    className="rounded-full p-0.5 text-[#6e6760] hover:text-[#1c1917] cursor-pointer"
                  >
                    <X className="h-2.5 w-2.5" />
                  </button>
                </span>
              ))}
            </div>
          )}
          <div className="flex items-end gap-1 rounded-[18px] border border-[#1c1917]/[0.11] bg-white/[0.82] px-2 py-1.5 backdrop-blur-md transition-colors focus-within:border-[#1c1917]/35 focus-within:bg-white/[0.94]">
            <button
              type="button"
              disabled={currentBusy || isCompressingImg}
              onClick={() => imageInputRef.current?.click()}
              title={t.chatAttachImageTitle}
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[#6e6760] transition-colors hover:bg-[#1c1917]/[0.08] hover:text-[#1c1917] disabled:opacity-50 cursor-pointer"
            >
              {isCompressingImg ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <ImagePlus className="h-3.5 w-3.5" />
              )}
            </button>
            <input
              ref={imageInputRef}
              type="file"
              multiple
              accept={ACCEPTED_IMAGE_EXTENSIONS}
              onChange={(e) => {
                if (e.target.files) void handleStageImages(e.target.files);
                e.target.value = '';
              }}
              className="hidden"
            />
            {miniMode === 'home' && (
              <button
                type="button"
                disabled={currentBusy}
                onClick={toggleWebSearch}
                title={t.homeWebSearchTitle}
                aria-label={t.homeWebSearchTitle}
                aria-pressed={webSearchEnabled}
                className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full transition-colors disabled:opacity-50 cursor-pointer ${
                  webSearchEnabled
                    ? 'bg-teal-50 text-teal-800 border border-teal-600/35'
                    : 'text-[#6e6760] hover:bg-[#1c1917]/[0.08] hover:text-[#1c1917]'
                }`}
              >
                <Globe className="h-3.5 w-3.5" />
              </button>
            )}
            <textarea
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onPaste={(e) => {
                const imgs = extractClipboardImages(e.clipboardData);
                if (imgs.length > 0) {
                  e.preventDefault();
                  void handleStageImages(imgs);
                }
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  void handleSubmit();
                }
              }}
              placeholder={
                miniMode === 'home' ? t.miniChatPlaceholder : t.miniInputPlaceholder
              }
              rows={1}
              disabled={currentBusy}
              className="max-h-24 flex-1 resize-none bg-transparent px-1 py-0.5 text-[13.5px] leading-relaxed text-[#1c1917] placeholder:text-[#8c847c] focus:outline-none disabled:opacity-60"
            />
            <button
              type="button"
              disabled={currentBusy}
              onClick={toggleVoice}
              title={isListening ? t.voiceStopTitle : t.voiceStartTitle}
              className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full transition-colors cursor-pointer ${
                isListening
                  ? 'bg-rose-500 text-white animate-pulse'
                  : 'text-[#6e6760] hover:bg-[#1c1917]/[0.08] hover:text-[#1c1917]'
              }`}
            >
              {isListening ? (
                <Square className="h-2.5 w-2.5 fill-current" />
              ) : (
                <Mic className="h-3.5 w-3.5" />
              )}
            </button>
            {currentBusy ? (
              <button
                type="button"
                onClick={() => (miniMode === 'home' ? stopHomeMessage() : stopTeaching())}
                title={t.chatStop}
                aria-label={t.chatStop}
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#1c1917] text-white transition-all duration-150 hover:bg-[#332e2b] active:scale-90 cursor-pointer"
              >
                <Square className="h-2.5 w-2.5 fill-current" />
              </button>
            ) : (
              <button
                type="submit"
                disabled={(!draft.trim() && stagedImages.length === 0) || isCompressingImg}
                title={t.miniSendTitle}
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#1c1917] text-white transition-all duration-150 hover:bg-[#332e2b] active:scale-90 disabled:cursor-not-allowed disabled:bg-[#1c1917]/15 disabled:text-[#8c847c] cursor-pointer"
              >
                <ArrowUp className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </form>
      </div>
      {imagePreview && (
        <ImagePreviewModal
          images={imagePreview.images}
          initialIndex={imagePreview.initialIndex}
          compact
          onClose={() => setImagePreview(null)}
        />
      )}
    </div>
  );
}
