import type { z } from 'zod';
import type { IsolatedExamBrainView } from '../brain/reducer.js';
import type {
  ApprenticeChatReply,
  ApprenticeExamAnswer,
  BrainExtractionPatch,
  ExamDiagnosis,
} from '../brain/schema.js';
import { getMessageText, type ChatMessage } from '../prompts/index.js';
import {
  createAbortError,
  type CompleteJsonOptions,
  type CompleteTextOptions,
  type LLMClient,
} from './client.js';

function delay(ms: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) {
    return Promise.reject(createAbortError());
  }
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      if (signal) signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(createAbortError());
    };
    if (signal) {
      signal.addEventListener('abort', onAbort, { once: true });
    }
  });
}

function extractUserBlock(content: string, startMarker: string, endMarker?: string): string {
  const start = content.indexOf(startMarker);
  if (start === -1) return content;
  const sliced = content.slice(start + startMarker.length);
  if (!endMarker) return sliced.trim();
  const end = sliced.indexOf(endMarker);
  return (end === -1 ? sliced : sliced.slice(0, end)).trim();
}

function tryParseEmbeddedBrain(userContent: string): IsolatedExamBrainView | null {
  const match = /BRAIN_JSON）：\s*(\{[\s\S]*?\})\n\n/.exec(userContent);
  if (!match?.[1]) return null;
  try {
    return JSON.parse(match[1]) as IsolatedExamBrainView;
  } catch {
    return null;
  }
}

/**
 * Zero-API-Key interactive Demo Simulator.
 * Allows judges and first-time users to experience the full teach -> flawed brain ->
 * blind exam -> source traceback -> correction -> pass loop without configuring a key.
 */
export class DemoSimulatorClient implements LLMClient {
  private async emitDemoStream<T>(
    parsed: T,
    options?: CompleteJsonOptions
  ): Promise<T> {
    if (!options?.streamField || !options.onStreamText || !parsed || typeof parsed !== 'object') {
      return parsed;
    }
    const rawVal = (parsed as Record<string, unknown>)[options.streamField];
    if (typeof rawVal !== 'string' || rawVal.length === 0) {
      return parsed;
    }
    const steps = Math.min(20, Math.max(4, Math.ceil(rawVal.length / 14)));
    const chunkSize = Math.max(1, Math.ceil(rawVal.length / steps));
    for (let pos = chunkSize; pos < rawVal.length; pos += chunkSize) {
      if (options.signal?.aborted) {
        throw createAbortError();
      }
      options.onStreamText(rawVal.slice(0, pos));
      await delay(16, options.signal);
    }
    if (options.signal?.aborted) {
      throw createAbortError();
    }
    options.onStreamText(rawVal);
    return parsed;
  }

  async completeText(
    messages: ChatMessage[],
    options?: CompleteTextOptions
  ): Promise<string> {
    await delay(160, options?.signal);
    const userMsg = messages[1];
    const userText = getMessageText(userMsg?.content);
    const imgCount = Array.isArray(userMsg?.content)
      ? userMsg.content.filter((p) => p.type === 'image_url').length
      : 0;
    const isEn = userText.includes('语言：en');
    const qMatch = /用户问题：\s*"""\s*([\s\S]*?)\s*"""/.exec(userText);
    const question = qMatch?.[1]?.trim() || '';

    const reply = isEn
      ? `Here is a direct walkthrough of the **${Math.max(1, imgCount)} attached image(s)**${
          question ? ` focusing on "${question}"` : ''
        } (no unrelated course attached):\n\n1. **Structure**: Identify the labeled blocks, signal arrows, or key equations shown in the figure.\n2. **Data/Logic Flow**: Trace the inputs, intermediate steps, and outputs directly from the diagram.\n3. **Takeaway**: Connect a Live vision model in Settings for real OCR and diagram-accurate explanations.`
      : `已直接围绕你上传的 **${Math.max(1, imgCount)} 张图片**${
          question ? `及提问「${question}」` : ''
        }进行讲解（未绑定无关课程）：\n\n1. **结构拆解**：先看图中的核心模块、标注符号或板书主干。\n2. **流程与逻辑**：按箭头/推导顺序梳理输入、处理与输出关系。\n3. **提示**：当前为免 Key 演示模式；在「设置 → 模型与 API」接入支持识图的模型即可获得基于真实图面的详细解析。`;

    let fullReply = reply;
    const sysText = getMessageText(messages[0]?.content);
    if (sysText.includes('GF_SUGGEST_COURSE')) {
      const dedupMatch = /已有课程名[^：]*：(.+)/.exec(userText);
      const existingRaw = (dedupMatch?.[1] ?? '').toLowerCase();
      const suggestedName = /risc-?v|指令|流水线|组成/i.test(question)
        ? isEn
          ? 'Computer Architecture · RISC-V'
          : '计算机组成 · RISC-V'
        : /os|操作系统|死锁|进程/i.test(question)
          ? isEn
            ? 'Operating Systems'
            : '操作系统'
          : /线代|矩阵|特征值|linear algebra/i.test(question)
            ? isEn
              ? 'Linear Algebra'
              : '线性代数'
            : /量子|quantum/i.test(question)
              ? isEn
                ? 'Quantum Mechanics'
                : '量子力学'
              : '';
      if (suggestedName && !existingRaw.includes(suggestedName.toLowerCase())) {
        fullReply = `${reply}\n<!--GF_SUGGEST_COURSE:${JSON.stringify({
          name: suggestedName,
          category: 'stem',
        })}-->`;
      }
    }

    if (options?.onStreamText) {
      const steps = Math.min(18, Math.max(4, Math.ceil(fullReply.length / 16)));
      const chunkSize = Math.max(1, Math.ceil(fullReply.length / steps));
      for (let pos = chunkSize; pos < fullReply.length; pos += chunkSize) {
        if (options.signal?.aborted) throw createAbortError();
        options.onStreamText(fullReply.slice(0, pos));
        await delay(14, options.signal);
      }
      if (options.signal?.aborted) throw createAbortError();
      options.onStreamText(fullReply);
    }
    return fullReply;
  }

  async completeJson<T>(
    messages: ChatMessage[],
    schema: z.ZodType<T, z.ZodTypeDef, unknown>,
    options?: CompleteJsonOptions
  ): Promise<T> {
    await delay(options?.streamField ? 180 : 350, options?.signal);
    const sys = getMessageText(messages[0]?.content);
    const user = getMessageText(messages[1]?.content);

    let rawResult: unknown;
    if (sys.includes('多模态板书识别与核对引擎')) {
      rawResult = this.simulateBoardCapture(user);
    } else if (sys.includes('学习成果润色编辑')) {
      rawResult = this.simulateStudioPolish(user);
    } else if (sys.includes('手写推导诊断引擎')) {
      rawResult = this.simulateSketchCheck(user);
    } else if (sys.includes('中枢学习助手与智能路由器')) {
      rawResult = this.simulateHomeRouter(user);
    } else if (sys.includes('学习精读助手')) {
      rawResult = this.simulateStudyAssist(user);
    } else if (sys.includes('前置知识初始化器')) {
      rawResult = this.simulateFoundationSeed(user);
    } else if (sys.includes('大脑记录官')) {
      const isFreeTalk = sys.includes('自由漫谈');
      const patch = this.simulateExtractor(user, isFreeTalk);
      const brain = tryParseEmbeddedBrain(user);
      if (
        isFreeTalk &&
        (!brain?.subject || brain.subject === '自由漫谈') &&
        !patch.suggestedTitle &&
        patch.upsertConcepts.length > 0
      ) {
        patch.suggestedTitle = patch.upsertConcepts[0].label.slice(0, 14);
      }
      rawResult = patch;
    } else if (sys.includes('正在跟老师学') || sys.includes('正在自由漫谈模式里')) {
      rawResult = this.simulateTeachReply(user, sys.includes('自由漫谈'));
    } else if (sys.includes('封闭世界逻辑执行器')) {
      rawResult = this.simulateExamAnswer(user);
    } else if (sys.includes('文档考点提炼官')) {
      rawResult = this.simulateDocumentOutline(user);
    } else if (sys.includes('出题考官')) {
      rawResult = this.simulateQuestionGen(user);
    } else {
      rawResult = this.simulateExaminer(user);
    }

    const parsed = schema.parse(rawResult);
    return this.emitDemoStream(parsed, options);
  }

  private simulateFoundationSeed(userContent: string): BrainExtractionPatch {
    const subject = extractUserBlock(userContent, '学科课题：', '\n学生初始等级') || '本课题';
    const isAdvanced = userContent.includes('进阶');
    if (isAdvanced) {
      return {
        upsertConcepts: [
          {
            label: `${subject.slice(0, 8)}核心定义`,
            understanding: '已了解该主题的基本术语与常规定义',
            confidence: 0.88,
            status: 'solid',
          },
          {
            label: '常规应用前提',
            understanding: '掌握标准教科书情境下的基础推导框架',
            confidence: 0.85,
            status: 'solid',
          },
        ],
        upsertRules: [
          {
            statement: '在标准常规条件下，可以直接套用该主题的基本定义进行分析',
            condition: '常规标准前提',
            relatedConceptLabels: [`${subject.slice(0, 8)}核心定义`, '常规应用前提'],
          },
        ],
        removeRuleIds: [],
        upsertGaps: [
          {
            question: '这个规律在极端边界或反直觉场景下什么时候会失效？',
            relatedConceptLabels: ['常规应用前提'],
          },
        ],
        resolveGapIds: [],
        extractionNotes: '演示模式：进阶前置知识',
      };
    }

    return {
      upsertConcepts: [
        {
          label: `${subject.slice(0, 8)}基础常识`,
          understanding: '了解入门名词，但还不清楚背后的核心机制',
          confidence: 0.8,
          status: 'solid',
        },
      ],
      upsertRules: [
        {
          statement: '已认识本课题涉及的基础名词，准备学习核心因果规律',
          condition: '入门前置',
          relatedConceptLabels: [`${subject.slice(0, 8)}基础常识`],
        },
      ],
      removeRuleIds: [],
      upsertGaps: [
        {
          question: '这里面最核心的原理和适用边界是什么？',
          relatedConceptLabels: [`${subject.slice(0, 8)}基础常识`],
        },
      ],
      resolveGapIds: [],
      extractionNotes: '演示模式：初阶前置知识',
    };
  }

  private simulateExtractor(userContent: string, isFreeTalk = false): BrainExtractionPatch {
    const brain = tryParseEmbeddedBrain(userContent);
    const teaching = userContent.includes('老师刚刚聊的内容：')
      ? extractUserBlock(userContent, '老师刚刚聊的内容：\n"""', '"""')
      : extractUserBlock(userContent, '老师刚刚讲的内容：\n"""', '"""');
    const existingRuleIds = brain?.rules.map((r) => r.id) ?? [];

    // Free-talk noise filter: pure chitchat / short acknowledgement skips graph noise
    if (
      isFreeTalk &&
      teaching.trim().length <= 14 &&
      /^(你好|嗨|哈喽|hi|hello|哈哈|对对对|没错|是的|嗯嗯|好的|行|可以|对呀|差不多)/i.test(
        teaching.trim()
      )
    ) {
      return {
        upsertConcepts: [],
        upsertRules: [],
        removeRuleIds: [],
        upsertGaps: [],
        resolveGapIds: [],
        suggestedTitle: null,
        extractionNotes: '自由漫谈演示：静默跳过寒暄',
      };
    }

    const autoTitle =
      isFreeTalk && (!brain?.subject || brain.subject === '自由漫谈')
        ? teaching
            .replace(/[，。！？、：\s""'']+/g, ' ')
            .trim()
            .split(' ')[0]
            ?.slice(0, 12) || '自由漫谈'
        : null;

    // 1. Physics: Newton's 1st Law
    if (/惯性|匀速直线|改变运动状态|摩擦力.*导致/.test(teaching)) {
      return {
        upsertConcepts: [
          {
            label: '牛顿第一定律（惯性）',
            understanding: '合外力为零（无摩擦）时物体保持匀速直线运动或静止',
            confidence: 0.92,
            status: 'solid',
          },
          {
            label: '力的作用',
            understanding: '力是改变运动状态的原因，而不是维持运动的原因',
            confidence: 0.9,
            status: 'solid',
          },
        ],
        upsertRules: [
          {
            statement: '物体在不受外力（或合外力为零、无摩擦）时，将因惯性保持匀速直线运动或静止状态永不停止',
            condition: '合外力为零且无摩擦力',
            relatedConceptLabels: ['牛顿第一定律（惯性）', '力的作用'],
          },
        ],
        removeRuleIds: existingRuleIds,
        upsertGaps: [],
        resolveGapIds: (brain as unknown as { openGaps?: Array<{ id: string }> })?.openGaps?.map((g) => g.id) ?? [],
        extractionNotes: '演示模式：已纠正为牛顿第一定律完整表述',
      };
    }

    if (/不受力.*停|一直.*力|力.*推.*才能|慢慢停/.test(teaching)) {
      return {
        upsertConcepts: [
          {
            label: '力与运动',
            understanding: '物体需要持续受力推着才能运动，不受力就会自己慢慢停下来',
            confidence: 0.72,
            status: 'vague',
          },
        ],
        upsertRules: [
          {
            statement: '物体一旦不受外力推动，就会逐渐减速并最终停下来',
            condition: '未说明适用边界',
            relatedConceptLabels: ['力与运动'],
          },
        ],
        removeRuleIds: [],
        upsertGaps: [
          {
            question: '如果没有摩擦力（比如绝对光滑的冰面），不受力也会自己停下来吗？',
            relatedConceptLabels: ['力与运动'],
          },
        ],
        resolveGapIds: [],
        extractionNotes: '演示模式：忠实保留了“力维持运动”的错误直觉',
      };
    }

    // 2. CS: Recursion
    if (/终止条件|基准条件|base\s*case|栈溢出|收敛|if\s*判断/i.test(teaching)) {
      return {
        upsertConcepts: [
          {
            label: '递归与基准条件',
            understanding: '递归必须包含明确的终止条件（Base Case）并向其收敛，否则会无限压栈导致栈溢出',
            confidence: 0.92,
            status: 'solid',
          },
        ],
        upsertRules: [
          {
            statement: '递归函数缺少终止条件（Base Case）时会陷入无限调用，导致调用栈溢出（Stack Overflow）报错',
            condition: '编写任意递归函数时',
            relatedConceptLabels: ['递归与基准条件'],
          },
        ],
        removeRuleIds: existingRuleIds,
        upsertGaps: [],
        resolveGapIds: (brain as unknown as { openGaps?: Array<{ id: string }> })?.openGaps?.map((g) => g.id) ?? [],
        extractionNotes: '演示模式：已补充递归终止条件与栈溢出机制',
      };
    }

    if (/递归|自己调用自己|fact\(n\s*-\s*1\)/.test(teaching)) {
      return {
        upsertConcepts: [
          {
            label: '递归函数',
            understanding: '函数在内部直接调用自己就能一层层自动算出结果',
            confidence: 0.7,
            status: 'vague',
          },
        ],
        upsertRules: [
          {
            statement: '只要在函数体内调用自身，程序就会自动逐层算出并返回最终结果',
            condition: '未说明适用边界',
            relatedConceptLabels: ['递归函数'],
          },
        ],
        removeRuleIds: [],
        upsertGaps: [
          {
            question: '函数一直调用自己，电脑是怎么知道什么时候该停下来的呢？',
            relatedConceptLabels: ['递归函数'],
          },
        ],
        resolveGapIds: [],
        extractionNotes: '演示模式：忠实记录遗漏 Base Case 的递归理解',
      };
    }

    // 3. English: Subjunctive
    if (/虚拟语气|事实相反|were/i.test(teaching)) {
      return {
        upsertConcepts: [
          {
            label: 'if 虚拟语气',
            understanding: '表示与现在事实相反的假设时，从句 be 动词无论主语是谁统一用 were',
            confidence: 0.92,
            status: 'solid',
          },
        ],
        upsertRules: [
          {
            statement: '与现在事实相反的 if 虚拟条件句中，be 动词统一使用 were（如 If I were a bird）',
            condition: '与现在事实相反的非真实假设',
            relatedConceptLabels: ['if 虚拟语气'],
          },
        ],
        removeRuleIds: existingRuleIds,
        upsertGaps: [],
        resolveGapIds: (brain as unknown as { openGaps?: Array<{ id: string }> })?.openGaps?.map((g) => g.id) ?? [],
        extractionNotes: '演示模式：已区分真实条件句与虚拟语气边界',
      };
    }

    if (/if|主语.*I.*am|be\s*动词.*am/i.test(teaching)) {
      return {
        upsertConcepts: [
          {
            label: 'if 条件句',
            understanding: '看到 if 且主语是 I 时，be 动词一律填 am',
            confidence: 0.75,
            status: 'vague',
          },
        ],
        upsertRules: [
          {
            statement: '在 if 引导的从句中，主语是 I 时 be 动词一律填 am',
            condition: '未说明适用边界',
            relatedConceptLabels: ['if 条件句'],
          },
        ],
        removeRuleIds: [],
        upsertGaps: [
          {
            question: '如果 if 后面说的是“假如我是一只鸟”这种不可能发生的事，也填 am 吗？',
            relatedConceptLabels: ['if 条件句'],
          },
        ],
        resolveGapIds: [],
        extractionNotes: '演示模式：仅记录泛化的 if+I->am 规则',
      };
    }

    // Generic fallback for any custom subject in Demo mode
    const shortSnippet = teaching.replace(/\s+/g, ' ').slice(0, 36);
    const label = teaching.split(/[，。！？、：\s]/).find((s) => s.length >= 2)?.slice(0, 10) || '核心概念';
    return {
      upsertConcepts: [
        {
          label,
          understanding: teaching.slice(0, 80),
          confidence: 0.65,
          status: 'vague',
        },
      ],
      upsertRules: [
        {
          statement: shortSnippet + (teaching.length > 36 ? '…' : ''),
          condition: '未说明适用边界',
          relatedConceptLabels: [label],
        },
      ],
      removeRuleIds: [],
      upsertGaps: [
        {
          question: `“${label}”在极端或反例情况下也一定成立吗？适用条件是什么？`,
          relatedConceptLabels: [label],
        },
      ],
      resolveGapIds: [],
      suggestedTitle: autoTitle,
      extractionNotes: '演示模式：通用字面抽取（接入真实模型后支持深度语义抽取）',
    };
  }

  private simulateTeachReply(userContent: string, isFreeTalk = false): ApprenticeChatReply {
    const brain = tryParseEmbeddedBrain(userContent);
    const latestRule = brain?.rules[brain.rules.length - 1];
    const openGap = brain?.unresolvedGaps[0];

    if (isFreeTalk) {
      if (openGap && latestRule) {
        return {
          reply: `哇有点意思！等等，照你刚才说的这么推下去的话——${openGap.question}`,
          emotion: 'curious',
          focusedGapId: openGap.id,
          readyForExam: false,
        };
      }
      if (latestRule) {
        return {
          reply: `哦——经你这么一说画面感一下子就出来了！原来关键在「${latestRule.condition}」，感觉这部分顺了不少，待会要不随手考我一题试试？`,
          emotion: 'aha',
          focusedGapId: null,
          readyForExam: true,
        };
      }
      return {
        reply: '哈哈我在听呢！刚看懂什么有意思的东西啦？随口给我讲讲呗。',
        emotion: 'curious',
        focusedGapId: null,
        readyForExam: false,
      };
    }

    if (openGap && latestRule) {
      return {
        reply: `诶，听起来挺顺的！照这个想法推下去的话——${openGap.question}`,
        emotion: 'confused',
        focusedGapId: openGap.id,
        readyForExam: false,
      };
    }
    if (latestRule) {
      return {
        reply: `哦——原来关键卡在「${latestRule.condition}」这儿！怪不得前面老觉得哪里怪怪的。我觉得这部分差不多吃透了，老师要不直接出题考考我？`,
        emotion: 'aha',
        focusedGapId: null,
        readyForExam: true,
      };
    }
    return {
      reply: '嗯嗯我在听呢老师，你可以直接拿个例子给我讲讲！',
      emotion: 'curious',
      focusedGapId: null,
      readyForExam: false,
    };
  }

  private simulateExamAnswer(userContent: string): ApprenticeExamAnswer {
    const brain = tryParseEmbeddedBrain(userContent);
    if (!brain || (brain.rules.length === 0 && brain.concepts.length === 0)) {
      return {
        canAnswer: false,
        missingKnowledge: '大脑还是空的，老师还没有教过这道题涉及的任何概念和规则',
        thoughtSteps: [],
        finalAnswer: '老师，这块内容还没教过我呢，我现在脑子里空空的，真做不出来。',
        confidence: 0,
        emotion: 'stuck',
      };
    }

    const rule = brain.rules[brain.rules.length - 1];
    const concept = brain.concepts[brain.concepts.length - 1];
    const usedRuleIds = rule ? [rule.id] : [];
    const usedConceptIds = concept ? [concept.id] : [];

    // Check if rule has corrected science vs flawed rule
    if (rule && /不受外力.*减速|最终停下来/.test(rule.statement)) {
      return {
        canAnswer: true,
        missingKnowledge: null,
        thoughtSteps: [
          {
            step: `题目里冰壶推出去后不再施力，我按老师教的规则 ${rule.id}：${rule.statement}`,
            usedRuleIds,
            usedConceptIds,
            isGuess: false,
          },
        ],
        finalAnswer: '冰壶脱手后不再受力推动，按老师讲的规律，它会自己慢慢减速并最终停下来。',
        confidence: 0.88,
        emotion: 'confident',
      };
    }

    if (rule && /匀速直线运动/.test(rule.statement)) {
      return {
        canAnswer: true,
        missingKnowledge: null,
        thoughtSteps: [
          {
            step: `题目满足「${rule.condition}」，根据规则 ${rule.id}，物体因惯性不会停下`,
            usedRuleIds,
            usedConceptIds,
            isGuess: false,
          },
        ],
        finalAnswer: '因为冰面绝对光滑无摩擦且不再受外力，冰壶会因惯性一直保持匀速直线运动永不停止！',
        confidence: 0.95,
        emotion: 'confident',
      };
    }

    if (rule && /自动逐层算出/.test(rule.statement)) {
      return {
        canAnswer: true,
        missingKnowledge: null,
        thoughtSteps: [
          {
            step: `根据老师教的规则 ${rule.id}，只要函数调用自己就会自动算出结果，不需要别的判断`,
            usedRuleIds,
            usedConceptIds,
            isGuess: false,
          },
        ],
        finalAnswer: '没问题呀，只要写了调用自身，fact(5) 就会自动一层层算出 120 并返回结果！',
        confidence: 0.85,
        emotion: 'confident',
      };
    }

    if (rule && /栈溢出|Stack Overflow/i.test(rule.statement)) {
      return {
        canAnswer: true,
        missingKnowledge: null,
        thoughtSteps: [
          {
            step: `题目代码缺少 if 终止条件，套用规则 ${rule.id} 可知会无限调用自己`,
            usedRuleIds,
            usedConceptIds,
            isGuess: false,
          },
        ],
        finalAnswer: '因为缺少终止条件（Base Case），fact(5) 会陷入无限递归调用，最终导致调用栈溢出（Stack Overflow）崩溃！',
        confidence: 0.95,
        emotion: 'confident',
      };
    }

    if (rule && /一律填\s*am/i.test(rule.statement)) {
      return {
        canAnswer: true,
        missingKnowledge: null,
        thoughtSteps: [
          {
            step: `句子里有 if 且主语是 I，按规则 ${rule.id} 应该填 am`,
            usedRuleIds,
            usedConceptIds,
            isGuess: false,
          },
        ],
        finalAnswer: '填 am！句子是 If I am a bird, I would fly across the sea.',
        confidence: 0.9,
        emotion: 'confident',
      };
    }

    if (rule && /were/i.test(rule.statement)) {
      return {
        canAnswer: true,
        missingKnowledge: null,
        thoughtSteps: [
          {
            step: `“我是一只鸟”与现在事实相反，符合规则 ${rule.id} 的非真实虚拟条件句`,
            usedRuleIds,
            usedConceptIds,
            isGuess: false,
          },
        ],
        finalAnswer: '应该填 were（If I were a bird...），因为这是与现在事实相反的虚拟语气！',
        confidence: 0.95,
        emotion: 'confident',
      };
    }

    return {
      canAnswer: true,
      missingKnowledge: null,
      thoughtSteps: [
        {
          step: `按老师教的规则 ${rule?.id ?? 'r1'}（${rule?.statement ?? concept?.understanding}）直接套用推理`,
          usedRuleIds,
          usedConceptIds,
          isGuess: false,
        },
      ],
      finalAnswer: `按刚才学的理解来推：${rule?.statement ?? concept?.understanding}。`,
      confidence: 0.7,
      emotion: 'unsure',
    };
  }

  private simulateExaminer(userContent: string): ExamDiagnosis {
    const brain = tryParseEmbeddedBrain(userContent);
    const ruleIds = brain?.rules.map((r) => r.id) ?? [];
    const conceptIds = brain?.concepts.map((c) => c.id) ?? [];
    const apprenticeBlock = extractUserBlock(userContent, '学生的考场作答：', '请输出判卷与错因溯源 JSON');
    const sourceMatch = /\[来源：([^\]]+)\]\n([^\n]+)/.exec(userContent);
    const documentReference = sourceMatch
      ? `${sourceMatch[1]}：${sourceMatch[2].slice(0, 48)}`
      : null;

    const passed =
      apprenticeBlock.includes('匀速直线运动永不停止') ||
      apprenticeBlock.includes('Stack Overflow') ||
      apprenticeBlock.includes('应该填 were');

    if (apprenticeBlock.includes('"canAnswer": false')) {
      return {
        isCorrect: false,
        score: 0,
        verdict: '未作答：学生大脑中尚无本题所需的知识点。',
        misconceptionSummary: '学生尚未学过该概念，因此如实交了白卷（零知识泄露）。',
        blamedRuleIds: [],
        blamedConceptIds: [],
        suggestedTeachingHint: '请先回到课堂，用自己的话把核心概念和适用边界讲给小悟。',
        documentReference,
      };
    }

    if (passed) {
      return {
        isCorrect: true,
        score: 96,
        verdict: '通关！学生严格依据你教过的正确规则与边界条件作答成功。',
        misconceptionSummary: null,
        blamedRuleIds: [],
        blamedConceptIds: [],
        suggestedTeachingHint: '讲得非常透彻，可以挑战下一道变式考题。',
        documentReference,
      };
    }

    return {
      isCorrect: false,
      score: 15,
      verdict: '答错了！学生忠实执行了你之前讲偏或漏掉边界条件的规则。',
      misconceptionSummary: '学生在脑中记下了缺少关键前提（或与科学事实相反）的规律，导致考场按字面套用翻车。',
      blamedRuleIds: ruleIds.slice(-1),
      blamedConceptIds: conceptIds.slice(-1),
      suggestedTeachingHint:
        '点击溯源原话卡片回到课堂，补充适用边界或纠正核心因果后再重考。',
      documentReference,
    };
  }

  private simulateDocumentOutline(userContent: string) {
    const blockRegex = /\[来源：[^·\]]+·\s*([^\]]+)\]\n([^\[]+)/g;
    const keyPoints: Array<{ id: string; title: string; summary: string; location: string }> = [];
    let match: RegExpExecArray | null;
    while ((match = blockRegex.exec(userContent)) !== null && keyPoints.length < 6) {
      const location = match[1].trim();
      const body = match[2].trim().replace(/\s+/g, ' ');
      const firstSentence = body.split(/[。！？\n]/).find((s) => s.trim().length >= 4)?.trim() || body.slice(0, 42);
      const isGenericLoc = /^(第\s*\d+\s*页|正文|文档正文|笔记正文)/.test(location);
      const title = isGenericLoc ? firstSentence.slice(0, 14) : location.slice(0, 18);
      keyPoints.push({
        id: `kp${keyPoints.length + 1}`,
        title,
        summary: firstSentence.slice(0, 48),
        location,
      });
    }
    if (keyPoints.length === 0) {
      keyPoints.push({
        id: 'kp1',
        title: '核心原理与边界',
        summary: '掌握核心概念定义及适用前提条件',
        location: '文档正文',
      });
    }
    return { keyPoints };
  }

  private simulateQuestionGen(userContent: string) {
    const firstSourceMatch = /\[来源：([^\]]+)\]/.exec(userContent);
    const sourceCitation = firstSourceMatch?.[1] ?? null;

    if (userContent.includes('当前脑内图谱（BRAIN_JSON）')) {
      const brain = tryParseEmbeddedBrain(userContent);
      const topConcept = brain?.concepts[brain.concepts.length - 1]?.label ?? brain?.subject ?? '刚才聊的概念';
      const topRule = brain?.rules[brain.rules.length - 1];
      return {
        questions: [
          {
            id: `live_q1_${Date.now()}`,
            prompt: `结合刚才聊到的「${topConcept}」，如果在真实场景里去掉默认前提，你刚才记住的规律（${topRule?.statement.slice(0, 24) ?? topConcept}）还成立吗？为什么？`,
            referenceAnswer: '需要严格核对核心前提与边界条件，脱离前提直接套用会导致错误结论。',
            keyPoints: ['准确运用核心机制', '识别并说明适用边界'],
            targetMisconception: '忽略隐含前提条件直接机械套用',
            sourceCitation,
          },
        ],
      };
    }

    const subject = extractUserBlock(userContent, '学科主题：', '\n老师提供的教材');
    return {
      questions: [
        {
          id: `demo_gen_q1_${Date.now()}`,
          prompt: `关于「${subject || '本课题'}」，如果把题干中的默认前提条件去掉，你刚才学的结论还能直接套用吗？为什么？`,
          referenceAnswer: '不能直接套用，必须先检查该规律成立的边界条件与隐含前提。',
          keyPoints: ['识别隐含前提', '说明边界失效后的后果'],
          targetMisconception: '忽略适用边界盲目套用结论',
          sourceCitation,
        },
        {
          id: `demo_gen_q2_${Date.now()}`,
          prompt: `请举一个与「${subject || '本课题'}」直觉相反的典型反例，并解释为什么常见直觉会出错。`,
          referenceAnswer: '需结合核心机制拆解日常直觉忽略的关键变量。',
          keyPoints: ['指出核心变量', '解释因果机制'],
          targetMisconception: '仅记住表面结论而未理解底层因果',
          sourceCitation,
        },
      ],
    };
  }

  private simulateStudyAssist(userContent: string) {
    const quote = extractUserBlock(userContent, '选中原文：\n"""', '"""') || '所选段落';
    const isL1 = userContent.includes('帮助梯度：L1');
    const isBilingual = userContent.includes('辅助模式：bilingual');
    const isDerivation = userContent.includes('辅助模式：derivation_check');

    const hasTaylor = /泰勒|Taylor|佩亚诺|Peano|余项|o\(x/i.test(quote);
    const hasAttention = /Attention|softmax|d_k|dot-product|scaled|variance/i.test(quote);
    const hasRecursion = /递归|调用栈|Base Case|stack|301|302/i.test(quote);

    if (isBilingual || hasAttention) {
      return {
        summary: '结合专业语境保留原文结构，提炼核心术语与数学直觉',
        translation: hasAttention
          ? '我们通过点积计算查询向量与所有键向量的相关性，每个结果除以 $\\sqrt{d_k}$ 进行缩放，再经过 softmax 函数得到各值向量的权重分布。当维度 $d_k$ 较大时，点积的方差会线性增长，若不缩放会把 softmax 推入梯度极小的饱和区。'
          : `【语境参考译文】${quote.slice(0, 140)}（保留学科专业表述与逻辑衔接，建议核对上下文中的边界条件）。`,
        contentMarkdown: isL1
          ? `### L1 思路启发（不直接剧透结论）\n\n1. 先观察核心表达式中的**缩放因子**或**前提假设**：如果去掉它，数值尺度会如何随维度变化？\n2. 联系你在《高等数学》中学过的**方差线性性质**与 **$\mathrm{softmax}$ 指数敏感性**：输入量级变大时，梯度会发生什么变化？`
          : `### 双语精读与逻辑拆解\n\n- **核心机制**：将点积 $QK^\\top$ 除以 $\\sqrt{d_k}$ 使输入方差稳定在 $1$ 左右，避免梯度消失。\n- **表达式**：\n\n$$\\mathrm{Attention}(Q,K,V)=\\mathrm{softmax}\\left(\\frac{QK^\\top}{\\sqrt{d_k}}\\right)V$$\n\n- **易错边界**：缩放因子是 $\\sqrt{d_k}$ 而非 $d_k$，因为独立同分布随机变量求和时方差按 $d_k$ 增长、标准差按 $\\sqrt{d_k}$ 增长。`,
        keyTerms: hasAttention
          ? [
              {
                term: 'Scaled Dot-Product Attention',
                translation: '缩放点积注意力',
                definition: '用 1/√d_k 对点积结果缩放后再做 softmax 归一化的注意力计算方式',
              },
              {
                term: 'Vanishing Gradients',
                translation: '梯度消失',
                definition: 'softmax 输入过大进入饱和区后，反向传播梯度趋近于零的现象',
              },
            ]
          : [
              {
                term: quote.slice(0, 20),
                translation: '核心专业术语',
                definition: '结合当前段落上下文提炼的关键学科概念，建议收藏至术语本',
              },
            ],
        selfCheckQuestion: hasAttention
          ? '为什么 Scaled Dot-Product Attention 要除以 √d_k 而不是直接除以 d_k？如果不除会发生什么？'
          : `你能用自己的话解释「${quote.slice(0, 24)}」在当前章节中的核心作用和成立前提吗？`,
      };
    }

    if (hasTaylor) {
      return {
        summary: isL1
          ? '先锁定展开点与同阶余项，再验证极限前提'
          : '泰勒展开必须对齐展开点、阶数与高阶无穷小余项',
        translation: null,
        contentMarkdown: isL1
          ? `### L1 推导提示（先自己试一步）\n\n1. 先确认极限趋近点是 $x \\to x_0$（麦克劳林公式要求 $x \\to 0$）；\n2. 观察分母的最低次幂阶数 $n$，思考分子各函数至少需要展开到第几阶才不会把主部消掉？\n3. 想想**佩亚诺余项** $o(x^n)$ 和**拉格朗日余项**分别适用于什么题型？`
          : `### L2 分步推导与边界核对\n\n1. **展开式**：\n\n$$f(x) = \\sum_{k=0}^{n} \\frac{f^{(k)}(x_0)}{k!}(x-x_0)^k + o\\big((x-x_0)^n\\big)$$\n\n2. **阶数匹配原则**：处理 $\\lim_{x\\to 0}\\frac{\\sin x - x}{x^3}$ 时，分母为 $3$ 阶，分子 $\\sin x = x - \\frac{x^3}{6} + o(x^3)$ 至少展开到 $3$ 阶，主部相消后余下 $-\\frac{1}{6}$。\n3. **高频误区**：加减运算切忌盲目等价无穷小替换，且佩亚诺余项只能用于求局部极限，**不能用于全局误差估值**。`,
        keyTerms: [
          {
            term: 'Peano Remainder / 佩亚诺余项',
            translation: '佩亚诺型余项 o((x-x₀)ⁿ)',
            definition: '刻画展开点局部高阶无穷小趋势，专用于极限计算而非定量误差估计',
          },
        ],
        selfCheckQuestion: '在求极限时，为什么佩亚诺余项 o(x^n) 不能用来直接估算 x=0.5 处的精确截断误差？',
      };
    }

    if (hasRecursion) {
      return {
        summary: isL1
          ? '检查两个铁律：终止条件 + 向终止收敛的规模缩小'
          : '递归必须具备可达的 Base Case，每次调用均占用独立栈帧',
        translation: null,
        contentMarkdown: isL1
          ? `### L1 思路启发\n\n1. 试着把函数调用画成一叠盘子（调用栈）：如果没有“最上面能直接拿走”的终止分支会发生什么？\n2. 检查每次递归调用传入的参数是否**严格向终止条件收敛**。`
          : `### L2 核心机制与代码对照\n\n\`\`\`python\ndef fact(n: int) -> int:\n    if n <= 1:      # Base Case：必须先判断且可达\n        return 1\n    return n * fact(n - 1)  # 规模严格递减\n\`\`\`\n\n- **栈帧开销**：每次未返回的子调用都会在调用栈保留局部变量与返回地址；缺少 Base Case 会触发 \`StackOverflowError\`。`,
        keyTerms: [
          {
            term: 'Base Case / 递归基',
            translation: '终止条件',
            definition: '无需继续递归即可直接返回结果的边界分支，防止无限入栈',
          },
        ],
        selfCheckQuestion: '如果一个递归函数写了 if n == 0 return 1，但调用传入了负数 n = -1，调用栈会发生什么？',
      };
    }

    return {
      summary: isL1
        ? 'L1 启发：先定位前置条件，再尝试自己口述因果链'
        : isDerivation
          ? 'L2 推导拆解：已梳理核心条件、逻辑步骤与高频边界漏洞'
          : 'L2 精读拆解：核心观点、关键术语与反直觉边界',
      translation: null,
      contentMarkdown: isL1
        ? `### L1 思路启发（把思考留给你）\n\n围绕选段 **「${quote.slice(0, 42)}…」**：\n\n1. 这段论述隐含了哪 **1–2 个前提条件**？如果前提不成立会怎样？\n2. 你能否举出一个生活或工程里的具体例子，自己先推演一遍再切到 L2 核对？`
        : `### L2 分步解析\n\n- **核心对象**：${quote.slice(0, 80)}\n- **逻辑抓手**：拆分为「定义前提 → 因果推导 → 边界反例」三段记忆；\n- **防假懂建议**：看懂解析不等于真掌握——点击下方「交给电子学生排雷」，合上材料用自己的话讲给小悟听。`,
      keyTerms: [
        {
          term: quote.trim().slice(0, 18),
          translation: '关键知识点',
          definition: '当前精读段落的核心概念锚点',
        },
      ],
      selfCheckQuestion: `如果不看原文，你能说清楚「${quote.trim().slice(0, 26)}」的成立条件和最容易用错的场景吗？`,
    };
  }

  private simulateHomeRouter(userContent: string) {
    const isEn = userContent.startsWith('语言：en');
    const userMsg = extractUserBlock(userContent, '用户消息：\n"""', '"""');
    const attachments = extractUserBlock(userContent, '本次上传附件：\n', '\n\n用户消息：');
    const hasAttachment = attachments && !attachments.includes('（无附件）');
    const coursesBlock = extractUserBlock(userContent, '已有课程：\n', '\n\n已有课程资料：');
    const docsBlock = extractUserBlock(userContent, '已有课程资料：\n', '\n\n已有电子学生课题：');

    const parseId = (block: string, keywordRegex: RegExp): string | null => {
      for (const line of block.split('\n')) {
        if (keywordRegex.test(line)) {
          const m = /id="([^"]+)"/.exec(line);
          if (m?.[1]) return m[1];
        }
      }
      return null;
    };

    const firstCourseId = parseId(coursesBlock, /id="/);
    const calcCourseId = parseId(coursesBlock, /高数|高等数学|泰勒|MATH/i);
    const csCourseId = parseId(coursesBlock, /数据结构|计算机网络|递归|HTTP|CS-/i);
    const paperCourseId = parseId(coursesBlock, /外文|Transformer|Attention|AI-/i);

    const calcDocId = parseId(docsBlock, /泰勒|高数|calculus/i);
    const csDocId = parseId(docsBlock, /递归|HTTP|csnet/i);
    const paperDocId = parseId(docsBlock, /Attention|Transformer|paper/i);

    const combined = `${userMsg} ${attachments}`;
    const matchedCourseId =
      (/泰勒|佩亚诺|高数|极限|微积分|导数|积分/i.test(combined) ? calcCourseId : null) ??
      (/递归|栈|HTTP|301|302|307|计网|数据结构|算法/i.test(combined) ? csCourseId : null) ??
      (/Attention|Transformer|softmax|论文|英文|外文/i.test(combined) ? paperCourseId : null) ??
      firstCourseId;

    // 1. Electronic Apprentice intent
    if (/小悟|电子学生|费曼|考考我|排雷|我给你讲|讲给.*听|测试.*懂|feynman|quiz me|teach.*student|apprentice|tutor/i.test(userMsg)) {
      const topicMatch = /(?:讲一下|考考我|排雷|复习|学|about|on)\s*([^\n，。？！]{2,22})/i.exec(userMsg);
      const topic =
        topicMatch?.[1]?.trim() ||
        (hasAttachment
          ? isEn
            ? 'Document Quiz'
            : '新资料排雷'
          : isEn
            ? 'Concept Check'
            : '概念复述排雷');
      const targetDocId =
        (/泰勒|佩亚诺|高数|taylor/i.test(combined) ? calcDocId : null) ??
        (/递归|HTTP|301|302|307|recursion/i.test(combined) ? csDocId : null) ??
        (/Attention|softmax/i.test(combined) ? paperDocId : null);

      return {
        reply: isEn
          ? hasAttachment
            ? 'Attached as Examiner reference — switching to AI Student.'
            : `Ready to test "${topic}" with your AI Student.`
          : hasAttachment
            ? `已将资料挂载为考官底稿，准备切入「小悟」开展费曼排雷。`
            : `已为你准备好「${topic}」排雷课题，可以直接开口讲给小悟听。`,
        route: 'apprentice',
        autoNavigate: true,
        targetCourseId: matchedCourseId,
        newCourse: null,
        targetDocumentId: targetDocId,
        targetLocation: null,
        targetSessionId: null,
        saveNote: null,
        apprenticeTopic: topic,
        apprenticeStarterMessage: null,
        actionLabel: isEn ? 'Teach Student' : '去教小悟',
      };
    }

    // 2. Create new course or save note intent
    const newCourseMatch =
      /(?:(?:新建|创建|添加)(?:一门)?(?:课程|科目)|create\s+(?:a\s+)?course)[：:\s《「"']*([^》」"'\n，。.]{2,28})/i.exec(
        userMsg
      );
    if (newCourseMatch?.[1]) {
      const name = newCourseMatch[1].trim();
      return {
        reply: isEn
          ? `Created course "${name}"${hasAttachment ? ' with attached files' : ''}.`
          : `已创建课程「${name}」${hasAttachment ? '并归档上传的资料' : ''}。`,
        route: 'course',
        autoNavigate: true,
        targetCourseId: null,
        newCourse: {
          name,
          category: /英|外|文|论文|english|paper|lit/i.test(name) ? 'language' : 'stem',
        },
        targetDocumentId: null,
        targetLocation: null,
        targetSessionId: null,
        saveNote: null,
        apprenticeTopic: null,
        apprenticeStarterMessage: null,
        actionLabel: isEn ? 'Open Course' : '进入课程',
      };
    }

    if (/记(?:一条|个|下)?(?:笔记|公式|速记)|归档|存(?:进|入|到)课程|save note|archive|jot/i.test(userMsg)) {
      const cleanedBody = userMsg
        .replace(/^(?:帮我)?(?:记(?:一条|个|下)?(?:笔记|公式|速记)|存(?:进|入|到)[^：:\n]*|save note|jot)[：:\s]*/i, '')
        .trim();
      return {
        reply: isEn
          ? 'Saved to the matching course.'
          : hasAttachment
            ? '已将资料与要点归档到对应课程。'
            : '已整理并存入对应课程的速记中。',
        route: 'course',
        autoNavigate: false,
        targetCourseId: matchedCourseId,
        newCourse: null,
        targetDocumentId: null,
        targetLocation: null,
        targetSessionId: null,
        saveNote: cleanedBody
          ? {
              title: cleanedBody.slice(0, 22),
              contentMarkdown: cleanedBody,
            }
          : null,
        apprenticeTopic: null,
        apprenticeStarterMessage: null,
        actionLabel: isEn ? 'View Course' : '查看课程',
      };
    }

    // 3. Reader intent (either uploaded files or explicit read/open request)
    if (hasAttachment || /精读|打开.*(?:讲义|课件|论文|PDF|文档)|阅读|翻译|\bread\b|open.*(?:pdf|doc|paper|notes)/i.test(userMsg)) {
      const targetDocId = hasAttachment
        ? null
        : (/泰勒|高数|佩亚诺|taylor|calculus/i.test(combined) ? calcDocId : null) ??
          (/递归|HTTP|计网|recursion/i.test(combined) ? csDocId : null) ??
          (/Attention|Transformer|论文|英文|paper/i.test(combined) ? paperDocId : null) ??
          calcDocId;

      return {
        reply: isEn
          ? hasAttachment
            ? 'Imported into the course — opening Reader.'
            : 'Opening the matching document in Reader.'
          : hasAttachment
            ? '已导入资料并匹配所属课程，正在打开精读视图。'
            : '已为你定位到对应讲义，可直接划词拆解或双语对照。',
        route: 'reader',
        autoNavigate: true,
        targetCourseId: matchedCourseId,
        newCourse: null,
        targetDocumentId: targetDocId,
        targetLocation: null,
        targetSessionId: null,
        saveNote: null,
        apprenticeTopic: null,
        apprenticeStarterMessage: null,
        actionLabel: isEn ? 'Open Reader' : '打开精读',
      };
    }

    // 4. Direct STEM / cross-course Q&A (stays in Home chat)
    if (/sqrt|d_k|softmax|attention|方差/i.test(userMsg)) {
      return {
        reply: isEn
          ? `For independent components $q_i, k_i$ (mean $0$, variance $1$), the dot product has $\\mathrm{Var}(q\\cdot k)=d_k$ and standard deviation $\\sqrt{d_k}$.\n\n$$\\mathrm{Attention}(Q,K,V)=\\mathrm{softmax}\\left(\\frac{QK^\\top}{\\sqrt{d_k}}\\right)V$$\n\nDividing by $\\sqrt{d_k}$ keeps the variance at $1$ so $\\mathrm{softmax}$ does not saturate into tiny gradients.`
          : `因为独立同分布分量 $q_i, k_i$（均值 $0$、方差 $1$）的点积满足 $\\mathrm{Var}(q\\cdot k)=d_k$，标准差为 $\\sqrt{d_k}$。\n\n$$\\mathrm{Attention}(Q,K,V)=\\mathrm{softmax}\\left(\\frac{QK^\\top}{\\sqrt{d_k}}\\right)V$$\n\n除以 $\\sqrt{d_k}$ 可将点积方差拉回 $1$，防止 $\\mathrm{softmax}$ 进入梯度极小的饱和区。`,
        route: 'none',
        autoNavigate: false,
        targetCourseId: paperCourseId ?? calcCourseId,
        newCourse: null,
        targetDocumentId: paperDocId ?? calcDocId,
        targetLocation: null,
        targetSessionId: null,
        saveNote: null,
        apprenticeTopic: null,
        apprenticeStarterMessage: null,
        actionLabel: isEn ? 'Open Source' : '对照原文',
        relevantHitIndices: userContent.includes('[1]') ? [1] : [],
      };
    }

    if (/泰勒|佩亚诺|余项|极限|taylor|peano/i.test(userMsg)) {
      return {
        reply: isEn
          ? `Taylor expansion with Peano remainder:\n\n$$f(x)=\\sum_{k=0}^{n}\\frac{f^{(k)}(x_0)}{k!}(x-x_0)^k + o\\big((x-x_0)^n\\big)$$\n\n- Match the denominator's order when cancelling terms in limits;\n- Use Lagrange remainder (not Peano) for numerical truncation error bounds.`
          : `带佩亚诺余项的泰勒公式：\n\n$$f(x)=\\sum_{k=0}^{n}\\frac{f^{(k)}(x_0)}{k!}(x-x_0)^k + o\\big((x-x_0)^n\\big)$$\n\n- **求极限**：遵循上下同阶原则，加减法不可盲目等价无穷小代换；\n- **估误差**：佩亚诺余项仅刻画局部趋势，具体点截断误差上界须用拉格朗日余项。`,
        route: 'none',
        autoNavigate: false,
        targetCourseId: calcCourseId,
        newCourse: null,
        targetDocumentId: calcDocId,
        targetLocation: null,
        targetSessionId: null,
        saveNote: null,
        apprenticeTopic: null,
        apprenticeStarterMessage: null,
        actionLabel: isEn ? 'Open Notes' : '打开讲义',
        relevantHitIndices: userContent.includes('[1]') ? [1] : [],
      };
    }

    if (/递归|301|302|307|http|recursion/i.test(userMsg)) {
      return {
        reply: isEn
          ? `- **Recursion**: requires a reachable \`Base Case\` and strictly converging input size to avoid \`StackOverflowError\`.\n- **HTTP Redirects**: \`301\` caches permanently, \`302\` may rewrite POST to GET, while \`307\` strictly preserves the HTTP method and body.`
          : `- **递归两要素**：必须同时具备可达的 \`Base Case\` 与严格收敛的参数规模，否则会不断压栈触发 \`StackOverflowError\`。\n- **HTTP 重定向**：\`301\` 永久缓存，\`302\` 历史实现常把 POST 改为 GET，需要严格保留 \`POST\` 与请求体时请用 \`307\`。`,
        route: 'none',
        autoNavigate: false,
        targetCourseId: csCourseId,
        newCourse: null,
        targetDocumentId: csDocId,
        targetLocation: null,
        targetSessionId: null,
        saveNote: null,
        apprenticeTopic: null,
        apprenticeStarterMessage: null,
        actionLabel: isEn ? 'Open Notes' : '打开讲义',
        relevantHitIndices: userContent.includes('[1]') ? [1] : [],
      };
    }

    return {
      reply: isEn
        ? `Got "${userMsg.slice(0, 36)}". Drop a PDF/Word/Markdown file to read, save a note to a course, or ask to quiz your AI Student.`
        : `收到「${userMsg.slice(0, 36)}」。可继续提问、拖入资料精读，或说“去教小悟”开启排雷。`,
      route: 'none',
      autoNavigate: false,
      targetCourseId: matchedCourseId,
      newCourse: null,
      targetDocumentId: null,
      targetLocation: null,
      targetSessionId: null,
      saveNote: null,
      apprenticeTopic: null,
      apprenticeStarterMessage: null,
      actionLabel: null,
    };
  }

  private simulateStudioPolish(userContent: string): { contentMarkdown: string } {
    const markerZh = '待润色草稿：';
    const markerEn = 'Draft Markdown:';
    const isEn = userContent.includes(markerEn) && !userContent.includes(markerZh);
    const body = extractUserBlock(userContent, isEn ? markerEn : markerZh).trim();
    const headingCount = (body.match(/^##\s+/gm) ?? []).length;
    const citationCount = new Set(body.match(/`\[\d+\]`/g) ?? []).size;

    const lines = body.split('\n');
    const titleIdx = lines.findIndex((l) => l.startsWith('# '));
    const summaryBlock = isEn
      ? [
          '',
          '> **Key Takeaways (Polished Summary)**',
          `> - Synthesizes **${Math.max(1, headingCount)}** structured section(s) with **${citationCount}** traceable citation marker(s) preserved.`,
          '> - Focus review on high-risk boundary conditions, worked formulas, and flagged exam pitfalls first.',
          '',
        ]
      : [
          '',
          '> **核心速览（AI 润色）**',
          `> - 已整理为 **${Math.max(1, headingCount)}** 个结构化复习板块，完整保留 **${citationCount}** 处可溯源引用标记。`,
          '> - 建议优先过一遍标注的易错边界、核验公式与闭卷排雷记录，再对照来源巩固细节。',
          '',
        ];

    if (titleIdx >= 0) {
      lines.splice(titleIdx + 1, 0, ...summaryBlock);
      return { contentMarkdown: lines.join('\n').trim() };
    }
    return { contentMarkdown: [...summaryBlock.slice(1), body].join('\n').trim() };
  }

  private simulateBoardCapture(userContent: string) {
    const isEn = userContent.startsWith('语言：en');
    const course = extractUserBlock(userContent, '课程：', '\n类型：') || '';
    const hint = extractUserBlock(userContent, '学生补充：') || '';
    const combined = `${course} ${hint}`;

    if (/递归|HTTP|计网|数据结构|CS|code/i.test(combined)) {
      return isEn
        ? {
            title: 'Board · Recursion Stack Trace',
            extractedMarkdown: `### Key Notes\n\n\`\`\`python\ndef fib(n: int) -> int:\n    if n <= 1:\n        return n\n    return fib(n - 1) + fib(n - 2)\n\`\`\`\n\n- Time complexity: $O(2^n)$ without memoization\n- Stack depth: $O(n)$`,
            uncertainDetails: [
              {
                snippet: 'if n <= 1:',
                reason: 'Handwritten inequality symbol slightly blurred (could be `<` or `<=`)',
                suggestion: 'if n <= 1:',
              },
            ],
            selfCheckPrompt:
              'Why is the call stack space complexity of naive recursive fib(n) O(n) even though time complexity is O(2^n)?',
          }
        : {
            title: '板书 · 递归时间与栈空间复杂度',
            extractedMarkdown: `### 课堂板书整理\n\n\`\`\`python\ndef fib(n: int) -> int:\n    if n <= 1:\n        return n\n    return fib(n - 1) + fib(n - 2)\n\`\`\`\n\n- 无记忆化时间复杂度：$O(2^n)$\n- 递归调用栈最大深度：$O(n)$`,
            uncertainDetails: [
              {
                snippet: 'if n <= 1:',
                reason: '板书不等号反光模糊（疑似 `<` 或 `<=`）',
                suggestion: 'if n <= 1:',
              },
            ],
            selfCheckPrompt:
              '为什么朴素递归斐波那契的时间复杂度是 O(2^n)，但调用栈空间复杂度只有 O(n)？',
          };
    }

    return isEn
      ? {
          title: 'Board · Taylor Expansion Limit',
          extractedMarkdown: `### Board Formulas\n\n$$\\sin x = x - \\frac{x^3}{6} + o(x^2), \\quad x \\to 0$$\n\n$$\\lim_{x \\to 0} \\frac{\\sin x - x}{x^3} = -\\frac{1}{6}$$\n\n- Match numerator expansion order to denominator power $x^3$.\n- Peano remainder $o(x^3)$ applies only locally as $x \\to 0$.`,
          uncertainDetails: [
            {
              snippet: 'o(x^2)',
              reason: 'Chalk superscript near board edge blurred (likely 3 matching denominator x^3)',
              suggestion: 'o(x^3)',
            },
            {
              snippet: '-\\frac{1}{6}',
              reason: 'Negative sign before fraction is lightly written — please verify',
              suggestion: '-\\frac{1}{6}',
            },
          ],
          selfCheckPrompt:
            'Why does replacing sin x with x directly fail in this limit, and what order must we expand to?',
        }
      : {
          title: '板书 · 泰勒展开与三阶极限推导',
          extractedMarkdown: `### 板书公式转录\n\n$$\\sin x = x - \\frac{x^3}{6} + o(x^2), \\quad x \\to 0$$\n\n$$\\lim_{x \\to 0} \\frac{\\sin x - x}{x^3} = -\\frac{1}{6}$$\n\n- 加减法中一阶主部相消，必须展开至与分母同阶（$3$ 阶）。\n- 佩亚诺余项 $o(x^3)$ 仅适用于局部求极限。`,
          uncertainDetails: [
            {
              snippet: 'o(x^2)',
              reason: '黑板边缘粉笔上标偏淡，疑似与分母同阶的 3 次余项',
              suggestion: 'o(x^3)',
            },
            {
              snippet: '-\\frac{1}{6}',
              reason: '分式前负号笔迹较轻，请对照原图确认符号',
              suggestion: '-\\frac{1}{6}',
            },
          ],
          selfCheckPrompt: '为什么这里不能用 sin x ~ x 直接代换，而必须展开到三阶？',
        };
  }

  private simulateSketchCheck(userContent: string) {
    const isEn = userContent.startsWith('语言：en');
    const isL1 = userContent.includes('帮助梯度：L1');

    if (isL1) {
      return isEn
        ? {
            summary: 'L1 Hint: verify sign & boundary assumption in step 2',
            contentMarkdown: `1. Recheck the sign when expanding the second term in your sketch.\n2. Confirm whether the limit point ($x \\to 0$) or convergence precondition is explicitly stated.`,
            spottedIssues: ['Potential sign slip in step 2', 'Boundary precondition not written'],
            selfCheckQuestion: 'What happens to your result if the sign of the cubic term flips?',
          }
        : {
            summary: 'L1 提示：请复核第 2 步符号与隐含前提',
            contentMarkdown: `1. 重点检查你手写草稿第 2 步展开后的**正负号与阶数**是否对齐；\n2. 补写清楚成立前提（例如趋近点 $x \\to 0$ 或递归边界条件），再决定是否查看完整 L2 核对。`,
            spottedIssues: ['第 2 步符号或阶数存疑', '未显式写出成立边界'],
            selfCheckQuestion: '如果去掉这一步默认的前提条件，推导结论还会成立吗？',
          };
    }

    return isEn
      ? {
          summary: 'L2 Check: step-by-step verification & boundary fix',
          contentMarkdown: `### Derivation Check\n\n- **Structure**: Your setup targets the right main term.\n- **Fix**: Keep the remainder order consistent with the denominator:\n\n$$\\frac{\\left(x - \\frac{x^3}{6} + o(x^3)\\right) - x}{x^3} = -\\frac{1}{6} + \\frac{o(x^3)}{x^3} \\to -\\frac{1}{6}$$`,
          spottedIssues: ['Missing explicit remainder term o(x^3)', 'Verify leading minus sign'],
          selfCheckQuestion: 'Can you re-derive this cleanly without looking at the correction?',
        }
      : {
          summary: 'L2 推导核对：已定位跳步与余项遗漏',
          contentMarkdown: `### 逐行核对建议\n\n- **思路正确**：主部方向抓得准确；\n- **修正点**：补全同阶余项并核对负号：\n\n$$\\frac{\\left(x - \\frac{x^3}{6} + o(x^3)\\right) - x}{x^3} = -\\frac{1}{6} + \\frac{o(x^3)}{x^3} \\to -\\frac{1}{6}$$`,
          spottedIssues: ['未显式保留同阶余项 o(x^3)', '请复核结果负号'],
          selfCheckQuestion: '合上核对结果，你能重新完整写一遍并讲给小悟听吗？',
        };
  }
}
