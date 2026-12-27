import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  ArrowUp,
  Check,
  ChevronDown,
  ImagePlus,
  Loader2,
  Mic,
  Pin,
  Square,
  X,
} from 'lucide-react';
import type { TeachingImageAttachment } from '@core/index.js';
import { useI18n } from '../../i18n/index.js';
import {
  ACCEPTED_IMAGE_EXTENSIONS,
  compressImageToDataUrl,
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

export function MiniCompanionApp() {
  const {
    initialized,
    sessions,
    activeSessionId,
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
    clearError,
  } = useAppStore();

  const [draft, setDraft] = useState('');
  const [topicMenuOpen, setTopicMenuOpen] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [stagedImages, setStagedImages] = useState<
    Array<{ id: string; fileName: string; dataUrl: string }>
  >([]);
  const [isCompressingImg, setIsCompressingImg] = useState(false);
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
      const isDark = theme === 'dark' || (theme === 'system' && Boolean(mql?.matches));
      document.documentElement.classList.toggle('dark', isDark);
      document.documentElement.style.colorScheme = isDark ? 'dark' : 'light';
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
  const prevSessionRef = useRef<string | null>(null);
  const prevMsgCountRef = useRef<number>(0);

  useEffect(() => {
    void init(getInitialSessionParam());
  }, [init]);

  useEffect(() => {
    return subscribeCrossWindowSync(() => {
      void syncFromStorage();
    });
  }, [syncFromStorage]);

  // Close topic dropdown on outside click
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
  const messages = activeSession?.brain.messages ?? [];
  const knowledgeStage = activeSession ? getKnowledgeStage(activeSession.brain) : 'blank';

  // Instant scroll to latest message on open or topic switch (no top-to-bottom drag)
  useLayoutEffect(() => {
    const currentId = activeSession?.id ?? null;
    const switched = prevSessionRef.current !== currentId;
    prevSessionRef.current = currentId;

    if (switched) {
      prevMsgCountRef.current = messages.length;
      setStagedImages([]);
      if (scrollContainerRef.current) {
        scrollContainerRef.current.scrollTop = scrollContainerRef.current.scrollHeight;
      }
    }
  }, [activeSession?.id, messages.length]);

  // Smooth scroll only when new messages arrive inside the current topic
  useEffect(() => {
    const currentId = activeSession?.id ?? null;
    const grew =
      prevSessionRef.current === currentId &&
      (messages.length > prevMsgCountRef.current || isTeaching || Boolean(streamingTeachingReply));
    prevMsgCountRef.current = messages.length;

    if (grew) {
      bottomRef.current?.scrollIntoView({ behavior: streamingTeachingReply ? 'auto' : 'smooth' });
    }
  }, [activeSession?.id, messages.length, isTeaching, streamingTeachingReply]);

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
    if ((!text && stagedImages.length === 0) || isTeaching || isCompressingImg) return;
    const imgs: TeachingImageAttachment[] | undefined =
      stagedImages.length > 0
        ? stagedImages.map(({ fileName, dataUrl }) => ({ fileName, dataUrl }))
        : undefined;
    setDraft('');
    setStagedImages([]);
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

  if (!initialized) {
    return (
      <div className="h-screen w-screen p-1.5">
        <div className="flex h-full w-full items-center justify-center rounded-[22px] border border-[#1c1917]/12 bg-[#faf6f2]/[0.76] backdrop-blur-xl">
          <Loader2 className="h-4 w-4 animate-spin text-[#6e6760]" />
        </div>
      </div>
    );
  }

  return (
    <div className="h-screen w-screen p-1.5">
      <div className="flex h-full w-full flex-col overflow-hidden rounded-[22px] border border-[#1c1917]/[0.14] bg-[#faf6f2]/[0.76] text-[#1c1917] backdrop-blur-xl shadow-[0_12px_32px_-8px_rgba(28,25,23,0.24),0_2px_8px_rgba(28,25,23,0.08)]">
        {/* Draggable Translucent Header: Topic Switcher + Close ONLY */}
        <header
          data-tauri-drag-region
          onMouseDown={handleHeaderMouseDown}
          className="relative z-20 flex shrink-0 cursor-move items-center justify-between gap-2 border-b border-[#1c1917]/[0.08] bg-white/[0.38] px-3 py-2.5 select-none"
        >
          <div ref={dropdownRef} className="relative min-w-0 flex-1">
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
                size={22}
              />
              <span className="truncate text-[13px] font-semibold tracking-tight text-[#1c1917]">
                {activeSession ? activeSession.title : t.miniFreeTalkTitle}
              </span>
              {sessions.length > 0 && (
                <ChevronDown
                  className={`h-3.5 w-3.5 shrink-0 text-[#6e6760] transition-transform duration-200 ${
                    topicMenuOpen ? 'rotate-180' : ''
                  }`}
                />
              )}
            </button>

            {topicMenuOpen && sessions.length > 0 && (
              <div className="animate-ea-modal absolute left-0 top-full mt-1.5 max-h-64 w-60 overflow-y-auto rounded-2xl border border-[#1c1917]/[0.12] bg-[#faf6f2]/[0.95] p-1.5 backdrop-blur-xl shadow-xl">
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
          </div>

          <button
            type="button"
            onClick={() => void closeDesktopMiniWindow()}
            title={t.miniCloseTitle}
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[#6e6760] transition-colors hover:bg-[#1c1917]/[0.08] hover:text-[#1c1917] active:scale-95 cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </header>

        {/* Compact Error Notice (only when an LLM call fails) */}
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
          {messages.length === 0 && !isTeaching ? (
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
            messages.map((msg) => {
              const isStudent = msg.role === 'student';
              if (isStudent) {
                return (
                  <div key={msg.id} className="animate-ea-fade-up flex flex-col items-end gap-1.5">
                    {msg.images && msg.images.length > 0 && (
                      <div className="flex max-w-[85%] flex-wrap justify-end gap-1.5">
                        {msg.images.map((img, i) => (
                          <img
                            key={i}
                            src={img.dataUrl}
                            alt={img.fileName}
                            className="h-16 w-auto max-w-[140px] rounded-xl border border-[#1c1917]/[0.12] object-cover"
                          />
                        ))}
                      </div>
                    )}
                    <div className="max-w-[85%] rounded-2xl rounded-br-md bg-[#1c1917]/[0.88] px-3 py-2 text-[13px] leading-relaxed text-white shadow-xs">
                      <p className="whitespace-pre-wrap break-words">{msg.content}</p>
                    </div>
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
          )}

          {isTeaching &&
            (streamingTeachingReply ? (
              <div className="flex justify-start">
                <div className="max-w-[88%] rounded-2xl rounded-bl-md border border-[#1c1917]/[0.08] bg-white/[0.78] px-3 py-2 text-[13px] leading-[1.65] text-[#1c1917] backdrop-blur-sm space-y-1">
                  <RichStudyText content={streamingTeachingReply} compact />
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

        {/* Minimal Translucent Input Bar: Conversation ONLY */}
        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="shrink-0 px-3 pt-1.5 pb-3"
        >
          {stagedImages.length > 0 && (
            <div className="mb-1.5 flex flex-wrap gap-1.5 px-1">
              {stagedImages.map((img) => (
                <span
                  key={img.id}
                  className="inline-flex items-center gap-1 rounded-full border border-[#1c1917]/[0.12] bg-white/[0.82] py-0.5 pr-1.5 pl-0.5 text-[10.5px] text-[#1c1917]"
                >
                  <img
                    src={img.dataUrl}
                    alt={img.fileName}
                    className="h-4 w-4 rounded-full object-cover"
                  />
                  <span className="max-w-[90px] truncate">{img.fileName}</span>
                  <button
                    type="button"
                    onClick={() => setStagedImages((prev) => prev.filter((x) => x.id !== img.id))}
                    className="rounded-full p-0.5 text-[#6e6760] hover:text-[#1c1917] cursor-pointer"
                  >
                    <X className="h-2.5 w-2.5" />
                  </button>
                </span>
              ))}
            </div>
          )}
          <div className="flex items-end gap-1.5 rounded-[18px] border border-[#1c1917]/[0.11] bg-white/[0.82] px-2.5 py-2 backdrop-blur-md transition-colors focus-within:border-[#1c1917]/35 focus-within:bg-white/[0.94]">
            <button
              type="button"
              disabled={isTeaching || isCompressingImg}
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
            <textarea
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onPaste={(e) => {
                const items = Array.from(e.clipboardData?.items ?? []);
                const imgs = items
                  .filter((it) => it.kind === 'file' && it.type.startsWith('image/'))
                  .map((it) => it.getAsFile())
                  .filter((f): f is File => Boolean(f));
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
              placeholder={t.miniInputPlaceholder}
              rows={1}
              disabled={isTeaching}
              className="max-h-24 flex-1 resize-none bg-transparent py-0.5 text-[13.5px] leading-relaxed text-[#1c1917] placeholder:text-[#8c847c] focus:outline-none disabled:opacity-60"
            />
            <button
              type="button"
              disabled={isTeaching}
              onClick={toggleVoice}
              title={isListening ? t.voiceStopTitle : t.voiceStartTitle}
              className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full transition-colors cursor-pointer ${
                isListening
                  ? 'bg-rose-500 text-white animate-pulse'
                  : 'text-[#6e6760] hover:bg-[#1c1917]/[0.08] hover:text-[#1c1917]'
              }`}
            >
              {isListening ? <Square className="h-2.5 w-2.5 fill-current" /> : <Mic className="h-3.5 w-3.5" />}
            </button>
            {isTeaching ? (
              <button
                type="button"
                onClick={stopTeaching}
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
    </div>
  );
}
