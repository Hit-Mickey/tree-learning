#!/bin/bash
# Tree Learning：在 macOS 或 WSL 里安装，或者更新到最新。原生 Windows 用 node setup.mjs --install。
#
#   bash install.sh  # 从源码目录安装当前版本
#   curl -fsSL https://raw.githubusercontent.com/Hit-Mickey/tree-learning/main/install.sh | bash
# 非交互安装：bash install.sh --agent claude|codex|both（传其中一个值）
#
# 准备程序和 Node，再由 setup.mjs 询问安装或更新哪个 Agent，并打开共用的首页。
# 新学习记录在 ~/.tree-learning/，更新时不动。
#
# 测试用的环境变量（平时不用）：TREE_LEARNING_SOURCE（从本地文件夹装，不下载）、TREE_LEARNING_DIR（装到哪）、
# TREE_LEARNING_HOME（数据目录）、TREE_LEARNING_CODEX_DIR、TREE_LEARNING_APP_DIR、TREE_LEARNING_DESKTOP、TREE_LEARNING_NO_OPEN、TREE_LEARNING_NODE_DOWNLOAD
set -euo pipefail

# 整个脚本包在 main 里：用 curl … | bash 运行时，bash 先读完整个脚本再执行
main() {

  REPO="Hit-Mickey/tree-learning"
  BRANCH="main"
  local claude_dir="${TREE_LEARNING_DIR:-$HOME/.claude/skills/tree-learning}"
  local codex_dir="${TREE_LEARNING_CODEX_DIR:-$HOME/.agents/skills/tree-learning}"
  DATA="${TREE_LEARNING_HOME:-$HOME/.tree-learning}"
  NODE_MAJOR=22

  step() { printf '\n▶ %s\n' "$*"; }
  fail() { printf '\n✗ 没装好：%s\n' "$*" >&2; exit 1; }

  case "$(uname -s)" in
    Darwin) PLATFORM=darwin ;; Linux) PLATFORM=linux ;;
    *) fail "请在 macOS 或 WSL 里运行这个脚本。原生 Windows 请运行 node setup.mjs --install。" ;;
  esac

  # 客户端留给 setup.mjs 按所选 Agent 检查；这里补齐常见的命令安装位置。
  export PATH="$PATH:$HOME/.local/bin:$HOME/.claude/local:/opt/homebrew/bin:/usr/local/bin"

  # ---------- 1. 程序 ----------
  local source="${TREE_LEARNING_SOURCE:-}" script="${BASH_SOURCE[0]:-}" script_dir
  # 从源码运行就安装手上的版本；装好的副本和通过管道运行的脚本仍从 GitHub 更新。
  if [ -z "$source" ] && [ -f "$script" ]; then
    script_dir="$(CDPATH= cd -- "$(dirname -- "$script")" && pwd -P)"
    if [ -f "$script_dir/serve.mjs" ] && [ -f "$script_dir/setup.mjs" ] && ! [ "$script_dir" -ef "$claude_dir" ] && ! [ "$script_dir" -ef "$codex_dir" ]; then
      source="$script_dir"
    fi
  fi
  step "准备 Tree Learning"
  if [ -n "$source" ]; then
    echo "  使用手上的源码：$source"
  else
    # 在线安装和更新都取同一个压缩包，不跟随旧安装目录里的 Git 远端。
    TMP="$(mktemp -d)"
    trap 'rm -rf "$TMP"' EXIT
    curl -fsSL "https://codeload.github.com/$REPO/tar.gz/refs/heads/$BRANCH" | tar -xz -C "$TMP" \
      || fail "下载失败，看看网络（上 GitHub 要开代理的话，先打开代理）。"
    source="$TMP/${REPO##*/}-$BRANCH"
    echo "  已从 GitHub 下载：$REPO ($BRANCH)"
  fi
  [ -f "$source/serve.mjs" ] && [ -f "$source/setup.mjs" ] || fail "找不到完整的 Tree Learning 源码。"

  # ---------- 2. Node ----------
  step "检查 Node"
  node_ok() {
    [ -x "$1" ] && "$1" -e 'process.exit(process.platform === process.argv[1] && Number(process.versions.node.split(".")[0]) >= 18 ? 0 : 1)' "$PLATFORM" >/dev/null 2>&1
  }
  NODE=""
  # TREE_LEARNING_NODE_DOWNLOAD=1：测试用，不管有没有 Node 都下载一份
  if [ -z "${TREE_LEARNING_NODE_DOWNLOAD:-}" ]; then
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

  # 在线安装时 stdin 给 Bash 读了脚本，菜单要从原终端读答案。
  if [ $# -eq 0 ] && [ ! -t 0 ] && ( : </dev/tty ) 2>/dev/null; then
    "$NODE" "$source/setup.mjs" --install </dev/tty
  else
    "$NODE" "$source/setup.mjs" --install "$@"
  fi
}

main "$@"
