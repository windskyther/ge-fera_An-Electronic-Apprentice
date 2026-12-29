import { z } from 'zod';
import type { ApprenticeBrain } from '../brain/schema.js';
import type { ReferenceDocument } from '../documents/chunker.js';
import type { LLMClient } from '../llm/client.js';
import type {
  ArtifactCitation,
  ArtifactKind,
  Course,
  StudyAnnotation,
  StudyArtifact,
  StudyCapture,
} from './types.js';

export const StudioPolishSchema = z.object({
  contentMarkdown: z.string().min(1),
});

/**
 * Uses the configured LLM to synthesize and polish an assembled study artifact into
 * a cohesive, well-structured Markdown guide while strictly preserving `[n]` citations
 * and LaTeX math expressions.
 */
export async function polishStudioArtifactWithLLM(
  client: LLMClient,
  params: {
    artifact: StudyArtifact;
    courseName: string;
    language?: 'zh' | 'en';
  }
): Promise<StudyArtifact> {
  const isEn = params.language === 'en';
  const systemPrompt = isEn
    ? '你是「学习成果润色编辑」（Study Artifact Editor）。Please polish and organize the following Markdown study artifact into a clear, cohesive, exam-ready document. STRICT RULES: (1) Preserve ALL `[n]` citation markers accurately without inventing or dropping them. (2) Preserve ALL LaTeX math (`$...$` / `$$...$$`) and code blocks verbatim. (3) Do NOT fabricate facts not grounded in the draft. (4) Add a brief 2-3 bullet executive takeaway at the top. Return ONLY valid JSON: {"contentMarkdown": "..."}.'
    : '你是「学习成果润色编辑」。请将以下由课程资料、板书核验、精读批注与小悟错题拼接而成的 Markdown 草稿润色为结构清晰、连贯紧凑、可直接打印复习的成品文档。严格要求：(1) 完整保留所有 `[n]` 来源引用编号，不得捏造或删除引用；(2) 完整保留所有 LaTeX 公式（`$...$` / `$$...$$`）与代码块；(3) 严禁编造草稿中不存在的事实；(4) 在开头提炼一段 2～3 条的「核心速览」。只返回合法 JSON：{"contentMarkdown": "..."}。';

  const userPrompt = isEn
    ? `Course: ${params.courseName}\nTitle: ${params.artifact.title}\n\nDraft Markdown:\n${params.artifact.contentMarkdown}`
    : `课程：${params.courseName}\n标题：${params.artifact.title}\n\n待润色草稿：\n${params.artifact.contentMarkdown}`;

  const parsed = await client.completeJson(
    [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userPrompt },
    ],
    StudioPolishSchema,
    { temperature: 0.25 }
  );

  const now = Date.now();
  return {
    ...params.artifact,
    id: `art_pol_${now}_${Math.random().toString(36).slice(2, 6)}`,
    contentMarkdown: parsed.contentMarkdown.trim(),
    createdAt: now,
    updatedAt: now,
  };
}

export interface StudioSessionInput {
  id: string;
  title: string;
  brain: ApprenticeBrain;
  examHistory: Array<{
    id: string;
    question: { prompt: string; referenceAnswer: string };
    diagnosis: {
      isCorrect: boolean;
      score: number;
      verdict: string;
      misconceptionSummary: string | null;
      suggestedTeachingHint: string;
      documentReference?: string | null;
    };
  }>;
}

export interface BuildStudioArtifactInput {
  course: Course;
  kind: ArtifactKind;
  documents: ReferenceDocument[];
  annotations: StudyAnnotation[];
  captures: StudyCapture[];
  sessions: StudioSessionInput[];
  language?: 'zh' | 'en';
}

/**
 * Synthesizes a structured, strictly traceable study artifact (Review Guide / Mistake Notebook /
 * Lab Report Framework) directly from the student's local course library, verified board captures,
 * annotations/terms, and Electronic Apprentice exam diagnoses.
 */
export function buildTraceableStudioArtifact(input: BuildStudioArtifactInput): StudyArtifact {
  const isEn = input.language === 'en';
  const now = Date.now();
  const citations: ArtifactCitation[] = [];
  const lines: string[] = [];

  const titleByKind: Record<ArtifactKind, string> = isEn
    ? {
        review_guide: `${input.course.name} · Review Guide`,
        mistake_book: `${input.course.name} · Mistake & Pitfall Log`,
        report_draft: `${input.course.name} · Lab Report Outline`,
      }
    : {
        review_guide: `${input.course.name} · 复习讲义`,
        mistake_book: `${input.course.name} · 错题避坑本`,
        report_draft: `${input.course.name} · 实验报告框架`,
      };

  const title = titleByKind[input.kind];
  lines.push(`# ${title}`);
  lines.push('');

  const addCitation = (cit: ArtifactCitation): number => {
    const existingIdx = citations.findIndex(
      (c) => c.sourceType === cit.sourceType && c.sourceId === cit.sourceId && c.location === cit.location
    );
    if (existingIdx >= 0) return existingIdx + 1;
    citations.push(cit);
    return citations.length;
  };

  if (input.kind === 'review_guide') {
    // 1. Document Outlines
    if (input.documents.length > 0) {
      lines.push(isEn ? '## 1. Core Syllabus & Key Points' : '## 一、课程资料核心脉络');
      lines.push('');
      for (const doc of input.documents) {
        const refNum = addCitation({
          label: doc.fileName,
          sourceType: 'document',
          sourceId: doc.id,
        });
        lines.push(`### ${doc.fileName} \`[${refNum}]\``);
        if (doc.outline && doc.outline.length > 0) {
          for (const kp of doc.outline) {
            lines.push(`- **${kp.title}**（${kp.location}）：${kp.summary}`);
          }
        } else if (doc.chunks[0]) {
          lines.push(`- ${doc.chunks[0].text.slice(0, 160).replace(/\s+/g, ' ')}…`);
        }
        lines.push('');
      }
    }

    // 2. Verified Board Captures & Quick Notes
    if (input.captures.length > 0) {
      lines.push(isEn ? '## 2. Board Captures & Formulas' : '## 二、课堂板书与公式推导');
      lines.push('');
      for (const cap of input.captures) {
        const refNum = addCitation({
          label: cap.title,
          sourceType: 'capture',
          sourceId: cap.id,
          location: cap.linkedDocLocation,
        });
        const badge = cap.verified
          ? isEn
            ? 'Verified'
            : '已核验'
          : isEn
            ? 'Pending check'
            : '待核对';
        lines.push(`### ${cap.title}（${badge}）\`[${refNum}]\``);
        lines.push('');
        lines.push(cap.extractedMarkdown.trim());
        lines.push('');
      }
    }

    // 3. Curated Annotations & Bilingual Terms
    if (input.annotations.length > 0) {
      lines.push(isEn ? '## 3. Key Terms & Annotations' : '## 三、术语与精读批注');
      lines.push('');
      for (const ann of input.annotations) {
        const refNum = addCitation({
          label: `${ann.documentName || (isEn ? 'Annotation' : '批注')} · ${ann.location}`,
          sourceType: 'annotation',
          sourceId: ann.id,
          location: ann.location,
        });
        const termPrefix = ann.isTerm ? (isEn ? '[Term] ' : '【术语】') : '';
        lines.push(
          `- **${termPrefix}${ann.quote}**${ann.translation ? ` — ${ann.translation}` : ''} \`[${refNum}]\``
        );
        if (ann.note) {
          lines.push(`  - ${ann.note}`);
        }
      }
      lines.push('');
    }
  }

  // Pitfalls & Electronic Apprentice Diagnostics (included in ALL kinds, primary section in mistake_notebook)
  const failedExams = input.sessions.flatMap((s) =>
    s.examHistory
      .filter((e) => !e.diagnosis.isCorrect)
      .map((e) => ({ session: s, exam: e }))
  );
  const flawedConcepts = input.sessions.flatMap((s) =>
    s.brain.concepts
      .filter((c) => c.status === 'flawed' || c.status === 'vague')
      .map((c) => ({ session: s, concept: c }))
  );

  if (input.kind === 'mistake_book') {
    lines.push(isEn ? '## 1. Electronic Student Exam Pitfalls' : '## 一、电子学生闭卷排雷记录');
    lines.push('');
    if (failedExams.length === 0 && flawedConcepts.length === 0) {
      lines.push(
        isEn
          ? '_No failed exam records yet. Teach & quiz your AI Student to capture blind spots automatically._'
          : '_暂无错题排雷记录。在小悟闭卷考场发现认知漏洞后会自动沉淀于此。_'
      );
      lines.push('');
    } else {
      for (const { session, exam } of failedExams) {
        const refNum = addCitation({
          label: `${session.title} (${exam.diagnosis.score}/100)`,
          sourceType: 'session',
          sourceId: session.id,
        });
        lines.push(`### ${exam.question.prompt} \`[${refNum}]\``);
        if (exam.diagnosis.misconceptionSummary) {
          lines.push(
            `- **${isEn ? 'Misconception' : '认知漏洞'}**：${exam.diagnosis.misconceptionSummary}`
          );
        }
        lines.push(`- **${isEn ? 'Fix' : '纠偏要点'}**：${exam.diagnosis.suggestedTeachingHint}`);
        lines.push(`- **${isEn ? 'Reference' : '标准参考'}**：${exam.question.referenceAnswer}`);
        lines.push('');
      }
      if (flawedConcepts.length > 0) {
        lines.push(isEn ? '## 2. Weak / Vague Concepts to Reinforce' : '## 二、待巩固模糊概念');
        lines.push('');
        for (const { session, concept } of flawedConcepts) {
          const refNum = addCitation({
            label: `${session.title} · ${concept.label}`,
            sourceType: 'session',
            sourceId: session.id,
          });
          lines.push(
            `- **${concept.label}**（${Math.round(concept.confidence * 100)}%）— ${concept.understanding} \`[${refNum}]\``
          );
        }
        lines.push('');
      }
    }
  } else if (input.kind === 'report_draft') {
    lines.push(isEn ? '## 1. Objective & Theoretical Basis' : '## 一、实验目的与核心原理');
    lines.push('');
    for (const doc of input.documents.slice(0, 3)) {
      const refNum = addCitation({
        label: doc.fileName,
        sourceType: 'document',
        sourceId: doc.id,
      });
      const summary = doc.outline?.[0]?.summary || doc.chunks[0]?.text.slice(0, 120) || '';
      lines.push(`- ${doc.fileName} \`[${refNum}]\`: ${summary}`);
    }
    lines.push('');
    lines.push(isEn ? '## 2. Key Formulas & Code Derivation' : '## 二、关键公式与代码实现');
    lines.push('');
    if (input.captures.length > 0) {
      for (const cap of input.captures.slice(0, 4)) {
        const refNum = addCitation({
          label: cap.title,
          sourceType: 'capture',
          sourceId: cap.id,
        });
        lines.push(`### ${cap.title} \`[${refNum}]\``);
        lines.push(cap.extractedMarkdown.trim());
        lines.push('');
      }
    } else {
      lines.push(isEn ? '- _Add verified board formulas or derivation sketches here._' : '- _可在此补充核验后的公式推导或关键代码。_');
      lines.push('');
    }
    lines.push(isEn ? '## 3. Edge Cases & Verification Discussion' : '## 三、边界条件与误差分析');
    lines.push('');
    for (const { session, exam } of failedExams.slice(0, 4)) {
      const refNum = addCitation({
        label: session.title,
        sourceType: 'session',
        sourceId: session.id,
      });
      lines.push(
        `- ${exam.diagnosis.misconceptionSummary || exam.diagnosis.verdict} → ${exam.diagnosis.suggestedTeachingHint} \`[${refNum}]\``
      );
    }
    if (failedExams.length === 0) {
      lines.push(
        isEn
          ? '- Verify boundary assumptions, numerical stability, and complexity bounds.'
          : '- 重点分析成立前提、边界退化情况与时间/空间复杂度。'
      );
    }
    lines.push('');
  } else if (failedExams.length > 0 || flawedConcepts.length > 0) {
    lines.push(isEn ? '## 4. Feynman Pitfall Checkpoints' : '## 四、小悟排雷与易错边界');
    lines.push('');
    for (const { session, exam } of failedExams.slice(0, 4)) {
      const refNum = addCitation({
        label: `${session.title} (${exam.diagnosis.score}/100)`,
        sourceType: 'session',
        sourceId: session.id,
      });
      lines.push(
        `- **${exam.diagnosis.misconceptionSummary || exam.question.prompt}** → ${exam.diagnosis.suggestedTeachingHint} \`[${refNum}]\``
      );
    }
    lines.push('');
  }

  // Citations appendix
  if (citations.length > 0) {
    lines.push('---');
    lines.push(isEn ? '### Traceable Sources' : '### 来源溯源');
    citations.forEach((c, idx) => {
      lines.push(`- \`[${idx + 1}]\` ${c.label}`);
    });
  }

  return {
    id: `art_${now}_${Math.random().toString(36).slice(2, 6)}`,
    courseId: input.course.id,
    kind: input.kind,
    title,
    contentMarkdown: lines.join('\n').trim(),
    citations,
    createdAt: now,
    updatedAt: now,
  };
}
