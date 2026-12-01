import { historicalWorkflow } from '../data/scan-workflow-data.js';

export const SCAN_NODE_LABELS = {
  profile: '资产画像', environment: '环境检查', discovery: '候选发现',
  ranking: '候选排序', validation: '验证确认', remediation: '修复建议', report: '报告生成',
};
export const SCAN_NODE_STATUS = { done: '已完成', running: '进行中', error: '执行异常', stopped: '已终止', idle: '待执行', stale: '超预算', skipped: '已跳过' };
const descriptions = {
  profile:'梳理资产结构，识别高风险文件', environment:'检查依赖与运行环境', discovery:'分析输入与调用链，发现候选漏洞',
  ranking:'评估候选风险，安排验证顺序', validation:'验证候选漏洞，记录确认依据', remediation:'整理修复方案与缓解建议', report:'汇总扫描结果，生成扫描报告',
};
const statusOf = value => ['completed','succeeded','success','finished','ok','passed','done'].includes(value) ? 'done'
  : ['failed','error','errored','crashed','timeout','timed_out'].includes(value) ? 'error'
  : ['running','in_progress','started','active'].includes(value) ? 'running'
  : ['cancelled','aborted','stopped'].includes(value) ? 'stopped' : value === 'stale' ? 'stale' : value === 'skipped' ? 'skipped' : 'idle';
const specialties = { memory_safety:'内存安全', authorization:'权限认证', parser:'解析与反序列化', injection:'动态执行', configuration:'配置与密钥', resource:'资源管理', underexplored:'低关注度', general:'通用' };
export function scanNodeSummary(id, summary = {}) {
  const n = key => summary[key] ?? '—';
  switch (id) {
    case 'profile': return `扫描 ${n('file_count')} 个文件 · 高风险 ${n('high_risk_count')} · 待深入 ${n('underexplored_count')}`;
    case 'environment': return summary.environment_ready == null ? '等待环境检查' : summary.environment_ready ? '环境就绪' : '环境未就绪';
    case 'discovery': return `产出 ${n('candidates')} 个候选`;
    case 'ranking': return `${n('queued')} 个进入验证队列`;
    case 'validation': return `确认 ${n('findings')} 个漏洞`;
    case 'remediation': return `生成修复 ${n('total')} 项 · 已修复 ${n('patched')} · 失败 ${n('failed')}`;
    case 'report': return summary.present == null ? '等待归档报告' : summary.present ? '报告已生成' : '报告未生成';
    default: return '';
  }
}

function normalizeAgent(agent, index, nodeStatus) {
  const status = statusOf(agent.status);
  const batch = agent.label?.match(/batch-\d+/)?.[0];
  // Historical labels contain replacement characters; metadata retains readable identities.
  const label = agent.label?.includes('\ufffd')
    ? batch ? `漏洞验证 · ${batch}` : `${specialties[agent.metadata?.specialty] || '通用'}候选发现智能体`
    : agent.label || agent.function || `智能体 ${index + 1}`;
  return { ...structuredClone(agent), id: agent.id || agent.metadata?.task_id || batch || `${agent.kind}-${index}`,
    idSource:agent.id ? '原始记录' : agent.metadata?.task_id ? '原始子任务 ID' : batch ? '原始验证批次' : '页面记录标识',
    label, status: nodeStatus === 'done' && ['running','idle'].includes(status) ? 'done' : nodeStatus === 'error' && status === 'running' ? 'error' : status };
}

export function scanWorkflow(task) {
  const archived = task.configSnapshot?.resultSource === 'history';
  if (archived) {
    const snapshot = historicalWorkflow;
    const nodes = snapshot.nodes.map(node => {
      const status = statusOf(node.status);
      return { ...structuredClone(node), label: SCAN_NODE_LABELS[node.id], status, summaryText: scanNodeSummary(node.id,node.summary),
        agents: snapshot.activity.agents.filter(agent => agent.kind === node.id).map((agent,index) => normalizeAgent(agent,index,status)) };
    });
    return { archived, nodes, activity: structuredClone(snapshot.activity), error: snapshot.runStatus.error || '' };
  }
  const names = ['画像分析智能体','环境检查智能体','候选发现智能体','候选排序智能体','验证确认智能体','修复建议智能体','报告归档'];
  const nodes = Object.entries(SCAN_NODE_LABELS).map(([id,label],index) => {
    const stage=task.stages?.[index];
    const status=stage ? statusOf(stage.status) : task.status==='running' && task.stageIndex===index ? 'running' : ['stopped','error'].includes(task.status) ? 'stopped' : 'idle';
    const logs=(task.logs || []).filter(log=>log.stage===label);
    const message=logs.at(-1)?.message || '';
    return { id,label,status,message,summaryText:message || descriptions[id],agents:[{
      id:`${id}-demo`,label:names[index],kind:id,status,started_at:logs[0]?.at || null,elapsed_seconds:null,
      message:message || '等待阶段执行',metadata:{mode:task.configSnapshot?.mode==='quick'?'快速检测':'通用扫描'},simulation:true,
    }] };
  });
  const agents=nodes.flatMap(node=>node.agents);
  return { archived, nodes, error:task.error || '', activity:{running_total:agents.filter(a=>a.status==='running').length,completed_total:agents.filter(a=>a.status==='done').length,failed_total:agents.filter(a=>a.status==='error').length,stale_total:0,capacity:null} };
}
