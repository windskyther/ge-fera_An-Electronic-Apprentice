import { memo, useMemo, useState } from 'react';
import katex from 'katex';
import 'katex/dist/katex.min.css';
import { Check, Copy } from 'lucide-react';
import { useI18n } from '../../i18n/index.js';
import { MermaidBlock } from './MermaidBlock.js';

interface RichStudyTextProps {
  content: string;
  className?: string;
  compact?: boolean;
  highlightQuery?: string;
}

function highlightTextNodes(text: string, query: string, keyPrefix: string): React.ReactNode {
  if (!query || !text) return text;
  const lowerText = text.toLowerCase();
  const lowerQuery = query.toLowerCase();
  if (!lowerText.includes(lowerQuery)) return text;

  const nodes: React.ReactNode[] = [];
  let cursor = 0;
  let hitIdx = lowerText.indexOf(lowerQuery, cursor);
  while (hitIdx !== -1) {
    if (hitIdx > cursor) {
      nodes.push(text.slice(cursor, hitIdx));
    }
    nodes.push(
      <mark
        key={`${keyPrefix}_m_${hitIdx}`}
        data-gf-search-hit="true"
        className="gf-search-mark"
      >
        {text.slice(hitIdx, hitIdx + query.length)}
      </mark>
    );
    cursor = hitIdx + query.length;
    hitIdx = lowerText.indexOf(lowerQuery, cursor);
  }
  if (cursor < text.length) {
    nodes.push(text.slice(cursor));
  }
  return nodes;
}

type BlockNode =
  | { type: 'code'; lang: string; code: string }
  | { type: 'math'; expr: string }
  | { type: 'hr' }
  | { type: 'heading'; level: 1 | 2 | 3 | 4; text: string }
  | { type: 'blockquote'; lines: string[] }
  | { type: 'task_list'; items: Array<{ checked: boolean; text: string }> }
  | { type: 'list'; ordered: boolean; items: string[] }
  | { type: 'table'; headers: string[]; rows: string[][] }
  | { type: 'paragraph'; text: string };

/**
 * Allows only safe http(s) and mailto URLs in rendered Markdown links.
 */
export function sanitizeMarkdownHref(rawUrl: string): string | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  if (/^(?:https?:\/\/|mailto:)/i.test(trimmed)) {
    return trimmed;
  }
  return null;
}

function renderKatexHtml(expr: string, displayMode: boolean): string {
  try {
    return katex.renderToString(expr.trim(), {
      displayMode,
      throwOnError: false,
      strict: 'ignore',
      trust: false,
    });
  } catch {
    return expr;
  }
}

interface CodeToken {
  type: 'plain' | 'comment' | 'string' | 'keyword' | 'number';
  value: string;
}

const CODE_TOKEN_REGEX =
  /(\/\/.*$|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`|#(?:(?!(?:include|define|ifdef|ifndef|endif|pragma)\b).*)$|\b(?:def|return|if|elif|else|for|while|in|raise|import|from|as|class|try|except|finally|with|lambda|yield|pass|break|continue|and|or|not|is|None|True|False|const|let|var|function|async|await|type|interface|export|default|switch|case|throw|catch|int|float|double|void|char|bool|long|short|unsigned|struct|enum|public|private|protected|static|final|new|this|self|null|undefined|true|false|fn|mut|pub|impl|match|use|SELECT|FROM|WHERE|JOIN|LEFT|RIGHT|INNER|ON|GROUP|BY|ORDER|LIMIT|INSERT|INTO|VALUES|UPDATE|SET|DELETE)\b|\b\d+(?:\.\d+)?\b)/g;

const TOKEN_CLASS: Record<CodeToken['type'], string> = {
  plain: '',
  comment: 'text-stone-400 italic',
  string: 'text-emerald-300',
  keyword: 'text-amber-300 font-medium',
  number: 'text-sky-300',
};

function tokenizeCodeLine(line: string): CodeToken[] {
  const tokens: CodeToken[] = [];
  CODE_TOKEN_REGEX.lastIndex = 0;
  let lastIdx = 0;
  let match: RegExpExecArray | null;

  while ((match = CODE_TOKEN_REGEX.exec(line)) !== null) {
    if (match.index > lastIdx) {
      tokens.push({ type: 'plain', value: line.slice(lastIdx, match.index) });
    }
    const val = match[0];
    let type: CodeToken['type'] = 'keyword';
    if (val.startsWith('//') || val.startsWith('#')) {
      type = 'comment';
    } else if (val.startsWith('"') || val.startsWith("'") || val.startsWith('`')) {
      type = 'string';
    } else if (/^\d/.test(val)) {
      type = 'number';
    }
    tokens.push({ type, value: val });
    lastIdx = CODE_TOKEN_REGEX.lastIndex;
  }

  if (lastIdx < line.length) {
    tokens.push({ type: 'plain', value: line.slice(lastIdx) });
  }
  return tokens;
}

function CodeBlock({
  lang,
  code,
  highlightQuery = '',
}: {
  lang: string;
  code: string;
  highlightQuery?: string;
}) {
  const [copied, setCopied] = useState(false);
  const { t } = useI18n();

  const handleCopy = () => {
    void navigator.clipboard?.writeText(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };

  const tokenizedLines = useMemo(
    () => code.split('\n').map((line) => tokenizeCodeLine(line)),
    [code]
  );

  return (
    <div className="gf-code-block my-2.5 w-full min-w-0 max-w-full overflow-hidden rounded-xl border border-[#2f2b28] bg-[#1e1b18] text-[#f5f0eb]">
      <div className="flex items-center justify-between border-b border-white/10 px-3 py-1.5 text-[10.5px] text-stone-400">
        <span className="font-mono uppercase tracking-wider">{lang || 'code'}</span>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-stone-300 transition-colors hover:bg-white/10 hover:text-white cursor-pointer"
        >
          {copied ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
          {copied ? t.codeCopied : t.codeCopy}
        </button>
      </div>
      <pre className="overflow-x-auto p-3 font-mono text-[12.5px] leading-relaxed">
        <code>
          {tokenizedLines.map((tokens, idx) => (
            <div key={idx} className="min-h-[1.35em]">
              {tokens.length === 0
                ? '\u00A0'
                : tokens.map((tok, ti) =>
                    tok.type === 'plain' ? (
                      <span key={ti}>
                        {highlightTextNodes(tok.value, highlightQuery, `cb_${idx}_${ti}`)}
                      </span>
                    ) : (
                      <span key={ti} className={TOKEN_CLASS[tok.type]}>
                        {highlightTextNodes(tok.value, highlightQuery, `cb_${idx}_${ti}`)}
                      </span>
                    )
                  )}
            </div>
          ))}
        </code>
      </pre>
    </div>
  );
}

function MathBlock({ expr }: { expr: string }) {
  const [copied, setCopied] = useState(false);
  const { t } = useI18n();
  const cleanExpr = expr.trim();

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(cleanExpr);
    } catch {
      try {
        const ta = document.createElement('textarea');
        ta.value = cleanExpr;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      } catch {
        return;
      }
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  };

  return (
    <div className="group relative my-2 w-full min-w-0 max-w-full rounded-xl border border-[#ece6df] bg-[#fcfaf7]">
      <div
        className="w-full overflow-x-auto overscroll-x-contain px-3 py-2.5 text-center sm:px-4 sm:py-3"
        dangerouslySetInnerHTML={{ __html: renderKatexHtml(expr, true) }}
      />
      <button
        type="button"
        onClick={() => void handleCopy()}
        title={copied ? t.latexCopied : t.latexCopy}
        aria-label={copied ? t.latexCopied : t.latexCopy}
        className="gf-math-copy-btn absolute right-2 top-2 inline-flex items-center gap-1 rounded-md border border-[#e7e0d9] bg-white/90 px-1.5 py-0.5 text-[10px] font-medium text-[#6e6760] opacity-75 transition-opacity hover:border-[#1c1917] hover:text-[#1c1917] focus:opacity-100 sm:opacity-0 sm:group-hover:opacity-100 cursor-pointer"
      >
        {copied ? <Check className="h-3 w-3 text-emerald-600" /> : <Copy className="h-3 w-3" />}
        <span>{copied ? t.latexCopied : 'LaTeX'}</span>
      </button>
    </div>
  );
}

/**
 * Renders inline Markdown + inline KaTeX math ($...$ / \(...\)) + links + strikethrough + inline code + bold/italic.
 */
function renderInlineNodes(text: string, highlightQuery = ''): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  // Order matters: display math $$..$$, inline code `..`, \(..\), $..$, [label](url), ~~del~~, **bold**, *italic*
  const tokenRegex =
    /(\$\$[\s\S]+?\$\$|`[^`\n]+`|\\\([\s\S]+?\\\)|\$(?!\s)(?:\\.|[^$\n])+?(?<!\s)\$|\[[^\]\n]+\]\([^)\s\n]+\)|~~[^~\n]+~~|\*\*[^*\n]+\*\*|\*[^*\n]+\*)/g;

  let lastIdx = 0;
  let match: RegExpExecArray | null;
  let keyCounter = 0;

  while ((match = tokenRegex.exec(text)) !== null) {
    if (match.index > lastIdx) {
      nodes.push(highlightTextNodes(text.slice(lastIdx, match.index), highlightQuery, `pt_${keyCounter}`));
    }
    const raw = match[0];
    const key = `in_${keyCounter++}`;

    if (raw.startsWith('$$') && raw.endsWith('$$')) {
      const expr = raw.slice(2, -2);
      nodes.push(
        <span
          key={key}
          title={expr.trim()}
          className="my-1 block w-full max-w-full overflow-x-auto overscroll-x-contain py-1 text-center"
          dangerouslySetInnerHTML={{ __html: renderKatexHtml(expr, true) }}
        />
      );
    } else if (raw.startsWith('\\(') && raw.endsWith('\\)')) {
      const expr = raw.slice(2, -2);
      const isLongInline = expr.trim().length > 24;
      nodes.push(
        <span
          key={key}
          title={expr.trim()}
          className={
            isLongInline
              ? 'inline-block max-w-full overflow-x-auto py-0.5 -my-0.5 align-middle'
              : 'inline-block align-baseline'
          }
          dangerouslySetInnerHTML={{ __html: renderKatexHtml(expr, false) }}
        />
      );
    } else if (raw.startsWith('$') && raw.endsWith('$')) {
      const expr = raw.slice(1, -1);
      // Avoid accidental currency formatting like "$100" when purely digits
      if (/^\d+(?:[.,]\d+)?$/.test(expr.trim())) {
        nodes.push(raw);
      } else {
        const isLongInline = expr.trim().length > 24;
        nodes.push(
          <span
            key={key}
            title={expr.trim()}
            className={
              isLongInline
                ? 'inline-block max-w-full overflow-x-auto py-0.5 -my-0.5 align-middle'
                : 'inline-block align-baseline'
            }
            dangerouslySetInnerHTML={{ __html: renderKatexHtml(expr, false) }}
          />
        );
      }
    } else if (raw.startsWith('`') && raw.endsWith('`')) {
      nodes.push(
        <code
          key={key}
          className="rounded-md border border-[#e7e0d9] bg-[#f3eeea] px-1.5 py-0.5 font-mono text-[0.86em] text-[#9a3412]"
        >
          {highlightTextNodes(raw.slice(1, -1), highlightQuery, `${key}_c`)}
        </code>
      );
    } else if (raw.startsWith('[') && raw.endsWith(')')) {
      const linkMatch = /^\[([^\]\n]+)\]\(([^)\s\n]+)\)$/.exec(raw);
      if (linkMatch) {
        const label = linkMatch[1];
        const safeHref = sanitizeMarkdownHref(linkMatch[2]);
        if (safeHref) {
          nodes.push(
            <a
              key={key}
              href={safeHref}
              target="_blank"
              rel="noopener noreferrer"
              className="text-teal-700 underline decoration-teal-700/40 underline-offset-2 transition-colors hover:text-teal-900 hover:decoration-teal-700"
            >
              {renderInlineNodes(label, highlightQuery)}
            </a>
          );
        } else {
          nodes.push(highlightTextNodes(label, highlightQuery, `${key}_l`));
        }
      } else {
        nodes.push(highlightTextNodes(raw, highlightQuery, `${key}_r`));
      }
    } else if (raw.startsWith('~~') && raw.endsWith('~~')) {
      nodes.push(
        <del key={key} className="text-[#78716c] line-through">
          {renderInlineNodes(raw.slice(2, -2), highlightQuery)}
        </del>
      );
    } else if (raw.startsWith('**') && raw.endsWith('**')) {
      nodes.push(
        <strong key={key} className="font-semibold text-[#1c1917]">
          {renderInlineNodes(raw.slice(2, -2), highlightQuery)}
        </strong>
      );
    } else if (raw.startsWith('*') && raw.endsWith('*')) {
      nodes.push(
        <em key={key} className="italic">
          {renderInlineNodes(raw.slice(1, -1), highlightQuery)}
        </em>
      );
    } else {
      nodes.push(highlightTextNodes(raw, highlightQuery, `${key}_p`));
    }

    lastIdx = tokenRegex.lastIndex;
  }

  if (lastIdx < text.length) {
    nodes.push(highlightTextNodes(text.slice(lastIdx), highlightQuery, 'tail'));
  }
  return nodes;
}

function parseTableRow(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((cell) => cell.trim());
}

function parseBlocks(markdown: string): BlockNode[] {
  const lines = markdown.replace(/\r\n?/g, '\n').split('\n');
  const blocks: BlockNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    // Fenced code block
    const fenceMatch = /^```([\w#+.-]*)\s*$/.exec(trimmed);
    if (fenceMatch) {
      const lang = fenceMatch[1] || '';
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i += 1;
      }
      if (i < lines.length) i += 1;
      blocks.push({ type: 'code', lang, code: codeLines.join('\n') });
      continue;
    }

    // Display math block $$...$$ or \[...\]
    if (trimmed.startsWith('$$') || trimmed.startsWith('\\[')) {
      const isBracket = trimmed.startsWith('\\[');
      const endToken = isBracket ? '\\]' : '$$';
      const innerStart = trimmed.slice(2);
      if (innerStart.includes(endToken) && innerStart.trim().length > 2) {
        const endPos = innerStart.lastIndexOf(endToken);
        blocks.push({ type: 'math', expr: innerStart.slice(0, endPos) });
        i += 1;
        continue;
      }
      const mathLines: string[] = [];
      if (innerStart.trim()) mathLines.push(innerStart);
      i += 1;
      while (i < lines.length && !lines[i].trim().endsWith(endToken)) {
        mathLines.push(lines[i]);
        i += 1;
      }
      if (i < lines.length) {
        const tail = lines[i].trim().slice(0, -2);
        if (tail.trim()) mathLines.push(tail);
        i += 1;
      }
      blocks.push({ type: 'math', expr: mathLines.join('\n') });
      continue;
    }

    // Horizontal rule
    if (/^(?:---+|\*\*\*+|___+)$/.test(trimmed)) {
      blocks.push({ type: 'hr' });
      i += 1;
      continue;
    }

    // Headings
    const headingMatch = /^(#{1,4})\s+(.+)$/.exec(trimmed);
    if (headingMatch) {
      blocks.push({
        type: 'heading',
        level: headingMatch[1].length as 1 | 2 | 3 | 4,
        text: headingMatch[2].trim(),
      });
      i += 1;
      continue;
    }

    // Blockquote
    if (trimmed.startsWith('>')) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ''));
        i += 1;
      }
      blocks.push({ type: 'blockquote', lines: quoteLines });
      continue;
    }

    // Markdown table
    if (
      trimmed.includes('|') &&
      i + 1 < lines.length &&
      /^\|?[\s:-]+\|[\s|:-]+$/.test(lines[i + 1].trim())
    ) {
      const headers = parseTableRow(trimmed);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && lines[i].trim().includes('|') && lines[i].trim().length > 1) {
        rows.push(parseTableRow(lines[i]));
        i += 1;
      }
      blocks.push({ type: 'table', headers, rows });
      continue;
    }

    // Task list (- [ ] / - [x])
    const taskMatch = /^[-*+]\s+\[([ xX])\]\s+(.+)$/.exec(trimmed);
    if (taskMatch) {
      const items: Array<{ checked: boolean; text: string }> = [];
      while (i < lines.length) {
        const tm = /^[-*+]\s+\[([ xX])\]\s+(.+)$/.exec(lines[i].trim());
        if (!tm) break;
        items.push({ checked: tm[1].toLowerCase() === 'x', text: tm[2] });
        i += 1;
      }
      blocks.push({ type: 'task_list', items });
      continue;
    }

    // Unordered or ordered list
    const ulMatch = /^[-*+]\s+(.+)$/.exec(trimmed);
    const olMatch = /^\d+[.)]\s+(.+)$/.exec(trimmed);
    if (ulMatch || olMatch) {
      const ordered = Boolean(olMatch);
      const items: string[] = [];
      while (i < lines.length) {
        const t = lines[i].trim();
        if (!ordered && /^[-*+]\s+\[([ xX])\]\s+(.+)$/.test(t)) break;
        const m = ordered ? /^\d+[.)]\s+(.+)$/.exec(t) : /^[-*+]\s+(.+)$/.exec(t);
        if (!m) break;
        items.push(m[1]);
        i += 1;
      }
      blocks.push({ type: 'list', ordered, items });
      continue;
    }

    // Paragraph (coalesce contiguous plain text lines)
    const paraLines: string[] = [line];
    i += 1;
    while (i < lines.length) {
      const nextTrim = lines[i].trim();
      if (
        !nextTrim ||
        nextTrim.startsWith('```') ||
        nextTrim.startsWith('$$') ||
        nextTrim.startsWith('\\[') ||
        /^(?:---+|\*\*\*+|___+)$/.test(nextTrim) ||
        /^#{1,4}\s+/.test(nextTrim) ||
        nextTrim.startsWith('>') ||
        /^[-*+]\s+/.test(nextTrim) ||
        /^\d+[.)]\s+/.test(nextTrim)
      ) {
        break;
      }
      paraLines.push(lines[i]);
      i += 1;
    }
    blocks.push({ type: 'paragraph', text: paraLines.join('\n') });
  }

  return blocks;
}

export const RichStudyText = memo(function RichStudyText({
  content,
  className = '',
  compact = false,
  highlightQuery,
}: RichStudyTextProps) {
  const blocks = useMemo(() => parseBlocks(content), [content]);
  const cleanHighlight = highlightQuery?.trim() ?? '';

  return (
    <div className={`min-w-0 w-full max-w-full break-words ${compact ? 'space-y-1.5' : 'space-y-2.5'} ${className}`}>
      {blocks.map((block, idx) => {
        switch (block.type) {
          case 'code':
            if (block.lang.trim().toLowerCase() === 'mermaid') {
              return <MermaidBlock key={idx} code={block.code} />;
            }
            return (
              <CodeBlock
                key={idx}
                lang={block.lang}
                code={block.code}
                highlightQuery={cleanHighlight}
              />
            );

          case 'math':
            return <MathBlock key={idx} expr={block.expr} />;

          case 'hr':
            return <hr key={idx} className="my-2.5 border-0 border-t border-[#e7e0d9]" />;

          case 'task_list':
            return (
              <ul key={idx} className="space-y-1.5 pl-0.5 leading-relaxed">
                {block.items.map((item, ii) => (
                  <li key={ii} className="flex items-start gap-2">
                    <span
                      aria-hidden="true"
                      className={`mt-1 flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded border ${
                        item.checked
                          ? 'border-emerald-600 bg-emerald-600 text-white'
                          : 'border-[#cfc6bd] bg-white'
                      }`}
                    >
                      {item.checked && <Check className="h-2.5 w-2.5" strokeWidth={3} />}
                    </span>
                    <span className={item.checked ? 'text-[#78716c] line-through' : ''}>
                      {renderInlineNodes(item.text, cleanHighlight)}
                    </span>
                  </li>
                ))}
              </ul>
            );

          case 'heading': {
            const sizeClass =
              block.level === 1
                ? 'text-lg font-bold tracking-tight text-[#1c1917] pt-1'
                : block.level === 2
                  ? 'text-[15.5px] font-semibold tracking-tight text-[#1c1917] pt-2 border-b border-[#efeae4] pb-1'
                  : 'text-[14px] font-semibold text-[#292524] pt-1';
            return (
              <div key={idx} className={sizeClass}>
                {renderInlineNodes(block.text, cleanHighlight)}
              </div>
            );
          }

          case 'blockquote':
            return (
              <blockquote
                key={idx}
                className="rounded-r-xl border-l-3 border-amber-600/80 bg-amber-50/55 px-3.5 py-2 text-[13.5px] leading-relaxed text-[#44403c]"
              >
                {block.lines.map((l, li) => (
                  <p key={li} className={li > 0 ? 'mt-1' : ''}>
                    {renderInlineNodes(l, cleanHighlight)}
                  </p>
                ))}
              </blockquote>
            );

          case 'list': {
            const Tag = block.ordered ? 'ol' : 'ul';
            return (
              <Tag
                key={idx}
                className={`space-y-1 pl-5 leading-relaxed ${
                  block.ordered ? 'list-decimal' : 'list-disc'
                }`}
              >
                {block.items.map((item, ii) => (
                  <li key={ii}>{renderInlineNodes(item, cleanHighlight)}</li>
                ))}
              </Tag>
            );
          }

          case 'table':
            return (
              <div
                key={idx}
                className="my-2 w-full min-w-0 max-w-full overflow-x-auto rounded-xl border border-[#e7e0d9] bg-white"
              >
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#e7e0d9] bg-[#f7f3ee]">
                      {block.headers.map((h, hi) => (
                        <th key={hi} className="px-3 py-2 font-semibold text-[#1c1917]">
                          {renderInlineNodes(h, cleanHighlight)}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {block.rows.map((row, ri) => (
                      <tr key={ri} className="border-b border-[#f0eae4] last:border-b-0">
                        {row.map((cell, ci) => (
                          <td key={ci} className="px-3 py-2 text-[#44403c]">
                            {renderInlineNodes(cell, cleanHighlight)}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );

          case 'paragraph':
            return (
              <p key={idx} className="whitespace-pre-wrap leading-relaxed">
                {renderInlineNodes(block.text, cleanHighlight)}
              </p>
            );
        }
      })}
    </div>
  );
});
