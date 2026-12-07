/* Enterprise connections consume a fixed asset protocol. The demo uses a local
 * catalog and never sends credentials or requests to a remote API. */
import { getPlatformConnection, listPlatformConnections, savePlatformConnection, recordPlatformSync, platformConnectionErrors } from './asset-intake.js';
import { listApplicationAssets, syncApplicationAssets } from './application-assets.js';

const clean = value => String(value ?? '').trim();
const STORAGE_KEY = 'ai-range-platform-connections-v1';
let connectionSerial = 0;
const connectionTests = new WeakMap();
const normalizedAddress = value => clean(value).replace(/\/+$/, '') || clean(value);

function fullAddress(existing) {
  const base = clean(existing.baseUrl || existing.endpoint);
  const path = clean(existing.resourcePath);
  return path ? base.replace(/\/+$/, '') + '/' + path.replace(/^\/+/, '') : base;
}

export function newConnectionDraft(existing = {}) {
  return {
    ...(existing.id ? {id:existing.id} : {}),
    name:clean(existing.name), baseUrl:fullAddress(existing), credential:'',
    credentialConfigured:Boolean(existing.credentialConfigured || existing.credentialRef),
  };
}

export function connectionErrors(connection = {}) {
  // Require complete information before the local demo connection check.
  // Addresses remain free-form; this demo does not contact a remote API.
  return platformConnectionErrors({name:connection?.name, baseUrl:connection?.baseUrl});
}

export function connectionRecords() {
  return [
    {sourceRecordId:'agent', name:'业务智能体1镜像', enterpriseVersion:'1.0.0', sourceStatus:'已发布', addressType:'image', address:'registry.example.com/business/agent-1:1.0.0', sourceUpdatedAt:'2026-11-24T00:00:00.000Z'},
    {sourceRecordId:'application-code', name:'业务应用2代码包', enterpriseVersion:'1.0.0', sourceStatus:'未发布', addressType:'package', address:'https://artifacts.example.com/business-app-2/v1.0.0.zip', sourceUpdatedAt:'2026-11-24T00:00:00.000Z'},
  ];
}

function testSignature(connection) {
  const previous = connection.id ? getPlatformConnection(connection.id) : null;
  return JSON.stringify({id:connection.id || null, address:normalizedAddress(connection.baseUrl), credential:clean(connection.credential),
    configured:Boolean(clean(connection.credential) || connection.credentialConfigured || previous?.credentialConfigured),
    previous:previous ? [previous.endpoint,previous.resourcePath,previous.credentialConfigured,previous.credentialRef,previous.connectionRevision,previous.updatedAt] : null});
}

export async function testConnection(connection) {
  const errors = connectionErrors(connection);
  if (errors.length) throw Error(errors.join('；'));
  const result = {mode:'demo', actualConnected:false, checkedAt:new Date().toISOString(), count:connectionRecords(connection).length};
  connectionTests.set(result, testSignature(connection));
  return result;
}

export function connectionMatchesSaved(connection) {
  const previous = connection?.id ? getPlatformConnection(connection.id) : null;
  if (!previous) return false;
  const configured = Boolean(clean(connection.credential) || connection.credentialConfigured || previous.credentialConfigured);
  return normalizedAddress(fullAddress(previous)) === normalizedAddress(connection.baseUrl)
    && !clean(connection.credential) && configured === Boolean(previous.credentialConfigured);
}

export function recordConnectionTest(connection, {testResult = null} = {}) {
  const errors = connectionErrors(connection);
  if (errors.length) throw Error(errors.join('；'));
  if (connectionTests.get(testResult) !== testSignature(connection)) throw Error('连接测试结果已失效，请重新测试连通');
  // Testing an unsaved connection may produce a draft receipt, but must never
  // create a row or silently save edited connection details.
  if (!connectionMatchesSaved(connection)) return null;
  const previous = getPlatformConnection(connection.id);
  if (previous.state === 'connected') return previous;
  persistConnections(listPlatformConnections().map(row => row.id === previous.id ? {...row,state:'connected',connectionRevision:(row.connectionRevision || 0) + 1} : row));
  const saved = savePlatformConnection({id:previous.id,state:'connected'});
  // Only the status changed. Keep this exact receipt valid for a later save of
  // the same editor, including an unsaved name change.
  connectionTests.set(testResult, testSignature(connection));
  return saved;
}

function connectionMetadata(row) {
  return {
    id:row.id, name:row.name, createdAt:row.createdAt, endpoint:fullAddress(row), resourcePath:'', connectionRevision:row.connectionRevision || 0,
    credentialConfigured:Boolean(row.credentialConfigured), authType:row.credentialConfigured ? 'bearer' : 'none',
    state:row.state, lastSyncedAt:row.lastSyncedAt ?? null, lastImportedAt:row.lastImportedAt ?? null, lastCount:row.lastCount,
  };
}
// Only public connection metadata is durable. Commit storage before changing the
// in-memory connection so a failed save cannot leave a seemingly saved row.
function persistConnections(rows = listPlatformConnections()) {
  try {
    const storage = globalThis.localStorage || globalThis.window?.localStorage;
    if (!storage) {
      if (typeof window === 'undefined') return; // Non-browser domain checks.
      throw Error();
    }
    storage.setItem(STORAGE_KEY, JSON.stringify(rows.map(connectionMetadata)));
  } catch { throw Error('平台连接保存失败，请检查浏览器存储空间后重试'); }
}

function restoreConnections() {
  try {
    if (typeof localStorage === 'undefined') return;
    const rows = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
    if (!Array.isArray(rows)) return;
    for (const row of rows) {
      // Incomplete legacy records must not reappear as connected platforms.
      if (!row || typeof row !== 'object' || platformConnectionErrors(row).length) continue;
      savePlatformConnection({id:row.id, name:row.name, endpoint:row.endpoint, resourcePath:'',
        credentialConfigured:Boolean(row.credentialConfigured), authType:row.credentialConfigured ? 'bearer' : 'none',
        createdAt:row.createdAt,state:row.state || 'disconnected', lastSyncedAt:row.lastSyncedAt, lastImportedAt:row.lastImportedAt, lastCount:row.lastCount});
    }
  } catch { /* An invalid saved list must not prevent the settings page from opening. */ }
}

export function saveConnection(connection, {testResult = null} = {}) {
  const errors = connectionErrors(connection);
  if (errors.length) throw Error(errors.join('；'));
  const id = connection.id || 'platform-' + (globalThis.crypto?.randomUUID?.() || Date.now().toString(36) + '-' + ++connectionSerial);
  if (!/^[\w.:-]{1,100}$/.test(id)) throw Error('平台连接 ID 格式不正确');
  const previous = getPlatformConnection(id);
  const configured = Boolean(clean(connection.credential) || connection.credentialConfigured || previous?.credentialConfigured);
  const address = clean(connection.baseUrl);
  const tested = connectionTests.get(testResult) === testSignature(connection);
  const unchanged = connectionMatchesSaved(connection);
  const payload = {
    id, name:clean(connection.name),
    endpoint:normalizedAddress(address), resourcePath:'', authType:configured ? 'bearer' : 'none',
    credential:clean(connection.credential), credentialConfigured:configured,
    state:tested ? 'connected' : unchanged ? previous.state : 'disconnected',
  };
  payload.createdAt=previous?.createdAt||new Date().toISOString();
  const next = {...previous, ...payload, baseUrl:payload.endpoint, connectionRevision:(previous?.connectionRevision || 0) + 1};
  persistConnections([...listPlatformConnections().filter(row => row.id !== id), next]);
  const saved = savePlatformConnection(payload);
  if (tested) connectionTests.delete(testResult);
  return saved;
}

export function syncPlatformConnection(id) {
  const connection = getPlatformConnection(id);
  if (!connection) throw Error('平台连接不存在');
  const errors = connectionErrors(newConnectionDraft(connection));
  if (errors.length) throw Error(errors.join('；'));
  if (connection.state !== 'connected') throw Error('平台尚未连通，请先测试连通后再同步');
  // Fail before asset writes when the browser cannot retain connection records.
  persistConnections();
  const before = new Map(listApplicationAssets({source:id}).map(asset => [asset.id, asset.versions.length]));
  const result = syncApplicationAssets(connection, connectionRecords(connection));
  if (result.errors.length) throw Error('部分资产未同步，请检查平台返回的资产信息');
  const syncedAt = new Date().toISOString();
  const updated = {...connection, lastSyncedAt:syncedAt, lastImportedAt:syncedAt, lastCount:result.imported.length};
  try { persistConnections(listPlatformConnections().map(row => row.id === id ? updated : row)); }
  catch { throw Error('资产已保存，但同步记录保存失败，请检查浏览器存储空间后重试同步'); }
  recordPlatformSync(id, result.imported, syncedAt);
  const changed = result.imported.filter(asset => before.get(asset.id) !== asset.versions.length);
  return {...result, changed, mode:'demo', actualConnected:false, syncedAt};
}

restoreConnections();
