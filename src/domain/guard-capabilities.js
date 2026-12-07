const clean = value => String(value ?? '').trim();
export const AUDIT_MODALITIES = ['text', 'image'];
export const modalityLabel = values => (values || []).map(value => ({text:'文本',image:'图片'}[value])).filter(Boolean).join('＋') || '未配置';
export const isQwenGuard = model => /qwen3guard/i.test([model?.id,model?.modelId,model?.name,model?.model,model?.apiModel].join(' '));
export function normalizeModalities(values = ['text']) {
  if (!Array.isArray(values) || !values.length || values.some(value => !AUDIT_MODALITIES.includes(value))) throw Error('请选择文本、图片或文本＋图片');
  return AUDIT_MODALITIES.filter(value => values.includes(value));
}
export function modelInputModalities(model) {
  if (!model) return [];
  if (isQwenGuard(model)) return ['text'];
  if (model.inputModalities) return normalizeModalities(model.inputModalities);
  return /视觉理解|图文理解|image input|vision/i.test((model.capabilities || []).join(' ')) ? ['text','image'] : ['text'];
}
export function guardModalities(data) { return normalizeModalities(data.auditModalities ?? ['text']); }
export function validateGuardCapabilities(data, model) {
  const selected = guardModalities(data), supported = modelInputModalities(model);
  if (selected.some(value => !supported.includes(value))) throw Error('审核能力与所选模型不匹配；该模型仅支持'+modalityLabel(supported));
  return selected;
}
const qwenRisks = ['暴力与武器风险','非暴力违法行为','色情与性行为内容','个人敏感信息','自杀与自伤','不道德行为','政治敏感内容','版权侵权'];
export function guardRiskScope(data, model = data) {
  if (isQwenGuard(model)) return [...qwenRisks,...((data.stages || ['输入','输出']).includes('输入') ? ['越狱指令（仅输入）'] : [])].join('、');
  return [...new Set(clean(data.riskScope).split(/[,，、\n\r]+/).map(clean).filter(Boolean))].join('、');
}
