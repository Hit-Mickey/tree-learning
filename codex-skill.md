---
name: tree-learning
description: 用 Codex 打开、更新或关闭 Tree Learning 学习网页，在网页里开新主题、继续学习或排查启动问题。
---

# Tree Learning

用这个 Skill 所在目录的 `codex-serve.mjs` 打开网页版。默认地址是 `http://127.0.0.1:4178/`，与 Claude Code 的入口共用服务和学习记录。页面打开时先选 Codex，输入框旁可以切到 Claude Code。

用户要求打开时，运行 `node "<Skill 所在目录>/codex-serve.mjs"`。在 WSL 或 macOS 上如果找不到 `node`，先检查 `~/.tree-learning/_node/bin/node`。启动命令会尝试打开默认浏览器。把打印出来的地址告诉用户。

用户明确说了想用 Tree Learning 学什么时，可以让他在打开的首页提交主题。在本机代他提交时，用实际服务地址为 Origin，向 `POST /api/new` 发送 JSON `{"q":"用户的主题","backend":"codex"}`，再运行 `node "<Skill 所在目录>/codex-serve.mjs" <返回的 slug> --ask "<用户的主题>"`。用参数传递原文。页面打开后会自动开始回答。

更新时先问用户选 Claude Code、Codex 还是两者。macOS 和 WSL 从源码目录运行 `bash install.sh`，或用本技能目录的 `install.sh` 从发布仓库更新；原生 Windows 从新解压的源码运行 `node setup.mjs --install`。工具没有交互终端时，带上用户选定的 `--agent claude`、`--agent codex` 或 `--agent both`。

网页提示登录时，运行 `codex login status` 检查，让用户在运行服务的同一个系统里执行 `codex login`。用户要求关闭时给启动命令加 `stop`，这会关闭共用服务。
