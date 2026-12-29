import { useEffect, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Copy,
  Database,
  Loader2,
  Mail,
  MessageSquare,
  Paperclip,
  Phone,
  ShieldCheck,
  Zap,
} from 'lucide-react';
import type { SavedProfileEntry } from '../lib/savedProfiles';
import type { ThemeId } from '../lib/themes';
import type { AppwriteConfig, TransportMode } from '../types/chat';
import { PWAInstallButton } from './PWAInstallButton';
import { ThemePickerButton } from './ThemePicker';

interface AuthScreenProps {
  mode: TransportMode;
  config: AppwriteConfig;
  appwriteReady: boolean;
  themeId: ThemeId;
  prefill?: { email?: string; phone?: string; name?: string } | null;
  savedProfiles?: SavedProfileEntry[];
  onSelectSavedProfile?: (profile: SavedProfileEntry) => void;
  onSelectTheme: (themeId: ThemeId) => void;
  onOpenSetup: () => void;
  onSwitchMode: (mode: TransportMode) => void;
  onRequestPhoneOtp: (phone: string) => Promise<{ tokenId: string }>;
  onVerifyPhoneOtp: (tokenId: string, secret: string, name?: string) => Promise<void>;
  onSignInWithPhone: (phone: string, name?: string) => Promise<void>;
  onSignIn: (email: string, password: string) => Promise<void>;
  onSignUp: (name: string, email: string, password: string) => Promise<void>;
}

const COUNTRY_CODES = [
  { code: '+91', label: 'IN (+91)' },
  { code: '+1', label: 'US/CA (+1)' },
  { code: '+44', label: 'UK (+44)' },
  { code: '+65', label: 'SG (+65)' },
  { code: '+61', label: 'AU (+61)' },
  { code: '+971', label: 'AE (+971)' },
  { code: '+49', label: 'DE (+49)' },
  { code: '+33', label: 'FR (+33)' },
  { code: '+81', label: 'JP (+81)' },
  { code: '+55', label: 'BR (+55)' },
];

export function AuthScreen({
  mode,
  config,
  appwriteReady,
  themeId,
  prefill,
  savedProfiles = [],
  onSelectSavedProfile,
  onSelectTheme,
  onOpenSetup,
  onSwitchMode,
  onRequestPhoneOtp,
  onVerifyPhoneOtp,
  onSignInWithPhone,
  onSignIn,
  onSignUp,
}: AuthScreenProps) {
  const [method, setMethod] = useState<'phone' | 'email'>('phone');
  const [authTab, setAuthTab] = useState<'signup' | 'signin'>('signup');

  // Phone state
  const [countryCode, setCountryCode] = useState('+91');
  const [phoneDigits, setPhoneDigits] = useState('');
  const [phoneName, setPhoneName] = useState('');
  const [otpTokenId, setOtpTokenId] = useState<string | null>(null);
  const [otpCode, setOtpCode] = useState('');
  const [resendCooldown, setResendCooldown] = useState(0);

  // Email state
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedHost, setCopiedHost] = useState(false);

  const copyCurrentHost = async () => {
    try {
      await navigator.clipboard.writeText(window.location.hostname);
      setCopiedHost(true);
      setTimeout(() => setCopiedHost(false), 1800);
    } catch {
      // Ignore
    }
  };

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const t = setTimeout(() => setResendCooldown((v) => v - 1), 1000);
    return () => clearTimeout(t);
  }, [resendCooldown]);

  useEffect(() => {
    if (!prefill) return;
    setError(null);
    if (prefill.email) {
      setMethod('email');
      setAuthTab('signin');
      setEmail(prefill.email);
      setPassword('');
      if (prefill.name) setName(prefill.name);
    } else if (prefill.phone) {
      setMethod('phone');
      const matched = COUNTRY_CODES.find((c) => prefill.phone!.startsWith(c.code));
      if (matched) {
        setCountryCode(matched.code);
        setPhoneDigits(prefill.phone.slice(matched.code.length).replace(/\D/g, ''));
      } else {
        setPhoneDigits(prefill.phone.replace(/\D/g, ''));
      }
      if (prefill.name) setPhoneName(prefill.name);
      setOtpTokenId(null);
      setOtpCode('');
    }
  }, [prefill]);

  const fullPhone = () => {
    const cleaned = phoneDigits.replace(/\D/g, '');
    return `${countryCode}${cleaned}`;
  };

  const resetPhoneOtp = () => {
    setOtpTokenId(null);
    setOtpCode('');
    setResendCooldown(0);
    setError(null);
  };

  const handlePhoneSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    const e164 = fullPhone();
    if (phoneDigits.replace(/\D/g, '').length < 6) {
      setError('Enter a valid mobile number.');
      return;
    }

    setLoading(true);
    try {
      if (mode === 'local') {
        await onSignInWithPhone(e164, phoneName.trim() || undefined);
        return;
      }

      if (!otpTokenId) {
        const res = await onRequestPhoneOtp(e164);
        setOtpTokenId(res.tokenId);
        setResendCooldown(30);
      } else {
        await onVerifyPhoneOtp(otpTokenId, otpCode.trim(), phoneName.trim() || undefined);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Verification failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleResendOtp = async () => {
    if (resendCooldown > 0 || loading) return;
    setError(null);
    setLoading(true);
    try {
      const res = await onRequestPhoneOtp(fullPhone());
      setOtpTokenId(res.tokenId);
      setResendCooldown(30);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not resend OTP.');
    } finally {
      setLoading(false);
    }
  };

  const handleEmailSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      if (authTab === 'signup') {
        await onSignUp(name, email, password);
      } else {
        await onSignIn(email, password);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-dvh w-full bg-[var(--bg-canvas)] flex flex-col pt-safe pb-safe">
      <div className="relative z-10 flex-1 flex flex-col max-w-5xl w-full mx-auto px-4 sm:px-6 py-4 sm:py-10">
        <header className="flex items-center justify-between gap-3 mb-5 sm:mb-10 pb-3 sm:pb-4 border-b border-black/[0.06] dark:border-white/[0.06]">
          <div className="flex items-center gap-2.5 text-[var(--text-primary)] dark:text-[var(--text-primary)] whitespace-nowrap shrink-0">
            <img
              src="./pwa-192x192.png"
              alt="Gvone"
              className="h-9 w-9 rounded-xl object-cover border border-white/10"
            />
            <span className="font-display text-lg font-bold tracking-tight">Gvone</span>
          </div>

          <div className="flex items-center gap-2">
            <PWAInstallButton compact />
            <button
              type="button"
              onClick={onOpenSetup}
              className="px-3.5 py-2 text-xs font-medium rounded-lg bg-[var(--bg-surface)] border border-black/[0.08] dark:border-white/[0.08] hover:bg-[var(--bg-elevated)] dark:hover:bg-[var(--bg-elevated)] text-[var(--text-primary)] dark:text-[var(--text-primary)] transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Database className="h-3.5 w-3.5" />
              {appwriteReady ? 'Appwrite settings' : 'Connect Appwrite'}
            </button>
            <ThemePickerButton
              themeId={themeId}
              onSelectTheme={onSelectTheme}
              buttonClassName="h-9 w-9 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] hover:bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] flex items-center justify-center transition-colors"
            />
          </div>
        </header>

        <div className="flex-1 flex items-center justify-center">
          <div className="w-full bg-[var(--bg-surface)] rounded-2xl shadow-xl border border-[var(--border-subtle)] overflow-hidden grid grid-cols-1 lg:grid-cols-12 items-stretch">
            {/* Left Intro Panel */}
            <div className="lg:col-span-6 p-8 sm:p-10 bg-[var(--bg-surface)] dark:bg-[var(--bg-canvas)] border-b lg:border-b-0 lg:border-r border-[var(--border-subtle)] flex flex-col justify-between gap-8">
              <div className="space-y-4">
                <h1
                  className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-[var(--text-primary)] dark:text-[var(--text-primary)] leading-[1.15]"
                  style={{ textWrap: 'balance' }}
                >
                  Fast, real-time messaging built for Appwrite.
                </h1>
                <p className="text-[15px] text-[var(--text-secondary)] dark:text-[var(--text-secondary)] leading-relaxed max-w-md">
                  Sign in with your mobile number or email to send direct and group messages, reply with quotes, react, record voice notes, and share media live.
                </p>
              </div>

              <div className="space-y-4">
                <div className="flex items-start gap-3">
                  <Zap className="h-4.5 w-4.5 text-[var(--accent-primary)] dark:text-[var(--accent-primary)] shrink-0 mt-0.5" />
                  <div>
                    <div className="text-sm font-semibold text-[var(--text-primary)] dark:text-[var(--text-primary)]">
                      Live sync & read receipts
                    </div>
                    <p className="text-xs text-[var(--text-muted)] dark:text-[var(--text-secondary)]">
                      Optimistic message delivery with single, double, and blue read ticks.
                    </p>
                  </div>
                </div>
                <div className="flex items-start gap-3">
                  <Paperclip className="h-4.5 w-4.5 text-[var(--accent-primary)] dark:text-[var(--accent-primary)] shrink-0 mt-0.5" />
                  <div>
                    <div className="text-sm font-semibold text-[var(--text-primary)] dark:text-[var(--text-primary)]">
                      Media, files & voice notes
                    </div>
                    <p className="text-xs text-[var(--text-muted)] dark:text-[var(--text-secondary)]">
                      Upload straight to your Appwrite Storage bucket and preview inline.
                    </p>
                  </div>
                </div>
                <div className="flex items-start gap-3">
                  <ShieldCheck className="h-4.5 w-4.5 text-[var(--accent-primary)] dark:text-[var(--accent-primary)] shrink-0 mt-0.5" />
                  <div>
                    <div className="text-sm font-semibold text-[var(--text-primary)] dark:text-[var(--text-primary)]">
                      Mobile OTP or Email sign-in
                    </div>
                    <p className="text-xs text-[var(--text-muted)] dark:text-[var(--text-secondary)]">
                      Verified phone token login via Appwrite SMS or email/password auth.
                    </p>
                  </div>
                </div>
              </div>

              <div className="pt-4 border-t border-[var(--border-subtle)] dark:border-white/[0.08] text-xs text-[var(--text-muted)] dark:text-[var(--text-secondary)] flex items-center justify-between gap-2">
                <span className="truncate">
                  {mode === 'appwrite'
                    ? `Appwrite · ${config.projectId || 'Not configured'}`
                    : 'Local WebSocket server · Ready for multi-tab chat'}
                </span>
              </div>
            </div>

            {/* Right Auth Form */}
            <div className="lg:col-span-6 p-8 sm:p-10 flex flex-col justify-center">
              {/* Saved profiles quick-switch strip */}
              {savedProfiles.length > 0 && onSelectSavedProfile && (
                <div className="mb-5 space-y-2">
                  <div className="text-[11px] font-medium text-[var(--text-muted)] dark:text-[var(--text-secondary)]">
                    Switch to a saved profile
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {savedProfiles.slice(0, 4).map((p) => (
                      <button
                        key={`${p.mode}-${p.id}`}
                        type="button"
                        onClick={() => onSelectSavedProfile(p)}
                        className="px-3 py-1.5 rounded-full bg-[var(--bg-elevated)] dark:bg-[var(--bg-elevated)] hover:bg-[var(--bg-elevated)] dark:hover:bg-[var(--bg-elevated)] text-xs font-medium text-[var(--text-primary)] dark:text-[var(--text-primary)] transition-colors max-w-full truncate"
                      >
                        {p.name}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Backend Switcher */}
              <div className="flex items-center gap-1 p-1 rounded-lg bg-[var(--bg-elevated)] dark:bg-[var(--bg-elevated)] mb-5">
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    resetPhoneOtp();
                    if (!appwriteReady) onOpenSetup();
                    else onSwitchMode('appwrite');
                  }}
                  className={`flex-1 py-2 px-3 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                    mode === 'appwrite'
                      ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] dark:text-[var(--text-primary)] shadow-sm'
                      : 'text-[var(--text-secondary)] dark:text-[var(--text-secondary)] hover:text-[var(--text-primary)] dark:hover:text-[var(--text-primary)]'
                  }`}
                >
                  Appwrite Cloud
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    resetPhoneOtp();
                    onSwitchMode('local');
                  }}
                  className={`flex-1 py-2 px-3 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                    mode === 'local'
                      ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] dark:text-[var(--text-primary)] shadow-sm'
                      : 'text-[var(--text-secondary)] dark:text-[var(--text-secondary)] hover:text-[var(--text-primary)] dark:hover:text-[var(--text-primary)]'
                  }`}
                >
                  Local WebSocket Room
                </button>
              </div>

              {/* Login Method Tabs: Mobile Number | Email */}
              <div className="flex items-center gap-6 border-b border-[var(--border-subtle)] dark:border-white/[0.08] mb-6">
                <button
                  type="button"
                  onClick={() => {
                    setMethod('phone');
                    setError(null);
                  }}
                  className={`pb-2.5 text-sm font-semibold border-b-2 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap ${
                    method === 'phone'
                      ? 'border-[var(--accent-primary)] dark:border-[var(--accent-primary)] text-[var(--accent-primary)] dark:text-[var(--accent-primary)]'
                      : 'border-transparent text-[var(--text-muted)] dark:text-[var(--text-secondary)]'
                  }`}
                >
                  <Phone className="h-3.5 w-3.5" />
                  Mobile number
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMethod('email');
                    setError(null);
                  }}
                  className={`pb-2.5 text-sm font-semibold border-b-2 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap ${
                    method === 'email'
                      ? 'border-[var(--accent-primary)] dark:border-[var(--accent-primary)] text-[var(--accent-primary)] dark:text-[var(--accent-primary)]'
                      : 'border-transparent text-[var(--text-muted)] dark:text-[var(--text-secondary)]'
                  }`}
                >
                  <Mail className="h-3.5 w-3.5" />
                  Email
                </button>
              </div>

              {method === 'phone' ? (
                <form onSubmit={handlePhoneSubmit} className="space-y-4">
                  {!otpTokenId ? (
                    <>
                      <div>
                        <label
                          htmlFor="relay-phone"
                          className="block text-xs font-medium text-[var(--text-secondary)] dark:text-[var(--text-secondary)] mb-1.5"
                        >
                          Mobile number
                        </label>
                        <div className="flex gap-2">
                          <select
                            aria-label="Country code"
                            value={countryCode}
                            onChange={(e) => setCountryCode(e.target.value)}
                            className="w-[118px] shrink-0 px-2.5 py-2.5 text-sm font-mono rounded-lg bg-[var(--bg-elevated)] dark:bg-[var(--bg-elevated)] text-[var(--text-primary)] dark:text-[var(--text-primary)] border border-transparent focus:border-[var(--accent-primary)] dark:focus:border-[var(--accent-primary)] outline-none"
                          >
                            {COUNTRY_CODES.map((c) => (
                              <option key={c.code} value={c.code}>
                                {c.label}
                              </option>
                            ))}
                          </select>
                          <input
                            id="relay-phone"
                            type="tel"
                            required
                            inputMode="tel"
                            value={phoneDigits}
                            onChange={(e) => setPhoneDigits(e.target.value.replace(/[^\d\s-]/g, ''))}
                            placeholder="98765 43210"
                            autoComplete="tel-national"
                            className="flex-1 min-w-0 px-3.5 py-2.5 text-sm font-mono tabular-nums rounded-lg bg-[var(--bg-elevated)] dark:bg-[var(--bg-elevated)] text-[var(--text-primary)] dark:text-[var(--text-primary)] placeholder-[#6E7781] dark:placeholder-[#6E7681] border border-transparent focus:border-[var(--accent-primary)] dark:focus:border-[var(--accent-primary)] outline-none"
                          />
                        </div>
                      </div>

                      <div>
                        <label
                          htmlFor="relay-phone-name"
                          className="block text-xs font-medium text-[var(--text-secondary)] dark:text-[var(--text-secondary)] mb-1.5"
                        >
                          Display name {mode === 'appwrite' ? '(optional for existing users)' : ''}
                        </label>
                        <input
                          id="relay-phone-name"
                          type="text"
                          value={phoneName}
                          onChange={(e) => setPhoneName(e.target.value)}
                          placeholder="Alex Rivera"
                          autoComplete="name"
                          className="w-full px-3.5 py-2.5 text-sm rounded-lg bg-[var(--bg-elevated)] dark:bg-[var(--bg-elevated)] text-[var(--text-primary)] dark:text-[var(--text-primary)] placeholder-[#6E7781] dark:placeholder-[#6E7681] border border-transparent focus:border-[var(--accent-primary)] dark:focus:border-[var(--accent-primary)] outline-none"
                        />
                      </div>
                    </>
                  ) : (
                    <div className="space-y-4">
                      <button
                        type="button"
                        onClick={resetPhoneOtp}
                        className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--accent-primary)] dark:text-[var(--accent-primary)] hover:underline"
                      >
                        <ArrowLeft className="h-3.5 w-3.5" />
                        Change number ({fullPhone()})
                      </button>

                      <div>
                        <label
                          htmlFor="relay-otp"
                          className="block text-xs font-medium text-[var(--text-secondary)] dark:text-[var(--text-secondary)] mb-1.5"
                        >
                          6-digit verification code
                        </label>
                        <input
                          id="relay-otp"
                          type="text"
                          required
                          autoFocus
                          inputMode="numeric"
                          maxLength={8}
                          value={otpCode}
                          onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, ''))}
                          placeholder="••••••"
                          autoComplete="one-time-code"
                          className="w-full px-4 py-3 text-center text-lg tracking-[0.45em] font-mono tabular-nums rounded-lg bg-[var(--bg-elevated)] dark:bg-[var(--bg-elevated)] text-[var(--text-primary)] dark:text-[var(--text-primary)] border border-transparent focus:border-[var(--accent-primary)] dark:focus:border-[var(--accent-primary)] outline-none"
                        />
                      </div>

                      <div className="flex items-center justify-between text-xs text-[var(--text-muted)] dark:text-[var(--text-secondary)]">
                        <span>SMS sent to {fullPhone()}</span>
                        <button
                          type="button"
                          onClick={handleResendOtp}
                          disabled={resendCooldown > 0 || loading}
                          className="font-medium text-[var(--accent-primary)] dark:text-[var(--accent-primary)] hover:underline disabled:opacity-50 disabled:no-underline tabular-nums"
                        >
                          {resendCooldown > 0 ? `Resend in ${resendCooldown}s` : 'Resend code'}
                        </button>
                      </div>
                    </div>
                  )}

                  {error && (
                    <div className="text-xs text-red-700 dark:text-red-300 bg-red-500/10 rounded-lg px-3 py-2.5 leading-relaxed space-y-2">
                      <p>{error}</p>
                      {/CORS|Web platform|hostname/i.test(error) && (
                        <button
                          type="button"
                          onClick={copyCurrentHost}
                          className="inline-flex items-center gap-1.5 font-mono text-[11px] font-medium px-2.5 py-1 rounded bg-white/70 dark:bg-black/25 hover:bg-white dark:hover:bg-black/40 transition-colors"
                        >
                          {copiedHost ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                          {copiedHost ? 'Copied hostname' : `Copy ${window.location.hostname}`}
                        </button>
                      )}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full py-2.5 px-4 rounded-lg bg-[var(--accent-primary)] hover:opacity-90 dark:bg-[var(--accent-primary)] dark:hover:opacity-90 text-white dark:text-[var(--accent-primary-ink)] text-sm font-semibold transition-colors flex items-center justify-center gap-2 disabled:opacity-60"
                  >
                    {loading ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <>
                        <span>
                          {mode === 'local'
                            ? 'Continue to Gvone'
                            : otpTokenId
                            ? 'Verify & sign in'
                            : 'Send OTP code'}
                        </span>
                        <ArrowRight className="h-4 w-4" />
                      </>
                    )}
                  </button>
                </form>
              ) : (
                <form onSubmit={handleEmailSubmit} className="space-y-4">
                  <div className="flex items-center gap-2 text-xs mb-1">
                    <button
                      type="button"
                      onClick={() => {
                        setAuthTab('signup');
                        setError(null);
                      }}
                      className={`px-3 py-1 rounded-md font-medium transition-colors ${
                        authTab === 'signup'
                          ? 'bg-[#E7FCE3] dark:bg-[var(--accent-soft)] text-[var(--accent-primary)] dark:text-[var(--accent-primary)]'
                          : 'text-[var(--text-muted)] dark:text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] dark:hover:bg-[var(--bg-elevated)]'
                      }`}
                    >
                      Create account
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAuthTab('signin');
                        setError(null);
                      }}
                      className={`px-3 py-1 rounded-md font-medium transition-colors ${
                        authTab === 'signin'
                          ? 'bg-[#E7FCE3] dark:bg-[var(--accent-soft)] text-[var(--accent-primary)] dark:text-[var(--accent-primary)]'
                          : 'text-[var(--text-muted)] dark:text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] dark:hover:bg-[var(--bg-elevated)]'
                      }`}
                    >
                      Sign in
                    </button>
                  </div>

                  {authTab === 'signup' && (
                    <div>
                      <label
                        htmlFor="relay-name"
                        className="block text-xs font-medium text-[var(--text-secondary)] dark:text-[var(--text-secondary)] mb-1.5"
                      >
                        Display name
                      </label>
                      <input
                        id="relay-name"
                        type="text"
                        required
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="Alex Rivera"
                        autoComplete="name"
                        className="w-full px-3.5 py-2.5 text-sm rounded-lg bg-[var(--bg-elevated)] dark:bg-[var(--bg-elevated)] text-[var(--text-primary)] dark:text-[var(--text-primary)] placeholder-[#6E7781] dark:placeholder-[#6E7681] border border-transparent focus:border-[var(--accent-primary)] dark:focus:border-[var(--accent-primary)] outline-none"
                      />
                    </div>
                  )}

                  <div>
                    <label
                      htmlFor="relay-email"
                      className="block text-xs font-medium text-[var(--text-secondary)] dark:text-[var(--text-secondary)] mb-1.5"
                    >
                      Email address
                    </label>
                    <input
                      id="relay-email"
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="alex@example.com"
                      autoComplete="email"
                      className="w-full px-3.5 py-2.5 text-sm rounded-lg bg-[var(--bg-elevated)] dark:bg-[var(--bg-elevated)] text-[var(--text-primary)] dark:text-[var(--text-primary)] placeholder-[#6E7781] dark:placeholder-[#6E7681] border border-transparent focus:border-[var(--accent-primary)] dark:focus:border-[var(--accent-primary)] outline-none"
                    />
                  </div>

                  {mode === 'appwrite' && (
                    <div>
                      <label
                        htmlFor="relay-password"
                        className="block text-xs font-medium text-[var(--text-secondary)] dark:text-[var(--text-secondary)] mb-1.5"
                      >
                        Password
                      </label>
                      <input
                        id="relay-password"
                        type="password"
                        required
                        minLength={8}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="At least 8 characters"
                        autoComplete={authTab === 'signup' ? 'new-password' : 'current-password'}
                        className="w-full px-3.5 py-2.5 text-sm rounded-lg bg-[var(--bg-elevated)] dark:bg-[var(--bg-elevated)] text-[var(--text-primary)] dark:text-[var(--text-primary)] placeholder-[#6E7781] dark:placeholder-[#6E7681] border border-transparent focus:border-[var(--accent-primary)] dark:focus:border-[var(--accent-primary)] outline-none"
                      />
                    </div>
                  )}

                  {error && (
                    <div className="text-xs text-red-700 dark:text-red-300 bg-red-500/10 rounded-lg px-3 py-2.5 leading-relaxed space-y-2">
                      <p>{error}</p>
                      {/CORS|Web platform|hostname/i.test(error) && (
                        <button
                          type="button"
                          onClick={copyCurrentHost}
                          className="inline-flex items-center gap-1.5 font-mono text-[11px] font-medium px-2.5 py-1 rounded bg-white/70 dark:bg-black/25 hover:bg-white dark:hover:bg-black/40 transition-colors"
                        >
                          {copiedHost ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                          {copiedHost ? 'Copied hostname' : `Copy ${window.location.hostname}`}
                        </button>
                      )}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full py-2.5 px-4 rounded-lg bg-[var(--accent-primary)] hover:opacity-90 dark:bg-[var(--accent-primary)] dark:hover:opacity-90 text-white dark:text-[var(--accent-primary-ink)] text-sm font-semibold transition-colors flex items-center justify-center gap-2 disabled:opacity-60"
                  >
                    {loading ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <>
                        <span>{authTab === 'signup' ? 'Continue to Gvone' : 'Sign in'}</span>
                        <ArrowRight className="h-4 w-4" />
                      </>
                    )}
                  </button>
                </form>
              )}

              <p className="mt-5 text-xs text-[var(--text-muted)] dark:text-[var(--text-secondary)] leading-relaxed">
                {mode === 'appwrite'
                  ? method === 'phone'
                    ? 'Uses Appwrite Phone OTP (createPhoneToken). Enable an SMS provider in your Appwrite console for SMS delivery, or switch to Email.'
                    : 'Authenticates directly with your Appwrite project email & password auth.'
                  : 'Local room runs on this server’s WebSocket relay — open a second browser tab with another mobile number or email to chat live.'}
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
