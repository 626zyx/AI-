/* Deletion is a lifecycle action. Published resources and started tasks remain
 * available as evidence, independent of names, source or current references. */
export function resourceDeletionError(record, label = '资源') {
  if (!record) return `${label}不存在`;
  if (record.source === 'system' || record.builtin || record.readOnly) return `系统${label}不可删除`;
  if (record.status === 'published' || record.versions?.length) return `已发布${label}不可删除`;
  return record.status === 'draft' ? '' : `仅草稿${label}可删除`;
}

export function taskDeletionError(record) {
  if (!record) return '任务不存在';
  return record.status === 'draft' && !record.startedAt && !record.finishedAt && !(record.replayCursor > 0)
    ? '' : '任务开始演练后不可删除，仅草稿任务可删除';
}
