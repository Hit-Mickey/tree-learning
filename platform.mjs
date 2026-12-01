import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile, execFileSync } from 'node:child_process';

export const appName = 'Tree Learning';
export const skillName = 'tree-learning';
export const macBundleId = `local.${skillName}`;
export const healthPath = '/__tl';
export const servicePort = Number(process.env.TREE_LEARNING_PORT) || 4178;

const windows = process.platform === 'win32';
const wsl = process.platform === 'linux' && (process.env.WSL_DISTRO_NAME || /microsoft/i.test(os.release()));
export const platformId = wsl ? `wsl:${process.env.WSL_DISTRO_NAME || ''}` : process.platform;
export const defaultBackend = process.env.TREE_LEARNING_BACKEND === 'codex' ? 'codex' : 'claude';
export const dataRoot = path.resolve(process.env.TREE_LEARNING_HOME || path.join(os.homedir(), '.tree-learning'));

export const claudeInstallDir = () => path.join(os.homedir(), '.claude', 'skills', skillName);
export const codexInstallDir = () => path.join(os.homedir(), '.agents', 'skills', skillName);

export function isOwnMacApp(app) {
  try {
    const dir = path.join(app, 'Contents');
    const read = (key) => execFileSync('/usr/bin/defaults', ['read', path.join(dir, 'Info.plist'), key], {
      encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
    if (read('CFBundleIdentifier') === macBundleId) return true;
    // 只接管本程序之前生成的同名应用，给它换上新的内部标识。
    if (read('CFBundleName') !== appName || read('CFBundleExecutable') !== 'launcher') return false;
    const [shebang, generated] = fs.readFileSync(path.join(dir, 'MacOS', 'launcher'), 'utf8').split('\n', 2);
    return shebang === '#!/bin/bash' && generated.startsWith('# 由 ') && generated.includes('/mac/make-app.mjs');
  } catch { return false; }
}

export const macAppPath = (dir) => path.join(dir, appName + '.app');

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

export function codexCommand() {
  const dirs = [...(process.env.PATH || '').split(path.delimiter), path.join(os.homedir(), '.local', 'bin')];
  for (const dir of dirs) {
    const base = dir.replace(/^"|"$/g, '');
    if (!path.isAbsolute(base)) continue;
    const native = path.join(base, windows ? 'codex.exe' : 'codex');
    if (isFile(native)) return [native];
    if (!windows) continue;
    const js = path.join(base, 'node_modules', '@openai', 'codex', 'bin', 'codex.js');
    if (isFile(js)) return [process.execPath, js];
  }
  return [windows ? 'codex.exe' : 'codex'];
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
