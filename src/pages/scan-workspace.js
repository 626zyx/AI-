import * as UI from '../core/ui.js';
import { mod, text as detailText } from '../core/detail.js';
import { scanWorkflow, SCAN_NODE_STATUS } from '../domain/scan-workflow.js';
import { scanConfidenceResult } from '../domain/scan-result-levels.js';
import { SCAN_SEVERITIES, SCAN_CANDIDATE_STATUS, SCAN_FINDING_STATUS } from '../domain/constants.js';
import { scanCodeBlock } from './scan-evidence.js';

const esc = value => UI.esc(value ?? '—');
const kv = entries => UI.kvTable(entries.map(([label,value])=>[label,esc(value)]));
const duration = seconds => seconds == null ? '未记录' : `${seconds} 秒`;

const stateIcon = status => UI.statusIcon(({idle:'ready',stale:'error',skipped:'stopped'})[status] || status)
  .replace(/title="[^"]*"/, `role="img" aria-label="${esc(SCAN_NODE_STATUS[status])}" title="${esc(SCAN_NODE_STATUS[status])}"`);

export function scanAgentElapsed(agent, now = Date.now()) {
  if (agent.elapsed_seconds != null) return duration(agent.elapsed_seconds);
  if (agent.status !== 'running' || !agent.started_at) return '未记录';
  const start = typeof agent.started_at === 'string' && !/(?:Z|[+-]\d{2}:?\d{2})$/.test(agent.started_at)
    ? `${agent.started_at.replace(' ','T')}+08:00` : agent.started_at;
  const timestamp = new Date(start).getTime();
  return Number.isFinite(timestamp) ? duration(Math.max(0,Math.floor((now-timestamp)/1000))) : '未记录';
}
const agentTimer = agent => `<span class="num"${agent.status==='running' && agent.elapsed_seconds==null && agent.started_at ? ` data-scan-timer="${esc(agent.started_at)}"` : ''}>${esc(scanAgentElapsed(agent))}</span>`;

export function scanProcessWorkspace(row, view) {
  const flow = scanWorkflow(row);
  const node = flow.nodes.find(item=>item.id===view.node) || flow.nodes.find(item=>item.status==='running') || flow.nodes.find(item=>item.agents.length) || flow.nodes[0];
  const activity=flow.activity;
  const rail = `<nav class="scan-flow-track" aria-label="执行节点画布">${flow.nodes.map((item,index)=>`<button type="button" class="scan-flow-node card ${item.id===node.id?'selected':''}" data-state="${esc(item.status)}" aria-pressed="${item.id===node.id}" aria-label="${esc(item.label)}" onclick="App.scanSelectNode('${row.id}','${item.id}')"><span class="scan-flow-node-top"><span class="scan-flow-step num">${String(index+1).padStart(2,'0')}</span>${stateIcon(item.status)}</span><strong>${esc(item.label)}</strong><span class="scan-flow-summary">${esc(item.summaryText)}</span></button>`).join('')}</nav>`;
  const agents = node.agents.map((agent,index)=>`<article class="scan-agent-card card" data-state="${esc(agent.status)}" data-scan-agent="${index}"><span class="scan-agent-card-heading">${stateIcon(agent.status)}<strong>${esc(agent.label)}</strong></span><span class="scan-agent-id">ID：${esc(agent.id)}</span><span class="scan-agent-time">耗时 ${agentTimer(agent)}</span></article>`).join('');
  return `<div class="ew-process-toolbar"><span class="muted text-support">${flow.nodes.filter(n=>n.status==='done').length} / ${flow.nodes.length} 个节点完成</span><span class="muted text-support">智能体：运行中 ${activity.running_total} · 完成 ${activity.completed_total} · 失败 ${activity.failed_total} · 超预算 ${activity.stale_total}${activity.capacity==null?'':` · 容量 ${activity.capacity}`} · 明细 ${flow.nodes.reduce((n,item)=>n+item.agents.length,0)} 条</span></div>
    <div class="scan-flow-canvas" data-scan-node-list>${rail}<section class="scan-agent-branch" aria-label="智能体执行记录"><header><h3>${esc(node.label)}</h3><span class="muted">${node.agents.length} 条二级执行记录</span></header><div class="scan-agent-grid" data-scan-agent-list>${agents || '<p class="muted">暂无执行记录</p>'}</div></section></div>`;
}

export const scanRecordKey = item => item.key || item.findingId || item.id;

export function scanFindingsWorkspace(row, records, view, getFinding) {
  const chosen = records.find(item=>scanRecordKey(item)===view.record) || records[0];
  const rail = `<table class="ew-table scan-findings-table"><thead><tr><th>漏洞名称</th><th>分类／CWE</th><th>严重度</th><th>置信度</th><th>状态</th></tr></thead><tbody>${records.map((item,index)=>{
    const confidence=scanConfidenceResult(item).value;
    const select=`App.scanSelectRecord('${row.id}',${index})`;
    const classification=[item.category,item.cwe].filter(Boolean).join(' / ') || '—';
    return `<tr class="${item===chosen?'selected':''}"><td><button class="link-btn" title="${esc(item.title)}" aria-pressed="${item===chosen}" onclick="${select}">${esc(item.title)}</button></td><td title="${esc(classification)}">${esc(classification)}</td><td>${UI.badge(SCAN_SEVERITIES[item.severity])}</td><td class="num">${confidence==null?'未评估':UI.pct(confidence)}</td><td>${UI.badge(SCAN_CANDIDATE_STATUS[item.status]||item.status)}</td></tr>`;
  }).join('')||'<tr><td colspan="5" class="empty-cell">暂无漏洞或候选记录。</td></tr>'}</tbody></table>`;
  const { detail, actions } = scanFindingDetail(row,chosen,getFinding);
  return `<div class="ew-details-grid"><section class="ew-unit-panel" aria-label="漏洞列表"><div class="ew-table-scroll" data-scan-finding-list>${rail}</div></section><section class="ew-process-panel" aria-label="漏洞详情面板">${chosen?`<header class="ew-process-toolbar scan-finding-actions" aria-label="漏洞操作"><h4 title="${esc(chosen.title)}">${esc(chosen.title)}</h4>${actions?`<div class="row-actions">${actions}</div>`:''}</header>`:''}<div class="ew-process-scroll" data-scan-finding-detail data-record-key="${esc(chosen?scanRecordKey(chosen):'')}">${detail}</div></section></div>`;
}

export function scanFindingDetail(row,chosen,getFinding) {
  let detail='<div class="ew-empty">暂无漏洞详情</div>';
  let actions='';
  if(chosen){
    const issue=chosen.findingId?getFinding(chosen.findingId):null;
    const confidence=scanConfidenceResult(chosen).value;
    const confirmed=chosen.status==='confirmed';
    const reviewable=!issue && row.status==='done' && ['pending','probing'].includes(chosen.status);
    const suspiciousSignals=chosen.suspiciousSignals || '';
    const signalItems=suspiciousSignals.split(/\r?\n/).map(item=>item.trim()).filter(Boolean);
    const codeEvidence=chosen.snippet || chosen.evidence;
    const decisionReason=chosen.status==='rejected' ? issue?.rejectionReason || chosen.reason : chosen.reason;
    const analysis=(signalItems.length?`<div class="ud-field"><span class="ud-label">可疑信号</span><ol class="ud-text scan-signal-list">${signalItems.map(item=>`<li>${esc(item)}</li>`).join('')}</ol></div>`:'')
      +scanCodeBlock('代码证据',codeEvidence)
      +(chosen.evidence && chosen.evidence!==codeEvidence?detailText('验证证据',chosen.evidence):'')
      +(chosen.counterEvidence?detailText('反证',chosen.counterEvidence):'')
      +(chosen.verification?detailText(chosen.reason?'原始验证记录':'验证结论',chosen.verification):'')
      +(decisionReason?detailText(chosen.status==='rejected'?'排除原因':'判定依据',decisionReason):'');
    if (confirmed) actions=`<span title="未接入补丁写入服务">${UI.btn('应用补丁',{kind:'primary',disabled:true})}</span>`+UI.btn('忽略',{disabled:!issue,onclick:issue?`App.scanIgnoreFinding('${issue.id}')`:''});
    else actions=UI.btn('确认漏洞',{kind:'primary',disabled:!reviewable,onclick:`App.scanDecide('${row.id}','${chosen.id}','confirmed')`})+UI.btn('忽略',{disabled:!reviewable,onclick:`App.scanDecide('${row.id}','${chosen.id}','rejected')`});
    detail = mod('基本信息',kv([['记录 ID',chosen.originalId || chosen.id],['分类',chosen.category],['CWE',chosen.cwe],['严重度',SCAN_SEVERITIES[chosen.severity]],['状态',SCAN_CANDIDATE_STATUS[chosen.status]],['位置',chosen.file+(chosen.line?':'+chosen.line:'')],['置信度',confidence==null?'未评估':UI.pct(confidence)],...(issue?[['处理状态',SCAN_FINDING_STATUS[issue.status]]]:[])]))
      +(confirmed?mod('漏洞描述',(chosen.description?detailText('描述',chosen.description):'')+scanCodeBlock('代码证据',codeEvidence)+(chosen.impact?detailText('影响范围',chosen.impact):'')+(chosen.verification?detailText('验证结论',chosen.verification):'')):mod('漏洞分析',analysis))
      +(confirmed && (chosen.recommendation?.trim() || chosen.patch?.trim())?mod('修复建议',(chosen.recommendation?.trim()?detailText('修复建议',chosen.recommendation):'')+scanCodeBlock('补丁／缓解建议',chosen.patch,true)):'');
  }
  return { detail, actions };
}
