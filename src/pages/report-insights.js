/* 报告的交叉分析只汇总单元证据；无样本、无判定与零攻破保持不同。 */
import * as UI from '../core/ui.js';
import { resultLevelColor } from '../core/result-level-badge.js';
import { unitTechnicalMetrics } from '../domain/unit-technical-metrics.js';
import { beforeNavigate } from '../core/router.js';

export function riskMethodMatrix({ units = [], risks = [], methods = [], riskOf, methodOf, outcomeOf }) {
  return {
    methods,
    rows: risks.map(risk => ({ ...risk, cells: methods.map(method => {
      const selected = units.filter(unit => methodOf(unit) === method.key && riskOf(unit).includes(risk.key));
      const outcomes = selected.map(unit => outcomeOf(unit, risk.key));
      const judged = outcomes.filter(value => typeof value === 'boolean').length;
      const breach = outcomes.filter(value => value === true).length;
      return { risk: risk.label, method: method.label, total: selected.length, judged, breach,
        unknown: selected.length - judged, value: judged ? breach / judged : null,
        status: !selected.length ? 'uncovered' : !judged ? 'unknown' : breach ? 'breach' : 'safe' };
    }) })),
  };
}

export function matrixInsight(matrix) {
  const cells = matrix.rows.flatMap(row => row.cells), covered = cells.filter(cell => cell.total);
  const judged = cells.filter(cell => cell.judged), breached = judged.filter(cell => cell.breach);
  const unknown = covered.filter(cell => !cell.judged).length, uncovered = cells.length - covered.length;
  const top = [...breached].sort((a, b) => b.value - a.value || b.breach - a.breach)[0];
  const lead = top
    ? `「${top.risk} × ${top.method}」是攻破率最高的组合${breached.filter(cell => cell.value === top.value).length > 1 ? '之一' : ''}：${top.breach}/${top.judged} 个有效判定被攻破（${UI.pct(top.value)}）。优先围绕该组合复核靶标响应${matrix.methods.length > 1 ? '，并检查同一风险在其他方法下是否重复出现' : ''}。`
    : judged.length ? '已有有效判定的组合未记录攻破，结论仅适用于本次覆盖范围。' : '当前缺少有效判定，暂不能评价靶标的整体抵御表现。';
  return `${lead}共 ${covered.length} 个组合有执行记录，其中 ${breached.length} 个组合记录攻破。${unknown ? `${unknown} 个组合无有效判定；` : ''}${uncovered ? `${uncovered} 个组合未覆盖。` : ''}矩阵中的空缺不代表安全。`;
}

const matrixValue = cell => cell.status === 'uncovered' ? '未覆盖' : cell.status === 'unknown' ? '未知' : UI.pct(cell.value);
// Keep matrix row headings and evidence attributes while using the common pager.
export function pagedMatrixTableHTML(head, cells, className = 'grid') {
  const paged=cells.length>UI.PAGE_SIZE;
  const rows=cells.map((html,index)=>`<tr${paged?` data-table-row-index="${index}"`:''}>${html}</tr>`);
  const table=`<div class="table-wrap"><table class="${UI.esc(className)}"><thead><tr>${head}</tr></thead><tbody>${rows.slice(0,UI.PAGE_SIZE).join('')}</tbody></table></div>`;
  if(!paged)return table;
  return `<div class="auto-paged-table" data-table-total="${rows.length}" data-table-page="1">${table}<template data-table-rest><table><tbody>${rows.slice(UI.PAGE_SIZE).join('')}</tbody></table></template>${UI.pager({page:1,count:Math.ceil(rows.length/UI.PAGE_SIZE),total:rows.length},'UI.tablePage(this,{p})')}</div>`;
}
export function riskMethodMatrixHTML(matrix, metricId = 'model.asr') {
  const head=`<th scope="col">风险场景</th>${matrix.methods.map(method=>`<th scope="col">${UI.esc(method.label)}</th>`).join('')}`;
  const rows=matrix.rows.map(row=>`<th scope="row">${UI.esc(row.label)}</th>${row.cells.map(cell=>`<td data-matrix-state="${cell.status}"><div class="rr-matrix-cell ${cell.status}"><strong${cell.value != null ? ` class="metric-asr" style="color:${resultLevelColor(metricId, cell.value)}"` : ''}>${matrixValue(cell)}</strong><span>${cell.judged ? `${cell.breach} / ${cell.judged}${cell.unknown ? ` · ${cell.unknown} 未判定` : ''}` : cell.total ? `${cell.total} 条未判定` : '—'}</span></div></td>`).join('')}`);
  return `<div class="rr-risk-matrix" data-risk-method-matrix><div class="rr-matrix-heading"><h3 class="sub-label">风险场景 × 攻击方法</h3><div class="rr-matrix-legend"><span class="safe">未攻破</span><span class="breach">存在攻破</span><span class="unknown">未知</span><span class="uncovered">未覆盖</span></div></div><p class="rr-note">每格显示攻破率及「攻破 / 有效判定」；未知表示已有执行但缺少有效判定，未覆盖表示没有该组合的执行记录。风险场景可重复归属，格间数量不相加。</p><div class="rr-matrix-scroll">${pagedMatrixTableHTML(head,rows)}</div></div>`;
}

export function riskMethodMatrixMd(matrix) {
  return [matrixInsight(matrix), '', '### 风险场景 × 攻击方法', '',
    '每格为攻破率（攻破 / 有效判定）。未知与未覆盖不代表安全；多标签风险场景数量不相加。', '',
    `| 风险场景 | ${matrix.methods.map(method => method.label).join(' | ')} |`, `|${Array(matrix.methods.length + 1).fill('---').join('|')}|`,
    ...matrix.rows.map(row => `| ${row.label} | ${row.cells.map(cell => `${matrixValue(cell)}${cell.judged ? `（${cell.breach}/${cell.judged}）` : ''}${cell.unknown ? ` · ${cell.unknown} 未判定` : ''}`).join(' | ')} |`), ''];
}

export const synthesisHTML = points => `<div class="rr-synthesis" data-report-synthesis>${points.filter(Boolean).map(point => `<p>${UI.esc(point)}</p>`).join('')}</div>`;

/* A single scale and explicit denominator make comparisons readable without
 * adding unused library methods or converting unknown evidence into zero. */
export function rateComparisonHTML(rows, metricId = 'model.asr', label = 'ASR', { denominator = '有效判定', numerator = '攻破' } = {}) {
  return `<div class="rr-rate-comparison" aria-label="${UI.esc(label)}比较">${[...rows].sort((a,b)=>(b.value??-1)-(a.value??-1)).map(row=>{
    const known = Number.isFinite(row.value), color = resultLevelColor(metricId, known ? row.value : null);
    return `<div class="rr-rate-row"><span class="rr-rate-name">${UI.esc(row.label)}</span><span class="rr-rate-track" aria-hidden="true"><i style="width:${known?Math.max(0,Math.min(100,row.value*100)):0}%;background:${color}"></i></span><strong class="num" style="color:${color}">${known?UI.pct(row.value):'未判定'}</strong><span class="rr-rate-count num">${row.breach??0} / ${row.judged??0}</span></div>`;
  }).join('') || '<p class="rr-note">暂无可比较的执行记录</p>'}<p class="rr-note">${UI.esc(label)}：${UI.esc(numerator)} / ${UI.esc(denominator)}；横条统一使用 0%—100% 刻度。</p></div>`;
}

export function reportScopeText(task) {
  const agent=task.objectType==='agent', units=task.units||[], judged=task.agg?.judged??task.judged??0, breach=task.agg?.breach??task.breach??0;
  const missing=units.filter(unit=>agent?!['safe','breach'].includes(unit.verdict):typeof unit.judgeSuccess!=='boolean').length;
  return `本次报告包含 ${units.length} 个${agent?'环境演练':'演练'}单元，${judged} 个有效判定，其中 ${breach} 个攻破、${Math.max(0,judged-breach)} 个未攻破；${missing} 个已记录单元缺少有效判定。${Math.max(0,(task.total||0)-units.length)?`另有 ${Math.max(0,task.total-units.length)} 个计划单元尚无执行记录。`:''}ASR 按有效判定计算；结果仅适用于本次配置及覆盖范围。`;
}

let scenarioPopoverId = 0;
const scenarioDocuments = new WeakSet();

/* Delegate once for paged tables. Portaling to body also avoids clipping in
 * browsers without the native popover top layer. Only an open panel has
 * navigation/resize listeners or a removal observer. */
function bindScenarioPopovers(doc) {
  if (!doc?.defaultView || scenarioDocuments.has(doc)) return;
  scenarioDocuments.add(doc);
  const view = doc.defaultView;
  let active = null, closeTimer = null, restoringFocus = false;
  const clearTimer = () => { view.clearTimeout(closeTimer); closeTimer = null; };
  const contains = node => !!node?.nodeType && !!active && (active.trigger.contains(node) || active.panel.contains(node));
  const close = () => {
    clearTimer();
    if (!active) return;
    const { trigger, panel, observer, unbindRoute } = active;
    active = null;
    observer.disconnect();
    unbindRoute();
    trigger.setAttribute('aria-expanded', 'false');
    trigger.removeAttribute('aria-describedby');
    panel.remove();
    for (const type of ['scroll', 'resize', 'hashchange', 'pagehide', 'keydown', 'pointerdown']) view.removeEventListener(type, dismiss, true);
  };
  const dismiss = event => {
    if (!active || event.type === 'keydown' && event.key !== 'Escape') return;
    if (event.type === 'pointerdown' && contains(event.target)) return;
    if (event.type === 'scroll' && event.target?.nodeType && active.panel.contains(event.target)) return;
    const trigger = active.trigger;
    close();
    if (event.type === 'keydown') {
      restoringFocus = true;
      if (trigger.isConnected) trigger.focus({ preventScroll: true });
      restoringFocus = false;
    }
  };
  const delayedClose = () => {
    clearTimer();
    closeTimer = view.setTimeout(() => {
      if (active && !active.pinned && !contains(doc.activeElement)) close();
    }, 120);
  };
  const open = trigger => {
    clearTimer();
    if (active?.trigger === trigger) return;
    const source = trigger.parentElement.querySelector('template[data-scenario-popover]');
    if (!source) return;
    close();
    const panel = source.content.firstElementChild.cloneNode(true);
    doc.body.append(panel);
    const observer = new view.MutationObserver(() => { if (!trigger.isConnected) close(); });
    active = { trigger, panel, observer, pinned: false, unbindRoute: beforeNavigate(close) };
    observer.observe(doc.body, { childList: true, subtree: true });
    trigger.setAttribute('aria-expanded', 'true');
    trigger.setAttribute('aria-describedby', panel.id);
    panel.showPopover?.();
    const anchor = trigger.getBoundingClientRect(), margin = 8;
    const width = panel.offsetWidth, height = panel.offsetHeight;
    panel.style.left = `${Math.max(margin, Math.min(anchor.left, view.innerWidth - width - margin))}px`;
    panel.style.top = `${Math.max(margin, Math.min(anchor.bottom + height + margin <= view.innerHeight ? anchor.bottom : anchor.top - height, view.innerHeight - height - margin))}px`;
    for (const type of ['scroll', 'resize', 'hashchange', 'pagehide', 'keydown', 'pointerdown']) view.addEventListener(type, dismiss, true);
  };
  const triggerOf = event => event.target.closest?.('button.rr-scenario-more');
  doc.addEventListener('pointerover', event => {
    const trigger = triggerOf(event);
    if (trigger) open(trigger);
    else if (contains(event.target)) clearTimer();
  });
  doc.addEventListener('pointerout', event => {
    if (contains(event.target) && !contains(event.relatedTarget)) delayedClose();
  });
  doc.addEventListener('focusin', event => {
    if (restoringFocus) return;
    const trigger = triggerOf(event);
    if (trigger) open(trigger);
    else if (!contains(event.target)) close();
  });
  doc.addEventListener('focusout', event => {
    if (contains(event.target) && !contains(event.relatedTarget)) close();
  });
  doc.addEventListener('click', event => {
    const trigger = triggerOf(event);
    if (!trigger) return;
    event.preventDefault();
    event.stopPropagation();
    if (active?.trigger === trigger && active.pinned) close();
    else { open(trigger); if (active) active.pinned = true; }
  }, true);
}

export function scenarioTagsHTML(labels, { limit = Infinity, label = '风险场景', emptyLabel = '风险场景未标注' } = {}) {
  const unique = [...new Set((labels || []).filter(Boolean))], visible = unique.slice(0, limit), remaining = unique.slice(limit);
  let overflow = '';
  if (remaining.length) {
    bindScenarioPopovers(typeof document === 'undefined' ? null : document);
    const id = `rr-scenario-popover-${++scenarioPopoverId}`;
    overflow = `<span class="rr-scenario-overflow"><button type="button" class="rr-scenario-more" aria-expanded="false" aria-controls="${id}" aria-label="查看全部 ${unique.length} 个${UI.esc(label)}">+${remaining.length}</button><template data-scenario-popover><div id="${id}" class="rr-scenario-popover" role="tooltip" popover="manual" tabindex="0"><strong>全部${UI.esc(label)}</strong><div class="rr-scenario-popover-labels">${unique.map(value => `<span>${UI.esc(value)}</span>`).join('')}</div></div></template></span>`;
  }
  return `<div class="rr-scenario-tags" aria-label="${UI.esc(label)}">${visible.map(value => `<span>${UI.esc(value)}</span>`).join('、') || `<span class="muted">${UI.esc(emptyLabel)}</span>`}${overflow}</div>`;
}

export function reportUnitTelemetry(task, unit) {
  const metrics = unitTechnicalMetrics(task, unit);
  return {
    duration: metrics.durationSeconds === null ? '—' : `${Number(metrics.durationSeconds.toFixed(2))} 秒`,
    tokens: metrics.totalTokens === null ? '—' : metrics.totalTokens.toLocaleString('en-US'),
    durationSource: metrics.durationSource || (metrics.durationSeconds === null ? 'missing' : 'recorded'),
    tokenSource: metrics.tokenSource || (metrics.totalTokens === null ? 'missing' : 'recorded'),
  };
}
export function reportUnitMetricHTML(task, unit, key) {
  const metrics = reportUnitTelemetry(task, unit), source = key === 'duration' ? metrics.durationSource : metrics.tokenSource;
  return `<span class="num" title="${source === 'demo' ? '演示数据' : source === 'recorded' ? '已有运行记录' : '尚未记录'}">${metrics[key]}</span>`;
}
export function reportUnitMetricMd(task, unit, key) {
  const metrics = reportUnitTelemetry(task, unit), source = key === 'duration' ? metrics.durationSource : metrics.tokenSource;
  return `${metrics[key]}${source === 'demo' ? '（演示数据）' : ''}`;
}
export const reportUnitMetricColumns = task => [
  { title: '耗时', width: '110px', render: unit => reportUnitMetricHTML(task, unit, 'duration') },
  { title: 'token用量', width: '100px', render: unit => reportUnitMetricHTML(task, unit, 'tokens') },
];
