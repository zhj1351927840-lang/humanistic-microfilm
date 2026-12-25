<div align="right">
  <strong>简体中文</strong> · <a href="README.en.md">English</a>
</div>

<p align="center">
  <img src="docs/assets/hero.jpg" alt="humanistic-microfilm — 会自己进化的 AI 电影导演与片场排演系统" width="100%">
</p>

<h1 align="center">humanistic-microfilm</h1>

<p align="center">
  <strong>把整座电影片场、物理排演引擎，和一个会自己长记性的片场大脑，压进 42 行入口。</strong>
</p>

<p align="center">
  <a href="https://agentskills.io"><img src="https://img.shields.io/badge/Agent_Skill-agentskills.io-1f2328?style=flat-square" alt="Agent Skill"></a>
  <a href="skills/humanistic-microfilm/SKILL.md"><img src="https://img.shields.io/badge/SKILL.md-42_lines-2d333b?style=flat-square" alt="SKILL.md 42 lines"></a>
  <a href="skills/humanistic-microfilm/references/lessons.jsonl"><img src="https://img.shields.io/badge/Self--Evolving_Memory-74_verified_lessons-b5543c?style=flat-square" alt="74 Verified Lessons"></a>
  <a href="#开拍前把账算穿14-个零依赖排演与取证脚本"><img src="https://img.shields.io/badge/Node_22_CLI-14_zero--dep_tools-255c6e?style=flat-square" alt="14 Zero-Dep Tools"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT_%2B_CC_BY_4.0-57606a?style=flat-square" alt="MIT + CC BY 4.0"></a>
</p>

<p align="center">
  全平台适配：<strong>Trae / Trae CN · Qoder / 通义灵码 · CodeBuddy · Kimi Code · Qwen Code · OpenClaw · Claude Code · Codex · Antigravity · Cursor · Gemini CLI</strong>。<br>
  从几十部真实 AI 短片与动画的逐帧实战里磨出来：不堆三万字废话，不靠抽卡碰运气，开拍前先算清空间与退路，拍完自动沉淀经验、遇反例自己推翻自己。模型无关，兼容即梦 Seedance、可灵、通义万相、海螺、Runway、Veo 等国内外视频与语音引擎。
</p>

---

## 为什么这套 Skill 和市面上的 AI 短片模板不在一个维度

市面上 99% 的 AI 视频 Skill，本质都是一份静态 Prompt 说明书：把「电影感光影、浅景深、极致情绪、神反转」堆成几万字塞进上下文，然后祈祷模型抽卡中奖。

真正下场拍过十部以上多镜头短片的人都知道，真正毁掉片子的从来不是形容词不够华丽，而是这四件事：

1. **Agent 拍完就忘，每部片重踩一遍相同的血坑。** 这部片刚踩明白「多机位续拍传前段 MP4 会 100% 整轨串音」「写进提示词的拟声词会被演员开口念出来」「FFmpeg `asplit` 接串行 `acrossfade` 会把尾段配乐悄悄截掉 23 秒」，换个新对话，Agent 照样再犯一遍。
2. **纸上吹得天花乱坠，开拍才发现物理不成立。** 镜头烧完额度才发现两人隔柱互不相见、5.6 秒根本塞不下两句台词加一个动作、两镜单看都有备用素材，主条一废合在一起却在第 24 到 47 帧撞车。
3. **重型规则轰炸把模型训傻了。** 用户只想精修一句台词，Skill 却把全套制片流程和几十条教条糊进上下文，写出来的对白像两个客服轮流复述中心思想。
4. **带着导演阐述自审自夸。** AI 盯着自己写的提示词说「情绪到位、完美交付」，压根没发现模型在段内偷偷自切了镜头、换了道具材质、或者把嘴型和尾音错开了半秒。

**`humanistic-microfilm` 用四件真家伙直接打穿这四个死穴：**

| 杀手锏 | 具体靠什么实现（全部可跑、可查、零水分） |
| :--- | :--- |
| **01 · 活的片场大脑** | `lessons.mjs`（97 行原生代码）+ 版本化 `lessons.jsonl`。拍前按阶段自动召回，拍后与收到反馈自动沉淀，新片撞出反例自己把 `v1` 升到 `v2`、`v3` 或停用旧规。**仓库开箱自带 74 条实片核实经验（80 条演进记录）。** |
| **02 · 42 行极简入口 + 按节路由** | [SKILL.md](skills/humanistic-microfilm/SKILL.md) 死守 42 行，14 篇电影工业手记通过 `guide.mjs` 按问题精准取节。单句改词零工具开销，复杂多镜才展开对应片场科室。 |
| **03 · 零额度物理排演与精准渲染引擎** | 14 个零依赖 Node 22 CLI（3,000+ 行纯原生代码，零 `npm install`）。开拍前跑 3D 视锥遮挡 SVG、30 组快慢交错手位压测、单条失手备用帧回溯求解、双屏展厅观看窗口求解，并支持 Code2Video 确定性逐帧代码渲染与独立验帧。 |
| **04 · 盲审隔离 + 逐帧与字节级取证** | 一键剥离导演阐述输出匿名看听包（`screening_pack.mjs`），盲审初判前强制隔离历史经验库；`review_media.mjs` 逐刀查隐藏 AI 自切、局部亮度静帧、LUFS/dBTP、MP4 `faststart` 与原音轨字节级 `sha256` 无损比对，未 1x 常速完整听看绝不签发「确认交付版」。 |

---

## 核心王牌：自动沉淀经验，越拍越狠的自进化系统

普通 Skill 写完那天就是它的天花板。**这套 Skill 装进你的工作区那天，只是它的起点。**

它把「拍前召回 → 实制验证 → 拍后自动沉淀 → 遇反例推翻旧规 → 盲审强制隔离」直接写进了 Agent 的工作主循环：

### 不用你反复叮嘱“记住”，它自己完成闭环

- **拍前按阶段精准召回**：第一场戏成形后，进画面、生成、剪辑、声音或审片前，Agent 只拉取当前环节的有效经验（`node scripts/lessons.mjs list 画面 剪辑`）。只看跟眼前有关的坑，绝不往上下文里倒垃圾。
- **收尾与收到反馈后自动写入**：每部片收尾、阶段复盘，或者你直接提一句「这里嘴型对不上」「雪地字幕太浅看不清」，Agent 在回复你之前，就会把能经得起复核的规律匿名提炼，经 `scripts/lessons.mjs save` 写入本地 `references/lessons.jsonl`，并强制回读确认落盘。
- **每条经验自带失效边界**：每条记录强制包含 8 个字段——`主题`、`阶段`、`状态`、`适用`、`发现`、`下次`、`例外`、`依据`。逼着 Agent 写清「什么时候**不要**套用」，防止某部片的偶然现象变成死教条。

### 看它怎么自己推翻自己：仓库里真实发生过的三条进化史

`references/lessons.jsonl` 是仅追加的版本化日志，完整保留 `待验证` → `已核实` → `已停用` 生命周期。新片一旦跑出反例，Agent 不篡改历史，而是沿原主题把版本从 `v1` 推进到 `v2`、`v3`，精确收窄条件或直接淘汰旧法。

以下三条全部原样存在本仓库中，装完即可运行 `node scripts/lessons.mjs history` 现场回放：

#### 案例 1 · 纯音效拟声词（`v1 → v2`，三天后被新片反例直接推翻）

| 版本 | 日期 | 片场真实发生了什么 | 系统如何自我进化 |
| :--- | :--- | :--- | :--- |
| **v1** | 2026-12-22 | 提示词给鼓声拟声词加了中文引号，原生有声模型让演员直接开口把拟声词念了出来。 | 自动沉淀 `v1`：纯音效不要加引号，写明乐器与动作发声来源。 |
| **v2** | 2026-12-25 | 三天后新片里的爆响拟声词**没有加引号**，5.45 秒处照样被演员开口念了出来。 | 沿原主题自动升级 `v2`：**彻底省略纯音效拟声词**，只写物理发声源与角色闭口反应。 |

#### 案例 2 · 前段 MP4 + 首帧图双锁音画（`v1 → v2`，7 小时内精准划出雷区边界）

| 版本 | 时间 | 片场真实发生了什么 | 系统如何自我进化 |
| :--- | :--- | :--- | :--- |
| **v1** | 12-24 04:28 | 跨段续拍时双传前段 `<20MB` 成品视频 + 首帧锚点图，稳住了同一男中音旁白声线与实景光线。 | 标为 `已核实`，纳入续拍经验。 |
| **v2** | 12-24 11:42 | 7 小时后在五段多角色短片里撞出反例：把双锁用到换景空镜和重复口播段时，模型把参考 MP4 原音轨整段照搬覆盖到新视频上。 | 自动修订为 `v2`：将适用范围收窄为「仅同场同机位顺叙且新台词完全独立时双锁」，其余情况一律退回纯首帧静图参考，取件必听音轨查串音。 |

#### 案例 3 · 替轨对白正面口型对齐（`v1 → v2 → v3`，跟着真实观众反馈连升三代）

- **v1**：分离音频按句剪入，实测波形相关性高达 `0.997`。
- **v2**：观众直接指出「画面嘴型对不上」，系统立刻推翻“只看波形相关性”的误判，升级为按擦音、闭唇、圆唇、元音峰值和收口逐帧标注。
- **v3**：观众再次指出逐帧局部改嘴仍显僵硬，系统进化到 `v3`：保留确认音轨，从同镜头造型帧重拍同词表演，取自然闭唇与开口帧对齐原声，并在换气瞬间切回原镜。

### 97 行原生代码的硬核工程护栏（`scripts/lessons.mjs`）

让 Agent 自己改写记忆库，最怕写脏、并发覆盖、或者把私密信息写进仓库。作者用 97 行零依赖 Node 代码做了四道底线保护（配有独立自动化单测 `tests/lessons.test.mjs`）：

- **乐观锁 + 原子落盘**：每批写入强校验当前版本号（版本漂移整批拒绝不留半残数据），通过 `openSync(tmp, 'wx')` 独占锁、`fsyncSync` 刷盘和原子 `renameSync` 提交，提交完立刻回读全表核对一致性。
- **天然幂等**：重复提交一模一样的观察自动识别跳过（`跳过重复`），绝不刷垃圾版本。
- **写入层隐私与凭据硬拦截**：正则兜底直接拒收任何带 `http(s)://`、绝对路径、邮箱、`Bearer`/`sk-` 令牌、`api_key`/`cookie`/`password`/`密钥` 的条目，确保经验库永远只留干净的匿名工艺规律。
- **盲审防污染隔离**：做独立审片时，Skill 强约束**初判完成前严禁检索 `lessons.jsonl` 与旧片记录**，先拿没有先验污染的真实初判，再回头对照历史经验库。

### 开箱直接继承 74 条实片踩出来的硬核内功

仓库内置的 [references/lessons.jsonl](skills/humanistic-microfilm/references/lessons.jsonl) 已完成脱敏与去厂商绑定，装上这一秒就能直接避开这批用真金白银和无数帧回查换来的深坑（这里只列 6 条）：

| 阶段 | 真实踩出来的硬核发现（均带帧号/声学实测依据） | 直接拿走就能用的防坑法则 |
| :--- | :--- | :--- |
| **生成** | 多机位正反打续拍若附带前段多机位 MP4 参考，两次实测均发生 **100% 原音轨整轨覆盖**；改仅传同一张主场景人物定妆图后 **0 串音**，三人相貌服化道座次全稳。 | 多机位对白续拍一律只传主定妆参考图，不传前段多机位 MP4。 |
| **剪辑** | 24fps 时间线按小数秒分别裁切 10+ 段视频，取整误差累计 17–37ms 音画漂移；硬切误用缩短型 `acrossfade` 还会吃掉节奏。 | 先锁每段视频真实帧长再让 WAV 精确等长，硬切改用首尾 25ms 短淡入淡出，实测 11 段 133.9s 音画差压进 **2ms** 内。 |
| **声音** | 2-pass `loudnorm` 标准化到 `-16 LUFS` 后接 `alimiter`，漏关自动增益会把响度反推回 `-14.72 LUFS / -0.16 dBTP`。 | `alimiter` 显式传 `level=disabled` 并将线性上限压在目标峰值之下。 |
| **声音** | FFmpeg 单条 `filter_complex` 中用 `asplit` 拆单段配乐直连串行 `acrossfade`，流缓冲提前丢弃，**52.6 秒尾段配乐被悄悄截成 29.6 秒**。 | 多段循环配乐改用独立 `-i` 分轨渲染再用 `adelay` 合并，导出必跑尾部 `silencedetect`。 |
| **剪辑** | Windows 下 `libass` 用可变字体烧录小字号复杂汉字容易糊团，上方篇名与底部字幕同时亮起会复读打架。 | 改静态 TrueType 字体加足描边阴影，篇名叠字期间自动隐藏底部重复字幕。 |
| **剪辑** | 整句替轨只对齐首字，尾句可能残出 0.85s 声停嘴动；原生视频长停顿后也常出现人物已闭嘴但声音继续。 | 按原声静音包络拆短分句逐句卡齐（误差压进 **0.1s**），原生闭嘴尾句在微笑收口瞬间用 L-cut 切到下场关联画面。 |

随时运行三条命令就能玩转你自己的经验库（也可以清空 `lessons.jsonl` 从零养成你专属的导演记忆）：

```bash
cd skills/humanistic-microfilm
node scripts/lessons.mjs list                  # 列出全部有效经验索引
node scripts/lessons.mjs list 声音 剪辑         # 按阶段精准召回最新有效经验
node scripts/lessons.mjs history "避免在视频提示词中为纯音效拟声词加引号"
```

---

## 当你对 Agent 说「拍一部 90 秒短片」，它背后在替你做什么

装好本 Skill 后，你面对的不再是一个只会吐 Prompt 的对话框，而是一条会自己调度科室的完整片场管线：

```text
1. 立意与起戏   先护住未经驯化的第一反应；用「换掉最漂亮的一镜」「从结尾倒看」筛掉空心奇观
       ↓
2. 召回旧记忆   按当前阶段查 lessons.jsonl，把历史上真实的同题材坑位与例外边界摆上桌面
       ↓
3. 零额度排演   不花一分钱先跑 stage.mjs（3D 遮挡）/ cues.mjs（手位与 30 组抢话压测）/ coverage.mjs（失手退路求解）
       ↓
4. 先试最险刀   不盲目全片排单，先把最易断戏的相邻两镜带原声试接；导演意图与模型入口参数解耦
       ↓
5. 取证与盲审   cut / rushes / evidence / review_media 逐刀回源；screening_pack 剥离导演阐述做无先验冷读
       ↓
6. 沉淀与进化   收尾复盘或收到修改反馈后，lessons.mjs 自动沉淀新规律或推翻旧版本，下一部片直接变强
```

---

## 快速安装（海内外 Agent 全适配）

同时支持**国内主流 Agent**（Trae / Trae CN、Qoder / 通义灵码、Qwen Code、CodeBuddy、Kimi Code / Kimi CLI、OpenClaw 等）与**海外主流 Agent**（Claude Code、Codex、Antigravity、Cursor、Gemini CLI、Cline、OpenCode、GitHub Copilot）。

### 方式一：一行命令安装（`npx skills`）

```bash
# 自动识别本机已装的 Agent（支持国内外全部标准 Agent）
npx skills add zhj1351927840-lang/humanistic-microfilm

# 或按国内常用平台精准指定
npx skills add zhj1351927840-lang/humanistic-microfilm -a trae-cn -g
npx skills add zhj1351927840-lang/humanistic-microfilm -a qoder -a codebuddy -a kimi-cli -g
npx skills add zhj1351927840-lang/humanistic-microfilm -a openclaw -g
```

### 方式二：零依赖本地离线安装脚本（国内直连 / 下载 ZIP 推荐）

如果 `npx` 拉包较慢，直接克隆或下载本仓库 ZIP，在仓库根目录跑内置的 [install.mjs](install.mjs)（零 npm 依赖，重复升级时**默认自动保留你本地已经进化沉淀的 `lessons.jsonl`**）：

```bash
node install.mjs --list                                    # 查看全部支持的国内/海外平台路径
node install.mjs --target trae-cn --global                 # 全局安装到 Trae CN（字节国内版）
node install.mjs --target qoder,codebuddy,kimi --global    # 同时装进 Qoder、CodeBuddy、Kimi Code
node install.mjs --target openclaw --global                # 全局安装到 OpenClaw（龙虾）
node install.mjs --target all-cn --global                  # 一键装进全部国内常用 Agent
node install.mjs --target agents --project /你的项目目录    # 安装到指定项目的 .agents/skills/
```

### 国内外主流 Agent 路径速查

| 平台 | `npx skills` 参数 | `install.mjs` 目标 | 项目级目录 | 用户全局目录 |
| :--- | :--- | :--- | :--- | :--- |
| **Trae CN**（字节国内版） | `-a trae-cn` | `trae-cn` | `.trae/skills/humanistic-microfilm/` | `~/.trae-cn/skills/humanistic-microfilm/` |
| **Trae**（国际版） | `-a trae` | `trae` | `.trae/skills/humanistic-microfilm/` | `~/.trae/skills/humanistic-microfilm/` |
| **Qoder / 通义灵码**（阿里） | `-a qoder` | `qoder` | `.qoder/skills/humanistic-microfilm/` | `~/.qoder/skills/humanistic-microfilm/` |
| **Qwen Code**（通义千问 CLI） | `—` | `qwen` | `.qwen/skills/humanistic-microfilm/` | `~/.qwen/skills/humanistic-microfilm/` |
| **CodeBuddy**（腾讯） | `-a codebuddy` | `codebuddy` | `.codebuddy/skills/humanistic-microfilm/` | `~/.codebuddy/skills/humanistic-microfilm/` |
| **Kimi Code / Kimi CLI** | `-a kimi-cli` | `kimi` | `.kimi-code/skills/humanistic-microfilm/` | `~/.kimi-code/skills/humanistic-microfilm/` |
| **OpenClaw**（龙虾） | `-a openclaw` | `openclaw` | `skills/humanistic-microfilm/` | `~/.openclaw/skills/humanistic-microfilm/` |
| **Claude Code** | `-a claude-code` | `claude` | `.claude/skills/humanistic-microfilm/` | `~/.claude/skills/humanistic-microfilm/` |
| **Codex / Antigravity / 通用** | 自动识别 | `agents` | `.agents/skills/humanistic-microfilm/` | `~/.agents/skills/humanistic-microfilm/` |
| **Cursor / Gemini CLI / Cline** | `-a cursor` 等 | `cursor` / `gemini` / `cline` | `.cursor/skills/` 等 | `~/.cursor/skills/` 等 |

> **没有本地命令行？网页版 / 客户端也能用（扣子 Coze、豆包、Kimi 网页、DeepSeek、腾讯元宝、Cherry Studio、Dify）**
> 本 Skill 在设计之初就做了**无 Node 优雅降级**：把 `skills/humanistic-microfilm/SKILL.md` 粘贴为系统提示词（或自定义指令），把 `references/` 目录（含 `lessons.jsonl`）打包上传为知识库文件，即可在任意中文网页端/无代码 Agent 中直接使用全套 14 篇导演手记与 74 条实战经验（无需命令行）。

### 环境要求

- **剧本、对白与导演方法论（含网页端/无代码 Agent）**：零依赖，直接可用。
- **排演、分镜审计与自进化经验库 CLI**：需 **Node.js 22+**，零第三方 npm 包。
- **工作样片渲染与媒体取证 CLI**：另需系统 `PATH` 中的 `ffmpeg` 与 `ffprobe`。
- **视频与配音模型**：完全模型无关，可配合即梦 Seedance、可灵 Kling、通义万相、海螺 MiniMax、Runway、Veo、Sora 等任意海内外工具链使用。

安装后直接按人话提需求就行。Skill 会自动判断任务轻重，改一句台词绝不杀鸡用牛刀：

```text
# 1. 单句精修（轻进轻出，不展开重流程）
只改这场戏里女儿反问的那一句，保住店主摇头把她拉到身后的原动作，别添新设定。

# 2. 原创剧本（先给真正想看的戏，拒绝套路大纲）
拍一部 90 秒人文短片，写老修表匠和总来蹭空调的外卖员。直接给我最想看的一场戏和可演的中文剧本。

# 3. 高难多镜零成本物理预演
这个过柱横移镜头我要两人同框但互不相见，5.6 秒内要塞进两句对白和关录音动作。先跑排演工具出镜位 SVG 和抢话压力报告，没冲突再写提示词。

# 4. 独立盲审与逐帧返修
对 candidate.mp4 拆匿名看听盲审包，先隔离说明做冷读复述，再用 review_media 查隐藏 AI 自切、静帧和响度异常。
```

---

## 42 行入口 + 14 篇按节读取的导演手记

[SKILL.md](skills/humanistic-microfilm/SKILL.md) 死守 **42 行**。14 份深度方法论拆分在 `references/` 下，覆盖剧作、构思、中文接话排练、调度光学、声音叙事、八大片种、生成影像语言、跨模型实制、选稿与验收门禁。Agent 碰到什么症结，就用 `guide.mjs` 只抽那一节：

```bash
cd skills/humanistic-microfilm
node scripts/guide.mjs --list           # 一页看清 14 份手记的完整按节索引
node scripts/guide.mjs --id "voices#2"  # 只拉取“对白太整齐 / 三人争话”那一节
```

### 同一场戏，差在哪里？

场景：青年在柜台前不愿签收单子，画面留出空白供后期叠字（取自 [model-routing.md](skills/humanistic-microfilm/references/model-routing.md)）：

<table>
<tr>
<th width="40%" align="left">普通 AI 形容词提示词</th>
<th width="60%" align="left"><code>humanistic-microfilm</code> 给出的可执行动作与退路</th>
</tr>
<tr>
<td valign="top">

```text
电影感特写，青年站在柜台前显得非常纠结
与不情愿，情绪克制高级，暖暗光影对比，
浅景深，4K 电影质感。
```

</td>
<td valign="top">

```text
【文生正文】白天，磨花柜台玻璃斜映一扇窄窗。固定平视近景。
右侧灰袖青年捏着黑笔，左侧柜员指尖压住单子。笔尖快碰到纸时，
青年把笔调转，笔帽朝前轻推回去。柜员的手没松。
画面停在两只手和一支横着的笔上。

【复核与退路】核查：笔是否真的没有落墨？推给谁能否一眼看清？
若转笔导致手指错位，改为连笔带单推回保住拒签动作；
若“笔在谁手里”是关键证据，则不能用该退路替代。
```

</td>
</tr>
</table>

<details>
<summary><strong>展开查看全部 14 篇导演手记与配套六行检查表</strong></summary>

| 分类 | 文件 | 涵盖内容 |
| :--- | :--- | :--- |
| **剧作** | `story-and-dramaturgy.md` | 念头与生活观察、动机利益冲突、观众知情顺序、跨年并行群像、收尾与删解释 |
| **构思** | `imagination.md` | 保护私人趣味、无旧稿求新与换因果、同题多稿区分、风格参考与原创迁移 |
| **对白** | `voices.md` | 单句精修接回原动作、打破整齐对白与三人争话、话最终送到哪儿、真人排练与倾听 |
| **导演** | `performance-and-realism.md` | 地面走位与镜面、构图与遮挡、机位光学与运动、灯光光比与借景换场、实用分镜 |
| **声音与剪辑** | `retention-and-sound.md` | 声音改写戏义、听点与拟音、真实语速与音乐拍点计时、找到真正的剪点 |
| **片种与事实** | `forms.md` | 八大片种（人文、喜剧、惊悚、动画、音乐实验、品牌、科普、纪实）差异、360° 全景、现场安全与档案证据 |
| **生成语言** | `generative-form.md` | 同一端点不同中段、把不连续变成叙述材料、低成本三格实验 |
| **制作路由** | `model-routing.md` | 入口能力盘点、先试最易报废的一步、一条拍多长、同场跨条试接、团队交接与锁画 |
| **实制经验** | `production-lessons.md` | 换掉最漂亮一镜、从结尾倒看、跨镜跟踪对象、原声试接与经验自动读写规范 |
| **选稿** | `selection.md` | 先当观众再当老师、多稿代价对照、可推翻的意见、剪不剪与何时停 |
| **验收门禁** | `acceptance-gate.md` | 收起导演阐述的冷读、七项优先保底、逐刀回源媒体检查、四级诚实交付状态 |
| **纸面排演** | `rehearsal.md` | 反事实对照、3D 镜位与单面道具、手位抢话压力测试、精确取帧与双屏观看窗口 |
| **素材核查** | `media-checks.md` | 批查真实显示时标（VFR）与自动/手选镜头联系表 |
| **工具接口** | `tools.md` | 分镜、撤源覆盖、实剪样片、盲审包与媒体复查的完整 JSON 接口 |
| **片场检查表** | [docs/checklist.md](docs/checklist.md) | 开拍前、取件后与交付前可直接复制的六行检查单 |

</details>

---

## 开拍前把账算穿：14 个零依赖排演与取证脚本

全部位于 [skills/humanistic-microfilm/scripts/](skills/humanistic-microfilm/scripts)，共 **3,000+ 行纯原生 Node 22 代码**，统一支持 `--json` 机器可读输出与规范退出码（`0` 无冲突、`1` 检出冲突、`2` 参数或环境异常）。以下均为仓库内置样例直接实跑产出：

### 1. 3D 镜位投影、点间通视与单面道具检测（`stage.mjs`）

开拍前算出：两人同框但被立柱隔开互不相见，横移经过立柱时身后的台灯精确在哪 0.2 秒消失又重现；也能检验单面字牌对演员和镜头各朝向正面还是背面、九个采样点有几处被手套遮挡（`assets/panel.json`）。

```bash
cd skills/humanistic-microfilm
node scripts/stage.mjs assets/stage.json --between 9 --svg stage.svg
```

```text
0 秒  安 画内，远 画内，灯 画内
2 秒  安 画内，远 画内，灯 被挡 柱
4 秒  安 画内，远 画内，灯 画内
0–2 秒  镜心直线路程 2 米，标记点显隐变化 1 处
2–4 秒  镜心直线路程 2 米，标记点显隐变化 1 处
```

<details>
<summary><strong>展开查看 <code>stage.mjs</code> 实跑生成的三帧光学视图 + 等比例俯视图（SVG）</strong></summary>
<p align="center">
  <img src="docs/assets/demo-stage.svg" alt="stage.mjs 实跑生成的镜位投影与俯视图" width="100%">
</p>
</details>

### 2. 纸面排练、手位独占与 30 组快慢交错压测（`cues.mjs`）

两句对白、走近、松手关录音、发问全挤在 5.6 秒里。`--stress` 自动遍历快慢交错的极端组合，提前揪出「甲说慢了、乙抢快一步时，录音开关其实还没关」的状态竞态。

```bash
node scripts/cues.mjs assets/cues.json --stress --svg cues.svg
```

```text
短时试排到 3.642222 秒，余量 1.957778 秒。说完 → 松手 → 发问 → 等他
留量试排到 4.907143 秒，余量 0.692857 秒。说完 → 松手 → 发问 → 等他
交错试排 30 次，遍历各事件的长短端点组合
```

<details>
<summary><strong>展开查看 <code>cues.mjs</code> 实跑生成的双轨排练时序图（SVG）</strong></summary>
<p align="center">
  <img src="docs/assets/demo-cues.svg" alt="cues.mjs 实跑生成的纸面排练时序图" width="100%">
</p>
</details>

### 3. 单条失手覆盖率回溯求解器（`coverage.mjs`）

开拍前逐个撤掉最脆弱的主条及其下游依赖，用回溯求解器算出：两镜单看都能用同一条旧素材兜底，主条一旦失手，合在一起却会在第 24 到 47 帧撞车。一分钱不花，提前避开死局。

```bash
node scripts/coverage.mjs assets/coverage.json
```

```text
96 帧，4 秒。已得材料 现有选项无解，计划全中 有组合
预排 2 / 2 次，费用 90 / 90 假设点数
撤掉 手部主条    现有选项无解，如 握住、松开 争用 侧面旧条
撤掉 由主条接出  有组合
撤掉 侧面旧条    有组合
```

### 全部 14 个零依赖脚本速查

| 脚本 | 干什么用 | 需 FFmpeg |
| :--- | :--- | :---: |
| `lessons.mjs` | 版本化片场经验库自动读写、按阶段召回、历史回放、乐观锁原子提交与隐私拦截 | 否 |
| `guide.mjs` | 14 篇导演手记的一页索引与按节精准抽取（`--id "voices#2"`） | 否 |
| `stage.mjs` | 3D 镜位视锥投影、点间通视、越轴检测、中段插值碰撞、单面道具九点检测与 SVG 导出 | 否 |
| `cues.mjs` | 对白估时/实声校验、手/嘴/设备独占冲突、状态前提跟踪、`--stress` 压测与 SVG 导出 | 可选 |
| `coverage.mjs` | 预算与请求上限核算、硬依赖传导与逐条撤源回溯求解 | 否 |
| `windows.mjs` | 双屏、循环展厅与路过观看的入场时刻及转头窗口穷举求解 | 否 |
| `audit_storyboard.mjs` | 核对净时长、对白时窗、体验分段、未锁资产、原速素材短缺与请求预算 | 否 |
| `cut.mjs` | 帧级直切区间核对（含旧工程 `offsets`）与 H.264/AAC 工作样片导出 | 渲染需 |
| `rushes.mjs` | 目录批查真实显示时标（精准识破 VFR）与自动/手选镜头联系表 | 是 |
| `evidence.mjs` | 按显示帧序精确导出关键动作前后 PNG，量化固定步长抽样的漏帧风险 | 是 |
| `screening_pack.mjs` | 剥离导演意图，输出纯序号抽帧页与分页单声道听音副本用于独立盲审 | 是 |
| `review_media.mjs` | 检测解码、黑帧、静音、LUFS/dBTP、局部亮度静帧（`--detail`）、隐藏 AI 自切、MP4 `faststart`（`--require-faststart`）与原音轨字节级 `sha256` 无损比对（`--verify-audio-source`） | 是 |
| `code2video.mjs` | 基于本机 Chrome/Edge CDP + FFmpeg 的零依赖确定性 HTML/CSS/SVG 逐帧渲染（支持 `--transparent` 透明叠加）与独立 `verify.json` 验帧 | 是 |
| `media.mjs` | 供媒体脚本共用的 `ffprobe`/`ffmpeg` 调用封装 | 是 |

---

## 诚实交付边界

任何自动脚本（包括上面这 14 个）都无权替作品签署艺术通过。[acceptance-gate.md](skills/humanistic-microfilm/references/acceptance-gate.md) 按真实证据把交付严格分成四级：

1. **剧本 / 分镜 / 局部预演**：只证明纸面结构、几何或局部试剪，不代表全片效果。
2. **未完成**：关键动作缺口、解码异常或违反硬约束，明列缺口与可复用部分。
3. **候选成片 / 待人工观看确认**：已导出完整候选，但尚未在目标设备 1x 常速完整听看（抽帧和音频切片绝不冒充看片）。
4. **确认交付版**：只在确切文件完成常速连续复看、接缝逐帧核验与必要确认后生效；任何重导都会重置签字。

---

## 本地测试与仓库结构

```text
humanistic-microfilm/
├── README.md
├── README.en.md
├── CHANGELOG.md                              # 版本更新说明
├── install.mjs                               # 零依赖多平台离线安装器（支持国内/海外全 Agent，升级自动保留经验库）
├── LICENSE
├── CONTRIBUTING.md
├── docs/
│   ├── checklist.md                          # 可直接复制的六行微电影片场检查表
│   └── assets/                               # 头图与工具实跑 SVG
└── skills/
    └── humanistic-microfilm/                 # 标准 Agent Skill 目录（支持 npx skills add）
        ├── SKILL.md                          # 42 行极简入口
        ├── ATTRIBUTION.md                    # 完整上游开源项目与导演/学术方法溯源
        ├── assets/                           # 5 份可运行排演样例 + 1 份一页纸场记模板
        ├── references/                       # 14 篇导演手记 + 74 条实战经验库 lessons.jsonl
        ├── scripts/                          # 14 个零依赖 Node 22 CLI（含 Code2Video 渲染与验帧）
        └── tests/                            # 自动化单测（lessons.test.mjs, precision-tools.test.mjs）
```

一条命令验证全套测试与样例：

```bash
cd skills/humanistic-microfilm
node --test tests/*.test.mjs
node scripts/guide.mjs --list
node scripts/lessons.mjs list
node scripts/stage.mjs assets/stage.json --between 9 --json
node scripts/cues.mjs assets/cues.json --stress --json
node scripts/coverage.mjs assets/coverage.json --json
node scripts/windows.mjs assets/windows.json --json
```

---

## 署名与许可

本项目以 **MIT License** 开源（见 [LICENSE](LICENSE)）。其中部分影视创作方法在中文改写、删节、扩展与重构过程中参考并署名致谢了遵循 **CC BY 4.0** 的 [smixs/visual-skills](https://github.com/smixs/visual-skills)（原作者未为本衍生版背书），并吸收致谢了 `JamesDimachkie/make-the-film`、`62656456/ai-film-skills`、`Shanyin-ai`、`MasterLeos`、`jnMetaCode`、`AGTurbo`、`OpenTimelineIO`、`StoryEval`、`DirectorBench` 等开源社区实践及多位导演、剪辑师的公开访谈与研究论文。完整溯源与非背书声明详见 [skills/humanistic-microfilm/ATTRIBUTION.md](skills/humanistic-microfilm/ATTRIBUTION.md)。
