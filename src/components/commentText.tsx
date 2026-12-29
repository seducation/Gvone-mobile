import { useState } from 'react';
import { Heart } from 'lucide-react';
import { getAvatarColorClass, getInitials } from '../lib/appwriteConfig';

const TRUNCATE_CHAR_LIMIT = 240;
const TRUNCATE_LINE_LIMIT = 4;
const TIMESTAMP_PATTERN = /\b(\d{1,2}:\d{2}(?::\d{2})?)\b/g;

export function toHandle(name: string): string {
  const cleaned = (name || 'user')
    .trim()
    .replace(/\s+/g, '')
    .replace(/[^a-zA-Z0-9._-]/g, '');
  return `@${cleaned || 'user'}`;
}

export function formatRelativeAge(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const diffSec = Math.max(0, Math.floor((Date.now() - date.getTime()) / 1000));
  if (diffSec < 60) return 'just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 7) return `${diffDay}d ago`;
  if (diffDay < 30) return `${Math.floor(diffDay / 7)} wk ago`;
  if (diffDay < 365) return `${Math.floor(diffDay / 30)} mo ago`;
  return `${Math.floor(diffDay / 365)}y ago`;
}

export function computeTruncatedText(text: string): { truncated: string; isTruncated: boolean } {
  const lines = text.split('\n');
  if (text.length <= TRUNCATE_CHAR_LIMIT && lines.length <= TRUNCATE_LINE_LIMIT) {
    return { truncated: text, isTruncated: false };
  }
  let candidate =
    lines.length > TRUNCATE_LINE_LIMIT ? lines.slice(0, TRUNCATE_LINE_LIMIT).join('\n') : text;
  if (candidate.length > TRUNCATE_CHAR_LIMIT) {
    const sliced = candidate.slice(0, TRUNCATE_CHAR_LIMIT);
    const lastSpace = sliced.lastIndexOf(' ');
    candidate = lastSpace > TRUNCATE_CHAR_LIMIT * 0.7 ? sliced.slice(0, lastSpace) : sliced;
  }
  return { truncated: candidate.trimEnd(), isTruncated: true };
}

function TimestampPill({ value }: { value: string }) {
  const [copied, setCopied] = useState(false);

  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        navigator.clipboard?.writeText(value).catch(() => {});
        setCopied(true);
        window.setTimeout(() => setCopied(false), 1200);
      }}
      title={copied ? 'Copied' : `Copy timestamp ${value}`}
      className="inline-flex items-center px-1.5 py-[1px] mx-[1px] rounded bg-[var(--accent-soft)] dark:bg-[var(--accent-soft)] text-[var(--accent-primary)] dark:text-[var(--accent-primary)] text-[13px] leading-[1.35] font-medium tabular-nums align-baseline hover:opacity-85 transition-opacity cursor-pointer"
    >
      {copied ? `${value} ✓` : value}
    </button>
  );
}

export function renderTextWithTimestamps(text: string, keyPrefix: string) {
  const parts = text.split(TIMESTAMP_PATTERN);
  return parts.map((part, idx) => {
    if (idx % 2 === 1) {
      return <TimestampPill key={`${keyPrefix}-ts-${idx}`} value={part} />;
    }
    return <span key={`${keyPrefix}-tx-${idx}`}>{part}</span>;
  });
}

export function CreatorHeartBadge({
  src,
  name,
  seed,
  active,
  ringClassName = 'ring-[var(--bg-canvas)]',
}: {
  src?: string;
  name: string;
  seed: string;
  active: boolean;
  ringClassName?: string;
}) {
  const [failed, setFailed] = useState(false);
  const colorClass = getAvatarColorClass(seed || name);

  return (
    <span className="relative inline-flex items-center justify-center shrink-0">
      {src && !failed ? (
        <img
          src={src}
          alt={name}
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="h-5 w-5 rounded-full object-cover bg-[var(--bg-elevated)] dark:bg-[var(--bg-elevated)]"
        />
      ) : (
        <span
          className={`h-5 w-5 rounded-full flex items-center justify-center text-[9px] font-semibold ${colorClass}`}
          aria-hidden="true"
        >
          {getInitials(name).slice(0, 1)}
        </span>
      )}
      <span
        className={`absolute -bottom-1 -right-1 h-3 w-3 rounded-full flex items-center justify-center ring-[1.5px] ${ringClassName} ${
          active ? 'bg-[#FF0033]' : 'bg-[#606060] dark:bg-[#444444]'
        }`}
      >
        <Heart className="h-2 w-2 text-white fill-white" strokeWidth={2} />
      </span>
    </span>
  );
}
