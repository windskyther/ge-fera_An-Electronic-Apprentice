import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Background,
  Controls,
  Handle,
  MarkerType,
  Position,
  ReactFlow,
  useEdgesState,
  useNodesState,
  useReactFlow,
  type Edge,
  type Node,
  type NodeChange,
  type NodeProps,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import {
  AlertTriangle,
  ArrowUpRight,
  LayoutGrid,
  Loader2,
  Pencil,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  computeDocumentCoverage,
  type ApprenticeBrain,
  type ConceptNode,
  type CoverageStatus,
  type LearnedRule,
  type NodeStatus,
  type ReferenceDocument,
} from '@core/index.js';
import { useI18n } from '../../i18n/index.js';

interface ConceptNodeData extends Record<string, unknown> {
  concept: ConceptNode;
  isBlamed: boolean;
  isHighlighted: boolean;
  onTraceMessage: (msgId: string) => void;
  onEditConcept?: (concept: ConceptNode) => void;
  onDeleteConcept?: (conceptId: string) => void;
}

interface RuleNodeData extends Record<string, unknown> {
  rule: LearnedRule;
  isBlamed: boolean;
  isHighlighted: boolean;
  onTraceMessage: (msgId: string) => void;
  onEditRule?: (rule: LearnedRule) => void;
  onDeleteRule?: (ruleId: string) => void;
}

const STATUS_DOT: Record<ConceptNode['status'], string> = {
  solid: 'bg-emerald-600',
  vague: 'bg-amber-500',
  flawed: 'bg-rose-600',
};

const ConceptCardNode = memo(function ConceptCardNode({
  data,
}: NodeProps<Node<ConceptNodeData>>) {
  const { t } = useI18n();
  const { concept, isBlamed, isHighlighted, onTraceMessage, onEditConcept, onDeleteConcept } = data;
  const dotClass = STATUS_DOT[concept.status];

  return (
    <div
      className={`group w-[232px] cursor-grab active:cursor-grabbing rounded-2xl border bg-white p-3.5 copilot-card-shadow transition-[border-color,box-shadow] duration-200 ${
        isBlamed
          ? 'border-rose-500 ring-2 ring-rose-200'
          : isHighlighted
            ? 'border-[#1c1917] ring-2 ring-stone-300'
            : 'border-[#e7e0d9] hover:border-[#cfc6bd]'
      }`}
    >
      <Handle type="target" position={Position.Top} className="!h-2 !w-2 !border-[#fff] !bg-[#a8a29e]" />

      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 flex-1 items-center gap-1.5">
          <span className={`h-2 w-2 shrink-0 rounded-full transition-colors duration-300 ${dotClass}`} />
          <span className="truncate text-[13px] font-semibold text-[#1c1917]" title={concept.label}>
            {concept.label}
          </span>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {(onEditConcept || onDeleteConcept) && (
            <div className="nodrag flex items-center gap-0.5 opacity-80 sm:opacity-0 transition-opacity duration-150 sm:group-hover:opacity-100">
              {onEditConcept && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onEditConcept(concept);
                  }}
                  title={t.brainEditNodeTitle}
                  className="rounded p-0.5 text-[#9b938b] hover:bg-[#efeae4] hover:text-[#1c1917] cursor-pointer"
                >
                  <Pencil className="h-3 w-3" />
                </button>
              )}
              {onDeleteConcept && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onDeleteConcept(concept.id);
                  }}
                  title={t.brainDeleteNode}
                  className="rounded p-0.5 text-[#9b938b] hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              )}
            </div>
          )}
          <span className="text-[10px] font-medium text-[#78716c]">
            {t.nodeStatus[concept.status]}
          </span>
        </div>
      </div>

      <p className="mt-1.5 line-clamp-3 text-xs leading-relaxed text-[#57534e]">
        {concept.understanding}
      </p>

      <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-[#f0eae4] pt-2">
        <span className="font-mono text-[10px] text-[#9b938b]">
          {t.nodeConfidence(Math.round(concept.confidence * 100))}
        </span>
        <div className="flex flex-wrap gap-1">
          {concept.origin === 'foundation' && concept.sourceMessageIds.length === 0 ? (
            <span className="rounded-md bg-[#f3eeea] px-1.5 py-0.5 text-[10px] font-medium text-[#6e6760]">
              {t.nodeFoundation}
            </span>
          ) : (
            concept.sourceMessageIds.map((mid) => (
              <button
                key={mid}
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onTraceMessage(mid);
                }}
                className="nodrag inline-flex items-center gap-0.5 rounded-md border border-[#e7e0d9] bg-[#faf6f2] px-1.5 py-0.5 font-mono text-[10px] font-medium text-[#1c1917] transition-colors duration-150 hover:border-[#1c1917] hover:bg-[#1c1917] hover:text-white cursor-pointer"
                title={t.traceMsgTitle(mid)}
              >
                {mid}
                <ArrowUpRight className="h-2.5 w-2.5" />
              </button>
            ))
          )}
        </div>
      </div>

      {isBlamed && (
        <div className="mt-2 rounded-lg border border-rose-200/80 bg-rose-50 px-2 py-1 text-center text-[10px] font-semibold text-rose-700">
          {t.nodeBlamedTag}
        </div>
      )}

      <Handle type="source" position={Position.Bottom} className="!h-2 !w-2 !border-[#fff] !bg-[#a8a29e]" />
    </div>
  );
});

const RuleCardNode = memo(function RuleCardNode({ data }: NodeProps<Node<RuleNodeData>>) {
  const { t } = useI18n();
  const { rule, isBlamed, isHighlighted, onTraceMessage, onEditRule, onDeleteRule } = data;
  const missingBoundary =
    rule.condition.includes('未说明') || /unspecified|unknown|missing/i.test(rule.condition);

  return (
    <div
      className={`group w-[252px] cursor-grab active:cursor-grabbing rounded-2xl border p-3.5 copilot-card-shadow transition-[border-color,box-shadow] duration-200 ${
        isBlamed
          ? 'border-rose-500 bg-rose-50/40 ring-2 ring-rose-200'
          : isHighlighted
            ? 'border-[#1c1917] bg-white ring-2 ring-stone-300'
            : 'border-[#e7e0d9] bg-[#fcfaf7] hover:border-[#cfc6bd]'
      }`}
    >
      <Handle type="target" position={Position.Top} className="!h-2 !w-2 !border-[#fff] !bg-[#78716c]" />

      <div className="flex items-center justify-between gap-2">
        <span className="text-[10px] font-semibold tracking-wide text-[#78716c]">
          {/^r\d+$/.test(rule.id) ? t.ruleLabelNumbered(rule.id.slice(1)) : t.ruleLabelPlain}
        </span>
        <div className="flex shrink-0 items-center gap-1">
          {(onEditRule || onDeleteRule) && (
            <div className="nodrag flex items-center gap-0.5 opacity-80 sm:opacity-0 transition-opacity duration-150 sm:group-hover:opacity-100">
              {onEditRule && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onEditRule(rule);
                  }}
                  title={t.brainEditRuleTitle}
                  className="rounded p-0.5 text-[#9b938b] hover:bg-[#efeae4] hover:text-[#1c1917] cursor-pointer"
                >
                  <Pencil className="h-3 w-3" />
                </button>
              )}
              {onDeleteRule && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onDeleteRule(rule.id);
                  }}
                  title={t.brainDeleteNode}
                  className="rounded p-0.5 text-[#9b938b] hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              )}
            </div>
          )}
          {isBlamed && (
            <span className="shrink-0 rounded-md bg-rose-600 px-1.5 py-0.5 text-[10px] font-medium text-white">
              {t.ruleBlamedBadge}
            </span>
          )}
        </div>
      </div>

      <p className="mt-1.5 text-xs font-medium leading-relaxed text-[#1c1917]">
        “{rule.statement}”
      </p>

      <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-[#efe9e2] pt-2">
        <span
          className={`truncate text-[10px] font-medium ${
            missingBoundary ? 'text-amber-700' : 'text-[#6e6760]'
          }`}
          title={t.ruleBoundaryTitle(rule.condition)}
        >
          {t.ruleBoundary(rule.condition)}
        </span>

        <div className="flex shrink-0 gap-1">
          {rule.origin === 'foundation' && rule.sourceMessageIds.length === 0 ? (
            <span className="rounded-md bg-[#efeae4] px-1.5 py-0.5 text-[10px] font-medium text-[#6e6760]">
              {t.nodeFoundationShort}
            </span>
          ) : (
            rule.sourceMessageIds.map((mid) => (
              <button
                key={mid}
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onTraceMessage(mid);
                }}
                className="nodrag inline-flex items-center gap-0.5 rounded-md border border-[#e7e0d9] bg-white px-1.5 py-0.5 font-mono text-[10px] font-medium text-[#1c1917] transition-colors duration-150 hover:border-[#1c1917] hover:bg-[#1c1917] hover:text-white cursor-pointer"
                title={t.traceMsgTitle(mid)}
              >
                {mid}
                <ArrowUpRight className="h-2.5 w-2.5" />
              </button>
            ))
          )}
        </div>
      </div>

      <Handle type="source" position={Position.Bottom} className="!h-2 !w-2 !border-[#fff] !bg-[#78716c]" />
    </div>
  );
});

const nodeTypes = {
  conceptNode: ConceptCardNode,
  ruleNode: RuleCardNode,
};

function BrainCameraController({
  nodeCount,
  isPanelOpen,
  highlightedNodeId,
  layoutResetTick,
  resizeTick,
}: {
  nodeCount: number;
  isPanelOpen: boolean;
  highlightedNodeId: string | null;
  layoutResetTick: number;
  resizeTick: number;
}) {
  const { fitView } = useReactFlow();

  useEffect(() => {
    if (!isPanelOpen || nodeCount === 0) return;
    const timer = setTimeout(() => {
      void fitView({ duration: 380, padding: 0.22 });
    }, 330);
    return () => clearTimeout(timer);
  }, [isPanelOpen, nodeCount, layoutResetTick, fitView]);

  useEffect(() => {
    if (!isPanelOpen || nodeCount === 0 || resizeTick === 0) return;
    const timer = setTimeout(() => {
      void fitView({ duration: 260, padding: 0.22 });
    }, 40);
    return () => clearTimeout(timer);
  }, [resizeTick, isPanelOpen, nodeCount, fitView]);

  useEffect(() => {
    if (!isPanelOpen || !highlightedNodeId) return;
    const timer = setTimeout(() => {
      void fitView({
        nodes: [{ id: highlightedNodeId }],
        duration: 420,
        padding: 0.6,
        maxZoom: 1.15,
      });
    }, 120);
    return () => clearTimeout(timer);
  }, [highlightedNodeId, isPanelOpen, fitView]);

  return null;
}

interface BrainGraphProps {
  brain: ApprenticeBrain;
  documents?: ReferenceDocument[];
  isExtractingOutline?: boolean;
  blamedRuleIds: string[];
  blamedConceptIds: string[];
  highlightedNodeId: string | null;
  isPanelOpen?: boolean;
  resizeTick?: number;
  onTraceMessage: (msgId: string) => void;
  onPickGapToAnswer: (gapQuestion: string) => void;
  onPickKeyPointToTeach?: (title: string) => void;
  onExtractOutlines?: () => void;
  onFocusNode?: (nodeId: string) => void;
  onUpdateConcept?: (
    conceptId: string,
    patch: { label: string; understanding: string; status: NodeStatus }
  ) => void;
  onDeleteConcept?: (conceptId: string) => void;
  onUpdateRule?: (ruleId: string, patch: { statement: string; condition: string }) => void;
  onDeleteRule?: (ruleId: string) => void;
}

const COVERAGE_STYLE: Record<CoverageStatus, { dot: string; badge: string }> = {
  covered: {
    dot: 'bg-emerald-600',
    badge: 'text-emerald-700 bg-emerald-50',
  },
  partial: {
    dot: 'bg-amber-500',
    badge: 'text-amber-700 bg-amber-50',
  },
  flawed: {
    dot: 'bg-rose-600',
    badge: 'text-rose-700 bg-rose-50',
  },
  uncovered: {
    dot: 'bg-[#cfc6bd]',
    badge: 'text-[#6e6760] bg-[#f3eeea]',
  },
};

export function BrainGraph({
  brain,
  documents = [],
  isExtractingOutline = false,
  blamedRuleIds,
  blamedConceptIds,
  highlightedNodeId,
  isPanelOpen = true,
  resizeTick = 0,
  onTraceMessage,
  onPickGapToAnswer,
  onPickKeyPointToTeach,
  onExtractOutlines,
  onFocusNode,
  onUpdateConcept,
  onDeleteConcept,
  onUpdateRule,
  onDeleteRule,
}: BrainGraphProps) {
  const { lang, t } = useI18n();
  const [subView, setSubView] = useState<'graph' | 'gaps' | 'coverage'>('graph');
  const [hasCustomLayout, setHasCustomLayout] = useState(false);
  const [layoutResetTick, setLayoutResetTick] = useState(0);
  const [editingConcept, setEditingConcept] = useState<{
    id: string;
    label: string;
    understanding: string;
    status: NodeStatus;
  } | null>(null);
  const [editingRule, setEditingRule] = useState<{
    id: string;
    statement: string;
    condition: string;
  } | null>(null);
  const [nodes, setNodes, onNodesChangeInternal] = useNodesState<Node>([]);
  const [edges, setEdges] = useEdgesState<Edge>([]);

  const hasDocuments = documents.length > 0;
  const hasMissingOutlines = documents.some((d) => !d.outline || d.outline.length === 0);
  const scannedWarnings = documents.filter((d) => Boolean(d.scannedPagesWarning));

  const coverage = useMemo(
    () => computeDocumentCoverage(documents, brain),
    [documents, brain]
  );

  useEffect(() => {
    if (!hasDocuments && subView === 'coverage') {
      setSubView('graph');
    }
  }, [hasDocuments, subView]);

  const onTraceRef = useRef(onTraceMessage);
  onTraceRef.current = onTraceMessage;
  const stableTraceMessage = useCallback((msgId: string) => {
    onTraceRef.current(msgId);
  }, []);

  const onDeleteConceptRef = useRef(onDeleteConcept);
  onDeleteConceptRef.current = onDeleteConcept;
  const onDeleteRuleRef = useRef(onDeleteRule);
  onDeleteRuleRef.current = onDeleteRule;

  const hasEditConcept = Boolean(onUpdateConcept);
  const hasDeleteConcept = Boolean(onDeleteConcept);
  const hasEditRule = Boolean(onUpdateRule);
  const hasDeleteRule = Boolean(onDeleteRule);

  const stableEditConcept = useCallback((concept: ConceptNode) => {
    setEditingRule(null);
    setEditingConcept({
      id: concept.id,
      label: concept.label,
      understanding: concept.understanding,
      status: concept.status,
    });
  }, []);

  const stableDeleteConcept = useCallback((conceptId: string) => {
    onDeleteConceptRef.current?.(conceptId);
  }, []);

  const stableEditRule = useCallback((rule: LearnedRule) => {
    setEditingConcept(null);
    setEditingRule({
      id: rule.id,
      statement: rule.statement,
      condition: rule.condition,
    });
  }, []);

  const stableDeleteRule = useCallback((ruleId: string) => {
    onDeleteRuleRef.current?.(ruleId);
  }, []);

  useEffect(() => {
    if (!editingConcept && !editingRule) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setEditingConcept(null);
        setEditingRule(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [editingConcept, editingRule]);

  const prevBrainIdRef = useRef<string>(brain.id);
  const prevResetTickRef = useRef<number>(0);
  const openGaps = brain.gaps.filter((g) => !g.resolved);

  // Sync nodes ONLY when brain data / highlights / reset tick actually change (never during drag!)
  useEffect(() => {
    const switchedTopic = prevBrainIdRef.current !== brain.id;
    const isManualReset = prevResetTickRef.current !== layoutResetTick;
    prevBrainIdRef.current = brain.id;
    prevResetTickRef.current = layoutResetTick;
    if (switchedTopic) {
      setHasCustomLayout(false);
    }

    const blamedRuleSet = new Set(blamedRuleIds);
    const blamedConceptSet = new Set(blamedConceptIds);

    setNodes((prevNodes) => {
      const prevPosMap =
        switchedTopic || isManualReset
          ? new Map<string, { x: number; y: number }>()
          : new Map(prevNodes.map((n) => [n.id, n.position]));

      const nextNodes: Node[] = [];

      brain.concepts.forEach((concept, idx) => {
        const col = idx % 2;
        const row = Math.floor(idx / 2);
        const defaultPos = { x: 20 + col * 256, y: 20 + row * 172 };
        nextNodes.push({
          id: concept.id,
          type: 'conceptNode',
          position: prevPosMap.get(concept.id) ?? defaultPos,
          draggable: true,
          data: {
            concept,
            isBlamed: blamedConceptSet.has(concept.id),
            isHighlighted: highlightedNodeId === concept.id,
            onTraceMessage: stableTraceMessage,
            onEditConcept: hasEditConcept ? stableEditConcept : undefined,
            onDeleteConcept: hasDeleteConcept ? stableDeleteConcept : undefined,
          },
        });
      });

      const conceptRows = Math.max(1, Math.ceil(brain.concepts.length / 2));
      const ruleBaseY = 44 + conceptRows * 175;

      brain.rules.forEach((rule, idx) => {
        const col = idx % 2;
        const row = Math.floor(idx / 2);
        const defaultPos = { x: 20 + col * 272, y: ruleBaseY + row * 168 };
        nextNodes.push({
          id: rule.id,
          type: 'ruleNode',
          position: prevPosMap.get(rule.id) ?? defaultPos,
          draggable: true,
          data: {
            rule,
            isBlamed: blamedRuleSet.has(rule.id),
            isHighlighted: highlightedNodeId === rule.id,
            onTraceMessage: stableTraceMessage,
            onEditRule: hasEditRule ? stableEditRule : undefined,
            onDeleteRule: hasDeleteRule ? stableDeleteRule : undefined,
          },
        });
      });

      return nextNodes;
    });
  }, [
    brain.id,
    brain.concepts,
    brain.rules,
    blamedRuleIds,
    blamedConceptIds,
    highlightedNodeId,
    layoutResetTick,
    setNodes,
    stableTraceMessage,
  ]);

  // Sync edges ONLY when topology or blame state changes — completely untouched while dragging!
  useEffect(() => {
    const blamedRuleSet = new Set(blamedRuleIds);
    const conceptIdSet = new Set(brain.concepts.map((c) => c.id));
    const nextEdges: Edge[] = [];

    for (const rule of brain.rules) {
      const isBlamed = blamedRuleSet.has(rule.id);
      for (const cid of rule.relatedConceptIds) {
        if (!conceptIdSet.has(cid)) continue;
        nextEdges.push({
          id: `e_${cid}_${rule.id}`,
          source: cid,
          target: rule.id,
          animated: isBlamed || highlightedNodeId === rule.id,
          style: {
            stroke: isBlamed ? '#e11d48' : '#78716c',
            strokeWidth: isBlamed ? 2 : 1.4,
          },
          markerEnd: {
            type: MarkerType.ArrowClosed,
            color: isBlamed ? '#e11d48' : '#78716c',
          },
        });
      }
    }

    setEdges(nextEdges);
  }, [brain.concepts, brain.rules, blamedRuleIds, highlightedNodeId, setEdges]);

  const handleNodesChange = useCallback(
    (changes: NodeChange[]) => {
      onNodesChangeInternal(changes);
      // Only flip the toolbar button flag once the drag ends (not on every pixel!)
      if (changes.some((c) => c.type === 'position' && c.dragging === false)) {
        setHasCustomLayout(true);
      }
    },
    [onNodesChangeInternal]
  );

  const handleResetLayout = () => {
    setHasCustomLayout(false);
    setLayoutResetTick((t) => t + 1);
  };

  const isEmpty = brain.concepts.length === 0 && brain.rules.length === 0;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {/* Gliding sub-view toggle */}
      <div className="flex items-center justify-between gap-2 border-b border-[#e7e0d9] px-4 py-2">
        <div
          className={`relative grid rounded-lg bg-[#ece6df] p-0.5 text-xs ${
            hasDocuments ? 'grid-cols-3' : 'grid-cols-2'
          }`}
        >
          <span
            aria-hidden="true"
            className={`pointer-events-none absolute top-0.5 bottom-0.5 left-0.5 rounded-md bg-[#1c1917] transition-transform duration-250 ease-[cubic-bezier(0.22,1,0.36,1)] ${
              hasDocuments ? 'w-[calc(33.333%-1.5px)]' : 'w-[calc(50%-2px)]'
            } ${
              subView === 'coverage'
                ? 'translate-x-[200%]'
                : subView === 'gaps'
                  ? 'translate-x-full'
                  : 'translate-x-0'
            }`}
          />
          <button
            type="button"
            onClick={() => setSubView('graph')}
            className={`relative z-10 rounded-md px-2.5 py-1 font-medium whitespace-nowrap transition-colors duration-200 cursor-pointer ${
              subView === 'graph' ? 'text-white gf-pill-active' : 'text-[#6e6760] hover:text-[#1c1917]'
            }`}
          >
            {hasDocuments ? t.graphTabShort : t.graphTabFull}
          </button>
          <button
            type="button"
            onClick={() => setSubView('gaps')}
            className={`relative z-10 inline-flex items-center justify-center gap-1 rounded-md px-2.5 py-1 font-medium whitespace-nowrap transition-colors duration-200 cursor-pointer ${
              subView === 'gaps' ? 'text-white gf-pill-active' : 'text-[#6e6760] hover:text-[#1c1917]'
            }`}
          >
            {hasDocuments ? t.gapsTabShort : t.gapsTabFull}
            {openGaps.length > 0 && (
              <span
                className={`font-mono text-[10px] ${
                  subView === 'gaps' ? 'text-stone-300' : 'text-amber-700'
                }`}
              >
                {openGaps.length}
              </span>
            )}
          </button>
          {hasDocuments && (
            <button
              type="button"
              onClick={() => setSubView('coverage')}
              className={`relative z-10 inline-flex items-center justify-center gap-1 rounded-md px-2.5 py-1 font-medium whitespace-nowrap transition-colors duration-200 cursor-pointer ${
                subView === 'coverage' ? 'text-white gf-pill-active' : 'text-[#6e6760] hover:text-[#1c1917]'
              }`}
            >
              {t.coverageTabShort}
              {isExtractingOutline ? (
                <Loader2 className="h-2.5 w-2.5 animate-spin" />
              ) : (
                coverage.total > 0 && (
                  <span
                    className={`font-mono text-[10px] ${
                      subView === 'coverage' ? 'text-stone-300' : 'text-[#6e6760]'
                    }`}
                  >
                    {coverage.coveragePercent}%
                  </span>
                )
              )}
            </button>
          )}
        </div>

        <div className="flex items-center gap-2">
          {subView === 'graph' && !isEmpty && hasCustomLayout && (
            <button
              type="button"
              onClick={handleResetLayout}
              title={t.tidyLayoutTitle}
              className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-medium text-[#6e6760] transition-colors hover:bg-[#e8e1da] hover:text-[#1c1917] cursor-pointer"
            >
              <LayoutGrid className="h-3 w-3" />
              {t.tidyLayout}
            </button>
          )}
          <span className="font-mono text-[10px] text-[#9b938b]">v{brain.version}</span>
        </div>
      </div>

      {/* Content */}
      {subView === 'coverage' && hasDocuments ? (
        <div key="coverage" className="animate-ea-fade-in flex-1 overflow-y-auto p-4 space-y-3">
          {/* Compact Coverage Progress Header */}
          {coverage.total > 0 && (
            <div className="rounded-2xl border border-[#e7e0d9] bg-white p-3.5 copilot-card-shadow">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-[#1c1917]">{t.coverageTitle}</span>
                <span className="font-mono font-semibold text-[#1c1917] tabular-nums">
                  {coverage.coveragePercent}%
                </span>
              </div>
              <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[#ece6df]">
                <div
                  className="h-full rounded-full bg-[#1c1917] transition-all duration-500"
                  style={{ width: `${coverage.coveragePercent}%` }}
                />
              </div>
              <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-[#6e6760]">
                <span className="inline-flex items-center gap-1">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-600" />
                  {t.coverageStatus.covered} {coverage.covered}
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
                  {t.coverageStatus.partial} {coverage.partial}
                </span>
                {coverage.flawed > 0 && (
                  <span className="inline-flex items-center gap-1 text-rose-700">
                    <span className="h-1.5 w-1.5 rounded-full bg-rose-600" />
                    {t.coverageStatus.flawed} {coverage.flawed}
                  </span>
                )}
                <span className="inline-flex items-center gap-1">
                  <span className="h-1.5 w-1.5 rounded-full bg-[#cfc6bd]" />
                  {t.coverageStatus.uncovered} {coverage.uncovered}
                </span>
              </div>
            </div>
          )}

          {/* Scanned / Image PDF Pages Warning */}
          {scannedWarnings.map((doc) => (
            <div
              key={doc.id}
              className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50/80 px-3 py-2 text-[11px] leading-snug text-amber-900"
            >
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
              <span className="break-words">
                {doc.fileName}
                {lang === 'zh' ? '：' : ': '}
                {doc.scannedPagesWarning}
              </span>
            </div>
          ))}

          {/* Extracting or Missing Outline Prompt */}
          {isExtractingOutline ? (
            <div className="flex items-center justify-center gap-2 rounded-2xl border border-[#e7e0d9] bg-white px-4 py-6 text-xs text-[#6e6760]">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-[#1c1917]" />
              {t.coverageExtracting}
            </div>
          ) : (
            hasMissingOutlines &&
            onExtractOutlines && (
              <div className="flex items-center justify-between gap-2 rounded-2xl border border-[#e7e0d9] bg-white px-3.5 py-2.5 text-xs">
                <span className="text-[#57534e]">{t.coverageMissingPrompt}</span>
                <button
                  type="button"
                  onClick={onExtractOutlines}
                  className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#1c1917] px-3 py-1 text-[11px] font-medium text-white transition-colors hover:bg-[#332e2b] cursor-pointer"
                >
                  <Sparkles className="h-3 w-3" />
                  {t.coverageExtractBtn}
                </button>
              </div>
            )
          )}

          {/* Key Point Coverage List */}
          {coverage.items.map((item) => {
            const st = COVERAGE_STYLE[item.status];
            return (
              <div
                key={item.id}
                className={`animate-ea-fade-up rounded-2xl border bg-white p-3.5 transition-all duration-200 ${
                  item.status === 'flawed'
                    ? 'border-rose-300'
                    : item.status === 'covered'
                      ? 'border-[#e7e0d9] opacity-85'
                      : 'border-[#e7e0d9] copilot-card-shadow hover:border-[#cfc6bd]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-1.5">
                    <span className={`h-2 w-2 shrink-0 rounded-full ${st.dot}`} />
                    <span
                      className={`shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-medium ${st.badge}`}
                    >
                      {t.coverageStatus[item.status]}
                    </span>
                    <span className="truncate font-mono text-[10px] text-[#9b938b]">
                      {item.location}
                    </span>
                  </div>

                  {item.status === 'covered' && item.matchedNodeId && onFocusNode ? (
                    <button
                      type="button"
                      onClick={() => {
                        setSubView('graph');
                        onFocusNode(item.matchedNodeId!);
                      }}
                      className="shrink-0 text-[11px] font-medium text-[#57534e] underline decoration-[#d6cec6] underline-offset-4 transition-colors hover:text-[#1c1917] hover:decoration-[#1c1917] cursor-pointer"
                    >
                      {t.coverageViewNode}
                    </button>
                  ) : (
                    onPickKeyPointToTeach && (
                      <button
                        type="button"
                        onClick={() => onPickKeyPointToTeach(item.title)}
                        className="shrink-0 text-[11px] font-medium text-[#1c1917] underline decoration-[#d6cec6] underline-offset-4 transition-colors hover:decoration-[#1c1917] cursor-pointer"
                      >
                        {item.status === 'flawed' ? t.coverageFixAction : t.coverageTeachAction}
                      </button>
                    )
                  )}
                </div>

                <div className="mt-1.5 text-xs font-semibold text-[#1c1917]">{item.title}</div>
                {item.summary && (
                  <p className="mt-1 text-[11.5px] leading-relaxed text-[#6e6760]">
                    {item.summary}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      ) : subView === 'gaps' ? (
        <div key="gaps" className="animate-ea-fade-in flex-1 overflow-y-auto p-4 space-y-2.5">
          {brain.gaps.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center py-10 text-center">
              <p className="text-xs font-medium text-[#6e6760]">{t.gapsEmpty}</p>
            </div>
          ) : (
            brain.gaps.map((gap, idx) => (
              <div
                key={gap.id}
                className={`animate-ea-fade-up rounded-2xl border p-3.5 transition-all duration-200 ${
                  gap.resolved
                    ? 'border-[#e7e0d9] bg-white/50 opacity-60'
                    : 'border-[#e7e0d9] bg-white copilot-card-shadow hover:border-[#cfc6bd]'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="text-[10px] font-semibold text-[#78716c]">
                    {t.gapLabel(idx + 1)}
                  </span>
                  {gap.resolved ? (
                    <span className="text-[11px] font-medium text-emerald-700">{t.gapResolved}</span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onPickGapToAnswer(gap.question)}
                      className="text-[11px] font-medium text-[#1c1917] underline decoration-[#d6cec6] underline-offset-4 transition-colors hover:decoration-[#1c1917] cursor-pointer"
                    >
                      {t.gapAnswerAction}
                    </button>
                  )}
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-[#1c1917]">{gap.question}</p>
              </div>
            ))
          )}
        </div>
      ) : isEmpty ? (
        <div key="empty" className="animate-ea-fade-in flex flex-1 flex-col items-center justify-center px-6 text-center">
          <div className="h-2 w-2 rounded-full bg-[#d6cec6]" />
          <p className="mt-3 text-xs font-medium text-[#57534e]">{t.brainEmpty}</p>
        </div>
      ) : (
        <div key="graph" className="relative flex-1 min-h-[240px]">
          <ReactFlow
            nodes={nodes}
            edges={edges}
            nodeTypes={nodeTypes}
            onNodesChange={handleNodesChange}
            nodesDraggable
            panOnDrag
            fitView
            fitViewOptions={{ padding: 0.22 }}
            minZoom={0.4}
            maxZoom={1.6}
            proOptions={{ hideAttribution: true }}
          >
            <Background color="#ded7cf" gap={20} size={1} />
            <Controls showInteractive={false} />
            <BrainCameraController
              nodeCount={nodes.length}
              isPanelOpen={isPanelOpen}
              highlightedNodeId={highlightedNodeId}
              layoutResetTick={layoutResetTick}
              resizeTick={resizeTick}
            />
          </ReactFlow>

          <div className="pointer-events-none absolute bottom-3 right-3 flex items-center gap-3 rounded-full border border-[#e7e0d9] bg-white/95 px-3 py-1 text-[10px] font-medium text-[#6e6760] backdrop-blur-xs">
            <span className="inline-flex items-center gap-1">
              <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
              {t.legendVague}
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-1.5 w-1.5 rounded-full bg-rose-600" />
              {t.legendFlawed}
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-600" />
              {t.legendSolid}
            </span>
          </div>

          {editingConcept && (
            <div className="absolute inset-x-3 bottom-12 z-20 animate-ea-modal rounded-2xl border border-[#e7e0d9] bg-white p-4 shadow-xl space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[#1c1917]">{t.brainEditNodeTitle}</span>
                <button
                  type="button"
                  onClick={() => setEditingConcept(null)}
                  className="rounded-lg p-1 text-[#78716c] hover:bg-[#f3eeea] hover:text-[#1c1917] cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
              <div className="space-y-2">
                <div>
                  <label className="mb-1 block text-[10.5px] font-medium text-[#78716c]">
                    {t.brainEditLabel}
                  </label>
                  <input
                    type="text"
                    value={editingConcept.label}
                    onChange={(e) =>
                      setEditingConcept((prev) => (prev ? { ...prev, label: e.target.value } : prev))
                    }
                    className="w-full rounded-xl border border-[#e7e0d9] bg-[#faf6f2] px-3 py-1.5 text-xs text-[#1c1917] focus:border-[#1c1917] focus:bg-white focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[10.5px] font-medium text-[#78716c]">
                    {t.brainEditUnderstanding}
                  </label>
                  <textarea
                    rows={2}
                    value={editingConcept.understanding}
                    onChange={(e) =>
                      setEditingConcept((prev) =>
                        prev ? { ...prev, understanding: e.target.value } : prev
                      )
                    }
                    className="w-full resize-none rounded-xl border border-[#e7e0d9] bg-[#faf6f2] px-3 py-1.5 text-xs text-[#1c1917] focus:border-[#1c1917] focus:bg-white focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[10.5px] font-medium text-[#78716c]">
                    {t.brainEditStatus}
                  </label>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(['solid', 'vague', 'flawed'] as const).map((st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() =>
                          setEditingConcept((prev) => (prev ? { ...prev, status: st } : prev))
                        }
                        className={`rounded-lg px-2 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
                          editingConcept.status === st
                            ? 'bg-[#1c1917] text-white'
                            : 'border border-[#e7e0d9] bg-[#faf6f2] text-[#57534e] hover:border-[#cfc6bd]'
                        }`}
                      >
                        {t.nodeStatus[st]}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
              <div className="flex items-center justify-between gap-2 pt-1">
                {onDeleteConcept ? (
                  <button
                    type="button"
                    onClick={() => {
                      const id = editingConcept.id;
                      setEditingConcept(null);
                      onDeleteConcept(id);
                    }}
                    className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium text-rose-600 hover:bg-rose-50 cursor-pointer"
                  >
                    <Trash2 className="h-3 w-3" />
                    {t.brainDeleteNode}
                  </button>
                ) : (
                  <span />
                )}
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setEditingConcept(null)}
                    className="rounded-full px-3 py-1 text-[11px] font-medium text-[#6e6760] hover:bg-[#efeae4] cursor-pointer"
                  >
                    {t.examCancel}
                  </button>
                  <button
                    type="button"
                    disabled={!editingConcept.label.trim() || !editingConcept.understanding.trim()}
                    onClick={() => {
                      onUpdateConcept?.(editingConcept.id, {
                        label: editingConcept.label.trim(),
                        understanding: editingConcept.understanding.trim(),
                        status: editingConcept.status,
                      });
                      setEditingConcept(null);
                    }}
                    className="rounded-full bg-[#1c1917] px-3.5 py-1 text-[11px] font-medium text-white hover:bg-[#332e2b] disabled:opacity-45 cursor-pointer"
                  >
                    {t.brainEditSave}
                  </button>
                </div>
              </div>
            </div>
          )}

          {editingRule && (
            <div className="absolute inset-x-3 bottom-12 z-20 animate-ea-modal rounded-2xl border border-[#e7e0d9] bg-white p-4 shadow-xl space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[#1c1917]">{t.brainEditRuleTitle}</span>
                <button
                  type="button"
                  onClick={() => setEditingRule(null)}
                  className="rounded-lg p-1 text-[#78716c] hover:bg-[#f3eeea] hover:text-[#1c1917] cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
              <div className="space-y-2">
                <div>
                  <label className="mb-1 block text-[10.5px] font-medium text-[#78716c]">
                    {t.brainEditStatement}
                  </label>
                  <textarea
                    rows={2}
                    value={editingRule.statement}
                    onChange={(e) =>
                      setEditingRule((prev) =>
                        prev ? { ...prev, statement: e.target.value } : prev
                      )
                    }
                    className="w-full resize-none rounded-xl border border-[#e7e0d9] bg-[#faf6f2] px-3 py-1.5 text-xs text-[#1c1917] focus:border-[#1c1917] focus:bg-white focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[10.5px] font-medium text-[#78716c]">
                    {t.brainEditCondition}
                  </label>
                  <input
                    type="text"
                    value={editingRule.condition}
                    onChange={(e) =>
                      setEditingRule((prev) =>
                        prev ? { ...prev, condition: e.target.value } : prev
                      )
                    }
                    className="w-full rounded-xl border border-[#e7e0d9] bg-[#faf6f2] px-3 py-1.5 text-xs text-[#1c1917] focus:border-[#1c1917] focus:bg-white focus:outline-none"
                  />
                </div>
              </div>
              <div className="flex items-center justify-between gap-2 pt-1">
                {onDeleteRule ? (
                  <button
                    type="button"
                    onClick={() => {
                      const id = editingRule.id;
                      setEditingRule(null);
                      onDeleteRule(id);
                    }}
                    className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium text-rose-600 hover:bg-rose-50 cursor-pointer"
                  >
                    <Trash2 className="h-3 w-3" />
                    {t.brainDeleteNode}
                  </button>
                ) : (
                  <span />
                )}
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setEditingRule(null)}
                    className="rounded-full px-3 py-1 text-[11px] font-medium text-[#6e6760] hover:bg-[#efeae4] cursor-pointer"
                  >
                    {t.examCancel}
                  </button>
                  <button
                    type="button"
                    disabled={!editingRule.statement.trim()}
                    onClick={() => {
                      onUpdateRule?.(editingRule.id, {
                        statement: editingRule.statement.trim(),
                        condition: editingRule.condition.trim(),
                      });
                      setEditingRule(null);
                    }}
                    className="rounded-full bg-[#1c1917] px-3.5 py-1 text-[11px] font-medium text-white hover:bg-[#332e2b] disabled:opacity-45 cursor-pointer"
                  >
                    {t.brainEditSave}
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
