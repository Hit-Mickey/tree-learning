# Tree Learning

> 本项目基于 [Vibe Learning](https://github.com/Tasihi89/vibe-learning) 修改，详见 [更新日志](diary.md)。

想学什么，写一句话。AI 回答你的时候，会一边讲一边把背后的道理画成一张图：有哪几样东西、它们怎么连、背后是哪条规律。看懂了图，你就能自己往下推。

它在你自己的电脑上运行，支持 macOS、WSL 和原生 Windows。同一个学习项目里可以在 Claude Code 和 Codex 之间切换，两个后端共用学习记录，各用自己的本机登录。

![首页：写一句想学的](docs/images/home.png)

![一步步翻的图：每页出一个变化，讲它的话就画在旁边](docs/images/step.png)

![翻到最后，整张图连起来](docs/images/answer.png)

## 能做什么

- **每个回答一张 AI 自己画的图**。图上写真名字（术语），每个跟一句大白话。讲的是有先后的事，图会一页一页翻：每页出一个变化，讲它的那句话就画在旁边，像老师在白板上边讲边画。
- **哪段没看懂，选中它接着问**。问答挂在旁边的备注里，备注还能展开成一整页，里面再选中再问。
- **记着你一路是怎么问下来的**。左边的目录、顶上的地图，重点的页可以标颜色。
- **复述**：想看看自己是不是真懂了，用自己的话讲一遍。AI 把你讲的画出来，和正确的对比，改掉想错的地方。改好的图可以收进首页的「思维模型」。
- **学习记录存在本机**：提问用当前选中的 Claude Code 或 Codex 登录和额度。换后端后，原来的问答仍然可见，也能继续追问。

## 安装

先在要运行 Tree Learning 的系统里装好你想用的客户端：[Claude Code](https://claude.com/claude-code)、[Codex CLI](https://developers.openai.com/codex/cli)，或两者，并确认在终端能正常提问。用 WSL 时，Node 和客户端都在 **WSL 终端**里运行。安装和更新都会请你选 **Claude Code / Codex / 两者都装**，只更新所选的技能。

### macOS 或 WSL

在 Mac 终端或 WSL 终端打开源码目录，运行：

```bash
bash install.sh
```

脚本会安装手上的版本，不会从 GitHub 下载另一份。手上没有源码时，可以用下面的命令从 [Tree Learning 的 GitHub 仓库](https://github.com/Hit-Mickey/tree-learning) 在线安装或更新：

```bash
curl -fsSL https://raw.githubusercontent.com/Hit-Mickey/tree-learning/main/install.sh | bash
```

Claude Code 技能装在 `~/.claude/skills/tree-learning/`，Codex 技能装在 `~/.agents/skills/tree-learning/`。没有合适的 Node.js 时，脚本会下载一份到 `~/.tree-learning/_node/`。Mac 上会建「Tree Learning」快捷方式，WSL 上会用 Windows 浏览器打开首页。

在没有交互终端的环境里，用 `bash install.sh --agent both` 指定目标，也可以把 `both` 换成 `claude` 或 `codex`。在线安装时把命令末尾的 `| bash` 改成 `| bash -s -- --agent both` 即可。

### 原生 Windows（不用 WSL）

1. 安装 Windows 版 [Node.js](https://nodejs.org/)（推荐 22 或更新的长期支持版），以及要用的 Windows 版 Claude Code 或 Codex CLI。
2. [下载源码压缩包](https://github.com/Hit-Mickey/tree-learning/archive/refs/heads/main.zip)并解压，或使用已克隆的仓库。在含有 `setup.mjs` 的目录打开 PowerShell，运行：

   ```powershell
   node .\setup.mjs --install
   ```

按提示选择安装或更新哪些技能。无交互时可用 `node .\setup.mjs --install --agent both`（或 `claude`、`codex`）。装好会打开首页，不需要 `npm install`。

### 不安装，直接运行

如果当前环境已经有 Node.js 18 或更新版本和至少一个客户端，在仓库根目录运行 `node serve.mjs`；想打开时先选中 Codex，就运行 `node codex-serve.mjs`。两个命令打开同一个 [本机首页](http://127.0.0.1:4178/)。用 `node serve.mjs stop` 关闭，或用 `node serve.mjs run` 在前台运行、看日志。

## 怎么用

- **打开**：Claude Code 里用 `/tree-learning`，Codex 里用 `$tree-learning`。两个入口打开同一个网页，并先选中对应的后端。Mac 也可以点桌面上的「Tree Learning」。如果终端没有 `node`，可使用安装脚本准备的 `~/.tree-learning/_node/bin/node`。
- **学**：在首页写一句想学的东西，按回车。有先后的事，图会分几页，点「下一步」往下翻。
- **选后端、模型和思考程度**：首页和学习页输入框旁都能选 Claude Code 或 Codex，再选该后端支持的模型和思考档位。两者的选择分别记住。切换只影响之后发出的问题，已有回答仍在。
- **追问**：哪一段没看懂，用鼠标选中它，点「问 AI」。
- **复述**：鼠标移到回答上，点右上角的复述图标，用自己的话讲一遍。

## 要知道的

- **用的是所选客户端的登录和模型配置**。同步的是 Tree Learning 网页上的问答，不会导入 Claude Code 或 Codex 终端里的其他聊天。
- **学习记录**只在你的电脑上；两个后端的新项目都存到 `~/.tree-learning/`（原生 Windows 上是 `$HOME\.tree-learning\`）。可以用 `TREE_LEARNING_HOME` 改位置。旧目录不会自动导入或删除；需要保留旧项目时，可以先备份并把项目目录复制到新位置。WSL 和原生 Windows 的记录是分开的。
- **AI 能碰什么**：能上网查资料；只读得到每个学习项目自己的文件夹；只能往项目的 `files/` 里存东西；不能运行命令。想让它讲你电脑上的代码、软件，在 Claude Code 里说「让 Tree Learning 能读我电脑上的文件」（会先跟你说清楚风险）。
- **WSL 和原生 Windows 同时使用**：两边默认都用 4178 端口。如果端口冲突，用 `TREE_LEARNING_PORT` 给其中一边换个端口（例如 PowerShell 先运行 `$env:TREE_LEARNING_PORT = '4180'`），然后用终端打印的地址打开。

## 更新和卸载

- **更新**：可以在任一客户端里说「更新 Tree Learning」，或重跑安装命令，再选择更新 Claude Code、Codex 或两者。如果旧 Codex 网页还在 `4179` 上运行，更新前用旧安装目录里的 `codex-serve.mjs stop` 关闭它；新版本统一用 `4178`。以前两套都装过时，选「两者都装」能把两个入口一起更新。
- **卸载**：关闭服务后，只删除要移除的技能目录；Mac 可同时移除应用和桌面快捷方式。学习记录留在原处。

## 它是怎么运转的

```text
浏览器里的页面  ⇄  serve.mjs（本机服务，127.0.0.1:4178）  ⇄  Claude Code 或 Codex CLI
                         │
                  ~/.tree-learning/<项目>/：问答、资料
```

页面把问题和这一页的来龙去脉发给本机服务，服务调用所选客户端，回答边写边传回页面，页面边收边画。回答的格式和画图的规矩在 `answer-spec.md`，设计为什么是现在这样在 `docs/design.md`，改它之前先读 `AGENTS.md`。

## 协议

[MIT](LICENSE)。页面用到的开源库（marked、DOMPurify、KaTeX）和它们的协议见 [`vendor/`](vendor/README.md)。
