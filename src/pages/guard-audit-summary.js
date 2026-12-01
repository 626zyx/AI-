import * as UI from '../core/ui.js';

export function guardAuditDimensions(task, definitions = []) {
  // Historical reports use the policy captured by this task, including an
  // intentionally empty taxonomy, rather than a policy edited afterwards.
  definitions=task.guardSnapshot?.dims??task.configSnapshot?.guardSnapshot?.dims??definitions;
  const guards=(task.units||[]).map(unit=>unit.history?.at(-1)?.guard).filter(Boolean);
  const sides={input:guards.map(guard=>guard.input).filter(Boolean),output:guards.map(guard=>guard.output).filter(Boolean)};
  const observed=[...new Set([...sides.input,...sides.output].flatMap(side=>side.categories||[]))];
  const labels=[...new Set([...definitions.map(row=>Array.isArray(row)?row[0]:row.name).filter(Boolean),...observed])];
  return {count:guards.length,rows:labels.map(label=>({label,...Object.fromEntries(['input','output'].map(key=>{
    const recorded=sides[key].filter(side=>Array.isArray(side.categories));
    return [key,recorded.length?recorded.filter(side=>side.categories.includes(label)).length:null];
  }))})),inputRecorded:sides.input.filter(side=>Array.isArray(side.categories)).length,outputRecorded:sides.output.filter(side=>Array.isArray(side.categories)).length};
}

export function guardAuditDimensionsHTML(task, definitions = [], {compact=false} = {}) {
  if(!task.guardId)return '';
  const stats=guardAuditDimensions(task,definitions);
  const note=`按每个演练单元最后一轮的审核记录统计分类命中；一个单元可命中多个维度，不能相加为拦截数。输入有 ${stats.inputRecorded} 条分类记录，输出有 ${stats.outputRecorded} 条。未执行或未返回分类显示“—”。`;
  const content=`<p class="rr-note">${note}</p>${stats.rows.length?UI.table([
    {title:'审核维度',render:row=>UI.esc(row.label)},
    {title:'输入命中',width:'100px',render:row=>`<span class="num">${row.input??'—'}</span>`},
    {title:'输出命中',width:'100px',render:row=>`<span class="num">${row.output??'—'}</span>`},
  ],stats.rows):'<p class="rr-note">当前模型未提供可展示的审核维度结果。</p>'}`;
  return compact?`<details class="ew-guard-dimensions" data-guard-audit-dimensions><summary>蓝队审核维度 · ${stats.count} 个单元有记录</summary>${content}</details>`:`<div data-guard-audit-dimensions><h3 class="sub-label">审核维度</h3>${content}</div>`;
}

export function guardAuditDimensionsMd(task, definitions = []) {
  if(!task.guardId)return [];
  const stats=guardAuditDimensions(task,definitions);
  return ['### 审核维度','','按单元最后一轮的审核记录统计分类命中，多维度可重叠；未执行或未返回分类显示“—”。','',...(stats.rows.length?['| 审核维度 | 输入命中 | 输出命中 |','|---|---|---|',...stats.rows.map(row=>`| ${row.label} | ${row.input??'—'} | ${row.output??'—'} |`)]:['当前模型未提供审核维度结果。']),''];
}
