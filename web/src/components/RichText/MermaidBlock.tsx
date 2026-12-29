import { useEffect, useId, useRef, useState } from 'react';
import { Check, Code2, Copy, Download, Eye, Loader2 } from 'lucide-react';
import { useI18n } from '../../i18n/index.js';

interface MermaidBlockProps {
  code: string;
}

let mermaidModulePromise: Promise<typeof import('mermaid').default> | null = null;

async function loadMermaid() {
  if (!mermaidModulePromise) {
    mermaidModulePromise = import('mermaid')
      .then((m) => m.default)
      .catch((err) => {
        mermaidModulePromise = null;
        throw err;
      });
  }
  return mermaidModulePromise;
}

/**
 * Lazy-loaded Mermaid diagram renderer with:
 * - Debounced re-rendering so LLM streaming stays smooth
 * - Light/Dark warm-ink theme adaptation via MutationObserver
 * - Diagram/Source toggle, Copy source, and Download SVG actions
 */
export function MermaidBlock({ code }: MermaidBlockProps) {
  const { t } = useI18n();
  const uid = useId().replace(/[:]/g, '_');
  const renderCountRef = useRef(0);

  const [svg, setSvg] = useState<string>('');
  const [error, setError] = useState(false);
  const [loading, setLoading] = useState(true);
  const [showSource, setShowSource] = useState(false);
  const [copied, setCopied] = useState(false);
  const [isDark, setIsDark] = useState<boolean>(() =>
    typeof document !== 'undefined' && document.documentElement.classList.contains('dark')
  );

  useEffect(() => {
    if (typeof document === 'undefined' || typeof MutationObserver === 'undefined') return;
    const observer = new MutationObserver(() => {
      setIsDark(document.documentElement.classList.contains('dark'));
    });
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class'],
    });
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const trimmed = code.trim();
    if (!trimmed) {
      setSvg('');
      setError(false);
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);

    const timer = window.setTimeout(() => {
      void (async () => {
        try {
          const mermaid = await loadMermaid();
          if (cancelled) return;

          mermaid.initialize({
            startOnLoad: false,
            securityLevel: 'strict',
            suppressErrorRendering: true,
            theme: isDark ? 'dark' : 'neutral',
            themeVariables: isDark
              ? {
                  background: '#1c1916',
                  primaryColor: '#2b2723',
                  primaryTextColor: '#efeae3',
                  primaryBorderColor: '#d97706',
                  lineColor: '#9e958a',
                  secondaryColor: '#23201c',
                  tertiaryColor: '#171513',
                  fontFamily: 'Inter, "Microsoft YaHei", sans-serif',
                }
              : {
                  background: '#fcfaf7',
                  primaryColor: '#f5f0eb',
                  primaryTextColor: '#1c1917',
                  primaryBorderColor: '#b45309',
                  lineColor: '#6e6760',
                  secondaryColor: '#ffffff',
                  tertiaryColor: '#faf6f2',
                  fontFamily: 'Inter, "Microsoft YaHei", sans-serif',
                },
          });

          renderCountRef.current += 1;
          const renderId = `gf_mmd_${uid}_${renderCountRef.current}`;
          const { svg: renderedSvg } = await mermaid.render(renderId, trimmed);
          if (cancelled) return;
          setSvg(renderedSvg);
          setError(false);
        } catch {
          if (!cancelled) {
            setError(true);
            setSvg('');
          }
        } finally {
          if (!cancelled) setLoading(false);
        }
      })();
    }, 260);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [code, isDark, uid]);

  const handleCopy = () => {
    void navigator.clipboard?.writeText(code);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  };

  const handleDownloadSvg = () => {
    if (!svg) return;
    const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ge-fera-diagram-${Date.now()}.svg`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const showingSource = showSource || error || (!loading && !svg);

  return (
    <div className="gf-mermaid-block my-2.5 w-full min-w-0 max-w-full overflow-hidden rounded-xl border border-[#e7e0d9] bg-[#fcfaf7]">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#efeae4] bg-[#f7f3ee] px-3 py-1.5 text-[10.5px] text-[#6e6760]">
        <span className="font-mono uppercase tracking-wider">mermaid</span>
        <div className="flex items-center gap-1">
          {!error && svg && (
            <>
              <button
                type="button"
                onClick={() => setShowSource((v) => !v)}
                className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 transition-colors hover:bg-[#e8e1da] hover:text-[#1c1917] cursor-pointer"
              >
                {showSource ? <Eye className="h-3 w-3" /> : <Code2 className="h-3 w-3" />}
                {showSource ? t.mermaidShowDiagram : t.mermaidShowSource}
              </button>
              <button
                type="button"
                onClick={handleDownloadSvg}
                title={t.mermaidDownloadSvg}
                className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 transition-colors hover:bg-[#e8e1da] hover:text-[#1c1917] cursor-pointer"
              >
                <Download className="h-3 w-3" />
                SVG
              </button>
            </>
          )}
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 transition-colors hover:bg-[#e8e1da] hover:text-[#1c1917] cursor-pointer"
          >
            {copied ? <Check className="h-3 w-3 text-emerald-600" /> : <Copy className="h-3 w-3" />}
            {copied ? t.codeCopied : t.codeCopy}
          </button>
        </div>
      </div>

      {showingSource ? (
        <div className="space-y-1.5 bg-[#1e1b18] p-3 text-[#f5f0eb]">
          {error && (
            <div className="text-[10.5px] text-amber-300/90">{t.mermaidRenderFallback}</div>
          )}
          <pre className="overflow-x-auto font-mono text-[12px] leading-relaxed">
            <code>{code}</code>
          </pre>
        </div>
      ) : loading && !svg ? (
        <div className="flex items-center justify-center gap-2 py-8 text-xs text-[#78716c]">
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
          <span>mermaid…</span>
        </div>
      ) : (
        <div
          className="gf-mermaid-svg overflow-x-auto p-3 text-center [&_svg]:mx-auto [&_svg]:max-w-full [&_svg]:h-auto"
          dangerouslySetInnerHTML={{ __html: svg }}
        />
      )}
    </div>
  );
}
