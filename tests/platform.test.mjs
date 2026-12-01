// 用临时安装目录、临时数据和替身 claude 跑整条链，不花额度。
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

test('本机安装、启动、开题、流式回答与停止', { timeout: 45000 }, async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'vl-test-'));
  const bin = path.join(root, '命令 工具');
  const userHome = path.join(root, '本机 目录');
  const dest = path.join(userHome, '.claude', 'skills', 'tree-learning');
  const data = path.join(root, '学习 记录');
  const desktop = path.join(root, 'Desktop');
  const source = path.join(root, '资料 & 100%');
  const port = await freePort();
  const base = `http://127.0.0.1:${port}`;
  const windows = process.platform === 'win32';
  const env = {
    ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !['PATH', 'HOME', 'USERPROFILE'].includes(k.toUpperCase()))),
    PATH: [bin, path.dirname(process.execPath), process.env.PATH].filter(Boolean).join(path.delimiter),
    HOME: userHome, USERPROFILE: userHome,
    VIBE_LEARNING_SOURCE: '', VIBE_LEARNING_NODE_DOWNLOAD: '',
    CLAUDECODE: 'test', CLAUDE_CODE_EFFORT_LEVEL: 'low', TEST_SOURCE: source,
    VIBE_LEARNING_DIR: '', VIBE_LEARNING_HOME: data, VIBE_LEARNING_PORT: String(port),
    VIBE_LEARNING_APP_DIR: path.join(root, 'Applications'), VIBE_LEARNING_DESKTOP: desktop, VIBE_LEARNING_NO_OPEN: '1',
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
  await assert.rejects(node(setup, ['--install'], { VIBE_LEARNING_DIR: occupied }), /已经有别的东西/);
  assert.deepEqual(fs.readdirSync(occupied), ['keep.txt']);
  assert.equal(fs.readFileSync(marker, 'utf8'), 'keep');
  // 不设置源码路径，从另一个目录运行脚本；不允许安装器转去下载源码。
  const install = () => windows ? node(setup, ['--install'])
    : run('/bin/bash', [path.join(repo, 'install.sh')], { cwd: root, env, timeout: 20000 });
  if (!windows) for (const cmd of ['git', 'curl']) {
    fs.writeFileSync(path.join(bin, cmd), '#!/bin/sh\necho "测试不允许下载" >&2\nexit 1\n', { mode: 0o755 });
  }
  const installed = await install();
  assert.match(installed.stdout, /Tree Learning 装好了/);
  assert.match(installed.stdout, /还没登录/);
  assert.match(fs.readFileSync(path.join(dest, 'SKILL.md'), 'utf8'), /^name: tree-learning$/m);
  const pkg = JSON.parse(fs.readFileSync(path.join(dest, 'package.json'), 'utf8'));
  assert.equal(pkg.name, 'tree-learning');
  assert.equal(pkg.bin['tree-learning'], 'serve.mjs');
  assert.ok(!fs.existsSync(path.join(dest, '.git')));
  if (process.platform === 'darwin') assert.equal(fs.readlinkSync(path.join(desktop, 'Tree Learning')), path.join(env.VIBE_LEARNING_APP_DIR, 'Tree Learning.app'));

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
  const first = await getJSON('/__vl');
  assert.equal(first.app, 'vibe-learning'); // 改名后旧启动器仍能识别服务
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
  const other = { VIBE_LEARNING_HOME: path.join(root, '另一份记录') };
  await assert.rejects(cli([], other), /端口 .* 被别的程序占用/);
  await cli(['stop'], other);
  assert.equal((await getJSON('/__vl')).pid, first.pid);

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
  assert.notEqual((await getJSON('/__vl')).code, first.code);
  assert.deepEqual(await getJSON(doc), { data: { q: '更新后的问题' } });
  const fallback = await (await request('/')).text();
  assert.match(fallback, /value="default" data-efforts=""/);
  assert.ok(!fallback.includes(`value="${customModel}"`));
  const answer = await send(project + '/api/ask', 'POST', { turns });
  const final = JSON.parse((await answer.text()).trim().split('\n').at(-1));
  assert.equal(final.done, true);
  assert.ok(!JSON.parse(final.text).args.includes('--model'));
  assert.match((await cli(['stop'])).stdout, /服务已关闭/);
  await assert.rejects(fetch(base + '/__vl', { signal: AbortSignal.timeout(3000) }));

  // 模拟旧目录升级：继续用原目录和数据，不装第二份，也不挪旧 Mac 快捷方式。
  const legacy = path.join(path.dirname(dest), 'vibe-learning');
  fs.renameSync(dest, legacy);
  if (process.platform === 'darwin') {
    const oldApp = path.join(env.VIBE_LEARNING_APP_DIR, 'Vibe Learning.app');
    fs.renameSync(path.join(env.VIBE_LEARNING_APP_DIR, 'Tree Learning.app'), oldApp);
    fs.unlinkSync(path.join(desktop, 'Tree Learning'));
    fs.symlinkSync(oldApp, path.join(desktop, 'Vibe Learning'));
  }
  assert.match((await install()).stdout, /Tree Learning 装好了/);
  assert.ok(!fs.existsSync(dest));
  assert.match(fs.readFileSync(path.join(legacy, 'SKILL.md'), 'utf8'), /^name: tree-learning$/m);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(data, slug, 'data', 'qa', 'test.json'), 'utf8')), { q: '更新后的问题' });
  if (process.platform === 'darwin') {
    const oldApp = path.join(env.VIBE_LEARNING_APP_DIR, 'Vibe Learning.app');
    assert.ok(fs.existsSync(path.join(oldApp, 'Contents', 'MacOS', 'launcher')));
    assert.equal(fs.readlinkSync(path.join(desktop, 'Vibe Learning')), oldApp);
    assert.equal(fs.readlinkSync(path.join(desktop, 'Tree Learning')), oldApp);
  }
});

test('在线安装和旧目录更新都从当前仓库下载', { skip: process.platform === 'win32', timeout: 30000 }, async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'tl-online-test-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const bin = path.join(root, 'bin');
  const userHome = path.join(root, 'home');
  const data = path.join(root, 'data');
  const archive = path.join(root, 'snapshot.tar.gz');
  const snapshot = path.join(root, 'tree-learning-main');
  const dest = path.join(userHome, '.claude', 'skills', 'tree-learning');
  const script = path.join(repo, 'install.sh');
  fs.mkdirSync(data);
  fs.mkdirSync(snapshot);
  fakeClaude(bin);
  fs.copyFileSync(script, path.join(snapshot, 'install.sh'));
  fs.writeFileSync(path.join(snapshot, 'setup.mjs'), 'console.log("已安装在线测试版");\n');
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
    VIBE_LEARNING_DIR: '', VIBE_LEARNING_SOURCE: '', VIBE_LEARNING_NODE_DOWNLOAD: '',
    VIBE_LEARNING_HOME: data, VIBE_LEARNING_NO_OPEN: '1',
  };
  const makeArchive = async (version) => {
    fs.writeFileSync(path.join(snapshot, 'serve.mjs'), `// ${version}\n`);
    await run('tar', ['-czf', archive, '-C', root, 'tree-learning-main']);
  };

  await makeArchive('下载版一');
  // bash 从标准输入读脚本，与在线安装命令相同。
  const fresh = await run('/bin/bash', ['-c', '/bin/bash < "$1"', 'online-install', script], { cwd: root, env, timeout: 12000 });
  assert.match(fresh.stdout, /已安装在线测试版/);
  assert.equal(fs.readFileSync(path.join(dest, 'serve.mjs'), 'utf8'), '// 下载版一\n');

  const old = path.join(path.dirname(dest), 'vibe-learning');
  fs.renameSync(dest, old);
  fs.mkdirSync(path.join(old, '.git'));
  const config = path.join(old, '.git', 'config');
  const previousOrigin = '[remote "origin"]\n\turl = https://github.com/previous-owner/previous-repo.git\n';
  fs.writeFileSync(config, previousOrigin);
  fs.writeFileSync(path.join(data, 'keep.txt'), '学习记录不动');
  await makeArchive('下载版二');
  const update = await run('/bin/bash', [path.join(old, 'install.sh')], { cwd: root, env, timeout: 12000 });
  assert.match(update.stdout, /已安装在线测试版/);
  assert.ok(!fs.existsSync(dest));
  assert.equal(fs.readFileSync(path.join(old, 'serve.mjs'), 'utf8'), '// 下载版二\n');
  assert.equal(fs.readFileSync(config, 'utf8'), previousOrigin);
  assert.equal(fs.readFileSync(path.join(data, 'keep.txt'), 'utf8'), '学习记录不动');
});
