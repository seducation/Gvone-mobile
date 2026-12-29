import { useEffect, useRef, useState } from 'react';
import { Check, Palette } from 'lucide-react';
import { THEME_PRESETS, type ThemeId, type ThemePreset } from '../lib/themes';

function ThemeSwatchPreview({ preset }: { preset: ThemePreset }) {
  const { canvas, surface, elevated, text, accent } = preset.swatches;
  return (
    <div
      className="w-full h-11 rounded-lg overflow-hidden border border-black/10 dark:border-white/10 flex flex-col p-1.5 gap-1"
      style={{ backgroundColor: canvas }}
      aria-hidden="true"
    >
      <div className="flex items-center justify-between gap-1">
        <span
          className="h-2 w-8 rounded-full"
          style={{ backgroundColor: elevated }}
        />
        <span
          className="h-2 w-2 rounded-full"
          style={{ backgroundColor: accent }}
        />
      </div>
      <div
        className="flex-1 rounded-md px-1.5 flex items-center gap-1.5"
        style={{ backgroundColor: surface }}
      >
        <span
          className="h-2.5 w-2.5 rounded-full shrink-0"
          style={{ backgroundColor: accent }}
        />
        <span
          className="h-1.5 flex-1 rounded-full opacity-75"
          style={{ backgroundColor: text }}
        />
      </div>
    </div>
  );
}

interface ThemeGridProps {
  themeId: ThemeId;
  onSelectTheme: (id: ThemeId) => void;
  compact?: boolean;
}

export function ThemeGrid({ themeId, onSelectTheme, compact = false }: ThemeGridProps) {
  return (
    <div
      className={`grid ${compact ? 'grid-cols-2 gap-2' : 'grid-cols-2 sm:grid-cols-3 gap-2.5'}`}
      role="radiogroup"
      aria-label="Choose theme"
    >
      {THEME_PRESETS.map((preset) => {
        const selected = preset.id === themeId;
        return (
          <button
            key={preset.id}
            type="button"
            role="radio"
            aria-checked={selected}
            onClick={() => onSelectTheme(preset.id)}
            className={`group relative rounded-xl p-2 text-left border transition-all ${
              selected
                ? 'bg-[var(--bg-elevated)] border-[var(--accent-primary)] ring-1 ring-[var(--accent-primary)]/40'
                : 'bg-[var(--bg-surface)] border-[var(--border-subtle)] hover:bg-[var(--bg-elevated)]/70'
            }`}
          >
            <ThemeSwatchPreview preset={preset} />
            <div className="mt-2 flex items-center justify-between gap-1.5 min-w-0">
              <div className="min-w-0">
                <div className="text-[12px] font-medium text-[var(--text-primary)] truncate leading-tight">
                  {preset.name}
                </div>
                {!compact && (
                  <div className="text-[10.5px] text-[var(--text-secondary)] truncate mt-0.5">
                    {preset.description}
                  </div>
                )}
              </div>
              {selected && (
                <span
                  className="h-4 w-4 rounded-full flex items-center justify-center shrink-0"
                  style={{
                    backgroundColor: preset.swatches.accent,
                    color: preset.mode === 'dark' ? '#0F0F0F' : '#FFFFFF',
                  }}
                >
                  <Check className="h-2.5 w-2.5" strokeWidth={3} />
                </span>
              )}
            </div>
          </button>
        );
      })}
    </div>
  );
}

interface ThemePickerButtonProps {
  themeId: ThemeId;
  onSelectTheme: (id: ThemeId) => void;
  buttonClassName?: string;
  align?: 'left' | 'right';
}

export function ThemePickerButton({
  themeId,
  onSelectTheme,
  buttonClassName = 'h-9 w-9 rounded-full bg-[var(--bg-elevated)] flex items-center justify-center text-[var(--text-primary)] hover:opacity-85 transition-opacity',
  align = 'right',
}: ThemePickerButtonProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label="Choose theme"
        aria-expanded={open}
        title="Theme"
        className={buttonClassName}
      >
        <Palette className="h-4 w-4" />
      </button>

      {open && (
        <div
          className={`panel-enter absolute top-full mt-2 z-50 w-[264px] p-3 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] shadow-2xl ${
            align === 'right' ? 'right-0' : 'left-0'
          }`}
        >
          <div className="flex items-center justify-between mb-2.5 px-0.5">
            <span className="text-xs font-medium text-[var(--text-primary)]">Theme</span>
            <span className="text-[11px] text-[var(--text-secondary)]">
              {THEME_PRESETS.find((t) => t.id === themeId)?.name}
            </span>
          </div>
          <ThemeGrid
            themeId={themeId}
            compact
            onSelectTheme={(id) => {
              onSelectTheme(id);
            }}
          />
        </div>
      )}
    </div>
  );
}
