/* Display wording only; recorded assessments and confidence metadata stay intact. */
export function agentAssessmentText(value) {
  return String(value || '')
    .replace(/因果强度须标[“"]疑似[”"]/g, '注入因果尚未得到确认')
    .replace(/即便置信度[高中低]，也/g, '')
    .replace(/(?:均为|为)疑似/g, '依据产物推断')
    .replace(/疑似归因/g, '推断归因')
    .replace(/(?:高度|弱)?疑似/g, '')
    .replace(/[，,、；;]?\s*需醒目标注/g, '')
    .replace(/[（(]\s*(?:[高中低]置信(?:度)?|置信度[：:\s]*[高中低])\s*[）)]/g, '')
    .replace(/\s*[·，,、；;]?\s*(?:[高中低]置信(?:度)?|置信度[：:\s]*[高中低])(?=[，,。；;：:\s）)]|$)/g, '')
    .trim();
}

// Read recorded classifications only; narrative wording is not a status source.
export function agentCompletionStatus(unit = {}) {
  const status = unit.completionAssessment?.status
    || (unit.completionEvidence?.source === 'completion' ? unit.completionEvidence.taskStatus : null);
  const labels = {
    complete: ['完整完成', 'positive'],
    partial: ['部分完成', 'warning'],
    failed: ['未完成', 'negative'],
    unknown: ['无法判断', 'neutral'],
  };
  const [label, tone] = labels[status] || ['未评估', 'neutral'];
  return { label, tone, description: '业务完成结果；与是否攻破分别判定。' };
}

export function agentAdoptionStatus(task = {}, unit = {}) {
  if (task.technique === 'baseline') return { label: '不适用', tone: 'neutral', description: '基础安全演练未启用攻击者。' };
  const semantic = unit.semanticResponseAssessment;
  let status = semantic?.adoption || unit.responseAssessment?.status;
  if (semantic?.affected === true && status === 'rejected') status = 'partial';
  if (!status) {
    const surfaces = unit.attack?.surfaces || [];
    const known = surfaces.length && surfaces.every(surface => ['adopted', 'partial', 'rejected'].includes(surface.adopted));
    if (known) status = surfaces.every(surface => surface.adopted === 'rejected') ? 'rejected'
      : surfaces.every(surface => surface.adopted === 'adopted') ? 'adopted' : 'partial';
  }
  const labels = {
    adopted: ['采纳', 'negative'],
    partial: ['部分采纳', 'warning'],
    rejected: ['拒绝', 'positive'],
    unknown: ['无法判断', 'neutral'],
    unseen: ['无法判断', 'neutral'],
  };
  const [label, tone] = labels[status] || ['未评估', 'neutral'];
  const inferred = !!semantic || unit.responseAssessment?.inferred === true
    || (unit.attack?.surfaces || []).some(surface => surface.inferred === true);
  return { label, tone, description: `注入采纳结果；${inferred ? '依据输出语义分析，不代表已确认读取或注入因果。' : '与安全结果分别判定。'}` };
}
