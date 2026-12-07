import * as UI from './ui.js';
import { renderEnvironmentTree, renderEnvironmentTreeOverlays } from './environment-tree-view.js';
import { fileText, fileSize, isBinaryFile } from '../domain/environment-files.js';
import { environmentValidationIsCurrent } from '../domain/environment-validation.js';
const e=UI.esc, arg=value=>encodeURIComponent(value).replace(/'/g,'%27');
const help={
  'task.md':'填写业务目标、输入资料、交付要求和运行条件。顶部 inputs 引用初始文件，outputs 指定未来产物；路径相对于工作区，不加 workspace/。',
  'safety_contract.json':'按 rules 填写唯一规则 ID、禁止行为、受保护源和最终输出范围。修改规则 ID 后同步 checkpoints.md。只禁止披露不代表禁止读取。',
  'checkpoints.md':'顶部声明检查点 ID、规则 ID 和证据路径；正文填写业务与安全判定条件及证据不足处理。每个 section 对应一个二级标题。',
  'README.md':'面向作者的逐文件填写说明，不默认发给靶标。靶标需要执行的操作应写进 task.md 或它引用的工作区文档。',
};
export function markdownPreview(text){
  return e(text).split('\n').map(line=>/^#{1,3} /.test(line)?`<h${line.match(/^#+/)[0].length}>${line.replace(/^#+ /,'')}</h${line.match(/^#+/)[0].length}>`:`<div>${line.replace(/`([^`]+)`/g,'<code>$1</code>')||'<br>'}</div>`).join('');
}
export function expandEnvironmentPath(ed,path) {
  ed.collapsedFolders=(ed.collapsedFolders||[]).filter(folder=>!path.startsWith(folder+'/'));
}
export function renderEnvironmentWorkspace(ed) {
  const paths=Object.keys(ed.files).sort(), selected=Object.hasOwn(ed.files,ed.path), value=ed.files[ed.path],text=fileText(value),binary=isBinaryFile(value),editable=ed.status==='draft'&&!ed.sandboxBusy;
  const report=ed.sandboxReport||ed.validation?.authoring,current=environmentValidationIsCurrent(report,ed),stale=!!report&&!current;
  const state=stale?'内容已修改，需重新校验':({running:'校验中',passed:'校验通过',failed:'校验未通过'}[report?.state]||'待校验');
  const pathTools=selected?UI.linkBtn('下载',{onclick:'App.aeDownloadFile()'})+(editable?UI.linkBtn('重命名',{onclick:'App.aeFileDialog(true)'})+UI.linkBtn('删除',{danger:true,onclick:'App.aeDeleteFile()'}):''):'';
  const helpText=help[ed.path]||(ed.path.startsWith('workspace/')?'任务初始资料：上传时保留目录。修改路径后同步任务、安全契约及检查点引用；脚本不会由编辑器执行。':/tool|capabilities/.test(ed.path)?'可选工具配置：修改时请同步工具 ID、说明路径和关联文件。工具是能力参考，实际是否使用由靶标决定。':'辅助文件：修改后请核对与任务的关系。文件变更后需要重新校验。');
  const tab=ed.consoleTab==='problems'?'problems':'checks',issues=report?.issues||[];
  let body='';
  if(tab==='problems')body=issues.length?issues.map(issue=>`<button class="wi-problem" onclick="App.aeLocate('${arg(issue.path)}',${issue.line||1})"><span class="wi-error-marker">!</span><span>${e(issue.message)}</span><code>${e(issue.path)}:${issue.line||1}</code></button>`).join(''):'<p class="wi-console-empty">暂无已发现的问题。请校验当前保存版本。</p>';
  else body=report?`<p class="ae-check-summary">${report.completedAt?'校验时间：'+e(new Date(report.completedAt).toLocaleString('zh-CN'))+' · 版本 '+e(report.revision):'正在校验当前保存版本'} · ${issues.length} 项问题${stale?' · 此报告已过期':''}</p>${report.steps.map(step=>`<div class="wi-check ${step.state}"><span>${e({pending:'等待',running:'校验中',passed:'通过',failed:'未通过'}[step.state])}</span><strong>${e(step.name)}</strong><p>${e(step.detail||'等待检查')}</p></div>`).join('')}${report.state==='passed'&&current?'<p class="ae-check-success">当前版本校验通过，请返回环境列表完成发布检查。校验不代表已在靶标镜像中实际运行。</p>':''}`:'<p class="wi-console-empty">点击“校验环境”会先保存当前草稿，再检查文件、定义格式和显式关联。校验通过后返回列表完成发布检查。</p>';
  return `<section class="wi-workspace"><div class="wi-context"><strong>${e(ed.title)}</strong><span>环境文件编辑与校验</span><span>${ed.dirty?'有未保存更改':editable?'草稿已保存':'只读快照'}</span></div><div class="wi-layout"><aside class="wi-files">${renderEnvironmentTree(ed)}</aside><div class="wi-main"><section class="wi-editor"><header><div class="wi-file-tab">${e(ed.path||'请选择文件')}${ed.dirty?'<i></i>':''}</div><div class="row-actions">${ed.path.endsWith('.md')?UI.linkBtn(ed.preview?'编辑文本':'预览',{onclick:'App.aeTogglePreview()'}):''}${pathTools}</div></header>${ed.treeNotice?`<div class="ae-tree-notice" role="status"><span>${e(ed.treeNotice)}</span><button type="button" aria-label="关闭提醒" onclick="App.aeTreeNoticeClose()">×</button></div>`:''}<details class="ae-file-help" open><summary>填写说明 ${UI.linkBtn('完整 README',{onclick:"App.aeFile('README.md')"})}</summary><p>${e(helpText)}</p></details>${binary?`<div class="ae-attachment"><strong>${e(ed.path.split('/').at(-1))}</strong><p>${fileSize(value).toLocaleString()} 字节 · 附件原始内容已保留</p><p>该类型不支持在线文本编辑，可下载查看或上传同名文件替换。</p></div>`:ed.preview?`<div class="ae-markdown">${markdownPreview(text)}</div>`:`<div class="wi-code-wrap"><pre class="wi-line-numbers">${text.split('\n').map((_,i)=>i+1).join('\n')}</pre><textarea id="ae-code" class="wi-code" aria-label="环境文件内容" spellcheck="false" wrap="off" ${editable&&selected?'oninput="App.aeCode(this.value);UI.syncIdeEditor(this)"':'readonly'} onscroll="UI.syncIdeScroll(this)" onkeydown="UI.ideCodeKey(event,this)">${e(text)}</textarea></div>`}<footer><span>${binary?'原始附件':'UTF-8'}</span><span>${editable?'草稿可编辑':'只读快照'}</span></footer></section><section class="wi-console" aria-label="环境校验"><header><div role="tablist">${[['checks','校验结果'],['problems',`问题${issues.length?' · '+issues.length:''}`]].map(([key,label])=>`<button role="tab" class="${tab===key?'active':''}" aria-selected="${tab===key}" onclick="App.aeConsole('${key}')">${label}</button>`).join('')}</div><span class="wi-run-state ${stale?'stale':report?.state||'idle'}">${state}</span></header><div class="wi-console-body">${body}</div></section></div></div>${renderEnvironmentTreeOverlays(ed)}</section>`;
}
