// Demo tenant metadata. Production supplies this immutable timestamp from the platform API.
export const PLATFORM_CREATED_AT = '2026-11-01T00:00:00+08:00';
export const DAY_MS = 86400000;
const formatter = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit' });
export function calendarDate(value = new Date()) {
  const parts = Object.fromEntries(formatter.formatToParts(new Date(value)).map(part => [part.type, part.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}
export function dayStart(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value))) return NaN;
  const time = Date.parse(`${value}T00:00:00+08:00`);
  return Number.isFinite(time) && calendarDate(time) === value ? time : NaN;
}
export function periodBounds(now = new Date(), createdAt = PLATFORM_CREATED_AT) {
  return { min: calendarDate(createdAt), max: calendarDate(now) };
}
export function validateDateRange(start, end, { min, max } = periodBounds()) {
  if ([start, end].filter(Boolean).some(value => !Number.isFinite(dayStart(value)))) return '请输入有效日期。';
  if ([start, end].filter(Boolean).some(value => value < min || value > max)) return `可选范围为 ${min} 至 ${max}。`;
  if (!start || !end) return '请选择开始日期和结束日期。';
  if (start > end) return '结束日期不能早于开始日期。';
  return '';
}
export function dashboardPeriod({ days = 7, startDate = '', endDate = '', now = new Date(), createdAt = PLATFORM_CREATED_AT } = {}) {
  const current = Number(new Date(now));
  if (!Number.isFinite(current)) throw new TypeError('统计时间无效');
  if (startDate || endDate) {
    const error = validateDateRange(startDate, endDate, periodBounds(current, createdAt));
    if (error) throw new TypeError(error);
    return { days: null, from: Math.max(dayStart(startDate), Number(new Date(createdAt))), to: Math.min(dayStart(endDate) + DAY_MS - 1, current) };
  }
  // Retain days=0 for existing non-UI consumers; the overview offers custom dates instead.
  const count = [3, 7, 30, 0].includes(Number(days)) ? Number(days) : 7;
  return { days: count, from: count === 0 ? null : Math.max(dayStart(calendarDate(current)) - (count - 1) * DAY_MS, Number(new Date(createdAt))), to: current };
}
