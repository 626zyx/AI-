import { mod, text } from '../core/detail.js';
import { scanEvidenceEntries } from '../domain/scan-history.js';
import { esc } from '../core/ui.js';

export function scanCodeBlock(label, source, diff = false) {
  if (!source?.trim()) return '';
  const content=diff?source.split('\n').map(line=>{
    const kind=/^(---|\+\+\+|@@)/.test(line)?'meta':line.startsWith('+')?'add':line.startsWith('-')?'remove':'context';
    return `<span class="scan-diff-line" data-diff="${kind}">${esc(line) || ' '}</span>`;
  }).join(''):esc(source);
  return `<div class="ud-field"><span class="ud-label">${esc(label)}</span><pre class="ud-text scan-code${diff?' scan-diff':''}"><code>${content}</code></pre></div>`;
}

export const scanPatchEvidence = item => (item.patchTests || []).map(patch=>mod(`修复验证 ${patch.id}`,text('方案',patch.summary)+text('状态',({passed:'已通过',failed:'未通过'})[patch.status] || patch.status)+text('测试结果',patch.test_output))).join('');
export const scanSourceEvidence = item => scanEvidenceEntries(item).map(source=>mod(`记录 ${source.title}`,source.entries.map(([label,value])=>text(label,String(value))).join(''))).join('') + scanPatchEvidence(item);
