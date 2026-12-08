import { assertEnvironmentCapacity } from '../domain/environment-capacity.js';
import { ENVIRONMENT_LIMITS } from '../domain/file-limits.js';
import * as UI from '../core/ui.js';
import * as router from '../core/router.js';
import * as E from '../domain/agent-environments.js';
import { createTreeEntry, renameTreeEntry, moveTreeEntry, deleteTreeEntry, environmentDirectories, assertEnvironmentTree } from '../domain/environment-tree.js';
import { treeSelection, treeTargetDirectory } from '../core/environment-tree-view.js';
import { expandEnvironmentPath } from '../core/environment-workspace.js';
import { decodeFile, fileBytes } from '../domain/environment-files.js';
import { validateBundlePath } from '../domain/resource-authoring.js';

const parentOf=path=>path.split('/').slice(0,-1).join('/');
const within=(path,root)=>path===root||path.startsWith(root+'/');
export function environmentTreeActions({getEditor,refresh,markDirty,openFile,downloadFile}){
  const canEdit=()=>{const ed=getEditor();return ed?.status==='draft'&&!ed.sandboxBusy;};
  const focusNode=()=>{const selected=treeSelection(getEditor());[...document.querySelectorAll('[data-node-path]')].find(el=>el.dataset.nodePath===selected.path&&el.dataset.nodeKind===selected.kind)?.focus();};
  const focusName=()=>{const input=document.getElementById('ae-tree-name');input?.focus();input?.select();};
  const focusDialog=()=>document.querySelector('.ae-local-dialog select,.ae-local-dialog input,.ae-local-dialog textarea,.ae-local-dialog footer button')?.focus();
  const clearMenus=ed=>{delete ed.treeMenu;delete ed.treeEdit;};
  function applyTree(result,oldPath,kind){
    const ed=getEditor(),current=ed.path;ed.files=result.files;ed.directories=result.directories;
    if(oldPath&&result.path&&within(current,oldPath))ed.path=result.path+current.slice(oldPath.length);
    else if(!Object.hasOwn(ed.files,ed.path))ed.path=Object.keys(ed.files)[0]||'';
    if(result.path){ed.selectedNode={path:result.path,kind};expandEnvironmentPath(ed,result.path);}
    if(oldPath&&result.path)ed.collapsedFolders=(ed.collapsedFolders||[]).map(path=>within(path,oldPath)?result.path+path.slice(oldPath.length):path);
    clearMenus(ed);markDirty();
  }
  const actions={
    aeTreeRoot(){const ed=getEditor();ed.selectedNode={path:'',kind:'folder'};clearMenus(ed);refresh();focusNode();},
    aeFolder(encoded){const ed=getEditor(),path=decodeURIComponent(encoded),closed=new Set(ed.collapsedFolders||[]);ed.selectedNode={path,kind:'folder'};clearMenus(ed);closed.has(path)?closed.delete(path):closed.add(path);ed.collapsedFolders=[...closed];refresh();focusNode();},
    aeTreeCreate(kind){if(!canEdit()||!['file','folder'].includes(kind))return;const ed=getEditor(),parent=treeTargetDirectory(ed);clearMenus(ed);ed.collapsedFolders=(ed.collapsedFolders||[]).filter(path=>path!==parent&&!parent.startsWith(path+'/'));ed.treeEdit={mode:'create',kind,parent,name:'',error:''};refresh();focusName();},
    aeTreeRename(){if(!canEdit())return;const ed=getEditor(),selected=treeSelection(ed);if(!selected.path)return;clearMenus(ed);ed.treeEdit={mode:'rename',...selected,name:selected.path.split('/').at(-1),error:''};expandEnvironmentPath(ed,selected.path);refresh();focusName();},
    aeTreeName(name){const form=getEditor()?.treeEdit;if(!form)return;form.name=name;form.error='';const error=document.getElementById('ae-tree-name-error');if(error){error.hidden=true;error.textContent='';}},
    aeTreeNameKey(event){event.stopPropagation();if(event.isComposing)return;if(event.key==='Enter'){event.preventDefault();actions.aeTreeCommit();}else if(event.key==='Escape'){event.preventDefault();actions.aeTreeCancel();}},
    aeTreeCommit(){if(!canEdit())return false;const ed=getEditor(),form=ed.treeEdit;if(!form)return false;form.name=document.getElementById('ae-tree-name')?.value??form.name;try{
      const result=form.mode==='rename'?renameTreeEntry(ed,form.path,form.name,form.kind):createTreeEntry(ed,form.parent,form.name,form.kind);
      if(form.mode==='rename'&&result.path===form.path){delete ed.treeEdit;refresh();focusNode();return true;}
      applyTree(result,form.mode==='rename'?form.path:null,form.kind);
      if(form.mode==='create'&&form.kind==='file'){ed.path=result.path;ed.preview=false;}
      if(form.mode==='rename')ed.treeNotice='已重命名，请同步修改正文中的路径引用，并重新校验。';
      refresh();focusNode();return true;
    }catch(error){form.error=error.message;refresh();focusName();return false;}},
    aeTreeCancel(){const ed=getEditor();delete ed.treeEdit;refresh();focusNode();},
    aeTreeMenu(event,encoded,kind){event.preventDefault();event.stopPropagation();const ed=getEditor();delete ed.treeEdit;const path=decodeURIComponent(encoded);ed.selectedNode={path,kind};const bounds=event.currentTarget?.getBoundingClientRect?.();const x=event.clientX||bounds?.left||20,y=event.clientY||bounds?.bottom||150;ed.treeMenu={path,kind,x:Math.max(8,Math.min(x,(window.innerWidth||900)-208)),y:Math.max(8,Math.min(y,(window.innerHeight||650)-300))};refresh();document.querySelector('.ae-tree-context button:not(:disabled)')?.focus();},
    aeTreeCloseMenu(){const ed=getEditor();delete ed.treeMenu;refresh();focusNode();},
    aeTreeMenuKey(event){const items=[...document.querySelectorAll('.ae-tree-context button:not(:disabled)')],index=items.indexOf(document.activeElement);if(event.key==='Escape'){event.preventDefault();actions.aeTreeCloseMenu();}else if(['ArrowDown','ArrowUp','Tab'].includes(event.key)){event.preventDefault();items[(index+(event.key==='ArrowUp'||event.shiftKey?-1:1)+items.length)%items.length]?.focus();}},
    aeTreeExpand(open){const ed=getEditor();ed.collapsedFolders=open?[]:environmentDirectories(ed);if(!open)ed.selectedNode={path:'',kind:'folder'};refresh();focusNode();},
    aeTreeReveal(){const ed=getEditor();if(!ed.path)return;ed.selectedNode={path:ed.path,kind:'file'};expandEnvironmentPath(ed,ed.path);refresh();focusNode();document.querySelector('[data-file].active')?.scrollIntoView?.({block:'nearest'});},
    aeTreeKey(event){if(event.target.closest('input,textarea'))return;const ed=getEditor(),selected=treeSelection(ed);if(event.key==='F2'){event.preventDefault();actions.aeTreeRename();return;}if(event.key==='Delete'){event.preventDefault();actions.aeTreeDelete();return;}if(event.key==='Escape'){actions.aeTreeCancel();return;}
      const nodes=[...document.querySelectorAll('[data-node-path]')].filter(node=>!node.closest('[hidden]')),index=nodes.indexOf(event.target);
      if(['ArrowDown','ArrowUp','Home','End'].includes(event.key)){event.preventDefault();const target=nodes[event.key==='Home'?0:event.key==='End'?nodes.length-1:Math.max(0,Math.min(nodes.length-1,index+(event.key==='ArrowDown'?1:-1)))];if(target){ed.selectedNode={path:target.dataset.nodePath,kind:target.dataset.nodeKind};refresh();focusNode();}}
      else if(event.key==='ArrowRight'&&selected.kind==='folder'){event.preventDefault();ed.collapsedFolders=(ed.collapsedFolders||[]).filter(path=>path!==selected.path);refresh();focusNode();}
      else if(event.key==='ArrowLeft'){event.preventDefault();if(selected.kind==='folder'&&!(ed.collapsedFolders||[]).includes(selected.path)){ed.collapsedFolders=[...(ed.collapsedFolders||[]),selected.path];}else ed.selectedNode={path:parentOf(selected.path),kind:'folder'};refresh();focusNode();}
    },
    aeTreeDelete(){if(!canEdit())return;const ed=getEditor(),selected=treeSelection(ed);if(!selected.path)return;clearMenus(ed);ed.treeDelete={...selected};refresh();focusDialog();},
    aeTreeDeleteConfirm(){if(!canEdit())return;const ed=getEditor(),entry=ed.treeDelete;if(!entry)return;try{const result=deleteTreeEntry(ed,entry.path,entry.kind);applyTree(result);ed.selectedNode={path:parentOf(entry.path),kind:'folder'};ed.collapsedFolders=(ed.collapsedFolders||[]).filter(path=>!within(path,entry.path));delete ed.treeDelete;ed.treeNotice='已删除，请核对相关路径引用，并重新校验。';refresh();focusNode();}catch(error){UI.toast(error.message);}},
    aeTreeMoveDialog(destination){if(!canEdit())return;const ed=getEditor(),entry=treeSelection(ed);if(!entry.path)return;clearMenus(ed);ed.treeMove={...entry,destination:destination??parentOf(entry.path),error:''};refresh();focusDialog();},
    aeTreeMoveTarget(destination){const entry=getEditor()?.treeMove;if(entry){entry.destination=destination;entry.error='';}},
    aeTreeMoveConfirm(){if(!canEdit())return;const ed=getEditor(),entry=ed.treeMove;if(!entry)return;try{entry.destination=document.getElementById('ae-move-directory')?.value??entry.destination;const result=moveTreeEntry(ed,entry.path,entry.destination,entry.kind);applyTree(result,entry.path,entry.kind);delete ed.treeMove;ed.treeNotice='已移动，请同步修改正文中的路径引用，并重新校验。';refresh();focusNode();}catch(error){entry.error=error.message;refresh();focusDialog();}},
    aeTreeDrag(event,encoded,kind){if(!canEdit())return event.preventDefault();const ed=getEditor();ed.dragNode={path:decodeURIComponent(encoded),kind};event.dataTransfer?.setData('text/plain',ed.dragNode.path);if(event.dataTransfer)event.dataTransfer.effectAllowed='move';},
    aeTreeDragEnd(){const ed=getEditor();delete ed.dragNode;document.querySelectorAll('.drag-over').forEach(node=>node.classList.remove('drag-over'));},
    aeTreeDragOver(event){if(!canEdit()||!getEditor().dragNode)return;event.preventDefault();event.stopPropagation();if(event.dataTransfer)event.dataTransfer.dropEffect='move';event.currentTarget.classList.add('drag-over');},
    aeTreeDrop(event,encoded){event.preventDefault();event.stopPropagation();const ed=getEditor(),entry=ed.dragNode,destination=decodeURIComponent(encoded);actions.aeTreeDragEnd();if(!canEdit()||!entry)return;if(entry.kind==='folder'&&within(destination,entry.path))return UI.toast('不能将文件夹移动到自身或其子文件夹');ed.selectedNode=entry;actions.aeTreeMoveDialog(destination);},
    async aeTreeCopyPath(){const ed=getEditor(),path=treeSelection(ed).path||'/';delete ed.treeMenu;refresh();try{await navigator.clipboard.writeText(path);UI.toast('相对路径已复制');}catch{if(getEditor()===ed){ed.treeCopyPath=path;refresh();const input=document.querySelector('.ae-local-dialog textarea');input?.focus();input?.select();}}},
    aeTreeDownload(){const ed=getEditor(),entry=treeSelection(ed);delete ed.treeMenu;if(entry.kind==='file'){openFile(encodeURIComponent(entry.path));downloadFile();}},
    aeTreeClosePanel(){const ed=getEditor();for(const key of ['treeDelete','treeMove','treeCopyPath','uploadPanel','pendingUploads'])delete ed[key];ed.uploadToken=(ed.uploadToken||0)+1;ed.uploadBusy=false;refresh();focusNode();},
    aeTreeNoticeClose(){delete getEditor().treeNotice;refresh();},
    aeTreeDialogKey(event){if(event.key==='Escape'){event.preventDefault();event.stopPropagation();actions.aeTreeClosePanel();return;}if(event.key!=='Tab')return;const nodes=[...event.currentTarget.querySelectorAll('button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea')];if(event.shiftKey&&document.activeElement===nodes[0]){event.preventDefault();nodes.at(-1)?.focus();}else if(!event.shiftKey&&document.activeElement===nodes.at(-1)){event.preventDefault();nodes[0]?.focus();}},
    aeUploadDialog(){if(!canEdit())return;const ed=getEditor(),directory=treeTargetDirectory(ed);clearMenus(ed);ed.uploadPanel={directory,error:''};refresh();focusDialog();},
    aeUploadTarget(directory){const ed=getEditor();if(ed.uploadPanel)ed.uploadPanel.directory=directory;},
    async aeUploadFiles(element){const ed=getEditor(),token=(ed?.uploadToken||0)+1;if(!canEdit()||!ed.uploadPanel)return;ed.uploadToken=token;
      const isCurrent=()=>getEditor()===ed&&ed.uploadToken===token&&ed.uploadPanel&&ed.status==='draft'&&!ed.sandboxBusy&&E.getAgentQuestion(ed.id)?.status==='draft'&&router.state().sub==='authoring'&&router.state().param===ed.id;
      try{const directory=document.getElementById('ae-upload-directory')?.value??ed.uploadPanel.directory,files=[...element.files],pending=Object.create(null);if(!files.length)return;
        if(files.reduce((sum,file)=>sum+file.size,0)>ENVIRONMENT_LIMITS.maxUploadBytes)throw Error('单次上传不得超过 20 MB');
        ed.uploadPanel.directory=directory;ed.uploadBusy=true;ed.uploadPanel.error='';refresh();
        for(const file of files){const path=`${directory?directory+'/':''}${file.webkitRelativePath||file.name}`;validateBundlePath(path);if(Object.hasOwn(pending,path))throw Error(`${path} 重复`);const bytes=new Uint8Array(await file.arrayBuffer());if(!isCurrent())return;pending[path]=decodeFile(bytes,path);}
        if(!isCurrent())return;
        assertEnvironmentCapacity(pending);
        if(Object.values(pending).reduce((sum,value)=>sum+fileBytes(value).byteLength,0)>ENVIRONMENT_LIMITS.maxUploadBytes)throw Error('单次上传不得超过 20 MB');
        assertEnvironmentTree({files:{...ed.files,...pending},directories:environmentDirectories(ed)});
        ed.pendingUploads=pending;ed.uploadBusy=false;
        if(Object.keys(pending).some(path=>Object.hasOwn(ed.files,path))){refresh();focusDialog();return;}
        actions.aeApplyUpload(true);
      }catch(error){if(isCurrent()){ed.uploadBusy=false;ed.uploadPanel.error=error.message;refresh();focusDialog();}}
    },
    aeCancelUpload(){actions.aeTreeClosePanel();},
    aeApplyUpload(replace){const ed=getEditor();if(!canEdit()||!ed.pendingUploads)return;let count=0,skipped=0,first='';const files={...ed.files};for(const [path,content]of Object.entries(ed.pendingUploads)){if(!replace&&Object.hasOwn(files,path)){skipped++;continue;}Object.defineProperty(files,path,{value:content,enumerable:true,writable:true,configurable:true});first||=path;count++;}
      try{assertEnvironmentTree({files,directories:environmentDirectories(ed)});ed.directories=environmentDirectories(ed);ed.files=files;if(count){ed.path=first;ed.selectedNode={path:first,kind:'file'};expandEnvironmentPath(ed,first);ed.preview=false;markDirty();}delete ed.pendingUploads;delete ed.uploadPanel;ed.uploadBusy=false;refresh();focusNode();UI.toast(`已添加或替换 ${count} 个文件${skipped?'，跳过 '+skipped+' 个':''}${count?'，请保存草稿':''}`);}catch(error){ed.uploadPanel.error=error.message;refresh();}
    },
  };
  return actions;
}
