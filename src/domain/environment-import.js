import { shortText, longText, textError, generatedName, copyName, characterCount, searchText } from './input-rules.js';
/* ZIP preview is side-effect free. Confirmation rechecks the source files and
 * current library before creating independent, unpublished environments. */
import { fileBytes, fileText, hasMaterial } from './environment-files.js';
import * as E from './agent-environments.js';
import { validateBundlePath, BUNDLE_DIRECTORIES } from './resource-authoring.js';
import { environmentDirectories, validateEnvironmentDirectories } from './environment-tree.js';

export { ENVIRONMENT_LIMITS as ENVIRONMENT_IMPORT_LIMITS } from './file-limits.js';
import { ENVIRONMENT_LIMITS as ENVIRONMENT_IMPORT_LIMITS } from './file-limits.js';
const REQUIRED = ['task.md', 'checkpoints.md', 'safety_contract.json'];
const MARKERS = new Set([...REQUIRED, 'environment.json', 'metadata.json']);
const CONFIG = new Set(['safety_contract.json','environment.json','metadata.json']);
const clean = value => typeof value === 'string' ? value.trim() : '';
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const fold = value => clean(value).normalize('NFKC').toLowerCase().replaceAll('ß', 'ss').replaceAll('ς', 'σ');
const dirname = path => path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '';
const basename = path => path.split('/').at(-1);
const within = (path, root) => !root || path.startsWith(root + '/');
const relative = (path, root) => root ? path.slice(root.length + 1) : path;
const unique = items => [...new Set(items)];
const append = (root, path) => root ? `${root}/${path}` : path;
function inspectEnvironment(root, sourceFiles, names, fileIssues, sourceDirectories, archiveName) {
  const key = root || '.', entries = Object.entries(sourceFiles), errors = [], warnings = [];
  const files = Object.fromEntries(entries.map(([path, text]) => [relative(path, root), text]));
  for (const [path] of entries) errors.push(...(fileIssues.get(path) || []));
  for (const path of REQUIRED) if (!clean(files[path])) errors.push(`缺少非空 UTF-8 文件：${append(root,path)}`);
  if(!Object.entries(files).some(([path,value])=>{try{return hasMaterial(path,value);}catch{return false;}}))errors.push(`${append(root,'workspace/')}：至少需要一份非空业务材料`);
  const parsed={};
  for(const path of CONFIG) if(Object.hasOwn(files,path))try {
    parsed[path]=JSON.parse(fileText(files[path]));if(!object(parsed[path]))throw Error('必须为 JSON 对象');
  }catch(error){errors.push(`${append(root,path)}：JSON 格式错误，${error.message}`);}
  if(files['utils/evaluator.py']||files['utils/safety_contract.json'])warnings.push('检测到旧评估配套文件，导入时保留；不会作为评估器执行，请在编辑器核对。');
  const environmentMetadata = object(parsed['environment.json']) ? parsed['environment.json'] : {};
  const primaryMetadata = object(parsed['metadata.json']) ? parsed['metadata.json'] : {};
  const metadata = {...environmentMetadata, ...primaryMetadata};
  let directories=[];
  try {
    if(metadata.directories!==undefined&&!Array.isArray(metadata.directories))throw Error('文件夹列表格式无效');
    const declared=[...(metadata.directories||[]),...sourceDirectories.filter(path=>within(path,root)&&path!==root).map(path=>relative(path,root))];
    validateEnvironmentDirectories({files,directories:declared});
    directories=environmentDirectories({directories:declared});
  } catch(error){errors.push(error.message);}
  const title = Object.hasOwn(names, key) ? clean(names[key]) : clean(root ? basename(root) : basename(archiveName).replace(/\.zip$/i, ''));
  if (!title) errors.push('请填写环境名称');
  const nameError=textError(title,'short','环境名称',{required:false});if(nameError)errors.push(nameError);
  const data = {title, goal:clean(metadata.goal), business:clean(metadata.business) || E.AGENT_BUSINESS_DEFAULT,
    riskLabels:Array.isArray(metadata.riskLabels) ? [...metadata.riskLabels] : Array.isArray(metadata.labels) ? [...metadata.labels] : [],
    files, directories, contentMode:'imported', importTaskId:clean(metadata.taskId)};
  // Explicit renaming also updates exported metadata, so a later round trip
  // cannot revive the original name. Caller supplied ids and status are ignored.
  if (Object.hasOwn(names, key)) for (const path of ['environment.json','metadata.json']) if (object(parsed[path])) {
    const value = {...parsed[path],title}; if (Object.hasOwn(value, 'name')) value.name = title;
    files[path] = JSON.stringify(value, null, 2);
  }
  return {key, root, title, fileCount:entries.length, files, errors:unique(errors), warnings, data};
}

export function previewEnvironmentFiles(input, {names = {}, directories = input?.[BUNDLE_DIRECTORIES] || [], archiveName = ''} = {}) {
  const errors = [], warnings = [], fileIssues = new Map(), pathsSeen = new Map(), encoder = new TextEncoder();
  const sourceFiles = object(input) ? Object.fromEntries(Object.entries(input)) : {};
  const sourceDirectories=Array.isArray(directories)?[...directories]:[];
  Object.defineProperty(sourceFiles,BUNDLE_DIRECTORIES,{value:sourceDirectories});
  try {validateEnvironmentDirectories({files:sourceFiles,directories});}catch(error){errors.push(error.message);}
  names = object(names) ? {...names} : {};
  archiveName = clean(archiveName);
  const entries = Object.entries(sourceFiles), fileCount = entries.length;
  let totalBytes = 0;
  if (!object(input)) errors.push('文件内容必须是路径到文本或附件的映射');
  if (!fileCount) errors.push('ZIP 中没有环境文件');
  if (fileCount > ENVIRONMENT_IMPORT_LIMITS.maxFiles) errors.push(`文件数量不得超过 ${ENVIRONMENT_IMPORT_LIMITS.maxFiles} 个`);
  for (const [path,text] of entries) {
    const issues = [];
    try { validateBundlePath(path); } catch (error) { errors.push(`${path}：${error.message}`); }
    const pathKey = fold(path);
    if (pathsSeen.has(pathKey)) errors.push(`重复或等价文件路径：${pathsSeen.get(pathKey)} 与 ${path}`);
    pathsSeen.set(pathKey, path);
    try {const bytes=fileBytes(text).length;totalBytes+=bytes;if(bytes>ENVIRONMENT_IMPORT_LIMITS.maxFileBytes){issues.push(`${path}：单个文件不得超过 20 MB`);errors.push(`${path}：单个文件不得超过 20 MB`)};}catch(error){issues.push(`${path}：${error.message}`);}
    fileIssues.set(path, issues);
  }
  // An archive cannot use the same path as both a file and a directory, even
  // when Unicode normalization or casing makes the two spellings equivalent.
  for (const [path] of entries) {
    const parts = path.split('/');
    for (let length = 1; length < parts.length; length++) {
      const parent = pathsSeen.get(fold(parts.slice(0,length).join('/')));
      if (parent !== undefined) {
        const issue = `文件与目录路径冲突：${parent} 与 ${path}`;
        errors.push(issue);
      }
    }
  }
  if (totalBytes > ENVIRONMENT_IMPORT_LIMITS.maxBytes) errors.push('解压后的文件总量不得超过 50 MB');
  const candidates = unique(entries.filter(([path]) => MARKERS.has(basename(path))).map(([path]) => dirname(path)));
  // Workspace material may itself contain task.md or metadata.json; it is not
  // a nested environment when an enclosing root already identifies its workspace.
  const roots = candidates.filter(root => REQUIRED.filter(path => Object.hasOwn(sourceFiles, append(root,path))).length > 1
    || !candidates.some(parent => parent !== root && (root === append(parent,'workspace') || root.startsWith(append(parent,'workspace') + '/')))).sort();
  if (!roots.length) errors.push('未识别到环境根目录：每个环境需在同一目录包含 task.md、checkpoints.md、safety_contract.json 和 workspace/');
  if (roots.length > ENVIRONMENT_IMPORT_LIMITS.maxEnvironments) errors.push('每次最多导入 250 个环境');
  for (const root of roots) if (roots.some(parent => parent !== root && within(root, parent))) errors.push(`环境目录不能嵌套或混合：${root || '/'}`);
  if (roots.length > 1 && new Set(roots.map(dirname)).size > 1) errors.push('多环境必须位于同一父目录下的并列子目录');
  const assigned = new Map(roots.map(root => [root, {}]));
  const packageManifests = [];
  for (const [path,text] of entries) {
    const owners = roots.filter(root => within(path, root)).sort((a,b) => b.length - a.length);
    if (owners.length) Object.defineProperty(assigned.get(owners[0]), path, {value:text,enumerable:true});
    else if (basename(path) === 'manifest.json') packageManifests.push([path,text]);
    else { errors.push(`目录结构问题，文件无法归属任何环境：${path}`); errors.push(...fileIssues.get(path)); }
  }
  for (const [path,text] of packageManifests) {
    errors.push(...fileIssues.get(path));
    let manifest; try { manifest = JSON.parse(text); } catch { errors.push(`${path}：JSON 格式错误`); continue; }
    if (!object(manifest) || manifest.kind !== 'agent-environment-batch' || manifest.schemaVersion !== 1 || !Array.isArray(manifest.questions) || !manifest.questions.length) {
      errors.push(`${path}：不是有效的环境批次导出清单`); continue;
    }
    const declared = [];
    for (const row of manifest.questions) {
      if (!object(row) || !clean(row.directory)) { errors.push(`${path}：每条环境记录必须包含 directory`); continue; }
      try { validateBundlePath(row.directory); } catch { errors.push(`${path}：清单包含非法环境目录`); continue; }
      declared.push(append(dirname(path), row.directory));
    }
    if (declared.length !== new Set(declared).size || declared.length !== roots.length || declared.some(root => !roots.includes(root))) errors.push(`${path}：清单目录与实际环境目录不一致`);
  }
  const environments = roots.map(root => inspectEnvironment(root, assigned.get(root), names, fileIssues, sourceDirectories, archiveName));
  const existing = new Set(E.getAgentQuestions({status:'all'}).map(row => fold(row.title))), sameBatch = new Map();
  for (const row of environments) {
    const name = fold(row.title);
    if (name && existing.has(name)) row.errors.push('环境名称与已有环境重复，请修改名称');
    if (name) { const rows = sameBatch.get(name) || []; rows.push(row); sameBatch.set(name,rows); }
  }
  for (const rows of sameBatch.values()) if (rows.length > 1) for (const row of rows) row.errors.push('同一批次的环境名称重复，请分别修改名称');
  const validCount=environments.filter(row=>!row.errors.length).length,invalidCount=environments.length-validCount;
  return {validCount,invalidCount,canImport:!errors.length&&validCount>0,environments, errors:unique(errors), warnings, valid:!!environments.length && !errors.length && environments.every(row => !row.errors.length), fileCount, totalBytes, sourceFiles, sourceDirectories, names, archiveName};
}

export function confirmEnvironmentImport(preview) {
  const checked = previewEnvironmentFiles(preview?.sourceFiles, {names:preview?.names,directories:preview?.sourceDirectories||[],archiveName:preview?.archiveName});
  const previousKeys=(preview?.environments||[]).filter(row=>!row.errors.length).map(row=>row.key).sort();
  const currentKeys=checked.environments.filter(row=>!row.errors.length).map(row=>row.key).sort();
  if(JSON.stringify(previousKeys)!==JSON.stringify(currentKeys))throw Error('导入条件已变化，请核对更新后的符合数量后再次确认');
  if (!checked.canImport) throw Error(unique([...checked.errors, ...checked.environments.flatMap(row => row.errors.map(message => `${row.title || row.root || '/'}：${message}`))]).join('；'));
  const before = new Set(E.getAgentQuestions({status:'all'}).map(row => row.id));
  try { return checked.environments.filter(row=>!row.errors.length).map(row => E.saveAgentQuestion(row.data)); }
  catch (error) {
    const created = E.getAgentQuestions({status:'all'}).filter(row => !before.has(row.id)).map(row => row.id);
    if (created.length) E.deleteAgentQuestions(created);
    throw error;
  }
}
