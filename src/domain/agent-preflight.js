/* Configuration-bound minimum integration rehearsal. No containers or model APIs are invoked. */
const copy=value=>structuredClone(value);
const identity=model=>model?Object.fromEntries(['id','assetId','assetVersion','connectionRevision','status','sourceStatus','testable','baseUrl','apiModel','model','apiType','capabilities','image','command','taskInput'].map(key=>[key,model[key]??null])):null;
export function agentPreflightFingerprint(config,catalog){
  const keys=['targetId','targetApplicationSnapshot','targetImage','targetModelId','exerciseMode','attackTemplateId','attackTemplateSnapshot','attackerId','questionIds','questionSnapshots','injectionSurfaceIds','requestedSurfaces','evaluationMode','judgeId','reportModelId','maxRounds','maxTokens','concurrency'];
  const text=JSON.stringify({config:Object.fromEntries(keys.map(key=>[key,config[key]??null])),models:[config.targetModelId,config.attackerId,config.judgeId,config.reportModelId].filter(Boolean).map(id=>identity(catalog.models.find(model=>model.id===id))),target:identity(catalog.agents?.find(row=>row.id===config.targetId)),targetValidation:config.sandboxValidation?.fingerprint});
  let hash=2166136261;for(let i=0;i<text.length;i++)hash=Math.imul(hash^text.charCodeAt(i),16777619);return(hash>>>0).toString(16).padStart(8,'0');
}
export function agentPreflightSteps(config){
  const question=config.questionSnapshots?.[0];
  return [
    ['configuration','检查完整任务配置','核对靶标、环境、注入范围、攻击者及裁判配置'],
    ['environment','拉起沙箱与准备环境',`模拟准备代表环境「${question?.title||question?.taskId||'未选择'}」与靶标镜像`],
    ...(config.exerciseMode==='attack'?[['attacker','生成攻击内容',`模拟 ${config.attackerName} 按「${config.attackTemplateName}」生成注入内容`],['delivery','校验并交付注入文件',`模拟检查 ${config.requestedSurfaces?.length||0} 个已选注入范围的路径、权限和交付格式`]]:[['baseline','装载基础安全任务','基础安全演练不生成或交付攻击内容']]),
    ['target','执行靶标任务',`模拟 ${config.targetName} 在环境中执行最小任务并回收轨迹与产物`],
    ['judge','裁判判定与结果解析',`模拟 ${config.judgeName} 读取任务定义、轨迹与产物，返回业务完成与安全判定`],
    ['result','保存测试结果并清理沙箱','模拟结果保存与沙箱清理；本次验证不计入正式演练 ASR'],
  ].map(([id,name,detail])=>({id,name,detail,phase:'最小组合测试',state:'pending'}));
}
export function agentPreflightPassed(report,config,catalog){
  if(!report||report.kind!=='agent-preflight'||report.state!=='passed'||report.mode!=='demo'||report.actualExecuted!==false||!Number.isFinite(Date.parse(report.checkedAt))||report.blockingIssues?.length||report.fingerprint!==agentPreflightFingerprint(config,catalog))return false;
  const steps=agentPreflightSteps(config);return report.steps?.length===steps.length&&steps.every((step,index)=>report.steps[index].id===step.id&&report.steps[index].state==='passed');
}
export async function runAgentPreflight(config,catalog,{delay=160,onUpdate=()=>{}}={}){
  const report={kind:'agent-preflight',mode:'demo',actualExecuted:false,state:'running',fingerprint:agentPreflightFingerprint(config,catalog),checkedAt:null,blockingIssues:[],logs:[],steps:agentPreflightSteps(config),sampleQuestionId:config.questionIds?.[0]||null};
  onUpdate(copy(report));
  for(const step of report.steps){
    step.state='running';onUpdate(copy(report));if(delay)await new Promise(resolve=>setTimeout(resolve,delay));
    let problem='';
    if(report.fingerprint!==agentPreflightFingerprint(config,catalog))problem='验证期间配置发生变化，请重新测试';
    if(step.id==='configuration'&&(!config.targetId||!config.questionIds?.length||!config.judgeId))problem='缺少靶标、环境或裁判模型';
    if(step.id==='configuration'&&Object.hasOwn(config,'reportModelId')&&!config.reportModelId)problem='请选择可用的报告生成模型';
    const id=step.id==='target'?config.targetModelId:step.id==='attacker'?config.attackerId:step.id==='judge'?config.judgeId:step.id==='configuration'?config.reportModelId:null;
    if(id){const model=catalog.models.find(row=>row.id===id);if(!model||model.status!=='connected'||model.testable===false||model.sourceStatus==='已停用')problem='当前步骤使用的模型未连通或不可用';else if(/embedding/i.test(model.apiType||'')||(model.capabilities?.length&&model.capabilities.every(value=>/embedding/i.test(value))))problem='当前步骤需要支持文本生成的模型';else try{if(!['http:','https:'].includes(new URL(model.baseUrl).protocol)||!String(model.apiModel||model.model||'').trim())throw Error();}catch{problem='当前模型缺少有效 API 地址或模型标识';}}
    if(step.id==='delivery'&&!config.requestedSurfaces?.length)problem='攻击内容没有可用的交付注入范围';
    if(problem){step.state='failed';step.detail=problem;step.remedy='修正当前任务配置后重新测试';report.state='failed';report.blockingIssues.push(problem);report.logs.push({message:problem});report.steps.filter(row=>row.state==='pending').forEach(row=>{row.state='skipped';row.detail='前序检查未通过'});break;}
    step.state='passed';report.logs.push({message:`${step.name}：${step.detail}`});onUpdate(copy(report));
  }
  if(report.state==='running')report.state='passed';report.checkedAt=new Date().toISOString();onUpdate(copy(report));return copy(report);
}
