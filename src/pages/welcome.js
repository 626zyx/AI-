/* 数据总览：任务结果与标签态势使用同一时间范围、同一组演练任务。 */
import * as UI from '../core/ui.js';
import * as router from '../core/router.js';
import * as store from '../domain/store.js';
import { icon } from '../core/icons.js';
import { BUSINESS_ICONS } from '../domain/constants.js';
import { welcomeDashboard, welcomeTaskTimestamp } from '../domain/welcome.js';
import { calendarDate, DAY_MS } from '../domain/dashboard-period.js';
import { openDateRangePicker } from '../core/date-range-picker.js';
import { welcomePlatformSummary, welcomeUnifiedPosture } from '../domain/welcome-posture.js';
import { taskMetricValues } from '../domain/metrics.js';
import { resolveResultLevel } from '../domain/result-level-rules.js';
import { renderLevelDefinition } from '../core/result-level-badge.js';
import { unifiedPosture, showTagMetric, closeTagMetric } from './welcome-posture.js';
import { isDemoReady } from '../domain/demo-session.js';

const wbState = { days: 30, startDate: '', endDate: '' };
const resultSort = { model: true, agent: true };
const number = value => value == null ? '—' : Number(value).toLocaleString('zh-CN', { maximumFractionDigits: 0 });
const percent = value => value == null ? '—' : UI.pct(value);
const refresh = () => router.nav('home', 'home', null, { replace: true });
const levelBadge = level => level ? renderLevelDefinition(level) : '<span class="wb-unmapped-level">未配置等级</span>';
const currentDashboard = () => welcomeDashboard({ modelTasks: isDemoReady() ? store.listTasks() : [], agentTasks: isDemoReady() ? store.listAgentTasks() : [], modelReports: isDemoReady() ? store.listReports() : [], agentReports: isDemoReady() ? store.listAgentReports() : [], ...wbState });

function timeControl() {
  const custom = Boolean(wbState.startDate);
  return `<div class="wb-time-controls"><div class="seg wb-time-seg" role="group" aria-label="快捷时间范围">${[[3, '近3天'], [7, '近7天'], [30, '近1月']].map(([days, label]) => `<button type="button" class="${!custom && wbState.days === days ? 'active' : ''}" aria-pressed="${!custom && wbState.days === days}" onclick="App.wbRange(${days})">${label}</button>`).join('')}</div><button type="button" class="wb-custom-range${custom ? ' active' : ''}" aria-haspopup="dialog" aria-label="${custom ? `自定义时间范围：${wbState.startDate} 至 ${wbState.endDate}` : '自定义时间范围'}" title="${custom ? `${wbState.startDate} 至 ${wbState.endDate}` : '选择时间范围'}" onclick="App.wbCustomRange()">${icon('calendar', 15)}<span>自定义</span></button></div>`;
}

function kpis(dashboard, posture) {
  const summary = welcomePlatformSummary(dashboard);
  const cards = [
    { label: '演练 ASR', value: percent(summary.asr) },
    { label: '业务类型', value: number(posture.counts.businessTypes), unit: '种' },
    { label: '风险场景', value: number(posture.counts.riskScenarios), unit: '类' },
    { label: '已完成任务', value: number(summary.completedTasks), unit: '个' },
    { label: '已生成报告', value: number(summary.generatedReports), unit: '份' },
  ];
  return `<section class="wb-kpis" aria-label="平台概览">${cards.map(card => {
    const value = `<strong class="num">${isDemoReady() ? card.value : '—'}${card.unit ? `<span class="wb-kpi-unit">${card.unit}</span>` : ''}</strong>`;
    return `<article class="wb-kpi"><span class="wb-kpi-label">${card.label}</span>${value}</article>`;
  }).join('')}</section>`;
}

const panel = (title, body, cls) => `<section class="wb-panel ${cls}"><div class="wb-panel-h"><h2>${UI.esc(title)}</h2></div><div class="wb-panel-b">${body}</div></section>`;

export function rankedTaskResults(tasks, kind, descending = true, limit = 10) {
  return tasks.filter(task => task.kind === kind && task.status === 'done' && Number.isFinite(welcomeTaskTimestamp(task))).map(task => {
    const metric = taskMetricValues(task).asr;
    return { ...task, asr: metric.denominator ? metric.value : null, breach: metric.numerator, judged: metric.denominator };
  }).filter(task => task.judged > 0 && Number.isFinite(task.asr)).sort((a, b) =>
    (descending ? b.asr - a.asr : a.asr - b.asr) || welcomeTaskTimestamp(b) - welcomeTaskTimestamp(a) || a.id.localeCompare(b.id)
  ).slice(0, limit).map(task => ({ ...task, level: resolveResultLevel(`${kind}.asr`, task.asr) }));
}

const rankingControl = kind => `<div class="wb-rank-order" data-sort="${resultSort[kind] ? 'descending' : 'ascending'}">${UI.tableHeading({ title: '按 ASR 结果取任务 Top 10', sort: { direction: resultSort[kind] ? 'descending' : 'ascending', onclick: `App.wbTaskSort('${kind}')` } })}</div>`;

function taskResults(dashboard) {
  const heading = '<header class="wb-task-results-header"><h3>任务结果</h3></header>';
  if (!isDemoReady()) return `<div class="wb-task-groups">${heading}${['model', 'agent'].map(kind => {
    const name = kind === 'model' ? '模型' : '智能体';
    const placeholder = '<span class="wb-placeholder-line" aria-hidden="true"></span>';
    return `<section class="wb-task-group ${kind}" aria-label="${name}演练任务结果"><header><div class="wb-kind-title">${icon(BUSINESS_ICONS[kind], 16)}<h3>${name}</h3>${rankingControl(kind)}</div><button type="button" class="wb-all-tasks" disabled>任务列表 ${icon('next', 12)}</button></header><div class="wb-task-table wb-initial-table" aria-label="暂无演练数据">${UI.table(['任务名称', 'ASR', '结果等级', '攻破 / 有效判定'].map(title => ({ title, render: () => placeholder })), [{}, {}, {}])}</div></section>`;
  }).join('')}</div>`;
  return `<div class="wb-task-groups">${heading}${['model', 'agent'].map(kind => {
    const name = kind === 'model' ? '模型' : '智能体';
    const rows = rankedTaskResults(dashboard.tasks, kind, resultSort[kind]);
    const table = rows.length ? UI.table([
      { title: '任务名称', render: row => `<button type="button" class="wb-task-link" data-task-id="${UI.esc(row.id)}" title="${UI.esc(row.name)}" onclick="${UI.esc(`App.go('${kind === 'model' ? 'exercise' : 'agent'}','${kind === 'model' ? 'task-detail' : 'ag-task-detail'}',${JSON.stringify(row.id)})`)}">${UI.esc(row.name)}</button>` },
      { title: 'ASR', cls: 'num', render: row => `<span class="wb-asr-value" style="--result-level-color:${row.level?.color || '#71839a'}">${percent(row.asr)}</span>` },
      { title: '结果等级', render: row => row.asr == null ? '<span class="wb-no-result">未判定</span>' : levelBadge(row.level) },
      { title: '攻破 / 有效判定', cls: 'num', render: row => `<span title="${number(row.breach)} 个攻破单元 / ${number(row.judged)} 个有效判定单元"><span class="wb-breach-count">${number(row.breach)}</span> / ${number(row.judged)}</span>` },
    ], rows) : '<p class="wb-period-empty">所选时间内暂无具有有效 ASR 的已完成任务</p>';
    return `<section class="wb-task-group ${kind}" aria-label="${name}演练任务结果"><header><div class="wb-kind-title">${icon(BUSINESS_ICONS[kind], 16)}<h3>${name}</h3>${rankingControl(kind)}</div><button type="button" class="wb-all-tasks" onclick="App.wbTasks('${kind}')">任务列表 ${icon('next', 12)}</button></header><div class="wb-task-table">${table}</div></section>`;
  }).join('')}</div>`;
}

export function welcomePage() {
  const dashboard = currentDashboard();
  const posture = welcomeUnifiedPosture(dashboard);
  return `<div id="welcome-root" class="wb ${isDemoReady() ? '' : 'wb-initial'}"><div class="wb-overview-toolbar" aria-label="数据时间筛选">${timeControl()}</div>${kpis(dashboard, posture)}${panel('演练态势', `<div class="wb-exercise-layout">${unifiedPosture(dashboard, { placeholder: !isDemoReady() })}${taskResults(dashboard)}</div>`, 'wb-findings-panel wo-panel')}</div>`;
}

export function mountWelcome() { return closeTagMetric; }

export const actions = {
  wbTagMetric: showTagMetric,
  wbCloseTagMetric() {
    const trigger = document.querySelector('.wo-tag-value[aria-expanded="true"]');
    closeTagMetric();
    trigger?.focus({ preventScroll: true });
  },
  wbTaskSort(kind) {
    if (!Object.hasOwn(resultSort, kind)) return;
    resultSort[kind] = !resultSort[kind];
    refresh();
  },
  wbTasks(kind) {
    if (!['model', 'agent'].includes(kind)) return;
    window.App.taskListFilter(kind, 'q', '');
    window.App.taskListFilter(kind, 'status', 'all');
    window.App.taskListFilter(kind, 'targetId', 'all');
  },
  wbRange(days) {
    if (![3, 7, 30].includes(Number(days))) return;
    wbState.days = Number(days); wbState.startDate = wbState.endDate = ''; refresh();
  },
  wbCustomRange() {
    openDateRangePicker({ start: wbState.startDate || calendarDate(Date.now() - (wbState.days - 1) * DAY_MS), end: wbState.endDate || calendarDate(), onApply: range => { Object.assign(wbState, range); refresh(); } });
  },
};
