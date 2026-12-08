export const STRUCTURED_FILE_LIMIT = 10 * 1024 * 1024;
export const ENVIRONMENT_LIMITS = Object.freeze({
  maxZipBytes: 50 * 1024 * 1024, maxFileBytes: 20 * 1024 * 1024,
  maxBytes: 50 * 1024 * 1024, maxFiles: 20000, maxEnvironments: 250,
  maxUploadBytes: 20 * 1024 * 1024,
});
export function assertStructuredText(text) {
  if (new TextEncoder().encode(String(text)).byteLength > STRUCTURED_FILE_LIMIT) throw Error('文件不能超过 10 MB');
}
export async function readStructuredFile(file, extensions = ['json']) {
  if (!file || !extensions.some(ext => file.name?.toLowerCase().endsWith('.' + ext))) throw Error(`仅支持 ${extensions.map(ext => ext.toUpperCase()).join(' / ')} 文件`);
  if (file.size > STRUCTURED_FILE_LIMIT) throw Error('文件不能超过 10 MB');
  let text;
  if (typeof file.arrayBuffer === 'function') {
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (bytes.byteLength > STRUCTURED_FILE_LIMIT) throw Error('文件不能超过 10 MB');
    try { text = new TextDecoder('utf-8', { fatal: true }).decode(bytes); }
    catch { throw Error('文件编码需为 UTF-8，请转换编码后重新上传'); }
  } else {
    // Text-only adapters are used by import previews and tests.
    text = await file.text();
  }
  assertStructuredText(text);
  return text.replace(/^\uFEFF/, '');
}
