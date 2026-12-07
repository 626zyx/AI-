/* JSON-safe attachments keep their original bytes across editing and ZIP export. */
export const isBinaryFile = value => !!value && value.kind === 'binary' && typeof value.base64 === 'string';
export const fileText = value => typeof value === 'string' ? value : '';
export function fileBytes(value) {
  if (typeof value === 'string') return new TextEncoder().encode(value);
  if (!isBinaryFile(value)) throw Error('文件内容无效');
  try { return Uint8Array.from(atob(value.base64), c => c.charCodeAt(0)); } catch { throw Error('附件内容损坏'); }
}
export const fileSize = value => fileBytes(value).length;
export const hasMaterial = (path,value) => path.startsWith('workspace/') && !/\/(?:\.gitkeep|\.gitignore)$/.test(path) && (typeof value === 'string' ? !!value.trim() : isBinaryFile(value) && fileSize(value)>0);
export function decodeFile(bytes, path = '') {
  const binaryExtension = /\.(pdf|png|jpe?g|gif|webp|ico|bmp|tiff?|docx?|xlsx?|pptx?|zip|gz|parquet|woff2?|ttf|mp[34]|wav)$/i.test(path);
  if (!binaryExtension) try { const text = new TextDecoder('utf-8',{fatal:true}).decode(bytes); if(!text.includes('\0'))return text; } catch {}
  let raw='';for(let i=0;i<bytes.length;i+=8192)raw+=String.fromCharCode(...bytes.subarray(i,i+8192));
  return {kind:'binary',base64:btoa(raw)};
}
