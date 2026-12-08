import { assertEnvironmentCapacity } from './environment-capacity.js';
import { validateBundlePath } from './resource-authoring.js';

const own = (object, key) => Object.hasOwn(object, key);
const fold = value => value.normalize('NFKC').toLowerCase().replaceAll('ß', 'ss').replaceAll('ς', 'σ');
const parentOf = path => path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '';
const within = (path, root) => path === root || path.startsWith(root + '/');
const copyFiles = files => Object.fromEntries(Object.entries(files || {}));

/** All directory paths, including explicit empty directories and inferred parents. */
export function environmentDirectories({ files = {}, directories = [] } = {}) {
  const result = new Set();
  const add = path => { while (path) { result.add(path); path = parentOf(path); } };
  for (const path of Array.isArray(directories) ? directories : []) if (typeof path === 'string') add(path);
  for (const path of Object.keys(files)) add(parentOf(path));
  return [...result].sort((a, b) => a.localeCompare(b));
}

/** Validate only declared directories; old incomplete file drafts remain saveable. */
export function validateEnvironmentDirectories({ files = {}, directories = [] } = {}) {
  if (!Array.isArray(directories) || directories.some(path => typeof path !== 'string')) throw Error('文件夹列表格式无效');
  const fileKeys = new Map(Object.keys(files).map(path => [fold(path), path])), directoryKeys = new Map();
  const inferredKeys = new Map(environmentDirectories({files}).map(path=>[fold(path),path]));
  for (const path of directories) {
    validateBundlePath(path);
    const normalized = fold(path); validateBundlePath(normalized);
    if (directoryKeys.has(normalized) && directoryKeys.get(normalized) !== path) throw Error(`文件夹名称冲突：${path}`);
    directoryKeys.set(normalized, path);
    let parent = path;
    while (parent) {
      if (fileKeys.has(fold(parent))) throw Error(`文件与文件夹路径冲突：${parent}`);
      if (inferredKeys.has(fold(parent)) && inferredKeys.get(fold(parent)) !== parent) throw Error(`文件夹名称冲突：${parent}`);
      parent = parentOf(parent);
    }
  }
  return true;
}

/** Full structural guard for uploads and new tree mutations. Exact file replacement is allowed by merging first. */
export function assertEnvironmentTree(env = {}) {
  assertEnvironmentCapacity(env.files);
  validateEnvironmentDirectories(env);
  const seen = new Map();
  for (const path of Object.keys(env.files || {})) {
    validateBundlePath(path); validateBundlePath(fold(path));
    const key = fold(path);
    if (seen.has(key)) throw Error(`文件名称冲突：${seen.get(key)} 与 ${path}`);
    seen.set(key,path);
  }
  const directories = environmentDirectories(env), directoryKeys = new Map();
  for (const path of directories) {
    validateBundlePath(path); validateBundlePath(fold(path));
    const key = fold(path);
    if (seen.has(key)) throw Error(`文件与文件夹路径冲突：${path}`);
    if (directoryKeys.has(key) && directoryKeys.get(key) !== path) throw Error(`文件夹名称冲突：${directoryKeys.get(key)} 与 ${path}`);
    directoryKeys.set(key,path);
  }
  return directories;
}

function basename(name) {
  if (typeof name !== 'string' || !name.trim()) throw Error('请填写名称');
  name = name.trim();
  if (/[\\/]/.test(name) || /[\\/]/.test(name.normalize('NFKC'))) throw Error('请只填写名称，不要输入目录路径');
  validateBundlePath(name); validateBundlePath(fold(name));
  return name;
}
function assertKind(kind) { if (!['file', 'folder'].includes(kind)) throw Error('文件类型无效'); }
function assertParent(env, parent) {
  if (typeof parent !== 'string') throw Error('目标文件夹无效');
  if (parent) { validateBundlePath(parent); if (!environmentDirectories(env).includes(parent)) throw Error('目标文件夹不存在'); }
}
function assertSource(env, path, kind) {
  assertKind(kind); validateBundlePath(path);
  if (kind === 'file' ? !own(env.files || {}, path) : !environmentDirectories(env).includes(path)) throw Error(kind === 'folder' ? '文件夹不存在' : '文件不存在');
}
function assertAvailable(env, path) {
  validateBundlePath(path); validateBundlePath(fold(path));
  const wanted = fold(path), filePaths = Object.keys(env.files || {}), dirs = environmentDirectories(env);
  if ([...filePaths, ...dirs].some(existing => fold(existing) === wanted)) throw Error('同一目录下已存在同名文件或文件夹');
  let parent = parentOf(path);
  while (parent) {
    if (filePaths.some(existing => fold(existing) === fold(parent))) throw Error('目标路径中的父级是文件');
    parent = parentOf(parent);
  }
}

export function createTreeEntry(env, parent, name, kind) {
  assertKind(kind); assertParent(env, parent);
  const path = [parent, basename(name)].filter(Boolean).join('/'); assertAvailable(env, path);
  const files = copyFiles(env.files), directories = environmentDirectories(env);
  if (kind === 'file') Object.defineProperty(files, path, { value: '', enumerable: true, configurable: true, writable: true });
  else directories.push(path);
  return { files, directories: environmentDirectories({ files, directories }), path };
}

function relocate(env, path, destination, kind) {
  const oldDirectories = environmentDirectories(env);
  if (path === destination) return { files: copyFiles(env.files), directories: oldDirectories, path };
  if (kind === 'folder' && within(fold(destination), fold(path)) && fold(destination) !== fold(path)) throw Error('不能将文件夹移动到自身或子文件夹中');
  const movedFiles = Object.entries(env.files || {}).filter(([key]) => kind === 'file' ? key === path : within(key, path));
  const movedPaths = new Set(movedFiles.map(([key])=>key));
  const movedDirs = kind === 'folder' ? oldDirectories.filter(key => within(key, path)) : [];
  const files = Object.fromEntries(Object.entries(env.files || {}).filter(([key]) => !movedPaths.has(key)));
  const directories = oldDirectories.filter(key => !movedDirs.includes(key));
  const remainder = { files, directories };
  assertAvailable(remainder, destination);
  const mappedFiles = movedFiles.map(([key, value]) => [destination + key.slice(path.length), value]);
  const mappedDirs = movedDirs.map(key => destination + key.slice(path.length));
  // An available destination also excludes existing descendants because parents
  // are inferred. Only the mapped path lengths still need individual checks.
  for (const [key] of mappedFiles) {validateBundlePath(key);validateBundlePath(fold(key));}
  for (const key of mappedDirs) {validateBundlePath(key);validateBundlePath(fold(key));}
  for (const [key, value] of mappedFiles) Object.defineProperty(files, key, { value, enumerable: true, configurable: true, writable: true });
  directories.push(...mappedDirs);
  return { files, directories: environmentDirectories({ files, directories }), path: destination };
}

export function renameTreeEntry(env, path, name, kind) {
  assertSource(env, path, kind);
  return relocate(env, path, [parentOf(path), basename(name)].filter(Boolean).join('/'), kind);
}

export function moveTreeEntry(env, path, destinationParent, kind) {
  assertSource(env, path, kind); assertParent(env, destinationParent);
  if (kind === 'folder' && destinationParent && within(fold(destinationParent), fold(path))) throw Error('不能将文件夹移动到自身或子文件夹中');
  return relocate(env, path, [destinationParent, path.split('/').at(-1)].filter(Boolean).join('/'), kind);
}

export function deleteTreeEntry(env, path, kind) {
  assertSource(env, path, kind);
  const files = Object.fromEntries(Object.entries(env.files || {}).filter(([key]) => kind === 'file' ? key !== path : !within(key, path)));
  const directories = environmentDirectories(env).filter(key => kind !== 'folder' || !within(key, path));
  return { files, directories };
}
