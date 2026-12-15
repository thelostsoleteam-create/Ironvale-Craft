import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Database as SqlJsDatabase, SqlValue } from 'sql.js';
import initSqlJs from 'sql.js/dist/sql-wasm-inline.js';
import { hashPassword, registerSessionSecretProvider } from './auth.ts';

const IS_SERVERLESS = Boolean(
  process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME || process.env.NETLIFY
);

function resolveWritableDataDir(): string {
  if (!IS_SERVERLESS) {
    const localDir = path.resolve(process.cwd(), 'data');
    try {
      if (!fs.existsSync(localDir)) {
        fs.mkdirSync(localDir, { recursive: true });
      }
      fs.accessSync(localDir, fs.constants.W_OK);
      return localDir;
    } catch {
      // Fall back to OS temp dir on read-only hosts
    }
  }
  const tmpDir = path.join(os.tmpdir(), 'ironvale-data');
  if (!fs.existsSync(tmpDir)) {
    fs.mkdirSync(tmpDir, { recursive: true });
  }
  return tmpDir;
}

const DATA_DIR = resolveWritableDataDir();
const DB_PATH = path.join(DATA_DIR, 'ironvale.db');

let sqlDbInstance: SqlJsDatabase | null = null;
let initDbPromise: Promise<void> | null = null;
let inTransaction = false;

function persistToDiskIfLocal(): void {
  if (IS_SERVERLESS || inTransaction || !sqlDbInstance) return;
  try {
    const exported = sqlDbInstance.export();
    fs.writeFileSync(DB_PATH, Buffer.from(exported));
  } catch (err) {
    console.warn('[DB] Disk save warning:', err instanceof Error ? err.message : err);
  }
}

function getSqlDb(): SqlJsDatabase {
  if (!sqlDbInstance) {
    throw new Error('Database has not been initialized yet. Call await initDatabase() first.');
  }
  return sqlDbInstance;
}

function normalizeBindParams(args: unknown[]): SqlValue[] {
  return args.map((v) => {
    if (v === undefined || v === null) return null;
    if (typeof v === 'boolean') return v ? 1 : 0;
    if (typeof v === 'number' || typeof v === 'string' || v instanceof Uint8Array) return v;
    return String(v);
  });
}

export interface RunResult {
  lastInsertRowid: number;
  changes: number;
}

export interface PreparedStatement {
  get(...args: unknown[]): unknown;
  all(...args: unknown[]): unknown[];
  run(...args: unknown[]): RunResult;
}

export const rawDb = {
  exec(sql: string): void {
    const d = getSqlDb();
    const trimmed = sql.trim();
    if (/^BEGIN\b/i.test(trimmed)) {
      inTransaction = true;
    }
    d.exec(sql);
    if (/^(COMMIT|ROLLBACK)\b/i.test(trimmed)) {
      inTransaction = false;
      persistToDiskIfLocal();
    } else if (!inTransaction && /\b(CREATE|ALTER|DROP|INSERT|UPDATE|DELETE)\b/i.test(trimmed)) {
      persistToDiskIfLocal();
    }
  },
  prepare(sql: string): PreparedStatement {
    return {
      get(...args: unknown[]) {
        const d = getSqlDb();
        const stmt = d.prepare(sql);
        try {
          if (args.length > 0) {
            stmt.bind(normalizeBindParams(args));
          }
          return stmt.step() ? stmt.getAsObject() : undefined;
        } finally {
          stmt.free();
        }
      },
      all(...args: unknown[]) {
        const d = getSqlDb();
        const stmt = d.prepare(sql);
        try {
          if (args.length > 0) {
            stmt.bind(normalizeBindParams(args));
          }
          const rows: Array<Record<string, unknown>> = [];
          while (stmt.step()) {
            rows.push(stmt.getAsObject() as Record<string, unknown>);
          }
          return rows;
        } finally {
          stmt.free();
        }
      },
      run(...args: unknown[]): RunResult {
        const d = getSqlDb();
        const stmt = d.prepare(sql);
        try {
          if (args.length > 0) {
            stmt.bind(normalizeBindParams(args));
          }
          stmt.step();
        } finally {
          stmt.free();
        }
        const changes = d.getRowsModified();
        let lastInsertRowid = 0;
        const idRes = d.exec('SELECT last_insert_rowid() AS id');
        if (idRes.length > 0 && idRes[0].values.length > 0) {
          lastInsertRowid = Number(idRes[0].values[0][0] ?? 0);
        }
        persistToDiskIfLocal();
        return { lastInsertRowid, changes };
      },
    };
  },
};

const TRACKED_TABLES = new Set([
  'users',
  'user_ips',
  'password_resets',
  'announcements',
  'forum_posts',
  'forum_replies',
  'forum_likes',
  'server_settings',
  'admins',
  'admin_ips',
  'admin_logs',
]);

let mutationListener: ((table: string) => void) | null = null;
let suppressMutations = false;

export function registerMutationListener(fn: (table: string) => void): void {
  mutationListener = fn;
}

export function setSuppressMutations(val: boolean): void {
  suppressMutations = val;
}

function detectMutatedTable(sql: string): string | null {
  const match = /^\s*(?:INSERT\s+(?:OR\s+\w+\s+)?INTO|UPDATE|DELETE\s+FROM)\s+([a-z_]+)/i.exec(sql);
  if (!match) return null;
  const table = match[1].toLowerCase();
  return TRACKED_TABLES.has(table) ? table : null;
}

export const db = {
  exec(sql: string) {
    return rawDb.exec(sql);
  },
  prepare(sql: string): PreparedStatement {
    const baseStmt = rawDb.prepare(sql);
    const mutatedTable = detectMutatedTable(sql);
    if (!mutatedTable) return baseStmt;

    return {
      get: (...args: unknown[]) => baseStmt.get(...args),
      all: (...args: unknown[]) => baseStmt.all(...args),
      run: (...args: unknown[]) => {
        const result = baseStmt.run(...args);
        if (!suppressMutations && mutationListener) {
          mutationListener(mutatedTable);
        }
        return result;
      },
    };
  },
};

function ensureColumn(table: string, column: string, definition: string): void {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
  if (!cols.some((c) => c.name === column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition};`);
  }
}

export function getSetting(key: string, fallback = ''): string {
  const row = db.prepare('SELECT value FROM server_settings WHERE key = ?').get(key) as { value: string } | undefined;
  return row ? String(row.value) : fallback;
}

export function setSetting(key: string, value: string): void {
  db.prepare(
    'INSERT INTO server_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
  ).run(key, value);
}

export function ensureHeadAdminExists(): void {
  const headAdminExists = db
    .prepare("SELECT id FROM admins WHERE LOWER(admin_id) = 'rahin'")
    .get() as { id: number } | undefined;
  if (!headAdminExists) {
    db.prepare(`
      INSERT INTO admins (admin_id, username, email, password_hash, is_super_admin, status, suspension_reason, created_by_admin_id, created_at)
      VALUES (?, ?, ?, ?, 1, 'active', '', 'SYSTEM', ?)
    `).run('Rahin', 'Rk', 'rahinemp@gmail.com', hashPassword('rahin5566'), new Date().toISOString());
  }
}

export function getOrCreateSessionSecret(): string {
  const envSecret = process.env.SESSION_SECRET?.trim();
  if (envSecret) return envSecret;
  if (!sqlDbInstance) return '';
  let secret = getSetting('session_secret', '').trim();
  if (!secret) {
    secret = crypto.randomBytes(32).toString('hex');
    setSetting('session_secret', secret);
  }
  return secret;
}

registerSessionSecretProvider(getOrCreateSessionSecret);

function initSchemaAndSeed(): void {
  db.exec(`
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      full_name TEXT NOT NULL,
      nick_name TEXT NOT NULL,
      game_username TEXT NOT NULL,
      website_tag TEXT NOT NULL,
      age INTEGER NOT NULL,
      country TEXT NOT NULL,
      profile_pic TEXT NOT NULL,
      about_me TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      agreed_rules INTEGER NOT NULL DEFAULT 1,
      status TEXT NOT NULL DEFAULT 'pending_review',
      suspension_reason TEXT DEFAULT '',
      ban_type TEXT NOT NULL DEFAULT '',
      ban_until TEXT NOT NULL DEFAULT '',
      ban_reason TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS user_ips (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      ip_address TEXT NOT NULL,
      first_seen_at TEXT NOT NULL,
      last_seen_at TEXT NOT NULL,
      login_count INTEGER NOT NULL DEFAULT 1,
      UNIQUE(user_id, ip_address),
      FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS password_resets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      email TEXT NOT NULL,
      otp_hash TEXT NOT NULL,
      expires_at INTEGER NOT NULL,
      attempts INTEGER NOT NULL DEFAULT 0,
      used INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS announcements (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      category TEXT NOT NULL,
      summary TEXT NOT NULL,
      content TEXT NOT NULL,
      image_url TEXT NOT NULL,
      author_name TEXT NOT NULL,
      author_tag TEXT NOT NULL,
      author_email TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS forum_posts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER,
      author_name TEXT NOT NULL,
      author_tag TEXT NOT NULL,
      author_avatar TEXT NOT NULL,
      category TEXT NOT NULL,
      title TEXT NOT NULL,
      content TEXT NOT NULL,
      image_url TEXT NOT NULL DEFAULT '',
      likes_count INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS forum_replies (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      post_id INTEGER NOT NULL,
      user_id INTEGER,
      author_name TEXT NOT NULL,
      author_tag TEXT NOT NULL,
      author_avatar TEXT NOT NULL,
      content TEXT NOT NULL,
      image_url TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      FOREIGN KEY(post_id) REFERENCES forum_posts(id) ON DELETE CASCADE,
      FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS forum_likes (
      post_id INTEGER NOT NULL,
      user_id INTEGER NOT NULL,
      PRIMARY KEY(post_id, user_id),
      FOREIGN KEY(post_id) REFERENCES forum_posts(id) ON DELETE CASCADE,
      FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS server_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS admins (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      admin_id TEXT NOT NULL UNIQUE,
      username TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      is_super_admin INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'active',
      suspension_reason TEXT NOT NULL DEFAULT '',
      created_by_admin_id TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS admin_ips (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      admin_pk INTEGER NOT NULL,
      ip_address TEXT NOT NULL,
      first_seen_at TEXT NOT NULL,
      last_seen_at TEXT NOT NULL,
      login_count INTEGER NOT NULL DEFAULT 1,
      UNIQUE(admin_pk, ip_address),
      FOREIGN KEY(admin_pk) REFERENCES admins(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS admin_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      admin_pk INTEGER,
      admin_id TEXT NOT NULL,
      admin_username TEXT NOT NULL,
      admin_email TEXT NOT NULL DEFAULT '',
      action TEXT NOT NULL,
      target TEXT NOT NULL DEFAULT '',
      details TEXT NOT NULL DEFAULT '',
      ip_address TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );
  `);

  ensureColumn('forum_posts', 'image_url', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('forum_replies', 'image_url', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('users', 'ban_type', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('users', 'ban_until', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('users', 'ban_reason', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('announcements', 'author_email', "TEXT NOT NULL DEFAULT ''");

  const defaultSettings: Record<string, string> = {
    server_name: 'Ironvale Craft',
    display_ip: 'cheerleader-td.tun.ply.gg',
    mc_host: process.env.MC_SERVER_HOST || '',
    mc_port: process.env.MC_SERVER_PORT || '19132',
    version: 'Java & Bedrock 1.21.4',
    motd: 'Season IV: Deepstone Sanctuaries — Survival, Towns & Guild Trials',
    max_players: '250',
  };

  setSuppressMutations(true);
  try {
    for (const [k, v] of Object.entries(defaultSettings)) {
      const exists = db.prepare('SELECT 1 FROM server_settings WHERE key = ?').get(k);
      if (!exists) {
        setSetting(k, v);
      }
    }

    ensureHeadAdminExists();

    const annCount = db.prepare('SELECT COUNT(*) as c FROM announcements').get() as { c: number };
    if (annCount.c === 0) {
      const insertAnn = db.prepare(`
        INSERT INTO announcements (title, category, summary, content, image_url, author_name, author_tag, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `);

      insertAnn.run(
        'Season IV: Deepstone Sanctuaries Launches This Weekend',
        'Patch Notes',
        'Explore newly generated crystal caverns below Y=-32, reworked villager trade halls, and protected guild charters.',
        'Our fourth major survival season opens with a brand-new 16,000 x 16,000 overworld border, custom subterranean emerald shrines, and balanced Nether highway portals.\n\nKey additions in this release:\n1. Deepslate Sanctuary ruins now generate with guardian trials and ancient mason blueprints.\n2. Town claim upkeep has been tuned so solo builders and small groups can protect up to 48 chunks without grind.\n3. Java 1.21.4 and Bedrock cross-play clients connect seamlessly using the private server address and port in your Member Profile.\n\nRemember to link your Minecraft username during platform registration so staff can verify your whitelist application within 1–3 working days.',
        '/src/assets/images/announcement_season_update_1797182287769.jpg',
        'WardenAlden',
        '@warden_alden',
        '2026-12-11T16:30:00.000Z'
      );

      insertAnn.run(
        'Winter Colosseum Guild Trials — Registration Open',
        'Events',
        'Teams of four builders and duelists compete across three arena stages for seasonal banner trophies and iron vaults.',
        'Every Saturday evening at 19:00 UTC, the Stonehaven Colosseum opens its gates for structured 4v4 arena skirmishes and speed-building relays.\n\nGear is standardized inside the arena lobby so new towns compete on equal footing with veteran guilds. Sign up your four-player roster in the Community Forum under General Discussion before Friday midnight UTC.',
        '/src/assets/images/announcement_guild_tournament_1797182288095.jpg',
        'MasonKael',
        '@mason_kael',
        '2026-12-08T14:00:00.000Z'
      );

      insertAnn.run(
        'Scheduled Backup & Anti-Cheat Calibration Window',
        'Maintenance',
        'Rolling world snapshots and packet-filter tuning completed with zero chunk rollbacks and upgraded EU/NA routing.',
        'We completed our weekly cold-storage world snapshot and upgraded our regional proxy nodes in Frankfurt and Ashburn.\n\nDuring this window we also enabled stricter multi-IP account protection on our web portal: accounts accessed from 6 unique IP addresses are automatically locked until reviewed by staff to stop credential sharing and account hijacking.',
        '/src/assets/images/hero_minecraft_realm_1797182288828.jpg',
        'WardenAlden',
        '@warden_alden',
        '2026-12-04T09:15:00.000Z'
      );
    }

    const postCount = db.prepare('SELECT COUNT(*) as c FROM forum_posts').get() as { c: number };
    if (postCount.c === 0) {
      const insertPost = db.prepare(`
        INSERT INTO forum_posts (user_id, author_name, author_tag, author_avatar, category, title, content, likes_count, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);

      const p1 = insertPost.run(
        null,
        'MasonKael',
        '@mason_kael',
        '/src/assets/images/avatar_architect_1797182287544.jpg',
        'Build Showcases',
        'Highbridge Citadel progress — 14,000 deepslate bricks laid so far',
        'Our four-person guild finished the eastern viaduct spanning the pine gorge near X: 1420, Z: -880. Looking for two redstone engineers to wire up the portcullis gate and lantern dusk sensors before Saturday.',
        18,
        '2026-12-12T18:20:00.000Z'
      );

      const p2 = insertPost.run(
        null,
        'WardenAlden',
        '@warden_alden',
        '/src/assets/images/avatar_warden_1797182288992.jpg',
        'General Discussion',
        'Welcome to the Ironvale Community Forum — introduce your town',
        'Drop your Minecraft username, preferred playstyle (redstone, medieval towns, survival trading, or exploration), and screenshots or coordinates if your settlement is recruiting new builders.',
        24,
        '2026-12-10T11:00:00.000Z'
      );

      insertPost.run(
        null,
        'BrickwrightSora',
        '@sora_builds',
        '/src/assets/images/avatar_architect_1797182287544.jpg',
        'Suggestions',
        'Proposal: Weekly wandering-trader biome market at Spawn Plaza',
        'Having player-rented market stalls around the central Spawn Plaza for 48 hours each weekend would make trading prismarine, froglights, and trimmed armor way more social than global auction menus.',
        11,
        '2026-12-09T20:45:00.000Z'
      );

      const insertReply = db.prepare(`
        INSERT INTO forum_replies (post_id, user_id, author_name, author_tag, author_avatar, content, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `);

      insertReply.run(
        p1.lastInsertRowid,
        null,
        'WardenAlden',
        '@warden_alden',
        '/src/assets/images/avatar_warden_1797182288992.jpg',
        'The arch proportions across the river gorge look unreal at twilight. Happy to drop off two shulkers of daylight detectors tonight.',
        '2026-12-12T19:05:00.000Z'
      );

      insertReply.run(
        p2.lastInsertRowid,
        null,
        'MasonKael',
        '@mason_kael',
        '/src/assets/images/avatar_architect_1797182287544.jpg',
        'Highbridge Settlement is always welcoming careful settlement builders — message @mason_kael once your platform application clears review.',
        '2026-12-10T13:15:00.000Z'
      );
    }
  } finally {
    setSuppressMutations(false);
  }
}

export async function initDatabase(): Promise<void> {
  if (sqlDbInstance) return;
  if (!initDbPromise) {
    initDbPromise = (async () => {
      const SQL = await initSqlJs();
      let existingBytes: Uint8Array | null = null;
      if (!IS_SERVERLESS && fs.existsSync(DB_PATH)) {
        try {
          existingBytes = new Uint8Array(fs.readFileSync(DB_PATH));
        } catch {
          existingBytes = null;
        }
      }
      sqlDbInstance = existingBytes ? new SQL.Database(existingBytes) : new SQL.Database();
      initSchemaAndSeed();
      persistToDiskIfLocal();
    })().catch((err) => {
      initDbPromise = null;
      throw err;
    });
  }
  await initDbPromise;
}
