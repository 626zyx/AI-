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
