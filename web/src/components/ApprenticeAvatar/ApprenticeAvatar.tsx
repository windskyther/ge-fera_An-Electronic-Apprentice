import { useState } from 'react';
import { X } from 'lucide-react';
import type { ApprenticeBrain, ApprenticeEmotion } from '@core/index.js';
import { useI18n } from '../../i18n/index.js';

export type KnowledgeStage = 'blank' | 'sprout' | 'glitched' | 'structured' | 'mastered';

export interface StageDescriptor {
  stage: KnowledgeStage;
  title: string;
  hint: string;
}

export const KNOWLEDGE_STAGES: StageDescriptor[] = [
  { stage: 'blank', title: '白纸雏形', hint: '大脑为空，尚未录入知识' },
  { stage: 'sprout', title: '初学萌芽', hint: '刚记下概念，边界尚模糊' },
  { stage: 'glitched', title: '误区短路', hint: '考场发现漏洞，等待纠偏' },
  { stage: 'structured', title: '逻辑成型', hint: '结构趋稳，规则开始串联' },
  { stage: 'mastered', title: '融会贯通', hint: '核心扎实，高分通过闭卷检验' },
];

/**
 * Deterministically maps the apprentice's explicit brain state into one of 5 visual head forms.
 */
export function getKnowledgeStage(brain: ApprenticeBrain): KnowledgeStage {
  const conceptCount = brain.concepts.length;
  const ruleCount = brain.rules.length;

  if (conceptCount === 0 && ruleCount === 0) {
    return 'blank';
  }

  const hasFlawed = brain.concepts.some((c) => c.status === 'flawed');
  if (hasFlawed) {
    return 'glitched';
  }

  const solidCount = brain.concepts.filter((c) => c.status === 'solid').length;
  const taughtCount = brain.concepts.filter((c) => c.origin !== 'foundation').length;

  if (
    brain.masteryScore >= 85 ||
    (taughtCount > 0 && solidCount === conceptCount && ruleCount >= 1 && brain.masteryScore >= 50)
  ) {
    return 'mastered';
  }

  if (
    brain.studentLevel === 'advanced' ||
    brain.masteryScore >= 40 ||
    (taughtCount >= 1 && solidCount >= 1) ||
    (taughtCount >= 2 && ruleCount >= 2)
  ) {
    return 'structured';
  }

  return 'sprout';
}

function RobotFace({
  emotion,
  stage,
  yOffset = 0,
}: {
  emotion: ApprenticeEmotion;
  stage: KnowledgeStage;
  yOffset?: number;
}) {
  const strokeColor = stage === 'blank' ? '#78716c' : '#1c1917';
  const eyeY = (stage === 'structured' ? 37 : 39) + yOffset;
  const mouthY = (stage === 'structured' ? 51.5 : 49) + yOffset;

  // Stage-locked signature faces so live avatar always matches its stage preview cleanly
  if (stage === 'structured') {
    return (
      <g>
        {/* Crisp focused visor eyes cleanly centered inside y=30..44 visor */}
        <rect x="24.5" y={eyeY - 2.3} width="6.2" height="4.6" rx="2.3" fill="#1c1917" />
        <rect x="41.3" y={eyeY - 2.3} width="6.2" height="4.6" rx="2.3" fill="#1c1917" />
        {/* Calm assured smile well below visor bottom (y=44) */}
        <path
          d={`M30.5 ${mouthY - 0.5} Q36 ${mouthY + 3.2} 41.5 ${mouthY - 0.5}`}
          stroke="#1c1917"
          strokeWidth="2.1"
          fill="none"
          strokeLinecap="round"
        />
      </g>
    );
  }

  return (
    <g>
      {/* Eyes */}
      {stage === 'glitched' || emotion === 'stuck' ? (
        <>
          <path
            d={`M25 ${eyeY - 3} L31 ${eyeY + 3} M31 ${eyeY - 3} L25 ${eyeY + 3}`}
            stroke={stage === 'glitched' ? '#e11d48' : strokeColor}
            strokeWidth="2.1"
            strokeLinecap="round"
          />
          <circle cx="45" cy={eyeY} r="2.7" stroke={strokeColor} strokeWidth="2" fill="none" />
        </>
      ) : stage === 'mastered' || emotion === 'aha' || emotion === 'confident' ? (
        <>
          <path
            d={`M24 ${eyeY + 1} Q28 ${eyeY - 4} 32 ${eyeY + 1}`}
            stroke={strokeColor}
            strokeWidth="2.3"
            fill="none"
            strokeLinecap="round"
          />
          <path
            d={`M40 ${eyeY + 1} Q44 ${eyeY - 4} 48 ${eyeY + 1}`}
            stroke={strokeColor}
            strokeWidth="2.3"
            fill="none"
            strokeLinecap="round"
          />
        </>
      ) : emotion === 'confused' ? (
        <>
          <circle cx="28" cy={eyeY} r="2.8" fill={strokeColor} />
          <circle cx="44" cy={eyeY} r="2" fill={strokeColor} />
          <path
            d={`M40 ${eyeY - 6} L48 ${eyeY - 4.2}`}
            stroke={strokeColor}
            strokeWidth="1.8"
            strokeLinecap="round"
          />
        </>
      ) : (
        <>
          <circle cx="28" cy={eyeY} r={stage === 'blank' ? 2.2 : 2.7} fill={strokeColor} />
          <circle cx="44" cy={eyeY} r={stage === 'blank' ? 2.2 : 2.7} fill={strokeColor} />
        </>
      )}

      {/* Mouth */}
      {stage === 'blank' ? (
        <line
          x1="32"
          y1={mouthY}
          x2="40"
          y2={mouthY}
          stroke={strokeColor}
          strokeWidth="1.9"
          strokeLinecap="round"
        />
      ) : stage === 'glitched' || emotion === 'confused' || emotion === 'unsure' ? (
        <path
          d={`M30 ${mouthY} Q33 ${mouthY - 2.4} 36 ${mouthY} Q39 ${mouthY + 2.4} 42 ${mouthY}`}
          stroke={strokeColor}
          strokeWidth="2"
          fill="none"
          strokeLinecap="round"
        />
      ) : emotion === 'stuck' ? (
        <circle cx="36" cy={mouthY} r="2.4" stroke={strokeColor} strokeWidth="2" fill="none" />
      ) : stage === 'mastered' || emotion === 'aha' || emotion === 'confident' ? (
        <path
          d={`M30 ${mouthY - 1} Q36 ${mouthY + 4.5} 42 ${mouthY - 1}`}
          stroke={strokeColor}
          strokeWidth="2.2"
          fill="none"
          strokeLinecap="round"
        />
      ) : (
        <path
          d={`M31 ${mouthY - 0.5} Q36 ${mouthY + 2.5} 41 ${mouthY - 0.5}`}
          stroke={strokeColor}
          strokeWidth="2"
          fill="none"
          strokeLinecap="round"
        />
      )}
    </g>
  );
}

export function ApprenticeMark({
  emotion,
  stage = 'blank',
  isThinking,
  size = 44,
}: {
  emotion: ApprenticeEmotion;
  stage?: KnowledgeStage;
  isThinking?: boolean;
  size?: number;
}) {
  const { t } = useI18n();
  const stageMeta = t.stageTitles[stage];

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 72 72"
      className="gf-apprentice-svg shrink-0 overflow-visible"
      aria-label={`${t.avatarStageTitle}: ${stageMeta.title}`}
    >
      <g key={stage} className="animate-ea-node" style={{ transformOrigin: '36px 40px' }}>
        {/* STAGE 0: BLANK — dashed blueprint silhouette */}
        {stage === 'blank' && (
          <>
            <line
              x1="36"
              y1="23"
              x2="36"
              y2="16"
              stroke="#78716c"
              strokeWidth="1.9"
              strokeLinecap="round"
            />
            <circle
              cx="36"
              cy="13"
              r="2.8"
              fill="#faf6f2"
              stroke="#78716c"
              strokeWidth="1.9"
              className={isThinking ? 'animate-pulse' : ''}
            />
            <rect
              x="14"
              y="23"
              width="44"
              height="38"
              rx="16"
              fill="#ffffff"
              stroke="#78716c"
              strokeWidth="2"
              strokeDasharray="4.5 3.5"
            />
            <RobotFace emotion={emotion} stage="blank" yOffset={1} />
          </>
        )}

        {/* STAGE 1: SPROUT — crisp squircle head + tiny twin-leaf sprout antenna */}
        {stage === 'sprout' && (
          <>
            <path
              d="M36 23 C36 17 36 14 36 11"
              stroke="#1c1917"
              strokeWidth="2"
              strokeLinecap="round"
              fill="none"
            />
            <path
              d="M36 15 C31 11 26 11.5 25.5 14.5 C26.5 17.5 31.5 17.5 36 16"
              fill="#ecfdf5"
              stroke="#1c1917"
              strokeWidth="1.8"
              strokeLinejoin="round"
            />
            <path
              d="M36 13.5 C40.5 8.5 46 8.5 47 11.5 C46.5 15 41.5 15.5 36 14.5"
              fill="#fef3c7"
              stroke="#1c1917"
              strokeWidth="1.8"
              strokeLinejoin="round"
              className={isThinking ? 'animate-pulse' : ''}
            />
            <circle cx="12" cy="42" r="2.6" fill="#faf6f2" stroke="#1c1917" strokeWidth="1.8" />
            <circle cx="60" cy="42" r="2.6" fill="#faf6f2" stroke="#1c1917" strokeWidth="1.8" />
            <rect
              x="14"
              y="23"
              width="44"
              height="38"
              rx="15"
              fill="#ffffff"
              stroke="#1c1917"
              strokeWidth="2.2"
            />
            <RobotFace emotion={emotion} stage="sprout" yOffset={1} />
          </>
        )}

        {/* STAGE 2: GLITCHED — tilted head + crooked lightning antenna + subtle rose crack */}
        {stage === 'glitched' && (
          <g transform="rotate(-5 36 42)">
            <path
              d="M36 23 L32.5 16.5 L39 14 L35.5 8"
              stroke="#1c1917"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              fill="none"
            />
            <circle cx="35.5" cy="7" r="2.2" fill="#e11d48" className="animate-pulse" />
            <path
              d="M42.5 8.5 L45 6.5 M29 9.5 L26.5 7.5"
              stroke="#e11d48"
              strokeWidth="1.6"
              strokeLinecap="round"
            />
            <rect x="9.5" y="37" width="4.5" height="10" rx="2" fill="#faf6f2" stroke="#1c1917" strokeWidth="1.8" />
            <rect x="58" y="34" width="4.5" height="10" rx="2" fill="#faf6f2" stroke="#1c1917" strokeWidth="1.8" />
            <rect
              x="14"
              y="23"
              width="44"
              height="38"
              rx="13"
              fill="#ffffff"
              stroke="#1c1917"
              strokeWidth="2.2"
            />
            <path
              d="M49 23.5 L46.5 28.5 L50 30.5 L48 34"
              stroke="#e11d48"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
              fill="none"
            />
            <RobotFace emotion={emotion} stage="glitched" yOffset={1} />
          </g>
        )}

        {/* STAGE 3: STRUCTURED — architectural visor + symmetrical 3-node graph antenna */}
        {stage === 'structured' && (
          <>
            <line x1="36" y1="23" x2="36" y2="15" stroke="#1c1917" strokeWidth="1.9" />
            <line x1="36" y1="15" x2="26" y2="10.5" stroke="#1c1917" strokeWidth="1.8" />
            <line x1="36" y1="15" x2="46" y2="10.5" stroke="#1c1917" strokeWidth="1.8" />
            <circle cx="36" cy="15" r="2.2" fill="#1c1917" />
            <circle
              cx="26"
              cy="10.5"
              r="2.5"
              fill="#ffffff"
              stroke="#1c1917"
              strokeWidth="1.8"
              className={isThinking ? 'animate-pulse' : ''}
            />
            <circle
              cx="46"
              cy="10.5"
              r="2.5"
              fill="#ffffff"
              stroke="#1c1917"
              strokeWidth="1.8"
              className={isThinking ? 'animate-pulse' : ''}
            />
            <rect x="8.5" y="34" width="5" height="15" rx="2.5" fill="#f3eeea" stroke="#1c1917" strokeWidth="1.9" />
            <rect x="58.5" y="34" width="5" height="15" rx="2.5" fill="#f3eeea" stroke="#1c1917" strokeWidth="1.9" />
            <rect
              x="13.5"
              y="23"
              width="45"
              height="38"
              rx="13"
              fill="#ffffff"
              stroke="#1c1917"
              strokeWidth="2.2"
            />
            {/* Visor cleanly enclosing eyes only (y=30..44) */}
            <rect
              x="19.5"
              y="30"
              width="33"
              height="14"
              rx="6.5"
              fill="#faf6f2"
              stroke="#dcd4cb"
              strokeWidth="1.5"
            />
            <RobotFace emotion={emotion} stage="structured" yOffset={0} />
          </>
        )}

        {/* STAGE 4: MASTERED — serene double-rimmed scholar head + mortarboard cap & emerald tassel */}
        {stage === 'mastered' && (
          <>
            <rect
              x="10.5"
              y="23.5"
              width="51"
              height="41"
              rx="17"
              fill="none"
              stroke="#dfd8cf"
              strokeWidth="1.4"
            />
            <rect x="9.5" y="37" width="4.5" height="13" rx="2.2" fill="#f3eeea" stroke="#1c1917" strokeWidth="1.8" />
            <rect x="58" y="37" width="4.5" height="13" rx="2.2" fill="#f3eeea" stroke="#1c1917" strokeWidth="1.8" />
            <rect
              x="14"
              y="26"
              width="44"
              height="36"
              rx="14"
              fill="#ffffff"
              stroke="#1c1917"
              strokeWidth="2.2"
            />
            <path
              d="M36 7 L58 15.5 L36 22.5 L14 15.5 Z"
              fill="#1c1917"
              stroke="#1c1917"
              strokeWidth="1.6"
              strokeLinejoin="round"
            />
            <path
              d="M23 19.5 L23 25 C28 27 44 27 49 25 L49 19.5"
              fill="#1c1917"
            />
            <path
              d="M53 17 L56 26.5"
              stroke="#059669"
              strokeWidth="1.9"
              strokeLinecap="round"
            />
            <circle cx="56" cy="28" r="2.2" fill="#059669" className={isThinking ? 'animate-pulse' : ''} />
            <path
              d="M12 10 L13 12.5 L15.5 13.5 L13 14.5 L12 17 L11 14.5 L8.5 13.5 L11 12.5 Z"
              fill="#059669"
            />
            <RobotFace emotion={emotion} stage="mastered" yOffset={3} />
          </>
        )}
      </g>
    </svg>
  );
}

interface ApprenticeAvatarProps {
  brain: ApprenticeBrain;
  emotion: ApprenticeEmotion;
  isThinking?: boolean;
  onClose?: () => void;
}

export function ApprenticeAvatar({
  brain,
  emotion,
  isThinking,
  onClose,
}: ApprenticeAvatarProps) {
  const { t } = useI18n();
  const [showGuide, setShowGuide] = useState(false);
  const stage = getKnowledgeStage(brain);

  return (
    <div className="border-b border-[#e7e0d9] px-4 py-3.5">
      <div className="flex items-start gap-3">
        <button
          type="button"
          onClick={() => setShowGuide((v) => !v)}
          title={t.avatarStageTitle}
          className="rounded-xl p-0.5 transition-transform duration-200 hover:scale-105 active:scale-95 cursor-pointer"
        >
          <ApprenticeMark emotion={emotion} stage={stage} isThinking={isThinking} size={48} />
        </button>

        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-1.5">
              <span className="truncate text-sm font-semibold text-[#1c1917]">
                {t.avatarBrainTitle(brain.apprenticeName)}
              </span>
              <span className="shrink-0 rounded-md bg-[#ece6df] px-1.5 py-0.5 text-[10px] font-medium text-[#57534e]">
                {t.levelShort[brain.studentLevel ?? 'beginner']}
              </span>
            </div>
            {onClose && (
              <button
                type="button"
                onClick={onClose}
                title={t.avatarCloseTitle}
                className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-[#78716c] transition-colors hover:bg-[#e8e1da] hover:text-[#1c1917] active:scale-95 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          <div className="mt-2.5 flex items-center gap-2.5">
            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[#e8e1da]">
              <div
                className="h-full rounded-full bg-[#1c1917] transition-all duration-500"
                style={{ width: `${brain.masteryScore}%` }}
              />
            </div>
            <span className="font-mono text-[11px] font-medium text-[#6e6760] tabular-nums">
              {brain.masteryScore}%
            </span>
          </div>
        </div>
      </div>

      {/* Smooth expand & collapse 5-stage head evolution guide */}
      <div
        aria-hidden={!showGuide}
        className={`grid transition-[grid-template-rows,opacity,margin] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          showGuide
            ? 'mt-3 grid-rows-[1fr] opacity-100'
            : 'pointer-events-none mt-0 grid-rows-[0fr] opacity-0'
        }`}
      >
        <div className="overflow-hidden">
          <div
            className={`rounded-2xl border border-[#e7e0d9] bg-white p-2.5 copilot-card-shadow transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
              showGuide ? 'translate-y-0 scale-100' : '-translate-y-1.5 scale-[0.97]'
            }`}
          >
            <div className="grid grid-cols-5 gap-1.5">
              {KNOWLEDGE_STAGES.map((item) => {
                const active = item.stage === stage;
                const stageMeta = t.stageTitles[item.stage];
                return (
                  <div
                    key={item.stage}
                    title={stageMeta.hint}
                    className={`flex flex-col items-center rounded-xl border px-1 py-2 text-center transition-colors ${
                      active
                        ? 'border-[#1c1917] bg-[#faf6f2]'
                        : 'border-transparent bg-transparent opacity-65 hover:opacity-100'
                    }`}
                  >
                    <ApprenticeMark
                      emotion={item.stage === 'glitched' ? 'stuck' : item.stage === 'mastered' ? 'aha' : 'curious'}
                      stage={item.stage}
                      size={32}
                    />
                    <span className="mt-1 text-[10px] font-medium text-[#1c1917]">{stageMeta.title}</span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
