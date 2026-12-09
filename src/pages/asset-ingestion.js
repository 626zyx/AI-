import * as UI from '../core/ui.js';
import * as Ingestion from '../domain/asset-ingestion.js';

const e=UI.esc, tabs=[['info','接入说明'],['receipts','接收记录']];
const batchLabels={success:['成功','green'],partial:['部分成功','amber'],failed:['失败','red']};
const itemLabels={created:['新增','green'],updated:['更新','green'],unchanged:['未变化','gray'],failed:['失败','red']};
const boundLayers=new WeakSet();
let detail=null;
const call=(name,...values)=>e('App.'+name+'('+values.map(value=>JSON.stringify(value)).join(',')+')');
const json=value=>JSON.stringify(value,null,2);
const count=value=>Number.isInteger(value)&&value>=0?String(value):'—';
const batchBadge=batch=>UI.badge(...batchLabels[batch.status]);
const code=value=>'<pre class="ing-code"><code>'+e(value)+'</code></pre>';
const time=value=>value?UI.formatDateTime(value):'—';
function discard(){detail=null;}

function decorate(){
  const layer=document.getElementById('drawer'),drawer=layer.querySelector('.drawer');
  drawer.classList.add('ing-drawer');
  drawer.querySelector('.modal-head .icon-btn').setAttribute('onclick','App.ingClose()');
  if(!boundLayers.has(layer)){
    boundLayers.add(layer);
    layer.addEventListener('click',event=>{if(event.target===layer&&layer.querySelector('.ing-drawer'))ingestionActions.ingClose();});
    layer.addEventListener('keydown',event=>{
      if(!layer.classList.contains('open')||!layer.querySelector('.ing-drawer')||document.querySelector('#modal.open'))return;
      if(event.key==='Escape'){event.preventDefault();ingestionActions.ingClose();return;}
      if(event.key!=='Tab')return;
      const nodes=[...layer.querySelectorAll('button:not([disabled]),textarea:not([disabled]),a[href],summary')].filter(node=>!node.closest('details:not([open])')||node.matches('summary')&&node.parentElement===node.closest('details:not([open])'));
      const first=nodes[0],last=nodes.at(-1);if(!first)return;
      if(event.shiftKey&&document.activeElement===first){event.preventDefault();last.focus();}
      else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus();}
    });
    new document.defaultView.MutationObserver(()=>{if(detail&&(!layer.classList.contains('open')||!layer.querySelector('.ing-drawer')))discard();}).observe(layer,{attributes:true,attributeFilter:['class'],childList:true});
  }
  (drawer.querySelector('[data-ing-back]')||drawer.querySelector('[role="tab"][aria-selected="true"]'))?.focus();
}

function requestExample(){
  const {method,path,headers,example}=detail.contract;
  return `${method} ${path}\n${Object.entries(headers||{'Content-Type':'application/json'}).map(([name,value])=>name+': '+value).join('\n')}\n\n${json(example)}`;
}
function exampleSection(label,kind,value){
  const description=kind==='request'?'企业发送的资产清单':'平台校验保存后返回的处理结果';
  return `<details class="ing-example"><summary>${label}<span class="ing-example-description">${description}</span></summary><div class="ing-example-tools">${UI.linkBtn('复制'+label,{onclick:call('ingCopy',kind)})}${UI.linkBtn('下载'+label,{onclick:call('ingDownloadExample',kind)})}</div>${code(value)}</details>`;
}
function infoPanel(){
  const contract=detail.contract;
  return `<div class="ing-info"><p class="ing-intro">由企业自有系统或脚本提交资产清单，平台完成校验和保存后返回处理结果：成功、部分成功或失败。支持定时推送，定时任务由调用方配置。</p>
    <div class="ing-endpoint"><span class="ing-method">${e(contract.method)}</span><code>${e(contract.path)}</code>${UI.linkBtn('复制路径',{onclick:"App.ingCopy('endpoint')"})}</div>
    <p class="ing-help">实际部署时使用服务域名加上述路径。请求体为 <code>requestId</code> 和 <code>assets</code> 数组；每条资产包含以下 6 个字段。</p>
    <div class="ing-section-heading"><h3>资产字段</h3>${UI.linkBtn('下载接口文档',{onclick:'App.ingDownloadDocs()'})}</div>
    ${UI.table([{title:'字段',width:'160px',render:row=>'<code>'+e(row.key)+'</code><small class="ing-cell-sub">'+e(row.label)+'</small>'},{title:'必填',width:'55px',render:row=>row.required?'是':'否'},{title:'说明',render:row=>e(row.description)}],contract.fields)}
    <p class="ing-help">重复推送按资产 ID 更新；相同请求 ID 与内容不会重复入库。单条错误不影响其他有效条目，未推送的资产不会被删除。完整校验规则见接口文档。</p>
    ${exampleSection('请求示例','request',requestExample())}${exampleSection('响应示例','response',json(contract.responseExample))}</div>`;
}
function itemExplanation(row){
  const notes={created:'已保存到资产目录。',updated:'已更新资产目录。',unchanged:'资产目录已有相同信息，本次未改动。',failed:'未写入资产目录。'};
  return e(notes[row.status])+(row.errors?.length?'<span class="ing-cell-sub '+(row.status==='failed'?'ing-failed':'')+'">'+row.errors.map(e).join('；')+'</span>':'')+(row.note?'<span class="ing-cell-sub">'+e(row.note)+'</span>':'');
}
function receiptDetails(batch){
  const advice=batch.status==='partial'||batch.status==='failed'?'失败内容由调用方修正后，以新的请求编号提交新批次。':'';
  const counts=[['总量',batch.total],['成功',batch.succeeded],['失败',batch.failed]];
  return `<div class="ing-receipt-detail" data-receipt-id="${e(batch.id)}"><div class="ing-section-heading"><h3>批次详情</h3>${batchBadge(batch)}</div>
    <dl class="ing-meta"><div><dt>批次编号</dt><dd><code>${e(batch.id)}</code></dd></div><div><dt>请求编号</dt><dd><code>${e(batch.requestId||'—')}</code></dd></div><div><dt>接收时间</dt><dd>${e(time(batch.receivedAt))}</dd></div></dl>
    <dl class="ing-result-count">${counts.map(([label,value])=>'<div data-receipt-count="'+label+'"><dt>'+label+'</dt><dd class="'+(label==='失败'&&value>0?'ing-failed':'')+'">'+count(value)+'</dd></div>').join('')}${batch.total==null?'':'<div class="ing-success-breakdown"><dt>成功明细</dt><dd>新增 '+count(batch.created)+' · 更新 '+count(batch.updated)+' · 未变化 '+count(batch.unchanged)+'</dd></div>'}</dl>
    ${batch.note?'<p class="ing-help">'+e(batch.note)+'</p>':''}${batch.errors?.length?'<p class="ing-error">'+batch.errors.map(e).join('；')+'</p>':''}${advice?'<p class="ing-help">'+advice+'</p>':''}
    ${batch.items?.length?UI.table([{title:'序号',width:'50px',render:row=>'<span data-receipt-item="'+e(row.index)+'" data-asset-id="'+e(row.assetId||'')+'">'+e(row.index)+'</span>'},{title:'资产 ID / 名称',width:'190px',render:row=>'<code>'+e(row.assetId||'未提供 ID')+'</code><small class="ing-cell-sub">'+e(row.name||'未提供名称')+'</small>'},{title:'结果',width:'80px',render:row=>UI.badge(...itemLabels[row.status])},{title:'说明',render:itemExplanation}],batch.items):'<p class="ing-empty-detail">'+(batch.total==null?'请求未能解析，无法识别资产条目，数量未知。':'本批次暂无可展示的条目明细。')+'</p>'}</div>`;
}
function receiptsPanel(){
  const selected=detail.receiptId&&Ingestion.getAssetReceipt(detail.receiptId);if(selected)return receiptDetails(selected);
  return `<div class="ing-receipts">${UI.table([
    {title:'接收时间',width:'140px',render:row=>e(time(row.receivedAt))},{title:'批次编号',raw:true,render:row=>'<span class="ing-batch-id">'+UI.linkBtn(row.id,{onclick:call('ingReceipt',row.id),title:'查看批次 '+row.id})+'</span>'},{title:'结果',width:'90px',render:batchBadge},
    {title:'成功',width:'65px',render:row=>count(row.succeeded)},{title:'失败',width:'65px',render:row=>'<span class="'+(row.failed>0?'ing-failed':'')+'">'+count(row.failed)+'</span>'},
  ],Ingestion.listAssetReceipts(),'暂无接收记录。企业提交资产清单后可在这里查看处理结果。')}<p class="ing-help">“—”表示请求未能解析，资产数量未知。</p></div>`;
}
function render(){
  if(!detail)return;
  const selected=detail.tab==='receipts'&&detail.receiptId&&Ingestion.getAssetReceipt(detail.receiptId);
  const footer=(selected?'<button type="button" class="btn w-sm" data-ing-back onclick="App.ingBack()">返回</button>':'')+'<div class="ing-footer-right">'+(selected&&detail.onViewAssets?UI.btn('查看资产目录',{onclick:'App.ingAssets()'}):'')+UI.btn('关闭',{onclick:'App.ingClose()'})+'</div>';
  UI.drawer('API 接入',`<div class="ing-detail"><div class="ing-tabs" role="tablist" aria-label="API 接入">${tabs.map(([id,label])=>`<button type="button" role="tab" aria-selected="${detail.tab===id}" class="${detail.tab===id?'active':''}" onclick="App.ingTab('${id}')">${label}</button>`).join('')}</div><p class="ing-demo-note">当前为演示记录，未连接真实接收服务。</p><section role="tabpanel" aria-label="${tabs.find(([id])=>id===detail.tab)[1]}">${detail.tab==='info'?infoPanel():receiptsPanel()}</section></div>`,footer);
  decorate();
}
export function openAssetIngestion({onViewAssets}={}){
  detail={tab:'info',onViewAssets,contract:Ingestion.getAssetIngestionContract(),receiptId:null};
  UI.closeModal();render();
}
async function copyText(text,label){
  try{await navigator.clipboard.writeText(text);UI.toast(label+'已复制');}
  catch{
    UI.modal('复制'+label,'<label class="ing-field" for="ing-copy-text"><span>请手动复制以下内容</span><textarea id="ing-copy-text" readonly rows="8">'+e(text)+'</textarea></label>',UI.btn('关闭',{onclick:'UI.closeModal()'}));
    const area=document.getElementById('ing-copy-text');area.focus();area.select();
  }
}
export const ingestionActions={
  ingClose(){discard();UI.closeModal();UI.closeDrawer();const layer=document.getElementById('drawer');if(layer?.querySelector('.ing-drawer'))layer.innerHTML='';},
  ingTab(tab){if(!detail||!tabs.some(([id])=>id===tab))return;detail.tab=tab;detail.receiptId=null;render();},
  ingCopy(kind){if(!detail)return;const options={endpoint:[Ingestion.getAssetIngestionEndpoint(),'接口路径'],request:[requestExample(),'请求示例'],response:[json(detail.contract.responseExample),'响应示例']};if(options[kind])return copyText(...options[kind]);},
  ingDownloadDocs(){if(detail)UI.download('资产目录接收接口.md',Ingestion.assetIngestionDocs());},
  ingDownloadExample(kind){if(!detail)return;if(kind==='request')UI.download('资产接收请求示例.http',requestExample());else if(kind==='response')UI.download('资产接收响应示例.json',json(detail.contract.responseExample));},
  ingAssets(){if(!detail)return;const onViewAssets=detail.onViewAssets;ingestionActions.ingClose();onViewAssets?.();},
  ingBack(){if(!detail)return;detail.receiptId=null;render();},
  ingReceipt(id){if(!detail||!Ingestion.getAssetReceipt(id))return;detail.tab='receipts';detail.receiptId=id;render();},
};
