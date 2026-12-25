<div align="right">
  <a href="README.md">简体中文</a> · <strong>English</strong>
</div>

<p align="center">
  <img src="docs/assets/hero.jpg" alt="humanistic-microfilm — A self-evolving film directing skill and zero-dependency rehearsal engine for AI agents" width="100%">
</p>

<h1 align="center">humanistic-microfilm</h1>

<p align="center">
  <strong>An entire film set, a deterministic pre-production rehearsal engine, and a self-evolving production brain, packed behind a 42-line entry point.</strong>
</p>

<p align="center">
  <a href="https://agentskills.io"><img src="https://img.shields.io/badge/Agent_Skill-agentskills.io-1f2328?style=flat-square" alt="Agent Skill"></a>
  <a href="skills/humanistic-microfilm/SKILL.md"><img src="https://img.shields.io/badge/SKILL.md-42_lines-2d333b?style=flat-square" alt="SKILL.md 42 lines"></a>
  <a href="skills/humanistic-microfilm/references/lessons.jsonl"><img src="https://img.shields.io/badge/Self--Evolving_Memory-74_verified_lessons-b5543c?style=flat-square" alt="74 Verified Lessons"></a>
  <a href="#compute-before-you-burn-credits-14-zero-dependency-clis"><img src="https://img.shields.io/badge/Node_22_CLI-14_zero--dep_tools-255c6e?style=flat-square" alt="14 Zero-Dep Tools"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT_%2B_CC_BY_4.0-57606a?style=flat-square" alt="MIT + CC BY 4.0"></a>
</p>

<p align="center">
  Works across <strong>Claude Code, Codex, Antigravity, Cursor, Gemini CLI, Trae / Trae CN, Qoder, Qwen Code, CodeBuddy, Kimi Code, and OpenClaw</strong>.<br>
  Forged across dozens of real multi-shot AI microfilms and animations. Stop treating AI filmmaking like a slot machine: prove blocking, timing, and backup coverage before burning a credit, then let the skill learn from every cut you ship. Model-agnostic across Seedance, Kling, Wan, Hailuo, Runway, Veo, Sora, and live-action workflows.
</p>

> **Language note:** `SKILL.md`, `references/*.md`, and `references/lessons.jsonl` are authored in Chinese, crafted specifically for natural Chinese dialogue, subtext, and directing judgment. All 14 Node 22 CLI tools work on any language's film project with structured JSON and SVG output.

---

## Why this skill plays in a different league

Almost every AI video skill on GitHub is a static prompt dump: 30,000 words telling models to add "cinematic lighting, shallow depth of field, emotional twist," followed by crossed fingers.

Anyone who has actually directed and cut multi-shot AI short films knows what really wrecks a film:

1. **Agents wake up with amnesia on every new film.** You spend hours proving that passing a multi-angle MP4 causes 100% audio track bleed, that writing sound-effect onomatopoeia makes actors speak the sound aloud, or that chaining `acrossfade` after `asplit` silently chops 23 seconds off your ending score. Open a new chat and the agent makes every single mistake again.
2. **Spatial and timing bugs only show up after you burn credits.** You discover post-render that two actors cannot see each other around a pillar, two lines will not fit inside 5.6 seconds, or two backup cuts collide on frames 24 to 47 of the same clip.
3. **Rule bloat ruins simple edits.** Ask to fix one line of dialogue and a bloated skill drags 50 production checklists into context, turning characters into theme-explaining chatbots.
4. **Agents grade their own work from their own prompts.** They read the synopsis instead of the rendered frames and miss unintended mid-shot AI cuts, prop mutations, digital-zero silence holes, and 0.85s lip-sync drift.

**`humanistic-microfilm` solves all four with real engineering:**

| Pillar | What is actually inside (runnable, testable, zero fluff) |
| :--- | :--- |
| **01 · Self-evolving production brain** | `lessons.mjs` (97 lines of stock Node) + versioned `lessons.jsonl`. Recalls stage-relevant lessons before shooting, captures verified findings automatically after feedback, and upgrades rules from `v1` to `v2`/`v3` (or retires them) when real shoots produce counter-examples. **Ships seeded with 74 verified field lessons (80 versioned entries).** |
| **02 · 42-line entry + section router** | [SKILL.md](skills/humanistic-microfilm/SKILL.md) stays 42 lines. Fourteen craft manuals load strictly on demand via `guide.mjs`. Zero overhead on a one-line rewrite; full crew depth on multi-shot shoots. |
| **03 · Zero-credit rehearsal & precision render** | 14 zero-dependency Node 22 CLIs (3,000+ lines, zero `npm install`). Computes 3D camera frustums and sightline occlusion SVGs, 30-case fast/slow cue stress tests, single-take failure backtracking solvers, dual-screen viewing windows, plus deterministic HTML/CSS/SVG Code2Video rendering and independent frame verification. |
| **04 · Blind gates + frame & byte forensics** | Strips director's notes into numbered blind screening packs (`screening_pack.mjs`), quarantines historical lessons before first reads, audits hidden AI cuts, LUFS/dBTP, MP4 `faststart`, and byte-level lossless audio `sha256` pass-through (`review_media.mjs`), and refuses to certify "confirmed master" without 1x full-speed watch/listen. |

---

## The centerpiece: a field memory that learns and overturns itself

Static skills peak on the day they are written. **This skill starts getting sharper on the first film you ship with it.**

### Automatic recall and automatic capture, zero babysitting

- **Stage-scoped recall before shooting.** Once the first scene takes shape, the agent reads only the active lessons for the current stage (`node scripts/lessons.mjs list 画面 剪辑`). Relevant scars only, zero context pollution.
- **Automatic capture after feedback or wrap.** Whenever a film wraps, a fix is verified, or you flag a lip-sync, audio, or caption issue, the agent distills the verified lesson anonymously, writes it through `scripts/lessons.mjs save`, and reads it back to confirm commit before replying. You never have to say "remember this."
- **Mandatory exception boundaries.** Every entry requires eight fields: topic (`主题`), stage (`阶段`), status (`状态`), trigger (`适用`), empirical finding (`发现`), next check (`下次`), when not to apply (`例外`), and frame/timestamp evidence (`依据`). Writing `例外` keeps real lessons from calcifying into dogma.

### Watching the skill correct itself: three real evolution logs

`references/lessons.jsonl` is an append-only ledger tracking `待验证` (pending) -> `已核实` (verified) -> `已停用` (retired) across per-topic version numbers. When a new film disproves an old conclusion, the agent appends the next version with tighter boundaries instead of silently deleting history.

All three chains below live inside this repo and replay directly via `node scripts/lessons.mjs history`:

#### Evolution 1 · Sound-effect onomatopoeia (`v1 -> v2`, overturned three days later)

| Version | Date | What happened on set | How the memory evolved |
| :--- | :--- | :--- | :--- |
| **v1** | 2026-12-22 | Putting quotes around a drumbeat word in a video prompt made the actor speak the sound effect aloud. | Recorded `v1`: do not put quotation marks around pure sound effects; describe the instrument. |
| **v2** | 2026-12-25 | Three days later, an **unquoted** bang word was still spoken aloud at 5.45s in a new shoot. | Upgraded to `v2`: omit sound-effect onomatopoeia altogether; specify the physical source and a closed-mouth reaction. |

#### Evolution 2 · Video + keyframe dual-lock (`v1 -> v2`, failure boundary mapped in 7 hours)

| Version | Time | What happened on set | How the memory evolved |
| :--- | :--- | :--- | :--- |
| **v1** | 12-24 04:28 | Passing a `<20MB` prior MP4 plus a first-frame image kept narrator timbre and daylight stable across accounts. | Marked verified as a cross-segment continuation technique. |
| **v2** | 12-24 11:42 | Seven hours later on a five-segment multi-character film, using the same dual-lock on a scene change and a repeated hook made the model copy-paste the entire prior audio track verbatim. | Upgraded to `v2`: restricted video dual-lock to locked-camera sequential shots with brand-new dialogue; switched all other continuations to keyframe-only reference. |

#### Evolution 3 · Front-facing replacement lip-sync (`v1 -> v2 -> v3`, three real viewer rounds)

- **v1:** Isolated the approved line and spliced it in; waveform correlation hit `0.997`.
- **v2:** Viewer immediately flagged desync; overturned waveform-only sign-off and upgraded to frame-by-frame phoneme mapping (bilabial closures, vowel peaks, release frames).
- **v3:** Viewer still caught stiffness in hand-edited lips; upgraded to regenerating a matching-word performance from the same framing keyframe, aligning natural lip closures to the locked audio track, and cutting back on the post-line breath.

### 97 lines of production-grade guardrails (`scripts/lessons.mjs`)

Letting an agent write to its own memory requires hard engineering boundaries (covered by `tests/lessons.test.mjs`):

- **Optimistic concurrency and atomic commits.** Checks expected version per topic (aborting the entire batch on conflict), locks exclusively via `openSync(tmp, 'wx')`, flushes via `fsyncSync`, commits atomically with `renameSync`, and enforces post-write readback equality.
- **Idempotent deduplication.** Resubmitting identical entries skips cleanly (`跳过重复`).
- **Write-time privacy and secret blocker.** Rejects any entry containing `http(s)://`, absolute paths, email addresses, `Bearer`/`sk-` tokens, or `api_key`/`cookie`/`password` patterns.
- **Blind-review quarantine.** Before an independent reviewer records a first read on a cut, querying `lessons.jsonl` or prior film records is explicitly forbidden so past conclusions never bias fresh eyes.

### Out of the box: 74 battle-tested, sanitized field lessons

[references/lessons.jsonl](skills/humanistic-microfilm/references/lessons.jsonl) ships sanitized and vendor-neutral with **74 topics / 80 versioned entries** distilled from real shoots. Six examples ready on day one:

| Stage | Verified field finding (with frame/acoustic proof) | Ready-to-use guard |
| :--- | :--- | :--- |
| **Generation** | Passing a prior multi-angle MP4 for reverse-shot continuation triggered **100% audio track bleed** twice; passing only the master set/character keyframe gave **0 bleed** with consistent faces, wardrobe, and seating. | Use master character/set keyframes only for multi-angle dialogue continuations. |
| **Editing** | Trimming 10+ clips by fractional seconds on a 24fps timeline accumulated 17 to 37 ms of rounding drift per clip; shortening `acrossfade` on hard cuts worsened sync. | Lock each clip's actual 24fps frame length before matching PCM duration; use 25 ms edge fades on hard cuts (< **2 ms** drift across 11 cuts / 133.9s). |
| **Sound** | Chaining `alimiter` after 2-pass `-16 LUFS` normalization without `level=disabled` rebounded loudness to `-14.72 LUFS / -0.16 dBTP`. | Always set `level=disabled` on `alimiter` with a linear ceiling below target true peak. |
| **Sound** | Splitting one music input via `asplit` into chained `acrossfade` filters in one FFmpeg graph dropped buffers early, truncating a **52.6s ending track to 29.6s**. | Render looped music sections from independent `-i` inputs and assemble with `adelay`; verify tail with `silencedetect`. |
| **Editing** | On Windows, `libass` blurred complex CJK strokes in variable fonts at small sizes, and top title cards clashed with bottom subtitles. | Use static TrueType fonts with heavy stroke/shadow and suppress duplicate bottom captions during title overlays. |
| **Editing** | Aligning only the first syllable of a replacement line left 0.85s of silent lip movement; native clips also spoke past closed mouths after long pauses. | Split replacement audio along natural silence envelopes (< **0.1s** clause sync) and L-cut closed-mouth tails onto the next connected beat. |

---

## What happens behind the scenes when you say "direct a 90-second short"

```text
1. Protect first instincts   Run counter-experiments ("swap the prettiest shot", "work backward from the final action")
       ↓
2. Recall field scars        Query lessons.jsonl for the active stage only; surface proven pitfalls and exceptions
       ↓
3. Zero-credit rehearsal     Run stage.mjs (3D occlusion), cues.mjs --stress (30-case timing), coverage.mjs (drop solver)
       ↓
4. Prove the riskiest join   Test the hardest adjacent cut with sound before batch-generating downstream shots
       ↓
5. Forensics & blind gate    Audit cuts, VFR, hidden AI cuts & LUFS; strip director's notes for an unprimed cold read
       ↓
6. Capture & evolve          Commit new verified findings or revise overturned rules via lessons.mjs before replying
```

---

## Quick start (global and China-ecosystem agents)

Supports both global agents (**Claude Code, Codex, Antigravity, Cursor, Gemini CLI, Cline, OpenCode, GitHub Copilot**) and major Chinese coding/personal agents (**Trae / Trae CN, Qoder / Tongyi Lingma, Qwen Code, CodeBuddy, Kimi Code / Kimi CLI, OpenClaw**).

### Option 1: One-line install (`npx skills`)

```bash
# Auto-detect installed agents
npx skills add zhj1351927840-lang/humanistic-microfilm

# Or target specific agents explicitly
npx skills add zhj1351927840-lang/humanistic-microfilm -a trae-cn -a qoder -a codebuddy -a kimi-cli -g
npx skills add zhj1351927840-lang/humanistic-microfilm -a openclaw -g
```

### Option 2: Zero-dependency offline installer (`install.mjs`)

For offline or China-network setups where `npx` is slow, clone or download the ZIP and run [install.mjs](install.mjs). Upgrades **automatically preserve your locally evolved `references/lessons.jsonl`** by default:

```bash
node install.mjs --list                                 # Show all supported agent targets & paths
node install.mjs --target trae-cn,qoder,codebuddy -g    # Install globally for Trae CN, Qoder, CodeBuddy
node install.mjs --target kimi,qwen,openclaw -g         # Install globally for Kimi Code, Qwen Code, OpenClaw
node install.mjs --target all-cn -g                     # Install to all major Chinese agent directories
node install.mjs --target claude,cursor,agents -g       # Install globally for Claude Code, Cursor, .agents
```

> **Web / no-CLI agents (Coze, Cherry Studio, Dify, DeepSeek, Kimi Web, Doubao):** `SKILL.md` and `references/` degrade gracefully without Node. Paste `SKILL.md` as system instructions and upload `references/` (including `lessons.jsonl`) as knowledge files to use the full directing craft and 74 verified lessons anywhere.

- **Directing manuals (including web/no-CLI agents):** zero dependencies.
- **Rehearsal, storyboard audit, and self-evolving lessons CLIs:** **Node.js 22+**, zero npm packages.
- **Workprint rendering and media forensics:** `ffmpeg` and `ffprobe` on `PATH`.

---

## 42-line entry point with on-demand section routing

[SKILL.md](skills/humanistic-microfilm/SKILL.md) stays 42 lines so light edits pay zero tax. Fourteen manuals cover dramaturgy, counter-cliché ideation, Chinese dialogue rehearsal, blocking/optics/lighting, sound-first editing, eight distinct genres, generative-form narrative, cross-model production, blind selection, and honest acceptance gates. Agents pull only the needed section via `guide.mjs`:

```bash
cd skills/humanistic-microfilm
node scripts/guide.mjs --list
node scripts/guide.mjs --id "voices#2"
```

### Same beat, before and after

Beat: *a young man refuses to sign a form at a counter while leaving clean framing space for titles* (from [model-routing.md](skills/humanistic-microfilm/references/model-routing.md)):

<table>
<tr>
<th width="40%" align="left">Adjective prompt</th>
<th width="60%" align="left"><code>humanistic-microfilm</code> execution and fallback</th>
</tr>
<tr>
<td valign="top">

```text
Cinematic close-up of a hesitant young man
at a counter, moody lighting, restrained
emotion, shallow depth of field, 4K film
look.
```

</td>
<td valign="top">

```text
[Prompt] Daytime. Scuffed counter glass reflects a narrow window.
Locked eye-level close-up. Right: grey-sleeved young man holds a
black pen. Left: clerk's fingertips pin the form. Just before the
nib touches paper, he flips the pen cap-first and slides it back.
The clerk's fingers stay put. Hold on two hands and a horizontal pen.

[Check & fallback] Verify the nib never marks the paper and push
direction reads clearly. If flipping breaks finger anatomy, slide
pen and form together instead, unless "who keeps the pen" is plot
evidence.
```

</td>
</tr>
</table>

---

## Compute before you burn credits: 14 zero-dependency CLIs

Located in [skills/humanistic-microfilm/scripts/](skills/humanistic-microfilm/scripts) (3,000+ lines of stock Node 22). Every tool exposes `--json` output and uniform exit codes (`0` clean, `1` conflict detected, `2` invalid input/environment).

### 1. 3D blocking, sightlines, and one-sided props (`stage.mjs`)

Proves two actors share a frame while staying invisible to each other behind a pillar, pinpoints the exact 0.2s window when a dolly move hides and reveals a lamp, and checks front/back readability across 9 sample points on one-sided signs (`assets/panel.json`).

```bash
cd skills/humanistic-microfilm
node scripts/stage.mjs assets/stage.json --between 9 --svg stage.svg
```

<details>
<summary><strong>View live SVG rendered directly by <code>stage.mjs</code></strong></summary>
<p align="center">
  <img src="docs/assets/demo-stage.svg" alt="Live SVG rendered by stage.mjs" width="100%">
</p>
</details>

### 2. Paper timing, exclusive resources, and 30-case stress testing (`cues.mjs`)

Fits dialogue, movement, hand release, and a recorder toggle into 5.6 seconds; `--stress` enumerates fast/slow interleaving extremes to catch state races such as asking a question before the recorder switches off.

```bash
node scripts/cues.mjs assets/cues.json --stress --svg cues.svg
```

<details>
<summary><strong>View live SVG rendered directly by <code>cues.mjs</code></strong></summary>
<p align="center">
  <img src="docs/assets/demo-cues.svg" alt="Live SVG rendered by cues.mjs" width="100%">
</p>
</details>

### 3. Single-take failure backtracking solver (`coverage.mjs`)

Drops each planned take and its dependents one by one, proving before you spend a cent whether backup clips can cover every shot without colliding on the same source frames.

```bash
node scripts/coverage.mjs assets/coverage.json
```

```text
96 frames, 4s. Existing footage: no valid combination. Planned all-succeed: fits.
Requests: 2 / 2, Cost: 90 / 90 units.
Drop primary_hand_take    -> NO SOLUTION ("grip" and "release" collide on side_backup)
Drop chained_followup     -> fits
Drop side_backup          -> fits
```

### Complete 14-tool reference

| Script | What it proves | FFmpeg |
| :--- | :--- | :---: |
| `lessons.mjs` | Versioned append-only production memory with stage recall, history, atomic commits, and PII guards | No |
| `guide.mjs` | One-page semantic map and section extractor (`--id "voices#2"`) for all 14 manuals | No |
| `stage.mjs` | 3D camera frustum projection, point-to-point LOS, axis checks, mid-move occlusion, one-sided panels, SVG export | No |
| `cues.mjs` | Dialogue timing / WAV checks, exclusive hand/mouth resources, state tracking, `--stress` witnesses, SVG export | Optional |
| `coverage.mjs` | Request/cost budget check, prerequisite propagation, and single-take drop backtracking solver | No |
| `windows.mjs` | Dual-screen, looped, and walk-by exhibition viewing-window solver | No |
| `audit_storyboard.mjs` | Net shot durations, speech windows, retention blocks, locked assets, source shortfall, and request cap | No |
| `cut.mjs` | Frame-exact straight-cut checker (plus legacy `offsets`) and H.264/AAC workprint renderer | Render |
| `rushes.mjs` | Directory PTS timestamp scanner (VFR detection) and auto/manual cut contact sheets | Yes |
| `evidence.mjs` | Exact display-order PNG frame extractor and fixed-step sampling miss-rate calculation | Yes |
| `screening_pack.mjs` | Context-stripped numbered frame pages and per-page mono audio slices for blind cold reads | Yes |
| `review_media.mjs` | Decode, near-black, silence, LUFS/dBTP, local-luma freeze regions (`--detail`), hidden AI cuts, MP4 `faststart` (`--require-faststart`), and lossless audio `sha256` verification (`--verify-audio-source`) | Yes |
| `code2video.mjs` | Zero-dependency Chrome/Edge CDP + FFmpeg deterministic HTML/CSS/SVG frame renderer (with `--transparent` alpha overlays) and separate `verify.json` frame verifier | Yes |
| `media.mjs` | Shared `ffprobe`/`ffmpeg` wrapper | Yes |

---

## Honest delivery taxonomy

No automated tool signs off on artistic quality. [acceptance-gate.md](skills/humanistic-microfilm/references/acceptance-gate.md) enforces four evidence-bound statuses:

1. **Script / Previz:** proves paper structure, geometry, or timing only.
2. **Incomplete:** missing essential action, decode errors, or unmet hard constraints.
3. **Candidate master (pending human full-speed watch):** complete export not yet watched and heard continuously at 1x speed on target playback.
4. **Confirmed master:** granted only after full-speed watch, join verification, and sign-off on that exact file. Re-exporting resets status.

Companion printable six-line sheet: [docs/checklist.md](docs/checklist.md). Full release notes: [CHANGELOG.md](CHANGELOG.md).

---

## Verification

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

## Attribution and license

Released under the **MIT License** ([LICENSE](LICENSE)). Portions of the filmmaking methodology were adapted, rewritten, and expanded in Chinese from [smixs/visual-skills](https://github.com/smixs/visual-skills) under **CC BY 4.0** (the upstream author does not endorse this derivative work). Additional concepts credit `JamesDimachkie/make-the-film`, `62656456/ai-film-skills`, `Shanyin-ai`, `MasterLeos`, `jnMetaCode`, `AGTurbo`, `OpenTimelineIO`, `StoryEval`, `DirectorBench`, and published director interviews and research papers. Full provenance lives in [skills/humanistic-microfilm/ATTRIBUTION.md](skills/humanistic-microfilm/ATTRIBUTION.md).
