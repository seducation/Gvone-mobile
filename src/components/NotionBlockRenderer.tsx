import { useState, type ReactNode } from 'react';
import { Check, ChevronDown, ChevronRight, Copy, FileText, Info } from 'lucide-react';
import { normalizeWikiTitle, splitByWikiLinks } from '../lib/wikiLinks';

export interface WikiLinkRenderContext {
  resolvedTitles?: Set<string>;
  resolvedIds?: Set<string>;
  onNavigateWikiLink?: (target: { title: string; id?: string }) => void;
}

interface NotionBlockRendererProps extends WikiLinkRenderContext {
  text: string;
  onToggleChecklist?: (lineIdx: number, checked: boolean) => void;
}

export function toggleChecklistLine(text: string, lineIdx: number, checked: boolean): string {
  const lines = text.split('\n');
  if (lineIdx < 0 || lineIdx >= lines.length) return text;
  const line = lines[lineIdx];
  const match = line.match(/^(\s*[-*]\s*)\[([ xX])\](\s*.*)$/);
  if (!match) return text;
  lines[lineIdx] = `${match[1]}[${checked ? 'x' : ' '}]${match[3]}`;
  return lines.join('\n');
}

function renderInlineFormatting(
  text: string,
  keyPrefix: string,
  wiki?: WikiLinkRenderContext
): ReactNode[] {
  const segments = splitByWikiLinks(text);
  const nodes: ReactNode[] = [];
  let partIdx = 0;

  for (const seg of segments) {
    if (seg.type === 'link') {
      const { targetTitle, targetId, displayLabel } = seg.token;
      const isResolved = Boolean(
        (targetId && wiki?.resolvedIds?.has(targetId)) ||
          wiki?.resolvedTitles?.has(normalizeWikiTitle(targetTitle))
      );
      const key = `${keyPrefix}-wl-${partIdx++}`;
      if (wiki?.onNavigateWikiLink) {
        nodes.push(
          <button
            key={key}
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              wiki.onNavigateWikiLink?.({ title: targetTitle, id: targetId });
            }}
            title={
              isResolved
                ? `Open page "${targetTitle}"`
                : `Create page "${targetTitle}"`
            }
            className={`inline-flex items-center gap-0.5 align-baseline font-medium transition-colors cursor-pointer ${
              isResolved
                ? 'text-[var(--accent-primary)] underline decoration-[var(--accent-primary)]/40 hover:decoration-[var(--accent-primary)] underline-offset-2'
                : 'text-[var(--text-secondary)] border-b border-dashed border-[var(--border-subtle)] hover:text-[var(--accent-primary)] hover:border-[var(--accent-primary)]/60'
            }`}
          >
            <FileText className="h-[11.5px] w-[11.5px] shrink-0 opacity-75 inline" strokeWidth={1.85} />
            <span>{displayLabel}</span>
          </button>
        );
      } else {
        nodes.push(
          <span key={key} className="text-[var(--accent-primary)] font-medium">
            {displayLabel}
          </span>
        );
      }
      continue;
    }

    const chunk = seg.value;
    const pattern = /(\*\*[^*]+\*\*|\*[^*\n]+\*|`[^`\n]+`|https?:\/\/[^\s<]+)/g;
    let lastIndex = 0;
    let match: RegExpExecArray | null;

    while ((match = pattern.exec(chunk)) !== null) {
      if (match.index > lastIndex) {
        nodes.push(chunk.slice(lastIndex, match.index));
      }
      const token = match[0];
      const key = `${keyPrefix}-${partIdx++}`;
      if (token.startsWith('**') && token.endsWith('**')) {
        nodes.push(
          <strong key={key} className="font-semibold text-[var(--text-primary)]">
            {token.slice(2, -2)}
          </strong>
        );
      } else if (token.startsWith('*') && token.endsWith('*')) {
        nodes.push(
          <em key={key} className="italic">
            {token.slice(1, -1)}
          </em>
        );
      } else if (token.startsWith('`') && token.endsWith('`')) {
        nodes.push(
          <code
            key={key}
            className="px-1.5 py-0.5 rounded-md bg-black/[0.06] dark:bg-white/[0.1] font-mono text-[12.5px] text-[var(--text-primary)]"
          >
            {token.slice(1, -1)}
          </code>
        );
      } else {
        nodes.push(
          <a
            key={key}
            href={token}
            target="_blank"
            rel="noopener noreferrer"
            className="text-[var(--accent-primary)] hover:underline break-all"
          >
            {token}
          </a>
        );
      }
      lastIndex = pattern.lastIndex;
    }

    if (lastIndex < chunk.length) {
      nodes.push(chunk.slice(lastIndex));
    }
  }
  return nodes;
}

function CodeBlock({ code }: { code: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    navigator.clipboard?.writeText(code).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <div className="relative rounded-xl bg-[#181818] text-[#f1f1f1] border border-white/[0.08] overflow-hidden my-1.5">
      <button
        type="button"
        onClick={handleCopy}
        className="absolute top-2 right-2 h-7 px-2 rounded-lg bg-white/10 hover:bg-white/20 text-[11px] font-medium text-white/85 inline-flex items-center gap-1 transition-colors"
        aria-label="Copy code"
      >
        {copied ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
        <span>{copied ? 'Copied' : 'Copy'}</span>
      </button>
      <pre className="p-3 pr-20 overflow-x-auto relay-scroll text-[12.5px] font-mono leading-relaxed">
        <code>{code}</code>
      </pre>
    </div>
  );
}

function ToggleBlock({
  title,
  bodyLines,
  lineKey,
  wiki,
}: {
  title: string;
  bodyLines: string[];
  lineKey: string;
  wiki?: WikiLinkRenderContext;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="rounded-lg border border-black/[0.06] dark:border-white/[0.08] bg-black/[0.02] dark:bg-white/[0.02] my-1">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="w-full px-2.5 py-1.5 flex items-center gap-1.5 text-left text-[13.5px] font-medium text-[var(--text-primary)] hover:bg-black/[0.03] dark:hover:bg-white/[0.04] rounded-lg transition-colors"
      >
        {open ? (
          <ChevronDown className="h-3.5 w-3.5 text-[var(--text-secondary)] shrink-0" />
        ) : (
          <ChevronRight className="h-3.5 w-3.5 text-[var(--text-secondary)] shrink-0" />
        )}
        <span className="min-w-0 flex-1">{renderInlineFormatting(title, `${lineKey}-t`, wiki)}</span>
      </button>
      {open && bodyLines.length > 0 && (
        <div className="px-6 pb-2.5 pt-0.5 space-y-1 text-[13px] text-[var(--text-secondary)] whitespace-pre-wrap break-words">
          {bodyLines.map((bLine, i) => (
            <div key={`${lineKey}-b-${i}`}>{renderInlineFormatting(bLine, `${lineKey}-b-${i}`, wiki)}</div>
          ))}
        </div>
      )}
    </div>
  );
}

export function NotionBlockRenderer({
  text,
  onToggleChecklist,
  resolvedTitles,
  resolvedIds,
  onNavigateWikiLink,
}: NotionBlockRendererProps) {
  const wiki: WikiLinkRenderContext = { resolvedTitles, resolvedIds, onNavigateWikiLink };
  const lines = text.split('\n');
  const blocks: ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const rawLine = lines[i];
    const trimmed = rawLine.trim();

    // Fenced code block
    if (trimmed.startsWith('```')) {
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i += 1;
      }
      if (i < lines.length) i += 1;
      blocks.push(<CodeBlock key={`code-${i}`} code={codeLines.join('\n')} />);
      continue;
    }

    // Divider
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      blocks.push(
        <hr
          key={`hr-${i}`}
          className="my-2 border-t border-black/[0.08] dark:border-white/[0.1]"
        />
      );
      i += 1;
      continue;
    }

    // Heading 1
    if (rawLine.startsWith('# ')) {
      blocks.push(
        <h3
          key={`h1-${i}`}
          className="font-display text-[17px] font-bold tracking-tight text-[var(--text-primary)] pt-1 leading-snug"
        >
          {renderInlineFormatting(rawLine.slice(2), `h1-${i}`, wiki)}
        </h3>
      );
      i += 1;
      continue;
    }

    // Heading 2
    if (rawLine.startsWith('## ')) {
      blocks.push(
        <h4
          key={`h2-${i}`}
          className="font-display text-[15px] font-semibold tracking-tight text-[var(--text-primary)] pt-0.5 leading-snug"
        >
          {renderInlineFormatting(rawLine.slice(3), `h2-${i}`, wiki)}
        </h4>
      );
      i += 1;
      continue;
    }

    // Callout box (! text)
    if (rawLine.startsWith('! ')) {
      blocks.push(
        <div
          key={`callout-${i}`}
          className="flex items-start gap-2.5 px-3 py-2 rounded-xl bg-[var(--accent-soft)]/55 border border-[var(--accent-primary)]/20 text-[13.5px] text-[var(--text-primary)] my-1"
        >
          <Info className="h-4 w-4 text-[var(--accent-primary)] shrink-0 mt-0.5" />
          <div className="min-w-0 flex-1 break-words">
            {renderInlineFormatting(rawLine.slice(2), `callout-${i}`, wiki)}
          </div>
        </div>
      );
      i += 1;
      continue;
    }

    // Toggle block (> title + indented lines)
    if (rawLine.startsWith('> ')) {
      const title = rawLine.slice(2);
      const startIdx = i;
      const bodyLines: string[] = [];
      i += 1;
      while (i < lines.length && (lines[i].startsWith('  ') || lines[i].startsWith('\t'))) {
        bodyLines.push(lines[i].replace(/^(\t| {2})/, ''));
        i += 1;
      }
      blocks.push(
        <ToggleBlock
          key={`toggle-${startIdx}`}
          title={title}
          bodyLines={bodyLines}
          lineKey={`toggle-${startIdx}`}
          wiki={wiki}
        />
      );
      continue;
    }

    // Checklist item (- [ ] / - [x])
    const checkMatch = rawLine.match(/^(\s*[-*]\s*)\[([ xX])\]\s*(.*)$/);
    if (checkMatch) {
      const lineIndex = i;
      const checked = checkMatch[2].toLowerCase() === 'x';
      const content = checkMatch[3];
      blocks.push(
        <label
          key={`todo-${lineIndex}`}
          className={`flex items-start gap-2.5 py-0.5 text-[13.5px] leading-relaxed ${
            onToggleChecklist ? 'cursor-pointer' : 'cursor-default'
          }`}
        >
          <input
            type="checkbox"
            checked={checked}
            disabled={!onToggleChecklist}
            onChange={(e) => onToggleChecklist?.(lineIndex, e.target.checked)}
            className="mt-1 h-4 w-4 rounded accent-[var(--accent-primary)] cursor-pointer disabled:cursor-default shrink-0"
          />
          <span
            className={`min-w-0 flex-1 break-words ${
              checked
                ? 'line-through text-[var(--text-muted)] dark:text-[var(--text-secondary)]'
                : 'text-[var(--text-primary)]'
            }`}
          >
            {renderInlineFormatting(content, `todo-${lineIndex}`, wiki)}
          </span>
        </label>
      );
      i += 1;
      continue;
    }

    // Bullet item
    const bulletMatch = rawLine.match(/^\s*[-*]\s+(.*)$/);
    if (bulletMatch) {
      blocks.push(
        <div key={`ul-${i}`} className="flex items-start gap-2 pl-1 text-[13.5px] leading-relaxed">
          <span className="mt-2 h-1.5 w-1.5 rounded-full bg-[var(--text-secondary)] shrink-0" />
          <span className="min-w-0 flex-1 break-words text-[var(--text-primary)]">
            {renderInlineFormatting(bulletMatch[1], `ul-${i}`, wiki)}
          </span>
        </div>
      );
      i += 1;
      continue;
    }

    // Numbered item
    const numMatch = rawLine.match(/^\s*(\d+)\.\s+(.*)$/);
    if (numMatch) {
      blocks.push(
        <div key={`ol-${i}`} className="flex items-start gap-2 pl-1 text-[13.5px] leading-relaxed">
          <span className="font-mono text-[12px] text-[var(--text-secondary)] tabular-nums mt-0.5 shrink-0">
            {numMatch[1]}.
          </span>
          <span className="min-w-0 flex-1 break-words text-[var(--text-primary)]">
            {renderInlineFormatting(numMatch[2], `ol-${i}`, wiki)}
          </span>
        </div>
      );
      i += 1;
      continue;
    }

    // Empty line spacing
    if (!trimmed) {
      blocks.push(<div key={`sp-${i}`} className="h-1.5" />);
      i += 1;
      continue;
    }

    // Default paragraph line
    blocks.push(
      <p key={`p-${i}`} className="text-[13.5px] leading-relaxed text-[var(--text-primary)] break-words">
        {renderInlineFormatting(rawLine, `p-${i}`, wiki)}
      </p>
    );
    i += 1;
  }

  return <div className="space-y-0.5 text-left">{blocks}</div>;
}
