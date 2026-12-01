/* 报告保留顶部指标，执行过程在任务详情中呈现。 */
import * as UI from '../core/ui.js';
import { agentMetricDefinition } from '../domain/metrics.js';
import { taskMetricCards } from './task-metrics.js';

export function reportTaskInfoButton(task, type = task.objectType || 'model') {
  return `<span class="rr-task-info" data-task-config data-config-task="${UI.esc(task.id)}" data-config-type="${type}"><button type="button" class="rr-task-info-trigger" data-config-toggle aria-expanded="false" aria-haspopup="dialog" aria-label="查看任务配置" title="查看任务配置">任务配置</button></span>`;
}

export function reportResultPanel(task) {
  const definition = task.objectType === 'agent' ? agentMetricDefinition(task) : '攻击成功率（ASR）= 最终判定为攻破的单元数 ÷ 有效判定单元数。未判定与异常不计入分母。';
  return `<div class="rr-result">${taskMetricCards(task,{expandRanges:true})}<p class="rr-note">${UI.esc(definition)}</p></div>`;
}
