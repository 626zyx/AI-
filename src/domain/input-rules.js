/* Product-wide text limits. Protocol fields, prompts and source files are excluded. */
export const TEXT_LIMITS = Object.freeze({ short: 30, description: 100 });
const segmenter = new Intl.Segmenter('zh-CN', { granularity: 'grapheme' });
export const characters = value => Array.from(segmenter.segment(String(value ?? '').replace(/\r\n?/g, '\n')), item => item.segment);
export const characterCount = value => characters(value).length;
export const descriptionText = value => String(value ?? '').trim() ? String(value).replace(/\r\n?/g, '\n') : '';
export function textError(value, kind = 'short', label = '名称', { required = true } = {}) {
  const text = kind === 'description' ? descriptionText(value) : String(value ?? '').trim();
  if (required && !text) return `请填写${label}`;
  if (kind !== 'description' && /[\r\n]/.test(text)) return `${label}须为单行文本`;
  const count = characterCount(text), limit = TEXT_LIMITS[kind];
  return count > limit ? `最多输入 ${limit} 个字符，当前已输入 ${count} 个字符` : '';
}
export function shortText(value, label = '名称', options) {
  const error = textError(value, 'short', label, options); if (error) throw Error(error);
  return String(value ?? '').trim();
}
export function longText(value, label = '说明', { required = false } = {}) {
  const error = textError(value, 'description', label, { required }); if (error) throw Error(error);
  return descriptionText(value);
}
export const searchText = value => shortText(value, '搜索关键字', { required: false }).toLocaleLowerCase();
export function generatedName(base, suffix = '', limit = TEXT_LIMITS.short) {
  return characters(String(base ?? '').replace(/\s+/g, ' ').trim()).slice(0, Math.max(0, limit - characterCount(suffix))).join('') + suffix;
}
export function copyName(base, names) {
  const used = new Set(names.map(value => String(value).trim().toLocaleLowerCase()));
  let index = 1, name;
  do { name = generatedName(base, ` · 副本${index === 1 ? '' : ` ${index}`}`); index++; } while (used.has(name.toLocaleLowerCase()));
  return name;
}
