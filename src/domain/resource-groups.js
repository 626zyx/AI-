import { shortText, longText, textError, generatedName, copyName, characterCount, searchText } from './input-rules.js';
/* Groups organize published resources; they never change resource content or lifecycle. */
export const RESOURCE_GROUP_STORAGE_KEY = 'ai-range-resource-groups-v1';
const copy = value => structuredClone(value);
const text = value => String(value ?? '').trim();
const kinds = new Set(['question', 'environment']);
let memory = { schema: 2, groups: [], initializedDemoGroups: [] }, serial = 0;
function storage() { return globalThis.localStorage || globalThis.window?.localStorage || null; }
function readState() {
  const target = storage();
  if (!target) return copy(memory);
  const raw = target.getItem(RESOURCE_GROUP_STORAGE_KEY);
  if (raw === null) return { schema: 2, groups: [], initializedDemoGroups: [] };
  let state;
  try { state = JSON.parse(raw); } catch { throw Error('分组数据无法读取，请保留浏览器数据并联系管理员'); }
  if (Array.isArray(state)) state = { schema: 2, groups: state, initializedDemoGroups: [] };
  if (state?.schema !== 2 || !Array.isArray(state.groups) || state.groups.some(row => !row || !kinds.has(row.kind) || typeof row.id !== 'string' || !Array.isArray(row.memberIds))
    || !Array.isArray(state.initializedDemoGroups) || state.initializedDemoGroups.some(id => typeof id !== 'string')) throw Error('分组数据格式不正确');
  return state;
}
const read = () => readState().groups;
function writeState(state) {
  try { storage()?.setItem(RESOURCE_GROUP_STORAGE_KEY, JSON.stringify(state)); }
  catch { throw Error('分组未保存，请检查浏览器存储空间后重试'); }
  memory = copy(state);
}
function write(rows) { writeState({ ...readState(), groups: rows }); }

/** Seed editable groups once so changes survive refresh independently of members. */
function ensureDemoGroups(seeds) {
  const state = readState();
  let changed = false;
  for (const [id, seed] of seeds) if (!state.initializedDemoGroups.includes(id)) {
    if (!state.groups.some(row => row.id === id)) state.groups.push(seed);
    state.initializedDemoGroups.push(id); changed = true;
  }
  if (changed) writeState(state);
}
export function ensureDemoEnvironmentGroups(resources) {
  const seeds = new Map();
  for (const row of resources) if (row.source === 'system' && row.status === 'published' && row.contentMode === 'sanitized-demo') {
    const id = 'system-environment-' + row.bankId;
    if (!seeds.has(id)) seeds.set(id, { id, kind: 'environment', name: row.business, source: 'custom', description: '', memberIds: [], createdAt: row.createdAt || row.updatedAt, updatedAt: row.updatedAt });
    seeds.get(id).memberIds.push(row.id);
  }
  ensureDemoGroups(seeds);
}
export function ensureDemoQuestionGroups(resources) {
  const seeds = new Map();
  for (const row of resources) if (row.source === 'system' && row.status === 'published') {
    const id = 'system-question-' + row.bankId;
    if (!seeds.has(id)) seeds.set(id, { id, kind: 'question', name: row.bank.name, source: 'custom', description: row.bank.description || row.bank.desc || '', memberIds: [], createdAt: row.createdAt, updatedAt: row.createdAt });
    seeds.get(id).memberIds.push(row.id);
  }
  ensureDemoGroups(seeds);
}
export function listResourceGroups(kind) {
  if (!kinds.has(kind)) throw Error('不支持的分组类型');
  return copy(read().filter(row => row.kind === kind));
}
export function getResourceGroup(id) { return copy(read().find(row => row.id === id) || null); }
export function saveResourceGroup(input, resources) {
  if (!kinds.has(input.kind)) throw Error('不支持的分组类型');
  const rows = read(), previous = input.id ? rows.find(row => row.id === input.id) : null;
  if (input.id && !previous) throw Error('分组不存在或为只读系统分组');
  if (previous && previous.kind !== input.kind) throw Error('分组类型不能修改');
  const name = shortText(input.name, '分组名称'), description = longText(input.description, '分组说明');
  if (!Array.isArray(input.memberIds)) throw Error('请选择分组成员');
  const memberIds = [...new Set(input.memberIds.map(text).filter(Boolean))];
  if (!memberIds.length) throw Error('请至少选择一个已发布成员');
  const available = new Map(resources.map(row => [row.id, row]));
  if (memberIds.some(id => available.get(id)?.status !== 'published')) throw Error('部分成员未发布或已删除，请重新选择已发布成员');
  const at = new Date().toISOString();
  const saved = { id: previous?.id || 'group-' + (globalThis.crypto?.randomUUID?.() || Date.now().toString(36) + '-' + ++serial),
    kind: input.kind, name, description, memberIds, source: 'custom', createdAt: previous?.createdAt || at, updatedAt: at };
  if (previous) rows[rows.indexOf(previous)] = saved; else rows.push(saved);
  write(rows); return copy(saved);
}
export function deleteResourceGroup(id) {
  const rows = read(), index = rows.findIndex(row => row.id === id);
  if (index < 0) throw Error('分组不存在或为只读系统分组');
  const [removed] = rows.splice(index, 1); write(rows); return copy(removed);
}

/** Removing a resource only removes membership; empty groups remain editable. */
export function removeResourceGroupMembers(kind, ids) {
  if (!kinds.has(kind)) throw Error('不支持的分组类型');
  const removed = new Set(ids), rows = read(), changed = [];
  for (const row of rows) if (row.kind === kind && row.memberIds.some(id => removed.has(id))) {
    row.memberIds = row.memberIds.filter(id => !removed.has(id));
    row.updatedAt = new Date().toISOString(); changed.push(row.id);
  }
  if (changed.length) write(rows);
  return changed;
}
