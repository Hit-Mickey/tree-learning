// 用临时安装目录、临时数据和替身 AI 跑整条链，不花额度。
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { once } from 'node:events';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const run = promisify(execFile);
const repo = fileURLToPath(new URL('../', import.meta.url));
const customModel = 'provider/custom-v2[1m]';
const quickModel = 'provider/quick-v1';

// Windows 模拟 npm 的入口；让 .cmd 自身失败，验证服务不会经过命令解释器。
function fakeClaude(bin) {
  const windows = process.platform === 'win32';
  const js = windows ? path.join(bin, 'node_modules', '@anthropic-ai', 'claude-code', 'cli.js') : path.join(bin, 'fake.cjs');
  fs.mkdirSync(path.dirname(js), { recursive: true });
  fs.writeFileSync(js, `
const fs = require('node:fs');
const args = process.argv.slice(2);
if (args[0] === '--version') { console.log('test'); process.exit(0); }
if (args[0] === 'auth') { console.log(JSON.stringify({ loggedIn: false })); process.exit(1); }
if (process.env.CLAUDECODE) process.exit(2);
const input = fs.readFileSync(0, 'utf8');
const flag = (name) => args.includes(name) ? args[args.indexOf(name) + 1] : undefined;
const tools = flag('--tools');
if (flag('--input-format') === 'stream-json') {
  if (process.env.TEST_LEGACY_CLI || tools !== '' || flag('--permission-mode') !== 'dontAsk' ||
      !['--safe-mode', '--strict-mcp-config', '--no-session-persistence'].every((f) => args.includes(f))) process.exit(3);
  const requests = input.trim().split('\\n').map(JSON.parse);
  if (!requests.length || requests.some((r) => r.type !== 'control_request')) process.exit(4);
  for (const { request_id, request } of requests) {
    let response;
    if (request.subtype === 'initialize') response = {
      account: { email: 'private@example.invalid' },
      models: [
        { value: 'default', resolvedModel: 'provider/default', supportedEffortLevels: ['low'] },
        { value: ${JSON.stringify(customModel)}, resolvedModel: ${JSON.stringify(customModel)}, displayName: '自定义 <模型> & 1M', description: 'private@example.invalid', supportedEffortLevels: ['medium', 'xhigh', 'max'] },
        { value: ${JSON.stringify(quickModel)}, displayName: '快速模型', supportsEffort: false },
        { value: '--tools', displayName: '不是模型', supportedEffortLevels: ['high'] },
      ],
    };
    else if (request.subtype === 'get_context_usage' && request.detail === 'summary') response = { model: ${JSON.stringify(customModel)} };
    else process.exit(5);
    console.log(JSON.stringify({ type: 'control_response', response: { subtype: 'success', request_id, response } }));
  }
  process.exit(0);
}
const model = flag('--model') || 'default';
const effort = process.env.CLAUDE_CODE_EFFORT_LEVEL || flag('--effort');
const result = JSON.stringify(tools.includes('WebFetch') && !tools.includes('Write')
  ? { title: '临时测试：' + model + ' / ' + effort, sources: [{ path: process.env.TEST_SOURCE, note: '资料' }] }
  : { input, args, effort, cwd: process.cwd() });
console.log(JSON.stringify({ type: 'stream_event', event: { type: 'content_block_delta', delta: { type: 'text_delta', text: result } } }));
console.log(JSON.stringify({ type: 'result', subtype: 'success', result }));
`);
  if (windows) fs.writeFileSync(path.join(bin, 'claude.cmd'), '@exit /b 1\r\n');
  else {
    const quote = (s) => "'" + s.replaceAll("'", "'\\''") + "'";
    fs.writeFileSync(path.join(bin, 'claude'), `#!/bin/sh\nexec ${quote(process.execPath)} ${quote(js)} "$@"\n`, { mode: 0o755 });
  }
}

async function freePort() {
  const socket = net.createServer().listen(0, '127.0.0.1');
  await once(socket, 'listening');
  const { port } = socket.address();
  await new Promise((resolve) => socket.close(resolve));
  return port;
}

function fakeCodex(bin) {
  const windows = process.platform === 'win32';
  const js = windows ? path.join(bin, 'node_modules', '@openai', 'codex', 'bin', 'codex.js') : path.join(bin, 'fake-codex.cjs');
  fs.mkdirSync(path.dirname(js), { recursive: true });
  fs.writeFileSync(js, `
const assert = require('node:assert/strict');
const { createInterface } = require('node:readline');
const args = process.argv.slice(2);
if (args[0] === '--version') process.exit(0);
if (args[0] === 'login') process.exit(1); // 自定义服务商能用，OpenAI 账户未登录。
assert.equal(args[0], 'app-server');
for (const flag of ['shell_tool', 'hooks', 'plugins', 'mcp_servers={}']) assert.ok(args.includes(flag));
const emit = (o) => console.log(JSON.stringify(o));
const event = (method, params) => emit({ method, params: { threadId: 'thread', ...params } });
const model = 'test-codex';
const messaging = createInterface({ input: process.stdin });
let thread;
let text;
let expectedTool;
function checkTool(tool, args, success, output) {
  expectedTool = { success, output };
  emit({ id: 'tool', method: 'item/tool/call', params: { threadId: 'thread', tool, arguments: args } });
}
function complete() {
  event('item/agentMessage/delta', { itemId: 'reply', delta: text.slice(0, 12) });
  event('item/agentMessage/delta', { itemId: 'reply', delta: text.slice(12) });
  event('item/completed', { item: { id: 'reply', type: 'agentMessage', phase: 'finalAnswer', text } });
  event('turn/completed', { turn: { status: 'completed' } });
}
messaging.on('line', (line) => {
  const { method, id, params, result } = JSON.parse(line);
  const reply = (result) => emit({ id, result });
  if (method === 'initialize') {
    assert.equal(params.capabilities.experimentalApi, true);
    reply({});
  } else if (method === 'model/list') {
    reply({ data: [{ model, isDefault: true, displayName: '测试 Codex', supportedReasoningEfforts: [{ reasoningEffort: 'minimal' }] }] });
  } else if (method === 'config/read') {
    reply({ config: {} });
  } else if (method === 'thread/start') {
    assert.equal(params.approvalPolicy, 'never');
    assert.equal(params.ephemeral, true);
    assert.deepEqual(params.environments, []);
    assert.equal(params.model, model);
    thread = params;
    reply({ thread: { id: 'thread' } });
  } else if (method === 'turn/start') {
    reply({});
    assert.equal(params.effort, 'minimal');
    if (params.input[0].text.includes('【他在首页写的第一句话】')) {
      assert.deepEqual(thread.dynamicTools.map((t) => t.name), ['list_learning_files', 'read_learning_file']);
      text = JSON.stringify({ title: 'Codex 临时开题', sources: [{ path: process.env.TEST_CODEX_SOURCE }] });
      complete();
    } else {
      const prompt = params.input[0].text;
      if (prompt.includes('接着学')) assert.ok(prompt.includes('Claude 的学习回答'));
      const enabled = prompt === '读取和保存';
      assert.equal(thread.config.web_search, enabled ? 'live' : 'disabled');
      assert.equal(thread.dynamicTools.length, enabled ? 3 : 0);
      text = JSON.stringify({ t: 'text', md: 'Codex 的回答' });
      if (!enabled) return complete();
      event('item/agentMessage/delta', { itemId: 'commentary', delta: '开始查资料' });
      checkTool('read_learning_file', { path: process.env.TEST_CODEX_SOURCE }, true, '指定的资料');
    }
  } else if (id === 'tool') {
    assert.equal(result.success, expectedTool.success);
    assert.match(result.contentItems[0].text, new RegExp(expectedTool.output));
    if (expectedTool.output === '指定的资料') {
      checkTool('read_learning_file', { path: process.env.TEST_CODEX_OUTSIDE }, false, '不在可读目录');
    } else if (expectedTool.success === false) {
      checkTool('save_learning_file', { path: '答复.md', text: '保存的资料' }, true, '已保存');
    } else {
      complete();
    }
  }
});
`);
  if (!windows) {
    const quote = (s) => "'" + s.replaceAll("'", "'\\''") + "'";
    fs.writeFileSync(path.join(bin, 'codex'), `#!/bin/sh\nexec ${quote(process.execPath)} ${quote(js)} "$@"\n`, { mode: 0o755 });
  }
}

test('两种技能同用一个服务和记录，可以切换后端续问', { timeout: 30000 }, async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'tl-codex-test-'));
  const dest = path.join(root, 'codex-skill');
  const data = path.join(root, 'data');
  const bin = path.join(root, 'bin');
  const sources = path.join(root, '资料');
  const source = path.join(sources, '知识.md');
  const outside = path.join(root, '不可读资料');
  const port = await freePort();
  const origin = 'http://127.0.0.1:' + port;
  fs.mkdirSync(sources);
  fs.writeFileSync(source, '指定的资料');
  fs.writeFileSync(outside, '不能读');
  fakeCodex(bin);
  const env = {
    ...Object.fromEntries(Object.entries(process.env).filter(([k]) => k.toUpperCase() !== 'PATH')),
    PATH: bin + path.delimiter + process.env.PATH,
    TREE_LEARNING_CODEX_DIR: dest, TREE_LEARNING_BACKEND: 'claude',
    TREE_LEARNING_DIR: path.join(root, 'claude-skill'), TREE_LEARNING_HOME: data, TREE_LEARNING_PORT: String(port),
    TREE_LEARNING_APP_DIR: path.join(root, 'Applications'), TREE_LEARNING_DESKTOP: sources,
    TREE_LEARNING_NO_OPEN: '1', TEST_CODEX_SOURCE: source, TEST_CODEX_OUTSIDE: outside,
  };
  const node = (file, args = []) => run(process.execPath, [file, ...args], { env, windowsHide: true, timeout: 10000 });
  const setup = path.join(repo, 'setup.mjs');
  const entry = path.join(dest, 'codex-serve.mjs');
  t.after(async () => {
    if (fs.existsSync(entry)) await node(entry, ['stop']);
    fs.rmSync(root, { recursive: true, force: true, maxRetries: 5 });
  });
  await assert.rejects(node(setup, ['--install']), /请用 --agent 显式选择/);
  const codexInstall = await node(setup, ['--install', '--agent', 'codex']);
  assert.match(codexInstall.stdout, /Codex Skill 装好了/);
  assert.doesNotMatch(codexInstall.stdout, /Codex 还没登录|codex login/);
  assert.match(fs.readFileSync(path.join(dest, 'SKILL.md'), 'utf8'), /codex-serve\.mjs/);
  assert.ok(!fs.existsSync(env.TREE_LEARNING_DIR));
  fakeClaude(bin);
  assert.match((await node(setup, ['--install', '--agent', 'both'])).stdout, /Claude Code Skill 装好了[\s\S]*Codex Skill 装好了/);
  const claudeEntry = path.join(env.TREE_LEARNING_DIR, 'serve.mjs');
  assert.match(fs.readFileSync(path.join(env.TREE_LEARNING_DIR, 'SKILL.md'), 'utf8'), /\/tree-learning/);
  assert.match((await node(claudeEntry)).stdout, /\?backend=claude/);
  const fetchPage = (route, opts) => fetch(origin + route, { signal: AbortSignal.timeout(6000), ...opts });
  const getJSON = async (route) => (await fetchPage(route)).json();
  const send = (route, body, method = 'POST') => fetchPage(route, { method, headers: { 'Content-Type': 'application/json', Origin: origin }, body: JSON.stringify(body) });
  const health = await getJSON('/__tl');
  const home = await (await fetchPage('/')).text();
  assert.match(home, /id="answer-backend"/);
  assert.match(home, /value="test-codex" data-efforts="minimal"/);
  assert.ok(home.includes(`value="${customModel}" data-efforts="medium xhigh max"`));
  assert.deepEqual((await getJSON('/api/home')).topics, []);

  const claude = { backend: 'claude', model: customModel, effort: 'xhigh' };
  const first = await (await send('/api/new', { q: 'Claude 学习主题', ...claude })).json();
  const claudeProject = '/' + first.slug;
  const claudeReply = await send(claudeProject + '/api/ask', { turns: [{ content: '第一个问题' }], ...claude });
  const claudeResult = JSON.parse((await claudeReply.text()).trim().split('\n').at(-1));
  assert.equal(claudeResult.model, customModel);
  assert.equal(JSON.parse(claudeResult.text).input, '第一个问题');
  const oldQA = { id: 'first', q: '第一个问题', blocks: [{ t: 'text', md: 'Claude 的学习回答' }] };
  const qaRoute = claudeProject + '/api/doc?path=qa/first';
  assert.equal((await send(qaRoute, oldQA, 'PUT')).status, 200);

  const url = new URL((await node(entry, [first.slug])).stdout.trim().split('：').at(-1));
  assert.equal(url.origin, origin);
  assert.equal(url.pathname, claudeProject + '/');
  assert.equal(url.searchParams.get('backend'), 'codex');
  assert.equal((await getJSON('/__tl')).pid, health.pid);
  assert.deepEqual((await getJSON(qaRoute)).data, oldQA);
  const selection = { backend: 'codex', model: 'test-codex', effort: 'minimal' };
  const follow = await send(claudeProject + '/api/ask', { tools: false, turns: [
    { role: 'user', content: oldQA.q }, { role: 'assistant', content: oldQA.blocks[0].md }, { role: 'user', content: '接着学' },
  ], ...selection });
  assert.match(await follow.text(), /Codex 的回答/);
  assert.deepEqual(await (await send('/api/new', { q: '无效选项', backend: 'other' })).json(), { error: 'invalid_backend' });
  assert.deepEqual(await (await send(claudeProject + '/api/ask', { turns: [{ content: '无效选项' }], backend: 'codex', model: customModel })).json(), { error: 'invalid_model' });
  const { slug } = await (await send('/api/new', { q: '主题', ...selection })).json();
  const project = '/' + slug;
  let topic;
  for (let i = 0; i < 30; i++) {
    ({ topic } = await (await fetchPage(project + '/api/topic')).json());
    if (!topic.preparing) break;
    await delay(100);
  }
  assert.equal(topic.title, 'Codex 临时开题');
  assert.match(await (await fetchPage(project + '/')).text(), /问 AI/);
  for (const useTools of [true, false]) {
    const turns = [{ content: useTools ? '读取和保存' : '只回答' }];
    const response = await send(project + '/api/ask', { turns, tools: useTools, ...selection });
    const events = (await response.text()).trim().split('\n').map(JSON.parse);
    const final = events.pop();
    assert.deepEqual(final, { done: true, text: '{"t":"text","md":"Codex 的回答"}', model: selection.model });
    assert.equal(events.slice(-2).map((e) => e.delta).join(''), final.text);
    if (useTools) assert.ok(events.some((e) => e.reset && e.status.includes('在读')));
    else assert.equal(events.length, 2);
  }
  assert.equal(fs.readFileSync(path.join(data, slug, 'files', '答复.md'), 'utf8'), '保存的资料');
  assert.equal(fs.readFileSync(outside, 'utf8'), '不能读');
  const codexDoc = project + '/api/doc?path=qa/codex-reply';
  await send(codexDoc, { id: 'codex-reply', q: 'Codex 的问题' }, 'PUT');
  assert.match((await node(claudeEntry, [slug])).stdout, /\?backend=claude/);
  assert.equal((await getJSON(codexDoc)).data.q, 'Codex 的问题');
  assert.equal((await getJSON('/__tl')).pid, health.pid);
});

test('本机安装、启动、开题、流式回答与停止', { timeout: 45000 }, async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'tl-test-'));
  const bin = path.join(root, '命令 工具');
  const userHome = path.join(root, '本机 目录');
  const dest = path.join(userHome, '.claude', 'skills', 'tree-learning');
  const data = path.join(userHome, '.tree-learning');
  const desktop = path.join(root, 'Desktop');
  const source = path.join(root, '资料 & 100%');
  const port = await freePort();
  const base = `http://127.0.0.1:${port}`;
  const windows = process.platform === 'win32';
  const env = {
    ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !['PATH', 'HOME', 'USERPROFILE'].includes(k.toUpperCase()))),
    PATH: [bin, path.dirname(process.execPath), process.env.PATH].filter(Boolean).join(path.delimiter),
    HOME: userHome, USERPROFILE: userHome,
    TREE_LEARNING_SOURCE: '', TREE_LEARNING_NODE_DOWNLOAD: '',
    CLAUDECODE: 'test', CLAUDE_CODE_EFFORT_LEVEL: 'low', TEST_SOURCE: source,
    TREE_LEARNING_DIR: '', TREE_LEARNING_HOME: '', TREE_LEARNING_PORT: String(port), TREE_LEARNING_BACKEND: 'claude',
    TREE_LEARNING_CODEX_DIR: path.join(userHome, '.agents', 'skills', 'tree-learning'),
    TREE_LEARNING_APP_DIR: path.join(root, 'Applications'), TREE_LEARNING_DESKTOP: desktop, TREE_LEARNING_NO_OPEN: '1',
  };
  const node = (file, args, overrides) => run(process.execPath, [file, ...args], { env: { ...env, ...overrides }, windowsHide: true, timeout: 12000 });
  const cli = (args = [], overrides) => node(path.join(dest, 'serve.mjs'), args, overrides);
  t.after(async () => {
    if (fs.existsSync(path.join(dest, 'serve.mjs'))) await cli(['stop']);
    fs.rmSync(root, { recursive: true, force: true, maxRetries: 5 });
  });
  fakeClaude(bin);
  fs.mkdirSync(source);
  fs.mkdirSync(desktop);

  const setup = path.join(repo, 'setup.mjs');
  const occupied = path.join(root, '已有目录');
  fs.mkdirSync(occupied);
  const marker = path.join(occupied, 'keep.txt');
  fs.writeFileSync(marker, 'keep');
  await assert.rejects(node(setup, ['--install', '--agent', 'claude'], { TREE_LEARNING_DIR: occupied }), /已经有别的东西/);
  assert.deepEqual(fs.readdirSync(occupied), ['keep.txt']);
  assert.equal(fs.readFileSync(marker, 'utf8'), 'keep');
  // 不设置源码路径，从另一个目录运行脚本；不允许安装器转去下载源码。
  const install = () => windows ? node(setup, ['--install', '--agent', 'claude'])
    : run('/bin/bash', [path.join(repo, 'install.sh'), '--agent', 'claude'], { cwd: root, env, timeout: 20000 });
  if (!windows) for (const cmd of ['git', 'curl']) {
    fs.writeFileSync(path.join(bin, cmd), '#!/bin/sh\necho "测试不允许下载" >&2\nexit 1\n', { mode: 0o755 });
  }
  const installed = await install();
  assert.match(installed.stdout, /Tree Learning 装好了/);
  assert.match(installed.stdout, /还没登录/);
  assert.ok(fs.statSync(data).isDirectory());
  assert.deepEqual(fs.readdirSync(userHome).sort(), ['.claude', '.tree-learning']);
  assert.match(fs.readFileSync(path.join(dest, 'SKILL.md'), 'utf8'), /^name: tree-learning$/m);
  const pkg = JSON.parse(fs.readFileSync(path.join(dest, 'package.json'), 'utf8'));
  assert.equal(pkg.name, 'tree-learning');
  assert.equal(pkg.bin['tree-learning'], 'serve.mjs');
  assert.ok(!fs.existsSync(path.join(dest, '.git')));
  if (process.platform === 'darwin') assert.equal(fs.readlinkSync(path.join(desktop, 'Tree Learning')), path.join(env.TREE_LEARNING_APP_DIR, 'Tree Learning.app'));

  async function request(route, options, status = 200) {
    const res = await fetch(base + route, { signal: AbortSignal.timeout(5000), ...options });
    assert.equal(res.status, status, route);
    return res;
  }
  async function send(route, method, body, status) {
    return request(route, { method, body: JSON.stringify(body), headers: { 'Content-Type': 'application/json', Origin: base } }, status);
  }
  const getJSON = async (route) => (await request(route)).json();

  assert.match((await cli()).stdout, /Tree Learning：http/);
  const first = await getJSON('/__tl');
  assert.equal(first.app, 'tree-learning');
  const home = await (await request('/')).text();
  assert.match(home, /<title>Tree Learning<\/title>/);
  assert.match(home, /id="home-title">Tree Learning<\/h1>/);
  assert.match(home, /想学什么/);
  assert.ok(home.includes(`value="default" data-efforts="medium xhigh max"`));
  assert.ok(home.includes(`value="${customModel}" data-efforts="medium xhigh max"`));
  assert.ok(home.includes(`value="${quickModel}" data-efforts=""`));
  assert.match(home, /自定义 &lt;模型&gt; &amp; 1M/);
  assert.doesNotMatch(home, /private@example\.invalid|value="--tools"|value="opus"/);
  await request('/_vendor/marked.min.js');

  // 同一端口如果被其他数据目录或环境占用，不能把对方的服务停掉。
  const other = { TREE_LEARNING_HOME: path.join(root, '另一份记录') };
  await assert.rejects(cli([], other), /端口 .* 被别的程序占用/);
  await cli(['stop'], other);
  assert.equal((await getJSON('/__tl')).pid, first.pid);

  const question = '怎么理解空格 & 引号 "？';
  const { slug } = await (await send('/api/new', 'POST', { q: question, model: customModel, effort: 'xhigh' })).json();
  const project = '/' + slug;
  const url = (await cli([slug, '--ask', question])).stdout.trim().split('：').at(-1);
  assert.equal(new URL(url).searchParams.get('ask'), question);
  const page = await (await request(project + '/')).text();
  assert.match(page, /Tree Learning/);
  assert.ok(page.includes(`value="${customModel}" data-efforts="medium xhigh max"`));
  let topic;
  for (let i = 0; i < 50; i++) {
    ({ topic } = await getJSON(project + '/api/topic'));
    if (!topic.preparing) break;
    await delay(100);
  }
  assert.equal(topic.title, `临时测试：${customModel} / xhigh`);
  const turns = [{ content: question }];
  for (const opts of [
    { tools: true },
    { tools: false, model: customModel, effort: 'xhigh' },
    { tools: true, model: quickModel },
    { tools: true, model: 'default', effort: 'medium' },
  ]) {
    const answer = await send(project + '/api/ask', 'POST', { turns, ...opts });
    const [partial, final] = (await answer.text()).trim().split('\n').map(JSON.parse);
    assert.equal(partial.delta, final.text);
    assert.equal(final.done, true);
    assert.equal(final.model, opts.model ?? 'default');
    const { input, args, effort, cwd } = JSON.parse(final.text);
    const flag = (name) => args.includes(name) ? args[args.indexOf(name) + 1] : undefined;
    assert.equal(flag('--model'), opts.model === 'default' ? undefined : opts.model);
    assert.equal(flag('--effort'), opts.effort);
    assert.equal(effort, opts.effort ?? 'low');
    assert.equal(input, question);
    assert.equal(cwd, fs.realpathSync(path.join(data, slug)));
    assert.ok(args.includes('--safe-mode'));
    assert.ok(args.includes('--strict-mcp-config'));
    if (opts.tools) {
      assert.equal(args[args.indexOf('--allowedTools') + 1], 'WebSearch,WebFetch,Edit(./files/**)');
      assert.equal(args[args.indexOf('--add-dir') + 1], source);
      assert.equal(args[args.indexOf('--permission-mode') + 1], 'dontAsk');
    } else assert.equal(args[args.indexOf('--tools') + 1], '');
  }
  for (const model of ['unavailable', '--tools', null, ['opus']]) {
    assert.deepEqual(await (await send('/api/new', 'POST', { q: question, model }, 400)).json(), { error: 'invalid_model' });
    assert.deepEqual(await (await send(project + '/api/ask', 'POST', { turns, model }, 400)).json(), { error: 'invalid_model' });
  }
  for (const opts of [{ model: quickModel, effort: 'max' }, { model: customModel, effort: 'high' }, { effort: '--tools' }, { effort: null }]) {
    assert.deepEqual(await (await send('/api/new', 'POST', { q: question, ...opts }, 400)).json(), { error: 'invalid_effort' });
    assert.deepEqual(await (await send(project + '/api/ask', 'POST', { turns, ...opts }, 400)).json(), { error: 'invalid_effort' });
  }
  assert.equal((await getJSON('/api/home')).topics.length, 1);
  const doc = project + '/api/doc?path=qa/test';
  await send(doc, 'PUT', { q: question });
  await send(doc, 'PUT', { q: '更新后的问题' });
  assert.deepEqual(await getJSON(doc), { data: { q: '更新后的问题' } });

  // 重启后探测不到菜单，仍能查看记录、按 Claude Code 自己的默认值回答。
  fs.appendFileSync(path.join(dest, 'platform.mjs'), '\n// test\n');
  await cli([], { TEST_LEGACY_CLI: '1' });
  assert.notEqual((await getJSON('/__tl')).code, first.code);
  assert.deepEqual(await getJSON(doc), { data: { q: '更新后的问题' } });
  const fallback = await (await request('/')).text();
  assert.match(fallback, /value="default" data-efforts=""/);
  assert.ok(!fallback.includes(`value="${customModel}"`));
  const answer = await send(project + '/api/ask', 'POST', { turns });
  const final = JSON.parse((await answer.text()).trim().split('\n').at(-1));
  assert.equal(final.done, true);
  assert.ok(!JSON.parse(final.text).args.includes('--model'));
  assert.match((await cli(['stop'])).stdout, /服务已关闭/);
  await assert.rejects(fetch(base + '/__tl', { signal: AbortSignal.timeout(3000) }));

  // 更新同一个技能，数据文件和 Mac 快捷方式保持不变。
  assert.match((await install()).stdout, /Tree Learning 装好了/);
  assert.match(fs.readFileSync(path.join(dest, 'SKILL.md'), 'utf8'), /^name: tree-learning$/m);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(data, slug, 'data', 'qa', 'test.json'), 'utf8')), { q: '更新后的问题' });
  if (process.platform === 'darwin') {
    const app = path.join(env.TREE_LEARNING_APP_DIR, 'Tree Learning.app');
    assert.ok(fs.existsSync(path.join(app, 'Contents', 'MacOS', 'launcher')));
    assert.equal(fs.readlinkSync(path.join(desktop, 'Tree Learning')), app);
    assert.match(fs.readFileSync(path.join(app, 'Contents', 'Info.plist'), 'utf8'), /local\.tree-learning/);
  }
});

test('在线安装和技能更新都从当前仓库下载', { skip: process.platform === 'win32', timeout: 30000 }, async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'tl-online-test-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const bin = path.join(root, 'bin');
  const userHome = path.join(root, 'home');
  const data = path.join(root, 'data');
  const archive = path.join(root, 'snapshot.tar.gz');
  const snapshot = path.join(root, 'tree-learning-main');
  const dest = path.join(userHome, '.claude', 'skills', 'tree-learning');
  const codex = path.join(userHome, '.agents', 'skills', 'tree-learning');
  const script = path.join(repo, 'install.sh');
  fs.mkdirSync(data);
  fs.mkdirSync(snapshot);
  fakeClaude(bin);
  fakeCodex(bin);
  for (const file of ['install.sh', 'setup.mjs', 'platform.mjs', 'SKILL.md', 'codex-skill.md', 'mac']) {
    fs.cpSync(path.join(repo, file), path.join(snapshot, file), { recursive: true });
  }
  fs.writeFileSync(path.join(bin, 'git'), '#!/bin/sh\nprintf "不应该使用安装目录的 Git 配置\\n" >&2\nexit 1\n', { mode: 0o755 });
  fs.writeFileSync(path.join(bin, 'curl'), `#!/bin/sh
for arg; do url="$arg"; done
if [ "$url" != 'https://codeload.github.com/Hit-Mickey/tree-learning/tar.gz/refs/heads/main' ]; then
  printf '下载地址不对：%s\\n' "$url" >&2
  exit 1
fi
exec "$TEST_NODE" -e 'require("node:fs").createReadStream(process.env.TEST_ARCHIVE).pipe(process.stdout)'
`, { mode: 0o755 });
  const env = {
    ...process.env,
    PATH: [bin, path.dirname(process.execPath), process.env.PATH].join(path.delimiter),
    HOME: userHome, TMPDIR: root, TEST_NODE: process.execPath, TEST_ARCHIVE: archive,
    TREE_LEARNING_DIR: '', TREE_LEARNING_CODEX_DIR: '', TREE_LEARNING_SOURCE: '', TREE_LEARNING_NODE_DOWNLOAD: '',
    TREE_LEARNING_HOME: data, TREE_LEARNING_NO_OPEN: '1',
    TREE_LEARNING_APP_DIR: path.join(root, 'Applications'), TREE_LEARNING_DESKTOP: root,
  };
  const makeArchive = async (version) => {
    fs.writeFileSync(path.join(snapshot, 'serve.mjs'), `// ${version}\n`);
    await run('tar', ['-czf', archive, '-C', root, 'tree-learning-main']);
  };

  await makeArchive('下载版一');
  // bash 从标准输入读脚本，与在线安装命令相同。
  const fresh = await run('/bin/bash', ['-c', '/bin/bash -s -- --agent both < "$1"', 'online-install', script], { cwd: root, env, timeout: 12000 });
  assert.match(fresh.stdout, /Claude Code Skill 装好了[\s\S]*Codex Skill 装好了/);
  assert.equal(fs.readFileSync(path.join(dest, 'serve.mjs'), 'utf8'), '// 下载版一\n');
  assert.equal(fs.readFileSync(path.join(codex, 'serve.mjs'), 'utf8'), '// 下载版一\n');

  fs.mkdirSync(path.join(dest, '.git'));
  const config = path.join(dest, '.git', 'config');
  const previousOrigin = '[remote "origin"]\n\turl = https://github.com/previous-owner/previous-repo.git\n';
  fs.writeFileSync(config, previousOrigin);
  fs.writeFileSync(path.join(data, 'keep.txt'), '学习记录不动');
  await makeArchive('下载版二');
  const update = await run('/bin/bash', [path.join(dest, 'install.sh'), '--agent', 'claude'], { cwd: root, env, timeout: 12000 });
  assert.match(update.stdout, /Claude Code Skill 装好了/);
  assert.doesNotMatch(update.stdout, /Codex Skill 装好了/);
  assert.equal(fs.readFileSync(path.join(dest, 'serve.mjs'), 'utf8'), '// 下载版二\n');
  assert.equal(fs.readFileSync(path.join(codex, 'serve.mjs'), 'utf8'), '// 下载版一\n');
  assert.equal(fs.readFileSync(config, 'utf8'), previousOrigin);
  assert.equal(fs.readFileSync(path.join(data, 'keep.txt'), 'utf8'), '学习记录不动');
});
