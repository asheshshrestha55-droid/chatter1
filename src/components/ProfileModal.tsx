import {
  Camera,
  Copy,
  Share2,
  Check,
  CheckCircle2,
  Flag,
  KeyRound,
  Lock,
  LogOut,
  MailCheck,
  MapPin,
  MessageCircle,
  Plus,
  ShieldBan,
  UserCog,
  X,
} from 'lucide-react';
import { UpdateContext } from '../AndroidUpdateGate';
import { useContext, useEffect, useRef, useState, type FormEvent } from 'react';
import { validateProfileInput } from '../shared/chatLogic';
import type { UserProfile } from '../shared/types';
import { preparePhoto } from '../utils/imageResize';
import { Avatar } from './Avatar';
import { PWAInstallButton } from './PWAInstallButton';

function ReferChatter() {
  const url = 'https://chatter-133o.onrender.com/';
  const [notice, setNotice] = useState('');
  const [manual, setManual] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (manual) { field.current?.focus(); field.current?.select(); }
  }, [manual]);

  async function invite(share: boolean) {
    setNotice('');
    setManual(false);
    const shell = window as Window & {
      chatterInstallerVersion?: string;
      ReactNativeWebView?: { postMessage: (message: string) => void };
    };
    const [major, minor] = (shell.chatterInstallerVersion ?? '').split('.').map(Number);
    if (share && (major > 0 || (major === 0 && minor >= 8)) && shell.ReactNativeWebView) {
      try {
        shell.ReactNativeWebView.postMessage(JSON.stringify({ type: 'shareChatter' }));
        return;
      } catch { /* Fall back to Web Share or clipboard. */ }
    }
    if (share && typeof navigator.share === 'function') {
      try {
        await navigator.share({title: 'Chatter', text: 'Join me on Chatter for messages, video calls and games!', url});
        return;
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') return;
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      setNotice(share ? 'Link copied. Paste it into a message to invite a friend.' : 'Chatter link copied.');
    } catch {
      setManual(true);
      setNotice('Press and hold the link to copy it.');
    }
  }

  return (
    <section aria-label="Refer Chatter" className="rounded-2xl border border-indigo-100 bg-indigo-50 p-3.5 dark:border-indigo-400/20 dark:bg-indigo-400/10">
      <h3 className="flex items-center gap-2 font-bold text-indigo-950 dark:text-indigo-100">
        <Share2 size={18} aria-hidden="true" /> Refer Chatter
      </h3>
      <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">Invite friends to chat, video call and play games.</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" onClick={() => void invite(true)}
          className="min-h-11 flex-1 whitespace-nowrap rounded-xl bg-indigo-600 px-3 text-sm font-semibold text-white hover:bg-indigo-700">Share app</button>
        <button type="button" onClick={() => void invite(false)}
          className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-indigo-200 bg-white px-3 text-sm font-semibold text-indigo-700 dark:border-white/10 dark:bg-white/10 dark:text-indigo-100">
          <Copy size={15} aria-hidden="true"/> Copy link
        </button>
      </div>
      {manual && <input ref={field} readOnly aria-label="Chatter invitation link" value={url}
        onClick={e => e.currentTarget.select()} className="mt-2 w-full select-text rounded-lg bg-white p-2 text-sm text-slate-900" />}
      <p role="status" className="mt-2 text-xs text-indigo-800 empty:hidden dark:text-indigo-200">{notice}</p>
    </section>
  );
}

interface ProfileModalProps {
  profile: UserProfile;
  currentUser: UserProfile;
  allUsers: UserProfile[];
  onlineUserIds: Set<string>;
  authToken: string | null;
  onClose: () => void;
  onSaveProfile: (
    userId: string,
    updates: Partial<UserProfile>
  ) => Promise<void>;
  onSwitchUser: (user: UserProfile) => void;
  onStartDirectChat: (userId: string) => void;
  onOpenAuthModal: (tab: 'signin' | 'register' | 'reset', prefill?: string) => void;
  onProfileUpdated: (user: UserProfile, newToken?: string) => void;
  onToggleBlockUser: (targetUserId: string) => Promise<void>;
  onReportUser: (user: UserProfile) => void;
  onLogoutAllDevices: () => Promise<string>;
}

export function ProfileModal({
  profile,
  currentUser,
  allUsers,
  onlineUserIds,
  authToken,
  onClose,
  onSaveProfile,
  onSwitchUser,
  onStartDirectChat,
  onOpenAuthModal,
  onProfileUpdated,
  onToggleBlockUser,
  onReportUser,
  onLogoutAllDevices,
}: ProfileModalProps) {
  const update = useContext(UpdateContext);
  const isOwnProfile = profile.id === currentUser.id;
  const [name, setName] = useState(profile.name);
  const [username, setUsername] = useState(profile.username);
  const [email, setEmail] = useState(profile.email);
  const [bio, setBio] = useState(profile.bio);
  const [statusText, setStatusText] = useState(profile.statusText);
  const [role, setRole] = useState(profile.role);
  const [location, setLocation] = useState(profile.location);
  const [avatarUrl, setAvatarUrl] = useState(profile.avatarUrl);
  const [showActiveStatus, setShowActiveStatus] = useState(
    profile.showActiveStatus
  );

  // Change / set password state for current user
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [pwError, setPwError] = useState<string | null>(null);
  const [pwSaved, setPwSaved] = useState(false);
  const [isUpdatingPw, setIsUpdatingPw] = useState(false);
  const [securityNotice, setSecurityNotice] = useState<string | null>(null);
  const [isLoggingOutAll, setIsLoggingOutAll] = useState(false);

  // Email verification state
  const [verifyOpen, setVerifyOpen] = useState(false);
  const [verifyCode, setVerifyCode] = useState('');
  const [verifyPreviewCode, setVerifyPreviewCode] = useState<string | null>(null);
  const [verifyMsg, setVerifyMsg] = useState<string | null>(null);
  const [isVerifyingEmail, setIsVerifyingEmail] = useState(false);

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isUploadingAvatar, setIsUploadingAvatar] = useState(false);
  const avatarInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setErrorMsg(null);
    setSavedNotice(false);
    setPwError(null);
    setPwSaved(false);
    setSecurityNotice(null);
    setVerifyOpen(false);
    setVerifyCode('');
    setVerifyPreviewCode(null);
    setVerifyMsg(null);
    setCurrentPassword('');
    setNewPassword('');
  }, [profile.id]);

  const [pendingPhoto, setPendingPhoto] = useState<string | null | undefined>();
  const [photoSaved, setPhotoSaved] = useState(false);

  const savePhoto = async () => {
    if (pendingPhoto === undefined || isUploadingAvatar) return;
    setIsUploadingAvatar(true);
    setErrorMsg(null);
    try {
      if (!authToken) throw new Error('Sign in again to save your photo.');
      const response = await fetch('/api/profile-photo', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + authToken },
        body: JSON.stringify({photo: pendingPhoto}),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok || !result?.user) throw new Error(result?.error || 'Photo not saved. Tap Save photo to retry.');
      setAvatarUrl(result.user.avatarUrl);
      setPendingPhoto(undefined);
      setPhotoSaved(true);
      onProfileUpdated(result.user);
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : 'Unable to save photo.');
    } finally { setIsUploadingAvatar(false); }
  };

  const handleAvatarUpload = async (file: File | undefined) => {
    if (!file) return;
    setErrorMsg(null);
    setIsUploadingAvatar(true);
    try {
      if (!authToken) throw new Error('Please sign in again before uploading a profile picture.');
      setPhotoSaved(false); setSavedNotice(false);
      const url = await preparePhoto(file);
      setPendingPhoto(url);
      setAvatarUrl(url);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Failed to upload avatar.'
      );
    } finally {
      setIsUploadingAvatar(false);
    }
  };


  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSavedNotice(false);

    if (pendingPhoto !== undefined) { setErrorMsg("Save or cancel the photo first."); return; }
    const validation = validateProfileInput({
      name,
      username,
      email,
      bio,
      statusText,
    });
    if (!validation.valid) {
      setErrorMsg(validation.error ?? 'Please check your profile fields.');
      return;
    }

    setIsSubmitting(true);
    try {
      await onSaveProfile(profile.id, {
        name: name.trim(),
        username: username.trim().toLowerCase(),
        email: email.trim().toLowerCase(),
        bio: bio.trim(),
        statusText: statusText.trim(),
        role: role.trim(),
        location: location.trim(),

        showActiveStatus,
      });
      setSavedNotice(true);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to save profile.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handlePasswordUpdate = async (e: FormEvent) => {
    e.preventDefault();
    if (!authToken) return;
    setPwError(null);
    setPwSaved(false);
    setIsUpdatingPw(true);
    try {
      const response = await fetch('/api/auth/change-password', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          currentPassword: currentPassword || undefined,
          newPassword,
        }),
      });
      const payload = (await response.json()) as {
        token?: string;
        user?: UserProfile;
        error?: string;
      };
      if (!response.ok || !payload.user) {
        throw new Error(payload.error ?? 'Could not update password.');
      }
      onProfileUpdated(payload.user, payload.token);
      setCurrentPassword('');
      setNewPassword('');
      setPwSaved(true);
    } catch (err) {
      setPwError(
        err instanceof Error ? err.message : 'Could not update password.'
      );
    } finally {
      setIsUpdatingPw(false);
    }
  };

  const handleRequestEmailVerify = async () => {
    if (!authToken) return;
    setVerifyMsg(null);
    setErrorMsg(null);
    setIsVerifyingEmail(true);
    try {
      const res = await fetch('/api/auth/verify-request', {
        method: 'POST',
        headers: { Authorization: `Bearer ${authToken}` },
      });
      const data = (await res.json()) as {
        message?: string;
        previewCode?: string;
        error?: string;
      };
      if (!res.ok) throw new Error(data.error ?? 'Unable to send code.');
      setVerifyOpen(true);
      if (data.previewCode) setVerifyPreviewCode(data.previewCode);
      setVerifyMsg(data.message ?? 'Verification code sent.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to send verification code.');
    } finally {
      setIsVerifyingEmail(false);
    }
  };

  const handleConfirmEmailVerify = async (e: FormEvent) => {
    e.preventDefault();
    if (!authToken) return;
    setVerifyMsg(null);
    setErrorMsg(null);
    setIsVerifyingEmail(true);
    try {
      const res = await fetch('/api/auth/verify-confirm', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ code: verifyCode.trim() }),
      });
      const data = (await res.json()) as {
        user?: UserProfile;
        error?: string;
      };
      if (!res.ok || !data.user) {
        throw new Error(data.error ?? 'Invalid verification code.');
      }
      onProfileUpdated(data.user);
      setVerifyOpen(false);
      setVerifyPreviewCode(null);
      setVerifyCode('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Verification failed.');
    } finally {
      setIsVerifyingEmail(false);
    }
  };

  const isProfileOnline =
    profile.showActiveStatus && onlineUserIds.has(profile.id);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="profile-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl dark:border-[#3A3B3C] dark:bg-[#242526]"
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-[#3A3B3C]">
          <h2
            id="profile-modal-title"
            className="font-display text-lg font-bold text-[#050505] dark:text-[#E4E6EB]"
          >
            {isOwnProfile ? 'Your profile & account' : `${profile.name}'s profile`}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close profile dialog"
            className="flex h-8 w-8 items-center justify-center rounded-full text-[#65676B] hover:bg-[#F0F2F5] dark:text-[#B0B3B8] dark:hover:bg-[#3A3B3C]"
          >
            <X className="h-4.5 w-4.5" />
          </button>
        </div>

        <div className="chat-scroll flex-1 overflow-y-auto p-5">
          {!isOwnProfile ? (
            <div className="space-y-5">
              <div className="flex items-center gap-4">
                <Avatar
                  name={profile.name}
                  src={profile.avatarUrl}
                  accentColor={profile.accentColor}
                  size="xl"
                  isOnline={isProfileOnline}
                />
                <div className="min-w-0">
                  <h3 className="font-display text-xl font-bold text-[#050505] dark:text-[#E4E6EB]">
                    {profile.name}
                  </h3>
                  <p className="text-sm text-[#65676B] dark:text-[#B0B3B8]">
                    @{profile.username} ·{' '}
                    {isProfileOnline
                      ? 'Active now'
                      : profile.statusText || 'Offline'}
                  </p>
                  {profile.location && (
                    <p className="mt-1 flex items-center gap-1 text-xs text-[#65676B] dark:text-[#B0B3B8]">
                      <MapPin className="h-3.5 w-3.5" />
                      <span>
                        {profile.role} · {profile.location}
                      </span>
                    </p>
                  )}
                </div>
              </div>

              {profile.bio && (
                <div className="border-t border-slate-200 pt-4 dark:border-[#3A3B3C]">
                  <p className="text-xs font-semibold text-[#65676B] dark:text-[#B0B3B8]">
                    About
                  </p>
                  <p className="mt-1 text-sm leading-relaxed text-[#050505] dark:text-[#E4E6EB]">
                    {profile.bio}
                  </p>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2.5 border-t border-slate-200 pt-4 dark:border-[#3A3B3C]">
                <button
                  type="button"
                  onClick={() => {
                    onStartDirectChat(profile.id);
                    onClose();
                  }}
                  className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#0084FF] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#0073E6]"
                >
                  <MessageCircle className="h-4 w-4" />
                  <span>Send message</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onSwitchUser(profile);
                    onClose();
                  }}
                  className="flex items-center justify-center gap-2 rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm font-semibold text-[#050505] transition-colors hover:bg-[#F0F2F5] dark:border-[#3A3B3C] dark:text-[#E4E6EB] dark:hover:bg-[#3A3B3C]"
                >
                  <UserCog className="h-4 w-4" />
                  <span>Switch</span>
                </button>
              </div>

              <div className="flex items-center justify-between gap-2 border-t border-slate-200 pt-3 text-xs dark:border-[#3A3B3C]">
                <button
                  type="button"
                  onClick={() => void onToggleBlockUser(profile.id)}
                  className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-semibold transition-colors ${
                    (currentUser.blockedUserIds ?? []).includes(profile.id)
                      ? 'bg-[#E7F3FF] text-[#0084FF] dark:bg-[#0084FF]/20 dark:text-[#4599FF]'
                      : 'text-[#DC2626] hover:bg-red-50 dark:hover:bg-red-950/30'
                  }`}
                >
                  <ShieldBan className="h-3.5 w-3.5" />
                  <span>
                    {(currentUser.blockedUserIds ?? []).includes(profile.id)
                      ? 'Unblock user'
                      : 'Block user'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onReportUser(profile);
                  }}
                  className="flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-semibold text-[#65676B] hover:bg-[#F0F2F5] hover:text-[#DC2626] dark:text-[#B0B3B8] dark:hover:bg-[#3A3B3C]"
                >
                  <Flag className="h-3.5 w-3.5" />
                  <span>Report user</span>
                </button>
              </div>
            </div>
          ) : (
            <>
              <form onSubmit={handleSubmit} className="space-y-4">
                <div className="flex items-center gap-4">
                  <div className="relative">
                    <Avatar
                      name={name || 'New User'}
                      src={avatarUrl}
                      accentColor={profile.accentColor}
                      size="xl"
                    />
                    <input
                      ref={avatarInputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/gif"
                      onChange={(e) => { void handleAvatarUpload(e.target.files?.[0]); e.target.value = ""; }}
                      aria-label="Upload profile photo"
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => avatarInputRef.current?.click()}
                      disabled={isUploadingAvatar}
                      aria-label="Change avatar photo"
                      className="absolute right-0 bottom-0 flex h-8 w-8 items-center justify-center rounded-full border border-white bg-[#0084FF] text-white shadow-sm hover:bg-[#0073E6] dark:border-[#242526]"
                    >
                      <Camera className="h-4 w-4" />
                    </button>
                  </div>

                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-[#050505] dark:text-[#E4E6EB]">
                      {isUploadingAvatar
                        ? 'Processing photo...'
                        : 'Profile photo'}
                    </p>
                    <p className="text-xs text-[#65676B] dark:text-[#B0B3B8]">
                      Tap the camera to choose a photo.
                    </p>
                    {avatarUrl && (
                      <button
                        type="button"
                        disabled={isUploadingAvatar} onClick={() => { setAvatarUrl(""); setPendingPhoto(null); setPhotoSaved(false); setSavedNotice(false); }}
                        className="mt-1 text-xs font-medium text-[#E11D48] hover:underline"
                      >
                        Remove photo
                      </button>
                    )}
                  </div>
                </div>

                {pendingPhoto !== undefined && <div className="flex gap-4">
                  <button type="button" className="rounded-xl bg-blue-600 px-5 py-3 font-semibold text-white" disabled={isUploadingAvatar} onClick={savePhoto}>
                    {isUploadingAvatar ? 'Saving…' : pendingPhoto ? 'Save photo' : 'Confirm removal'}
                  </button>
                  <button type="button" disabled={isUploadingAvatar} onClick={() => {
                    setPendingPhoto(undefined); setAvatarUrl(profile.avatarUrl); setErrorMsg(null);
                  }}>Cancel</button>
                </div>}
                {photoSaved && <p role="status" className="text-sm text-emerald-600">Photo saved</p>}
                {update && <button type="button" onClick={update.open} className="w-full rounded-xl bg-teal-700 p-3 font-semibold text-white">
                  Update Chatter to {update.version}
                </button>}
                <ReferChatter />
                {errorMsg && (
                  <div
                    role="alert"
                    className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
                  >
                    {errorMsg}
                  </div>
                )}

                {savedNotice && (
                  <div
                    role="status"
                    className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-700 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300"
                  >
                    <Check className="h-4 w-4" />
                    <span>Profile saved and synced in real time.</span>
                  </div>
                )}

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="profile-name"
                      className="mb-1 block text-xs font-semibold text-[#050505] dark:text-[#E4E6EB]"
                    >
                      Display name
                    </label>
                    <input
                      id="profile-name"
                      type="text"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 bg-[#F7F8FA] px-3 py-2 text-sm text-[#050505] focus:border-[#0084FF] focus:bg-white focus:outline-none dark:border-[#3A3B3C] dark:bg-[#18191A] dark:text-[#E4E6EB]"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="profile-username"
                      className="mb-1 block text-xs font-semibold text-[#050505] dark:text-[#E4E6EB]"
                    >
                      Username
                    </label>
                    <input
                      id="profile-username"
                      type="text"
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 bg-[#F7F8FA] px-3 py-2 text-sm text-[#050505] focus:border-[#0084FF] focus:bg-white focus:outline-none dark:border-[#3A3B3C] dark:bg-[#18191A] dark:text-[#E4E6EB]"
                    />
                  </div>
                </div>

                <div>
                  <div className="mb-1 flex items-center justify-between">
                    <label
                      htmlFor="profile-email"
                      className="block text-xs font-semibold text-[#050505] dark:text-[#E4E6EB]"
                    >
                      Email
                    </label>
                    {currentUser.emailVerified ? (
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#16A34A]">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        <span>Verified</span>
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => void handleRequestEmailVerify()}
                        disabled={isVerifyingEmail}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0084FF] hover:underline"
                      >
                        <MailCheck className="h-3.5 w-3.5" />
                        <span>
                          {isVerifyingEmail ? 'Sending...' : 'Verify email'}
                        </span>
                      </button>
                    )}
                  </div>
                  <input
                    id="profile-email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-[#F7F8FA] px-3 py-2 text-sm text-[#050505] focus:border-[#0084FF] focus:bg-white focus:outline-none dark:border-[#3A3B3C] dark:bg-[#18191A] dark:text-[#E4E6EB]"
                  />

                  {verifyOpen && !currentUser.emailVerified && (
                    <div className="mt-2 rounded-xl border border-slate-200 bg-[#F7F8FA] p-3 text-xs dark:border-[#3A3B3C] dark:bg-[#18191A]">
                      {verifyMsg && (
                        <p className="mb-1.5 text-[#050505] dark:text-[#E4E6EB]">
                          {verifyMsg}
                        </p>
                      )}
                      {verifyPreviewCode && (
                        <p className="mb-2 text-amber-800 dark:text-amber-200">
                          Preview code:{' '}
                          <span className="font-mono font-bold tracking-wider">
                            {verifyPreviewCode}
                          </span>
                        </p>
                      )}
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          value={verifyCode}
                          onChange={(e) => setVerifyCode(e.target.value)}
                          placeholder="6-digit code"
                          aria-label="Email verification code"
                          className="w-32 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs text-[#050505] dark:border-[#3A3B3C] dark:bg-[#242526] dark:text-[#E4E6EB]"
                        />
                        <button
                          type="button"
                          onClick={(e) => void handleConfirmEmailVerify(e)}
                          disabled={isVerifyingEmail}
                          className="rounded-lg bg-[#0084FF] px-3 py-1.5 font-semibold text-white hover:bg-[#0073E6]"
                        >
                          Confirm code
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="profile-role"
                      className="mb-1 block text-xs font-semibold text-[#050505] dark:text-[#E4E6EB]"
                    >
                      Role
                    </label>
                    <input
                      id="profile-role"
                      type="text"
                      value={role}
                      onChange={(e) => setRole(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 bg-[#F7F8FA] px-3 py-2 text-sm text-[#050505] focus:border-[#0084FF] focus:bg-white focus:outline-none dark:border-[#3A3B3C] dark:bg-[#18191A] dark:text-[#E4E6EB]"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="profile-location"
                      className="mb-1 block text-xs font-semibold text-[#050505] dark:text-[#E4E6EB]"
                    >
                      Location
                    </label>
                    <input
                      id="profile-location"
                      type="text"
                      value={location}
                      onChange={(e) => setLocation(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 bg-[#F7F8FA] px-3 py-2 text-sm text-[#050505] focus:border-[#0084FF] focus:bg-white focus:outline-none dark:border-[#3A3B3C] dark:bg-[#18191A] dark:text-[#E4E6EB]"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="profile-status"
                    className="mb-1 block text-xs font-semibold text-[#050505] dark:text-[#E4E6EB]"
                  >
                    Status note
                  </label>
                  <input
                    id="profile-status"
                    type="text"
                    value={statusText}
                    onChange={(e) => setStatusText(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-[#F7F8FA] px-3 py-2 text-sm text-[#050505] focus:border-[#0084FF] focus:bg-white focus:outline-none dark:border-[#3A3B3C] dark:bg-[#18191A] dark:text-[#E4E6EB]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="profile-bio"
                    className="mb-1 block text-xs font-semibold text-[#050505] dark:text-[#E4E6EB]"
                  >
                    Bio
                  </label>
                  <textarea
                    id="profile-bio"
                    rows={2}
                    value={bio}
                    onChange={(e) => setBio(e.target.value)}
                    className="w-full resize-none rounded-xl border border-slate-200 bg-[#F7F8FA] px-3 py-2 text-sm text-[#050505] focus:border-[#0084FF] focus:bg-white focus:outline-none dark:border-[#3A3B3C] dark:bg-[#18191A] dark:text-[#E4E6EB]"
                  />
                </div>

                <label className="flex cursor-pointer items-center justify-between rounded-xl border border-slate-200 px-3.5 py-2.5 dark:border-[#3A3B3C]">
                  <div>
                    <span className="block text-sm font-medium text-[#050505] dark:text-[#E4E6EB]">
                      Show active status
                    </span>
                    <span className="text-xs text-[#65676B] dark:text-[#B0B3B8]">
                      Let contacts see when you are online in real time
                    </span>
                  </div>
                  <input
                    type="checkbox"
                    checked={showActiveStatus}
                    onChange={(e) => setShowActiveStatus(e.target.checked)}
                    className="h-4 w-4 accent-[#0084FF]"
                  />
                </label>

                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={isSubmitting || isUploadingAvatar}
                    className="rounded-xl bg-[#0084FF] px-5 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#0073E6] disabled:opacity-50"
                  >
                    {isSubmitting ? 'Saving...' : 'Save profile'}
                  </button>
                </div>
              </form>

              {/* Password & Security */}
              <form
                onSubmit={handlePasswordUpdate}
                className="mt-6 space-y-3 border-t border-slate-200 pt-5 dark:border-[#3A3B3C]"
              >
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="font-display text-sm font-bold text-[#050505] dark:text-[#E4E6EB]">
                      {currentUser.hasPassword
                        ? 'Change password'
                        : 'Set account password'}
                    </h3>
                    <p className="text-xs text-[#65676B] dark:text-[#B0B3B8]">
                      Protect this account or reset it anytime with email verification
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenAuthModal('reset');
                    }}
                    className="text-xs font-semibold text-[#0084FF] hover:underline"
                  >
                    Forgot / Reset?
                  </button>
                </div>

                {pwError && (
                  <p role="alert" className="text-xs font-medium text-red-600">
                    {pwError}
                  </p>
                )}
                {pwSaved && (
                  <p role="status" className="text-xs font-medium text-emerald-600">
                    Password updated successfully.
                  </p>
                )}

                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {currentUser.hasPassword && (
                    <input
                      type="password"
                      required
                      value={currentPassword}
                      onChange={(e) => setCurrentPassword(e.target.value)}
                      placeholder="Current password"
                      aria-label="Current password"
                      className="w-full rounded-xl border border-slate-200 bg-[#F7F8FA] px-3 py-2 text-xs text-[#050505] focus:border-[#0084FF] focus:outline-none dark:border-[#3A3B3C] dark:bg-[#18191A] dark:text-[#E4E6EB]"
                    />
                  )}
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="New password (8+ chars)"
                    aria-label="New password"
                    className={`w-full rounded-xl border border-slate-200 bg-[#F7F8FA] px-3 py-2 text-xs text-[#050505] focus:border-[#0084FF] focus:outline-none dark:border-[#3A3B3C] dark:bg-[#18191A] dark:text-[#E4E6EB] ${
                      !currentUser.hasPassword ? 'sm:col-span-2' : ''
                    }`}
                  />
                </div>
                {securityNotice && (
                  <p role="status" className="text-xs font-medium text-emerald-600">
                    {securityNotice}
                  </p>
                )}

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="submit"
                    disabled={isUpdatingPw}
                    className="flex items-center gap-1.5 rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-semibold text-[#050505] hover:bg-[#F0F2F5] dark:border-[#3A3B3C] dark:text-[#E4E6EB] dark:hover:bg-[#3A3B3C]"
                  >
                    <KeyRound className="h-3.5 w-3.5" />
                    <span>
                      {isUpdatingPw
                        ? 'Updating...'
                        : currentUser.hasPassword
                          ? 'Update password'
                          : 'Set password'}
                    </span>
                  </button>

                  <button
                    type="button"
                    disabled={isLoggingOutAll}
                    onClick={async () => {
                      setIsLoggingOutAll(true);
                      setSecurityNotice(null);
                      try {
                        const msg = await onLogoutAllDevices();
                        setSecurityNotice(msg);
                      } finally {
                        setIsLoggingOutAll(false);
                      }
                    }}
                    className="flex items-center gap-1.5 rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-semibold text-[#65676B] hover:bg-[#F0F2F5] hover:text-[#050505] dark:border-[#3A3B3C] dark:text-[#B0B3B8] dark:hover:bg-[#3A3B3C]"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    <span>
                      {isLoggingOutAll
                        ? 'Signing out...'
                        : 'Log out all other devices'}
                    </span>
                  </button>
                </div>
              </form>

              {/* Cross-platform App Installation */}
              <section className="mt-6 border-t border-slate-200 pt-5 dark:border-[#3A3B3C]">
                <h3 className="mb-2.5 font-display text-sm font-bold text-[#050505] dark:text-[#E4E6EB]">
                  Install on Android, iOS &amp; Desktop
                </h3>
                <PWAInstallButton variant="card" />
              </section>

              {/* Account Switcher & Create Account */}
              <section className="mt-6 border-t border-slate-200 pt-5 dark:border-[#3A3B3C]">
                <div className="mb-3 flex items-center justify-between gap-2">
                  <div>
                    <h3 className="font-display text-sm font-bold text-[#050505] dark:text-[#E4E6EB]">
                      Switch or create account
                    </h3>
                    <p className="text-xs text-[#65676B] dark:text-[#B0B3B8]">
                      Create a new password-protected account or switch demo profiles
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenAuthModal('register');
                    }}
                    className="flex shrink-0 items-center gap-1 rounded-lg bg-[#E7F3FF] px-3 py-1.5 text-xs font-semibold text-[#0084FF] hover:bg-[#D5E9FF] dark:bg-[#0084FF]/20 dark:text-[#4599FF]"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Create account</span>
                  </button>
                </div>

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {allUsers.map((user) => {
                    const isCurrent = user.id === currentUser.id;
                    const isOnline =
                      user.showActiveStatus && onlineUserIds.has(user.id);
                    return (
                      <button
                        key={user.id}
                        type="button"
                        onClick={() => {
                          if (!isCurrent) {
                            onSwitchUser(user);
                            onClose();
                          }
                        }}
                        disabled={isCurrent}
                        aria-label={`Switch active profile to ${user.name}`}
                        className={`flex items-center gap-2.5 rounded-xl border px-3 py-2 text-left transition-colors ${
                          isCurrent
                            ? 'border-[#0084FF] bg-[#E7F3FF]/60 dark:bg-[#0084FF]/15'
                            : 'border-slate-200 hover:bg-[#F0F2F5] dark:border-[#3A3B3C] dark:hover:bg-[#3A3B3C]'
                        }`}
                      >
                        <Avatar
                          name={user.name}
                          src={user.avatarUrl}
                          accentColor={user.accentColor}
                          size="sm"
                          isOnline={isOnline}
                        />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-semibold text-[#050505] dark:text-[#E4E6EB]">
                            {user.name}
                          </p>
                          <p className="truncate text-xs text-[#65676B] dark:text-[#B0B3B8]">
                            @{user.username}
                          </p>
                        </div>
                        {isCurrent ? (
                          <Check className="h-4 w-4 shrink-0 text-[#0084FF]" />
                        ) : user.hasPassword ? (
                          <Lock
                            aria-label="Password protected"
                            className="h-3.5 w-3.5 shrink-0 text-[#65676B] dark:text-[#B0B3B8]"
                          />
                        ) : null}
                      </button>
                    );
                  })}
                </div>
              </section>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
