import { scanHistorySnapshot as snapshot } from '../data/scan-history-data.js';

const labels = { 'Dynamic code execution API is used.':'动态代码执行缺少输入约束', 'Weak hash algorithm appears in security-sensitive code.':'安全敏感代码使用弱哈希算法' };
const categories = { 'Code Injection':'代码注入', 'Weak Cryptography':'弱密码算法', 'Crypto Weakness':'弱密码算法', 'Cryptography':'密码安全' };
const snippet = rows => (rows || []).map(row=>`${row.ln}  ${row.text}`).join('\n');
const cweOf = row => row.cwe || (row.suspected_category === 'Code Injection' ? 'CWE-94' : row.title.includes('hash') ? 'CWE-328' : '');
const keyOf = row => `${cweOf(row)}:${row.file}:${Number(row.line)}`;
const sources = row => [...snapshot.findings,...snapshot.candidates].filter(item=>keyOf(item)===keyOf(row));

function record(row) {
  const tests = snapshot.patches.filter(item=>item.finding_id===row.id);
  return {
    key:keyOf(row), originalId:row.id, title:labels[row.title] || row.title,
    severity:row.severity || row.suspected_severity, category:categories[row.category || row.suspected_category] || row.category || row.suspected_category,
    cwe:cweOf(row), confidence:row.confidence, file:row.file, line:Number(row.line),
    description:row.description || (row.why_suspicious || []).join('\n'), impact:row.impact || '', recommendation:row.recommendation || '',
    suspiciousSignals:(row.why_suspicious || []).join('\n'),
    evidence:snippet(row.code_snippet), snippet:snippet(row.code_snippet), patch:(row.patch_diff || []).map(line=>line.text).join('\n'),
    verification:row.validation_verdict || '', reason:row.rejection_reason || '', nextAction:row.next_action || '',
    counterEvidence:(row.counter_evidence || []).join('\n'),
    status:row.status==='promoted' ? 'confirmed' : row.status,
    sourceRecords:structuredClone(sources(row)), patchTests:structuredClone(tests),
  };
}

// Confirmed findings and promoted candidates merge at the same location.
// Unresolved or rejected candidates keep separate identities and their original states.
const confirmed = new Map();
for (const raw of snapshot.findings) {
  const item=record(raw), previous=confirmed.get(item.key);
  if (!previous || item.confidence > previous.confidence) confirmed.set(item.key,item);
}
for (const raw of snapshot.candidates.filter(item=>item.status==='promoted')) {
  if (!confirmed.has(keyOf(raw))) confirmed.set(keyOf(raw),record(raw));
}

export const fullHistoricalScan = {
  name:snapshot.project.name, description:snapshot.project.description,
  originalTaskId:snapshot.project.id, mode:snapshot.project.phase_label,
  asset:{id:'archive:openrt',name:snapshot.artifacts.summary.project.name,address:snapshot.project.target},
  createdAt:new Date(snapshot.project.created_at*1000).toISOString(),
  startedAt:snapshot.artifacts.state.started_at,
  sourceUpdatedAt:snapshot.artifacts.run_status.updated_at,
  targetType:snapshot.project.target_type,
  findings:[...confirmed.values()], candidates:snapshot.candidates.map(raw=>({...record(raw),key:raw.status==='promoted' ? keyOf(raw) : `candidate:${raw.id}`})),
  logs:snapshot.logs.lines.map(line=>({at:'',stage:line.t || line.lvl || '',message:line.msg,level:line.lvl})),
};

export function scanEvidenceEntries(item) {
  const status = {pending:'待验证',probing:'验证中',promoted:'已确认',confirmed:'已确认',rejected:'已排除'};
  return [...(item.sourceRecords || [])].sort((a,b)=>Number(b.id===item.originalId)-Number(a.id===item.originalId)).map(row=>({title:`${row.id} · ${row.suspected_severity ? '候选记录' : '确认记录'}`, entries:[
    ['状态',status[row.status] || row.status],['名称',labels[row.title] || row.title],['分类',categories[row.category || row.suspected_category] || row.category || row.suspected_category],
    ['严重度',({critical:'严重',high:'高危',medium:'中危',low:'低危',info:'提示'})[row.severity || row.suspected_severity] || row.severity || row.suspected_severity],['CWE',cweOf(row)],['置信度',row.confidence == null ? '' : `${row.confidence*100}%`],
    ['位置',`${row.file}:${row.line}`],['发现方式',row.source],['描述',row.description],['影响',row.impact],
    ['可疑依据',(row.why_suspicious || []).join('\n')],['反证',(row.counter_evidence || []).join('\n')],
    ['验证结论',row.validation_verdict],['排除原因',row.rejection_reason],['下一步',row.next_action],
    ['源码片段',snippet(row.code_snippet)],['修复建议',row.recommendation],['补丁',(row.patch_diff || []).map(line=>line.text).join('\n')],
  ].filter(([,value])=>value!==undefined && value!==null && value!=='')}));
}
