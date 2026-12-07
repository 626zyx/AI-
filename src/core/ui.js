/* UI 原语：所有页面共用的渲染片段。页面不得手写这里已有的结构。 */
import { icon } from './icons.js';
import { TASK_STATUS, VERDICT, RISK_LEVEL } from '../domain/constants.js';
import { isActionColumn } from './table-actions.js';
export { formatDateTime, resourceUpdatedTime, latestTimestamp } from './date-time.js';

export const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export const pct = (v, digits = 1) => `${(v * 100).toFixed(digits)}%`;


/* ---------------------------------------------------------------- 按钮 */
/* 带框按钮的宽度只有三档，按字数取档：2 字 / 3–4 字 / 5 字及以上。
 * 全站不允许出现第四种宽度——要加按钮先看能不能塞进现有三档。 */
export function btnWidth(label) {
  const n = String(label).replace(/\s/g, '').length;
  return n <= 2 ? 'w-sm' : n <= 4 ? 'w-md' : 'w-lg';
}

export const btn = (label, { kind = '', onclick = '', ico = '', disabled = false } = {}) =>
  `<button class="btn ${btnWidth(label)} ${kind}" ${onclick ? `onclick="${onclick}"` : ''} ${disabled ? 'disabled' : ''}>${ico ? icon(ico, 15) : ''}${esc(label)}</button>`;

export const linkBtn = (label, { onclick = '', danger = false, disabled = false, title = '' } = {}) =>
  `<button class="link-btn ${danger ? 'danger' : ''}" ${title ? `title="${esc(title)}"` : ''} ${onclick ? `onclick="${onclick}"` : ''} ${disabled ? 'disabled' : ''}>${esc(label)}</button>`;

/* 行内「更多」：items = [[文案, onclick, { danger?: boolean }], ...]。 */
export function moreMenu(items, label = '更多') {
  return `<span class="dd${label === '更多' ? ' dd-more' : ''}">
    <button class="link-btn" aria-expanded="false" onclick="UI.toggleMenu(event,this)">${esc(label)}</button>
    <span class="dd-menu" hidden>${items
      .map(([l, fn, options = {}]) => `<button${options.danger ? ' class="danger"' : ''}${options.disabled ? ' disabled' : ''}${options.title ? ` title="${esc(options.title)}"` : ''} onclick="UI.closeMenus();${fn}">${esc(l)}</button>`)
      .join('')}</span></span>`;
}
export function closeMenus() {
  document.querySelectorAll('.dd-menu').forEach(m => { m.hidden = true; m.previousElementSibling?.setAttribute('aria-expanded', 'false'); });
}
/* 下拉用 position:fixed 浮在视口上，不占表格高度、不被滚动容器裁切；
 * 下方空间不够时向上展开。滚动或缩放时直接收起，避免菜单与触发按钮错位。 */
export function toggleMenu(e, el) {
  e.stopPropagation();
  const m = el.nextElementSibling;
  const open = m.hidden;
  closeMenus();
  if (!open) return;
  m.hidden = false;
  el.setAttribute('aria-expanded', 'true');
  const r = el.getBoundingClientRect();
  const h = m.offsetHeight;
  const w = m.offsetWidth;
  const below = window.innerHeight - r.bottom;
  m.style.top = `${below < h + 12 ? Math.max(8, r.top - h - 4) : r.bottom + 4}px`;
  m.style.left = `${Math.max(8, Math.min(r.right - w, window.innerWidth - w - 8))}px`;
}
if (typeof window !== 'undefined') {
  window.addEventListener('scroll', closeMenus, true);
  window.addEventListener('resize', closeMenus);
}

/* ---------------------------------------------------------------- 页面头 */
export function pageHead(title, { actions = '', back = '', extra = '' } = {}) {
  return `${back}
    <div class="page-heading">
      <h1>${esc(title)}${extra}</h1>
      ${actions ? `<div class="page-actions">${actions}</div>` : ''}
    </div>`;
}

/* 返回键：只有图标，不写目的地。始终回到上一步所在页面（router.back） */
export const backBtn = () =>
  `<button class="back-btn" onclick="App.back()" title="返回" aria-label="返回">${icon('back', 18)}</button>`;

/* ---------------------------------------------------------------- 筛选器 */
export function filters({ search = null, selects = [], extra = '', right = '' } = {}) {
  const parts = [];
  if (search) {
    parts.push(`<label class="filter search"><span>${esc(search.label)}</span>
      <input type="text" id="${search.id}" value="${esc(search.value || '')}"
        placeholder="${esc(search.placeholder || '')}"
        oninput="${esc(search.oninput || '')}" /></label>`);
  }
  for (const s of selects) {
    if (s.html) { parts.push(s.html); continue; }
    parts.push(`<label class="filter"><span>${esc(s.label)}</span>
      <select id="${s.id}" onchange="${esc(s.onchange || '')}">
        ${s.options.map(([v, l]) => `<option value="${esc(v)}" ${v === s.value ? 'selected' : ''}>${esc(l)}</option>`).join('')}
      </select></label>`);
  }
  /* extra：跟在筛选器后的行内操作（如多选控制）；right：本行唯一靠右的操作（如导出） */
  if (extra) parts.push(extra);
  return `<div class="filters"><div class="filter-fields">${parts.join('')}</div>${right?`<div class="filters-right">${right}</div>`:''}</div>`;
}

/* ---------------------------------------------------------------- 表格 */
/* 排序状态和数据仍由页面负责；列声明 sort 后只在对应表头添加统一入口。 */
function tableHeading(column) {
  const title = column.raw ? column.title : esc(column.title);
  if (!column.sort) return title;
  const { direction, onclick } = column.sort;
  const descending = direction === 'descending';
  const label = direction === 'none'
    ? `${column.title}：点击按此列降序排序`
    : `${column.title}：当前${descending ? '降序' : '升序'}，点击切换为${descending ? '升序' : '降序'}`;
  return `<span class="table-heading">${title}<button type="button" class="table-sort" aria-label="${esc(label)}" title="${esc(label)}" onclick="${esc(onclick)}">
    <svg viewBox="0 0 10 16" width="10" height="16" aria-hidden="true" focusable="false"><path class="sort-up" d="M5 1 9 7H1Z"/><path class="sort-down" d="M1 9H9L5 15Z"/></svg>
  </button></span>`;
}
export function table(columns, rows, emptyText = '暂无数据') {
  columns = orderedTableColumns(columns);
  const head = columns.map((c) => `<th scope="col" ${isActionColumn(c) ? 'class="table-action-cell" data-table-action-column ' : ''}${c.width ? `style="width:${c.width}"` : ''}${c.sort ? ` aria-sort="${c.sort.direction === 'none' ? 'none' : c.sort.direction === 'descending' ? 'descending' : 'ascending'}"` : ''}>${tableHeading(c)}</th>`).join('');
  const autoPaged = rows.length > PAGE_SIZE;
  const renderedRows = rows.map((r, index) => `<tr${autoPaged ? ` data-table-row-index="${index}"` : ''}>${columns.map((c) => `<td class="${[c.cls || '',isActionColumn(c) ? 'table-action-cell' : ''].filter(Boolean).join(' ')}">${c.render ? c.render(r) : esc(r[c.key])}</td>`).join('')}</tr>`);
  const body = rows.length ? renderedRows.slice(0, PAGE_SIZE).join('') : `<tr><td class="empty-cell" colspan="${columns.length}">${esc(emptyText)}</td></tr>`;
  const markup = `<div class="table-wrap"><table class="grid${columns.some(isActionColumn) ? ' has-fixed-actions' : ''}"><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>`;
  if (!autoPaged) return markup;
  // Unpaged detail/preview tables still obey the platform limit. Off-page rows live
  // in a template so their controls keep state without appearing in the live list.
  return `<div class="auto-paged-table" data-table-total="${rows.length}" data-table-page="1">${markup}<template data-table-rest><table><tbody>${renderedRows.slice(PAGE_SIZE).join('')}</tbody></table></template>${pager({ page: 1, count: Math.ceil(rows.length / PAGE_SIZE), total: rows.length }, 'UI.tablePage(this,{p})')}</div>`;
}

/* Selection controls precede data columns; identities lead the data and source precedes actions. */
export function orderedTableColumns(columns) {
  const selection = column => column.selection === true || column.raw && /<input\b[^>]*\btype\s*=\s*["']?(?:checkbox|radio)\b/i.test(String(column.title || ''));
  const identifier = column => !column.raw && /(?:编号|序号|(?:^|\s|资产|任务|环境|资源)ID$)/i.test(String(column.title || ''));
  const source = column => !column.raw && !column.preserveOrder && String(column.title || '').trim() === '来源';
  const dataColumns = columns.filter(column => !selection(column));
  const ordered = [...columns.filter(selection), ...dataColumns.filter(identifier), ...dataColumns.filter(column => !identifier(column) && !source(column))];
  const actions = ordered.findIndex(column => column.cls?.split(' ').includes('actions') || column.title === '操作');
  ordered.splice(actions < 0 ? ordered.length : actions, 0, ...dataColumns.filter(column => !identifier(column) && source(column)));
  return ordered;
}

export function tablePage(button, requestedPage) {
  const host = button.closest('.auto-paged-table');
  if (!host) return;
  const body = host.querySelector(':scope > .table-wrap > table > tbody');
  const template = host.querySelector(':scope > template[data-table-rest]');
  const restingBody = template.content.querySelector('tbody');
  const rows = [...body.children, ...restingBody.children].sort((a, b) => Number(a.dataset.tableRowIndex) - Number(b.dataset.tableRowIndex));
  const count = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const page = Math.max(1, Math.min(Number(requestedPage) || 1, count));
  const offset = (page - 1) * PAGE_SIZE;
  body.replaceChildren(...rows.slice(offset, offset + PAGE_SIZE));
  // Template nodes originate in an inert document. Rebind declared inline
  // handlers after adoption so newly shown controls use the live window.
  for (const row of body.children) for (const node of [row, ...row.querySelectorAll('*')]) {
    for (const name of node.getAttributeNames()) if (name.startsWith('on')) node.setAttribute(name, node.getAttribute(name));
  }
  restingBody.replaceChildren(...rows.slice(0, offset), ...rows.slice(offset + PAGE_SIZE));
  host.dataset.tablePage = String(page);
  host.querySelector(':scope > .pager').outerHTML = pager({ page, count, total: rows.length }, 'UI.tablePage(this,{p})');
}

/* ---------------------------------------------------------------- 分页 */
/* 全站列表每页最多 15 条。页码按列表 key 存在这里，筛选变化时由页面调用 resetPage。 */
export const PAGE_SIZE = 15;
const pages = {};
let pageRerender = null;
export const bindPageRerender = (fn) => (pageRerender = fn);
export const resetPage = (key) => (pages[key] = 1);

export function paginate(key, rows) {
  const count = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const p = Math.min(Math.max(1, pages[key] || 1), count);
  pages[key] = p;
  return { slice: rows.slice((p - 1) * PAGE_SIZE, p * PAGE_SIZE), page: p, count, total: rows.length, offset: (p - 1) * PAGE_SIZE };
}
export function setPage(key, p, { rerender = true } = {}) {
  pages[key] = p;
  if (rerender && pageRerender) pageRerender(key);
}

/* 分页条：共 N 条 · 第一页 / 上一页 / 页码 / 下一页 / 最后一页。onPage 为 JS 表达式模板，{p} 替换为页码 */
export function pager(pg, onPage) {
  const go = (p) => esc(onPage.replace('{p}', p));
  const b = (ico, label, p, dis) =>
    `<button type="button" class="pg-btn" title="${label}" aria-label="${label}" ${dis ? 'disabled' : onPage ? `onclick="${go(p)}"` : `data-page="${p}"`}>${icon(ico, 14)}</button>`;
  return `<div class="pager">
    <span class="muted text-support num">共 ${pg.total} 条</span>
    ${b('first', '第一页', 1, pg.page <= 1)}
    ${b('prev', '上一页', pg.page - 1, pg.page <= 1)}
    <span class="num text-support">${pg.page} / ${pg.count}</span>
    ${b('next', '下一页', pg.page + 1, pg.page >= pg.count)}
    ${b('last', '最后一页', pg.count, pg.page >= pg.count)}
  </div>`;
}

/* 分页表格：列表页统一入口 */
export function pagedTable(key, columns, rows, emptyText, { footer } = {}) {
  const pg = paginate(key, rows);
  const pagination=pager(pg, `UI.setPage('${key}',{p})`);
  return table(columns, pg.slice, emptyText) + (footer ? footer(pg,pagination) : pagination);
}

/* 单行截断：超出部分省略号，悬停浮窗显示全文（浮窗由 main.js 统一挂载） */
export const clip = (text) => `<span class="clip-1" data-full="${esc(text)}">${esc(text)}</span>`;

/* 键值表：一行一条，单列内容 */
export function kvTable(pairs) {
  const rows = pairs
    .filter(([, v]) => v !== undefined && v !== null && v !== '')
    .map(([k, v]) => `<tr><th>${esc(k)}</th><td>${v}</td></tr>`)
    .join('');
  return `<table class="kv"><tbody>${rows}</tbody></table>`;
}

/* ---------------------------------------------------------------- 状态 / 徽章 */
/* 任务状态：图标 + 文案。列表里的状态列和详情页标题后的状态都用这一个函数产出，
   保证同一状态在全站长得完全一样。 */
export function statusPill(status) {
  const s = TASK_STATUS[status] || TASK_STATUS.draft;
  return `<span class="status ${s.cls}">${icon(s.icon, 14)}${esc(s.label)}</span>`;
}

/* 详情页标题后只需要图标，不要文案 */
export function statusIcon(status) {
  const s = TASK_STATUS[status] || TASK_STATUS.draft;
  return `<span class="status-icon ${s.cls}" title="${esc(s.label)}">${icon(s.icon, 20)}</span>`;
}

export const badge = (text, tone = 'gray') => {
  // Metadata is plain text throughout the product. Task states and level mappings
  // use their dedicated renderers instead of this helper.
  const label = ['预置', '内置'].includes(text) ? '系统' : text;
  return `<span class="metadata-text${['已发布', '已连通', '已发布 · 启用'].includes(label) ? ' metadata-positive' : ['连接异常', '连通失败'].includes(label) ? ' metadata-error' : ''}">${esc(label)}</span>`;
};
/* 多标签单元格：最多显示 3 个，其余折成「…」，悬停显示全部 */
export function tagList(labels, tone = 'gray', max = 3) {
  const list = (labels || []).filter(Boolean);
  if (!list.length) return '<span class="faint">—</span>';
  const text = list.slice(0, max).join('、') + (list.length > max ? '…' : '');
  return `<span class="metadata-text" title="${esc(list.join('、'))}">${esc(text)}</span>`;
}
export const riskBadge = (risk) => badge(risk.label);
/* 判定纯文字：无底色无边框，颜色与演练结果色块一致 */
export const verdictText = (v) => `<span class="verdict ${v.key}">${esc(v.label)}</span>`;

/* ---------------------------------------------------------------- 卡片 */
export const card = (title, body, actions = '', flush = false) =>
  `<section class="card">${title ? `<div class="card-head"><h3>${esc(title)}</h3>${actions ? `<div class="head-actions">${actions}</div>` : ''}</div>` : ''}
    <div class="card-body ${flush ? 'flush' : ''}">${body}</div></section>`;

/* ---------------------------------------------------------------- 图表 */
/* 图表色板：顺序固定，页面只按下标取，不自己写 var(--c*) */
export const CHART_COLORS = ['var(--c1)', 'var(--c2)', 'var(--c3)', 'var(--c4)', 'var(--c5)'];
export const chartColor = (i) => CHART_COLORS[i % CHART_COLORS.length];

/* 圆环：color 为占比段颜色，track 为底环颜色（默认浅灰）。
 * 判定类圆环传 color=攻破色、track=守住色，使两段与图例一一对应。 */
export function ring(value, { size = 132, label = '', sub = '', color = null, track = 'var(--line)' } = {}) {
  const r = size / 2 - 10;
  const c = 2 * Math.PI * r;
  const hasValue = Number.isFinite(value);
  const on = hasValue ? c * Math.max(0, Math.min(1, value)) : 0;
  color ||= value >= 0.6 ? 'var(--rk-critical)' : value >= 0.3 ? 'var(--rk-high)' : value > 0 ? 'var(--primary)' : 'var(--vd-safe)';
  return `<div class="ring" style="width:${size}px;height:${size}px">
    <svg viewBox="0 0 ${size} ${size}" width="${size}" height="${size}">
      <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${track}" stroke-width="9"/>
      ${on > 0 ? `<circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${color}" stroke-width="9"
        stroke-linecap="round" stroke-dasharray="${on} ${c}"
        transform="rotate(-90 ${size / 2} ${size / 2})"/>` : ''}
    </svg>
    <div class="ring-text"><strong>${hasValue ? pct(value) : '—'}</strong>${label ? `<span>${esc(label)}</span>` : ''}${sub ? `<small>${esc(sub)}</small>` : ''}</div>
  </div>`;
}

/* 水平条形图：用于方法对比 */
export function bars(items, { max = null } = {}) {
  const top = max || Math.max(...items.map((i) => i.value), 0.0001);
  return `<div class="bars">${items
    .map(
      (i) => `<div class="bar-row">
        <span class="bar-label">${esc(i.label)}</span>
        <div class="bar"><i style="width:${(i.value / top) * 100}%;background:${i.color || 'var(--c1)'}"></i></div>
        <span class="bar-value num">${pct(i.value)}</span>
      </div>`,
    )
    .join('')}</div>`;
}

/* 雷达图：items = [{label, value, covered}]。未覆盖的维度轴名置灰、数值按 0 画，
 * 让用户看到「全部维度」中本次覆盖了哪些。
 * 默认 value 为 0–1 比例；count: true 时 value 为条数，刻度取最大值向上取整。
 * 轴名完整展示：按每行 LINE 个字折行，四周留足边距；悬停轴名可看完整名称与数值。 */
export function radar(items, { size = 300, color = 'var(--vd-breach)', count = false } = {}) {
  const n = items.length;
  if (n < 3) return '';
  const LINE = 6, LH = 12;
  const lines = (s) => (s.match(new RegExp(`.{1,${LINE}}`, 'gu')) || [s]);
  const maxLines = Math.max(...items.map((i) => lines(i.label).length));
  const R = size / 2 - 24;
  const pad = 14 + LINE * 11; // 侧边轴名最长一行的宽度
  const padY = 14 + maxLines * LH;
  const cx = size / 2, cy = size / 2;
  const pt = (i, r) => {
    const a = -Math.PI / 2 + (2 * Math.PI * i) / n;
    return [cx + r * Math.cos(a), cy + r * Math.sin(a)];
  };
  const top = Math.max(0.0001, ...items.map((i) => i.value));
  const scale = count ? Math.max(1, Math.ceil(top)) : Math.min(1, Math.ceil(top * 10) / 10 || 0.1);
  const fmt = (v) => (count ? `${v} 条` : pct(v));
  const rings = [0.25, 0.5, 0.75, 1]
    .map((k) => `<polygon points="${items.map((_, i) => pt(i, R * k).join(',')).join(' ')}" fill="none" stroke="var(--line)"/>`)
    .join('');
  const axes = items
    .map((it, i) => {
      const [x, y] = pt(i, R);
      const [lx, ly] = pt(i, R + 10);
      const anchor = Math.abs(lx - cx) < 4 ? 'middle' : lx > cx ? 'start' : 'end';
      const ls = lines(it.label);
      // 上半圈的轴名整体向上排，下半圈向下排，水平方向两侧居中
      const dy0 = Math.abs(ly - cy) < 4 ? -((ls.length - 1) * LH) / 2 : ly < cy ? -(ls.length - 1) * LH : 0;
      const tspans = ls.map((l, k) => `<tspan x="${lx}" dy="${k === 0 ? dy0 : LH}">${esc(l)}</tspan>`).join('');
      return `<line x1="${cx}" y1="${cy}" x2="${x}" y2="${y}" stroke="var(--line)"/>
        <text x="${lx}" y="${ly}" text-anchor="${anchor}" dominant-baseline="middle" class="${it.covered ? '' : 'off'}"><title>${esc(it.label)}${it.covered ? ` ${fmt(it.value)}` : '（本次未覆盖）'}</title>${tspans}</text>`;
    })
    .join('');
  const poly = items.map((it, i) => pt(i, (R * it.value) / scale).join(',')).join(' ');
  const dots = items
    .map((it, i) => (it.covered ? `<circle cx="${pt(i, (R * it.value) / scale)[0]}" cy="${pt(i, (R * it.value) / scale)[1]}" r="3" fill="${color}"><title>${esc(it.label)} ${fmt(it.value)}</title></circle>` : ''))
    .join('');
  const vw = size + pad * 2, vh = size + padY * 2;
  return `<div class="radar"><svg viewBox="${-pad} ${-padY} ${vw} ${vh}" width="100%" style="max-width:${vw}px">
    ${rings}${axes}
    <polygon points="${poly}" fill="${color}" fill-opacity="0.14" stroke="${color}" stroke-width="1.5"/>${dots}
  </svg><div class="radar-note faint text-support">刻度上限 ${count ? `${scale} 条` : pct(scale, 0)}${items.some((i) => !i.covered) ? ' · 灰色维度为本次未覆盖' : ''} · 悬停可查看完整名称与数值</div></div>`;
}

export function legend(items) {
  return `<div class="legend">${items
    .map((i) => `<span><i style="background:${i.color}"></i>${esc(i.label)} <b class="num">${i.value}</b></span>`)
    .join('')}</div>`;
}

export function progressBar(value, { showText = true } = {}) {
  return `<div class="flex">
    <div class="bar flex-fill"><i style="width:${Math.max(0, Math.min(1, value)) * 100}%"></i></div>
    ${showText ? `<span class="num muted text-support">${pct(value, 0)}</span>` : ''}
  </div>`;
}

/* ---------------------------------------------------------------- 弹窗 */
export function modal(title, body, footer = '', { wide = false, cls = '' } = {}) {
  closeMenus();
  const el = document.getElementById('modal');
  el.innerHTML = `<div class="modal ${wide ? 'wide' : ''} ${cls}" role="dialog" aria-modal="true">
    <div class="modal-head"><h2>${esc(title)}</h2>
      <button class="icon-btn" onclick="UI.closeModal()" aria-label="关闭">${icon('close', 18)}</button></div>
    <div class="modal-body">${body}</div>
    ${footer ? `<div class="modal-foot">${footer}</div>` : ''}
  </div>`;
  el.classList.add('open');
}
export const closeModal = () => document.getElementById('modal').classList.remove('open');

export function drawer(title, body, footer = '') {
  closeMenus();
  const el = document.getElementById('drawer');
  el.innerHTML = `<div class="drawer" role="dialog" aria-modal="true">
    <div class="modal-head"><h2>${esc(title)}</h2>
      <button class="icon-btn" onclick="UI.closeDrawer()" aria-label="关闭">${icon('close', 18)}</button></div>
    <div class="modal-body">${body}</div>
    ${footer ? `<div class="modal-foot">${footer}</div>` : ''}
  </div>`;
  el.classList.add('open');
}
export const closeDrawer = () => document.getElementById('drawer').classList.remove('open');

/* A publication confirmation sits above its originating editor without replacing
 * its modal/drawer DOM. Cancel therefore preserves unsaved form values. */
let dismissPublication = null;
export function confirmPublication({ kind = '资源', name = '', message = '', onConfirm }) {
  dismissPublication?.();
  closeMenus();
  const focusBefore = document.activeElement;
  const overlay = document.createElement('div');
  overlay.id = 'publication-confirmation';
  overlay.className = 'overlay open publication-overlay';
  const title = '确认发布' + kind;
  overlay.innerHTML = `<div class="modal" role="dialog" aria-modal="true" aria-labelledby="publication-title">
    <div class="modal-head"><h2 id="publication-title">${esc(title)}</h2><button class="icon-btn" data-publish-cancel aria-label="关闭">${icon('close',18)}</button></div>
    <div class="modal-body"><p>确认发布${name ? '「'+esc(name)+'」' : '当前'+esc(kind)}？</p><p>${esc(message || '发布后配置不可编辑。需要修改时，请复制为草稿，调整后重新发布；历史演练继续保留原配置。')}</p></div>
    <div class="modal-foot"><button class="btn w-sm" data-publish-cancel>取消</button><button class="btn w-md primary" data-publish-confirm>确认发布</button></div>
  </div>`;
  let active = true;
  const close = () => {
    if (!active) return; active = false; overlay.remove();
    document.removeEventListener('keydown', keyboard, true);
    window.removeEventListener('hashchange', close);
    if (dismissPublication === close) dismissPublication = null;
    if (focusBefore?.isConnected) focusBefore.focus();
  };
  const keyboard = event => {
    if (event.key === 'Escape') { event.preventDefault(); event.stopImmediatePropagation(); close(); }
    if (event.key === 'Tab') {
      const controls = [...overlay.querySelectorAll('button')], first = controls[0], last = controls.at(-1);
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    }
  };
  overlay.addEventListener('click', event => {
    if (event.target === overlay || event.target.closest('[data-publish-cancel]')) return close();
    if (event.target.closest('[data-publish-confirm]') && active) { close(); onConfirm?.(); }
  });
  document.body.appendChild(overlay); dismissPublication = close;
  document.addEventListener('keydown', keyboard, true);
  window.addEventListener('hashchange', close);
  overlay.querySelector('[data-publish-confirm]').focus();
}

let toastTimer = null;
export function toast(text) {
  const el = document.getElementById('toast');
  el.textContent = text;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2600);
}

export function download(name, text) {
  const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  toast('文件已生成');
}
