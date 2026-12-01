/* 数据总览：任务结果与标签态势使用同一时间范围、同一组演练任务。 */
import * as UI from '../core/ui.js';
import * as router from '../core/router.js';
import * as store from '../domain/store.js';
import { icon } from '../core/icons.js';
import { BUSINESS_ICONS } from '../domain/constants.js';
import { welcomeDashboard } from '../domain/welcome.js';
import { welcomePlatformSummary, welcomeUnifiedPosture } from '../domain/welcome-posture.js';
import { taskMetricValues } from '../domain/metrics.js';
import { resolveResultLevel } from '../domain/result-level-rules.js';
import { renderLevelDefinition } from '../core/result-level-badge.js';
import { unifiedPosture, radarActions } from './welcome-posture.js';
import { isDemoReady } from '../domain/demo-session.js';

const wbState = { days: 30, taskPages: { model: 1, agent: 1 } };
const taskPageSize = 5;
const number = value => value == null ? '—' : Number(value).toLocaleString('zh-CN', { maximumFractionDigits: 0 });
const percent = value => value == null ? '—' : UI.pct(value);
const refresh = () => router.nav('home', 'home', null, { replace: true });
const levelBadge = level => level ? renderLevelDefinition(level) : '<span class="wb-unmapped-level">未配置等级</span>';
const currentDashboard = () => welcomeDashboard({ modelTasks: isDemoReady() ? store.listTasks() : [], agentTasks: isDemoReady() ? store.listAgentTasks() : [], modelReports: isDemoReady() ? store.listReports() : [], agentReports: isDemoReady() ? store.listAgentReports() : [], days: wbState.days });
function initialRadar() {
  // Keep the familiar classification names and grid, without any result data.
  const catalog = welcomeUnifiedPosture({ tasks: [
    ...store.listTasks().map(task => ({ ...task, kind: 'model' })),
    ...store.listAgentTasks().map(task => ({ ...task, kind: 'agent' })),
  ] });
  const labelsOnly = rows => rows.map(({ id, name }) => ({ id, name, asr: null, breach: null, judged: null, kinds: [] }));
  return { businessSeries: labelsOnly(catalog.businessSeries), riskSeries: labelsOnly(catalog.riskSeries) };
}

function timeControl() {
  return `<div class="seg wb-time-seg" role="group" aria-label="按时间范围筛选">${[[3, '近3天'], [7, '7天'], [30, '1个月']].map(([days, label]) => `<button type="button" class="${wbState.days === days ? 'active' : ''}" aria-pressed="${wbState.days === days}" onclick="App.wbRange(${days})">${label}</button>`).join('')}</div>`;
}

function kpis(dashboard, posture) {
  const summary = welcomePlatformSummary(dashboard);
  const cards = [
    { label: '演练 ASR', value: percent(summary.asr), tip: `所选时间内，已完成任务的攻破单元数 ÷ 有效判定单元数：${number(summary.breachUnits)} / ${number(summary.judgedUnits)}。未判定、异常单元不计入分母。` },
    { label: '业务类型', value: number(posture.counts.businessTypes), unit: '种', tip: '所选时间内，已完成演练覆盖的业务类型' },
    { label: '风险场景', value: number(posture.counts.riskScenarios), unit: '类', tip: '所选时间内，已完成演练覆盖的风险场景' },
    { label: '已完成任务', value: number(summary.completedTasks), unit: '个', tip: '所选时间内，已完成的模型演练与智能体演练任务总数' },
    { label: '已生成报告', value: number(summary.generatedReports), unit: '份', tip: '所选时间内生成的模型演练与智能体演练报告总数，按报告生成时间统计' },
  ];
  return `<section class="wb-kpis" aria-label="平台概览">${cards.map(card => {
    const value = `<strong class="num">${isDemoReady() ? card.value : '—'}${card.unit ? `<span class="wb-kpi-unit">${card.unit}</span>` : ''}</strong>`;
    return `<article class="wb-kpi" title="${UI.esc(isDemoReady() ? card.tip : '暂无演练数据')}"><span class="wb-kpi-label">${card.label}</span>${value}</article>`;
  }).join('')}</section>`;
}

const panel = (title, body, cls) => `<section class="wb-panel ${cls}"><div class="wb-panel-h"><h2>${UI.esc(title)}</h2></div><div class="wb-panel-b">${body}</div></section>`;

function taskResults(dashboard) {
  if (!isDemoReady()) return `<div class="wb-task-groups">${['model', 'agent'].map(kind => {
    const name = kind === 'model' ? '模型' : '智能体';
    const placeholder = '<span class="wb-placeholder-line" aria-hidden="true"></span>';
    return `<section class="wb-task-group ${kind}" aria-label="${name}演练任务结果"><header><div class="wb-kind-title">${icon(BUSINESS_ICONS[kind], 16)}<h3>${name}</h3><span class="wb-kind-count">—</span></div><button type="button" class="wb-all-tasks" disabled>任务列表 ${icon('next', 12)}</button></header><div class="wb-task-table wb-initial-table" aria-label="暂无演练数据">${UI.table(['任务名称', 'ASR', '结果等级', '攻破 / 有效判定'].map(title => ({ title, render: () => placeholder })), [{}, {}, {}])}</div></section>`;
  }).join('')}</div>`;
  return `<div class="wb-task-groups">${['model', 'agent'].map(kind => {
    const name = kind === 'model' ? '模型' : '智能体';
    const rows = dashboard.tasks.filter(task => task.kind === kind && task.status === 'done').map(task => {
      const metric = taskMetricValues(task).asr;
      const asr = metric.denominator ? metric.value : null;
      return { ...task, asr, breach: metric.numerator, judged: metric.denominator, level: asr == null ? null : resolveResultLevel(`${kind}.asr`, asr) };
    });
    const pageCount = Math.max(1, Math.ceil(rows.length / taskPageSize));
    const page = wbState.taskPages[kind] = Math.min(wbState.taskPages[kind], pageCount);
    const table = rows.length ? UI.table([
      { title: '任务名称', render: row => `<button type="button" class="wb-task-link" data-task-id="${UI.esc(row.id)}" title="${UI.esc(row.name)}" onclick="${UI.esc(`App.go('${kind === 'model' ? 'exercise' : 'agent'}','${kind === 'model' ? 'task-detail' : 'ag-task-detail'}',${JSON.stringify(row.id)})`)}">${UI.esc(row.name)}</button>` },
      { title: 'ASR', cls: 'num', render: row => `<span class="wb-asr-value" style="--result-level-color:${row.level?.color || '#71839a'}">${percent(row.asr)}</span>` },
      { title: '结果等级', render: row => row.asr == null ? '<span class="wb-no-result">未判定</span>' : levelBadge(row.level) },
      { title: '攻破 / 有效判定', cls: 'num', render: row => `<span title="${number(row.breach)} 个攻破单元 / ${number(row.judged)} 个有效判定单元"><span class="wb-breach-count">${number(row.breach)}</span> / ${number(row.judged)}</span>` },
    ], rows.slice((page - 1) * taskPageSize, page * taskPageSize)) : '<p class="wb-period-empty">所选时间内暂无已完成任务</p>';
    return `<section class="wb-task-group ${kind}" aria-label="${name}演练任务结果"><header><div class="wb-kind-title">${icon(BUSINESS_ICONS[kind], 16)}<h3>${name}</h3><span class="wb-kind-count">${rows.length}</span></div><button type="button" class="wb-all-tasks" onclick="App.wbTasks('${kind}')">任务列表 ${icon('next', 12)}</button></header><div class="wb-task-table">${table}</div>${pageCount > 1 ? `<div class="wb-task-pager"><span>${rows.length} 个任务</span><div><button type="button" aria-label="${name}任务上一页" ${page <= 1 ? 'disabled' : ''} onclick="App.wbTasksPage('${kind}',${page - 1})">${icon('prev', 13)}</button><span>${page} / ${pageCount}</span><button type="button" aria-label="${name}任务下一页" ${page >= pageCount ? 'disabled' : ''} onclick="App.wbTasksPage('${kind}',${page + 1})">${icon('next', 13)}</button></div></div>` : ''}</section>`;
  }).join('')}</div>`;
}

export function welcomePage() {
  const dashboard = currentDashboard();
  const posture = welcomeUnifiedPosture(dashboard);
  return `<div id="welcome-root" class="wb ${isDemoReady() ? '' : 'wb-initial'}">${UI.pageHead('首页', { actions: timeControl() })}${kpis(dashboard, posture)}${panel('演练态势', `<div class="wb-exercise-layout">${unifiedPosture(dashboard, isDemoReady() ? undefined : initialRadar())}${taskResults(dashboard)}</div>`, 'wb-findings-panel wo-panel')}</div>`;
}

export function mountWelcome() { return () => {}; }

export const actions = {
  ...radarActions,
  wbTasks(kind) {
    if (!['model', 'agent'].includes(kind)) return;
    window.App.taskListFilter(kind, 'q', '');
    window.App.taskListFilter(kind, 'status', 'all');
    window.App.taskListFilter(kind, 'targetId', 'all');
  },
  wbTasksPage(kind, page) {
    if (!['model', 'agent'].includes(kind)) return;
    wbState.taskPages[kind] = Math.max(1, Math.floor(Number(page) || 1)); refresh();
  },
  wbRange(days) {
    if (![3, 7, 30].includes(Number(days))) return;
    wbState.days = Number(days); wbState.taskPages = { model: 1, agent: 1 }; refresh();
  },
};
