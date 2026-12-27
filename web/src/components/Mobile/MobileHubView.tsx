import { useMemo, useRef, useState } from 'react';
import {
  ArrowUpRight,
  BookOpen,
  Camera,
  FileOutput,
  FolderKanban,
  Layers,
  Loader2,
  Search,
  Wifi,
  X,
} from 'lucide-react';
import {
  searchKnowledgeBase,
  type Course,
  type ReferenceDocument,
  type StudyAnnotation,
  type StudyCapture,
} from '@core/index.js';
import { useI18n } from '../../i18n/index.js';
import {
  ACCEPTED_IMAGE_EXTENSIONS,
  compressImageToDataUrl,
  isSupportedImageFile,
} from '../../platform/image.js';
import type { HomeConversation, StudySession } from '../../store/db.js';

interface MobileHubViewProps {
  courses: Course[];
  documents: ReferenceDocument[];
  annotations: StudyAnnotation[];
  captures: StudyCapture[];
  sessions: StudySession[];
  conversations: HomeConversation[];
  isAnalyzingCapture?: boolean;
  syncConnected?: boolean;
  dueReviewCount?: number;
  mobileKeyboardOpen?: boolean;
  onOpenCourses: () => void;
  onOpenReader: () => void;
  onOpenReview: () => void;
  onOpenDocument: (docId: string, location?: string | null) => void;
  onOpenSession: (sessionId: string) => void;
  onOpenConversation: (convId: string) => void;
  onInspectCapture: (captureId: string) => void;
  onCaptureBoardPhoto: (params: {
    courseId: string;
    imageDataUrl: string;
    fileName?: string;
  }) => Promise<void>;
  onOpenSync: () => void;
  onOpenStudio: () => void;
}

/**
 * Android / Mobile 2-column Bento Workspace Grid + bottom global search pill
 * inspired by clean mobile launcher ergonomics.
 */
export function MobileHubView({
  courses,
  documents,
  annotations,
  captures,
  sessions,
  conversations,
  isAnalyzingCapture = false,
  syncConnected = false,
  dueReviewCount = 0,
  mobileKeyboardOpen = false,
  onOpenCourses,
  onOpenReader,
  onOpenReview,
  onOpenDocument,
  onOpenSession,
  onOpenConversation,
  onInspectCapture,
  onCaptureBoardPhoto,
  onOpenSync,
  onOpenStudio,
}: MobileHubViewProps) {
  const { t } = useI18n();
  const [query, setQuery] = useState('');
  const photoInputRef = useRef<HTMLInputElement | null>(null);

  const courseDocs = useMemo(
    () => documents.filter((d) => d.sessionId === ''),
    [documents]
  );

  const searchResults = useMemo(() => {
    const q = query.trim();
    if (!q) return { knowledge: [], chats: [] as HomeConversation[] };
    const knowledge = searchKnowledgeBase(
      q,
      {
        courses,
        documents: courseDocs.length > 0 ? courseDocs : documents,
        annotations,
        captures,
        sessions,
      },
      { topK: 6, minScore: 0.5 }
    );
    const lower = q.toLowerCase();
    const chats = conversations
      .filter(
        (c) =>
          c.title.toLowerCase().includes(lower) ||
          c.messages.some((m) => m.content.toLowerCase().includes(lower))
      )
      .slice(0, 4);
    return { knowledge, chats };
  }, [query, courses, courseDocs, documents, annotations, captures, sessions, conversations]);

  const handlePhotoChange = async (files: FileList | null) => {
    const first = files?.[0];
    const targetCourseId = courses[0]?.id;
    if (!first || !targetCourseId || !isSupportedImageFile(first)) return;
    const dataUrl = await compressImageToDataUrl(first);
    await onCaptureBoardPhoto({
      courseId: targetCourseId,
      imageDataUrl: dataUrl,
      fileName: first.name,
    });
  };

  const tiles = [
    {
      id: 'courses',
      title: t.navCourses,
      icon: FolderKanban,
      iconColor: 'text-amber-600',
      onClick: onOpenCourses,
    },
    {
      id: 'reader',
      title: t.navReader,
      icon: BookOpen,
      iconColor: 'text-indigo-600',
      onClick: onOpenReader,
    },
    {
      id: 'board',
      title: t.mobileHubBoardTile,
      icon: isAnalyzingCapture ? Loader2 : Camera,
      iconColor: 'text-sky-600',
      spin: isAnalyzingCapture,
      onClick: () => photoInputRef.current?.click(),
    },
    {
      id: 'sync',
      title: t.mobileHubSyncTile,
      icon: Wifi,
      iconColor: 'text-teal-600',
      connected: syncConnected,
      onClick: onOpenSync,
    },
    {
      id: 'studio',
      title: t.mobileHubStudioTile,
      icon: FileOutput,
      iconColor: 'text-violet-600',
      onClick: onOpenStudio,
    },
    {
      id: 'review',
      title: t.mobileHubReviewTile,
      icon: Layers,
      iconColor: 'text-rose-600',
      badgeCount: dueReviewCount,
      onClick: onOpenReview,
    },
  ];

  const hasQuery = query.trim().length > 0;

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      <input
        ref={photoInputRef}
        type="file"
        accept={`image/*,${ACCEPTED_IMAGE_EXTENSIONS}`}
        onChange={(e) => {
          void handlePhotoChange(e.target.files);
          e.target.value = '';
        }}
        className="hidden"
      />

      <div className="min-h-0 flex-1 overflow-y-auto px-4 pt-2 pb-4">
        {!hasQuery ? (
          <div className="grid grid-cols-2 gap-3">
            {tiles.map((tile) => {
              const Icon = tile.icon;
              return (
                <button
                  key={tile.id}
                  type="button"
                  onClick={tile.onClick}
                  className="relative flex h-[116px] flex-col justify-between rounded-2xl border border-[#e7e0d9] bg-white p-4 text-left copilot-card-shadow transition-transform active:scale-[0.97] cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[15px] font-semibold text-[#1c1917]">{tile.title}</span>
                    {'connected' in tile && tile.connected && (
                      <span className="h-2 w-2 shrink-0 rounded-full bg-emerald-500" />
                    )}
                    {'badgeCount' in tile && (tile.badgeCount ?? 0) > 0 && (
                      <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-800">
                        {tile.badgeCount}
                      </span>
                    )}
                  </div>
                  <Icon
                    className={`h-6 w-6 ${tile.iconColor} ${tile.spin ? 'animate-spin' : ''}`}
                    strokeWidth={1.9}
                  />
                </button>
              );
            })}
          </div>
        ) : (
          <div className="space-y-2.5">
            {searchResults.chats.map((conv) => (
              <button
                key={conv.id}
                type="button"
                onClick={() => onOpenConversation(conv.id)}
                className="flex w-full items-center justify-between gap-2 rounded-2xl border border-[#e7e0d9] bg-white px-4 py-3 text-left copilot-card-shadow cursor-pointer"
              >
                <span className="truncate text-xs font-semibold text-[#1c1917]">{conv.title}</span>
                <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-[#9b938b]" />
              </button>
            ))}

            {searchResults.knowledge.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => {
                  if (m.documentId) {
                    onOpenDocument(m.documentId, m.location);
                  } else if (m.sessionId) {
                    onOpenSession(m.sessionId);
                  } else if (m.sourceType === 'capture') {
                    onInspectCapture(m.sourceId);
                  } else {
                    onOpenCourses();
                  }
                }}
                className="w-full rounded-2xl border border-[#e7e0d9] bg-white p-3.5 text-left copilot-card-shadow cursor-pointer"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-xs font-semibold text-[#1c1917]">{m.title}</span>
                  <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-[#9b938b]" />
                </div>
                <p className="mt-1 line-clamp-2 text-[11.5px] text-[#6e6760]">{m.snippet}</p>
              </button>
            ))}

            {searchResults.chats.length === 0 && searchResults.knowledge.length === 0 && (
              <div className="py-10 text-center text-xs text-[#9b938b]">{t.readerEmptyLinks}</div>
            )}
          </div>
        )}
      </div>

      {/* Bottom Pill Search Bar (matching reference mobile hub ergonomics) */}
      <div className={`shrink-0 px-4 pt-1 ${mobileKeyboardOpen ? 'pb-2' : 'pb-[68px]'} md:pb-3`}>
        <div className="flex items-center gap-2 rounded-full border border-[#e7e0d9] bg-white px-4 py-2.5 copilot-card-shadow focus-within:border-[#1c1917]">
          <Search className="h-4 w-4 shrink-0 text-[#9b938b]" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t.mobileSearchPlaceholder}
            className="min-w-0 flex-1 bg-transparent text-sm text-[#1c1917] placeholder:text-[#9b938b] focus:outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="rounded-full p-0.5 text-[#9b938b] hover:bg-[#f3eeea] cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
