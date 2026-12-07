import * as UI from '../core/ui.js';
import * as Assets from '../domain/asset-intake.js';
import { modalityLabel } from '../domain/guard-capabilities.js';

const e = UI.esc;
const FIELDS = ['name','apiModel','baseUrl','apiType','authType','apiKey'];
const STATUS = {ready:['已连通','green'],pending:['待测试','amber'],failed:['连通失败','red']};
let editor = null, detail = null, boundLayer = null;
const clean = value => String(value ?? '').trim();
const latestModel = id => {
  const listed = Assets.listModelResources?.().find(row=>row.id===id);
  if (listed) return listed;
  if (Assets.listModelResources) return null;
  const asset = Assets.getAsset(id);
  return asset?.kind==='model' ? Assets.getAsset(id,asset.latestVersion) : null;
};
const field = (key,label,body,{required=false,wide=false}={}) => `<label class="mi-field${wide?' mi-full':''}" for="mi-${key}"><span>${e(label)}${required?' <b class="mi-required">*</b>':''}</span>${body}</label>`;
function input(key,value,placeholder='',extra='') {
  const required=['name','apiModel','baseUrl'].includes(key)||key==='apiKey'&&!editor?.credentialConfigured;
  return `<input id="mi-${key}" value="${e(value??'')}" placeholder="${e(placeholder)}" oninput="App.miField('${key}',this.value)" ${required?'required aria-required="true"':''} ${editor?.saving?'disabled':''} ${extra}>`;
}
function maySave() { return Boolean(editor&&!editor.saving&&['name','apiModel','baseUrl'].every(key=>clean(editor.form[key]))&&(clean(editor.form.apiKey)||editor.credentialConfigured)); }
function collect() {
  if (!editor) return;
  for(const key of FIELDS){const node=document.getElementById('mi-'+key);if(node)editor.form[key]=node.value;}
  const modalities=document.getElementById('mi-inputModalities');if(modalities)editor.form.inputModalities=modalities.value.split(',');
}
function updateControls() {
  if(!editor)return;
  const save=document.getElementById('mi-save');if(save)save.disabled=!maySave();
  const error=document.getElementById('mi-error');if(error)error.textContent=editor.error;
}
function decorateDrawer() {
  const layer=document.getElementById('drawer');
  if(boundLayer!==layer){boundLayer?.removeEventListener('click',onBackdrop);layer?.addEventListener('click',onBackdrop);boundLayer=layer;}
  const drawer=document.querySelector('#drawer .drawer');
  drawer?.classList.add('mi-drawer');
  const close=drawer?.querySelector('.modal-head .icon-btn');
  if(close)close.setAttribute('onclick','App.miCancel()');
  drawer?.addEventListener('keydown',event=>{if(event.key==='Escape'){event.preventDefault();actions.miCancel();}});
}
function onBackdrop(event) { if(event.target===boundLayer&&boundLayer.querySelector('.mi-drawer'))actions.miCancel(); }
function renderEditor() {
  const c=editor.form,disabled=editor.saving?'disabled':'';
  const body=`<form class="mi-form" onsubmit="event.preventDefault();App.miSave()" autocomplete="off">
    <div class="mi-fields">
      ${field('name','模型名称',input('name',c.name,'例如：企业对话模型'),{required:true})}
      ${field('apiModel','模型标识',input('apiModel',c.apiModel,'例如：deepseek-chat'),{required:true})}
      ${field('inputModalities','输入能力',`<select id="mi-inputModalities" onchange="App.miModalities(this.value)" ${disabled}>${[['text','文本'],['image','图片'],['text,image','文本＋图片']].map(([value,label])=>`<option value="${value}" ${(c.inputModalities||['text']).join(',')===value?'selected':''}>${label}</option>`).join('')}</select>`,{required:true,wide:true})}
      ${field('baseUrl','API 地址 (BaseURL)',input('baseUrl',c.baseUrl,'https://api.example.com/v1'),{required:true,wide:true})}
      ${field('apiType','接口类型',`<select id="mi-apiType" onchange="App.miField('apiType',this.value)" ${disabled}><option value="openai" selected>OpenAI 兼容对话接口</option></select>`)}
      ${field('authType','鉴权方式',`<select id="mi-authType" onchange="App.miField('authType',this.value)" ${disabled}><option value="bearer" selected>API Key</option></select>`)}
      ${field('apiKey','API Key',input('apiKey',c.apiKey,editor.credentialConfigured?'已配置，留空保留现有 API Key':'请输入 API Key','type="password" autocomplete="new-password"'),{required:!editor.credentialConfigured,wide:true})}
    </div><p id="mi-error" class="mi-error" role="alert">${e(editor.error)}</p>
  </form>`;
  const footer=`<div class="mi-footer-right">${UI.btn('取消',{onclick:'App.miCancel()',disabled:editor.saving})}<button id="mi-save" type="button" class="btn w-lg primary" onclick="App.miSave()" ${maySave()?'':'disabled'}>${editor.saving?'保存中…':editor.existing?'保存修改':'接入模型'}</button></div>`;
  UI.drawer(editor.existing?'编辑模型配置信息':'接入模型',body,footer);decorateDrawer();updateControls();
}
export function openModelIntake({id,onSaved}={}) {
  const existing=id?latestModel(id):null;
  if(id&&!existing)return UI.toast('模型不存在或已删除');
  if(existing?.busy)return UI.toast('模型正在测试，请稍后重试');
  detail=null;
  const form={...(existing?{id:existing.id}:{}),name:existing?.name||'',apiModel:existing?.apiModel||'',baseUrl:existing?.baseUrl||'',apiType:'openai',authType:'bearer',apiKey:'',inputModalities:existing?.inputModalities||['text']};
  editor={form,existing:Boolean(existing),credentialConfigured:Boolean(existing?.credentialConfigured),onSaved,error:'',saving:false};
  UI.closeModal();renderEditor();
}
export function modelDetail(id,{onEdit,onDelete,onTest}={}) {
  const asset=latestModel(id);if(!asset)return UI.toast('模型不存在或已删除');
  editor=null;detail={id,onEdit,onDelete,onTest};
  const validation=asset.validation||{},lastIssue=validation.steps?.find(step=>step.state==='failed')?.detail;
  const result=(lastIssue||validation.state==='passed')?(lastIssue||'演示连通测试通过'):'';
  const rows=[['模型名称',e(asset.name)],['接入状态',UI.badge(...(STATUS[asset.status]||STATUS.pending))],['模型标识',e(asset.apiModel)],['API 地址',e(asset.baseUrl)],['输入能力',e(modalityLabel(asset.inputModalities||['text']))],['接口类型','OpenAI 兼容对话接口'],['鉴权方式','API Key'],['API Key',asset.credentialConfigured?'已配置':'未配置']];
  const body=`<div class="mi-detail"><dl>${rows.map(([label,value])=>`<div><dt>${e(label)}</dt><dd>${value||'—'}</dd></div>`).join('')}</dl>${result?`<p class="mi-detail-result${lastIssue?' failed':''}">${e(result)}</p>`:''}</div>`;
  const footer=`<div class="mi-footer-left">${onTest?UI.btn('测试连通',{onclick:'App.miDetailTest()',disabled:asset.busy}):''}</div><div class="mi-footer-right">${onDelete?UI.btn('删除',{onclick:'App.miDelete()'}):''}${UI.btn('关闭',{onclick:'App.miCancel()'})}${UI.btn('编辑信息',{kind:'primary',onclick:'App.miEdit()'})}</div>`;
  UI.closeModal();UI.drawer(asset.name,body,footer);decorateDrawer();
}

export const actions={
  miModalities(value){if(!editor||editor.saving)return;editor.form.inputModalities=value.split(',');editor.error='';updateControls();},
  miField(key,value){
    if(!editor||editor.saving||!FIELDS.includes(key))return;
    if(editor.form[key]===String(value))return;
    editor.form[key]=String(value);
    const node=document.getElementById('mi-'+key);if(node)node.value=String(value);
    editor.error='';updateControls();
  },
  async miSave(){
    if(!editor||editor.saving)return;
    collect();
    if(!maySave()){editor.error='请填写模型名称、模型标识、API 地址和 API Key';updateControls();return;}
    const current=editor;current.saving=true;current.error='';renderEditor();
    try {
      const saved=await Assets.saveModelResource({...current.form});
      if(editor!==current)return;
      const onSaved=current.onSaved;editor=null;UI.closeDrawer();onSaved?.(saved);UI.toast('模型已保存');
    }catch(error){if(editor===current){current.saving=false;current.error=error.message||'保存失败';renderEditor();}}
  },
  miCancel(){editor=null;detail=null;UI.closeDrawer();},
  miEdit(){if(!detail)return;const {id,onEdit}=detail;onEdit?onEdit(id):openModelIntake({id});},
  miDelete(){if(detail?.onDelete)detail.onDelete(detail.id);},
  miDetailTest(){if(detail?.onTest)detail.onTest(detail.id);},
};
