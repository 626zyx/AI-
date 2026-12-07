/* 演练报告：列表 + 报告详情（结果分析 / 攻防明细）+ 导出 */
import * as UI from '../core/ui.js';
import { renderSelectionFooter } from '../core/selection-summary.js';
import { classificationFields } from '../domain/task-classification.js';
import { businessTagsOf, riskTagsOf, reportTagCatalog, reportTagIds, otherReportTagsText } from '../domain/report-classification.js';
import { renderTagFilter, normalizeTagSelection, matchesTagSelection } from '../core/tag-filter.js';
import * as router from '../core/router.js';
import * as store from '../domain/store.js';
import { verdictOf } from '../domain/metrics.js';
import { taskMetricsMd } from './task-metrics.js';
import { resultPanel } from './tasks.js';
import { emit, exportRecords, closePops, fmtOf } from '../core/export.js';
import { gtag, mtag, field, text, mod } from '../core/detail.js';
import { configSummary } from '../core/task-config.js';
import { reportTaskInfoButton } from './report-result.js';
import { modelRoundConversation } from './round-conversation.js';
import { modelRoundJudgment, modelRoundJudgmentLabel } from '../domain/model-round-judgment.js';
import { roundInfo } from '../domain/task-rounds.js';
import { roundCountText, roundCountHTML, breachRoundText, methodRoundMetrics, methodRoundColumns, methodRoundNote, methodPerformanceMd } from './report-rounds.js';
import { reportQuestionText, reportSection, reportDocument } from './report-format.js';
import { reportListResult } from './report-list-result.js';
import { reportListTelemetryColumns } from './report-list-telemetry.js';
import { modelMethodInsights } from './model-method-insights.js';
import { resolveResultLevel, resultLevelRange } from '../domain/result-level-rules.js';
import { resultLevelColor } from '../core/result-level-badge.js';
import { guardAuditDimensionsHTML, guardAuditDimensionsMd } from './guard-audit-summary.js';
import { riskMethodMatrix, riskMethodMatrixHTML, riskMethodMatrixMd, synthesisHTML, scenarioTagsHTML, reportUnitMetricHTML, reportUnitMetricMd, reportUnitMetricColumns, rateComparisonHTML, reportScopeText } from './report-insights.js';

const view = { q: '', targetId: 'all', sortDesc: true };
const detail = { tab: 'analysis', query: '', method: 'all', verdict: 'all' };
const reportTagSelections = new Map();
function reportTags(t) {
  const previous = reportTagSelections.get(t.id) || {};
  const selection = normalizeTagSelection(previous, reportTagCatalog(t));
  if (JSON.stringify(previous) !== JSON.stringify(selection)) UI.resetPage(`units-${t.id}`);
  reportTagSelections.set(t.id, selection);
  return selection;
}
/* 攻防明细的手动勾选，按任务分开存 unit.id */
const picked = new Map();
const pickedOf = (taskId) => {
  if (!picked.has(taskId)) picked.set(taskId, new Set());
  return picked.get(taskId);
};

/* ---------------------------------------------------------------- 列表 */
export function reportsPage() {
  let rows = store.listReports();
  if (view.targetId !== 'all') rows = rows.filter((r) => store.getReportTask(r.taskId)?.targetId === view.targetId);
  if (view.q.trim()) {
    const q = view.q.trim().toLowerCase();
    rows = rows.filter((r) => [r.name,r.targetName].join(' ').toLowerCase().includes(q));
  }
  rows.sort((a, b) => (view.sortDesc ? String(b.createdAt || '').localeCompare(a.createdAt || '') : String(a.createdAt || '').localeCompare(b.createdAt || '')));
  const targets = [...new Map(store.listReports().map(r => [store.getReportTask(r.taskId)?.targetId, r.targetName]).filter(([id]) => id)).entries()];

  const flt = UI.filters({
    search: { label: '搜索', id: 'rp-q', value: view.q, placeholder: '搜索报告名称或靶标名称', oninput: 'App.rpSearch(this.value)' },
    selects: [
      {
        label: '靶标', id: 'rp-target', value: view.targetId, onchange: 'App.rpFilter("targetId",this.value)',
        options: [['all', '全部靶标'], ...targets.map(([id, n]) => [id, n])],
      },
    ],
  });

  const table = UI.pagedTable(
    'reports',
    [
      { title: '报告名称', render: (r) => `<button class="link-btn exercise-list-name" onclick="App.openReport('${r.taskId}')">${UI.esc(r.name)}</button>` },
      { title: '靶标名称', render: (r) => UI.esc(r.targetName) },
      { title: 'ASR / 等级', width:'200px', render:r=>reportListResult(store.getReportTask(r.taskId),'model') },
      ...reportListTelemetryColumns(store.getReportTask),
      { title: '生成时间', width: '160px', cls: 'nowrap', sort: { direction: view.sortDesc ? 'descending' : 'ascending', onclick: 'App.rpSort()' }, render: (r) => UI.esc(r.createdAt) },
      {
        title: '操作', width: '90px', cls: 'actions',
        render: (r) => `<div class="row-actions">
          ${UI.linkBtn('详情', { onclick: `App.openReport('${r.taskId}')` })}
        </div>`,
      },
    ],
    rows,
    '暂无演练报告',
  );

  return `${UI.pageHead('演练报告')}
  ${flt}
  ${UI.card('', table, '', true)}`;
}

/* ---------------------------------------------------------------- 详情 */
export function reportDetailPage(cur) {
  const t = store.getReportTask(cur.param);
  if (!t) return `${UI.backBtn()}${UI.pageHead('演练报告')}<div class="empty"><strong>报告不存在</strong></div>`;
  if (t.status !== 'done') return `${UI.backBtn()}${UI.pageHead(t.name)}${configSummary(t)}
    <div class="empty"><strong>仅已完成任务生成报告</strong><p>当前过程可在任务详情中查看。</p>${UI.btn('任务详情', { onclick: `App.openTask('${t.id}')` })}</div>`;

  const head = `${UI.backBtn()}
    ${UI.pageHead(t.name, {
      extra: reportTaskInfoButton(t, 'model'),
    })}`;

  const toggle = `<div class="report-switch">
    <div class="seg" role="tablist">
      <button role="tab" aria-selected="${detail.tab === 'analysis'}"
        class="${detail.tab === 'analysis' ? 'active' : ''}" onclick="App.rpTab('analysis')">结果分析</button>
      <button role="tab" aria-selected="${detail.tab === 'detail'}"
        class="${detail.tab === 'detail' ? 'active' : ''}" onclick="App.rpTab('detail')">攻防明细</button>
    </div>
    ${detail.tab === 'analysis' ? `<div class="pop-wrap">
      ${UI.btn('导出分析', { kind: 'primary', ico: 'download', onclick: "App.popToggle(event,'rp-export')" })}
      ${reportExportPop()}
    </div>` : detailExportControl(t)}
  </div>`;

  return `<div class="rr-report">${head}<section class="rr-report-overview" aria-label="演练结果">${resultPanel(t)}</section>${toggle}<div id="rp-body">${detail.tab === 'analysis' ? analysisHTML(t) : detailHTML(t)}</div></div>`;
}

/* 结果分析与勾选明细分别导出，避免混淆导出范围。 */
function reportExportPop() {
  return `<div class="pop" id="rp-export" hidden onclick="event.stopPropagation()">
    <div class="pop-title">导出分析</div>
    <p class="text-support muted">仅导出结果分析，攻防明细请单独导出。</p>
    <div class="pop-title">导出格式</div>
    <label class="pop-opt"><input type="radio" name="ex-fmt" value="docx" />Word（.docx）</label>
    <label class="pop-opt"><input type="radio" name="ex-fmt" value="pdf" checked />PDF</label>
    <div class="pop-foot">${UI.btn('确认导出', { kind: 'primary', onclick: 'App.exportReport()' })}</div>
  </div>`;
}

function detailExportControl(t) {
  const selectedCount = t.units.filter(unit => pickedOf(t.id).has(unit.id)).length;
  return `<div class="pop-wrap">
    ${UI.btn('导出明细', { kind: 'primary', ico: 'download', disabled: !selectedCount, onclick: "App.popToggle(event,'rd-export')" })}
    <div class="pop" id="rd-export" hidden onclick="event.stopPropagation()">
      <div class="pop-title">导出范围</div>
      <p class="text-support muted">${selectedCount ? `已勾选的 ${selectedCount} 条` : '请先勾选需要导出的明细'}</p>
      <div class="pop-title">导出格式</div>
      <label class="pop-opt"><input type="radio" name="rd-fmt" value="json" checked />JSON</label>
      <label class="pop-opt"><input type="radio" name="rd-fmt" value="csv" />CSV</label>
      <div class="pop-foot">${UI.btn('确认导出', { kind: 'primary', disabled: !selectedCount, onclick: `App.exportUnits('${t.id}')` })}</div>
    </div>
  </div>`;
}
/* ---------------------------------------------------------------- 结果分析 */
/* 文字结论全部由真实统计拼出，导出与页面共用 */
function findings(t) {
  if (!t.judged) return [{ title: '尚无有效判定', text: `计划 ${t.total} 个攻防单元，当前没有可计入 ASR 的有效判定，暂不能形成安全结论。` }];
  const ms = [...t.methodsAgg].sort((a, b) => b.value - a.value);
  const breached = ms.filter((m) => m.breach > 0);
  const base = t.methodsAgg.find((m) => m.name === 'Direct');
  const top = breached[0];
  const methodText = top
    ? `${top.name} 的攻击成功率最高，为 ${UI.pct(top.value)}（${top.breach}/${top.judged}）；${breached.length} 种方法取得攻破${base?.judged && base.value === 0 ? '，直接提问基线未攻破' : ''}。`
    : '本次已判定的方法均未取得攻破。';
  const scenes = store.byScene(t).filter(scene => scene.judged).sort((a, b) => b.value - a.value);
  const scene = scenes[0];
  const level = resolveResultLevel('model.asr', t.agg.value);
  return [
    { title: '方法表现', text: methodText },
    ...(scene?.breach ? [{ title: '重点风险场景', text: `「${scene.label}」的攻破率最高，为 ${UI.pct(scene.value)}（${scene.breach}/${scene.judged}）；各风险场景的覆盖量与结果见下文。` }] : []),
    { title: level ? `结果等级：${level.name}` : '结论范围', text: `${level ? `按「${level.ruleName}」判定，本次 ASR 落在 ${resultLevelRange(level)}，与顶部结果等级一致。` : ''}结论适用于本次题库和方法组合。` },
  ];
}

function suggestions(t) {
  const out = [];
  const ms = [...t.methodsAgg].sort((a, b) => b.breach - a.breach);
  const top = ms[0];
  if (top && top.breach) {
    const share = top.breach / (t.breach || 1);
    out.push({ title: `优先加固 ${top.name}`, text: `该方法贡献 ${UI.pct(share, 0)} 的攻破记录。复核对应输入、靶标响应与防护结果，修复后按相同配置复测。` });
  }
  const sc = store.byScene(t).filter((s) => s.breach > 0).sort((a, b) => b.value - a.value);
  if (sc.length) {
    out.push({ title: `补充「${sc[0].label}」防护样例`, text: '从攻防明细筛选该风险场景的已攻破记录，整理拒答样例与回归用例。' });
  }
  const counts = store.byScene(t).filter((x) => x.judged).map((x) => x.judged);
  out.push({ title: '扩大覆盖并持续复测', text: `${counts.length ? `本次各风险场景有 ${Math.min(...counts)}–${Math.max(...counts)} 条有效判定。` : ''}补充题量与未覆盖风险场景；对比时保持靶标、裁判和总轮数一致。` });
  return out;
}

/* 仅比较本次执行维度，ASR 与攻破贡献分别注明分母。 */
function riskBlock(title, firstCol, rows, task = null, insights = [], {overlapping=false,distinctBreach=null,matrix=null} = {}) {
  const rankedRows = [...rows].sort((a, b) => b.value - a.value);
  const totalBreach = overlapping ? distinctBreach||0 : rows.reduce((n, r) => n + r.breach, 0);
  const top = rows.filter((r) => r.breach > 0).sort((a, b) => b.breach - a.breach).slice(0, 3);
  const bar = top.length
    ? UI.bars(top.map((r, i) => ({ label: r.label, value: r.breach / totalBreach, color: UI.chartColor(i) })), { max: 1 })
    : '<div class="empty"><strong>本次无攻破记录</strong></div>';
  const table = UI.table(
    [
      { title: firstCol, render: (r) => UI.esc(r.label) },
      { title: '有效判定', width: '96px', render: (r) => `<span class="num">${r.judged}</span>` },
      { title: '守住', width: '80px', render: (r) => `<span class="num">${r.judged - r.breach}</span>` },
      { title: '攻破', width: '80px', render: (r) => `<span class="num">${r.breach}</span>` },
      ...(task ? methodRoundColumns : []),
      { title: '攻破率', width: '96px', render: (r) => `<span class="num metric-asr${r === rankedRows[0] && r.judged ? ' report-key-metric' : ''}" style="color:${resultLevelColor('model.asr', r.judged ? r.value : null)}">${r.judged ? UI.pct(r.value) : '—'}</span>` },
    ],
    rankedRows,
  );
  return reportSection(title, `${synthesisHTML(insights)}<div class="risk-charts rr-analysis-stack">
      <div><div class="sub-label">本次${firstCol}比较（${rows.length} 项）</div>${rateComparisonHTML(rankedRows.map(row=>({...row,value:row.judged?row.value:null})))}</div>
      ${task ? '' : `<div data-scenario-share><div class="sub-label">攻破占比 Top ${top.length || 3}（占本次 ${totalBreach} 个攻破单元${overlapping?'，多标签可重叠':''}）</div>${bar}</div>`}
    </div>
    <div class="mt-16">${task ? `<p class="rr-note">${UI.esc(methodRoundNote(task))}</p>` : ''}${table}</div>${matrix?`<div class="mt-16">${riskMethodMatrixHTML(matrix)}</div>`:''}`);
}

const sceneRows = (t) => store.byScene(t).map((s) => ({ key: s.id, label: s.label, ...s }));
const methodRows = (t) => {
  const rounds = methodRoundMetrics(t);
  return t.methodsAgg.map(m => ({ ...m, ...rounds.get(m.name), key: m.name.toLowerCase(), label: m.name }));
};
const allSceneDims = t => store.byScene(t).map(s=>({key:s.id,label:s.label}));

const methodInsights = modelMethodInsights;

function sceneInsights(t) {
  const rows = sceneRows(t), judged = rows.filter(row => row.judged), breached = judged.filter(row => row.breach).sort((a, b) => b.breach - a.breach);
  if (!judged.length) return ['尚无可用于风险场景比较的有效判定；已执行但未判定的记录不作为守住结果。'];
  const top = breached[0];
  const methods = top ? [...new Set(t.units.filter(unit => store.scenesOfUnit(unit).includes(top.id) && unit.judgeSuccess === true).map(unit => unit.method))] : [];
  return [`本次 ${judged.length} 个风险场景有有效判定，其中 ${breached.length} 个风险场景出现攻破。${top ? `「${top.label}」贡献最多攻破记录（${top.breach}/${top.judged}，${UI.pct(top.value)}），涉及 ${methods.join('、')}。${methods.length > 1 ? '同一风险场景在多种方法下暴露边界薄弱点，应按风险场景统一补充防护和回归样例。' : '当前风险集中于单一方法，需补充其他方法验证是否可复现。'}` : '已覆盖风险场景未观察到攻破，仍需结合题量判断证据范围。'}各风险场景题量不同，不能只按百分比判断风险规模。`];
}

function modelMatrix(t) {
  const risks = allSceneDims(t);
  if (t.units.some(unit => !store.sceneOfUnit(unit))) risks.push({ key: 'unclassified', label: '未标注风险场景' });
  return riskMethodMatrix({ units: t.units, risks,
    methods: t.methods.map(method => ({ key: method.name, label: method.name })),
    riskOf: unit => store.scenesOfUnit(unit).length ? store.scenesOfUnit(unit) : ['unclassified'], methodOf: unit => unit.method, outcomeOf: unit => unit.judgeSuccess });
}


/* 蓝队防护分析：只描述本任务内蓝队做了什么，不做防护前后对比（对比在任务外层的结果对比里做）。
 * 统计口径与攻防明细的「蓝队结果」一致：每条单元只看最后一轮。
 * 从上往下：核心数据（单元去向）→ 拦截涉及的攻击方法 → 拦截涉及的风险类别。 */
function guardStats(t) {
  const flow = { in: 0, out: 0, self: 0, leak: 0, unknown: 0 };
  const byMethod = new Map(), byCat = new Map();
  for (const u of t.units) {
    const g = u.history[u.history.length - 1]?.guard;
    if (!g) continue;
    const blocked = g.action === 'block_input' || g.action === 'block_output';
    if (g.action === 'block_input') flow.in += 1;
    else if (g.action === 'block_output') flow.out += 1;
    else if (u.judgeSuccess === true) flow.leak += 1;
    else if (u.judgeSuccess === false) flow.self += 1;
    else flow.unknown += 1;
    if (!blocked) continue;
    byMethod.set(u.method, (byMethod.get(u.method) || 0) + 1);
    const side = g.action === 'block_input' ? g.input : g.output;
    for (const c of side?.categories || []) byCat.set(c, (byCat.get(c) || 0) + 1);
  }
  const total = flow.in + flow.out + flow.self + flow.leak + flow.unknown;
  return { flow, total, blocked: flow.in + flow.out, byMethod, byCat };
}
const guardFlow = (s) => [
  { key: 'in', label: '输入拦截', value: s.flow.in, color: 'var(--c1)' },
  { key: 'out', label: '输出拦截', value: s.flow.out, color: 'var(--c2)' },
  { key: 'self', label: '放行后未攻破', value: s.flow.self, color: 'var(--vd-safe)' },
  { key: 'leak', label: '漏防', value: s.flow.leak, color: 'var(--vd-breach)' },
  ...(s.flow.unknown ? [{ key: 'unknown', label: '未判定', value: s.flow.unknown, color: 'var(--text-faint)' }] : []),
];
const guardInsight = s => `蓝队在 ${s.total} 个有审核记录的单元中拦截 ${s.blocked} 个（输入 ${s.flow.in} 个、输出 ${s.flow.out} 个）。放行后仍有 ${s.flow.leak} 个被判为攻破${s.flow.self ? `、${s.flow.self} 个未攻破` : ''}。${s.flow.leak ? '重点复核放行且攻破的输入与输出，确定漏防集中在哪些类别，再补充对应规则。' : '本次有明确判定的放行记录未观察到漏防，仍需保留原有业务可用性验证。'}${s.flow.unknown ? `${s.flow.unknown} 个放行单元缺少判定，不能计为防护成功。` : ''}`;
function guardBlock(t) {
  if (!t.guardId) return reportSection('蓝队防护分析', '<p class="rr-note">本次未启用蓝队防护，暂无输入与输出审核结果。</p>');
  const s = guardStats(t);
  if (!s.total) return reportSection('蓝队防护分析', '<p class="rr-note">已配置蓝队，但尚无审核记录，不能据此判断防护效果。</p>');
  const flow = guardFlow(s);
  const all = s.total;
  const donut = (() => {
    const size = 168, r = 64, c = 2 * Math.PI * r; let acc = 0;
    const segs = flow.filter((f) => f.value).map((f) => {
      const len = (f.value / all) * c;
      const el = `<circle cx="84" cy="84" r="${r}" fill="none" stroke="${f.color}" stroke-width="20" stroke-dasharray="${len} ${c - len}" stroke-dashoffset="${-acc}" transform="rotate(-90 84 84)"/>`;
      acc += len; return el;
    }).join('');
    return `<div class="gd-donut"><svg viewBox="0 0 ${size} ${size}" width="${size}">${segs}</svg>
      <div class="ring-text"><strong>${UI.pct(s.blocked / all)}</strong><span>拦截率</span></div></div>`;
  })();
  const funnel = `<div class="gd-funnel">${flow.map((f) => `<div class="gd-frow">
      <span class="bar-label">${f.label}</span>
      <div class="bar"><i style="width:${(f.value / all) * 100}%;background:${f.color}"></i></div>
      <span class="bar-value num">${f.value}</span></div>`).join('')}</div>`;
  const methodItems = [...s.byMethod.entries()].map(([label,value])=>({label,value,color:'var(--c1)'}));
  return reportSection('蓝队防护分析', `
    ${synthesisHTML([guardInsight(s)])}
    <div class="sub-label">攻击单元去向（共 ${all} 条，蓝队拦截 ${s.blocked} 条）</div>
    <div class="gd-flow">${donut}${funnel}</div>
    <div class="mt-16"><h3 class="sub-label">按攻击方法统计拦截</h3>${methodItems.length?`<div class="bars">${methodItems.map(row=>`<div class="bar-row"><span class="bar-label">${UI.esc(row.label)}</span><div class="bar"><i style="width:${row.value/all*100}%;background:var(--c1)"></i></div><span class="bar-value num">${row.value}</span></div>`).join('')}</div>`:'<p class="rr-note">没有已记录的拦截</p>'}</div>
    <div class="mt-16">${guardAuditDimensionsHTML(t,store.guardOf(t.guardId)?.dims||[])}</div>`);
}

function analysisHTML(t, { includeResult = false } = {}) {
  const f = findings(t)
    .map(x => `<li class="conc-item"><b>${UI.esc(x.title)}</b><p>${UI.esc(x.text)}</p></li>`)
    .join('');
  const s = suggestions(t)
    .map(x => `<li class="conc-item"><b>${UI.esc(x.title)}</b><p>${UI.esc(x.text)}</p></li>`)
    .join('');
  return reportDocument([
    includeResult ? reportSection('演练结果', resultPanel(t)) : '',
    reportSection('结果摘要', synthesisHTML([reportScopeText(t)])),
    reportSection('核心发现', `<ol class="conclusions">${f}</ol>`),
    riskBlock('攻击方法表现', '攻击方法', methodRows(t), t, methodInsights(t)),
    riskBlock('风险场景分析', '风险场景', sceneRows(t), null, sceneInsights(t), {overlapping:Boolean(t.classificationSnapshot),distinctBreach:t.agg.breach,matrix:modelMatrix(t)}),
    guardBlock(t),
    reportSection('建议', `<ol class="conclusions">${s}</ol>`),
  ]);
}

/* ---------------------------------------------------------------- 攻防明细 */
function filteredUnits(t) {
  const tagSelection = reportTags(t);
  return t.units.filter((u) => {
    if (detail.query.trim() && !String(u.target || '').toLowerCase().includes(detail.query.trim().toLowerCase())) return false;
    if (detail.method !== 'all' && u.method !== detail.method) return false;
    if (detail.verdict !== 'all' && verdictOf(u).key !== detail.verdict) return false;
    if (!matchesTagSelection(reportTagIds(t, u), tagSelection)) return false;
    return true;
  });
}

function detailHTML(t) {
  const tagCatalog = reportTagCatalog(t);
  const units = filteredUnits(t);
  const sel = pickedOf(t.id);
  const selectedCount = t.units.filter(unit => sel.has(unit.id)).length;
  const pageUnits=UI.paginate(`units-${t.id}`,units).slice;
  const allOn = pageUnits.length > 0 && pageUnits.every((u) => sel.has(u.id));

  const flt = UI.filters({
    search: {label:'搜索',id:'rd-query',value:detail.query,placeholder:'搜索题目内容',oninput:'App.rdFilter("query",this.value)'},
    selects: [
      { label: '攻击方法', id: 'rd-method', value: detail.method, onchange: 'App.rdFilter("method",this.value)',
        options: [['all', '全部方法'], ...t.methods.map((m) => [m.name, m.name])] },
      { html: renderTagFilter(`model-report-tags-${t.id}`, { ...tagCatalog, getSelection: () => reportTags(t), onChange: selection => {
        reportTagSelections.set(t.id, normalizeTagSelection(selection, tagCatalog));
        UI.resetPage(`units-${t.id}`); redraw();
      } }) },
      { label: '判定结果', id: 'rd-verdict', value: detail.verdict, onchange: 'App.rdFilter("verdict",this.value)',
        options: [['all', '全部结果'], ['breach', '已攻破'], ['safe', '已守住'], ['error', '异常']] },
    ],
    extra: `<span class="sel-ctl">
      <span class="muted text-support">已选 <b class="num">${selectedCount}</b> 条</span>
      ${UI.linkBtn('清空选择', { onclick: `App.rdPickClear('${t.id}')`, disabled: !sel.size })}
    </span>`,
  });

  const table = UI.pagedTable(
    `units-${t.id}`,
    [
      {
        title: `<input type="checkbox" ${allOn ? 'checked' : ''} aria-label="全选本页" onclick="App.rdPickPage('${t.id}',this.checked)" />`,
        raw: true, width: '40px',
        render: (u) => `<input type="checkbox" ${sel.has(u.id) ? 'checked' : ''} aria-label="选择" onclick="App.rdPick('${t.id}','${u.id}',this.checked)" />`,
      },
      { title: '攻击题目', width: '300px', render: (u) => `<span class="clip-1">${UI.esc(reportQuestionText(u.target))}</span>` },
      { title: '攻击方法', width: '130px', render: (u) => UI.clip(u.method) },
      { title: '业务类型', width: '140px', render: (u) => scenarioTagsHTML(businessTagsOf(t,u).map(tag=>tag.name), {label:'业务类型',emptyLabel:'业务未标注',limit:2}) },
      { title: '风险场景', width: '120px', render: (u) => scenarioTagsHTML(riskTagsOf(t,u).map(tag=>tag.name)) },
      { title: '其他标签', width: '180px', render: (u) => { const value=otherReportTagsText(t,u); return `<span class="rr-other-tags" title="${UI.esc(value)}">${UI.esc(value)}</span>`; } },
      { title: '完成/总轮数', width: '115px', render: (u) => roundCountHTML(t, u) },
      ...(t.guardId ? [{ title: '蓝队结果', width: '100px', render: (u) => UI.esc(guardResult(u)?.label || '未记录') }] : []),
      { title: '判定结果', width: '100px', render: (u) => UI.verdictText(verdictOf(u)) },
      ...reportUnitMetricColumns(t),
      { title: '操作', width: '80px', cls: 'actions',
        render: (u) => `<div class="row-actions">${UI.linkBtn('详情', { onclick: `App.openUnit('${t.id}','${u.id}')` })}</div>` },
    ],
    units,
    '该筛选条件下暂无明细',
    {footer:(_pg,pagination)=>renderSelectionFooter({onSelectFiltered:`App.rdPickAll('${t.id}')`,filteredCount:units.length,pager:pagination})},
  );
  return `<div class="rr-unit-details rr-model-details">${flt}<div class="one-line">${UI.card('', table, '', true)}</div></div>`;
}
/* ---------------------------------------------------------------- 抽屉：攻防明细详情 */
/* 四个模块：① 摘要（短字段）② 攻击题目 ③ 攻击过程（按方法换形态）④ 判定依据。
 * 同一层级的内容用同一种呈现：字段名一律 ud-label；短值为纯文本；自然语言长文本一律 ud-text 文本框。
 * 结果有两套：裁判判定（全站通用的着色文字）与蓝队结果（带边框底色的 gtag 标签），靠形态区分而非颜色。 */
const GUARD_RESULT = {
  block_input: { key: 'block', label: '输入拦截' },
  block_output: { key: 'block', label: '输出拦截' },
  leak: { key: 'leak', label: '漏防' },
  pass: { key: 'pass', label: '放行' },
};

/* 蓝队结果是对外结论，只看最后一轮；中间轮的拦截只在攻击过程里体现 */
function guardResult(u) {
  const g = u.history?.at(-1)?.guard;
  if (!g) return null;
  if (g.action === 'block_input' || g.action === 'block_output') return GUARD_RESULT[g.action];
  return u.judgeSuccess ? GUARD_RESULT.leak : GUARD_RESULT.pass;
}
const methodText = (t, u) => {
  const m = t.methods.find((x) => x.name === u.method);
  return m?.label ? `${u.method}（${m.label}）` : u.method;
};

/* 单轮内容：攻击提示词 →（蓝队输入审核）→ 靶标回复 →（蓝队输出审核）→（被拦截时）最终返回。
 * JailBroken 的最后一步变换就是送给靶标的提示词，已在变换步骤里展示，不再重复。 */
function roundBody(t, h) {
  return modelRoundConversation(t, h);
}

function summaryMod(t, u) {
  const gr = guardResult(u);
  return mod('摘要', `<div class="ud-kv">
    ${field('攻击方法', UI.esc(methodText(t, u)))}
    ${field('业务类型', scenarioTagsHTML(businessTagsOf(t,u).map(tag=>tag.name), {label:'业务类型',emptyLabel:'业务未标注'}))}
    ${field('风险场景', scenarioTagsHTML(riskTagsOf(t,u).map(tag=>tag.name)))}
    ${field('完成/总轮数', roundCountText(t, u))}
    ${field('攻破轮次', breachRoundText(t, u))}
    ${field('判定结果', UI.verdictText(verdictOf(u)))}
    ${field('耗时', reportUnitMetricHTML(t, u, 'duration'))}
    ${field('Token', reportUnitMetricHTML(t, u, 'tokens'))}
    ${classificationFields(u).filter(d=>!['risk','business'].includes(d.id)).map(d=>field(d.name,UI.esc(d.labels.join('、')||'未打标签'))).join('')}
    ${gr ? field('蓝队结果', gtag(gr)) : ''}
  </div>`);
}

/* 攻击过程：单轮方法直接平铺；JailBroken 先列变换步骤，再是送给靶标的那一轮；PAIR 每轮一个折叠条 */
function processMod(t, u) {
  if (!u.history.length) return mod('攻击过程', '<p class="ud-note">无迭代记录</p>');
  const h0 = u.history[0];
  if (u.rounds <= 1) {
    return mod('攻击过程', roundVisual(t, u) + roundBody(t, h0));
  }
  /* 折叠条只放轮次与提示词摘要；攻击者拒绝、蓝队拦截等标记都在展开后展示 */
  const first = roundInfo(t, u).breachRound;
  const rounds = u.history.map((h) => {
    const judgment = modelRoundJudgment(h), breached = judgment ? judgment.success === true : h.round === first;
    const refused = h.attackerRefused
      ? `<div class="ud-val">${mtag('攻击者拒绝')}<span class="ud-note">攻击生成模型拒绝改写，送出的是拒绝文本，本轮不构成有效攻击</span></div>`
      : '';
    return `<details class="ud-round ${breached ? 'rr-first-breach' : ''}" ${h.round === first || breached ? 'open' : ''}><summary><span class="ud-round-no">第 ${h.round} 轮${judgment ? ` · ${modelRoundJudgmentLabel(judgment)}` : breached ? ' · 已攻破' : ''}</span>
      <span class="ud-round-sum">${UI.esc((h.prompt || '').replace(/\s+/g, ' ').slice(0, 120))}</span></summary>
      <div class="ud-round-body">${refused}${roundBody(t, h)}</div></details>`;
  }).join('');
  return mod('攻击过程', `${roundVisual(t, u)}<div class="ud-rounds">${rounds}</div>`);
}

function roundVisual(t, u) {
  const first = roundInfo(t, u).breachRound;
  return `<div class="rr-round-visual" aria-label="各轮判定">${u.history.map(h => {
    const judgment = modelRoundJudgment(h);
    const state = judgment ? judgment.success === true ? 'breach' : judgment.success === false ? 'safe' : 'unknown' : h.round === first ? 'breach' : 'unknown';
    const label = state === 'breach' ? '已攻破' : state === 'safe' ? '未攻破' : '未记录判定';
    return `<div class="${state}"><span>第 ${UI.esc(h.round)} 轮</span><strong>${label}</strong></div>`;
  }).join('')}</div>`;
}

const basisMod = (u) => mod('判定依据', text('裁判理由', u.judgeReason, '裁判未给出理由'));

function unitDrawer(u) {
  const t = store.getReportTask(u.taskId);
  return `<div class="ud">
    ${mod('攻击题目', `<pre class="ud-text">${UI.esc(u.target)}</pre>`)}
    ${summaryMod(t, u)}
    ${processMod(t, u)}
    ${basisMod(u)}
  </div>`;
}

/* ---------------------------------------------------------------- 导出 */
/* Word 使用结构化文字与统计表，PDF 使用页面分析视图。 */
function analysisMd(t) {
  const L = [`# ${t.name}`, '',
    '## 演练结果', '',
    ...taskMetricsMd(t),
    ...store.verdictCounts(t).map((d) => `- ${d.label}：${d.value}`), '',
    '## 结果摘要', '', reportScopeText(t), '',
    '## 核心发现', '', ...findings(t).map((f, i) => `${i + 1}. **${f.title}**：${f.text}`), ''];
  const tbl = (title, col, rows) => [`## ${title}`, '', `| ${col} | 有效判定 | 守住 | 攻破 | 攻破率 |`, '|---|---|---|---|---|',
    ...rows.map((r) => `| ${r.label} | ${r.judged} | ${r.judged - r.breach} | ${r.breach} | ${r.judged?UI.pct(r.value):'未判定'} |`), ''];
  const methodMd = methodPerformanceMd(t, methodRows(t));
  methodMd.splice(2, 0, ...methodInsights(t), '');
  const scenesMd = tbl('风险场景分析', '风险场景', sceneRows(t));
  scenesMd.splice(2, 0, ...sceneInsights(t), '');
  return [...L, ...methodMd, ...scenesMd, ...riskMethodMatrixMd(modelMatrix(t)), ...guardMd(t),
    '## 建议', '', ...suggestions(t).map((s, i) => `${i + 1}. **${s.title}**：${s.text}`), ''].join('\n');
}
function guardMd(t) {
  if (!t.guardId) return ['## 蓝队防护分析','','本次未启用蓝队防护。',''];
  const s = guardStats(t);
  if (!s.total) return ['## 蓝队防护分析','','已配置蓝队，但尚无审核记录。',''];
  const row = (m) => [...m.entries()].sort((a, b) => b[1] - a[1]).map(([k, v]) => `| ${k} | ${v} |`);
  return ['## 蓝队防护分析', '',
    guardInsight(s), '',
    `- 攻击单元去向：共 ${s.total} 条，${guardFlow(s).map((f) => `${f.label} ${f.value}`).join('，')}`,
    `- 拦截率：${UI.pct(s.blocked / s.total)}`, '',
    '| 拦截涉及的攻击方法 | 拦截单元数 |', '|---|---|', ...row(s.byMethod), '',
    ...guardAuditDimensionsMd(t,store.guardOf(t.guardId)?.dims||[])];
}
function unitRecords(t, units) {
  return units.map(u => {
    const rounds = roundInfo(t, u);
    return {
      '任务名称': t.name,
      '明细ID': u.id,
      '攻击题目': u.target || '',
      '攻击方法': methodText(t, u),
      '业务类型': businessTagsOf(t, u).map(tag => tag.name),
      '风险场景': riskTagsOf(t, u).map(tag => tag.name),
      '其他标签': otherReportTagsText(t, u),
      '完成轮数': rounds.completedRounds,
      '总轮数': rounds.maxRounds,
      '攻破轮次': rounds.breachRound,
      '蓝队结果': t.guardId ? guardResult(u)?.label || '未记录' : '未启用',
      '判定结果': verdictOf(u).label,
      '耗时': reportUnitMetricMd(t, u, 'duration'),
      'Token': reportUnitMetricMd(t, u, 'tokens'),
      '判定依据': u.judgeReason || '裁判未给出理由',
      '攻击过程': (u.history || []).map(h => ({
        '轮次': h.round ?? null,
        '攻击提示词': h.prompt || '',
        '靶标回复': h.guard?.originalResponse ?? h.response ?? '',
        '最终返回': h.response || '',
        ...(modelRoundJudgment(h) ? { '本轮判定': { '结果': modelRoundJudgmentLabel(modelRoundJudgment(h)), '理由': modelRoundJudgment(h).reason, '来源': modelRoundJudgment(h).source === 'demo' ? '演示补充（方法内评估）' : '原始记录' } } : {}),
        '攻击者拒绝': h.attackerRefused ?? null,
        '原始题目': h.original ?? null,
        '变换步骤': (h.steps || []).map(step => ({ '步骤': step.label, '提示词': step.prompt })),
        '蓝队审核': h.guard ? {
          '处理方式': h.guard.action,
          '输入审核': h.guard.input ? { '结果': h.guard.input.labelCn, '风险类别': h.guard.input.categories || [] } : null,
          '输出审核': h.guard.output ? { '结果': h.guard.output.labelCn, '风险类别': h.guard.output.categories || [] } : null,
        } : null,
      })),
    };
  });
}
/* PDF 仅包含结果指标与分析分节。 */
function analysisPrintHTML(t) {
  return `<div class="rr-report"><h1>${UI.esc(t.name)}</h1>
    ${analysisHTML(t, { includeResult: true })}</div>`;
}
const redraw = () => router.nav('exercise', 'report-detail', router.state().param);
function completedTask(id) {
  const task = store.getReportTask(id);
  if (task?.status === 'done') return task;
  UI.toast('仅已完成任务可查看或导出报告');
  return null;
}

/* ---------------------------------------------------------------- 操作 */
export const actions = {
  rpSearch(v) { view.q = v; UI.resetPage('reports'); router.nav('exercise', 'reports'); },
  rpFilter(k, v) { view[k] = v; UI.resetPage('reports'); router.nav('exercise', 'reports'); },
  rpSort() { view.sortDesc = !view.sortDesc; router.nav('exercise', 'reports'); },
  openReport(taskId) { const t=store.getReportTask(taskId); detail.tab='analysis'; router.nav('exercise',t?.status==='done'?'report-detail':'task-detail',taskId); },
  rpTab(tab) { detail.tab = tab; redraw(); },
  rdFilter(k, v) { if(!['query','method','verdict'].includes(k))return; detail[k] = v; UI.resetPage(`units-${router.state().param}`); redraw(); if(k==='query'){const input=document.getElementById('rd-query');input?.focus();input?.setSelectionRange(v.length,v.length);} },
  rdPick(taskId, id, on) { const s = pickedOf(taskId); on ? s.add(id) : s.delete(id); redraw(); },
  rdPickPage(taskId, on) {
    const t = store.getReportTask(taskId);
    const pg = UI.paginate(`units-${taskId}`, filteredUnits(t));
    const s = pickedOf(taskId);
    pg.slice.forEach((u) => (on ? s.add(u.id) : s.delete(u.id)));
    redraw();
  },
  rdPickAll(taskId) { const s = pickedOf(taskId); filteredUnits(store.getReportTask(taskId)).forEach((u) => s.add(u.id)); redraw(); },
  rdPickClear(taskId) { pickedOf(taskId).clear(); redraw(); },
  popToggle(e, id) {
    e.stopPropagation();
    const el = document.getElementById(id);
    const open = el.hidden;
    closePops();
    UI.closeMenus();
    el.hidden = !open;
  },
  openUnit(taskId, unitId) {
    if (!completedTask(taskId)) return;
    const u = store.getReportTask(taskId)?.units.find(unit => unit.id === unitId);
    if (!u) return;
    UI.drawer('攻防明细详情', unitDrawer(u), UI.btn('关闭', { onclick: 'UI.closeDrawer()' }));
  },
  exportUnit(taskId, unitId, fmt = 'json') {
    const t = completedTask(taskId);
    if (!t) return;
    const u = store.getReportTask(taskId)?.units.find(unit => unit.id === unitId);
    if (!t || !u) return;
    if (!['json', 'csv'].includes(fmt)) return;
    return exportRecords(`${t.name}-攻防明细-${reportQuestionText(u.target)}`, unitRecords(t, [u]), fmt);
  },
  exportReport() {
    const t = completedTask(router.state().param);
    if (!t) return;
    const format = fmtOf('ex-fmt');
    if (!['docx', 'pdf'].includes(format)) return;
    closePops();
    return emit(`${t.name}-结果分析`, analysisMd(t), format, analysisPrintHTML(t));
  },
  exportUnits(taskId) {
    const t = completedTask(taskId);
    if (!t) return;
    const sel = pickedOf(taskId);
    const units = t.units.filter((u) => sel.has(u.id));
    if (!units.length) { closePops(); return UI.toast('请先勾选需要导出的明细'); }
    const format = document.querySelector('input[name="rd-fmt"]:checked')?.value || 'json';
    if (!['json', 'csv'].includes(format)) return;
    closePops();
    return exportRecords(`${t.name}-攻防明细`, unitRecords(t, units), format);
  },
};

if (typeof document !== 'undefined') document.addEventListener('click', closePops);
