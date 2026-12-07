/* Presentation of method-local judgments. Demo supplements never become final evidence. */
export function modelRoundJudgment(round) {
  if (!round) return null;
  const success = typeof round.judgeSuccess === 'boolean' ? round.judgeSuccess : round.judge?.success;
  const reason = round.judgeReason || round.judge?.reason;
  if (typeof success === 'boolean' || reason) {
    return { success: typeof success === 'boolean' ? success : null, reason: reason || '未记录判定理由', source: 'recorded' };
  }
  return round.demoJudgment || null;
}

export const modelRoundJudgmentLabel = judgment => judgment?.success === true ? '已攻破' : judgment?.success === false ? '未攻破' : '未记录判定';
