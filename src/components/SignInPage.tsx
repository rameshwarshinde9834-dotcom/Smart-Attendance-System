import React, { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  HelpCircle,
  Lock,
  LogIn,
  Mail,
  ShieldCheck,
  UserCheck,
  X,
} from 'lucide-react';
import { ASSET_CREST_LOGO } from '../assets/branding';
import { useAttendance } from '../store/AttendanceContext';

export function SignInPage() {
  const {
    institution,
    signIn,
    recoverCredential,
    confirmRecovery,
    sessionExpiredNotice,
    dismissSessionExpiredNotice,
    failedAttempts,
  } = useAttendance();

  const [portalRoleHint, setPortalRoleHint] = useState<'faculty' | 'admin'>('faculty');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberDevice, setRememberDevice] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [recoveryOpen, setRecoveryOpen] = useState(false);
  const [recoveryMode, setRecoveryMode] = useState<'request' | 'confirm'>('request');
  const [recoveryEmail, setRecoveryEmail] = useState('');
  const [recoveryToken, setRecoveryToken] = useState('');
  const [recoveryNewPassword, setRecoveryNewPassword] = useState('');
  const [recoveryFeedback, setRecoveryFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [isRecovering, setIsRecovering] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);

  const handleRoleSwitch = (role: 'faculty' | 'admin') => {
    setPortalRoleHint(role);
    setErrorMsg(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    setErrorMsg(null);
    dismissSessionExpiredNotice();
    setIsSubmitting(true);

    try {
      const res = await signIn(email, password, rememberDevice);
      if (!res.ok) {
        setErrorMsg(res.error ?? 'Authentication failed.');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRecoverySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isRecovering) return;
    setIsRecovering(true);
    setRecoveryFeedback(null);
    try {
      if (recoveryMode === 'request') {
        const res = await recoverCredential(recoveryEmail);
        if (res.ok) {
          setRecoveryFeedback({ ok: true, text: res.data ?? 'Recovery request logged.' });
        } else {
          setRecoveryFeedback({ ok: false, text: res.error ?? 'Unable to initiate recovery.' });
        }
      } else {
        const res = await confirmRecovery(recoveryToken, recoveryNewPassword);
        if (res.ok) {
          setRecoveryFeedback({
            ok: true,
            text: res.data ?? 'Password updated. You may now sign in with your new password.',
          });
          setRecoveryToken('');
          setRecoveryNewPassword('');
        } else {
          setRecoveryFeedback({ ok: false, text: res.error ?? 'Unable to confirm recovery.' });
        }
      }
    } finally {
      setIsRecovering(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col justify-between bg-surface-container-low text-on-background">
      {/* Top Header */}
      <header className="w-full py-5 px-6 sm:px-8 flex justify-between items-center max-w-7xl mx-auto">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-surface-container-lowest border border-outline-variant overflow-hidden flex items-center justify-center shrink-0">
            <img
              src={ASSET_CREST_LOGO}
              alt="University Crest"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          </div>
          <span className="font-display text-lg sm:text-xl font-bold text-primary whitespace-nowrap">
            {institution.name}
          </span>
        </div>

        <button
          type="button"
          onClick={() => setHelpOpen(true)}
          className="inline-flex items-center gap-2 text-sm font-medium text-on-surface-variant hover:text-primary transition-colors whitespace-nowrap shrink-0"
        >
          <HelpCircle className="w-4 h-4 text-outline" />
          <span>Need Assistance?</span>
        </button>
      </header>

      {/* Main Centered Sign-In Card */}
      <main className="flex-1 flex items-center justify-center px-4 py-8">
        <div className="w-full max-w-md bg-surface-container-lowest rounded-xl border border-outline-variant shadow-sm p-6 sm:p-8 space-y-6">
          <div className="space-y-1.5 text-center">
            <h1 className="font-display text-2xl font-bold text-on-surface tracking-tight">
              Institutional Sign-In
            </h1>
            <p className="text-sm text-on-surface-variant">
              Enter your provisioned credentials to access your role workspace.
            </p>
          </div>

          {sessionExpiredNotice && (
            <div
              role="alert"
              className="p-3.5 rounded-lg bg-warning-container border border-amber-300 text-on-warning-container text-sm flex items-start gap-2.5"
            >
              <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
              <div className="flex-1">
                <p className="font-semibold">Session expired due to inactivity</p>
                <p className="text-xs mt-0.5">
                  Please sign in again to continue. No unsaved attendance was submitted.
                </p>
              </div>
              <button
                type="button"
                onClick={dismissSessionExpiredNotice}
                aria-label="Dismiss notice"
                className="text-on-warning-container/80 hover:text-on-warning-container"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* Portal Role Switcher */}
          <div
            role="tablist"
            aria-label="Portal role selector"
            className="bg-surface-container-low p-1 rounded-lg flex gap-1 border border-outline-variant"
          >
            <button
              type="button"
              role="tab"
              aria-selected={portalRoleHint === 'faculty'}
              onClick={() => handleRoleSwitch('faculty')}
              className={`flex-1 py-2 px-3 text-sm font-medium rounded-md transition-colors flex items-center justify-center gap-2 whitespace-nowrap ${
                portalRoleHint === 'faculty'
                  ? 'bg-surface-container-lowest text-primary shadow-sm'
                  : 'text-on-surface-variant hover:text-on-surface'
              }`}
            >
              <UserCheck className="w-4 h-4" />
              <span>Faculty Portal</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={portalRoleHint === 'admin'}
              onClick={() => handleRoleSwitch('admin')}
              className={`flex-1 py-2 px-3 text-sm font-medium rounded-md transition-colors flex items-center justify-center gap-2 whitespace-nowrap ${
                portalRoleHint === 'admin'
                  ? 'bg-surface-container-lowest text-primary shadow-sm'
                  : 'text-on-surface-variant hover:text-on-surface'
              }`}
            >
              <ShieldCheck className="w-4 h-4" />
              <span>Administrator</span>
            </button>
          </div>

          <form onSubmit={handleSubmit} noValidate className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="signin-email" className="block text-sm font-medium text-on-surface">
                Email or Employee ID
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-outline absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="signin-email"
                  type="text"
                  autoComplete="username"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder={
                    portalRoleHint === 'admin'
                      ? 'EMP-ADM-01 or registrar@college.edu'
                      : 'FAC-101 or faculty@college.edu'
                  }
                  className="w-full pl-9 pr-3 py-2.5 bg-surface-container-lowest border border-outline-variant rounded-lg text-sm text-on-surface placeholder:text-outline focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary transition-colors"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label htmlFor="signin-password" className="block text-sm font-medium text-on-surface">
                  Password
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setRecoveryEmail(email);
                    setRecoveryFeedback(null);
                    setRecoveryOpen(true);
                  }}
                  className="text-xs font-medium text-primary hover:underline"
                >
                  Forgot password?
                </button>
              </div>
              <div className="relative">
                <Lock className="w-4 h-4 text-outline absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="signin-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter password"
                  className="w-full pl-9 pr-10 py-2.5 bg-surface-container-lowest border border-outline-variant rounded-lg text-sm text-on-surface placeholder:text-outline focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary transition-colors"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-outline hover:text-on-surface"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {errorMsg && (
              <div
                role="alert"
                className="p-3 rounded-lg bg-error-container text-on-error-container text-xs flex items-start gap-2"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <div>
                  <p>{errorMsg}</p>
                  {failedAttempts > 0 && failedAttempts < 5 && (
                    <p className="mt-1 opacity-80 tabular-nums">
                      Failed attempts: {failedAttempts} of 5 before temporary rate-limit.
                    </p>
                  )}
                </div>
              </div>
            )}

            <div className="flex items-center justify-between py-1">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={rememberDevice}
                  onChange={(e) => setRememberDevice(e.target.checked)}
                  className="w-4 h-4 text-primary border-outline-variant rounded focus:ring-primary"
                />
                <span className="text-sm text-on-surface-variant select-none">
                  Remember this device
                </span>
              </label>
            </div>

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full py-2.5 px-4 bg-primary text-on-primary text-sm font-medium rounded-lg hover:bg-primary-container disabled:opacity-60 disabled:cursor-not-allowed transition-colors flex items-center justify-center gap-2 shadow-sm whitespace-nowrap"
            >
              <LogIn className="w-4 h-4" />
              <span>{isSubmitting ? 'Signing In...' : 'Secure Sign-In'}</span>
            </button>
          </form>

          <div className="pt-4 border-t border-outline-variant text-center space-y-1">
            <p className="text-xs text-on-surface-variant flex items-center justify-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-on-tertiary-fixed-variant" />
              <span>Role-scoped access enforced for {institution.campus}</span>
            </p>
            <p className="text-xs text-outline">
              Sign in with your institutional Email or Employee ID.
            </p>
          </div>
        </div>
      </main>

      {/* Footer */}
      <footer className="w-full px-6 sm:px-8 py-4 max-w-7xl mx-auto flex flex-col sm:flex-row justify-between items-center text-xs text-on-surface-variant gap-2">
        <p>© 2026 {institution.name}. All rights reserved.</p>
        <div className="flex flex-wrap items-center gap-6">
          <button type="button" onClick={() => setHelpOpen(true)} className="hover:text-primary transition-colors">
            Contact Support
          </button>
          <span aria-hidden="true">·</span>
          <span>Privacy &amp; Data Policy</span>
          <span aria-hidden="true">·</span>
          <span>{institution.timezone}</span>
        </div>
      </footer>

      {/* Controlled Credential Recovery Modal (FR-AUTH-05) */}
      {recoveryOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-on-surface/40 p-4">
          <div className="bg-surface-container-lowest border border-outline-variant rounded-xl w-full max-w-md p-6 space-y-4 shadow-lg">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-semibold text-on-surface">
                Credential Recovery
              </h2>
              <button
                type="button"
                onClick={() => setRecoveryOpen(false)}
                className="text-on-surface-variant hover:text-on-surface"
                aria-label="Close modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex gap-1 bg-surface-container-low p-1 rounded-lg border border-outline-variant text-xs font-medium">
              <button
                type="button"
                onClick={() => {
                  setRecoveryMode('request');
                  setRecoveryFeedback(null);
                }}
                className={`flex-1 py-1.5 px-2.5 rounded-md transition-colors ${
                  recoveryMode === 'request'
                    ? 'bg-surface-container-lowest text-primary shadow-sm'
                    : 'text-on-surface-variant'
                }`}
              >
                1. Request Token
              </button>
              <button
                type="button"
                onClick={() => {
                  setRecoveryMode('confirm');
                  setRecoveryFeedback(null);
                }}
                className={`flex-1 py-1.5 px-2.5 rounded-md transition-colors ${
                  recoveryMode === 'confirm'
                    ? 'bg-surface-container-lowest text-primary shadow-sm'
                    : 'text-on-surface-variant'
                }`}
              >
                2. Confirm Reset
              </button>
            </div>

            <form onSubmit={handleRecoverySubmit} noValidate className="space-y-4">
              {recoveryMode === 'request' ? (
                <>
                  <p className="text-sm text-on-surface-variant">
                    Enter your institutional email address to log a verified time-limited recovery request.
                  </p>
                  <div>
                    <label htmlFor="recovery-email" className="block text-xs font-medium text-on-surface-variant mb-1">
                      Institutional Email
                    </label>
                    <input
                      id="recovery-email"
                      type="text"
                      value={recoveryEmail}
                      onChange={(e) => setRecoveryEmail(e.target.value)}
                      placeholder="name@college.edu"
                      className="w-full px-3 py-2 border border-outline-variant rounded-lg text-sm focus:outline-none focus:border-primary"
                    />
                  </div>
                </>
              ) : (
                <>
                  <p className="text-sm text-on-surface-variant">
                    Enter your single-use recovery token and choose a new password (minimum 8 characters).
                  </p>
                  <div>
                    <label htmlFor="recovery-token" className="block text-xs font-medium text-on-surface-variant mb-1">
                      Recovery Token
                    </label>
                    <input
                      id="recovery-token"
                      type="text"
                      value={recoveryToken}
                      onChange={(e) => setRecoveryToken(e.target.value)}
                      placeholder="Paste single-use recovery token"
                      className="w-full px-3 py-2 border border-outline-variant rounded-lg text-sm focus:outline-none focus:border-primary"
                    />
                  </div>
                  <div>
                    <label htmlFor="recovery-new-pw" className="block text-xs font-medium text-on-surface-variant mb-1">
                      New Password
                    </label>
                    <input
                      id="recovery-new-pw"
                      type="password"
                      value={recoveryNewPassword}
                      onChange={(e) => setRecoveryNewPassword(e.target.value)}
                      placeholder="Minimum 8 characters"
                      className="w-full px-3 py-2 border border-outline-variant rounded-lg text-sm focus:outline-none focus:border-primary"
                    />
                  </div>
                </>
              )}

              {recoveryFeedback && (
                <div
                  className={`p-3 rounded-lg text-xs flex items-start gap-2 ${
                    recoveryFeedback.ok
                      ? 'bg-tertiary-fixed text-on-tertiary-fixed-variant'
                      : 'bg-error-container text-on-error-container'
                  }`}
                >
                  {recoveryFeedback.ok ? (
                    <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                  ) : (
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  )}
                  <span>{recoveryFeedback.text}</span>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setRecoveryOpen(false)}
                  className="px-4 py-2 border border-outline-variant rounded-lg text-sm font-medium text-on-surface-variant hover:text-on-surface"
                >
                  Close
                </button>
                <button
                  type="submit"
                  disabled={isRecovering}
                  className="px-4 py-2 bg-primary text-on-primary rounded-lg text-sm font-medium hover:bg-primary-container disabled:opacity-60 disabled:cursor-not-allowed"
                >
                  {isRecovering
                    ? 'Submitting...'
                    : recoveryMode === 'request'
                      ? 'Request Recovery'
                      : 'Update Password'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Pre-auth Assistance Modal */}
      {helpOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-on-surface/40 p-4">
          <div className="bg-surface-container-lowest border border-outline-variant rounded-xl w-full max-w-md p-6 space-y-4 shadow-lg">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-semibold text-on-surface">
                Sign-In Assistance
              </h2>
              <button
                type="button"
                onClick={() => setHelpOpen(false)}
                className="text-on-surface-variant hover:text-on-surface"
                aria-label="Close modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="space-y-3 text-sm text-on-surface-variant">
              <p>
                Only provisioned college administrators and active faculty members can sign in using their assigned institutional Email or Employee ID. Students do not sign in directly.
              </p>
              <p className="text-xs">
                If you forgot your password or your account has been deactivated, use Credential Recovery or contact the Academic Registrar office.
              </p>
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setHelpOpen(false)}
                className="px-4 py-2 bg-primary text-on-primary rounded-lg text-sm font-medium hover:bg-primary-container"
              >
                Got it
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
