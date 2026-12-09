import { textError } from './input-rules.js';
import { assertStructuredText } from './file-limits.js';
import { APPLICATION_ADDRESS_TYPES, listApplicationAssets, ingestApplicationAssets, applicationIntakeMethod } from './application-assets.js';
import { buildAssetReceiptExamples } from '../data/asset-receipt-examples.js';

// Single-enterprise receive contract. The demo has no HTTP server or credentials;
// the caller schedules pushes. Receipt history and request IDs are page-local.
const copy = value => structuredClone(value);
const now = () => new Date().toISOString();
const uuid = () => globalThis.crypto.randomUUID();
const receipts = [], requests = new Map();
let examplesLoaded = false;
const statusLabels = Object.freeze({unpublished:'未发布',published:'已发布',delisted:'已下架',disabled:'已停用'});
export const ASSET_INGESTION_STATUSES = Object.freeze(Object.keys(statusLabels));
export const ASSET_INGESTION_FIELDS = Object.freeze([
  {key:'assetId',label:'资产 ID',type:'string',required:true,description:'企业内稳定且唯一的标识，最长 120 个字符。在当前企业目录中唯一识别资产；不得与手动登记资产重复。'},
  {key:'name',label:'资产名称',type:'string',required:true,description:'单行名称，最多 30 个字符。'},
  {key:'version',label:'版本',type:'string',required:true,description:'企业提供的版本标识，不能为空。'},
  {key:'status',label:'发布状态',type:'string',required:true,description:'unpublished（未发布）、published（已发布）、delisted（已下架）、disabled（已停用）。'},
  {key:'addressType',label:'地址类型',type:'string',required:true,description:'git（代码仓库）、image（容器镜像）、package（文件包）、object（对象存储）、other（其他地址）。'},
  {key:'address',label:'资产地址',type:'string',required:true,description:'资产获取地址或镜像引用，仅作为目录元数据保存。'},
]);
const fieldKeys = ASSET_INGESTION_FIELDS.map(field => field.key);
const schema = {
  $schema:'https://json-schema.org/draft/2020-12/schema',type:'object',additionalProperties:false,required:['requestId','assets'],
  properties:{requestId:{type:'string',minLength:1,maxLength:120,description:'当前企业内的批次幂等标识'},assets:{type:'array',minItems:1,maxItems:1000,items:{
    type:'object',additionalProperties:false,required:fieldKeys,properties:{
      assetId:{type:'string',minLength:1,maxLength:120},name:{type:'string',minLength:1,maxLength:30},version:{type:'string',minLength:1,maxLength:120},
      status:{type:'string',enum:ASSET_INGESTION_STATUSES},addressType:{type:'string',enum:APPLICATION_ADDRESS_TYPES.map(type=>type.value)},
      address:{type:'string',minLength:1,maxLength:4096},
    },
  }}},
};
export const ASSET_INGESTION_SCHEMA = copy(schema);
export const ASSET_RECEIPT_STATUSES = Object.freeze(['success','partial','failed']);
const receiptCountFields=['total','succeeded','failed','created','updated','unchanged'];
const confirmationError = () => Error('尚未确认最终写入结果，本批次未记为成功或失败；请核对处理结果后使用原 requestId 重试');
export function getAssetReceiptSummary(batch) {
  if(!batch||batch.status!==undefined&&!ASSET_RECEIPT_STATUSES.includes(batch.status))throw confirmationError();
  const items=Array.isArray(batch.items)?batch.items:[],hasErrors=Array.isArray(batch.errors)&&batch.errors.length>0;
  const known=Number.isInteger(batch?.total)&&batch.total>=0;
  if(!known){
    if(batch.total!==null||batch.status!=='failed'||!hasErrors||items.length)throw confirmationError();
    return {...Object.fromEntries(receiptCountFields.map(key=>[key,null])),status:'failed',summary:'请求校验失败；资产数量未知，未进入逐条处理'};
  }
  const result={total:batch.total,succeeded:0,failed:0,created:0,updated:0,unchanged:0};
  if(!items.length&&hasErrors)return {...result,failed:result.total,status:'failed',summary:`请求校验失败，${result.total} 项未写入；未进入逐条处理`};
  if(hasErrors)throw confirmationError();
  if(items.length!==result.total)throw confirmationError();
  for(const item of items){
    if(!['created','updated','unchanged','failed'].includes(item?.status))throw confirmationError();
    if(item.status==='failed'&&!item.errors?.length)throw confirmationError();
    result[item.status]++;
  }
  result.succeeded=result.created+result.updated+result.unchanged;
  result.status=result.failed?(result.succeeded?'partial':'failed'):hasErrors?'failed':'success';
  result.summary=`成功 ${result.succeeded} 项（新增 ${result.created}，更新 ${result.updated}，未变化 ${result.unchanged}），失败 ${result.failed} 项`;
  return result;
}
function ensureReceiptExamples() {
  if(examplesLoaded)return;
  let assets=[];try{assets=listApplicationAssets({intakeMethod:'api',readOnly:true});}catch{/* Examples remain readable when the directory is unavailable. */}
  const examples=buildAssetReceiptExamples(assets).map(batch=>({...batch,...getAssetReceiptSummary(batch)}));
  receipts.unshift(...examples);examplesLoaded=true;
}
export function listAssetReceipts() { ensureReceiptExamples();return copy([...receipts].reverse()); }
export function getAssetReceipt(id) { ensureReceiptExamples();return copy(receipts.find(batch=>batch.id===id)||null); }
export function getAssetIngestionEndpoint() { return '/api/v1/assets/batches'; }

const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
function canonical(value) {
  if(Array.isArray(value))return '['+value.map(canonical).join(',')+']';
  if(object(value))return '{'+Object.keys(value).sort().map(key=>JSON.stringify(key)+':'+canonical(value[key])).join(',')+'}';
  return JSON.stringify(value);
}
function itemErrors(raw) {
  if(!object(raw))return ['资产条目必须为对象'];
  const errors=[];
  for(const field of ASSET_INGESTION_FIELDS)if(typeof raw[field.key]!=='string'||!raw[field.key].trim())errors.push(`${field.label}（${field.key}）必填，且必须为非空字符串`);
  if(Object.keys(raw).some(key=>!fieldKeys.includes(key)))errors.push('资产条目包含不支持的字段，请使用接口约定的 6 个字段');
  if(typeof raw.assetId==='string'&&(raw.assetId.trim().length>120||/[\u0000-\u001f\u007f]/.test(raw.assetId)))errors.push('资产 ID 最长 120 个字符，不能包含控制字符');
  if(typeof raw.name==='string'&&raw.name.trim()){const error=textError(raw.name,'short','资产名称');if(error)errors.push('资产名称：'+error);}
  if(typeof raw.version==='string'&&(raw.version.trim().length>120||/[\u0000-\u001f\u007f]/.test(raw.version)))errors.push('版本最长 120 个字符，不能包含控制字符');
  if(typeof raw.status==='string'&&!ASSET_INGESTION_STATUSES.includes(raw.status))errors.push('发布状态仅支持 unpublished、published、delisted、disabled');
  if(typeof raw.addressType==='string'&&!APPLICATION_ADDRESS_TYPES.some(type=>type.value===raw.addressType))errors.push('地址类型仅支持 git、image、package、object、other');
  if(typeof raw.address==='string'&&(raw.address.length>4096||/^(?:javascript|data|vbscript|file):/i.test(raw.address.replace(/[\u0000-\u0020]/g,''))||/[\r\n\u0000]/.test(raw.address)))errors.push('资产地址无效或超过 4096 个字符');
  return errors;
}
function normalized(raw) {
  return {assetId:raw.assetId.trim(),name:raw.name.trim(),version:raw.version.trim(),status:raw.status,addressType:raw.addressType,address:raw.address.trim()};
}
function directoryData(raw) {
  return {assetId:raw.assetId,name:raw.name,enterpriseVersion:raw.version,sourceStatus:statusLabels[raw.status],addressType:raw.addressType,address:raw.address};
}
function sameContent(previous,value) {
  return previous.assetId===value.assetId&&previous.name===value.name&&previous.enterpriseVersion===value.version
    &&previous.sourceStatus===statusLabels[value.status]&&previous.addressType===value.addressType&&previous.address===value.address;
}
function finishReceipt(batch,key,fingerprint,demonstration) {
  if(batch.errors.length)batch.status='failed';
  Object.assign(batch,getAssetReceiptSummary(batch));
  batch.demonstration=demonstration;
  receipts.push(copy(batch));
  if(key)requests.set(key,{fingerprint,batch:copy(batch)});
  return copy(batch);
}

/** Local contract implementation for verification; no action exposes it in the UI. */
export function receiveAssetBatch(payload) {
  ensureReceiptExamples();
  const demonstration=false;
  const batch={id:'receipt-'+uuid(),requestId:'',receivedAt:now(),total:Array.isArray(payload?.assets)?payload.assets.length:null,items:[],errors:[]};
  let fingerprint='';
  try {const serialized=JSON.stringify(payload);assertStructuredText(serialized);fingerprint=canonical(payload);}catch{batch.errors.push('批次格式无效或超过 10 MB');return finishReceipt(batch,'','',demonstration);}
  if(!object(payload))batch.errors.push('请求体必须为包含 requestId 和 assets 的对象');
  else {
    if(typeof payload.requestId!=='string'||!payload.requestId.trim()||payload.requestId.trim().length>120||/[\u0000-\u001f\u007f]/.test(payload.requestId))batch.errors.push('requestId 必须为 1—120 个字符的非空批次标识，不能包含控制字符');
    else batch.requestId=payload.requestId.trim();
    if(Object.keys(payload).some(key=>!['requestId','assets'].includes(key)))batch.errors.push('请求体仅支持 requestId 和 assets 字段');
    if(!Array.isArray(payload.assets)||!payload.assets.length||payload.assets.length>1000)batch.errors.push('assets 必须为包含 1—1000 项资产的数组');
  }
  const previousRequest=batch.requestId&&requests.get(batch.requestId);
  if(previousRequest){if(previousRequest.fingerprint!==fingerprint)throw Error('requestId 已用于其他批次内容，请使用新的批次标识');return {...copy(previousRequest.batch),replayed:true};}
  if(batch.errors.length)return finishReceipt(batch,batch.requestId,fingerprint,demonstration);
  const ids=new Map();for(const raw of payload.assets){const assetId=object(raw)&&typeof raw.assetId==='string'?raw.assetId.trim():'';if(assetId)ids.set(assetId,(ids.get(assetId)||0)+1);}
  const candidates=[];
  payload.assets.forEach((raw,index)=>{
    const item={index:index+1,assetId:object(raw)&&typeof raw.assetId==='string'?raw.assetId.trim():'',name:object(raw)&&typeof raw.name==='string'?raw.name.trim():'',version:object(raw)&&typeof raw.version==='string'?raw.version.trim():'',status:'failed',errors:itemErrors(raw)};
    if(ids.get(item.assetId)>1)item.errors.push('同一批次资产 ID 重复，该 ID 的所有条目均未接收');
    batch.items.push(item);if(!item.errors.length)candidates.push({item,value:normalized(raw)});
  });
  if(candidates.length){
    let directory;
    try{directory=new Map();for(const row of listApplicationAssets()){if(!directory.has(row.assetId))directory.set(row.assetId,[]);directory.get(row.assetId).push(row);}}
    catch{directory=null;for(const {item} of candidates)item.errors.push('资产目录读取失败，未接收本条资产');}
    if(directory){
      const writable=[];
      for(const candidate of candidates){
        const {item,value}=candidate,matches=directory.get(value.assetId)||[],previous=matches[0];
        if(matches.length>1)item.errors.push('资产 ID 对应多条历史目录记录，存在冲突，请先处理重复记录');
        else if(previous&&applicationIntakeMethod(previous)!=='api')item.errors.push('资产 ID 已由登记资产占用，API 不能覆盖手动登记资产');
        else if(previous&&sameContent(previous,value)){item.status='unchanged';item.directoryId=previous.id;}
        else writable.push({...candidate,operation:previous?'updated':'created'});
      }
      if(writable.length){
        let result;
        try{
          result=ingestApplicationAssets(writable.map(({value})=>directoryData(value)));
        }catch{
          // Only a verified no-write outcome can be reported as failure. A store
          // that wrote and then threw must not create a false final receipt.
          let after;try{after=listApplicationAssets({readOnly:true});}catch{throw confirmationError();}
          const unchanged=writable.every(({value})=>canonical(after.filter(row=>row.assetId===value.assetId))===canonical(directory.get(value.assetId)||[]));
          if(!unchanged)throw confirmationError();
          for(const {item} of writable)item.errors.push('资产目录保存失败，已确认本条资产未写入，请检查存储后用新 requestId 重试');
        }
        if(result){
          if(!Array.isArray(result.imported)||!Array.isArray(result.errors))throw confirmationError();
          const imported=new Map(result.imported.map(row=>[row.assetId,row]));
          writable.forEach(({item,operation},index)=>{
            const error=result.errors.find(row=>row.row===index+1),saved=imported.get(item.assetId);
            if(error&&saved)throw confirmationError();
            if(error?.errors?.length)item.errors.push(...error.errors);
            else if(saved?.id){item.status=operation;item.directoryId=saved.id;}
            else throw confirmationError();
          });
        }
      }
    }
  }
  return finishReceipt(batch,batch.requestId,fingerprint,demonstration);
}
export function assetIngestionExample() {
  return {requestId:'asset-batch-example-001',assets:[
    {assetId:'enterprise-agent-01',name:'企业文档智能体',version:'1.0.0',status:'published',addressType:'image',address:'registry.example.com/enterprise/document-agent:1.0.0'},
    {assetId:'enterprise-app-02',name:'客户服务应用',version:'2.0.0',status:'unpublished',addressType:'package',address:'https://assets.example.com/customer-service-2.0.0.zip'},
  ]};
}
export function getAssetIngestionContract() {
  const example=assetIngestionExample();
  const response={id:'receipt-example',requestId:example.requestId,receivedAt:'2026-12-09T02:00:00.000Z',total:example.assets.length,demonstration:true,
    items:example.assets.map((asset,index)=>({index:index+1,assetId:asset.assetId,name:asset.name,version:asset.version,status:'created',errors:[]})),errors:[]};
  return {method:'POST',path:getAssetIngestionEndpoint(),headers:{'Content-Type':'application/json'},authentication:'正式鉴权由部署配置；Demo 不模拟密钥',schema:copy(schema),example,
    fields:copy(ASSET_INGESTION_FIELDS),statuses:Object.entries(statusLabels).map(([value,label])=>({value,label})),addressTypes:copy(APPLICATION_ADDRESS_TYPES),
    responseExample:{...response,...getAssetReceiptSummary(response)}};
}
export function assetIngestionDocs() {
  const contract=getAssetIngestionContract();
  return `# 企业资产接收 API（Demo）\n\n本平台提供统一接收 API，由当前企业定时主动推送资产目录。调用方安排推送周期；平台同步完成校验与保存确认后返回最终结果，页面提供接口说明和只读接收记录。当前 Demo 没有真实服务端、网络监听或定时调度，预置批次仅演示处理结果，不会写入目录或自动继续处理。\n\n## 请求\n\n\`POST ${contract.path}\`\n\n\`Content-Type: application/json\`\n\n正式鉴权由部署配置，Demo 不模拟密钥。完整 Demo 刷新后恢复初始演示数据。\n\n## 资产字段\n\n| 字段 | 必填 | 说明 |\n| --- | --- | --- |\n${contract.fields.map(field=>`| ${field.key} | 是 | ${field.description} |`).join('\n')}\n\n## 接收与更新规则\n\n- 每批包含 requestId 与 1—1000 项 assets，总请求不超过 10 MB；资产只提交上述六个字段。\n- requestId 标识当前企业的一次批次。相同内容重复请求返回原结果并设置 replayed=true，不重复写入或新增接收记录；不同内容复用 requestId 会拒绝。\n- assetId 在当前企业目录中唯一识别资产。已有同 ID 的 API 资产更新时保留内部标识和版本历史；同 ID 的手动登记资产或多条历史目录记录会返回冲突，不自动覆盖。\n- 同一批次重复 assetId 的所有对应条目均拒绝；其他合法条目可以接收。\n- 六个字段相同返回 unchanged，不改变目录更新时间；内容变化按最后成功处理的批次更新，目录更新时间由平台生成。调用方应按同一资产的变更顺序发送，requestId 防止重复写入，但不能识别乱序旧数据；不按版本字符串大小判断新旧。\n\n## 处理结果\n\n- 批次仅有 success（成功）、partial（部分成功）、failed（失败）三种最终状态。请求示例是企业发送的资产清单；同 requestId 的响应示例是平台同步校验并保存后返回的处理结果。\n- 条目状态 created、updated、unchanged 计入 succeeded；failed 表示明确未写入。全部条目成功为成功，成功与失败并存为部分成功，全部条目明确未写入为失败。\n- 请求无法解析时 total 及相关数量为 null，表示未知，明细为空；不虚构资产数量或失败条目。requestId 无法取得时仍可通过平台生成的批次 id 定位记录。\n- 只发布已确认的最终结果。目录保存失败且确认未写入时才记为失败；内部结果缺失或写入未确认会抛出异常，不写入最终结果列表，也不能默认为成功或失败。\n\n## 调用方重试与平台可见范围\n\n- 网络异常或响应丢失时，调用方以原 requestId 和完全相同的请求重试，以取得原批次结果并避免重复写入。\n- 对明确失败的条目，企业修正字段或冲突后使用新 requestId 重新发送；部分成功时只重发需修正的失败项。\n- 发生内部异常且未取得最终结果时，调用方保留原 requestId 核对后重试，不使用新 requestId 盲目重推。正式后端需持久化幂等结果，并保证资产写入与处理结果一致；异常核对和恢复属于后端内部约束，当前 Demo 不声称实现真实恢复。平台记录页面仅提供详情，不代替企业发送、编辑或重试请求。\n- 平台只能记录已进入接收服务的请求。企业未发出、网络未送达的失败不可见；网关拒绝请求需要另行接入网关日志，不能默认纳入接收批次记录。收到请求不等于成功入库。\n- 仅维护目录元数据，不调用企业地址、不执行应用，也不修改模型、演练配置或历史任务。\n\n## 请求示例\n\n\`\`\`json\n${JSON.stringify(contract.example,null,2)}\n\`\`\`\n\n## 响应示例\n\n\`\`\`json\n${JSON.stringify(contract.responseExample,null,2)}\n\`\`\`\n`;
}
