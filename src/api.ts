import type {
  AdminAuthRequest,
  AdminLogRecord,
  Announcement,
  ForumPost,
  ForumReply,
  ServerStatus,
  SheetsBackendStatus,
  StaffAdminProfile,
  StaffUserRecord,
  UserProfile,
} from './types';

const STAFF_TOKEN_KEY = 'ironvale_staff_token';

function readStoredStaffToken(): string | null {
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      return window.sessionStorage.getItem(STAFF_TOKEN_KEY);
    }
  } catch {
    // Ignore storage restriction
  }
  return null;
}

let userBearerToken: string | null = null;
let staffBearerToken: string | null = readStoredStaffToken();

export function setUserToken(token: string | null): void {
  userBearerToken = token;
}

export function getUserToken(): string | null {
  return userBearerToken;
}

export function setStaffToken(token: string | null): void {
  staffBearerToken = token;
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      if (token) {
        window.sessionStorage.setItem(STAFF_TOKEN_KEY, token);
      } else {
        window.sessionStorage.removeItem(STAFF_TOKEN_KEY);
      }
    }
  } catch {
    // Ignore storage restriction
  }
}

export function getStaffToken(): string | null {
  return staffBearerToken;
}

export class ApiError extends Error {
  status: number;
  data: Record<string, unknown>;
  constructor(message: string, status: number, data: Record<string, unknown> = {}) {
    super(message);
    this.status = status;
    this.data = data;
  }
}

async function requestJson<T>(
  url: string,
  options: RequestInit = {},
  token?: string | null
): Promise<T> {
  const headers = new Headers(options.headers || {});
  if (!headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json');
  }
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const res = await fetch(url, { ...options, headers });
  const text = await res.text();
  let data: (T & Record<string, unknown> & { error?: string }) | null = null;
  if (text) {
    try {
      data = JSON.parse(text) as T & Record<string, unknown> & { error?: string };
    } catch {
      data = null;
    }
  }
  if (!res.ok) {
    throw new ApiError(
      data?.error || `Request failed (${res.status})`,
      res.status,
      (data || {}) as Record<string, unknown>
    );
  }
  if (!data || typeof data !== 'object') {
    throw new ApiError('Server returned an unexpected response format.', res.status);
  }
  return data;
}

export const api = {
  getServerStatus: () => requestJson<ServerStatus>('/api/server-status'),

  getAnnouncements: () => requestJson<{ announcements: Announcement[] }>('/api/announcements'),

  getForumPosts: () => requestJson<{ posts: ForumPost[] }>('/api/forum', {}, userBearerToken),

  getForumThread: (id: number) =>
    requestJson<{ post: ForumPost; replies: ForumReply[] }>(`/api/forum/${id}`, {}, userBearerToken),

  createForumPost: (payload: { title: string; category: string; content: string; imageUrl?: string }) =>
    requestJson<{ id: number }>(
      '/api/forum',
      { method: 'POST', body: JSON.stringify(payload) },
      userBearerToken
    ),

  createForumReply: (postId: number, content: string, imageUrl?: string) =>
    requestJson<{ reply: ForumReply }>(
      `/api/forum/${postId}/replies`,
      { method: 'POST', body: JSON.stringify({ content, imageUrl }) },
      userBearerToken
    ),

  toggleForumLike: (postId: number) =>
    requestJson<{ liked: boolean; likes_count: number }>(
      `/api/forum/${postId}/like`,
      { method: 'POST' },
      userBearerToken
    ),

  signup: (payload: {
    fullName: string;
    nickName: string;
    gameUsername: string;
    websiteTag: string;
    age: number;
    country: string;
    profilePic: string;
    aboutMe: string;
    email: string;
    password: string;
    agreedRules: boolean;
  }) =>
    requestJson<{ message: string; status: string }>('/api/auth/signup', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  login: (payload: { email: string; password: string }) =>
    requestJson<{ token: string; user: UserProfile }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getMe: () => requestJson<{ user: UserProfile }>('/api/auth/me', {}, userBearerToken),

  updateProfile: (payload: {
    nickName: string;
    gameUsername: string;
    country: string;
    aboutMe: string;
    profilePic: string;
  }) =>
    requestJson<{ ok: boolean }>(
      '/api/profile',
      { method: 'PATCH', body: JSON.stringify(payload) },
      userBearerToken
    ),

  changePassword: (currentPassword: string, newPassword: string) =>
    requestJson<{ ok: boolean; message: string }>(
      '/api/profile/password',
      { method: 'PATCH', body: JSON.stringify({ currentPassword, newPassword }) },
      userBearerToken
    ),

  forgotPassword: (email: string) =>
    requestJson<{
      ok: boolean;
      deliveredViaSmtp: boolean;
      previewOtp?: string;
      recipientName?: string;
      message: string;
    }>('/api/auth/forgot-password', { method: 'POST', body: JSON.stringify({ email }) }),

  verifyOtp: (email: string, otp: string) =>
    requestJson<{ valid: boolean }>('/api/auth/verify-otp', {
      method: 'POST',
      body: JSON.stringify({ email, otp }),
    }),

  resetPassword: (email: string, otp: string, newPassword: string) =>
    requestJson<{ ok: boolean; message: string }>('/api/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify({ email, otp, newPassword }),
    }),

  // Staff API
  getStaffStatus: () =>
    requestJson<{ isAuthenticated: boolean; admin: StaffAdminProfile | null }>(
      '/api/staff/status',
      {},
      staffBearerToken
    ),

  loginStaff: (adminId: string, password: string) =>
    requestJson<{ token: string; admin: StaffAdminProfile }>('/api/staff/login', {
      method: 'POST',
      body: JSON.stringify({ adminId, password }),
    }),

  getStaffAdmins: () =>
    requestJson<{ currentAdmin: StaffAdminProfile; admins: StaffAdminProfile[] }>(
      '/api/staff/admins',
      {},
      staffBearerToken
    ),

  createStaffAdmin: (payload: {
    adminId: string;
    username: string;
    email: string;
    password: string;
  }) =>
    requestJson<{ admin: StaffAdminProfile }>(
      '/api/staff/admins',
      { method: 'POST', body: JSON.stringify(payload) },
      staffBearerToken
    ),

  updateStaffAdmin: (
    id: number,
    payload: { action: 'suspend' | 'unsuspend' | 'reset_ips'; reason?: string; resetIps?: boolean }
  ) =>
    requestJson<{ ok: boolean }>(
      `/api/staff/admins/${id}`,
      { method: 'PATCH', body: JSON.stringify(payload) },
      staffBearerToken
    ),

  getAdminLogs: () =>
    requestJson<{ logs: AdminLogRecord[] }>('/api/staff/logs', {}, staffBearerToken),

  submitAdminAuthRequest: (payload: { adminId: string; password: string; reason?: string }) =>
    requestJson<{ ok: boolean; alreadyPending?: boolean; request: AdminAuthRequest }>(
      '/api/staff/auth-requests',
      { method: 'POST', body: JSON.stringify(payload) }
    ),

  getAdminAuthRequests: () =>
    requestJson<{ requests: AdminAuthRequest[] }>('/api/staff/auth-requests', {}, staffBearerToken),

  reviewAdminAuthRequest: (
    id: string,
    payload: { action: 'approve' | 'deny' | 'revoke'; resetIps?: boolean }
  ) =>
    requestJson<{ ok: boolean; requests: AdminAuthRequest[] }>(
      `/api/staff/auth-requests/${encodeURIComponent(id)}`,
      { method: 'PATCH', body: JSON.stringify(payload) },
      staffBearerToken
    ),

  getStaffUsers: () =>
    requestJson<{ users: StaffUserRecord[] }>('/api/staff/users', {}, staffBearerToken),

  updateStaffUser: (
    id: number,
    status: string,
    resetIps = false,
    extra?: { action?: string; reason?: string; banDays?: number }
  ) =>
    requestJson<{ ok: boolean }>(
      `/api/staff/users/${id}`,
      { method: 'PATCH', body: JSON.stringify({ status, resetIps, ...extra }) },
      staffBearerToken
    ),

  logStaffEmail: (payload: { recipientEmail: string; recipientName?: string; subject: string }) =>
    requestJson<{ ok: boolean }>(
      '/api/staff/email-log',
      { method: 'POST', body: JSON.stringify(payload) },
      staffBearerToken
    ),

  updateStaffUserInfo: (
    id: number,
    payload: {
      fullName: string;
      nickName: string;
      gameUsername: string;
      websiteTag: string;
      age: number;
      country: string;
      email: string;
      aboutMe: string;
      profilePic?: string;
    }
  ) =>
    requestJson<{ ok: boolean }>(
      `/api/staff/users/${id}/info`,
      { method: 'PUT', body: JSON.stringify(payload) },
      staffBearerToken
    ),

  createAnnouncement: (payload: {
    title: string;
    category: string;
    summary: string;
    content: string;
    imageUrl: string;
  }) =>
    requestJson<{ id: number }>(
      '/api/staff/announcements',
      { method: 'POST', body: JSON.stringify(payload) },
      staffBearerToken
    ),

  deleteAnnouncement: (id: number) =>
    requestJson<{ ok: boolean }>(`/api/staff/announcements/${id}`, { method: 'DELETE' }, staffBearerToken),

  getServerSettings: (force = false) =>
    requestJson<{
      serverName: string;
      displayIp: string;
      mcHost: string;
      mcPort: string;
      version: string;
      motd: string;
      maxPlayers: string;
    }>(`/api/staff/server-settings${force ? '?force=1' : ''}`, {}, staffBearerToken),

  updateServerSettings: (payload: {
    serverName: string;
    displayIp: string;
    mcHost: string;
    mcPort: string;
    version: string;
    motd: string;
    maxPlayers: string;
  }) =>
    requestJson<{
      ok: boolean;
      settings?: {
        serverName: string;
        displayIp: string;
        mcHost: string;
        mcPort: string;
        version: string;
        motd: string;
        maxPlayers: string;
      };
      sheetsSynced?: boolean;
      sheetsError?: string;
    }>(
      '/api/staff/server-settings',
      { method: 'PUT', body: JSON.stringify(payload) },
      staffBearerToken
    ),

  getSheetsStatus: () =>
    requestJson<{ status: SheetsBackendStatus; scriptCode: string }>(
      '/api/staff/sheets/status',
      {},
      staffBearerToken
    ),

  testSheetsConnection: (payload: { scriptUrl?: string; apiSecret?: string }) =>
    requestJson<{
      ok: boolean;
      spreadsheetName: string;
      spreadsheetUrl: string;
      counts: Record<string, number>;
    }>(
      '/api/staff/sheets/test',
      { method: 'POST', body: JSON.stringify(payload) },
      staffBearerToken
    ),

  saveSheetsConfig: (payload: { scriptUrl: string; apiSecret?: string }) =>
    requestJson<{
      ok: boolean;
      status: SheetsBackendStatus;
      ping: { spreadsheetName: string; spreadsheetUrl: string; counts: Record<string, number> };
    }>(
      '/api/staff/sheets/config',
      { method: 'PUT', body: JSON.stringify(payload) },
      staffBearerToken
    ),

  disconnectSheetsConfig: () =>
    requestJson<{ ok: boolean; status: SheetsBackendStatus }>(
      '/api/staff/sheets/config',
      { method: 'DELETE' },
      staffBearerToken
    ),

  pushToSheets: () =>
    requestJson<{ ok: boolean; status: SheetsBackendStatus }>(
      '/api/staff/sheets/push',
      { method: 'POST' },
      staffBearerToken
    ),

  pullFromSheets: () =>
    requestJson<{ ok: boolean; status: SheetsBackendStatus }>(
      '/api/staff/sheets/pull',
      { method: 'POST' },
      staffBearerToken
    ),
};
