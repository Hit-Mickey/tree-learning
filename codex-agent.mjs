import { spawn } from 'node:child_process';
import readline from 'node:readline';
import { codexCommand } from './platform.mjs';
import { DEFAULT_MODEL, DEFAULT_MODELS, EFFORTS, modelId } from './answer-models.mjs';
import { learningFiles } from './codex-files.mjs';

const OPTIONS = [
  'app-server', '--listen', 'stdio://', '-c', 'mcp_servers={}', '-c', 'project_doc_max_bytes=0',
  ...['shell_tool', 'hooks', 'plugins', 'apps', 'multi_agent', 'multi_agent_v2', 'skill_mcp_dependency_install']
    .flatMap((name) => ['--disable', name]),
];

function connect(cwd, notify = () => {}, serverRequest = () => null) {
  const [file, ...prefix] = codexCommand();
  const child = spawn(file, [...prefix, ...OPTIONS], {
    cwd, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'],
  });
  const pending = new Map();
  let nextId = 0;
  let stderr = '';
  let failure;
  const send = (msg) => { if (!failure && !child.stdin.destroyed) child.stdin.write(JSON.stringify(msg) + '\n'); };
  let resolveClosed;
  const closed = new Promise((resolve) => { resolveClosed = resolve; });
  const close = (error) => {
    if (failure) return;
    failure = error;
    for (const { reject } of pending.values()) reject(error);
    pending.clear();
    resolveClosed(error);
  };
  child.on('error', close);
  child.on('close', () => close(new Error(stderr.trim() || 'Codex 已停止。')));
  child.stdin.on('error', () => { /* close 会给未完成的请求返回错误 */ });
  child.stderr.setEncoding('utf8');
  child.stderr.on('data', (chunk) => { stderr = (stderr + chunk).slice(-2000); });
  readline.createInterface({ input: child.stdout }).on('line', (line) => {
    let msg;
    try { msg = JSON.parse(line); } catch { return; }
    if (!msg || failure) return;
    if (msg.method && msg.id !== undefined) {
      const result = serverRequest(msg.method, msg.params);
      send(result === null ? { id: msg.id, error: { code: -32601, message: '这个操作不可用。' } } : { id: msg.id, result });
    } else if (msg.method) {
      notify(msg.method, msg.params);
    } else {
      const request = pending.get(msg.id);
      if (!request) return;
      pending.delete(msg.id);
      if (msg.error) request.reject(new Error(msg.error.message || 'Codex 请求失败。'));
      else request.resolve(msg.result);
    }
  });
  function request(method, params) {
    if (failure) return Promise.reject(failure);
    return new Promise((resolve, reject) => {
      const id = ++nextId;
      pending.set(id, { resolve, reject });
      send({ id, method, params });
    });
  }
  const ready = request('initialize', {
    clientInfo: { name: 'tree-learning', version: '1.0.0' },
    capabilities: { experimentalApi: true },
  }).then(() => { send({ method: 'initialized' }); });
  return { ready, request, closed, stop: () => child.kill() };
}

export async function queryCodexModels(cwd) {
  const client = connect(cwd);
  const timer = setTimeout(client.stop, 4500);
  try {
    await client.ready;
    const [{ data }, { config }] = await Promise.all([
      client.request('model/list', { limit: 100 }),
      client.request('config/read', { cwd }),
    ]);
    const entries = new Map();
    for (const row of data) {
      if (!modelId(row.model) || row.model === DEFAULT_MODEL || row.hidden) continue;
      const efforts = EFFORTS.filter((level) => row.supportedReasoningEfforts?.some((e) => e.reasoningEffort === level));
      entries.set(row.model, { id: row.model, label: row.displayName || row.model, efforts });
    }
    if (!entries.size) return null;
    const current = config?.model || data.find((row) => row.isDefault)?.model;
    return [{ ...DEFAULT_MODELS[0], current, efforts: entries.get(current)?.efforts || [] }, ...entries.values()];
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
    client.stop();
  }
}

export function startCodexAgent(opts) {
  const {
    cwd, prompt, model, effort, tools, system, errorCode,
    onDelta = () => {}, onStatus = () => {},
  } = opts;
  const files = learningFiles(opts);
  let threadId;
  let itemId;
  let text = '';
  let upstreamError;
  let done = false;
  let resolve;
  const result = new Promise((r) => { resolve = r; });
  const client = connect(cwd, notify, serverRequest);
  const timer = setTimeout(() => fail(new Error('Codex 启动超时。')), 20000);
  const finish = (output) => {
    if (done) return;
    done = true;
    clearTimeout(timer);
    resolve(output);
    client.stop();
  };
  const fail = (error) => {
    const message = String(error?.message || error || 'Codex 请求失败。');
    finish({ error: error?.code === 'ENOENT' ? 'no_cli' : errorCode(message), message: message.slice(0, 400), text });
  };
  function status(message) {
    text = '';
    itemId = undefined;
    onStatus(message);
  }
  function serverRequest(method, params) {
    if (done || !threadId || method !== 'item/tool/call' || params?.threadId !== threadId) return null;
    const { success, text: output } = files.call(params.tool, params.arguments, status);
    return { success, contentItems: [{ type: 'inputText', text: output }] };
  }
  function notify(method, params) {
    if (done || !threadId || params?.threadId !== threadId) return;
    if (method === 'error' && !params.willRetry) upstreamError = params.error?.message;
    const item = params.item;
    if (method === 'item/started' && item?.type === 'webSearch') {
      status(item.query ? '在网上搜「' + item.query.slice(0, 40) + '」' : '在网上查资料');
    }
    if (method === 'item/agentMessage/delta' && typeof params.delta === 'string') {
      if (itemId && itemId !== params.itemId) status('在整理回答');
      itemId = params.itemId;
      text += params.delta;
      onDelta(params.delta);
    }
    if (method === 'item/completed' && item?.type === 'agentMessage') {
      if (item.phase === 'commentary') {
        if (itemId === item.id) status('在整理回答');
      } else if (typeof item.text === 'string' && item.text !== text) {
        if (text) status('在整理回答');
        itemId = item.id;
        text = item.text;
        onDelta(text);
      }
    }
    if (method === 'turn/completed') {
      if (params.turn?.status === 'completed' && text.trim()) finish({ text, model });
      else fail(params.turn?.error?.message || upstreamError || 'Codex 没有返回回答。');
    }
  }

  client.closed.then((error) => fail(upstreamError || error));
  client.ready.then(async () => {
    const started = await client.request('thread/start', {
      cwd, ...(model === DEFAULT_MODEL ? {} : { model }), ephemeral: true,
      sandbox: 'read-only', approvalPolicy: 'never', environments: [],
      baseInstructions: system, dynamicTools: files.specs,
      config: { web_search: tools === 'none' ? 'disabled' : 'live' },
    });
    threadId = started.thread.id;
    await client.request('turn/start', {
      threadId, ...(effort ? { effort } : {}), input: [{ type: 'text', text: prompt, text_elements: [] }],
    });
    clearTimeout(timer);
  }).catch(fail);
  return { done: result, kill: () => finish({ error: 'cancelled', text }) };
}
