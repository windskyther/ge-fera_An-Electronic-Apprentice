import type { StudentLevel } from '@core/index.js';
import type { AppLanguage } from '../store/db.js';
import { useAppStore } from '../store/useAppStore.js';

export interface Translations {
  appTitle: string;
  // Left Rail & Sidebar
  railTopics: string;
  railNewTopic: string;
  railChat: string;
  railExam: string;
  railBrain: string;
  railReset: string;
  railExport: string;
  railImport: string;
  railArchiveMenu: string;
  // Review Center Edit / Add / Anki / Shortcuts
  reviewAddCard: string;
  reviewEditCard: string;
  reviewFrontPlaceholder: string;
  reviewBackPlaceholder: string;
  reviewExportAnki: string;
  reviewAutoSpeakOn: string;
  reviewAutoSpeakOff: string;
  reviewSpeakSide: string;
  reviewImportCsv: string;
  reviewImportedToast: (n: number) => string;
  reviewImportEmpty: string;
  reviewKeyboardHint: string;
  // HomeChat Export / Archive / Search
  homeExportMd: string;
  homeArchiveCourse: string;
  homeArchivedToast: (courseName: string) => string;
  homeCreateCourseAction: (name: string) => string;
  homeCourseCreatedToast: (name: string) => string;
  captureStreamingBadge: string;
  homeSearchInChat: string;
  homeSearchPlaceholder: string;
  imagePreviewTitle: string;
  imagePreviewClose: string;
  imagePreviewZoomIn: string;
  imagePreviewZoomOut: string;
  imagePreviewReset: string;
  imagePreviewPrev: string;
  imagePreviewNext: string;
  // PDF Region Crop OCR
  readerCropRegionTitle: string;
  readerCropHint: string;
  readerCropOcrBtn: string;
  readerCropQuizBtn: string;
  // HomeChat @ Context & Answer Styles
  homeMentionTitle: string;
  homeMentionCourses: string;
  homeMentionDocs: string;
  homeMentionEmpty: string;
  homeStyleDefault: string;
  homeStyleRigorous: string;
  homeStyleFeynman: string;
  homeStyleExamPrep: string;
  homeStyleTitle: string;
  // Study Analytics & Heatmap
  analyticsTitle: string;
  analyticsStreak: (days: number) => string;
  analyticsStreakLabel: string;
  analyticsKnowledgeLabel: string;
  analyticsFixedLabel: string;
  analyticsCardsLabel: string;
  analyticsHeatmapTitle: string;
  analyticsHeatmapTooltip: (date: string, count: number) => string;
  analyticsCourseProgress: string;
  analyticsBreakthroughs: string;
  analyticsNoBreakthroughs: string;
  railPin: string;
  railUnpin: string;
  railMiniOpen: string;
  railMiniClose: string;
  railSettings: (modeDesc: string) => string;
  demoModeShort: string;
  configuredModelFallback: string;
  sidebarTitle: string;
  sidebarNewFreeTalk: string;
  sidebarNewTopic: string;
  sidebarEmpty: string;
  freeTalkBadge: string;
  sidebarStats: (concepts: number, mastery: number) => string;
  deleteTopic: string;
  // Landing & Header
  landingHeading: string;
  landingPlaceholder: string;
  landingModeBadge: string;
  landingSendTitle: string;
  landingNewStructured: string;
  landingImport: string;
  examinerRefBadge: string;
  pageUnit: string;
  removeRefDoc: string;
  resizeDividerTitle: string;
  docMountedToast: (warnSuffix: string) => string;
  docWarnNote: (warnings: string) => string;
  exportedToast: string;
  importedToast: (title: string) => string;
  importFailedToast: (msg: string) => string;
  miniToggleFailedToast: (msg: string) => string;
  // ChatPanel
  chatEmptyFreeTalk: (name: string) => string;
  chatEmptyStructured: (name: string) => string;
  chatPlaceholderFreeTalk: (name: string) => string;
  chatPlaceholderStructured: (name: string) => string;
  chatNewTopicTitle: string;
  chatAttachDocTitle: string;
  chatBlindExam: string;
  chatBrainGraph: string;
  chatSendTitle: string;
  chatGoExamDirect: string;
  chatDropOverlay: (name: string) => string;
  chatTracebackBanner: string;
  chatCloseTip: string;
  chatTracebackBubbleTag: string;
  chatTracebackFixBtn: string;
  chatTracebackFixPrefix: string;
  chatQuickAnswerBtn: (q: string) => string;
  chatQuickAnswerPrefix: (q: string) => string;
  chatThinkingFreeTalk: (name: string) => string;
  chatThinkingStructured: (name: string) => string;
  // ExamPanel
  examQuestionTab: (idx: number) => string;
  examGenerateBtn: string;
  examGeneratingBtn: string;
  examCustomBtn: string;
  examCustomPromptPlaceholder: string;
  examCustomAnswerPlaceholder: string;
  examCancel: string;
  examAddToBank: string;
  examEmptyHasBrain: string;
  examEmptyNoBrain: string;
  examGeneratingLong: string;
  examBackToChat: string;
  examTargetMisconception: (text: string) => string;
  examRunBtn: (name: string) => string;
  examRunningBtn: string;
  examAnswerHeading: (name: string) => string;
  examRetries: (count: number) => string;
  examHonestAbstentionTitle: string;
  examHonestAbstentionFallback: string;
  examDiagnosisHeading: string;
  examVerdictLabel: string;
  examMisconceptionLabel: string;
  examHintLabel: string;
  examDocRefLabel: string;
  examSourceQuoteTag: string;
  examBackContinue: string;
  examBackFix: string;
  examRuleFallback: string;
  examConceptFallback: string;
  examLocateRuleTitle: (stmt: string) => string;
  examLocateConceptTitle: (label: string) => string;
  // BrainGraph & Avatar
  avatarBrainTitle: (name: string) => string;
  avatarStageTitle: string;
  avatarCloseTitle: string;
  stageTitles: Record<'blank' | 'sprout' | 'glitched' | 'structured' | 'mastered', { title: string; hint: string }>;
  levelShort: Record<StudentLevel, string>;
  levelOptions: Record<StudentLevel, { label: string; tag: string }>;
  graphTabFull: string;
  graphTabShort: string;
  gapsTabFull: string;
  gapsTabShort: string;
  coverageTabShort: string;
  tidyLayout: string;
  tidyLayoutTitle: string;
  brainEmpty: string;
  gapsEmpty: string;
  gapLabel: (idx: number) => string;
  gapResolved: string;
  gapAnswerAction: string;
  nodeStatus: Record<'solid' | 'vague' | 'flawed', string>;
  nodeConfidence: (pct: number) => string;
  nodeFoundation: string;
  nodeFoundationShort: string;
  nodeBlamedTag: string;
  ruleLabelNumbered: (n: string) => string;
  ruleLabelPlain: string;
  ruleBlamedBadge: string;
  ruleBoundary: (cond: string) => string;
  ruleBoundaryTitle: (cond: string) => string;
  traceMsgTitle: (mid: string) => string;
  legendVague: string;
  legendFlawed: string;
  legendSolid: string;
  coverageTitle: string;
  coverageStatus: Record<'covered' | 'partial' | 'flawed' | 'uncovered', string>;
  coverageExtracting: string;
  coverageMissingPrompt: string;
  coverageExtractBtn: string;
  coverageViewNode: string;
  coverageTeachAction: string;
  coverageFixAction: string;
  teachKeyPointPrefix: (title: string) => string;
  // SettingsModal
  settingsTitle: string;
  settingsTabGeneral: string;
  settingsTabModels: string;
  settingsTabData: string;
  settingsGroupPrefs: string;
  settingsGroupTools: string;
  settingsLanguageLabel: string;
  settingsModeLive: string;
  settingsModeDemo: string;
  settingsPresetsLabel: string;
  settingsModelName: string;
  settingsLocalOnly: string;
  settingsDetectOllama: string;
  settingsTestConn: string;
  settingsCancel: string;
  settingsSave: string;
  // NewSessionModal
  newModalTitle: string;
  newTabFreeTalk: string;
  newTabCustom: string;
  newTabPresets: string;
  newStudentLevelLabel: string;
  newStudentNameLabel: string;
  newStartFreeTalk: string;
  newSubjectLabel: string;
  newSubjectPlaceholder: string;
  newNotesLabel: string;
  newUploadBtn: string;
  newParsingBtn: string;
  newNotesPlaceholder: string;
  newCreateBtn: string;
  newCreatingBtn: string;
  newPresetQuestions: (count: number) => string;
  chunkUnit: string;
  // ResetBrainModal
  resetTitle: string;
  resetSelectHint: string;
  resetSelectAll: string;
  resetUnselectAll: string;
  resetCurrentBadge: string;
  resetItemStats: (concepts: number, rules: number, messages: number) => string;
  resetConfirm: string;
  resetConfirmCount: (count: number) => string;
  // MiniCompanion
  miniFreeTalkTitle: string;
  miniCloseTitle: string;
  miniEmptyActive: (name: string) => string;
  miniEmptyDefault: string;
  miniInputPlaceholder: string;
  miniSendTitle: string;
  miniModeApprentice: string;
  miniModeChat: string;
  miniChatPlaceholder: string;
  miniChatEmpty: string;
  miniNewChat: string;
  miniOpacityTitle: string;
  // ge-fēra Navigation & HomeChat
  navChat: string;
  navCourses: string;
  navReader: string;
  navApprentice: string;
  homePlaceholder: string;
  homeDropOverlay: string;
  homeAttachTitle: string;
  homePlusTitle: string;
  homeWebSearchLabel: string;
  homeWebSearchTitle: string;
  homeNewChat: string;
  homeChatsTitle: string;
  homeChatsEmpty: string;
  homeDeleteChat: string;
  homeChatMoreActions: string;
  homeDismissReview: string;
  reviewDrawerTitle: string;
  reviewShowAnswer: string;
  reviewAgain: string;
  reviewGood: string;
  reviewEasy: string;
  reviewTeachApprentice: string;
  reviewStartPrompt: (prompt: string) => string;
  // CourseWorkspace
  courseHeading: string;
  courseNewBtn: string;
  courseCreateTitle: string;
  courseNamePlaceholder: string;
  courseColorLabel: string;
  courseCreateConfirm: string;
  courseImportBtn: string;
  courseImportEmptyBtn: string;
  courseApprenticeBtn: string;
  courseTabDocs: string;
  courseTabNotes: string;
  courseTabAnnotations: string;
  courseTabApprentice: string;
  courseReadBtn: string;
  courseTestApprenticeBtn: string;
  courseOnlyTerms: string;
  courseTermBadge: string;
  courseSourceLink: string;
  courseNoteTitlePlaceholder: string;
  courseNoteBodyPlaceholder: string;
  courseSaveBtn: string;
  courseEmptyDocs: string;
  courseEmptyAnnotations: string;
  courseEmptyNotes: string;
  courseEmptySessions: string;
  courseNewFreeTalk: string;
  courseNewStructured: string;
  courseDeleteTitle: string;
  courseCategoryLabels: Record<'stem' | 'language' | 'humanities' | 'general', string>;
  courseImportedToast: (count: number) => string;
  // ReaderWorkspace
  readerEmpty: string;
  readerGoCourse: string;
  readerLoadingPdf: string;
  readerSelectPage: string;
  readerNoPageText: string;
  readerTabAssist: string;
  readerTabLinks: string;
  readerTabNotes: string;
  readerLevelL1: string;
  readerLevelL2: string;
  readerLevelL3: string;
  readerSelectionLabel: string;
  readerClear: string;
  readerSelectionPlaceholder: string;
  readerQuestionPlaceholder: string;
  readerExplainBtn: string;
  readerDeriveBtn: string;
  readerBilingualBtn: string;
  readerSaveNoteBtn: string;
  readerAddTermBtn: string;
  readerNotePlaceholder: string;
  readerTeachBtn: string;
  readerEmptyLinks: string;
  readerCrossCourseBadge: string;
  readerSavedNoteToast: string;
  readerSavedTermToast: string;
  readerBackToSource: string;
  annotationNewBtn: string;
  annotationQuotePlaceholder: string;
  annotationMarkTerm: string;
  annotationEditTitle: string;
  annotationDocSelectNone: string;
  linkNewBtn: string;
  linkTargetPlaceholder: string;
  linkNotePlaceholder: string;
  linkManualBadge: string;
  linkGroupDocs: string;
  linkGroupSessions: string;
  linkGroupCaptures: string;
  examViewSourceBtn: string;
  examViewCaptureBtn: string;
  codeCopy: string;
  codeCopied: string;
  latexCopy: string;
  latexCopied: string;
  // Week 2: Capture, Sketchpad & Voice
  settingsVisionModel: string;
  settingsVisionPlaceholder: string;
  settingsSearchKey: string;
  settingsSearchKeyPlaceholder: string;
  settingsVoiceLabel: string;
  settingsVoiceAuto: string;
  settingsVoiceRate: string;
  settingsVoicePreview: string;
  settingsVoiceSample: string;
  capturePhotoBtn: string;
  captureVoiceBtn: string;
  captureStopVoiceBtn: string;
  captureInspectTitle: string;
  capturePendingCount: (n: number) => string;
  captureVerifiedBadge: string;
  captureVerifyBtn: string;
  captureApplyFix: string;
  captureEditTab: string;
  capturePreviewTab: string;
  captureZoomHint: string;
  captureQuizBtn: string;
  captureAnalyzing: string;
  sketchOpenBtn: string;
  sketchTitle: string;
  sketchPen: string;
  sketchHighlighter: string;
  sketchEraser: string;
  sketchUndo: string;
  sketchClear: string;
  sketchGrid: string;
  sketchNotePlaceholder: string;
  sketchCheckL1: string;
  sketchCheckL2: string;
  sketchSaveBtn: string;
  sketchQuizBtn: string;
  voiceStartTitle: string;
  voiceStopTitle: string;
  voiceListening: string;
  ttsOnTitle: string;
  ttsOffTitle: string;
  homeReviewCaptureBtn: string;
  // Week 3: Mobile Hub, Cross-Device Relay, Studio & Privacy
  navHub: string;
  mobilePinnedTitle: string;
  mobilePinChat: string;
  mobileUnpinChat: string;
  mobileRenameChat: string;
  mobileRenamePlaceholder: string;
  mobileSearchPlaceholder: string;
  mobileSearchChatsPlaceholder: string;
  mobileHubBoardTile: string;
  mobileHubSyncTile: string;
  mobileHubStudioTile: string;
  mobileHubSketchTile: string;
  settingsPrivacyLabel: string;
  syncTitle: string;
  syncTabHost: string;
  syncTabJoin: string;
  syncWaitingPeer: string;
  syncSignaling: string;
  syncConnecting: string;
  syncCodePlaceholder: string;
  syncPairBtn: string;
  syncDisconnectBtn: string;
  syncModeP2P: string;
  syncModeRelay: string;
  syncAllNow: string;
  syncPushHandoff: string;
  syncPushBrain: string;
  syncPushBoard: string;
  syncOfflineQueue: (n: number) => string;
  syncFlushQueue: string;
  syncConflictTitle: string;
  syncKeepLocal: string;
  syncUseRemote: string;
  syncMergeBoth: string;
  studioTitle: string;
  studioNoCourses: string;
  studioGuide: string;
  studioMistakes: string;
  studioLab: string;
  studioExportMd: string;
  studioPrintPdf: string;
  studioRegenerate: string;
  // Multi-API Profiles
  settingsProfilesLabel: string;
  settingsProfileName: string;
  settingsProfileNamePlaceholder: string;
  settingsProfileAdd: string;
  settingsProfileDelete: string;
  settingsProfileDefaultName: string;
  settingsProfileNewName: (n: number) => string;
  homeSwitchProfileTitle: string;
  // Chat Controls
  chatStop: string;
  chatCopy: string;
  chatCopied: string;
  chatRegenerate: string;
  // Global Quick Search (Ctrl+K)
  quickSearchTitle: string;
  quickSearchPlaceholder: string;
  quickSearchRecent: string;
  quickSearchEmpty: string;
  quickSearchFilterAll: string;
  quickSearchFilterDocs: string;
  quickSearchFilterNotes: string;
  quickSearchFilterStudent: string;
  quickSearchFilterChats: string;
  quickSearchTypeCourse: string;
  quickSearchTypeDoc: string;
  quickSearchTypeAnnotation: string;
  quickSearchTypeCapture: string;
  quickSearchTypeConcept: string;
  quickSearchTypeRule: string;
  quickSearchTypeSession: string;
  quickSearchTypeChat: string;
  // Theme & Chat Edit / Save
  settingsThemeLabel: string;
  settingsThemeLight: string;
  settingsThemeDark: string;
  settingsThemeSystem: string;
  settingsDesktopZoomLabel: string;
  settingsDesktopZoomAuto: string;
  settingsDesktopZoomManual: string;
  settingsDesktopZoomReset: string;
  settingsDesktopZoomHintAuto: string;
  settingsDesktopZoomHintManual: string;
  chatEdit: string;
  chatEditSave: string;
  chatEditCancel: string;
  chatSaveNote: string;
  chatSaveReview: string;
  chatSavedNoteToast: (courseName: string) => string;
  chatSavedReviewToast: (courseName: string) => string;
  chatPickCourse: string;
  // XiaoWu Upgrades: Brain Diff, Direct Node Edit, Multimodal Teaching, Session Management
  brainDiffAddedConcept: (n: number) => string;
  brainDiffUpdatedConcept: (n: number) => string;
  brainDiffAddedRule: (n: number) => string;
  brainDiffUpdatedRule: (n: number) => string;
  brainDiffRemovedRule: (n: number) => string;
  brainDiffResolvedGap: (n: number) => string;
  brainEditNodeTitle: string;
  brainEditRuleTitle: string;
  brainEditLabel: string;
  brainEditUnderstanding: string;
  brainEditStatus: string;
  brainEditStatement: string;
  brainEditCondition: string;
  brainEditSave: string;
  brainDeleteNode: string;
  chatAttachImageTitle: string;
  chatImageFallbackText: string;
  chatDropImageOverlay: (name: string) => string;
  sessionPin: string;
  sessionUnpin: string;
  sessionRename: string;
  sessionCourseUnlinked: string;
  sessionCourseLinkTitle: string;
  sessionCourseUnlink: string;
  // Exam, Reader PDF, Course Edit & Capture Filter
  examRunAllBtn: (n: number) => string;
  examEditQuestion: string;
  examDeleteQuestion: string;
  examGrowthLabel: (prev: number, next: number) => string;
  examFixedMisconception: (summary: string) => string;
  readerPdfDarkToggle: string;
  readerSearchTitle: string;
  readerSearchPlaceholder: string;
  readerSearchNoMatch: string;
  readerJumpPageTitle: string;
  courseEditTitle: string;
  courseEditSave: string;
  captureFilterAll: string;
  captureFilterPending: string;
  captureFilterVerified: string;
  // Review Center Drawer
  reviewCenterTitle: string;
  reviewTabDue: string;
  reviewTabAll: string;
  reviewAllCourses: string;
  reviewEmptyDue: string;
  reviewEmptyAll: string;
  reviewDueNow: string;
  reviewInDays: (days: number) => string;
  reviewDeleteCard: string;
  mobileHubReviewTile: string;
  // Storage & Full Backup
  settingsStorageLabel: string;
  settingsStoragePdf: string;
  settingsStorageImages: string;
  settingsStorageData: string;
  settingsBackupExport: string;
  settingsBackupImport: string;
  settingsBackupExported: string;
  settingsBackupFailed: (msg: string) => string;
  // Web Search Micro-Status
  homeSearchingWeb: string;
  // Studio Polish & History
  studioPolish: string;
  studioPolishing: string;
  studioHistoryLabel: string;
  studioPolishedBadge: string;
  // Reader Outline & Fit Width
  readerTocTitle: string;
  readerFitWidth: string;
  readerSlideLabel: (n: number) => string;
  // Course Comprehensive Exam
  courseExamBtn: string;
  courseExamTitle: string;
  courseExamSubtitle: (sessions: number, concepts: number, rules: number) => string;
  courseExamEmpty: string;
  courseExamGenerate: string;
  courseExamGenerating: string;
  courseExamRunAll: string;
  courseExamAvgScore: (score: number) => string;
  courseExamWeakTopics: string;
  courseExamGoFix: string;
  // Mermaid
  mermaidShowDiagram: string;
  mermaidShowSource: string;
  mermaidDownloadSvg: string;
  mermaidRenderFallback: string;
  androidBackExitHint: string;
}

const zh: Translations = {
  appTitle: 'ge-fēra',
  railTopics: '学习课题列表',
  railNewTopic: '新建课题',
  railChat: '听课对话',
  railExam: '闭卷考场与错因溯源',
  railBrain: '展开/隐藏显式脑图谱',
  railReset: '清空学生大脑',
  railExport: '导出学生档案 (.json)',
  railImport: '导入学生档案 (.json)',
  railArchiveMenu: '学生档案与大脑管理',
  railPin: '窗口置顶',
  railUnpin: '取消置顶',
  railMiniOpen: '打开半透明伴学小窗',
  railMiniClose: '关闭半透明伴学小窗',
  railSettings: (modeDesc) => `设置（当前：${modeDesc}）`,
  demoModeShort: '演示模式',
  configuredModelFallback: '已配置模型',
  sidebarTitle: '学习课题',
  sidebarNewFreeTalk: '+ 漫谈',
  sidebarNewTopic: '+ 课题',
  sidebarEmpty: '暂无课题',
  freeTalkBadge: '漫谈',
  sidebarStats: (c, m) => `概念 ${c} · 掌握 ${m}%`,
  deleteTopic: '删除课题',
  landingHeading: '想聊点什么？',
  landingPlaceholder: '随口讲讲刚弄懂的概念，直接开聊…',
  landingModeBadge: '自由漫谈',
  landingSendTitle: '开始漫谈（Enter）',
  landingNewStructured: '新建精讲课题',
  landingImport: '导入档案',
  examinerRefBadge: '考官底稿',
  pageUnit: '页',
  removeRefDoc: '移除参考底稿',
  resizeDividerTitle: '拖动调整宽度（双击恢复默认）',
  docMountedToast: (warn) => `已挂载考官参考底稿，正在提炼考点清单${warn}`,
  docWarnNote: (w) => `（注：${w}）`,
  exportedToast: '已导出当前学生档案（.json）',
  importedToast: (title) => `已导入学生档案：${title}`,
  importFailedToast: (msg) => `导入失败：${msg}`,
  miniToggleFailedToast: (msg) => `伴学小窗切换失败：${msg}`,
  chatEmptyFreeTalk: (name) => `想跟「${name}」聊点什么？`,
  chatEmptyStructured: (name) => `老师，今天想教「${name}」什么？`,
  chatPlaceholderFreeTalk: (name) => `随口跟${name}聊聊刚弄懂的概念…`,
  chatPlaceholderStructured: (name) => `用自己的话教教${name}…`,
  chatNewTopicTitle: '新建课题或切换学科副本',
  chatAttachDocTitle: '上传 PDF / Word 参考底稿（仅考官可见）',
  chatBlindExam: '闭卷检验',
  chatBrainGraph: '脑图谱',
  chatSendTitle: '发送讲解（Enter）',
  chatGoExamDirect: '直接去考场',
  chatDropOverlay: (name) => `松开设为考官参考底稿（${name}不可见）`,
  chatTracebackBanner: '已定位考场错因原话，可直接在下方补充纠正。',
  chatCloseTip: '关闭提示',
  chatTracebackBubbleTag: '考场错因溯源指向此条讲解',
  chatTracebackFixBtn: '针对此句纠偏',
  chatTracebackFixPrefix: '纠正一下我刚才讲的内容：',
  chatQuickAnswerBtn: (q) => `解答：${q}`,
  chatQuickAnswerPrefix: (q) => `关于「${q}」：`,
  chatThinkingFreeTalk: (name) => `${name}正在思考…`,
  chatThinkingStructured: (name) => `大脑记录官正在转录规则，${name}正在记笔记…`,
  examQuestionTab: (idx) => `考题 ${idx}`,
  examGenerateBtn: '现出一题',
  examGeneratingBtn: '出题中…',
  examCustomBtn: '自定义出题',
  examCustomPromptPlaceholder: '输入考题题干…',
  examCustomAnswerPlaceholder: '输入标准参考答案',
  examCancel: '取消',
  examAddToBank: '加入题库',
  examEmptyHasBrain: '按当前聊过的内容现出一道陷阱题',
  examEmptyNoBrain: '先回去聊几句再出题',
  examGeneratingLong: '生成考题中…',
  examBackToChat: '回去开聊',
  examTargetMisconception: (text) => `考点边界检测：${text}`,
  examRunBtn: (name) => `派${name}闭卷作答`,
  examRunningBtn: '闭卷推理与判卷中…',
  examAnswerHeading: (name) => `${name}的闭卷作答`,
  examRetries: (count) => `拦截重试 ${count} 次`,
  examHonestAbstentionTitle: '诚实拒答（零泄露）：',
  examHonestAbstentionFallback: '大脑中缺少本题所需的规则或概念，未调用外部常识。',
  examDiagnosisHeading: '考官诊断与错因溯源',
  examVerdictLabel: '判卷结论：',
  examMisconceptionLabel: '认知漏洞：',
  examHintLabel: '补课建议：',
  examDocRefLabel: '原稿对照：',
  examSourceQuoteTag: '溯源原话',
  examBackContinue: '返回课堂继续教',
  examBackFix: '回去补课纠偏',
  examRuleFallback: '已学规则',
  examConceptFallback: '已学概念',
  examLocateRuleTitle: (stmt) => `定位规则：${stmt}`,
  examLocateConceptTitle: (label) => `定位概念：${label}`,
  avatarBrainTitle: (name) => `${name}的显式大脑`,
  avatarStageTitle: '头型阶段',
  avatarCloseTitle: '关闭显式大脑',
  stageTitles: {
    blank: { title: '白纸雏形', hint: '大脑为空，尚未录入知识' },
    sprout: { title: '初学萌芽', hint: '刚记下概念，边界尚模糊' },
    glitched: { title: '误区短路', hint: '考场发现漏洞，等待纠偏' },
    structured: { title: '逻辑成型', hint: '结构趋稳，规则开始串联' },
    mastered: { title: '融会贯通', hint: '核心扎实，高分通过闭卷检验' },
  },
  levelShort: {
    beginner: '零基础',
    intermediate: '初阶',
    advanced: '进阶',
  },
  levelOptions: {
    beginner: { label: '零基础', tag: '完全空白，从头教起' },
    intermediate: { label: '初阶基础', tag: '懂入门前置，直奔核心原理' },
    advanced: { label: '进阶思维', tag: '懂常规定义，专攻深层边界' },
  },
  graphTabFull: '脑内图谱',
  graphTabShort: '图谱',
  gapsTabFull: '知识盲区',
  gapsTabShort: '盲区',
  coverageTabShort: '原稿',
  tidyLayout: '整理',
  tidyLayoutTitle: '重置节点排版',
  brainEmpty: '大脑为空',
  gapsEmpty: '暂无知识盲区',
  gapLabel: (idx) => `疑问 ${idx}`,
  gapResolved: '已解决',
  gapAnswerAction: '去解答 →',
  nodeStatus: {
    solid: '扎实',
    vague: '模糊',
    flawed: '存在误区',
  },
  nodeConfidence: (pct) => `置信度 ${pct}%`,
  nodeFoundation: '前置基础',
  nodeFoundationShort: '前置',
  nodeBlamedTag: '考场错因节点',
  ruleLabelNumbered: (n) => `规则 #${n}`,
  ruleLabelPlain: '规则',
  ruleBlamedBadge: '答错依据',
  ruleBoundary: (cond) => `边界：${cond}`,
  ruleBoundaryTitle: (cond) => `适用边界：${cond}`,
  traceMsgTitle: (mid) => `定位原话 ${mid}`,
  legendVague: '模糊',
  legendFlawed: '误区',
  legendSolid: '扎实',
  coverageTitle: '原稿覆盖度',
  coverageStatus: {
    covered: '已讲透',
    partial: '待补全',
    flawed: '讲偏了',
    uncovered: '未讲到',
  },
  coverageExtracting: '正在提炼原稿核心考点清单…',
  coverageMissingPrompt: '尚有文档未生成考点清单',
  coverageExtractBtn: '提取考点',
  coverageViewNode: '看节点',
  coverageTeachAction: '去讲这块 →',
  coverageFixAction: '去纠偏 →',
  teachKeyPointPrefix: (title) => `我来给你讲讲「${title}」：`,
  settingsTitle: '设置',
  settingsTabGeneral: '通用与外观',
  settingsTabModels: '模型与 API',
  settingsTabData: '存储与备份',
  settingsGroupPrefs: '偏好设置',
  settingsGroupTools: '学习工具',
  settingsLanguageLabel: '界面语言 / Language',
  settingsModeLive: '真实大模型模式',
  settingsModeDemo: '免 Key 演示模式',
  settingsPresetsLabel: '常用接口预设',
  settingsModelName: '模型名称',
  settingsLocalOnly: '仅存本机',
  settingsDetectOllama: '检测 Ollama',
  settingsTestConn: '测试连接',
  settingsCancel: '取消',
  settingsSave: '保存设置',
  newModalTitle: '新建课题',
  newTabFreeTalk: '自由漫谈',
  newTabCustom: '教材 / 笔记精讲',
  newTabPresets: '内置学科副本（3 个）',
  newStudentLevelLabel: '学生知识水平',
  newStudentNameLabel: '学生昵称',
  newStartFreeTalk: '开始漫谈',
  newSubjectLabel: '课题名称 *',
  newSubjectPlaceholder: '例如：概率论 · 贝叶斯定理 / 操作系统 · 死锁',
  newNotesLabel: '导入 PDF / Word 文档或粘贴笔记（仅考官可见）',
  newUploadBtn: '上传 PDF / Word',
  newParsingBtn: '解析中…',
  newNotesPlaceholder: '拖入 .pdf / .docx 文档，或直接粘贴笔记与错题解析',
  newCreateBtn: '创建课题',
  newCreatingBtn: '初始化课题中…',
  newPresetQuestions: (c) => `${c} 道辨析题`,
  chunkUnit: '段',
  resetTitle: '清空学生大脑',
  resetSelectHint: '选择要清空的课题',
  resetSelectAll: '全选',
  resetUnselectAll: '取消全选',
  resetCurrentBadge: '当前',
  resetItemStats: (c, r, m) => `概念 ${c} · 规则 ${r} · 对话 ${m}`,
  resetConfirm: '确认清空',
  resetConfirmCount: (c) => `确认清空 (${c})`,
  miniFreeTalkTitle: '自由漫谈',
  miniCloseTitle: '关闭伴学窗',
  miniEmptyActive: (name) => `跟「${name}」聊点什么…`,
  miniEmptyDefault: '随口聊点什么，直接开始…',
  miniInputPlaceholder: '输入对话…',
  miniSendTitle: '发送（Enter）',
  miniModeApprentice: '小悟',
  miniModeChat: '对话',
  miniChatPlaceholder: '直接提问或粘贴截图…',
  miniChatEmpty: '主对话 · 随时提问或 Ctrl+V 贴图',
  miniNewChat: '新建对话',
  miniOpacityTitle: '调节窗口透明度',
  navChat: '对话',
  navCourses: '课程',
  navReader: '精读',
  navApprentice: '小悟',
  homePlaceholder: '提问、记笔记，或拖入资料…',
  homeDropOverlay: '松开添加资料',
  homeAttachTitle: '上传资料',
  homePlusTitle: '更多功能',
  homeWebSearchLabel: '联网',
  homeWebSearchTitle: '联网搜索',
  homeNewChat: '新对话',
  homeChatsTitle: '对话记录',
  homeChatsEmpty: '暂无对话',
  homeDeleteChat: '删除对话',
  homeChatMoreActions: '更多操作',
  homeDismissReview: '隐藏此项',
  reviewDrawerTitle: '复习',
  reviewShowAnswer: '查看解析',
  reviewAgain: '重来',
  reviewGood: '记得',
  reviewEasy: '牢记',
  reviewTeachApprentice: '讲给小悟 →',
  reviewStartPrompt: (p) => `我想复述巩固一下这道题：${p}`,
  courseHeading: '课程',
  courseNewBtn: '新建',
  courseCreateTitle: '新建课程',
  courseNamePlaceholder: '课程名称',
  courseColorLabel: '颜色',
  courseCreateConfirm: '创建',
  courseImportBtn: '导入',
  courseImportEmptyBtn: '导入 PDF / Word / PPT / Markdown',
  courseApprenticeBtn: '电子学生',
  courseTabDocs: '资料',
  courseTabAnnotations: '批注',
  courseTabNotes: '速记',
  courseTabApprentice: '电子学生',
  courseReadBtn: '精读',
  courseTestApprenticeBtn: '考小悟',
  courseOnlyTerms: '仅术语',
  courseTermBadge: '术语',
  courseSourceLink: '原文',
  courseNoteTitlePlaceholder: '标题',
  courseNoteBodyPlaceholder: '输入笔记或 LaTeX 公式…',
  courseSaveBtn: '保存',
  courseEmptyDocs: '暂无资料',
  courseEmptyAnnotations: '暂无批注',
  courseEmptyNotes: '暂无速记',
  courseEmptySessions: '暂无课题',
  courseNewFreeTalk: '+ 漫谈',
  courseNewStructured: '+ 新建课题',
  courseDeleteTitle: '删除',
  courseCategoryLabels: {
    stem: '理工',
    language: '外文',
    humanities: '人文',
    general: '综合',
  },
  courseImportedToast: (count) => `已导入 ${count} 份资料`,
  readerEmpty: '暂无资料',
  readerGoCourse: '前往课程',
  readerLoadingPdf: '加载中…',
  readerSelectPage: '选中本页',
  readerNoPageText: '本页无可提取文本',
  readerTabAssist: '助学',
  readerTabLinks: '关联',
  readerTabNotes: '批注',
  readerLevelL1: 'L1 提示',
  readerLevelL2: 'L2 详解',
  readerLevelL3: 'L3 考小悟',
  readerSelectionLabel: '选段',
  readerClear: '清空',
  readerSelectionPlaceholder: '划选左侧文本，或直接粘贴…',
  readerQuestionPlaceholder: '追问（可选）',
  readerExplainBtn: '拆解',
  readerDeriveBtn: '推导',
  readerBilingualBtn: '双语',
  readerSaveNoteBtn: '存批注',
  readerAddTermBtn: '+ 术语',
  readerNotePlaceholder: '批注…',
  readerTeachBtn: '讲给小悟 →',
  readerEmptyLinks: '暂无关联',
  readerCrossCourseBadge: '跨课',
  readerSavedNoteToast: '已存批注',
  readerSavedTermToast: '已存术语',
  readerBackToSource: '原文',
  annotationNewBtn: '新建',
  annotationQuotePlaceholder: '摘录或术语…',
  annotationMarkTerm: '术语',
  annotationEditTitle: '编辑',
  annotationDocSelectNone: '不关联资料',
  linkNewBtn: '新建',
  linkTargetPlaceholder: '选择关联目标',
  linkNotePlaceholder: '关联说明（可选）',
  linkManualBadge: '手动',
  linkGroupDocs: '资料',
  linkGroupSessions: '电子学生',
  linkGroupCaptures: '速记与板书',
  examViewSourceBtn: '查看原文 →',
  examViewCaptureBtn: '查看板书 →',
  codeCopy: '复制',
  codeCopied: '已复制',
  latexCopy: '复制 LaTeX',
  latexCopied: '已复制 LaTeX',
  settingsVisionModel: '视觉模型（可选）',
  settingsVisionPlaceholder: '留空则复用主模型',
  settingsSearchKey: '搜索 Key（可选）',
  settingsSearchKeyPlaceholder: '留空使用内置联网',
  settingsVoiceLabel: '朗读音色',
  settingsVoiceAuto: '自动优选',
  settingsVoiceRate: '语速',
  settingsVoicePreview: '试听',
  settingsVoiceSample: '你好，我是小悟，你可以用自己的话把刚学的知识点讲给我听。',
  capturePhotoBtn: '拍板书',
  captureVoiceBtn: '语音',
  captureStopVoiceBtn: '停止',
  captureInspectTitle: '核对板书',
  capturePendingCount: (n) => `${n} 处待核对`,
  captureVerifiedBadge: '已核验',
  captureVerifyBtn: '确认核验',
  captureApplyFix: '采用',
  captureEditTab: '编辑',
  capturePreviewTab: '预览',
  captureZoomHint: '点击缩放原图',
  captureQuizBtn: '考小悟',
  captureAnalyzing: '识别中…',
  sketchOpenBtn: '草稿',
  sketchTitle: '推导草稿',
  sketchPen: '钢笔',
  sketchHighlighter: '荧光',
  sketchEraser: '橡皮',
  sketchUndo: '撤销',
  sketchClear: '清空',
  sketchGrid: '网格',
  sketchNotePlaceholder: '补充说明（可选）',
  sketchCheckL1: 'L1 提示',
  sketchCheckL2: 'L2 核对',
  sketchSaveBtn: '存草稿',
  sketchQuizBtn: '考小悟',
  voiceStartTitle: '语音输入',
  voiceStopTitle: '停止录音',
  voiceListening: '正在听写…',
  ttsOnTitle: '关闭朗读',
  ttsOffTitle: '开启朗读',
  homeReviewCaptureBtn: '核对板书',
  navHub: '工作台',
  mobilePinnedTitle: '置顶',
  mobilePinChat: '置顶',
  mobileUnpinChat: '取消置顶',
  mobileRenameChat: '重命名',
  mobileRenamePlaceholder: '输入新名称',
  mobileSearchPlaceholder: '搜索课程、资料、批注与对话…',
  mobileSearchChatsPlaceholder: '搜索对话标题或内容…',
  mobileHubBoardTile: '拍板书',
  mobileHubSyncTile: '跨端同步',
  mobileHubStudioTile: '成果导出',
  mobileHubSketchTile: '草稿板',
  settingsPrivacyLabel: '端侧隐私脱敏',
  syncTitle: '跨端直连',
  syncTabHost: '生成配对码',
  syncTabJoin: '输入配对码',
  syncWaitingPeer: '等待另一端输入配对码',
  syncSignaling: '准备中…',
  syncConnecting: '连接中…',
  syncCodePlaceholder: '输入 6 位配对码',
  syncPairBtn: '连接',
  syncDisconnectBtn: '断开',
  syncModeP2P: 'P2P 直连',
  syncModeRelay: '加密中继',
  syncAllNow: '一键双向同步',
  syncPushHandoff: '接力当前页',
  syncPushBrain: '传小悟',
  syncPushBoard: '发板书',
  syncOfflineQueue: (n) => `${n} 条待续传`,
  syncFlushQueue: '立即续传',
  syncConflictTitle: '双端冲突',
  syncKeepLocal: '保留本机',
  syncUseRemote: '采用远端',
  syncMergeBoth: '合并两者',
  studioTitle: '成果导出',
  studioNoCourses: '还没有课程，先新建一门课程后再导出成果',
  studioGuide: '复习讲义',
  studioMistakes: '错题避坑本',
  studioLab: '实验报告',
  studioExportMd: '导出 MD',
  studioPrintPdf: '打印 / PDF',
  studioRegenerate: '重新生成',
  settingsProfilesLabel: 'API 配置',
  settingsProfileName: '配置名称',
  settingsProfileNamePlaceholder: '例如：常用主模型',
  settingsProfileAdd: '新建',
  settingsProfileDelete: '删除配置',
  settingsProfileDefaultName: '默认配置',
  settingsProfileNewName: (n) => `配置 ${n}`,
  homeSwitchProfileTitle: '切换 API 配置',
  chatStop: '停止生成',
  chatCopy: '复制',
  chatCopied: '已复制',
  chatRegenerate: '重新生成',
  quickSearchTitle: '全局搜索',
  quickSearchPlaceholder: '搜索课程、资料、批注、板书、小悟与对话…',
  quickSearchRecent: '最近访问',
  quickSearchEmpty: '未找到匹配内容',
  quickSearchFilterAll: '全部',
  quickSearchFilterDocs: '资料',
  quickSearchFilterNotes: '批注与板书',
  quickSearchFilterStudent: '小悟',
  quickSearchFilterChats: '对话',
  quickSearchTypeCourse: '课程',
  quickSearchTypeDoc: '资料',
  quickSearchTypeAnnotation: '批注',
  quickSearchTypeCapture: '板书',
  quickSearchTypeConcept: '概念',
  quickSearchTypeRule: '规则',
  quickSearchTypeSession: '小悟',
  quickSearchTypeChat: '对话',
  settingsThemeLabel: '外观',
  settingsThemeLight: '浅色',
  settingsThemeDark: '深色',
  settingsThemeSystem: '跟随系统',
  settingsDesktopZoomLabel: '页面大小',
  settingsDesktopZoomAuto: '自适应窗口',
  settingsDesktopZoomManual: '手动调节',
  settingsDesktopZoomReset: '重置',
  settingsDesktopZoomHintAuto:
    '拉大或最大化窗口时自动等比放大页面；也可直接点选比例或按 Ctrl +/- 微调',
  settingsDesktopZoomHintManual:
    '当前为固定缩放比例，可拖动滑块或按 Ctrl + / Ctrl - / Ctrl 0 随时调整',
  chatEdit: '编辑',
  chatEditSave: '重新发送',
  chatEditCancel: '取消',
  chatSaveNote: '存为笔记',
  chatSaveReview: '建复习卡',
  chatSavedNoteToast: (courseName) => `已存至「${courseName}」`,
  chatSavedReviewToast: (courseName) => `已加入「${courseName}」复习队列`,
  chatPickCourse: '选择课程',
  brainDiffAddedConcept: (n) => `+${n} 概念`,
  brainDiffUpdatedConcept: (n) => `更新 ${n} 概念`,
  brainDiffAddedRule: (n) => `+${n} 规则`,
  brainDiffUpdatedRule: (n) => `更新 ${n} 规则`,
  brainDiffRemovedRule: (n) => `纠偏 -${n} 规则`,
  brainDiffResolvedGap: (n) => `解开 ${n} 盲区`,
  brainEditNodeTitle: '编辑节点',
  brainEditRuleTitle: '编辑规则',
  brainEditLabel: '概念名称',
  brainEditUnderstanding: '当前理解',
  brainEditStatus: '掌握状态',
  brainEditStatement: '规则陈述',
  brainEditCondition: '适用边界',
  brainEditSave: '保存',
  brainDeleteNode: '删除',
  chatAttachImageTitle: '附带图片讲给小悟听',
  chatImageFallbackText: '（附带讲解图片）',
  chatDropImageOverlay: (name) => `松开将图片发给${name}，或将文档设为考官底稿`,
  sessionPin: '置顶课题',
  sessionUnpin: '取消置顶',
  sessionRename: '重命名',
  sessionCourseUnlinked: '未关联课程',
  sessionCourseLinkTitle: '关联课程',
  sessionCourseUnlink: '取消关联',
  examRunAllBtn: (n) => `一键全考 (${n})`,
  examEditQuestion: '编辑考题',
  examDeleteQuestion: '删除考题',
  examGrowthLabel: (prev, next) => `${prev} → ${next}`,
  examFixedMisconception: (summary) => `已修复原漏洞：${summary}`,
  readerPdfDarkToggle: 'PDF 暗色护眼',
  readerSearchTitle: '文档内搜索',
  readerSearchPlaceholder: '搜索当前文档关键词…',
  readerSearchNoMatch: '无匹配',
  readerJumpPageTitle: '输入页码直达',
  courseEditTitle: '编辑课程',
  courseEditSave: '保存',
  captureFilterAll: '全部',
  captureFilterPending: '待核对',
  captureFilterVerified: '已核验',
  reviewCenterTitle: '复习中心',
  reviewTabDue: '待复习',
  reviewTabAll: '全部',
  reviewAllCourses: '全部课程',
  reviewEmptyDue: '今日已全部复习完成',
  reviewEmptyAll: '暂无复习卡片',
  reviewDueNow: '今日到期',
  reviewInDays: (days) => `${days} 天后`,
  reviewDeleteCard: '删除卡片',
  mobileHubReviewTile: '复习',
  settingsStorageLabel: '本机存储与备份',
  settingsStoragePdf: 'PDF',
  settingsStorageImages: '图片',
  settingsStorageData: '笔记与对话',
  settingsBackupExport: '导出备份',
  settingsBackupImport: '导入恢复',
  settingsBackupExported: '已导出全量工作区备份 (.json)',
  settingsBackupFailed: (msg) => `恢复失败：${msg}`,
  homeSearchingWeb: '联网检索中…',
  studioPolish: 'AI 润色',
  studioPolishing: '润色中…',
  studioHistoryLabel: '已保存版本',
  studioPolishedBadge: 'AI 润色',
  readerTocTitle: '目录大纲',
  readerFitWidth: '适合宽度',
  readerSlideLabel: (n) => `第 ${n} 页`,
  courseExamBtn: '综合模拟考',
  courseExamTitle: '课程综合模拟考',
  courseExamSubtitle: (sessions, concepts, rules) =>
    `已聚合 ${sessions} 个课题 · ${concepts} 概念 · ${rules} 规则`,
  courseExamEmpty: '请先在课程下至少教完 1 个小悟课题',
  courseExamGenerate: '生成综合卷',
  courseExamGenerating: '组卷中…',
  courseExamRunAll: '一键闭卷全考',
  courseExamAvgScore: (score) => `综合均分 ${score}`,
  courseExamWeakTopics: '薄弱课题定位',
  courseExamGoFix: '去补课 →',
  mermaidShowDiagram: '图表',
  mermaidShowSource: '源码',
  mermaidDownloadSvg: '下载 SVG',
  mermaidRenderFallback: '图表语法解析失败，已显示源码',
  androidBackExitHint: '再按一次返回退出',
  reviewAddCard: '新建卡片',
  reviewEditCard: '编辑卡片',
  reviewFrontPlaceholder: '输入正面问题或概念…',
  reviewBackPlaceholder: '输入背面解析或参考答案…',
  reviewExportAnki: '导出 Anki (.csv)',
  reviewAutoSpeakOn: '语音听背：开',
  reviewAutoSpeakOff: '语音听背：关',
  reviewSpeakSide: '朗读',
  reviewImportCsv: '导入 CSV / Anki',
  reviewImportedToast: (n) => `已导入 ${n} 张复习卡`,
  reviewImportEmpty: '未识别到有效卡片（需至少两列：正面, 背面）',
  reviewKeyboardHint: '空格翻面 · 1 重来 · 2 记得 · 3 牢记',
  homeExportMd: '导出 Markdown',
  homeArchiveCourse: '归档至课程',
  homeArchivedToast: (courseName) => `已归档至「${courseName}」`,
  homeCreateCourseAction: (name) => `新建课程 · ${name}`,
  homeCourseCreatedToast: (name) => `已新建课程「${name}」并归档板书`,
  captureStreamingBadge: '正在流式识别…',
  homeSearchInChat: '搜索当前对话',
  homeSearchPlaceholder: '搜索本对话关键词…',
  imagePreviewTitle: '点击预览图片',
  imagePreviewClose: '关闭预览',
  imagePreviewZoomIn: '放大',
  imagePreviewZoomOut: '缩小',
  imagePreviewReset: '重置缩放',
  imagePreviewPrev: '上一张',
  imagePreviewNext: '下一张',
  readerCropRegionTitle: '框选识图 / 截公式',
  readerCropHint: '在 PDF 上拖动框选公式或图表区域',
  readerCropOcrBtn: '识图转公式',
  readerCropQuizBtn: '截此图考小悟',
  homeMentionTitle: '引用课程或资料 (@)',
  homeMentionCourses: '课程',
  homeMentionDocs: '资料',
  homeMentionEmpty: '无匹配课程或资料',
  homeStyleDefault: '默认',
  homeStyleRigorous: '严格推导',
  homeStyleFeynman: '费曼通俗',
  homeStyleExamPrep: '考前速记',
  homeStyleTitle: '回答风格',
  analyticsTitle: '学习复盘',
  analyticsStreak: (days) => `连续 ${days} 天`,
  analyticsStreakLabel: '连续学习',
  analyticsKnowledgeLabel: '大脑知识',
  analyticsFixedLabel: '已修漏洞',
  analyticsCardsLabel: '已掌握卡',
  analyticsHeatmapTitle: '近 12 周学习热力图',
  analyticsHeatmapTooltip: (date, count) => `${date}：${count} 次学习活动`,
  analyticsCourseProgress: '课程掌握度',
  analyticsBreakthroughs: '近期攻克的认知盲区',
  analyticsNoBreakthroughs: '完成小悟闭卷纠偏提分后会记录在这里',
};

const en: Translations = {
  appTitle: 'ge-fēra',
  railTopics: 'Study Topics',
  railNewTopic: 'New Topic',
  railChat: 'Teaching Chat',
  railExam: 'Blind Exam & Traceback',
  railBrain: 'Toggle Explicit Brain Graph',
  railReset: 'Reset Student Brain',
  railExport: 'Export Archive (.json)',
  railImport: 'Import Archive (.json)',
  railArchiveMenu: 'Student Archive & Brain',
  railPin: 'Always on Top',
  railUnpin: 'Unpin Window',
  railMiniOpen: 'Open Translucent Mini Window',
  railMiniClose: 'Close Translucent Mini Window',
  railSettings: (modeDesc) => `Settings (${modeDesc})`,
  demoModeShort: 'Demo Mode',
  configuredModelFallback: 'Configured Model',
  sidebarTitle: 'Topics',
  sidebarNewFreeTalk: '+ Free-Talk',
  sidebarNewTopic: '+ Topic',
  sidebarEmpty: 'No topics yet',
  freeTalkBadge: 'Chat',
  sidebarStats: (c, m) => `${c} concepts · ${m}%`,
  deleteTopic: 'Delete topic',
  landingHeading: "What's on your mind?",
  landingPlaceholder: 'Explain something you just learned to start chatting…',
  landingModeBadge: 'Free-Talk',
  landingSendTitle: 'Start Free-Talk (Enter)',
  landingNewStructured: 'New Structured Topic',
  landingImport: 'Import Archive',
  examinerRefBadge: 'Ref',
  pageUnit: 'p',
  removeRefDoc: 'Remove reference document',
  resizeDividerTitle: 'Drag to resize (double-click to reset)',
  docMountedToast: (warn) => `Reference attached for Examiner; extracting key points${warn}`,
  docWarnNote: (w) => ` (${w})`,
  exportedToast: 'Student archive exported (.json)',
  importedToast: (title) => `Imported topic: ${title}`,
  importFailedToast: (msg) => `Import failed: ${msg}`,
  miniToggleFailedToast: (msg) => `Mini window error: ${msg}`,
  chatEmptyFreeTalk: (name) => `What would you like to chat about with ${name}?`,
  chatEmptyStructured: (name) => `What would you like to teach ${name} today?`,
  chatPlaceholderFreeTalk: (name) => `Casually explain a concept to ${name}…`,
  chatPlaceholderStructured: (name) => `Teach ${name} in your own words…`,
  chatNewTopicTitle: 'New topic or preset',
  chatAttachDocTitle: 'Upload PDF / Word reference (Examiner-only)',
  chatBlindExam: 'Blind Exam',
  chatBrainGraph: 'Brain Graph',
  chatSendTitle: 'Send (Enter)',
  chatGoExamDirect: 'Go to Exam',
  chatDropOverlay: (name) => `Drop to attach as Examiner reference (hidden from ${name})`,
  chatTracebackBanner: 'Located the source explanation from exam traceback. Clarify or correct below.',
  chatCloseTip: 'Dismiss',
  chatTracebackBubbleTag: 'Exam traceback points to this explanation',
  chatTracebackFixBtn: 'Correct This',
  chatTracebackFixPrefix: 'Let me correct what I just explained: ',
  chatQuickAnswerBtn: (q) => `Answer: ${q}`,
  chatQuickAnswerPrefix: (q) => `About "${q}": `,
  chatThinkingFreeTalk: (name) => `${name} is thinking…`,
  chatThinkingStructured: (name) => `Recording brain graph while ${name} takes notes…`,
  examQuestionTab: (idx) => `Q${idx}`,
  examGenerateBtn: 'Generate Q',
  examGeneratingBtn: 'Generating…',
  examCustomBtn: 'Custom Q',
  examCustomPromptPlaceholder: 'Enter exam question…',
  examCustomAnswerPlaceholder: 'Enter reference answer',
  examCancel: 'Cancel',
  examAddToBank: 'Add Question',
  examEmptyHasBrain: 'Generate a targeted question from what you discussed',
  examEmptyNoBrain: 'Chat a bit first before generating an exam question',
  examGeneratingLong: 'Generating question…',
  examBackToChat: 'Back to Chat',
  examTargetMisconception: (text) => `Boundary probe: ${text}`,
  examRunBtn: (name) => `Test ${name} (Closed-Book)`,
  examRunningBtn: 'Reasoning & grading…',
  examAnswerHeading: (name) => `${name}'s Closed-Book Answer`,
  examRetries: (count) => `${count} retries`,
  examHonestAbstentionTitle: 'Honest Abstention (Zero Leakage): ',
  examHonestAbstentionFallback: 'Required rules or concepts are not in the explicit brain.',
  examDiagnosisHeading: 'Examiner Diagnosis & Traceback',
  examVerdictLabel: 'Verdict: ',
  examMisconceptionLabel: 'Misconception: ',
  examHintLabel: 'Next Step: ',
  examDocRefLabel: 'Source Ref: ',
  examSourceQuoteTag: 'Source Quote',
  examBackContinue: 'Continue Teaching',
  examBackFix: 'Fix in Class',
  examRuleFallback: 'Learned Rule',
  examConceptFallback: 'Learned Concept',
  examLocateRuleTitle: (stmt) => `Focus rule: ${stmt}`,
  examLocateConceptTitle: (label) => `Focus concept: ${label}`,
  avatarBrainTitle: (name) => `${name}'s Brain`,
  avatarStageTitle: 'Evolution stages',
  avatarCloseTitle: 'Close brain panel',
  stageTitles: {
    blank: { title: 'Blank', hint: 'Empty brain, ready to learn' },
    sprout: { title: 'Sprout', hint: 'Initial concepts, boundaries still vague' },
    glitched: { title: 'Glitched', hint: 'Exam flaw detected, needs correction' },
    structured: { title: 'Structured', hint: 'Concepts & rules taking shape' },
    mastered: { title: 'Mastered', hint: 'Solid understanding verified in exam' },
  },
  levelShort: {
    beginner: 'Beginner',
    intermediate: 'Interm.',
    advanced: 'Adv.',
  },
  levelOptions: {
    beginner: { label: 'Beginner', tag: 'Blank slate, start from scratch' },
    intermediate: { label: 'Intermediate', tag: 'Knows basics, focus on core logic' },
    advanced: { label: 'Advanced', tag: 'Knows definitions, probe edge cases' },
  },
  graphTabFull: 'Brain Graph',
  graphTabShort: 'Graph',
  gapsTabFull: 'Open Gaps',
  gapsTabShort: 'Gaps',
  coverageTabShort: 'Source',
  tidyLayout: 'Tidy',
  tidyLayoutTitle: 'Reset node layout',
  brainEmpty: 'Brain is empty',
  gapsEmpty: 'No open gaps',
  gapLabel: (idx) => `Gap ${idx}`,
  gapResolved: 'Resolved',
  gapAnswerAction: 'Answer →',
  nodeStatus: {
    solid: 'Solid',
    vague: 'Vague',
    flawed: 'Flawed',
  },
  nodeConfidence: (pct) => `Conf. ${pct}%`,
  nodeFoundation: 'Foundation',
  nodeFoundationShort: 'Base',
  nodeBlamedTag: 'Exam Root Cause',
  ruleLabelNumbered: (n) => `Rule #${n}`,
  ruleLabelPlain: 'Rule',
  ruleBlamedBadge: 'Flawed Basis',
  ruleBoundary: (cond) => `Scope: ${cond}`,
  ruleBoundaryTitle: (cond) => `Boundary condition: ${cond}`,
  traceMsgTitle: (mid) => `Jump to message ${mid}`,
  legendVague: 'Vague',
  legendFlawed: 'Flawed',
  legendSolid: 'Solid',
  coverageTitle: 'Source Coverage',
  coverageStatus: {
    covered: 'Covered',
    partial: 'Partial',
    flawed: 'Flawed',
    uncovered: 'Untaught',
  },
  coverageExtracting: 'Extracting key points from source…',
  coverageMissingPrompt: 'Source key points not extracted yet',
  coverageExtractBtn: 'Extract',
  coverageViewNode: 'View Node',
  coverageTeachAction: 'Teach →',
  coverageFixAction: 'Fix →',
  teachKeyPointPrefix: (title) => `Let me explain "${title}": `,
  settingsTitle: 'Settings',
  settingsTabGeneral: 'General',
  settingsTabModels: 'Models & API',
  settingsTabData: 'Storage & Backup',
  settingsGroupPrefs: 'Preferences',
  settingsGroupTools: 'Workspace',
  settingsLanguageLabel: '界面语言 / Language',
  settingsModeLive: 'Live LLM API',
  settingsModeDemo: 'Zero-Key Demo',
  settingsPresetsLabel: 'Provider Presets',
  settingsModelName: 'Model Name',
  settingsLocalOnly: 'Stored locally only',
  settingsDetectOllama: 'Detect Ollama',
  settingsTestConn: 'Test Connection',
  settingsCancel: 'Cancel',
  settingsSave: 'Save',
  newModalTitle: 'New Topic',
  newTabFreeTalk: 'Free-Talk',
  newTabCustom: 'Notes / PDF & Word',
  newTabPresets: 'Built-in Presets (3)',
  newStudentLevelLabel: 'Student Knowledge Level',
  newStudentNameLabel: 'Student Name',
  newStartFreeTalk: 'Start Chatting',
  newSubjectLabel: 'Topic Title *',
  newSubjectPlaceholder: 'e.g. Probability · Bayes Theorem / OS · Deadlock',
  newNotesLabel: 'Upload PDF / Word or paste notes (Examiner-only)',
  newUploadBtn: 'Upload PDF / Word',
  newParsingBtn: 'Parsing…',
  newNotesPlaceholder: 'Drop .pdf / .docx files here, or paste notes & worked examples',
  newCreateBtn: 'Create Topic',
  newCreatingBtn: 'Initializing…',
  newPresetQuestions: (c) => `${c} questions`,
  chunkUnit: 'sec',
  resetTitle: 'Reset Student Brain',
  resetSelectHint: 'Select topics to reset',
  resetSelectAll: 'Select all',
  resetUnselectAll: 'Unselect all',
  resetCurrentBadge: 'Active',
  resetItemStats: (c, r, m) => `${c} concepts · ${r} rules · ${m} msgs`,
  resetConfirm: 'Reset',
  resetConfirmCount: (c) => `Reset (${c})`,
  miniFreeTalkTitle: 'Free-Talk',
  miniCloseTitle: 'Close mini window',
  miniEmptyActive: (name) => `Chat with ${name}…`,
  miniEmptyDefault: 'Say anything to start…',
  miniInputPlaceholder: 'Message…',
  miniSendTitle: 'Send (Enter)',
  miniModeApprentice: 'XiaoWu',
  miniModeChat: 'Chat',
  miniChatPlaceholder: 'Ask anything or paste a screenshot…',
  miniChatEmpty: 'Home Chat · Ask or Ctrl+V a screenshot',
  miniNewChat: 'New chat',
  miniOpacityTitle: 'Window opacity',
  navChat: 'Chat',
  navCourses: 'Courses',
  navReader: 'Read',
  navApprentice: 'Tutor',
  homePlaceholder: 'Ask, jot a note, or drop files…',
  homeDropOverlay: 'Drop files to attach',
  homeAttachTitle: 'Attach files',
  homePlusTitle: 'More options',
  homeWebSearchLabel: 'Web',
  homeWebSearchTitle: 'Web search',
  homeNewChat: 'New Chat',
  homeChatsTitle: 'Chats',
  homeChatsEmpty: 'No chats yet',
  homeDeleteChat: 'Delete chat',
  homeChatMoreActions: 'More actions',
  homeDismissReview: 'Dismiss',
  reviewDrawerTitle: 'Review',
  reviewShowAnswer: 'Show Answer',
  reviewAgain: 'Again',
  reviewGood: 'Good',
  reviewEasy: 'Easy',
  reviewTeachApprentice: 'Teach Student →',
  reviewStartPrompt: (p) => `Let me review and explain this question in my own words: ${p}`,
  courseHeading: 'Courses',
  courseNewBtn: 'New',
  courseCreateTitle: 'New Course',
  courseNamePlaceholder: 'Course name',
  courseColorLabel: 'Color',
  courseCreateConfirm: 'Create',
  courseImportBtn: 'Import',
  courseImportEmptyBtn: 'Import PDF / Word / PPT / Markdown',
  courseApprenticeBtn: 'AI Student',
  courseTabDocs: 'Files',
  courseTabAnnotations: 'Notes',
  courseTabNotes: 'Quick',
  courseTabApprentice: 'AI Student',
  courseReadBtn: 'Read',
  courseTestApprenticeBtn: 'Quiz',
  courseOnlyTerms: 'Terms Only',
  courseTermBadge: 'Term',
  courseSourceLink: 'Source',
  courseNoteTitlePlaceholder: 'Title',
  courseNoteBodyPlaceholder: 'Write a note or LaTeX formula…',
  courseSaveBtn: 'Save',
  courseEmptyDocs: 'No files yet',
  courseEmptyAnnotations: 'No notes yet',
  courseEmptyNotes: 'No quick notes yet',
  courseEmptySessions: 'No topics yet',
  courseNewFreeTalk: '+ Free-Talk',
  courseNewStructured: '+ New Topic',
  courseDeleteTitle: 'Delete',
  courseCategoryLabels: {
    stem: 'STEM',
    language: 'Lang',
    humanities: 'Arts',
    general: 'General',
  },
  courseImportedToast: (count) => `Imported ${count} file(s)`,
  readerEmpty: 'No document open',
  readerGoCourse: 'Go to Courses',
  readerLoadingPdf: 'Loading…',
  readerSelectPage: 'Select Page',
  readerNoPageText: 'No selectable text on this page',
  readerTabAssist: 'Assist',
  readerTabLinks: 'Links',
  readerTabNotes: 'Notes',
  readerLevelL1: 'L1 Hint',
  readerLevelL2: 'L2 Detail',
  readerLevelL3: 'L3 Quiz',
  readerSelectionLabel: 'Selection',
  readerClear: 'Clear',
  readerSelectionPlaceholder: 'Highlight text on the left, or paste here…',
  readerQuestionPlaceholder: 'Follow-up (optional)',
  readerExplainBtn: 'Explain',
  readerDeriveBtn: 'Derive',
  readerBilingualBtn: 'Bilingual',
  readerSaveNoteBtn: 'Save',
  readerAddTermBtn: '+ Term',
  readerNotePlaceholder: 'Note…',
  readerTeachBtn: 'Teach Student →',
  readerEmptyLinks: 'No linked items',
  readerCrossCourseBadge: 'Cross',
  readerSavedNoteToast: 'Saved note',
  readerSavedTermToast: 'Saved term',
  readerBackToSource: 'Source',
  annotationNewBtn: 'New',
  annotationQuotePlaceholder: 'Quote or term…',
  annotationMarkTerm: 'Term',
  annotationEditTitle: 'Edit',
  annotationDocSelectNone: 'No file',
  linkNewBtn: 'New',
  linkTargetPlaceholder: 'Select target',
  linkNotePlaceholder: 'Note (optional)',
  linkManualBadge: 'Linked',
  linkGroupDocs: 'Files',
  linkGroupSessions: 'AI Student',
  linkGroupCaptures: 'Notes & Boards',
  examViewSourceBtn: 'View Source →',
  examViewCaptureBtn: 'View Board →',
  codeCopy: 'Copy',
  codeCopied: 'Copied',
  latexCopy: 'Copy LaTeX',
  latexCopied: 'Copied LaTeX',
  settingsVisionModel: 'Vision Model (optional)',
  settingsVisionPlaceholder: 'Leave blank to reuse primary model',
  settingsSearchKey: 'Search Key (optional)',
  settingsSearchKeyPlaceholder: 'Leave blank for built-in search',
  settingsVoiceLabel: 'Voice',
  settingsVoiceAuto: 'Auto (Best)',
  settingsVoiceRate: 'Speed',
  settingsVoicePreview: 'Test',
  settingsVoiceSample: 'Hi, I am XiaoWu. Explain what you just learned in your own words.',
  capturePhotoBtn: 'Board Photo',
  captureVoiceBtn: 'Voice',
  captureStopVoiceBtn: 'Stop',
  captureInspectTitle: 'Inspect Capture',
  capturePendingCount: (n) => `${n} to check`,
  captureVerifiedBadge: 'Verified',
  captureVerifyBtn: 'Mark Verified',
  captureApplyFix: 'Apply',
  captureEditTab: 'Edit',
  capturePreviewTab: 'Preview',
  captureZoomHint: 'Click to zoom',
  captureQuizBtn: 'Quiz',
  captureAnalyzing: 'Analyzing…',
  sketchOpenBtn: 'Sketch',
  sketchTitle: 'Derivation Sketch',
  sketchPen: 'Pen',
  sketchHighlighter: 'Highlight',
  sketchEraser: 'Eraser',
  sketchUndo: 'Undo',
  sketchClear: 'Clear',
  sketchGrid: 'Grid',
  sketchNotePlaceholder: 'Note (optional)',
  sketchCheckL1: 'L1 Hint',
  sketchCheckL2: 'L2 Check',
  sketchSaveBtn: 'Save',
  sketchQuizBtn: 'Quiz',
  voiceStartTitle: 'Voice input',
  voiceStopTitle: 'Stop listening',
  voiceListening: 'Listening…',
  ttsOnTitle: 'Mute speech',
  ttsOffTitle: 'Read aloud',
  homeReviewCaptureBtn: 'Inspect Board',
  navHub: 'More',
  mobilePinnedTitle: 'Pinned',
  mobilePinChat: 'Pin',
  mobileUnpinChat: 'Unpin',
  mobileRenameChat: 'Rename',
  mobileRenamePlaceholder: 'Enter new title',
  mobileSearchPlaceholder: 'Search courses, files, notes…',
  mobileSearchChatsPlaceholder: 'Search chat titles or messages…',
  mobileHubBoardTile: 'Board OCR',
  mobileHubSyncTile: 'Device Sync',
  mobileHubStudioTile: 'Studio',
  mobileHubSketchTile: 'Sketch',
  settingsPrivacyLabel: 'On-device PII Redaction',
  syncTitle: 'Direct Sync',
  syncTabHost: 'Create Code',
  syncTabJoin: 'Enter Code',
  syncWaitingPeer: 'Waiting for peer',
  syncSignaling: 'Preparing…',
  syncConnecting: 'Connecting…',
  syncCodePlaceholder: '6-digit code',
  syncPairBtn: 'Connect',
  syncDisconnectBtn: 'Disconnect',
  syncModeP2P: 'P2P Direct',
  syncModeRelay: 'E2EE Relay',
  syncAllNow: 'Sync Both Ways',
  syncPushHandoff: 'Relay View',
  syncPushBrain: 'Send Brain',
  syncPushBoard: 'Send Board',
  syncOfflineQueue: (n) => `${n} queued`,
  syncFlushQueue: 'Retry',
  syncConflictTitle: 'Sync Conflict',
  syncKeepLocal: 'Keep Local',
  syncUseRemote: 'Use Remote',
  syncMergeBoth: 'Merge Both',
  studioTitle: 'Study Studio',
  studioNoCourses: 'Create a course first to export study artifacts.',
  studioGuide: 'Review Guide',
  studioMistakes: 'Mistake Log',
  studioLab: 'Lab Outline',
  studioExportMd: 'Export MD',
  studioPrintPdf: 'Print / PDF',
  studioRegenerate: 'Refresh',
  settingsProfilesLabel: 'API Profiles',
  settingsProfileName: 'Profile Name',
  settingsProfileNamePlaceholder: 'e.g. Primary API',
  settingsProfileAdd: 'New',
  settingsProfileDelete: 'Delete profile',
  settingsProfileDefaultName: 'Default',
  settingsProfileNewName: (n) => `Profile ${n}`,
  homeSwitchProfileTitle: 'Switch API Profile',
  chatStop: 'Stop',
  chatCopy: 'Copy',
  chatCopied: 'Copied',
  chatRegenerate: 'Regenerate',
  quickSearchTitle: 'Quick Search',
  quickSearchPlaceholder: 'Search courses, files, notes, AI Student, chats…',
  quickSearchRecent: 'Recent',
  quickSearchEmpty: 'No matching results',
  quickSearchFilterAll: 'All',
  quickSearchFilterDocs: 'Files',
  quickSearchFilterNotes: 'Notes',
  quickSearchFilterStudent: 'Student',
  quickSearchFilterChats: 'Chats',
  quickSearchTypeCourse: 'Course',
  quickSearchTypeDoc: 'File',
  quickSearchTypeAnnotation: 'Note',
  quickSearchTypeCapture: 'Board',
  quickSearchTypeConcept: 'Concept',
  quickSearchTypeRule: 'Rule',
  quickSearchTypeSession: 'Student',
  quickSearchTypeChat: 'Chat',
  settingsThemeLabel: 'Appearance',
  settingsThemeLight: 'Light',
  settingsThemeDark: 'Dark',
  settingsThemeSystem: 'System',
  settingsDesktopZoomLabel: 'Page Scale',
  settingsDesktopZoomAuto: 'Auto-fit',
  settingsDesktopZoomManual: 'Manual',
  settingsDesktopZoomReset: 'Reset',
  settingsDesktopZoomHintAuto:
    'Automatically scales the page when enlarging or maximizing the window. Pick a preset or press Ctrl +/- anytime.',
  settingsDesktopZoomHintManual:
    'Fixed page scale. Drag the slider or press Ctrl + / Ctrl - / Ctrl 0 anytime.',
  chatEdit: 'Edit',
  chatEditSave: 'Send',
  chatEditCancel: 'Cancel',
  chatSaveNote: 'Save to Note',
  chatSaveReview: 'Add Review Card',
  chatSavedNoteToast: (courseName) => `Saved to ${courseName}`,
  chatSavedReviewToast: (courseName) => `Added card to ${courseName}`,
  chatPickCourse: 'Select course',
  brainDiffAddedConcept: (n) => `+${n} concept${n > 1 ? 's' : ''}`,
  brainDiffUpdatedConcept: (n) => `~${n} concept${n > 1 ? 's' : ''}`,
  brainDiffAddedRule: (n) => `+${n} rule${n > 1 ? 's' : ''}`,
  brainDiffUpdatedRule: (n) => `~${n} rule${n > 1 ? 's' : ''}`,
  brainDiffRemovedRule: (n) => `-${n} rule${n > 1 ? 's' : ''}`,
  brainDiffResolvedGap: (n) => `Resolved ${n} gap${n > 1 ? 's' : ''}`,
  brainEditNodeTitle: 'Edit Node',
  brainEditRuleTitle: 'Edit Rule',
  brainEditLabel: 'Concept',
  brainEditUnderstanding: 'Understanding',
  brainEditStatus: 'Status',
  brainEditStatement: 'Rule Statement',
  brainEditCondition: 'Boundary Condition',
  brainEditSave: 'Save',
  brainDeleteNode: 'Delete',
  chatAttachImageTitle: 'Attach image to teach',
  chatImageFallbackText: '(Attached image)',
  chatDropImageOverlay: (name) => `Drop images for ${name}, or docs as examiner ref`,
  sessionPin: 'Pin topic',
  sessionUnpin: 'Unpin topic',
  sessionRename: 'Rename',
  sessionCourseUnlinked: 'No course',
  sessionCourseLinkTitle: 'Link course',
  sessionCourseUnlink: 'Unlink course',
  examRunAllBtn: (n) => `Test All (${n})`,
  examEditQuestion: 'Edit question',
  examDeleteQuestion: 'Delete question',
  examGrowthLabel: (prev, next) => `${prev} → ${next}`,
  examFixedMisconception: (summary) => `Fixed prior flaw: ${summary}`,
  readerPdfDarkToggle: 'PDF dark eye-care',
  readerSearchTitle: 'Search in document',
  readerSearchPlaceholder: 'Search in this document…',
  readerSearchNoMatch: 'No matches',
  readerJumpPageTitle: 'Jump to page',
  courseEditTitle: 'Edit Course',
  courseEditSave: 'Save',
  captureFilterAll: 'All',
  captureFilterPending: 'To Check',
  captureFilterVerified: 'Verified',
  reviewCenterTitle: 'Review',
  reviewTabDue: 'Due',
  reviewTabAll: 'All',
  reviewAllCourses: 'All Courses',
  reviewEmptyDue: 'All caught up for today',
  reviewEmptyAll: 'No review cards yet',
  reviewDueNow: 'Due now',
  reviewInDays: (days) => `In ${days}d`,
  reviewDeleteCard: 'Delete card',
  mobileHubReviewTile: 'Review',
  settingsStorageLabel: 'Storage & Backup',
  settingsStoragePdf: 'PDF',
  settingsStorageImages: 'Images',
  settingsStorageData: 'Notes & Chats',
  settingsBackupExport: 'Export Backup',
  settingsBackupImport: 'Restore Backup',
  settingsBackupExported: 'Exported full workspace backup (.json)',
  settingsBackupFailed: (msg) => `Restore failed: ${msg}`,
  homeSearchingWeb: 'Searching web…',
  studioPolish: 'AI Polish',
  studioPolishing: 'Polishing…',
  studioHistoryLabel: 'Saved',
  studioPolishedBadge: 'Polished',
  readerTocTitle: 'Outline',
  readerFitWidth: 'Fit width',
  readerSlideLabel: (n) => `Slide ${n}`,
  courseExamBtn: 'Course Exam',
  courseExamTitle: 'Course Comprehensive Exam',
  courseExamSubtitle: (sessions, concepts, rules) =>
    `Merged ${sessions} topics · ${concepts} concepts · ${rules} rules`,
  courseExamEmpty: 'Teach at least 1 topic in this course first',
  courseExamGenerate: 'Generate Exam',
  courseExamGenerating: 'Generating…',
  courseExamRunAll: 'Run All',
  courseExamAvgScore: (score) => `Avg ${score}`,
  courseExamWeakTopics: 'Weak Topics',
  courseExamGoFix: 'Review Topic →',
  mermaidShowDiagram: 'Diagram',
  mermaidShowSource: 'Source',
  mermaidDownloadSvg: 'Download SVG',
  mermaidRenderFallback: 'Diagram syntax incomplete — showing source',
  androidBackExitHint: 'Press back again to exit',
  reviewAddCard: 'New Card',
  reviewEditCard: 'Edit Card',
  reviewFrontPlaceholder: 'Front question or concept…',
  reviewBackPlaceholder: 'Back answer or explanation…',
  reviewExportAnki: 'Export Anki (.csv)',
  reviewAutoSpeakOn: 'Audio study: ON',
  reviewAutoSpeakOff: 'Audio study: OFF',
  reviewSpeakSide: 'Read aloud',
  reviewImportCsv: 'Import CSV / Anki',
  reviewImportedToast: (n) => `Imported ${n} review card(s)`,
  reviewImportEmpty: 'No valid cards found (need at least Front, Back columns)',
  reviewKeyboardHint: 'Space flip · 1 Again · 2 Good · 3 Easy',
  homeExportMd: 'Export Markdown',
  homeArchiveCourse: 'Archive to Course',
  homeArchivedToast: (courseName) => `Archived to ${courseName}`,
  homeCreateCourseAction: (name) => `Create Course · ${name}`,
  homeCourseCreatedToast: (name) => `Created "${name}" and saved board note`,
  captureStreamingBadge: 'Streaming OCR…',
  homeSearchInChat: 'Search in chat',
  homeSearchPlaceholder: 'Search messages…',
  imagePreviewTitle: 'Click to preview image',
  imagePreviewClose: 'Close preview',
  imagePreviewZoomIn: 'Zoom in',
  imagePreviewZoomOut: 'Zoom out',
  imagePreviewReset: 'Reset zoom',
  imagePreviewPrev: 'Previous image',
  imagePreviewNext: 'Next image',
  readerCropRegionTitle: 'Crop formula / region',
  readerCropHint: 'Drag on PDF to crop a formula or figure',
  readerCropOcrBtn: 'OCR & Verify',
  readerCropQuizBtn: 'Quiz Student',
  homeMentionTitle: 'Reference course or file (@)',
  homeMentionCourses: 'Courses',
  homeMentionDocs: 'Files',
  homeMentionEmpty: 'No matching courses or files',
  homeStyleDefault: 'Default',
  homeStyleRigorous: 'Rigorous',
  homeStyleFeynman: 'Feynman',
  homeStyleExamPrep: 'Exam Prep',
  homeStyleTitle: 'Answer style',
  analyticsTitle: 'Study Insights',
  analyticsStreak: (days) => `${days}d streak`,
  analyticsStreakLabel: 'Streak',
  analyticsKnowledgeLabel: 'Brain Graph',
  analyticsFixedLabel: 'Flaws Fixed',
  analyticsCardsLabel: 'Mastered Cards',
  analyticsHeatmapTitle: '12-Week Activity',
  analyticsHeatmapTooltip: (date, count) => `${date}: ${count} activities`,
  analyticsCourseProgress: 'Course Mastery',
  analyticsBreakthroughs: 'Recent Breakthroughs',
  analyticsNoBreakthroughs: 'Exam breakthroughs will appear here after fixing flaws',
};

const DICTIONARIES: Record<AppLanguage, Translations> = { zh, en };

export function getTranslations(lang: AppLanguage | undefined): Translations {
  return DICTIONARIES[lang === 'en' ? 'en' : 'zh'];
}

export function useI18n(): { lang: AppLanguage; t: Translations } {
  const lang = useAppStore((s) => s.settings.language ?? 'zh');
  return { lang, t: DICTIONARIES[lang === 'en' ? 'en' : 'zh'] };
}
