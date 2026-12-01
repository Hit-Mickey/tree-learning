#!/bin/bash
# Tree Learning：在 macOS 或 WSL 里安装，或者更新到最新。原生 Windows 用 node setup.mjs --install。
#
#   bash install.sh  # 从源码目录安装当前版本
#   curl -fsSL https://raw.githubusercontent.com/Tasihi89/vibe-learning/main/install.sh | bash
#
# 做的事：
#   1. 确认当前系统装了 Claude Code
#   2. 把程序放到 ~/.claude/skills/tree-learning/（旧版就地更新，打 /tree-learning 就能用）
#   3. 找一个 18 版以上的 Node；没有就下载官方的一份，只放在 ~/.vibe-learning/_node/，不动系统
#   4. 运行 setup.mjs 打开首页；Mac 上还会做应用图标和桌面快捷方式
# 学习记录在 ~/.vibe-learning/，更新时不动。
#
# 测试用的环境变量（平时不用）：VIBE_LEARNING_SOURCE（从本地文件夹装，不下载）、VIBE_LEARNING_DIR（装到哪）、
# VIBE_LEARNING_HOME（数据目录）、VIBE_LEARNING_APP_DIR、VIBE_LEARNING_DESKTOP、VIBE_LEARNING_NO_OPEN、VIBE_LEARNING_NODE_DOWNLOAD
set -euo pipefail

# 整个脚本包在 main 里：用 curl … | bash 运行时，bash 先读完整个脚本再执行
main() {

  REPO="Tasihi89/vibe-learning"
  BRANCH="main"
  local skills="$HOME/.claude/skills" dest
  dest="$skills/tree-learning"
  if [ ! -e "$dest" ] && [ -f "$skills/vibe-learning/serve.mjs" ]; then dest="$skills/vibe-learning"; fi
  DIR="${VIBE_LEARNING_DIR:-$dest}"
  DATA="${VIBE_LEARNING_HOME:-$HOME/.vibe-learning}"
  NODE_MAJOR=22

  step() { printf '\n▶ %s\n' "$*"; }
  fail() { printf '\n✗ 没装好：%s\n' "$*" >&2; exit 1; }

  case "$(uname -s)" in
    Darwin) PLATFORM=darwin ;; Linux) PLATFORM=linux ;;
    *) fail "请在 macOS 或 WSL 里运行这个脚本。原生 Windows 请运行 node setup.mjs --install。" ;;
  esac

  # ---------- 1. Claude Code ----------
  step "检查 Claude Code"
  CLAUDE="$(command -v claude 2>/dev/null || true)"
  for c in "$HOME/.local/bin/claude" "$HOME/.claude/local/claude" /opt/homebrew/bin/claude /usr/local/bin/claude; do
    if [ -z "$CLAUDE" ] && [ -x "$c" ]; then CLAUDE="$c"; fi
  done
  [ -n "$CLAUDE" ] || fail "这台电脑上找不到 Claude Code。先装好它并登录（https://claude.com/claude-code），再运行一次。"
  # 图标会记下现在的 PATH，确保里面有 claude
  export PATH="$(dirname "$CLAUDE"):$PATH"
  echo "  找到了：$CLAUDE"

  # ---------- 2. 程序 ----------
  local source="${VIBE_LEARNING_SOURCE:-}" script="${BASH_SOURCE[0]:-}" script_dir
  # 从源码运行就安装手上的版本；装好的副本和通过管道运行的脚本仍从 GitHub 更新。
  if [ -z "$source" ] && [ -f "$script" ]; then
    script_dir="$(CDPATH= cd -- "$(dirname -- "$script")" && pwd -P)"
    if [ -f "$script_dir/serve.mjs" ] && [ -f "$script_dir/setup.mjs" ] && ! [ "$script_dir" -ef "$DIR" ]; then
      source="$script_dir"
    fi
  fi
  step "安装 Tree Learning"
  mkdir -p "$(dirname "$DIR")"
  if [ -e "$DIR" ] && [ ! -f "$DIR/serve.mjs" ]; then
    fail "$DIR 已经有别的东西了（不是 Tree Learning）。挪走它再运行一次。"
  fi
  can_git() {
    command -v git >/dev/null 2>&1 && { [ "$PLATFORM" = linux ] || /usr/bin/xcode-select -p >/dev/null 2>&1; }
  }
  copy_source() {
    [ -f "$1/serve.mjs" ] || fail "找不到 Tree Learning 源码：$1"
    if [ "$1" -ef "$DIR" ]; then return; fi
    mkdir -p "$DIR"
    if command -v rsync >/dev/null 2>&1; then
      rsync -a --exclude .git --exclude local --exclude .claude --exclude node_modules "$1/" "$DIR/"
    else
      tar -C "$1" --exclude=./.git --exclude=./local --exclude=./.claude --exclude=./node_modules -cf - . | tar -C "$DIR" -xf -
    fi
  }
  if [ -n "$source" ]; then
    copy_source "$source"
    echo "  已从本地安装：$source"
  elif [ -d "$DIR/.git" ] && can_git; then
    git -C "$DIR" pull --ff-only --quiet || fail "$DIR 里的文件改过，没法自动更新。用 git 自己合并一下，或者删掉这个文件夹再装。"
    echo "  更新好了"
  elif [ ! -e "$DIR" ] && can_git; then
    git clone --quiet --depth 1 -b "$BRANCH" "https://github.com/$REPO.git" "$DIR" || fail "下载失败，看看网络（上 GitHub 要开代理的话，先打开代理）。"
    echo "  下载好了"
  else
    # 没有 git（新 Mac 上常见）：下载压缩包
    TMP="$(mktemp -d)"
    trap 'rm -rf "$TMP"' EXIT
    curl -fsSL "https://codeload.github.com/$REPO/tar.gz/refs/heads/$BRANCH" | tar -xz -C "$TMP" \
      || fail "下载失败，看看网络（上 GitHub 要开代理的话，先打开代理）。"
    SRC="$TMP/${REPO##*/}-$BRANCH"
    [ -f "$SRC/serve.mjs" ] || fail "下载下来的东西不对。"
    copy_source "$SRC"
    echo "  下载好了"
  fi

  # ---------- 3. Node ----------
  step "检查 Node"
  node_ok() {
    [ -x "$1" ] && "$1" -e 'process.exit(process.platform === process.argv[1] && Number(process.versions.node.split(".")[0]) >= 18 ? 0 : 1)' "$PLATFORM" >/dev/null 2>&1
  }
  NODE=""
  # VIBE_LEARNING_NODE_DOWNLOAD=1：测试用，不管有没有 Node 都下载一份
  if [ -z "${VIBE_LEARNING_NODE_DOWNLOAD:-}" ]; then
    for n in "$DATA/_node/bin/node" "$(command -v node 2>/dev/null || true)" /opt/homebrew/bin/node /usr/local/bin/node; do
      if [ -z "$NODE" ] && [ -n "$n" ] && node_ok "$n"; then NODE="$n"; fi
    done
  fi
  if [ -z "$NODE" ]; then
    case "$(uname -m)" in
      arm64|aarch64) ARCH=arm64 ;; x86_64|amd64) ARCH=x64 ;;
      *) fail "没有适合 $(uname -m) 的 Node 安装包，请先自己装 Node。" ;;
    esac
    sha256() {
      if command -v sha256sum >/dev/null 2>&1; then sha256sum "$1"; else shasum -a 256 "$1"; fi
    }
    TMPN="$(mktemp -d)"
    got=""
    # 官方源连不上时，换国内的镜像（内容一样，下面会对校验码）
    for base in "https://nodejs.org/dist/latest-v$NODE_MAJOR.x" "https://npmmirror.com/mirrors/node/latest-v$NODE_MAJOR.x"; do
      echo "  没有合适的 Node，从 $(echo "$base" | cut -d/ -f3) 下载一份（只给 Tree Learning 用）"
      sums="$(curl -fsSL --retry 3 --retry-delay 2 --retry-all-errors --max-time 60 "$base/SHASUMS256.txt")" || continue
      file="$(printf '%s\n' "$sums" | awk -v a="-$PLATFORM-$ARCH.tar.gz" '$2 ~ a"$" {print $2; exit}')"
      want="$(printf '%s\n' "$sums" | awk -v f="$file" '$2 == f {print $1; exit}')"
      [ -n "$file" ] && [ -n "$want" ] || continue
      curl -fsSL --retry 3 --retry-delay 2 --retry-all-errors --max-time 900 -o "$TMPN/$file" "$base/$file" || continue
      [ "$(sha256 "$TMPN/$file" | awk '{print $1}')" = "$want" ] || { echo "  校验码对不上，换一个源"; continue; }
      got="$TMPN/$file"; break
    done
    [ -n "$got" ] || fail "Node 下载失败，看看网络。也可以自己从 https://nodejs.org 装好 Node，再运行一次。"
    rm -rf "$DATA/_node"; mkdir -p "$DATA/_node"
    tar -xzf "$got" -C "$DATA/_node" --strip-components 1
    rm -rf "$TMPN"
    NODE="$DATA/_node/bin/node"
    node_ok "$NODE" || fail "Node 装上了却运行不了：$NODE"
  fi
  echo "  用这个：${NODE}（$("$NODE" -v)）"

  # ---------- 4. 图标、快捷方式、打开 ----------
  if [ "$PLATFORM" = darwin ]; then step "做图标，打开首页"; else step "完成安装，打开首页"; fi
  "$NODE" "$DIR/setup.mjs"
}

main "$@"
