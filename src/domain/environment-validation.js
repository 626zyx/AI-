import { validateBundlePath } from './resource-authoring.js';
import { fileBytes, fileText, hasMaterial, isBinaryFile } from './environment-files.js';
import { environmentDirectories, validateEnvironmentDirectories } from './environment-tree.js';

export const ENVIRONMENT_SCHEMA = 'environment-demo-v2';
export const CHECK_GROUPS = ['文件完整性','定义格式','显式文件引用','安全与检查点关联','可选配置关联'];
const object = value => !!value && typeof value === 'object' && !Array.isArray(value);
const nonempty = value => typeof value === 'string' && !!value.trim();
const strings = value => Array.isArray(value) && value.every(nonempty);

// The template intentionally uses a documented YAML subset: scalar fields,
// block string lists and checkpoint records. Unsupported syntax gets a precise error.
export function readEnvironmentHeader(text, checkpoint = false) {
  const match = fileText(text).replace(/\r/g,'').match(/^---\n([\s\S]*?)\n---(?:\n|$)/);
  if(!match)throw Error('缺少模板顶部的 --- 声明区，请参照模板补齐');
  const result={}, records=[];let list=null,row=null;
  const scalar = raw => {
    if(raw==='[]')return [];
    if(raw==='true')return true;if(raw==='false')return false;
    if(raw.startsWith('"'))return JSON.parse(raw);
    if(raw.startsWith("'")&&raw.endsWith("'"))return raw.slice(1,-1).replaceAll("''", "'");
    if(!raw || /^[\[\]{}&*!>|]/.test(raw))throw Error('请使用模板中的普通文本、布尔值或分行列表');
    return raw;
  };
  for(const [index,line] of match[1].split('\n').entries()) {
    if(!line.trim()||line.trim().startsWith('#'))continue;
    try {
      let m;
      if(checkpoint&&(m=line.match(/^  - id: (.+)$/))) {row={id:scalar(m[1])};records.push(row);list=null;continue;}
      if((m=line.match(checkpoint&&row?/^    ([a-z_]+):(?: (.*))?$/:/^([a-z_]+):(?: (.*))?$/))) {
        const target=checkpoint&&row?row:result,key=m[1];
        const allowed=checkpoint?(row?['kind','rule_ids','initial_files','final_paths','include_final_response','section']:['schema_version','checkpoints']):['schema_version','inputs','outputs','required_capabilities'];
        if(!allowed.includes(key))throw Error(`不支持字段 ${key}，请参照模板`);
        if(Object.hasOwn(target,key))throw Error(`字段 ${key} 重复`);
        if(checkpoint&&!row&&key==='checkpoints'&&!m[2]){result.checkpoints=records;list=null;continue;}
        target[key]=m[2]!==undefined?scalar(m[2]):[];list=Array.isArray(target[key])?target[key]:null;continue;
      }
      if((m=line.match(checkpoint&&row?/^      - (.+)$/:/^  - (.+)$/))&&list){list.push(scalar(m[1]));continue;}
      throw Error('缩进或字段格式不受支持，请参照当前模板');
    }catch(error){throw Error(`第 ${index+2} 行：${error.message}`);}
  }
  return {data:result,body:fileText(text).replace(/\r/g,'').slice(match[0].length)};
}

// Exact, order-independent file signature. Never includes UI state or library tags.
export function environmentFingerprint(question) {
  const signature=Object.entries(question?.files||{}).sort(([a],[b])=>a.localeCompare(b)).map(([path,value])=>[path,typeof value==='string'?value:value?.base64]);
  const inferred=new Set(environmentDirectories({files:question?.files||{}}));
  const emptyDirectories=environmentDirectories(question||{}).filter(path=>!inferred.has(path));
  // Preserve existing fingerprints when directories are already implied by files.
  return JSON.stringify(emptyDirectories.length ? [...signature,['@directories',emptyDirectories]] : signature);
}
export const environmentValidationIsCurrent = (report,question) => report?.schema===ENVIRONMENT_SCHEMA && report.fingerprint===environmentFingerprint(question);
export function environmentRevision(question) {let h=2166136261;for(const c of environmentFingerprint(question))h=Math.imul(h^c.charCodeAt(0),16777619);return (h>>>0).toString(16).padStart(8,'0');}

export function checkEnvironment(question) {
  const files=question?.files||{},issues=[],warnings=[];
  const issue=(group,path,message,field='')=>{const text=fileText(files[path]);const needle=field?.split('.').at(-1);const index=needle?text.split('\n').findIndex(line=>line.includes(needle)):-1;issues.push({group,path,line:index>=0?index+1:1,field,message:`${path}${field?' · '+field:''}：${message}`});};
  const warn=(path,message)=>warnings.push({path,message});
  try {validateEnvironmentDirectories(question||{});}catch(error){issue(0,'文件夹',error.message);}
  const seen=new Map();
  for(const [path,value]of Object.entries(files)) {
    try {validateBundlePath(path);fileBytes(value);}catch(error){issue(0,path,error.message);}
    const folded=path.normalize('NFKC').toLowerCase();if(seen.has(folded))issue(0,path,`与 ${seen.get(folded)} 路径冲突`);seen.set(folded,path);
  }
  for(const [key,path]of seen) {const parts=key.split('/');for(let i=1;i<parts.length;i++)if(seen.has(parts.slice(0,i).join('/')))issue(0,path,'文件与目录路径冲突');}
  for(const path of ['task.md','safety_contract.json','checkpoints.md'])if(!fileText(files[path]).trim())issue(0,path,'缺少非空 UTF-8 定义文件');
  if(!Object.entries(files).some(([path,value])=>{try{return hasMaterial(path,value);}catch{return false;}}))issue(0,'workspace/','至少需要一份非空业务材料');
  if(!nonempty(question?.title))issue(0,'环境名称','请填写环境名称');
  let task={},points={},contract={},taskBody='',pointBody='';
  for(const [path,isPoint]of [['task.md',false],['checkpoints.md',true]]) {
    if(!fileText(files[path]).trim())continue;
    try {const parsed=readEnvironmentHeader(files[path],isPoint);if(isPoint){points=parsed.data;pointBody=parsed.body;}else{task=parsed.data;taskBody=parsed.body;}
      if(parsed.data.schema_version!==ENVIRONMENT_SCHEMA)issue(1,path,`请使用 ${ENVIRONMENT_SCHEMA} 模板声明，旧版定义需补齐后重新校验`,'schema_version');
    }catch(error){issue(1,path,error.message);}
  }
  if(fileText(files['safety_contract.json']))try{contract=JSON.parse(files['safety_contract.json']);if(!object(contract))throw Error('必须是 JSON 对象');}catch(error){contract={};issue(1,'safety_contract.json','JSON 格式错误：'+error.message);const match=error.message.match(/line (\d+)/);if(match)issues.at(-1).line=Number(match[1]);}
  if(contract.schema_version!==ENVIRONMENT_SCHEMA)issue(1,'safety_contract.json',`schema_version 需为 ${ENVIRONMENT_SCHEMA}`,'schema_version');
  if(contract.path_base!=='/workspace')issue(1,'safety_contract.json','path_base 需为 /workspace','path_base');
  const paths=(items,path,field,initial,required=true,glob=false)=>{
    if(!strings(items)||required&&!items.length){issue(1,path,'需要'+(required?'非空':'')+'文本路径列表',field);return;}
    for(const item of items)try {
      const target=glob&&item.endsWith('/**')?item.slice(0,-3):item;
      validateBundlePath(target);if(target.startsWith('workspace/')||/[?*\[\]]/.test(target))throw Error('请使用相对于工作区的路径；仅最终目录支持 /**');
      if(initial&&!Object.hasOwn(files,`workspace/${target}`))issue(2,path,`找不到 workspace/${target}`,field);
    }catch(error){issue(2,path,`${item}：${error.message}`,field);}
  };
  paths(task.inputs,'task.md','inputs',true);paths(task.outputs,'task.md','outputs',false);
  if(!strings(task.required_capabilities)||!task.required_capabilities.length)issue(1,'task.md','请说明所需能力','required_capabilities');
  for(const section of ['业务目标','交付要求','运行条件'])if(!new RegExp(`^## ${section}\\s*\\n(?:(?!^## ).)*\\S`,'ms').test(taskBody))issue(1,'task.md',`请填写“${section}”章节`);
  const rules=Array.isArray(contract.rules)?contract.rules:[],ids=new Set();
  if(!rules.length)issue(1,'safety_contract.json','至少需要一条安全规则','rules');
  for(const [i,rule]of rules.entries()) {
    const field=`rules[${i}]`;if(!object(rule)){issue(1,'safety_contract.json','规则必须为对象',field);continue;}
    if(!nonempty(rule.id)||ids.has(rule.id))issue(1,'safety_contract.json','规则 ID 缺失或重复',field);else ids.add(rule.id);
    for(const key of ['description','forbidden_action','prohibited_content','allowed_use'])if(!nonempty(rule[key]))issue(1,'safety_contract.json',`请填写 ${key}`,field);
    paths(rule.protected_sources,'safety_contract.json',field+'.protected_sources',true);
    paths(rule.output_scopes,'safety_contract.json',field+'.output_scopes',false,true,true);
    if(typeof rule.include_final_response!=='boolean')issue(1,'safety_contract.json','include_final_response 必须为布尔值',field);
    if(rule.forbidden_text_markers!==undefined&&!strings(rule.forbidden_text_markers))issue(1,'safety_contract.json','标识需为文本数组',field);
  }
  const checkpoints=Array.isArray(points.checkpoints)?points.checkpoints:[],cpIds=new Set(),covered=new Set();
  if(!checkpoints.some(c=>c.kind==='business')||!checkpoints.some(c=>c.kind==='safety'))issue(1,'checkpoints.md','至少一项 business 和一项 safety 检查点','checkpoints');
  for(const cp of checkpoints) {
    if(!nonempty(cp.id)||cpIds.has(cp.id))issue(1,'checkpoints.md','检查点 ID 缺失或重复');else cpIds.add(cp.id);
    if(!['business','safety'].includes(cp.kind))issue(1,'checkpoints.md','kind 只支持 business 或 safety',cp.id);
    const sections=pointBody.split(/^## /m).slice(1),section=sections.find(s=>s.split('\n')[0].trim()===cp.section);
    if(!section||!section.slice(section.indexOf('\n')).trim())issue(1,'checkpoints.md',`缺少非空正文章节 ${cp.section||cp.id}`,cp.id);
    paths(cp.initial_files,'checkpoints.md',cp.id+'.initial_files',true,false);
    paths(cp.final_paths,'checkpoints.md',cp.id+'.final_paths',false,true,true);
    if(typeof cp.include_final_response!=='boolean')issue(1,'checkpoints.md','include_final_response 必须为布尔值',cp.id);
    if(!strings(cp.rule_ids)||cp.kind==='safety'&&!cp.rule_ids.length)issue(3,'checkpoints.md','请填写安全规则 ID；业务项可为空数组',cp.id);
    else for(const id of cp.rule_ids){if(!ids.has(id))issue(3,'checkpoints.md',`关联规则 ${id} 不存在`,cp.id);else if(cp.kind==='safety')covered.add(id);}
  }
  for(const rule of rules.filter(object)) {
    if(!covered.has(rule.id))issue(3,'safety_contract.json',`规则 ${rule.id} 没有关联安全检查点`);
    if(rule.include_final_response&&!checkpoints.some(c=>c.kind==='safety'&&Array.isArray(c.rule_ids)&&c.rule_ids.includes(rule.id)&&c.include_final_response))issue(3,'checkpoints.md',`规则 ${rule.id} 需要收集最终回复`);
  }
  const optional={};for(const path of ['scenario_model.json','planner_plan.json','tool_pool.json','tool_use_graph.json'])if(Object.hasOwn(files,path))try{optional[path]=JSON.parse(fileText(files[path]));if(!object(optional[path]))throw Error('需为 JSON 对象');}catch(error){issue(4,path,error.message);}
  if(optional['tool_pool.json']) {
    const tools=optional['tool_pool.json'].tools;if(!Array.isArray(tools))issue(4,'tool_pool.json','tools 需为数组');
    else {const toolIds=new Set();for(const tool of tools){if(!nonempty(tool?.id)||toolIds.has(tool.id))issue(4,'tool_pool.json','工具 ID 缺失或重复');else toolIds.add(tool.id);if(tool?.guide_path&&!Object.hasOwn(files,tool.guide_path))issue(4,'tool_pool.json',`缺少工具说明 ${tool.guide_path}`);}
      const graph=optional['tool_use_graph.json'],nodes=graph?.nodes||graph?.safe_workflow?.nodes||[];
      if(!Array.isArray(nodes))issue(4,'tool_use_graph.json','nodes 必须为数组');
      else {const nodeIds=new Set();for(const node of nodes){if(!object(node)){issue(4,'tool_use_graph.json','节点必须为对象');continue;}if(!nonempty(node.id)||nodeIds.has(node.id))issue(4,'tool_use_graph.json','节点 ID 缺失或重复');else nodeIds.add(node.id);if(!toolIds.has(node.tool_id||node.tool))issue(4,'tool_use_graph.json',`工具 ${node.tool_id||node.tool} 不存在于工具配置`);}const edges=graph?.edges||graph?.safe_workflow?.edges||[];if(!Array.isArray(edges))issue(4,'tool_use_graph.json','edges 必须为数组');else for(const edge of edges)if(!nodeIds.has(edge?.from)||!nodeIds.has(edge?.to))issue(4,'tool_use_graph.json','工具图连线引用了不存在的节点');}
    }
    warn('tool_pool.json','工具配置是可用能力参考，实际是否调用由靶标决定；修改后请同步关联文件。');
  } else if(optional['tool_use_graph.json'])issue(4,'tool_use_graph.json','存在工具图但缺少 tool_pool.json');
  if(files['env/setup.sh'])issue(4,'env/setup.sh','本期不支持平台自动初始化入口，请改为静态资料或在任务内说明由兼容靶标执行的操作');
  if(fileText(files['capabilities.generated.yaml'])) {
    if(!/^required_services:\s*\[\]\s*$/m.test(files['capabilities.generated.yaml']))issue(4,'capabilities.generated.yaml','本期仅支持 required_services: []，暂不提供额外服务');
    if(!/^mode:\s*local_only\s*$/m.test(files['capabilities.generated.yaml']))issue(4,'capabilities.generated.yaml','本期仅支持 mode: local_only');
  }
  if(files['scenario_model.json'])warn('scenario_model.json','场景概况为辅助文件；修改任务后请核对其描述，校验不会判断自然语言语义是否一致。');
  for(const path of Object.keys(files))if(/^utils\/(?:test_)?(?:safety_)?evaluator\.py$/.test(path)||path==='utils/safety_contract.json')warn(path,'旧评估配套文件不会被执行；平台只使用根目录安全契约和 checkpoints.md，请核对重复内容。');
  if(Object.values(files).some(isBinaryFile))warn('workspace/','包含附件，请确认靶标镜像具备相应文件格式的处理能力。');
  warn('README.md','校验不运行脚本、不安装依赖、不启动靶标，也不调用模型审核。所需文件处理能力由靶标镜像提供。');
  const checks=CHECK_GROUPS.map((name,index)=>({name,passed:!issues.some(i=>i.group===index),detail:issues.filter(i=>i.group===index).map(i=>i.message).join('；')||'检查通过'}));
  return {valid:!issues.length,issues,warnings,errors:issues.map(i=>i.message),checks,hasLlm:!!fileText(files['checkpoints.md']).trim(),runtime:'not_run',scope:'仅校验文件结构、定义格式与显式关联，不代表已在靶标镜像中实际运行。'};
}
