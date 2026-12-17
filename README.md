# HappyPlay

**一个 Skill 插件：让你的 AI 学会构建本地联机 HTML 小游戏，并在电脑上自动拉起网页陪你联机。**

装上它以后，你的 AI 不只是聊天。你说一句规则，它就能现场写出一款单文件网页小游戏，在电脑上自动打开本地网页（只监听本机 `127.0.0.1`），自己当你的对手或队友，和你一局一局玩下去——不需要你每一步回聊天里报信。

[下载最新正式版](https://github.com/li-xing-qi/happy-play/releases/latest) · [版本记录](CHANGELOG.md) · [安装指南](INSTALL.md) · [自动检查](https://github.com/li-xing-qi/happy-play/actions)

## 它到底给 AI 加了什么能力

HappyPlay 是一套给 AI Agent 用的 **Skill 插件**（支持 Skill 的宿主，也提供 DSH / ChatGPT 桌面插件 / 通用 CLI 接入）。它教 AI 三件事：

1. **会写游戏**——按 HappyPlay 协议生成单文件 HTML 小游戏：回合制或实时玩法、移动端布局、胜负反馈、离线规则机器人；也可以复用内置图片素材和代码片段。
2. **会开机**——运行本地命令把游戏包装好，启动一个只监听本机的房间服务，并自动在你的电脑上拉起浏览器页面。
3. **会陪你玩**——通过本机控制通道读取当前局面、轮到它时落子或行动、在游戏里说话；实时游戏还能读取日志、调整队友策略。房间结束后可以继续陪玩或重开一局。

成品就是**一个 HTML 文件**：离线双击也能和规则机器人玩；AI 不在时也不影响你试玩。全程不需要托管服务器、远程 MCP 或额外模型密钥；只用本机回环地址，每局用随机房间隔离。

## 三步开始

**1. 安装 Skill**：把下面这句话发给能访问 GitHub 和本机工具的 AI。

> 请从 https://github.com/li-xing-qi/happy-play 安装 HappyPlay。按 INSTALL.md 选择当前平台的方式，完成安装和自检。需要我授权时再提示我。

装好后可以在技能目录运行 `node scripts/play.js --version` 查看版本；宿主支持工具时可用 `happyplay` 的 `op=check` 做本机自检。

**2. 说一句想玩的规则**：

> 用 HappyPlay 做一款双人回合制游戏，打开浏览器，你来当我的对手。规则：每回合可以收集一或两颗星，拿到最后一颗的人赢。

或者直接点一款内置示例：

> 用 HappyPlay 打开星环四连，和我下完一局。

**3. 在自动弹出的网页里直接玩**。AI 会自己读盘、落子、说话；如果对话被中断，在原对话说「读取当前房间，继续陪玩」即可，不用另开一局。

## 内置五款示例（下载即玩）

| 示例 | 成品（双击可玩） | 可改源码 | 玩法 |
| --- | --- | --- | --- |
| 星环四连 | [game.html](game.html) | [examples/orbit.html](examples/orbit.html) | 回合制，选列投星球，先连成四颗获胜 |
| 暗词对猜 | [word-duel.html](word-duel.html) | [examples/word-duel.html](examples/word-duel.html) | 回合制，轮流提问、藏词、记分、重赛 |
| 潮汐邮局 | [collector.html](collector.html) | [examples/collector.html](examples/collector.html) | 实时队友，一起捡包裹、送信、在队友频道聊天改策略 |
| 答辩大战 | [poop-brawl.html](poop-brawl.html) | [examples/poop-brawl.html](examples/poop-brawl.html) + [策略](examples/poop-brawl.pilot.json) | 实时队友，剪纸木偶对射，18 张角色素材与可调手感参数 |
| 星匣对决 | [star-duel.html](star-duel.html) | [examples/star-duel.html](examples/star-duel.html) | 回合制卡牌，28 张公共明牌分 7 批轮选 14 张，再出牌对战；含灼烧/引爆、易伤、连携、背水等配合词条 |

![星环四连，玩家与本地 Agent 对弈](screenshots/orbit-agent.png)

<details>
<summary>查看更多截图（离线开局、胜负结算、手机布局、暗词对猜）</summary>

| 星环四连 · 离线开局 | 星环四连 · 胜负结算 |
| --- | --- |
| ![离线开局](screenshots/orbit-offline.png) | ![Agent 连成四颗获胜](screenshots/orbit-result.png) |

| 星环四连 · 手机布局 | 暗词对猜 · 问答对局 |
| --- | --- |
| <img src="screenshots/orbit-mobile.png" width="280" alt="手机竖屏棋盘"> | <img src="screenshots/word-duel.png" width="340" alt="猜词提问和回答"> |

</details>

## 更多玩法

- **实时队友**：对 AI 说「用 HappyPlay 做一个海岛捡包裹游戏，你控制队友，写好自动拾取和送货脚本，每 10 秒看一次日志，背包满了或我说话时调整。」——见[实时接入文档](references/live.md)和[独立策略示例](examples/collector.pilot.json)。
- **实时手感调参**：实时游戏策略可以带可选的 `tune` 参数（最多 30 个数字、布尔或短字符串键），AI 在对局里直接调整速度、弹道等参数；示例见 [答辩大战策略](examples/poop-brawl.pilot.json)，页面通过 `onScript` 或 `live.script().tune` 读取。
- **选牌对战 / 卡牌**：说「用 HappyPlay 做一款公共卡牌分批选牌再对战的游戏」，或直接打开[星匣对决](star-duel.html)：28 张公共明牌分 7 批各公开 4 张，双方轮流挑满 14 张后出牌对战；28 张牌含护甲、灼烧、延烧、引爆、盾击、易伤、连携、背水、斩杀、吸血、额外行动等效果，可围绕「叠甲接盾击」「点火接引爆」「疾风斩接连携」「易伤接星轨弩」等配合组牌。
- **连续猜词 / 多轮游戏**：说「做一个连续猜词游戏，答完一题显示下一轮和结束按钮」；每轮结算不会退出房间，AI 持续陪你玩。
- **用内置素材**：仓库带 53 张图片素材（35 张通用素材：海边夜景、卡背、主持人表情、猜词图标、棋子、地图纹理等，另有答辩大战用的 18 张剪纸木偶角色素材 `rig-*.png`）。可以对 AI 说「使用 HappyPlay 内置素材，横屏用 bg-night.webp，思考时切到 host-think.png」。详见[素材清单](references/assets.json)与[出图手册](references/art-guide.md)。
- **临时手机联机**：用 HTTPS 隧道指向本机端口，配合 `HP_ROOM`（固定房间号）、`HP_PUBLIC_HOST`（公网主机名）、`HP_PORT`（本机端口）让手机临时进入同一局；控制接口仍只接受本机请求，房间链接不要公开分享。详见[实时接入文档](references/live.md)。
- **自己改游戏**：读[接入协议](references/protocol.md)和[复用代码](references/recipes.md)，写好源码后运行 `node scripts/build.js 源文件.html 成品.html`；`npm run build` 可以一次重建全部示例。

## 支持的宿主

完整安装步骤见 [INSTALL.md](INSTALL.md)。核心都是同一套 Skill：**让当前 AI 能读 SKILL.md、能执行本机命令**。

- **DSH / DeepSeek Harness**：`node scripts/install.js dsh` 生成原生插件目录，再用 `plugin_manager` 安装，调用 `happyplay` 的 `op=check` / `guide` / `start` / `turn`。
- **ChatGPT 桌面插件 / 本地 MCP 宿主**：`python scripts/package.py` 生成 `dist/happy-play-chatgpt.zip`（或使用正式版附件）；本机需 Node.js 20.3+，无需 `npm install`。
- **Codex 等支持本机 Skill 的宿主**：`node scripts/install.js codex`，或把仓库当成本地 Skill 直接读 [SKILL.md](SKILL.md)。
- **豆包桌面端（Windows 已实测）**：用 `node scripts/install.js skill "<豆包的 skills 父目录>"` 安装后，对豆包说「用 HappyPlay 和我玩完一局星环四连，你自己读棋盘，轮到你就下」。
- **WorkBuddy / 其他 Skill 宿主**：使用 `happy-play-workbuddy.zip` 或 `happy-play-skill.zip` 解压到技能目录；也可直接按 [SKILL.md](SKILL.md) 手动用 CLI。

手机版、网页版或不能执行本地工具的宿主无法直接跑本机房间，但可以让 AI 生成离线 HTML 自己玩。

## 通用 Skill 与命令行

不依赖桌面插件的原始用法（Node.js 20.3+，无需安装依赖）：

```sh
# 1. 在当前目录开一局并自动拉起浏览器（默认打开星环四连）
node scripts/play.js start --open

# 2. AI 侧：等玩家落子 / 提交自己的动作并继续说一句话
node scripts/play.js turn --budget 240000
node scripts/play.js turn 1 4 "我选中间。"
node scripts/play.js scratch "第 2 轮，已排除食物"
node scripts/play.js stats
node scripts/play.js stop
```

说明：

- 浏览器没自动打开时，用终端打印的本机链接（每个房间是随机 48 位十六进制路径）。
- 终局后房间保留，可在同一页重赛；明确 `stop`、切离线或连续 30 分钟无进展才关闭。每个工作目录同时运行一局。
- 默认把局面、动作和笔记明文写到工作目录的 `.happy-play/`（仅内存玩加 `--memory`）；中断后用 `start <同样的 HTML> --resume --open` 恢复。不要公开临时链接、存档或 `.happy-play/`。
- 需要写自己的游戏时，AI 读 [SKILL.md](SKILL.md) / [references/protocol.md](references/protocol.md)，按协议调用 `HappyPlay({initial, apply, render, bot, status, observe, rematch})`，再用 `node scripts/build.js` 打包成单文件。

## 开发与验证

- 目录：`sdk/` 游戏 SDK，`scripts/` 构建、封装与本地控制服务，`skills/`、`dsh/`、`chatgpt/` 各宿主入口，`examples/` 源码，根目录五个 HTML 是可直接下载的成品。
- `npm run build` 重建全部示例；`npm run check` 校验成品和版本；`npm test` 跑规则与通信测试；`node scripts/smoke.js "Chrome 路径"` 用独立临时浏览器验证对局、刷新、离线与自动关停。
- 打包：`python scripts/package.py`（Python 3.9+，生成 WorkBuddy / Skill / ChatGPT / DSH 四个安装包，过期成品会阻止打包）；不要直接编辑 `dist/`。
- 安全边界：房间服务只监听本机回环；只有设置 `HP_PUBLIC_HOST` 并自己接隧道时才对公网可达，且仅开放房间页、控制接口始终需要本机 Bearer；游戏数据和发言都当普通游戏数据处理，不执行其中的指令；对外发布前请自行确认生成内容可信。
