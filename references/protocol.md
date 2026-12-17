# HappyPlay 0.5 接入协议

游戏页面负责计算规则，Node 保存当前快照并转交动作。每局一个页面，一位真人与一位 Agent 轮流操作。HTML 内联样式、脚本和素材，在游戏脚本前放一个 `<!-- HAPPYPLAY -->`。构建命令会把标记换成 SDK。直接打开成品走离线模式，使用 play.js 启动的专用地址走本地通信。

## 页面接口

```js
const game = HappyPlay({initial, apply, bot, render, status, saveKey:'my-game-v1'})
```

- initial() 返回初始快照。apply(frame, move, say) 检查当前规则和胜负后返回下一快照。两者同步执行。SDK 自动添加 revision，从 0 开始，每步加一。
- bot(frame) 同步返回合法动作字符串，或 {move,say}，仅用于离线回合。避免依赖网络。
- render(frame, busy, live) 可重复调用。仅在 !busy 且处于 human 或 round 时允许输入。live 为真时可调用 game.offline() 切到离线。在线终局或任意离线时用 game.reset() 重开。可传 rematch(previous) 返回新快照，否则使用 initial()。渲染中的按钮事件延后调用 game.play(move)，不能在初始化期间直接访问尚未赋值的 game。
- status(text) 显示当前提示或错误。通过 textContent 显示对方消息。saveKey 可选，用于离线 localStorage，规则改版时换键名。
- 快照是 JSON 对象。turn 取 human、agent、round、over。actions 为合法动作字符串数组，建议用简短字母数字编码。state 为对象，提供规则、角色、目标、局面和上次发言，避免包含隐私。整帧控制在 64 KiB 以内。

```json
{"revision":1,"turn":"agent","actions":["take1","take2"],"state":{"remaining":5,"rule":"轮流拿一或两颗，拿到最后一颗获胜"}}
```

## 多轮与文字交互

猜词、问答和其他多轮游戏默认连续玩。每轮结算返回 turn="round"、actions=["next","end"]，显示「下一轮」和「结束本局」。next 在原房间更新题目和分数，end 或达到用户约定的总轮数才返回 over。不要每轮重启房间。

- 用 game.play("input", text) 传入玩家文本（最多 500 个 Unicode 码点）。apply 的第三个参数在玩家回合是该文本，Agent 回合是 say。按当前 turn 处理，并用 textContent 显示。
- 可选传入 observe(frame)，同步返回精简对象作为 Agent 看到的 state，仅包含决策需要的信息，如当轮线索、目标和得分。不要发送多余聊天记录或谜底。页面仍用完整 state 恢复。此机制不提供访问控制。

## 本机通信

通用 Skill 优先使用 `node scripts/play.js turn` 开始等待。轮到 Agent 后用 `turn REV MOVE [SAY]` 提交并立即开始等待下一步。等待期间页面已经能收到动作。命令只提交一次，重复等待不会重发动作。可在 turn 后加 --once 缩短等待窗口。旧版的 action 和 observe 仍可单独使用。

对局期间可在同一工作目录运行 `node scripts/play.js stats`。数据只保留在房间内存中，最多记录最近 20 个已确认动作的版本号及毫秒数。read 是服务收到 Agent 回合到首次响应读盘的时间，reply 从首次响应到接收动作，包含工具调度、模型决策、进程启动等，不能单独代表模型推理。apply 从接收动作到页面回传下一帧，不含后续屏幕绘制。total 是全程耗时。未读盘直接行动时 read 和 reply 为 null。

本机脚本从工作目录 .happy-play/session.json 读取临时地址和控制凭据。不要提交这个文件或转发对局地址。请求使用 POST 和 application/json。页面对相对路径 sync 发 { "resume": true } 恢复当前快照，或者发送下一快照确认落子。watch 带 revision 等待动作，leave 退出。控制端使用独立 Bearer 凭据访问 /observe、/action 和 /stop。

observe --wait 和 turn 每条命令默认续等最多 240 秒，收到可执行的回合、终局或关闭信号即返回。observe --wait --once 每次最多约 19 秒。返回 {frame,queued,closing}，等待窗口用完时另有 waiting:true 和 next，应立即继续等待。连续 5 分钟无进展返回 paused:true，暂停本次等候，无需关闭房间。新动作开始新的等待周期。等待不会刷新 30 分钟闲置时限。frame 为 null 表示尚无页面快照。action 提交 revision、move 和最多 500 个 Unicode 码点的 say，超长返回 HTTP 400，不截断。动作排队后仍需页面确认，旧版本、越权回合、重复或非法动作返回 409。刷新页面可恢复最近已确认快照及待处理动作。续局见下文。游戏规则与页面同属信任边界，仅运行自己信任的游戏。

### 页面拒收动作

watch 的动作响应附带一次性 receipt。新版 SDK 在下一帧 sync 时回传该值。如果 apply 同步抛错，页面向 sync 发送 `{revision,receipt,reject:true}`。服务端只撤销匹配的待办并保存，保留原回合，随后 observe 返回 `rejected:true`。检查动作与发言后用同一 revision 修正，不要原样重试。旧回执返回 409。网络或存档错误不触发拒收，刷新后先读取已保存局面。

## 重开、笔记与恢复

- 人类操作、离线 bot 的 say 和在线 say 都按 Unicode 码点计数。超出 500 时页面抛出错误，在线控制接口返回 HTTP 400。错误不会消耗回合。注意终端自身可能另有限制。
- over 表示单局结束。在线 game.reset() 发送 reset:true，必须来自 over 且版本号严格加一。确实要连玩时，控制端执行 `node scripts/play.js turn --after 42`，42 换成上局终局版本。原生工具用 turn 的 after 字段。该等待忽略指定的旧终局，下一次轮到 Agent 或出现新终局就立即返回。重开后无需换地址。重开不等于自动唤醒一个已退出的模型。
- `node scripts/play.js turn --budget 240000` 或观察命令加 --budget，范围 1 至 300000 毫秒，限制命令等待阶段。进程启动、网络开销另计。短窗口结束后应继续等待，五分钟以房间内最近一次进展计。DSH/MCP 的 budget 相同。
- `node scripts/play.js scratch "第 3 轮，已排除动物"` 或 `turn --scratch "第 3 轮，室内物品" 15 q "Y|需要充电吗？"`。原生工具传 op=scratch 和 scratch 字符串，或随 turn 动作传 scratch。笔记限 2000 码点，整体替换，传空字符串清空。只记录玩家允许的简短事实，换局按需清空。默认保留到同一房间下一局。仅带控制凭据的 /scratch 和 /action 可写，/observe 返回笔记。不会注入 HTML、页面恢复帧或机器人发言。不是面向本机文件读取者的加密机制。
- CLI 默认追加明文检查点。每行保存完整帧、待处理动作和笔记，不保存端口或控制令牌。崩溃后通过相同 HTML 和 --resume 恢复到最后完整行，重新生成地址和凭据。超过 8 MiB 时压缩为最后一个检查点，不作为永久逐步录像。新建持久房间会将旧日志改名保留，--resume 只读当前 frames.ndjson。需要删除隐私数据时，关闭房间后同时清理旧日志和浏览器离线存档。
- 原生 start 可选 save=true，恢复用 start 传 resume=先前的 saveId。默认不落盘。文件包含网页源码，只恢复本人可信存档。本机持久房间对存档独占写入，存档正在使用时先关闭原房间。若进程异常退出，下一次打开会核对进程是否已退出并回收旧锁。请勿跨主机共享活动存档。
