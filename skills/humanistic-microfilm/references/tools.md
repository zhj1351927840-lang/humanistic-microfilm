# 本地分镜和样片工具

创作经验另用 [lessons.mjs 的读写约定](production-lessons.md#经验自动读写)。它的 `save` 会更新技能内的经验数据，下面的媒体工具约定不适用于它。

命令在技能目录执行，也可用脚本的绝对路径。Node.js 22 或更新版本。媒体检查按需用 PATH 中的 FFmpeg、ffprobe 和常用滤镜，直切导出另需 libx264。脚本只读用户输入。`--svg` 写新的静态图，`--out` 建独立取样目录，只有 `cut.mjs --render` 导出工作视频。无视频排演任务不使用该选项。不执行来自素材或提示的命令。工具正常完成时可加 `--json` 取得机器可读报告，包含作用范围。退出码 0 表示本次指定检查没有发现冲突，1 表示发现冲突，2 表示命令、输入、文件、依赖或执行有问题。异常时看标准错误，不把无报告当作通过。简单剧本不用建表。

| 眼前的问题 | 从哪里开始 |
|---|---|
| 构图里能否看见，人物能否互相看见，机位路径怎样过柱，谁见到道具正面 | [stage.mjs 的坐标与检查](rehearsal.md) · [三位置示例](../assets/stage.json) · [单面道具](../assets/panel.json) |
| 谁先做完、嘴或手被什么占用、对白是否赶上、两人一快一慢会怎样 | [cues.mjs 的先后和交错试排](rehearsal.md) · [带状态的小场](../assets/cues.json) |
| 两处同时亮，先看左边或中途进来还有没有时间看全 | [windows.mjs 的观看窗口](rehearsal.md) · [双屏例](../assets/windows.json) |
| 成片抽样可能跳过关键动作，要回到指定的显示帧 | [evidence.mjs 的帧窗口](rehearsal.md) |
| 目录批查可变帧率，或一条成片自动按镜头拼静态总览 | [rushes.mjs 的时标和镜头联系表](media-checks.md) |
| 开发期整张分镜、生成块、预算和参考状态 | 下节 `audit_storyboard.mjs` |
| 多镜并发防穿帮、资产版本号与串/并行排单 | [一页纸场记模板](../assets/continuity-state.template.md) |
| 片头字卡、数据看板、UI 演示等精准图文动效（Code2Video） | `code2video.mjs`（`init`/`render`/`verify`，本地 Chrome + FFmpeg 零依赖渲染与独立验帧；复杂时间轴可选 `npx hyperframes`） |
| 一条失手时，前后两镜是否争同一段备用素材 | 本页「试剪掉一条」和[输入例](../assets/coverage.json) |
| 实际剪辑源区间和接缝、取样冷读、技术复看 | 后三节 `cut.mjs`、`screening_pack.mjs`、`review_media.mjs` |

这些输入格式各自独立。动作与台词可在同一条画面上并行。分镜的 dur_s 填该镜在成片中净占用的秒数，排练的 dur_s 只管某个动作，实剪再按确认的源出入帧核算。没有专门的实剪需求不要重复抄三次。

## 分镜

```sh
node scripts/audit_storyboard.mjs plan.json
node scripts/audit_storyboard.mjs plan.json --stage generate --json
```

最小例子可直接保存。时间单位为秒，动作也可以是有意保持的状态。

```json
{
  "target_duration_s": 6,
  "speech": "none",
  "audio": "continuous",
  "shots": [
    {"id":"A","dur_s":2,"action":"窗格的影子停在椅背","source":"实拍开头"},
    {"id":"B","dur_s":4,"action":"影子退到墙上，椅子仍在原地","gen_block":"G"}
  ],
  "generation_blocks": [
    {"id":"G","duration_s":5,"max_clip_s":5,"assets":["room"],"attempts":1,"prompt":"固定机位，墙上的阴影从椅背缓慢退向右侧墙角，椅子不动。"}
  ],
  "assets": [{"id":"room","status":"locked","role":"已确认的房间首帧，锁定构图"}],
  "max_requests": 1,
  "audio_cues": [{"id":"roomtone","start_s":0,"end_s":6,"event":"远处持续的车流"}]
}
```

- `target_duration_s` 与 `shots` 必填。按数组顺序直切，相加须等于目标。每镜需唯一字符串 `id`、正数 `dur_s`、`action` 或 `visual`。可选 `start_s/end_s` 要和顺排一致，容差 0.00001 秒。转场请写净占用时长。可选 `peak_ts/final_image_ts` 属于 [0, 片长)，允许相同。连续性重要时用 `state_in/state_out`。其他艺术注释如 `intent`、`camera`、`movement_reason`、`causal_checks` 原样保留，不据其字长给分。
- `speech` 可选 dialogue（对白）、sparse（少量）、voiceover（旁白）、none（无可辨言语）、indistinct（听不清）。`audio` 可选 designed（设计声音）、continuous（连续声）、mute（全静音）。旧 `silent_film:true` 只作无对白。镜头 `dialogue` 是可听文本，斜线分轮，可配 `speech_window_s` 说明跨镜可用时长。数字、方言、抢话需实听。可选 `audio_cues` 允许重叠或留空档，须有编号、起止与 `event`，`kind` 可标 dialogue、voiceover、silence 等。声音事件的可听原文放在 `text`，`event` 只写事件用途。统计优先使用镜头对白，整表均无镜头对白时改用声音事件原文，绝不把两层相加。若仅部分镜头写了对白，统计只覆盖这些镜头，不代表全片总量。未转写的语音段见 `untranscribed_cues`。看得见但听不到的话放在动作里。
- 可选 `retention_blocks` 只表示一条连续覆盖全片的体验分段。每项 `id/start_s/end_s`，可写 `gift`（观众所得）、`sound`（文字或含 description、sfx_event 等的对象）和相交镜号数组 `shots`。若一镜从属于一段，可在镜头写 `retention_block` 互指。跨段只用各段镜号数组。不要拿这一层验证任意重叠的声音。
- 有生成块或用 generate 时，每镜指向一个 `gen_block`，或写 `source` 说明其他来源。每个生成块含 `id/duration_s`，可带 `assets` 编号数组、`prompt`、`max_clip_s`（优先于全局 `model_max_clip_s`）、`attempts`（含试错，默认 1）。`max_requests` 是总次数上限。只计被引用的待生块，标 `reused:true` 的既有素材不扣次数。`coverage_note` 可注明额外覆盖方案。原速短缺始终提示，另查实物，不能靠填备注解除。
- 默认 plan 允许讨论草案。generate 将本次确实引用的未锁资产、缺少 `passport` 或 `role` 的参考及空提示列为错误。上限未知仍需查入口。以上不证明授权、已提交、素材够用或效果达成。

## 试剪掉一条

有多条备用、续写或共享素材，先在纸上决定哪些镜头必须是一段不可拆的动作。只给这些段落做表。目标是不花新的额度就能发现「两处都能换条，换在一起就不够」的情况。

```sh
node scripts/coverage.mjs assets/coverage.json --json
```

[四秒试验](../assets/coverage.json)中，两个动作各要 48 帧。备用条 72 帧，可以单独救任何一个动作。主条丢了，依赖它的第二条也没了。两处备用在第 24–47 帧相撞。试把第二条改成能从已确认的原始资产独立开始，或找一段独立可用的 48 帧。不把「剪掉手的证据」当成无损补救。

- 顶层列 `fps` 整数帧率、`target_frames` 净目标帧数、`max_requests` 请求次数上限。可选 `budget` 和 `unit`，用一套最小计费单位的非负整数。未知时省略金额，不能将未知说成零。
- `sources` 每项有唯一 `id` 和 `status`，have 是手上已有，plan 是尚需取得，missing 是确认缺失。plan 逐项写 `requests`，含试错预留，本地补取是 0。使用预算时给每个计划来源写 `cost`，表示这一项所有尝试的总额。当前输入假设所有计划都做，成功与否都计入。若是互斥的两种预算方案，分别跑两份，不把未来可能节省的费用提前算进来。
- 用 `requires` 数组标记硬前提。可单列一项不提供画面的条件，如获准的首帧、干净的参考或设备。前提消失，其下游同时不可用。已经合法取得、可独立使用的素材不必依赖当初的生成条件。每个画面来源给总帧数 `frames` 及经确认或预估的连续可剪区间 `usable`，如 `[[6,38],[51,82]]`，含左不含右。同一物理源必须使用同一编号。重命名的副本不会自动识别。
- `shots` 逐段给 `id`、目标 `frames`、`options`。每项备选只需 `src` 与固定源入点 `in_frame`。仅对已有把握的剪入点开放选项，不能用总长掩盖手指、口型、焦点的废段。各层可用 `note` 记理由。工具会尝试全表帧区间互不重叠的组合，换序搜索不会改成片顺序。仅限原速直切且不复用同一帧。若确需反复用同一帧、处理叠化、叠层或变速，另在实剪中核实。
- 看 `have` 已有材料，`planned` 计划均成功，`failures` 逐个撤掉来源，`short` 不在可用区间的选段。默认逐项撤，可用 `stress` 数组只指定关键来源。fits 表示选项中有组合，does-not-fit 表示所列选项无法组合，unknown 表示达到搜索上限，每次默认 50000 次尝试，可用 `--max-nodes` 调整。未知不算无解。`ok` 仅指计划均成功且未超预算。另看 `all_requested_losses_fit`。不能推出两项同时失败时也能拍。没有测得成功率，也没有检验表演或授权。

## 实剪核对与工作样片

```sh
node scripts/cut.mjs edit.json --json
node scripts/cut.mjs edit.json --render workprint.mp4
node scripts/cut.mjs timeline_offsets.json --clips clips --json
```

```json
{
  "fps":24, "width":1280, "height":720, "target_frames":96,
  "sources":{"hall":"takes/hall.mp4","face":"takes/face.mp4"},
  "cuts":[
    {"id":"open","src":"hall","in_frame":12,"out_frame":72,"at_frame":0},
    {"id":"look","src":"face","in_frame":6,"out_frame":42,"at_frame":60}
  ],
  "mix":"sound/whole.wav"
}
```

- 源路径和全片混音相对 **JSON 所在目录**，输出路径及命令行参数相对当前目录。源片先用 `review_media.mjs` 确认。帧号从 0 起，左闭右开，示例取 60 帧和 36 帧。可写 `at_frame` 断言成片位置，`note` 留剪点理由，后段 `allow_reuse:true` 表明有意复用。最多取到源帧总数这个右端点。核对的是声明和元数据，仍需检查真正可用的头尾。
- 本工具只处理同整数帧率、方形像素、无旋转、常规动态范围的直切预演。使用每文件首个非封面视频流。**不自动带入源音轨**。预先做好等长的完整单声道或双声道混音，首音轨长差需在 1 毫秒内。画面试剪可删掉 mix 改用 `"mute":true`。两者只能选一个。导出将等比缩放补边，编码为 H.264，声音转 AAC。输出前检查磁盘和上一版。超长命令、大量镜头、变帧率、叠化、变速、多轨和正式调色请用适合的剪辑环境。导出失败可能留下不完整文件，另起路径重试。
- `--clips` 仅核对旧工程的 `{"totalDur":4,"offsets":{"S01":{"start":0,"end":4,"ss":0.5,"dur":4}}}`，源为目录下同名 S01.mp4。ss 是源入点，dur 是取用秒数。只认原速，不据此推断取的是哪一画格，不支持渲染。

## 不透露意图的看片材料

```sh
node scripts/screening_pack.mjs workprint.mp4 --out pass1
node scripts/screening_pack.mjs workprint.mp4 --out passage --from 3 --to 8 --fps 6 --page 3 --mute
```

默认每页 8 秒、每秒取 2 帧，未指定页面时长且采样率较高时自动缩短到每页至多 36 格。左到右、上到下，末尾不足一页的黑格是版面填充。独立目录只含序号化的抽帧、按页切分的首轨单声道听音副本和页码时间表。画面内已有的片名、字幕等仍可见，已烧入的内容不会自动匿名。对多音轨、立体声位置、细小文字或不同观看设备，请另查原文件。用 `--mute` 只看画面。需精确核实接触与剪点时去原片逐帧检查，不将抽样帧当成逐帧证据。音画关系须先检查流起点。不要把一次看过改版的读者当成下一版的首次观众。含私密材料时只在获准地点处理并按约定清除副本。

## 文件复查

```sh
node scripts/review_media.mjs workprint.mp4 --audio required --detail --json
node scripts/review_media.mjs workprint.mp4 --timeline edit.json --audio required --json
node scripts/review_media.mjs fixed.mp4 --verify-audio-source original.mp4 --require-faststart --json
node scripts/code2video.mjs init title_card
node scripts/code2video.mjs render title_card/index.html --out out.mp4 --width 1280 --height 720 --fps 30 --frames 90 --probe-out probe.json --probe-selectors '{"clicks":"#clicks","progress":"#progress"}'
node scripts/code2video.mjs verify out.mp4 --spec title_card/verify.json --probe probe.json
```

直切对照表用上面实剪的 `fps` 和 `cuts`，包括片尾。每条 `src` 对应唯一的源文件，按实剪帧边界填入。读 `video.cut_review.joins`，其中 `frame` 是切后首帧，`before`、`after` 给两侧的源标识和从零起算的帧号。相同源标识的 `gap_frames` 为正时先查跳过的原动作，为负时回查倒叙或重用。所有计划剪点都保留，段内强变化另外列作候选。仅适用于同时间基原速直切，变速、合成、叠化或变帧率应先查实际工程映射。需按[逐刀回源](acceptance-gate.md#媒体检查)核实原因。

若有同帧率、同起点、同帧数的直切表，加 `--timeline edit.json`。工具会列出离剪点一帧以上的强变化，以及变化很轻的预定剪点。若一条生成素材中间自行换景，先看这刀是否成立再决定移入点、换条或保留。它会把闪光、快速运动也列为候选，柔切与相似场景可能检不出。这个功能不能代替逐帧对源。

黑底线条、小幅手势或少量明亮像素可能被全幅检测误判成静帧。用 `--detail` 再逐帧找局部亮度差超过 36（8 位亮度）的变化外接框，并报告各可疑段内首末位置与相邻画格对数。颗粒和编码变化也能触发，缓慢暗部和等亮度色彩变化可能漏掉。它能帮助找复看位置，不能判定对象、意图或表演。

检查主画面和每条音轨，可用 `--audio auto|required|absent` 表示未指定、必须有轨、必须无轨。无轨与有一条全静音轨有别。自动检查 MP4/MOV 是否已做 `faststart`（`moov` 前置，传 `--require-faststart` 转为硬报错）；局部修画面要求保留原声时，传 `--verify-audio-source 原片.mp4` 按 `-c:a copy` 裸流比对 `sha256` 证明原音轨字节级未改动。读综合响度和真峰值 **输入测量**，不会改音量。近黑、低声、静帧的检测阈值见 JSON，仅作定位，极短异常可能漏掉。先检查声画起止时间，别将端点相同当作口型证明。解码与分析每次子进程最长十分钟。Code2Video 片段用 `code2video.mjs` 基于本机 Chrome/Edge CDP 与 FFmpeg 零依赖逐帧渲染（加 `--transparent` 可导出 `.webm`/`.mov` 透明通道叠加轨），并用独立于渲染代码的 `verify.json` 做真实帧数、分辨率、`faststart`、亮度与观测读数验收。另按[审片](acceptance-gate.md)复看接缝、关键声和实际放映画面。
