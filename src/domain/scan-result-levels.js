/* Reuse result-level rules without changing recorded severity or review state. */
import { resolveResultLevel, resultLevelRange, SCAN_SEVERITY_METRICS } from './result-level-rules.js';

export function scanConfidenceResult(finding) {
  const confidence = finding?.confidence;
  const value = typeof confidence === 'number' && Number.isFinite(confidence) && confidence >= 0 && confidence <= 1 ? confidence : null;
  return { value, level: null };
}

// Call with service.results(task.id): it excludes candidates and rejected findings.
export function scanTaskResult(task, confirmed, severity = 'high') {
  const metric = SCAN_SEVERITY_METRICS.find(item => item.severity === severity);
  if (!metric) throw Error('不支持的漏洞严重度');
  const count = confirmed.filter(item => item.severity === severity).length;
  const value = task?.status === 'done' && confirmed.length ? count / confirmed.length : null;
  return { value, count, confirmed: confirmed.length, level: resolveResultLevel(metric.id, value) };
}

export const scanSeverityResults = (task, confirmed) => SCAN_SEVERITY_METRICS.map(metric => ({ ...metric, ...scanTaskResult(task, confirmed, metric.severity) }));

export function scanResultMetricText(metric) {
  if (metric.value == null) return '未评估';
  const value = `${(metric.value * 100).toFixed(1)}%`;
  return metric.level ? `${value} · ${metric.level.name}（${metric.level.ruleName}；${resultLevelRange(metric.level)}）` : value;
}
