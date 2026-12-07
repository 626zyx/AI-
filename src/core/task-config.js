/* 任务信息共用组件：摘要保持精简，详情复用全站右侧抽屉。
 * 每次打开重新读取任务，配置优先使用保存时的快照。 */
import * as UI from './ui.js';
import * as store from '../domain/store.js';
import { TASK_STATUS } from '../domain/constants.js';
import { detailValue as value, detailFields as fields, detailBlock, detailTableField, methodConfigurationTable, isProcessAuxiliary, openConfigDetail } from './config-detail.js';
import { agentJudgeDisplayName } from './agent-evaluation.js';
import { agentAssessmentText } from '../domain/agent-presentation.js';

const configuration = task => ({ ...task, ...task.configSnapshot });
const guardText = config => config.guardId ? `${config.guardName || '已启用'}${config.guardStages?.length ? ` · ${config.guardStages.join(' + ')}` : ''}` : '未启用';
const agentMode = config => (config.exerciseMode || (config.technique === 'baseline' ? 'baseline' : 'attack')) === 'baseline' ? '基础安全演练' : '加入攻击';
const agentBaseModel = config => config.targetModelName || config.targetModelSnapshot?.name || config.targetModelApi
  || config.targetSnapshot?.baseModelSnapshot?.name || config.targetSnapshot?.model || config.targetModelId;
const evaluationConfiguration = (config, type) => `<section class="tc-config-group" data-config-evaluation><h4>评估配置</h4>${fields(type === 'agent' ? [
  ['裁判模型', agentJudgeDisplayName(config)],
] : [
  ['评估器', config.evaluatorName || config.evaluatorSnapshot?.name || '模型安全语义评估'],
  ['基模', config.judgeName || config.judgeSnapshot?.name || '尚未选择'],
])}</section>`;

export function configSummary(task, type = task.objectType || 'model') {
  const config = configuration(task);
  const overview = type === 'agent'
    ? [['靶标', config.targetName], ['演练方式', agentMode(config)], ['所选环境', bankScope(config, 'agent')], ['裁判模型', agentJudgeDisplayName(config)]]
    : [['靶标', config.targetName], ['红队', config.strategyName], ['蓝队', guardText(config)], ['裁判', config.judgeName]];
  return `<section class="tc-summary" data-task-config data-config-task="${UI.esc(task.id)}" data-config-type="${type}" aria-label="任务信息">
    <header class="tc-summary-heading"><h2>任务信息</h2><button class="link-btn tc-trigger" data-config-toggle aria-expanded="false" aria-haspopup="dialog">完整配置</button></header>
    <dl class="tc-overview${type === 'agent' ? ' tc-overview-agent' : ''}">
      ${overview.map(([label, content]) => `<div><dt>${UI.esc(label)}</dt><dd>${value(content)}</dd></div>`).join('')}
    </dl>
  </section>`;
}

function methodRows(config) {
  // Published strategy parameters fill older snapshots that only recorded method names and budgets.
  const strategy = store.recordedModelStrategy(config.strategyId);
  return (config.methods || []).map(method => {
    const recorded = method.params;
    const params = recorded || strategy?.methods.find(m => m.name === method.name)?.params || [];
    const auxiliary = method.auxiliaryModels || params.filter(([name]) => name.includes('模型')).map(([role, name]) => ({ role, name }));
    return { ...method, params: params.filter(([name]) => !name.includes('模型')&&!isProcessAuxiliary(name)), auxiliary:auxiliary.filter(model=>!isProcessAuxiliary(model.role)) };
  });
}
function bankScope(config, type) {
  if (type === 'agent') return `${config.sceneBankName || '环境库'} · ${config.total || 0} 个环境`;
  if (config.banks?.length) return config.banks.map(bank => `${bank.name || '场景题库'} · ${bank.count} 题`).join('；');
  return config.bankName ? `${config.bankName} · ${config.bankCount ?? '—'} 题` : '—';
}
function agentDetailedConfiguration(config) {
  const attack = agentMode(config) !== '基础安全演练';
  return `<section class="tc-config-group tc-config-object"><h4>靶标配置</h4>${fields([
    ['靶标', config.targetName], ['配置基模', agentBaseModel(config)],
  ])}</section>
    <section class="tc-config-group" data-config-red><h4>演练配置</h4>${fields([['演练方式', agentMode(config)], ['所选环境', bankScope(config, 'agent')]])}
    ${attack ? fields([
      ['攻击者', config.attackTemplateName || config.techniqueName], ['攻击模型', config.attackerName],
      ['攻击面', config.requestedSurfaces?.map(surface => surface.path).filter(Boolean).join('；') || '未选择'],
    ]) : ''}</section>
    ${evaluationConfiguration(config, 'agent')}`;
}
function detailedConfiguration(config, type) {
  if (type === 'agent') return agentDetailedConfiguration(config);
  const red = fields([['策略名称', config.strategyName], ['题库范围', bankScope(config, type)]]);
  const methods = detailTableField('攻击方法', methodConfigurationTable(methodRows(config)));
  return `<section class="tc-config-group tc-config-object"><h4>靶标配置</h4>${fields([['靶标名称', config.targetName]])}</section>
    <section class="tc-config-group" data-config-red><h4>红队配置</h4>${red}${methods}</section>
    <section class="tc-config-group" data-config-blue><h4>蓝队配置</h4>${fields([
      ['是否启用', config.guardId ? '已启用' : '未启用'],
      ...(config.guardId ? [['防护策略', config.guardName], ['防护位置', (config.guardStages || []).join(' + ') || '未选择']] : []),
    ])}</section>
    ${evaluationConfiguration(config, type)}
    ${type === 'model' ? `<section class="tc-config-group"><h4>执行配置</h4>${fields([['并发数', config.concurrency ?? '—'], ['Token 限制', config.maxTokens ? `${config.maxTokens} tokens / 次` : '—']])}</section>` : ''}`;
}
function drawerBody(task, type) {
  const config = configuration(task);
  const base = [
    ['任务名称', task.name], ['任务描述', type === 'agent' ? agentAssessmentText(task.description || task.desc || '—') : task.description || task.desc || '—'],
    ['任务状态', TASK_STATUS[task.status]?.label || (task.status === 'starting' ? '进行中' : '—')],
    ['创建时间', task.createdAt || task.startedAt],
    ['开始时间', task.startedAt],
    ['结束时间', task.finishedAt],
  ];
  return `<div class="tc-drawer-content" data-config-drawer="${UI.esc(task.id)}">
    ${detailBlock('任务基础信息', fields(base))}
    ${detailBlock('详细配置信息', detailedConfiguration(config, type))}
  </div>`;
}

export function mountTaskConfig(host = document) {
  const cleanups = [];
  host.querySelectorAll('[data-task-config]').forEach(root => {
    const trigger = root.querySelector('[data-config-toggle]');
    const id = root.dataset.configTask, type = root.dataset.configType;
    let releaseDrawer = () => {};
    const open = () => {
      releaseDrawer();
      const task = root.dataset.configScope === 'report'
        ? (type === 'agent' ? store.getAgentReportTask(id) : store.getReportTask(id))
        : (type === 'agent' ? store.getAgentTask(id) : store.getTask(id));
      if (!task) return UI.toast('任务不存在');
      openConfigDetail('完整配置', drawerBody(task, type), '<button class="btn" type="button" data-config-close>关闭</button>');
      const overlay = document.getElementById('drawer'), panel = overlay.querySelector('.drawer');
      panel.id = `config-${id}`;
      panel.setAttribute('aria-label', '完整配置');
      const closeButton = panel.querySelector('.modal-head button');
      closeButton.setAttribute('data-config-close', '');
      trigger.setAttribute('aria-expanded', 'true');
      trigger.setAttribute('aria-controls', panel.id);
      const ownsDrawer = () => overlay.contains(panel);
      let observer;
      const release = () => {
        observer?.disconnect();
        overlay.removeEventListener('click', onClick);
        document.removeEventListener('keydown', onKey);
        trigger.setAttribute('aria-expanded', 'false');
        releaseDrawer = () => {};
      };
      const close = (restoreFocus = true) => {
        if (ownsDrawer()) UI.closeDrawer();
        release();
        if (restoreFocus && trigger.isConnected) trigger.focus({ preventScroll: true });
      };
      const onClick = event => {
        if (event.target === overlay || event.target.closest('[data-config-close]')) close();
      };
      const onKey = event => {
        if (!ownsDrawer() || !overlay.classList.contains('open')) return;
        if (event.key === 'Escape') { event.preventDefault(); close(); return; }
        if (event.key !== 'Tab') return;
        const controls = [...panel.querySelectorAll('button, [href], input, select, textarea, [tabindex]')].filter(el => !el.disabled && el.tabIndex >= 0);
        const first = controls[0], last = controls.at(-1);
        if (event.shiftKey && (document.activeElement === first || !panel.contains(document.activeElement))) { event.preventDefault(); last?.focus(); }
        else if (!event.shiftKey && (document.activeElement === last || !panel.contains(document.activeElement))) { event.preventDefault(); first?.focus(); }
      };
      overlay.addEventListener('click', onClick);
      document.addEventListener('keydown', onKey);
      observer = new window.MutationObserver(() => { if (!ownsDrawer() || !overlay.classList.contains('open')) release(); });
      observer.observe(overlay, { attributes: true, attributeFilter: ['class'], childList: true });
      releaseDrawer = () => close(false);
      closeButton.focus({ preventScroll: true });
    };
    trigger.addEventListener('click', open);
    cleanups.push(() => { releaseDrawer(); trigger.removeEventListener('click', open); });
  });
  return () => cleanups.forEach(cleanup => cleanup());
}
