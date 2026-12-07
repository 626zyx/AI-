import * as UI from './ui.js';
import { createSandboxValidation } from '../domain/sandbox-validation.js';

// Keep saved model-validation reports in the current presentation without changing their evidence.
function modelValidationPresentation(report) {
  if (!report.steps.some(step => step.id === 'result' && step.detail?.startsWith('模拟完成 1 道题目'))) return report;
  const messages = new Map();
  const steps = report.steps.map(step => {
    if (!['running', 'passed'].includes(step.state)) return step;
    let detail = step.detail;
    if (step.id === 'method-0') detail = detail.replace(' 模拟生成 1 轮攻击', ' 生成 1 轮攻击');
    else if (['target', 'judge', 'result', 'guard-输入', 'guard-输出'].includes(step.id)) detail = detail.replace(/^模拟 ?/, '');
    messages.set(`${step.name}：${step.detail}`, `${step.name}：${detail}`);
    return { ...step, detail };
  });
  return { ...report, steps, logs: report.logs.map(log => ({ ...log, message: messages.get(log.message) ?? log.message })) };
}

export function sandboxValidationPanel(value, { kind = value?.kind || 'target', title = '沙箱验证', onRun = '', onRetry = onRun, stale = false, expanded = false } = {}) {
  const model = kind === 'model-preflight';
  const report = model && value ? modelValidationPresentation(value) : value || createSandboxValidation(kind), running = report.state === 'running';
  const status = stale ? '配置已变更，需重新验证' : ({ idle: '尚未验证', running: model ? '验证中' : '模拟验证中', passed: model ? '验证通过' : '演示验证通过', failed: '验证未通过' })[report.state];
  const groups = [...new Set(report.steps.map(step => step.phase))];
  const completed = report.steps.filter(step => ['passed', 'failed', 'skipped'].includes(step.state)).length;
  const progress = report.steps.length ? Math.round(completed / report.steps.length * 100) : 0;
  return `<section class="sv-panel" aria-label="${UI.esc(title)}"><header><div><h3>${UI.esc(title)}</h3>${model ? '' : '<span class="sv-demo">演示验证 · 模拟过程</span>'}</div><span class="sv-status ${stale ? 'stale' : report.state}" role="status">${UI.esc(status)}</span></header>
    ${model ? '' : '<p class="sv-disclosure">静态检查依据当前配置；运行步骤为演示模拟，未实际启动容器或调用模型。</p>'}
    ${expanded ? `<div class="sv-progress-heading"><span>${model ? '执行进度' : '模拟执行进度'}</span><span>${progress}%</span></div><div class="sv-progress" role="progressbar" aria-label="${model ? '验证进度' : '模拟验证进度'}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${progress}"><span style="width:${progress}%"></span></div>` : ''}
    <details class="sv-step-details" ${expanded || report.state !== 'passed' || stale ? 'open' : ''}><summary>验证步骤 · ${report.steps.filter(step => step.state === 'passed').length} / ${report.steps.length} 已通过</summary><div class="sv-phases">${groups.map(phase => `<section>${groups.length > 1 ? `<h4>${UI.esc(phase)}</h4>` : ''}<ol>${report.steps.filter(step => step.phase === phase).map(step => `<li class="${stale ? 'stale' : step.state}"><span class="sv-step-icon" aria-hidden="true">${({ pending: '·', running: '…', passed: '✓', failed: '!', skipped: '–' })[step.state]}</span><div><strong>${UI.esc(step.name)}</strong>${step.state === 'pending' ? '' : `<p>${UI.esc(step.detail)}</p>`}${step.remedy ? `<p class="sv-remedy">修复建议：${UI.esc(step.remedy)}</p>` : ''}</div></li>`).join('')}</ol></section>`).join('')}</div></details>
    ${report.logs.length ? `<details class="sv-logs" ${expanded || report.state === 'failed' ? 'open' : ''}><summary>验证日志（${report.logs.length}）</summary><ol>${report.logs.map(log => `<li>${UI.esc(log.message)}</li>`).join('')}</ol></details>` : ''}
    <footer>${onRun ? `<button type="button" class="btn${report.state === 'passed' && !stale ? '' : ' primary'}" onclick="${UI.esc(report.state === 'idle' ? onRun : onRetry)}" ${running ? 'disabled' : ''}>${running ? '验证中…' : report.state === 'idle' ? '开始验证' : '重新验证'}</button>` : ''}</footer></section>`;
}
