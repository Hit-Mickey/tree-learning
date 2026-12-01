import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile, execFileSync } from 'node:child_process';

export const appName = 'Tree Learning';
export const skillName = 'tree-learning';
export const macBundleId = 'local.visual-learning';

const windows = process.platform === 'win32';
const wsl = process.platform === 'linux' && (process.env.WSL_DISTRO_NAME || /microsoft/i.test(os.release()));
export const platformId = wsl ? `wsl:${process.env.WSL_DISTRO_NAME || ''}` : process.platform;
// 改名不搬学习记录，也不改用户已经用上的环境变量。
export const dataRoot = path.resolve(process.env.VIBE_LEARNING_HOME || process.env.VISUAL_LEARNING_HOME || path.join(os.homedir(), '.vibe-learning'));

export function defaultInstallDir(home = os.homedir()) {
  const skills = path.join(home, '.claude', 'skills');
  const next = path.join(skills, skillName);
  const old = path.join(skills, 'vibe-learning');
  return !fs.existsSync(next) && isFile(path.join(old, 'serve.mjs')) ? old : next;
}

export function isOwnMacApp(app) {
  try {
    return execFileSync('/usr/bin/defaults', ['read', path.join(app, 'Contents', 'Info.plist'), 'CFBundleIdentifier'], {
      encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'],
    }).trim() === macBundleId;
  } catch { return false; }
}

export function macAppPath(dir) {
  const next = path.join(dir, appName + '.app');
  const old = path.join(dir, 'Vibe Learning.app');
  // 原地更新旧应用，原来的桌面快捷方式和程序坞仍指向同一个文件。
  return !fs.existsSync(next) && fs.existsSync(old) && isOwnMacApp(old) ? old : next;
}

export async function openBrowser(url) {
  const launch = (file, args) => new Promise((resolve) => {
    execFile(file, args, { windowsHide: true, timeout: 5000 }, (error) => resolve(!error));
  });
  if (windows || wsl) {
    const launcher = windows ? path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'rundll32.exe') : 'rundll32.exe';
    if (await launch(launcher, ['url.dll,FileProtocolHandler', url])) return true;
    if (windows) return false;
  }
  return launch(process.platform === 'darwin' ? '/usr/bin/open' : 'xdg-open', [url]);
}

// Windows 上不让命令解释器接触提示词、工具权限或资料路径。npm 的 .cmd 入口直接换成它指向的程序。
export function claudeCommand() {
  if (!windows) return ['claude'];
  const dirs = [...(process.env.PATH || '').split(path.delimiter), path.join(os.homedir(), '.local', 'bin')];
  for (const dir of dirs) {
    const base = dir.replace(/^"(.*)"$/, '$1');
    if (!path.isAbsolute(base)) continue;
    const native = path.join(base, 'claude.exe');
    if (isFile(native)) return [native];
    if (!isFile(path.join(base, 'claude.cmd'))) continue;
    const pkg = path.join(base, 'node_modules', '@anthropic-ai', 'claude-code');
    const exe = path.join(pkg, 'bin', 'claude.exe');
    if (isFile(exe)) return [exe];
    const js = path.join(pkg, 'cli.js');
    if (isFile(js)) return [process.execPath, js];
  }
  return null;
}

function isFile(file) {
  try { return fs.statSync(file).isFile(); } catch { return false; }
}

export function chromePath() {
  const winDirs = [process.env.ProgramFiles, process.env['ProgramFiles(x86)'], process.env.LOCALAPPDATA].filter(Boolean);
  const candidates = windows ? winDirs.map((dir) => path.join(dir, 'Google', 'Chrome', 'Application', 'chrome.exe')) : [
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
  ];
  return process.env.CHROME || candidates.find(isFile);
}
