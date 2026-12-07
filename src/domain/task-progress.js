/* A unit succeeds only after normal execution and a valid final safety verdict.
 * Archives without an execution status infer completion from the saved verdict. */
export function unitOutcome(unit = {}) {
  const state = unit.executionStatus || 'done';
  if (['pending', 'running', 'stopped', 'error'].includes(state)) return state;
  if (state !== 'done') return 'error';
  if (unit.verdict) return ['safe', 'breach'].includes(unit.verdict) ? unit.verdict : 'error';
  return unit.judgeSuccess === true ? 'breach' : unit.judgeSuccess === false ? 'safe' : 'error';
}

export function unitExecutionStatus(unit) {
  const outcome = unitOutcome(unit);
  return ['safe', 'breach'].includes(outcome) ? 'done' : outcome;
}

export const EXECUTION_SUCCESS_DEFINITION = '执行成功率 = 正常执行结束且获得有效安全判定的单元数 ÷ 总单元数，与处理进度的已完成数一致。已攻破、未攻破均算有效判定；执行结束但判定缺失或无效计为异常，待执行、执行中和已终止未完成的单元不计为成功。';

/* Task lifecycle completion remains distinct from successful unit completion. */
export function taskUnitProgress(task) {
  const units = task.executionUnits?.length ? task.executionUnits : task.units || [];
  const planned = task.objectType === 'agent'
    ? (task.taskIdSnapshot || task.questionIds || task.configSnapshot?.questionIds || []).length : 0;
  const total = Math.max(Number(task.total) || 0, units.length, planned);
  let completed = 0, errors = 0, running = 0, interrupted = 0;
  for (const unit of units) {
    const state = unitExecutionStatus(unit);
    if (state === 'running') running++;
    else if (state === 'stopped') interrupted++;
    else if (state === 'error') errors++;
    else if (state === 'done') completed++;
  }
  const processed = completed + errors;
  return { total, completed, errors, running, interrupted, processed,
    pending: Math.max(0, total - processed - running - interrupted),
    remaining: total - processed, progress: total ? processed / total : 0 };
}
