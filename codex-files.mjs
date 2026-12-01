import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

const MAX_FILE = 512 * 1024;
const within = (root, file) => {
  const rel = path.relative(root, file);
  return rel !== '..' && !rel.startsWith('..' + path.sep) && !path.isAbsolute(rel);
};
const fileArg = { type: 'string', description: '项目下的相对路径，或资料的绝对路径' };
const tool = (name, description, properties, required = Object.keys(properties)) => ({
  type: 'function', name, description, inputSchema: { type: 'object', properties, required, additionalProperties: false },
});

const LIST = tool('list_learning_files', '列出一个资料文件夹里的文件和子文件夹', { path: fileArg }, []);
const READ = tool('read_learning_file', '读取文本资料，可指定从第几行开始', {
  path: fileArg, startLine: { type: 'integer', minimum: 1 },
}, ['path']);
const WRITE = tool('save_learning_file', '把学习资料存到项目的 files/ 下，可指定已有子目录', {
  path: { type: 'string', description: '相对于 files/ 的文件名或路径' },
  text: { type: 'string', description: '要保存的完整文本' },
});

export function learningFiles({ cwd, tools, sourceDirs, readAnywhere }) {
  if (tools === 'none') return { specs: [], call: () => ({ success: false, text: '这次没有资料工具。' }) };
  const specs = tools === 'learn' ? [LIST, READ, WRITE] : [LIST, READ];
  const roots = [cwd, ...sourceDirs].flatMap((d) => {
    try { return [fs.realpathSync(d)]; } catch { return []; }
  });

  function resolveRead(name) {
    const file = fs.realpathSync(path.resolve(cwd, name.replace(/^~(?=[\\/]|$)/, () => os.homedir())));
    if (!readAnywhere && !roots.some((root) => within(root, file))) throw new Error('这份资料不在可读目录里。');
    return file;
  }

  function read(name, startLine = 1) {
    if (typeof name !== 'string' || !name || !Number.isSafeInteger(startLine) || startLine < 1) throw new Error('请给出有效的资料路径和行号。');
    const file = resolveRead(name);
    const st = fs.statSync(file);
    if (!st.isFile() || st.size > MAX_FILE) throw new Error('只能读取 512 KB 以内的普通文本文件。');
    const lines = fs.readFileSync(file, 'utf8').split('\n');
    const chunk = lines.slice(startLine - 1, startLine + 199).join('\n');
    return chunk.length > 24000 ? chunk.slice(0, 24000) + '\n（这一段还有后续内容）' : chunk;
  }

  function save(name, text) {
    if (typeof name !== 'string' || typeof text !== 'string' || Buffer.byteLength(text) > MAX_FILE) throw new Error('请给出资料路径和 512 KB 以内的文本。');
    const parts = name.split(/[\\/]/);
    if (parts.some((part) => !part || part.startsWith('.') || /[<>:"|?*\x00-\x1f]|[. ]$/.test(part))) throw new Error('路径应相对于 files/。');
    const fileName = parts.pop();
    const base = path.join(fs.realpathSync(cwd), 'files');
    const dir = path.join(base, ...parts);
    const realDir = fs.realpathSync(dir);
    if (path.relative(base, fs.realpathSync(base)) || !within(base, realDir)) throw new Error('只能往项目的 files/ 里存。');
    const target = path.join(realDir, fileName);
    const temp = path.join(realDir, '.' + randomUUID() + '.tmp');
    try {
      fs.writeFileSync(temp, text, { flag: 'wx' });
      fs.renameSync(temp, target);
    } finally {
      fs.rmSync(temp, { force: true });
    }
    return '已保存 files/' + name;
  }

  function call(name, args, onStatus) {
    try {
      if (!specs.some((spec) => spec.name === name)) throw new Error('这次没有这个资料工具。');
      const file = typeof args?.path === 'string' ? args.path : '.';
      if (name === LIST.name) {
        onStatus('在找文件 ' + path.basename(file));
        const entries = fs.readdirSync(resolveRead(file), { withFileTypes: true });
        return { success: true, text: entries.slice(0, 200).map((e) => e.name + (e.isDirectory() ? '/' : '')).join('\n') };
      }
      if (name === READ.name) {
        onStatus('在读 ' + path.basename(file));
        return { success: true, text: read(args?.path, args?.startLine) };
      }
      onStatus('在存 ' + path.basename(file));
      return { success: true, text: save(args?.path, args?.text) };
    } catch (e) {
      return { success: false, text: e.code ? '无法访问这个路径。' : e.message };
    }
  }
  return { specs, call };
}
