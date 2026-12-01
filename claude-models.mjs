// 从同一个本机 Claude Code 取模型菜单，不发问题，不读取正在聊天的会话。
import { execFile } from 'node:child_process';
import { claudeCommand } from './platform.mjs';

export const FOLLOW_CLAUDE = 'default';
export const DEFAULT_MODELS = [{ id: FOLLOW_CLAUDE, label: '本机默认', efforts: [] }];
export const CLAUDE_PRINT = ['-p', '--safe-mode', '--strict-mcp-config', '--no-session-persistence'];
const EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max'];
const modelId = (v) => typeof v === 'string' && /^(?!-)[^\s\x00-\x1f\x7f]{1,512}$/u.test(v);

// 从 Claude Code 里启动时清掉会话标记，但保留启动环境里的登录、代理和模型配置。
const SESSION_ENV = ['CLAUDECODE', 'CLAUDE_CODE_ENTRYPOINT', 'CLAUDE_CODE_SESSION_ID', 'CLAUDE_CODE_CHILD_SESSION', 'CLAUDE_CODE_SESSION_ATTENDED', 'CLAUDE_CODE_MESSAGING_SOCKET', 'CLAUDE_CODE_MESSAGING_TOKEN', 'CLAUDE_CODE_EXECPATH', 'CLAUDE_PID', 'CLAUDE_EFFORT'];
export function claudeEnv() {
  const env = { ...process.env };
  for (const k of SESSION_ENV) delete env[k];
  return env;
}

// Claude Agent SDK 的初始化和摘要请求。只发控制消息，stdin 里没有用户问题。
const query = [
  { subtype: 'initialize' },
  { subtype: 'get_context_usage', detail: 'summary' },
].map((request) => JSON.stringify({ type: 'control_request', request_id: request.subtype, request })).join('\n') + '\n';

function readModels(stdout) {
  const replies = new Map();
  for (const line of stdout.split('\n')) {
    try {
      const msg = JSON.parse(line);
      if (msg?.type === 'control_response' && msg.response?.subtype === 'success') {
        replies.set(msg.response.request_id, msg.response.response);
      }
    } catch { /* 忽略非 JSON 输出 */ }
  }
  const rows = replies.get('initialize')?.models;
  if (!Array.isArray(rows) || !rows.length) return null;
  const known = new Map();
  const current = replies.get('get_context_usage')?.model;
  let currentEfforts;
  for (const row of rows) {
    const id = row?.value;
    if (!modelId(id)) continue;
    const efforts = row.supportsEffort !== false && Array.isArray(row.supportedEffortLevels)
      ? EFFORTS.filter((level) => row.supportedEffortLevels.includes(level)) : [];
    if (current && (id === current || row.resolvedModel === current)) currentEfforts ??= efforts;
    if (id !== FOLLOW_CLAUDE && !known.has(id)) {
      // 不把账号信息、描述等其余内容交给浏览器。
      const label = typeof row.displayName === 'string' ? row.displayName.trim().slice(0, 160) : '';
      known.set(id, { id, label: label || id, efforts });
    }
  }
  return [{ ...DEFAULT_MODELS[0], current: modelId(current) ? current : undefined, efforts: currentEfforts || [] }, ...known.values()];
}

function queryModels(cwd) {
  const command = claudeCommand();
  if (!command) return Promise.resolve(null);
  const [file, ...prefix] = command;
  return new Promise((resolve) => {
    const child = execFile(file, [
      ...prefix, ...CLAUDE_PRINT, '--tools', '', '--permission-mode', 'dontAsk',
      '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose',
    ], { cwd, env: claudeEnv(), windowsHide: true, timeout: 4500, maxBuffer: 1 << 20 }, (err, stdout) => {
      resolve(err ? null : readModels(stdout));
    });
    child.stdin.on('error', () => {});
    child.stdin.end(query);
  });
}

// 首页、学习页、接收请求共用短缓存，并发打开只启动一个探测进程。
export function modelCatalog(cwd) {
  let models = DEFAULT_MODELS;
  let expires = 0;
  let pending;
  return () => {
    if (Date.now() < expires) return Promise.resolve(models);
    return pending ??= queryModels(cwd).then((found) => {
      models = found ?? DEFAULT_MODELS;
      expires = Date.now() + (found ? 30000 : 5000);
      pending = undefined;
      return models;
    });
  };
}

export async function answerChoice(body, models) {
  const { model = FOLLOW_CLAUDE, effort } = body ?? {};
  if (!modelId(model)) return { error: 'invalid_model' };
  if (effort !== undefined && !EFFORTS.includes(effort)) return { error: 'invalid_effort' };
  if (model !== FOLLOW_CLAUDE || effort !== undefined) {
    const option = (await models()).find((m) => m.id === model);
    if (!option) return { error: 'invalid_model' };
    if (effort !== undefined && !option.efforts.includes(effort)) return { error: 'invalid_effort' };
  }
  return { model, effort };
}
