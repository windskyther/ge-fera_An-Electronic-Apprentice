import { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  BookOpen,
  Bookmark,
  Brain,
  CalendarPlus,
  Camera,
  Check,
  CheckCircle2,
  Edit3,
  FileText,
  FolderPlus,
  GraduationCap,
  Loader2,
  Mic,
  NotebookPen,
  Plus,
  Sparkles,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import type {
  Course,
  CourseCategory,
  ExamQuestion,
  ReferenceDocument,
  StudyAnnotation,
  StudyCapture,
} from '@core/index.js';
import type { CourseExamItemResult } from '../../store/useAppStore.js';
const CourseExamModal = lazy(() =>
  import('./CourseExamModal.js').then((m) => ({ default: m.CourseExamModal }))
);
import { useI18n } from '../../i18n/index.js';
import {
  ACCEPTED_IMAGE_EXTENSIONS,
  compressImageToDataUrl,
  isSupportedImageFile,
} from '../../platform/image.js';
import { startVoiceDictation, type VoiceDictationController } from '../../platform/speech.js';
import type { StudySession } from '../../store/db.js';
import { RichStudyText } from '../RichText/RichStudyText.js';

interface CourseWorkspaceProps {
  courses: Course[];
  activeCourseId: string | null;
  documents: ReferenceDocument[];
  annotations: StudyAnnotation[];
  captures: StudyCapture[];
  sessions: StudySession[];
  isGeneratingQuestions: boolean;
  isAnalyzingCapture?: boolean;
  onSelectCourse: (courseId: string) => void;
  onCreateCourse: (params: {
    name: string;
    category: CourseCategory;
    accentColor: string;
    description?: string;
  }) => Promise<void>;
  onUpdateCourse?: (
    courseId: string,
    patch: { name: string; category: CourseCategory; accentColor: string }
  ) => Promise<void>;
  onDeleteCourse: (courseId: string) => Promise<void>;
  onAddReviewCard?: (params: {
    courseId: string;
    frontPrompt: string;
    backReference: string;
    sourceLocation?: string;
  }) => Promise<void>;
  onRemoveDocument: (documentId: string) => Promise<void>;
  onOpenDocument: (documentId: string, location?: string | null) => void;
  onLaunchApprenticeFromDoc: (courseId: string, documentId: string) => Promise<void>;
  onAddAnnotation: (
    params: Omit<StudyAnnotation, 'id' | 'createdAt' | 'updatedAt'> & { addToReview?: boolean }
  ) => Promise<void>;
  onUpdateAnnotation: (
    annotationId: string,
    patch: Partial<Pick<StudyAnnotation, 'quote' | 'note' | 'isTerm' | 'kind'>>
  ) => Promise<void>;
  onDeleteAnnotation: (annotationId: string) => Promise<void>;
  onAddQuickNote: (params: {
    courseId: string;
    title: string;
    extractedMarkdown: string;
  }) => Promise<void>;
  onCaptureBoardImage: (params: {
    courseId: string;
    imageDataUrl: string;
    fileName?: string;
  }) => Promise<void>;
  onInspectCapture: (captureId: string) => void;
  onDeleteCapture: (captureId: string) => Promise<void>;
  onOpenSession: (sessionId: string) => void;
  onCreateFreeTalkInCourse: (courseId: string) => Promise<void>;
  onOpenNewApprenticeModal: () => void;
  onGenerateCourseExam?: (
    courseId: string,
    count?: number
  ) => Promise<Array<ExamQuestion & { sourceSessionId?: string; sourceSessionTitle?: string }>>;
  onRunCourseExamQuestion?: (
    courseId: string,
    question: ExamQuestion & { sourceSessionId?: string; sourceSessionTitle?: string }
  ) => Promise<CourseExamItemResult>;
}

type CourseSubTab = 'docs' | 'annotations' | 'notes' | 'apprentice';
const CATEGORIES: CourseCategory[] = ['stem', 'language', 'humanities', 'general'];

const COURSE_COLORS = [
  '#b45309', // amber
  '#0f766e', // teal
  '#4338ca', // indigo
  '#be123c', // rose
  '#047857', // emerald
  '#c2410c', // terracotta
  '#7e22ce', // plum
  '#334155', // slate
];

export function CourseWorkspace({
  courses,
  activeCourseId,
  documents,
  annotations,
  captures,
  sessions,
  isGeneratingQuestions,
  isAnalyzingCapture = false,
  onSelectCourse,
  onCreateCourse,
  onUpdateCourse,
  onDeleteCourse,
  onAddReviewCard,
  onRemoveDocument,
  onOpenDocument,
  onLaunchApprenticeFromDoc,
  onAddAnnotation,
  onUpdateAnnotation,
  onDeleteAnnotation,
  onAddQuickNote,
  onCaptureBoardImage,
  onInspectCapture,
  onDeleteCapture,
  onOpenSession,
  onCreateFreeTalkInCourse,
  onOpenNewApprenticeModal,
  onGenerateCourseExam,
  onRunCourseExamQuestion,
}: CourseWorkspaceProps) {
  const { lang, t } = useI18n();
  const [subTab, setSubTab] = useState<CourseSubTab>('docs');
  const [onlyTerms, setOnlyTerms] = useState(false);
  const [addingAnn, setAddingAnn] = useState(false);
  const [newAnnDocId, setNewAnnDocId] = useState('');
  const [newAnnQuote, setNewAnnQuote] = useState('');
  const [newAnnNote, setNewAnnNote] = useState('');
  const [newAnnIsTerm, setNewAnnIsTerm] = useState(false);
  const [editingAnnId, setEditingAnnId] = useState<string | null>(null);
  const [editAnnQuote, setEditAnnQuote] = useState('');
  const [editAnnNote, setEditAnnNote] = useState('');
  const [editAnnIsTerm, setEditAnnIsTerm] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [editingCourseId, setEditingCourseId] = useState<string | null>(null);
  const [courseExamOpen, setCourseExamOpen] = useState(false);
  const [captureFilter, setCaptureFilter] = useState<'all' | 'pending' | 'verified'>('all');
  const [reviewSavedId, setReviewSavedId] = useState<string | null>(null);
  const reviewTimerRef = useRef<number | null>(null);
  const [newName, setNewName] = useState('');
  const [newCategory, setNewCategory] = useState<CourseCategory>('stem');
  const [newColor, setNewColor] = useState<string>(COURSE_COLORS[0]);
  const [uploadErr, setUploadErr] = useState<string | null>(null);
  const [noteTitle, setNoteTitle] = useState('');
  const [noteBody, setNoteBody] = useState('');
  const [isListening, setIsListening] = useState(false);
  const [interimVoice, setInterimVoice] = useState('');
  const boardPhotoInputRef = useRef<HTMLInputElement | null>(null);
  const voiceCtrlRef = useRef<VoiceDictationController | null>(null);

  useEffect(() => {
    return () => {
      voiceCtrlRef.current?.stop();
      if (reviewTimerRef.current !== null) window.clearTimeout(reviewTimerRef.current);
    };
  }, []);

  useEffect(() => {
    setCaptureFilter('all');
  }, [activeCourseId]);

  useEffect(() => {
    if (!createOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setCreateOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [createOpen]);

  useEffect(() => {
    const onBack = (e: Event) => {
      if (courseExamOpen) {
        e.preventDefault();
        setCourseExamOpen(false);
      } else if (createOpen) {
        e.preventDefault();
        setCreateOpen(false);
      }
    };
    window.addEventListener('gf-android-back', onBack);
    return () => window.removeEventListener('gf-android-back', onBack);
  }, [courseExamOpen, createOpen]);

  const activeCourse =
    courses.find((c) => c.id === activeCourseId) ?? courses[0] ?? null;

  const courseDocs = useMemo(
    () =>
      activeCourse
        ? documents.filter((d) => d.courseId === activeCourse.id && d.sessionId === '')
        : [],
    [documents, activeCourse]
  );

  const courseAnnotations = useMemo(() => {
    if (!activeCourse) return [];
    const list = annotations.filter((a) => a.courseId === activeCourse.id);
    return onlyTerms ? list.filter((a) => a.isTerm) : list;
  }, [annotations, activeCourse, onlyTerms]);

  const courseCaptures = useMemo(
    () => (activeCourse ? captures.filter((c) => c.courseId === activeCourse.id) : []),
    [captures, activeCourse]
  );

  const pendingCaptureCount = useMemo(
    () =>
      courseCaptures.filter(
        (c) => (c.uncertainDetails?.length ?? c.uncertainSpans.length) > 0
      ).length,
    [courseCaptures]
  );

  const filteredCaptures = useMemo(() => {
    if (captureFilter === 'all') return courseCaptures;
    return courseCaptures.filter((c) => {
      const pending = (c.uncertainDetails?.length ?? c.uncertainSpans.length) > 0;
      return captureFilter === 'pending' ? pending : !pending;
    });
  }, [courseCaptures, captureFilter]);

  const courseSessions = useMemo(
    () => (activeCourse ? sessions.filter((s) => s.courseId === activeCourse.id) : []),
    [sessions, activeCourse]
  );

  const handleQuickAddReview = async (
    id: string,
    frontPrompt: string,
    backReference: string,
    sourceLocation?: string
  ) => {
    if (!activeCourse || !onAddReviewCard) return;
    await onAddReviewCard({
      courseId: activeCourse.id,
      frontPrompt: frontPrompt.slice(0, 200),
      backReference,
      sourceLocation,
    });
    setReviewSavedId(id);
    if (reviewTimerRef.current !== null) window.clearTimeout(reviewTimerRef.current);
    reviewTimerRef.current = window.setTimeout(() => {
      reviewTimerRef.current = null;
      setReviewSavedId((prev) => (prev === id ? null : prev));
    }, 1600);
  };

  const openCreateCourseModal = () => {
    setEditingCourseId(null);
    setNewName('');
    setNewCategory('stem');
    setNewColor(COURSE_COLORS[0]);
    setCreateOpen(true);
  };

  const openEditCourseModal = (course: Course) => {
    setEditingCourseId(course.id);
    setNewName(course.name);
    setNewCategory(course.category);
    setNewColor(course.accentColor);
    setCreateOpen(true);
  };

  const handleCreateCourse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    if (editingCourseId && onUpdateCourse) {
      await onUpdateCourse(editingCourseId, {
        name: newName.trim(),
        category: newCategory,
        accentColor: newColor,
      });
    } else {
      await onCreateCourse({
        name: newName.trim(),
        category: newCategory,
        accentColor: newColor,
      });
    }
    setEditingCourseId(null);
    setNewName('');
    setNewColor(COURSE_COLORS[0]);
    setCreateOpen(false);
  };

  const handleSaveNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCourse || !noteBody.trim()) return;
    if (isListening) {
      voiceCtrlRef.current?.stop();
      voiceCtrlRef.current = null;
      setIsListening(false);
      setInterimVoice('');
    }
    await onAddQuickNote({
      courseId: activeCourse.id,
      title: noteTitle.trim() || t.courseTabNotes,
      extractedMarkdown: noteBody.trim(),
    });
    setNoteTitle('');
    setNoteBody('');
  };

  const handleBoardPhotoSelected = async (fileList: FileList | null) => {
    if (!activeCourse || !fileList || fileList.length === 0) return;
    setUploadErr(null);
    for (const file of Array.from(fileList)) {
      if (!isSupportedImageFile(file)) continue;
      try {
        const dataUrl = await compressImageToDataUrl(file);
        await onCaptureBoardImage({
          courseId: activeCourse.id,
          imageDataUrl: dataUrl,
          fileName: file.name,
        });
      } catch (err) {
        setUploadErr(err instanceof Error ? err.message : String(err));
      }
    }
  };

  const toggleVoiceNote = () => {
    if (isListening) {
      voiceCtrlRef.current?.stop();
      voiceCtrlRef.current = null;
      setIsListening(false);
      setInterimVoice('');
      return;
    }
    setUploadErr(null);
    const ctrl = startVoiceDictation({
      lang,
      onFinalSegment: (seg) => {
        const now = new Date();
        const stamp = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
        setNoteBody((prev) =>
          prev.trim() ? `${prev.trim()}\n- \`${stamp}\` ${seg}` : `- \`${stamp}\` ${seg}`
        );
      },
      onInterim: (interim) => setInterimVoice(interim),
      onEnd: () => {
        setIsListening(false);
        setInterimVoice('');
        voiceCtrlRef.current = null;
      },
      onError: (msg) => {
        setUploadErr(msg);
        setIsListening(false);
        setInterimVoice('');
        voiceCtrlRef.current = null;
      },
    });
    if (ctrl) {
      voiceCtrlRef.current = ctrl;
      setIsListening(true);
    }
  };

  return (
    <div className="flex min-h-0 min-w-0 w-full flex-1 flex-col overflow-hidden md:flex-row">
      <aside className="w-full min-w-0 shrink-0 overflow-hidden border-b border-[#e7e0d9] bg-[#f7f3ee] md:w-[244px] md:border-r md:border-b-0">
        <div className="flex items-center justify-between border-b border-[#e7e0d9] px-4 py-2.5 md:py-3">
          <span className="text-xs font-semibold text-[#1c1917]">{t.courseHeading}</span>
          <button
            type="button"
            onClick={openCreateCourseModal}
            className="inline-flex items-center gap-1 rounded-lg bg-[#1c1917] px-2.5 py-1 text-[11px] font-medium text-white hover:bg-[#332e2b] cursor-pointer"
          >
            <FolderPlus className="h-3 w-3" />
            {t.courseNewBtn}
          </button>
        </div>

        <div className="flex w-full min-w-0 flex-nowrap items-center gap-2 overflow-x-auto overscroll-x-contain px-3 py-2.5 md:flex-col md:items-stretch md:gap-1.5 md:overflow-x-visible md:overflow-y-auto md:p-2">
          {courses.map((course) => {
            const active = course.id === activeCourse?.id;
            return (
              <div
                key={course.id}
                onClick={() => onSelectCourse(course.id)}
                className={`group flex shrink-0 items-center justify-between gap-2 rounded-full border px-3 py-1.5 transition-colors cursor-pointer md:rounded-xl md:border-0 md:px-3 md:py-2.5 ${
                  active
                    ? 'border-[#1c1917] bg-[#1c1917] text-white md:bg-white md:text-[#1c1917] md:copilot-card-shadow'
                    : 'border-[#e7e0d9] bg-white text-[#57534e] hover:bg-[#efeae4] md:bg-transparent'
                }`}
              >
                <div className="flex min-w-0 items-center gap-2 md:gap-2.5">
                  <span
                    className="h-2 w-2 shrink-0 rounded-full md:h-2.5 md:w-2.5"
                    style={{ backgroundColor: course.accentColor }}
                  />
                  <span className="max-w-[140px] truncate whitespace-nowrap text-xs font-medium md:max-w-none">
                    {course.name}
                  </span>
                </div>
                <div className="hidden items-center gap-0.5 md:flex">
                  {onUpdateCourse && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        openEditCourseModal(course);
                      }}
                      title={t.courseEditTitle}
                      className="rounded p-1 text-[#9b938b] opacity-0 transition-opacity group-hover:opacity-100 hover:bg-[#e8e1da] hover:text-[#1c1917] cursor-pointer"
                    >
                      <Edit3 className="h-3 w-3" />
                    </button>
                  )}
                  {courses.length > 1 && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        void onDeleteCourse(course.id);
                      }}
                      title={t.courseDeleteTitle}
                      className="rounded p-1 text-[#9b938b] opacity-0 transition-opacity group-hover:opacity-100 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </aside>

      {/* Main scroll area with strict min-w-0 & overflow-x-hidden so cards fit narrow mobile screens */}
      <div className="flex min-h-0 min-w-0 w-full flex-1 flex-col overflow-x-hidden overflow-y-auto [scrollbar-gutter:stable] px-3.5 py-4 sm:px-7 sm:py-6">
        <div className="mx-auto w-full min-w-0 max-w-[860px] space-y-4 sm:space-y-5 pb-24 md:pb-10">
          {activeCourse && (
            <>
              <div className="flex min-w-0 items-center gap-2.5">
                <span
                  className="h-3.5 w-3.5 shrink-0 rounded-full ring-2 ring-white shadow-xs"
                  style={{ backgroundColor: activeCourse.accentColor }}
                />
                <h1 className="min-w-0 truncate text-lg font-bold tracking-tight text-[#1c1917] sm:text-2xl">
                  {activeCourse.name}
                </h1>
                {onUpdateCourse && (
                  <button
                    type="button"
                    onClick={() => openEditCourseModal(activeCourse)}
                    title={t.courseEditTitle}
                    className="shrink-0 rounded-lg p-1.5 text-[#9b938b] transition-colors hover:bg-[#efeae4] hover:text-[#1c1917] cursor-pointer"
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              {uploadErr && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs text-rose-700">
                  {uploadErr}
                </div>
              )}

              {/* Consistent 1px border on BOTH active & inactive tabs prevents 2px box-size jitter */}
              <div className="flex flex-wrap items-center gap-1.5 border-b border-[#e7e0d9] pb-2.5">
                {(
                  [
                    { id: 'docs', label: t.courseTabDocs, count: courseDocs.length, icon: FileText },
                    {
                      id: 'annotations',
                      label: t.courseTabAnnotations,
                      count: annotations.filter((a) => a.courseId === activeCourse.id).length,
                      icon: Bookmark,
                    },
                    {
                      id: 'notes',
                      label: t.courseTabNotes,
                      count: courseCaptures.length,
                      icon: NotebookPen,
                    },
                    {
                      id: 'apprentice',
                      label: t.courseTabApprentice,
                      count: courseSessions.length,
                      icon: Brain,
                    },
                  ] as const
                ).map((tab) => {
                  const Icon = tab.icon;
                  const active = subTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setSubTab(tab.id)}
                      className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                        active
                          ? 'border-[#1c1917] bg-[#1c1917] text-white'
                          : 'border-[#e7e0d9] bg-white text-[#57534e] hover:border-[#cfc6bd] hover:text-[#1c1917]'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" />
                      <span>{tab.label}</span>
                      {tab.count > 0 && (
                        <span
                          className={`font-mono text-[10.5px] ${
                            active ? 'text-stone-300' : 'text-[#9b938b]'
                          }`}
                        >
                          {tab.count}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              {subTab === 'docs' && (
                <div className="space-y-3">
                  {courseDocs.length === 0 ? (
                    <div className="rounded-2xl border border-dashed border-[#d6cec6] bg-white/70 p-8 text-center">
                      <FileText className="mx-auto h-7 w-7 text-[#a8a29e]" />
                      <div className="mt-2 text-xs font-medium text-[#6e6760]">
                        {t.courseEmptyDocs}
                      </div>
                    </div>
                  ) : (
                    courseDocs.map((doc) => (
                      <div
                        key={doc.id}
                        className="min-w-0 overflow-hidden rounded-2xl border border-[#e7e0d9] bg-white p-3.5 sm:p-4 copilot-card-shadow transition-colors hover:border-[#cfc6bd]"
                      >
                        <div className="flex min-w-0 flex-col justify-between gap-3 sm:flex-row sm:items-start">
                          <div className="min-w-0 flex-1">
                            <div className="flex min-w-0 flex-wrap items-center gap-1.5 sm:gap-2">
                              <span className="shrink-0 rounded bg-[#f3eeea] px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase text-[#44403c]">
                                {doc.fileType}
                              </span>
                              <h3 className="min-w-0 flex-1 truncate text-sm font-semibold text-[#1c1917]">
                                {doc.fileName}
                              </h3>
                              {doc.pageCount && (
                                <span className="shrink-0 font-mono text-[10.5px] text-[#9b938b]">
                                  {doc.pageCount}p
                                </span>
                              )}
                            </div>

                            {doc.outline && doc.outline.length > 0 && (
                              <div className="mt-2.5 flex flex-wrap gap-1.5">
                                {doc.outline.map((kp) => (
                                  <button
                                    key={kp.id}
                                    type="button"
                                    onClick={() => onOpenDocument(doc.id, kp.location)}
                                    className="max-w-full truncate rounded-lg border border-[#ece6df] bg-[#faf6f2] px-2 py-1 text-[11px] text-[#44403c] transition-colors hover:border-[#1c1917] hover:bg-white cursor-pointer"
                                  >
                                    {kp.title}
                                  </button>
                                ))}
                              </div>
                            )}
                          </div>

                          <div className="flex shrink-0 flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() => onOpenDocument(doc.id)}
                              className="inline-flex items-center gap-1.5 rounded-xl bg-[#1c1917] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#332e2b] cursor-pointer"
                            >
                              <BookOpen className="h-3.5 w-3.5" />
                              {t.courseReadBtn}
                            </button>
                            <button
                              type="button"
                              disabled={isGeneratingQuestions}
                              onClick={() => void onLaunchApprenticeFromDoc(activeCourse.id, doc.id)}
                              className="inline-flex items-center gap-1.5 rounded-xl border border-[#e7e0d9] bg-white px-3 py-2 text-xs font-medium text-[#1c1917] hover:border-[#1c1917] disabled:opacity-50 cursor-pointer"
                            >
                              {isGeneratingQuestions ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <Sparkles className="h-3.5 w-3.5 text-amber-600" />
                              )}
                              {t.courseTestApprenticeBtn}
                            </button>
                            <button
                              type="button"
                              onClick={() => void onRemoveDocument(doc.id)}
                              title={t.courseDeleteTitle}
                              className="rounded-lg p-2 text-[#9b938b] hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}

              {subTab === 'annotations' && (
                <div className="space-y-3">
                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setOnlyTerms((v) => !v)}
                      className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors cursor-pointer ${
                        onlyTerms
                          ? 'border-indigo-700 bg-indigo-700 text-white'
                          : 'border-[#e7e0d9] bg-white text-[#57534e]'
                      }`}
                    >
                      {t.courseOnlyTerms}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAddingAnn((v) => !v);
                        setNewAnnDocId(courseDocs[0]?.id ?? '');
                        setNewAnnQuote('');
                        setNewAnnNote('');
                        setNewAnnIsTerm(false);
                      }}
                      className="inline-flex items-center gap-1 rounded-full border border-[#1c1917] bg-[#1c1917] px-3 py-1 text-xs font-medium text-white hover:bg-[#332e2b] transition-colors cursor-pointer"
                    >
                      {addingAnn ? <X className="h-3 w-3" /> : <Plus className="h-3 w-3" />}
                      {addingAnn ? t.settingsCancel : t.annotationNewBtn}
                    </button>
                  </div>

                  {addingAnn && (
                    <form
                      onSubmit={async (e) => {
                        e.preventDefault();
                        if (!newAnnQuote.trim()) return;
                        const linkedDoc = courseDocs.find((d) => d.id === newAnnDocId);
                        await onAddAnnotation({
                          courseId: activeCourse.id,
                          documentId: linkedDoc?.id,
                          documentName: linkedDoc?.fileName,
                          location: lang === 'en' ? 'Manual' : '手动批注',
                          quote: newAnnQuote.trim(),
                          note: newAnnNote.trim(),
                          kind: newAnnIsTerm ? 'term' : 'note',
                          isTerm: newAnnIsTerm,
                          addToReview: false,
                        });
                        setAddingAnn(false);
                        setNewAnnQuote('');
                        setNewAnnNote('');
                        setNewAnnIsTerm(false);
                      }}
                      className="animate-ea-fade-up rounded-2xl border border-[#e7e0d9] bg-white p-4 copilot-card-shadow space-y-2.5"
                    >
                      {courseDocs.length > 0 && (
                        <select
                          value={newAnnDocId}
                          onChange={(e) => setNewAnnDocId(e.target.value)}
                          className="w-full rounded-xl border border-[#e7e0d9] bg-[#faf6f2] px-3 py-2 text-xs text-[#1c1917] focus:border-[#1c1917] focus:bg-white focus:outline-none"
                        >
                          <option value="">{t.annotationDocSelectNone}</option>
                          {courseDocs.map((d) => (
                            <option key={d.id} value={d.id}>
                              {d.fileName}
                            </option>
                          ))}
                        </select>
                      )}
                      <textarea
                        rows={2}
                        required
                        value={newAnnQuote}
                        onChange={(e) => setNewAnnQuote(e.target.value)}
                        placeholder={t.annotationQuotePlaceholder}
                        className="w-full rounded-xl border border-[#e7e0d9] bg-[#faf6f2] px-3 py-2 text-xs text-[#1c1917] focus:border-[#1c1917] focus:bg-white focus:outline-none"
                      />
                      <input
                        type="text"
                        value={newAnnNote}
                        onChange={(e) => setNewAnnNote(e.target.value)}
                        placeholder={t.readerNotePlaceholder}
                        className="w-full rounded-xl border border-[#e7e0d9] bg-[#faf6f2] px-3 py-2 text-xs text-[#1c1917] focus:border-[#1c1917] focus:bg-white focus:outline-none"
                      />
                      <div className="flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => setNewAnnIsTerm((v) => !v)}
                          className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors cursor-pointer ${
                            newAnnIsTerm
                              ? 'border-indigo-700 bg-indigo-700 text-white'
                              : 'border-[#e7e0d9] bg-[#faf6f2] text-[#57534e]'
                          }`}
                        >
                          {t.annotationMarkTerm}
                        </button>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setAddingAnn(false)}
                            className="rounded-xl px-3 py-1.5 text-xs text-[#6e6760] hover:bg-[#f3eeea] cursor-pointer"
                          >
                            {t.settingsCancel}
                          </button>
                          <button
                            type="submit"
                            disabled={!newAnnQuote.trim()}
                            className="inline-flex items-center gap-1 rounded-xl bg-[#1c1917] px-4 py-1.5 text-xs font-medium text-white hover:bg-[#332e2b] disabled:opacity-45 cursor-pointer"
                          >
                            <Plus className="h-3.5 w-3.5" />
                            {t.courseSaveBtn}
                          </button>
                        </div>
                      </div>
                    </form>
                  )}

                  {courseAnnotations.length === 0 ? (
                    <div className="rounded-2xl border border-[#e7e0d9] bg-white p-8 text-center text-xs text-[#9b938b]">
                      {t.courseEmptyAnnotations}
                    </div>
                  ) : (
                    courseAnnotations.map((ann) => {
                      const isEditing = editingAnnId === ann.id;
                      if (isEditing) {
                        return (
                          <form
                            key={ann.id}
                            onSubmit={async (e) => {
                              e.preventDefault();
                              if (!editAnnQuote.trim()) return;
                              await onUpdateAnnotation(ann.id, {
                                quote: editAnnQuote.trim(),
                                note: editAnnNote.trim(),
                                isTerm: editAnnIsTerm,
                                kind: editAnnIsTerm ? 'term' : 'note',
                              });
                              setEditingAnnId(null);
                            }}
                            className="rounded-2xl border border-[#1c1917] bg-white p-4 copilot-card-shadow space-y-2.5"
                          >
                            <textarea
                              rows={2}
                              required
                              value={editAnnQuote}
                              onChange={(e) => setEditAnnQuote(e.target.value)}
                              className="w-full rounded-xl border border-[#e7e0d9] bg-[#faf6f2] px-3 py-2 text-xs text-[#1c1917] focus:border-[#1c1917] focus:bg-white focus:outline-none"
                            />
                            <input
                              type="text"
                              value={editAnnNote}
                              onChange={(e) => setEditAnnNote(e.target.value)}
                              placeholder={t.readerNotePlaceholder}
                              className="w-full rounded-xl border border-[#e7e0d9] bg-[#faf6f2] px-3 py-2 text-xs text-[#1c1917] focus:border-[#1c1917] focus:bg-white focus:outline-none"
                            />
                            <div className="flex items-center justify-between gap-2">
                              <button
                                type="button"
                                onClick={() => setEditAnnIsTerm((v) => !v)}
                                className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors cursor-pointer ${
                                  editAnnIsTerm
                                    ? 'border-indigo-700 bg-indigo-700 text-white'
                                    : 'border-[#e7e0d9] bg-[#faf6f2] text-[#57534e]'
                                }`}
                              >
                                {t.annotationMarkTerm}
                              </button>
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => setEditingAnnId(null)}
                                  className="rounded-xl px-3 py-1.5 text-xs text-[#6e6760] hover:bg-[#f3eeea] cursor-pointer"
                                >
                                  {t.settingsCancel}
                                </button>
                                <button
                                  type="submit"
                                  className="rounded-xl bg-[#1c1917] px-4 py-1.5 text-xs font-medium text-white hover:bg-[#332e2b] cursor-pointer"
                                >
                                  {t.courseSaveBtn}
                                </button>
                              </div>
                            </div>
                          </form>
                        );
                      }

                      return (
                        <div
                          key={ann.id}
                          className="rounded-2xl border border-[#e7e0d9] bg-white p-4 copilot-card-shadow space-y-2"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                              {ann.isTerm && (
                                <span className="rounded bg-indigo-50 px-1.5 py-0.5 font-semibold text-indigo-800">
                                  {t.courseTermBadge}
                                </span>
                              )}
                              <span className="text-[#9b938b]">
                                {ann.documentName ? `${ann.documentName} · ` : ''}
                                {ann.location}
                              </span>
                            </div>
                            <div className="flex items-center gap-1">
                              {ann.documentId && (
                                <button
                                  type="button"
                                  onClick={() => onOpenDocument(ann.documentId!, ann.location)}
                                  className="inline-flex items-center gap-0.5 rounded-lg bg-[#f3eeea] px-2 py-1 text-[10.5px] font-medium text-[#1c1917] hover:bg-[#1c1917] hover:text-white cursor-pointer"
                                >
                                  {t.courseSourceLink}
                                  <ArrowUpRight className="h-3 w-3" />
                                </button>
                              )}
                              {onAddReviewCard && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    void handleQuickAddReview(
                                      ann.id,
                                      ann.quote,
                                      ann.note || ann.explanation || ann.translation || ann.quote,
                                      `${ann.documentName ?? ''} ${ann.location}`.trim()
                                    )
                                  }
                                  title={t.chatSaveReview}
                                  className="rounded-lg p-1 text-[#9b938b] hover:bg-[#f3eeea] hover:text-[#1c1917] cursor-pointer"
                                >
                                  {reviewSavedId === ann.id ? (
                                    <Check className="h-3.5 w-3.5 text-emerald-700" />
                                  ) : (
                                    <CalendarPlus className="h-3.5 w-3.5" />
                                  )}
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingAnnId(ann.id);
                                  setEditAnnQuote(ann.quote);
                                  setEditAnnNote(ann.note);
                                  setEditAnnIsTerm(ann.isTerm);
                                }}
                                title={t.annotationEditTitle}
                                className="rounded-lg p-1 text-[#9b938b] hover:bg-[#f3eeea] hover:text-[#1c1917] cursor-pointer"
                              >
                                <Edit3 className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => void onDeleteAnnotation(ann.id)}
                                title={t.courseDeleteTitle}
                                className="rounded-lg p-1 text-[#9b938b] hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>

                          <div className="rounded-xl border-l-3 border-[#1c1917] bg-[#faf6f2] px-3 py-2 text-xs font-medium text-[#1c1917]">
                            {ann.quote}
                          </div>

                          {ann.translation && (
                            <div className="text-xs text-indigo-900">{ann.translation}</div>
                          )}
                          {ann.explanation && (
                            <RichStudyText
                              content={ann.explanation}
                              compact
                              className="text-xs text-[#44403c]"
                            />
                          )}
                          {ann.note && (
                            <div className="rounded-lg bg-amber-50/70 px-3 py-1.5 text-xs text-amber-950">
                              {ann.note}
                            </div>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              )}

              {subTab === 'notes' && (
                <div className="space-y-4">
                  <form
                    onSubmit={(e) => void handleSaveNote(e)}
                    className="rounded-2xl border border-[#e7e0d9] bg-white p-4 copilot-card-shadow space-y-2.5"
                  >
                    <input
                      type="text"
                      value={noteTitle}
                      onChange={(e) => setNoteTitle(e.target.value)}
                      placeholder={t.courseNoteTitlePlaceholder}
                      className="w-full rounded-xl border border-[#e7e0d9] bg-[#faf6f2] px-3 py-2 text-xs text-[#1c1917] focus:border-[#1c1917] focus:bg-white focus:outline-none"
                    />
                    <textarea
                      rows={3}
                      value={noteBody}
                      onChange={(e) => setNoteBody(e.target.value)}
                      placeholder={t.courseNoteBodyPlaceholder}
                      className="w-full rounded-xl border border-[#e7e0d9] bg-[#faf6f2] p-3 text-xs leading-relaxed text-[#1c1917] focus:border-[#1c1917] focus:bg-white focus:outline-none"
                    />
                    {isListening && interimVoice && (
                      <div className="px-1 text-xs italic text-[#9b938b]">{interimVoice}</div>
                    )}
                    {noteBody.trim() && (
                      <div className="rounded-xl border border-[#efeae4] bg-[#fcfaf7] p-3">
                        <RichStudyText content={noteBody} compact className="text-xs text-[#292524]" />
                      </div>
                    )}
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={isAnalyzingCapture}
                          onClick={() => boardPhotoInputRef.current?.click()}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-[#e7e0d9] bg-[#faf6f2] px-3 py-1.5 text-xs font-medium text-[#1c1917] hover:border-[#1c1917] disabled:opacity-50 transition-colors cursor-pointer"
                        >
                          {isAnalyzingCapture ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Camera className="h-3.5 w-3.5" />
                          )}
                          {isAnalyzingCapture ? t.captureAnalyzing : t.capturePhotoBtn}
                        </button>
                        <input
                          ref={boardPhotoInputRef}
                          type="file"
                          accept={`image/*,${ACCEPTED_IMAGE_EXTENSIONS}`}
                          onChange={(e) => {
                            void handleBoardPhotoSelected(e.target.files);
                            e.target.value = '';
                          }}
                          className="hidden"
                        />

                        <button
                          type="button"
                          onClick={toggleVoiceNote}
                          className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                            isListening
                              ? 'border-rose-500 bg-rose-50 text-rose-700 animate-pulse'
                              : 'border-[#e7e0d9] bg-[#faf6f2] text-[#1c1917] hover:border-[#1c1917]'
                          }`}
                        >
                          {isListening ? (
                            <Square className="h-3 w-3 fill-current" />
                          ) : (
                            <Mic className="h-3.5 w-3.5" />
                          )}
                          {isListening ? t.captureStopVoiceBtn : t.captureVoiceBtn}
                        </button>
                      </div>

                      <button
                        type="submit"
                        disabled={!noteBody.trim()}
                        className="inline-flex items-center gap-1 rounded-xl bg-[#1c1917] px-4 py-1.5 text-xs font-medium text-white hover:bg-[#332e2b] disabled:opacity-45 cursor-pointer"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        {t.courseSaveBtn}
                      </button>
                    </div>
                  </form>

                  {courseCaptures.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      {(
                        [
                          { id: 'all' as const, label: `${t.captureFilterAll} (${courseCaptures.length})` },
                          { id: 'pending' as const, label: `${t.captureFilterPending} (${pendingCaptureCount})` },
                          {
                            id: 'verified' as const,
                            label: `${t.captureFilterVerified} (${courseCaptures.length - pendingCaptureCount})`,
                          },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setCaptureFilter(opt.id)}
                          className={`rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
                            captureFilter === opt.id
                              ? 'border-[#1c1917] bg-[#1c1917] text-white'
                              : 'border-[#e7e0d9] bg-white text-[#57534e] hover:border-[#cfc6bd]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  )}

                  {filteredCaptures.length === 0 ? (
                    <div className="rounded-2xl border border-[#e7e0d9] bg-white p-8 text-center text-xs text-[#9b938b]">
                      {t.courseEmptyNotes}
                    </div>
                  ) : (
                    filteredCaptures.map((cap) => {
                      const pendingCount = cap.uncertainDetails?.length ?? cap.uncertainSpans.length;
                      return (
                        <div
                          key={cap.id}
                          onClick={() => onInspectCapture(cap.id)}
                          className="rounded-2xl border border-[#e7e0d9] bg-white p-4 copilot-card-shadow transition-colors hover:border-[#cfc6bd] cursor-pointer"
                        >
                          <div className="mb-2 flex items-center justify-between gap-2">
                            <div className="flex min-w-0 items-center gap-2">
                              <span className="truncate text-sm font-semibold text-[#1c1917]">
                                {cap.title}
                              </span>
                              {pendingCount > 0 ? (
                                <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[10.5px] font-medium text-amber-800">
                                  <AlertTriangle className="h-2.5 w-2.5" />
                                  {t.capturePendingCount(pendingCount)}
                                </span>
                              ) : (
                                cap.mediaDataUrl && (
                                  <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10.5px] font-medium text-emerald-800">
                                    <CheckCircle2 className="h-2.5 w-2.5" />
                                    {t.captureVerifiedBadge}
                                  </span>
                                )
                              )}
                            </div>
                            <div className="flex shrink-0 items-center gap-0.5">
                              {onAddReviewCard && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    void handleQuickAddReview(
                                      cap.id,
                                      cap.title,
                                      cap.extractedMarkdown,
                                      cap.linkedDocLocation || cap.title
                                    );
                                  }}
                                  title={t.chatSaveReview}
                                  className="rounded-lg p-1 text-[#9b938b] hover:bg-[#f3eeea] hover:text-[#1c1917] cursor-pointer"
                                >
                                  {reviewSavedId === cap.id ? (
                                    <Check className="h-3.5 w-3.5 text-emerald-700" />
                                  ) : (
                                    <CalendarPlus className="h-3.5 w-3.5" />
                                  )}
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  void onDeleteCapture(cap.id);
                                }}
                                className="rounded-lg p-1 text-[#9b938b] hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>

                          <div className="flex gap-3">
                            {cap.mediaDataUrl && (
                              <img
                                src={cap.mediaDataUrl}
                                alt={cap.title}
                                className="h-16 w-20 shrink-0 rounded-xl border border-[#e7e0d9] object-cover"
                              />
                            )}
                            <div className="min-w-0 flex-1">
                              <RichStudyText
                                content={cap.extractedMarkdown}
                                compact
                                className="text-xs text-[#3f3a36]"
                              />
                            </div>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              )}

              {subTab === 'apprentice' && (
                <div className="space-y-3">
                  <div className="flex flex-wrap justify-end gap-2">
                    {onGenerateCourseExam && onRunCourseExamQuestion && (
                      <button
                        type="button"
                        disabled={
                          !courseSessions.some(
                            (s) => s.brain.concepts.length > 0 || s.brain.rules.length > 0
                          )
                        }
                        onClick={() => setCourseExamOpen(true)}
                        className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50/80 px-3 py-1.5 text-xs font-medium text-amber-900 transition-colors hover:bg-amber-100 disabled:opacity-40 cursor-pointer"
                      >
                        <GraduationCap className="h-3.5 w-3.5" />
                        {t.courseExamBtn}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => void onCreateFreeTalkInCourse(activeCourse.id)}
                      className="rounded-full border border-[#e7e0d9] bg-white px-3 py-1.5 text-xs font-medium text-[#1c1917] transition-colors hover:border-[#1c1917] cursor-pointer"
                    >
                      {t.courseNewFreeTalk}
                    </button>
                    <button
                      type="button"
                      onClick={onOpenNewApprenticeModal}
                      className="rounded-full border border-[#1c1917] bg-[#1c1917] px-3.5 py-1.5 text-xs font-medium text-white transition-colors hover:bg-[#332e2b] cursor-pointer"
                    >
                      {t.courseNewStructured}
                    </button>
                  </div>

                  {courseSessions.length === 0 ? (
                    <div className="rounded-2xl border border-[#e7e0d9] bg-white p-8 text-center text-xs text-[#9b938b]">
                      {t.courseEmptySessions}
                    </div>
                  ) : (
                    <div className="grid gap-3 sm:grid-cols-2">
                      {courseSessions.map((sess) => (
                        <button
                          key={sess.id}
                          type="button"
                          onClick={() => onOpenSession(sess.id)}
                          className="flex items-center justify-between gap-2 rounded-2xl border border-[#e7e0d9] bg-white p-4 text-left copilot-card-shadow transition-all hover:-translate-y-0.5 hover:border-[#1c1917] cursor-pointer"
                        >
                          <span className="truncate text-sm font-semibold text-[#1c1917]">
                            {sess.title}
                          </span>
                          <span className="shrink-0 rounded-full bg-[#f3eeea] px-2 py-0.5 font-mono text-[10.5px] font-semibold text-[#1c1917]">
                            {sess.brain.masteryScore}%
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {/* Course Comprehensive Exam Modal */}
      {courseExamOpen && activeCourse && onGenerateCourseExam && onRunCourseExamQuestion && (
        <Suspense fallback={null}>
          <CourseExamModal
            open={courseExamOpen}
            course={activeCourse}
            sessions={courseSessions}
            onClose={() => setCourseExamOpen(false)}
            onGenerateQuestions={onGenerateCourseExam}
            onRunQuestion={onRunCourseExamQuestion}
            onJumpToSession={onOpenSession}
          />
        </Suspense>
      )}

      {/* Centered Standalone New Course Modal */}
      {createOpen && (
        <div
          onClick={() => setCreateOpen(false)}
          className="animate-ea-fade-in fixed inset-0 z-50 flex items-center justify-center bg-[#1c1917]/30 p-4 backdrop-blur-xs"
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={(e) => void handleCreateCourse(e)}
            className="animate-ea-modal w-full max-w-md overflow-hidden rounded-3xl border border-[#e7e0d9] bg-[#faf6f2] shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-[#e7e0d9] bg-white px-6 py-4">
              <h3 className="text-sm font-semibold text-[#1c1917]">
                {editingCourseId ? t.courseEditTitle : t.courseCreateTitle}
              </h3>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="rounded-lg p-1 text-[#78716c] transition-colors hover:bg-[#f3eeea] hover:text-[#1c1917] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-4 px-6 py-5">
              <input
                type="text"
                autoFocus
                required
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder={t.courseNamePlaceholder}
                className="w-full rounded-xl border border-[#e7e0d9] bg-white px-3.5 py-2.5 text-sm text-[#1c1917] focus:border-[#1c1917] focus:outline-none"
              />

              {/* Multi-color accent swatch picker */}
              <div className="space-y-2">
                <div className="text-xs font-medium text-[#6e6760]">{t.courseColorLabel}</div>
                <div className="flex flex-wrap items-center gap-2.5">
                  {COURSE_COLORS.map((hex) => {
                    const selected = newColor === hex;
                    return (
                      <button
                        key={hex}
                        type="button"
                        onClick={() => setNewColor(hex)}
                        style={{ backgroundColor: hex }}
                        aria-label={hex}
                        className={`flex h-7 w-7 items-center justify-center rounded-full transition-transform cursor-pointer ${
                          selected
                            ? 'scale-110 ring-2 ring-[#1c1917] ring-offset-2 ring-offset-[#faf6f2]'
                            : 'hover:scale-105'
                        }`}
                      >
                        {selected && <Check className="h-3.5 w-3.5 text-white" strokeWidth={2.5} />}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Category selector with uniform border */}
              <div className="flex flex-wrap gap-1.5">
                {CATEGORIES.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setNewCategory(cat)}
                    className={`rounded-full border px-3.5 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                      newCategory === cat
                        ? 'border-[#1c1917] bg-[#1c1917] text-white'
                        : 'border-[#e7e0d9] bg-white text-[#57534e] hover:border-[#cfc6bd]'
                    }`}
                  >
                    {t.courseCategoryLabels[cat]}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex justify-end gap-2 border-t border-[#e7e0d9] bg-white px-6 py-3.5">
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="rounded-xl px-4 py-1.5 text-xs font-medium text-[#6e6760] transition-colors hover:bg-[#f3eeea] cursor-pointer"
              >
                {t.settingsCancel}
              </button>
              <button
                type="submit"
                disabled={!newName.trim()}
                className="rounded-xl bg-[#1c1917] px-5 py-1.5 text-xs font-medium text-white transition-colors hover:bg-[#332e2b] disabled:opacity-45 cursor-pointer"
              >
                {editingCourseId ? t.courseEditSave : t.courseCreateConfirm}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
