// One display timezone and second-level format for resource update timestamps.
const TIME_ZONE = 'Asia/Shanghai';
const formatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
});

function timestamp(value) {
  if (value == null || value === '') return NaN;
  if (value instanceof Date || typeof value === 'number') return new Date(value).getTime();
  const text = String(value).trim();
  // Existing dates without a timezone are local product dates, not UTC dates.
  const local = text.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[ T](\d{1,2}):(\d{1,2})(?::(\d{1,2})(?:\.\d+)?)?)?$/);
  if (local) {
    const [, y, m, d, h = '0', min = '0', s = '0'] = local;
    const wall = new Date(Date.UTC(+y, +m - 1, +d, +h, +min, +s));
    if (wall.getUTCFullYear() !== +y || wall.getUTCMonth() !== +m - 1 || wall.getUTCDate() !== +d
      || wall.getUTCHours() !== +h || wall.getUTCMinutes() !== +min || wall.getUTCSeconds() !== +s) return NaN;
    return wall.getTime() - 8 * 60 * 60 * 1000;
  }
  return Date.parse(text);
}

export function formatDateTime(value) {
  const time = timestamp(value);
  if (!Number.isFinite(time)) return '—';
  const parts = Object.fromEntries(formatter.formatToParts(new Date(time)).map(part => [part.type, part.value]));
  return `${parts.year}-${parts.month}-${parts.day} ${parts.hour}:${parts.minute}:${parts.second}`;
}

export function resourceUpdatedTime(row, { editableSystem = false } = {}) {
  const system = row?.builtin === true || row?.preset === true || ['system', '系统'].includes(row?.source);
  return system && !editableSystem ? '—' : formatDateTime(row?.updatedAt);
}

export function latestTimestamp(...values) {
  return values.filter(value => Number.isFinite(timestamp(value)))
    .reduce((latest, value) => !latest || timestamp(value) > timestamp(latest) ? value : latest, '');
}
