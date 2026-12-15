import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  db,
  ensureHeadAdminExists,
  getSetting,
  rawDb,
  registerMutationListener,
  setSetting,
  setSuppressMutations,
} from './db.ts';

export const SYNC_TABLES = [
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
] as const;

export type SyncTableName = (typeof SYNC_TABLES)[number];

const TABLE_COLUMNS: Record<SyncTableName, readonly string[]> = {
  users: [
    'id',
    'full_name',
    'nick_name',
    'game_username',
    'website_tag',
    'age',
    'country',
    'profile_pic',
    'about_me',
    'email',
    'password_hash',
    'agreed_rules',
    'status',
    'suspension_reason',
    'ban_type',
    'ban_until',
    'ban_reason',
    'created_at',
  ],
  user_ips: ['id', 'user_id', 'ip_address', 'first_seen_at', 'last_seen_at', 'login_count'],
  password_resets: ['id', 'user_id', 'email', 'otp_hash', 'expires_at', 'attempts', 'used', 'created_at'],
  announcements: [
    'id',
    'title',
    'category',
    'summary',
    'content',
    'image_url',
    'author_name',
    'author_tag',
    'author_email',
    'created_at',
  ],
  forum_posts: [
    'id',
    'user_id',
    'author_name',
    'author_tag',
    'author_avatar',
    'category',
    'title',
    'content',
    'image_url',
    'likes_count',
    'created_at',
  ],
  forum_replies: [
    'id',
    'post_id',
    'user_id',
    'author_name',
    'author_tag',
    'author_avatar',
    'content',
    'image_url',
    'created_at',
  ],
  forum_likes: ['post_id', 'user_id'],
  server_settings: ['key', 'value'],
  admins: [
    'id',
    'admin_id',
    'username',
    'email',
    'password_hash',
    'is_super_admin',
    'status',
    'suspension_reason',
    'created_by_admin_id',
    'created_at',
  ],
  admin_ips: ['id', 'admin_pk', 'ip_address', 'first_seen_at', 'last_seen_at', 'login_count'],
  admin_logs: [
    'id',
    'admin_pk',
    'admin_id',
    'admin_username',
    'admin_email',
    'action',
    'target',
    'details',
    'ip_address',
    'created_at',
  ],
};

const AUTO_INC_TABLES: ReadonlySet<SyncTableName> = new Set([
  'users',
  'user_ips',
  'password_resets',
  'announcements',
  'forum_posts',
  'forum_replies',
  'admins',
  'admin_ips',
  'admin_logs',
]);

export const IS_SERVERLESS = Boolean(
  process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME || process.env.NETLIFY
);

const LOCAL_ONLY_SETTINGS = new Set(['sheets_webhook_url', 'sheets_api_secret', 'sheets_disconnected']);
const ALLOWED_APPS_SCRIPT_HOSTS = new Set(['script.google.com', 'script.googleusercontent.com']);
const DEFAULT_SHEETS_WEBHOOK_URL =
  'https://script.google.com/macros/s/AKfycbxeWPBrbpD63577eVEmVe-3mKXauj8O97WNTBPtqoaCSh050yuKZEDA9bNhqbwK02Li/exec';
const MAX_DIRECT_CELL_LEN = 40_000;

const uploadedBlobIds = new Set<string>();
const cachedBlobs = new Map<string, string>();
const dirtyTables = new Set<SyncTableName>();
let flushTimer: ReturnType<typeof setTimeout> | null = null;
let syncQueue: Promise<void> = Promise.resolve();
let initPromise: Promise<void> | null = null;
let refreshPromise: Promise<void> | null = null;
let lastPulledAtMs = 0;
let lastPullAttemptMs = 0;
let localMutationEpoch = 0;
let pendingFlushCount = 0;
let localPollerStarted = false;
let hydrateListener: (() => void) | null = null;

export function registerHydrateListener(fn: () => void): void {
  hydrateListener = fn;
}

interface SyncRuntimeStatus {
  lastSyncAt: string | null;
  lastSyncStatus: 'idle' | 'ok' | 'error';
  lastSyncError: string;
  spreadsheetName: string;
  spreadsheetUrl: string;
  counts: Record<string, number>;
}

const runtimeStatus: SyncRuntimeStatus = {
  lastSyncAt: null,
  lastSyncStatus: 'idle',
  lastSyncError: '',
  spreadsheetName: '',
  spreadsheetUrl: '',
  counts: {},
};

export function validateAppsScriptUrl(rawUrl: string): string | null {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return null;
    if (!ALLOWED_APPS_SCRIPT_HOSTS.has(parsed.hostname.toLowerCase())) return null;
    if (parsed.hostname.toLowerCase() === 'script.google.com' && !parsed.pathname.startsWith('/macros/')) {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

function getActiveAppsScriptCredentials(): {
  url: string;
  secret: string;
  source: 'env' | 'settings' | 'default' | 'none';
} {
  const envUrl = validateAppsScriptUrl(process.env.GOOGLE_APPS_SCRIPT_URL || '');
  const envSecret = (process.env.GOOGLE_APPS_SCRIPT_SECRET || '').trim();
  if (envUrl) {
    return { url: envUrl, secret: envSecret, source: 'env' };
  }
  const savedUrl = validateAppsScriptUrl(getSetting('sheets_webhook_url', ''));
  const savedSecret = getSetting('sheets_api_secret', '').trim();
  if (savedUrl) {
    return { url: savedUrl, secret: savedSecret, source: 'settings' };
  }
  if (getSetting('sheets_disconnected', '') !== 'true') {
    const defaultUrl = validateAppsScriptUrl(DEFAULT_SHEETS_WEBHOOK_URL);
    if (defaultUrl) {
      return { url: defaultUrl, secret: envSecret, source: 'default' };
    }
  }
  return { url: '', secret: '', source: 'none' };
}

function maskUrl(url: string): string {
  if (!url) return '';
  try {
    const parsed = new URL(url);
    const parts = parsed.pathname.split('/').filter(Boolean);
    if (parts.length >= 3) {
      const id = parts[2];
      const masked = id.length > 14 ? `${id.slice(0, 8)}...${id.slice(-6)}` : id;
      return `${parsed.origin}/${parts[0]}/${parts[1]}/${masked}/${parts.slice(3).join('/')}`;
    }
    return `${parsed.origin}${parsed.pathname}`;
  } catch {
    return '';
  }
}

async function callAppsScript(
  url: string,
  secret: string,
  payload: Record<string, unknown>
): Promise<Record<string, unknown>> {
  const safeUrl = validateAppsScriptUrl(url);
  if (!safeUrl) {
    throw new Error('Invalid Google Apps Script URL. Must start with https://script.google.com/macros/.');
  }

  let res = await fetch(safeUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...payload, secret }),
    redirect: 'manual',
    signal: AbortSignal.timeout(20_000),
  });

  // Google Apps Script Web Apps respond with 302 redirecting to script.googleusercontent.com
  let hops = 0;
  while (res.status >= 300 && res.status < 400 && hops < 3) {
    const loc = res.headers.get('location');
    if (!loc) break;
    const redirectUrl = validateAppsScriptUrl(loc);
    if (!redirectUrl) {
      throw new Error('Blocked unsafe redirect target from Apps Script endpoint.');
    }
    res = await fetch(redirectUrl, {
      method: 'GET',
      redirect: 'manual',
      signal: AbortSignal.timeout(20_000),
    });
    hops++;
  }

  const text = await res.text();
  if (!res.ok) {
    throw new Error(`Google Apps Script returned HTTP ${res.status}.`);
  }

  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(text) as Record<string, unknown>;
  } catch {
    throw new Error(
      'Google Apps Script did not return JSON. Ensure deployment "Who has access" is set to "Anyone".'
    );
  }

  if (parsed.ok === false) {
    throw new Error(String(parsed.error || 'Google Apps Script returned an error.'));
  }

  return parsed;
}

function readTableSnapshot(tableNames: readonly SyncTableName[]) {
  const tables: Record<string, Array<Record<string, unknown>>> = {};
  const blobs: Record<string, string> = {};

  for (const table of tableNames) {
    const rows =
      table === 'server_settings'
        ? (rawDb.prepare('SELECT key, value FROM server_settings').all() as Array<Record<string, unknown>>).filter(
            (r) => !LOCAL_ONLY_SETTINGS.has(String(r.key || ''))
          )
        : (rawDb.prepare(`SELECT * FROM ${table}`).all() as Array<Record<string, unknown>>);

    const encodedRows = rows.map((row) => {
      const next: Record<string, unknown> = {};
      for (const col of TABLE_COLUMNS[table]) {
        const val = row[col];
        if (typeof val === 'string' && val.length > MAX_DIRECT_CELL_LEN) {
          const blobId = crypto.createHash('sha256').update(val).digest('hex').slice(0, 24);
          next[col] = `gs_blob://${blobId}`;
          cachedBlobs.set(blobId, val);
          if (!uploadedBlobIds.has(blobId)) {
            blobs[blobId] = val;
          }
        } else {
          next[col] = val;
        }
      }
      return next;
    });

    tables[table] = encodedRows;
  }

  return { tables, blobs };
}

function hydrateLocalDatabaseFromTables(incoming: Record<string, unknown>): void {
  setSuppressMutations(true);
  try {
    rawDb.exec('PRAGMA foreign_keys = OFF;');
    rawDb.exec('BEGIN IMMEDIATE;');

    try {
      const localCreds = {
        url: getSetting('sheets_webhook_url', ''),
        secret: getSetting('sheets_api_secret', ''),
        disconnected: getSetting('sheets_disconnected', ''),
      };

      for (const table of SYNC_TABLES) {
        const cols = TABLE_COLUMNS[table];
        const rawList = Array.isArray(incoming[table])
          ? (incoming[table] as Array<Record<string, unknown>>)
          : [];

        if (table === 'server_settings') {
          rawDb
            .prepare("DELETE FROM server_settings WHERE key NOT IN ('sheets_webhook_url', 'sheets_api_secret', 'sheets_disconnected')")
            .run();
        } else {
          rawDb.prepare(`DELETE FROM ${table}`).run();
        }

        if (rawList.length > 0) {
          const placeholders = cols.map(() => '?').join(', ');
          const insertSql = `INSERT OR REPLACE INTO ${table} (${cols.join(', ')}) VALUES (${placeholders})`;
          const stmt = rawDb.prepare(insertSql);

          for (const rawItem of rawList) {
            if (!rawItem || typeof rawItem !== 'object') continue;
            let item = rawItem;
            if (table === 'server_settings') {
              const trimmedKey = String(item.key || '').trim();
              if (!trimmedKey || LOCAL_ONLY_SETTINGS.has(trimmedKey)) {
                continue;
              }
              item = { ...item, key: trimmedKey };
            }
            const values = cols.map((col) => {
              let v = item[col];
              if (typeof v === 'string' && v.startsWith('gs_blob://')) {
                const blobId = v.slice('gs_blob://'.length);
                const resolved = cachedBlobs.get(blobId);
                if (resolved) {
                  v = resolved;
                }
              } else if (typeof v === 'string' && v.length > MAX_DIRECT_CELL_LEN) {
                const blobId = crypto.createHash('sha256').update(v).digest('hex').slice(0, 24);
                cachedBlobs.set(blobId, v);
                uploadedBlobIds.add(blobId);
              }
              if (v === '' && (col === 'user_id' || col === 'admin_pk')) {
                return null;
              }
              return v === undefined ? '' : v;
            });
            stmt.run(...(values as Array<string | number | null>));
          }
        }

        if (AUTO_INC_TABLES.has(table)) {
          const maxRow = rawDb.prepare(`SELECT COALESCE(MAX(id), 0) AS m FROM ${table}`).get() as { m: number };
          try {
            rawDb.prepare('DELETE FROM sqlite_sequence WHERE name = ?').run(table);
            if (maxRow.m > 0) {
              rawDb.prepare('INSERT INTO sqlite_sequence (name, seq) VALUES (?, ?)').run(table, maxRow.m);
            }
          } catch {
            // sqlite_sequence may not exist if no autoincrement inserts occurred yet
          }
        }
      }

      if (localCreds.url) {
        setSetting('sheets_webhook_url', localCreds.url);
      }
      if (localCreds.secret) {
        setSetting('sheets_api_secret', localCreds.secret);
      }
      if (localCreds.disconnected) {
        setSetting('sheets_disconnected', localCreds.disconnected);
      }

      rawDb.exec('COMMIT;');
    } catch (err) {
      rawDb.exec('ROLLBACK;');
      throw err;
    } finally {
      rawDb.exec('PRAGMA foreign_keys = ON;');
    }

    ensureHeadAdminExists();
    hydrateListener?.();
  } finally {
    setSuppressMutations(false);
  }
}

function enqueueSyncTask<T>(fn: () => Promise<T>): Promise<T> {
  const next = syncQueue.then(fn, fn);
  syncQueue = next.then(
    () => undefined,
    () => undefined
  );
  return next;
}

export function hasPendingSheetsFlush(): boolean {
  return (dirtyTables.size > 0 || pendingFlushCount > 0) && Boolean(getActiveAppsScriptCredentials().url);
}

export async function flushDirtyTablesNow(): Promise<void> {
  if (flushTimer) {
    clearTimeout(flushTimer);
    flushTimer = null;
  }
  const { url, secret } = getActiveAppsScriptCredentials();
  if (!url) {
    dirtyTables.clear();
    return;
  }
  if (dirtyTables.size === 0 && pendingFlushCount === 0) return;

  pendingFlushCount++;
  try {
    await enqueueSyncTask(async () => {
      while (dirtyTables.size > 0) {
        const tablesToPush = Array.from(dirtyTables);
        dirtyTables.clear();
        try {
          const { tables, blobs } = readTableSnapshot(tablesToPush);
          const res = await callAppsScript(url, secret, {
            action: 'syncTables',
            tables,
            blobs,
          });
          for (const blobId of Object.keys(blobs)) {
            uploadedBlobIds.add(blobId);
          }
          runtimeStatus.lastSyncAt = new Date().toISOString();
          if (tablesToPush.includes('server_settings')) {
            lastPulledAtMs = Date.now();
          }
          runtimeStatus.lastSyncStatus = 'ok';
          runtimeStatus.lastSyncError = '';
          if (typeof res.spreadsheetName === 'string') runtimeStatus.spreadsheetName = res.spreadsheetName;
          if (typeof res.spreadsheetUrl === 'string') runtimeStatus.spreadsheetUrl = res.spreadsheetUrl;
          if (res.counts && typeof res.counts === 'object') {
            runtimeStatus.counts = res.counts as Record<string, number>;
          }
        } catch (err) {
          for (const t of tablesToPush) dirtyTables.add(t);
          runtimeStatus.lastSyncStatus = 'error';
          runtimeStatus.lastSyncError = err instanceof Error ? err.message : 'Failed to sync to Google Sheets.';
          console.error('[SheetsSync] Flush error:', runtimeStatus.lastSyncError);
          break;
        }
      }
    });
  } finally {
    pendingFlushCount--;
  }
}

function scheduleFlush(): void {
  if (IS_SERVERLESS) return;
  const { url } = getActiveAppsScriptCredentials();
  if (!url) return;
  if (flushTimer) clearTimeout(flushTimer);
  flushTimer = setTimeout(() => {
    flushTimer = null;
    void flushDirtyTablesNow();
  }, 80);
}

registerMutationListener((tableName) => {
  if ((SYNC_TABLES as readonly string[]).includes(tableName)) {
    localMutationEpoch++;
    dirtyTables.add(tableName as SyncTableName);
    scheduleFlush();
  }
});

export async function initSheetsBackend(): Promise<void> {
  const { url, secret } = getActiveAppsScriptCredentials();
  if (!url) return;

  await enqueueSyncTask(async () => {
    try {
      const epochAtStart = localMutationEpoch;
      let res = await callAppsScript(url, secret, {
        action: 'pullAll',
        knownBlobs: Array.from(cachedBlobs.keys()),
      });
      if (dirtyTables.size > 0 || localMutationEpoch !== epochAtStart) {
        return;
      }
      const incoming = (res.tables && typeof res.tables === 'object' ? res.tables : {}) as Record<
        string,
        unknown[]
      >;
      const hasSheetData =
        (Array.isArray(incoming.users) && incoming.users.length > 0) ||
        (Array.isArray(incoming.admins) && incoming.admins.length > 0) ||
        (Array.isArray(incoming.announcements) && incoming.announcements.length > 0) ||
        (Array.isArray(incoming.forum_posts) && incoming.forum_posts.length > 0) ||
        (Array.isArray(incoming.server_settings) && incoming.server_settings.length > 0);

      if (hasSheetData) {
        hydrateLocalDatabaseFromTables(incoming);
      } else {
        const { tables, blobs } = readTableSnapshot(SYNC_TABLES);
        res = await callAppsScript(url, secret, {
          action: 'syncTables',
          tables,
          blobs,
        });
        for (const blobId of Object.keys(blobs)) {
          uploadedBlobIds.add(blobId);
        }
      }

      runtimeStatus.lastSyncAt = new Date().toISOString();
      lastPulledAtMs = Date.now();
      runtimeStatus.lastSyncStatus = 'ok';
      runtimeStatus.lastSyncError = '';
      if (typeof res.spreadsheetName === 'string') runtimeStatus.spreadsheetName = res.spreadsheetName;
      if (typeof res.spreadsheetUrl === 'string') runtimeStatus.spreadsheetUrl = res.spreadsheetUrl;
      if (res.counts && typeof res.counts === 'object') {
        runtimeStatus.counts = res.counts as Record<string, number>;
      }
      console.log(
        `[SheetsSync] Connected to Google Sheets (${runtimeStatus.spreadsheetName || 'Spreadsheet'})`
      );
    } catch (err) {
      runtimeStatus.lastSyncStatus = 'error';
      runtimeStatus.lastSyncError = err instanceof Error ? err.message : 'Unable to connect to Google Sheets.';
      console.error('[SheetsSync] Startup hydration warning:', runtimeStatus.lastSyncError);
    }
  });

  if (!IS_SERVERLESS && !localPollerStarted) {
    localPollerStarted = true;
    const timer = setInterval(() => {
      void refreshSheetsIfStale(3_000);
    }, 3_000);
    if (typeof timer.unref === 'function') timer.unref();
  }
}

export function ensureSheetsBackendReady(): Promise<void> {
  if (!initPromise) {
    initPromise = initSheetsBackend().catch(() => {
      initPromise = null;
    });
  }
  return initPromise;
}

async function pullFromSheetsBackground(): Promise<void> {
  const { url, secret } = getActiveAppsScriptCredentials();
  if (!url) return;

  await enqueueSyncTask(async () => {
    if (dirtyTables.size > 0 || pendingFlushCount > 0) {
      return;
    }
    const epochAtStart = localMutationEpoch;
    const res = await callAppsScript(url, secret, {
      action: 'pullAll',
      knownBlobs: Array.from(cachedBlobs.keys()),
    });
    if (!res.tables || typeof res.tables !== 'object') {
      throw new Error('Google Sheets response missing tables payload.');
    }
    // Never overwrite fresh local mutations that occurred while Google Sheets was responding
    if (dirtyTables.size > 0 || pendingFlushCount > 0 || localMutationEpoch !== epochAtStart) {
      return;
    }
    hydrateLocalDatabaseFromTables(res.tables as Record<string, unknown>);
    runtimeStatus.lastSyncAt = new Date().toISOString();
    lastPulledAtMs = Date.now();
    runtimeStatus.lastSyncStatus = 'ok';
    runtimeStatus.lastSyncError = '';
    if (typeof res.spreadsheetName === 'string') runtimeStatus.spreadsheetName = res.spreadsheetName;
    if (typeof res.spreadsheetUrl === 'string') runtimeStatus.spreadsheetUrl = res.spreadsheetUrl;
    if (res.counts && typeof res.counts === 'object') {
      runtimeStatus.counts = res.counts as Record<string, number>;
    }
  });
}

export async function refreshSheetsIfStale(maxAgeMs = 3_000): Promise<void> {
  const { url } = getActiveAppsScriptCredentials();
  if (!url || dirtyTables.size > 0 || pendingFlushCount > 0) return;
  const latestActivity = Math.max(lastPulledAtMs, lastPullAttemptMs);
  if (Date.now() - latestActivity < maxAgeMs) return;

  if (!refreshPromise) {
    lastPullAttemptMs = Date.now();
    refreshPromise = pullFromSheetsBackground()
      .catch((err) => {
        console.warn(
          '[SheetsSync] Background refresh skipped:',
          err instanceof Error ? err.message : 'Unknown error'
        );
      })
      .finally(() => {
        refreshPromise = null;
      });
  }

  // Wait long enough for pullAll to complete so Sheets edits reflect immediately
  const waitMs = IS_SERVERLESS ? 12_000 : maxAgeMs === 0 ? 10_000 : 4_000;
  await Promise.race([refreshPromise, new Promise((resolve) => setTimeout(resolve, waitMs))]);
}

export async function testSheetsConnection(customUrl?: string, customSecret?: string) {
  const active = getActiveAppsScriptCredentials();
  const url = customUrl ? validateAppsScriptUrl(customUrl) || '' : active.url;
  const secret = customSecret !== undefined ? customSecret.trim() : active.secret;
  if (!url) {
    throw new Error('Provide a valid https://script.google.com/macros/... Web App URL.');
  }

  const res = await callAppsScript(url, secret, { action: 'ping' });
  runtimeStatus.spreadsheetName = String(res.spreadsheetName || '');
  runtimeStatus.spreadsheetUrl = String(res.spreadsheetUrl || '');
  runtimeStatus.counts = (res.counts as Record<string, number>) || {};
  runtimeStatus.lastSyncStatus = 'ok';
  runtimeStatus.lastSyncError = '';
  runtimeStatus.lastSyncAt = new Date().toISOString();

  return {
    ok: true,
    spreadsheetName: runtimeStatus.spreadsheetName,
    spreadsheetUrl: runtimeStatus.spreadsheetUrl,
    counts: runtimeStatus.counts,
  };
}

export async function pushAllToSheets() {
  const { url, secret } = getActiveAppsScriptCredentials();
  if (!url) {
    throw new Error('Google Apps Script Web App URL is not configured.');
  }

  if (flushTimer) {
    clearTimeout(flushTimer);
    flushTimer = null;
  }

  return enqueueSyncTask(async () => {
    dirtyTables.clear();
    const { tables, blobs } = readTableSnapshot(SYNC_TABLES);
    const res = await callAppsScript(url, secret, {
      action: 'syncTables',
      tables,
      blobs,
    });
    for (const blobId of Object.keys(blobs)) {
      uploadedBlobIds.add(blobId);
    }
    runtimeStatus.lastSyncAt = new Date().toISOString();
    lastPulledAtMs = Date.now();
    runtimeStatus.lastSyncStatus = 'ok';
    runtimeStatus.lastSyncError = '';
    runtimeStatus.spreadsheetName = String(res.spreadsheetName || runtimeStatus.spreadsheetName);
    runtimeStatus.spreadsheetUrl = String(res.spreadsheetUrl || runtimeStatus.spreadsheetUrl);
    runtimeStatus.counts = (res.counts as Record<string, number>) || runtimeStatus.counts;

    return {
      ok: true,
      spreadsheetName: runtimeStatus.spreadsheetName,
      spreadsheetUrl: runtimeStatus.spreadsheetUrl,
      counts: runtimeStatus.counts,
      syncedAt: runtimeStatus.lastSyncAt,
    };
  });
}

export async function pullAllFromSheets() {
  const { url, secret } = getActiveAppsScriptCredentials();
  if (!url) {
    throw new Error('Google Apps Script Web App URL is not configured.');
  }

  if (flushTimer) {
    clearTimeout(flushTimer);
    flushTimer = null;
  }

  return enqueueSyncTask(async () => {
    dirtyTables.clear();
    const res = await callAppsScript(url, secret, {
      action: 'pullAll',
      knownBlobs: Array.from(cachedBlobs.keys()),
    });
    if (!res.tables || typeof res.tables !== 'object') {
      throw new Error('Google Sheets response missing tables payload.');
    }
    hydrateLocalDatabaseFromTables(res.tables as Record<string, unknown>);
    runtimeStatus.lastSyncAt = new Date().toISOString();
    lastPulledAtMs = Date.now();
    runtimeStatus.lastSyncStatus = 'ok';
    runtimeStatus.lastSyncError = '';
    runtimeStatus.spreadsheetName = String(res.spreadsheetName || runtimeStatus.spreadsheetName);
    runtimeStatus.spreadsheetUrl = String(res.spreadsheetUrl || runtimeStatus.spreadsheetUrl);
    runtimeStatus.counts = (res.counts as Record<string, number>) || runtimeStatus.counts;

    return {
      ok: true,
      spreadsheetName: runtimeStatus.spreadsheetName,
      spreadsheetUrl: runtimeStatus.spreadsheetUrl,
      counts: runtimeStatus.counts,
      syncedAt: runtimeStatus.lastSyncAt,
    };
  });
}

export async function saveSheetsConfiguration(rawUrl: string, rawSecret?: string) {
  const validatedUrl = validateAppsScriptUrl(rawUrl);
  if (!validatedUrl) {
    throw new Error('Please enter a valid Google Apps Script Web App URL (https://script.google.com/macros/s/.../exec).');
  }

  const existingSecret = getSetting('sheets_api_secret', '').trim();
  const nextSecret = rawSecret !== undefined ? rawSecret.trim() : existingSecret;

  // Verify live connection before saving
  const ping = await testSheetsConnection(validatedUrl, nextSecret);

  setSuppressMutations(true);
  try {
    setSetting('sheets_webhook_url', validatedUrl);
    setSetting('sheets_disconnected', 'false');
    if (rawSecret !== undefined) {
      setSetting('sheets_api_secret', nextSecret);
    }
  } finally {
    setSuppressMutations(false);
  }

  // Initial sync: pull existing sheet data if populated, or push local database if empty
  await initSheetsBackend();

  return ping;
}

export function disconnectSheetsConfiguration(): void {
  if (flushTimer) {
    clearTimeout(flushTimer);
    flushTimer = null;
  }
  dirtyTables.clear();
  setSuppressMutations(true);
  try {
    setSetting('sheets_webhook_url', '');
    setSetting('sheets_api_secret', '');
    setSetting('sheets_disconnected', 'true');
  } finally {
    setSuppressMutations(false);
  }
  runtimeStatus.lastSyncStatus = 'idle';
  runtimeStatus.lastSyncError = '';
  runtimeStatus.spreadsheetName = '';
  runtimeStatus.spreadsheetUrl = '';
  runtimeStatus.counts = {};
}

export function getSheetsConfigSummary() {
  const active = getActiveAppsScriptCredentials();
  const localCounts: Record<string, number> = {};
  for (const table of SYNC_TABLES) {
    const row = db.prepare(`SELECT COUNT(*) AS c FROM ${table}`).get() as { c: number };
    localCounts[table] = row.c;
  }

  return {
    configured: Boolean(active.url),
    source: active.source,
    isServerless: IS_SERVERLESS,
    scriptUrlMasked: maskUrl(active.url),
    hasSecret: Boolean(active.secret),
    lastSyncAt: runtimeStatus.lastSyncAt,
    lastSyncStatus: runtimeStatus.lastSyncStatus,
    lastSyncError: runtimeStatus.lastSyncError,
    spreadsheetName: runtimeStatus.spreadsheetName,
    spreadsheetUrl: runtimeStatus.spreadsheetUrl,
    sheetCounts: runtimeStatus.counts,
    localCounts,
  };
}

export function getAppsScriptCode(): string {
  const candidates = [
    path.resolve(process.cwd(), 'google-apps-script', 'Code.gs'),
    path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'google-apps-script', 'Code.gs'),
  ];
  for (const scriptPath of candidates) {
    try {
      if (fs.existsSync(scriptPath)) {
        return fs.readFileSync(scriptPath, 'utf8');
      }
    } catch {
      // Try next candidate
    }
  }
  return '// See google-apps-script/Code.gs in the repository for the Apps Script backend source.';
}
