import { z } from 'zod';
import type { LLMClient } from '../llm/client.js';
import type { ChatMessage } from '../prompts/index.js';
import type { CaptureKind, HelpLevel, UncertainSpanItem } from './types.js';

const UncertainSpanSchema = z.object({
  snippet: z.preprocess(
    (v) => (typeof v === 'string' && v.trim() ? v.trim() : ''),
    z.string()
  ),
  reason: z.preprocess(
    (v) => (typeof v === 'string' && v.trim() ? v.trim() : '疑似字迹模糊或符号易混'),
    z.string()
  ),
  suggestion: z.preprocess(
    (v) => (typeof v === 'string' && v.trim() ? v.trim() : undefined),
    z.string().optional()
  ),
});

export const BoardCaptureAnalysisSchema = z.object({
  title: z.preprocess(
    (v) => (typeof v === 'string' && v.trim() ? v.trim() : '课堂板书'),
    z.string()
  ),
  extractedMarkdown: z.preprocess(
    (v) => (typeof v === 'string' && v.trim() ? v.trim() : '未能识别文字，请手动补充。'),
    z.string()
  ),
  uncertainDetails: z.preprocess(
    (v) => (Array.isArray(v) ? v : []),
    z.array(UncertainSpanSchema).transform((arr) => arr.filter((i) => i.snippet.length > 0))
  ),
  selfCheckPrompt: z.preprocess(
    (v) =>
      typeof v === 'string' && v.trim()
        ? v.trim()
        : '用自己的话复述这张板书的核心推导前提与结论。',
    z.string()
  ),
});

export type BoardCaptureAnalysis = z.infer<typeof BoardCaptureAnalysisSchema>;

export const SketchCheckResultSchema = z.object({
  summary: z.preprocess(
    (v) => (typeof v === 'string' && v.trim() ? v.trim() : '已核对推导草稿'),
    z.string()
  ),
  contentMarkdown: z.preprocess(
    (v) => (typeof v === 'string' && v.trim() ? v.trim() : '请检查关键步骤的符号与前提条件。'),
    z.string()
  ),
  spottedIssues: z.preprocess(
    (v) =>
      Array.isArray(v)
        ? v.map((x) => (typeof x === 'string' ? x.trim() : String(x))).filter(Boolean)
        : [],
    z.array(z.string())
  ),
  selfCheckQuestion: z.preprocess(
    (v) =>
      typeof v === 'string' && v.trim()
        ? v.trim()
        : '如果不看草稿，你能重新讲清楚这一步为什么成立吗？',
    z.string()
  ),
});

export type SketchCheckResult = z.infer<typeof SketchCheckResultSchema>;

export interface BoardCaptureRequest {
  imageDataUrl: string;
  fileName?: string;
  courseName?: string;
  kind: Extract<CaptureKind, 'board_photo' | 'problem_photo' | 'sketch'>;
  hintText?: string;
  language?: 'zh' | 'en';
}

export interface SketchCheckRequest {
  imageDataUrl: string;
  courseName: string;
  documentTitle?: string;
  helpLevel: Exclude<HelpLevel, 'L3'>;
  userNote?: string;
  language?: 'zh' | 'en';
}

export function buildBoardCaptureMessages(req: BoardCaptureRequest): ChatMessage[] {
  const isEn = req.language === 'en';
  const kindLabel =
    req.kind === 'problem_photo'
      ? '习题与解答'
      : req.kind === 'sketch'
        ? '手写推导草稿'
        : '课堂板书/PPT';

  return [
    {
      role: 'system',
      content: `你是 ge-fēra 的【多模态板书识别与核对引擎】，专精大学理工科板书、公式、图表与手写推导整理。
任务：识别图片中的${kindLabel}，转录为结构化 Markdown + LaTeX 公式（行内 $...$，独立 $$...$$；代码用 fenced code block）。

关键原则（可检查、可修正）：
1. 忠实转录，不要凭空捏造图里没有的步骤。
2. 对图片中**模糊、反光、遮挡、容易误识的符号**（如上下标、正负号、$\\theta/0$、$l/1$、边界条件），务必在 \`uncertainDetails\` 中如实列出 \`snippet\`（必须与 extractedMarkdown 中的原文子串一致）、\`reason\` 和候选 \`suggestion\`，交由学生核对确认。
3. 忠实识别图片实际呈现的学科与内容，绝不要强行套用无关的课程背景。
4. 输出语言：${isEn ? 'Write title, explanation, reason, and selfCheckPrompt in concise English.' : '使用简洁准确的中文。'}

严格输出合法 JSON（务必把 "extractedMarkdown" 放在第一个字段）：
{
  "extractedMarkdown": "结构化 Markdown 与 LaTeX 正文",
  "title": "简短标题（<= 20字）",
  "uncertainDetails": [
    { "snippet": "正文里疑似不确定的精确片段", "reason": "为何存疑（如字迹反光/上下标模糊）", "suggestion": "候选修正写法（可选）" }
  ],
  "selfCheckPrompt": "基于这张图提炼的一道费曼自查题"
}`,
    },
    {
      role: 'user',
      content: [
        {
          type: 'text',
          text: [
            `语言：${isEn ? 'en' : 'zh'}`,
            req.courseName?.trim() ? `课程：${req.courseName.trim()}` : null,
            `类型：${req.kind}`,
            `文件名：${req.fileName || 'capture.png'}`,
            req.hintText ? `学生补充：${req.hintText}` : null,
          ]
            .filter(Boolean)
            .join('\n'),
        },
        {
          type: 'image_url',
          image_url: { url: req.imageDataUrl },
        },
      ],
    },
  ];
}

export function buildSketchCheckMessages(req: SketchCheckRequest): ChatMessage[] {
  const isEn = req.language === 'en';
  const levelRule =
    req.helpLevel === 'L1'
      ? '【L1 仅提示思路】：不要直接写出最终答案！只指出手写推导中值得怀疑的一步或需要检查的前提条件，把修正的主动权留给学生。'
      : '【L2 逐行核对推导】：识别手写步骤，明确指出跳步、符号错误或遗漏的边界条件，并给出规范的 LaTeX 修正过程。';

  return [
    {
      role: 'system',
      content: `你是 ge-fēra 的【手写推导诊断引擎】。
${levelRule}
输出语言：${isEn ? 'Respond in concise academic English.' : '使用简洁准确的中文。'}

严格输出合法 JSON：
{
  "summary": "一句核心结论（<= 36字）",
  "contentMarkdown": "含 LaTeX 公式的诊断与建议",
  "spottedIssues": ["定位到的具体问题1", "问题2"],
  "selfCheckQuestion": "用于检验是否真懂的自查问题"
}`,
    },
    {
      role: 'user',
      content: [
        {
          type: 'text',
          text: `语言：${isEn ? 'en' : 'zh'}
课程：${req.courseName}
关联资料：${req.documentTitle || '无'}
帮助梯度：${req.helpLevel}
${req.userNote ? `学生说明：${req.userNote}` : ''}`,
        },
        {
          type: 'image_url',
          image_url: { url: req.imageDataUrl },
        },
      ],
    },
  ];
}

/**
 * Replaces an uncertain span inside extracted Markdown and removes it from the pending review list.
 */
export function applyUncertainSpanFix(
  markdown: string,
  details: UncertainSpanItem[],
  snippet: string,
  replacement: string
): { markdown: string; details: UncertainSpanItem[]; spans: string[] } {
  const nextMarkdown =
    snippet && markdown.includes(snippet) ? markdown.replace(snippet, replacement) : markdown;
  const nextDetails = details.filter((d) => d.snippet !== snippet);
  return {
    markdown: nextMarkdown,
    details: nextDetails,
    spans: nextDetails.map((d) => d.snippet),
  };
}

export class CaptureEngine {
  private readonly llm: LLMClient;

  constructor(llm: LLMClient) {
    this.llm = llm;
  }

  async analyzeBoardImage(
    req: BoardCaptureRequest,
    options?: { onStreamMarkdown?: (partial: string) => void; signal?: AbortSignal }
  ): Promise<BoardCaptureAnalysis> {
    const messages = buildBoardCaptureMessages(req);
    return this.llm.completeJson(messages, BoardCaptureAnalysisSchema, {
      temperature: 0.15,
      maxRetries: 1,
      streamField: options?.onStreamMarkdown ? 'extractedMarkdown' : undefined,
      onStreamText: options?.onStreamMarkdown,
      signal: options?.signal,
    });
  }

  async checkHandwritingSketch(req: SketchCheckRequest): Promise<SketchCheckResult> {
    const messages = buildSketchCheckMessages(req);
    return this.llm.completeJson(messages, SketchCheckResultSchema, {
      temperature: req.helpLevel === 'L1' ? 0.3 : 0.15,
    });
  }
}
