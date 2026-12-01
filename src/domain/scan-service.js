/* 扫描领域：目录只读、任务快照、候选裁决、漏洞与复测。运行器可替换，领域不依赖 DOM。 */
import { scanFindingRecords, scanFindingSummary } from './scan-findings.js';
import { historicalScan } from '../data/scan-data.js';
import { fullHistoricalScan, scanEvidenceEntries } from './scan-history.js';
import { listApplicationAssets } from './application-assets.js';
import { listTestableAssets } from './asset-intake.js';
import { SCAN_KINDS, SCAN_SEVERITIES } from './constants.js';
import { scanConfidenceResult, scanSeverityResults, scanResultMetricText } from './scan-result-levels.js';

const copy = value => structuredClone(value);
const clean = value => String(value ?? '').trim();
const ensure = (condition, message) => { if (!condition) throw Error(message); };
export const SCAN_STAGES = ['资产画像', '环境检查', '候选发现', '候选排序', '验证确认', '修复建议', '报告生成'];
export const SCAN_SCENARIOS = { baseline: '演示：发现漏洞', fixed: '演示：修复已验证', changed: '演示：新增与残留', error: '演示：执行异常' };
export const scanModeName = config => ({standard:'通用扫描',quick:'快速检测'})[config.mode] || (config.resultSource === 'history' ? '通用扫描' : '未选择');
export const scanJudgeName = config => config.modelSnapshot?.name || (config.resultSource === 'history' ? '历史快照未记录' : '未选择');
export const scanTaskDisplayId = task => task.configSnapshot?.originalTaskId || task.id;
const terminal = new Set(['done', 'stopped', 'error']);
const activeIssue = finding => !['fixed', 'rejected'].includes(finding.status);
const modelKey = model => `${model.id}@${model.version}`;
const versionOf = asset => clean(asset.enterpriseVersion || asset.version);

const appFinding = {
  key: 'demo:CWE-120:parser:copy', title: '输入长度未校验导致缓冲区越界', severity: 'high', category: '内存安全', cwe: 'CWE-120', confidence: 0.91,
  file: 'sample/firmware/parser.bin', line: 0, description: '演示二进制中的解析函数将外部输入复制到固定长度缓冲区，缺少长度上限检查。',
  impact: '超长输入可能引发崩溃或内存破坏；本条为流程演示样例。', recommendation: '复制前校验输入长度，使用带边界检查的接口并补充超长输入测试。',
  evidence: 'parse_packet → copy_input\n目标缓冲区：64 bytes\n样例输入：128 bytes\n演示结论：边界检查缺失',
  patch: '复制前检查 input_length < buffer_capacity；拒绝超长输入。', verification: '演示探针命中长度边界；未向真实资产发送请求。',
};
const newFinding = kind => ({ ...copy(kind === 'app' ? appFinding : historicalScan.findings[0]), key: `demo:${kind}:new-weakness`,
  title: '调试信息包含内部路径', severity: 'low', category: '信息暴露', cwe: 'CWE-209', file: 'sample/diagnostics', line: 12,
  description: '演示诊断输出包含内部目录与组件名称。', impact: '可能暴露内部实现信息。', recommendation: '对外输出使用统一错误信息，诊断详情仅保存在受控日志。',
  evidence: 'sample/debug.log: internal_path=/opt/service/private/', patch: '移除对外错误中的 internal_path 字段。', verification: '演示样例，不代表已检测该资产。' });

export function createScanService({ assets = listApplicationAssets, models = () => listTestableAssets({ kind: 'model' }), now = () => new Date(), seed = true } = {}) {
  const tasks = new Map(), findings = new Map(), listeners = new Set();
  let serial = 0, timer = null;
  const timestamp = () => now().toISOString();
  const uid = prefix => `${prefix}-${now().getTime().toString(36)}-${++serial}`;
  const emit = () => listeners.forEach(fn => fn());
  const taskOf = (id, archived = false) => { const t = tasks.get(id); ensure(t && (archived || !t.deletedAt), '扫描任务不存在或已删除'); return t; };
  const findingOf = id => { const f = findings.get(id); ensure(f, '漏洞不存在'); return f; };
  const history = (finding, text, taskId = null) => finding.history.unshift({ at: timestamp(), text, taskId });
  const catalogAssets = () => assets().filter(asset => !['已停用', '已下架'].includes(asset.sourceStatus));
  const catalogModels = () => models().filter(model => !model.busy && model.status === 'ready' && !['已停用', '已下架'].includes(model.sourceStatus));
  function versions(assetId) {
    const asset = catalogAssets().find(item => item.id === assetId);
    if (!asset) return [];
    const byVersion = new Map();
    const { versions: omittedVersions, ...base } = asset;
    for (const record of [...(asset.versions || []), asset]) {
      const { versions: omitted, ...snapshot } = record;
      if (versionOf(snapshot)) byVersion.set(versionOf(snapshot), { ...base, ...snapshot, id: asset.id, enterpriseVersion: versionOf(snapshot) });
    }
    return [...byVersion.values()].filter(record => !['已停用', '已下架'].includes(record.sourceStatus)).map(copy);
  }
  function configuration(input, draft = false) {
    ensure(SCAN_KINDS[input.kind], '请选择代码安全或应用安全');
    const name = clean(input.name), assetId = clean(input.assetId), version = clean(input.version);
    ensure(draft || name, '请填写任务名称');
    ensure(name.length <= 100, '任务名称最多 100 字');
    const asset = versions(assetId).find(item => versionOf(item) === version);
    const model = catalogModels().find(item => modelKey(item) === input.modelId);
    const material = { source: input.material?.source || 'path', path: clean(input.material?.path), files: copy(input.material?.files || []) };
    ensure(['path', 'files'].includes(material.source), '请选择有效的扫描材料来源');
    ensure(draft || asset, '请选择已有资产及其有效版本');
    ensure(draft || model, '请选择可用的裁判模型');
    ensure(['standard', 'quick'].includes(input.mode || 'standard'), '请选择有效扫描模式');
    ensure(draft || (material.source === 'path' ? material.path : material.files.length), '请填写材料路径或选择文件');
    ensure(draft || SCAN_SCENARIOS[input.scenario], '请选择本次演示场景');
    const safeModel = model ? { id: model.id, version: model.version, name: model.name, provider: model.provider, model: model.model } : null;
    return { kind: input.kind, name, description: clean(input.description), assetId, version, modelId: input.modelId || '',
      assetSnapshot: asset ? copy(asset) : null, modelSnapshot: model ? copy(safeModel) : null, material,
      mode: input.mode || 'standard', scenario: input.scenario || '', resultSource: 'simulation' };
  }
  const issueKey = (task, evidence) => JSON.stringify([task.configSnapshot.assetId, task.kind, evidence.key]);
  function attachFinding(task, evidence, status = 'open') {
    const key = issueKey(task, evidence);
    let finding = [...findings.values()].find(item => item.fingerprint === key);
    const observation = { taskId: task.id, version: task.configSnapshot.version, at: task.finishedAt || timestamp(), evidence: copy(evidence) };
    if (!finding) {
      finding = { ...copy(evidence), id: uid('finding'), fingerprint: key, assetId: task.configSnapshot.assetId, assetName: task.configSnapshot.assetSnapshot?.name || '归档资产', kind: task.kind,
        status, firstSeen: observation.at, lastSeen: observation.at, latestTaskId: task.id, observations: [], history: [], fix: null };
      findings.set(finding.id, finding); history(finding, '已确认漏洞，等待修复', task.id);
    } else {
      finding.lastSeen = observation.at; finding.latestTaskId = task.id;
      if (finding.status === 'fixed') { finding.status = 'open'; history(finding, '再次发现，重新打开漏洞', task.id); }
    }
    if (!finding.observations.some(item => item.taskId === task.id)) finding.observations.push(observation);
    if (!task.findings.some(item => item.key === evidence.key)) task.findings.push({ ...copy(evidence), findingId: finding.id });
    return finding;
  }
  function fixture(task) {
    const base = task.kind === 'code' ? [{ ...copy(historicalScan.findings[0]), verification: '演示结论取自旧版样例，未对所选资产执行检测。' }] : [copy(appFinding)];
    const extra = task.configSnapshot.scenario === 'changed' ? [newFinding(task.kind)] : [];
    const candidates = task.kind === 'code' ? copy(historicalScan.candidates) : [{ ...copy(appFinding), key: 'demo:app:log-candidate', title: '调试输出是否泄漏内部地址待复核',
      severity: 'low', cwe: 'CWE-209', file: 'sample/firmware/debug.bin', evidence: 'debug_symbol: internal_host',
      description: '样例中存在内部地址符号，是否进入对外产物需要人工判断。', verification: '待人工确认，尚未计入确认漏洞。', status: 'pending' }];
    const coveredKeys = (task.configSnapshot.mode === 'quick' ? base : [...base, ...candidates, newFinding(task.kind)]).map(item => item.key);
    if (task.configSnapshot.scenario === 'fixed') return { findings: [], candidates: [], coveredKeys };
    return { findings: [...base, ...extra], candidates: task.configSnapshot.mode === 'quick' ? [] : candidates, coveredKeys };
  }
  function complete(task) {
    const result = fixture(task);
    task.finishedAt = timestamp(); task.status = 'done'; task.progress = 1;
    task.retestResults = [];
    task.candidates = result.candidates.map(item => ({ ...item, status: item.status || 'pending', id: uid('candidate') }));
    for (const evidence of result.findings) attachFinding(task, evidence);
    if (task.parentId) {
      for (const id of task.retestFindingIds || []) {
        const finding = findings.get(id);
        const record = status => task.retestResults.push({findingId:id,key:finding?.key,title:finding?.title,status,version:task.configSnapshot.version});
        // A different run must not close a finding whose fix target has since changed.
        if (!finding || finding.status !== 'retest' || finding.fix?.version !== task.configSnapshot.version || finding.assetId !== task.configSnapshot.assetId) {record('stale');continue;}
        if (!result.coveredKeys.includes(finding.key)) {record('uncovered'); history(finding, '本次扫描模式未覆盖该漏洞，保留待复测状态', task.id); continue; }
        const matched = task.findings.some(item => item.key === finding.key);
        if (!matched && task.candidates.some(item => item.key === finding.key && ['pending', 'probing'].includes(item.status))) {
          record('pending'); history(finding, '复测候选尚待人工判定，保留待复测状态', task.id); continue;
        }
        finding.status = matched ? 'fixing' : 'fixed';
        record(finding.status);
        history(finding, matched ? '复测仍存在，继续修复' : '完整演示复测已验证修复', task.id);
      }
    }
    task.logs.push({ at: timestamp(), stage: '报告生成', message: '演示结果已归档，报告可查看。' });
  }
  function saveDraft(input, id = null) {
    const config = configuration(input, true), old = id ? taskOf(id) : null;
    ensure(!old || ['draft', 'ready'].includes(old.status), '已启动任务配置只读');
    if (input.parentId) {
      const parent = taskOf(input.parentId, true);
      ensure(terminal.has(parent.status), '原任务结束后才可复测');
      ensure(config.assetId === parent.configSnapshot.assetId && config.kind === parent.kind, '复测必须使用同一资产和扫描类型');
      for (const issueId of input.retestFindingIds || []) {
        const finding = findingOf(issueId);
        ensure(finding.assetId === config.assetId && finding.kind === config.kind && finding.status === 'retest', '请先提交该漏洞的修复信息');
        ensure(finding.fix?.version === config.version, '复测版本必须与提交的修复版本一致');
      }
    }
    const task = old || { id: uid('scan'), createdAt: timestamp(), status: 'draft', progress: 0, stageIndex: 0, stages: [], logs: [], findings: [], candidates: [] };
    Object.assign(task, { name: config.name || '未命名扫描', kind: config.kind, configSnapshot: config, parentId: input.parentId || old?.parentId || null,
      retestFindingIds: copy(input.retestFindingIds || old?.retestFindingIds || []) });
    tasks.set(task.id, task); emit(); return copy(task);
  }
  function start(id) {
    const task = taskOf(id); ensure(['draft', 'ready'].includes(task.status), '任务已启动，请复制或复测');
    const config = configuration(task.configSnapshot);
    if (task.parentId) {
      const parent = taskOf(task.parentId, true);
      ensure(parent.configSnapshot.assetId === config.assetId && parent.kind === config.kind, '复测必须使用同一资产和扫描类型');
      for (const findingId of task.retestFindingIds) {
        const finding = findingOf(findingId);
        ensure(finding.status === 'retest' && finding.fix?.version === config.version, '修复版本或状态已更新，请重新创建复测');
      }
    }
    task.configSnapshot = config; task.status = 'running'; task.startedAt = timestamp();
    task.logs.push({ at: timestamp(), stage: '任务开始', message: '使用演示场景；不执行真实扫描。' });
    emit(); return copy(task);
  }
  function startRetest(id) {
    const parent = taskOf(id);
    ensure(terminal.has(parent.status), '原任务结束后才可复测');
    const waiting = [...findings.values()].filter(finding => finding.status === 'retest' && finding.observations.some(observation => observation.taskId === id));
    const version = waiting[0]?.fix.version || parent.configSnapshot.version;
    const selected = waiting.filter(finding => finding.fix.version === version);
    const asset = versions(parent.configSnapshot.assetId).find(item => versionOf(item) === version);
    ensure(asset, '原资产或版本已不可用，请在资产目录准备材料后新建扫描');
    ensure(clean(asset.address), '所选资产版本缺少地址，请到资产目录补全后重试');
    const input = { ...copy(parent.configSnapshot), name: `复测 · ${parent.name}`.slice(0, 100), description: `关联任务 ${id} 的复测`,
      version, scenario: 'baseline', material: { source: 'path', path: asset.address, files: [] }, parentId: id, retestFindingIds: selected.map(finding => finding.id) };
    // Validate current resources before creating a task; a failed shortcut leaves no draft behind.
    configuration(input);
    const saved = saveDraft(input);
    return { task: start(saved.id), skipped: waiting.length - selected.length };
  }
  function tick() {
    let changed = false;
    for (const task of tasks.values()) {
      if (task.status !== 'running' || task.deletedAt) continue;
      changed = true;
      const index = task.stageIndex;
      if (task.configSnapshot.scenario === 'error' && index === 2) {
        task.status = 'error'; task.finishedAt = timestamp(); task.error = '演示环境检查失败，未形成完整扫描结论。';
        task.stages.push({ label: SCAN_STAGES[index], status: 'error' });
        task.logs.push({ at: timestamp(), stage: SCAN_STAGES[index], message: task.error }); continue;
      }
      task.stages.push({ label: SCAN_STAGES[index], status: 'done' });
      task.stageIndex++; task.progress = task.stageIndex / SCAN_STAGES.length;
      task.logs.push({ at: timestamp(), stage: SCAN_STAGES[index], message: ['已读取资产与材料快照', '演示环境检查完成', '样例候选已载入', '已合并重复候选', '样例验证结论已载入', '修复建议已整理', '正在归档报告'][index] });
      if (task.stageIndex === SCAN_STAGES.length) complete(task);
    }
    if (changed) emit(); return changed;
  }
  function decideCandidate(taskId, candidateId, decision, reason) {
    ensure(['confirmed', 'rejected'].includes(decision), '无效的候选判定');
    ensure(clean(reason), '请填写判定依据');
    const task = taskOf(taskId), candidate = task.candidates.find(item => item.id === candidateId);
    ensure(task.status === 'done' && candidate, '请在已完成任务中选择候选');
    ensure(['pending', 'probing'].includes(candidate.status), '候选已判定');
    candidate.status = decision; candidate.reason = clean(reason); candidate.reviewedAt = timestamp();
    if (decision === 'confirmed') attachFinding(task, { ...copy(candidate), verification: clean(reason) });
    for (const id of task.retestFindingIds || []) {
      const finding = findings.get(id);
      if (finding?.key === candidate.key && finding.status === 'retest' && finding.fix?.version === task.configSnapshot.version) {
        finding.status = decision === 'confirmed' ? 'fixing' : 'fixed';
        const result = task.retestResults?.find(item=>item.findingId===id);
        if(result)result.status=finding.status;
        history(finding, decision === 'confirmed' ? '人工复核复测候选仍存在，继续修复' : '人工复核复测候选已排除，修复已验证', task.id);
      }
    }
    task.logs.push({ at: timestamp(), stage: '人工复核', message: `${candidate.title}：${decision === 'confirmed' ? '已确认' : '已排除'}；${clean(reason)}` });
    emit(); return copy(candidate);
  }
  function rejectFinding(id, reason) {
    ensure(clean(reason), '请填写排除依据');
    const finding = findingOf(id); ensure(finding.status !== 'rejected', '漏洞已排除');
    finding.status = 'rejected'; finding.rejectionReason = clean(reason); history(finding, `已排除误报：${clean(reason)}`); emit(); return copy(finding);
  }
  function beginFix(id) {
    const finding = findingOf(id); ensure(finding.status === 'open', '当前状态不可开始修复');
    finding.status = 'fixing'; history(finding, '已开始修复'); emit(); return copy(finding);
  }
  function submitFix(id, { version, note }) {
    const finding = findingOf(id); ensure(['open', 'fixing', 'retest'].includes(finding.status), '当前状态不可提交修复');
    ensure(clean(note), '请填写修复说明'); ensure(versions(finding.assetId).some(item => versionOf(item) === version), '请选择资产目录中的修复版本');
    finding.fix = { version, note: clean(note), at: timestamp() }; finding.status = 'retest';
    history(finding, `已提交修复，等待复测：${version}；${clean(note)}`); emit(); return copy(finding);
  }
  function confirmedResults(task) {
    return task.findings.filter(item => findings.get(item.findingId)?.status !== 'rejected').map(copy);
  }
  function listTasks() { return [...tasks.values()].filter(task => !task.deletedAt).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map(copy); }
  function listReports() { return listTasks().filter(task => task.status === 'done' && !task.reportDeletedAt); }
  function getReport(id) { const task = tasks.get(id); return task && !task.deletedAt && task.status === 'done' && !task.reportDeletedAt ? copy(task) : null; }
  function deleteReport(id) { const task = taskOf(id); ensure(task.status === 'done' && !task.reportDeletedAt, '扫描报告不存在或已删除'); task.reportDeletedAt = timestamp(); emit(); }
  function listFindings() { return [...findings.values()].sort((a, b) => Object.keys(SCAN_SEVERITIES).indexOf(a.severity) - Object.keys(SCAN_SEVERITIES).indexOf(b.severity)).map(copy); }
  function summary({ days = 30, at = now() } = {}) {
    const from = at.getTime() - days * 86400000;
    const scoped = listTasks().filter(task => Date.parse(task.createdAt) >= from && Date.parse(task.createdAt) <= at.getTime());
    const ids = new Set(scoped.map(task => task.id));
    const open = listFindings().filter(finding => activeIssue(finding) && finding.observations.some(item => ids.has(item.taskId)));
    return { running: scoped.filter(task => task.status === 'running').length, done: scoped.filter(task => task.status === 'done').length,
      open: open.length, severe: open.filter(finding => ['critical', 'high'].includes(finding.severity)).length };
  }
  function notifications() {
    return listTasks().flatMap(task => {
      if (!task.startedAt) return [];
      const out = [{ type: 'start', at: task.startedAt, title: `${task.name} 开始执行`, go: `App.scanOpen('${task.id}')` }];
      if (task.status === 'done') out.push({ type: 'done', at: task.finishedAt, title: `${task.name} 已完成`, go: `App.scanOpen('${task.id}')` });
      if (task.status === 'done' && !task.reportDeletedAt) out.push({ type: 'report', at: task.finishedAt, title: `${task.name} 报告已生成`, go: `App.scanReport('${task.id}')` });
      if (task.status === 'error') out.push({ type: 'error', at: task.finishedAt, title: `${task.name} 执行异常`, go: `App.scanOpen('${task.id}')` });
      return out.map(notice => ({ ...notice, kind: 'scan', at: notice.at, meta: `${SCAN_KINDS[task.kind]} · ${task.configSnapshot.resultSource === 'history' ? '历史快照' : '演示数据'}`, sort: new Date(notice.at) }));
    });
  }
  function seedTask(id, kind, asset, resultSource, evidence, candidates = []) {
    const at = resultSource === 'history' ? historicalScan.recordedAt : timestamp();
    const task = { id, name: resultSource === 'history' ? 'OpenRT 源码扫描 · 历史归档' : `${SCAN_KINDS[kind]} · 流程样例`, kind, createdAt: at, startedAt: at, finishedAt: at,
      status: 'done', progress: 1, stageIndex: SCAN_STAGES.length, parentId: null, retestFindingIds: [],
      configSnapshot: { name: '', kind, assetId: asset.id, version: versionOf(asset), assetSnapshot: copy(asset),
        modelId: '', modelSnapshot: null,
        ...(resultSource === 'history' ? {originalTaskId:historicalScan.originalTaskId,originalMode:historicalScan.originalMode} : {}),
        mode: 'standard', material: { source: 'path', path: resultSource === 'history' ? 'OpenRT-main' : `sample/${kind === 'code' ? 'source.zip' : 'firmware.bin'}`, files: [] }, scenario: resultSource === 'history' ? '' : 'baseline', resultSource },
      stages: SCAN_STAGES.map(label => ({ label, status: 'done' })), logs: [{ at, stage: '归档来源', message: resultSource === 'history' ? `旧项目快照 ${historicalScan.originalTaskId}，记录于 ${historicalScan.recordedAt}` : '独立演示样例，未检测实际资产。' }], findings: [],
      candidates: candidates.map(item => ({ ...copy(item), id: uid('candidate') })) };
    tasks.set(id, task); evidence.forEach(item => attachFinding(task, item));
    return task;
  }
  if (seed) {
    const historicalTask=seedTask('scan-history-openrt', 'code', fullHistoricalScan.asset, 'history', fullHistoricalScan.findings, fullHistoricalScan.candidates);
    historicalTask.name=fullHistoricalScan.name;
    historicalTask.configSnapshot.name=fullHistoricalScan.name;
    historicalTask.configSnapshot.description=fullHistoricalScan.description;
    historicalTask.configSnapshot.version='';
    historicalTask.configSnapshot.originalTaskId=fullHistoricalScan.originalTaskId;
    historicalTask.configSnapshot.originalMode=fullHistoricalScan.mode;
    historicalTask.configSnapshot.sourceUpdatedAt=fullHistoricalScan.sourceUpdatedAt;
    historicalTask.configSnapshot.targetType=fullHistoricalScan.targetType;
    historicalTask.configSnapshot.material.path=fullHistoricalScan.asset.address;
    historicalTask.createdAt=fullHistoricalScan.createdAt;
    historicalTask.startedAt=fullHistoricalScan.startedAt;
    historicalTask.logs=copy(fullHistoricalScan.logs);
    // Demonstrations have their own identities; never assign sample findings to
    // an arbitrary directory asset before the user creates and starts a scan.
    seedTask('scan-demo-code', 'code', {id:'sample:code',name:'代码安全样例资产',enterpriseVersion:'样例 V1'}, 'simulation', [{ ...historicalScan.findings[0], verification: '演示结论取自旧版样例，未对所选资产执行检测。' }], historicalScan.candidates);
    seedTask('scan-demo-app', 'app', {id:'sample:app',name:'应用安全样例资产',enterpriseVersion:'样例 V1'}, 'simulation', [appFinding]);
  }
  return {
    listTasks, getTask: id => { const task = tasks.get(id); return task && !task.deletedAt ? copy(task) : null; }, listFindings, listReports, getReport, deleteReport,
    getFinding: id => findings.has(id) ? copy(findings.get(id)) : null, catalog: () => ({ assets: catalogAssets().map(copy), models: catalogModels().map(copy) }), versions,
    validate: input => configuration(input), saveDraft, start, startRetest, tick, decideCandidate, rejectFinding, beginFix, submitFix,
    records: id => scanFindingRecords(taskOf(id), id => findings.get(id)?.status),
    results: id => confirmedResults(taskOf(id)), summary, notifications,
    stop(id) { const task = taskOf(id); ensure(task.status === 'running', '只有进行中的任务可以终止'); task.status = 'stopped'; task.finishedAt = timestamp();
      task.logs.push({ at: timestamp(), stage: '任务终止', message: '保留已执行阶段，不形成完整扫描结论。' }); emit(); },
    deleteTask(id) { const task = taskOf(id); ensure(task.status !== 'running', '请先终止扫描任务'); task.deletedAt = timestamp(); emit(); },
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    initializeRuntime() { if (!timer) timer = setInterval(tick, 1200); return () => { clearInterval(timer); timer = null; }; },
  };
}

// Initialisation is lazy so the directory bridge can finish before reading its catalogue.
let service;
export const scanService = () => service ||= createScanService();
export const scanModelKey = modelKey;
export const scanAssetVersion = versionOf;

export function scanReportMarkdown(task, results, records = scanFindingRecords(task, id => id && !results.some(item => item.findingId === id) ? 'rejected' : 'confirmed')) {
  const summary = scanFindingSummary(records);
  const config = task.configSnapshot;
  const lines = [`# ${task.name} · 扫描报告`, '', `任务 ID：${scanTaskDisplayId(task)}`, `扫描类型：${SCAN_KINDS[task.kind]}`, `被测对象（资产／版本）：${config.assetSnapshot?.name || '未记录'} · ${config.version || '未记录'}`,
    `材料：${config.material.path || config.material.files.map(file => file.name).join('、')}`,
    `裁判模型：${scanJudgeName(config)}`, `扫描模式：${scanModeName(config)}`,
    ...(config.resultSource === 'history' ? [`原任务 ID：${config.originalTaskId || '未记录'}`,`记录时间：${task.createdAt}`] : [`演示场景：${SCAN_SCENARIOS[config.scenario] || '未记录'}`, `完成时间：${task.finishedAt}`]), '',
    `确认漏洞：${results.length} 个`, `待复核候选：${summary.pending + summary.probing} 个（不计入确认漏洞）`,
    ...scanSeverityResults(task, results).map(metric => `${metric.label}：${scanResultMetricText(metric)}`),
    '分级依据：各严重度的确认漏洞数 ÷ 全部确认漏洞数；严重、高危、中危、低危分别计算，待确认和已排除记录不计入，无确认漏洞时不参与分级。',
    '漏洞置信度表示证据可信程度，不等同于漏洞严重度。', '', '## 漏洞分布', '',
    ...Object.entries(SCAN_SEVERITIES).map(([key,label]) => `${label}：${results.filter(item => item.severity === key).length} 个`), '', '## 漏洞类型分布', '', ...summary.categories.map(item => `${item.label}：${item.count} 个`), '',
    '## 验证与判定', '', `发现记录：${summary.total} 个（已去重）`, `已确认：${summary.confirmed} 个`, `待验证：${summary.pending} 个`, `验证中：${summary.probing} 个`, `已排除：${summary.rejected} 个`,
    `修复建议：${summary.recommendations} 项`, `补丁／缓解建议：${summary.patches} 项`, '', '## 漏洞详情', ''];
  for (const [index, finding] of results.entries()) lines.push(`### ${index + 1}. ${finding.title}`, '', `${SCAN_SEVERITIES[finding.severity]} · ${finding.cwe}`, '',
    `置信度：${scanResultMetricText(scanConfidenceResult(finding))}`, '',
    `分类：${finding.category || '未分类'}`, `位置：${finding.file}${finding.line ? ':' + finding.line : ''}`, '', finding.description, '', `影响：${finding.impact}`, '', '验证证据：', '', '```text', finding.evidence, '```', '',
    ...(finding.snippet ? ['源码／分析片段：', '', '```text', finding.snippet, '```', ''] : []),
    `验证结论：${finding.verification}`, '', `修复建议：${finding.recommendation}`, '', '补丁／缓解建议：', '', '```diff', finding.patch || '暂无补丁', '```', '');
  if (!results.length) lines.push('本次完整演示流程未确认漏洞；结论仅覆盖所选样例范围。');
  for (const item of records) {
    lines.push('', `## 记录 ${item.originalId || item.id || item.key}`, '', `状态：${({pending:'待验证',probing:'验证中',confirmed:'已确认',rejected:'已排除'})[item.status] || item.status}`, '', item.reason || '');
    for (const source of scanEvidenceEntries(item)) {
      lines.push('', `### ${source.title}`, '', ...source.entries.map(([label,value])=>`${label}：${value}`));
    }
    for (const patch of item.patchTests || []) lines.push('', `### 修复验证 ${patch.id}`, '', patch.summary, `状态：${patch.status}`, patch.test_output);
  }
  if (task.parentId) lines.push('', '## 复测结论', '', `原任务：${task.parentId}`, '', ...(task.retestResults || []).map(item=>`${item.title} · ${item.version}：${({fixed:'已验证修复',fixing:'仍存在',pending:'候选待判定',uncovered:'本次未覆盖',stale:'修复目标已更新'})[item.status]}`));
  lines.push('', '## 执行记录', '', ...task.logs.map(log => `${log.at} · ${log.stage}：${log.message}`));
  return lines.join('\n');
}
