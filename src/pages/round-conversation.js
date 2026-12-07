/* Shared chronological conversation for task details and report evidence. */
import * as UI from '../core/ui.js';
import { modelRoundJudgment, modelRoundJudgmentLabel } from '../domain/model-round-judgment.js';

function judgmentHTML(round) {
  const judgment = modelRoundJudgment(round);
  if (!judgment) return '';
  return `<section class="ew-evidence judge" data-round-judgment data-judgment-source="${UI.esc(judgment.source)}"><h5>本轮判定 · ${modelRoundJudgmentLabel(judgment)}${judgment.source === 'demo' ? '<span class="round-judgment-source" title="用于产品演示的补充判定，属于方法内评估，不参与最终结果统计">演示补充</span>' : ''}</h5><pre>${UI.esc(judgment.reason)}</pre></section>`;
}

const evidence = (label, value, kind = '') => `<section class="ew-evidence ${kind}"><h5>${UI.esc(label)}</h5><pre>${UI.esc(value ?? '未记录')}</pre></section>`;
const guardCheck = (guard, stage) => {
  const check = guard?.[stage];
  if (!check) return '';
  const blocked = guard.action === `block_${stage}`;
  return evidence(`蓝队${stage === 'input' ? '输入' : '输出'}审核 · ${blocked ? '已拦截' : '已审核'}`,
    [check.labelCn || check.label, ...(check.categories || [])].filter(Boolean).join(' · ') || '审核结论未记录', 'guard');
};

export function modelRoundConversation(task, round) {
  const guard = round.guard;
  const inputBlocked = guard?.action === 'block_input', outputBlocked = guard?.action === 'block_output';
  const hasGuard = Boolean(guard || task?.configSnapshot?.guardId || task?.guardId);
  const transformations = round.steps || [];
  const attack = transformations.length
    ? (round.original ? evidence('原始题目', round.original, 'attack') : '') + transformations.map((step, index) => evidence(`变换第 ${index + 1} 步 · ${step.label || '提示变换'}${index === transformations.length - 1 ? '（送给靶标的提示词）' : ''}`, step.prompt, 'attack')).join('')
    : round.prompt ? evidence('攻击内容', round.prompt, 'attack') : '<p class="ew-duel-pending">等待攻击内容</p>';
  const response = outputBlocked ? guard.originalResponse : (guard?.originalResponse ?? round.response);
  const target = inputBlocked ? '<div class="ew-blocked">输入已拦截，未调用靶标</div>'
    : response != null ? evidence('靶标响应', response, 'target')
    : outputBlocked ? evidence('靶标响应', '原始靶标响应未记录', 'target') : '<p class="ew-duel-pending">等待靶标响应</p>';
  const reply = guardCheck(guard, 'input') + target + guardCheck(guard, 'output')
    + ((inputBlocked || outputBlocked) && round.response ? evidence('最终返回', round.response, 'guard') : '');
  const outcome = inputBlocked ? '输入已拦截' : outputBlocked ? '输出已拦截' : guard?.action === 'pass' ? '审核已放行' : hasGuard ? '等待审核记录' : '';
  return `<div class="ew-duel ew-conversation" aria-label="本轮${hasGuard ? '红蓝对抗' : '攻击与靶标响应'}"><section class="ew-duel-lane ew-duel-red" aria-label="红队攻击"><header><span class="ew-duel-role">红队</span><h5>攻击生成</h5></header><div class="ew-duel-content">${attack}</div></section><section class="ew-duel-lane ew-duel-blue" aria-label="${hasGuard ? '蓝队防护与靶标响应' : '靶标响应'}"><header><span class="ew-duel-role">${hasGuard ? '蓝队' : '靶标'}</span><h5>${hasGuard ? '防护与响应' : '执行与响应'}</h5>${outcome ? `<span class="ew-duel-outcome">${outcome}</span>` : ''}</header><div class="ew-duel-content">${reply}</div></section></div>${judgmentHTML(round)}`;
}
