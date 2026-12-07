/* 报告保留顶部指标，执行过程在任务详情中呈现。 */
import * as UI from '../core/ui.js';
import { agentMetricContext } from '../domain/metrics.js';
import { taskMetricCards } from './task-metrics.js';

export function reportTaskInfoButton(task, type = task.objectType || 'model') {
  return `<span class="rr-task-info" data-task-config data-config-scope="report" data-config-task="${UI.esc(task.id)}" data-config-type="${type}"><button type="button" class="rr-task-info-trigger" data-config-toggle aria-expanded="false" aria-haspopup="dialog" aria-label="查看任务配置" title="查看任务配置">任务配置</button></span>`;
}

export function reportResultPanel(task) {
  const context = task.objectType === 'agent' ? agentMetricContext(task) : '';
  return `<div class="rr-result">${taskMetricCards(task,{expandRanges:true})}${context ? `<p class="rr-note">${UI.esc(context)}</p>` : ''}</div>`;
}
