import { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Brain,
  FileText,
  FolderKanban,
  MessageCircle,
  ScanText,
  Search,
  StickyNote,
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
import type { HomeConversation, StudySession } from '../../store/db.js';

type FilterTab = 'all' | 'docs' | 'notes' | 'student' | 'chats';

interface QuickSearchItem {
  id: string;
  dedupeKey: string;
  category: Exclude<FilterTab, 'all'>;
  kind:
    | 'course'
    | 'document'
    | 'annotation'
    | 'capture'
    | 'session'
    | 'brain_concept'
    | 'brain_rule'
    | 'conversation';
  title: string;
  subtitle?: string;
  snippet?: string;
  badge: string;
  crossCourse?: boolean;
  flawed?: boolean;
  score: number;
  onSelect: () => void;
}

interface QuickSearchModalProps {
  open: boolean;
  courses: Course[];
  documents: ReferenceDocument[];
  annotations: StudyAnnotation[];
  captures: StudyCapture[];
  sessions: StudySession[];
  conversations: HomeConversation[];
  activeCourseId: string | null;
  onClose: () => void;
  onSelectCourse: (courseId: string) => void;
  onOpenDocument: (documentId: string, location?: string | null) => void;
  onOpenSession: (sessionId: string) => void;
  onOpenCapture: (captureId: string) => void;
  onOpenConversation: (conversationId: string) => void;
}

function makeSnippet(text: string, queryLower: string, maxLen = 96): string {
  const cleaned = text.replace(/\s+/g, ' ').trim();
  if (!cleaned) return '';
  if (!queryLower) return cleaned.slice(0, maxLen);
  const idx = cleaned.toLowerCase().indexOf(queryLower);
  if (idx < 0) return cleaned.slice(0, maxLen);
  const start = Math.max(0, idx - 24);
  const end = Math.min(cleaned.length, idx + queryLower.length + 64);
  const prefix = start > 0 ? '…' : '';
  const suffix = end < cleaned.length ? '…' : '';
  return `${prefix}${cleaned.slice(start, end)}${suffix}`;
}

export function QuickSearchModal({
  open,
  courses,
  documents,
  annotations,
  captures,
  sessions,
  conversations,
  activeCourseId,
  onClose,
  onSelectCourse,
  onOpenDocument,
  onOpenSession,
  onOpenCapture,
  onOpenConversation,
}: QuickSearchModalProps) {
  const { t } = useI18n();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<FilterTab>('all');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [rendered, setRendered] = useState(open);
  const [isClosing, setIsClosing] = useState(false);

  const prevOpenRef = useRef(false);
  const closeTimerRef = useRef<number | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);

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
      setQuery('');
      setFilter('all');
      setSelectedIndex(0);
      window.requestAnimationFrame(() => inputRef.current?.focus());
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
    return () => {
      if (closeTimerRef.current !== null) window.clearTimeout(closeTimerRef.current);
    };
  }, []);

  const courseNameMap = useMemo(() => new Map(courses.map((c) => [c.id, c.name])), [courses]);
  const courseDocs = useMemo(() => documents.filter((d) => d.sessionId === ''), [documents]);

  const results = useMemo<QuickSearchItem[]>(() => {
    const trimmed = query.trim();
    const qLower = trimmed.toLowerCase();

    if (!trimmed) {
      const recent: QuickSearchItem[] = [];
      for (const c of courses.slice(0, 3)) {
        recent.push({
          id: `recent_course_${c.id}`,
          dedupeKey: `course:${c.id}`,
          category: 'docs',
          kind: 'course',
          title: c.name,
          subtitle: c.description || undefined,
          badge: t.quickSearchTypeCourse,
          score: 1,
          onSelect: () => onSelectCourse(c.id),
        });
      }
      for (const d of courseDocs.slice(0, 4)) {
        recent.push({
          id: `recent_doc_${d.id}`,
          dedupeKey: `doc:${d.id}`,
          category: 'docs',
          kind: 'document',
          title: d.fileName,
          subtitle: d.courseId ? courseNameMap.get(d.courseId) : undefined,
          badge: t.quickSearchTypeDoc,
          score: 1,
          onSelect: () => onOpenDocument(d.id, null),
        });
      }
      for (const s of sessions.slice(0, 3)) {
        recent.push({
          id: `recent_sess_${s.id}`,
          dedupeKey: `session:${s.id}`,
          category: 'student',
          kind: 'session',
          title: s.title,
          subtitle: s.courseId ? courseNameMap.get(s.courseId) : undefined,
          badge: t.quickSearchTypeSession,
          score: 1,
          onSelect: () => onOpenSession(s.id),
        });
      }
      for (const conv of conversations.slice(0, 3)) {
        recent.push({
          id: `recent_chat_${conv.id}`,
          dedupeKey: `chat:${conv.id}`,
          category: 'chats',
          kind: 'conversation',
          title: conv.title,
          subtitle: conv.messages[conv.messages.length - 1]?.content
            ? makeSnippet(conv.messages[conv.messages.length - 1].content, '', 64)
            : undefined,
          badge: t.quickSearchTypeChat,
          score: 1,
          onSelect: () => onOpenConversation(conv.id),
        });
      }
      return recent
        .filter((item) => filter === 'all' || item.category === filter)
        .slice(0, 10);
    }

    const candidates: QuickSearchItem[] = [];

    // 1. Direct course matches
    for (const c of courses) {
      const hay = `${c.name} ${c.description ?? ''}`.toLowerCase();
      if (hay.includes(qLower)) {
        candidates.push({
          id: `course_${c.id}`,
          dedupeKey: `course:${c.id}`,
          category: 'docs',
          kind: 'course',
          title: c.name,
          subtitle: c.description || undefined,
          badge: t.quickSearchTypeCourse,
          crossCourse: Boolean(activeCourseId && c.id !== activeCourseId),
          score: c.name.toLowerCase().includes(qLower) ? 10 : 5,
          onSelect: () => onSelectCourse(c.id),
        });
      }
    }

    // 2. Direct document filename & outline matches
    for (const d of courseDocs) {
      const outlineText = (d.outline ?? []).map((o) => o.title).join(' ');
      if (d.fileName.toLowerCase().includes(qLower) || outlineText.toLowerCase().includes(qLower)) {
        const matchedOutline = (d.outline ?? []).find((o) => o.title.toLowerCase().includes(qLower));
        candidates.push({
          id: `doc_name_${d.id}`,
          dedupeKey: `doc:${d.id}:${matchedOutline?.location ?? ''}`,
          category: 'docs',
          kind: 'document',
          title: d.fileName,
          subtitle: [d.courseId ? courseNameMap.get(d.courseId) : '', matchedOutline?.location ?? '']
            .filter(Boolean)
            .join(' · '),
          snippet: matchedOutline ? matchedOutline.title : undefined,
          badge: t.quickSearchTypeDoc,
          crossCourse: Boolean(activeCourseId && d.courseId && d.courseId !== activeCourseId),
          score: d.fileName.toLowerCase().includes(qLower) ? 9.5 : 6,
          onSelect: () => onOpenDocument(d.id, matchedOutline?.location ?? null),
        });
      }
    }

    // 3. Direct session title matches
    for (const s of sessions) {
      if (
        s.title.toLowerCase().includes(qLower) ||
        s.brain.subject.toLowerCase().includes(qLower)
      ) {
        candidates.push({
          id: `sess_${s.id}`,
          dedupeKey: `session:${s.id}`,
          category: 'student',
          kind: 'session',
          title: s.title,
          subtitle: s.courseId ? courseNameMap.get(s.courseId) : undefined,
          badge: t.quickSearchTypeSession,
          crossCourse: Boolean(activeCourseId && s.courseId && s.courseId !== activeCourseId),
          score: 8.5,
          onSelect: () => onOpenSession(s.id),
        });
      }
    }

    // 4. Home conversations (title + messages)
    for (const conv of conversations) {
      const titleHit = conv.title.toLowerCase().includes(qLower);
      const matchedMsg = conv.messages.find((m) => m.content.toLowerCase().includes(qLower));
      if (titleHit || matchedMsg) {
        candidates.push({
          id: `chat_${conv.id}`,
          dedupeKey: `chat:${conv.id}`,
          category: 'chats',
          kind: 'conversation',
          title: conv.title,
          snippet: matchedMsg ? makeSnippet(matchedMsg.content, qLower) : undefined,
          badge: t.quickSearchTypeChat,
          score: titleHit ? 8 : 5.5,
          onSelect: () => onOpenConversation(conv.id),
        });
      }
    }

    // 5. IDF full-text search across docs, annotations, captures & Apprentice brain nodes
    const kbHits = searchKnowledgeBase(
      trimmed,
      {
        courses,
        documents: courseDocs.length > 0 ? courseDocs : documents,
        annotations,
        captures,
        sessions,
      },
      {
        currentCourseId: activeCourseId ?? undefined,
        topK: 14,
        minScore: 0.45,
      }
    );

    for (const hit of kbHits) {
      if (hit.sourceType === 'document' && hit.documentId) {
        const docId = hit.documentId;
        candidates.push({
          id: hit.id,
          dedupeKey: `doc:${docId}:${hit.location}`,
          category: 'docs',
          kind: 'document',
          title: hit.title,
          subtitle: [hit.courseName, hit.location].filter(Boolean).join(' · '),
          snippet: makeSnippet(hit.snippet, qLower),
          badge: t.quickSearchTypeDoc,
          crossCourse: hit.isCrossCourse,
          score: hit.score + 4,
          onSelect: () => onOpenDocument(docId, hit.location),
        });
      } else if (hit.sourceType === 'annotation') {
        candidates.push({
          id: hit.id,
          dedupeKey: `ann:${hit.sourceId}`,
          category: 'notes',
          kind: 'annotation',
          title: hit.title,
          subtitle: [hit.courseName, hit.location].filter(Boolean).join(' · '),
          snippet: makeSnippet(hit.snippet, qLower),
          badge: t.quickSearchTypeAnnotation,
          crossCourse: hit.isCrossCourse,
          score: hit.score + 4.2,
          onSelect: () => {
            if (hit.documentId) onOpenDocument(hit.documentId, hit.location);
            else onSelectCourse(hit.courseId);
          },
        });
      } else if (hit.sourceType === 'capture') {
        candidates.push({
          id: hit.id,
          dedupeKey: `cap:${hit.sourceId}`,
          category: 'notes',
          kind: 'capture',
          title: hit.title,
          subtitle: [hit.courseName, hit.location].filter(Boolean).join(' · '),
          snippet: makeSnippet(hit.snippet, qLower),
          badge: t.quickSearchTypeCapture,
          crossCourse: hit.isCrossCourse,
          score: hit.score + 4.1,
          onSelect: () => onOpenCapture(hit.sourceId),
        });
      } else if (hit.sourceType === 'brain_concept' && hit.sessionId) {
        const sid = hit.sessionId;
        candidates.push({
          id: hit.id,
          dedupeKey: `concept:${sid}:${hit.sourceId}`,
          category: 'student',
          kind: 'brain_concept',
          title: hit.title,
          subtitle: [hit.courseName, hit.location].filter(Boolean).join(' · '),
          snippet: makeSnippet(hit.snippet, qLower),
          badge: t.quickSearchTypeConcept,
          crossCourse: hit.isCrossCourse,
          flawed: hit.status === 'flawed',
          score: hit.score + 4,
          onSelect: () => onOpenSession(sid),
        });
      } else if (hit.sourceType === 'brain_rule' && hit.sessionId) {
        const sid = hit.sessionId;
        candidates.push({
          id: hit.id,
          dedupeKey: `rule:${sid}:${hit.sourceId}`,
          category: 'student',
          kind: 'brain_rule',
          title: hit.title,
          subtitle: [hit.courseName, hit.location].filter(Boolean).join(' · '),
          snippet: makeSnippet(hit.snippet, qLower),
          badge: t.quickSearchTypeRule,
          crossCourse: hit.isCrossCourse,
          score: hit.score + 4,
          onSelect: () => onOpenSession(sid),
        });
      }
    }

    // 6. Direct substring fallback for short queries on annotations & captures
    for (const ann of annotations) {
      const hay = `${ann.quote} ${ann.translation ?? ''} ${ann.note}`.toLowerCase();
      if (hay.includes(qLower)) {
        candidates.push({
          id: `ann_sub_${ann.id}`,
          dedupeKey: `ann:${ann.id}`,
          category: 'notes',
          kind: 'annotation',
          title: ann.isTerm ? ann.quote.slice(0, 32) : ann.documentName || t.quickSearchTypeAnnotation,
          subtitle: [courseNameMap.get(ann.courseId) ?? '', ann.location].filter(Boolean).join(' · '),
          snippet: makeSnippet(`${ann.quote} ${ann.note}`, qLower),
          badge: t.quickSearchTypeAnnotation,
          crossCourse: Boolean(activeCourseId && ann.courseId !== activeCourseId),
          score: 5.2,
          onSelect: () => {
            if (ann.documentId) onOpenDocument(ann.documentId, ann.location);
            else onSelectCourse(ann.courseId);
          },
        });
      }
    }

    for (const cap of captures) {
      const hay = `${cap.title} ${cap.extractedMarkdown} ${cap.rawText}`.toLowerCase();
      if (hay.includes(qLower)) {
        candidates.push({
          id: `cap_sub_${cap.id}`,
          dedupeKey: `cap:${cap.id}`,
          category: 'notes',
          kind: 'capture',
          title: cap.title,
          subtitle: [courseNameMap.get(cap.courseId) ?? '', cap.linkedDocLocation ?? '']
            .filter(Boolean)
            .join(' · '),
          snippet: makeSnippet(cap.extractedMarkdown || cap.rawText, qLower),
          badge: t.quickSearchTypeCapture,
          crossCourse: Boolean(activeCourseId && cap.courseId !== activeCourseId),
          score: cap.title.toLowerCase().includes(qLower) ? 7.2 : 5.1,
          onSelect: () => onOpenCapture(cap.id),
        });
      }
    }

    candidates.sort((a, b) => b.score - a.score);
    const seen = new Set<string>();
    const deduped: QuickSearchItem[] = [];
    for (const item of candidates) {
      if (filter !== 'all' && item.category !== filter) continue;
      if (seen.has(item.dedupeKey)) continue;
      seen.add(item.dedupeKey);
      deduped.push(item);
      if (deduped.length >= 20) break;
    }
    return deduped;
  }, [
    query,
    filter,
    courses,
    courseDocs,
    documents,
    annotations,
    captures,
    sessions,
    conversations,
    activeCourseId,
    courseNameMap,
    t,
    onSelectCourse,
    onOpenDocument,
    onOpenSession,
    onOpenCapture,
    onOpenConversation,
  ]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query, filter]);

  useEffect(() => {
    if (!open) return;
    const el = itemRefs.current[selectedIndex];
    el?.scrollIntoView({ block: 'nearest' });
  }, [selectedIndex, open]);

  if (!rendered) return null;

  const renderIcon = (kind: QuickSearchItem['kind']) => {
    switch (kind) {
      case 'course':
        return <FolderKanban className="h-4 w-4 text-amber-700" />;
      case 'document':
        return <BookOpen className="h-4 w-4 text-indigo-700" />;
      case 'annotation':
        return <StickyNote className="h-4 w-4 text-amber-600" />;
      case 'capture':
        return <ScanText className="h-4 w-4 text-teal-700" />;
      case 'session':
      case 'brain_concept':
      case 'brain_rule':
        return <Brain className="h-4 w-4 text-rose-700" />;
      case 'conversation':
        return <MessageCircle className="h-4 w-4 text-[#57534e]" />;
      default:
        return <FileText className="h-4 w-4 text-[#57534e]" />;
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (results.length > 0) {
        setSelectedIndex((prev) => (prev + 1) % results.length);
      }
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (results.length > 0) {
        setSelectedIndex((prev) => (prev - 1 + results.length) % results.length);
      }
      return;
    }
    if (e.key === 'Enter') {
      const target = results[selectedIndex];
      if (target) {
        e.preventDefault();
        target.onSelect();
        onClose();
      }
    }
  };

  const filterTabs: Array<{ id: FilterTab; label: string }> = [
    { id: 'all', label: t.quickSearchFilterAll },
    { id: 'docs', label: t.quickSearchFilterDocs },
    { id: 'notes', label: t.quickSearchFilterNotes },
    { id: 'student', label: t.quickSearchFilterStudent },
    { id: 'chats', label: t.quickSearchFilterChats },
  ];

  return (
    <div
      onClick={onClose}
      className={`fixed inset-0 z-50 flex items-start justify-center bg-[#1c1917]/35 px-4 pt-[12vh] backdrop-blur-xs ${
        isClosing ? 'animate-gf-backdrop-out pointer-events-none' : 'animate-ea-fade-in'
      }`}
    >
      <div
        role="dialog"
        aria-label={t.quickSearchTitle}
        onClick={(e) => e.stopPropagation()}
        onKeyDown={handleKeyDown}
        className={`flex max-h-[72vh] w-full max-w-[600px] flex-col overflow-hidden rounded-3xl border border-[#e7e0d9] bg-[#faf6f2] shadow-2xl ${
          isClosing ? 'animate-ea-modal-out' : 'animate-ea-modal'
        }`}
      >
        {/* Search Input Header */}
        <div className="flex shrink-0 items-center gap-3 border-b border-[#e7e0d9] bg-white px-5 py-3.5">
          <Search className="h-4 w-4 shrink-0 text-[#9b938b]" />
          <input
            ref={inputRef}
            type="text"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t.quickSearchPlaceholder}
            className="min-w-0 flex-1 bg-transparent text-[14.5px] text-[#1c1917] placeholder:text-[#9b938b] focus:outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                inputRef.current?.focus();
              }}
              className="rounded-full p-1 text-[#9b938b] hover:bg-[#f3eeea] hover:text-[#1c1917] cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {/* Minimal Category Filter Bar */}
        <div className="flex shrink-0 items-center gap-1.5 border-b border-[#ece6df] bg-white/75 px-4 py-2 overflow-x-auto">
          {filterTabs.map((tab) => {
            const active = filter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setFilter(tab.id);
                  inputRef.current?.focus();
                }}
                className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#1c1917] text-white'
                    : 'text-[#6e6760] hover:bg-[#efeae4] hover:text-[#1c1917]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Results List */}
        <div className="min-h-0 flex-1 overflow-y-auto p-2">
          {!query.trim() && results.length > 0 && (
            <div className="px-3 pt-1.5 pb-1 text-[10.5px] font-medium text-[#9b938b]">
              {t.quickSearchRecent}
            </div>
          )}

          {results.length === 0 ? (
            <div className="py-12 text-center text-xs text-[#9b938b]">{t.quickSearchEmpty}</div>
          ) : (
            <div className="space-y-0.5">
              {results.map((item, idx) => {
                const active = idx === selectedIndex;
                return (
                  <button
                    key={item.id}
                    ref={(el) => {
                      itemRefs.current[idx] = el;
                    }}
                    type="button"
                    onMouseEnter={() => setSelectedIndex(idx)}
                    onClick={() => {
                      item.onSelect();
                      onClose();
                    }}
                    className={`flex w-full items-start gap-3 rounded-2xl px-3.5 py-2.5 text-left transition-colors cursor-pointer ${
                      active ? 'bg-white copilot-card-shadow' : 'hover:bg-[#f1ece6]'
                    }`}
                  >
                    <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-xl border border-[#ece6df] bg-[#faf6f2]">
                      {renderIcon(item.kind)}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="truncate text-[13px] font-medium text-[#1c1917]">
                          {item.title}
                        </span>
                        <span className="shrink-0 rounded-md bg-[#efeae4] px-1.5 py-0.5 text-[10px] font-medium text-[#57534e]">
                          {item.badge}
                        </span>
                        {item.crossCourse && (
                          <span className="shrink-0 rounded-md bg-amber-50 px-1.5 py-0.5 text-[10px] font-medium text-amber-800">
                            {t.readerCrossCourseBadge}
                          </span>
                        )}
                        {item.flawed && (
                          <span className="shrink-0 rounded-md bg-rose-50 px-1.5 py-0.5 text-[10px] font-medium text-rose-700">
                            {t.nodeStatus.flawed}
                          </span>
                        )}
                      </div>
                      {item.subtitle && (
                        <div className="mt-0.5 truncate text-[11px] text-[#9b938b]">
                          {item.subtitle}
                        </div>
                      )}
                      {item.snippet && (
                        <div className="mt-0.5 line-clamp-1 text-[11.5px] text-[#57534e]">
                          {item.snippet}
                        </div>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Minimal Keyboard Hint Footer */}
        <div className="flex shrink-0 items-center justify-end gap-3 border-t border-[#e7e0d9] bg-white/80 px-5 py-2 font-mono text-[10px] text-[#9b938b]">
          <span>↑↓</span>
          <span>↵</span>
          <span>Esc</span>
        </div>
      </div>
    </div>
  );
}
