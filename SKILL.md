---
name: tree-learning
description: 打开 Tree Learning：一个在本机网页里学东西的小程序，问一句，AI 边讲边画一张图讲给你听。用户说「/tree-learning」「/vibe-learning」（旧安装）、「打开 Tree Learning」「打开学习页」「我想学 X」「用 Tree Learning 学 X」「Tree Learning 怎么用」「更新 Tree Learning」「让 Tree Learning 能读我电脑上的文件」「Tree Learning 打不开 / 报错」「卸载 Tree Learning」时使用。
---

# Tree Learning

这个 skill 所在的文件夹（上面写的 Base directory，新装是 `~/.claude/skills/tree-learning`，升级保留原安装目录）就是整个程序。学是在浏览器的网页里学，Claude Code 只负责打开、更新、修问题。跟用户说话用中文、用大白话，不讲技术细节，除非他问。

下面的 `$TL` 指这个文件夹。Mac 和 WSL 如果没有 `node` 命令，改用 `~/.vibe-learning/_node/bin/node`；原生 Windows 用 PowerShell 和 Windows 版 `node`。不要从 WSL 混用 Windows 版 Node 和 WSL 版 Claude Code。

## 打开

- **Mac**：运行 `open -a "Tree Learning"`。从旧版升级且找不到新名字时，试 `open -a "Vibe Learning"`；都找不到就运行 `node "$TL/setup.mjs"` 重新做图标。
- **WSL**：运行 `node "$TL/serve.mjs"`。
- **原生 Windows**：在 PowerShell 运行 `node (Join-Path $TL 'serve.mjs')`。

它会在后台开好本机服务，再用默认浏览器打开首页（WSL 上用 Windows 浏览器）。如果没自动打开，把终端打印的地址告诉用户，默认是 <http://127.0.0.1:4178/>。第一次用、或者问怎么用，照下面「怎么用」讲给他。

## 我想学 X

先照「打开」把服务开起来，等 `/__vl` 有回应。下面以默认端口为例；端口改过就用实际的地址。`$question` 是用户的原话，按当前终端的规则设为一个字符串，别把原话直接拼进命令。

Mac 和 WSL：

```bash
# $body 是把 $question 正确编码成 JSON 得到的 {"q": "…"}
curl -fsS --noproxy '*' -H 'Content-Type: application/json' -H 'Origin: http://127.0.0.1:4178' -d "$body" http://127.0.0.1:4178/api/new
node "$TL/serve.mjs" "$slug" --ask "$question"
```

原生 Windows（PowerShell）：

```powershell
$base = 'http://127.0.0.1:4178'
$body = @{ q = $question } | ConvertTo-Json -Compress
$slug = (Invoke-RestMethod "$base/api/new" -Method Post -ContentType 'application/json; charset=utf-8' -Headers @{ Origin = $base } -Body $body).slug
Start-Process "$base/$slug/?ask=$([Uri]::EscapeDataString($question))"
```

`$slug` 来自开项目的响应。打开项目后页面会自己开始回答这句话；告诉用户到浏览器里看。

## 怎么用（讲给他听）

- 在首页写一句想学的东西，按回车。AI 一边讲一边画图；有先后的事，图会分几页，点「下一步」往下翻。
- 哪一段没看懂，用鼠标选中它，点「问 Claude」，问答会挂在旁边；还能在旁边接着追问，或者点开成一整页。
- 想看看自己懂没懂：鼠标移到回答上，点右上角的复述图标，用自己的话讲一遍，AI 会把他讲的画出来、帮他改对。改好的图能收进首页的「思维模型」。
- 输入框旁可以选择本机 Claude Code 里的模型和思考程度。默认沿用 Claude Code 的设置；网页会记住自己的选择，切换只影响之后发出的问题。学习记录只存在这台电脑的 `~/.vibe-learning/` 里。

## 更新

- **Mac 或 WSL**：有新版源码时，在源码目录运行 `bash install.sh`。从发布仓库更新则运行 `bash "$TL/install.sh"`；Mac 还会重做图标。
- **原生 Windows**：照 `README.md` 的 Windows 安装步骤下载并解压最新版，从新目录运行 `node .\setup.mjs --install`。不要在已安装的目录里执行这条命令来更新。

更新后重新打开首页，学习记录不动。跑完把结果告诉用户。

## 让它能读电脑上的文件

页面上的 AI 默认只读得到每个学习项目自己的文件夹。他想让它讲自己电脑上的代码、软件、设置时，先用一句话说清：打开以后它能读这台电脑上的所有文件；它也会上网查资料，网页里万一藏着骗 AI 的话，可能被骗去读私人文件。他同意了，在 `~/.vibe-learning/settings.json` 里写 `{"readAnywhere": true}`（文件已经有别的内容就只加这一项），下一次提问起生效。想关掉，删掉这一项。

## 出问题

- **首页打不开**：按「打开」里的命令运行，看终端打印的地址；可用 `node serve.mjs run` 或看数据目录里的 `server.log`。WSL 和原生 Windows 都开着时如果端口冲突，给其中一边设不同的 `VIBE_LEARNING_PORT`。
- **页面上说「找不到 claude 命令」**：在运行服务的系统里确认 `claude --version` 能用；如果 Claude Code 换了位置，从新终端重启服务。Mac 还可以用 `node "$TL/setup.mjs"` 重新做图标。
- **页面上说「没有登录」**：让他在运行服务的系统里运行 `claude`，照提示登录。
- **页面上说「连不上 Claude」**：先看终端里的 Claude Code 能不能用。代理设置改了，先用 `node serve.mjs stop` 关服务，再从设置好代理的终端打开；Mac 图标会从登录 shell 里读代理设置。
- **用量到上限**：等额度恢复再问。

## 卸载

在安装目录运行 `node serve.mjs stop`，再删掉这个安装目录。Mac 上还要移除「应用程序」里的应用和桌面上的快捷方式；从旧版升级的应用文件可能仍叫 `Vibe Learning.app`，先确认是本程序再移除。学习记录在当前环境的 `~/.vibe-learning/`，要不要删问用户。

## 改它

想改页面、回答的样子，或者换成别的 AI，在 `$TL` 里开一个 Claude Code 会话，先读 `AGENTS.md`。
