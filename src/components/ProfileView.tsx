import { AlertTriangle, Check, CheckCircle2, Copy, Eye, EyeOff, KeyRound, Lock, LogOut, Mail, Server, ShieldCheck, Upload } from 'lucide-react';
import { useState, type ChangeEvent, type FormEvent } from 'react';
import { api } from '../api';
import { sendEmailViaEmailJs } from '../lib/emailjs';
import { optimizeImageUpload } from '../lib/imageUpload';
import type { UserProfile } from '../types';
import { RealmImage } from './RealmImage';

interface ProfileViewProps {
  user: UserProfile;
  onRefreshProfile: () => Promise<void>;
  onLogout: () => void;
}

export function ProfileView({ user, onRefreshProfile, onLogout }: ProfileViewProps) {
  const [editing, setEditing] = useState(false);
  const [nickName, setNickName] = useState(user.nickName);
  const [gameUsername, setGameUsername] = useState(user.gameUsername);
  const [country, setCountry] = useState(user.country);
  const [aboutMe, setAboutMe] = useState(user.aboutMe);
  const [profilePic, setProfilePic] = useState(user.profilePic);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [savedNotice, setSavedNotice] = useState('');
  const [copiedField, setCopiedField] = useState<'address' | 'port' | 'full' | null>(null);

  // Password management state
  const [passwordMode, setPasswordMode] = useState<'change' | 'forgot'>('change');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [passwordSaving, setPasswordSaving] = useState(false);
  const [passwordError, setPasswordError] = useState('');
  const [passwordSuccess, setPasswordSuccess] = useState('');

  // Forgot password via Email OTP state (same 3-step flow as login page)
  const [otpStep, setOtpStep] = useState<'email' | 'otp' | 'reset' | 'done'>('email');
  const [otpEmail, setOtpEmail] = useState(user.email);
  const [otpCode, setOtpCode] = useState('');
  const [otpPreview, setOtpPreview] = useState<string | undefined>(undefined);
  const [otpInfoMessage, setOtpInfoMessage] = useState('');
  const [otpNewPassword, setOtpNewPassword] = useState('');
  const [otpConfirmPassword, setOtpConfirmPassword] = useState('');
  const [otpLoading, setOtpLoading] = useState(false);
  const [otpError, setOtpError] = useState('');

  const serverAddress = user.serverAddress || 'cheerleader-td.tun.ply.gg';
  const serverPort = user.serverPort || '19132';
  const fullServerEndpoint = `${serverAddress}:${serverPort}`;

  const handleCopyValue = async (field: 'address' | 'port' | 'full', value: string) => {
    let success = false;
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(value);
        success = true;
      }
    } catch {
      success = false;
    }

    if (!success) {
      try {
        const textarea = document.createElement('textarea');
        textarea.value = value;
        textarea.setAttribute('readonly', '');
        textarea.style.position = 'fixed';
        textarea.style.opacity = '0';
        document.body.appendChild(textarea);
        textarea.select();
        success = document.execCommand('copy');
        document.body.removeChild(textarea);
      } catch {
        success = false;
      }
    }

    if (success) {
      setCopiedField(field);
      setTimeout(() => {
        setCopiedField((prev) => (prev === field ? null : prev));
      }, 2000);
    }
  };

  const handleFileUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const optimized = await optimizeImageUpload(file, {
        maxDimension: 512,
        maxBytes: 450_000,
      });
      setProfilePic(optimized);
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to process image.');
    }
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setSavedNotice('');
    setSaving(true);
    try {
      await api.updateProfile({
        nickName,
        gameUsername,
        country,
        aboutMe,
        profilePic,
      });
      await onRefreshProfile();
      setEditing(false);
      setSavedNotice('Profile changes saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save profile.');
    } finally {
      setSaving(false);
    }
  };

  const handleChangePassword = async (e: FormEvent) => {
    e.preventDefault();
    setPasswordError('');
    setPasswordSuccess('');

    if (!currentPassword) {
      setPasswordError('Please enter your current password.');
      return;
    }
    if (newPassword.length < 8) {
      setPasswordError('New password must be at least 8 characters long.');
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setPasswordError('New passwords do not match.');
      return;
    }
    if (currentPassword === newPassword) {
      setPasswordError('New password must be different from your current password.');
      return;
    }

    setPasswordSaving(true);
    try {
      const res = await api.changePassword(currentPassword, newPassword);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmNewPassword('');
      setPasswordSuccess(res.message || 'Your password has been updated successfully.');
    } catch (err) {
      setPasswordError(err instanceof Error ? err.message : 'Unable to update password.');
    } finally {
      setPasswordSaving(false);
    }
  };

  const openForgotPasswordFlow = () => {
    setPasswordMode('forgot');
    setOtpStep('email');
    setOtpEmail(user.email);
    setOtpCode('');
    setOtpPreview(undefined);
    setOtpInfoMessage('');
    setOtpNewPassword('');
    setOtpConfirmPassword('');
    setOtpError('');
    setPasswordError('');
    setPasswordSuccess('');
  };

  const handleSendOtp = async (e: FormEvent) => {
    e.preventDefault();
    setOtpError('');
    setOtpLoading(true);
    try {
      const cleanEmail = otpEmail.trim();
      const res = await api.forgotPassword(cleanEmail);
      if (!res.deliveredViaSmtp && res.previewOtp) {
        try {
          await sendEmailViaEmailJs({
            toEmail: cleanEmail,
            toName: res.recipientName || user.nickName,
            subject: 'Ironvale Craft — Password Reset OTP Code',
            otpCode: res.previewOtp,
            message: `Use this 6-digit OTP verification code to reset your Ironvale Craft account password: ${res.previewOtp}\n\nThis code expires in 10 minutes. If you did not request a password reset, please ignore this email.`,
          });
          setOtpInfoMessage(`A 6-digit OTP verification code has been sent to ${cleanEmail}.`);
          setOtpPreview(undefined);
        } catch {
          setOtpInfoMessage(
            'EmailJS could not deliver right now (verify template_991agxe settings). Fallback code is shown below.'
          );
          setOtpPreview(res.previewOtp);
        }
      } else {
        setOtpPreview(res.previewOtp);
        setOtpInfoMessage(res.message);
      }
      setOtpStep('otp');
    } catch (err) {
      setOtpError(err instanceof Error ? err.message : 'Unable to send OTP.');
    } finally {
      setOtpLoading(false);
    }
  };

  const handleVerifyOtp = async (e: FormEvent) => {
    e.preventDefault();
    setOtpError('');
    setOtpLoading(true);
    try {
      await api.verifyOtp(otpEmail.trim(), otpCode.trim());
      setOtpStep('reset');
    } catch (err) {
      setOtpError(err instanceof Error ? err.message : 'Invalid OTP code.');
    } finally {
      setOtpLoading(false);
    }
  };

  const handleResetOtpPassword = async (e: FormEvent) => {
    e.preventDefault();
    setOtpError('');
    if (otpNewPassword.length < 8) {
      setOtpError('New password must be at least 8 characters.');
      return;
    }
    if (otpNewPassword !== otpConfirmPassword) {
      setOtpError('Passwords do not match.');
      return;
    }
    setOtpLoading(true);
    try {
      await api.resetPassword(otpEmail.trim(), otpCode.trim(), otpNewPassword);
      setOtpStep('done');
    } catch (err) {
      setOtpError(err instanceof Error ? err.message : 'Unable to change password.');
    } finally {
      setOtpLoading(false);
    }
  };

  const statusLabel =
    user.status === 'approved'
      ? 'Approved Member'
      : user.status === 'pending_review'
        ? 'Application Under Review (1–3 Working Days)'
        : user.status === 'suspended'
          ? 'Suspended'
          : 'Declined';

  const statusTextColor =
    user.status === 'approved'
      ? 'text-emerald-400'
      : user.status === 'pending_review'
        ? 'text-amber-400'
        : 'text-red-400';

  return (
    <div className="mx-auto max-w-5xl px-4 sm:px-6 py-8 md:py-12 space-y-6 md:space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/10 pb-6">
        <div className="flex items-center gap-4 min-w-0">
          <RealmImage
            src={user.profilePic}
            alt={user.nickName}
            className="h-16 w-16 sm:h-20 sm:w-20 rounded-xl object-cover border border-white/15 shrink-0"
          />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs text-[#939ca6]">
              <span className={`font-semibold ${statusTextColor}`}>{statusLabel}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono break-all">{user.websiteTag}</span>
            </div>
            <h1 className="mt-1 font-display text-2xl md:text-3xl font-bold text-[#f0ede6] break-words">
              {user.nickName}
            </h1>
            <p className="text-sm text-[#9ea6af] break-words">
              {user.fullName} · IGN: <span className="font-mono text-[#e5e7eb]">{user.gameUsername}</span>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 sm:gap-3 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => {
              setEditing((p) => !p);
              setSavedNotice('');
            }}
            className="min-h-[42px] rounded-lg border border-white/15 bg-[#15191c] px-4 py-2 text-sm font-medium text-[#f0ede6] hover:bg-white/5 whitespace-nowrap cursor-pointer"
          >
            {editing ? 'Cancel Edit' : 'Edit Profile'}
          </button>
          <button
            type="button"
            onClick={onLogout}
            className="inline-flex min-h-[42px] items-center gap-2 rounded-lg border border-white/15 px-4 py-2 text-sm font-medium text-[#cbd5e1] hover:bg-white/5 whitespace-nowrap cursor-pointer"
          >
            <LogOut className="h-4 w-4" />
            Sign Out
          </button>
        </div>
      </div>

      {user.status === 'pending_review' && (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-5 text-sm text-amber-200">
          Your application is on review. Our team will contact you by email in (1-3) working days.
          You can inspect your profile details and security log below while awaiting approval.
        </div>
      )}

      {savedNotice && (
        <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-sm text-emerald-300">
          {savedNotice}
        </div>
      )}

      {/* Private Server Connection Card — Visible Only in User Profile */}
      <div className="rounded-xl border border-emerald-500/25 bg-[#13171a] p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Server className="h-5 w-5 text-emerald-400 shrink-0" />
            <div>
              <h2 className="font-display text-lg font-semibold text-[#f0ede6]">
                Server Connection Details
              </h2>
              <p className="text-xs text-[#939ca6]">
                Private connection info visible only inside your member profile.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => handleCopyValue('full', fullServerEndpoint)}
            className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-500 transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto cursor-pointer"
          >
            {copiedField === 'full' ? (
              <>
                <Check className="h-3.5 w-3.5" />
                Copied Address &amp; Port
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" />
                Copy Address &amp; Port
              </>
            )}
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="flex items-center justify-between gap-3 rounded-lg border border-white/10 bg-[#0e1114] px-4 py-3">
            <div className="min-w-0">
              <p className="text-xs font-medium text-[#8a939e]">Server Address</p>
              <p className="mt-1 font-mono text-sm font-semibold text-[#f0ede6] truncate">
                {serverAddress}
              </p>
            </div>
            <button
              type="button"
              onClick={() => handleCopyValue('address', serverAddress)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-[#15191c] px-3 py-1.5 text-xs font-medium text-[#f0ede6] hover:border-emerald-500/60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {copiedField === 'address' ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-400" />
                  <span className="text-emerald-300">Copied</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5 text-[#939ca6]" />
                  <span>Copy</span>
                </>
              )}
            </button>
          </div>

          <div className="flex items-center justify-between gap-3 rounded-lg border border-white/10 bg-[#0e1114] px-4 py-3">
            <div className="min-w-0">
              <p className="text-xs font-medium text-[#8a939e]">Server Port</p>
              <p className="mt-1 font-mono text-sm font-semibold text-[#f0ede6] tabular-nums">
                {serverPort}
              </p>
            </div>
            <button
              type="button"
              onClick={() => handleCopyValue('port', serverPort)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-[#15191c] px-3 py-1.5 text-xs font-medium text-[#f0ede6] hover:border-emerald-500/60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {copiedField === 'port' ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-400" />
                  <span className="text-emerald-300">Copied</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5 text-[#939ca6]" />
                  <span>Copy</span>
                </>
              )}
            </button>
          </div>
        </div>

        <div className="flex items-start gap-2.5 rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-200">
          <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
          <p>
            <span className="font-semibold">Do not share with anyone.</span> Keep this server
            address and port strictly private to protect the realm from unauthorized access.
          </p>
        </div>
      </div>

      {editing ? (
        <form
          onSubmit={handleSave}
          className="rounded-xl border border-white/10 bg-[#13171a] p-6 space-y-5"
        >
          <h2 className="font-display text-lg font-semibold text-[#f0ede6]">Update Profile</h2>

          <div className="flex items-center gap-4">
            <RealmImage
              src={profilePic}
              alt="Preview avatar"
              className="h-16 w-16 rounded-xl object-cover border border-white/15"
            />
            <label className="inline-flex items-center gap-2 rounded-lg border border-white/15 px-3.5 py-2 text-xs font-medium text-[#f0ede6] hover:bg-white/5 cursor-pointer">
              <Upload className="h-3.5 w-3.5" />
              Change Picture
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={handleFileUpload}
                className="hidden"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#b4bcc5] mb-1.5">Nick Name</label>
              <input
                type="text"
                required
                value={nickName}
                onChange={(e) => setNickName(e.target.value)}
                className="w-full rounded-lg border border-white/15 bg-[#0e1114] px-3.5 py-2.5 text-sm text-[#f0ede6] focus:border-emerald-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#b4bcc5] mb-1.5">
                Game User Name
              </label>
              <input
                type="text"
                required
                value={gameUsername}
                onChange={(e) => setGameUsername(e.target.value)}
                className="w-full rounded-lg border border-white/15 bg-[#0e1114] px-3.5 py-2.5 font-mono text-sm text-[#f0ede6] focus:border-emerald-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#b4bcc5] mb-1.5">Country</label>
              <input
                type="text"
                required
                value={country}
                onChange={(e) => setCountry(e.target.value)}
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
              className="w-full rounded-lg border border-white/15 bg-[#0e1114] px-3.5 py-2.5 text-sm text-[#f0ede6] focus:border-emerald-500 focus:outline-none"
            />
          </div>

          {error && <p className="text-xs text-red-400">{error}</p>}

          <div className="flex justify-end gap-3">
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-500 disabled:opacity-50 cursor-pointer"
            >
              {saving ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
        </form>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 rounded-xl border border-white/10 bg-[#13171a] p-6 space-y-5">
            <h2 className="font-display text-lg font-semibold text-[#f0ede6]">Player Details</h2>
            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
              <div className="min-w-0">
                <dt className="text-xs text-[#8a939e]">Full Name</dt>
                <dd className="mt-1 font-medium text-[#f0ede6] break-words">{user.fullName}</dd>
              </div>
              <div className="min-w-0">
                <dt className="text-xs text-[#8a939e]">Email</dt>
                <dd className="mt-1 font-medium text-[#f0ede6] break-all">{user.email}</dd>
              </div>
              <div className="min-w-0">
                <dt className="text-xs text-[#8a939e]">Minecraft Username</dt>
                <dd className="mt-1 font-mono text-[#f0ede6] break-all">{user.gameUsername}</dd>
              </div>
              <div className="min-w-0">
                <dt className="text-xs text-[#8a939e]">Website Tag</dt>
                <dd className="mt-1 font-mono text-[#f0ede6] break-all">{user.websiteTag}</dd>
              </div>
              <div>
                <dt className="text-xs text-[#8a939e]">Age</dt>
                <dd className="mt-1 font-mono tabular-nums text-[#f0ede6]">{user.age}</dd>
              </div>
              <div className="min-w-0">
                <dt className="text-xs text-[#8a939e]">Country</dt>
                <dd className="mt-1 font-medium text-[#f0ede6] break-words">{user.country}</dd>
              </div>
            </dl>
            <div className="border-t border-white/10 pt-4">
              <h3 className="text-xs text-[#8a939e]">About Me</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-[#c9cfd6] break-words">{user.aboutMe}</p>
            </div>
          </div>

          <div className="lg:col-span-5 rounded-xl border border-white/10 bg-[#13171a] p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-5 w-5 text-emerald-400" />
                <h2 className="font-display text-lg font-semibold text-[#f0ede6]">
                  IP Security Log
                </h2>
              </div>
              <span className="font-mono text-sm font-semibold text-[#f0ede6] tabular-nums">
                {user.ips.length} / {user.maxIpsAllowed} IPs (30d)
              </span>
            </div>

            <p className="text-xs leading-relaxed text-[#939ca6]">
              You may sign in from up to {user.maxIpsAllowed} unique IP addresses per month (rolling
              30 days). Exceeding {user.maxIpsAllowed} unique IPs in a month automatically suspends
              your account to prevent sharing or theft.
            </p>

            <div className="divide-y divide-white/10 border-t border-white/10">
              {user.ips.map((ip) => (
                <div key={ip.ip_address} className="py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <p className="font-mono text-[#f0ede6] break-all">{ip.ip_address}</p>
                    <p className="text-[#8a939e]">
                      Last seen {new Date(ip.last_seen_at).toLocaleDateString()}
                    </p>
                  </div>
                  <span className="font-mono tabular-nums text-[#a1a8b0] shrink-0">
                    {ip.login_count} {ip.login_count === 1 ? 'session' : 'sessions'}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Password & Account Security Settings */}
      {!editing && (
        <div className="rounded-xl border border-white/10 bg-[#13171a] p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/10 pb-4">
            <div className="flex items-center gap-2.5">
              <Lock className="h-5 w-5 text-emerald-400 shrink-0" />
              <div>
                <h2 className="font-display text-lg font-semibold text-[#f0ede6]">
                  {passwordMode === 'change' ? 'Change Password' : 'Reset Password via Email OTP'}
                </h2>
                <p className="text-xs text-[#939ca6]">
                  {passwordMode === 'change'
                    ? 'Enter your current password to verify your identity before setting a new password.'
                    : 'Verify ownership of your registered email with a 6-digit OTP to set a new password.'}
                </p>
              </div>
            </div>

            {passwordMode === 'change' ? (
              <button
                type="button"
                onClick={openForgotPasswordFlow}
                className="text-xs font-medium text-emerald-400 hover:text-emerald-300 underline underline-offset-4 whitespace-nowrap shrink-0 self-start sm:self-auto cursor-pointer"
              >
                Forgot password?
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setPasswordMode('change');
                  setOtpError('');
                }}
                className="rounded-lg border border-white/15 bg-[#0e1114] px-3.5 py-1.5 text-xs font-medium text-[#cbd5e1] hover:bg-white/5 whitespace-nowrap shrink-0 self-start sm:self-auto cursor-pointer"
              >
                Back to Current Password
              </button>
            )}
          </div>

          {passwordMode === 'change' ? (
            <form onSubmit={handleChangePassword} className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#b4bcc5] mb-1.5">
                    Current Password
                  </label>
                  <div className="relative">
                    <input
                      type={showCurrentPassword ? 'text' : 'password'}
                      required
                      value={currentPassword}
                      onChange={(e) => setCurrentPassword(e.target.value)}
                      placeholder="Enter current password"
                      className="w-full rounded-lg border border-white/15 bg-[#0e1114] pl-3.5 pr-10 py-2.5 text-sm text-[#f0ede6] focus:border-emerald-500 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowCurrentPassword((prev) => !prev)}
                      aria-label={showCurrentPassword ? 'Hide current password' : 'Show current password'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#8a939e] hover:text-[#f0ede6] cursor-pointer"
                    >
                      {showCurrentPassword ? (
                        <EyeOff className="h-4 w-4" />
                      ) : (
                        <Eye className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#b4bcc5] mb-1.5">
                    New Password (min 8 chars)
                  </label>
                  <div className="relative">
                    <input
                      type={showNewPassword ? 'text' : 'password'}
                      required
                      minLength={8}
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="Enter new password"
                      className="w-full rounded-lg border border-white/15 bg-[#0e1114] pl-3.5 pr-10 py-2.5 text-sm text-[#f0ede6] focus:border-emerald-500 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowNewPassword((prev) => !prev)}
                      aria-label={showNewPassword ? 'Hide new password' : 'Show new password'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#8a939e] hover:text-[#f0ede6] cursor-pointer"
                    >
                      {showNewPassword ? (
                        <EyeOff className="h-4 w-4" />
                      ) : (
                        <Eye className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#b4bcc5] mb-1.5">
                    Confirm New Password
                  </label>
                  <input
                    type={showNewPassword ? 'text' : 'password'}
                    required
                    minLength={8}
                    value={confirmNewPassword}
                    onChange={(e) => setConfirmNewPassword(e.target.value)}
                    placeholder="Re-enter new password"
                    className="w-full rounded-lg border border-white/15 bg-[#0e1114] px-3.5 py-2.5 text-sm text-[#f0ede6] focus:border-emerald-500 focus:outline-none"
                  />
                </div>
              </div>

              {passwordError && (
                <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-2.5 text-xs text-red-200">
                  {passwordError}
                </div>
              )}

              {passwordSuccess && (
                <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-300">
                  {passwordSuccess}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <button
                  type="button"
                  onClick={openForgotPasswordFlow}
                  className="text-xs text-[#9ea6af] hover:text-emerald-400 transition-colors cursor-pointer"
                >
                  Forgot your current password? Reset via Email OTP
                </button>
                <button
                  type="submit"
                  disabled={passwordSaving}
                  className="rounded-lg bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-500 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {passwordSaving ? 'Updating Password...' : 'Update Password'}
                </button>
              </div>
            </form>
          ) : (
            <div className="max-w-lg space-y-4">
              {otpStep === 'email' && (
                <form onSubmit={handleSendOtp} className="space-y-4">
                  <p className="text-sm text-[#9ea6af]">
                    Confirm your registered email address below. We will send a 6-digit OTP to your
                    inbox.
                  </p>

                  <div>
                    <label className="block text-xs font-medium text-[#b4bcc5] mb-1.5">
                      Registered Email
                    </label>
                    <div className="relative">
                      <Mail className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#7c858f]" />
                      <input
                        type="email"
                        required
                        value={otpEmail}
                        onChange={(e) => setOtpEmail(e.target.value)}
                        placeholder="player@example.com"
                        className="w-full rounded-lg border border-white/15 bg-[#0e1114] pl-9 pr-3.5 py-2.5 text-sm text-[#f0ede6] focus:border-emerald-500 focus:outline-none"
                      />
                    </div>
                  </div>

                  {otpError && (
                    <div className="rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-200">
                      {otpError}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={otpLoading}
                    className="rounded-lg bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-500 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {otpLoading ? 'Sending OTP...' : 'Send OTP to Email'}
                  </button>
                </form>
              )}

              {otpStep === 'otp' && (
                <form onSubmit={handleVerifyOtp} className="space-y-4">
                  <p className="text-sm text-[#9ea6af]">{otpInfoMessage}</p>

                  {otpPreview && (
                    <div className="rounded-lg border border-amber-500/35 bg-amber-500/10 p-3 text-xs text-amber-200 space-y-1">
                      <p className="font-medium">
                        Preview Mail Notice (configure SMTP Secrets for live email delivery):
                      </p>
                      <p className="font-mono text-base font-bold tracking-widest text-white">
                        {otpPreview}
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
                        value={otpCode}
                        onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, ''))}
                        placeholder="123456"
                        className="w-full rounded-lg border border-white/15 bg-[#0e1114] pl-9 pr-3.5 py-2.5 font-mono text-base tracking-widest text-[#f0ede6] focus:border-emerald-500 focus:outline-none"
                      />
                    </div>
                  </div>

                  {otpError && (
                    <div className="rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-200">
                      {otpError}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="submit"
                      disabled={otpLoading}
                      className="rounded-lg bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-500 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      {otpLoading ? 'Verifying...' : 'Verify OTP'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setOtpStep('email');
                        setOtpError('');
                      }}
                      className="text-xs text-[#9ea6af] hover:text-[#f0ede6] cursor-pointer"
                    >
                      Resend or change email
                    </button>
                  </div>
                </form>
              )}

              {otpStep === 'reset' && (
                <form onSubmit={handleResetOtpPassword} className="space-y-4">
                  <p className="text-sm text-[#9ea6af]">
                    OTP verified for <span className="text-[#f0ede6]">{otpEmail}</span>. Choose a
                    new password below.
                  </p>

                  <div>
                    <label className="block text-xs font-medium text-[#b4bcc5] mb-1.5">
                      New Password (min 8 characters)
                    </label>
                    <input
                      type="password"
                      required
                      minLength={8}
                      value={otpNewPassword}
                      onChange={(e) => setOtpNewPassword(e.target.value)}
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
                      value={otpConfirmPassword}
                      onChange={(e) => setOtpConfirmPassword(e.target.value)}
                      className="w-full rounded-lg border border-white/15 bg-[#0e1114] px-3.5 py-2.5 text-sm text-[#f0ede6] focus:border-emerald-500 focus:outline-none"
                    />
                  </div>

                  {otpError && (
                    <div className="rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-200">
                      {otpError}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={otpLoading}
                    className="rounded-lg bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-500 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {otpLoading ? 'Updating Password...' : 'Change Password'}
                  </button>
                </form>
              )}

              {otpStep === 'done' && (
                <div className="space-y-4 py-2">
                  <div className="flex items-center gap-3 text-emerald-400">
                    <CheckCircle2 className="h-6 w-6 shrink-0" />
                    <h3 className="font-display text-lg font-bold text-[#f0ede6]">
                      Password Changed
                    </h3>
                  </div>
                  <p className="text-sm text-[#9ea6af]">
                    Your account password has been updated. Use your new password next time you sign
                    in.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setPasswordMode('change');
                      setPasswordSuccess('Your password was reset via email OTP.');
                    }}
                    className="rounded-lg bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-500 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Done
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
