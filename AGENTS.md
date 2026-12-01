# Tree Learning：给维护它的 AI 看

新开一个会话，先读这一页：产品是什么、怎么运转、改东西要守的规矩。在这个目录里开会话，Claude Code 会自动读到它（`CLAUDE.md` 引用了它），Codex 也会读。给人看的说明在 `README.md`；页面和回答为什么是现在这样，在 `docs/design.md`。

**本机如果有 `local/` 文件夹**（不进 git），里面是维护者自己的笔记，先读 `local/NOTES.md`，它补充、也优先于这一页。

学习者用中文，回复也用中文，用大白话，少用缩写和行话。

## 一分钟了解

一个在自己电脑上运行的学习小产品。学习者在首页写一句想学的，AI 回答，每个回答配一张 AI 自己画的图（SVG），帮他在脑子里搭起模型；讲的是有先后的事，这张图分几页亮出来，边讲边画：每页出一个变化，讲它的话就画在图里、挨着它（`answer-spec.md`「一步步翻」）。回答里哪段没懂，选中它接着问，问答挂在旁边的备注里，备注还能展开成整页；左边的目录、顶上的地图记着一路是怎么问下来的。想检查自己懂没懂，点白框右上角的图标开一页复述，用自己的话讲，AI 把他讲的模型画出来、和正确的对比、改正；改好的图可以收进首页的「思维模型」。

```text
浏览器里的页面  ⇄  serve.mjs（本机服务，127.0.0.1:4178）  ⇄  Claude Code 或 Codex CLI（学习者自己的登录和额度）
                         │
                  ~/.tree-learning/<项目>/：topic.json、data/qa/<id>.json、files/
```

- **装和更新**：macOS 和 WSL 在源码目录运行 `bash install.sh`，原生 Windows 运行 `node setup.mjs --install`，都询问 Claude Code、Codex 或两者。非交互时带 `--agent claude`、`--agent codex` 或 `--agent both`。Claude Code 进 `~/.claude/skills/tree-learning/`，Codex 进 `~/.agents/skills/tree-learning/`。没有合适的 Node 时 Bash 会下载到 `~/.tree-learning/_node/`。
- **打开**：Claude Code 的 `/tree-learning` 走 `serve.mjs`，Codex 的 `$tree-learning` 走 `codex-serve.mjs`。两个入口只影响打开时先选哪个后端，都通向 `http://127.0.0.1:4178/`。Mac 可点应用图标；WSL 把地址交给 Windows 浏览器。服务只绑定本机。
- **开新项目**：首页写一句话 → `POST /api/new` 建好 `<项目>/topic.json`（带 `preparing`）→ 页面跳到项目，自己开始回答这句话。同时服务在后台（`prepareTopic`）照 `topic-spec.md` 让 AI 起标题、写底稿、找资料、想几个接着问的问题，写回 `topic.json`；页面发现它变了，不刷新就换上新标题。开题和第一问都用在首页提交时选的模型和思考程度。
- **提问**：`template.html` 里的 `buildPrompt()` 把材料拼成一条消息：学习者是谁、项目、资料在哪、底稿、`answer-spec.md` 全文、这一页是怎么一路长出来的、这一页最近 5 个问答、是不是在备注卡片里问的、问题本身。发到 `api/ask`，`runAgent()` 根据请求选择 Claude Code 或 Codex。各自的模型和思考程度从本机客户端读取，默认沿用它的设置。回答是一行一个 JSON（文字块、图块），服务边收边转给页面，页面边收边画，写完存成 `data/qa/<id>.json`。
- **AI 能碰什么**：能上网查；默认只读得到这个项目的文件夹和 `sources` 里写的路径（数据目录的 `settings.json` 里 `readAnywhere: true` 时整台电脑都读得到）；只能往项目的 `files/` 里写；不能运行命令。见 `serve.mjs` 的 `CLAUDE_TOOLS`。
- **页面自己更新**：开着的页面每两秒问一次 `api/rev`。`template.html`、`home.html`、`answer-spec.md` 改了就刷新；`topic.json` 变了就重新取项目信息。

## 后端和共享记录

`codex-agent.mjs` 用 App Server 接收流式回答和模型选项，`codex-files.mjs` 限定网页里的读写资料工具。两套后端用同一个网页、服务和学习记录。打开另一种技能不迁移客户端的聊天，而是读取 Tree Learning 原来的项目。项目统一读写 `~/.tree-learning/` 或 `TREE_LEARNING_HOME` 指定的位置，见 `schema.md`。真实提问要先征得学习者同意，用临时数据。

## 换成别的 AI

`serve.mjs` 的 `startClaudeAgent()` 用 `claude -p` 生成回答：输入是一段文字（提示词），输出要边写边交出文字（`onDelta`），查资料时报个状态（`onStatus`），最后给出全文。加别的命令行 AI 时，在 `runAgent()` 接入生成回答的函数和对应的模型菜单，再照 `CLAUDE_TOOLS` 的意思给它同样的权限（能上网、只读项目文件夹、只写 `files/`、不能运行命令）。画图的质量要实际问几个问题看看，回答格式在 `answer-spec.md`。

## 文件

| 文件 | 用途 |
| --- | --- |
| `SKILL.md`、`codex-skill.md` | 两种技能入口；安装时 Codex 的说明也会存成 `SKILL.md` |
| `install.sh` | macOS 和 WSL 的安装、更新：准备源码和 Node，从终端把选择交给 `setup.mjs` |
| `setup.mjs` | 询问并更新所选技能、检查对应客户端、打开首页；Mac 还做图标和桌面快捷方式 |
| `platform.mjs` | 各平台的数据目录、浏览器入口、客户端命令和 Chrome 路径 |
| `codex-serve.mjs` | Codex 技能入口，打开同一服务并预选 Codex |
| `claude-models.mjs` | 从本机 Claude Code 读取模型菜单和支持的思考程度，校验网页提交的选择 |
| `serve.mjs` | 本机服务，也是命令行：`node serve.mjs` 打开首页，`node serve.mjs <项目>` 打开某个项目，`stop` 关掉，`run` 前台运行。首页、开新项目（后台开题）、学习页、存取问答、提问都在这里 |
| `render.mjs` | 现场把 `topic.json` 和回答格式填进 `template.html`；首页的项目列表；检查一个项目的数据格式 |
| `template.html` | 学习页，所有项目共用，不为某个项目改它。AI 画的 SVG 在这里清理（去掉脚本和外部资源、给 id 加前缀）后放进页面 |
| `home.html` | 首页：开新项目、学过的项目、收进来的思维模型 |
| `model-picker.html` | 首页和学习页共用的模型和思考程度菜单；浏览器记住选择，选项由 `render.mjs` 填进去 |
| `answer-spec.md` | 回答格式：页面上的 AI 每次都照它答 |
| `topic-spec.md` | 开题：新项目建好后，后台的 AI 照它起标题、写底稿、想接着问的问题 |
| `schema.md` | 数据目录、`topic.json`、`data/qa/` 的格式 |
| `check.mjs` | `node check.mjs <项目目录>`：查数据格式，再用无头 Chrome 打开学习页，宽屏、中等窗口、大屏、手机各一次，把各项交互都点一遍 |
| `e2e.mjs` | `node e2e.mjs <服务地址> <一句话> <截图目录>`：用 Chrome 调试协议按真实时间走一遍「首页写一句话 → 跳进新项目 → 等回答写完」，会真的花一次回答的额度 |
| `tests/platform.test.mjs` | `node --test tests/platform.test.mjs`：安装、选择性更新、共用服务和换后端续问，全用临时数据和替身客户端 |
| `mac/make-app.mjs` | `node mac/make-app.mjs [文件夹]`：做「Tree Learning.app」，点它等于运行 `node serve.mjs`。应用里记着 node、这个文件夹的位置和做的时候的 PATH；每次打开从登录 shell 里取代理设置；更新时保留同名应用的路径，让已有快捷方式继续用 |
| `mac/icon.svg`、`mac/icon.icns` | 应用的图标。改了 `icon.svg`，用无头 Chrome 截成 1024 的透明 PNG，`sips` 缩成各个尺寸，`iconutil` 生成 `icon.icns`。图里不要自带阴影，系统会加 |
| `vendor/` | 页面用的开源库（marked、DOMPurify、KaTeX），服务从 `/_vendor/` 发给页面，不从 CDN 取 |
| `docs/design.md` | 设计记录 |
| `docs/learning-science.md` | 设计背后的研究证据 |
| `docs/images/` | `README.md` 里的截图 |

服务默认在 `127.0.0.1:4178`（`TREE_LEARNING_PORT` 可改），数据目录是当前环境的 `~/.tree-learning/`（`TREE_LEARNING_HOME` 可改），见 `schema.md`。`serve.mjs`、`render.mjs`、`platform.mjs` 或 `claude-models.mjs` 改过以后再运行 `node serve.mjs`，会自动重启服务；`template.html`、`home.html`、`answer-spec.md` 改了不用重启，开着的页面两秒内自己刷新。

## 改东西

- 对页面有意见，改 `template.html`；要改回答格式，改 `answer-spec.md`；改了数据结构，同时改 `schema.md`。改完对每个项目跑 `check.mjs`，有新交互就在 `check.mjs` 里加一项检查，并确认改之前的版本过不了这项检查。
- 想要的是少。加功能前先问学习者；页面上不放操作说明类的文字。`docs/design.md` 里记着试过、去掉了的东西。
- 回答格式和发给 AI 的材料里，不写要不要读文件、要不要上网查，让它自己安排。
- 改了 `serve.mjs`、`render.mjs`、`platform.mjs` 或 `claude-models.mjs`，如果当前环境的服务正开着（`curl --noproxy '*' 127.0.0.1:4178/__tl` 有回应、`code` 和现在的文件对不上），改完从原来的环境和数据目录再运行一次 `node serve.mjs`，Mac 也可以用 `open -a "Tree Learning"`。启动器发现代码变了会自己重启。页面会自己刷新，服务不会。
- 只在本地提交 git，推送前问学习者。提交说明、代码注释、文档会公开，不写学习者个人的事和他的原话。
- 定下来的设计决定，写进 `docs/design.md`，写清原因。

## 数据

- 学习者的问答和资料，不改不删，除非他要求。改数据前先看清 `data/qa/` 里有哪些文件、各是什么时候写的，他可能刚在页面上问过。
- 他对回答不满意（看不懂、太简略、太白话）：先找 `answer-spec.md` 里是哪一条让回答变成这样，改它。要重画已有的回答时，先把项目的 `data/` 和 `topic.json` 复制到数据目录下的 `_backup/<日期时间>-<项目>/`，再按新格式改写 `blocks`，问题和时间不动。
- 重画被备注引用过的回答：别的问答的 `anchor.text` 是在这个回答里选中的原文，页面靠它找位置。重画后要在新回答里挑对应的那一段，改掉 `anchor` 的 `text`、`start`、`end`，再用 `check.mjs` 确认备注还对得上。

## 测试

- 截图只看得到静态画面，滚动、溢出、图有没有画出来靠 `check.mjs`。看效果用无头 Chrome 截图：`"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless=new --screenshot=<文件> --window-size=1500,1000 --virtual-time-budget=6000 <地址>`。
- 要测真实的提问、开题，先问学习者，再另起一个服务，用临时的数据目录和端口（`TREE_LEARNING_HOME=<临时目录> TREE_LEARNING_PORT=4188 node serve.mjs run`），测完删掉，别动学习者真实的数据。关这个测试服务用同样的数据目录和端口运行 `node serve.mjs stop`，不要用 `pkill -f "serve.mjs run"`：学习者自己的服务也是这条命令，会被一起关掉。
- 测安装和服务：`node --test tests/platform.test.mjs`（也可用 `npm test`），不会碰真的学习记录或消耗额度。测试浏览器时用 `node check.mjs <项目目录>`；如果没自动找到 Chrome，用 `CHROME` 指定和 Node 同一系统的 Chrome 可执行文件。
- 单测 Bash 安装脚本：`TREE_LEARNING_SOURCE=<本地文件夹> TREE_LEARNING_DIR=<临时目录>/skill TREE_LEARNING_HOME=<临时目录>/data TREE_LEARNING_APP_DIR=<临时目录>/apps TREE_LEARNING_DESKTOP=<临时目录>/desktop TREE_LEARNING_NO_OPEN=1 bash install.sh --agent claude`，不碰真的「应用程序」、桌面和 skill。
- 在 Claude Code 的 Bash 里测服务时，`curl` 加 `--noproxy '*'`，不然本机请求可能被转给代理。
