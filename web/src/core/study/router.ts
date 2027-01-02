import { z } from 'zod';
import type { ReferenceDocument } from '../documents/chunker.js';
import type { LLMClient } from '../llm/client.js';
import type { ChatMessage } from '../prompts/index.js';
import type { Course, CourseCategory, KnowledgeMatch } from './types.js';
import type { WebSearchResult } from './webSearch.js';

export type HomeRouteTarget = 'none' | 'course' | 'reader' | 'apprentice';
export type HomeAnswerStyle = 'default' | 'rigorous' | 'feynman' | 'exam_prep';

export interface HomeExplicitContextRef {
  kind: 'course' | 'document';
  id: string;
  label: string;
  courseId?: string;
}

export interface HomeResolvedContext {
  kind: 'course' | 'document';
  id: string;
  label: string;
  excerpts: string[];
}

export interface HomeSuggestedCourse {
  name: string;
  category: CourseCategory;
  description?: string;
}

export interface HomeRouteActionBadge {
  target: Exclude<HomeRouteTarget, 'none'> | 'capture' | 'create_course';
  label: string;
  courseId?: string;
  documentId?: string;
  captureId?: string;
  location?: string | null;
  sessionId?: string;
  suggestedCourse?: HomeSuggestedCourse;
}

export interface HomeChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  attachments?: Array<{ fileName: string; fileType: string }>;
  images?: Array<{ fileName: string; dataUrl: string }>;
  actions?: HomeRouteActionBadge[];
  citations?: Array<{
    title: string;
    courseId: string;
    documentId?: string;
    sessionId?: string;
    location?: string;
  }>;
  webSources?: Array<{
    title: string;
    url: string;
  }>;
  timestamp: number;
}

const CategorySchema = z.preprocess((v) => {
  if (typeof v !== 'string') return 'stem';
  const s = v.trim().toLowerCase();
  if (['stem', 'language', 'humanities', 'general'].includes(s)) return s;
  if (/外|英|语|文|paper|english/.test(s)) return 'language';
  if (/史|哲|政|经|社|法/.test(s)) return 'humanities';
  return 'stem';
}, z.enum(['stem', 'language', 'humanities', 'general']));

const RouteTargetSchema = z.preprocess((v) => {
  if (typeof v !== 'string') return 'none';
  const s = v.trim().toLowerCase();
  if (['course', 'courses', '课程'].includes(s)) return 'course';
  if (['reader', 'read', '精读', '阅读'].includes(s)) return 'reader';
  if (['apprentice', 'xiaowu', '小悟', '电子学生', '费曼'].includes(s)) return 'apprentice';
  return 'none';
}, z.enum(['none', 'course', 'reader', 'apprentice']));

const NullableStr = z.preprocess(
  (v) => (typeof v === 'string' && v.trim().length > 0 ? v.trim() : null),
  z.string().nullable()
);

const CoerceBool = z.preprocess((v) => {
  if (typeof v === 'boolean') return v;
  if (typeof v === 'string') return ['true', 'yes', '1', '是'].includes(v.trim().toLowerCase());
  return false;
}, z.boolean());

export const HomeRouteDecisionSchema = z.object({
  reply: z.preprocess(
    (v) => (typeof v === 'string' && v.trim() ? v.trim() : '已为你整理好相关学习入口。'),
    z.string()
  ),
  route: RouteTargetSchema,
  autoNavigate: CoerceBool,
  targetCourseId: NullableStr,
  newCourse: z.preprocess(
    (v) => {
      if (!v || typeof v !== 'object') return null;
      const obj = v as Record<string, unknown>;
      if (typeof obj.name !== 'string' || !obj.name.trim()) return null;
      return obj;
    },
    z
      .object({
        name: z.string().min(1),
        code: z.preprocess(
          (v) => (typeof v === 'string' && v.trim() ? v.trim() : undefined),
          z.string().optional()
        ),
        category: CategorySchema,
      })
      .nullable()
  ),
  targetDocumentId: NullableStr,
  targetLocation: NullableStr,
  targetSessionId: NullableStr,
  saveNote: z.preprocess(
    (v) => {
      if (!v || typeof v !== 'object') return null;
      const obj = v as Record<string, unknown>;
      if (typeof obj.contentMarkdown !== 'string' || !obj.contentMarkdown.trim()) return null;
      return obj;
    },
    z
      .object({
        title: z.preprocess(
          (v) => (typeof v === 'string' && v.trim() ? v.trim() : '课堂速记'),
          z.string()
        ),
        contentMarkdown: z.string().min(1),
      })
      .nullable()
  ),
  apprenticeTopic: NullableStr,
  apprenticeStarterMessage: NullableStr,
  actionLabel: NullableStr,
  relevantHitIndices: z
    .preprocess((v) => {
      if (!Array.isArray(v)) return [];
      return v
        .map((n) => (typeof n === 'number' ? n : Number.parseInt(String(n), 10)))
        .filter((n) => Number.isInteger(n) && n >= 1);
    }, z.array(z.number().int().positive()))
    .default([]),
  relevantWebIndices: z
    .preprocess((v) => {
      if (!Array.isArray(v)) return [];
      return v
        .map((n) => {
          if (typeof n === 'number') return n;
          const cleaned = String(n).replace(/^W/i, '').trim();
          return Number.parseInt(cleaned, 10);
        })
        .filter((n) => Number.isInteger(n) && n >= 1);
    }, z.array(z.number().int().positive()))
    .default([]),
});

export type HomeRouteDecision = z.infer<typeof HomeRouteDecisionSchema>;

export interface HomeRouteContext {
  userText: string;
  language?: 'zh' | 'en';
  /** Local wall-clock date/time string so the LLM always knows today's real date */
  currentDateTime?: string;
  attachedFiles: Array<{ fileName: string; fileType: string; excerpt: string }>;
  courses: Course[];
  documents: ReferenceDocument[];
  sessions: Array<{ id: string; courseId?: string; title: string; masteryScore: number }>;
  knowledgeHits: KnowledgeMatch[];
  explicitContexts?: HomeResolvedContext[];
  answerStyle?: HomeAnswerStyle;
  webSearch?: boolean;
  webResults?: WebSearchResult[];
  recentMessages?: Array<{ role: 'user' | 'assistant'; content: string }>;
}

export function buildHomeRouterMessages(ctx: HomeRouteContext): ChatMessage[] {
  const courseList = ctx.courses
    .map((c) => `- id="${c.id}" | name="${c.name}" | category=${c.category}`)
    .join('\n');

  const docList = ctx.documents
    .filter((d) => d.sessionId === '')
    .slice(0, 20)
    .map(
      (d) =>
        `- id="${d.id}" | courseId="${d.courseId ?? ''}" | fileName="${d.fileName}" | outline=[${(
          d.outline ?? []
        )
          .map((k) => k.title)
          .slice(0, 4)
          .join(', ')}]`
    )
    .join('\n');

  const sessionList = ctx.sessions
    .slice(0, 12)
    .map(
      (s) =>
        `- id="${s.id}" | courseId="${s.courseId ?? ''}" | title="${s.title}" | mastery=${s.masteryScore}%`
    )
    .join('\n');

  const hitBlock =
    ctx.knowledgeHits.length > 0
      ? ctx.knowledgeHits
          .slice(0, 4)
          .map(
            (h, idx) =>
              `[${idx + 1}] (${h.courseName} / ${h.title} · ${h.location}): ${h.snippet}`
          )
          .join('\n')
      : '（无命中）';

  const webBlock =
    ctx.webResults && ctx.webResults.length > 0
      ? ctx.webResults
          .slice(0, 5)
          .map((w, idx) => `[W${idx + 1}] ${w.title} (${w.url})\n${w.snippet}`)
          .join('\n')
      : '';

  const attachmentBlock =
    ctx.attachedFiles.length > 0
      ? ctx.attachedFiles
          .map(
            (f, idx) =>
              `附件${idx + 1}: ${f.fileName} (${f.fileType})\n摘录：${f.excerpt.slice(0, 500)}`
          )
          .join('\n\n')
      : '（无附件）';

  const historyBlock =
    ctx.recentMessages && ctx.recentMessages.length > 0
      ? ctx.recentMessages
          .slice(-6)
          .map((m) => `${m.role === 'user' ? '用户' : '助手'}：${m.content.slice(0, 600)}`)
          .join('\n')
      : '';

  const isEn = ctx.language === 'en';
  const styleInstruction =
    ctx.answerStyle === 'rigorous'
      ? isEn
        ? '\nAnswer style preference: RIGOROUS — state assumptions/conditions explicitly, provide step-by-step derivations, and note edge cases.'
        : '\n回答风格偏好：严格推导 —— 明确列出前提条件、逐步展开逻辑或数学推导，并指出边界/反例。'
      : ctx.answerStyle === 'feynman'
        ? isEn
          ? '\nAnswer style preference: FEYNMAN — explain intuitively in plain language using a concrete analogy first, then summarize the key rule.'
          : '\n回答风格偏好：费曼通俗 —— 先用直白语言和具体类比讲清本质，再收束到核心结论。'
        : ctx.answerStyle === 'exam_prep'
          ? isEn
            ? '\nAnswer style preference: EXAM PREP — be ultra-concise with bulleted takeaways, key formulas, and common pitfalls.'
            : '\n回答风格偏好：考前速记 —— 用紧凑要点列出核心定义、必背公式与高频陷阱。'
          : '';

  const explicitContextBlock =
    ctx.explicitContexts && ctx.explicitContexts.length > 0
      ? ctx.explicitContexts
          .map(
            (ec, idx) =>
              `[@${idx + 1}] (${ec.kind === 'course' ? '课程' : '资料'} id="${ec.id}" · ${ec.label})\n${ec.excerpts
                .map((ex) => `- ${ex}`)
                .join('\n')}`
          )
          .join('\n\n')
      : '';

  const nowLabel =
    ctx.currentDateTime ??
    new Date().toLocaleString(isEn ? 'en-US' : 'zh-CN', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      weekday: 'long',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
  return [
    {
      role: 'system',
      content: `你是 ge-fēra 的中枢学习助手与智能路由器。你既可以直接回答用户的学科疑问（数学公式用 LaTeX $...$ / $$...$$，代码用 fenced code block，语言简洁克制），也可以根据用户的意图和上传的资料，自动路由到三个板块：
1. "course"（课程）：新建课程、将资料归档到某课程、或在课程下保存公式/课堂笔记（填写 saveNote）。
2. "reader"（精读）：上传新资料要求精读/翻译/拆解，或要求打开/查找已有讲义精读。
3. "apprentice"（小悟 · 电子学生）：用户想“讲给小悟听 / 费曼复述 / 考考小悟 / 检验自己有没有真懂 / 闭卷排雷”。
4. "none"：纯粹的问答、推导、检索或闲聊，留在对话页直接回答即可。

输出语言要求：${isEn ? 'Reply and actionLabel MUST be written in concise natural English.' : 'reply 与 actionLabel 使用简洁自然的中文。'}${styleInstruction}

重要判断规则：
- 若用户上传了资料文件：必须匹配最合适的已有课程 targetCourseId（或若完全属于新学科则填写 newCourse），并根据用户意图路由到 "reader"（默认精读）、"apprentice"（若明确要考小悟/排雷）或 "course"（若只要求归档整理）。
- 若用户明确发出跳转指令（如“打开…精读”“去教小悟”“帮我建一门课并进入” / "open reader", "quiz my AI student", "create course"），设 autoNavigate: true；若只是问答或顺手记一条笔记，设 autoNavigate: false。
- 只允许引用下方列表中真实存在的 targetCourseId / targetDocumentId / targetSessionId，严禁编造 ID。
- **严禁强行关联无关资料**：若用户提问的主题在已有课程资料或【本地知识库检索命中】中没有直接对应内容（例如问一个尚未入库的算法/概念），必须把 targetDocumentId、targetSessionId、actionLabel 均设为 null，并把 relevantHitIndices 设为 []！只有真正强相关且回复中可对照的命中才填入 relevantHitIndices。
- **严禁硬凑联网网址**：仅当你的回复确实依据了【实时联网检索结果】中某些高度相关的网页时，才将对应编号（如 [1] 或 [1, 2]，对应 [W1]、[W2]）填入 relevantWebIndices；若问题不需要网页来源（如概念讲解、公式推导、闲聊）或检索结果不够强相关，必须填 []！宁缺毋滥，不要凑数。
- 回复 reply 必须简洁凝练，不要说废话或自我吹嘘。

请严格输出合法 JSON（务必把 "reply" 放在第一个字段）：
{
  "reply": "给用户的简洁回复（支持 Markdown / LaTeX）",
  "route": "none | course | reader | apprentice",
  "autoNavigate": false,
  "targetCourseId": "已有课程 id 或 null",
  "newCourse": { "name": "新课程名", "code": "可选代号", "category": "stem|language|humanities|general" } 或 null,
  "targetDocumentId": "已有文档 id 或 null",
  "targetLocation": "可选章节或页码或 null",
  "targetSessionId": "已有小悟会话 id 或 null",
  "saveNote": { "title": "笔记标题", "contentMarkdown": "整理好的笔记/公式内容" } 或 null,
  "apprenticeTopic": "新建小悟课题名或 null",
  "apprenticeStarterMessage": "若用户已在对话里直接开始讲知识点，可提取供小悟首轮接收，否则 null",
  "actionLabel": "简短跳转按钮文案（仅在需要跳转或存在强相关原文时填写，否则 null）",
  "relevantHitIndices": [1],
  "relevantWebIndices": []
}`,
    },
    {
      role: 'user',
      content: `语言：${isEn ? 'en' : 'zh'}
当前日期与时间：${nowLabel}
已有课程：
${courseList || '（暂无）'}

已有课程资料：
${docList || '（暂无）'}

已有电子学生课题：
${sessionList || '（暂无）'}

本地知识库检索命中：
${hitBlock}
${explicitContextBlock ? `\n用户显式 @ 指定的参考上下文（请优先依据以下内容作答，必要时可引用对应文档）：\n${explicitContextBlock}\n` : ''}
${webBlock ? `\n实时联网检索结果（仅采纳与用户问题直接相关且时效匹配的信息，忽略偏题、过时或地区不符的检索噪音；若检索结果不足以确认最新事实请如实说明）：\n${webBlock}\n` : ''}
${historyBlock ? `最近对话：\n${historyBlock}\n\n` : ''}本次上传附件：
${attachmentBlock}

用户消息：
"""
${ctx.userText || '（用户仅上传了资料）'}
"""`,
    },
  ];
}

export interface HomeImageChatContext {
  userText: string;
  images: Array<{ fileName: string; dataUrl: string }>;
  language?: 'zh' | 'en';
  explicitContexts?: HomeResolvedContext[];
  existingCourseNames?: string[];
  answerStyle?: HomeAnswerStyle;
  recentMessages?: Array<{ role: 'user' | 'assistant'; content: string }>;
}

const SUGGEST_COURSE_MARKER = '<!--GF_SUGGEST_COURSE:';
const SUGGEST_COURSE_COMPLETE_RE = /<!--\s*GF_SUGGEST_COURSE\s*:\s*(\{[\s\S]*?\})\s*-->/i;

/**
 * Strips complete or partial trailing `<!--GF_SUGGEST_COURSE:...-->` markers
 * so hidden course-creation hints never flicker during live streaming.
 */
export function stripTrailingCourseSuggestion(text: string): string {
  let out = text.replace(/<!--\s*GF_SUGGEST_COURSE\s*:\s*\{[\s\S]*?\}\s*-->/gi, '');
  const lastCommentIdx = out.lastIndexOf('<!--');
  if (lastCommentIdx !== -1 && !out.slice(lastCommentIdx).includes('-->')) {
    const tail = out.slice(lastCommentIdx);
    const compactTail = tail.replace(/\s+/g, '');
    if (
      compactTail.startsWith(SUGGEST_COURSE_MARKER) ||
      SUGGEST_COURSE_MARKER.startsWith(compactTail)
    ) {
      out = out.slice(0, lastCommentIdx);
    }
  }
  return out.trimEnd();
}

/**
 * Extracts an optional trailing suggested course marker emitted after explaining an uncategorized board image.
 */
export function parseTrailingCourseSuggestion(rawText: string): {
  cleanText: string;
  suggestedCourse: HomeSuggestedCourse | null;
} {
  const match = SUGGEST_COURSE_COMPLETE_RE.exec(rawText);
  const cleanText = stripTrailingCourseSuggestion(rawText).trim();
  if (!match?.[1]) {
    return { cleanText, suggestedCourse: null };
  }
  try {
    const obj = JSON.parse(match[1]) as {
      name?: unknown;
      category?: unknown;
      description?: unknown;
    };
    const name = typeof obj.name === 'string' ? obj.name.trim().slice(0, 40) : '';
    if (!name) return { cleanText, suggestedCourse: null };
    const rawCat = typeof obj.category === 'string' ? obj.category.trim().toLowerCase() : '';
    const category: CourseCategory = ['stem', 'language', 'humanities', 'general'].includes(rawCat)
      ? (rawCat as CourseCategory)
      : inferCategoryFromText(name);
    const description =
      typeof obj.description === 'string' && obj.description.trim()
        ? obj.description.trim().slice(0, 120)
        : undefined;
    return {
      cleanText,
      suggestedCourse: { name, category, description },
    };
  } catch {
    return { cleanText, suggestedCourse: null };
  }
}

/**
 * Builds direct multimodal vision Q&A messages without forcing unrelated courses or JSON wrappers.
 */
export function buildHomeImageChatMessages(ctx: HomeImageChatContext): ChatMessage[] {
  const isEn = ctx.language === 'en';
  const hasExplicitCourse = Boolean(ctx.explicitContexts?.some((e) => e.kind === 'course'));
  const styleInstruction =
    ctx.answerStyle === 'rigorous'
      ? isEn
        ? '\nAnswer style preference: RIGOROUS — state assumptions/conditions explicitly, provide step-by-step derivations, and note edge cases.'
        : '\n回答风格偏好：严格推导 —— 明确列出前提条件、逐步展开逻辑或数学推导，并指出边界/反例。'
      : ctx.answerStyle === 'feynman'
        ? isEn
          ? '\nAnswer style preference: FEYNMAN — explain intuitively in plain language using a concrete analogy first, then summarize the key rule.'
          : '\n回答风格偏好：费曼通俗 —— 先用直白语言和具体类比讲清本质，再收束到核心结论。'
        : ctx.answerStyle === 'exam_prep'
          ? isEn
            ? '\nAnswer style preference: EXAM PREP — be ultra-concise with bulleted takeaways, key formulas, and common pitfalls.'
            : '\n回答风格偏好：考前速记 —— 用紧凑要点列出核心定义、必背公式与高频陷阱。'
          : '';

  const suggestCourseRule = !hasExplicitCourse
    ? `\n6. **可选新建课程建议（仅在正文完全结束后判断）**：如果这张图是值得系统沉淀的学科知识/板书/架构图，且明显不属于下方去重列表中的已有课程，可在**全文最后单独一行**附加隐藏标记：\`<!--GF_SUGGEST_COURSE:{"name":"简短课程名（<=16字）","category":"stem|language|humanities|general"}-->\`。若只是日常随拍、零碎截图或已属于已有课程，则绝不要输出此标记；正文中不要提及该标记或强行关联已有课程。`
    : '';

  const explicitContextBlock =
    ctx.explicitContexts && ctx.explicitContexts.length > 0
      ? ctx.explicitContexts
          .map(
            (ec, idx) =>
              `[@${idx + 1}] (${ec.kind === 'course' ? '课程' : '资料'} · ${ec.label})\n${ec.excerpts
                .map((ex) => `- ${ex}`)
                .join('\n')}`
          )
          .join('\n\n')
      : '';

  const historyBlock =
    ctx.recentMessages && ctx.recentMessages.length > 0
      ? ctx.recentMessages
          .slice(-6)
          .map((m) => `${m.role === 'user' ? '用户' : '助手'}：${m.content.slice(0, 600)}`)
          .join('\n')
      : '';

  const dedupBlock =
    !hasExplicitCourse && ctx.existingCourseNames && ctx.existingCourseNames.length > 0
      ? `已有课程名（仅用于去重判断是否值得在末尾建议新建课程，严禁在正文中提及或强行关联）：${ctx.existingCourseNames.join('、')}`
      : null;

  const userTextParts = [
    `语言：${isEn ? 'en' : 'zh'}`,
    `图片文件：${ctx.images.map((i) => i.fileName).join(', ')}`,
    dedupBlock,
    explicitContextBlock ? `用户显式 @ 指定的参考上下文：\n${explicitContextBlock}` : null,
    historyBlock ? `最近对话：\n${historyBlock}` : null,
    `用户问题：\n"""\n${ctx.userText || (isEn ? 'Explain the content of this image clearly.' : '请清晰讲解这张图片的核心内容。')}\n"""`,
  ]
    .filter(Boolean)
    .join('\n\n');

  return [
    {
      role: 'system',
      content: `你是 ge-fēra 的多模态学习助手。请仔细阅读用户上传的图片（可能是示意图、架构图、电路/指令流水线图、课堂板书、公式推导、代码截图或习题），直接用清晰结构化的 Markdown + LaTeX（行内 $...$，独立 $$...$$；代码用 fenced code block）回答用户问题。

关键原则：
1. **严格依据图片实际呈现的内容与用户问题作答**；若用户未写具体问题，直接分模块讲解图中的核心结构、关键流程/公式与易错点。
2. **严禁强行关联或编造任何未提及的课程、标签或背景知识**。
3. 字迹或标注模糊的地方请如实标出存疑，不要凭空臆测。
4. 直接输出 Markdown 正文，不要包成 JSON。
5. 输出语言：${isEn ? 'Respond in concise, accurate English.' : '使用简洁准确的中文。'}${suggestCourseRule}${styleInstruction}`,
    },
    {
      role: 'user',
      content: [
        { type: 'text', text: userTextParts },
        ...ctx.images.map((img) => ({
          type: 'image_url' as const,
          image_url: { url: img.dataUrl },
        })),
      ],
    },
  ];
}

export class StudyRouterEngine {
  private readonly llm: LLMClient;

  constructor(llm: LLMClient) {
    this.llm = llm;
  }

  async route(
    ctx: HomeRouteContext,
    options?: { onReplyStream?: (partialReply: string) => void; signal?: AbortSignal }
  ): Promise<HomeRouteDecision> {
    const messages = buildHomeRouterMessages(ctx);
    return this.llm.completeJson(messages, HomeRouteDecisionSchema, {
      temperature: 0.2,
      streamField: options?.onReplyStream ? 'reply' : undefined,
      onStreamText: options?.onReplyStream,
      webSearch: ctx.webSearch,
      signal: options?.signal,
    });
  }

  async answerWithImages(
    ctx: HomeImageChatContext,
    options?: { onReplyStream?: (partialReply: string) => void; signal?: AbortSignal }
  ): Promise<string> {
    const messages = buildHomeImageChatMessages(ctx);
    const wrappedStream = options?.onReplyStream
      ? (partial: string) => options.onReplyStream!(stripTrailingCourseSuggestion(partial))
      : undefined;
    if (this.llm.completeText) {
      return this.llm.completeText(messages, {
        temperature: 0.25,
        onStreamText: wrappedStream,
        signal: options?.signal,
      });
    }
    const fallbackSchema = z.object({ reply: z.string() });
    const res = await this.llm.completeJson(messages, fallbackSchema, {
      temperature: 0.25,
      streamField: wrappedStream ? 'reply' : undefined,
      onStreamText: wrappedStream,
      signal: options?.signal,
    });
    return res.reply;
  }
}

export function inferCategoryFromText(text: string): CourseCategory {
  if (/英语|外文|论文|paper|attention|transformer|grammar|literature/i.test(text)) {
    return 'language';
  }
  if (/历史|哲学|经济|法律|心理|社会|文学/i.test(text)) {
    return 'humanities';
  }
  return 'stem';
}

/**
 * Exports a saved Home conversation to a clean, portable Markdown note.
 */
export function exportConversationToMarkdown(
  conv: {
    title: string;
    messages: HomeChatMessage[];
    createdAt: number;
    updatedAt: number;
  },
  language: 'zh' | 'en' = 'zh'
): string {
  const isEn = language === 'en';
  const exportedAt = new Date(conv.updatedAt || Date.now()).toLocaleString(
    isEn ? 'en-US' : 'zh-CN',
    {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }
  );
  const lines: string[] = [
    `# ${conv.title || (isEn ? 'Conversation' : '对话记录')}`,
    '',
    `> ${isEn ? 'Updated' : '更新时间'}：${exportedAt}`,
    '',
  ];

  for (const msg of conv.messages) {
    const roleLabel =
      msg.role === 'user' ? (isEn ? '## You' : '## 我') : isEn ? '## Assistant' : '## ge-fēra';
    lines.push(roleLabel);
    lines.push('');
    if (msg.attachments && msg.attachments.length > 0) {
      lines.push(
        `_${isEn ? 'Attachments' : '附件'}：${msg.attachments.map((a) => a.fileName).join(', ')}_`
      );
      lines.push('');
    }
    lines.push(msg.content.trim());
    if (msg.webSources && msg.webSources.length > 0) {
      lines.push('');
      lines.push(isEn ? '**Sources:**' : '**参考来源：**');
      for (const src of msg.webSources) {
        lines.push(`- [${src.title}](${src.url})`);
      }
    }
    lines.push('');
  }

  return lines.join('\n').trim() + '\n';
}
