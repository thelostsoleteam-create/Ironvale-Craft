import {
  Ban,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Database,
  ExternalLink,
  Eye,
  KeyRound,
  LogOut,
  Mail,
  Pencil,
  RefreshCw,
  Search,
  Send,
  Shield,
  ShieldAlert,
  Trash2,
  Upload,
  UserPlus,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { ApiError, api, setStaffToken } from '../api';
import { EMAILJS_CONFIG, EMAILJS_TEMPLATE_HTML, sendEmailViaEmailJs } from '../lib/emailjs';
import { optimizeImageUpload } from '../lib/imageUpload';
import type {
  AdminAuthRequest,
  AdminLogRecord,
  Announcement,
  SheetsBackendStatus,
  StaffAdminProfile,
  StaffUserRecord,
} from '../types';
import { RealmImage } from './RealmImage';

interface StaffViewProps {
  announcements: Announcement[];
  onRefreshAll: () => void;
}

export function StaffView({ announcements, onRefreshAll }: StaffViewProps) {
  const [authed, setAuthed] = useState(false);
  const [checking, setChecking] = useState(true);
  const [loginAdminId, setLoginAdminId] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [authError, setAuthError] = useState('');
  const [currentAdmin, setCurrentAdmin] = useState<StaffAdminProfile | null>(null);
  const [adminsList, setAdminsList] = useState<StaffAdminProfile[]>([]);
  const [adminLogs, setAdminLogs] = useState<AdminLogRecord[]>([]);
  const [logSearch, setLogSearch] = useState('');
  const [logAdminFilter, setLogAdminFilter] = useState('all');
  const [logsLoading, setLogsLoading] = useState(false);

  const [tab, setTab] = useState<
    | 'applications'
    | 'all_users'
    | 'email'
    | 'hiring_admin'
    | 'auth_requests'
    | 'logs'
    | 'announcements'
    | 'server'
    | 'sheets'
  >('applications');
  const [authRequests, setAuthRequests] = useState<AdminAuthRequest[]>([]);
  const [authReqLoading, setAuthReqLoading] = useState(false);
  const [reviewingReqId, setReviewingReqId] = useState<string | null>(null);
  const [showRequestAccess, setShowRequestAccess] = useState(false);
  const [reqAccessReason, setReqAccessReason] = useState('');
  const [reqAccessSending, setReqAccessSending] = useState(false);
  const [reqAccessMsg, setReqAccessMsg] = useState('');
  const [reqAccessError, setReqAccessError] = useState('');
  const [hasPendingAuthRequest, setHasPendingAuthRequest] = useState(false);
  const [users, setUsers] = useState<StaffUserRecord[]>([]);
  const [statusFilter, setStatusFilter] = useState<'all' | 'pending_review' | 'approved' | 'suspended' | 'banned' | 'rejected'>('all');
  const [selectedApplicant, setSelectedApplicant] = useState<StaffUserRecord | null>(null);
  const [actionMsg, setActionMsg] = useState('');
  const [autoEmailOnDecision, setAutoEmailOnDecision] = useState(true);

  // Staff Email Users (EmailJS) composer state
  const [emailSelectedUserId, setEmailSelectedUserId] = useState<string>('');
  const [emailRecipient, setEmailRecipient] = useState('');
  const [emailRecipientName, setEmailRecipientName] = useState('');
  const [emailSubject, setEmailSubject] = useState('');
  const [emailMessage, setEmailMessage] = useState('');
  const [emailSending, setEmailSending] = useState(false);
  const [emailError, setEmailError] = useState('');
  const [emailSuccess, setEmailSuccess] = useState('');
  const [copiedEmailTpl, setCopiedEmailTpl] = useState(false);

  // Hiring Admin form state
  const [newAdminId, setNewAdminId] = useState('');
  const [newAdminUsername, setNewAdminUsername] = useState('');
  const [newAdminEmail, setNewAdminEmail] = useState('');
  const [newAdminPassword, setNewAdminPassword] = useState('');
  const [hiringError, setHiringError] = useState('');
  const [hiringSaving, setHiringSaving] = useState(false);
  const [adminSuspendReason, setAdminSuspendReason] = useState('');

  // All User tab state
  const [userSearch, setUserSearch] = useState('');
  const [allUserFilter, setAllUserFilter] = useState<'all' | 'approved' | 'pending_review' | 'suspended' | 'banned' | 'rejected'>('all');
  const [managedUser, setManagedUser] = useState<StaffUserRecord | null>(null);
  const [editingInfo, setEditingInfo] = useState(false);
  const [editForm, setEditForm] = useState({
    fullName: '',
    nickName: '',
    gameUsername: '',
    websiteTag: '',
    age: '',
    country: '',
    email: '',
    aboutMe: '',
    profilePic: '',
  });
  const [editError, setEditError] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);
  const [modReason, setModReason] = useState('');
  const [banDays, setBanDays] = useState('7');
  const [resetIpsOnRestore, setResetIpsOnRestore] = useState(true);

  // Announcement form
  const [annTitle, setAnnTitle] = useState('');
  const [annCategory, setAnnCategory] = useState('Patch Notes');
  const [annSummary, setAnnSummary] = useState('');
  const [annContent, setAnnContent] = useState('');
  const [annImage, setAnnImage] = useState(
    '/src/assets/images/announcement_season_update_1797182287769.jpg'
  );
  const [annUploadedPhoto, setAnnUploadedPhoto] = useState('');
  const [annPhotoError, setAnnPhotoError] = useState('');

  // Server settings form
  const [serverName, setServerName] = useState('Ironvale Craft');
  const [displayIp, setDisplayIp] = useState('cheerleader-td.tun.ply.gg');
  const [mcHost, setMcHost] = useState('');
  const [mcPort, setMcPort] = useState('19132');
  const [version, setVersion] = useState('Java & Bedrock 1.21.4');
  const [motd, setMotd] = useState('');
  const [maxPlayers, setMaxPlayers] = useState('250');
  const [serverSaving, setServerSaving] = useState(false);
  const [serverRefreshing, setServerRefreshing] = useState(false);
  const [serverError, setServerError] = useState('');
  const [serverSuccess, setServerSuccess] = useState('');
  const serverFormDirtyRef = useRef(false);
  const serverSavingRef = useRef(false);
  const serverSettingsEpochRef = useRef(0);
  const lastServerSaveAtRef = useRef(0);

  // Google Sheets primary server state
  const [sheetsStatus, setSheetsStatus] = useState<SheetsBackendStatus | null>(null);
  const [appsScriptCode, setAppsScriptCode] = useState('');
  const [sheetsUrlInput, setSheetsUrlInput] = useState('');
  const [sheetsSecretInput, setSheetsSecretInput] = useState('');
  const [sheetsBusy, setSheetsBusy] = useState(false);
  const [sheetsMsg, setSheetsMsg] = useState('');
  const [sheetsErr, setSheetsErr] = useState('');
  const [copiedCodeGs, setCopiedCodeGs] = useState(false);

  const applyServerSettingsFields = (sRes: {
    serverName: string;
    displayIp: string;
    mcHost: string;
    mcPort: string;
    version: string;
    motd: string;
    maxPlayers: string;
  }) => {
    setServerName(sRes.serverName);
    setDisplayIp(sRes.displayIp);
    setMcHost(sRes.mcHost);
    setMcPort(sRes.mcPort);
    setVersion(sRes.version);
    setMotd(sRes.motd);
    setMaxPlayers(sRes.maxPlayers);
  };

  const markServerFormDirty = () => {
    serverFormDirtyRef.current = true;
    serverSettingsEpochRef.current += 1;
    setServerError('');
    setServerSuccess('');
  };

  const loadSheetsStatus = async () => {
    if (!currentAdmin?.isSuperAdmin) return;
    try {
      const shRes = await api.getSheetsStatus();
      setSheetsStatus(shRes.status);
      setAppsScriptCode(shRes.scriptCode);
    } catch {
      // Ignored if unavailable
    }
  };

  const loadStaffData = async (forceServerSettings = false) => {
    const settingsEpochAtStart = serverSettingsEpochRef.current;
    try {
      const [uRes, sRes, aRes] = await Promise.all([
        api.getStaffUsers(),
        api.getServerSettings(forceServerSettings),
        api.getStaffAdmins(),
      ]);
      setUsers(uRes.users);
      if (
        forceServerSettings ||
        (!serverFormDirtyRef.current &&
          !serverSavingRef.current &&
          serverSettingsEpochRef.current === settingsEpochAtStart &&
          Date.now() - lastServerSaveAtRef.current > 10_000)
      ) {
        applyServerSettingsFields(sRes);
        serverFormDirtyRef.current = false;
        serverSettingsEpochRef.current += 1;
      }
      setCurrentAdmin(aRes.currentAdmin);
      setAdminsList(aRes.admins);
      if (aRes.currentAdmin.isSuperAdmin) {
        const [lRes, reqRes, shRes] = await Promise.all([
          api.getAdminLogs(),
          api.getAdminAuthRequests(),
          api.getSheetsStatus(),
        ]);
        setAdminLogs(lRes.logs);
        setAuthRequests(reqRes.requests);
        setSheetsStatus(shRes.status);
        setAppsScriptCode(shRes.scriptCode);
      } else {
        setAdminLogs([]);
        setAuthRequests([]);
        setSheetsStatus(null);
        setAppsScriptCode('');
      }
    } catch {
      // Token may have expired or admin authorization was revoked
      setStaffToken(null);
      setAuthed(false);
      setCurrentAdmin(null);
      setAdminsList([]);
      setAdminLogs([]);
      setAuthRequests([]);
      setSheetsStatus(null);
      setAppsScriptCode('');
    }
  };

  const refreshAdminLogs = async () => {
    if (!currentAdmin?.isSuperAdmin) return;
    setLogsLoading(true);
    try {
      const lRes = await api.getAdminLogs();
      setAdminLogs(lRes.logs);
    } catch {
      // Handled smoothly
    } finally {
      setLogsLoading(false);
    }
  };

  const refreshAuthRequests = async () => {
    if (!currentAdmin?.isSuperAdmin) return;
    setAuthReqLoading(true);
    try {
      const reqRes = await api.getAdminAuthRequests();
      setAuthRequests(reqRes.requests);
    } catch {
      // Handled smoothly
    } finally {
      setAuthReqLoading(false);
    }
  };

  useEffect(() => {
    api
      .getStaffStatus()
      .then((res) => {
        setAuthed(res.isAuthenticated);
        setCurrentAdmin(res.admin);
        if (res.isAuthenticated) {
          loadStaffData();
        }
      })
      .finally(() => setChecking(false));
  }, []);

  useEffect(() => {
    if (!authed) return;
    const refreshStaffLists = async () => {
      if (document.visibilityState !== 'visible') return;
      const shouldPollServerSettings =
        !serverFormDirtyRef.current &&
        !serverSavingRef.current &&
        Date.now() - lastServerSaveAtRef.current > 10_000;
      const settingsEpochAtStart = serverSettingsEpochRef.current;
      try {
        const [uRes, aRes, sRes] = await Promise.all([
          api.getStaffUsers(),
          api.getStaffAdmins(),
          shouldPollServerSettings ? api.getServerSettings() : Promise.resolve(null),
        ]);
        setUsers(uRes.users);
        setCurrentAdmin(aRes.currentAdmin);
        setAdminsList(aRes.admins);
        if (
          sRes &&
          !serverFormDirtyRef.current &&
          !serverSavingRef.current &&
          serverSettingsEpochRef.current === settingsEpochAtStart &&
          Date.now() - lastServerSaveAtRef.current > 10_000
        ) {
          applyServerSettingsFields(sRes);
        }
        if (aRes.currentAdmin.isSuperAdmin) {
          const [lRes, reqRes, shRes] = await Promise.all([
            api.getAdminLogs(),
            api.getAdminAuthRequests(),
            api.getSheetsStatus(),
          ]);
          setAdminLogs(lRes.logs);
          setAuthRequests(reqRes.requests);
          setSheetsStatus(shRes.status);
        } else {
          setSheetsStatus(null);
          setAppsScriptCode('');
        }
      } catch {
        // Keep current view stable if transient network issue occurs
      }
    };
    const interval = setInterval(() => {
      void refreshStaffLists();
    }, 4000);
    return () => clearInterval(interval);
  }, [authed]);

  const handleStaffAuth = async (e: FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setReqAccessError('');
    setReqAccessMsg('');
    try {
      const res = await api.loginStaff(loginAdminId, loginPassword);
      setStaffToken(res.token);
      setCurrentAdmin(res.admin);
      setAuthed(true);
      setShowRequestAccess(false);
      setHasPendingAuthRequest(false);
      setReqAccessReason('');
      setLoginPassword('');
      await loadStaffData();
    } catch (err) {
      if (err instanceof ApiError && err.data?.needsAuthorization) {
        setShowRequestAccess(true);
        const alreadyPending = Boolean(err.data?.hasPendingRequest);
        setHasPendingAuthRequest(alreadyPending);
        if (alreadyPending) {
          setReqAccessMsg('Your authorization request is already pending review from Head Admin (Rahin).');
        }
      }
      setAuthError(err instanceof Error ? err.message : 'Authorization failed.');
    }
  };

  const handleSubmitAuthRequest = async (e: FormEvent) => {
    e.preventDefault();
    setReqAccessError('');
    setReqAccessMsg('');
    if (!loginAdminId.trim() || !loginPassword) {
      setReqAccessError('Enter your Admin ID and password above before sending an authorization request.');
      return;
    }
    setReqAccessSending(true);
    try {
      const res = await api.submitAdminAuthRequest({
        adminId: loginAdminId.trim(),
        password: loginPassword,
        reason: reqAccessReason.trim(),
      });
      setHasPendingAuthRequest(true);
      setAuthError('');
      setReqAccessMsg(
        res.alreadyPending
          ? 'Updated your pending authorization request for Head Admin (Rahin).'
          : 'Authorization request sent to Head Admin (Rahin). You can sign in once Rahin approves it.'
      );
    } catch (err) {
      setReqAccessError(err instanceof Error ? err.message : 'Could not submit authorization request.');
    } finally {
      setReqAccessSending(false);
    }
  };

  const handleReviewAuthRequest = async (
    requestId: string,
    adminIdLabel: string,
    action: 'approve' | 'deny' | 'revoke',
    resetIps = false
  ) => {
    setActionMsg('');
    setReviewingReqId(requestId);
    try {
      const res = await api.reviewAdminAuthRequest(requestId, { action, resetIps });
      setAuthRequests(res.requests);
      const aRes = await api.getStaffAdmins();
      setCurrentAdmin(aRes.currentAdmin);
      setAdminsList(aRes.admins);
      await refreshAdminLogs();
      if (action === 'approve') {
        setActionMsg(
          resetIps
            ? `Authorized "${adminIdLabel}" and cleared their saved IPs.`
            : `Authorized "${adminIdLabel}" to sign in to the Staff Console.`
        );
      } else if (action === 'deny') {
        setActionMsg(`Denied authorization request for "${adminIdLabel}".`);
      } else {
        setActionMsg(`Revoked Staff Console authorization for "${adminIdLabel}".`);
      }
    } catch (err) {
      setActionMsg(err instanceof Error ? err.message : 'Unable to update authorization request.');
    } finally {
      setReviewingReqId(null);
    }
  };

  const handleStaffLogout = () => {
    setStaffToken(null);
    setAuthed(false);
    setCurrentAdmin(null);
    setAdminsList([]);
    setAdminLogs([]);
    setAuthRequests([]);
    setSheetsStatus(null);
    setAppsScriptCode('');
    setTab('applications');
    setLoginPassword('');
    setActionMsg('');
  };

  const handleCreateAdmin = async (e: FormEvent) => {
    e.preventDefault();
    setHiringError('');
    setActionMsg('');
    setHiringSaving(true);
    try {
      await api.createStaffAdmin({
        adminId: newAdminId,
        username: newAdminUsername,
        email: newAdminEmail,
        password: newAdminPassword,
      });
      const aRes = await api.getStaffAdmins();
      setCurrentAdmin(aRes.currentAdmin);
      setAdminsList(aRes.admins);
      setActionMsg(`Added new admin "${newAdminId.trim()}". Their login IPs will be tracked automatically (up to 150 IPs per month).`);
      setNewAdminId('');
      setNewAdminUsername('');
      setNewAdminEmail('');
      setNewAdminPassword('');
    } catch (err) {
      setHiringError(err instanceof Error ? err.message : 'Unable to add admin.');
    } finally {
      setHiringSaving(false);
    }
  };

  const handleAdminModeration = async (
    targetId: number,
    adminIdLabel: string,
    action: 'suspend' | 'unsuspend' | 'reset_ips',
    resetIps = false
  ) => {
    setHiringError('');
    setActionMsg('');
    try {
      await api.updateStaffAdmin(targetId, {
        action,
        reason: action === 'suspend' ? adminSuspendReason.trim() : undefined,
        resetIps,
      });
      const aRes = await api.getStaffAdmins();
      setCurrentAdmin(aRes.currentAdmin);
      setAdminsList(aRes.admins);
      if (action === 'suspend') {
        setAdminSuspendReason('');
        setActionMsg(`Suspended admin "${adminIdLabel}".`);
      } else if (action === 'unsuspend') {
        setActionMsg(
          resetIps
            ? `Unsuspended admin "${adminIdLabel}" and cleared saved IPs.`
            : `Unsuspended admin "${adminIdLabel}".`
        );
      } else {
        setActionMsg(`Cleared saved IP list for admin "${adminIdLabel}".`);
      }
    } catch (err) {
      setHiringError(err instanceof Error ? err.message : 'Failed to update admin status.');
    }
  };

  const filteredUsers = useMemo(() => {
    if (statusFilter === 'all') return users;
    return users.filter((u) => u.status === statusFilter);
  }, [users, statusFilter]);

  const filteredLogs = useMemo(() => {
    const q = logSearch.trim().toLowerCase();
    return adminLogs.filter((l) => {
      if (logAdminFilter !== 'all' && l.adminId !== logAdminFilter) return false;
      if (!q) return true;
      return (
        l.adminId.toLowerCase().includes(q) ||
        l.adminUsername.toLowerCase().includes(q) ||
        l.adminEmail.toLowerCase().includes(q) ||
        l.action.toLowerCase().includes(q) ||
        l.target.toLowerCase().includes(q) ||
        l.details.toLowerCase().includes(q) ||
        l.ipAddress.toLowerCase().includes(q)
      );
    });
  }, [adminLogs, logSearch, logAdminFilter]);

  const logAdminIds = useMemo(() => {
    const set = new Set<string>();
    for (const l of adminLogs) set.add(l.adminId);
    return Array.from(set);
  }, [adminLogs]);

  const allUsersFiltered = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    return users.filter((u) => {
      const statusOk = allUserFilter === 'all' || u.status === allUserFilter;
      if (!statusOk) return false;
      if (!q) return true;
      return (
        u.fullName.toLowerCase().includes(q) ||
        u.nickName.toLowerCase().includes(q) ||
        u.gameUsername.toLowerCase().includes(q) ||
        u.websiteTag.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.country.toLowerCase().includes(q)
      );
    });
  }, [users, userSearch, allUserFilter]);

  const syncManagedAndSelected = (updatedList: StaffUserRecord[], userId: number) => {
    const refreshed = updatedList.find((u) => u.id === userId) || null;
    if (selectedApplicant && selectedApplicant.id === userId) {
      setSelectedApplicant(refreshed);
    }
    if (managedUser && managedUser.id === userId) {
      setManagedUser(refreshed);
    }
  };

  const openManageUser = (u: StaffUserRecord) => {
    setManagedUser(u);
    setEditingInfo(false);
    setEditError('');
    setModReason('');
    setBanDays('7');
    setEditForm({
      fullName: u.fullName,
      nickName: u.nickName,
      gameUsername: u.gameUsername,
      websiteTag: u.websiteTag,
      age: String(u.age),
      country: u.country,
      email: u.email,
      aboutMe: u.aboutMe,
      profilePic: u.profilePic,
    });
  };

  const handleUserStatus = async (
    userId: number,
    status: string,
    resetIps = false,
    extra?: { action?: string; reason?: string; banDays?: number }
  ) => {
    setActionMsg('');
    const targetBefore = users.find((u) => u.id === userId);
    const shouldNotifyDecision =
      autoEmailOnDecision &&
      targetBefore &&
      targetBefore.status === 'pending_review' &&
      (status === 'approved' || status === 'rejected');

    try {
      await api.updateStaffUser(userId, status, resetIps, extra);
      const uRes = await api.getStaffUsers();
      setUsers(uRes.users);
      syncManagedAndSelected(uRes.users, userId);
      const label = extra?.action ? extra.action.replace('_', ' ') : status;

      if (shouldNotifyDecision && targetBefore) {
        const subject =
          status === 'approved'
            ? 'Ironvale Craft — Application Approved!'
            : 'Ironvale Craft — Application Update';
        const message =
          status === 'approved'
            ? `Congratulations ${targetBefore.nickName}! Your Ironvale Craft membership application (${targetBefore.gameUsername}) has been approved.\n\nSign in to your Profile anytime to copy the private Server Address & Port and join the realm.`
            : `Hello ${targetBefore.nickName},\n\nThank you for applying to Ironvale Craft. After staff review, your current application was declined. You may contact our team if you have any questions.`;
        try {
          await sendEmailViaEmailJs({
            toEmail: targetBefore.email,
            toName: targetBefore.nickName,
            subject,
            message,
            fromName: currentAdmin?.username || 'Ironvale Craft Staff',
            replyTo: currentAdmin?.email || 'rahinemp@gmail.com',
          });
          await api
            .logStaffEmail({
              recipientEmail: targetBefore.email,
              recipientName: targetBefore.nickName,
              subject,
            })
            .catch(() => {});
          setActionMsg(`Updated player #${userId} (${label}) and sent EmailJS notification to ${targetBefore.email}.`);
          return;
        } catch {
          setActionMsg(`Updated player #${userId} (${label}), but EmailJS notification could not be sent.`);
          return;
        }
      }

      setActionMsg(`Updated player #${userId} (${label}).`);
    } catch (err) {
      setActionMsg(err instanceof Error ? err.message : 'Failed to update user.');
    }
  };

  const openEmailComposerForUser = (u: StaffUserRecord) => {
    setTab('email');
    setSelectedApplicant(null);
    setManagedUser(null);
    setEmailSelectedUserId(String(u.id));
    setEmailRecipient(u.email);
    setEmailRecipientName(u.nickName || u.fullName);
    setEmailError('');
    setEmailSuccess('');
    if (!emailSubject.trim()) {
      setEmailSubject('Ironvale Craft — Account Update');
      setEmailMessage(
        `Hello ${u.nickName || u.fullName},\n\nWe are reaching out regarding your Ironvale Craft account (${u.gameUsername}).\n\nBest regards,\nIronvale Craft Staff`
      );
    }
  };

  const applyEmailPreset = (preset: 'approved' | 'declined' | 'notice' | 'custom') => {
    const name = emailRecipientName.trim() || 'Player';
    if (preset === 'approved') {
      setEmailSubject('Ironvale Craft — Application Approved!');
      setEmailMessage(
        `Congratulations ${name}!\n\nYour Ironvale Craft membership application has been approved. Sign in to your User Profile to view and copy your private Server Address and Port.\n\nSee you in-game!`
      );
    } else if (preset === 'declined') {
      setEmailSubject('Ironvale Craft — Application Update');
      setEmailMessage(
        `Hello ${name},\n\nThank you for applying to Ironvale Craft. Unfortunately, your application was not approved at this time.\n\nBest regards,\nIronvale Craft Staff`
      );
    } else if (preset === 'notice') {
      setEmailSubject('Ironvale Craft — Important Account Notice');
      setEmailMessage(
        `Hello ${name},\n\nOur staff team wanted to inform you about a recent update on your Ironvale Craft account. Please sign in to check your profile details.\n\nRegards,\nIronvale Craft Staff`
      );
    } else {
      setEmailSubject('');
      setEmailMessage('');
    }
  };

  const handleSendStaffEmail = async (e: FormEvent) => {
    e.preventDefault();
    setEmailError('');
    setEmailSuccess('');
    const to = emailRecipient.trim();
    const subject = emailSubject.trim();
    const message = emailMessage.trim();
    if (!to || !subject || !message) {
      setEmailError('Please provide a recipient email, subject, and message.');
      return;
    }

    setEmailSending(true);
    try {
      await sendEmailViaEmailJs({
        toEmail: to,
        toName: emailRecipientName.trim() || to.split('@')[0],
        subject,
        message,
        fromName: currentAdmin?.username ? `${currentAdmin.username} (Ironvale Staff)` : 'Ironvale Craft Staff',
        replyTo: currentAdmin?.email || 'rahinemp@gmail.com',
      });
      await api
        .logStaffEmail({
          recipientEmail: to,
          recipientName: emailRecipientName.trim(),
          subject,
        })
        .catch(() => {});
      setEmailSuccess(`Email delivered to ${to} via EmailJS.`);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : typeof err === 'object' && err !== null && 'text' in err
            ? String((err as { text: unknown }).text)
            : 'EmailJS could not send the email. Verify template_991agxe variables in EmailJS.';
      setEmailError(msg);
    } finally {
      setEmailSending(false);
    }
  };

  const handleCopyEmailTemplate = async () => {
    let copied = false;
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(EMAILJS_TEMPLATE_HTML);
        copied = true;
      }
    } catch {
      copied = false;
    }
    if (!copied) {
      try {
        const textarea = document.createElement('textarea');
        textarea.value = EMAILJS_TEMPLATE_HTML;
        textarea.setAttribute('readonly', '');
        textarea.style.position = 'fixed';
        textarea.style.opacity = '0';
        document.body.appendChild(textarea);
        textarea.select();
        copied = document.execCommand('copy');
        document.body.removeChild(textarea);
      } catch {
        copied = false;
      }
    }
    if (copied) {
      setCopiedEmailTpl(true);
      setTimeout(() => setCopiedEmailTpl(false), 2000);
    }
  };

  const handleEditProfileUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const optimized = await optimizeImageUpload(file, {
        maxDimension: 512,
        maxBytes: 450_000,
      });
      setEditForm((prev) => ({ ...prev, profilePic: optimized }));
      setEditError('');
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'Unable to process profile picture.');
    }
  };

  const handleSaveUserInfo = async (e: FormEvent) => {
    e.preventDefault();
    if (!managedUser) return;
    setEditError('');
    setSavingEdit(true);
    try {
      await api.updateStaffUserInfo(managedUser.id, {
        fullName: editForm.fullName,
        nickName: editForm.nickName,
        gameUsername: editForm.gameUsername,
        websiteTag: editForm.websiteTag,
        age: Number(editForm.age),
        country: editForm.country,
        email: editForm.email,
        aboutMe: editForm.aboutMe,
        profilePic: editForm.profilePic,
      });
      const uRes = await api.getStaffUsers();
      setUsers(uRes.users);
      syncManagedAndSelected(uRes.users, managedUser.id);
      setEditingInfo(false);
      setActionMsg(`Saved updated details for player #${managedUser.id}.`);
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'Unable to save user changes.');
    } finally {
      setSavingEdit(false);
    }
  };

  const formatUserStatus = (u: StaffUserRecord) => {
    if (u.status === 'banned') {
      if (u.banType === 'temporary' && u.banUntil) {
        return `Banned until ${new Date(u.banUntil).toLocaleDateString()}`;
      }
      return 'Permanently Banned';
    }
    if (u.status === 'pending_review') return 'Pending Review';
    if (u.status === 'approved') return 'Approved';
    if (u.status === 'suspended') return 'Suspended';
    return 'Declined';
  };

  const handleAnnouncementPhotoUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const optimized = await optimizeImageUpload(file, {
        maxDimension: 1280,
        maxBytes: 900_000,
      });
      setAnnUploadedPhoto(optimized);
      setAnnPhotoError('');
    } catch (err) {
      setAnnPhotoError(err instanceof Error ? err.message : 'Unable to process announcement photo.');
    }
  };

  const handlePublishAnnouncement = async (e: FormEvent) => {
    e.preventDefault();
    setActionMsg('');
    setAnnPhotoError('');
    try {
      await api.createAnnouncement({
        title: annTitle,
        category: annCategory,
        summary: annSummary,
        content: annContent,
        imageUrl: annUploadedPhoto || annImage,
      });
      setAnnTitle('');
      setAnnSummary('');
      setAnnContent('');
      setAnnUploadedPhoto('');
      onRefreshAll();
      setActionMsg('Announcement published.');
    } catch (err) {
      setActionMsg(err instanceof Error ? err.message : 'Unable to publish announcement.');
    }
  };

  const handleDeleteAnnouncement = async (id: number) => {
    try {
      await api.deleteAnnouncement(id);
      onRefreshAll();
      setActionMsg('Announcement deleted.');
    } catch (err) {
      setActionMsg(err instanceof Error ? err.message : 'Unable to delete announcement.');
    }
  };

  const handleReloadServerSettings = async () => {
    setServerError('');
    setServerSuccess('');
    setServerRefreshing(true);
    const epochAtStart = (serverSettingsEpochRef.current += 1);
    try {
      const fresh = await api.getServerSettings(true);
      if (serverSettingsEpochRef.current === epochAtStart && !serverSavingRef.current) {
        applyServerSettingsFields(fresh);
        serverFormDirtyRef.current = false;
        serverSettingsEpochRef.current += 1;
        setServerSuccess('Loaded latest Live Server Ping settings from server & Google Sheets.');
      }
    } catch (err) {
      setServerError(err instanceof Error ? err.message : 'Unable to reload server settings.');
    } finally {
      setServerRefreshing(false);
    }
  };

  const handleSaveSettings = async (e: FormEvent) => {
    e.preventDefault();
    setActionMsg('');
    setServerError('');
    setServerSuccess('');
    serverSavingRef.current = true;
    serverSettingsEpochRef.current += 1;
    setServerSaving(true);
    try {
      const saveRes = await api.updateServerSettings({
        serverName,
        displayIp,
        mcHost,
        mcPort,
        version,
        motd,
        maxPlayers,
      });
      if (saveRes.settings) {
        applyServerSettingsFields(saveRes.settings);
      }
      lastServerSaveAtRef.current = Date.now();
      serverSettingsEpochRef.current += 1;
      serverFormDirtyRef.current = false;
      onRefreshAll();
      if (currentAdmin?.isSuperAdmin) {
        void loadSheetsStatus();
      }
      if (saveRes.sheetsSynced === false) {
        const warn = `Saved locally, but Google Sheets sync failed: ${
          saveRes.sheetsError ||
          (currentAdmin?.isSuperAdmin
            ? 'Check Sheets Backend.'
            : 'Ask Head Admin (Rahin) to check the Sheets connection.')
        }`;
        setServerError(warn);
        setActionMsg(warn);
      } else {
        const okMsg = 'Server settings saved and synced to Google Sheets.';
        setServerSuccess(okMsg);
        setActionMsg(okMsg);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to save settings.';
      setServerError(msg);
      setActionMsg(msg);
    } finally {
      serverSavingRef.current = false;
      setServerSaving(false);
    }
  };

  const handleSaveSheetsConfig = async (e: FormEvent) => {
    e.preventDefault();
    setSheetsErr('');
    setSheetsMsg('');
    setSheetsBusy(true);
    try {
      const res = await api.saveSheetsConfig({
        scriptUrl: sheetsUrlInput.trim(),
        apiSecret: sheetsSecretInput.trim() ? sheetsSecretInput.trim() : undefined,
      });
      setSheetsStatus(res.status);
      setSheetsUrlInput('');
      setSheetsSecretInput('');
      await loadStaffData(true);
      onRefreshAll();
      setSheetsMsg(
        `Connected & synced with Google Sheet "${res.ping.spreadsheetName || 'Database'}".`
      );
    } catch (err) {
      setSheetsErr(err instanceof Error ? err.message : 'Unable to connect to Google Sheets.');
    } finally {
      setSheetsBusy(false);
    }
  };

  const handleTestSheetsConnection = async () => {
    setSheetsErr('');
    setSheetsMsg('');
    setSheetsBusy(true);
    try {
      const res = await api.testSheetsConnection({
        scriptUrl: sheetsUrlInput.trim() || undefined,
        apiSecret: sheetsSecretInput.trim() || undefined,
      });
      await loadSheetsStatus();
      setSheetsMsg(
        `Connection verified: "${res.spreadsheetName || 'Google Sheet'}" is reachable.`
      );
    } catch (err) {
      setSheetsErr(err instanceof Error ? err.message : 'Connection test failed.');
    } finally {
      setSheetsBusy(false);
    }
  };

  const handlePushToSheets = async () => {
    setSheetsErr('');
    setSheetsMsg('');
    setSheetsBusy(true);
    try {
      const res = await api.pushToSheets();
      setSheetsStatus(res.status);
      setSheetsMsg('All 11 tables pushed to Google Sheets successfully.');
    } catch (err) {
      setSheetsErr(err instanceof Error ? err.message : 'Push to Google Sheets failed.');
    } finally {
      setSheetsBusy(false);
    }
  };

  const handlePullFromSheets = async () => {
    setSheetsErr('');
    setSheetsMsg('');
    setSheetsBusy(true);
    try {
      const res = await api.pullFromSheets();
      setSheetsStatus(res.status);
      await loadStaffData(true);
      onRefreshAll();
      setSheetsMsg('Website database restored from Google Sheets successfully.');
    } catch (err) {
      setSheetsErr(err instanceof Error ? err.message : 'Pull from Google Sheets failed.');
    } finally {
      setSheetsBusy(false);
    }
  };

  const handleDisconnectSheets = async () => {
    setSheetsErr('');
    setSheetsMsg('');
    setSheetsBusy(true);
    try {
      const res = await api.disconnectSheetsConfig();
      setSheetsStatus(res.status);
      setSheetsMsg('Disconnected Google Sheets Web App URL.');
    } catch (err) {
      setSheetsErr(err instanceof Error ? err.message : 'Unable to disconnect.');
    } finally {
      setSheetsBusy(false);
    }
  };

  const handleCopyCodeGs = async () => {
    let copied = false;
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(appsScriptCode);
        copied = true;
      }
    } catch {
      copied = false;
    }
    if (!copied) {
      try {
        const textarea = document.createElement('textarea');
        textarea.value = appsScriptCode;
        textarea.setAttribute('readonly', '');
        textarea.style.position = 'fixed';
        textarea.style.opacity = '0';
        document.body.appendChild(textarea);
        textarea.select();
        copied = document.execCommand('copy');
        document.body.removeChild(textarea);
      } catch {
        copied = false;
      }
    }
    if (copied) {
      setCopiedCodeGs(true);
      setTimeout(() => setCopiedCodeGs(false), 2000);
    }
  };

  if (checking) {
    return (
      <div className="mx-auto max-w-4xl px-4 sm:px-6 py-10 md:py-14">
        <div className="h-48 rounded-xl border border-white/10 bg-[#13171a] animate-pulse" />
      </div>
    );
  }

  const pendingAuthRequests = authRequests.filter((r) => r.status === 'pending');
  const reviewedAuthRequests = authRequests.filter((r) => r.status !== 'pending');

  if (!authed) {
    return (
      <div className="mx-auto max-w-md px-4 sm:px-6 py-10 md:py-14">
        <div className="rounded-xl border border-white/10 bg-[#13171a] p-5 sm:p-6 md:p-8 space-y-5">
          <div className="flex items-center gap-2.5 text-emerald-400">
            <Shield className="h-5 w-5" />
            <span className="text-xs font-semibold tracking-wide">Staff Access</span>
          </div>
          <div>
            <h1 className="font-display text-2xl font-bold text-[#f0ede6]">
              Admin Login
            </h1>
            <p className="mt-1.5 text-sm text-[#9ea6af]">
              Head Admin (<span className="font-mono text-[#d6dce2]">Rahin</span>) signs in
              directly. Other admins require approval from{' '}
              <span className="font-mono text-[#d6dce2]">Rahin</span> (up to 150 IPs per month).
            </p>
          </div>

          <form onSubmit={handleStaffAuth} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-[#b4bcc5] mb-1.5">
                Admin ID
              </label>
              <input
                type="text"
                required
                value={loginAdminId}
                onChange={(e) => {
                  setLoginAdminId(e.target.value);
                  setAuthError('');
                  setReqAccessError('');
                }}
                placeholder="Enter Admin ID"
                className="w-full rounded-lg border border-white/15 bg-[#0e1114] px-3.5 py-2.5 font-mono text-sm text-[#f0ede6] focus:border-emerald-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#b4bcc5] mb-1.5">
                Password
              </label>
              <input
                type="password"
                required
                value={loginPassword}
                onChange={(e) => {
                  setLoginPassword(e.target.value);
                  setAuthError('');
                  setReqAccessError('');
                }}
                placeholder="Enter password"
                className="w-full rounded-lg border border-white/15 bg-[#0e1114] px-3.5 py-2.5 text-sm text-[#f0ede6] focus:border-emerald-500 focus:outline-none"
              />
            </div>

            {authError && (
              <div className="rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-200">
                {authError}
              </div>
            )}

            <button
              type="submit"
              className="w-full rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-500 cursor-pointer"
            >
              Sign In to Staff Console
            </button>
          </form>

          {loginAdminId.trim().toLowerCase() !== 'rahin' && (
            <div className="border-t border-white/10 pt-4 space-y-3">
              {!showRequestAccess ? (
                <button
                  type="button"
                  onClick={() => {
                    setShowRequestAccess(true);
                    setReqAccessError('');
                  }}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-400 hover:text-emerald-300 cursor-pointer"
                >
                  <KeyRound className="h-3.5 w-3.5" />
                  Need approval? Request authorization from Rahin
                </button>
              ) : (
                <form onSubmit={handleSubmitAuthRequest} className="space-y-3 rounded-lg border border-amber-500/30 bg-amber-500/5 p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2 text-amber-300">
                      <KeyRound className="h-4 w-4 shrink-0" />
                      <h2 className="text-xs font-semibold">
                        Request Authorization from Head Admin (Rahin)
                      </h2>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowRequestAccess(false)}
                      aria-label="Close authorization request panel"
                      className="text-[#8a939e] hover:text-[#f0ede6] cursor-pointer"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <p className="text-xs text-[#b4bcc5]">
                    Enter your Admin ID and password above, add a short note if needed, and send
                    your request to <span className="font-mono text-[#f0ede6]">Rahin</span>.
                  </p>

                  <textarea
                    rows={2}
                    maxLength={300}
                    value={reqAccessReason}
                    onChange={(e) => setReqAccessReason(e.target.value)}
                    placeholder="Reason for Staff Console access (optional)"
                    className="w-full rounded-lg border border-white/15 bg-[#0e1114] px-3 py-2 text-xs text-[#f0ede6] focus:border-emerald-500 focus:outline-none"
                  />

                  {reqAccessError && (
                    <div className="rounded-lg border border-red-500/30 bg-red-500/10 p-2.5 text-xs text-red-200">
                      {reqAccessError}
                    </div>
                  )}

                  {reqAccessMsg && (
                    <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-2.5 text-xs text-emerald-200">
                      {reqAccessMsg}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={reqAccessSending}
                    className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-amber-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-amber-500 disabled:opacity-60 cursor-pointer"
                  >
                    <Send className="h-3.5 w-3.5" />
                    {reqAccessSending
                      ? 'Sending Request...'
                      : hasPendingAuthRequest
                        ? 'Update Pending Request'
                        : 'Send Request to Rahin'}
                  </button>
                </form>
              )}
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl px-4 sm:px-6 py-8 md:py-12 space-y-6 md:space-y-8">
      <div className="flex flex-col gap-5 border-b border-white/10 pb-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2 text-xs text-[#9ea6af]">
              <span className="font-mono font-semibold text-emerald-400">
                {currentAdmin?.adminId}
              </span>
              <span aria-hidden="true">·</span>
              <span>{currentAdmin?.username}</span>
              <span aria-hidden="true">·</span>
              <span>{currentAdmin?.isSuperAdmin ? 'Head Admin' : 'Admin'}</span>
            </div>
            <h1 className="mt-1 font-display text-2xl sm:text-3xl font-bold text-[#f0ede6]">Staff Console</h1>
            <p className="mt-1 text-sm text-[#9ea6af]">
              Review membership applications, manage players, hire admins, publish announcements,
              and configure server ping settings.
            </p>
          </div>

          <button
            type="button"
            onClick={handleStaffLogout}
            className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-white/15 bg-[#15191c] px-4 py-2 text-xs font-medium text-[#cbd5e1] hover:bg-white/5 whitespace-nowrap shrink-0 self-start sm:self-auto cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5" />
            Admin Sign Out
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1 rounded-lg bg-[#15191c] p-1 border border-white/10 w-full sm:w-auto self-start">
          {(
            [
              ['applications', 'Applications & IPs'],
              ['all_users', 'All User'],
              ['email', 'Email Users'],
              ['hiring_admin', 'Hiring Admin'],
              ...(currentAdmin?.isSuperAdmin
                ? ([
                    [
                      'auth_requests',
                      pendingAuthRequests.length > 0
                        ? `Auth Requests (${pendingAuthRequests.length})`
                        : 'Auth Requests',
                    ],
                    ['logs', 'Logs'],
                  ] as const)
                : []),
              ['announcements', 'Announcements'],
              ['server', 'Live Server Ping'],
              ...(currentAdmin?.isSuperAdmin ? ([['sheets', 'Sheets Backend']] as const) : []),
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                setTab(id);
                if (id === 'auth_requests') refreshAuthRequests();
                if (id === 'logs') refreshAdminLogs();
                if (id === 'sheets') loadSheetsStatus();
                if (
                  id === 'server' &&
                  !serverFormDirtyRef.current &&
                  !serverSavingRef.current &&
                  Date.now() - lastServerSaveAtRef.current > 10_000
                ) {
                  setServerError('');
                  setServerSuccess('');
                  const settingsEpochAtStart = serverSettingsEpochRef.current;
                  api
                    .getServerSettings()
                    .then((sRes) => {
                      if (
                        !serverFormDirtyRef.current &&
                        !serverSavingRef.current &&
                        serverSettingsEpochRef.current === settingsEpochAtStart &&
                        Date.now() - lastServerSaveAtRef.current > 10_000
                      ) {
                        applyServerSettingsFields(sRes);
                      }
                    })
                    .catch(() => {});
                }
              }}
              className={`rounded-md px-3 py-1.5 text-xs font-medium cursor-pointer whitespace-nowrap shrink-0 ${
                tab === id
                  ? 'bg-emerald-600 text-white'
                  : id === 'auth_requests' && pendingAuthRequests.length > 0
                    ? 'text-amber-300 hover:text-amber-200'
                    : 'text-[#a1a8b0] hover:text-[#f0ede6]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {actionMsg && (
        <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3.5 text-sm text-emerald-300">
          {actionMsg}
        </div>
      )}

      {tab === 'applications' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1 rounded-lg bg-[#15191c] p-1 border border-white/10 w-fit">
              {(
                [
                  ['all', 'All Applications'],
                  ['pending_review', 'Pending Review'],
                  ['approved', 'Approved'],
                  ['suspended', 'Suspended'],
                  ['banned', 'Banned'],
                  ['rejected', 'Declined'],
                ] as const
              ).map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setStatusFilter(val)}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium cursor-pointer whitespace-nowrap shrink-0 ${
                    statusFilter === val ? 'bg-emerald-600 text-white' : 'text-[#a1a8b0] hover:text-[#f0ede6]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <label className="inline-flex items-center gap-2 text-xs text-[#cbd5e1] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={autoEmailOnDecision}
                onChange={(e) => setAutoEmailOnDecision(e.target.checked)}
                className="h-4 w-4 rounded border-white/20 bg-[#0e1114] accent-emerald-600"
              />
              <span>Auto-email applicant via EmailJS on Approve / Decline</span>
            </label>
          </div>

          {filteredUsers.length === 0 ? (
            <div className="rounded-xl border border-white/10 bg-[#13171a] p-10 text-center text-sm text-[#939ca6]">
              No applications match this filter.
            </div>
          ) : (
            <div className="divide-y divide-white/10 rounded-xl border border-white/10 bg-[#13171a]">
              {filteredUsers.map((u) => (
                <div
                  key={u.id}
                  className="p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-6"
                >
                  <div className="flex items-start gap-4">
                    <RealmImage
                      src={u.profilePic}
                      alt={u.fullName}
                      className="h-14 w-14 rounded-xl object-cover border border-white/15 shrink-0"
                    />
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span
                          className={`font-semibold ${
                            u.status === 'approved'
                              ? 'text-emerald-400'
                              : u.status === 'pending_review'
                                ? 'text-amber-400'
                                : 'text-red-400'
                          }`}
                        >
                          {u.status}
                        </span>
                        <span className="text-[#8a939e]">·</span>
                        <span className="font-mono text-[#d1d6dc]">{u.websiteTag}</span>
                        <span className="text-[#8a939e]">·</span>
                        <span className="font-mono text-[#a1a8b0] tabular-nums">
                          {u.ips.length} / 100 IPs (30d)
                        </span>
                        <span className="text-[#8a939e]">·</span>
                        <time dateTime={u.createdAt} className="text-[#8a939e]">
                          Applied {new Date(u.createdAt).toLocaleDateString()}
                        </time>
                      </div>
                      <h2 className="font-display text-lg font-semibold text-[#f0ede6]">
                        {u.fullName} ({u.nickName}) — IGN: <span className="font-mono">{u.gameUsername}</span>
                      </h2>
                      <p className="text-xs text-[#9ea6af]">
                        {u.email} · Age {u.age} · {u.country}
                      </p>
                      <p className="text-sm text-[#c2c8cf] line-clamp-2">{u.aboutMe}</p>
                      <div className="flex flex-wrap gap-3 pt-1 text-xs font-mono text-[#8a939e]">
                        {u.ips.map((ip) => (
                          <span key={ip.ip_address}>
                            IP: {ip.ip_address} ({ip.login_count}x)
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => openEmailComposerForUser(u)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-[#191e22] px-3 py-2 text-xs font-medium text-[#cbd5e1] hover:border-emerald-500/60 hover:text-white whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Mail className="h-3.5 w-3.5" />
                      Email
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedApplicant(u)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-[#191e22] px-3.5 py-2 text-xs font-medium text-[#f0ede6] hover:border-white/30 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Eye className="h-3.5 w-3.5" />
                      View Full Application
                    </button>
                    {u.status !== 'approved' && (
                      <button
                        type="button"
                        onClick={() => handleUserStatus(u.id, 'approved', u.status === 'suspended')}
                        className="rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-500 cursor-pointer"
                      >
                        {u.status === 'suspended' ? 'Unsuspend & Reset IPs' : 'Approve'}
                      </button>
                    )}
                    {u.status !== 'suspended' && (
                      <button
                        type="button"
                        onClick={() => handleUserStatus(u.id, 'suspended', false)}
                        className="rounded-lg border border-red-500/40 px-3.5 py-2 text-xs font-medium text-red-300 hover:bg-red-500/10 cursor-pointer"
                      >
                        Suspend
                      </button>
                    )}
                    {u.status === 'pending_review' && (
                      <button
                        type="button"
                        onClick={() => handleUserStatus(u.id, 'rejected', false)}
                        className="rounded-lg border border-white/15 px-3.5 py-2 text-xs font-medium text-[#cbd5e1] hover:bg-white/5 cursor-pointer"
                      >
                        Decline
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}

          {selectedApplicant && (
            <div
              className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
              role="dialog"
              aria-modal="true"
              aria-labelledby="full-app-title"
            >
              <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-xl border border-white/15 bg-[#13171a] p-6 md:p-8 space-y-6">
                <div className="flex items-start justify-between gap-4 border-b border-white/10 pb-5">
                  <div className="flex items-center gap-4">
                    <RealmImage
                      src={selectedApplicant.profilePic}
                      alt={selectedApplicant.fullName}
                      className="h-16 w-16 rounded-xl object-cover border border-white/15 shrink-0"
                    />
                    <div>
                      <div className="flex items-center gap-2 text-xs">
                        <span
                          className={`font-semibold ${
                            selectedApplicant.status === 'approved'
                              ? 'text-emerald-400'
                              : selectedApplicant.status === 'pending_review'
                                ? 'text-amber-400'
                                : 'text-red-400'
                          }`}
                        >
                          {selectedApplicant.status}
                        </span>
                        <span className="text-[#8a939e]">·</span>
                        <span className="text-[#939ca6] font-mono">
                          Application #{selectedApplicant.id}
                        </span>
                      </div>
                      <h2
                        id="full-app-title"
                        className="mt-1 font-display text-2xl font-bold text-[#f0ede6]"
                      >
                        {selectedApplicant.fullName}
                      </h2>
                      <p className="text-xs text-[#9ea6af]">
                        Submitted {new Date(selectedApplicant.createdAt).toLocaleString()}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedApplicant(null)}
                    className="rounded-lg p-1.5 text-[#a1a8b0] hover:bg-white/5 hover:text-white cursor-pointer"
                    aria-label="Close application details"
                  >
                    <X className="h-5 w-5" />
                  </button>
                </div>

                <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                  <div>
                    <dt className="text-xs text-[#8a939e]">Full Name</dt>
                    <dd className="mt-1 font-medium text-[#f0ede6]">{selectedApplicant.fullName}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-[#8a939e]">Nick Name</dt>
                    <dd className="mt-1 font-medium text-[#f0ede6]">{selectedApplicant.nickName}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-[#8a939e]">Game User Name (Minecraft IGN)</dt>
                    <dd className="mt-1 font-mono text-[#f0ede6]">{selectedApplicant.gameUsername}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-[#8a939e]">Website Tag Name</dt>
                    <dd className="mt-1 font-mono text-[#f0ede6]">{selectedApplicant.websiteTag}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-[#8a939e]">Age</dt>
                    <dd className="mt-1 font-mono tabular-nums text-[#f0ede6]">{selectedApplicant.age}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-[#8a939e]">Country Name</dt>
                    <dd className="mt-1 font-medium text-[#f0ede6]">{selectedApplicant.country}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-[#8a939e]">Email Address</dt>
                    <dd className="mt-1 font-medium text-[#f0ede6]">{selectedApplicant.email}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-[#8a939e]">Server Rules Agreement</dt>
                    <dd className="mt-1 font-medium text-emerald-400">
                      {selectedApplicant.agreedRules !== false ? 'Agreed to all conditions' : 'Not agreed'}
                    </dd>
                  </div>
                </dl>

                <div className="border-t border-white/10 pt-4 space-y-1.5">
                  <h3 className="text-xs font-medium text-[#8a939e]">About Me</h3>
                  <p className="text-sm leading-relaxed text-[#d1d6dc] whitespace-pre-line">
                    {selectedApplicant.aboutMe}
                  </p>
                </div>

                {selectedApplicant.suspensionReason && (
                  <div className="rounded-lg border border-red-500/30 bg-red-500/10 p-3.5 text-xs text-red-200">
                    <span className="font-semibold">Suspension Note: </span>
                    {selectedApplicant.suspensionReason}
                  </div>
                )}

                <div className="border-t border-white/10 pt-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-semibold text-[#f0ede6]">
                      Recorded IP History
                    </h3>
                    <span className="font-mono text-xs text-[#a1a8b0] tabular-nums">
                      {selectedApplicant.ips.length} / 100 unique IPs (30d)
                    </span>
                  </div>

                  <div className="divide-y divide-white/10 rounded-lg border border-white/10 bg-[#0e1114]">
                    {selectedApplicant.ips.map((ip) => (
                      <div
                        key={ip.ip_address}
                        className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                      >
                        <span className="font-mono text-[#f0ede6]">{ip.ip_address}</span>
                        <div className="flex items-center gap-3 text-[#8a939e]">
                          <span>First: {new Date(ip.first_seen_at).toLocaleDateString()}</span>
                          <span>Last: {new Date(ip.last_seen_at).toLocaleDateString()}</span>
                          <span className="font-mono tabular-nums text-[#cbd5e1]">
                            {ip.login_count}x
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-white/10 pt-4">
                  {selectedApplicant.status !== 'approved' && (
                    <button
                      type="button"
                      onClick={() =>
                        handleUserStatus(
                          selectedApplicant.id,
                          'approved',
                          selectedApplicant.status === 'suspended'
                        )
                      }
                      className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-500 cursor-pointer"
                    >
                      {selectedApplicant.status === 'suspended'
                        ? 'Unsuspend & Reset IPs'
                        : 'Approve Application'}
                    </button>
                  )}
                  {selectedApplicant.status !== 'suspended' && (
                    <button
                      type="button"
                      onClick={() => handleUserStatus(selectedApplicant.id, 'suspended', false)}
                      className="rounded-lg border border-red-500/40 px-4 py-2 text-xs font-medium text-red-300 hover:bg-red-500/10 cursor-pointer"
                    >
                      Suspend Account
                    </button>
                  )}
                  {selectedApplicant.status === 'pending_review' && (
                    <button
                      type="button"
                      onClick={() => handleUserStatus(selectedApplicant.id, 'rejected', false)}
                      className="rounded-lg border border-white/15 px-4 py-2 text-xs font-medium text-[#cbd5e1] hover:bg-white/5 cursor-pointer"
                    >
                      Decline Application
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setSelectedApplicant(null)}
                    className="rounded-lg border border-white/15 px-4 py-2 text-xs font-medium text-[#f0ede6] hover:bg-white/5 cursor-pointer"
                  >
                    Close
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {tab === 'all_users' && (
        <div className="space-y-5">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-1 rounded-lg bg-[#15191c] p-1 border border-white/10 w-fit">
              {(
                [
                  ['all', 'All'],
                  ['approved', 'Approved'],
                  ['pending_review', 'Pending'],
                  ['suspended', 'Suspended'],
                  ['banned', 'Banned'],
                  ['rejected', 'Declined'],
                ] as const
              ).map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setAllUserFilter(val)}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium cursor-pointer whitespace-nowrap shrink-0 ${
                    allUserFilter === val ? 'bg-emerald-600 text-white' : 'text-[#a1a8b0] hover:text-[#f0ede6]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center gap-3 w-full sm:w-auto">
              <span className="font-mono text-xs text-[#939ca6] tabular-nums">
                {allUsersFiltered.length} {allUsersFiltered.length === 1 ? 'user' : 'users'}
              </span>
              <div className="relative w-full sm:w-64">
                <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#8a939e]" />
                <input
                  type="search"
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                  placeholder="Search name, IGN, tag, email..."
                  className="w-full rounded-lg border border-white/15 bg-[#15191c] pl-9 pr-3 py-2 text-base sm:text-sm text-[#f0ede6] placeholder:text-[#7c858f] focus:border-emerald-500 focus:outline-none"
                />
              </div>
            </div>
          </div>

          {allUsersFiltered.length === 0 ? (
            <div className="rounded-xl border border-white/10 bg-[#13171a] p-10 text-center text-sm text-[#939ca6]">
              No users match your search or filter.
            </div>
          ) : (
            <div className="divide-y divide-white/10 rounded-xl border border-white/10 bg-[#13171a]">
              {allUsersFiltered.map((u) => (
                <div
                  key={u.id}
                  className="p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                >
                  <div className="flex items-start gap-4">
                    <RealmImage
                      src={u.profilePic}
                      alt={u.fullName}
                      className="h-14 w-14 rounded-xl object-cover border border-white/15 shrink-0"
                    />
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span
                          className={`font-semibold ${
                            u.status === 'approved'
                              ? 'text-emerald-400'
                              : u.status === 'pending_review'
                                ? 'text-amber-400'
                                : 'text-red-400'
                          }`}
                        >
                          {formatUserStatus(u)}
                        </span>
                        <span className="text-[#8a939e]">·</span>
                        <span className="font-mono text-[#d1d6dc]">{u.websiteTag}</span>
                        <span className="text-[#8a939e]">·</span>
                        <span className="font-mono text-[#a1a8b0] tabular-nums">
                          {u.ips.length} / 100 IPs (30d)
                        </span>
                      </div>
                      <h2 className="font-display text-base font-semibold text-[#f0ede6]">
                        {u.fullName} ({u.nickName}) — IGN: <span className="font-mono">{u.gameUsername}</span>
                      </h2>
                      <p className="text-xs text-[#9ea6af]">
                        {u.email} · Age {u.age} · {u.country} · Joined {new Date(u.createdAt).toLocaleDateString()}
                      </p>
                      {(u.banReason || u.suspensionReason) && (
                        <p className="text-xs text-red-300">
                          {u.banReason || u.suspensionReason}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => openEmailComposerForUser(u)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-[#191e22] px-3 py-2 text-xs font-medium text-[#cbd5e1] hover:border-emerald-500/60 hover:text-white whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Mail className="h-3.5 w-3.5" />
                      Email
                    </button>
                    <button
                      type="button"
                      onClick={() => openManageUser(u)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-500 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      Manage & Edit User
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {managedUser && (
            <div
              className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
              role="dialog"
              aria-modal="true"
              aria-labelledby="manage-user-title"
            >
              <div className="max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-xl border border-white/15 bg-[#13171a] p-6 md:p-8 space-y-6">
                <div className="flex items-start justify-between gap-4 border-b border-white/10 pb-5">
                  <div className="flex items-center gap-4">
                    <RealmImage
                      src={managedUser.profilePic}
                      alt={managedUser.fullName}
                      className="h-16 w-16 rounded-xl object-cover border border-white/15 shrink-0"
                    />
                    <div>
                      <div className="flex items-center gap-2 text-xs">
                        <span
                          className={`font-semibold ${
                            managedUser.status === 'approved'
                              ? 'text-emerald-400'
                              : managedUser.status === 'pending_review'
                                ? 'text-amber-400'
                                : 'text-red-400'
                          }`}
                        >
                          {formatUserStatus(managedUser)}
                        </span>
                        <span className="text-[#8a939e]">·</span>
                        <span className="font-mono text-[#939ca6]">User #{managedUser.id}</span>
                      </div>
                      <h2
                        id="manage-user-title"
                        className="mt-1 font-display text-2xl font-bold text-[#f0ede6]"
                      >
                        {managedUser.fullName} ({managedUser.nickName})
                      </h2>
                      <p className="text-xs text-[#9ea6af]">
                        Registered {new Date(managedUser.createdAt).toLocaleString()}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setManagedUser(null)}
                    className="rounded-lg p-1.5 text-[#a1a8b0] hover:bg-white/5 hover:text-white cursor-pointer"
                    aria-label="Close user manager"
                  >
                    <X className="h-5 w-5" />
                  </button>
                </div>

                {/* Section 01: Full User Info or Edit Info */}
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <h3 className="font-display text-base font-semibold text-[#f0ede6]">
                      01. User Information
                    </h3>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingInfo((prev) => !prev);
                        setEditError('');
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 px-3 py-1.5 text-xs font-medium text-[#f0ede6] hover:bg-white/5 cursor-pointer"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      {editingInfo ? 'Cancel Edit' : 'Edit User Info'}
                    </button>
                  </div>

                  {editingInfo ? (
                    <form
                      onSubmit={handleSaveUserInfo}
                      className="rounded-xl border border-white/10 bg-[#0e1114] p-5 space-y-4"
                    >
                      <div className="flex items-center gap-4">
                        <RealmImage
                          src={editForm.profilePic}
                          alt="Profile preview"
                          className="h-14 w-14 rounded-lg object-cover border border-white/15"
                        />
                        <label className="inline-flex items-center gap-2 rounded-lg border border-white/15 px-3 py-1.5 text-xs font-medium text-[#e5e7eb] hover:bg-white/5 cursor-pointer">
                          <Upload className="h-3.5 w-3.5" />
                          Change Photo
                          <input
                            type="file"
                            accept="image/png,image/jpeg,image/webp"
                            onChange={handleEditProfileUpload}
                            className="hidden"
                          />
                        </label>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                        <div>
                          <label className="block text-xs text-[#9ea6af] mb-1">Full Name</label>
                          <input
                            type="text"
                            required
                            value={editForm.fullName}
                            onChange={(e) => setEditForm((p) => ({ ...p, fullName: e.target.value }))}
                            className="w-full rounded-lg border border-white/15 bg-[#13171a] px-3 py-2 text-sm text-[#f0ede6]"
                          />
                        </div>
                        <div>
                          <label className="block text-xs text-[#9ea6af] mb-1">Nick Name</label>
                          <input
                            type="text"
                            required
                            value={editForm.nickName}
                            onChange={(e) => setEditForm((p) => ({ ...p, nickName: e.target.value }))}
                            className="w-full rounded-lg border border-white/15 bg-[#13171a] px-3 py-2 text-sm text-[#f0ede6]"
                          />
                        </div>
                        <div>
                          <label className="block text-xs text-[#9ea6af] mb-1">Game User Name</label>
                          <input
                            type="text"
                            required
                            value={editForm.gameUsername}
                            onChange={(e) => setEditForm((p) => ({ ...p, gameUsername: e.target.value }))}
                            className="w-full rounded-lg border border-white/15 bg-[#13171a] px-3 py-2 font-mono text-sm text-[#f0ede6]"
                          />
                        </div>
                        <div>
                          <label className="block text-xs text-[#9ea6af] mb-1">Website Tag</label>
                          <input
                            type="text"
                            required
                            value={editForm.websiteTag}
                            onChange={(e) => setEditForm((p) => ({ ...p, websiteTag: e.target.value }))}
                            className="w-full rounded-lg border border-white/15 bg-[#13171a] px-3 py-2 font-mono text-sm text-[#f0ede6]"
                          />
                        </div>
                        <div>
                          <label className="block text-xs text-[#9ea6af] mb-1">Age</label>
                          <input
                            type="number"
                            required
                            min={10}
                            max={120}
                            value={editForm.age}
                            onChange={(e) => setEditForm((p) => ({ ...p, age: e.target.value }))}
                            className="w-full rounded-lg border border-white/15 bg-[#13171a] px-3 py-2 font-mono text-sm text-[#f0ede6]"
                          />
                        </div>
                        <div>
                          <label className="block text-xs text-[#9ea6af] mb-1">Country</label>
                          <input
                            type="text"
                            required
                            value={editForm.country}
                            onChange={(e) => setEditForm((p) => ({ ...p, country: e.target.value }))}
                            className="w-full rounded-lg border border-white/15 bg-[#13171a] px-3 py-2 text-sm text-[#f0ede6]"
                          />
                        </div>
                        <div className="sm:col-span-2">
                          <label className="block text-xs text-[#9ea6af] mb-1">Email Address</label>
                          <input
                            type="email"
                            required
                            value={editForm.email}
                            onChange={(e) => setEditForm((p) => ({ ...p, email: e.target.value }))}
                            className="w-full rounded-lg border border-white/15 bg-[#13171a] px-3 py-2 text-sm text-[#f0ede6]"
                          />
                        </div>
                        <div className="sm:col-span-2">
                          <label className="block text-xs text-[#9ea6af] mb-1">About Me</label>
                          <textarea
                            rows={3}
                            required
                            value={editForm.aboutMe}
                            onChange={(e) => setEditForm((p) => ({ ...p, aboutMe: e.target.value }))}
                            className="w-full rounded-lg border border-white/15 bg-[#13171a] px-3 py-2 text-sm text-[#f0ede6]"
                          />
                        </div>
                      </div>

                      {editError && <p className="text-xs text-red-400">{editError}</p>}

                      <div className="flex justify-end gap-2">
                        <button
                          type="submit"
                          disabled={savingEdit}
                          className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50 cursor-pointer"
                        >
                          {savingEdit ? 'Saving...' : 'Save User Info'}
                        </button>
                      </div>
                    </form>
                  ) : (
                    <div className="space-y-4 rounded-xl border border-white/10 bg-[#0e1114] p-5">
                      <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                        <div>
                          <dt className="text-xs text-[#8a939e]">Full Name</dt>
                          <dd className="mt-0.5 font-medium text-[#f0ede6]">{managedUser.fullName}</dd>
                        </div>
                        <div>
                          <dt className="text-xs text-[#8a939e]">Nick Name</dt>
                          <dd className="mt-0.5 font-medium text-[#f0ede6]">{managedUser.nickName}</dd>
                        </div>
                        <div>
                          <dt className="text-xs text-[#8a939e]">Game User Name</dt>
                          <dd className="mt-0.5 font-mono text-[#f0ede6]">{managedUser.gameUsername}</dd>
                        </div>
                        <div>
                          <dt className="text-xs text-[#8a939e]">Website Tag</dt>
                          <dd className="mt-0.5 font-mono text-[#f0ede6]">{managedUser.websiteTag}</dd>
                        </div>
                        <div>
                          <dt className="text-xs text-[#8a939e]">Age & Country</dt>
                          <dd className="mt-0.5 text-[#f0ede6]">
                            <span className="font-mono tabular-nums">{managedUser.age}</span> · {managedUser.country}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-xs text-[#8a939e]">Email</dt>
                          <dd className="mt-0.5 text-[#f0ede6]">{managedUser.email}</dd>
                        </div>
                        <div>
                          <dt className="text-xs text-[#8a939e]">Server Rules</dt>
                          <dd className="mt-0.5 text-emerald-400">
                            {managedUser.agreedRules !== false ? 'Agreed' : 'Not agreed'}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-xs text-[#8a939e]">Tracked IPs</dt>
                          <dd className="mt-0.5 font-mono tabular-nums text-[#f0ede6]">
                            {managedUser.ips.length} / 100 IPs (30d)
                          </dd>
                        </div>
                      </dl>

                      <div className="border-t border-white/10 pt-3">
                        <p className="text-xs text-[#8a939e]">About Me</p>
                        <p className="mt-1 text-sm text-[#d1d6dc] whitespace-pre-line">{managedUser.aboutMe}</p>
                      </div>

                      <div className="border-t border-white/10 pt-3 space-y-2">
                        <p className="text-xs text-[#8a939e]">IP Login Log</p>
                        <div className="divide-y divide-white/10 rounded-lg border border-white/10 bg-[#13171a]">
                          {managedUser.ips.map((ip) => (
                            <div key={ip.ip_address} className="px-3.5 py-2 flex flex-wrap justify-between gap-2 text-xs">
                              <span className="font-mono text-[#f0ede6]">{ip.ip_address}</span>
                              <span className="text-[#8a939e]">
                                First {new Date(ip.first_seen_at).toLocaleDateString()} · Last{' '}
                                {new Date(ip.last_seen_at).toLocaleDateString()} ·{' '}
                                <span className="font-mono text-[#cbd5e1]">{ip.login_count}x</span>
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                {/* Section 02: Suspension & Ban Actions */}
                <div className="border-t border-white/10 pt-5 space-y-4">
                  <h3 className="font-display text-base font-semibold text-[#f0ede6]">
                    02. Suspension & Ban Controls
                  </h3>

                  {(managedUser.banReason || managedUser.suspensionReason) && (
                    <div className="rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-200">
                      <span className="font-semibold">Active Restriction Note: </span>
                      {managedUser.banReason || managedUser.suspensionReason}
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-medium text-[#b4bcc5] mb-1.5">
                      Moderation Reason (optional)
                    </label>
                    <input
                      type="text"
                      value={modReason}
                      onChange={(e) => setModReason(e.target.value)}
                      placeholder="e.g. Griefing claim, multi-IP breach, or chargeback violation"
                      className="w-full rounded-lg border border-white/15 bg-[#0e1114] px-3.5 py-2 text-sm text-[#f0ede6] focus:border-emerald-500 focus:outline-none"
                    />
                  </div>

                  <label className="flex items-center gap-2 text-xs text-[#b4bcc5] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={resetIpsOnRestore}
                      onChange={(e) => setResetIpsOnRestore(e.target.checked)}
                      className="h-4 w-4 accent-emerald-600"
                    />
                    Reset recorded IP log when removing suspension or unbanning
                  </label>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {/* Suspend / Unsuspend */}
                    <div className="rounded-xl border border-white/10 bg-[#0e1114] p-4 space-y-3">
                      <p className="text-xs font-semibold text-[#f0ede6]">Account Suspension</p>
                      <div className="flex flex-wrap gap-2">
                        {managedUser.status === 'suspended' ? (
                          <button
                            type="button"
                            onClick={() =>
                              handleUserStatus(managedUser.id, 'approved', resetIpsOnRestore, {
                                action: 'unsuspend',
                              })
                            }
                            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-500 cursor-pointer"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Remove Suspend
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() =>
                              handleUserStatus(managedUser.id, 'suspended', false, {
                                action: 'suspend',
                                reason: modReason,
                              })
                            }
                            className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-3.5 py-2 text-xs font-semibold text-amber-200 hover:bg-amber-500/20 cursor-pointer"
                          >
                            Suspend Account
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Temporary or Permanent Ban */}
                    <div className="rounded-xl border border-white/10 bg-[#0e1114] p-4 space-y-3">
                      <p className="text-xs font-semibold text-[#f0ede6]">Ban Controls</p>
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          type="number"
                          min={1}
                          max={3650}
                          value={banDays}
                          onChange={(e) => setBanDays(e.target.value)}
                          aria-label="Ban duration in days"
                          className="w-20 rounded-lg border border-white/15 bg-[#13171a] px-2.5 py-1.5 font-mono text-xs text-[#f0ede6]"
                        />
                        <span className="text-xs text-[#9ea6af]">days</span>
                        <button
                          type="button"
                          onClick={() =>
                            handleUserStatus(managedUser.id, 'banned', false, {
                              action: 'ban_temp',
                              banDays: Number(banDays),
                              reason: modReason,
                            })
                          }
                          className="rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-1.5 text-xs font-semibold text-red-200 hover:bg-red-500/20 cursor-pointer"
                        >
                          Ban for Days
                        </button>
                      </div>

                      <div className="flex flex-wrap gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() =>
                            handleUserStatus(managedUser.id, 'banned', false, {
                              action: 'ban_perm',
                              reason: modReason,
                            })
                          }
                          className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-red-500 cursor-pointer"
                        >
                          <Ban className="h-3.5 w-3.5" />
                          Permanent Ban
                        </button>

                        {managedUser.status === 'banned' && (
                          <button
                            type="button"
                            onClick={() =>
                              handleUserStatus(managedUser.id, 'approved', resetIpsOnRestore, {
                                action: 'unban',
                              })
                            }
                            className="rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-500 cursor-pointer"
                          >
                            Remove Ban
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {tab === 'announcements' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={handlePublishAnnouncement}
            className="lg:col-span-6 rounded-xl border border-white/10 bg-[#13171a] p-6 space-y-4"
          >
            <h2 className="font-display text-lg font-semibold text-[#f0ede6]">
              Publish Announcement
            </h2>
            <div>
              <label className="block text-xs font-medium text-[#b4bcc5] mb-1">Title</label>
              <input
                type="text"
                required
                value={annTitle}
                onChange={(e) => setAnnTitle(e.target.value)}
                className="w-full rounded-lg border border-white/15 bg-[#0e1114] px-3 py-2 text-sm text-[#f0ede6]"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#b4bcc5] mb-1">Category</label>
                <select
                  value={annCategory}
                  onChange={(e) => setAnnCategory(e.target.value)}
                  className="w-full rounded-lg border border-white/15 bg-[#0e1114] px-3 py-2 text-sm text-[#f0ede6]"
                >
                  <option value="Patch Notes">Patch Notes</option>
                  <option value="Events">Events</option>
                  <option value="Maintenance">Maintenance</option>
                  <option value="Maintenance Break">Maintenance Break</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#b4bcc5] mb-1">Preset Banner</label>
                <select
                  value={annImage}
                  onChange={(e) => setAnnImage(e.target.value)}
                  disabled={Boolean(annUploadedPhoto)}
                  className="w-full rounded-lg border border-white/15 bg-[#0e1114] px-3 py-2 text-sm text-[#f0ede6] disabled:opacity-50"
                >
                  <option value="/src/assets/images/announcement_season_update_1797182287769.jpg">
                    Deepstone Caverns
                  </option>
                  <option value="/src/assets/images/announcement_guild_tournament_1797182288095.jpg">
                    Stonehaven Colosseum
                  </option>
                  <option value="/src/assets/images/hero_minecraft_realm_1797182288828.jpg">
                    Mountain Citadel
                  </option>
                </select>
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="block text-xs font-medium text-[#b4bcc5]">
                  Upload Photo (optional, overrides preset banner)
                </label>
                <label className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-[#0e1114] px-3 py-1.5 text-xs font-medium text-[#f0ede6] hover:border-emerald-500/60 cursor-pointer whitespace-nowrap shrink-0">
                  <Upload className="h-3.5 w-3.5 text-emerald-400" />
                  {annUploadedPhoto ? 'Replace Photo' : 'Upload Photo'}
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={handleAnnouncementPhotoUpload}
                    className="hidden"
                  />
                </label>
              </div>
              <p className="text-xs text-[#8a939e]">PNG, JPEG, or WebP up to 2 MB.</p>
              {annPhotoError && <p className="text-xs text-red-400">{annPhotoError}</p>}

              <div className="relative aspect-video w-full overflow-hidden rounded-lg border border-white/10 bg-[#0e1114]">
                <RealmImage
                  src={annUploadedPhoto || annImage}
                  alt="Announcement banner preview"
                  className="h-full w-full object-cover"
                />
                {annUploadedPhoto && (
                  <button
                    type="button"
                    onClick={() => setAnnUploadedPhoto('')}
                    className="absolute top-2 right-2 inline-flex items-center gap-1 rounded-md bg-black/75 px-2.5 py-1 text-xs font-medium text-white hover:bg-black cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" />
                    Remove Photo
                  </button>
                )}
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#b4bcc5] mb-1">Short Summary</label>
              <input
                type="text"
                required
                value={annSummary}
                onChange={(e) => setAnnSummary(e.target.value)}
                className="w-full rounded-lg border border-white/15 bg-[#0e1114] px-3 py-2 text-sm text-[#f0ede6]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#b4bcc5] mb-1">Full Body</label>
              <textarea
                rows={5}
                required
                value={annContent}
                onChange={(e) => setAnnContent(e.target.value)}
                className="w-full rounded-lg border border-white/15 bg-[#0e1114] px-3 py-2 text-sm text-[#f0ede6]"
              />
            </div>
            <button
              type="submit"
              className="rounded-lg bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-500 cursor-pointer"
            >
              Publish
            </button>
          </form>

          <div className="lg:col-span-6 rounded-xl border border-white/10 bg-[#13171a] divide-y divide-white/10">
            {announcements.map((a) => (
              <div key={a.id} className="p-5 flex items-start justify-between gap-4">
                <div>
                  <p className="text-xs text-[#939ca6]">
                    <span
                      className={`font-medium ${
                        a.category === 'Maintenance Break' ? 'text-amber-400' : 'text-emerald-400'
                      }`}
                    >
                      {a.category}
                    </span>
                    <span className="mx-1.5" aria-hidden="true">·</span>
                    <span className="text-[#d6dce2]">{a.author_name}</span>
                    {a.author_email && (
                      <>
                        <span className="mx-1.5" aria-hidden="true">·</span>
                        <span>{a.author_email}</span>
                      </>
                    )}
                  </p>
                  <h3 className="mt-1 font-semibold text-[#f0ede6] text-sm">{a.title}</h3>
                  <p className="mt-1 text-xs text-[#939ca6]">{a.summary}</p>
                </div>
                <button
                  type="button"
                  onClick={() => handleDeleteAnnouncement(a.id)}
                  className="rounded-lg border border-white/10 p-2 text-[#9ea6af] hover:text-red-400 cursor-pointer"
                  aria-label="Delete announcement"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'email' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <form
            onSubmit={handleSendStaffEmail}
            className="lg:col-span-7 rounded-xl border border-white/10 bg-[#13171a] p-6 space-y-5"
          >
            <div className="border-b border-white/10 pb-4">
              <div className="flex items-center gap-2 text-emerald-400 text-xs font-semibold">
                <Mail className="h-4 w-4" />
                <span>EmailJS Mailer</span>
              </div>
              <h2 className="mt-1 font-display text-lg font-semibold text-[#f0ede6]">
                Send Email to User
              </h2>
              <p className="mt-0.5 text-xs text-[#939ca6]">
                Deliver direct emails to players using EmailJS ({EMAILJS_CONFIG.serviceId} ·{' '}
                {EMAILJS_CONFIG.templateId}). Every sent email is recorded in Admin Logs.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-[#b4bcc5] mb-1.5">
                  Select Registered Player (optional)
                </label>
                <select
                  value={emailSelectedUserId}
                  onChange={(e) => {
                    const idStr = e.target.value;
                    setEmailSelectedUserId(idStr);
                    const found = users.find((u) => String(u.id) === idStr);
                    if (found) {
                      setEmailRecipient(found.email);
                      setEmailRecipientName(found.nickName || found.fullName);
                    }
                  }}
                  className="w-full rounded-lg border border-white/15 bg-[#0e1114] px-3.5 py-2.5 text-sm text-[#f0ede6] focus:border-emerald-500 focus:outline-none"
                >
                  <option value="">-- Enter custom email or select a user --</option>
                  {users.map((u) => (
                    <option key={u.id} value={String(u.id)}>
                      {u.nickName} ({u.gameUsername}) — {u.email}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#b4bcc5] mb-1.5">
                  Recipient Email
                </label>
                <input
                  type="email"
                  required
                  value={emailRecipient}
                  onChange={(e) => setEmailRecipient(e.target.value)}
                  placeholder="player@example.com"
                  className="w-full rounded-lg border border-white/15 bg-[#0e1114] px-3.5 py-2.5 text-sm text-[#f0ede6] focus:border-emerald-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#b4bcc5] mb-1.5">
                  Recipient Name
                </label>
                <input
                  type="text"
                  value={emailRecipientName}
                  onChange={(e) => setEmailRecipientName(e.target.value)}
                  placeholder="Player nickname"
                  className="w-full rounded-lg border border-white/15 bg-[#0e1114] px-3.5 py-2.5 text-sm text-[#f0ede6] focus:border-emerald-500 focus:outline-none"
                />
              </div>
            </div>

            <div className="space-y-2">
              <span className="block text-xs font-medium text-[#b4bcc5]">Quick Email Templates</span>
              <div className="flex flex-wrap gap-2">
                {(
                  [
                    ['approved', 'Application Approved'],
                    ['declined', 'Application Declined'],
                    ['notice', 'Account Notice'],
                    ['custom', 'Clear'],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => applyEmailPreset(key)}
                    className="rounded-lg border border-white/15 bg-[#0e1114] px-3 py-1.5 text-xs font-medium text-[#cbd5e1] hover:border-emerald-500/60 hover:text-white whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#b4bcc5] mb-1.5">Subject</label>
              <input
                type="text"
                required
                value={emailSubject}
                onChange={(e) => setEmailSubject(e.target.value)}
                placeholder="Ironvale Craft — Membership Update"
                className="w-full rounded-lg border border-white/15 bg-[#0e1114] px-3.5 py-2.5 text-sm text-[#f0ede6] focus:border-emerald-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#b4bcc5] mb-1.5">Message Body</label>
              <textarea
                rows={6}
                required
                value={emailMessage}
                onChange={(e) => setEmailMessage(e.target.value)}
                placeholder="Write the message to send to this player..."
                className="w-full rounded-lg border border-white/15 bg-[#0e1114] px-3.5 py-2.5 text-sm text-[#f0ede6] focus:border-emerald-500 focus:outline-none"
              />
            </div>

            {emailError && (
              <div className="rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-200">
                {emailError}
              </div>
            )}

            {emailSuccess && (
              <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-300">
                {emailSuccess}
              </div>
            )}

            <button
              type="submit"
              disabled={emailSending}
              className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-500 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Send className="h-4 w-4" />
              {emailSending ? 'Sending via EmailJS...' : 'Send Email via EmailJS'}
            </button>
          </form>

          <div className="lg:col-span-5 rounded-xl border border-white/10 bg-[#13171a] p-6 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="font-display text-lg font-semibold text-[#f0ede6]">
                  EmailJS Template Setup
                </h2>
                <p className="mt-0.5 text-xs text-[#939ca6]">
                  Ready-to-paste HTML template and field bindings for your EmailJS template.
                </p>
              </div>
              <button
                type="button"
                onClick={handleCopyEmailTemplate}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-[#0e1114] px-3 py-1.5 text-xs font-medium text-[#f0ede6] hover:border-emerald-500/60 whitespace-nowrap shrink-0 cursor-pointer"
              >
                {copiedEmailTpl ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-400" />
                    <span className="text-emerald-300">Copied HTML</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5 text-[#939ca6]" />
                    <span>Copy HTML</span>
                  </>
                )}
              </button>
            </div>

            <dl className="grid grid-cols-1 gap-2.5 border-t border-white/10 pt-4 text-xs">
              <div className="flex items-center justify-between gap-2">
                <dt className="text-[#8a939e]">Service ID</dt>
                <dd className="font-mono text-[#f0ede6]">{EMAILJS_CONFIG.serviceId}</dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-[#8a939e]">Template ID</dt>
                <dd className="font-mono text-[#f0ede6]">{EMAILJS_CONFIG.templateId}</dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-[#8a939e]">Public Key</dt>
                <dd className="font-mono text-[#f0ede6]">{EMAILJS_CONFIG.publicKey}</dd>
              </div>
            </dl>

            <div className="border-t border-white/10 pt-4 space-y-2 text-xs">
              <p className="font-semibold text-[#f0ede6]">EmailJS Dashboard Settings:</p>
              <p className="text-[#a1a8b0]">
                To Email: <span className="font-mono text-emerald-400">{'{{to_email}}'}</span>
              </p>
              <p className="text-[#a1a8b0]">
                From Name: <span className="font-mono text-emerald-400">{'{{from_name}}'}</span>
              </p>
              <p className="text-[#a1a8b0]">
                Reply To: <span className="font-mono text-emerald-400">{'{{reply_to}}'}</span>
              </p>
              <p className="text-[#a1a8b0]">
                Subject: <span className="font-mono text-emerald-400">{'{{subject}}'}</span>
              </p>
            </div>

            <div className="border-t border-white/10 pt-4">
              <p className="text-xs font-medium text-[#b4bcc5] mb-1.5">
                HTML Email Body ({EMAILJS_CONFIG.templateId})
              </p>
              <pre className="max-h-64 overflow-auto rounded-lg bg-[#0e1114] p-3 text-[11px] leading-relaxed font-mono text-[#cbd5e1]">
                {EMAILJS_TEMPLATE_HTML}
              </pre>
            </div>
          </div>
        </div>
      )}

      {tab === 'hiring_admin' && (
        <div className="space-y-6">
          {/* Logged-in Admin IP Profile */}
          {currentAdmin && (
            <div className="rounded-xl border border-white/10 bg-[#13171a] p-6 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 text-xs text-[#9ea6af]">
                    <span className="font-semibold text-emerald-400">
                      {currentAdmin.isSuperAdmin ? 'Head Admin Profile' : 'Admin Profile'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono">{currentAdmin.adminId}</span>
                    <span aria-hidden="true">·</span>
                    <span>{currentAdmin.email}</span>
                  </div>
                  <h2 className="mt-1 font-display text-lg font-semibold text-[#f0ede6]">
                    Your Saved Admin IPs ({currentAdmin.username})
                  </h2>
                </div>
                <span className="font-mono text-xs font-semibold text-[#d6dce2] tabular-nums">
                  {currentAdmin.isSuperAdmin
                    ? `${currentAdmin.ips.length} recorded IPs (30d)`
                    : `${currentAdmin.ips.length} / 150 monthly IPs`}
                </span>
              </div>

              <p className="text-xs text-[#939ca6]">
                {currentAdmin.isSuperAdmin
                  ? 'Only your Head Admin ID (Rahin) can add new admins, suspend other admins, and unsuspend suspended admin accounts.'
                  : 'Your login IPs are saved automatically and you may sign in from up to 150 unique IPs per month (rolling 30 days). Exceeding 150 unique IPs in a month suspends your Admin ID until Head Admin (Rahin) unsuspends it.'}
              </p>

              <div className="divide-y divide-white/10 border-t border-white/10">
                {currentAdmin.ips.length === 0 ? (
                  <p className="py-3 text-xs text-[#8a939e]">No login IPs recorded yet.</p>
                ) : (
                  currentAdmin.ips.map((ip) => (
                    <div
                      key={ip.ip_address}
                      className="py-2.5 flex items-center justify-between text-xs"
                    >
                      <div>
                        <span className="font-mono text-[#f0ede6]">{ip.ip_address}</span>
                        <span className="ml-3 text-[#8a939e]">
                          First seen {new Date(ip.first_seen_at).toLocaleString()}
                        </span>
                      </div>
                      <span className="font-mono tabular-nums text-[#a1a8b0]">
                        {ip.login_count} {ip.login_count === 1 ? 'login' : 'logins'}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {currentAdmin?.isSuperAdmin ? (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
              {/* Add New Admin Form (Rahin Only) */}
              <form
                onSubmit={handleCreateAdmin}
                className="lg:col-span-5 rounded-xl border border-white/10 bg-[#13171a] p-6 space-y-4 h-fit"
              >
                <div className="flex items-center gap-2 text-emerald-400">
                  <UserPlus className="h-4 w-4" />
                  <h2 className="font-display text-lg font-semibold text-[#f0ede6]">
                    Hire New Admin
                  </h2>
                </div>
                <p className="text-xs text-[#939ca6]">
                  New admins sign in with only their Admin ID and Password. Up to 150 unique login
                  IPs per month (30 days) are allowed per admin.
                </p>

                <div>
                  <label className="block text-xs font-medium text-[#b4bcc5] mb-1">Admin ID</label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    maxLength={32}
                    value={newAdminId}
                    onChange={(e) => setNewAdminId(e.target.value)}
                    placeholder="e.g. WardenKael"
                    className="w-full rounded-lg border border-white/15 bg-[#0e1114] px-3 py-2 font-mono text-sm text-[#f0ede6] focus:border-emerald-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#b4bcc5] mb-1">
                    Admin User Name
                  </label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    maxLength={40}
                    value={newAdminUsername}
                    onChange={(e) => setNewAdminUsername(e.target.value)}
                    placeholder="Display username"
                    className="w-full rounded-lg border border-white/15 bg-[#0e1114] px-3 py-2 text-sm text-[#f0ede6] focus:border-emerald-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#b4bcc5] mb-1">
                    Admin Email
                  </label>
                  <input
                    type="email"
                    required
                    value={newAdminEmail}
                    onChange={(e) => setNewAdminEmail(e.target.value)}
                    placeholder="admin@example.com"
                    className="w-full rounded-lg border border-white/15 bg-[#0e1114] px-3 py-2 text-sm text-[#f0ede6] focus:border-emerald-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#b4bcc5] mb-1">
                    Admin Password
                  </label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={newAdminPassword}
                    onChange={(e) => setNewAdminPassword(e.target.value)}
                    placeholder="At least 6 characters"
                    className="w-full rounded-lg border border-white/15 bg-[#0e1114] px-3 py-2 text-sm text-[#f0ede6] focus:border-emerald-500 focus:outline-none"
                  />
                </div>

                {hiringError && (
                  <div className="rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-200">
                    {hiringError}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={hiringSaving}
                  className="w-full rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-500 disabled:opacity-50 cursor-pointer"
                >
                  {hiringSaving ? 'Creating Admin...' : 'Add Admin'}
                </button>
              </form>

              {/* Admin Roster & Suspend / Unsuspend Controls */}
              <div className="lg:col-span-7 space-y-4">
                <div className="rounded-xl border border-white/10 bg-[#13171a] p-5 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <h2 className="font-display text-lg font-semibold text-[#f0ede6]">
                      Admin Roster &amp; 150-IP Monthly Limit
                    </h2>
                    <span className="font-mono text-xs text-[#9ea6af] tabular-nums">
                      {adminsList.length} {adminsList.length === 1 ? 'admin' : 'admins'}
                    </span>
                  </div>
                  <div>
                    <label className="block text-xs text-[#9ea6af] mb-1">
                      Optional suspension note (used when suspending an admin below)
                    </label>
                    <input
                      type="text"
                      value={adminSuspendReason}
                      onChange={(e) => setAdminSuspendReason(e.target.value)}
                      placeholder="e.g. Unauthorized location or temporary hold"
                      className="w-full rounded-lg border border-white/15 bg-[#0e1114] px-3 py-2 text-xs text-[#f0ede6] focus:border-emerald-500 focus:outline-none"
                    />
                  </div>
                </div>

                <div className="divide-y divide-white/10 rounded-xl border border-white/10 bg-[#13171a]">
                  {adminsList.map((adm) => (
                    <div key={adm.id} className="p-5 space-y-3">
                      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2 text-xs">
                            <span
                              className={`font-semibold ${
                                adm.status === 'active' ? 'text-emerald-400' : 'text-red-400'
                              }`}
                            >
                              {adm.status === 'active' ? 'Active' : 'Suspended'}
                            </span>
                            <span className="text-[#8a939e]">·</span>
                            <span className="text-[#cbd5e1]">
                              {adm.isSuperAdmin ? 'Head Admin' : 'Admin'}
                            </span>
                            <span className="text-[#8a939e]">·</span>
                            <span className="font-mono tabular-nums text-[#a1a8b0]">
                              {adm.isSuperAdmin ? `${adm.ips.length} IPs (30d)` : `${adm.ips.length} / 150 IPs (30d)`}
                            </span>
                          </div>

                          <h3 className="font-display text-base font-semibold text-[#f0ede6]">
                            <span className="font-mono">{adm.adminId}</span> ({adm.username})
                          </h3>
                          <p className="text-xs text-[#9ea6af]">
                            {adm.email} · Added {new Date(adm.createdAt).toLocaleDateString()}
                            {adm.createdByAdminId ? ` by ${adm.createdByAdminId}` : ''}
                          </p>
                        </div>

                        {!adm.isSuperAdmin && (
                          <div className="flex flex-wrap items-center gap-2 shrink-0">
                            {adm.status === 'suspended' ? (
                              <>
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleAdminModeration(adm.id, adm.adminId, 'unsuspend', false)
                                  }
                                  className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500 whitespace-nowrap shrink-0 cursor-pointer"
                                >
                                  Unsuspend
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleAdminModeration(adm.id, adm.adminId, 'unsuspend', true)
                                  }
                                  className="rounded-lg border border-emerald-500/40 px-3 py-1.5 text-xs font-medium text-emerald-300 hover:bg-emerald-500/10 whitespace-nowrap shrink-0 cursor-pointer"
                                >
                                  Unsuspend &amp; Reset IPs
                                </button>
                              </>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleAdminModeration(adm.id, adm.adminId, 'suspend')
                                  }
                                  className="rounded-lg border border-red-500/40 px-3 py-1.5 text-xs font-medium text-red-300 hover:bg-red-500/10 whitespace-nowrap shrink-0 cursor-pointer"
                                >
                                  Suspend Admin
                                </button>
                                {adm.ips.length > 0 && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleAdminModeration(adm.id, adm.adminId, 'reset_ips')
                                    }
                                    className="rounded-lg border border-white/15 px-3 py-1.5 text-xs font-medium text-[#cbd5e1] hover:bg-white/5 whitespace-nowrap shrink-0 cursor-pointer"
                                  >
                                    Reset IPs
                                  </button>
                                )}
                              </>
                            )}
                          </div>
                        )}
                      </div>

                      {adm.suspensionReason && (
                        <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-200">
                          {adm.suspensionReason}
                        </div>
                      )}

                      {adm.ips.length > 0 && (
                        <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs font-mono text-[#8a939e]">
                          {adm.ips.map((ip) => (
                            <span key={ip.ip_address}>
                              Saved IP: {ip.ip_address} ({ip.login_count}x)
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-6 flex items-start gap-3 text-sm text-amber-200">
              <ShieldAlert className="h-5 w-5 text-amber-400 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold">Restricted to Head Admin (Rahin)</p>
                <p className="mt-1 text-xs text-amber-200/90">
                  Only the Head Admin profile (<span className="font-mono">Rahin</span>) can add new
                  admins, suspend other admins, or unsuspend suspended admin IDs.
                </p>
              </div>
            </div>
          )}
        </div>
      )}

      {tab === 'auth_requests' && currentAdmin?.isSuperAdmin && (
        <div className="space-y-6">
          <div className="rounded-xl border border-white/10 bg-[#13171a] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2 text-emerald-400">
                <KeyRound className="h-4 w-4" />
                <span className="text-xs font-semibold uppercase tracking-wide">
                  Head Admin Access Control
                </span>
              </div>
              <h2 className="mt-1 font-display text-lg font-semibold text-[#f0ede6]">
                Admin Authorization Requests
              </h2>
              <p className="mt-1 text-xs text-[#939ca6]">
                Only <span className="font-mono text-[#d6dce2]">Rahin</span> signs in without
                prior authorization. Approve, deny, or revoke access for all other admin accounts
                here.
              </p>
            </div>
            <button
              type="button"
              onClick={refreshAuthRequests}
              disabled={authReqLoading}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-[#15191c] px-3.5 py-2 text-xs font-medium text-[#f0ede6] hover:border-emerald-500/60 whitespace-nowrap shrink-0 self-start sm:self-auto cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${authReqLoading ? 'animate-spin' : ''}`} />
              Refresh Requests
            </button>
          </div>

          <div className="space-y-3">
            <h3 className="text-sm font-semibold text-[#f0ede6] flex items-center gap-2">
              <Clock className="h-4 w-4 text-amber-400" />
              Pending Requests ({pendingAuthRequests.length})
            </h3>

            {pendingAuthRequests.length === 0 ? (
              <div className="rounded-xl border border-white/10 bg-[#13171a] p-8 text-center text-sm text-[#939ca6]">
                No pending admin authorization requests right now.
              </div>
            ) : (
              <div className="space-y-3">
                {pendingAuthRequests.map((reqItem) => {
                  const busy = reviewingReqId === reqItem.id;
                  return (
                    <div
                      key={reqItem.id}
                      className="rounded-xl border border-amber-500/30 bg-[#13171a] p-5 space-y-3"
                    >
                      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2.5">
                            <span className="font-mono text-sm font-semibold text-emerald-400">
                              {reqItem.adminId}
                            </span>
                            <span className="text-sm font-medium text-[#f0ede6]">
                              {reqItem.username}
                            </span>
                            <span className="text-xs font-medium text-amber-300">
                              Pending Approval
                            </span>
                          </div>
                          <p className="text-xs text-[#939ca6]">
                            {reqItem.email} · Request IP:{' '}
                            <span className="font-mono text-[#cbd5e1]">{reqItem.ipAddress}</span> ·{' '}
                            {new Date(reqItem.requestedAt).toLocaleString()}
                          </p>
                          <p className="text-xs text-[#d6dce2] pt-1">
                            Reason: {reqItem.reason || 'Requesting Staff Console access.'}
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              handleReviewAuthRequest(reqItem.id, reqItem.adminId, 'approve', false)
                            }
                            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            <Check className="h-3.5 w-3.5" />
                            Approve
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              handleReviewAuthRequest(reqItem.id, reqItem.adminId, 'approve', true)
                            }
                            className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/40 px-3.5 py-2 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/10 disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            Approve &amp; Reset IPs
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              handleReviewAuthRequest(reqItem.id, reqItem.adminId, 'deny', false)
                            }
                            className="inline-flex items-center gap-1.5 rounded-lg border border-red-500/40 px-3.5 py-2 text-xs font-semibold text-red-300 hover:bg-red-500/10 disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            <X className="h-3.5 w-3.5" />
                            Deny
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="space-y-3">
            <h3 className="text-sm font-semibold text-[#f0ede6]">
              Authorization History ({reviewedAuthRequests.length})
            </h3>

            {reviewedAuthRequests.length === 0 ? (
              <div className="rounded-xl border border-white/10 bg-[#13171a] p-8 text-center text-sm text-[#939ca6]">
                No reviewed authorization requests yet.
              </div>
            ) : (
              <div className="divide-y divide-white/10 rounded-xl border border-white/10 bg-[#13171a]">
                {reviewedAuthRequests.map((reqItem) => {
                  const busy = reviewingReqId === reqItem.id;
                  const statusColor =
                    reqItem.status === 'approved'
                      ? 'text-emerald-400'
                      : reqItem.status === 'revoked'
                        ? 'text-amber-300'
                        : 'text-red-400';
                  return (
                    <div
                      key={reqItem.id}
                      className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2.5 text-xs">
                          <span className="font-mono font-semibold text-[#f0ede6]">
                            {reqItem.adminId}
                          </span>
                          <span className="text-[#9ea6af]">{reqItem.username}</span>
                          <span className={`font-semibold uppercase ${statusColor}`}>
                            {reqItem.status}
                          </span>
                        </div>
                        <p className="text-xs text-[#8a939e]">
                          {reqItem.email} · IP: <span className="font-mono">{reqItem.ipAddress}</span>
                          {reqItem.reviewedAt
                            ? ` · Reviewed ${new Date(reqItem.reviewedAt).toLocaleString()} by ${reqItem.reviewedBy || 'Rahin'}`
                            : ''}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {reqItem.status === 'approved' ? (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              handleReviewAuthRequest(reqItem.id, reqItem.adminId, 'revoke', false)
                            }
                            className="rounded-lg border border-red-500/40 px-3 py-1.5 text-xs font-medium text-red-300 hover:bg-red-500/10 disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            Revoke Access
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              handleReviewAuthRequest(reqItem.id, reqItem.adminId, 'approve', true)
                            }
                            className="rounded-lg border border-emerald-500/40 px-3 py-1.5 text-xs font-medium text-emerald-300 hover:bg-emerald-500/10 disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            Re-Approve
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {tab === 'logs' && currentAdmin?.isSuperAdmin && (
        <div className="space-y-5">
          <div className="rounded-xl border border-white/10 bg-[#13171a] p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-lg font-semibold text-[#f0ede6]">
                  Admin Activity Logs
                </h2>
                <p className="text-xs text-[#939ca6]">
                  Private audit trail visible only to Head Admin (Rahin). Every admin login, player
                  moderation action, announcement, server setting update, and admin change is logged.
                </p>
              </div>
              <button
                type="button"
                onClick={refreshAdminLogs}
                disabled={logsLoading}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-[#15191c] px-3.5 py-2 text-xs font-medium text-[#f0ede6] hover:border-emerald-500/60 whitespace-nowrap shrink-0 self-start sm:self-auto cursor-pointer"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${logsLoading ? 'animate-spin' : ''}`} />
                Refresh Logs
              </button>
            </div>

            <div className="flex flex-col sm:flex-row gap-3">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#8a939e]" />
                <input
                  type="text"
                  value={logSearch}
                  onChange={(e) => setLogSearch(e.target.value)}
                  placeholder="Search by admin ID, action, target player, details, or IP..."
                  className="w-full rounded-lg border border-white/15 bg-[#0e1114] pl-9 pr-3.5 py-2 text-sm text-[#f0ede6] focus:border-emerald-500 focus:outline-none"
                />
              </div>

              <select
                value={logAdminFilter}
                onChange={(e) => setLogAdminFilter(e.target.value)}
                aria-label="Filter logs by admin"
                className="rounded-lg border border-white/15 bg-[#0e1114] px-3.5 py-2 text-sm text-[#f0ede6] focus:border-emerald-500 focus:outline-none"
              >
                <option value="all">All Admins ({adminLogs.length})</option>
                {logAdminIds.map((id) => (
                  <option key={id} value={id}>
                    {id}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {filteredLogs.length === 0 ? (
            <div className="rounded-xl border border-white/10 bg-[#13171a] p-10 text-center text-sm text-[#939ca6]">
              No admin activity logs match this filter yet.
            </div>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-white/10 bg-[#13171a]">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-white/10 text-[#8a939e]">
                  <tr>
                    <th className="px-4 py-3 font-medium whitespace-nowrap">Time</th>
                    <th className="px-4 py-3 font-medium whitespace-nowrap">Admin</th>
                    <th className="px-4 py-3 font-medium whitespace-nowrap">Action</th>
                    <th className="px-4 py-3 font-medium whitespace-nowrap">Target</th>
                    <th className="px-4 py-3 font-medium">Details</th>
                    <th className="px-4 py-3 font-medium whitespace-nowrap">IP</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/10">
                  {filteredLogs.map((log) => (
                    <tr key={log.id} className="hover:bg-white/[0.02]">
                      <td className="px-4 py-3 font-mono tabular-nums text-[#939ca6] whitespace-nowrap">
                        {new Date(log.createdAt).toLocaleString()}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <p className="font-mono font-semibold text-emerald-400">{log.adminId}</p>
                        <p className="text-[#8a939e]">
                          {log.adminUsername}
                          {log.adminEmail ? ` · ${log.adminEmail}` : ''}
                        </p>
                      </td>
                      <td className="px-4 py-3 font-medium text-[#f0ede6] whitespace-nowrap">
                        {log.action}
                      </td>
                      <td className="px-4 py-3 font-mono text-[#d6dce2] whitespace-nowrap">
                        {log.target || '—'}
                      </td>
                      <td className="px-4 py-3 text-[#b4bcc5] max-w-md">{log.details || '—'}</td>
                      <td className="px-4 py-3 font-mono tabular-nums text-[#8a939e] whitespace-nowrap">
                        {log.ipAddress || '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {tab === 'server' && (
        <form
          onSubmit={handleSaveSettings}
          className="max-w-2xl rounded-xl border border-white/10 bg-[#13171a] p-6 space-y-4"
        >
          <h2 className="font-display text-lg font-semibold text-[#f0ede6]">
            Live Minecraft Server Query Configuration
          </h2>
          <p className="text-xs text-[#9ea6af]">
            Enter a public Minecraft Java server hostname to query real-time player counts via TCP
            Server List Ping, or leave Hostname blank to use the community baseline display. Changes
            save straight to Google Sheets, and edits made in Sheets reflect here automatically.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#b4bcc5] mb-1">Server Name</label>
              <input
                type="text"
                value={serverName}
                onChange={(e) => {
                  markServerFormDirty();
                  setServerName(e.target.value);
                }}
                className="w-full rounded-lg border border-white/15 bg-[#0e1114] px-3 py-2 text-sm text-[#f0ede6]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#b4bcc5] mb-1">
                Display Connect IP
              </label>
              <input
                type="text"
                value={displayIp}
                onChange={(e) => {
                  markServerFormDirty();
                  setDisplayIp(e.target.value);
                }}
                className="w-full rounded-lg border border-white/15 bg-[#0e1114] px-3 py-2 font-mono text-sm text-[#f0ede6]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#b4bcc5] mb-1">
                Live Ping Hostname (optional)
              </label>
              <input
                type="text"
                value={mcHost}
                onChange={(e) => {
                  markServerFormDirty();
                  setMcHost(e.target.value);
                }}
                placeholder="e.g. play.myserver.net"
                className="w-full rounded-lg border border-white/15 bg-[#0e1114] px-3 py-2 font-mono text-sm text-[#f0ede6]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#b4bcc5] mb-1">Minecraft Port</label>
              <input
                type="number"
                inputMode="numeric"
                value={mcPort}
                onChange={(e) => {
                  markServerFormDirty();
                  setMcPort(e.target.value);
                }}
                className="w-full rounded-lg border border-white/15 bg-[#0e1114] px-3 py-2 font-mono text-sm text-[#f0ede6]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#b4bcc5] mb-1">Version Label</label>
              <input
                type="text"
                value={version}
                onChange={(e) => {
                  markServerFormDirty();
                  setVersion(e.target.value);
                }}
                className="w-full rounded-lg border border-white/15 bg-[#0e1114] px-3 py-2 text-sm text-[#f0ede6]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#b4bcc5] mb-1">Max Players</label>
              <input
                type="number"
                inputMode="numeric"
                value={maxPlayers}
                onChange={(e) => {
                  markServerFormDirty();
                  setMaxPlayers(e.target.value);
                }}
                className="w-full rounded-lg border border-white/15 bg-[#0e1114] px-3 py-2 font-mono text-sm text-[#f0ede6]"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#b4bcc5] mb-1">MOTD Tagline</label>
            <input
              type="text"
              value={motd}
              onChange={(e) => {
                markServerFormDirty();
                setMotd(e.target.value);
              }}
              className="w-full rounded-lg border border-white/15 bg-[#0e1114] px-3 py-2 text-sm text-[#f0ede6]"
            />
          </div>

          {serverError && (
            <div className="rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-200">
              {serverError}
            </div>
          )}

          {serverSuccess && (
            <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-300">
              {serverSuccess}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="submit"
              disabled={serverSaving}
              className="inline-flex min-h-[42px] items-center justify-center rounded-lg bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-500 disabled:opacity-60 cursor-pointer whitespace-nowrap"
            >
              {serverSaving ? 'Saving & Syncing...' : 'Save Server Settings'}
            </button>
            <button
              type="button"
              onClick={handleReloadServerSettings}
              disabled={serverSaving || serverRefreshing}
              className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-lg border border-white/15 bg-[#0e1114] px-4 py-2.5 text-xs font-medium text-[#cbd5e1] hover:bg-white/5 disabled:opacity-60 cursor-pointer whitespace-nowrap"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${serverRefreshing ? 'animate-spin' : ''}`} />
              {serverRefreshing ? 'Syncing...' : 'Reload from Sheets'}
            </button>
          </div>
        </form>
      )}

      {tab === 'sheets' && currentAdmin?.isSuperAdmin && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-7 rounded-xl border border-white/10 bg-[#13171a] p-6 space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 border-b border-white/10 pb-4">
              <div>
                <div className="flex items-center gap-2 text-xs font-semibold text-emerald-400">
                  <Database className="h-4 w-4" />
                  <span>Google Sheets Primary Database</span>
                </div>
                <h2 className="mt-1 font-display text-lg font-semibold text-[#f0ede6]">
                  Google Apps Script Server Connection
                </h2>
                <p className="mt-0.5 text-xs text-[#939ca6]">
                  Every user registration, IP log, forum post, uploaded image, announcement, admin,
                  and audit log syncs automatically to your Google Sheet.
                </p>
              </div>
              <button
                type="button"
                onClick={loadSheetsStatus}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-[#0e1114] px-3 py-1.5 text-xs font-medium text-[#f0ede6] hover:border-emerald-500/60 whitespace-nowrap shrink-0 self-start cursor-pointer"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Refresh
              </button>
            </div>

            {sheetsStatus && (
              <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                <div>
                  <dt className="text-[#8a939e]">Connection Status</dt>
                  <dd
                    className={`mt-1 font-semibold ${
                      sheetsStatus.configured
                        ? sheetsStatus.lastSyncStatus === 'error'
                          ? 'text-amber-400'
                          : 'text-emerald-400'
                        : 'text-[#cbd5e1]'
                    }`}
                  >
                    {sheetsStatus.configured
                      ? sheetsStatus.lastSyncStatus === 'error'
                        ? 'Connected (Sync Warning)'
                        : 'Connected & Auto-Syncing'
                      : 'Not Connected Yet (Using Local Cache)'}
                  </dd>
                </div>
                <div>
                  <dt className="text-[#8a939e]">Active Spreadsheet</dt>
                  <dd className="mt-1 font-medium text-[#f0ede6]">
                    {sheetsStatus.spreadsheetUrl ? (
                      <a
                        href={sheetsStatus.spreadsheetUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-emerald-400 hover:text-emerald-300 underline underline-offset-4"
                      >
                        <span>{sheetsStatus.spreadsheetName || 'Open Google Sheet'}</span>
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    ) : (
                      <span>{sheetsStatus.spreadsheetName || '—'}</span>
                    )}
                  </dd>
                </div>
                <div>
                  <dt className="text-[#8a939e]">Saved Web App Endpoint</dt>
                  <dd className="mt-1 font-mono text-[#d6dce2] truncate">
                    {sheetsStatus.scriptUrlMasked || 'Not set'}
                  </dd>
                </div>
                <div>
                  <dt className="text-[#8a939e]">Last Synced</dt>
                  <dd className="mt-1 font-mono tabular-nums text-[#d6dce2]">
                    {sheetsStatus.lastSyncAt
                      ? new Date(sheetsStatus.lastSyncAt).toLocaleString()
                      : 'Never'}
                  </dd>
                </div>
              </dl>
            )}

            {sheetsStatus?.lastSyncError && (
              <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
                {sheetsStatus.lastSyncError}
              </div>
            )}

            <div className="rounded-lg border border-white/10 bg-[#0e1114] p-3.5 space-y-1.5 text-xs">
              <p className="font-semibold text-[#f0ede6]">
                Vercel / Production Hosting Setup
              </p>
              <p className="text-[#9ea6af] leading-relaxed">
                This deployment automatically connects to your configured Google Sheet server. To
                override it or add an API secret on Vercel, set{' '}
                <span className="font-mono text-emerald-400">GOOGLE_APPS_SCRIPT_URL</span>,{' '}
                <span className="font-mono text-emerald-400">GOOGLE_APPS_SCRIPT_SECRET</span>, and{' '}
                <span className="font-mono text-emerald-400">SESSION_SECRET</span> in{' '}
                <span className="text-[#f0ede6]">Vercel → Settings → Environment Variables</span>.
              </p>
            </div>

            <form onSubmit={handleSaveSheetsConfig} className="space-y-4 border-t border-white/10 pt-5">
              <div>
                <label className="block text-xs font-medium text-[#b4bcc5] mb-1.5">
                  Google Apps Script Web App URL
                </label>
                <input
                  type="url"
                  required
                  value={sheetsUrlInput}
                  onChange={(e) => setSheetsUrlInput(e.target.value)}
                  placeholder="https://script.google.com/macros/s/AKfycb.../exec"
                  className="w-full rounded-lg border border-white/15 bg-[#0e1114] px-3.5 py-2.5 font-mono text-xs text-[#f0ede6] focus:border-emerald-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#b4bcc5] mb-1.5">
                  Apps Script API Secret (optional — must match Script Properties API_SECRET if set)
                </label>
                <input
                  type="password"
                  value={sheetsSecretInput}
                  onChange={(e) => setSheetsSecretInput(e.target.value)}
                  placeholder={
                    sheetsStatus?.hasSecret ? 'Secret saved (leave blank to keep)' : 'Optional shared secret'
                  }
                  className="w-full rounded-lg border border-white/15 bg-[#0e1114] px-3.5 py-2.5 text-sm text-[#f0ede6] focus:border-emerald-500 focus:outline-none"
                />
              </div>

              {sheetsErr && (
                <div className="rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-200">
                  {sheetsErr}
                </div>
              )}

              {sheetsMsg && (
                <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-300">
                  {sheetsMsg}
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="submit"
                  disabled={sheetsBusy}
                  className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {sheetsBusy ? 'Working...' : 'Save & Connect Google Sheets'}
                </button>
                <button
                  type="button"
                  disabled={sheetsBusy}
                  onClick={handleTestSheetsConnection}
                  className="rounded-lg border border-white/15 bg-[#0e1114] px-3.5 py-2 text-xs font-medium text-[#f0ede6] hover:border-emerald-500/60 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Test Connection
                </button>
                {sheetsStatus?.configured && (
                  <>
                    <button
                      type="button"
                      disabled={sheetsBusy}
                      onClick={handlePushToSheets}
                      className="rounded-lg border border-emerald-500/40 px-3.5 py-2 text-xs font-medium text-emerald-300 hover:bg-emerald-500/10 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Push All to Sheets
                    </button>
                    <button
                      type="button"
                      disabled={sheetsBusy}
                      onClick={handlePullFromSheets}
                      className="rounded-lg border border-white/15 px-3.5 py-2 text-xs font-medium text-[#cbd5e1] hover:bg-white/5 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Pull from Sheets
                    </button>
                    {(sheetsStatus.source === 'settings' || sheetsStatus.source === 'default') && (
                      <button
                        type="button"
                        disabled={sheetsBusy}
                        onClick={handleDisconnectSheets}
                        className="rounded-lg border border-red-500/40 px-3.5 py-2 text-xs font-medium text-red-300 hover:bg-red-500/10 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        Disconnect
                      </button>
                    )}
                  </>
                )}
              </div>
            </form>

            {sheetsStatus && (
              <div className="border-t border-white/10 pt-5 space-y-3">
                <h3 className="text-xs font-semibold text-[#f0ede6]">
                  Sheet Tables &amp; Row Counts
                </h3>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-white/10 text-[#8a939e]">
                      <tr>
                        <th className="py-2 pr-4 font-medium">Sheet Tab</th>
                        <th className="py-2 px-4 font-medium text-right">Local Rows</th>
                        <th className="py-2 pl-4 font-medium text-right">Google Sheet Rows</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/10">
                      {Object.keys(sheetsStatus.localCounts).map((table) => (
                        <tr key={table}>
                          <td className="py-2 pr-4 font-mono text-[#d6dce2]">{table}</td>
                          <td className="py-2 px-4 font-mono tabular-nums text-right text-[#cbd5e1]">
                            {sheetsStatus.localCounts[table] ?? 0}
                          </td>
                          <td className="py-2 pl-4 font-mono tabular-nums text-right text-emerald-400">
                            {sheetsStatus.configured
                              ? (sheetsStatus.sheetCounts[table] ?? '—')
                              : '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>

          <div className="lg:col-span-5 rounded-xl border border-white/10 bg-[#13171a] p-6 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="font-display text-lg font-semibold text-[#f0ede6]">
                  Google Apps Script (Code.gs)
                </h2>
                <p className="mt-0.5 text-xs text-[#939ca6]">
                  Deploy this script on your Google Sheet to turn it into your primary server.
                </p>
              </div>
              <button
                type="button"
                onClick={handleCopyCodeGs}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-[#0e1114] px-3 py-1.5 text-xs font-medium text-[#f0ede6] hover:border-emerald-500/60 whitespace-nowrap shrink-0 cursor-pointer"
              >
                {copiedCodeGs ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-400" />
                    <span className="text-emerald-300">Copied Code.gs</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5 text-[#939ca6]" />
                    <span>Copy Code.gs</span>
                  </>
                )}
              </button>
            </div>

            <ol className="space-y-1.5 border-t border-white/10 pt-4 text-xs text-[#cbd5e1] list-decimal list-inside">
              <li>Create a new spreadsheet at <span className="font-mono text-emerald-400">sheets.new</span>.</li>
              <li>Open <span className="font-semibold text-[#f0ede6]">Extensions → Apps Script</span> and paste <span className="font-mono">Code.gs</span>.</li>
              <li>Click <span className="font-semibold text-[#f0ede6]">Deploy → New deployment → Web app</span>.</li>
              <li>Set <span className="font-semibold text-[#f0ede6]">Execute as: Me</span> and <span className="font-semibold text-[#f0ede6]">Who has access: Anyone</span>.</li>
              <li>Copy the <span className="font-mono">/exec</span> URL and paste it on the left.</li>
            </ol>

            <div className="border-t border-white/10 pt-4">
              <p className="text-xs font-medium text-[#b4bcc5] mb-1.5">
                Server Script Preview (google-apps-script/Code.gs)
              </p>
              <pre className="max-h-96 overflow-auto rounded-lg bg-[#0e1114] p-3 text-[11px] leading-relaxed font-mono text-[#cbd5e1]">
                {appsScriptCode || 'Loading Code.gs...'}
              </pre>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
