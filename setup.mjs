#!/usr/bin/env node
// --install：从本地源码装到选中的技能目录。没有参数：打开首页，Mac 上还会重做图标。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { appName as NAME, skillName, healthPath, servicePort as PORT, claudeCommand, codexCommand, claudeInstallDir, codexInstallDir, dataRoot as DATA, defaultBackend, macAppPath } from './platform.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const MAC = process.platform === 'darwin';
const noOpen = process.env.TREE_LEARNING_NO_OPEN;
const probe = { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 20000, windowsHide: true };
const notes = [];
const agents = {
  claude: { name: 'Claude Code', entry: 'serve.mjs', command: claudeCommand, skill: 'SKILL.md', shortcut: '/' + skillName,
    dest: () => process.env.TREE_LEARNING_DIR || claudeInstallDir() },
  codex: { name: 'Codex', entry: 'codex-serve.mjs', command: codexCommand, skill: 'codex-skill.md', shortcut: '$' + skillName,
    dest: () => process.env.TREE_LEARNING_CODEX_DIR || codexInstallDir() },
};

try {
  const args = process.argv.slice(2);
  const install = args.length > 0;
  const ids = install ? await chooseAgents(args) : [defaultBackend];
  if (install && Object.values(agents).some((agent) => path.resolve(agent.dest()) === HERE)) {
    throw new Error('请从新的源码目录安装或更新；macOS 和 WSL 也可以用安装目录里的 install.sh 在线更新。');
  }
  const targets = ids.map((id) => ({ ...agents[id], id, dir: install ? path.resolve(agents[id].dest()) : HERE }));
  if (new Set(targets.map((t) => t.dir)).size !== targets.length) throw new Error('两个技能的安装目录不能相同。');
  // 先检查所有选中的客户端和目录，没问题才开始复制。
  for (const target of targets) {
    if (install) checkDestination(target.dir);
    checkClient(target);
  }
  if (install && !noOpen) await stopPreviousService();
  if (install) for (const target of targets) {
    if (target.dir !== HERE) fs.cpSync(HERE, target.dir, {
      recursive: true,
      filter: (src) => src === HERE || !/^(\.|local$|node_modules$|coverage$|test-results$)/.test(path.basename(src)),
    });
    if (target.id === 'codex') fs.copyFileSync(path.join(HERE, target.skill), path.join(target.dir, 'SKILL.md'));
    console.log(`✓ ${target.name} Skill 装好了：${target.dir}`);
  }
  fs.mkdirSync(DATA, { recursive: true });
  const { dir, entry } = targets[0];
  if (MAC) await setupMac(dir, entry);
  else if (!noOpen) {
    try {
      execFileSync(process.execPath, [path.join(dir, entry)], { stdio: 'inherit', windowsHide: true });
    } catch {
      notes.push(`首页没能打开，可以在安装目录运行 node ${entry} run 看报错。日志在 ${path.join(DATA, 'server.log')}。`);
    }
  }

  console.log(`\n✓ ${NAME} 装好了。\n`);
  for (const target of targets) console.log(`  · 在 ${target.name} 里输入 ${target.shortcut}，或在安装目录运行 node ${target.entry}。`);
  if (MAC) console.log(`  · 也可以点桌面上的「${NAME}」。`);
  if (process.platform !== 'win32') console.log(`  · 如果没有 node 命令，使用 ${process.execPath}。`);
  console.log(`  · 输入框旁选择 Claude Code 或 Codex、模型和思考程度；两者共用学习记录。\n  · 新学习记录保存在 ${DATA.replace(os.homedir(), '~')}。`);
  if (notes.length) console.log('\n还要注意\n' + notes.map((n) => '  · ' + n).join('\n'));
} catch (e) {
  console.error(e.message);
  process.exitCode = 1;
}

async function chooseAgents(args) {
  // 兼容以前的 Codex 单独安装命令。
  if (args.length === 1 && args[0] === '--install-codex') return ['codex'];
  const choices = { '1': ['claude'], '2': ['codex'], '3': ['claude', 'codex'] };
  if (args[0] === '--install' && args[1] === '--agent' && args.length === 3) {
    if (args[2] === 'claude') return choices[1];
    if (args[2] === 'codex') return choices[2];
    if (args[2] === 'both') return choices[3];
  }
  const usage = '用法：node setup.mjs --install [--agent claude|codex|both]';
  if (args.length !== 1 || args[0] !== '--install') throw new Error(usage);
  if (!process.stdin.isTTY) throw new Error('没有交互终端，请用 --agent 显式选择安装或更新的技能。\n' + usage);
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  console.log('安装或更新到哪个 Agent？\n  1. Claude Code\n  2. Codex\n  3. 两者都装\n请输入 1、2 或 3：');
  try {
    for await (const line of rl) {
      const picked = line.trim();
      if (['1', '2', '3'].includes(picked)) return choices[picked];
      console.log('请输入 1、2 或 3：');
    }
    throw new Error('没有选择安装位置，未安装或更新。');
  } finally { rl.close(); }
}

function checkDestination(dest) {
  if (dest === HERE) return;
  const existing = fs.lstatSync(dest, { throwIfNoEntry: false });
  if (existing?.isSymbolicLink()) throw new Error(`${dest} 是快捷链接，请先移走这个链接，再安装。`);
  if (existing && (!existing.isDirectory() || !fs.existsSync(path.join(dest, 'serve.mjs')))) {
    throw new Error(`${dest} 已经有别的东西了（不是 ${NAME}），没有动它。`);
  }
}

// 如果正在跑的是改名前的已安装版本，在覆盖入口文件前交给它自己的 stop 关闭。
async function stopPreviousService() {
  if (process.env.TREE_LEARNING_HOME || PORT !== 4178) return;
  const url = `http://127.0.0.1:${PORT}${healthPath}`;
  const probeStatus = () => fetch(url, { signal: AbortSignal.timeout(500) }).then((r) => r.status, () => null);
  if (await probeStatus() !== 404) return;
  for (const agent of Object.values(agents)) {
    const dir = path.resolve(agent.dest());
    try {
      if (!fs.lstatSync(dir).isDirectory() || JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8')).name !== skillName) continue;
    } catch { continue; }
    spawnSync(process.execPath, [path.join(dir, 'serve.mjs'), 'stop'], probe);
    if (await probeStatus() !== 404) return;
  }
}

function checkClient(target) {
  const command = target.command();
  const [exe, ...prefix] = command ?? [];
  if (!exe || spawnSync(exe, [...prefix, '--version'], probe).status !== 0) {
    throw new Error(`运行不了 ${target.name}。请在当前系统里装好它，再运行一次。`);
  }
  if (target.id === 'codex') {
    if (spawnSync(exe, [...prefix, 'login', 'status'], probe).status !== 0) notes.push('Codex 还没登录：在终端运行 codex login。');
  } else {
    try {
      const st = JSON.parse(spawnSync(exe, [...prefix, 'auth', 'status'], probe).stdout);
      if (st?.loggedIn === false) notes.push('Claude Code 还没登录：在终端运行 claude，照提示登录一次。');
    } catch { /* 老版本没有这条命令 */ }
  }
}

async function setupMac(dir, entry) {
  const appDir = process.env.TREE_LEARNING_APP_DIR || (writable('/Applications') ? '/Applications' : path.join(os.homedir(), 'Applications'));
  const desktop = process.env.TREE_LEARNING_DESKTOP || path.join(os.homedir(), 'Desktop');
  fs.mkdirSync(appDir, { recursive: true });
  execFileSync(process.execPath, [path.join(dir, 'mac', 'make-app.mjs'), appDir, entry], { stdio: 'inherit' });
  const app = macAppPath(appDir);

  // 新名字另做快捷方式，不改原来的快捷方式，也不覆盖其他同名文件。
  const link = path.join(desktop, NAME);
  try {
    const st = fs.lstatSync(link, { throwIfNoEntry: false });
    if (!st) {
      fs.symlinkSync(app, link);
      console.log(`桌面上放了快捷方式：${link}`);
    } else console.log(`桌面上已经有一个「${NAME}」，没有动它。`);
  } catch {
    notes.push(`桌面上的快捷方式没放上。可以在「应用程序」里找到 ${NAME}，把它拖到桌面或程序坞。`);
  }

  if (noOpen) return;
  try {
    execFileSync('/usr/bin/open', [app]);
    for (let i = 0; i < 60; i++) {
      await new Promise((r) => setTimeout(r, 250));
      try {
        const st = await (await fetch(`http://127.0.0.1:${PORT}${healthPath}`, { signal: AbortSignal.timeout(500) })).json();
        if (st.app === skillName) return;
      } catch { /* 还没起来 */ }
    }
  } catch { /* 下面说 */ }
  notes.push(`首页没能自动打开。点一下「${NAME}」图标试试；还不行，看日志 ${path.join(DATA, 'server.log')}。`);
}

function writable(dir) {
  try { fs.accessSync(dir, fs.constants.W_OK); return true; } catch { return false; }
}
