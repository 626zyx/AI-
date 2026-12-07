import * as UI from './ui.js';
import { icon } from './icons.js';
import { isBinaryFile } from '../domain/environment-files.js';
import { environmentDirectories } from '../domain/environment-tree.js';

const e=UI.esc,arg=value=>encodeURIComponent(value).replace(/'/g,'%27');
const command=(label,handler,glyph,disabled=false)=>`<button type="button" class="ae-tree-tool" title="${label}" aria-label="${label}" ${disabled?'disabled':''} onclick="App.${handler}">${icon(glyph,16)}</button>`;
const parentOf=path=>path.split('/').slice(0,-1).join('/');
const editable=ed=>ed.status==='draft'&&!ed.sandboxBusy;
export function treeSelection(ed){return ed.selectedNode||{path:ed.path||'',kind:ed.path?'file':'folder'};}
export function treeTargetDirectory(ed){const selected=treeSelection(ed);return selected.kind==='folder'?selected.path:parentOf(selected.path);}

function inlineName(ed,depth){
  const form=ed.treeEdit;if(!form)return '';
  const label=form.mode==='rename'?'新名称':form.kind==='folder'?'文件夹名称':'文件名';
  return `<div class="ae-tree-inline" style="padding-left:${8+depth*14}px"><div>${icon(form.kind==='folder'?'folder':'file',15)}<input id="ae-tree-name" aria-label="${label}" aria-describedby="ae-tree-name-error" value="${e(form.name)}" placeholder="${label}" autocomplete="off" spellcheck="false" oninput="App.aeTreeName(this.value)" onkeydown="App.aeTreeNameKey(event)"><button type="button" aria-label="确认名称" title="确认（Enter）" onclick="App.aeTreeCommit()">${icon('check',14)}</button><button type="button" aria-label="取消命名" title="取消（Esc）" onclick="App.aeTreeCancel()">${icon('close',14)}</button></div><p id="ae-tree-name-error" role="alert" ${form.error?'':'hidden'}>${e(form.error||'')}</p></div>`;
}
export function renderEnvironmentTree(ed){
  const folders=environmentDirectories(ed),closed=new Set(ed.collapsedFolders||[]),root=new Map(),selected=treeSelection(ed),canEdit=editable(ed);
  const add=(path,folder)=>{let children=root;const parts=path.split('/');parts.forEach((name,index)=>{const directory=index<parts.length-1||folder,key=(directory?'d:':'f:')+name;if(!children.has(key))children.set(key,{name,path:parts.slice(0,index+1).join('/'),folder:directory,children:new Map()});children=children.get(key).children;});};
  folders.forEach(path=>add(path,true));Object.keys(ed.files).forEach(path=>add(path,false));
  const more=(path,kind)=>`<button type="button" class="ae-tree-more" aria-label="${e(path||'环境根目录')} 操作" title="更多操作" onclick="App.aeTreeMenu(event,'${arg(path)}','${kind}')">${icon('more',15)}</button>`;
  const events=(path,kind)=>`oncontextmenu="App.aeTreeMenu(event,'${arg(path)}','${kind}')" ${canEdit&&path?`draggable="true" ondragstart="App.aeTreeDrag(event,'${arg(path)}','${kind}')" ondragend="App.aeTreeDragEnd()"`:''} ${canEdit&&kind==='folder'?`ondragover="App.aeTreeDragOver(event)" ondragleave="event.currentTarget.classList.remove('drag-over')" ondrop="App.aeTreeDrop(event,'${arg(path)}')"`:''}`;
  const draw=(children,parent='',depth=0)=>{
    const create=ed.treeEdit?.mode==='create'&&ed.treeEdit.parent===parent?inlineName(ed,depth):'';
    return create+[...children.values()].sort((a,b)=>Number(b.folder)-Number(a.folder)||a.name.localeCompare(b.name)).map(node=>{
      const kind=node.folder?'folder':'file',open=!closed.has(node.path),renaming=ed.treeEdit?.mode==='rename'&&ed.treeEdit.path===node.path&&ed.treeEdit.kind===kind;
      const current=selected.path===node.path&&selected.kind===kind;
      const row=renaming?inlineName(ed,depth):`<div class="ae-tree-row ${current?'selected':''}" ${events(node.path,kind)}><button type="button" role="treeitem" class="${node.folder?'ae-folder-toggle':'ae-tree-file'} ${!node.folder&&node.path===ed.path?'active':''}" ${node.folder?`data-folder="${e(node.path)}" aria-expanded="${open}"`:`data-file="${e(node.path)}"`} data-node-kind="${kind}" data-node-path="${e(node.path)}" aria-selected="${current}" tabindex="${current?'0':'-1'}" title="${e(node.path)}" style="padding-left:${8+depth*14}px" onclick="App.${node.folder?'aeFolder':'aeFile'}('${arg(node.path)}')">${node.folder?icon(open?'chevronDown':'chevronRight',12):'<span class="ae-tree-spacer"></span>'}${icon(node.folder?'folder':'file',15)}<span>${e(node.name)}</span>${!node.folder&&isBinaryFile(ed.files[node.path])?'<small>附件</small>':''}</button>${more(node.path,kind)}</div>`;
      return `<div class="${node.folder?'ae-tree-folder':'ae-tree-leaf'}">${row}${node.folder?`<div class="ae-folder-children" role="group" ${open?'':'hidden'}>${draw(node.children,node.path,depth+1)}</div>`:''}</div>`;
    }).join('');
  };
  return `<header><strong>文件</strong><span>${Object.keys(ed.files).length}</span><div class="ae-tree-tools">${canEdit?command('新建文件',"aeTreeCreate('file')",'filePlus')+command('新建文件夹',"aeTreeCreate('folder')",'folderPlus')+command('上传文件或文件夹','aeUploadDialog()','upload'):''}</div></header><div class="ae-tree-navigation">${command('定位当前文件','aeTreeReveal()','target',!ed.path)}${command('展开全部','aeTreeExpand(true)','expandAll')}${command('折叠全部','aeTreeExpand(false)','collapseAll')}</div><div class="wi-file-tree" role="tree" aria-label="环境文件" onkeydown="App.aeTreeKey(event)"><div class="ae-tree-row ae-tree-root ${selected.path===''?'selected':''}" ${events('','folder')}><button type="button" role="treeitem" data-node-path="" data-node-kind="folder" aria-selected="${selected.path===''}" tabindex="${selected.path===''?'0':'-1'}" title="环境根目录" onclick="App.aeTreeRoot()">${icon('box',15)}<span>环境根目录</span></button>${more('','folder')}</div>${draw(root)}</div><footer class="ae-tree-hint">${canEdit?'右键管理 · F2 重命名 · 拖动移动':'只读环境 · 可浏览和下载'}</footer>`;
}

function localDialog(title,body,footer){return `<div class="ae-local-overlay"><section class="ae-local-dialog" role="dialog" aria-modal="true" aria-label="${e(title)}" onkeydown="App.aeTreeDialogKey(event)"><header><strong>${e(title)}</strong><button type="button" aria-label="关闭" onclick="App.aeTreeClosePanel()">${icon('close',16)}</button></header><div class="ae-local-body">${body}</div><footer>${footer}</footer></section></div>`;}
const cancel=()=>UI.btn('取消',{onclick:'App.aeTreeClosePanel()'});
export function renderEnvironmentTreeOverlays(ed){
  if(ed.treeMenu){const menu=ed.treeMenu,canEdit=editable(ed),item=(label,handler,disabled=false,shortcut='')=>`<button type="button" role="menuitem" ${disabled?'disabled':''} onclick="App.${handler}"><span>${label}</span><small>${shortcut}</small></button>`;
    return `<div class="ae-tree-menu-cover" onclick="App.aeTreeCloseMenu()" oncontextmenu="event.preventDefault();App.aeTreeCloseMenu()"></div><div class="ae-tree-context" role="menu" aria-label="文件操作" style="left:${menu.x}px;top:${menu.y}px" onkeydown="App.aeTreeMenuKey(event)">${canEdit?item('新建文件',"aeTreeCreate('file')")+item('新建文件夹',"aeTreeCreate('folder')")+item('上传文件或文件夹','aeUploadDialog()')+'<hr>'+item('重命名','aeTreeRename()',!menu.path,'F2')+item('移动到…','aeTreeMoveDialog()',!menu.path)+item('删除','aeTreeDelete()',!menu.path,'Delete')+'<hr>':''}${item('复制相对路径','aeTreeCopyPath()')}${menu.kind==='file'?item('下载文件','aeTreeDownload()'):''}</div>`;
  }
  if(ed.treeDelete){const entry=ed.treeDelete,files=Object.keys(ed.files).filter(path=>path===entry.path||entry.kind==='folder'&&path.startsWith(entry.path+'/')),folders=environmentDirectories(ed).filter(path=>entry.kind==='folder'&&(path===entry.path||path.startsWith(entry.path+'/')));
    return localDialog(entry.kind==='folder'?'删除文件夹':'删除文件',`<p>确认删除 <strong>${e(entry.path)}</strong>？</p>${entry.kind==='folder'?`<p>将移除其中 ${files.length} 个文件及 ${Math.max(0,folders.length-1)} 个子文件夹。</p>`:''}<p class="ae-panel-note">保存草稿后生效。相关正文引用不会自动修改，删除后需要重新校验。</p>`,cancel()+UI.btn('确认删除',{kind:'danger',onclick:'App.aeTreeDeleteConfirm()'}));
  }
  if(ed.treeMove){const entry=ed.treeMove,dirs=['',...environmentDirectories(ed)].filter(path=>entry.kind!=='folder'||path!==entry.path&&!path.startsWith(entry.path+'/'));
    return localDialog('移动文件或文件夹',`<p>移动：<strong>${e(entry.path)}</strong></p><label for="ae-move-directory">目标文件夹</label><select id="ae-move-directory" onchange="App.aeTreeMoveTarget(this.value)">${dirs.map(path=>`<option value="${e(path)}" ${path===entry.destination?'selected':''}>${e(path||'环境根目录')}</option>`).join('')}</select><p class="ae-panel-note">文件夹内的文件会一起移动；正文中的路径引用需同步修改，之后重新校验。</p><p class="ae-panel-error" role="alert">${e(entry.error||'')}</p>`,cancel()+UI.btn('确认移动',{kind:'primary',onclick:'App.aeTreeMoveConfirm()'}));
  }
  if(ed.uploadPanel){const pending=ed.pendingUploads,conflicts=pending?Object.keys(pending).filter(path=>Object.hasOwn(ed.files,path)):[],dirs=['',...environmentDirectories(ed)];
    if(pending)return localDialog('确认同名文件处理',`<p>本次上传 ${Object.keys(pending).length} 个文件，其中 ${conflicts.length} 个同名文件：</p><ul>${conflicts.map(path=>`<li>${e(path)}</li>`).join('')}</ul><p class="ae-panel-note">替换会覆盖当前草稿中的同名文件，保存后需要重新校验。</p>`,cancel()+UI.btn('跳过同名文件',{onclick:'App.aeApplyUpload(false)'})+UI.btn('替换同名文件',{kind:'primary',onclick:'App.aeApplyUpload(true)'}));
    return localDialog('上传文件或文件夹',`<label for="ae-upload-directory">目标文件夹</label><select id="ae-upload-directory" ${ed.uploadBusy?'disabled':''} onchange="App.aeUploadTarget(this.value)">${dirs.map(path=>`<option value="${e(path)}" ${path===ed.uploadPanel.directory?'selected':''}>${e(path||'环境根目录')}</option>`).join('')}</select><label class="ae-upload-choice">选择文件<input type="file" multiple ${ed.uploadBusy?'disabled':''} onchange="App.aeUploadFiles(this)"></label><label class="ae-upload-choice">选择文件夹<input type="file" webkitdirectory multiple ${ed.uploadBusy?'disabled':''} onchange="App.aeUploadFiles(this)"></label><p class="ae-panel-note">${ed.uploadBusy?'正在读取文件…':'文件夹上传保留目录结构。单次最多 20 MB，文本可编辑，附件保留原始内容。'}</p><p class="ae-panel-error" role="alert">${e(ed.uploadPanel.error||'')}</p>`,UI.btn('关闭',{onclick:'App.aeTreeClosePanel()'}));
  }
  if(ed.treeCopyPath!==undefined)return localDialog('复制相对路径',`<textarea readonly aria-label="相对路径">${e(ed.treeCopyPath)}</textarea><p class="ae-panel-note">选中内容后按 Ctrl+C 复制。</p>`,UI.btn('关闭',{onclick:'App.aeTreeClosePanel()'}));
  return '';
}
