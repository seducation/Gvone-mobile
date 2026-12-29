import React, { useState } from 'react';
import { Download, Share, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  className?: string;
  compact?: boolean;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  className,
  compact = false,
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  const baseClass =
    className ||
    (compact
      ? 'h-9 px-3 rounded-full bg-[var(--bg-elevated)] text-[var(--text-primary)] hover:opacity-85 transition-opacity inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap shrink-0'
      : 'h-9 px-3.5 rounded-lg bg-[var(--accent-primary)] text-white hover:opacity-90 transition-opacity inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap shrink-0');

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => {
          void install();
        }}
        className={baseClass}
        aria-label="Install Gvone"
        title="Install Gvone"
      >
        <Download className="h-3.5 w-3.5" />
        <span className={compact ? 'hidden sm:inline' : ''}>Install app</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className={baseClass}
          aria-label="Install Gvone on iOS"
          title="Install Gvone"
        >
          <Download className="h-3.5 w-3.5" />
          <span className={compact ? 'hidden sm:inline' : ''}>Install app</span>
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
            <div className="w-full max-w-sm rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-5 shadow-2xl text-[var(--text-primary)]">
              <div className="flex items-start justify-between gap-3">
                <h3 className="text-base font-semibold">Install Gvone</h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  className="h-7 w-7 rounded-full hover:bg-[var(--bg-elevated)] flex items-center justify-center text-[var(--text-secondary)]"
                  aria-label="Close"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <p className="mt-2.5 text-sm text-[var(--text-secondary)] leading-relaxed">
                1. Tap the <Share className="inline h-3.5 w-3.5 -mt-0.5 mx-0.5" />{' '}
                <strong className="text-[var(--text-primary)]">Share</strong> button in Safari.
                <br />
                2. Scroll down and tap{' '}
                <strong className="text-[var(--text-primary)]">Add to Home Screen</strong>.
              </p>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-4 w-full h-9 rounded-lg bg-[var(--bg-elevated)] text-sm font-medium text-[var(--text-primary)] hover:opacity-90 transition-opacity"
              >
                Got it
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};
