import { ArrowLeft, CheckCircle2, Eye, EyeOff, KeyRound, Mail, ShieldAlert, Upload, X } from 'lucide-react';
import { useState, type ChangeEvent, type FormEvent } from 'react';
import { api, setUserToken } from '../api';
import { SERVER_RULES } from '../lib/rules';
import { sendEmailViaEmailJs } from '../lib/emailjs';
import type { PageView, UserProfile } from '../types';
import { RealmImage } from './RealmImage';

const PRESET_AVATARS = [
  {
    label: 'Ranger',
    src: '/src/assets/images/avatar_warden_1797182288992.jpg',
  },
  {
    label: 'Architect',
    src: '/src/assets/images/avatar_architect_1797182287544.jpg',
  },
];

interface LoginViewProps {
  onSuccess: (user: UserProfile) => void;
  onNavigate: (view: PageView) => void;
}

export function LoginView({ onSuccess, onNavigate }: LoginViewProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const res = await api.login({ email, password });
      setUserToken(res.token);
      onSuccess(res.user);
      onNavigate('profile');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign in failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-md px-6 py-14">
      <div className="rounded-xl border border-white/10 bg-[#13171a] p-6 md:p-8 space-y-6">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#f0ede6]">Sign In to Ironvale</h1>
          <p className="mt-1.5 text-sm text-[#9ea6af]">
            Enter your registered email and password. Login IPs are verified up to a maximum of 6
            unique addresses.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="login-email" className="block text-xs font-medium text-[#b4bcc5] mb-1.5">
              Email Address
            </label>
            <input
              id="login-email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="player@example.com"
              className="w-full rounded-lg border border-white/15 bg-[#0e1114] px-3.5 py-2.5 text-sm text-[#f0ede6] placeholder:text-[#6f7882] focus:border-emerald-500 focus:outline-none"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label htmlFor="login-password" className="block text-xs font-medium text-[#b4bcc5]">
                Password
              </label>
              <button
                type="button"
                onClick={() => onNavigate('forgot-password')}
                className="text-xs font-medium text-emerald-400 hover:text-emerald-300 cursor-pointer"
              >
                Forgot password?
              </button>
            </div>
            <div className="relative">
              <input
                id="login-password"
                type={showPass ? 'text' : 'password'}
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your password"
                className="w-full rounded-lg border border-white/15 bg-[#0e1114] pl-3.5 pr-10 py-2.5 text-sm text-[#f0ede6] placeholder:text-[#6f7882] focus:border-emerald-500 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowPass((p) => !p)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#8a939e] hover:text-[#f0ede6] cursor-pointer"
                aria-label={showPass ? 'Hide password' : 'Show password'}
              >
                {showPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          {error && (
            <div className="flex items-start gap-2.5 rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-200">
              <ShieldAlert className="h-4 w-4 shrink-0 text-red-400 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-500 disabled:opacity-50 transition-colors cursor-pointer"
          >
            {submitting ? 'Signing in...' : 'Sign In'}
          </button>
        </form>

        <div className="border-t border-white/10 pt-4 text-center text-sm text-[#939ca6]">
          New to Ironvale Craft?{' '}
          <button
            type="button"
            onClick={() => onNavigate('signup')}
            className="font-semibold text-emerald-400 hover:text-emerald-300 cursor-pointer"
          >
            Apply for an account
          </button>
        </div>
      </div>
    </div>
  );
}

interface SignupViewProps {
  onNavigate: (view: PageView) => void;
}

export function SignupView({ onNavigate }: SignupViewProps) {
  const [fullName, setFullName] = useState('');
  const [nickName, setNickName] = useState('');
  const [gameUsername, setGameUsername] = useState('');
  const [websiteTag, setWebsiteTag] = useState('');
  const [age, setAge] = useState('');
  const [country, setCountry] = useState('');
  const [profilePic, setProfilePic] = useState(PRESET_AVATARS[0].src);
  const [aboutMe, setAboutMe] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [agreedRules, setAgreedRules] = useState(false);
  const [showRulesModal, setShowRulesModal] = useState(false);

  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [reviewMessage, setReviewMessage] = useState<string | null>(null);

  const handleFileUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setError('Profile picture must be a PNG, JPEG, or WebP image.');
      return;
    }
    if (file.size > 500_000) {
      setError('Profile picture must be smaller than 500 KB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setProfilePic(reader.result);
        setError('');
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');

    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    if (!agreedRules) {
      setError('You must agree to all Server Rules conditions before signing up.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await api.signup({
        fullName,
        nickName,
        gameUsername,
        websiteTag,
        age: Number(age),
        country,
        profilePic,
        aboutMe,
        email,
        password,
        agreedRules,
      });
      setReviewMessage(res.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit signup application.');
    } finally {
      setSubmitting(false);
    }
  };

  if (reviewMessage) {
    return (
      <div className="mx-auto max-w-xl px-6 py-16">
        <div className="rounded-xl border border-emerald-500/35 bg-[#13171a] p-8 text-center space-y-5">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-400">
            <CheckCircle2 className="h-6 w-6" />
          </div>
          <h1 className="font-display text-2xl font-bold text-[#f0ede6]">
            Application Submitted
          </h1>
          <p className="text-base font-medium text-emerald-300 leading-relaxed">
            {reviewMessage}
          </p>
          <div className="pt-4 flex flex-wrap justify-center gap-3">
            <button
              type="button"
              onClick={() => onNavigate('login')}
              className="rounded-lg bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-500 cursor-pointer"
            >
              Sign In to Check Status
            </button>
            <button
              type="button"
              onClick={() => onNavigate('home')}
              className="rounded-lg border border-white/15 px-5 py-2.5 text-sm font-medium text-[#f0ede6] hover:bg-white/5 cursor-pointer"
            >
              Return Home
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl px-6 py-12">
      <div className="rounded-xl border border-white/10 bg-[#13171a] p-6 md:p-8 space-y-6">
        <div className="border-b border-white/10 pb-5">
          <h1 className="font-display text-2xl md:text-3xl font-bold text-[#f0ede6]">
            Platform Player Registration
          </h1>
          <p className="mt-1.5 text-sm text-[#9ea6af]">
            Complete your Ironvale Craft application. Staff reviews every submission within 1–3
            working days, and your IP address is logged for multi-IP account security.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-6">
          {/* Profile Picture Selection */}
          <div className="flex flex-col sm:flex-row sm:items-center gap-5 rounded-xl border border-white/10 bg-[#0e1114] p-4">
            <RealmImage
              src={profilePic}
              alt="Selected profile picture"
              className="h-20 w-20 rounded-xl object-cover border border-white/15 shrink-0"
            />
            <div className="space-y-2.5">
              <p className="text-xs font-medium text-[#b4bcc5]">Profile Picture</p>
              <div className="flex flex-wrap items-center gap-2">
                {PRESET_AVATARS.map((preset) => (
                  <button
                    key={preset.src}
                    type="button"
                    onClick={() => setProfilePic(preset.src)}
                    className={`rounded-lg border px-3 py-1.5 text-xs font-medium cursor-pointer transition-colors ${
                      profilePic === preset.src
                        ? 'border-emerald-500 bg-emerald-500/15 text-emerald-300'
                        : 'border-white/15 text-[#a1a8b0] hover:text-[#f0ede6]'
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
                <label className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 px-3 py-1.5 text-xs font-medium text-[#e5e7eb] hover:bg-white/5 cursor-pointer">
                  <Upload className="h-3.5 w-3.5" />
                  Upload Image
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={handleFileUpload}
                    className="hidden"
                  />
                </label>
              </div>
              <p className="text-xs text-[#7d8690]">PNG, JPG, or WebP up to 500 KB.</p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#b4bcc5] mb-1.5">Full Name</label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Alex Mercer"
                className="w-full rounded-lg border border-white/15 bg-[#0e1114] px-3.5 py-2.5 text-sm text-[#f0ede6] focus:border-emerald-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#b4bcc5] mb-1.5">Nick Name</label>
              <input
                type="text"
                required
                value={nickName}
                onChange={(e) => setNickName(e.target.value)}
                placeholder="Alex"
                className="w-full rounded-lg border border-white/15 bg-[#0e1114] px-3.5 py-2.5 text-sm text-[#f0ede6] focus:border-emerald-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#b4bcc5] mb-1.5">
                Game User Name (Minecraft IGN)
              </label>
              <input
                type="text"
                required
                value={gameUsername}
                onChange={(e) => setGameUsername(e.target.value)}
                placeholder="AlexCraft_99"
                className="w-full rounded-lg border border-white/15 bg-[#0e1114] px-3.5 py-2.5 font-mono text-sm text-[#f0ede6] focus:border-emerald-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#b4bcc5] mb-1.5">
                Website Tag Name
              </label>
              <input
                type="text"
                required
                value={websiteTag}
                onChange={(e) => setWebsiteTag(e.target.value)}
                placeholder="@alex_builder"
                className="w-full rounded-lg border border-white/15 bg-[#0e1114] px-3.5 py-2.5 font-mono text-sm text-[#f0ede6] focus:border-emerald-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#b4bcc5] mb-1.5">Age</label>
              <input
                type="number"
                required
                min={10}
                max={120}
                value={age}
                onChange={(e) => setAge(e.target.value)}
                placeholder="19"
                className="w-full rounded-lg border border-white/15 bg-[#0e1114] px-3.5 py-2.5 font-mono text-sm text-[#f0ede6] focus:border-emerald-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#b4bcc5] mb-1.5">Country Name</label>
              <input
                type="text"
                required
                value={country}
                onChange={(e) => setCountry(e.target.value)}
                placeholder="Canada"
                className="w-full rounded-lg border border-white/15 bg-[#0e1114] px-3.5 py-2.5 text-sm text-[#f0ede6] focus:border-emerald-500 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#b4bcc5] mb-1.5">About Me</label>
            <textarea
              rows={3}
              required
              value={aboutMe}
              onChange={(e) => setAboutMe(e.target.value)}
              placeholder="Tell staff about your Minecraft building style, redstone experience, or towns you want to start..."
              className="w-full rounded-lg border border-white/15 bg-[#0e1114] px-3.5 py-2.5 text-sm text-[#f0ede6] focus:border-emerald-500 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-[#b4bcc5] mb-1.5">
                Email Address
              </label>
              <input
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="player@example.com"
                className="w-full rounded-lg border border-white/15 bg-[#0e1114] px-3.5 py-2.5 text-sm text-[#f0ede6] focus:border-emerald-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#b4bcc5] mb-1.5">
                Set Password (min 8 characters)
              </label>
              <input
                type="password"
                required
                minLength={8}
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Create a strong password"
                className="w-full rounded-lg border border-white/15 bg-[#0e1114] px-3.5 py-2.5 text-sm text-[#f0ede6] focus:border-emerald-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#b4bcc5] mb-1.5">
                Confirm Password
              </label>
              <input
                type="password"
                required
                minLength={8}
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter password"
                className="w-full rounded-lg border border-white/15 bg-[#0e1114] px-3.5 py-2.5 text-sm text-[#f0ede6] focus:border-emerald-500 focus:outline-none"
              />
            </div>
          </div>

          {/* Rules Agreement Checkbox */}
          <div className="rounded-xl border border-white/10 bg-[#0e1114] p-4 space-y-2">
            <label className="flex items-start gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={agreedRules}
                onChange={(e) => setAgreedRules(e.target.checked)}
                className="mt-1 h-4 w-4 rounded border-white/20 accent-emerald-600 cursor-pointer"
              />
              <span className="text-sm text-[#d1d6dc] leading-relaxed">
                I agree to all conditions listed in the{' '}
                <button
                  type="button"
                  onClick={() => setShowRulesModal(true)}
                  className="font-semibold text-emerald-400 underline underline-offset-2 hover:text-emerald-300 cursor-pointer"
                >
                  Ironvale Craft Server Rules
                </button>
                , including IP logging for account security (maximum 6 unique IPs per account).
              </span>
            </label>
          </div>

          {error && (
            <div className="rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-200">
              {error}
            </div>
          )}

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-2">
            <p className="text-xs text-[#8a939e]">
              Already registered?{' '}
              <button
                type="button"
                onClick={() => onNavigate('login')}
                className="font-semibold text-emerald-400 hover:text-emerald-300 cursor-pointer"
              >
                Sign in here
              </button>
            </p>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-lg bg-emerald-600 px-6 py-2.5 text-sm font-semibold text-white hover:bg-emerald-500 disabled:opacity-50 transition-colors cursor-pointer"
            >
              {submitting ? 'Submitting Application...' : 'Sign Up'}
            </button>
          </div>
        </form>
      </div>

      {showRulesModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
        >
          <div className="max-h-[85vh] w-full max-w-2xl overflow-y-auto rounded-xl border border-white/15 bg-[#13171a] p-6 space-y-5">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <h2 className="font-display text-xl font-bold text-[#f0ede6]">
                Server Rules & Conditions
              </h2>
              <button
                type="button"
                onClick={() => setShowRulesModal(false)}
                className="rounded-lg p-1.5 text-[#a1a8b0] hover:bg-white/5 hover:text-white cursor-pointer"
                aria-label="Close rules"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="space-y-4">
              {SERVER_RULES.map((rule) => (
                <div key={rule.id} className="space-y-1.5 border-b border-white/10 pb-3 last:border-b-0">
                  <h3 className="text-sm font-semibold text-[#f0ede6]">
                    {rule.number} {rule.title}
                  </h3>
                  <ul className="space-y-1 text-xs text-[#b4bcc5]">
                    {rule.clauses.map((c, idx) => (
                      <li key={idx}>• {c}</li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => {
                  setAgreedRules(true);
                  setShowRulesModal(false);
                }}
                className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-500 cursor-pointer"
              >
                Accept Rules & Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

interface ForgotPasswordViewProps {
  onNavigate: (view: PageView) => void;
}

export function ForgotPasswordView({ onNavigate }: ForgotPasswordViewProps) {
  const [step, setStep] = useState<'email' | 'otp' | 'reset' | 'done'>('email');
  const [email, setEmail] = useState('');
  const [otp, setOtp] = useState('');
  const [previewOtp, setPreviewOtp] = useState<string | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [infoMessage, setInfoMessage] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleRequestOtp = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const cleanEmail = email.trim();
      const res = await api.forgotPassword(cleanEmail);
      if (!res.deliveredViaSmtp && res.previewOtp) {
        try {
          await sendEmailViaEmailJs({
            toEmail: cleanEmail,
            toName: res.recipientName || cleanEmail.split('@')[0],
            subject: 'Ironvale Craft — Password Reset OTP Code',
            otpCode: res.previewOtp,
            message: `Use this 6-digit OTP verification code to reset your Ironvale Craft account password: ${res.previewOtp}\n\nThis code expires in 10 minutes. If you did not request a password reset, please ignore this email.`,
          });
          setInfoMessage(`A 6-digit OTP verification code has been sent to ${cleanEmail}.`);
          setPreviewOtp(null);
        } catch {
          setInfoMessage(
            'EmailJS could not deliver right now (verify template_991agxe settings). Fallback code is shown below.'
          );
          setPreviewOtp(res.previewOtp);
        }
      } else {
        setInfoMessage(res.message);
        setPreviewOtp(res.previewOtp || null);
      }
      setStep('otp');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send OTP.');
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await api.verifyOtp(email, otp);
      setStep('reset');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid OTP code.');
    } finally {
      setLoading(false);
    }
  };

  const handleResetPassword = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    if (newPassword !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setLoading(true);
    try {
      await api.resetPassword(email, otp, newPassword);
      setStep('done');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reset password.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto max-w-md px-6 py-14">
      <div className="rounded-xl border border-white/10 bg-[#13171a] p-6 md:p-8 space-y-6">
        <button
          type="button"
          onClick={() => onNavigate('login')}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[#939ca6] hover:text-[#f0ede6] cursor-pointer"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Sign In
        </button>

        {step === 'email' && (
          <form onSubmit={handleRequestOtp} className="space-y-4">
            <div className="space-y-1.5">
              <h1 className="font-display text-2xl font-bold text-[#f0ede6]">Reset Password</h1>
              <p className="text-sm text-[#9ea6af]">
                Enter the email address linked to your account. If it exists in our database, we
                will send a 6-digit OTP to your inbox.
              </p>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#b4bcc5] mb-1.5">
                Registered Email
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#7c858f]" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="player@example.com"
                  className="w-full rounded-lg border border-white/15 bg-[#0e1114] pl-9 pr-3.5 py-2.5 text-sm text-[#f0ede6] focus:border-emerald-500 focus:outline-none"
                />
              </div>
            </div>

            {error && (
              <div className="rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-200">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-500 disabled:opacity-50 cursor-pointer"
            >
              {loading ? 'Sending OTP...' : 'Send OTP to Email'}
            </button>
          </form>
        )}

        {step === 'otp' && (
          <form onSubmit={handleVerifyOtp} className="space-y-4">
            <div className="space-y-1.5">
              <h1 className="font-display text-2xl font-bold text-[#f0ede6]">Enter OTP Code</h1>
              <p className="text-sm text-[#9ea6af]">{infoMessage}</p>
            </div>

            {previewOtp && (
              <div className="rounded-lg border border-amber-500/35 bg-amber-500/10 p-3 text-xs text-amber-200 space-y-1">
                <p className="font-medium">
                  Preview Mail Notice (configure SMTP Secrets for live email delivery):
                </p>
                <p className="font-mono text-base font-bold tracking-widest text-white">
                  {previewOtp}
                </p>
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-[#b4bcc5] mb-1.5">
                6-Digit Verification OTP
              </label>
              <div className="relative">
                <KeyRound className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#7c858f]" />
                <input
                  type="text"
                  required
                  maxLength={6}
                  pattern="\d{6}"
                  value={otp}
                  onChange={(e) => setOtp(e.target.value.replace(/\D/g, ''))}
                  placeholder="123456"
                  className="w-full rounded-lg border border-white/15 bg-[#0e1114] pl-9 pr-3.5 py-2.5 font-mono text-base tracking-widest text-[#f0ede6] focus:border-emerald-500 focus:outline-none"
                />
              </div>
            </div>

            {error && (
              <div className="rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-200">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-500 disabled:opacity-50 cursor-pointer"
            >
              {loading ? 'Verifying...' : 'Verify OTP'}
            </button>
          </form>
        )}

        {step === 'reset' && (
          <form onSubmit={handleResetPassword} className="space-y-4">
            <div className="space-y-1.5">
              <h1 className="font-display text-2xl font-bold text-[#f0ede6]">
                Set New Password
              </h1>
              <p className="text-sm text-[#9ea6af]">
                OTP verified for <span className="text-[#f0ede6]">{email}</span>. Choose a new
                password below.
              </p>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#b4bcc5] mb-1.5">
                New Password (min 8 characters)
              </label>
              <input
                type="password"
                required
                minLength={8}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="w-full rounded-lg border border-white/15 bg-[#0e1114] px-3.5 py-2.5 text-sm text-[#f0ede6] focus:border-emerald-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#b4bcc5] mb-1.5">
                Confirm New Password
              </label>
              <input
                type="password"
                required
                minLength={8}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="w-full rounded-lg border border-white/15 bg-[#0e1114] px-3.5 py-2.5 text-sm text-[#f0ede6] focus:border-emerald-500 focus:outline-none"
              />
            </div>

            {error && (
              <div className="rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-200">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-500 disabled:opacity-50 cursor-pointer"
            >
              {loading ? 'Updating Password...' : 'Change Password'}
            </button>
          </form>
        )}

        {step === 'done' && (
          <div className="space-y-4 text-center py-2">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-400">
              <CheckCircle2 className="h-6 w-6" />
            </div>
            <h1 className="font-display text-2xl font-bold text-[#f0ede6]">Password Changed</h1>
            <p className="text-sm text-[#9ea6af]">
              Your account password has been updated. You can now sign in with your new credentials.
            </p>
            <button
              type="button"
              onClick={() => onNavigate('login')}
              className="w-full rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-500 cursor-pointer"
            >
              Go to Sign In
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
