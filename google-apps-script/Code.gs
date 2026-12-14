/**
 * Ironvale Craft — Google Sheets Primary Backend Server (Google Apps Script)
 *
 * SETUP INSTRUCTIONS:
 * 1. Open Google Sheets (https://sheets.new) and create a new spreadsheet (e.g., "Ironvale Craft Database").
 * 2. Click Extensions -> Apps Script.
 * 3. Delete any default code in Code.gs and paste this entire file, then Save.
 * 4. (Optional Security) In Apps Script Project Settings -> Script Properties, add:
 *      Key: API_SECRET   Value: <your-strong-secret>
 * 5. Click Deploy -> New deployment -> Select type: Web app.
 *      - Description: Ironvale Craft Backend v1
 *      - Execute as: Me
 *      - Who has access: Anyone
 * 6. Click Deploy, authorize permissions, and copy the Web App URL (https://script.google.com/macros/s/.../exec).
 * 7. Paste the Web App URL (and optional API_SECRET) in Staff Console -> Sheets Backend (or .env GOOGLE_APPS_SCRIPT_URL).
 */

var SHEET_SCHEMAS = {
  users: [
    'id', 'full_name', 'nick_name', 'game_username', 'website_tag', 'age', 'country',
    'profile_pic', 'about_me', 'email', 'password_hash', 'agreed_rules', 'status',
    'suspension_reason', 'ban_type', 'ban_until', 'ban_reason', 'created_at'
  ],
  user_ips: ['id', 'user_id', 'ip_address', 'first_seen_at', 'last_seen_at', 'login_count'],
  password_resets: ['id', 'user_id', 'email', 'otp_hash', 'expires_at', 'attempts', 'used', 'created_at'],
  announcements: [
    'id', 'title', 'category', 'summary', 'content', 'image_url',
    'author_name', 'author_tag', 'author_email', 'created_at'
  ],
  forum_posts: [
    'id', 'user_id', 'author_name', 'author_tag', 'author_avatar',
    'category', 'title', 'content', 'image_url', 'likes_count', 'created_at'
  ],
  forum_replies: [
    'id', 'post_id', 'user_id', 'author_name', 'author_tag', 'author_avatar',
    'content', 'image_url', 'created_at'
  ],
  forum_likes: ['post_id', 'user_id'],
  server_settings: ['key', 'value'],
  admins: [
    'id', 'admin_id', 'username', 'email', 'password_hash', 'is_super_admin',
    'status', 'suspension_reason', 'created_by_admin_id', 'created_at'
  ],
  admin_ips: ['id', 'admin_pk', 'ip_address', 'first_seen_at', 'last_seen_at', 'login_count'],
  admin_logs: [
    'id', 'admin_pk', 'admin_id', 'admin_username', 'admin_email',
    'action', 'target', 'details', 'ip_address', 'created_at'
  ],
  media_chunks: ['blob_id', 'chunk_index', 'chunk_data']
};

var NUMERIC_FIELDS = {
  id: true,
  user_id: true,
  age: true,
  agreed_rules: true,
  login_count: true,
  expires_at: true,
  attempts: true,
  used: true,
  likes_count: true,
  post_id: true,
  is_super_admin: true,
  admin_pk: true,
  chunk_index: true
};

var MAX_CELL_CHARS = 45000;

function jsonResponse(payload) {
  return ContentService
    .createTextOutput(JSON.stringify(payload))
    .setMimeType(ContentService.MimeType.JSON);
}

function isAuthorized(secretProvided) {
  var configuredSecret = PropertiesService.getScriptProperties().getProperty('API_SECRET') || '';
  if (!configuredSecret) return true;
  if (!secretProvided || typeof secretProvided !== 'string') return false;
  if (secretProvided.length !== configuredSecret.length) return false;
  var diff = 0;
  for (var i = 0; i < configuredSecret.length; i++) {
    diff |= configuredSecret.charCodeAt(i) ^ secretProvided.charCodeAt(i);
  }
  return diff === 0;
}

function getSheetMap(ss) {
  var map = {};
  var all = ss.getSheets();
  for (var i = 0; i < all.length; i++) {
    map[all[i].getName()] = all[i];
  }
  return map;
}

function ensureSheet(ss, tableName, sheetMap) {
  var headers = SHEET_SCHEMAS[tableName];
  if (!headers) throw new Error('Unknown sheet table: ' + tableName);
  var sheet = sheetMap ? sheetMap[tableName] : ss.getSheetByName(tableName);
  if (!sheet) {
    sheet = ss.insertSheet(tableName);
    if (sheetMap) sheetMap[tableName] = sheet;
    var headerRange = sheet.getRange(1, 1, 1, headers.length);
    headerRange.setValues([headers]);
    headerRange.setFontWeight('bold');
    headerRange.setBackground('#0f171a');
    headerRange.setFontColor('#10b981');
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function setupDatabase(sheetMap) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var map = sheetMap || getSheetMap(ss);
  var names = Object.keys(SHEET_SCHEMAS);
  for (var i = 0; i < names.length; i++) {
    if (!map[names[i]]) {
      ensureSheet(ss, names[i], map);
    }
  }
  return { ss: ss, map: map };
}

function readTableObjects(ss, tableName, sheetMap) {
  var headers = SHEET_SCHEMAS[tableName];
  var sheet = (sheetMap && sheetMap[tableName]) || ensureSheet(ss, tableName, sheetMap);
  var lastRow = sheet.getLastRow();
  if (lastRow <= 1) return [];

  var values = sheet.getRange(2, 1, lastRow - 1, headers.length).getValues();
  var rows = [];
  for (var r = 0; r < values.length; r++) {
    var rowArr = values[r];
    var hasAny = false;
    var obj = {};
    for (var c = 0; c < headers.length; c++) {
      var key = headers[c];
      var val = rowArr[c];
      if (val !== '' && val !== null && val !== undefined) {
        hasAny = true;
      }
      if (val === '' || val === null || val === undefined) {
        obj[key] = (key === 'user_id' || key === 'admin_pk') ? null : '';
      } else if (NUMERIC_FIELDS[key] && !isNaN(Number(val))) {
        obj[key] = Number(val);
      } else {
        obj[key] = String(val);
      }
    }
    if (hasAny) rows.push(obj);
  }
  return rows;
}

function writeTableObjects(ss, tableName, objects, sheetMap) {
  var headers = SHEET_SCHEMAS[tableName];
  var sheet = (sheetMap && sheetMap[tableName]) || ensureSheet(ss, tableName, sheetMap);
  var existingRows = sheet.getLastRow();
  if (existingRows > 1) {
    sheet.getRange(2, 1, existingRows - 1, headers.length).clearContent();
  }
  if (!objects || objects.length === 0) return;

  var matrix = [];
  for (var i = 0; i < objects.length; i++) {
    var obj = objects[i] || {};
    var line = [];
    for (var c = 0; c < headers.length; c++) {
      var col = headers[c];
      var v = obj[col];
      if (v === null || v === undefined) {
        line.push('');
      } else {
        var str = String(v);
        if (str.length > MAX_CELL_CHARS) {
          str = str.slice(0, MAX_CELL_CHARS);
        }
        line.push(str);
      }
    }
    matrix.push(line);
  }
  sheet.getRange(2, 1, matrix.length, headers.length).setValues(matrix);
}

function readAllWithBlobs(ss, sheetMap, knownBlobIds) {
  var tables = {};
  var counts = {};
  var knownMap = {};
  if (knownBlobIds && knownBlobIds.length) {
    for (var kb = 0; kb < knownBlobIds.length; kb++) {
      knownMap[knownBlobIds[kb]] = true;
    }
  }

  var neededBlobRefs = [];
  var names = Object.keys(SHEET_SCHEMAS);
  for (var t = 0; t < names.length; t++) {
    var tableName = names[t];
    if (tableName === 'media_chunks') continue;
    var rows = readTableObjects(ss, tableName, sheetMap);
    for (var r = 0; r < rows.length; r++) {
      var row = rows[r];
      var keys = Object.keys(row);
      for (var k = 0; k < keys.length; k++) {
        var col = keys[k];
        var val = row[col];
        if (typeof val === 'string' && val.indexOf('gs_blob://') === 0) {
          var blobId = val.slice('gs_blob://'.length);
          if (!knownMap[blobId]) {
            neededBlobRefs.push({ row: row, col: col, blobId: blobId });
          }
        }
      }
    }
    tables[tableName] = rows;
    counts[tableName] = rows.length;
  }

  var chunkSheet = sheetMap && sheetMap.media_chunks;
  counts.media_chunks = chunkSheet ? Math.max(0, chunkSheet.getLastRow() - 1) : 0;

  if (neededBlobRefs.length > 0 && counts.media_chunks > 0) {
    var blobRows = readTableObjects(ss, 'media_chunks', sheetMap);
    var blobMap = {};
    blobRows.sort(function (a, b) {
      return Number(a.chunk_index || 0) - Number(b.chunk_index || 0);
    });
    for (var i = 0; i < blobRows.length; i++) {
      var br = blobRows[i];
      if (!br.blob_id) continue;
      blobMap[br.blob_id] = (blobMap[br.blob_id] || '') + String(br.chunk_data || '');
    }
    for (var n = 0; n < neededBlobRefs.length; n++) {
      var ref = neededBlobRefs[n];
      if (blobMap[ref.blobId]) {
        ref.row[ref.col] = blobMap[ref.blobId];
      }
    }
  }

  return { tables: tables, counts: counts };
}

function appendMediaBlobs(ss, newBlobs, sheetMap) {
  if (!newBlobs || typeof newBlobs !== 'object') return;
  var blobIds = Object.keys(newBlobs);
  if (blobIds.length === 0) return;

  var existingRows = readTableObjects(ss, 'media_chunks', sheetMap);
  var existingSet = {};
  for (var i = 0; i < existingRows.length; i++) {
    if (existingRows[i].blob_id) {
      existingSet[existingRows[i].blob_id] = true;
    }
  }

  var sheet = (sheetMap && sheetMap.media_chunks) || ensureSheet(ss, 'media_chunks', sheetMap);
  var rowsToAppend = [];
  for (var b = 0; b < blobIds.length; b++) {
    var id = blobIds[b];
    if (existingSet[id]) continue;
    var data = String(newBlobs[id] || '');
    var chunkSize = 40000;
    var idx = 0;
    for (var pos = 0; pos < data.length; pos += chunkSize) {
      rowsToAppend.push([id, idx, data.slice(pos, pos + chunkSize)]);
      idx++;
    }
  }

  if (rowsToAppend.length > 0) {
    var startRow = Math.max(2, sheet.getLastRow() + 1);
    sheet.getRange(startRow, 1, rowsToAppend.length, 3).setValues(rowsToAppend);
  }
}

function getCounts(ss, sheetMap) {
  var counts = {};
  var names = Object.keys(SHEET_SCHEMAS);
  for (var i = 0; i < names.length; i++) {
    var name = names[i];
    var sheet = (sheetMap && sheetMap[name]) || ensureSheet(ss, name, sheetMap);
    counts[name] = Math.max(0, sheet.getLastRow() - 1);
  }
  return counts;
}

function doGet(e) {
  try {
    var params = (e && e.parameter) || {};
    if (!isAuthorized(params.secret || '')) {
      return jsonResponse({ ok: false, error: 'Unauthorized Apps Script secret.' });
    }
    var action = params.action || 'ping';
    var dbCtx = setupDatabase();
    var ss = dbCtx.ss;
    var map = dbCtx.map;

    if (action === 'pullAll') {
      var known = params.knownBlobs ? String(params.knownBlobs).split(',').filter(Boolean) : [];
      var allData = readAllWithBlobs(ss, map, known);
      return jsonResponse({
        ok: true,
        spreadsheetName: ss.getName(),
        spreadsheetUrl: ss.getUrl(),
        tables: allData.tables,
        counts: allData.counts,
        syncedAt: new Date().toISOString()
      });
    }

    return jsonResponse({
      ok: true,
      service: 'Ironvale Craft Google Sheets Server',
      spreadsheetName: ss.getName(),
      spreadsheetUrl: ss.getUrl(),
      counts: getCounts(ss, map),
      timestamp: new Date().toISOString()
    });
  } catch (err) {
    return jsonResponse({ ok: false, error: String(err && err.message ? err.message : err) });
  }
}

function doPost(e) {
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var raw = e && e.postData && e.postData.contents ? e.postData.contents : '{}';
    var body = JSON.parse(raw);

    if (!isAuthorized(body.secret || '')) {
      return jsonResponse({ ok: false, error: 'Unauthorized Apps Script secret.' });
    }

    var action = body.action || 'ping';
    var dbCtx = setupDatabase();
    var ss = dbCtx.ss;
    var map = dbCtx.map;

    if (action === 'ping') {
      return jsonResponse({
        ok: true,
        spreadsheetName: ss.getName(),
        spreadsheetUrl: ss.getUrl(),
        counts: getCounts(ss, map),
        timestamp: new Date().toISOString()
      });
    }

    if (action === 'pullAll') {
      var known = Array.isArray(body.knownBlobs) ? body.knownBlobs : [];
      var allData = readAllWithBlobs(ss, map, known);
      return jsonResponse({
        ok: true,
        spreadsheetName: ss.getName(),
        spreadsheetUrl: ss.getUrl(),
        tables: allData.tables,
        counts: allData.counts,
        syncedAt: new Date().toISOString()
      });
    }

    if (action === 'syncTables') {
      if (body.blobs) {
        appendMediaBlobs(ss, body.blobs, map);
      }
      var incomingTables = body.tables || {};
      var tableNames = Object.keys(incomingTables);
      for (var i = 0; i < tableNames.length; i++) {
        var tableName = tableNames[i];
        if (!SHEET_SCHEMAS[tableName] || tableName === 'media_chunks') continue;
        writeTableObjects(ss, tableName, incomingTables[tableName], map);
      }
      SpreadsheetApp.flush();
      return jsonResponse({
        ok: true,
        spreadsheetName: ss.getName(),
        spreadsheetUrl: ss.getUrl(),
        counts: getCounts(ss, map),
        syncedAt: new Date().toISOString()
      });
    }

    if (action === 'seedIfEmpty') {
      var counts = getCounts(ss, map);
      var hasExistingData =
        (counts.users || 0) > 0 ||
        (counts.admins || 0) > 0 ||
        (counts.announcements || 0) > 0 ||
        (counts.forum_posts || 0) > 0;

      if (hasExistingData) {
        var knownSeed = Array.isArray(body.knownBlobs) ? body.knownBlobs : [];
        var loaded = readAllWithBlobs(ss, map, knownSeed);
        return jsonResponse({
          ok: true,
          seeded: false,
          tables: loaded.tables,
          counts: loaded.counts,
          spreadsheetName: ss.getName(),
          spreadsheetUrl: ss.getUrl()
        });
      }

      if (body.blobs) {
        appendMediaBlobs(ss, body.blobs, map);
      }
      var seedTables = body.tables || {};
      var seedKeys = Object.keys(seedTables);
      for (var s = 0; s < seedKeys.length; s++) {
        var key = seedKeys[s];
        if (!SHEET_SCHEMAS[key] || key === 'media_chunks') continue;
        writeTableObjects(ss, key, seedTables[key], map);
      }
      SpreadsheetApp.flush();
      return jsonResponse({
        ok: true,
        seeded: true,
        counts: getCounts(ss, map),
        spreadsheetName: ss.getName(),
        spreadsheetUrl: ss.getUrl()
      });
    }

    return jsonResponse({ ok: false, error: 'Unsupported action: ' + action });
  } catch (err) {
    return jsonResponse({ ok: false, error: String(err && err.message ? err.message : err) });
  } finally {
    lock.releaseLock();
  }
}
