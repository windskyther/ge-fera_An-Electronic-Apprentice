import { describe, expect, it } from 'vitest';
import { strToU8, zipSync } from 'fflate';
import type { z } from 'zod';
import {
  ApprenticeEngine,
  ApprenticeExamAnswerSchema,
  BrainExtractionPatchSchema,
  CaptureEngine,
  DemoSimulatorClient,
  FrameReassembler,
  MqttWsClient,
  OpenAICompatibleClient,
  P2PCodeSyncClient,
  StudyAssistEngine,
  StudyRouterEngine,
  appendMessage,
  applyExtractionPatch,
  applyNativeWebSearchParams,
  applyUncertainSpanFix,
  buildApprenticeTeachMessages,
  buildBoardCaptureMessages,
  buildCourseCompositeBrain,
  buildHomeImageChatMessages,
  buildHomeRouterMessages,
  buildStudyMaterialDigest,
  buildTraceableStudioArtifact,
  chunkDocumentSections,
  computeBrainDiff,
  computeDocumentCoverage,
  computeStudyAnalytics,
  createEmptyBrain,
  createReviewCard,
  decodeMqttPackets,
  decryptJson,
  deleteConceptFromBrain,
  deleteRuleFromBrain,
  deriveEcdhSessionKey,
  deriveRoomCrypto,
  detectCaptureConflict,
  detectNativeWebSearchProvider,
  encodeConnectPacket,
  encodePublishPacket,
  encodeSubscribePacket,
  encryptJson,
  enqueueSyncEnvelope,
  exportConversationToMarkdown,
  exportReviewCardsToAnkiCsv,
  extractJsonObject,
  extractStreamingJsonStringField,
  filterAndRankWebResults,
  findCrossCourseConnections,
  flushOfflineQueue,
  formatPairingCode,
  parsePptxArrayBuffer,
  polishStudioArtifactWithLLM,
  resolveWeakSessionsFromDiagnosis,
  generateEcdhKeyPair,
  getMessageText,
  HomeRouteDecisionSchema,
  isAbortError,
  isAcademicSearchQuery,
  mergeWorkspaceSnapshot,
  normalizePairingCode,
  normalizeSearchQuery,
  parseBingRssItems,
  parseDocxArrayBuffer,
  parseReviewCardsFromCsv,
  parseTrailingCourseSuggestion,
  stripTrailingCourseSuggestion,
  performWebSearch,
  redactSensitiveText,
  resolveCaptureConflict,
  resolveCompletionsUrl,
  retrieveRelevantExcerpts,
  scheduleNextReview,
  searchKnowledgeBase,
  serializeBrainForExam,
  splitIntoChunkFrames,
  traceRuleOrigins,
  updateConceptInBrain,
  updateRuleInBrain,
  verifyExamGroundedness,
  type ChatMessage,
  type ExamQuestion,
  type LLMClient,
  type ReferenceDocument,
  type StudyCapture,
  type SyncEnvelope,
  type WorkspaceSyncPayload,
} from '../src/core/index.js';
import { buildStarterCourseBundles } from '../src/presets/courses.js';

describe('ApprenticeBrain reducer & traceability', () => {
  it('applies extraction patches, preserves flaws, and traces back to exact student messages', () => {
    let brain = createEmptyBrain('高中物理', '小悟', 'test_brain');

    const turn1 = appendMessage(brain, 'student', '物体不受力就会慢慢停下来。', 1000);
    brain = applyExtractionPatch(
      turn1.brain,
      {
        upsertConcepts: [
          {
            label: '力与运动',
            understanding: '运动需要力维持',
            confidence: 0.7,
            status: 'vague',
          },
        ],
        upsertRules: [
          {
            statement: '不受力时物体会慢慢停下来',
            condition: '未说明适用边界',
            relatedConceptLabels: ['力与运动'],
          },
        ],
        removeRuleIds: [],
        upsertGaps: [{ question: '没有摩擦力也会停下吗？', relatedConceptLabels: ['力与运动'] }],
        resolveGapIds: [],
        extractionNotes: '',
      },
      turn1.message.id,
      1001
    );

    expect(brain.concepts).toHaveLength(1);
    expect(brain.rules).toHaveLength(1);
    expect(brain.rules[0].sourceMessageIds).toEqual(['m1']);
    expect(brain.gaps).toHaveLength(1);

    // Isolated exam view MUST strip conversation history
    const examView = serializeBrainForExam(brain);
    expect('messages' in examView).toBe(false);
    expect(examView.rules[0].id).toBe('r1');

    // Trace back blamed rule to exact student message m1
    const traced = traceRuleOrigins(brain, ['r1'], []);
    expect(traced.blamedRules.map((r) => r.id)).toEqual(['r1']);
    expect(traced.blamedConcepts.map((c) => c.id)).toEqual(['c1']);
    expect(traced.sourceMessages.map((m) => m.id)).toEqual(['m1']);
    expect(traced.sourceMessages[0].content).toContain('慢慢停下来');

    // Correcting the rule removes r1 and resolves g1
    const turn2 = appendMessage(brain, 'student', '我说错了，无摩擦不受力时应该匀速直线运动。', 2000);
    brain = applyExtractionPatch(
      turn2.brain,
      {
        upsertConcepts: [
          {
            label: '力与运动',
            understanding: '不受力保持匀速直线运动',
            confidence: 0.9,
            status: 'solid',
          },
        ],
        upsertRules: [
          {
            statement: '物体不受外力时保持匀速直线运动或静止',
            condition: '合外力为零（无摩擦）',
            relatedConceptLabels: ['力与运动'],
          },
        ],
        removeRuleIds: ['r1'],
        upsertGaps: [],
        resolveGapIds: ['g1'],
        extractionNotes: '已纠正',
      },
      turn2.message.id,
      2001
    );

    expect(brain.rules.map((r) => r.id)).toEqual(['r2']);
    expect(brain.gaps[0].resolved).toBe(true);
    expect(brain.concepts[0].sourceMessageIds).toEqual(['m1', 'm2']);

    // Convergence guard: open gaps are capped at 3 and teach prompt switches to wrap-up when all resolved
    const wrapUpMsgs = buildApprenticeTeachMessages(serializeBrainForExam(brain), '明白了吗？');
    expect(wrapUpMsgs[0].content).toContain('停止发问并主动邀考');

    const floodBrain = applyExtractionPatch(
      brain,
      {
        upsertConcepts: [],
        upsertRules: [],
        removeRuleIds: [],
        upsertGaps: [
          { question: '问题1', relatedConceptLabels: [] },
          { question: '问题2', relatedConceptLabels: [] },
          { question: '问题3', relatedConceptLabels: [] },
          { question: '问题4', relatedConceptLabels: [] },
          { question: '问题5', relatedConceptLabels: [] },
        ],
        resolveGapIds: [],
        extractionNotes: '',
      },
      'm3',
      3000
    );
    expect(floodBrain.gaps.filter((g) => !g.resolved)).toHaveLength(3);
  });
});

describe('Grounded CoT anti-leakage verifier', () => {
  it('flags empty-brain answering as leakage', () => {
    const emptyView = serializeBrainForExam(createEmptyBrain('高数'));
    const report = verifyExamGroundedness(emptyView, {
      canAnswer: true,
      missingKnowledge: null,
      thoughtSteps: [
        { step: '使用幂函数求导得 3x^2', usedRuleIds: [], usedConceptIds: [], isGuess: false },
      ],
      finalAnswer: '3x^2',
      confidence: 0.9,
      emotion: 'confident',
    });

    expect(report.isGrounded).toBe(false);
    expect(report.violations.some((v) => v.code === 'EMPTY_BRAIN_ANSWER')).toBe(true);
    expect(report.violations.some((v) => v.code === 'UNGROUNDED_STEP')).toBe(true);
  });

  it('flags fabricated rule IDs and passes strictly grounded reasoning', () => {
    const empty = createEmptyBrain('高中物理', '小悟', 'case_inline');
    const step = appendMessage(empty, 'student', '物体不受力就会慢慢停下来。', 1000);
    const brain = applyExtractionPatch(
      step.brain,
      {
        upsertConcepts: [
          {
            label: '力与运动',
            understanding: '物体需要持续受力才能运动',
            confidence: 0.7,
            status: 'vague',
          },
        ],
        upsertRules: [
          {
            statement: '不受力时物体会慢慢停下来',
            condition: '未说明适用边界',
            relatedConceptLabels: ['力与运动'],
          },
        ],
        removeRuleIds: [],
        upsertGaps: [],
        resolveGapIds: [],
        extractionNotes: '',
      },
      step.message.id,
      1001
    );
    const view = serializeBrainForExam(brain);

    const badReport = verifyExamGroundedness(view, {
      canAnswer: true,
      missingKnowledge: null,
      thoughtSteps: [
        { step: '引用不存在规则', usedRuleIds: ['r999'], usedConceptIds: [], isGuess: false },
      ],
      finalAnswer: '匀速运动',
      confidence: 0.9,
      emotion: 'confident',
    });
    expect(badReport.isGrounded).toBe(false);
    expect(badReport.violations.some((v) => v.code === 'INVALID_RULE_ID')).toBe(true);

    const goodReport = verifyExamGroundedness(view, {
      canAnswer: true,
      missingKnowledge: null,
      thoughtSteps: [
        { step: '根据 r1 不受力会停下', usedRuleIds: ['r1'], usedConceptIds: ['c1'], isGuess: false },
      ],
      finalAnswer: '冰壶会慢慢停下来',
      confidence: 0.85,
      emotion: 'confident',
    });
    expect(goodReport.isGrounded).toBe(true);
    expect(goodReport.groundednessScore).toBe(1);
  });
});

describe('extractJsonObject & self-hosted LLM compatibility', () => {
  it('parses fenced, noisy, <think>-prefixed, and trailing-comma LLM JSON outputs', () => {
    expect(extractJsonObject('```json\n{"a": 1,}\n```')).toEqual({ a: 1 });
    expect(extractJsonObject('好的，结果如下：{"ok": true} 完毕，附注：{非JSON}')).toEqual({ ok: true });
    expect(
      extractJsonObject(
        '<think>先分析集合 {x | x > 0}，打算返回 {"draft": 1}</think>\n```json\n{"reply": "第一行\n第二行", "emotion": "curious",}\n```'
      )
    ).toEqual({ reply: '第一行\n第二行', emotion: 'curious' });
  });

  it('normalizes both base URLs and full /chat/completions endpoints', () => {
    expect(resolveCompletionsUrl('http://10.10.1.5:8000/v1/')).toBe(
      'http://10.10.1.5:8000/v1/chat/completions'
    );
    expect(resolveCompletionsUrl('https://llm.univ.edu.cn/v1/chat/completions')).toBe(
      'https://llm.univ.edu.cn/v1/chat/completions'
    );
  });

  it('tolerates null arrays, percentage confidence, single-string IDs, and Chinese enums in LLM patches', () => {
    const patch = BrainExtractionPatchSchema.parse({
      upsertConcepts: [
        {
          id: null,
          label: '惯性',
          understanding: '保持原状态',
          confidence: 85,
          status: '扎实',
        },
      ],
      upsertRules: [
        {
          statement: '不受力保持匀速',
          condition: null,
          relatedConceptLabels: '惯性',
        },
      ],
      removeRuleIds: null,
      upsertGaps: null,
      resolveGapIds: null,
      extractionNotes: null,
    });

    expect(patch.upsertConcepts[0].confidence).toBe(0.85);
    expect(patch.upsertConcepts[0].status).toBe('solid');
    expect(patch.upsertRules[0].relatedConceptLabels).toEqual(['惯性']);
    expect(patch.removeRuleIds).toEqual([]);

    const exam = ApprenticeExamAnswerSchema.parse({
      canAnswer: 'true',
      missingKnowledge: '',
      thoughtSteps: [
        {
          step: '引用规则',
          usedRuleIds: 'r1',
          usedConceptIds: null,
          isGuess: 'false',
        },
      ],
      finalAnswer: '会停下',
      confidence: '90%',
      emotion: '自信',
    });

    expect(exam.canAnswer).toBe(true);
    expect(exam.thoughtSteps[0].usedRuleIds).toEqual(['r1']);
    expect(exam.confidence).toBe(0.9);
    expect(exam.emotion).toBe('confident');
  });

  it('falls back cleanly on vLLM 422 response_format rejection and SSE stream responses', async () => {
    let calls = 0;
    const mockFetch: typeof fetch = async (_url, init) => {
      calls += 1;
      const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
      if (calls === 1 && body.response_format) {
        return new Response('{"detail":"response_format not supported"}', { status: 422 });
      }
      const ssePayload = [
        'data: {"choices":[{"delta":{"content":"<think>思考 {a}</think>{\\"canAnswer\\": true, "}}]}',
        'data: {"choices":[{"delta":{"content":"\\"finalAnswer\\": \\"302\\", \\"thoughtSteps\\": []}"}}]}',
        'data: [DONE]',
      ].join('\n');
      return new Response(ssePayload, { status: 200 });
    };

    const client = new OpenAICompatibleClient({
      baseUrl: 'http://10.0.0.8:8000/v1/chat/completions',
      apiKey: 'campus-key',
      model: 'DeepSeek-R1-Distill-Qwen-32B',
      fetchImpl: mockFetch,
    });

    const ans = await client.completeJson(
      [{ role: 'user', content: 'test' }],
      ApprenticeExamAnswerSchema
    );
    expect(calls).toBe(2);
    expect(ans.canAnswer).toBe(true);
    expect(ans.finalAnswer).toBe('302');
  });
});

describe('ApprenticeEngine two-layer defense & retry flow', () => {
  it('automatically retries when exam answer violates Grounded CoT and traces flawed rule origin', async () => {
    let examCalls = 0;

    const mockClient: LLMClient = {
      async completeJson<T>(
        messages: ChatMessage[],
        schema: z.ZodType<T, z.ZodTypeDef, unknown>
      ): Promise<T> {
        const sys = getMessageText(messages[0].content);

        if (sys.includes('大脑记录官')) {
          return schema.parse({
            upsertConcepts: [
              { label: 'HTTP重定向', understanding: '302才是永久', confidence: 0.9, status: 'vague' },
            ],
            upsertRules: [
              { statement: '302用于永久重定向', condition: 'HTTP状态码', relatedConceptLabels: ['HTTP重定向'] },
            ],
            removeRuleIds: [],
            upsertGaps: [],
            resolveGapIds: [],
            extractionNotes: '',
          });
        }

        if (sys.includes('正在跟老师学')) {
          return schema.parse({
            reply: '哦哦，那以后永久换域名就直接用 302 对吧？',
            emotion: 'taking_notes',
            focusedGapId: null,
          });
        }

        if (sys.includes('封闭世界逻辑执行器')) {
          examCalls += 1;
          if (examCalls === 1) {
            // Attempt 1 deliberately leaks with ungrounded step
            return schema.parse({
              canAnswer: true,
              missingKnowledge: null,
              thoughtSteps: [
                { step: '301 是永久重定向', usedRuleIds: [], usedConceptIds: [], isGuess: false },
              ],
              finalAnswer: '应该返回 301',
              confidence: 0.9,
              emotion: 'confident',
            });
          }
          // Attempt 2 obeys retry feedback and cites r1
          return schema.parse({
            canAnswer: true,
            missingKnowledge: null,
            thoughtSteps: [
              { step: '按老师教的 r1，永久重定向选 302', usedRuleIds: ['r1'], usedConceptIds: ['c1'], isGuess: false },
            ],
            finalAnswer: '应该返回 302',
            confidence: 0.9,
            emotion: 'confident',
          });
        }

        // Examiner diagnosis
        return schema.parse({
          isCorrect: false,
          score: 0,
          verdict: '答错了，301 才是永久重定向。',
          misconceptionSummary: '徒弟把 301 和 302 记反了',
          blamedRuleIds: ['r1'],
          blamedConceptIds: ['c1'],
          suggestedTeachingHint: '请向徒弟纠正 301（Moved Permanently）与 302（Found）的区别。',
        });
      },
    };

    const engine = new ApprenticeEngine(mockClient);
    let brain = createEmptyBrain('计算机网络', '小悟', 'net_1');

    const teachRes = await engine.teach(brain, '记住，302 是永久重定向！');
    brain = teachRes.brain;

    const q: ExamQuestion = {
      id: 'q_http',
      prompt: '永久迁移域名该返回 301 还是 302？',
      referenceAnswer: '301',
      keyPoints: ['301 永久重定向'],
      targetMisconception: '301/302 混淆',
    };

    const examRes = await engine.takeExam(brain, q);
    expect(examRes.retriesUsed).toBe(1);
    expect(examRes.groundedness.isGrounded).toBe(true);
    expect(examRes.answer.finalAnswer).toContain('302');
    expect(examRes.diagnosis.isCorrect).toBe(false);
    expect(examRes.tracedOrigins.sourceMessages.map((m) => m.id)).toEqual(['m1']);
    expect(examRes.brain.concepts[0].status).toBe('flawed');
  });

  it('runs full zero-key DemoSimulatorClient loop (teach flaw -> fail -> traceback -> correct -> pass)', async () => {
    const engine = new ApprenticeEngine(new DemoSimulatorClient());
    let brain = createEmptyBrain('高中物理 · 牛顿第一定律', '小悟', 'demo_loop');
    const q: ExamQuestion = {
      id: 'q_ice',
      prompt: '光滑无摩擦冰面上冰壶脱手后会怎样？',
      referenceAnswer: '保持匀速直线运动永不停止。',
      keyPoints: ['匀速直线运动'],
      targetMisconception: '不受力会停下',
    };

    // 1. Blank brain abstains cleanly
    const blankExam = await engine.takeExam(brain, q);
    expect(blankExam.answer.canAnswer).toBe(false);
    expect(blankExam.groundedness.isGrounded).toBe(true);

    // 2. Teach flawed intuition -> mastery rises from teaching, then drops on failed exam
    const teach1 = await engine.teach(brain, '物体不受力就会自己慢慢停下来。');
    brain = teach1.brain;
    expect(teach1.apprenticeMessage.gapIds?.length).toBeGreaterThan(0);
    expect(brain.masteryScore).toBeGreaterThan(0);
    expect(brain.masteryScore).toBeLessThanOrEqual(65);
    const exam1 = await engine.takeExam(brain, q);
    brain = exam1.brain;
    expect(exam1.diagnosis.isCorrect).toBe(false);
    expect(brain.masteryScore).toBeLessThanOrEqual(40);
    expect(exam1.groundedness.isGrounded).toBe(true);
    expect(exam1.tracedOrigins.sourceMessages.map((m) => m.id)).toEqual(['m1']);
    expect(brain.concepts[0].status).toBe('flawed');

    // 3. Teach correction -> re-exam passes & mastery climbs above 80%
    const teach2 = await engine.teach(brain, '错了！无摩擦不受力时会因惯性保持匀速直线运动不会停下来。');
    brain = teach2.brain;
    expect(brain.masteryScore).toBeGreaterThan(35);
    const exam2 = await engine.takeExam(brain, q);
    expect(exam2.diagnosis.isCorrect).toBe(true);
    expect(exam2.brain.masteryScore).toBeGreaterThanOrEqual(80);
    expect(exam2.brain.concepts.some((c) => c.status === 'solid')).toBe(true);

    // 4. Custom study notes question generation works offline
    const generated = await engine.generateQuestions('概率论', '贝叶斯定理用于根据新证据更新先验概率。', 2);
    expect(generated.length).toBeGreaterThanOrEqual(2);

    // 5. 3-tier student foundation seeding marks nodes as foundation without breaking exam groundedness
    const advBrain = createEmptyBrain('概率论 · 贝叶斯定理', '小悟', 'adv_1', 'advanced');
    const seeded = await engine.seedFoundation(advBrain, 'advanced', '贝叶斯定理');
    expect(seeded.studentLevel).toBe('advanced');
    expect(seeded.masteryScore).toBe(30);
    expect(seeded.concepts.length).toBeGreaterThanOrEqual(2);
    expect(seeded.concepts.every((c) => c.origin === 'foundation')).toBe(true);
    expect(seeded.concepts.every((c) => c.sourceMessageIds.length === 0)).toBe(true);
  });

  it('supports Free-Talk mode: chitchat noise skip, silent auto-title, and on-demand brain exam generation', async () => {
    const engine = new ApprenticeEngine(new DemoSimulatorClient());
    let brain = createEmptyBrain('自由漫谈', '小悟', 'ft_1', 'intermediate', 'freetalk');
    expect(brain.sessionMode).toBe('freetalk');

    // 1. Pure chitchat should NOT pollute the explicit brain graph or overwrite placeholder title
    const hiTurn = await engine.teach(brain, '哈喽你好呀');
    brain = hiTurn.brain;
    expect(brain.concepts).toHaveLength(0);
    expect(brain.rules).toHaveLength(0);
    expect(brain.subject).toBe('自由漫谈');

    // 2. Substantive casual sharing silently builds concepts and auto-titles the session
    const shareTurn = await engine.teach(
      brain,
      '我刚看懂自注意力机制，其实就是让句子里每个词自己去算和其他词的相关度权重。'
    );
    brain = shareTurn.brain;
    expect(brain.concepts.length).toBeGreaterThan(0);
    expect(brain.subject).not.toBe('自由漫谈');
    expect(brain.masteryScore).toBeGreaterThan(0);

    // 3. On-demand exam generation directly from Brain JSON (no pre-imported notes)
    const liveQuestions = await engine.generateQuestionsFromBrain(brain, 1);
    expect(liveQuestions).toHaveLength(1);
    expect(liveQuestions[0].prompt.length).toBeGreaterThan(5);
  });

  it('parses .docx archives, retrieves relevant page/section excerpts, and anchors Examiner diagnosis without leaking to Student', async () => {
    const sampleDocXml = `<?xml version="1.0" encoding="UTF-8"?>
      <w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
        <w:body>
          <w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>一、牛顿第一定律</w:t></w:r></w:p>
          <w:p><w:r><w:t>一切物体在合外力为零且没有摩擦力时，总保持静止或匀速直线运动状态。</w:t></w:r></w:p>
          <w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>二、常见生活误区</w:t></w:r></w:p>
          <w:p><w:r><w:t>地面滑动的冰壶停下是因为受到阻力 &amp; 摩擦力，而非缺乏推力。</w:t></w:r></w:p>
        </w:body>
      </w:document>`;
    const fakeDocxBytes = zipSync({
      'word/document.xml': strToU8(sampleDocXml),
    });

    const parsedDocx = parseDocxArrayBuffer(fakeDocxBytes, '力学讲义.docx');
    expect(parsedDocx.fileType).toBe('docx');
    expect(parsedDocx.chunks).toHaveLength(2);
    expect(parsedDocx.chunks[0].location).toBe('一、牛顿第一定律');
    expect(parsedDocx.chunks[1].text).toContain('阻力 & 摩擦力');

    // Also test PDF-style page chunking + stratified digest
    const pdfChunks = chunkDocumentSections('doc_pdf', [
      { location: '第 1 页', text: '热力学第一定律描述能量守恒。' },
      { location: '第 7 页', text: '光滑冰面无摩擦力时，冰壶因惯性保持匀速直线运动永不停止。' },
    ]);
    const docs: ReferenceDocument[] = [
      { ...parsedDocx, sessionId: 'sess_doc' },
      {
        id: 'doc_pdf',
        sessionId: 'sess_doc',
        fileName: '物理课件.pdf',
        fileType: 'pdf',
        pageCount: 7,
        totalChars: 60,
        chunks: pdfChunks,
        createdAt: Date.now(),
      },
    ];

    const digest = buildStudyMaterialDigest(docs, '重点考察边界前提');
    expect(digest).toContain('[来源：力学讲义.docx · 一、牛顿第一定律]');
    expect(digest).toContain('[来源：物理课件.pdf · 第 7 页]');

    const topExcerpts = retrieveRelevantExcerpts(docs, '光滑无摩擦冰面上冰壶脱手后会怎样', 2);
    expect(topExcerpts.length).toBeGreaterThanOrEqual(1);
    expect(topExcerpts[0].fileName).toBe('物理课件.pdf');
    expect(topExcerpts[0].location).toBe('第 7 页');

    // Examiner gets referenceExcerpts for dual-anchor diagnosis, while blank Student stays 100% blind!
    const engine = new ApprenticeEngine(new DemoSimulatorClient());
    const blankBrain = createEmptyBrain('牛顿第一定律', '小悟', 'doc_exam_1');
    const generated = await engine.generateQuestions('牛顿第一定律', digest, 2);
    expect(generated[0].sourceCitation).toContain('力学讲义.docx');

    const examRes = await engine.takeExam(blankBrain, generated[0], {
      referenceExcerpts: topExcerpts,
    });
    expect(examRes.answer.canAnswer).toBe(false);
    expect(examRes.groundedness.isGrounded).toBe(true);
    expect(examRes.diagnosis.documentReference).toContain('物理课件.pdf · 第 7 页');
  });

  it('calibrates Examiner verdicts: aligns score >= 70 to pass and softens partial-credit penalties', async () => {
    const empty = createEmptyBrain('高中物理', '小悟', 'cal_1');
    const step = appendMessage(empty, 'student', '合外力为零且无摩擦时物体保持匀速直线运动。', 1000);
    const brain = applyExtractionPatch(
      step.brain,
      {
        upsertConcepts: [
          {
            label: '牛顿第一定律',
            understanding: '合外力为零且无摩擦时物体保持匀速直线运动',
            confidence: 0.9,
            status: 'solid',
          },
        ],
        upsertRules: [
          {
            statement: '合外力为零且无摩擦时保持匀速直线运动',
            condition: '无摩擦',
            relatedConceptLabels: ['牛顿第一定律'],
          },
        ],
        removeRuleIds: [],
        upsertGaps: [],
        resolveGapIds: [],
        extractionNotes: '',
      },
      step.message.id,
      1001
    );

    const q: ExamQuestion = {
      id: 'q_cal',
      prompt: '光滑冰面冰壶脱手后会怎样？',
      referenceAnswer: '保持匀速直线运动永不停止。',
      keyPoints: ['匀速直线运动', '惯性'],
      targetMisconception: '不受力停下',
    };

    const makeQueueClient = (items: unknown[]): LLMClient => {
      let idx = 0;
      return {
        async completeJson<T>(
          _messages: ChatMessage[],
          schema: z.ZodType<T, z.ZodTypeDef, unknown>
        ): Promise<T> {
          return schema.parse(items[idx++]);
        },
      };
    };

    // Case A: Nitpicky model returns score=76 but isCorrect=false -> aligned cleanly to pass!
    const nitpickyClient = makeQueueClient([
      {
        canAnswer: true,
        missingKnowledge: null,
        thoughtSteps: [{ step: '按 r1 保持匀速直线运动', usedRuleIds: ['r1'], usedConceptIds: ['c1'], isGuess: false }],
        finalAnswer: '会一直匀速滑下去停不下来。',
        confidence: 0.9,
        emotion: 'confident',
      },
      {
        isCorrect: false,
        score: 76,
        verdict: '结论正确，但未写出“惯性”二字',
        misconceptionSummary: '口语化略缺术语',
        blamedRuleIds: ['r1'],
        blamedConceptIds: ['c1'],
        suggestedTeachingHint: '可顺便补充术语名称',
      },
    ]);
    const passRes = await new ApprenticeEngine(nitpickyClient).takeExam(brain, q);
    expect(passRes.diagnosis.isCorrect).toBe(true);
    expect(passRes.diagnosis.blamedConceptIds).toEqual([]);
    expect(passRes.brain.concepts[0].status).toBe('solid');
    expect(passRes.brain.masteryScore).toBeGreaterThanOrEqual(70);

    // Case B: Partial credit (score=60, isCorrect=false) -> softens concept to 'vague', not red 'flawed'
    const partialClient = makeQueueClient([
      {
        canAnswer: true,
        missingKnowledge: null,
        thoughtSteps: [{ step: '按 r1 不会马上停', usedRuleIds: ['r1'], usedConceptIds: ['c1'], isGuess: false }],
        finalAnswer: '大概会一直滑，但没说清条件。',
        confidence: 0.65,
        emotion: 'unsure',
      },
      {
        isCorrect: false,
        score: 60,
        verdict: '方向对但条件不完整',
        misconceptionSummary: '遗漏了合外力为零前提',
        blamedRuleIds: ['r1'],
        blamedConceptIds: ['c1'],
        suggestedTeachingHint: '补充合外力为零前提',
      },
    ]);
    const partialRes = await new ApprenticeEngine(partialClient).takeExam(brain, q);
    expect(partialRes.diagnosis.isCorrect).toBe(false);
    expect(partialRes.brain.concepts[0].status).toBe('vague');
    expect(partialRes.brain.masteryScore).toBeGreaterThanOrEqual(45);
  });

  it('extracts document outline and computes real-time coverage diff (uncovered -> partial -> flawed -> covered)', async () => {
    const engine = new ApprenticeEngine(new DemoSimulatorClient());
    const doc: ReferenceDocument = {
      id: 'doc_cov_1',
      sessionId: 'sess_cov',
      fileName: '力学课件.pdf',
      fileType: 'pdf',
      pageCount: 10,
      totalChars: 120,
      chunks: chunkDocumentSections('doc_cov_1', [
        { location: '一、牛顿第一定律', text: '合外力为零且无摩擦时物体保持匀速直线运动状态。' },
        { location: '二、摩擦力作用', text: '滑动摩擦力会阻碍相对运动，是日常冰壶停下来的原因。' },
        { location: '三、惯性参考系', text: '牛顿运动定律只在惯性参考系下严格成立。' },
      ]),
      createdAt: Date.now(),
    };

    const outline = await engine.extractDocumentOutline('高中物理', doc);
    expect(outline.length).toBe(3);
    const docWithOutline: ReferenceDocument = { ...doc, outline };

    // 1. Blank brain -> 0% covered, all 3 uncovered
    let brain = createEmptyBrain('高中物理', '小悟', 'cov_brain');
    const cov0 = computeDocumentCoverage([docWithOutline], brain);
    expect(cov0.total).toBe(3);
    expect(cov0.uncovered).toBe(3);
    expect(cov0.coveragePercent).toBe(0);

    // 2. Teach solid concept 1 + flawed concept 2 + leave concept 3 untaught
    const m1 = appendMessage(brain, 'student', '讲了牛顿第一定律和摩擦力', 1000);
    brain = applyExtractionPatch(
      m1.brain,
      {
        upsertConcepts: [
          {
            label: '牛顿第一定律',
            understanding: '合外力为零且无摩擦时保持匀速直线运动',
            confidence: 0.92,
            status: 'solid',
          },
          {
            label: '摩擦力作用',
            understanding: '物体不受力就会自己停下来',
            confidence: 0.3,
            status: 'flawed',
          },
        ],
        upsertRules: [],
        removeRuleIds: [],
        upsertGaps: [],
        resolveGapIds: [],
        extractionNotes: '',
      },
      m1.message.id,
      1001
    );

    const cov1 = computeDocumentCoverage([docWithOutline], brain);
    expect(cov1.covered).toBe(1);
    expect(cov1.flawed).toBe(1);
    expect(cov1.uncovered).toBe(1);
    expect(cov1.coveragePercent).toBeGreaterThan(30);
    expect(cov1.coveragePercent).toBeLessThan(60);
    expect(cov1.items.find((i) => i.status === 'covered')?.matchedNodeId).toBe('c1');
  });

  it('rejects LLM-invented English slug IDs and preserves original Chinese concept labels', () => {
    const empty = createEmptyBrain('高等数学 · 微分方程', '小悟', 'slug_guard');
    const step1 = appendMessage(empty, 'student', '一阶线性微分方程里未知函数和它的导数都是一次的。', 1000);
    const brain1 = applyExtractionPatch(
      step1.brain,
      {
        upsertConcepts: [
          {
            id: 'c_question_order_linearity',
            label: '微分方程的阶与线性性',
            understanding: '最高导数阶数决定阶，未知函数及其导数均为一次则为线性',
            confidence: 0.85,
            status: 'solid',
          },
        ],
        upsertRules: [
          {
            id: 'r_question_order_linearity',
            statement: '未知函数与各阶导数均为一次且无乘积项时为线性微分方程',
            condition: '常微分方程分类',
            relatedConceptLabels: ['微分方程的阶与线性性'],
          },
        ],
        removeRuleIds: [],
        upsertGaps: [
          {
            id: 'g_question_order_linearity',
            question: '系数含自变量 x 的高次项会影响线性性吗？',
            relatedConceptLabels: ['微分方程的阶与线性性'],
          },
        ],
        resolveGapIds: [],
        extractionNotes: '',
      },
      step1.message.id,
      1001
    );

    expect(brain1.concepts[0].id).toBe('c1');
    expect(brain1.rules[0].id).toBe('r1');
    expect(brain1.gaps[0].id).toBe('g1');

    // Updating c1 with an English slug label must preserve original Chinese label
    const step2 = appendMessage(brain1, 'student', '系数里含 x 的平方不影响线性性。', 2000);
    const brain2 = applyExtractionPatch(
      step2.brain,
      {
        upsertConcepts: [
          {
            id: 'c1',
            label: 'c_question_order_linearity',
            understanding: '仅看未知函数 y 及各阶导数是否为一次，与自变量 x 的次数无关',
            confidence: 0.92,
            status: 'solid',
          },
        ],
        upsertRules: [],
        removeRuleIds: [],
        upsertGaps: [],
        resolveGapIds: ['g1'],
        extractionNotes: '',
      },
      step2.message.id,
      2001
    );

    expect(brain2.concepts[0].id).toBe('c1');
    expect(brain2.concepts[0].label).toBe('微分方程的阶与线性性');
  });
});

describe('ge-fēra cross-course knowledge search, SM-2 review, and reader assist', () => {
  it('discovers cross-course STEM links from Attention paper back to Calculus variance scaling', () => {
    const bundles = buildStarterCourseBundles(1_700_000_000_000);
    const pool = {
      courses: bundles.map((b) => b.course),
      documents: bundles.flatMap((b) => b.documents),
      annotations: bundles.flatMap((b) => b.annotations),
      captures: [],
      sessions: [],
    };

    const paperDoc = pool.documents.find((d) => d.id === 'doc_starter_paper')!;
    expect(paperDoc).toBeDefined();

    const connections = findCrossCourseConnections(
      'course_lang_attention',
      paperDoc.id,
      'dot product variance d_k softmax scaling 向量点积 方差缩放',
      pool,
      5
    );

    expect(connections.length).toBeGreaterThan(0);
    expect(connections.some((m) => m.isCrossCourse && m.courseId === 'course_stem_calculus')).toBe(
      true
    );

    const globalHits = searchKnowledgeBase('307 POST 重定向', pool, { topK: 5 });
    expect(globalHits.some((m) => m.courseId === 'course_stem_csnet')).toBe(true);

    // Unrelated query (e.g. merge sort) must NOT match filler bigrams like "顺序/问题/关于"
    const noisePool = {
      ...pool,
      documents: [
        ...pool.documents,
        {
          id: 'doc_linear_order',
          sessionId: '',
          courseId: 'course_stem_calculus',
          fileName: '题目顺序的线性对应.md',
          fileType: 'text' as const,
          pageCount: 1,
          totalChars: 40,
          chunks: [
            {
              id: 'ch_lo_1',
              documentId: 'doc_linear_order',
              index: 0,
              location: '第 1 节',
              text: '关于题目顺序的线性对应关系与常见问题整理。',
            },
          ],
          createdAt: 1_700_000_000_000,
        },
      ],
    };
    const mergeSortHits = searchKnowledgeBase('讲一下关于归并排序的问题', noisePool, {
      topK: 4,
      minScore: 1.05,
    });
    expect(mergeSortHits).toHaveLength(0);
  });

  it('schedules SM-2 spaced repetition intervals accurately across ratings', () => {
    const t0 = 1_700_000_000_000;
    const card = createReviewCard({
      courseId: 'course_stem_calculus',
      sourceType: 'brain_flaw',
      sourceId: 'exam_1',
      frontPrompt: '佩亚诺余项适用边界是什么？',
      backReference: '仅用于局部极限，不能用于具体点定量误差估计',
      dueNow: true,
      now: t0,
    });

    const step1 = scheduleNextReview(card, 4, t0);
    expect(step1.repetitions).toBe(1);
    expect(step1.intervalDays).toBe(1);

    const step2 = scheduleNextReview(step1, 5, t0 + 86_400_000);
    expect(step2.repetitions).toBe(2);
    expect(step2.intervalDays).toBe(3);

    const lapsed = scheduleNextReview(step2, 1, t0 + 4 * 86_400_000);
    expect(lapsed.repetitions).toBe(0);
    expect(lapsed.intervalDays).toBe(1);
  });

  it('runs StudyAssistEngine for L1 hints and bilingual terminology in Demo mode', async () => {
    const assist = new StudyAssistEngine(new DemoSimulatorClient());
    const l1 = await assist.assistSelection({
      courseName: '高等数学',
      documentTitle: '泰勒公式讲义.md',
      location: '第 2 节',
      selectedText: '佩亚诺余项 o(x^n) 只刻画局部趋势',
      mode: 'derivation_check',
      helpLevel: 'L1',
    });
    expect(l1.contentMarkdown).toContain('L1');
    expect(l1.selfCheckQuestion.length).toBeGreaterThan(5);

    const bilingual = await assist.assistSelection({
      courseName: '外文文献精读',
      documentTitle: 'Attention.md',
      location: '3.2.1',
      selectedText: 'Scaled Dot-Product Attention divides by sqrt(d_k) before softmax',
      mode: 'bilingual',
      helpLevel: 'L2',
    });
    expect(bilingual.translation).toBeTruthy();
    expect(bilingual.keyTerms.length).toBeGreaterThan(0);
  });

  it('routes natural language & attachments cleanly across course, reader, apprentice, and direct Q&A', async () => {
    const bundles = buildStarterCourseBundles(1_700_000_000_000);
    const courses = bundles.map((b) => b.course);
    const documents = bundles.flatMap((b) => b.documents);
    const router = new StudyRouterEngine(new DemoSimulatorClient());

    const toApprentice = await router.route({
      userText: '我想给小悟讲一下递归调用栈，帮我排雷',
      attachedFiles: [],
      courses,
      documents,
      sessions: [],
      knowledgeHits: [],
    });
    expect(toApprentice.route).toBe('apprentice');
    expect(toApprentice.autoNavigate).toBe(true);
    expect(toApprentice.targetCourseId).toBe('course_stem_csnet');

    const toReader = await router.route({
      userText: '精读这份讲义',
      attachedFiles: [{ fileName: '高等数学讲义.pdf', fileType: 'pdf', excerpt: '泰勒展开与佩亚诺余项' }],
      courses,
      documents,
      sessions: [],
      knowledgeHits: [],
    });
    expect(toReader.route).toBe('reader');
    expect(toReader.autoNavigate).toBe(true);

    const newCourse = await router.route({
      userText: '新建课程：线性代数',
      attachedFiles: [],
      courses,
      documents,
      sessions: [],
      knowledgeHits: [],
    });
    expect(newCourse.route).toBe('course');
    expect(newCourse.newCourse?.name).toBe('线性代数');

    const qa = await router.route({
      userText: '为什么 Attention 要除以 sqrt(d_k)？',
      attachedFiles: [],
      courses,
      documents,
      sessions: [],
      knowledgeHits: [],
    });
    expect(qa.route).toBe('none');
    expect(qa.reply).toContain('sqrt{d_k}');

    const enCourse = await router.route({
      userText: 'Create course: Linear Algebra',
      language: 'en',
      attachedFiles: [],
      courses,
      documents,
      sessions: [],
      knowledgeHits: [],
    });
    expect(enCourse.route).toBe('course');
    expect(enCourse.newCourse?.name).toBe('Linear Algebra');
    expect(enCourse.actionLabel).toBe('Open Course');
  });

  it('analyzes board photos with verifiable uncertain spans, checks L1/L2 handwriting sketches, and routes visionModel automatically', async () => {
    const captureEngine = new CaptureEngine(new DemoSimulatorClient());

    const zhBoard = await captureEngine.analyzeBoardImage({
      imageDataUrl: 'data:image/png;base64,AAAA',
      fileName: 'board_taylor.png',
      courseName: '高等数学',
      kind: 'board_photo',
      language: 'zh',
    });
    expect(zhBoard.extractedMarkdown).toContain('$$');
    expect(zhBoard.uncertainDetails.length).toBeGreaterThan(0);

    const firstUncertain = zhBoard.uncertainDetails[0];
    const fixed = applyUncertainSpanFix(
      zhBoard.extractedMarkdown,
      zhBoard.uncertainDetails,
      firstUncertain.snippet,
      firstUncertain.suggestion ?? firstUncertain.snippet
    );
    expect(fixed.details.length).toBe(zhBoard.uncertainDetails.length - 1);
    if (firstUncertain.suggestion) {
      expect(fixed.markdown).toContain(firstUncertain.suggestion);
    }

    const enBoard = await captureEngine.analyzeBoardImage({
      imageDataUrl: 'data:image/png;base64,BBBB',
      fileName: 'board_en.png',
      courseName: 'Calculus',
      kind: 'board_photo',
      language: 'en',
    });
    expect(enBoard.title).toContain('Taylor');
    expect(enBoard.uncertainDetails.length).toBeGreaterThan(0);

    const l1Sketch = await captureEngine.checkHandwritingSketch({
      imageDataUrl: 'data:image/png;base64,CCCC',
      courseName: '高等数学',
      helpLevel: 'L1',
      language: 'zh',
    });
    expect(l1Sketch.summary).toContain('L1');
    expect(l1Sketch.spottedIssues.length).toBeGreaterThan(0);

    const l2SketchEn = await captureEngine.checkHandwritingSketch({
      imageDataUrl: 'data:image/png;base64,DDDD',
      courseName: 'Calculus',
      helpLevel: 'L2',
      language: 'en',
    });
    expect(l2SketchEn.summary).toContain('L2');
    expect(l2SketchEn.contentMarkdown).toContain('$$');

    // OpenAICompatibleClient switches to visionModel only when messages include image_url
    const requestedModels: string[] = [];
    const mockFetch: typeof fetch = async (_url, init) => {
      const body = JSON.parse(String(init?.body ?? '{}')) as { model?: string };
      requestedModels.push(String(body.model ?? ''));
      return new Response(
        JSON.stringify({
          choices: [{ message: { content: '{"title":"ok","extractedMarkdown":"$x$","uncertainDetails":[],"selfCheckPrompt":"q"}' } }],
        }),
        { status: 200 }
      );
    };

    const client = new OpenAICompatibleClient({
      baseUrl: 'https://api.example.com/v1',
      apiKey: 'test',
      model: 'deepseek-chat',
      visionModel: 'qwen-vl-max',
      fetchImpl: mockFetch,
    });

    await new CaptureEngine(client).analyzeBoardImage({
      imageDataUrl: 'data:image/png;base64,EEEE',
      courseName: '高等数学',
      kind: 'board_photo',
      language: 'zh',
    });
    expect(requestedModels[0]).toBe('qwen-vl-max');
  });

  it('streams JSON reply field incrementally over SSE while suppressing <think> tags and handling split escapes', async () => {
    // 1. Direct incremental JSON string field extractor edge cases
    expect(extractStreamingJsonStringField('<think>思考中 {"reply":"leak"}', 'reply')).toBeNull();
    expect(
      extractStreamingJsonStringField(
        '<think>ok</think>{"reply": "第一行\\n代码：```py\\ndef f(x):\\n    return x + 1\\n```\\',
        'reply'
      )
    ).toBe('第一行\n代码：```py\ndef f(x):\n    return x + 1\n```');

    // 2. Real ReadableStream SSE chunks through OpenAICompatibleClient + StudyRouterEngine
    const sseChunks = [
      'data: {"choices":[{"delta":{"content":"{\\"reply\\": \\"你"}}]}\n\n',
      'data: {"choices":[{"delta":{"content":"好\\\\n`x^2`"}}]}\n\n',
      'data: {"choices":[{"delta":{"content":"\\", \\"route\\": \\"none\\", \\"autoNavigate\\": false}"}}]}\n\n',
      'data: [DONE]\n\n',
    ];
    let sawStreamTrue = false;
    const mockFetch: typeof fetch = async (_url, init) => {
      const parsedBody = JSON.parse(String(init?.body ?? '{}')) as { stream?: boolean };
      sawStreamTrue = parsedBody.stream === true;
      const encoder = new TextEncoder();
      const stream = new ReadableStream<Uint8Array>({
        start(controller) {
          for (const frame of sseChunks) {
            controller.enqueue(encoder.encode(frame));
          }
          controller.close();
        },
      });
      return new Response(stream, {
        status: 200,
        headers: { 'Content-Type': 'text/event-stream' },
      });
    };

    const client = new OpenAICompatibleClient({
      baseUrl: 'https://api.example.com/v1',
      apiKey: 'sk-test',
      model: 'deepseek-chat',
      fetchImpl: mockFetch,
    });

    const partials: string[] = [];
    const router = new StudyRouterEngine(client);
    const decision = await router.route(
      {
        userText: '测试流式',
        attachedFiles: [],
        courses: [],
        documents: [],
        sessions: [],
        knowledgeHits: [],
      },
      { onReplyStream: (p) => partials.push(p) }
    );

    expect(sawStreamTrue).toBe(true);
    expect(partials.length).toBeGreaterThanOrEqual(2);
    expect(partials[0]).toBe('你');
    expect(partials[partials.length - 1]).toBe('你好\n`x^2`');
    expect(decision.reply).toBe('你好\n`x^2`');
    expect(decision.route).toBe('none');

    // 3. DemoSimulatorClient also emits incremental streaming chunks
    const demoPartials: string[] = [];
    const demoRouter = new StudyRouterEngine(new DemoSimulatorClient());
    const demoRes = await demoRouter.route(
      {
        userText: '为什么 Attention 要除以 sqrt(d_k)？',
        attachedFiles: [],
        courses: [],
        documents: [],
        sessions: [],
        knowledgeHits: [],
      },
      { onReplyStream: (p) => demoPartials.push(p) }
    );
    expect(demoPartials.length).toBeGreaterThan(2);
    expect(demoPartials[demoPartials.length - 1]).toBe(demoRes.reply);
  });

  it('redacts PII on-device before outgoing LLM API calls when privacyRedact is enabled', async () => {
    const raw =
      '我的学号：2023001889，手机号 13812345678，邮箱 alice@nju.edu.cn，身份证 32010220030101123X，请问归并排序时间复杂度？';
    const redacted = redactSensitiveText(raw);
    expect(redacted.count).toBe(4);
    expect(redacted.text).not.toContain('13812345678');
    expect(redacted.text).not.toContain('alice@nju.edu.cn');
    expect(redacted.text).not.toContain('32010220030101123X');
    expect(redacted.text).not.toContain('2023001889');
    expect(redacted.text).toContain('归并排序时间复杂度');

    let outgoingPayload = '';
    const mockFetch: typeof fetch = async (_url, init) => {
      outgoingPayload = String(init?.body ?? '');
      return new Response(
        JSON.stringify({
          choices: [{ message: { content: '{"reply":"O(n log n)","route":"none","autoNavigate":false}' } }],
        }),
        { status: 200 }
      );
    };

    const client = new OpenAICompatibleClient({
      baseUrl: 'https://api.example.com/v1',
      apiKey: 'sk-test',
      model: 'deepseek-chat',
      privacyRedact: true,
      fetchImpl: mockFetch,
    });

    const decision = await new StudyRouterEngine(client).route({
      userText: raw,
      attachedFiles: [],
      courses: [],
      documents: [],
      sessions: [],
      knowledgeHits: [],
    });
    expect(decision.reply).toBe('O(n log n)');
    expect(outgoingPayload).not.toContain('13812345678');
    expect(outgoingPayload).not.toContain('alice@nju.edu.cn');
    expect(outgoingPayload).not.toContain('32010220030101123X');
    expect(outgoingPayload).toContain('[PHONE_1]');
  });

  it('encodes/decodes MQTT packets, verifies E2EE P2P handshake & transfer, and merges workspace conflicts', async () => {
    // 1. MQTT 3.1.1 wire codec + fragmented buffer reassembly
    const pub1 = encodePublishPacket('gf1/abc/s', 'hello');
    const pub2 = encodePublishPacket('gf1/abc/d', 'world-payload');
    const combined = new Uint8Array(pub1.length + pub2.length);
    combined.set(pub1, 0);
    combined.set(pub2, pub1.length);

    const splitAt = pub1.length + 3;
    const firstPass = decodeMqttPackets(combined.subarray(0, splitAt));
    expect(firstPass.packets).toHaveLength(1);
    expect(firstPass.packets[0]).toMatchObject({ type: 'publish', topic: 'gf1/abc/s' });
    expect(firstPass.remaining.length).toBe(3);

    const rest = new Uint8Array(firstPass.remaining.length + (combined.length - splitAt));
    rest.set(firstPass.remaining, 0);
    rest.set(combined.subarray(splitAt), firstPass.remaining.length);
    const secondPass = decodeMqttPackets(rest);
    expect(secondPass.packets).toHaveLength(1);
    expect(
      secondPass.packets[0].type === 'publish' &&
        new TextDecoder().decode(secondPass.packets[0].payload)
    ).toBe('world-payload');
    expect(encodeConnectPacket('gf_test1')[0]).toBe(0x10);
    expect(encodeSubscribePacket(1, 'gf1/x/s')[0]).toBe(0x82);

    // 2. Pairing code normalization + AES-256-GCM room crypto + ECDH forward-secret session key
    expect(normalizePairingCode('482 916')).toBe('482916');
    expect(normalizePairingCode('12345')).toBeNull();
    expect(formatPairingCode('482916')).toBe('482 916');

    const roomA = await deriveRoomCrypto('482916');
    const roomB = await deriveRoomCrypto('482 916');
    const wrongRoom = await deriveRoomCrypto('999999');
    expect(roomA.topicSignal).toBe(roomB.topicSignal);
    expect(roomA.topicSignal).not.toContain('482916');

    const sealed = await encryptJson(roomA.roomKey, { ok: true, msg: 'secret-note' });
    expect(await decryptJson<{ ok: boolean; msg: string }>(roomB.roomKey, sealed)).toEqual({
      ok: true,
      msg: 'secret-note',
    });
    expect(await decryptJson(wrongRoom.roomKey, sealed)).toBeNull();

    const pairA = await generateEcdhKeyPair();
    const pairB = await generateEcdhKeyPair();
    const keyAB = await deriveEcdhSessionKey(pairA.privateKey, pairB.publicJwk);
    const keyBA = await deriveEcdhSessionKey(pairB.privateKey, pairA.publicJwk);
    const ecdhCipher = await encryptJson(keyAB, { note: 'forward-secret' });
    expect(await decryptJson<{ note: string }>(keyBA, ecdhCipher)).toEqual({
      note: 'forward-secret',
    });

    // 3. Out-of-order chunk framing & reassembly
    const bigPayload = 'A'.repeat(25_000) + 'END';
    const frames = splitIntoChunkFrames(bigPayload, 10_000);
    expect(frames.length).toBe(3);
    const reassembler = new FrameReassembler();
    expect(reassembler.push(frames[2])).toBeNull();
    expect(reassembler.push(frames[0])).toBeNull();
    expect(reassembler.push(frames[1])).toBe(bigPayload);

    // 4. End-to-end two-peer P2PCodeSyncClient test over an in-memory mock MQTT broker
    const subs = new Map<string, Set<MockBrokerSocket>>();
    class MockBrokerSocket {
      static readonly CONNECTING = 0;
      static readonly OPEN = 1;
      static readonly CLOSING = 2;
      static readonly CLOSED = 3;
      readyState = MockBrokerSocket.CONNECTING;
      binaryType = 'arraybuffer';
      onopen: (() => void) | null = null;
      onmessage: ((e: { data: ArrayBuffer }) => void) | null = null;
      onclose: (() => void) | null = null;
      onerror: (() => void) | null = null;
      private readonly joinedTopics = new Set<string>();

      constructor(_url: string, _proto?: string) {
        queueMicrotask(() => {
          if (this.readyState !== MockBrokerSocket.CONNECTING) return;
          this.readyState = MockBrokerSocket.OPEN;
          this.onopen?.();
        });
      }

      send(raw: Uint8Array) {
        const bytes = raw instanceof Uint8Array ? raw : new Uint8Array(raw);
        const type = (bytes[0] >> 4) & 0x0f;
        if (type === 1) {
          // CONNECT -> reply CONNACK (accepted)
          this.deliver(new Uint8Array([0x20, 0x02, 0x00, 0x00]));
        } else if (type === 8) {
          // SUBSCRIBE -> parse packetId + topic, reply SUBACK
          const pid = (bytes[2] << 8) | bytes[3];
          const tlen = (bytes[4] << 8) | bytes[5];
          const topic = new TextDecoder().decode(bytes.subarray(6, 6 + tlen));
          let set = subs.get(topic);
          if (!set) {
            set = new Set();
            subs.set(topic, set);
          }
          set.add(this);
          this.joinedTopics.add(topic);
          this.deliver(new Uint8Array([0x90, 0x03, (pid >> 8) & 0xff, pid & 0xff, 0x00]));
        } else if (type === 3) {
          // PUBLISH -> broadcast to all subscribers on topic
          const { packets } = decodeMqttPackets(bytes);
          for (const p of packets) {
            if (p.type !== 'publish') continue;
            const out = encodePublishPacket(p.topic, p.payload);
            for (const client of subs.get(p.topic) ?? []) {
              client.deliver(out);
            }
          }
        }
      }

      deliver(pkt: Uint8Array) {
        const copy = pkt.slice().buffer;
        queueMicrotask(() => {
          if (this.readyState === MockBrokerSocket.OPEN) {
            this.onmessage?.({ data: copy });
          }
        });
      }

      close() {
        if (this.readyState === MockBrokerSocket.CLOSED) return;
        this.readyState = MockBrokerSocket.CLOSED;
        for (const topic of this.joinedTopics) {
          subs.get(topic)?.delete(this);
        }
        this.joinedTopics.clear();
        queueMicrotask(() => this.onclose?.());
      }
    }

    const receivedOnHost: SyncEnvelope[] = [];
    const host = new P2PCodeSyncClient({
      deviceName: 'Windows PC',
      platform: 'windows',
      brokers: ['wss://mock.local/mqtt'],
      WebSocketImpl: MockBrokerSocket as unknown as typeof WebSocket,
      onEnvelope: (env) => receivedOnHost.push(env),
    });
    const joiner = new P2PCodeSyncClient({
      deviceName: 'Android',
      platform: 'android',
      brokers: ['wss://mock.local/mqtt'],
      WebSocketImpl: MockBrokerSocket as unknown as typeof WebSocket,
    });

    const code = await host.startHosting('482916');
    expect(code).toBe('482916');
    expect(host.getSnapshot().status).toBe('waiting');

    const peer = await joiner.joinWithCode('482 916');
    expect(peer.name).toBe('Windows PC');
    expect(joiner.getSnapshot().status).toBe('connected');
    expect(host.getSnapshot().status).toBe('connected');

    // 5. Bidirectional workspace merge + conflict resolution + offline retry queue flush
    const localCap: StudyCapture = {
      id: 'cap_sync_1',
      courseId: 'course_stem_calculus',
      kind: 'board_photo',
      title: '泰勒展开板书',
      rawText: 'e^x = 1 + x + x^2/2 + o(x^2)',
      extractedMarkdown: '本地修订：$e^x = 1 + x + x^2/2 + o(x^2)$',
      uncertainSpans: [],
      verified: true,
      createdAt: 1000,
      updatedAt: 2000,
    };
    const remoteCap: StudyCapture = {
      ...localCap,
      extractedMarkdown: '手机拍板书补充：$R_n(x)$ 拉格朗日余项',
      updatedAt: 2500,
    };

    const conflict = detectCaptureConflict(localCap, remoteCap);
    expect(conflict).not.toBeNull();
    expect(resolveCaptureConflict(localCap, conflict!.remoteCapture, 'keep_local').extractedMarkdown).toBe(
      localCap.extractedMarkdown
    );
    expect(resolveCaptureConflict(localCap, conflict!.remoteCapture, 'use_remote').extractedMarkdown).toBe(
      remoteCap.extractedMarkdown
    );
    const mergedCap = resolveCaptureConflict(localCap, conflict!.remoteCapture, 'merge_both');
    expect(mergedCap.extractedMarkdown).toContain('本地修订');
    expect(mergedCap.extractedMarkdown).toContain('拉格朗日余项');

    const emptySnap: WorkspaceSyncPayload = {
      courses: [],
      documents: [],
      annotations: [],
      connections: [],
      captures: [localCap],
      sessions: [],
      reviewCards: [],
      artifacts: [],
      homeConversations: [],
    };
    const remoteSnap: WorkspaceSyncPayload = {
      courses: [
        {
          id: 'c_new',
          name: '线性代数',
          category: 'stem',
          accentColor: '#0d9488',
          description: '',
          createdAt: 1000,
          updatedAt: 3000,
        },
      ],
      documents: [],
      annotations: [],
      connections: [],
      captures: [remoteCap],
      sessions: [],
      reviewCards: [],
      artifacts: [],
      homeConversations: [
        {
          id: 'conv_remote',
          title: '特征值分解',
          messages: [
            { id: 'm1', role: 'user', content: '什么是相似对角化？', timestamp: 3000 },
          ],
          createdAt: 3000,
          updatedAt: 3000,
        },
      ],
    };

    const mergeRes = mergeWorkspaceSnapshot(emptySnap, remoteSnap);
    expect(mergeRes.courses.some((c) => c.id === 'c_new')).toBe(true);
    expect(mergeRes.homeConversations.some((c) => c.id === 'conv_remote')).toBe(true);
    expect(mergeRes.conflicts).toHaveLength(1);
    expect(mergeRes.addedCount).toBe(2);

    // Send multi-chunk workspace envelope from Joiner -> Host over E2EE channel
    const env: SyncEnvelope = {
      id: 'env_ws_1',
      kind: 'workspace_sync',
      sourceDevice: 'Android',
      createdAt: 4000,
      workspace: {
        ...remoteSnap,
        homeConversations: [
          {
            id: 'conv_big',
            title: '长对话压测',
            messages: [
              { id: 'm_big', role: 'assistant', content: 'X'.repeat(16_000), timestamp: 4000 },
            ],
            createdAt: 4000,
            updatedAt: 4000,
          },
        ],
      },
    };
    const queue = enqueueSyncEnvelope([], env);
    expect(queue).toHaveLength(1);
    const flushed = await flushOfflineQueue(queue, joiner);
    expect(flushed.sentIds).toEqual(['env_ws_1']);
    expect(flushed.remaining).toHaveLength(0);

    // Wait briefly for microtask chunk delivery to Host
    await new Promise((r) => setTimeout(r, 120));
    expect(receivedOnHost).toHaveLength(1);
    expect(receivedOnHost[0].id).toBe('env_ws_1');
    expect(receivedOnHost[0].workspace?.homeConversations[0].messages[0].content.length).toBe(16_000);

    await host.disconnect();
    await new Promise((r) => setTimeout(r, 40));
    expect(joiner.getSnapshot().status).toBe('idle');
  });

  it('builds traceable Studio artifacts (review guide, mistake log, lab report) with numbered citations', () => {
    const bundles = buildStarterCourseBundles(1_700_000_000_000);
    const calc = bundles[0];
    const brain = createEmptyBrain('高等数学', '小悟', 'b_studio');
    const mockSession = {
      id: 's_studio',
      title: '泰勒公式排雷',
      brain,
      examHistory: [
        {
          id: 'ex_1',
          question: {
            prompt: '用佩亚诺余项估算 e^{0.5} 的具体误差上限',
            referenceAnswer: '应使用拉格朗日余项进行定量误差上界估计',
          },
          diagnosis: {
            isCorrect: false,
            score: 40,
            verdict: '余项选错',
            misconceptionSummary: '将佩亚诺余项误用于定量误差估计，应使用拉格朗日余项',
            suggestedTeachingHint: '区分局部极限与定量误差界',
          },
        },
      ],
    };

    const guide = buildTraceableStudioArtifact({
      course: calc.course,
      kind: 'review_guide',
      documents: calc.documents,
      annotations: calc.annotations,
      captures: [],
      sessions: [mockSession],
      language: 'zh',
    });
    expect(guide.citations.length).toBeGreaterThan(0);
    expect(guide.contentMarkdown).toContain('[1]');
    expect(guide.contentMarkdown).toContain('拉格朗日余项');

    const mistakes = buildTraceableStudioArtifact({
      course: calc.course,
      kind: 'mistake_book',
      documents: calc.documents,
      annotations: calc.annotations,
      captures: [],
      sessions: [mockSession],
      language: 'en',
    });
    expect(mistakes.contentMarkdown).toContain('Mistake');
    expect(mistakes.contentMarkdown).toContain('拉格朗日余项');

    const lab = buildTraceableStudioArtifact({
      course: calc.course,
      kind: 'report_draft',
      documents: calc.documents,
      annotations: calc.annotations,
      captures: [],
      sessions: [mockSession],
      language: 'zh',
    });
    expect(lab.contentMarkdown).toContain('实验报告');
    expect(lab.contentMarkdown).toContain('[1]');
  });

  it('supports native provider web search params, DeepSeek Search API, live clock, and RSS parsing', async () => {
    expect(
      detectNativeWebSearchProvider('https://dashscope.aliyuncs.com/compatible-mode/v1')
    ).toBe('dashscope');
    expect(detectNativeWebSearchProvider('https://open.bigmodel.cn/api/paas/v4')).toBe('zhipu');
    expect(detectNativeWebSearchProvider('https://openrouter.ai/api/v1')).toBe('openrouter');
    expect(detectNativeWebSearchProvider('https://api.deepseek.com/v1')).toBe('deepseek');
    expect(detectNativeWebSearchProvider('http://localhost:11434/v1')).toBeNull();

    const dsBody: Record<string, unknown> = { model: 'deepseek-chat' };
    expect(applyNativeWebSearchParams('https://api.deepseek.com/v1', dsBody)).toBe(true);
    expect(Array.isArray(dsBody.tools)).toBe(true);

    const qwenBody: Record<string, unknown> = { model: 'qwen-plus' };
    expect(
      applyNativeWebSearchParams('https://dashscope.aliyuncs.com/compatible-mode/v1', qwenBody)
    ).toBe(true);
    expect(qwenBody.enable_search).toBe(true);

    const zhipuBody: Record<string, unknown> = { model: 'glm-4-flash' };
    expect(applyNativeWebSearchParams('https://open.bigmodel.cn/api/paas/v4', zhipuBody)).toBe(
      true
    );
    expect(Array.isArray(zhipuBody.tools)).toBe(true);

    const orBody: Record<string, unknown> = { model: 'deepseek/deepseek-chat' };
    expect(applyNativeWebSearchParams('https://openrouter.ai/api/v1', orBody)).toBe(true);
    expect(orBody.model).toBe('deepseek/deepseek-chat:online');

    // Verify query normalization, academic gating, and Taiwan regional noise filtering
    expect(
      normalizeSearchQuery('帮我搜一下今年TGA游戏获奖名单？', new Date(2026, 11, 17))
    ).toBe('2026年TGA游戏获奖名单');
    expect(isAcademicSearchQuery('TGA游戏获奖')).toBe(false);
    expect(isAcademicSearchQuery('Transformer 论文综述')).toBe(true);

    const ranked = filterAndRankWebResults(
      [
        {
          title: 'TGA 2026 遊戲大獎揭曉',
          url: 'https://game.ettoday.net/article/12345',
          snippet: 'ETtoday遊戲雲報導 TGA 2026 遊戲獲獎名單',
          score: 2.0,
        },
        {
          title: 'TGA 2026 年度游戏获奖名单汇总',
          url: 'https://www.gcores.com/articles/99999',
          snippet: 'TGA 2026 年度游戏完整获奖名单',
          score: 1.9,
        },
      ],
      'TGA 2026 游戏获奖',
      'zh',
      3
    );
    expect(ranked).toHaveLength(1);
    expect(ranked[0].url).toBe('https://www.gcores.com/articles/99999');

    // Keep Taiwan results when user explicitly asks about Taiwan
    const rankedTaiwan = filterAndRankWebResults(
      [
        {
          title: '台湾故宫博物院开放时间',
          url: 'https://www.npm.gov.tw/info',
          snippet: '台北故宫博物院最新开放时间与门票',
          score: 1.8,
        },
      ],
      '台湾故宫开放时间',
      'zh',
      3
    );
    expect(rankedTaiwan).toHaveLength(1);

    // Verify DeepSeek official standalone Search API reuses DeepSeek API key and filters Taiwan noise
    let dsSearchUrl = '';
    let dsSearchBody = '';
    const dsResults = await performWebSearch({
      query: '今年TGA游戏获奖',
      llmBaseUrl: 'https://api.deepseek.com/v1',
      llmApiKey: 'sk-ds-test',
      fetchImpl: async (input, init) => {
        dsSearchUrl = String(input);
        dsSearchBody = String(init?.body ?? '');
        return new Response(
          JSON.stringify({
            results: [
              {
                title: '台灣遊戲新聞 TGA',
                url: 'https://gnn.gamer.com.tw/detail.php?sn=1',
                summary: 'TGA 遊戲獲獎',
                rerank_score: 2.1,
              },
              {
                title: '2026 TGA 游戏大奖获奖名单',
                url: 'https://news.example.cn/tga-2026',
                summary: '2026年 TGA 年度游戏与全部奖项获奖名单',
                rerank_score: 2.0,
              },
            ],
          }),
          { status: 200 }
        );
      },
    });
    expect(dsSearchUrl).toBe('https://api.deepseek.com/v1/tools/search');
    expect(dsSearchBody).toContain('ori_question');
    expect(dsResults).toHaveLength(1);
    expect(dsResults[0].url).toBe('https://news.example.cn/tga-2026');

    // Verify OpenAICompatibleClient passes enable_search on DashScope, injects real-time clock & webResults
    let capturedBody = '';
    const mockDashFetch: typeof fetch = async (_input, init) => {
      capturedBody = String(init?.body ?? '');
      return new Response(
        JSON.stringify({
          choices: [{ message: { content: '{"reply":"最新进展已查到","route":"none","autoNavigate":false}' } }],
        }),
        { status: 200 }
      );
    };

    const client = new OpenAICompatibleClient({
      baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
      apiKey: 'sk-qwen',
      model: 'qwen-plus',
      fetchImpl: mockDashFetch,
    });
    const decision = await new StudyRouterEngine(client).route({
      userText: '2026年最新进展',
      currentDateTime: '2026/12/16 星期三 14:50',
      attachedFiles: [],
      courses: [],
      documents: [],
      sessions: [],
      knowledgeHits: [],
      webSearch: true,
      webResults: [
        {
          title: '2026 进展报告',
          url: 'https://example.org/2026',
          snippet: '最新研究摘要内容',
        },
      ],
    });
    expect(decision.reply).toBe('最新进展已查到');
    expect(decision.relevantWebIndices).toEqual([]);
    expect(capturedBody).toContain('"enable_search":true');
    expect(capturedBody).toContain('2026/12/16 星期三 14:50');
    expect(capturedBody).toContain('2026 进展报告');

    // Verify relevantWebIndices accepts both numbers and "W1" labels cleanly
    const mockWithWebIdx: typeof fetch = async () =>
      new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content:
                  '{"reply":"已查到","route":"none","autoNavigate":false,"relevantWebIndices":["W1", 2]}',
              },
            },
          ],
        }),
        { status: 200 }
      );
    const webIdxDecision = await new StudyRouterEngine(
      new OpenAICompatibleClient({
        baseUrl: 'https://api.deepseek.com/v1',
        apiKey: 'sk-test',
        model: 'deepseek-chat',
        fetchImpl: mockWithWebIdx,
      })
    ).route({
      userText: 'TGA',
      attachedFiles: [],
      courses: [],
      documents: [],
      sessions: [],
      knowledgeHits: [],
    });
    expect(webIdxDecision.relevantWebIndices).toEqual([1, 2]);

    // Verify performWebSearch NEVER hangs on a stalled mobile/network socket
    const neverResolvingFetch: typeof fetch = () => new Promise<Response>(() => {});
    const t0 = Date.now();
    const timedOutResults = await performWebSearch({
      query: 'TGA 2026',
      llmBaseUrl: 'https://api.deepseek.com/v1',
      llmApiKey: 'sk-test',
      preferNativeHttp: true,
      requestTimeoutMs: 60,
      timeoutMs: 120,
      fetchImpl: neverResolvingFetch,
    });
    expect(timedOutResults).toEqual([]);
    expect(Date.now() - t0).toBeLessThan(800);

    // Verify Google News RSS parsing (<source url>, <pubDate>) & Taiwan publisher filtering
    const rssXml = `<rss><channel>
      <item>
        <title>TGA 2026 汇总：GTA 6 拿下年度游戏 - 爱范儿</title>
        <link>https://news.google.com/rss/articles/abc</link>
        <pubDate>Fri, 11 Dec 2026 05:17:44 GMT</pubDate>
        <description>&lt;a href="https://news.google.com/rss/articles/abc"&gt;TGA 2026 汇总&lt;/a&gt;</description>
        <source url="https://www.ifanr.com">爱范儿</source>
      </item>
      <item>
        <title>TGA 2026 遊戲大獎 - ETtoday</title>
        <link>https://news.google.com/rss/articles/tw1</link>
        <pubDate>Fri, 11 Dec 2026 05:00:00 GMT</pubDate>
        <description>ETtoday遊戲雲</description>
        <source url="https://game.ettoday.net">ETtoday</source>
      </item>
    </channel></rss>`;
    const parsedRss = parseBingRssItems(rssXml, 5);
    expect(parsedRss).toHaveLength(2);
    expect(parsedRss[0].snippet).toContain('2026-12-11');
    expect(parsedRss[0].snippet).toContain('爱范儿');
    expect(parsedRss[0].sourceUrl).toBe('https://www.ifanr.com');

    const filteredRss = filterAndRankWebResults(parsedRss, 'TGA 2026 游戏获奖', 'zh', 5);
    expect(filteredRss).toHaveLength(1);
    expect(filteredRss[0].sourceUrl).toBe('https://www.ifanr.com');
  });

  it('aborts OpenAICompatibleClient (non-stream & SSE), DemoSimulatorClient, and performWebSearch cleanly with zero retries', async () => {
    // 1. Non-stream abort stops immediately with zero retries
    let nonStreamCalls = 0;
    const nonStreamController = new AbortController();
    const nonStreamClient = new OpenAICompatibleClient({
      baseUrl: 'https://example.com/v1',
      apiKey: 'sk-test',
      model: 'mock',
      fetchImpl: async (_url, init) => {
        nonStreamCalls += 1;
        return await new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener(
            'abort',
            () => reject(new DOMException('Aborted', 'AbortError')),
            { once: true }
          );
          setTimeout(() => nonStreamController.abort(), 15);
        });
      },
    });
    let nonStreamErr: unknown;
    try {
      await nonStreamClient.completeJson(
        [{ role: 'user', content: 'hi' }],
        HomeRouteDecisionSchema,
        { maxRetries: 2, signal: nonStreamController.signal }
      );
    } catch (err) {
      nonStreamErr = err;
    }
    expect(isAbortError(nonStreamErr, nonStreamController.signal)).toBe(true);
    expect(nonStreamCalls).toBe(1);

    // 2. SSE stream abort cancels reader immediately with zero retries
    let streamCalls = 0;
    const streamController = new AbortController();
    const encoder = new TextEncoder();
    const streamClient = new OpenAICompatibleClient({
      baseUrl: 'https://example.com/v1',
      apiKey: 'sk-test',
      model: 'mock',
      fetchImpl: async () => {
        streamCalls += 1;
        const stream = new ReadableStream<Uint8Array>({
          start(ctrl) {
            ctrl.enqueue(
              encoder.encode(
                'data: {"choices":[{"delta":{"content":"{\\"reply\\":\\"hel"}}]}\n\n'
              )
            );
            setTimeout(() => streamController.abort(), 20);
          },
        });
        return new Response(stream, {
          status: 200,
          headers: { 'Content-Type': 'text/event-stream' },
        });
      },
    });
    const streamedChunks: string[] = [];
    let streamErr: unknown;
    try {
      await streamClient.completeJson(
        [{ role: 'user', content: 'hi' }],
        HomeRouteDecisionSchema,
        {
          maxRetries: 2,
          streamField: 'reply',
          onStreamText: (t) => streamedChunks.push(t),
          signal: streamController.signal,
        }
      );
    } catch (err) {
      streamErr = err;
    }
    expect(isAbortError(streamErr, streamController.signal)).toBe(true);
    expect(streamCalls).toBe(1);
    expect(streamedChunks.length).toBeGreaterThanOrEqual(1);

    // 3. DemoSimulatorClient abort stops cleanly
    const demoController = new AbortController();
    const demoClient = new DemoSimulatorClient();
    setTimeout(() => demoController.abort(), 20);
    let demoErr: unknown;
    try {
      await demoClient.completeJson(
        [
          { role: 'system', content: '你是 ge-fēra 的中枢学习助手与智能路由器。' },
          { role: 'user', content: '用户消息：\n"""\n你好\n"""' },
        ],
        HomeRouteDecisionSchema,
        {
          streamField: 'reply',
          onStreamText: () => {},
          signal: demoController.signal,
        }
      );
    } catch (err) {
      demoErr = err;
    }
    expect(isAbortError(demoErr, demoController.signal)).toBe(true);

    // 4. performWebSearch skips fetch when already aborted
    let searchCalls = 0;
    const preAborted = new AbortController();
    preAborted.abort();
    const abortedResults = await performWebSearch({
      query: 'test query',
      signal: preAborted.signal,
      fetchImpl: async () => {
        searchCalls += 1;
        return new Response('[]', { status: 200 });
      },
    });
    expect(abortedResults).toEqual([]);
    expect(searchCalls).toBe(0);
  });

  it('computes Brain Diff pills, supports direct concept/rule edits & deletes, and sends multimodal teaching images', async () => {
    const base = createEmptyBrain('牛顿定律', '小悟', 'diff_brain');
    const afterAdd = applyExtractionPatch(
      base,
      {
        upsertConcepts: [
          {
            label: '惯性',
            understanding: '不受力保持原状态',
            confidence: 0.7,
            status: 'vague',
          },
        ],
        upsertRules: [
          {
            statement: '合外力为零时加速度为零',
            condition: '惯性参考系',
            relatedConceptLabels: ['惯性'],
          },
        ],
        removeRuleIds: [],
        upsertGaps: [{ question: '非惯性系怎么办？', relatedConceptLabels: ['惯性'] }],
        resolveGapIds: [],
        extractionNotes: '',
      },
      'm1',
      2000
    );

    const diff = computeBrainDiff(base, afterAdd);
    expect(diff.addedConceptIds).toEqual(['c1']);
    expect(diff.addedRuleIds).toEqual(['r1']);
    expect(diff.addedGapCount).toBe(1);

    // Direct concept edit recalculates mastery and confidence
    const editedConcept = updateConceptInBrain(afterAdd, 'c1', {
      label: '惯性定律',
      understanding: '不受外力时保持静止或匀速直线运动',
      status: 'solid',
    });
    expect(editedConcept.concepts[0].label).toBe('惯性定律');
    expect(editedConcept.concepts[0].status).toBe('solid');
    expect(editedConcept.concepts[0].confidence).toBeGreaterThanOrEqual(0.85);
    expect(editedConcept.version).toBe(afterAdd.version + 1);

    // Direct rule edit & delete
    const editedRule = updateRuleInBrain(editedConcept, 'r1', {
      statement: '合外力为零时速度保持恒定',
      condition: '',
    });
    expect(editedRule.rules[0].statement).toBe('合外力为零时速度保持恒定');
    expect(editedRule.rules[0].condition).toBe('未说明适用边界');

    const deletedRule = deleteRuleFromBrain(editedRule, 'r1');
    expect(deletedRule.rules).toHaveLength(0);

    // Deleting a concept cleans dangling relatedConceptIds on rules and gaps
    const deletedConcept = deleteConceptFromBrain(editedConcept, 'c1');
    expect(deletedConcept.concepts).toHaveLength(0);
    expect(deletedConcept.rules[0].relatedConceptIds).toEqual([]);
    expect(deletedConcept.gaps[0].relatedConceptIds).toEqual([]);

    // Multimodal teaching passes image_url parts to BOTH Extractor and Apprentice calls & records brainDiff
    const capturedMessages: ChatMessage[][] = [];
    const mockMultimodalClient: LLMClient = {
      async completeJson<T>(messages: ChatMessage[], schema: z.ZodType<T, z.ZodTypeDef, unknown>) {
        capturedMessages.push(messages);
        if (capturedMessages.length === 1) {
          return schema.parse({
            upsertConcepts: [
              {
                label: '受力分析',
                understanding: '按图示分解重力与支持力',
                confidence: 0.85,
                status: 'solid',
              },
            ],
            upsertRules: [
              {
                statement: '斜面上重力沿斜面分量为 mgsinθ',
                condition: '斜面倾角为 θ',
                relatedConceptLabels: ['受力分析'],
              },
            ],
            removeRuleIds: [],
            upsertGaps: [],
            resolveGapIds: [],
            extractionNotes: '',
          });
        }
        return schema.parse({
          reply: '看懂图中分解啦，斜面上重力分量确实是 mgsinθ！',
          emotion: 'aha',
          focusedGapId: null,
          readyForExam: false,
        });
      },
    };

    const engine = new ApprenticeEngine(mockMultimodalClient);
    const turn = await engine.teach(createEmptyBrain('力学', '小悟', 'mm_brain'), '', {
      images: [{ fileName: 'slope.png', dataUrl: 'data:image/png;base64,iVBORw0KGgo=' }],
    });

    expect(turn.studentMessage.images).toHaveLength(1);
    expect(turn.apprenticeMessage.brainDiff?.addedConceptIds).toEqual(['c1']);
    expect(turn.apprenticeMessage.brainDiff?.addedRuleIds).toEqual(['r1']);
    expect(capturedMessages).toHaveLength(2);
    for (const callMsgs of capturedMessages) {
      const userContent = callMsgs[1]?.content;
      expect(Array.isArray(userContent)).toBe(true);
      if (Array.isArray(userContent)) {
        expect(userContent.some((p) => p.type === 'image_url')).toBe(true);
      }
    }
  });

  it('parses .pptx slide archives in numeric order and preserves speaker notes', () => {
    const slide1 =
      '<p:sld><p:cSld><p:spTree><p:sp><p:txBody>' +
      '<a:p><a:r><a:t>Merge Sort Overview</a:t></a:r></a:p>' +
      '<a:p><a:r><a:t>Time: O(n log n)</a:t></a:r></a:p>' +
      '</p:txBody></p:sp></p:spTree></p:cSld></p:sld>';
    const slide2 =
      '<p:sld><p:cSld><p:spTree><p:sp><p:txBody>' +
      '<a:p><a:r><a:t>Divide &amp; Conquer</a:t></a:r></a:p>' +
      '</p:txBody></p:sp></p:spTree></p:cSld></p:sld>';
    const notes1 =
      '<p:notes><p:cSld><p:spTree><p:sp><p:txBody>' +
      '<a:p><a:r><a:t>1</a:t></a:r></a:p>' +
      '<a:p><a:r><a:t>Remember stability condition.</a:t></a:r></a:p>' +
      '</p:txBody></p:sp></p:spTree></p:cSld></p:notes>';

    const zipped = zipSync({
      'ppt/slides/slide2.xml': strToU8(slide2),
      'ppt/slides/slide1.xml': strToU8(slide1),
      'ppt/notesSlides/notesSlide1.xml': strToU8(notes1),
    });

    const draft = parsePptxArrayBuffer(zipped, 'algo-week2.pptx');
    expect(draft.fileType).toBe('pptx');
    expect(draft.pageCount).toBe(2);
    expect(draft.pageTexts?.[0].page).toBe(1);
    expect(draft.pageTexts?.[0].text).toContain('Merge Sort Overview');
    expect(draft.pageTexts?.[0].text).toContain('Remember stability condition.');
    expect(draft.pageTexts?.[0].text).not.toMatch(/\n1\n/);
    expect(draft.pageTexts?.[1].page).toBe(2);
    expect(draft.pageTexts?.[1].text).toContain('Divide & Conquer');
  });

  it('merges course sessions into a composite brain and attributes weak sessions accurately', () => {
    const course = {
      id: 'c_ds',
      name: '数据结构',
      category: 'stem' as const,
      accentColor: '#b45309',
      description: '',
      createdAt: 1,
      updatedAt: 1,
    };

    const brainA = applyExtractionPatch(
      createEmptyBrain('排序', '小悟', 's1'),
      {
        upsertConcepts: [
          { label: '归并排序', understanding: '分治合并有序子数组', confidence: 0.9, status: 'solid' },
        ],
        upsertRules: [
          { statement: '归并排序是稳定排序', condition: '合并时相等取左元素', relatedConceptLabels: ['归并排序'] },
        ],
        removeRuleIds: [],
        upsertGaps: [],
        resolveGapIds: [],
        extractionNotes: '',
      },
      'm_sort_1'
    );

    const brainB = applyExtractionPatch(
      createEmptyBrain('图论', '小悟', 's2'),
      {
        upsertConcepts: [
          { label: 'Dijkstra', understanding: '贪心求单源最短路', confidence: 0.4, status: 'flawed' },
        ],
        upsertRules: [
          { statement: 'Dijkstra 可处理负权边', condition: '任意有向图', relatedConceptLabels: ['Dijkstra'] },
        ],
        removeRuleIds: [],
        upsertGaps: [{ question: '负权边为何破坏贪心性质？', relatedConceptLabels: ['Dijkstra'] }],
        resolveGapIds: [],
        extractionNotes: '',
      },
      'm_graph_1'
    );

    const composite = buildCourseCompositeBrain(course, [
      { id: 'sess_sort', title: '排序专题', brain: brainA },
      { id: 'sess_graph', title: '最短路专题', brain: brainB },
    ]);

    expect(composite.includedSessions).toHaveLength(2);
    expect(composite.brain.concepts).toHaveLength(2);
    expect(composite.brain.rules).toHaveLength(2);
    expect(composite.brain.gaps).toHaveLength(1);

    const flawedRuleId = composite.brain.rules.find((r) => r.statement.includes('负权边'))!.id;
    const weak = resolveWeakSessionsFromDiagnosis([], [flawedRuleId], composite);
    expect(weak).toEqual([{ sessionId: 'sess_graph', sessionTitle: '最短路专题' }]);
  });

  it('polishes studio artifacts via LLM while preserving traceable citations', async () => {
    const course = {
      id: 'c_os',
      name: '操作系统',
      category: 'stem' as const,
      accentColor: '#0f766e',
      description: '',
      createdAt: 1,
      updatedAt: 1,
    };
    const draft = buildTraceableStudioArtifact({
      course,
      kind: 'review_guide',
      documents: [],
      annotations: [
        {
          id: 'ann_1',
          courseId: course.id,
          documentId: 'doc_1',
          documentName: 'os.pdf',
          location: '第 3 页',
          quote: '死锁四个必要条件',
          note: '互斥、占有且等待、不可抢占、循环等待',
          kind: 'term' as const,
          isTerm: true,
          createdAt: 1,
          updatedAt: 1,
        },
      ],
      captures: [],
      sessions: [],
      language: 'zh',
    });

    const polished = await polishStudioArtifactWithLLM(new DemoSimulatorClient(), {
      artifact: draft,
      courseName: course.name,
      language: 'zh',
    });
    expect(polished.id.startsWith('art_pol_')).toBe(true);
    expect(polished.contentMarkdown).toContain('核心速览');
    expect(polished.contentMarkdown).toContain('`[1]`');
    expect(polished.contentMarkdown).toContain('死锁四个必要条件');
  });

  it('encodes MQTT 3.1.1 username/password flags and strips credentials from WebSocket URL', () => {
    const pkt = encodeConnectPacket('gf_test', 30, 'public', 'secret');
    // Fixed header: 0x10, remaining length, then "MQTT"(6), level(1), flags(1)
    expect(pkt[0]).toBe(0x10);
    expect(pkt[9]).toBe(0xc2); // Clean Session (0x02) | Username (0x80) | Password (0x40)
    const decoded = new TextDecoder().decode(pkt);
    expect(decoded).toContain('gf_test');
    expect(decoded).toContain('public');
    expect(decoded).toContain('secret');

    const client = new MqttWsClient({ url: 'wss://public:public@public.cloud.shiftr.io' });
    expect(client.url).toBe('wss://public.cloud.shiftr.io/');
    expect(client.username).toBe('public');
    expect(client.password).toBe('public');
  });

  it('exports review cards to Anki CSV with UTF-8 BOM, RFC-4180 escaping, <br> newlines, and course tags', () => {
    const courses = [{ id: 'c_ds', name: '数据结构 101' }];
    const card = createReviewCard({
      courseId: 'c_ds',
      sourceType: 'annotation',
      sourceId: 's_1',
      frontPrompt: '什么是"红黑树", 特征是什么?\n请列出',
      backReference: '1. 节点非红即黑\n2. 根为黑',
      now: 1000,
    });
    const csv = exportReviewCardsToAnkiCsv([card], courses);
    expect(csv.startsWith('\uFEFFFront,Back,Tags\r\n')).toBe(true);
    expect(csv).toContain('"什么是""红黑树"", 特征是什么?<br>请列出"');
    expect(csv).toContain('1. 节点非红即黑<br>2. 根为黑');
    expect(csv).toContain('ge-fera');
    expect(csv).toContain('数据结构_101');
  });

  it('injects explicit @contexts and answerStyle into home router prompts and exports conversation markdown', () => {
    const msgs = buildHomeRouterMessages({
      userText: '用简单话解释归并排序',
      courses: [],
      documents: [],
      sessions: [],
      knowledgeHits: [],
      attachedFiles: [],
      recentMessages: [],
      explicitContexts: [
        {
          kind: 'document',
          id: 'doc_algo',
          label: '算法导论.pdf',
          excerpts: ['第 2 章：分治法将问题划分为子问题并归并。'],
        },
      ],
      answerStyle: 'feynman',
    });
    const combined = msgs.map((m) => m.content).join('\n');
    expect(combined).toContain('费曼');
    expect(combined).toContain('算法导论.pdf');
    expect(combined).toContain('分治法将问题划分为子问题并归并');

    const md = exportConversationToMarkdown(
      {
        title: '归并排序问答',
        createdAt: 1700000000000,
        updatedAt: 1700000000000,
        messages: [
          {
            id: 'u1',
            role: 'user',
            content: '归并排序稳定吗？',
            attachments: [{ fileName: 'sort.pdf', fileType: 'pdf' }],
            timestamp: 1700000000000,
          },
          {
            id: 'a1',
            role: 'assistant',
            content: '稳定，时间复杂度 O(n log n)。',
            webSources: [{ title: 'Wikipedia', url: 'https://en.wikipedia.org/wiki/Merge_sort' }],
            timestamp: 1700000001000,
          },
        ],
      },
      'zh'
    );
    expect(md).toContain('# 归并排序问答');
    expect(md).toContain('## 我');
    expect(md).toContain('sort.pdf');
    expect(md).toContain('## ge-fēra');
    expect(md).toContain('[Wikipedia](https://en.wikipedia.org/wiki/Merge_sort)');
  });

  it('computes 84-day study heatmap, streak, course mastery, and exam breakthroughs', () => {
    const DAY = 86_400_000;
    const now = new Date(2027, 0, 2, 12, 0, 0).getTime();
    const brain = createEmptyBrain('操作系统', '小悟', 'b_os');
    brain.concepts.push({
      id: 'c1',
      label: '死锁',
      understanding: '四个必要条件',
      confidence: 0.9,
      status: 'solid',
      origin: 'taught',
      sourceMessageIds: [],
      updatedAt: now,
    });
    brain.rules.push({
      id: 'r1',
      statement: '破除任一条件即可预防死锁',
      condition: '系统设计时',
      relatedConceptIds: ['c1'],
      origin: 'taught',
      sourceMessageIds: [],
      updatedAt: now,
    });

    const summary = computeStudyAnalytics(
      {
        courses: [
          {
            id: 'c_os',
            name: '操作系统',
            category: 'stem',
            accentColor: '#0f766e',
            description: '',
            createdAt: now - 5 * DAY,
            updatedAt: now,
          },
        ],
        documents: [],
        annotations: [],
        captures: [],
        sessions: [
          {
            id: 's_os',
            courseId: 'c_os',
            title: '死锁专题',
            brain: { ...brain, masteryScore: 85 } as typeof brain & { masteryScore?: number },
            examHistory: [
              {
                id: 'ex1',
                question: { id: 'q1', prompt: '如何预防死锁？' },
                diagnosis: { isCorrect: false, score: 40, misconceptionSummary: '漏掉循环等待' },
                timestamp: now - DAY,
              },
              {
                id: 'ex2',
                question: { id: 'q1', prompt: '如何预防死锁？' },
                diagnosis: { isCorrect: true, score: 92, misconceptionSummary: null },
                timestamp: now,
              },
            ],
            createdAt: now - DAY,
            updatedAt: now,
          },
        ],
        reviewCards: [
          {
            ...createReviewCard({
              courseId: 'c_os',
              sourceType: 'annotation',
              sourceId: 'm1',
              frontPrompt: 'F',
              backReference: 'B',
              now: now - DAY,
            }),
            repetitions: 2,
            intervalDays: 3,
            updatedAt: now,
          },
        ],
        conversations: [
          { id: 'h1', messages: [{ role: 'user', timestamp: now }] },
        ],
      },
      now
    );

    expect(summary.heatmapDays).toHaveLength(84);
    expect(summary.currentStreakDays).toBe(2);
    expect(summary.solidConcepts).toBe(1);
    expect(summary.fixedMisconceptionsCount).toBe(1);
    expect(summary.courseMastery).toHaveLength(1);
    expect(summary.recentBreakthroughs).toHaveLength(1);
    expect(summary.recentBreakthroughs[0].prevScore).toBe(40);
    expect(summary.recentBreakthroughs[0].nextScore).toBe(92);
  });

  it('round-trips Anki CSV and parses Anki TSV exports cleanly', () => {
    const courses = [{ id: 'c_math', name: '高等数学 A' }];
    const card = createReviewCard({
      courseId: 'c_math',
      sourceType: 'annotation',
      sourceId: 'a1',
      frontPrompt: '什么是"泰勒展开", 何时收敛?\n写出余项',
      backReference: '在收敛域内\n包含皮亚诺余项',
      now: 1000,
    });
    const csv = exportReviewCardsToAnkiCsv([card], courses);
    const parsed = parseReviewCardsFromCsv(csv);
    expect(parsed).toHaveLength(1);
    expect(parsed[0].frontPrompt).toBe('什么是"泰勒展开", 何时收敛?\n写出余项');
    expect(parsed[0].backReference).toBe('在收敛域内\n包含皮亚诺余项');
    expect(parsed[0].courseHint).toBe('高等数学 A');

    const tsv = '#separator:tab\n#html:true\nFront\tBack\tTags\nLimit\tL = 1\tge-fera Calculus_II\n';
    const parsedTsv = parseReviewCardsFromCsv(tsv);
    expect(parsedTsv).toHaveLength(1);
    expect(parsedTsv[0]).toEqual({
      frontPrompt: 'Limit',
      backReference: 'L = 1',
      courseHint: 'Calculus II',
    });
  });

  it('sanitizes markdown link schemes strictly', async () => {
    const { sanitizeMarkdownHref } = await import('../src/components/RichText/RichStudyText.js');
    expect(sanitizeMarkdownHref('https://example.com/docs')).toBe('https://example.com/docs');
    expect(sanitizeMarkdownHref('http://localhost:8080')).toBe('http://localhost:8080');
    expect(sanitizeMarkdownHref('mailto:test@example.com')).toBe('mailto:test@example.com');
    expect(sanitizeMarkdownHref('javascript:alert(1)')).toBeNull();
    expect(sanitizeMarkdownHref('data:text/html,<script>alert(1)</script>')).toBeNull();
    expect(sanitizeMarkdownHref('   ')).toBeNull();
  }, 15000);

  it('builds isolated multimodal image chat messages without forcing unrelated courses', () => {
    const msgs = buildHomeImageChatMessages({
      userText: '帮我讲解这张 RISC-V 流水线示意图',
      images: [{ fileName: 'riscv.png', dataUrl: 'data:image/png;base64,AAAA' }],
      language: 'zh',
      answerStyle: 'feynman',
    });
    expect(msgs[0].role).toBe('system');
    expect(String(msgs[0].content)).toContain('严禁强行关联');
    expect(String(msgs[0].content)).toContain('费曼通俗');
    expect(Array.isArray(msgs[1].content)).toBe(true);
    const parts = msgs[1].content as Array<{ type: string; text?: string; image_url?: { url: string } }>;
    expect(parts.some((p) => p.type === 'image_url' && p.image_url?.url === 'data:image/png;base64,AAAA')).toBe(true);
    expect(parts[0].text).not.toContain('游戏数值设计');

    const capMsgs = buildBoardCaptureMessages({
      imageDataUrl: 'data:image/png;base64,BBBB',
      kind: 'board_photo',
      language: 'zh',
    });
    const capUserText = (capMsgs[1].content as Array<{ type: string; text?: string }>)[0].text ?? '';
    expect(capUserText).not.toContain('课程：');
  });

  it('streams plain text via completeText, routes visionModel, strips <think>, and fails fast on text-only 400', async () => {
    const capturedBodies: Array<Record<string, unknown>> = [];
    const mockStreamFetch: typeof fetch = async (_input, init) => {
      capturedBodies.push(JSON.parse(String(init?.body ?? '{}')));
      const sse = [
        'data: {"choices":[{"delta":{"content":"<think>thinking</think>RISC-V "}}]}\n\n',
        'data: {"choices":[{"delta":{"content":"五级流水线"}}]}\n\n',
        'data: [DONE]\n\n',
      ].join('');
      return new Response(sse, {
        status: 200,
        headers: { 'Content-Type': 'text/event-stream' },
      });
    };
    const client = new OpenAICompatibleClient({
      baseUrl: 'https://api.example.com/v1',
      apiKey: 'sk-test',
      model: 'text-only',
      visionModel: 'qwen-vl-max',
      fetchImpl: mockStreamFetch,
    });
    const partials: string[] = [];
    const finalText = await client.completeText(
      buildHomeImageChatMessages({
        userText: '讲解图面',
        images: [{ fileName: 'rv.png', dataUrl: 'data:image/png;base64,CCCC' }],
      }),
      { onStreamText: (p) => partials.push(p) }
    );
    expect(capturedBodies[0].model).toBe('qwen-vl-max');
    expect(capturedBodies[0].response_format).toBeUndefined();
    expect(capturedBodies[0].stream).toBe(true);
    expect(partials.some((p) => p.includes('RISC-V'))).toBe(true);
    expect(finalText).toBe('RISC-V 五级流水线');

    let calls = 0;
    const mockBadVisionFetch: typeof fetch = async () => {
      calls += 1;
      return new Response('{"error":{"message":"image_url is not supported by this model"}}', {
        status: 400,
      });
    };
    const textOnlyClient = new OpenAICompatibleClient({
      baseUrl: 'https://api.example.com/v1',
      apiKey: 'sk-test',
      model: 'deepseek-chat',
      fetchImpl: mockBadVisionFetch,
    });
    await expect(
      textOnlyClient.completeText(
        buildHomeImageChatMessages({
          userText: '讲解',
          images: [{ fileName: 'rv.png', dataUrl: 'data:image/png;base64,DDDD' }],
        })
      )
    ).rejects.toThrow(/不支持识图/);
    expect(calls).toBe(1);
  });

  it('strips partial trailing course suggestions during streaming and parses complete marker cleanly', () => {
    expect(stripTrailingCourseSuggestion('RISC-V 五级流水线说明\n<!--GF_SUGGEST_')).toBe('RISC-V 五级流水线说明');
    expect(
      stripTrailingCourseSuggestion(
        '正文讲解\n<!--GF_SUGGEST_COURSE:{"name":"计算机组成","category":"stem"}'
      )
    ).toBe('正文讲解');
    expect(stripTrailingCourseSuggestion('普通 <!-- 备注 --> 保留')).toBe('普通 <!-- 备注 --> 保留');

    const parsed = parseTrailingCourseSuggestion(
      '讲解完毕。\n<!--GF_SUGGEST_COURSE:{"name":"计算机组成 · RISC-V","category":"stem"}-->'
    );
    expect(parsed.cleanText).toBe('讲解完毕。');
    expect(parsed.suggestedCourse).toEqual({
      name: '计算机组成 · RISC-V',
      category: 'stem',
      description: undefined,
    });

    expect(parseTrailingCourseSuggestion('没有建议标记').suggestedCourse).toBeNull();
    expect(
      parseTrailingCourseSuggestion('坏数据\n<!--GF_SUGGEST_COURSE:{bad json}-->').suggestedCourse
    ).toBeNull();
  });

  it('streams extractedMarkdown incrementally in CaptureEngine.analyzeBoardImage', async () => {
    const partials: string[] = [];
    const engine = new CaptureEngine(new DemoSimulatorClient());
    const result = await engine.analyzeBoardImage(
      {
        imageDataUrl: 'data:image/png;base64,FFFF',
        kind: 'board_photo',
        language: 'zh',
      },
      { onStreamMarkdown: (p) => partials.push(p) }
    );
    expect(partials.length).toBeGreaterThan(1);
    expect(partials[partials.length - 1]).toBe(result.extractedMarkdown);
  });
});
