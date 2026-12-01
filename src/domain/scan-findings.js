// A promoted candidate and its finding are one record throughout task results.
export function scanFindingRecords(task, findingStatus = () => null) {
  const records = new Map();
  const keyOf = item => item.key || item.findingId || item.id;
  for (const item of task.findings || []) {
    records.set(keyOf(item), { ...item, status: findingStatus(item.findingId) === 'rejected' ? 'rejected' : 'confirmed' });
  }
  for (const item of task.candidates || []) {
    const key = keyOf(item);
    if (!records.has(key)) records.set(key, { ...item });
  }
  const order = ['critical', 'high', 'medium', 'low', 'info'];
  return [...records.values()].sort((a, b) => order.indexOf(a.severity) - order.indexOf(b.severity) || String(a.file || '').localeCompare(String(b.file || '')) || (a.line || 0) - (b.line || 0));
}

export function scanFindingSummary(records) {
  const confirmed = records.filter(item => item.status === 'confirmed');
  const categories = new Map();
  confirmed.forEach(item => categories.set(item.category || '未分类', (categories.get(item.category || '未分类') || 0) + 1));
  return {
    total: records.length, confirmed: confirmed.length,
    pending: records.filter(item => item.status === 'pending').length,
    probing: records.filter(item => item.status === 'probing').length,
    rejected: records.filter(item => item.status === 'rejected').length,
    recommendations: confirmed.filter(item => item.recommendation?.trim()).length,
    patches: confirmed.filter(item => item.patch?.trim()).length,
    categories: [...categories].map(([label, count]) => ({ label, count })).sort((a, b) => b.count - a.count),
  };
}
