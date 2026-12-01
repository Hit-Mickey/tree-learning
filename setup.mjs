#!/usr/bin/env node
// install.sh 复制好程序后运行它。Windows 从下载好的源码运行 node setup.mjs --install。
// 单独运行 node setup.mjs：重新打开首页；Mac 上还会重做图标。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { appName as NAME, skillName, claudeCommand, dataRoot as DATA, defaultInstallDir, macAppPath } from './platform.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const MAC = process.platform === 'darwin';
const PORT = Number(process.env.VIBE_LEARNING_PORT || process.env.VISUAL_LEARNING_PORT) || 4178;
const notes = [];
const noOpen = process.env.VIBE_LEARNING_NO_OPEN;

const command = claudeCommand();
if (!command) failClaude();
const [claude, ...prefix] = command;
const probe = { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 20000, windowsHide: true };
if (spawnSync(claude, [...prefix, '--version'], probe).status !== 0) failClaude();
try {
  const st = JSON.parse(spawnSync(claude, [...prefix, 'auth', 'status'], probe).stdout);
  if (st?.loggedIn === false) notes.push('Claude Code 还没登录：在终端运行 claude，照提示登录一次，再回来用。');
} catch { /* 老版本没有这条命令，不管它 */ }

const dir = process.argv.includes('--install') ? installLocal() : HERE;
fs.mkdirSync(DATA, { recursive: true });
if (MAC) await setupMac(dir);
else if (!noOpen) {
  try {
    execFileSync(process.execPath, [path.join(dir, 'serve.mjs')], { stdio: 'inherit', windowsHide: true });
  } catch {
    notes.push(`首页没能打开，可以在安装目录运行 node serve.mjs run 看报错。日志在 ${path.join(DATA, 'server.log')}。`);
  }
}

console.log(`
✓ ${NAME} 装好了。

以后怎么打开
${MAC ? `  · 点桌面上的「${NAME}」（「应用程序」里也有，可以拖到程序坞）` : `  · 在安装目录 ${dir} 运行 node serve.mjs（Node 如果不在 PATH 里，用 ${process.execPath}）`}
  · 安装在 Claude Code 的技能目录后，也可以在 Claude Code 里打 /${skillName}

怎么用
  1. 在首页写一句想学的东西，按回车。AI 一边讲一边画图；有先后的事，图会分几页，点「下一步」往下翻。
  2. 哪一段没看懂，用鼠标选中它，点「问 Claude」，问答会挂在旁边。
  3. 想看看自己懂没懂：鼠标移到回答上，点右上角的复述图标，用自己的话讲一遍，AI 会把你讲的画出来，帮你改对。

要知道的
  · 输入框旁能选本机 Claude Code 的模型和思考程度，默认沿用 Claude Code 的设置。
  · 学习记录只存在这台电脑上（${DATA.replace(os.homedir(), '~')}）。
  · AI 只读得到每个学习项目自己的文件夹。想让它讲你电脑上的代码、软件，在 Claude Code 里说「让 ${NAME} 能读我电脑上的文件」。
  · 更新：在 Claude Code 里说「更新 ${NAME}」。
${notes.length ? '\n还要注意\n' + notes.map((n) => '  · ' + n).join('\n') + '\n' : ''}`);

function failClaude() {
  console.error('运行不了 Claude Code（claude 命令）。请在当前系统里装好它并登录，再运行一次。');
  process.exit(1);
}

function installLocal() {
  const dest = path.resolve(process.env.VIBE_LEARNING_DIR || defaultInstallDir());
  if (!path.relative(HERE, dest)) return dest;
  const existing = fs.lstatSync(dest, { throwIfNoEntry: false });
  if (existing && (!existing.isDirectory() || !fs.existsSync(path.join(dest, 'serve.mjs')))) {
    console.error(`${dest} 已经有别的东西了（不是 ${NAME}），没有动它。`);
    process.exit(1);
  }
  fs.cpSync(HERE, dest, {
    recursive: true,
    filter: (src) => src === HERE || !/^(\.|local$|node_modules$)/.test(path.basename(src)),
  });
  return dest;
}

async function setupMac(dir) {
  const appDir = process.env.VIBE_LEARNING_APP_DIR || (writable('/Applications') ? '/Applications' : path.join(os.homedir(), 'Applications'));
  const desktop = process.env.VIBE_LEARNING_DESKTOP || path.join(os.homedir(), 'Desktop');
  fs.mkdirSync(appDir, { recursive: true });
  execFileSync(process.execPath, [path.join(dir, 'mac', 'make-app.mjs'), appDir], { stdio: 'inherit' });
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
        const st = await (await fetch(`http://127.0.0.1:${PORT}/__vl`, { signal: AbortSignal.timeout(500) })).json();
        if (st.app === 'vibe-learning') return;
      } catch { /* 还没起来 */ }
    }
  } catch { /* 下面说 */ }
  notes.push(`首页没能自动打开。点一下「${NAME}」图标试试；还不行，看日志 ${path.join(DATA, 'server.log')}。`);
}

function writable(dir) {
  try { fs.accessSync(dir, fs.constants.W_OK); return true; } catch { return false; }
}
