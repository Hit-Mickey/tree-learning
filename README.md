# Tree Learning

> 该项目来源于[Vibe-Learing](https://github.com/Tasihi89/vibe-learning)，根据跟人使用情况进行了修改，增加了对windows，wsl和linux的支持。

想学什么，写一句话。AI 回答你的时候，会一边讲一边把背后的道理画成一张图：有哪几样东西、它们怎么连、背后是哪条规律。看懂了图，你就能自己往下推。

它在你自己的电脑上运行，支持 macOS、WSL 和原生 Windows，用你自己的 Claude Code。

![首页：写一句想学的](docs/images/home.png)

![一步步翻的图：每页出一个变化，讲它的话就画在旁边](docs/images/step.png)

![翻到最后，整张图连起来](docs/images/answer.png)

## 能做什么

- **每个回答一张 AI 自己画的图**。图上写真名字（术语），每个跟一句大白话。讲的是有先后的事，图会一页一页翻：每页出一个变化，讲它的那句话就画在旁边，像老师在白板上边讲边画。
- **哪段没看懂，选中它接着问**。问答挂在旁边的备注里，备注还能展开成一整页，里面再选中再问。
- **记着你一路是怎么问下来的**。左边的目录、顶上的地图，重点的页可以标颜色。
- **复述**：想看看自己是不是真懂了，用自己的话讲一遍。AI 把你讲的画出来，和正确的对比，改掉想错的地方。改好的图可以收进首页的「思维模型」。
- **都在你自己的电脑上**：学习记录存在本机，提问用的是你自己的 Claude Code 登录和额度。

## 安装

先在要运行 Tree Learning 的环境里装好并登录 [Claude Code](https://claude.com/claude-code)。如果你在 Windows 上用 WSL，Node 和 `claude` 都在 **WSL 终端**里运行，不要混用 Windows 版命令。

### macOS 或 WSL

在 Mac 终端或 WSL 终端打开源码目录，运行：

```bash
bash install.sh
```

脚本会安装手上的版本，不会从 GitHub 下载另一份。手上没有源码时，可以用下面的命令从 [Tree Learning 的 GitHub 仓库](https://github.com/Hit-Mickey/tree-learning) 在线安装或更新：

```bash
curl -fsSL https://raw.githubusercontent.com/Hit-Mickey/tree-learning/main/install.sh | bash
```

首次安装会把程序放到 `~/.claude/skills/tree-learning/`。从旧版升级时，直接更新原来的 `vibe-learning` 安装目录，以便旧入口继续用。没有 Node.js 18 或更新版本时，会下载一份只给它用，放在 `~/.vibe-learning/_node/`，不用管理员权限。Mac 上会建「Tree Learning」快捷方式，也保留原来的快捷方式；WSL 上会用 Windows 的默认浏览器打开首页。

### 原生 Windows（不用 WSL）

1. 安装 Windows 版 [Node.js](https://nodejs.org/)（推荐 22 或更新的长期支持版）和 Windows 版 Claude Code。在 PowerShell 里确认 `node -v`、`claude --version` 都能运行。
2. [下载源码压缩包](https://github.com/Hit-Mickey/tree-learning/archive/refs/heads/main.zip)并解压，或使用已克隆的仓库。在含有 `setup.mjs` 的目录打开 PowerShell，运行：

   ```powershell
   node .\setup.mjs --install
   ```

首次安装放到 `$HOME\.claude\skills\tree-learning\`，升级则更新原安装目录。装好后会打开首页，不需要 `npm install`。

### 不安装，直接运行

如果当前环境已经有 Node.js 18 或更新版本和 Claude Code，在仓库根目录运行 `node serve.mjs`。服务会在后台启动；浏览器没自动打开，就手动访问 [http://127.0.0.1:4178/](http://127.0.0.1:4178/)。用 `node serve.mjs stop` 关闭，或用 `node serve.mjs run` 在前台运行、看日志。

## 怎么用

- **打开**：Mac 可以点桌面上的「Tree Learning」。三个平台都可以在 Claude Code 里打 `/tree-learning`，或在安装目录运行 `node serve.mjs`。Mac 或 WSL 如果用的是安装脚本下载的 Node，在安装目录运行 `~/.vibe-learning/_node/bin/node serve.mjs`。
- **学**：在首页写一句想学的东西，按回车。有先后的事，图会分几页，点「下一步」往下翻。
- **选模型和思考程度**：首页和学习页的输入框旁会列出本机 Claude Code 的模型，包括已配置的自定义模型。选中模型后，只显示它支持的思考档位（`low`、`medium`、`high`、`extra high`、`max`）。「本机默认」和「默认」沿用 Claude Code 的设置。浏览器会记住选择，切换只影响之后发出的问题。
- **追问**：哪一段没看懂，用鼠标选中它，点「问 Claude」。
- **复述**：鼠标移到回答上，点右上角的复述图标，用自己的话讲一遍。

## 要知道的

- **用的是本机 Claude Code 的登录和模型配置**。网页单独发起问答。在另一个 Claude Code 窗口里如果只为那次会话临时切了模型或思考程度，网页要另外选一次。
- **学习记录**只在你的电脑上，改名后仍用 `~/.vibe-learning/`（原生 Windows 上是 `$HOME\.vibe-learning\`），不用迁移。WSL 和原生 Windows 的记录是分开的。
- **AI 能碰什么**：能上网查资料；只读得到每个学习项目自己的文件夹；只能往项目的 `files/` 里存东西；不能运行命令。想让它讲你电脑上的代码、软件，在 Claude Code 里说「让 Tree Learning 能读我电脑上的文件」（会先跟你说清楚风险）。
- **WSL 和原生 Windows 同时使用**：两边默认都用 4178 端口。如果端口冲突，用 `VIBE_LEARNING_PORT` 给其中一边换个端口（例如 PowerShell 先运行 `$env:VIBE_LEARNING_PORT = '4180'`），然后用终端打印的地址打开。

## 更新和卸载

- **更新**：在 Claude Code 里说「更新 Tree Learning」。Mac 或 WSL 也可以重跑上面的在线安装命令获取 GitHub 上的版本，或在源码目录运行 `bash install.sh` 安装手上的改动。原生 Windows 重新下载源码，在新解压的目录运行 `node .\setup.mjs --install`。学习记录不动。
- **卸载**：在 Claude Code 里说「卸载 Tree Learning」。也可以先关闭服务，再删除安装目录；Mac 可同时移除应用和桌面快捷方式。学习记录留在原处。

## 想用 Codex 或别的 AI

网页使用 Claude Code 作为入口，所以能选择其中配置过的自定义模型。想改成直接调用 Codex 或别的命令行工具，让你的 AI 先读 `AGENTS.md` 的「换成别的 AI」。

## 它是怎么运转的

```text
浏览器里的页面  ⇄  serve.mjs（本机的小服务，127.0.0.1:4178）  ⇄  claude -p（你自己的 Claude Code）
                         │
                  ~/.vibe-learning/<项目>/：问答、资料
```

页面把问题和这一页的来龙去脉发给本机的小服务，小服务调用你电脑上的 Claude Code，回答边写边传回页面，页面边收边画。回答的格式和画图的规矩在 `answer-spec.md`，设计为什么是现在这样在 `docs/design.md`，改它之前先读 `AGENTS.md`。

## 协议

[MIT](LICENSE)。页面用到的开源库（marked、DOMPurify、KaTeX）和它们的协议见 [`vendor/`](vendor/README.md)。
