/* Report writing is a separate role from judging individual exercise results. */
export const usableReportModel = model => !!model && model.archived !== true && model.deleted !== true
  && !['已停用','已下架'].includes(model.sourceStatus) && (!model.status || model.status === 'connected') && model.testable !== false
  && !(/embedding/i.test(model.apiType || '') || (model.capabilities?.length && model.capabilities.every(value => /embedding/i.test(value))));

export function defaultReportModel(models = [], judgeId = '') {
  const available = models.filter(usableReportModel);
  return available.find(model => model.id === judgeId)
    || available.find(model => model.isCurrentResource !== false && !available.some(version => version.assetId === model.id))
    || available[0] || null;
}

export function reportModelConfiguration(data, models = [], { draft = false } = {}) {
  // Omitted fields belong to older callers. An explicitly cleared selection stays empty.
  const id = Object.hasOwn(data, 'reportModelId') ? String(data.reportModelId || '') : defaultReportModel(models, data.judgeId)?.id || '';
  const model = models.find(row => row.id === id);
  if ((!draft || id) && !usableReportModel(model)) throw new Error('请选择可用的报告生成模型');
  if (!model) return { reportModelId: '', reportModelName: '', reportModelSnapshot: null };
  const keys = ['id','name','apiModel','model','apiType','baseUrl','endpoint','assetId','assetVersion','version','connectionRevision','inputModalities','capabilities'];
  const source = data.reportModelSnapshot?.id === id ? data.reportModelSnapshot : model;
  const snapshot = Object.fromEntries(keys.filter(key => source[key] !== undefined).map(key => [key, structuredClone(source[key])]));
  return { reportModelId: id, reportModelName: snapshot.name || model.name || id, reportModelSnapshot: snapshot };
}
