import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  ArrowUp,
  Check,
  ClipboardCheck,
  Copy,
  CornerDownRight,
  FileText,
  ImagePlus,
  Loader2,
  Mic,
  Network,
  Paperclip,
  Plus,
  RotateCcw,
  Square,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type {
  ApprenticeEmotion,
  ConceptNode,
  KnowledgeGap,
  LearnedRule,
  ParsedDocumentDraft,
  SessionMode,
  TeachingImageAttachment,
  TeachingMessage,
} from '@core/index.js';
import {
  ACCEPTED_DOCUMENT_EXTENSIONS,
  parseUploadedFile,
} from '../../core/documents/parser.js';
import { useI18n } from '../../i18n/index.js';
import {
  ACCEPTED_IMAGE_EXTENSIONS,
  compressImageToDataUrl,
  extractClipboardImages,
  isSupportedImageFile,
} from '../../platform/image.js';
import {
  isSpeechSynthesisSupported,
  speakText,
  startVoiceDictation,
  stopSpeaking,
  type VoiceDictationController,
} from '../../platform/speech.js';
import { useMobileComposerLift } from '../../hooks/useMobileComposerLift.js';
import type { QuickPromptChip } from '../../presets/index.js';
import {
  ApprenticeMark,
  type KnowledgeStage,
} from '../ApprenticeAvatar/ApprenticeAvatar.js';
import { RichStudyText } from '../RichText/RichStudyText.js';
import { ImagePreviewModal, type PreviewImageItem } from '../Common/ImagePreviewModal.js';

interface ChatPanelProps {
  sessionId: string;
  sessionMode?: SessionMode;
  apprenticeName: string;
  emotion: ApprenticeEmotion;
  knowledgeStage: KnowledgeStage;
  readyForExam?: boolean;
  messages: TeachingMessage[];
  gaps: KnowledgeGap[];
  concepts?: ConceptNode[];
  rules?: LearnedRule[];
  draftText: string;
  isTeaching: boolean;
  streamingReply?: string;
  highlightedMessageId: string | null;
  starterPrompts: QuickPromptChip[];
  brainPanelOpen: boolean;
  ttsVoiceURI?: string;
  ttsRate?: number;
  onDraftChange: (text: string) => void;
  onSend: (text: string, images?: TeachingImageAttachment[]) => void;
  onStop?: () => void;
  onAttachDocuments?: (drafts: ParsedDocumentDraft[]) => Promise<void>;
  onInspectBrainNode?: (nodeId?: string) => void;
  onClearHighlight: () => void;
  onGoToExam: () => void;
  onOpenNewModal: () => void;
  onToggleBrainPanel: () => void;
}

export function ChatPanel({
  sessionId,
  sessionMode = 'structured',
  apprenticeName,
  emotion,
  knowledgeStage,
  readyForExam = false,
  messages,
  gaps,
  concepts = [],
  rules = [],
  draftText,
  isTeaching,
  streamingReply = '',
  highlightedMessageId,
  starterPrompts,
  brainPanelOpen,
  ttsVoiceURI,
  ttsRate,
  onDraftChange,
  onSend,
  onStop,
  onAttachDocuments,
  onInspectBrainNode,
  onClearHighlight,
  onGoToExam,
  onOpenNewModal,
  onToggleBrainPanel,
}: ChatPanelProps) {
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const msgRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const docFileInputRef = useRef<HTMLInputElement | null>(null);
  const imageFileInputRef = useRef<HTMLInputElement | null>(null);
  const prevSessionRef = useRef<string | null>(null);
  const prevMsgCountRef = useRef<number>(messages.length);
  const [isParsingDoc, setIsParsingDoc] = useState(false);
  const [isCompressingImg, setIsCompressingImg] = useState(false);
  const [stagedImages, setStagedImages] = useState<
    Array<{ id: string; fileName: string; dataUrl: string }>
  >([]);
  const [imagePreview, setImagePreview] = useState<{
    images: PreviewImageItem[];
    initialIndex: number;
  } | null>(null);
  const [docError, setDocError] = useState<string | null>(null);
  const [isDraggingDoc, setIsDraggingDoc] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [ttsEnabled, setTtsEnabled] = useState(false);
  const [copiedMsgId, setCopiedMsgId] = useState<string | null>(null);
  const copyTimerRef = useRef<number | null>(null);
  const voiceCtrlRef = useRef<VoiceDictationController | null>(null);
  const draftRef = useRef(draftText);
  const lastSpokenIdRef = useRef<string | null>(null);
  const emptyStageRef = useRef<HTMLDivElement | null>(null);
  const emptyComposerWrapRef = useRef<HTMLDivElement | null>(null);
  const activeStageRef = useRef<HTMLDivElement | null>(null);
  const activeComposerWrapRef = useRef<HTMLDivElement | null>(null);
  draftRef.current = draftText;
  const { lang, t } = useI18n();

  const handleCopyMessage = async (msgId: string, content: string) => {
    try {
      await navigator.clipboard.writeText(content);
    } catch {
      try {
        const ta = document.createElement('textarea');
        ta.value = content;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      } catch {
        return;
      }
    }
    setCopiedMsgId(msgId);
    if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
    copyTimerRef.current = window.setTimeout(() => {
      copyTimerRef.current = null;
      setCopiedMsgId((prev) => (prev === msgId ? null : prev));
    }, 1600);
  };

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
    };
  }, []);

  const isEmptyState = messages.length === 0 && !isTeaching;

  useMobileComposerLift({
    stageRef: emptyStageRef,
    targetRef: emptyComposerWrapRef,
    paddingRef: emptyStageRef,
    enabled: isEmptyState,
  });

  useMobileComposerLift({
    stageRef: activeStageRef,
    targetRef: activeComposerWrapRef,
    paddingRef: activeComposerWrapRef,
    enabled: !isEmptyState,
  });

  useEffect(() => {
    if (isSpeechSynthesisSupported()) {
      void window.speechSynthesis.getVoices();
    }
    return () => {
      voiceCtrlRef.current?.stop();
      stopSpeaking();
    };
  }, []);

  // Automatically read aloud new apprentice replies when TTS mode is enabled
  useEffect(() => {
    if (!ttsEnabled) {
      stopSpeaking();
      return;
    }
    const latest = messages[messages.length - 1];
    if (latest && latest.role === 'apprentice' && latest.id !== lastSpokenIdRef.current) {
      lastSpokenIdRef.current = latest.id;
      speakText(latest.content, lang, { voiceURI: ttsVoiceURI, rate: ttsRate });
    }
  }, [messages, ttsEnabled, lang, ttsVoiceURI, ttsRate]);

  // Instant jump to the latest message BEFORE paint on mount or session switch (no top-to-bottom drag)
  useLayoutEffect(() => {
    const isSessionSwitch = prevSessionRef.current !== sessionId;
    prevSessionRef.current = sessionId;

    if (isSessionSwitch) {
      prevMsgCountRef.current = messages.length;
      if (!highlightedMessageId && scrollContainerRef.current) {
        scrollContainerRef.current.scrollTop = scrollContainerRef.current.scrollHeight;
      }
    }
  }, [sessionId, messages.length, highlightedMessageId]);

  // Smooth scroll only when jumping to a traceback target
  useEffect(() => {
    if (highlightedMessageId && msgRefs.current[highlightedMessageId]) {
      msgRefs.current[highlightedMessageId]?.scrollIntoView({
        behavior: 'smooth',
        block: 'center',
      });
    }
  }, [highlightedMessageId]);

  // Smooth scroll only when new messages arrive inside the same session
  useEffect(() => {
    const grewInSameSession =
      prevSessionRef.current === sessionId &&
      (messages.length > prevMsgCountRef.current || isTeaching || Boolean(streamingReply));
    prevMsgCountRef.current = messages.length;

    if (grewInSameSession && !highlightedMessageId) {
      bottomRef.current?.scrollIntoView({ behavior: streamingReply ? 'auto' : 'smooth' });
    }
  }, [sessionId, messages.length, isTeaching, streamingReply, highlightedMessageId]);

  const toggleVoice = () => {
    if (isListening) {
      voiceCtrlRef.current?.stop();
      voiceCtrlRef.current = null;
      setIsListening(false);
      return;
    }
    setDocError(null);
    const ctrl = startVoiceDictation({
      lang,
      onFinalSegment: (seg) => {
        const cur = draftRef.current.trim();
        onDraftChange(cur ? `${cur} ${seg}` : seg);
      },
      onEnd: () => {
        setIsListening(false);
        voiceCtrlRef.current = null;
      },
      onError: (msg) => {
        setDocError(msg);
        setIsListening(false);
        voiceCtrlRef.current = null;
      },
    });
    if (ctrl) {
      voiceCtrlRef.current = ctrl;
      setIsListening(true);
    }
  };

  useEffect(() => {
    setStagedImages([]);
    setDocError(null);
  }, [sessionId]);

  const handleStageImages = async (fileList: FileList | File[]) => {
    const arr = Array.from(fileList).filter((f) => isSupportedImageFile(f));
    if (arr.length === 0) return;
    setIsCompressingImg(true);
    setDocError(null);
    const added: Array<{ id: string; fileName: string; dataUrl: string }> = [];
    const errors: string[] = [];
    for (const f of arr) {
      try {
        const dataUrl = await compressImageToDataUrl(f);
        added.push({
          id: `timg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          fileName: f.name || 'image.png',
          dataUrl,
        });
      } catch (err) {
        errors.push(err instanceof Error ? err.message : String(err));
      }
    }
    if (added.length > 0) setStagedImages((prev) => [...prev, ...added]);
    if (errors.length > 0) setDocError(errors.join('；'));
    setIsCompressingImg(false);
  };

  const handleSubmit = (e?: React.FormEvent) => {
    e?.preventDefault();
    if (isListening) {
      voiceCtrlRef.current?.stop();
      voiceCtrlRef.current = null;
      setIsListening(false);
    }
    if ((!draftText.trim() && stagedImages.length === 0) || isTeaching || isCompressingImg) return;
    const imagesPayload: TeachingImageAttachment[] | undefined =
      stagedImages.length > 0
        ? stagedImages.map(({ fileName, dataUrl }) => ({ fileName, dataUrl }))
        : undefined;
    setStagedImages([]);
    onSend(draftText, imagesPayload);
  };

  const handleQuickAnswer = (question: string) => {
    const prefix = t.chatQuickAnswerPrefix(question);
    onDraftChange(prefix);
    requestAnimationFrame(() => {
      const el = textareaRef.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(prefix.length, prefix.length);
    });
  };

  const handleAttachFiles = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList);
    if (files.length === 0) return;

    const imageFiles = files.filter((f) => isSupportedImageFile(f));
    const docFiles = files.filter((f) => !isSupportedImageFile(f));

    if (imageFiles.length > 0) {
      await handleStageImages(imageFiles);
    }

    if (docFiles.length === 0 || !onAttachDocuments) return;

    setIsParsingDoc(true);
    setDocError(null);
    const drafts: ParsedDocumentDraft[] = [];
    const errors: string[] = [];

    for (const file of docFiles) {
      try {
        drafts.push(await parseUploadedFile(file));
      } catch (err) {
        errors.push(err instanceof Error ? err.message : String(err));
      }
    }

    if (drafts.length > 0) {
      await onAttachDocuments(drafts);
    }
    if (errors.length > 0) {
      setDocError(errors.join('；'));
    }
    setIsParsingDoc(false);
  };

  const isFreeTalk = sessionMode === 'freetalk';
  const gapById = new Map(gaps.map((g) => [g.id, g]));
  const conceptById = new Map(concepts.map((c) => [c.id, c]));
  void rules;

  const renderFloatingComposer = (centered: boolean) => (
    <form
      onSubmit={handleSubmit}
      className={`w-full rounded-[22px] bg-white px-3.5 pt-2.5 pb-2 copilot-composer-shadow ${
        centered ? 'max-w-[640px]' : 'max-w-[720px]'
      }`}
    >
      {docError && (
        <div className="mb-2 flex items-center justify-between gap-2 rounded-xl border border-rose-200 bg-rose-50/70 px-3 py-1 text-[11px] text-rose-700">
          <span>{docError}</span>
          <button
            type="button"
            onClick={() => setDocError(null)}
            className="rounded p-0.5 text-rose-500 hover:bg-rose-100 cursor-pointer"
          >
            <X className="h-3 w-3" />
          </button>
        </div>
      )}

      {stagedImages.length > 0 && (
        <div className="mb-2 flex flex-wrap gap-1.5">
          {stagedImages.map((img, idx) => (
            <span
              key={img.id}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#e7e0d9] bg-[#faf6f2] py-0.5 pr-2 pl-1 text-[11px] font-medium text-[#1c1917]"
            >
              <button
                type="button"
                onClick={() => setImagePreview({ images: stagedImages, initialIndex: idx })}
                title={t.imagePreviewTitle}
                className="inline-flex min-w-0 items-center gap-1.5 cursor-zoom-in"
              >
                <img
                  src={img.dataUrl}
                  alt={img.fileName}
                  className="h-5 w-5 rounded-full object-cover"
                />
                <span className="max-w-[140px] truncate">{img.fileName}</span>
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setStagedImages((prev) => prev.filter((x) => x.id !== img.id));
                }}
                className="rounded-full p-0.5 text-[#9b938b] hover:bg-[#e8e1da] hover:text-[#1c1917] cursor-pointer"
              >
                <X className="h-3 w-3" />
              </button>
            </span>
          ))}
        </div>
      )}

      <textarea
        ref={textareaRef}
        value={draftText}
        onChange={(e) => onDraftChange(e.target.value)}
        onPaste={(e) => {
          const imgFiles = extractClipboardImages(e.clipboardData);
          if (imgFiles.length > 0) {
            e.preventDefault();
            void handleStageImages(imgFiles);
          }
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            handleSubmit();
          }
        }}
        placeholder={
          isFreeTalk
            ? t.chatPlaceholderFreeTalk(apprenticeName)
            : t.chatPlaceholderStructured(apprenticeName)
        }
        rows={centered ? 2 : 1}
        disabled={isTeaching}
        className="w-full max-h-[44px] resize-none bg-transparent px-1 text-[14.5px] leading-[1.35] text-[#1c1917] placeholder:text-[#9b938b] focus:outline-none disabled:opacity-60"
      />

      <div className="mt-1.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onOpenNewModal}
            title={t.chatNewTopicTitle}
            className="flex h-8 w-8 items-center justify-center rounded-full border border-[#e7e0d9] bg-white text-[#44403c] transition-all duration-200 hover:bg-[#f5f0eb] hover:text-[#1c1917] active:scale-95 cursor-pointer"
          >
            <Plus className="h-4 w-4" />
          </button>

          <button
            type="button"
            disabled={isCompressingImg || isTeaching}
            onClick={() => imageFileInputRef.current?.click()}
            title={t.chatAttachImageTitle}
            className="flex h-8 w-8 items-center justify-center rounded-full border border-[#e7e0d9] bg-white text-[#44403c] transition-all duration-200 hover:bg-[#f5f0eb] hover:text-[#1c1917] active:scale-95 disabled:opacity-50 cursor-pointer"
          >
            {isCompressingImg ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <ImagePlus className="h-3.5 w-3.5" />
            )}
          </button>
          <input
            ref={imageFileInputRef}
            type="file"
            multiple
            accept={ACCEPTED_IMAGE_EXTENSIONS}
            onChange={(e) => {
              if (e.target.files) void handleStageImages(e.target.files);
              e.target.value = '';
            }}
            className="hidden"
          />

          {onAttachDocuments && (
            <>
              <button
                type="button"
                disabled={isParsingDoc}
                onClick={() => docFileInputRef.current?.click()}
                title={t.chatAttachDocTitle}
                className="flex h-8 w-8 items-center justify-center rounded-full border border-[#e7e0d9] bg-white text-[#44403c] transition-all duration-200 hover:bg-[#f5f0eb] hover:text-[#1c1917] active:scale-95 disabled:opacity-50 cursor-pointer"
              >
                {isParsingDoc ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Paperclip className="h-3.5 w-3.5" />
                )}
              </button>
              <input
                ref={docFileInputRef}
                type="file"
                multiple
                accept={ACCEPTED_DOCUMENT_EXTENSIONS}
                onChange={(e) => {
                  if (e.target.files) void handleAttachFiles(e.target.files);
                  e.target.value = '';
                }}
                className="hidden"
              />
            </>
          )}

          <button
            type="button"
            onClick={onGoToExam}
            className={`inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-all duration-200 active:scale-[0.97] cursor-pointer ${
              !centered && readyForExam
                ? 'border-[#1c1917] bg-[#1c1917] text-white hover:bg-[#332e2b]'
                : 'border-[#e7e0d9] bg-white text-[#3f3a36] hover:border-[#1c1917] hover:text-[#1c1917]'
            }`}
          >
            <ClipboardCheck className="h-3.5 w-3.5" />
            {t.chatBlindExam}
          </button>

          {!brainPanelOpen && (
            <button
              type="button"
              onClick={onToggleBrainPanel}
              className="hidden sm:inline-flex h-8 items-center gap-1.5 rounded-full border border-[#e7e0d9] bg-white px-3 text-xs font-medium text-[#3f3a36] transition-all duration-200 hover:border-[#1c1917] hover:text-[#1c1917] active:scale-[0.97] cursor-pointer"
            >
              <Network className="h-3.5 w-3.5" />
              {t.chatBrainGraph}
            </button>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={isTeaching}
            onClick={toggleVoice}
            title={isListening ? t.voiceStopTitle : t.voiceStartTitle}
            className={`flex h-8 w-8 items-center justify-center rounded-full border transition-all duration-200 active:scale-95 disabled:opacity-50 cursor-pointer ${
              isListening
                ? 'border-rose-500 bg-rose-50 text-rose-600 animate-pulse'
                : 'border-[#e7e0d9] bg-white text-[#44403c] hover:bg-[#f5f0eb] hover:text-[#1c1917]'
            }`}
          >
            {isListening ? <Square className="h-3 w-3 fill-current" /> : <Mic className="h-3.5 w-3.5" />}
          </button>

          {isSpeechSynthesisSupported() && (
            <button
              type="button"
              onClick={() => {
                const next = !ttsEnabled;
                setTtsEnabled(next);
                if (!next) stopSpeaking();
                else {
                  const lastApprentice = [...messages].reverse().find((m) => m.role === 'apprentice');
                  if (lastApprentice) {
                    lastSpokenIdRef.current = lastApprentice.id;
                    speakText(lastApprentice.content, lang, {
                      voiceURI: ttsVoiceURI,
                      rate: ttsRate,
                    });
                  }
                }
              }}
              title={ttsEnabled ? t.ttsOnTitle : t.ttsOffTitle}
              className={`flex h-8 w-8 items-center justify-center rounded-full border transition-all duration-200 active:scale-95 cursor-pointer ${
                ttsEnabled
                  ? 'border-[#1c1917] bg-[#1c1917] text-white'
                  : 'border-[#e7e0d9] bg-white text-[#44403c] hover:bg-[#f5f0eb] hover:text-[#1c1917]'
              }`}
            >
              {ttsEnabled ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
            </button>
          )}

          {isTeaching && onStop ? (
            <button
              type="button"
              onClick={onStop}
              title={t.chatStop}
              aria-label={t.chatStop}
              className="flex h-8 w-8 items-center justify-center rounded-full bg-[#1c1917] text-white transition-all duration-200 hover:bg-[#332e2b] active:scale-90 cursor-pointer"
            >
              <Square className="h-3 w-3 fill-current" />
            </button>
          ) : (
            <button
              type="submit"
              disabled={(!draftText.trim() && stagedImages.length === 0) || isTeaching || isCompressingImg}
              title={t.chatSendTitle}
              className="flex h-8 w-8 items-center justify-center rounded-full bg-[#1c1917] text-white transition-all duration-200 hover:bg-[#332e2b] active:scale-90 disabled:cursor-not-allowed disabled:bg-[#e7e0d9] disabled:text-[#a8a29e] cursor-pointer"
            >
              {isTeaching ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArrowUp className="h-4 w-4" />}
            </button>
          )}
        </div>
      </div>
    </form>
  );

  const renderImagePreviewModal = () =>
    imagePreview ? (
      <ImagePreviewModal
        images={imagePreview.images}
        initialIndex={imagePreview.initialIndex}
        onClose={() => setImagePreview(null)}
      />
    ) : null;

  // Empty state: Copilot centered calm landing canvas with staggered reveal
  if (isEmptyState) {
    return (
      <div
        ref={emptyStageRef}
        onDragOver={(e) => {
          if (e.dataTransfer.types.includes('Files')) {
            e.preventDefault();
            setIsDraggingDoc(true);
          }
        }}
        onDragLeave={(e) => {
          if (e.currentTarget === e.target) setIsDraggingDoc(false);
        }}
        onDrop={(e) => {
          if (!e.dataTransfer.files?.length) return;
          e.preventDefault();
          setIsDraggingDoc(false);
          void handleAttachFiles(e.dataTransfer.files);
        }}
        className="relative flex min-h-0 flex-1 flex-col items-center justify-between overflow-y-auto px-5 pt-6 pb-[68px] md:py-8"
      >
        {isDraggingDoc && (
          <div className="pointer-events-none absolute inset-3 z-30 flex items-center justify-center rounded-3xl border-2 border-dashed border-[#1c1917] bg-[#faf6f2]/90 backdrop-blur-xs">
            <span className="inline-flex items-center gap-2 rounded-full bg-[#1c1917] px-4 py-2 text-xs font-medium text-white">
              <FileText className="h-3.5 w-3.5" />
              {t.chatDropImageOverlay(apprenticeName)}
            </span>
          </div>
        )}
        <div
          ref={emptyComposerWrapRef}
          className="my-auto flex w-full max-w-[680px] flex-col items-center will-change-transform"
        >
          <div className="animate-ea-fade-up flex flex-col items-center">
            <div className="mb-3 animate-ea-float">
              <ApprenticeMark emotion={emotion} stage={knowledgeStage} size={52} />
            </div>
            <h2 className="mb-7 text-center text-2xl font-semibold tracking-tight text-[#1c1917]">
              {isFreeTalk
                ? t.chatEmptyFreeTalk(apprenticeName)
                : t.chatEmptyStructured(apprenticeName)}
            </h2>
          </div>

          <div className="animate-ea-fade-up flex w-full justify-center" style={{ animationDelay: '60ms' }}>
            {renderFloatingComposer(true)}
          </div>

          {(!isFreeTalk || starterPrompts.length > 0) && (
            <div
              className="animate-ea-fade-up mt-6 flex max-w-[620px] flex-wrap justify-center gap-2"
              style={{ animationDelay: '120ms' }}
            >
              {starterPrompts.map((chip) => (
                <button
                  key={chip.label}
                  type="button"
                  onClick={() => {
                    onDraftChange(chip.text);
                    textareaRef.current?.focus();
                  }}
                  className="rounded-xl border border-[#e7e0d9] bg-white/95 px-3.5 py-2 text-xs font-medium text-[#3f3a36] copilot-card-shadow transition-all duration-200 hover:-translate-y-[1px] hover:border-[#cfc6bd] hover:bg-white active:scale-[0.98] cursor-pointer"
                >
                  {chip.label}
                </button>
              ))}

              {!isFreeTalk && (
                <button
                  type="button"
                  onClick={onGoToExam}
                  className="rounded-xl border border-[#e7e0d9] bg-white/95 px-3.5 py-2 text-xs font-medium text-[#3f3a36] copilot-card-shadow transition-all duration-200 hover:-translate-y-[1px] hover:border-[#cfc6bd] hover:bg-white active:scale-[0.98] cursor-pointer"
                >
                  {t.chatGoExamDirect}
                </button>
              )}
            </div>
          )}
        </div>
        {renderImagePreviewModal()}
      </div>
    );
  }

  // Active conversation: Copilot editorial reading stream + pinned floating composer
  return (
    <div
      ref={activeStageRef}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('Files')) {
          e.preventDefault();
          setIsDraggingDoc(true);
        }
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setIsDraggingDoc(false);
      }}
      onDrop={(e) => {
        if (!e.dataTransfer.files?.length) return;
        e.preventDefault();
        setIsDraggingDoc(false);
        void handleAttachFiles(e.dataTransfer.files);
      }}
      className="relative flex min-h-0 min-w-0 w-full flex-1 flex-col overflow-hidden"
    >
      {isDraggingDoc && (
        <div className="pointer-events-none absolute inset-3 z-30 flex items-center justify-center rounded-3xl border-2 border-dashed border-[#1c1917] bg-[#faf6f2]/90 backdrop-blur-xs">
          <span className="inline-flex items-center gap-2 rounded-full bg-[#1c1917] px-4 py-2 text-xs font-medium text-white">
            <FileText className="h-3.5 w-3.5" />
            {t.chatDropImageOverlay(apprenticeName)}
          </span>
        </div>
      )}
      {highlightedMessageId && (
        <div className="animate-ea-fade-up border-b border-[#e7e0d9] bg-white/90 px-5 py-2">
          <div className="mx-auto flex max-w-[720px] items-center justify-between gap-2 text-xs text-[#1c1917]">
            <div className="flex items-center gap-2">
              <span className="h-2 w-2 rounded-full bg-rose-600 animate-pulse" />
              <span>{t.chatTracebackBanner}</span>
            </div>
            <button
              type="button"
              onClick={onClearHighlight}
              className="rounded-md p-1 text-[#78716c] transition-colors hover:bg-[#f3eeea] hover:text-[#1c1917] cursor-pointer"
              title={t.chatCloseTip}
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      <div ref={scrollContainerRef} className="min-h-0 min-w-0 w-full flex-1 overflow-x-hidden overflow-y-auto px-4 py-6 sm:px-5">
        <div className="mx-auto w-full min-w-0 max-w-[720px] space-y-7">
          {messages.map((msg, idx) => {
            const isStudent = msg.role === 'student';
            const isHighlighted = highlightedMessageId === msg.id;
            const isLatestApprentice = !isStudent && idx === messages.length - 1;

            if (isStudent) {
              return (
                <div
                  key={msg.id}
                  ref={(el) => {
                    msgRefs.current[msg.id] = el;
                  }}
                  className="animate-ea-fade-up flex min-w-0 flex-col items-end gap-1.5"
                >
                  {msg.images && msg.images.length > 0 && (
                    <div className="flex max-w-[85%] flex-wrap justify-end gap-2">
                      {msg.images.map((img, i) => (
                        <button
                          key={i}
                          type="button"
                          onClick={() =>
                            setImagePreview({ images: msg.images!, initialIndex: i })
                          }
                          title={t.imagePreviewTitle}
                          aria-label={img.fileName || t.imagePreviewTitle}
                          className="overflow-hidden rounded-xl border border-[#e7e0d9] bg-white shadow-xs transition-transform hover:scale-[1.02] cursor-zoom-in"
                        >
                          <img
                            src={img.dataUrl}
                            alt={img.fileName}
                            className="h-24 w-auto max-w-[180px] object-cover"
                          />
                        </button>
                      ))}
                    </div>
                  )}
                  <div
                    className={`min-w-0 max-w-[85%] overflow-hidden rounded-2xl px-4 py-3 text-[14.5px] leading-relaxed text-[#1c1917] transition-all duration-300 ${
                      isHighlighted
                        ? 'animate-ea-traceback border border-rose-300 border-l-4 border-l-rose-600 bg-white'
                        : 'bg-[#efeae4]'
                    }`}
                  >
                    <RichStudyText content={msg.content} compact />

                    {isHighlighted && (
                      <div className="animate-ea-fade-in mt-2.5 flex items-center justify-between gap-3 border-t border-[#f0e6e4] pt-2 text-xs">
                        <span className="font-medium text-rose-700">
                          {t.chatTracebackBubbleTag}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            onDraftChange(t.chatTracebackFixPrefix);
                            textareaRef.current?.focus();
                          }}
                          className="rounded-lg bg-[#1c1917] px-2.5 py-1 text-[11px] font-medium text-white transition-all hover:bg-[#332e2b] active:scale-95 cursor-pointer"
                        >
                          {t.chatTracebackFixBtn}
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              );
            }

            const messageOpenGaps: KnowledgeGap[] = !isLatestApprentice
              ? []
              : msg.gapIds !== undefined
                ? msg.gapIds
                    .map((id) => gapById.get(id))
                    .filter((g): g is KnowledgeGap => Boolean(g && !g.resolved))
                : gaps.filter((g) => !g.resolved).slice(-1);

            return (
              <div
                key={msg.id}
                ref={(el) => {
                  msgRefs.current[msg.id] = el;
                }}
                className="animate-ea-fade-up space-y-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <ApprenticeMark emotion={emotion} stage={knowledgeStage} size={26} />
                    <span className="text-xs font-semibold text-[#1c1917]">{apprenticeName}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleCopyMessage(msg.id, msg.content)}
                    title={copiedMsgId === msg.id ? t.chatCopied : t.chatCopy}
                    aria-label={copiedMsgId === msg.id ? t.chatCopied : t.chatCopy}
                    className="inline-flex h-6 w-6 items-center justify-center rounded-md text-[#9b938b] transition-colors hover:bg-[#efeae4] hover:text-[#1c1917] cursor-pointer"
                  >
                    {copiedMsgId === msg.id ? (
                      <Check className="h-3.5 w-3.5 text-emerald-700" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                  </button>
                </div>

                <div className="min-w-0 w-full pl-8 text-[15px] leading-[1.75] text-[#292524]">
                  <RichStudyText content={msg.content} compact />

                  {msg.brainDiff && (
                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                      {msg.brainDiff.addedConceptIds.length > 0 && (
                        <button
                          type="button"
                          onClick={() => onInspectBrainNode?.(msg.brainDiff!.addedConceptIds[0])}
                          className="inline-flex items-center gap-1 rounded-full border border-[#e7e0d9] bg-white px-2 py-0.5 text-[10.5px] font-medium text-[#57534e] transition-colors hover:border-[#1c1917] hover:text-[#1c1917] cursor-pointer"
                        >
                          <Network className="h-2.5 w-2.5 text-amber-600" />
                          {msg.brainDiff.addedConceptIds.length === 1 &&
                          conceptById.get(msg.brainDiff.addedConceptIds[0])
                            ? `+ ${conceptById.get(msg.brainDiff.addedConceptIds[0])!.label}`
                            : t.brainDiffAddedConcept(msg.brainDiff.addedConceptIds.length)}
                        </button>
                      )}
                      {msg.brainDiff.updatedConceptIds.length > 0 && (
                        <button
                          type="button"
                          onClick={() => onInspectBrainNode?.(msg.brainDiff!.updatedConceptIds[0])}
                          className="inline-flex items-center gap-1 rounded-full border border-[#e7e0d9] bg-[#faf6f2] px-2 py-0.5 text-[10.5px] font-medium text-[#6e6760] transition-colors hover:border-[#1c1917] hover:text-[#1c1917] cursor-pointer"
                        >
                          {t.brainDiffUpdatedConcept(msg.brainDiff.updatedConceptIds.length)}
                        </button>
                      )}
                      {msg.brainDiff.addedRuleIds.length > 0 && (
                        <button
                          type="button"
                          onClick={() => onInspectBrainNode?.(msg.brainDiff!.addedRuleIds[0])}
                          className="inline-flex items-center gap-1 rounded-full border border-[#e7e0d9] bg-white px-2 py-0.5 text-[10.5px] font-medium text-[#57534e] transition-colors hover:border-[#1c1917] hover:text-[#1c1917] cursor-pointer"
                        >
                          {t.brainDiffAddedRule(msg.brainDiff.addedRuleIds.length)}
                        </button>
                      )}
                      {msg.brainDiff.updatedRuleIds.length > 0 && (
                        <button
                          type="button"
                          onClick={() => onInspectBrainNode?.(msg.brainDiff!.updatedRuleIds[0])}
                          className="inline-flex items-center gap-1 rounded-full border border-[#e7e0d9] bg-[#faf6f2] px-2 py-0.5 text-[10.5px] font-medium text-[#6e6760] transition-colors hover:border-[#1c1917] hover:text-[#1c1917] cursor-pointer"
                        >
                          {t.brainDiffUpdatedRule(msg.brainDiff.updatedRuleIds.length)}
                        </button>
                      )}
                      {msg.brainDiff.removedRuleIds.length > 0 && (
                        <button
                          type="button"
                          onClick={() => onInspectBrainNode?.()}
                          className="inline-flex items-center gap-1 rounded-full border border-rose-200 bg-rose-50 px-2 py-0.5 text-[10.5px] font-medium text-rose-700 transition-colors hover:border-rose-300 cursor-pointer"
                        >
                          {t.brainDiffRemovedRule(msg.brainDiff.removedRuleIds.length)}
                        </button>
                      )}
                      {msg.brainDiff.resolvedGapCount > 0 && (
                        <button
                          type="button"
                          onClick={() => onInspectBrainNode?.()}
                          className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10.5px] font-medium text-emerald-700 transition-colors hover:border-emerald-300 cursor-pointer"
                        >
                          <Check className="h-2.5 w-2.5" />
                          {t.brainDiffResolvedGap(msg.brainDiff.resolvedGapCount)}
                        </button>
                      )}
                    </div>
                  )}

                  {messageOpenGaps.length > 0 && (
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      {messageOpenGaps.map((gap) => (
                        <button
                          key={gap.id}
                          type="button"
                          disabled={isTeaching}
                          onClick={() => handleQuickAnswer(gap.question)}
                          title={gap.question}
                          className="group inline-flex max-w-full items-center gap-1.5 rounded-xl border border-[#e7e0d9] bg-white px-3 py-1.5 text-left text-xs font-medium text-[#3f3a36] copilot-card-shadow transition-all duration-200 hover:-translate-y-[1px] hover:border-[#1c1917] hover:text-[#1c1917] active:scale-[0.98] disabled:opacity-50 cursor-pointer"
                        >
                          <CornerDownRight className="h-3.5 w-3.5 shrink-0 text-[#9b938b] transition-colors group-hover:text-[#1c1917]" />
                          <span className="truncate">{t.chatQuickAnswerBtn(gap.question)}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            );
          })}

          {isTeaching &&
            (streamingReply ? (
              <div className="space-y-2.5">
                <div className="flex items-center gap-2">
                  <ApprenticeMark emotion={emotion} stage={knowledgeStage} size={26} />
                  <span className="text-xs font-semibold text-[#1c1917]">{apprenticeName}</span>
                </div>
                <div className="min-w-0 w-full pl-8 space-y-1.5 text-[15px] leading-[1.75] text-[#292524]">
                  <RichStudyText content={streamingReply} compact />
                  <span className="inline-block h-1.5 w-1.5 rounded-full bg-[#1c1917]/60 animate-pulse" />
                </div>
              </div>
            ) : (
              <div className="animate-ea-fade-up flex items-center gap-2.5 pl-1 text-xs text-[#78716c]">
                <div className="flex items-center gap-1 rounded-full border border-[#e7e0d9] bg-white px-2.5 py-1.5">
                  <span className="ea-dot-1 h-1.5 w-1.5 rounded-full bg-[#1c1917]" />
                  <span className="ea-dot-2 h-1.5 w-1.5 rounded-full bg-[#1c1917]" />
                  <span className="ea-dot-3 h-1.5 w-1.5 rounded-full bg-[#1c1917]" />
                </div>
                <span>
                  {isFreeTalk
                    ? t.chatThinkingFreeTalk(apprenticeName)
                    : t.chatThinkingStructured(apprenticeName)}
                </span>
              </div>
            ))}

          <div ref={bottomRef} />
        </div>
      </div>

      {/* Bottom pinned floating composer */}
      <div
        ref={activeComposerWrapRef}
        className="shrink-0 bg-gradient-to-t from-[#faf6f2] via-[#faf6f2] to-transparent px-5 pt-2 pb-[68px] md:pb-4 will-change-transform"
      >
        <div className="mx-auto flex max-w-[720px] flex-col items-center gap-2.5">
          {starterPrompts.length > 0 && (
            <div className="flex w-full flex-wrap items-center gap-1.5">
              {starterPrompts.map((chip) => (
                <button
                  key={chip.label}
                  type="button"
                  disabled={isTeaching}
                  onClick={() => {
                    onDraftChange(chip.text);
                    textareaRef.current?.focus();
                  }}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#e7e0d9] bg-white/85 px-2.5 py-1 text-[11px] font-medium text-[#57534e] transition-all duration-200 hover:-translate-y-[0.5px] hover:border-[#cfc6bd] hover:bg-white hover:text-[#1c1917] active:scale-[0.98] cursor-pointer disabled:opacity-50"
                >
                  <RotateCcw className="h-3 w-3 text-[#9b938b]" />
                  {chip.label}
                </button>
              ))}
            </div>
          )}
          {renderFloatingComposer(false)}
        </div>
      </div>

      {renderImagePreviewModal()}
    </div>
  );
}
