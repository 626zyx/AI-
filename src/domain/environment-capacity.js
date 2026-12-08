import { ENVIRONMENT_LIMITS as limits } from './file-limits.js';
import { fileBytes } from './environment-files.js';
export function assertEnvironmentCapacity(files) {
  const entries = Object.entries(files || {});
  if (entries.length > limits.maxFiles) throw Error(`文件数量不得超过 ${limits.maxFiles} 个`);
  let total = 0;
  for (const [path, value] of entries) {
    const size = fileBytes(value).byteLength;
    if (size > limits.maxFileBytes) throw Error(`${path}：单个文件不得超过 20 MB`);
    total += size;
    if (total > limits.maxBytes) throw Error('环境文件总量不得超过 50 MB');
  }
}
