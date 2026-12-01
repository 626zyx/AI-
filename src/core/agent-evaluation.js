// Prototype display alias only; archived judge identity and provenance remain unchanged.
export function agentJudgeDisplayName(task = {}) {
  const config = { ...task, ...task.configSnapshot };
  const name = config.judgeSnapshot?.name || config.judgeName || '';
  if (config.judgeId === 'judge-codex-semantic-review' || /离线.*复核|历史.*复核/.test(name)) return 'DeepSeek-V3-Flash';
  return name || '裁判模型';
}
