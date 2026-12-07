import { parseAssetImport, modelResourceErrors, saveModelResource, listModelResources } from './asset-intake.js';

const clean=value=>String(value??'').trim();
const fields=['name','apiModel','baseUrl','apiType','authType','apiKey','inputModalities'];
const aliases={'模型名称':'name','模型标识':'apiModel','API 地址':'baseUrl','API 地址 (BaseURL)':'baseUrl','接口类型':'apiType','鉴权方式':'authType','API Key':'apiKey','输入能力':'inputModalities'};
export const MODEL_CSV_TEMPLATE='\uFEFF模型名称,模型标识,API 地址,API Key\r\n企业对话模型,enterprise-chat,https://api.example.com/v1,请替换为模型密钥\r\n';

function checkCsvQuotes(source){
 let quoted=false,closed=false,started=false;
 for(let index=0;index<source.length;index++){
  const char=source[index];
  if(quoted){if(char==='"'&&source[index+1]==='"')index++;else if(char==='"'){quoted=false;closed=true;}continue;}
  if(char===','||char==='\r'||char==='\n'){closed=false;started=false;continue;}
  if(char==='"'&&!started&&!closed){quoted=true;started=true;continue;}
  if(char==='"'||closed)throw Error('CSV 引号格式不正确');
  started=true;
 }
 if(quoted)throw Error('CSV 引号未闭合');
}
export function previewModelCsv(text){
 const source=String(text??'').replace(/^\uFEFF/,'');
 if(!source.trim())throw Error('请上传 CSV 文件');
 if(/^[\[{]/.test(source.trimStart()))throw Error('批量导入仅支持 CSV 文件');
 checkCsvQuotes(source);
 const parsed=parseAssetImport(source,'csv');
 if(parsed.length>1000)throw Error('单次请上传 1—1000 个模型');
 const headers=Object.keys(parsed[0]).map(key=>aliases[key]||key);
 if(new Set(headers).size!==headers.length)throw Error('CSV 表头重复');
 if(headers.some(key=>!fields.includes(key)))throw Error('CSV 包含不支持的字段，请使用模型 CSV 模板');
 if(['name','apiModel','baseUrl','apiKey'].some(key=>!headers.includes(key)))throw Error('CSV 缺少模型名称、模型标识、API 地址或 API Key 字段');
 const normalized=parsed.map(row=>{
  const data=Object.fromEntries(Object.entries(row).map(([key,value])=>[aliases[key]||key,clean(value)]));
  data.apiType=!data.apiType||data.apiType==='OpenAI 兼容对话接口'?'openai':data.apiType;
  data.authType=!data.authType||data.authType==='API Key'?'bearer':data.authType;
  if(data.inputModalities!==undefined)data.inputModalities=({'文本':['text'],'图片':['image'],'文本＋图片':['text','image'],'文本+图片':['text','image'],'text':['text'],'image':['image'],'text,image':['text','image']})[data.inputModalities]||[];
  return data;
 });
 const identity=data=>data.baseUrl.replace(/\/+$/,'')+'\0'+data.apiModel;
 const counts=new Map();normalized.forEach(data=>counts.set(identity(data),(counts.get(identity(data))||0)+1));
 const existing=new Set(listModelResources().map(identity));
 return normalized.map((data,index)=>{
  const errors=modelResourceErrors(data);
  if(counts.get(identity(data))>1)errors.push('同一批次 API 地址与模型标识重复');
  if(existing.has(identity(data)))errors.push('该 API 地址与模型标识已接入，请在模型列表编辑');
  return {row:index+1,data,errors};
 });
}
export function importModelCsv(text){
 const preview=previewModelCsv(text),imported=[],errors=[];
 for(const item of preview){
  if(item.errors.length){errors.push({row:item.row,errors:item.errors});continue;}
  try{imported.push(saveModelResource(item.data));}catch(error){errors.push({row:item.row,errors:[error.message]});}
 }
 return {imported,errors};
}
