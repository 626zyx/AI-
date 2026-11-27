import test from 'node:test';
import assert from 'node:assert/strict';
import {
  RESULT_LEVEL_STORAGE_KEY, newResultLevelRule, selectableResultLevelMetrics,
  listResultLevelRules, getResultLevelRule, saveResultLevelRule,
  toggleResultLevelRule, deleteResultLevelRule, resolveResultLevel,
} from '../domain/result-level-rules.js';
import { scanTaskResult, scanConfidenceResult, scanSeverityResults } from '../domain/scan-result-levels.js';
import { createScanService, scanReportMarkdown } from '../domain/scan-service.js';

function useStorage(t, initial = { schema: 2, rules: [] }) {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const entries = new Map([[RESULT_LEVEL_STORAGE_KEY, JSON.stringify(initial)]]);
  const storage = { getItem: key => entries.get(key) ?? null, setItem: (key, value) => entries.set(key, value) };
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: storage });
  t.after(() => { if (original) Object.defineProperty(globalThis, 'localStorage', original); else delete globalThis.localStorage; });
  return () => JSON.parse(entries.get(RESULT_LEVEL_STORAGE_KEY));
}

function fixture() {
  const service = createScanService({ seed: false,
    assets: () => [{ id: 'asset', name: '测试资产', enterpriseVersion: 'V1', address: 'source.zip' }],
    models: () => [{ id: 'model', name: '模型', version: 'V1', status: 'ready' }],
  });
  const config = { name: '扫描分级', kind: 'code', assetId: 'asset', version: 'V1', modelId: 'model@V1',
    mode: 'standard', scenario: 'baseline', material: { source: 'path', path: 'source.zip', files: [] } };
  const run = (extra = {}) => {
    const task = service.saveDraft({ ...config, ...extra }); service.start(task.id);
    for (let i = 0; i < 7; i++) service.tick();
    return service.getTask(task.id);
  };
  return { service, config, run };
}

test('扫描规则只提供四种严重度占比，校验对象、区间及占比等级名称', t => {
  useStorage(t);
  assert.deepEqual(selectableResultLevelMetrics('scan').map(item => item.id), ['scan.criticalSeverityRate', 'scan.highSeverityRate', 'scan.mediumSeverityRate', 'scan.lowSeverityRate']);
  assert.ok(selectableResultLevelMetrics('model').every(item => item.source === 'model'));
  assert.throws(() => newResultLevelRule('scan.confidence'), /当前支持/);
  const draft = { ...newResultLevelRule('scan.mediumSeverityRate'), name: '测试中危占比' };
  assert.deepEqual(draft.names, ['高占比', '中占比', '低占比']);
  assert.deepEqual(draft.thresholds, [30, 70]);
  assert.throws(() => saveResultLevelRule({ ...draft, source: 'model' }), /不匹配/);
  assert.throws(() => saveResultLevelRule({ ...draft, thresholds: [85, 60] }), /从小到大/);
  assert.throws(() => saveResultLevelRule({ ...draft, thresholds: [0, 100] }), /分界值/);
  assert.equal(saveResultLevelRule(draft).enabled, false);
});

test('旧存储只升级一次，保留已有自定义和停用规则，删除后刷新不补回', t => {
  const disabled = { ...newResultLevelRule('scan.highSeverityRate'), id: 'custom-high', name: '已停用自定义', enabled: false };
  const confidence = { ...disabled, id: 'custom-confidence', metricId: 'scan.confidence', name: '旧置信度', names: ['高置信', '中置信', '低置信'] };
  const model = { ...newResultLevelRule('model.asr'), id: 'old-model', name: '模型自定义', enabled: false };
  const saved = useStorage(t, { schema: 3, rules: [disabled, model, confidence] });
  let rows = listResultLevelRules();
  assert.equal(rows.filter(row => row.metricId === 'scan.confidence').length, 0);
  assert.equal(saved().retiredRules[0].id, confidence.id);
  assert.equal(getResultLevelRule(disabled.id).enabled, false);
  assert.deepEqual(getResultLevelRule(model.id).thresholds, model.thresholds);
  assert.equal(saved().schema, 4);
  assert.equal(rows.length, 5);
  deleteResultLevelRule('result-scan-medium-severity');
  useStorage(t, saved()); // Simulate a fresh browser storage handle on reload.
  rows = listResultLevelRules();
  assert.equal(rows.some(row => row.metricId === 'scan.mediumSeverityRate'), false);
  assert.equal(getResultLevelRule(disabled.id).enabled, false);
});

test('扫描分级边界、零值与未评估处理不影响已有模型和智能体分级', t => {
  useStorage(t, { schema: 1, rules: [{ ...newResultLevelRule('model.asr'), id: 'model', name: '模型分级', enabled: true }] });
  for (const [value, name, scanName] of [[0, '低危', '低占比'], [0.2999, '低危', '低占比'], [0.3, '中危', '中占比'], [0.7, '高危', '高占比'], [1, '高危', '高占比']]) {
    for (const metric of selectableResultLevelMetrics('scan')) assert.equal(resolveResultLevel(metric.id, value).name, scanName);
    assert.equal(resolveResultLevel('model.asr', value).name, name);
    assert.equal(resolveResultLevel('agent.asr', value).name, name);
  }
  for (const value of [0, 0.6, 0.85, 1]) assert.deepEqual(scanConfidenceResult({ confidence: value }), { value, level: null });
  for (const confidence of [undefined, null, NaN, Infinity, -1, 1.01, '0.9']) assert.deepEqual(scanConfidenceResult({ confidence }), { value: null, level: null });
});

test('启停、编辑和删除会改变扫描展示与导出等级，不改变记录严重度或人工状态', t => {
  useStorage(t);
  const { service, run } = fixture(), task = run(), results = service.results(task.id);
  const original = service.listFindings();
  const result = () => scanTaskResult(task, results, 'critical');
  assert.equal(result().level.name, '高占比');
  const rule = getResultLevelRule('result-scan-critical-severity');
  const updated = saveResultLevelRule({ ...rule, names: ['优先处置', '关注', '常规'] });
  assert.equal(result().level.name, '优先处置');
  assert.match(scanReportMarkdown(task, results), /严重漏洞占比：100\.0% · 优先处置/);
  assert.match(scanReportMarkdown(task, results), /高危漏洞占比：0\.0%/);
  const custom = saveResultLevelRule({ ...newResultLevelRule('scan.criticalSeverityRate'), name: '备用扫描规则' });
  assert.throws(() => toggleResultLevelRule(custom.id), /已有启用规则/);
  toggleResultLevelRule(updated.id);
  assert.equal(result().value, 1); assert.equal(result().level, null);
  assert.doesNotMatch(scanReportMarkdown(task, results), /优先处置/);
  toggleResultLevelRule(custom.id); assert.equal(result().level.ruleId, custom.id);
  deleteResultLevelRule(custom.id); assert.equal(result().level, null);
  assert.deepEqual(service.listFindings(), original);
});

test('待确认记录不进入占比，确认后进入分母，误报从分子与分母同时剔除', t => {
  useStorage(t);
  const { service, run } = fixture(), task = run();
  const metric = () => scanTaskResult(service.getTask(task.id), service.results(task.id), 'critical');
  assert.equal(task.candidates.length, 1); assert.equal(metric().value, 1); assert.equal(metric().confirmed, 1);
  service.decideCandidate(task.id, task.candidates[0].id, 'confirmed', '复核样例证据');
  assert.equal(metric().value, 0.5); assert.equal(metric().level.name, '中占比');
  const severe = service.results(task.id).find(item => item.severity === 'critical');
  service.rejectFinding(severe.findingId, '复核为误报');
  assert.equal(metric().confirmed, 1); assert.equal(metric().value, 0); assert.equal(metric().level.name, '低占比');
  service.rejectFinding(service.results(task.id)[0].findingId, '复核为误报');
  assert.equal(metric().value, null); assert.equal(metric().level, null);
});

test('各严重度独立计数且共用全部确认漏洞分母，严重不并入高危', t => {
  useStorage(t);
  const confirmed = ['critical', 'critical', 'high', 'medium', 'low', 'info'].map(severity => ({ severity }));
  const metrics = scanSeverityResults({ status: 'done' }, confirmed);
  assert.deepEqual(metrics.map(metric => metric.count), [2, 1, 1, 1]);
  assert.deepEqual(metrics.map(metric => metric.value), [2 / 6, 1 / 6, 1 / 6, 1 / 6]);
  assert.equal(scanTaskResult({ status: 'done' }, [{ severity: 'critical' }]).value, 0);
  for (const status of ['draft', 'running', 'stopped', 'error']) assert.ok(scanSeverityResults({ status }, confirmed).every(metric => metric.value === null && metric.level === null));
  assert.ok(scanSeverityResults({ status: 'done' }, []).every(metric => metric.value === null && metric.level === null));
});

test('无确认漏洞、草稿、运行中、异常及终止任务不产生整体等级', t => {
  useStorage(t);
  const { service, config, run } = fixture();
  const draft = service.saveDraft(config);
  const confirmed = [{ severity: 'critical' }];
  assert.equal(scanTaskResult(draft, confirmed).level, null);
  service.start(draft.id); assert.equal(scanTaskResult(service.getTask(draft.id), confirmed).value, null);
  service.stop(draft.id); assert.equal(scanTaskResult(service.getTask(draft.id), confirmed).value, null);
  assert.equal(scanTaskResult(run({ scenario: 'error' }), confirmed).value, null);
  const clean = run({ scenario: 'fixed' });
  assert.equal(scanTaskResult(clean, service.results(clean.id)).value, null);
  assert.match(scanReportMarkdown(clean, []), /高危漏洞占比：未评估/);
});
