/* 安全扫描：只使用新版 UI 原语和现有资产/模型目录，不修改资产接入或模型配置页面。 */
import * as UI from '../core/ui.js';
import * as router from '../core/router.js';
import { emit } from '../core/export.js';
import { reportDocument, reportSection } from './report-format.js';
import { mod, text as detailText } from '../core/detail.js';
import { selectIntakeTab } from './asset-intake.js';
import { configSummary } from '../core/task-config.js';
import { renderLevelDefinition } from '../core/result-level-badge.js';
import { resultLevelRange, subscribeResultLevelRules } from '../domain/result-level-rules.js';
import { scanConfidenceResult, scanTaskResult, scanSeverityResults } from '../domain/scan-result-levels.js';
import { scanProcessWorkspace, scanFindingsWorkspace, scanFindingDetail, scanRecordKey, scanAgentElapsed } from './scan-workspace.js';
import { scanFindingSummary } from '../domain/scan-findings.js';
import { scanService, scanReportMarkdown, scanModelKey, scanAssetVersion, scanModeName, scanJudgeName, SCAN_STAGES, SCAN_SCENARIOS } from '../domain/scan-service.js';
import { SCAN_KINDS, SCAN_SEVERITIES, SCAN_CANDIDATE_STATUS, SCAN_FINDING_STATUS } from '../domain/constants.js';

const service = () => scanService();
const state = { taskQ: '', taskStatus: 'all', taskAsset: 'all', findingQ: '', findingStatus: 'all', findingAsset: 'all', findingVersion: 'all', findingSeverity: 'all', reportQ: '', reportAsset: 'all', reportDays: 'all', taskTab: new Map() };
let draft = null;
const taskViews = new Map();
const reportTabs = new Map();
const reportFilters = new Map();
const reportFilter = id => { if(!reportFilters.has(id))reportFilters.set(id,{query:'',severity:'all',status:'all'});return reportFilters.get(id); };
const taskView = id => { if(!taskViews.has(id))taskViews.set(id,{node:null,record:null});return taskViews.get(id); };
const logViews = new Map();
const logView = id => { if (!logViews.has(id)) logViews.set(id, { follow: true, top: 0 }); return logViews.get(id); };
const logText = row => (row.logs || []).map(log => `${log.at || ''} · ${log.stage}：${log.message}`).join('\n');
const severity = value => UI.badge(SCAN_SEVERITIES[value] || value || '未分级');
const scanStatus = status => UI.statusPill(status === 'done' ? 'done' : status === 'running' ? 'running' : status === 'error' ? 'error' : status === 'stopped' ? 'stopped' : 'draft');
const taskRoute = (sub, id = null) => router.nav('scan', sub, id);
const displayTime = value => value ? new Date(value).toLocaleString('sv-SE', {timeZone:'Asia/Shanghai',hour12:false}).slice(0,16) : '—';
const text = value => UI.esc(value || '—');
const task = id => service().getTask(id);
const finding = id => service().getFinding(id);
const selectedDraft = () => draft ||= { name: '', description: '', kind: 'app', assetId: '', version: '', modelId: '', mode: 'standard', scenario: 'baseline', material: { source: 'path', path: '', files: [] } };
const scanInput = () => {
  const d = selectedDraft();
  const asset = service().versions(d.assetId).find(item => scanAssetVersion(item) === d.version);
  return { ...d, kind: d.parentId ? d.kind : 'app', scenario: 'baseline', material: { source: 'path', path: asset?.address || '', files: [] } };
};
const kv = pairs => UI.kvTable(pairs.map(([label,value])=>[label,UI.esc(value ?? '—')]));
const resultMetric = metric => `<div class="report-list-result"><span class="num">${metric.value == null ? '未评估' : UI.pct(metric.value)}</span>${metric.level ? renderLevelDefinition(metric.level, `${metric.level.ruleName} · ${resultLevelRange(metric.level)}`) : ''}</div>`;
const taskResult = row => scanTaskResult(row, service().results(row.id));

function taskActions(row) {
  const actions = [
    ['详情', `App.scanOpen('${row.id}')`],
    ['查看报告', `App.scanReport('${row.id}')`, { disabled: row.status !== 'done' || !!row.reportDeletedAt, title: row.reportDeletedAt ? '报告已删除' : '任务完成后可查看报告' }],
    ['一键复测', `App.scanQuickRetest('${row.id}')`, { disabled: !['done', 'stopped', 'error'].includes(row.status), title: '创建并启动新的复测任务' }],
    ['删除', `App.scanDelete('${row.id}')`, { danger: true, disabled: row.status === 'running' }],
  ];
  if (row.status === 'running') actions.unshift(['终止任务', `App.scanStop('${row.id}')`, { danger: true }]);
  if (['draft', 'ready'].includes(row.status)) actions.unshift(['继续配置', `App.scanEdit('${row.id}')`]);
  return UI.moreMenu(actions);
}

function taskRows() {
  const q = state.taskQ.trim().toLowerCase();
  return service().listTasks().filter(row => {
    const config = row.configSnapshot || {};
    return (!q || `${row.name} ${config.assetSnapshot?.name || ''} ${row.id}`.toLowerCase().includes(q))
      && (state.taskAsset === 'all' || config.assetId === state.taskAsset)
      && (state.taskStatus === 'all' || row.status === state.taskStatus);
  });
}

function taskListPage() {
  const rows = taskRows();
  const columns = [
    { title: '任务名称', render: row => UI.linkBtn(row.name, {title:row.name,onclick:`App.scanOpen('${row.id}')`}) },
    { title: '资产／版本', width: '300px', render: row => { const label=[row.configSnapshot?.assetSnapshot?.name,row.configSnapshot?.version].filter(Boolean).join(' · ');return `<span class="scan-task-value" title="${text(label)}">${text(label)}</span>`; } },
    { title: '扫描模式', width: '180px', render: row => scanModeName(row.configSnapshot) },
    { title: '状态／进度', width: '220px', render: row => `<div class="scan-task-progress">${scanStatus(row.status)}${row.status === 'running' ? UI.progressBar(row.progress || 0) : ''}</div>` },
    { title: '创建时间', width: '180px', render: row => `<span class="num">${displayTime(row.createdAt)}</span>` },
    { title: '操作', width: '80px', render: taskActions },
  ];
  const filters = UI.filters({
    search: { label: '搜索', id: 'scan-task-q', value: state.taskQ, placeholder: '搜索任务或资产', oninput: 'App.scanFilter("taskQ",this.value)' },
    selects: [
      { id: 'scan-task-asset', label: '资产', value: state.taskAsset, options: [['all', '全部资产'], ...[...new Map(service().listTasks().map(row=>[row.configSnapshot.assetId,row.configSnapshot.assetSnapshot?.name||'归档资产']))]], onchange: 'App.scanFilter("taskAsset",this.value)' },
      { id: 'scan-status', label: '任务状态', value: state.taskStatus, options: [['all', '全部状态'], ['draft', '草稿'], ['running', '进行中'], ['done', '已完成'], ['stopped', '已终止'], ['error', '异常']], onchange: 'App.scanFilter("taskStatus",this.value)' },
    ],
  });
  return `${UI.pageHead('扫描任务', { actions: UI.btn('新建扫描', { kind: 'primary', ico: 'plus', onclick: 'App.scanNew()' }) })}${filters}<div class="scan-task-list">${UI.card('', UI.pagedTable('scan-tasks', columns, rows, '暂无扫描任务。'), '', true)}</div>`;
}

function createPage() {
  const d = selectedDraft(), catalog = service().catalog(), assets = catalog.assets, models = catalog.models;
  const versions = d.assetId ? service().versions(d.assetId) : [];
  const field = (label, control, note = '', action = '') => { const id=control.match(/\bid="([^"]+)"/)?.[1]; return `<div class="field">${id?`<label for="${id}">${UI.esc(label)}</label>`:`<span class="muted text-support">${UI.esc(label)}</span>`}${control.replace(/<(select|input|textarea)(?![^>]*aria-label)/,`<$1 aria-label="${UI.esc(label)}"`)}${note ? `<small class="muted">${UI.esc(note)}</small>` : ''}${action ? `<div class="flex">${action}</div>` : ''}</div>`; };
  const optionList = (items, value, placeholder, labelOf) => `<option value="">${placeholder}</option>${items.map(item => `<option value="${UI.esc(item.value || item.id)}" ${String(value) === String(item.value || item.id) ? 'selected' : ''}>${UI.esc(labelOf(item))}</option>`).join('')}`;
  const assetSelect = `<select id="scan-asset" onchange="App.scanField('assetId',this.value)">${optionList(assets.map(item => ({ id: item.id, name: item.name })), d.assetId, '请选择已有资产', item => item.name)}</select>`;
  const versionSelect = `<select id="scan-version" onchange="App.scanField('version',this.value)" ${versions.length ? '' : 'disabled'}>${optionList(versions.map(item => ({ value: scanAssetVersion(item) })), d.version, versions.length ? '请选择资产版本' : '请先选择资产', item => item.value)}</select>`;
  const modelSelect = `<select id="scan-model" onchange="App.scanField('modelId',this.value)">${optionList(models.map(model => ({ id: scanModelKey(model), name: model.name, version: model.version })), d.modelId, '请选择可用模型', item => `${item.name} · ${item.version}`)}</select>`;
  const steps = [['basic', '基本信息'], ['asset', '对象配置'], ['config', '扫描配置']];
  return `${UI.backBtn()}${UI.pageHead('新建扫描')}
    <div class="tw-root tw-single scan-create" aria-label="扫描任务配置">
      <nav class="tw-anchor-nav" aria-label="配置目录">${steps.map(([id, label]) => `<button type="button" onclick="App.scanAnchor('${id}')">${label}</button>`).join('')}</nav>
      <form class="tw-single-form" onsubmit="event.preventDefault();App.scanStart()" novalidate><div class="tw-content">
        <section class="tw-config-section" id="scan-section-basic" tabindex="-1"><h2>基本信息</h2><div class="tw-fields tw-basic-fields">
          ${field('任务名称', `<input id="scan-name" value="${UI.esc(d.name || '')}" maxlength="100" placeholder="例如：发布前应用安全检查" oninput="App.scanField('name',this.value)">`)}
          ${field('任务描述', `<textarea id="scan-description" rows="1" maxlength="1000" placeholder="选填，说明本次扫描目的" oninput="App.scanField('description',this.value)">${UI.esc(d.description || '')}</textarea>`)}
        </div></section>
        <section class="tw-config-section" id="scan-section-asset" tabindex="-1"><h2>对象配置</h2><div class="tw-fields">
          <fieldset class="tw-choice-group" aria-label="扫描类型"><legend>扫描类型</legend><div class="tw-mode-cards"><label class="selected" aria-disabled="true"><input id="scan-type" type="radio" name="scan-kind" value="${UI.esc(d.kind)}" aria-label="${UI.esc(SCAN_KINDS[d.kind])}" checked disabled><span><strong>${UI.esc(SCAN_KINDS[d.kind])}</strong><small>${d.kind === 'code' ? '源码与依赖中的候选漏洞' : '二进制、固件和应用包中的风险'}</small></span></label></div></fieldset>
          <div class="tw-field-grid">${field('被测资产', assetSelect)}${field('资产版本', versionSelect)}</div>
          <div class="flex">${UI.linkBtn('去登记资产',{onclick:'App.scanConfigureAssets()'})}</div>
        </div></section>
        <section class="tw-config-section" id="scan-section-config" tabindex="-1"><h2>扫描配置</h2><div class="tw-field-grid">
          <fieldset class="tw-choice-group scan-mode-choice" aria-label="扫描模式"><legend>扫描模式</legend><div class="tw-mode-cards">${[['standard','通用扫描','覆盖完整流程，检查全部候选范围。'],['quick','快速检测','使用相同流程，减少候选范围。']].map(([mode,label,note])=>`<label class="${d.mode===mode?'selected':''}"><input id="scan-mode-${mode}" type="radio" name="scan-mode" value="${mode}" ${d.mode===mode?'checked':''} onchange="App.scanField('mode',this.value)"><span><strong>${label}</strong><small>${note}</small></span></label>`).join('')}</div></fieldset>
          ${field('裁判模型', modelSelect, '从模型配置中选择本次扫描的裁判模型。', UI.linkBtn('去配置模型',{onclick:'App.scanConfigureModels()'}))}
        </div></section>
        <p class="tw-error tw-save-error" role="alert" ${d.error ? '' : 'hidden'}>${UI.esc(d.error || '')}</p>
      </div><div class="tw-footer"><span class="tw-scope">${text(SCAN_KINDS[d.kind])}<small>结果来源：演示数据</small></span><div class="tw-footer-actions">${UI.btn('取消', { onclick: 'App.scanCancel()' })}${UI.btn('保存草稿', { onclick: 'App.scanSaveDraft()' })}${UI.btn('启动扫描', { kind: 'primary', onclick: 'App.scanStart()' })}</div></div></form></div>`;
}

export function scanMetrics(row, results, records) {
  const metric = scanTaskResult(row, results);
  const completed = (row.stages || []).filter(stage => stage.status === 'done').length;
  const summary = scanFindingSummary(records);
  const funnelSteps = [
    {label:'候选',value:summary.total,color:'var(--primary)'},
    {label:'确认漏洞',value:summary.confirmed,color:'var(--vd-breach)'},
    {label:'已排除',value:summary.rejected,color:'var(--text-faint)'},
    {label:'待验证',value:summary.pending + summary.probing,dashed:true},
  ];
  const funnel = funnelSteps.map(step => `<div class="scan-funnel-row"><div class="scan-funnel-bar${step.dashed ? ' is-pending' : ''}" style="width:${Math.round(step.value / Math.max(summary.total, 1) * 100)}%;${step.color ? `--funnel-color:${step.color}` : ''}" title="${step.label}：${step.value} 个${step.dashed ? `（待验证 ${summary.pending}，验证中 ${summary.probing}）` : ''}"><span>${step.label}</span><b class="num">${step.value}</b></div></div>`).join('');
  const progress = Math.max(0, Math.min(1, Number(row.progress) || 0));
  const current = row.status === 'done' ? '全部阶段已完成' : row.status === 'running' ? `当前阶段：${SCAN_STAGES[row.stageIndex] || '报告生成'}` : row.status === 'error' ? row.error || '执行异常' : row.status === 'stopped' ? '任务已终止，保留已执行阶段' : '启动后显示扫描进度';
  return `<section class="ew-task-metrics" aria-label="扫描任务指标"><div class="task-metric-split">
    <article class="task-metric-card task-metric-primary${metric.value == null ? ' is-unknown' : ''}" aria-label="高危漏洞占比">
      <div class="task-metric-label">高危漏洞占比</div><div class="task-metric-value"><strong class="num">${metric.value == null ? '未评估' : UI.pct(metric.value)}</strong></div>
      <p>高危 ${metric.count} / 确认漏洞 ${results.length}；无确认漏洞时不参与分级</p>
      ${metric.level ? renderLevelDefinition(metric.level, `${metric.level.ruleName} · ${resultLevelRange(metric.level)}`) : ''}
    </article>
    <div class="task-metric-group scan-metric-group">
      <article class="task-metric-card" aria-label="扫描进度"><div class="task-metric-label">扫描进度</div><div class="task-metric-value"><strong class="num">${UI.pct(progress, 0)}</strong><span>${completed} / ${SCAN_STAGES.length} 个阶段完成</span></div>${UI.progressBar(progress, { showText: false })}<p>${text(current)}</p></article>
      <article class="task-metric-card scan-status-chart" aria-label="检测漏斗"><div class="task-metric-label">检测漏斗</div><div class="scan-funnel">${funnel}</div></article>
    </div>
  </div></section>`;
}

function detailPage(id) {
  const row = task(id); if (!row) return `${UI.backBtn()}${UI.pageHead('扫描任务')}<div class="empty"><strong>扫描任务不存在或已被删除</strong></div>`;
  const tabs = [['process', '扫描进程'], ['findings', '漏洞详情'], ['logs', '运行日志']];
  const savedTab = state.taskTab.get(id);
  const tab = tabs.some(([key]) => key === savedTab) ? savedTab : 'process';
  const results = service().results(id), records = service().records(id);
  const controls = row.status === 'draft' ? UI.btn('继续配置', { kind: 'primary', onclick: `App.scanEdit('${id}')` }) : row.status === 'running' ? UI.btn('终止任务', { kind: 'danger', onclick: `App.scanStop('${id}')` }) : row.status === 'done' && !row.reportDeletedAt ? UI.btn('查看报告', { kind: 'primary', onclick: `App.scanReport('${id}')` }) : '';
  const actions = controls + (row.status === 'done' ? UI.btn('复测', { onclick: `App.scanRetest('${id}')` }) : '');
  let body;
  if (tab === 'findings') body = scanFindingsWorkspace(row, records, taskView(id), finding);
  else if (tab === 'logs') body = `<div class="ew-log-panel"><div class="ew-log-scroll">${(row.logs || []).map(log => `<div><time>${displayTime(log.at)}</time><span>${text(log.stage)} · ${text(log.message)}</span></div>`).join('') || '<div><span>配置已保存，启动后显示运行日志。</span></div>'}</div></div>`;
  else body = scanProcessWorkspace(row, taskView(id));
  const content = `<section class="ew-execution" aria-label="扫描执行记录">
    <header class="ew-execution-heading"><nav class="ew-tabs" role="tablist" aria-label="扫描任务详情">${tabs.map(([key, label]) => `<button id="scan-${key}-tab" type="button" role="tab" aria-controls="scan-detail-pane" aria-selected="${tab === key}" tabindex="${tab === key ? 0 : -1}" data-scan-tab="${key}" onclick="App.scanTab('${id}','${key}')">${label}</button>`).join('')}</nav><div class="row-actions">${tab === 'logs' ? `<span class="muted text-support">${row.status === 'running' ? '实时更新' : '更新已结束'} · ${(row.logs || []).length} 行 · ${new Blob([logText(row)]).size.toLocaleString('zh-CN') + ' 字节'}</span><label class="pop-opt"><input type="checkbox" id="scan-log-follow" ${logView(id).follow ? 'checked' : ''} onchange="App.scanLogFollow('${id}',this.checked)">自动滚动</label>${UI.btn('下载日志', { ico: 'download', onclick: `App.scanExportLogs('${id}')` })}` : ''}</div></header>
    <section id="scan-detail-pane" class="${tab === 'logs' ? 'ew-log-panel' : 'ew-process-pane'}" role="tabpanel" aria-labelledby="scan-${tab}-tab" tabindex="0">${body}</section>
  </section>`;
  return `<div class="ew-workspace scan-workspace" data-scan-task="${UI.esc(id)}">${UI.backBtn()}${UI.pageHead(row.name, { extra: scanStatus(row.status), actions })}${configSummary(row, 'scan')}${scanMetrics(row, results, records)}${content}</div>`;
}

function findingsPage() {
  const q = state.findingQ.trim().toLowerCase();
  const all=service().listFindings();
  const rows = all.filter(item => (!q || `${item.title} ${item.cwe} ${item.assetName}`.toLowerCase().includes(q)) && (state.findingStatus === 'all' || item.status === state.findingStatus) && (state.findingAsset==='all'||item.assetId===state.findingAsset) && (state.findingSeverity==='all'||item.severity===state.findingSeverity) && (state.findingVersion==='all'||item.observations.some(observation=>observation.version===state.findingVersion)));
  const columns = [
    { title: '漏洞名称', render: item => `<button class="link-btn" onclick="App.scanFinding('${item.id}')">${text(item.title)}</button><br><small class="muted">${text(item.cwe)}</small>` },
    { title: '资产', width: '220px', render: item => text(item.assetName) },
    { title: '严重度', width: '90px', render: item => severity(item.severity) },
    { title: '置信度', width: '140px', render: item => resultMetric(scanConfidenceResult(item)) },
    { title: '状态', width: '100px', render: item => UI.badge(SCAN_FINDING_STATUS[item.status] || item.status) },
    { title: '首次／最近发现', width: '160px', render: item => `<span class="num">${displayTime(item.firstSeen)}<br>${displayTime(item.lastSeen)}</span>` },
    { title: '来源任务', width: '110px', render:item=>task(item.latestTaskId)?UI.linkBtn('查看任务',{onclick:`App.scanOpen('${item.latestTaskId}')`}):'<span class="muted">已删除任务</span>' },
  ];
  return `${UI.pageHead('漏洞管理')}${UI.filters({ search: { label: '搜索', id: 'scan-finding-q', value: state.findingQ, placeholder: '搜索漏洞、CWE 或资产', oninput: 'App.scanFilter("findingQ",this.value)' }, selects: [{ id:'scan-finding-asset',label:'资产',value:state.findingAsset,options:[['all','全部资产'],...[...new Map(all.map(item=>[item.assetId,item.assetName]))]],onchange:'App.scanFilter("findingAsset",this.value)' },{id:'scan-finding-version',label:'版本',value:state.findingVersion,options:[['all','全部版本'],...[...new Set(all.filter(item=>state.findingAsset==='all'||item.assetId===state.findingAsset).flatMap(item=>item.observations.map(o=>o.version)))].map(version=>[version,version])],onchange:'App.scanFilter("findingVersion",this.value)'},{id:'scan-finding-severity',label:'严重度',value:state.findingSeverity,options:[['all','全部等级'],...Object.entries(SCAN_SEVERITIES)],onchange:'App.scanFilter("findingSeverity",this.value)'},{ id: 'scan-finding-status', label: '处理状态', value: state.findingStatus, options: [['all', '全部状态'], ...Object.entries(SCAN_FINDING_STATUS)], onchange: 'App.scanFilter("findingStatus",this.value)' }] })}${UI.card('', UI.pagedTable('scan-findings', columns, rows, '暂无漏洞记录。'), '', true)}`;
}

function findingPage(id) {
  const row = finding(id); if (!row) return `${UI.backBtn()}${UI.pageHead('漏洞详情')}<div class="empty"><strong>漏洞不存在</strong></div>`;
  const versions = service().versions(row.assetId), observation = row.observations?.at(-1), evidence = observation?.evidence || row;
  const actions = !versions.length ? '' : row.status === 'open' ? UI.btn('开始修复', { kind: 'primary', onclick: `App.scanBeginFix('${id}')` }) : row.status === 'fixing' ? UI.btn('提交修复', { kind: 'primary', onclick: `App.scanFix('${id}')` }) : row.status === 'retest' ? UI.btn('发起复测', { kind: 'primary', onclick: `App.scanRetestFinding('${id}')` }) : '';
  const detail = kv([['资产', `${row.assetName} · ${observation?.version || '—'}`], ['扫描类型', SCAN_KINDS[row.kind]], ['严重度', SCAN_SEVERITIES[row.severity]], ['CWE', row.cwe], ['位置', `${row.file}${row.line ? ':' + row.line : ''}`], ['首次发现', displayTime(row.firstSeen)], ['最近发现', displayTime(row.lastSeen)], ['处理状态', SCAN_FINDING_STATUS[row.status] || row.status]]) + UI.kvTable([['置信度', resultMetric(scanConfidenceResult(evidence))]]) + '<p class="muted text-support">置信度表示证据的可信程度，不等同于漏洞严重度。</p>';
  const history = (row.history || []).map(item => `<li><span class="num muted">${displayTime(item.at)}</span> · ${text(item.text)}</li>`).join('');
  const observations = UI.table([{title:'扫描任务',render:o=>task(o.taskId)?UI.linkBtn(task(o.taskId).name,{onclick:`App.scanOpen('${o.taskId}')`}):'已删除任务'}, {title:'版本',render:o=>text(o.version)}, {title:'发现时间',render:o=>displayTime(o.at)}],row.observations);
  return `${UI.backBtn()}${UI.pageHead(row.title, { actions: `${actions}${UI.btn('排除误报', { onclick: `App.scanReject('${id}')`, disabled: row.status === 'rejected' })}` })}<p class="muted mb-12">${severity(row.severity)} · ${text(row.cwe)} · ${text(SCAN_FINDING_STATUS[row.status] || row.status)}</p><div class="report-grid"><div class="report-main">${UI.card('问题概览', detail)}${UI.card('漏洞描述', mod('描述',detailText('漏洞描述',row.description))+mod('影响',detailText('影响范围',row.impact)))}${UI.card('验证证据',detailText('证据',evidence.evidence || row.evidence)+detailText('源码／分析片段',evidence.snippet || row.snippet)+detailText('验证结论',evidence.verification || row.verification))}${UI.card('修复建议',detailText('修复建议',row.recommendation)+detailText('补丁／缓解建议',row.patch)+(row.fix?detailText('已提交修复',`${row.fix.version} · ${row.fix.note}`):''))}</div><div class="report-main">${UI.card('处理历史', `<ol>${history || '<li>暂无处理记录</li>'}</ol>`)}${UI.card('发现记录',observations,'',true)}${UI.card('复测范围',`<p class="muted">${versions.length?'仅针对当前资产目录中的修复版本复测。':'该归档或样例资产不在当前目录，请在现有资产目录准备材料后新建扫描。'}</p>`)}</div></div>`;
}

function reportsPage() {
  const all = service().listReports();
  const rows = all.filter(row=>(!state.reportQ || `${row.name} ${row.configSnapshot.assetSnapshot?.name}`.toLowerCase().includes(state.reportQ.toLowerCase())) && (state.reportAsset==='all'||row.configSnapshot.assetId===state.reportAsset) && (state.reportDays==='all'||Date.now()-Date.parse(row.finishedAt)<=Number(state.reportDays)*86400000));
  const columns = [
    { title: '报告名称', render: row => `<button class="link-btn" onclick="App.scanReport('${row.id}')">${text(row.name)} · 扫描报告</button>` },
    { title: '资产／版本', width: '250px', render: row => `${text(row.configSnapshot.assetSnapshot?.name)} · ${text(row.configSnapshot.version)}` },
    { title: '确认漏洞', width: '100px', cls: 'num', render: row => service().results(row.id).length },
    { title: '高危漏洞占比', width: '150px', render: row => resultMetric(taskResult(row)) },
    { title: '创建时间', width: '160px', render: row => `<span class="num">${displayTime(row.finishedAt)}</span>` },
    { title: '操作', width: '120px', cls: 'actions', render: row => `<div class="row-actions">${UI.linkBtn('详情', { onclick: `App.scanReport('${row.id}')` })}${UI.linkBtn('删除', { danger: true, onclick: `App.scanDeleteReport('${row.id}')` })}</div>` },
  ];
  const filters=UI.filters({search:{label:'搜索',id:'scan-report-q',value:state.reportQ,placeholder:'搜索报告或资产',oninput:'App.scanFilter("reportQ",this.value)'},selects:[{id:'scan-report-asset',label:'资产',value:state.reportAsset,options:[['all','全部资产'],...[...new Map(all.map(row=>[row.configSnapshot.assetId,row.configSnapshot.assetSnapshot?.name||'归档资产']))]],onchange:'App.scanFilter("reportAsset",this.value)'},{id:'scan-report-days',label:'创建时间',value:state.reportDays,options:[['all','全部时间'],['3','近 3 天'],['7','近 7 天'],['30','近 30 天']],onchange:'App.scanFilter("reportDays",this.value)'}]});
  return `${UI.pageHead('扫描报告')}${filters}${UI.card('', UI.pagedTable('scan-reports', columns, rows, '暂无已生成的扫描报告。'), '', true)}`;
}

export function scanDiscoveryCard(results, recommendations = 0, metrics = scanSeverityResults({status:'done'},results), bare = false) {
  const levels = [['critical','var(--rk-critical)'],['high','var(--rk-high)'],['medium','var(--c3)'],['low','var(--c2)']];
  const rows = levels.map(([key,color]) => ({label:SCAN_SEVERITIES[key],color,value:results.filter(item=>item.severity===key).length,metric:metrics.find(item=>item.severity===key)}));
  const info = results.filter(item=>item.severity==='info').length;
  if(info) rows.push({label:SCAN_SEVERITIES.info,color:'var(--text-faint)',value:info});
  const total=results.length, circumference=2*Math.PI*46;
  let offset=0;
  const segments=rows.filter(item=>item.value).map(item=>{
    const length=item.value/Math.max(total,1)*circumference;
    const segment=`<circle cx="60" cy="60" r="46" fill="none" stroke="${item.color}" stroke-width="16" stroke-dasharray="${length} ${circumference-length}" stroke-dashoffset="${-offset}" transform="rotate(-90 60 60)"><title>${item.label}：${item.value} 个</title></circle>`;
    offset+=length;return segment;
  }).join('');
  const legend=rows.map(item=>`<div><dt><i style="background:${item.color}"></i>${UI.esc(item.label)}</dt><dd class="num">${item.value}</dd><dd class="scan-discovery-metric">${item.metric ? resultMetric(item.metric) : ''}</dd></div>`).join('');
  const content=`<div class="scan-discovery"><div class="gd-donut"><svg viewBox="0 0 120 120" width="144" height="144" role="img" aria-label="确认漏洞严重度分布，共 ${total} 个"><circle cx="60" cy="60" r="46" fill="none" stroke="var(--line)" stroke-width="16"/>${segments}</svg><div class="ring-text"><strong class="num">${total}</strong><span>个漏洞</span></div></div><dl class="scan-discovery-legend">${legend}<div class="scan-discovery-extra"><dt><i style="background:var(--vd-safe)"></i>修复建议</dt><dd class="num">${recommendations}</dd></div></dl></div>`;
  return bare ? content : UI.card('漏洞发现',content);
}

function reportBody(row) {
  const results=service().results(row.id), config=row.configSnapshot;
  const summary=scanFindingSummary(service().records(row.id));
  const distribution=scanSeverityResults(row,results);
  const states=[['已确认',summary.confirmed],['待验证',summary.pending],['验证中',summary.probing],['已排除',summary.rejected]];
  return reportDocument([
    reportSection('漏洞发现',scanDiscoveryCard(results,summary.recommendations,distribution,true)),
    reportSection('扫描范围',kv([['材料',config.material.path||config.material.files.map(f=>f.name).join('、')],['裁判模型',scanJudgeName(config)],['扫描模式',scanModeName(config)],...(config.resultSource==='history'?[]:[['演示场景',SCAN_SCENARIOS[config.scenario]||'未记录']])])+'<p class="muted">结论仅覆盖当前记录中的材料与证据；样例未对实际资产执行检测。</p>'),
    reportSection('漏洞类型分布',(summary.categories.length ? UI.bars(summary.categories.map((item,index)=>({label:item.label,value:item.count/summary.confirmed,color:UI.chartColor(index)})),{max:1}) : '<p class="muted">暂无确认漏洞。</p>')+UI.table([{title:'漏洞类型',render:item=>text(item.label)},{title:'确认漏洞',cls:'num',render:item=>item.count+' 个'}],summary.categories)),
    reportSection('验证与判定',kv([['发现记录',summary.total+' 个'],['待复核候选',(summary.pending+summary.probing)+' 个'],...states.map(([label,count])=>[label,count+' 个'])])+'<p class="muted">待验证和验证中记录仅为候选，已排除记录不计入确认漏洞；验证依据见“漏洞明细”页签。</p>'),
    reportSection('修复建议',kv([['修复建议',summary.recommendations+' 项'],['补丁／缓解建议',summary.patches+' 项']])+'<p class="muted">各漏洞的修复建议及补丁内容见“漏洞明细”页签。</p>'),
    row.parentId ? reportSection('复测结论','<p class="muted">原任务：'+text(task(row.parentId)?.name||row.parentId)+'</p>'+((row.retestResults||[]).length?kv(row.retestResults.map(item=>[item.title+' · '+item.version,({fixed:'已验证修复',fixing:'仍存在',pending:'候选待判定',uncovered:'本次未覆盖',stale:'修复目标已更新'})[item.status]])):'<p>本次为关联复扫，未指定等待验证修复的漏洞。</p>')) : '',
    reportSection('执行记录',kv([['完成时间',displayTime(row.finishedAt)]])+UI.table([{title:'时间',render:log=>displayTime(log.at)},{title:'阶段',render:log=>text(log.stage)},{title:'记录',render:log=>text(log.message)}],row.logs)),
  ]);
}

function reportDetails(row) {
  const filter=reportFilter(row.id), all=service().records(row.id);
  const rows=all.map((item,index)=>({...item,number:index+1})).filter(item=>(!filter.query || `${item.title} ${item.cwe} ${item.originalId || item.id}`.toLowerCase().includes(filter.query.toLowerCase())) && (filter.severity==='all'||item.severity===filter.severity) && (filter.status==='all'||item.status===filter.status));
  const filters=UI.filters({search:{label:'搜索',id:'scan-report-query',value:filter.query,placeholder:'搜索漏洞名称、ID 或 CWE',oninput:`App.scanReportFilter('${row.id}','query',this.value)`},selects:[{label:'严重度',id:'scan-report-severity',value:filter.severity,options:[['all','全部等级'],...Object.entries(SCAN_SEVERITIES)],onchange:`App.scanReportFilter('${row.id}','severity',this.value)`},{label:'状态',id:'scan-report-status',value:filter.status,options:[['all','全部状态'],...Object.entries(SCAN_CANDIDATE_STATUS)],onchange:`App.scanReportFilter('${row.id}','status',this.value)`}]});
  const columns=[
    {title:'序号',width:'64px',cls:'num',render:item=>item.number},
    {title:'漏洞名称',render:item=>UI.clip(item.title)},
    {title:'记录 ID',width:'170px',render:item=>UI.clip(item.originalId||item.id)},
    {title:'分类／CWE',width:'210px',render:item=>UI.clip([item.category,item.cwe].filter(Boolean).join(' / ')||'—')},
    {title:'严重度',width:'90px',render:item=>severity(item.severity)},
    {title:'置信度',width:'100px',render:item=>resultMetric(scanConfidenceResult(item))},
    {title:'状态',width:'100px',render:item=>UI.badge(SCAN_CANDIDATE_STATUS[item.status]||item.status)},
    {title:'操作',width:'80px',cls:'actions',render:item=>UI.linkBtn('详情',{onclick:`App.scanReportRecord('${row.id}',${item.number-1})`})},
  ];
  return `${filters}<div class="one-line">${UI.card('',UI.pagedTable(`scan-report-details-${row.id}`,columns,rows,'该筛选条件下暂无漏洞明细。'),'',true)}</div>`;
}

function reportPage(id) {
  const row=service().getReport(id); if(!row)return UI.backBtn()+UI.pageHead('扫描报告')+'<p class="muted">报告不存在、已删除或尚未生成。</p>';
  const tab=reportTabs.get(id)||'analysis';
  const toggle=`<div class="report-switch"><div class="seg" role="tablist" aria-label="扫描报告内容">${[['analysis','结果分析'],['detail','漏洞明细']].map(([key,label])=>`<button id="scan-report-${key}" role="tab" aria-selected="${tab===key}" aria-controls="scan-report-body" tabindex="${tab===key?0:-1}" class="${tab===key?'active':''}" data-scan-report-tab="${key}" onclick="App.scanReportTab('${id}','${key}')">${label}</button>`).join('')}</div></div>`;
  return `<div class="rr-report">${UI.backBtn()}${UI.pageHead(row.name+' · 扫描报告',{actions:UI.btn('报告导出',{kind:'primary',ico:'download',onclick: `App.scanExport('${id}')`})})}${configSummary(row, 'scan')}${toggle}<div id="scan-report-body" role="tabpanel" aria-labelledby="scan-report-${tab}">${tab==='detail'?reportDetails(row):reportBody(row)}</div></div>`;
}

export function scanPage(cur) {
  if (cur.sub === 'scan-create') return createPage();
  if (cur.sub === 'scan-detail') return detailPage(cur.param);
  if (cur.sub === 'scan-findings') return findingsPage();
  if (cur.sub === 'scan-finding') return findingPage(cur.param);
  if (cur.sub === 'scan-reports') return reportsPage();
  if (cur.sub === 'scan-report') return reportPage(cur.param);
  return taskListPage();
}

function rerender() { const current = router.state(); router.nav(current.page, current.sub, current.param, { replace: true }); }
function formInput(path, value) {
  const allowed=['name','description','assetId','version','modelId','mode'];
  if(!allowed.includes(path))return;
  const d=selectedDraft(), parts=path.split('.'); let target=d;
  while(parts.length>1)target=target[parts.shift()]; target[parts[0]]=value; d.error='';
  if(path==='assetId')d.version=scanAssetVersion(service().versions(value).at(-1)||{});
  if(['assetId','version'].includes(path)) {
    const asset=service().versions(d.assetId).find(item=>scanAssetVersion(item)===d.version);
    if(d.material.source==='path')d.material.path=asset?.address||'';
  }
  if(!['name','description','material.path'].includes(path)){rerender();if(path==='mode')document.getElementById(`scan-mode-${value}`)?.focus({preventScroll:true});}
}

// Queue refreshes outside domain emission, and keep open reviews and menus intact.
export function mountScanPage(host) {
  const current=router.state();
  if(!host || !(current.page==='scan'&&current.sub!=='scan-create'||current.page==='home'))return ()=>{};
  let alive=true, pending=false, queued=false;
  const logs=host.querySelector('.ew-log-scroll');
  const view=logView(current.param);
  let autoScroll=true;
  if(logs)logs.scrollTop=view.follow?logs.scrollHeight:view.top;
  const frame=requestAnimationFrame(()=>{autoScroll=false;});
  const onLogScroll=()=>{
    if(autoScroll||!logs)return;
    view.top=logs.scrollTop;
    if(logs.scrollHeight-logs.scrollTop-logs.clientHeight>25)view.follow=false;
    const toggle=host.querySelector('#scan-log-follow');if(toggle)toggle.checked=view.follow;
  };
  logs?.addEventListener('scroll',onLogScroll,{passive:true});
  const refresh=()=>{
    if(!alive||queued)return; queued=true;
    queueMicrotask(()=>{
      queued=false;
      if(!alive)return;
      if(document.querySelector('.overlay.open,.dd-menu:not([hidden])')){pending=true;return;}
      pending=false; const scroll=host.scrollTop;
      const innerScroll=['.wb-results-column','.wb-message-scroll','[data-scan-node-list]','[data-scan-agent-list]','[data-scan-finding-list]','[data-scan-finding-detail]'].map(selector=>[selector,host.querySelector(selector)?.scrollTop||0]);
      rerender(); host.scrollTop=scroll;
      innerScroll.forEach(([selector,top])=>{const el=host.querySelector(selector);if(el)el.scrollTop=top;});
    });
  };
  const unsubscribe=service().subscribe(refresh);
  const unsubscribeLevels=subscribeResultLevelRules(refresh);
  const click=()=>{if(pending)refresh();}; document.addEventListener('click',click);
  const keydown=event=>{
    if(event.target.matches('[data-scan-report-tab]') && ['ArrowLeft','ArrowRight','Home','End'].includes(event.key)) {
      event.preventDefault();
      const next=event.key==='Home'?'analysis':event.key==='End'?'detail':event.target.dataset.scanReportTab==='analysis'?'detail':'analysis';
      actions.scanReportTab(current.param,next);return;
    }
    if (!event.target.matches('[data-scan-tab]') || !['ArrowLeft','ArrowRight','Home','End'].includes(event.key)) return;
    event.preventDefault();
    const buttons=[...host.querySelectorAll('[data-scan-tab]')], index=buttons.indexOf(event.target);
    const next=event.key==='Home'?0:event.key==='End'?buttons.length-1:(index+(event.key==='ArrowRight'?1:-1)+buttons.length)%buttons.length;
    const selected=buttons[next].dataset.scanTab;
    actions.scanTab(router.state().param,selected);
    host.querySelector(`[data-scan-tab="${selected}"]`)?.focus({preventScroll:true});
  };
  host.addEventListener('keydown',keydown);
  const timers=host.querySelectorAll('[data-scan-timer]');
  const timer=timers.length ? setInterval(()=>timers.forEach(el=>{el.textContent=scanAgentElapsed({status:'running',started_at:el.dataset.scanTimer});}),1000) : null;
  return ()=>{alive=false;clearInterval(timer);cancelAnimationFrame(frame);if(logs)view.top=logs.scrollTop;logs?.removeEventListener('scroll',onLogScroll);unsubscribe();unsubscribeLevels();document.removeEventListener('click',click);host.removeEventListener('keydown',keydown);};
}

export const actions = {
  scanReportFilter(id,key,value) { if(!['query','severity','status'].includes(key))return;reportFilter(id)[key]=value;const input=document.getElementById('scan-report-query'),cursor=input?.selectionStart;rerender();if(key==='query'){const next=document.getElementById('scan-report-query');next?.focus();next?.setSelectionRange(cursor,cursor);} },
  scanReportRecord(id,index) { const row=service().getReport(id),record=service().records(id)[index];if(!row||!record)return;UI.drawer(record.title,scanFindingDetail(row,record,finding).detail); },
  scanReportTab(id,tab) { if(!['analysis','detail'].includes(tab))return;reportTabs.set(id,tab);rerender();document.getElementById(`scan-report-${tab}`)?.focus({preventScroll:true}); },
  scanSelectNode(id, node) { taskView(id).node=node;const host=document.getElementById('app-main'),top=host.scrollTop,left=host.querySelector('[data-scan-node-list]')?.scrollTop;rerender();host.scrollTop=top;const list=host.querySelector('[data-scan-node-list]');if(list)list.scrollTop=left||0; },
  scanSelectRecord(id, index) { const record=service().records(id)[index];if(!record)return;taskView(id).record=scanRecordKey(record);const host=document.getElementById('app-main'),top=host.scrollTop,left=host.querySelector('[data-scan-finding-list]')?.scrollTop;rerender();host.scrollTop=top;const list=host.querySelector('[data-scan-finding-list]');if(list)list.scrollTop=left||0;const detail=host.querySelector('[data-scan-finding-detail]');if(detail)detail.scrollTop=0; },
  scanLogFollow(id, follow) { const view=logView(id);view.follow=follow;const logs=document.querySelector('.ew-log-scroll');if(logs&&follow){logs.scrollTop=logs.scrollHeight;view.top=logs.scrollTop;} },
  scanFilter(key, value) { if (!(key in state)||key==='taskTab') return; state[key] = value; if(key==='findingAsset')state.findingVersion='all'; UI.resetPage(`scan-${key.startsWith('finding') ? 'findings' : key.startsWith('report')?'reports':'tasks'}`); rerender(); },
  scanNew() { taskRoute('scan-create'); },
  scanCancel() { draft = null; router.back(); },
  scanField(path, value) { formInput(path, value); },
  scanAnchor(id) { const section = document.getElementById(`scan-section-${id}`); section?.scrollIntoView({ behavior: 'smooth', block: 'start' }); section?.focus({ preventScroll: true }); },
  scanSaveDraft() { try { service().saveDraft(scanInput(), draft?.id); draft = null; UI.toast('扫描草稿已保存'); taskRoute('scan-tasks'); } catch (error) { draft = { ...selectedDraft(), error: error.message }; rerender(); } },
  scanStart() { try { const input = scanInput(); if (input.assetId && input.version && !input.material.path && service().versions(input.assetId).some(item => scanAssetVersion(item) === input.version)) throw Error('所选资产版本缺少地址，请到资产目录补全后重试'); service().validate(input); const saved = service().saveDraft(input, draft?.id); draft.id=saved.id; service().start(saved.id); draft = null; UI.toast('扫描任务已启动'); taskRoute('scan-detail', saved.id); } catch (error) { draft = { ...selectedDraft(), error: error.message }; rerender(); document.querySelector('.tw-error')?.scrollIntoView({block:'center'}); } },
  scanOpen(id) { if (!task(id)) return UI.toast('扫描任务不存在'); taskRoute('scan-detail', id); },
  scanEdit(id) { const row = task(id); if (!row||row.status!=='draft') return; draft = { ...structuredClone(row.configSnapshot), kind: row.parentId ? row.kind : 'app', id: row.id, parentId:row.parentId,retestFindingIds:row.retestFindingIds, material: structuredClone(row.configSnapshot.material || { source: 'path', path: '', files: [] }) }; taskRoute('scan-create'); },
  scanQuickRetest(id) { const row=task(id);if(!row)return UI.toast('扫描任务不存在');if(!['done','stopped','error'].includes(row.status))return UI.toast('原任务结束后才可复测');UI.modal('一键复测',`<p>对「${text(row.name)}」发起复测？</p><p class="muted">将沿用原配置创建并启动一个新的扫描任务，原任务及其结果保留。</p>`,UI.btn('取消',{onclick:'UI.closeModal()'})+UI.btn('创建并复测',{kind:'primary',onclick:`App.scanQuickRetestConfirm('${id}')`})); },
  scanQuickRetestConfirm(id) { try { const result = service().startRetest(id); UI.closeModal(); UI.toast(result.skipped ? '已创建复测任务；其他修复版本请从漏洞详情单独复测' : '已创建并启动复测任务'); taskRoute('scan-detail', result.task.id); } catch (error) { UI.toast(error.message); } },
  scanConfigureAssets() { selectIntakeTab('manual'); router.nav('platform','intake'); },
  scanConfigureModels() { selectIntakeTab('models'); router.nav('platform','intake'); },
  scanStop(id) { try { service().stop(id); UI.toast('扫描任务已终止'); rerender(); } catch (error) { UI.toast(error.message); } },
  scanDelete(id) { const row=task(id);if(!row)return UI.toast('扫描任务不存在');if(row.status==='running')return UI.toast('请先终止扫描任务');UI.modal('删除扫描任务',`<p>删除「${text(row.name)}」？</p>`,UI.btn('取消',{onclick:'UI.closeModal()'})+UI.btn('删除',{kind:'danger',onclick:`App.scanDeleteConfirm('${id}')`})); },
  scanDeleteConfirm(id) { try { service().deleteTask(id); UI.closeModal(); if(draft?.id===id)draft=null; UI.toast('扫描任务已删除'); UI.resetPage('scan-tasks'); rerender(); } catch (error) { UI.toast(error.message); } },
  scanTab(id, tab) { if (!['process', 'findings', 'logs'].includes(tab)) return; state.taskTab.set(id, tab); rerender(); },
  scanDecide(taskId,candidateId,decision) { try { service().decideCandidate(taskId,candidateId,decision,decision==='confirmed'?'用户手动确认漏洞':'用户手动忽略候选'); UI.toast(decision==='confirmed'?'漏洞已确认并进入漏洞管理':'候选已忽略'); rerender(); }catch(error){UI.toast(error.message);} },
  scanIgnoreFinding(id) { try { service().rejectFinding(id,'用户手动忽略漏洞'); UI.toast('漏洞已忽略'); rerender(); }catch(error){UI.toast(error.message);} },
  scanFinding(id) { if (finding(id)) taskRoute('scan-finding', id); },
  scanBeginFix(id) { try { service().beginFix(id); UI.toast('已开始修复'); rerender(); } catch (error) { UI.toast(error.message); } },
  scanFix(id) { const row = finding(id), versions = service().versions(row?.assetId) || []; UI.modal('提交修复', `<div class="tw-fields">${kv([['漏洞', row?.title], ['当前状态', SCAN_FINDING_STATUS[row?.status] || row?.status]])}<div class="field"><label for="scan-fix-version">修复版本</label><select id="scan-fix-version">${versions.map(version => `<option value="${text(scanAssetVersion(version))}">${text(scanAssetVersion(version))}</option>`).join('')}</select></div><div class="field"><label for="scan-fix-note">修复说明</label><textarea id="scan-fix-note" rows="3" placeholder="说明修复内容和验证范围"></textarea></div></div>`, `${UI.btn('取消', { onclick: 'UI.closeModal()' })}${UI.btn('提交修复', { kind: 'primary', onclick: `App.scanSubmitFix('${id}')` })}`); },
  scanSubmitFix(id) { try { service().submitFix(id, { version: document.getElementById('scan-fix-version')?.value, note: document.getElementById('scan-fix-note')?.value }); UI.closeModal(); UI.toast('修复已提交，等待复测'); rerender(); } catch (error) { UI.toast(error.message); } },
  scanReject(id) { UI.modal('排除误报', `<div class="field"><label for="scan-reject-reason">排除依据</label><textarea id="scan-reject-reason" rows="4" placeholder="说明为什么不是可利用漏洞"></textarea></div>`, `${UI.btn('取消', { onclick: 'UI.closeModal()' })}${UI.btn('确认排除', { kind: 'primary', onclick: `App.scanConfirmReject('${id}')` })}`); },
  scanConfirmReject(id) { try { service().rejectFinding(id, document.getElementById('scan-reject-reason')?.value); UI.closeModal(); UI.toast('漏洞已排除'); taskRoute('scan-findings'); } catch (error) { UI.toast(error.message); } },
  scanRetestFinding(id) {
    const row=finding(id); if(!row||row.status!=='retest')return;
    if(!service().versions(row.assetId).length)return UI.toast('该归档或样例资产不可复测，请准备目录中的资产材料');
    const original=task(row.latestTaskId)?.configSnapshot;
    draft={...structuredClone(original||{}),name:('复测 · '+row.title).slice(0,100),description:'关联漏洞 '+row.id+' 的修复复测',kind:row.kind,assetId:row.assetId,version:row.fix.version,modelId:original?.modelId||'',mode:original?.mode||'standard',scenario:'',material:structuredClone(original?.material||{source:'path',path:'',files:[]}),parentId:row.latestTaskId,retestFindingIds:[row.id]}; taskRoute('scan-create');
  },
  scanRetest(id) {
    const row=task(id); if(!row)return;
    if(!service().versions(row.configSnapshot.assetId).length)return UI.toast('该归档或样例资产不可复测，请准备目录中的资产材料');
    const waiting=service().listFindings().filter(item=>item.observations.some(o=>o.taskId===id)&&item.status==='retest');
    const version=waiting[0]?.fix.version||row.configSnapshot.version;
    const ids=waiting.filter(item=>item.fix.version===version).map(item=>item.id);
    draft={...structuredClone(row.configSnapshot),name:('复测 · '+row.name).slice(0,100),description:'关联任务 '+id+' 的复测',version,scenario:'',parentId:id,retestFindingIds:ids};
    taskRoute('scan-create');
    if(waiting.length>ids.length)UI.toast('已带入同一修复版本的漏洞，其他版本请从漏洞详情单独复测');
  },
  scanExportLogs(id) { const row=task(id); if(row)UI.download(row.name+'-执行日志.txt',logText(row)); },
  scanReport(id) { taskRoute('scan-report', id); },
  scanDeleteReport(id) { const row = service().getReport(id); if (!row) return UI.toast('扫描报告不存在或已删除'); UI.modal('删除扫描报告', `<p>确定删除「${text(row.name)} · 扫描报告」？</p><p class="muted">扫描任务、漏洞及证据记录会保留。</p>`, UI.btn('取消', { onclick: 'UI.closeModal()' }) + UI.btn('删除', { kind: 'danger', onclick: `App.scanDeleteReportConfirm('${id}')` })); },
  scanDeleteReportConfirm(id) { try { service().deleteReport(id); UI.closeModal(); UI.toast('扫描报告已删除'); UI.resetPage('scan-reports'); rerender(); } catch (error) { UI.toast(error.message); } },
  scanExport(id) { const row = service().getReport(id); if (!row) return; emit(`${row.name}-扫描报告`, scanReportMarkdown(row, service().results(id), service().records(id)), 'md'); },
};
