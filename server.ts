import crypto from 'node:crypto';
import path from 'node:path';
import dotenv from 'dotenv';
import express, { type Express, type NextFunction, type Request, type Response } from 'express';
import {
  dispatchOtpEmail,
  extractClientIp,
  hashOtp,
  hashPassword,
  signToken,
  verifyOtpHash,
  verifyPassword,
  verifyToken,
  type TokenPayload,
} from './server/auth.ts';
import { db, getSetting, initDatabase, setSetting } from './server/db.ts';
import { isAllowedPublicHost, pingMinecraftServer, type MinecraftServerStatus } from './server/minecraftPing.ts';
import {
  disconnectSheetsConfiguration,
  ensureSheetsBackendReady,
  flushDirtyTablesNow,
  getAppsScriptCode,
  getSheetsConfigSummary,
  hasPendingSheetsFlush,
  IS_SERVERLESS,
  pullAllFromSheets,
  pushAllToSheets,
  refreshSheetsIfStale,
  registerHydrateListener,
  saveSheetsConfiguration,
  testSheetsConnection,
} from './server/sheetsSync.ts';

dotenv.config();

const MAX_UNIQUE_IPS = 100;
const USER_IP_WINDOW_DAYS = 30;
const USER_IP_WINDOW_MS = USER_IP_WINDOW_DAYS * 24 * 60 * 60 * 1000;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const SAFE_DATA_IMAGE_REGEX = /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/;
const SAFE_PRESET_AVATARS = new Set([
  '/src/assets/images/avatar_warden_1797182288992.jpg',
  '/src/assets/images/avatar_architect_1797182287544.jpg',
]);

function validateAvatar(pic: string): string {
  const trimmed = (pic || '').trim();
  if (SAFE_PRESET_AVATARS.has(trimmed)) return trimmed;
  if (SAFE_DATA_IMAGE_REGEX.test(trimmed) && trimmed.length <= 750_000) {
    return trimmed;
  }
  return '/src/assets/images/avatar_architect_1797182287544.jpg';
}

function validateForumImage(img: unknown): string | null {
  const trimmed = typeof img === 'string' ? img.trim() : '';
  if (!trimmed) return '';
  if (SAFE_DATA_IMAGE_REGEX.test(trimmed) && trimmed.length <= 2_800_000) {
    return trimmed;
  }
  return null;
}

const MAX_ADMIN_IPS = 150;
const ADMIN_IP_WINDOW_DAYS = 30;
const ADMIN_IP_WINDOW_MS = ADMIN_IP_WINDOW_DAYS * 24 * 60 * 60 * 1000;

interface StaffAdminContext {
  id: number;
  adminId: string;
  username: string;
  email: string;
  isSuperAdmin: boolean;
}

interface AuthedRequest extends Request {
  auth?: TokenPayload;
  admin?: StaffAdminContext;
}

function getAdminIps(adminPk: number) {
  const monthCutoffIso = new Date(Date.now() - ADMIN_IP_WINDOW_MS).toISOString();
  return db
    .prepare(
      'SELECT ip_address, first_seen_at, last_seen_at, login_count FROM admin_ips WHERE admin_pk = ? AND last_seen_at >= ? ORDER BY last_seen_at DESC'
    )
    .all(adminPk, monthCutoffIso);
}

function getUserIps(userId: number) {
  const monthCutoffIso = new Date(Date.now() - USER_IP_WINDOW_MS).toISOString();
  return db
    .prepare(
      'SELECT ip_address, first_seen_at, last_seen_at, login_count FROM user_ips WHERE user_id = ? AND last_seen_at >= ? ORDER BY last_seen_at DESC'
    )
    .all(userId, monthCutoffIso);
}

function formatAdminRow(row: {
  id: number;
  admin_id: string;
  username: string;
  email: string;
  is_super_admin: number;
  status: string;
  suspension_reason: string;
  created_by_admin_id: string;
  created_at: string;
}) {
  return {
    id: row.id,
    adminId: row.admin_id,
    username: row.username,
    email: row.email,
    isSuperAdmin: Boolean(row.is_super_admin),
    status: row.status,
    suspensionReason: row.suspension_reason || '',
    createdByAdminId: row.created_by_admin_id || '',
    createdAt: row.created_at,
    ips: getAdminIps(row.id),
  };
}

function recordAdminLog(params: {
  adminPk?: number | null;
  adminId: string;
  adminUsername: string;
  adminEmail?: string;
  action: string;
  target?: string;
  details?: string;
  ipAddress?: string;
}): void {
  db.prepare(`
    INSERT INTO admin_logs (admin_pk, admin_id, admin_username, admin_email, action, target, details, ip_address, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    params.adminPk ?? null,
    params.adminId,
    params.adminUsername,
    params.adminEmail || '',
    params.action,
    (params.target || '').slice(0, 120),
    (params.details || '').slice(0, 500),
    params.ipAddress || '',
    new Date().toISOString()
  );
}

function resolveActiveBanMessage(user: {
  id: number;
  status: string;
  ban_type?: string;
  ban_until?: string;
  ban_reason?: string;
}): string | null {
  if (user.status !== 'banned') return null;
  if (user.ban_type === 'temporary' && user.ban_until) {
    const untilMs = new Date(user.ban_until).getTime();
    if (!Number.isNaN(untilMs) && untilMs <= Date.now()) {
      db.prepare("UPDATE users SET status = 'approved', ban_type = '', ban_until = '', ban_reason = '' WHERE id = ?").run(
        user.id
      );
      return null;
    }
    const formatted = new Date(untilMs).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
    const reasonText = user.ban_reason ? ` Reason: ${user.ban_reason}` : '';
    return `Account temporarily banned until ${formatted}.${reasonText}`;
  }
  const reasonText = user.ban_reason ? ` Reason: ${user.ban_reason}` : '';
  return `Account permanently banned by server staff.${reasonText}`;
}

function requireUser(req: AuthedRequest, res: Response, next: NextFunction): void {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  const payload = token ? verifyToken(token) : null;
  if (!payload || payload.role !== 'user') {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }
  const userRow = db
    .prepare('SELECT id, status, ban_type, ban_until, ban_reason FROM users WHERE id = ?')
    .get(payload.sub) as
    | { id: number; status: string; ban_type: string; ban_until: string; ban_reason: string }
    | undefined;
  if (!userRow) {
    res.status(401).json({ error: 'Account no longer exists.' });
    return;
  }
  const banMsg = resolveActiveBanMessage(userRow);
  if (banMsg) {
    res.status(403).json({ error: banMsg });
    return;
  }
  req.auth = payload;
  next();
}

interface AdminAuthRequestRecord {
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

function readAdminAuthRequests(): AdminAuthRequestRecord[] {
  const raw = getSetting('admin_auth_requests', '[]');
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as AdminAuthRequestRecord[]) : [];
  } catch {
    return [];
  }
}

function writeAdminAuthRequests(requests: AdminAuthRequestRecord[]): void {
  setSetting('admin_auth_requests', JSON.stringify(requests.slice(0, 100)));
}

function isHeadAdminRow(adminRow: { admin_id: string; is_super_admin: number }): boolean {
  return Boolean(adminRow.is_super_admin) && adminRow.admin_id.toLowerCase() === 'rahin';
}

function isAdminAuthorized(adminRow: { admin_id: string; is_super_admin: number; status: string }): boolean {
  if (isHeadAdminRow(adminRow)) {
    return true;
  }
  if (adminRow.status !== 'active') {
    return false;
  }
  const requests = readAdminAuthRequests();
  const latestForAdmin = requests.find(
    (r) => r.adminId.toLowerCase() === adminRow.admin_id.toLowerCase()
  );
  return Boolean(latestForAdmin && latestForAdmin.status === 'approved');
}

function requireStaff(req: AuthedRequest, res: Response, next: NextFunction): void {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  const payload = token ? verifyToken(token) : null;
  if (!payload || payload.role !== 'staff' || !Number.isInteger(payload.sub) || payload.sub < 1) {
    res.status(401).json({
      error: 'Please sign in to the Staff Console with your Admin ID.',
      code: 'STAFF_SIGNIN_REQUIRED',
    });
    return;
  }

  const adminRow = db
    .prepare('SELECT id, admin_id, username, email, is_super_admin, status, suspension_reason FROM admins WHERE id = ?')
    .get(payload.sub) as
    | {
        id: number;
        admin_id: string;
        username: string;
        email: string;
        is_super_admin: number;
        status: string;
        suspension_reason: string;
      }
    | undefined;

  if (!adminRow) {
    res.status(401).json({ error: 'Admin account no longer exists.' });
    return;
  }

  const isHeadAdmin = isHeadAdminRow(adminRow);
  if (!isHeadAdmin) {
    if (adminRow.status === 'suspended') {
      res.status(403).json({
        error:
          adminRow.suspension_reason ||
          'Your Admin ID is suspended. Request authorization from Head Admin (Rahin) to restore access.',
        code: 'AUTHORIZATION_REQUIRED',
      });
      return;
    }
    if (!isAdminAuthorized(adminRow)) {
      res.status(403).json({
        error:
          'Authorization required from Head Admin (Rahin). Please submit an authorization request on the Staff Login page.',
        code: 'AUTHORIZATION_REQUIRED',
      });
      return;
    }
  }

  req.auth = payload;
  req.admin = {
    id: adminRow.id,
    adminId: adminRow.admin_id,
    username: adminRow.username,
    email: adminRow.email,
    isSuperAdmin: isHeadAdmin,
  };
  next();
}

function requireSuperAdmin(req: AuthedRequest, res: Response, next: NextFunction): void {
  if (!req.admin || !req.admin.isSuperAdmin || req.admin.adminId.toLowerCase() !== 'rahin') {
    res.status(403).json({
      error: 'Only Head Admin (Rahin) has permission to access this feature.',
    });
    return;
  }
  next();
}

let pingCache: { key: string; expiresAt: number; ping: Awaited<ReturnType<typeof pingMinecraftServer>> } | null = null;

let cachedAppPromise: Promise<Express> | null = null;

export async function getApiApp(): Promise<Express> {
  if (!cachedAppPromise) {
    cachedAppPromise = createApiApp().catch((err) => {
      cachedAppPromise = null;
      throw err;
    });
  }
  return cachedAppPromise;
}

async function createApiApp(): Promise<Express> {
  registerHydrateListener(() => {
    pingCache = null;
  });
  await initDatabase();
  await ensureSheetsBackendReady();

  const app = express();
  app.set('trust proxy', 1);
  app.use((req: Request, _res: Response, next: NextFunction) => {
    if (req.body !== undefined && !(req as unknown as { _body?: boolean })._body) {
      (req as unknown as { _body?: boolean })._body = true;
    }
    next();
  });
  app.use(express.json({ limit: '4mb' }));

  app.use('/api', async (req: Request, res: Response, next: NextFunction) => {
    try {
      await initDatabase();
      await ensureSheetsBackendReady();
      const isStaffForceRefresh = req.method === 'GET' && req.path.startsWith('/staff/') && req.query.force === '1';
      const isReadOrAuthCheck =
        (req.method === 'GET' && !req.path.startsWith('/staff/sheets/')) ||
        req.path === '/auth/login' ||
        req.path === '/staff/login';
      if (isReadOrAuthCheck) {
        await refreshSheetsIfStale(isStaffForceRefresh ? 0 : 3_000);
      }

      const shouldFlushBeforeJson =
        IS_SERVERLESS ||
        (req.method !== 'GET' && req.path.startsWith('/staff/') && req.path !== '/staff/login' && !req.path.startsWith('/staff/sheets/'));

      if (shouldFlushBeforeJson) {
        const origJson = res.json.bind(res);
        let flushed = false;
        res.json = ((body: unknown) => {
          if (flushed || res.locals.skipAutoSheetsFlush || !hasPendingSheetsFlush()) {
            return origJson(body);
          }
          flushed = true;
          void flushDirtyTablesNow()
            .catch(() => undefined)
            .finally(() => {
              origJson(body);
            });
          return res;
        }) as typeof res.json;
      }

      next();
    } catch (err) {
      next(err);
    }
  });

  // Live Minecraft Server Status (always reads latest server_settings from DB/Sheets)
  app.get('/api/server-status', async (_req, res) => {
    const serverName = getSetting('server_name', 'Ironvale Craft');
    const mcHost = getSetting('mc_host', '').trim();
    const mcPort = Number(getSetting('mc_port', '19132')) || 19132;
    const defaultVersion = getSetting('version', 'Java & Bedrock 1.21.4');
    const defaultMotd = getSetting('motd', 'Season IV: Deepstone Sanctuaries — Survival, Towns & Guild Trials');
    const defaultMax = Number(getSetting('max_players', '250')) || 250;

    let status: MinecraftServerStatus;
    if (mcHost && isAllowedPublicHost(mcHost)) {
      const cacheKey = `${mcHost.toLowerCase()}:${mcPort}`;
      let ping: Awaited<ReturnType<typeof pingMinecraftServer>>;
      if (pingCache && pingCache.key === cacheKey && pingCache.expiresAt > Date.now()) {
        ping = pingCache.ping;
      } else {
        ping = await pingMinecraftServer(mcHost, mcPort);
        pingCache = { key: cacheKey, expiresAt: Date.now() + 15_000, ping };
      }
      if (ping) {
        status = {
          serverName,
          online: true,
          playersOnline: ping.playersOnline,
          maxPlayers: ping.maxPlayers,
          version: ping.version,
          motd: ping.motd || defaultMotd,
          latencyMs: ping.latencyMs,
          liveSource: 'minecraft_slp',
          updatedAt: new Date().toISOString(),
        };
      } else {
        status = {
          serverName,
          online: false,
          playersOnline: 0,
          maxPlayers: defaultMax,
          version: defaultVersion,
          motd: defaultMotd,
          latencyMs: null,
          liveSource: 'minecraft_slp',
          updatedAt: new Date().toISOString(),
        };
      }
    } else {
      // Simulated realistic baseline until owner binds a live external MC host in Staff Console
      const approvedCount = (
        db.prepare("SELECT COUNT(*) as c FROM users WHERE status = 'approved'").get() as { c: number }
      ).c;
      const hourWave = Math.round(14 * Math.sin(Date.now() / 1800000));
      const baseOnline = Math.max(12, 68 + approvedCount * 2 + hourWave);
      status = {
        serverName,
        online: true,
        playersOnline: Math.min(defaultMax, baseOnline),
        maxPlayers: defaultMax,
        version: defaultVersion,
        motd: defaultMotd,
        latencyMs: 24,
        liveSource: 'community_fallback',
        updatedAt: new Date().toISOString(),
      };
    }

    res.json(status);
  });

  // Public Announcements
  app.get('/api/announcements', (_req, res) => {
    const rows = db
      .prepare('SELECT id, title, category, summary, content, image_url, author_name, author_tag, author_email, created_at FROM announcements ORDER BY created_at DESC, id DESC')
      .all();
    res.json({ announcements: rows });
  });

  // Public Community Forum List
  app.get('/api/forum', (req, res) => {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
    const auth = token ? verifyToken(token) : null;
    const currentUserId = auth?.role === 'user' ? auth.sub : null;

    const posts = db
      .prepare(`
        SELECT p.id, p.user_id, p.author_name, p.author_tag, p.author_avatar, p.category, p.title, p.content, p.image_url, p.likes_count, p.created_at,
               (SELECT COUNT(*) FROM forum_replies r WHERE r.post_id = p.id) as reply_count
        FROM forum_posts p
        ORDER BY p.created_at DESC, p.id DESC
      `)
      .all() as Array<Record<string, unknown>>;

    const likedSet = new Set<number>();
    if (currentUserId) {
      const likes = db.prepare('SELECT post_id FROM forum_likes WHERE user_id = ?').all(currentUserId) as Array<{
        post_id: number;
      }>;
      for (const l of likes) likedSet.add(l.post_id);
    }

    const enriched = posts.map((p) => ({
      ...p,
      viewer_liked: likedSet.has(Number(p.id)),
    }));

    res.json({ posts: enriched });
  });

  // Public Single Thread + Replies
  app.get('/api/forum/:id', (req, res) => {
    const postId = Number(req.params.id);
    if (!Number.isInteger(postId) || postId < 1) {
      res.status(400).json({ error: 'Invalid thread ID.' });
      return;
    }

    const post = db
      .prepare('SELECT id, user_id, author_name, author_tag, author_avatar, category, title, content, image_url, likes_count, created_at FROM forum_posts WHERE id = ?')
      .get(postId);

    if (!post) {
      res.status(404).json({ error: 'Thread not found.' });
      return;
    }

    const replies = db
      .prepare('SELECT id, post_id, user_id, author_name, author_tag, author_avatar, content, image_url, created_at FROM forum_replies WHERE post_id = ? ORDER BY created_at ASC, id ASC')
      .all(postId);

    res.json({ post, replies });
  });

  // Create Forum Post
  app.post('/api/forum', requireUser, (req: AuthedRequest, res) => {
    const user = db
      .prepare('SELECT id, nick_name, website_tag, profile_pic, status FROM users WHERE id = ?')
      .get(req.auth!.sub) as
      | { id: number; nick_name: string; website_tag: string; profile_pic: string; status: string }
      | undefined;

    if (!user) {
      res.status(404).json({ error: 'Account not found.' });
      return;
    }
    if (user.status === 'suspended') {
      res.status(403).json({ error: 'Suspended accounts cannot post in the community forum.' });
      return;
    }
    if (user.status !== 'approved') {
      res.status(403).json({
        error: 'Your application is still on review (1–3 working days). Posting unlocks once staff approves your account.',
      });
      return;
    }

    const { title, category, content, imageUrl } = req.body as {
      title?: string;
      category?: string;
      content?: string;
      imageUrl?: string;
    };
    const cleanTitle = (title || '').trim();
    const cleanCategory = (category || 'General Discussion').trim();
    const cleanContent = (content || '').trim();
    const validImage = validateForumImage(imageUrl);
    const allowedCategories = new Set([
      'General Discussion',
      'Build Showcases',
      'Suggestions',
      'Bug Reports',
      'Ban Appeals',
    ]);

    if (cleanTitle.length < 4 || cleanTitle.length > 140) {
      res.status(400).json({ error: 'Thread title must be between 4 and 140 characters.' });
      return;
    }
    if (cleanContent.length < 10 || cleanContent.length > 4000) {
      res.status(400).json({ error: 'Thread body must be between 10 and 4000 characters.' });
      return;
    }
    if (!allowedCategories.has(cleanCategory)) {
      res.status(400).json({ error: 'Invalid forum category.' });
      return;
    }
    if (validImage === null) {
      res.status(400).json({ error: 'Uploaded photo must be a PNG, JPEG, or WebP image under 2 MB.' });
      return;
    }

    const now = new Date().toISOString();
    const result = db
      .prepare(`
        INSERT INTO forum_posts (user_id, author_name, author_tag, author_avatar, category, title, content, image_url, likes_count, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?)
      `)
      .run(user.id, user.nick_name, user.website_tag, user.profile_pic, cleanCategory, cleanTitle, cleanContent, validImage, now);

    res.status(201).json({ id: result.lastInsertRowid });
  });

  // Reply to Forum Thread
  app.post('/api/forum/:id/replies', requireUser, (req: AuthedRequest, res) => {
    const postId = Number(req.params.id);
    if (!Number.isInteger(postId) || postId < 1) {
      res.status(400).json({ error: 'Invalid thread ID.' });
      return;
    }

    const user = db
      .prepare('SELECT id, nick_name, website_tag, profile_pic, status FROM users WHERE id = ?')
      .get(req.auth!.sub) as
      | { id: number; nick_name: string; website_tag: string; profile_pic: string; status: string }
      | undefined;

    if (!user) {
      res.status(404).json({ error: 'Account not found.' });
      return;
    }
    if (user.status === 'suspended') {
      res.status(403).json({ error: 'Suspended accounts cannot post replies.' });
      return;
    }
    if (user.status !== 'approved') {
      res.status(403).json({
        error: 'Your application is still on review (1–3 working days). Replying unlocks once staff approves your account.',
      });
      return;
    }

    const postExists = db.prepare('SELECT id FROM forum_posts WHERE id = ?').get(postId);
    if (!postExists) {
      res.status(404).json({ error: 'Thread not found.' });
      return;
    }

    const { content: rawContent, imageUrl } = req.body as { content?: string; imageUrl?: string };
    const content = (rawContent || '').trim();
    const validImage = validateForumImage(imageUrl);

    if (content.length < 2 || content.length > 2000) {
      res.status(400).json({ error: 'Reply must be between 2 and 2000 characters.' });
      return;
    }
    if (validImage === null) {
      res.status(400).json({ error: 'Uploaded photo must be a PNG, JPEG, or WebP image under 2 MB.' });
      return;
    }

    const now = new Date().toISOString();
    const result = db
      .prepare(`
        INSERT INTO forum_replies (post_id, user_id, author_name, author_tag, author_avatar, content, image_url, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .run(postId, user.id, user.nick_name, user.website_tag, user.profile_pic, content, validImage, now);

    res.status(201).json({
      reply: {
        id: result.lastInsertRowid,
        post_id: postId,
        user_id: user.id,
        author_name: user.nick_name,
        author_tag: user.website_tag,
        author_avatar: user.profile_pic,
        content,
        image_url: validImage,
        created_at: now,
      },
    });
  });

  // Like / Unlike Forum Thread
  app.post('/api/forum/:id/like', requireUser, (req: AuthedRequest, res) => {
    const postId = Number(req.params.id);
    if (!Number.isInteger(postId) || postId < 1) {
      res.status(400).json({ error: 'Invalid thread ID.' });
      return;
    }

    const existing = db
      .prepare('SELECT 1 FROM forum_likes WHERE post_id = ? AND user_id = ?')
      .get(postId, req.auth!.sub);

    if (existing) {
      db.prepare('DELETE FROM forum_likes WHERE post_id = ? AND user_id = ?').run(postId, req.auth!.sub);
      db.prepare('UPDATE forum_posts SET likes_count = MAX(0, likes_count - 1) WHERE id = ?').run(postId);
    } else {
      db.prepare('INSERT INTO forum_likes (post_id, user_id) VALUES (?, ?)').run(postId, req.auth!.sub);
      db.prepare('UPDATE forum_posts SET likes_count = likes_count + 1 WHERE id = ?').run(postId);
    }

    const updated = db.prepare('SELECT likes_count FROM forum_posts WHERE id = ?').get(postId) as { likes_count: number };
    res.json({ liked: !existing, likes_count: updated.likes_count });
  });

  // Signup Route
  app.post('/api/auth/signup', (req, res) => {
    const body = req.body as Record<string, unknown>;
    const fullName = String(body.fullName || '').trim();
    const nickName = String(body.nickName || '').trim();
    const gameUsername = String(body.gameUsername || '').trim();
    const websiteTagRaw = String(body.websiteTag || '').trim();
    const age = Number(body.age);
    const country = String(body.country || '').trim();
    const profilePic = validateAvatar(String(body.profilePic || ''));
    const aboutMe = String(body.aboutMe || '').trim();
    const email = String(body.email || '').trim().toLowerCase();
    const password = String(body.password || '');
    const agreedRules = Boolean(body.agreedRules);

    if (fullName.length < 2 || fullName.length > 80) {
      res.status(400).json({ error: 'Full name must be between 2 and 80 characters.' });
      return;
    }
    if (nickName.length < 2 || nickName.length > 40) {
      res.status(400).json({ error: 'Nick name must be between 2 and 40 characters.' });
      return;
    }
    if (!/^[a-zA-Z0-9_]{3,16}$/.test(gameUsername)) {
      res.status(400).json({ error: 'Game user name (Minecraft IGN) must be 3–16 characters (letters, numbers, underscores).' });
      return;
    }
    const cleanTag = websiteTagRaw.startsWith('@') ? websiteTagRaw : `@${websiteTagRaw}`;
    if (!/^@[a-zA-Z0-9_]{3,24}$/.test(cleanTag)) {
      res.status(400).json({ error: 'Website tag name must be 3–24 characters (letters, numbers, underscores).' });
      return;
    }
    if (!Number.isInteger(age) || age < 10 || age > 120) {
      res.status(400).json({ error: 'Please enter a valid age between 10 and 120.' });
      return;
    }
    if (country.length < 2 || country.length > 60) {
      res.status(400).json({ error: 'Please enter your country name.' });
      return;
    }
    if (aboutMe.length < 10 || aboutMe.length > 600) {
      res.status(400).json({ error: 'About me must be between 10 and 600 characters.' });
      return;
    }
    if (!EMAIL_REGEX.test(email)) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }
    if (password.length < 8 || password.length > 128) {
      res.status(400).json({ error: 'Password must be at least 8 characters long.' });
      return;
    }
    if (!agreedRules) {
      res.status(400).json({ error: 'You must agree to all server rules and conditions before signing up.' });
      return;
    }

    const existingEmail = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
    if (existingEmail) {
      res.status(409).json({ error: 'An account with this email address already exists.' });
      return;
    }

    const existingTag = db.prepare('SELECT id FROM users WHERE LOWER(website_tag) = LOWER(?)').get(cleanTag);
    if (existingTag) {
      res.status(409).json({ error: 'That website tag name is already claimed.' });
      return;
    }

    const now = new Date().toISOString();
    const passwordHash = hashPassword(password);
    const clientIp = extractClientIp(req);

    const insertResult = db
      .prepare(`
        INSERT INTO users (
          full_name, nick_name, game_username, website_tag, age, country,
          profile_pic, about_me, email, password_hash, agreed_rules, status, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 'pending_review', ?)
      `)
      .run(
        fullName,
        nickName,
        gameUsername,
        cleanTag,
        age,
        country,
        profilePic,
        aboutMe,
        email,
        passwordHash,
        now
      );

    db.prepare(
      'INSERT INTO user_ips (user_id, ip_address, first_seen_at, last_seen_at, login_count) VALUES (?, ?, ?, ?, 1)'
    ).run(insertResult.lastInsertRowid, clientIp, now, now);

    res.status(201).json({
      message: 'Your application is on review. Our team will contact you by email in (1-3) working days.',
      status: 'pending_review',
    });
  });

  // Login Route with 100-IP monthly tracking & automatic suspension
  app.post('/api/auth/login', (req, res) => {
    const body = req.body as { email?: string; password?: string; simulatedIp?: string };
    const email = (body.email || '').trim().toLowerCase();
    const password = body.password || '';

    if (!EMAIL_REGEX.test(email) || !password) {
      res.status(400).json({ error: 'Please enter your email and password.' });
      return;
    }

    const user = db
      .prepare('SELECT * FROM users WHERE email = ?')
      .get(email) as
      | {
          id: number;
          full_name: string;
          nick_name: string;
          game_username: string;
          website_tag: string;
          age: number;
          country: string;
          profile_pic: string;
          about_me: string;
          email: string;
          password_hash: string;
          status: string;
          suspension_reason: string;
          ban_type: string;
          ban_until: string;
          ban_reason: string;
          created_at: string;
        }
      | undefined;

    if (!user || !verifyPassword(password, user.password_hash)) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    const banMessage = resolveActiveBanMessage(user);
    if (banMessage) {
      res.status(403).json({ error: banMessage, status: 'banned' });
      return;
    }

    if (user.status === 'suspended') {
      res.status(403).json({
        error:
          user.suspension_reason ||
          `Account suspended: exceeded the ${MAX_UNIQUE_IPS}-IP monthly security limit. Contact server staff to appeal.`,
        status: 'suspended',
      });
      return;
    }

    if (user.status === 'rejected') {
      res.status(403).json({
        error: 'Your server application was declined by staff. Please contact support for details.',
        status: 'rejected',
      });
      return;
    }

    const clientIp = extractClientIp(req);
    const now = new Date().toISOString();
    const monthCutoffIso = new Date(Date.now() - USER_IP_WINDOW_MS).toISOString();

    db.prepare('DELETE FROM user_ips WHERE user_id = ? AND last_seen_at < ?').run(user.id, monthCutoffIso);

    const knownIp = db
      .prepare('SELECT id FROM user_ips WHERE user_id = ? AND ip_address = ?')
      .get(user.id, clientIp);

    if (knownIp) {
      db.prepare('UPDATE user_ips SET last_seen_at = ?, login_count = login_count + 1 WHERE user_id = ? AND ip_address = ?').run(
        now,
        user.id,
        clientIp
      );
    } else {
      const ipCountRow = db
        .prepare('SELECT COUNT(*) as c FROM user_ips WHERE user_id = ? AND last_seen_at >= ?')
        .get(user.id, monthCutoffIso) as { c: number };

      if (ipCountRow.c >= MAX_UNIQUE_IPS) {
        const reason = `Account automatically suspended: login attempted from a ${MAX_UNIQUE_IPS + 1}th unique IP (${clientIp}) within ${USER_IP_WINDOW_DAYS} days (limit: ${MAX_UNIQUE_IPS} unique IPs per month).`;
        db.prepare("UPDATE users SET status = 'suspended', suspension_reason = ? WHERE id = ?").run(reason, user.id);
        res.status(403).json({
          error: reason,
          status: 'suspended',
          uniqueIpCount: ipCountRow.c + 1,
        });
        return;
      }

      db.prepare(
        'INSERT INTO user_ips (user_id, ip_address, first_seen_at, last_seen_at, login_count) VALUES (?, ?, ?, ?, 1)'
      ).run(user.id, clientIp, now, now);
    }

    const ips = getUserIps(user.id);

    const token = signToken({ sub: user.id, role: 'user', email: user.email });
    const serverAddress =
      getSetting('display_ip', 'cheerleader-td.tun.ply.gg').trim() ||
      getSetting('mc_host', '').trim() ||
      'cheerleader-td.tun.ply.gg';
    const serverPort = getSetting('mc_port', '19132').trim() || '19132';

    res.json({
      token,
      user: {
        id: user.id,
        fullName: user.full_name,
        nickName: user.nick_name,
        gameUsername: user.game_username,
        websiteTag: user.website_tag,
        age: user.age,
        country: user.country,
        profilePic: user.profile_pic,
        aboutMe: user.about_me,
        email: user.email,
        status: user.status,
        suspensionReason: user.suspension_reason,
        createdAt: user.created_at,
        ips,
        maxIpsAllowed: MAX_UNIQUE_IPS,
        serverAddress,
        serverPort,
      },
    });
  });

  // Forgot Password — Step 1: Request OTP by email
  app.post('/api/auth/forgot-password', async (req, res) => {
    const email = ((req.body as { email?: string }).email || '').trim().toLowerCase();
    if (!EMAIL_REGEX.test(email)) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }

    const user = db.prepare('SELECT id, email, nick_name FROM users WHERE email = ?').get(email) as
      | { id: number; email: string; nick_name: string }
      | undefined;

    if (!user) {
      res.status(404).json({
        error: 'No registered platform account was found with that email address.',
      });
      return;
    }

    // Invalidate prior unused OTPs for this user
    db.prepare('UPDATE password_resets SET used = 1 WHERE user_id = ? AND used = 0').run(user.id);

    const otpCode = String(crypto.randomInt(100000, 1000000));
    const otpHash = hashOtp(otpCode, user.email);
    const expiresAt = Date.now() + 10 * 60 * 1000;
    const now = new Date().toISOString();

    db.prepare(
      'INSERT INTO password_resets (user_id, email, otp_hash, expires_at, attempts, used, created_at) VALUES (?, ?, ?, ?, 0, 0, ?)'
    ).run(user.id, user.email, otpHash, expiresAt, now);

    try {
      const serverName = getSetting('server_name', 'Ironvale Craft');
      const mailResult = await dispatchOtpEmail(user.email, otpCode, serverName);
      res.json({
        ok: true,
        deliveredViaSmtp: mailResult.deliveredViaSmtp,
        previewOtp: mailResult.previewOtp,
        recipientName: user.nick_name,
        message: mailResult.deliveredViaSmtp
          ? 'A 6-digit OTP verification code has been sent to your email address.'
          : 'A 6-digit OTP verification code is ready to be sent via EmailJS.',
      });
    } catch (err) {
      console.error('OTP email error:', err);
      res.status(500).json({ error: 'Unable to send OTP email right now. Please try again.' });
    }
  });

  // Forgot Password — Step 2: Verify OTP
  app.post('/api/auth/verify-otp', (req, res) => {
    const { email: rawEmail, otp: rawOtp } = req.body as { email?: string; otp?: string };
    const email = (rawEmail || '').trim().toLowerCase();
    const otp = (rawOtp || '').trim();

    if (!EMAIL_REGEX.test(email) || !/^\d{6}$/.test(otp)) {
      res.status(400).json({ error: 'Enter a valid email and 6-digit OTP code.' });
      return;
    }

    const record = db
      .prepare('SELECT id, otp_hash, expires_at, attempts, used FROM password_resets WHERE email = ? AND used = 0 ORDER BY id DESC LIMIT 1')
      .get(email) as
      | { id: number; otp_hash: string; expires_at: number; attempts: number; used: number }
      | undefined;

    if (!record) {
      res.status(400).json({ error: 'No active OTP found for this email. Request a new code.' });
      return;
    }
    if (record.expires_at < Date.now()) {
      db.prepare('UPDATE password_resets SET used = 1 WHERE id = ?').run(record.id);
      res.status(400).json({ error: 'This OTP code has expired. Please request a new one.' });
      return;
    }
    if (record.attempts >= 5) {
      db.prepare('UPDATE password_resets SET used = 1 WHERE id = ?').run(record.id);
      res.status(429).json({ error: 'Too many invalid OTP attempts. Please request a new code.' });
      return;
    }

    if (!verifyOtpHash(otp, email, record.otp_hash)) {
      db.prepare('UPDATE password_resets SET attempts = attempts + 1 WHERE id = ?').run(record.id);
      res.status(400).json({ error: 'Incorrect OTP code. Please check the 6-digit code and try again.' });
      return;
    }

    res.json({ valid: true });
  });

  // Forgot Password — Step 3: Change Password using verified OTP
  app.post('/api/auth/reset-password', (req, res) => {
    const { email: rawEmail, otp: rawOtp, newPassword } = req.body as {
      email?: string;
      otp?: string;
      newPassword?: string;
    };
    const email = (rawEmail || '').trim().toLowerCase();
    const otp = (rawOtp || '').trim();
    const password = newPassword || '';

    if (!EMAIL_REGEX.test(email) || !/^\d{6}$/.test(otp)) {
      res.status(400).json({ error: 'Invalid email or OTP format.' });
      return;
    }
    if (password.length < 8 || password.length > 128) {
      res.status(400).json({ error: 'New password must be at least 8 characters long.' });
      return;
    }

    const record = db
      .prepare('SELECT id, user_id, otp_hash, expires_at, attempts, used FROM password_resets WHERE email = ? AND used = 0 ORDER BY id DESC LIMIT 1')
      .get(email) as
      | { id: number; user_id: number; otp_hash: string; expires_at: number; attempts: number; used: number }
      | undefined;

    if (!record || record.expires_at < Date.now() || record.attempts >= 5) {
      res.status(400).json({ error: 'OTP expired or invalid. Please request a new code.' });
      return;
    }

    if (!verifyOtpHash(otp, email, record.otp_hash)) {
      db.prepare('UPDATE password_resets SET attempts = attempts + 1 WHERE id = ?').run(record.id);
      res.status(400).json({ error: 'Invalid OTP code.' });
      return;
    }

    const newHash = hashPassword(password);
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(newHash, record.user_id);
    db.prepare('UPDATE password_resets SET used = 1 WHERE id = ?').run(record.id);

    res.json({ ok: true, message: 'Password updated successfully. You can now sign in with your new password.' });
  });

  // Current Authenticated User Profile
  app.get('/api/auth/me', requireUser, (req: AuthedRequest, res) => {
    const user = db
      .prepare('SELECT id, full_name, nick_name, game_username, website_tag, age, country, profile_pic, about_me, email, status, suspension_reason, created_at FROM users WHERE id = ?')
      .get(req.auth!.sub) as Record<string, unknown> | undefined;

    if (!user) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }

    const ips = getUserIps(req.auth!.sub);

    const serverAddress =
      getSetting('display_ip', 'cheerleader-td.tun.ply.gg').trim() ||
      getSetting('mc_host', '').trim() ||
      'cheerleader-td.tun.ply.gg';
    const serverPort = getSetting('mc_port', '19132').trim() || '19132';

    res.json({
      user: {
        id: user.id,
        fullName: user.full_name,
        nickName: user.nick_name,
        gameUsername: user.game_username,
        websiteTag: user.website_tag,
        age: user.age,
        country: user.country,
        profilePic: user.profile_pic,
        aboutMe: user.about_me,
        email: user.email,
        status: user.status,
        suspensionReason: user.suspension_reason,
        createdAt: user.created_at,
        ips,
        maxIpsAllowed: MAX_UNIQUE_IPS,
        serverAddress,
        serverPort,
      },
    });
  });

  // Update Own Profile
  app.patch('/api/profile', requireUser, (req: AuthedRequest, res) => {
    const body = req.body as Record<string, unknown>;
    const nickName = String(body.nickName || '').trim();
    const gameUsername = String(body.gameUsername || '').trim();
    const country = String(body.country || '').trim();
    const aboutMe = String(body.aboutMe || '').trim();
    const profilePic = validateAvatar(String(body.profilePic || ''));

    if (nickName.length < 2 || nickName.length > 40) {
      res.status(400).json({ error: 'Nick name must be between 2 and 40 characters.' });
      return;
    }
    if (!/^[a-zA-Z0-9_]{3,16}$/.test(gameUsername)) {
      res.status(400).json({ error: 'Game user name must be 3–16 alphanumeric/underscore characters.' });
      return;
    }
    if (country.length < 2 || country.length > 60) {
      res.status(400).json({ error: 'Country must be between 2 and 60 characters.' });
      return;
    }
    if (aboutMe.length < 10 || aboutMe.length > 600) {
      res.status(400).json({ error: 'About me must be between 10 and 600 characters.' });
      return;
    }

    db.prepare('UPDATE users SET nick_name = ?, game_username = ?, country = ?, about_me = ?, profile_pic = ? WHERE id = ?').run(
      nickName,
      gameUsername,
      country,
      aboutMe,
      profilePic,
      req.auth!.sub
    );

    res.json({ ok: true });
  });

  // Change Own Password (requires verifying current password)
  app.patch('/api/profile/password', requireUser, (req: AuthedRequest, res) => {
    const body = req.body as { currentPassword?: unknown; newPassword?: unknown };
    const currentPassword = typeof body.currentPassword === 'string' ? body.currentPassword : '';
    const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';

    if (!currentPassword) {
      res.status(400).json({ error: 'Please enter your current password.' });
      return;
    }
    if (newPassword.length < 8 || newPassword.length > 128) {
      res.status(400).json({ error: 'New password must be between 8 and 128 characters.' });
      return;
    }

    const userRow = db
      .prepare('SELECT id, password_hash FROM users WHERE id = ?')
      .get(req.auth!.sub) as { id: number; password_hash: string } | undefined;

    if (!userRow) {
      res.status(404).json({ error: 'Account not found.' });
      return;
    }

    if (!verifyPassword(currentPassword, userRow.password_hash)) {
      res.status(401).json({ error: 'Current password is incorrect.' });
      return;
    }

    if (currentPassword === newPassword) {
      res.status(400).json({ error: 'New password must be different from your current password.' });
      return;
    }

    const newHash = hashPassword(newPassword);
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(newHash, userRow.id);

    res.json({ ok: true, message: 'Your password has been updated successfully.' });
  });

  // Staff Console Auth & Operations
  app.get('/api/staff/status', (req, res) => {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
    const payload = token ? verifyToken(token) : null;

    if (!payload || payload.role !== 'staff' || !Number.isInteger(payload.sub) || payload.sub < 1) {
      res.json({ isAuthenticated: false, admin: null });
      return;
    }

    const adminRow = db
      .prepare('SELECT id, admin_id, username, email, is_super_admin, status, suspension_reason, created_by_admin_id, created_at FROM admins WHERE id = ?')
      .get(payload.sub) as
      | {
          id: number;
          admin_id: string;
          username: string;
          email: string;
          is_super_admin: number;
          status: string;
          suspension_reason: string;
          created_by_admin_id: string;
          created_at: string;
        }
      | undefined;

    if (!adminRow || !isAdminAuthorized(adminRow)) {
      res.json({ isAuthenticated: false, admin: null });
      return;
    }

    res.json({
      isAuthenticated: true,
      admin: formatAdminRow(adminRow),
    });
  });

  app.post('/api/staff/login', (req, res) => {
    const { adminId: rawAdminId, password: rawPassword } = req.body as {
      adminId?: string;
      password?: string;
    };
    const adminId = (rawAdminId || '').trim();
    const password = rawPassword || '';

    if (!adminId || !password) {
      res.status(400).json({ error: 'Admin ID and password are required.' });
      return;
    }

    const adminRow = db
      .prepare('SELECT id, admin_id, username, email, password_hash, is_super_admin, status, suspension_reason, created_by_admin_id, created_at FROM admins WHERE LOWER(admin_id) = LOWER(?)')
      .get(adminId) as
      | {
          id: number;
          admin_id: string;
          username: string;
          email: string;
          password_hash: string;
          is_super_admin: number;
          status: string;
          suspension_reason: string;
          created_by_admin_id: string;
          created_at: string;
        }
      | undefined;

    if (!adminRow || !verifyPassword(password, adminRow.password_hash)) {
      res.status(401).json({ error: 'Invalid Admin ID or password.' });
      return;
    }

    const isHeadAdmin = isHeadAdminRow(adminRow);
    const clientIp = extractClientIp(req);
    const now = new Date().toISOString();

    if (!isHeadAdmin) {
      const existingRequests = readAdminAuthRequests();
      const pendingReq = existingRequests.find(
        (r) => r.adminId.toLowerCase() === adminRow.admin_id.toLowerCase() && r.status === 'pending'
      );

      if (adminRow.status === 'suspended') {
        res.status(403).json({
          error:
            adminRow.suspension_reason ||
            'This Admin ID is suspended. Submit an authorization request to Head Admin (Rahin) to restore access.',
          status: 'suspended',
          needsAuthorization: true,
          hasPendingRequest: Boolean(pendingReq),
          adminId: adminRow.admin_id,
        });
        return;
      }

      if (!isAdminAuthorized(adminRow)) {
        res.status(403).json({
          error: pendingReq
            ? 'Your authorization request is waiting for Head Admin (Rahin) approval.'
            : 'Head Admin (Rahin) authorization is required before this Admin ID can access the Staff Console.',
          status: 'authorization_required',
          needsAuthorization: true,
          hasPendingRequest: Boolean(pendingReq),
          adminId: adminRow.admin_id,
        });
        return;
      }
    }

    const monthCutoffIso = new Date(Date.now() - ADMIN_IP_WINDOW_MS).toISOString();
    db.prepare('DELETE FROM admin_ips WHERE admin_pk = ? AND last_seen_at < ?').run(adminRow.id, monthCutoffIso);

    const knownIp = db
      .prepare('SELECT id FROM admin_ips WHERE admin_pk = ? AND ip_address = ?')
      .get(adminRow.id, clientIp);

    if (knownIp) {
      db.prepare('UPDATE admin_ips SET last_seen_at = ?, login_count = login_count + 1 WHERE admin_pk = ? AND ip_address = ?').run(
        now,
        adminRow.id,
        clientIp
      );
    } else {
      const ipCountRow = db
        .prepare('SELECT COUNT(*) as c FROM admin_ips WHERE admin_pk = ? AND last_seen_at >= ?')
        .get(adminRow.id, monthCutoffIso) as { c: number };

      if (ipCountRow.c >= MAX_ADMIN_IPS && !isHeadAdmin) {
        const reason = `Account automatically suspended: login attempted from a ${MAX_ADMIN_IPS + 1}th unique IP (${clientIp}) within ${ADMIN_IP_WINDOW_DAYS} days. Allowed limit is ${MAX_ADMIN_IPS} unique IPs per month. Request authorization from Rahin to restore access.`;
        db.prepare("UPDATE admins SET status = 'suspended', suspension_reason = ? WHERE id = ?").run(
          reason,
          adminRow.id
        );
        recordAdminLog({
          adminPk: adminRow.id,
          adminId: adminRow.admin_id,
          adminUsername: adminRow.username,
          adminEmail: adminRow.email,
          action: `Admin Auto-Suspended (${MAX_ADMIN_IPS}-IP Monthly Limit)`,
          target: adminRow.admin_id,
          details: reason,
          ipAddress: clientIp,
        });
        const pendingReq = readAdminAuthRequests().find(
          (r) => r.adminId.toLowerCase() === adminRow.admin_id.toLowerCase() && r.status === 'pending'
        );
        res.status(403).json({
          error: reason,
          status: 'suspended',
          needsAuthorization: true,
          hasPendingRequest: Boolean(pendingReq),
          adminId: adminRow.admin_id,
        });
        return;
      }

      db.prepare(
        'INSERT INTO admin_ips (admin_pk, ip_address, first_seen_at, last_seen_at, login_count) VALUES (?, ?, ?, ?, 1)'
      ).run(adminRow.id, clientIp, now, now);
    }

    const token = signToken({
      sub: adminRow.id,
      role: 'staff',
      email: adminRow.email,
      adminId: adminRow.admin_id,
      isSuperAdmin: isHeadAdmin,
    });

    recordAdminLog({
      adminPk: adminRow.id,
      adminId: adminRow.admin_id,
      adminUsername: adminRow.username,
      adminEmail: adminRow.email,
      action: 'Admin Login',
      target: adminRow.admin_id,
      details: 'Signed in to Staff Console',
      ipAddress: clientIp,
    });

    res.json({
      token,
      admin: formatAdminRow(adminRow),
    });
  });

  // Other admins submit an Authorization Request to Head Admin (Rahin)
  app.post('/api/staff/auth-requests', async (req, res) => {
    const body = req.body as { adminId?: string; password?: string; reason?: string };
    const adminId = (body.adminId || '').trim();
    const password = body.password || '';
    const reason = (body.reason || '').trim().slice(0, 300);

    if (!adminId || !password) {
      res.status(400).json({ error: 'Valid Admin ID and password are required to submit an authorization request.' });
      return;
    }

    const adminRow = db
      .prepare('SELECT id, admin_id, username, email, password_hash, is_super_admin, status FROM admins WHERE LOWER(admin_id) = LOWER(?)')
      .get(adminId) as
      | {
          id: number;
          admin_id: string;
          username: string;
          email: string;
          password_hash: string;
          is_super_admin: number;
          status: string;
        }
      | undefined;

    if (!adminRow || !verifyPassword(password, adminRow.password_hash)) {
      res.status(401).json({ error: 'Invalid Admin ID or password.' });
      return;
    }

    if (isHeadAdminRow(adminRow)) {
      res.status(400).json({ error: 'Head Admin (Rahin) does not require authorization.' });
      return;
    }

    const clientIp = extractClientIp(req);
    const now = new Date().toISOString();
    const list = readAdminAuthRequests();
    const existingPending = list.find(
      (r) => r.adminId.toLowerCase() === adminRow.admin_id.toLowerCase() && r.status === 'pending'
    );

    if (existingPending) {
      if (reason) existingPending.reason = reason;
      existingPending.ipAddress = clientIp;
      existingPending.requestedAt = now;
      writeAdminAuthRequests(list);
      res.locals.skipAutoSheetsFlush = true;
      await flushDirtyTablesNow();
      res.json({ ok: true, alreadyPending: true, request: existingPending });
      return;
    }

    const newReq: AdminAuthRequestRecord = {
      id: crypto.randomUUID(),
      adminPk: adminRow.id,
      adminId: adminRow.admin_id,
      username: adminRow.username,
      email: adminRow.email,
      ipAddress: clientIp,
      reason: reason || 'Requesting authorization to access Staff Console.',
      status: 'pending',
      requestedAt: now,
      reviewedAt: '',
      reviewedBy: '',
    };

    writeAdminAuthRequests([newReq, ...list]);
    recordAdminLog({
      adminPk: adminRow.id,
      adminId: adminRow.admin_id,
      adminUsername: adminRow.username,
      adminEmail: adminRow.email,
      action: 'Requested Staff Authorization',
      target: 'Rahin',
      details: newReq.reason,
      ipAddress: clientIp,
    });

    res.locals.skipAutoSheetsFlush = true;
    await flushDirtyTablesNow();
    res.status(201).json({ ok: true, request: newReq });
  });

  // Head Admin (Rahin) Only: View & Review Authorization Requests
  app.get('/api/staff/auth-requests', requireStaff, requireSuperAdmin, (_req, res) => {
    res.json({ requests: readAdminAuthRequests() });
  });

  app.patch('/api/staff/auth-requests/:id', requireStaff, requireSuperAdmin, async (req: AuthedRequest, res) => {
    const reqId = (req.params.id || '').trim();
    const { action, resetIps } = req.body as { action?: string; resetIps?: boolean };
    if (!reqId || !['approve', 'deny', 'revoke'].includes(action || '')) {
      res.status(400).json({ error: 'Valid authorization action (approve, deny, revoke) is required.' });
      return;
    }

    const list = readAdminAuthRequests();
    const targetReq = list.find((r) => r.id === reqId);
    if (!targetReq) {
      res.status(404).json({ error: 'Authorization request not found.' });
      return;
    }

    const now = new Date().toISOString();
    const nextStatus = action === 'approve' ? 'approved' : action === 'deny' ? 'denied' : 'revoked';
    const updatedList = list.map((item) => {
      if (item.adminId.toLowerCase() !== targetReq.adminId.toLowerCase()) return item;
      if (item.id === reqId || item.status === 'pending' || (nextStatus !== 'approved' && item.status === 'approved')) {
        return {
          ...item,
          status: item.id === reqId ? nextStatus : nextStatus === 'approved' ? 'approved' : nextStatus,
          reviewedAt: now,
          reviewedBy: req.admin!.adminId,
        } as AdminAuthRequestRecord;
      }
      return item;
    });

    // Ensure the reviewed item stays newest for isAdminAuthorized lookup
    const reviewedItem = updatedList.find((r) => r.id === reqId)!;
    const reordered = [reviewedItem, ...updatedList.filter((r) => r.id !== reqId)];
    writeAdminAuthRequests(reordered);

    if (action === 'approve') {
      db.prepare("UPDATE admins SET status = 'active', suspension_reason = '' WHERE LOWER(admin_id) = LOWER(?)").run(
        targetReq.adminId
      );
      if (resetIps) {
        const adm = db
          .prepare('SELECT id FROM admins WHERE LOWER(admin_id) = LOWER(?)')
          .get(targetReq.adminId) as { id: number } | undefined;
        if (adm) {
          db.prepare('DELETE FROM admin_ips WHERE admin_pk = ?').run(adm.id);
        }
      }
    }

    recordAdminLog({
      adminPk: req.admin!.id,
      adminId: req.admin!.adminId,
      adminUsername: req.admin!.username,
      adminEmail: req.admin!.email,
      action:
        action === 'approve'
          ? 'Approved Admin Authorization'
          : action === 'deny'
            ? 'Denied Admin Authorization'
            : 'Revoked Admin Authorization',
      target: targetReq.adminId,
      details:
        action === 'approve' && resetIps
          ? 'Authorized Staff Console access and reset saved IPs'
          : `Request #${reqId.slice(0, 8)} marked ${nextStatus}`,
      ipAddress: extractClientIp(req),
    });

    res.locals.skipAutoSheetsFlush = true;
    await flushDirtyTablesNow();
    res.json({ ok: true, requests: reordered });
  });

  // Head Admin (Rahin) Only: Activity Logs
  app.get('/api/staff/logs', requireStaff, requireSuperAdmin, (_req, res) => {
    const rows = db
      .prepare(`
        SELECT id, admin_id, admin_username, admin_email, action, target, details, ip_address, created_at
        FROM admin_logs
        ORDER BY id DESC
        LIMIT 300
      `)
      .all() as Array<{
      id: number;
      admin_id: string;
      admin_username: string;
      admin_email: string;
      action: string;
      target: string;
      details: string;
      ip_address: string;
      created_at: string;
    }>;

    res.json({
      logs: rows.map((r) => ({
        id: r.id,
        adminId: r.admin_id,
        adminUsername: r.admin_username,
        adminEmail: r.admin_email,
        action: r.action,
        target: r.target,
        details: r.details,
        ipAddress: r.ip_address,
        createdAt: r.created_at,
      })),
    });
  });

  // Hiring Admin & Admin IP Management
  app.get('/api/staff/admins', requireStaff, (req: AuthedRequest, res) => {
    const selfRow = db
      .prepare('SELECT id, admin_id, username, email, is_super_admin, status, suspension_reason, created_by_admin_id, created_at FROM admins WHERE id = ?')
      .get(req.admin!.id) as
      | {
          id: number;
          admin_id: string;
          username: string;
          email: string;
          is_super_admin: number;
          status: string;
          suspension_reason: string;
          created_by_admin_id: string;
          created_at: string;
        }
      | undefined;

    if (!selfRow) {
      res.status(404).json({ error: 'Admin profile not found.' });
      return;
    }

    const currentAdmin = formatAdminRow(selfRow);
    if (!req.admin!.isSuperAdmin) {
      res.json({ currentAdmin, admins: [] });
      return;
    }

    const allRows = db
      .prepare('SELECT id, admin_id, username, email, is_super_admin, status, suspension_reason, created_by_admin_id, created_at FROM admins ORDER BY is_super_admin DESC, id ASC')
      .all() as Array<{
      id: number;
      admin_id: string;
      username: string;
      email: string;
      is_super_admin: number;
      status: string;
      suspension_reason: string;
      created_by_admin_id: string;
      created_at: string;
    }>;

    res.json({
      currentAdmin,
      admins: allRows.map(formatAdminRow),
    });
  });

  app.post('/api/staff/admins', requireStaff, requireSuperAdmin, (req: AuthedRequest, res) => {
    const body = req.body as {
      adminId?: string;
      username?: string;
      email?: string;
      password?: string;
    };

    const adminId = (body.adminId || '').trim();
    const username = (body.username || '').trim();
    const email = (body.email || '').trim().toLowerCase();
    const password = body.password || '';

    if (!/^[a-zA-Z0-9_-]{2,32}$/.test(adminId)) {
      res.status(400).json({ error: 'Admin ID must be 2–32 letters, numbers, underscores, or hyphens.' });
      return;
    }
    if (username.length < 2 || username.length > 40) {
      res.status(400).json({ error: 'Admin username must be between 2 and 40 characters.' });
      return;
    }
    if (!EMAIL_REGEX.test(email)) {
      res.status(400).json({ error: 'Please enter a valid admin email address.' });
      return;
    }
    if (password.length < 6 || password.length > 128) {
      res.status(400).json({ error: 'Admin password must be between 6 and 128 characters.' });
      return;
    }

    const existingId = db.prepare('SELECT id FROM admins WHERE LOWER(admin_id) = LOWER(?)').get(adminId);
    if (existingId) {
      res.status(409).json({ error: 'An admin with that Admin ID already exists.' });
      return;
    }
    const existingEmail = db.prepare('SELECT id FROM admins WHERE LOWER(email) = LOWER(?)').get(email);
    if (existingEmail) {
      res.status(409).json({ error: 'An admin with that email address already exists.' });
      return;
    }

    const now = new Date().toISOString();
    const result = db
      .prepare(`
        INSERT INTO admins (admin_id, username, email, password_hash, is_super_admin, status, suspension_reason, created_by_admin_id, created_at)
        VALUES (?, ?, ?, ?, 0, 'active', '', ?, ?)
      `)
      .run(adminId, username, email, hashPassword(password), req.admin!.adminId, now);

    const created = db
      .prepare('SELECT id, admin_id, username, email, is_super_admin, status, suspension_reason, created_by_admin_id, created_at FROM admins WHERE id = ?')
      .get(Number(result.lastInsertRowid)) as {
      id: number;
      admin_id: string;
      username: string;
      email: string;
      is_super_admin: number;
      status: string;
      suspension_reason: string;
      created_by_admin_id: string;
      created_at: string;
    };

    recordAdminLog({
      adminPk: req.admin!.id,
      adminId: req.admin!.adminId,
      adminUsername: req.admin!.username,
      adminEmail: req.admin!.email,
      action: 'Hired New Admin',
      target: adminId,
      details: `Added admin ${username} (${email})`,
      ipAddress: extractClientIp(req),
    });

    res.status(201).json({ admin: formatAdminRow(created) });
  });

  app.patch('/api/staff/admins/:id', requireStaff, requireSuperAdmin, (req: AuthedRequest, res) => {
    const targetId = Number(req.params.id);
    if (!Number.isInteger(targetId) || targetId < 1) {
      res.status(400).json({ error: 'Invalid admin record ID.' });
      return;
    }

    const target = db
      .prepare('SELECT id, admin_id, is_super_admin FROM admins WHERE id = ?')
      .get(targetId) as { id: number; admin_id: string; is_super_admin: number } | undefined;

    if (!target) {
      res.status(404).json({ error: 'Admin account not found.' });
      return;
    }
    if (target.is_super_admin || target.admin_id.toLowerCase() === 'rahin') {
      res.status(400).json({ error: 'Head Admin (Rahin) cannot be suspended or modified here.' });
      return;
    }

    const { action, reason, resetIps } = req.body as {
      action?: string;
      reason?: string;
      resetIps?: boolean;
    };
    const cleanReason = (reason || '').trim().slice(0, 300);
    const clientIp = extractClientIp(req);

    if (action === 'suspend') {
      const msg = cleanReason || `Suspended by Head Admin (${req.admin!.adminId}).`;
      db.prepare("UPDATE admins SET status = 'suspended', suspension_reason = ? WHERE id = ?").run(msg, targetId);
      recordAdminLog({
        adminPk: req.admin!.id,
        adminId: req.admin!.adminId,
        adminUsername: req.admin!.username,
        adminEmail: req.admin!.email,
        action: 'Suspended Admin',
        target: target.admin_id,
        details: msg,
        ipAddress: clientIp,
      });
      res.json({ ok: true });
      return;
    }

    if (action === 'unsuspend') {
      db.prepare("UPDATE admins SET status = 'active', suspension_reason = '' WHERE id = ?").run(targetId);
      if (resetIps) {
        db.prepare('DELETE FROM admin_ips WHERE admin_pk = ?').run(targetId);
      }
      recordAdminLog({
        adminPk: req.admin!.id,
        adminId: req.admin!.adminId,
        adminUsername: req.admin!.username,
        adminEmail: req.admin!.email,
        action: 'Unsuspended Admin',
        target: target.admin_id,
        details: resetIps ? 'Unsuspended and reset saved IPs' : 'Unsuspended admin account',
        ipAddress: clientIp,
      });
      res.json({ ok: true });
      return;
    }

    if (action === 'reset_ips') {
      db.prepare('DELETE FROM admin_ips WHERE admin_pk = ?').run(targetId);
      recordAdminLog({
        adminPk: req.admin!.id,
        adminId: req.admin!.adminId,
        adminUsername: req.admin!.username,
        adminEmail: req.admin!.email,
        action: 'Reset Admin IPs',
        target: target.admin_id,
        details: 'Cleared authorized IP list for admin',
        ipAddress: clientIp,
      });
      res.json({ ok: true });
      return;
    }

    res.status(400).json({ error: 'Invalid admin moderation action.' });
  });

  app.get('/api/staff/users', requireStaff, (_req, res) => {
    const users = db
      .prepare('SELECT id, full_name, nick_name, game_username, website_tag, age, country, profile_pic, about_me, email, agreed_rules, status, suspension_reason, ban_type, ban_until, ban_reason, created_at FROM users ORDER BY id DESC')
      .all() as Array<Record<string, unknown>>;

    const monthCutoffIso = new Date(Date.now() - USER_IP_WINDOW_MS).toISOString();
    const ipStmt = db.prepare(
      'SELECT ip_address, first_seen_at, last_seen_at, login_count FROM user_ips WHERE user_id = ? AND last_seen_at >= ? ORDER BY last_seen_at DESC'
    );

    const enriched = users.map((u) => {
      const banExpired =
        u.status === 'banned' &&
        u.ban_type === 'temporary' &&
        typeof u.ban_until === 'string' &&
        u.ban_until &&
        new Date(u.ban_until).getTime() <= Date.now();

      if (banExpired) {
        db.prepare("UPDATE users SET status = 'approved', ban_type = '', ban_until = '', ban_reason = '' WHERE id = ?").run(
          Number(u.id)
        );
      }

      return {
        id: u.id,
        fullName: u.full_name,
        nickName: u.nick_name,
        gameUsername: u.game_username,
        websiteTag: u.website_tag,
        age: u.age,
        country: u.country,
        profilePic: u.profile_pic,
        aboutMe: u.about_me,
        email: u.email,
        agreedRules: Boolean(u.agreed_rules),
        status: banExpired ? 'approved' : u.status,
        suspensionReason: u.suspension_reason,
        banType: banExpired ? '' : u.ban_type || '',
        banUntil: banExpired ? '' : u.ban_until || '',
        banReason: banExpired ? '' : u.ban_reason || '',
        createdAt: u.created_at,
        ips: ipStmt.all(Number(u.id), monthCutoffIso),
      };
    });

    res.json({ users: enriched });
  });

  app.put('/api/staff/users/:id/info', requireStaff, (req: AuthedRequest, res) => {
    const userId = Number(req.params.id);
    if (!Number.isInteger(userId) || userId < 1) {
      res.status(400).json({ error: 'Invalid user ID.' });
      return;
    }

    const existing = db.prepare('SELECT id, profile_pic FROM users WHERE id = ?').get(userId) as
      | { id: number; profile_pic: string }
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }

    const body = req.body as Record<string, unknown>;
    const fullName = String(body.fullName || '').trim();
    const nickName = String(body.nickName || '').trim();
    const gameUsername = String(body.gameUsername || '').trim();
    const websiteTagRaw = String(body.websiteTag || '').trim();
    const age = Number(body.age);
    const country = String(body.country || '').trim();
    const email = String(body.email || '').trim().toLowerCase();
    const aboutMe = String(body.aboutMe || '').trim();
    const profilePic =
      typeof body.profilePic === 'string' && body.profilePic.trim()
        ? validateAvatar(body.profilePic)
        : existing.profile_pic;

    if (fullName.length < 2 || fullName.length > 80) {
      res.status(400).json({ error: 'Full name must be between 2 and 80 characters.' });
      return;
    }
    if (nickName.length < 2 || nickName.length > 40) {
      res.status(400).json({ error: 'Nick name must be between 2 and 40 characters.' });
      return;
    }
    if (!/^[a-zA-Z0-9_]{3,16}$/.test(gameUsername)) {
      res.status(400).json({ error: 'Game username must be 3–16 alphanumeric/underscore characters.' });
      return;
    }
    const cleanTag = websiteTagRaw.startsWith('@') ? websiteTagRaw : `@${websiteTagRaw}`;
    if (!/^@[a-zA-Z0-9_]{3,24}$/.test(cleanTag)) {
      res.status(400).json({ error: 'Website tag must be 3–24 alphanumeric/underscore characters.' });
      return;
    }
    if (!Number.isInteger(age) || age < 10 || age > 120) {
      res.status(400).json({ error: 'Age must be between 10 and 120.' });
      return;
    }
    if (country.length < 2 || country.length > 60) {
      res.status(400).json({ error: 'Country must be between 2 and 60 characters.' });
      return;
    }
    if (!EMAIL_REGEX.test(email)) {
      res.status(400).json({ error: 'Please provide a valid email address.' });
      return;
    }
    if (aboutMe.length < 10 || aboutMe.length > 600) {
      res.status(400).json({ error: 'About me must be between 10 and 600 characters.' });
      return;
    }

    const emailTaken = db.prepare('SELECT id FROM users WHERE email = ? AND id != ?').get(email, userId);
    if (emailTaken) {
      res.status(409).json({ error: 'Another user already uses that email address.' });
      return;
    }
    const tagTaken = db
      .prepare('SELECT id FROM users WHERE LOWER(website_tag) = LOWER(?) AND id != ?')
      .get(cleanTag, userId);
    if (tagTaken) {
      res.status(409).json({ error: 'Another user already claims that website tag.' });
      return;
    }

    db.prepare(`
      UPDATE users
      SET full_name = ?, nick_name = ?, game_username = ?, website_tag = ?,
          age = ?, country = ?, email = ?, about_me = ?, profile_pic = ?
      WHERE id = ?
    `).run(fullName, nickName, gameUsername, cleanTag, age, country, email, aboutMe, profilePic, userId);

    recordAdminLog({
      adminPk: req.admin!.id,
      adminId: req.admin!.adminId,
      adminUsername: req.admin!.username,
      adminEmail: req.admin!.email,
      action: 'Edited User Info',
      target: `${nickName} (${gameUsername})`,
      details: `Updated user #${userId} profile (${email}, ${cleanTag})`,
      ipAddress: extractClientIp(req),
    });

    res.json({ ok: true });
  });

  app.patch('/api/staff/users/:id', requireStaff, (req: AuthedRequest, res) => {
    const userId = Number(req.params.id);
    if (!Number.isInteger(userId) || userId < 1) {
      res.status(400).json({ error: 'Invalid user ID.' });
      return;
    }

    const targetUser = db
      .prepare('SELECT id, nick_name, game_username, email FROM users WHERE id = ?')
      .get(userId) as { id: number; nick_name: string; game_username: string; email: string } | undefined;
    if (!targetUser) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    const targetLabel = `${targetUser.nick_name} (${targetUser.game_username})`;
    const clientIp = extractClientIp(req);

    const { status, action, resetIps, reason, banDays } = req.body as {
      status?: string;
      action?: string;
      resetIps?: boolean;
      reason?: string;
      banDays?: number;
    };

    const cleanReason = (reason || '').trim().slice(0, 300);

    if (action === 'ban_temp') {
      const days = Number(banDays);
      if (!Number.isInteger(days) || days < 1 || days > 3650) {
        res.status(400).json({ error: 'Ban duration must be between 1 and 3650 days.' });
        return;
      }
      const banUntil = new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();
      const banReason = cleanReason || `Temporarily banned for ${days} ${days === 1 ? 'day' : 'days'} by staff.`;
      db.prepare(
        "UPDATE users SET status = 'banned', suspension_reason = '', ban_type = 'temporary', ban_until = ?, ban_reason = ? WHERE id = ?"
      ).run(banUntil, banReason, userId);
      recordAdminLog({
        adminPk: req.admin!.id,
        adminId: req.admin!.adminId,
        adminUsername: req.admin!.username,
        adminEmail: req.admin!.email,
        action: `Banned User (${days}d)`,
        target: targetLabel,
        details: banReason,
        ipAddress: clientIp,
      });
      res.json({ ok: true });
      return;
    }

    if (action === 'ban_perm') {
      const banReason = cleanReason || 'Permanently banned by server staff.';
      db.prepare(
        "UPDATE users SET status = 'banned', suspension_reason = '', ban_type = 'permanent', ban_until = '', ban_reason = ? WHERE id = ?"
      ).run(banReason, userId);
      recordAdminLog({
        adminPk: req.admin!.id,
        adminId: req.admin!.adminId,
        adminUsername: req.admin!.username,
        adminEmail: req.admin!.email,
        action: 'Permanently Banned User',
        target: targetLabel,
        details: banReason,
        ipAddress: clientIp,
      });
      res.json({ ok: true });
      return;
    }

    if (action === 'unban') {
      db.prepare(
        "UPDATE users SET status = 'approved', ban_type = '', ban_until = '', ban_reason = '' WHERE id = ?"
      ).run(userId);
      if (resetIps) {
        db.prepare('DELETE FROM user_ips WHERE user_id = ?').run(userId);
      }
      recordAdminLog({
        adminPk: req.admin!.id,
        adminId: req.admin!.adminId,
        adminUsername: req.admin!.username,
        adminEmail: req.admin!.email,
        action: 'Unbanned User',
        target: targetLabel,
        details: resetIps ? 'Unbanned and cleared saved IPs' : 'Unbanned user',
        ipAddress: clientIp,
      });
      res.json({ ok: true });
      return;
    }

    const resolvedStatus =
      action === 'approve' || action === 'unsuspend'
        ? 'approved'
        : action === 'suspend'
          ? 'suspended'
          : action === 'reject'
            ? 'rejected'
            : status;

    const allowed = new Set(['pending_review', 'approved', 'suspended', 'rejected']);
    if (!resolvedStatus || !allowed.has(resolvedStatus)) {
      res.status(400).json({ error: 'Invalid moderation action or status.' });
      return;
    }

    const suspensionReason =
      resolvedStatus === 'suspended' ? cleanReason || 'Suspended by server staff.' : '';
    db.prepare(
      "UPDATE users SET status = ?, suspension_reason = ?, ban_type = '', ban_until = '', ban_reason = '' WHERE id = ?"
    ).run(resolvedStatus, suspensionReason, userId);

    if (resetIps) {
      db.prepare('DELETE FROM user_ips WHERE user_id = ?').run(userId);
    }

    const logActionLabel =
      action === 'approve'
        ? 'Approved User'
        : action === 'unsuspend'
          ? 'Unsuspended User'
          : action === 'suspend' || resolvedStatus === 'suspended'
            ? 'Suspended User'
            : action === 'reject' || resolvedStatus === 'rejected'
              ? 'Declined Application'
              : `Set User Status (${resolvedStatus})`;

    recordAdminLog({
      adminPk: req.admin!.id,
      adminId: req.admin!.adminId,
      adminUsername: req.admin!.username,
      adminEmail: req.admin!.email,
      action: logActionLabel,
      target: targetLabel,
      details:
        suspensionReason ||
        (resetIps ? `Status set to ${resolvedStatus}; saved IPs reset` : `Status set to ${resolvedStatus}`),
      ipAddress: clientIp,
    });

    res.json({ ok: true });
  });

  app.post('/api/staff/email-log', requireStaff, (req: AuthedRequest, res) => {
    const body = req.body as { recipientEmail?: string; recipientName?: string; subject?: string };
    const recipientEmail = (body.recipientEmail || '').trim().slice(0, 160);
    const recipientName = (body.recipientName || '').trim().slice(0, 80);
    const subject = (body.subject || '').trim().slice(0, 160);

    if (!EMAIL_REGEX.test(recipientEmail) || !subject) {
      res.status(400).json({ error: 'Valid recipient email and subject are required.' });
      return;
    }

    recordAdminLog({
      adminPk: req.admin!.id,
      adminId: req.admin!.adminId,
      adminUsername: req.admin!.username,
      adminEmail: req.admin!.email,
      action: 'Sent Email (EmailJS)',
      target: recipientName ? `${recipientName} (${recipientEmail})` : recipientEmail,
      details: `Subject: ${subject}`,
      ipAddress: extractClientIp(req),
    });

    res.json({ ok: true });
  });

  function resolveAnnouncementImage(imageUrl: unknown): { ok: true; url: string } | { ok: false; error: string } {
    const allowedImages = new Set([
      '/src/assets/images/announcement_season_update_1797182287769.jpg',
      '/src/assets/images/announcement_guild_tournament_1797182288095.jpg',
      '/src/assets/images/hero_minecraft_realm_1797182288828.jpg',
    ]);
    const rawImage = typeof imageUrl === 'string' ? imageUrl.trim() : '';
    if (!rawImage) {
      return { ok: true, url: '/src/assets/images/hero_minecraft_realm_1797182288828.jpg' };
    }
    if (allowedImages.has(rawImage)) {
      return { ok: true, url: rawImage };
    }
    if (rawImage.startsWith('data:')) {
      const validated = validateForumImage(rawImage);
      if (!validated) {
        return { ok: false, error: 'Uploaded photo must be a valid PNG, JPEG, or WebP image under 2 MB.' };
      }
      return { ok: true, url: validated };
    }
    return { ok: true, url: '/src/assets/images/announcement_season_update_1797182287769.jpg' };
  }

  app.post('/api/staff/announcements', requireStaff, (req: AuthedRequest, res) => {
    const { title, category, summary, content, imageUrl } = req.body as {
      title?: string;
      category?: string;
      summary?: string;
      content?: string;
      imageUrl?: string;
    };

    const cleanTitle = (title || '').trim();
    const cleanSummary = (summary || '').trim();
    const cleanContent = (content || '').trim();
    const cleanCategory = (category || 'Patch Notes').trim();
    const allowedCategories = new Set(['Patch Notes', 'Events', 'Maintenance', 'Maintenance Break']);

    if (cleanTitle.length < 4 || cleanSummary.length < 8 || cleanContent.length < 15) {
      res.status(400).json({ error: 'Please provide a complete title, summary, and announcement body.' });
      return;
    }
    if (!allowedCategories.has(cleanCategory)) {
      res.status(400).json({ error: 'Invalid announcement category.' });
      return;
    }

    const imgCheck = resolveAnnouncementImage(imageUrl);
    if (!imgCheck.ok) {
      res.status(400).json({ error: imgCheck.error });
      return;
    }

    const authorName = req.admin?.username || req.admin?.adminId || 'Server Staff';
    const authorTag = req.admin?.adminId || '@staff';
    const authorEmail = req.admin?.email || '';

    const now = new Date().toISOString();
    const result = db
      .prepare(`
        INSERT INTO announcements (title, category, summary, content, image_url, author_name, author_tag, author_email, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .run(cleanTitle, cleanCategory, cleanSummary, cleanContent, imgCheck.url, authorName, authorTag, authorEmail, now);

    recordAdminLog({
      adminPk: req.admin!.id,
      adminId: req.admin!.adminId,
      adminUsername: req.admin!.username,
      adminEmail: req.admin!.email,
      action: 'Published Announcement',
      target: cleanTitle,
      details: `Category: ${cleanCategory}`,
      ipAddress: extractClientIp(req),
    });

    res.status(201).json({ id: result.lastInsertRowid });
  });

  app.delete('/api/staff/announcements/:id', requireStaff, (req: AuthedRequest, res) => {
    const annId = Number(req.params.id);
    if (!Number.isInteger(annId) || annId < 1) {
      res.status(400).json({ error: 'Invalid announcement ID.' });
      return;
    }
    const existingAnn = db.prepare('SELECT title FROM announcements WHERE id = ?').get(annId) as
      | { title: string }
      | undefined;
    db.prepare('DELETE FROM announcements WHERE id = ?').run(annId);
    recordAdminLog({
      adminPk: req.admin!.id,
      adminId: req.admin!.adminId,
      adminUsername: req.admin!.username,
      adminEmail: req.admin!.email,
      action: 'Deleted Announcement',
      target: existingAnn?.title || `Announcement #${annId}`,
      details: `Removed announcement #${annId}`,
      ipAddress: extractClientIp(req),
    });
    res.json({ ok: true });
  });

  function readServerSettingsResponse() {
    return {
      serverName: getSetting('server_name', 'Ironvale Craft'),
      displayIp: getSetting('display_ip', 'cheerleader-td.tun.ply.gg'),
      mcHost: getSetting('mc_host', ''),
      mcPort: getSetting('mc_port', '19132'),
      version: getSetting('version', 'Java & Bedrock 1.21.4'),
      motd: getSetting('motd', ''),
      maxPlayers: getSetting('max_players', '250'),
    };
  }

  app.get('/api/staff/server-settings', requireStaff, (_req, res) => {
    res.json(readServerSettingsResponse());
  });

  app.put('/api/staff/server-settings', requireStaff, async (req: AuthedRequest, res) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const serverName = (String(body.serverName ?? '') || 'Ironvale Craft').trim().slice(0, 60) || 'Ironvale Craft';
    const displayIp = (String(body.displayIp ?? '') || 'cheerleader-td.tun.ply.gg').trim().slice(0, 120) || 'cheerleader-td.tun.ply.gg';
    let rawMcHost = String(body.mcHost ?? '')
      .trim()
      .replace(/^(?:https?|minecraft):\/\//i, '')
      .replace(/\/.*$/, '')
      .trim();
    let parsedPortFromHost = '';
    const hostPortMatch = /^([a-zA-Z0-9.-]{1,253}):(\d{1,5})$/.exec(rawMcHost);
    if (hostPortMatch) {
      rawMcHost = hostPortMatch[1];
      parsedPortFromHost = hostPortMatch[2];
    }
    const mcHost = rawMcHost.slice(0, 253);
    const requestedPort = String(body.mcPort ?? '').trim();
    const effectivePortNum =
      parsedPortFromHost && (!requestedPort || requestedPort === '19132' || requestedPort === '25565')
        ? Number(parsedPortFromHost)
        : Number(requestedPort);
    const mcPort = String(Math.min(65535, Math.max(1, effectivePortNum || 19132)));
    const version = (String(body.version ?? '') || 'Java & Bedrock 1.21.4').trim().slice(0, 60) || 'Java & Bedrock 1.21.4';
    const motd = String(body.motd ?? '').trim().slice(0, 180);
    const maxPlayers = String(Math.min(10000, Math.max(1, Number(body.maxPlayers) || 250)));

    if (mcHost && !isAllowedPublicHost(mcHost)) {
      res.status(400).json({ error: 'Minecraft Server Host must be a valid public hostname or IP address.' });
      return;
    }

    setSetting('server_name', serverName);
    setSetting('display_ip', displayIp);
    setSetting('mc_host', mcHost);
    setSetting('mc_port', mcPort);
    setSetting('version', version);
    setSetting('motd', motd);
    setSetting('max_players', maxPlayers);
    pingCache = null;

    recordAdminLog({
      adminPk: req.admin!.id,
      adminId: req.admin!.adminId,
      adminUsername: req.admin!.username,
      adminEmail: req.admin!.email,
      action: 'Updated Server Settings',
      target: serverName,
      details: `Display IP: ${displayIp}, Ping Host: ${mcHost || '(baseline)'}, Port: ${mcPort}, Max: ${maxPlayers}`,
      ipAddress: extractClientIp(req),
    });

    res.locals.skipAutoSheetsFlush = true;
    await flushDirtyTablesNow();
    const sheetsSummary = getSheetsConfigSummary();
    const sheetsSynced = !sheetsSummary.configured || sheetsSummary.lastSyncStatus !== 'error';

    res.json({
      ok: true,
      settings: readServerSettingsResponse(),
      sheetsSynced,
      sheetsError: sheetsSummary.lastSyncStatus === 'error' ? sheetsSummary.lastSyncError : '',
    });
  });

  // Google Sheets Primary Server Management (Head Admin Rahin Only)
  app.get('/api/staff/sheets/status', requireStaff, requireSuperAdmin, (_req, res) => {
    res.json({
      status: getSheetsConfigSummary(),
      scriptCode: getAppsScriptCode(),
    });
  });

  app.post('/api/staff/sheets/test', requireStaff, requireSuperAdmin, async (req, res) => {
    const body = req.body as { scriptUrl?: string; apiSecret?: string };
    try {
      const result = await testSheetsConnection(body.scriptUrl, body.apiSecret);
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to reach Google Apps Script URL.' });
    }
  });

  app.put('/api/staff/sheets/config', requireStaff, requireSuperAdmin, async (req: AuthedRequest, res) => {
    const body = req.body as { scriptUrl?: string; apiSecret?: string };
    try {
      const ping = await saveSheetsConfiguration(body.scriptUrl || '', body.apiSecret);
      recordAdminLog({
        adminPk: req.admin!.id,
        adminId: req.admin!.adminId,
        adminUsername: req.admin!.username,
        adminEmail: req.admin!.email,
        action: 'Connected Google Sheets Server',
        target: ping.spreadsheetName || 'Google Sheets',
        details: 'Configured and synced Google Apps Script Web App backend',
        ipAddress: extractClientIp(req),
      });
      res.json({ ok: true, status: getSheetsConfigSummary(), ping });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to save Google Sheets connection.' });
    }
  });

  app.delete('/api/staff/sheets/config', requireStaff, requireSuperAdmin, (req: AuthedRequest, res) => {
    disconnectSheetsConfiguration();
    recordAdminLog({
      adminPk: req.admin!.id,
      adminId: req.admin!.adminId,
      adminUsername: req.admin!.username,
      adminEmail: req.admin!.email,
      action: 'Disconnected Google Sheets Server',
      target: 'Google Sheets',
      details: 'Removed saved Google Apps Script Web App connection',
      ipAddress: extractClientIp(req),
    });
    res.json({ ok: true, status: getSheetsConfigSummary() });
  });

  app.post('/api/staff/sheets/push', requireStaff, requireSuperAdmin, async (req: AuthedRequest, res) => {
    try {
      const result = await pushAllToSheets();
      recordAdminLog({
        adminPk: req.admin!.id,
        adminId: req.admin!.adminId,
        adminUsername: req.admin!.username,
        adminEmail: req.admin!.email,
        action: 'Pushed Data to Google Sheets',
        target: result.spreadsheetName || 'Google Sheets',
        details: `Synced all 11 tables at ${result.syncedAt}`,
        ipAddress: extractClientIp(req),
      });
      res.json({ ok: true, result, status: getSheetsConfigSummary() });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to push data to Google Sheets.' });
    }
  });

  app.post('/api/staff/sheets/pull', requireStaff, requireSuperAdmin, async (req: AuthedRequest, res) => {
    try {
      const result = await pullAllFromSheets();
      pingCache = null;
      recordAdminLog({
        adminPk: req.admin!.id,
        adminId: req.admin!.adminId,
        adminUsername: req.admin!.username,
        adminEmail: req.admin!.email,
        action: 'Pulled Data from Google Sheets',
        target: result.spreadsheetName || 'Google Sheets',
        details: `Restored all 11 tables from Google Sheets at ${result.syncedAt}`,
        ipAddress: extractClientIp(req),
      });
      res.json({ ok: true, result, status: getSheetsConfigSummary() });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to pull data from Google Sheets.' });
    }
  });

  return app;
}

async function startStandaloneServer() {
  const app = await getApiApp();
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const port = Number(process.env.PORT || 3000);
  app.listen(port, '0.0.0.0', () => {
    console.log(`Ironvale Craft server listening on http://localhost:${port}`);
  });
}

if (!IS_SERVERLESS && process.env.IRONVALE_NO_LISTEN !== 'true') {
  void startStandaloneServer();
}
