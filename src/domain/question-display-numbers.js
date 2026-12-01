/* Display numbers are independent of upstream IDs, exports and selection keys. */
const STORAGE_KEY = 'ai-range-question-display-numbers-v1';
let fallback = {};
export function assignQuestionDisplayNumbers(rows) {
  let saved = fallback;
  try { saved = JSON.parse(globalThis.localStorage?.getItem(STORAGE_KEY) || '{}'); } catch { saved = fallback; }
  if (!saved || typeof saved !== 'object' || Array.isArray(saved)) saved = {};
  const numbers = {}, used = new Set();
  for (const [id, value] of Object.entries(saved)) {
    if (Number.isSafeInteger(value) && value > 0 && !used.has(value)) { numbers[id] = value; used.add(value); }
  }
  let next = Math.max(0, ...used) + 1;
  for (const row of rows) {
    if (!numbers[row.id]) {
      const suffix = Number(String(row.questionId || '').match(/\d+$/)?.[0]);
      const number = Number.isSafeInteger(suffix) && suffix > 0 && suffix < 1000000 && !used.has(suffix) ? suffix : next;
      numbers[row.id] = number; used.add(number); next = Math.max(next, number + 1);
    }
  }
  fallback = numbers;
  try { globalThis.localStorage?.setItem(STORAGE_KEY, JSON.stringify(numbers)); } catch { /* Session display remains available without persistence. */ }
  return rows.map(row => ({ ...row, displayNumber: String(numbers[row.id]).padStart(4, '0') }));
}
