export type PageView =
  | 'home'
  | 'announcements'
  | 'rules'
  | 'forum'
  | 'login'
  | 'signup'
  | 'forgot-password'
  | 'profile'
  | 'staff';

export interface ServerStatus {
  serverName: string;
  online: boolean;
  playersOnline: number;
  maxPlayers: number;
  version: string;
  motd: string;
  latencyMs: number | null;
  liveSource: 'minecraft_slp' | 'community_fallback';
  updatedAt: string;
}

export interface Announcement {
  id: number;
  title: string;
  category: 'Patch Notes' | 'Events' | 'Maintenance' | 'Maintenance Break' | string;
  summary: string;
  content: string;
  image_url: string;
  author_name: string;
  author_tag: string;
  author_email?: string;
  created_at: string;
}

export interface ForumPost {
  id: number;
  user_id: number | null;
  author_name: string;
  author_tag: string;
  author_avatar: string;
  category: string;
  title: string;
  content: string;
  image_url?: string;
  likes_count: number;
  reply_count?: number;
  viewer_liked?: boolean;
  created_at: string;
}

export interface ForumReply {
  id: number;
  post_id: number;
  user_id: number | null;
  author_name: string;
  author_tag: string;
  author_avatar: string;
  content: string;
  image_url?: string;
  created_at: string;
}

export interface UserIpRecord {
  ip_address: string;
  first_seen_at: string;
  last_seen_at: string;
  login_count: number;
}

export interface UserProfile {
  id: number;
  fullName: string;
  nickName: string;
  gameUsername: string;
  websiteTag: string;
  age: number;
  country: string;
  profilePic: string;
  aboutMe: string;
  email: string;
  status: 'pending_review' | 'approved' | 'suspended' | 'rejected' | string;
  suspensionReason?: string;
  createdAt: string;
  ips: UserIpRecord[];
  maxIpsAllowed: number;
  serverAddress?: string;
  serverPort?: string;
}

export interface StaffUserRecord {
  id: number;
  fullName: string;
  nickName: string;
  gameUsername: string;
  websiteTag: string;
  age: number;
  country: string;
  profilePic: string;
  aboutMe: string;
  email: string;
  agreedRules?: boolean;
  status: string;
  suspensionReason: string;
  banType?: string;
  banUntil?: string;
  banReason?: string;
  createdAt: string;
  ips: UserIpRecord[];
}

export interface StaffAdminProfile {
  id: number;
  adminId: string;
  username: string;
  email: string;
  isSuperAdmin: boolean;
  status: 'active' | 'suspended' | string;
  suspensionReason: string;
  createdByAdminId?: string;
  createdAt: string;
  ips: UserIpRecord[];
}

export interface AdminLogRecord {
  id: number;
  adminId: string;
  adminUsername: string;
  adminEmail: string;
  action: string;
  target: string;
  details: string;
  ipAddress: string;
  createdAt: string;
}

export interface AdminAuthRequest {
  id: string;
  adminPk: number;
  adminId: string;
  username: string;
  email: string;
  ipAddress: string;
  reason: string;
  status: 'pending' | 'approved' | 'denied' | 'revoked';
  requestedAt: string;
  reviewedAt: string;
  reviewedBy: string;
}

export interface SheetsBackendStatus {
  configured: boolean;
  source: 'env' | 'settings' | 'default' | 'none';
  isServerless?: boolean;
  scriptUrlMasked: string;
  hasSecret: boolean;
  lastSyncAt: string | null;
  lastSyncStatus: 'idle' | 'ok' | 'error';
  lastSyncError: string;
  spreadsheetName: string;
  spreadsheetUrl: string;
  sheetCounts: Record<string, number>;
  localCounts: Record<string, number>;
}
