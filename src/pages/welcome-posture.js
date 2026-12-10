/* Homepage tag rankings: each dimension uses its own covered, judged units. */
import * as UI from '../core/ui.js';
import { welcomeUnifiedPosture } from '../domain/welcome-posture.js';

const pct = value => value == null ? '—' : UI.pct(value);
const num = value => Number(value || 0).toLocaleString('zh-CN');
const dimensions = { business: '业务类型', risk: '风险场景' };
let metricRows = {};
let activeMetric = null;

export function closeTagMetric() {
  if (!activeMetric) return;
  const { panel, trigger, events } = activeMetric;
  activeMetric = null;
  events.abort();
  trigger.setAttribute('aria-expanded', 'false');
  trigger.removeAttribute('aria-controls');
  panel.remove();
}

export function showTagMetric(event, dimension, index) {
  const trigger = event.currentTarget;
  const same = activeMetric?.trigger === trigger;
  closeTagMetric();
  const row = metricRows[dimension]?.[index];
  if (same || !row) return;
  const panel = document.createElement('section');
  panel.id = 'home-tag-metric';
  panel.className = 'wo-tag-metric-popover';
  panel.setAttribute('popover', 'auto');
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-labelledby', 'home-tag-metric-title');
  panel.innerHTML = `<header><h4 id="home-tag-metric-title">${UI.esc(row.name)}</h4><button type="button" aria-label="关闭" onclick="App.wbCloseTagMetric()">×</button></header>
    <p class="wo-metric-equation">${num(row.breach)} ÷ ${num(row.judged)} × 100% = <strong>${pct(row.asr)}</strong></p>
    <p>已攻破单元数 <b>${num(row.breach)}</b> ÷ 有效判定单元数 <b>${num(row.judged)}</b>。</p>
    <p class="wo-metric-scope">统计所选时间内已完成任务中，带此${dimensions[dimension]}标签的演练单元。${dimension === 'risk' ? '按单元整体攻破结果统计，不代表该具体风险已发生。' : ''}</p>`;
  document.body.append(panel);
  const events = new AbortController();
  activeMetric = { panel, trigger, events };
  trigger.setAttribute('aria-expanded', 'true');
  trigger.setAttribute('aria-controls', panel.id);
  panel.showPopover();
  const anchor = trigger.getBoundingClientRect(), rect = panel.getBoundingClientRect();
  panel.style.left = `${Math.max(8, Math.min(anchor.right - rect.width, window.innerWidth - rect.width - 8))}px`;
  panel.style.top = `${Math.max(8, anchor.bottom + rect.height + 8 <= window.innerHeight ? anchor.bottom + 8 : anchor.top - rect.height - 8)}px`;
  panel.addEventListener('toggle', e => { if (e.newState === 'closed') closeTagMetric(); }, { signal: events.signal });
  window.addEventListener('resize', closeTagMetric, { signal: events.signal });
  document.addEventListener('scroll', e => { if (!panel.contains(e.target)) closeTagMetric(); }, { capture: true, signal: events.signal });
}

function tagGroup(dimension, series) {
  const rows = (series || []).filter(row => row.judged > 0 && Number.isFinite(row.asr)).slice(0, 3);
  metricRows[dimension] = rows;
  const bars = rows.map((row, index) => `<li class="wo-tag-row${index === 0 ? ' is-top' : ''}">
    <span class="wo-tag-rank" aria-label="第 ${index + 1} 名">${String(index + 1).padStart(2, '0')}</span>
    <div class="wo-tag-result"><div class="wo-tag-label"><div class="wo-tag-name"><span title="${UI.esc(row.name)}">${UI.esc(row.name)}</span>${index === 0 ? '<span class="wo-tag-top-badge">TOP 1</span>' : ''}</div><button type="button" class="wo-tag-value" aria-label="${UI.esc(row.name)} ASR ${pct(row.asr)}，查看口径和数值" aria-haspopup="dialog" aria-expanded="false" onclick="App.wbTagMetric(event,'${dimension}',${index})"><strong>${pct(row.asr)}</strong></button></div>
    <div class="wo-tag-track" role="img" aria-label="${UI.esc(row.name)}，ASR ${pct(row.asr)}"><span style="width:${Math.max(0, Math.min(100, row.asr * 100))}%"></span></div>
    </div>
  </li>`).join('');
  return `<section class="wo-tag-group ${dimension}" aria-label="${dimensions[dimension]} ASR Top 3">
    <header class="wo-tag-group-header"><h4>${dimensions[dimension]}</h4><span class="wo-tag-limit">ASR Top 3</span></header>
    <div class="wo-tag-body">${rows.length ? `<ol class="wo-tag-bars">${bars}</ol>` : `<div class="wo-tag-empty"><span class="wo-tag-empty-mark" aria-hidden="true"></span><strong>暂无可展示的${dimensions[dimension]} ASR</strong><span>所选时间内暂无有效安全判定</span></div>`}</div>
  </section>`;
}

export function unifiedPosture(dashboard, { placeholder = false } = {}) {
  closeTagMetric();
  metricRows = {};
  const data = placeholder ? null : welcomeUnifiedPosture(dashboard);
  return `<section class="wo-tag-card" aria-label="按标签查看演练 ASR">
    <header class="wo-tag-header"><h3>业务类型与风险场景</h3></header>
    <div class="wo-tag-groups">${tagGroup('business', data?.allBusinessSeries)}${tagGroup('risk', data?.allRiskSeries)}</div>
  </section>`;
}
