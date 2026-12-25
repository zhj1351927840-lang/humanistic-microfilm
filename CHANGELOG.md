# Changelog

All notable changes to `humanistic-microfilm` are documented in this file.

## [v1.1.0] - 2026-12-25

### 新增 / Added
- **零依赖 Code2Video 确定性渲染与独立验帧工具（`scripts/code2video.mjs`）**：
  - 基于原生 Node 22+ `WebSocket`、本机 Chrome/Edge CDP 与 FFmpeg，将 HTML/CSS/SVG 逐帧精准渲染为 H.264 MP4（默认 `-movflags +faststart`），或加 `--transparent` 导出带透明通道的 `.webm`（VP9 `yuva420p`）/ `.mov`（ProRes 4444）叠加轨，补齐片头字卡、数据看板、UI 演示等生成模型难以保证像素与文字精度的场景。
  - 提供 `init` / `render` / `verify` 三个子命令：脚手架内置安全占比（70%–84%）与禁 DOM 滚动数字重影规范；`verify` 从真实渲染出的成品视频独立核验分辨率、FPS、精确总帧数、`faststart`、关键帧亮度及 DOM 观测值（渲染代码与验收规格解耦）。
- **一页纸场记与资产版本模板（`assets/continuity-state.template.md`）**：
  - 统一共享资产版本号（`_v1/_v2`）与受影响分镜索引，支持改造型时精准局部返工；
  - 记录五要素现场连续状态（道具位置、门窗/空间开合、衣着干湿状态、光线色温、台词进度）以及串行/并发排单切分。
- **自动化精度测试套件（`tests/precision-tools.test.mjs`）**：
  - 实测覆盖 `review_media.mjs` 的 `faststart` 与原音轨流字节级 `sha256` 无损比对，以及 `code2video.mjs` 的端到端渲染与独立帧级断言。

### 改进 / Improved
- **媒体复查门禁升级（`scripts/review_media.mjs`）**：
  - 自动检测 MP4/MOV 容器 `moov` atom 是否位于 `mdat` 之前（`faststart`），新增 `--require-faststart` 硬拦截开关；
  - 新增 `--verify-audio-source <原片>`：基于 FFmpeg `-c:a copy -f hash -hash sha256` 比对封装前后压缩音频流字节级哈希，证明局部画面修复未改写原音轨。
- **导演手记、工具文档与片场检查表同步更新**：
  - [SKILL.md](skills/humanistic-microfilm/SKILL.md) 保持 42 行极简入口，补充多场并发开拍前的一页纸场记指引；
  - [references/model-routing.md](skills/humanistic-microfilm/references/model-routing.md) 补充资产版本号与局部返工、同机位串行等尾帧 / 换机位并发拍原则、高风险镜多版并发择优与“已生成/已选定”状态隔离、Code2Video 分工边界，以及 FFmpeg `acrossfade=d=D` 切点两侧预留 `D/2` 秒环境声防音画累计提前规范；
  - [references/acceptance-gate.md](skills/humanistic-microfilm/references/acceptance-gate.md)、[references/tools.md](skills/humanistic-microfilm/references/tools.md) 与 [docs/checklist.md](docs/checklist.md) 同步新增检查项；
  - [README.md](README.md) 与 [README.en.md](README.en.md) 同步更新为 14 个零依赖 CLI 工具及最新目录说明。

## [v1.0.0] - 2026-12-25

- 首次开源发布 `humanistic-microfilm` Agent Skill（42 行 `SKILL.md`、14 篇按节路由导演手记、74 条脱敏实战经验库 `lessons.jsonl`、13 个零依赖 Node 22 排演与取证 CLI、多平台零依赖安装脚本 `install.mjs` 及配套六行片场检查表）。
