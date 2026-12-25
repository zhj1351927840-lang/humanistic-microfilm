#!/usr/bin/env node
// 零依赖跨平台安装脚本：一键将 humanistic-microfilm 安装到国内与海外主流 Agent 的技能目录。
// 默认开启 --keep-lessons：重复安装升级时自动保留你本地已经进化沉淀的 references/lessons.jsonl。
import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const SKILL_NAME = 'humanistic-microfilm'
const REPO_ROOT = fileURLToPath(new URL('.', import.meta.url))
const SKILL_SRC = join(REPO_ROOT, 'skills', SKILL_NAME)

const TARGETS = {
  agents:     { label: '通用标准 (.agents / Codex / Antigravity)', project: '.agents/skills',     global: '.agents/skills' },
  'trae-cn':  { label: 'Trae CN (字节跳动国内版)',                 project: '.trae/skills',       global: '.trae-cn/skills' },
  trae:       { label: 'Trae (国际版)',                           project: '.trae/skills',       global: '.trae/skills' },
  qoder:      { label: 'Qoder / 通义灵码 (阿里)',                  project: '.qoder/skills',      global: '.qoder/skills' },
  qwen:       { label: 'Qwen Code (通义千问 CLI)',                 project: '.qwen/skills',       global: '.qwen/skills' },
  codebuddy:  { label: 'CodeBuddy (腾讯)',                        project: '.codebuddy/skills',  global: '.codebuddy/skills' },
  kimi:       { label: 'Kimi Code / Kimi CLI (月之暗面)',          project: '.kimi-code/skills',  global: '.kimi-code/skills' },
  openclaw:   { label: 'OpenClaw (龙虾)',                         project: 'skills',             global: '.openclaw/skills' },
  claude:     { label: 'Claude Code',                            project: '.claude/skills',     global: '.claude/skills' },
  cursor:     { label: 'Cursor',                                 project: '.cursor/skills',     global: '.cursor/skills' },
  gemini:     { label: 'Gemini CLI',                             project: '.gemini/skills',     global: '.gemini/skills' },
  cline:      { label: 'Cline',                                  project: '.cline/skills',      global: '.cline/skills' },
}

function usage() {
  console.log(`
humanistic-microfilm 零依赖安装器（适配国内与海外主流 Agent，无需联网或 npm install）

用法:
  node install.mjs --target <名称[,名称...]> [--global | --project <目录>] [--fresh-lessons] [--dry-run]
  node install.mjs --list

常用示例:
  node install.mjs --target trae-cn --global              # 全局安装到 Trae CN
  node install.mjs --target qoder,codebuddy,kimi --global # 同时全局安装到 Qoder、CodeBuddy、Kimi Code
  node install.mjs --target openclaw --global             # 全局安装到 OpenClaw
  node install.mjs --target agents --project .            # 安装到当前项目的 .agents/skills/
  node install.mjs --target claude --global               # 全局安装到 Claude Code

选项:
  --target <list>   目标 Agent，支持逗号分隔多个，或传 all-cn（全部国内常用）/ all（全部）
  --global, -g      安装到用户全局目录（~）；默认安装到当前工作目录（项目级）
  --project <dir>   指定项目根目录（项目级安装）
  --fresh-lessons   覆盖目标目录已有 lessons.jsonl（默认自动保留你本地已沉淀的经验库）
  --dry-run         仅预览安装路径，不写入文件
  --list            列出所有支持的目标 Agent 及对应路径
`.trim())
}

function listTargets() {
  for (const [id, info] of Object.entries(TARGETS)) {
    console.log(`${id.padEnd(10)} | ${info.label}`)
    console.log(`           | 项目级: ${info.project}/${SKILL_NAME}   全局: ~/${info.global}/${SKILL_NAME}`)
  }
}

function parseArgs(argv) {
  const opts = { targets: [], global: false, project: process.cwd(), freshLessons: false, dryRun: false, list: false, help: false }
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    if (arg === '--help' || arg === '-h') opts.help = true
    else if (arg === '--list') opts.list = true
    else if (arg === '--global' || arg === '-g') opts.global = true
    else if (arg === '--fresh-lessons') opts.freshLessons = true
    else if (arg === '--dry-run') opts.dryRun = true
    else if (arg === '--target' || arg === '-t') {
      const val = argv[++i]
      if (!val) throw new Error('--target 缺少参数')
      opts.targets.push(...val.split(',').map(s => s.trim().toLowerCase()).filter(Boolean))
    } else if (arg === '--project' || arg === '-p') {
      const val = argv[++i]
      if (!val) throw new Error('--project 缺少目录参数')
      opts.project = resolve(val)
    } else {
      throw new Error(`未知参数: ${arg}`)
    }
  }
  return opts
}

function expandTargets(list) {
  const out = new Set()
  for (const raw of list) {
    if (raw === 'all') Object.keys(TARGETS).forEach(k => out.add(k))
    else if (raw === 'all-cn') ['trae-cn', 'qoder', 'qwen', 'codebuddy', 'kimi', 'openclaw', 'agents'].forEach(k => out.add(k))
    else if (raw === 'kimi-cli' || raw === 'kimi-code') out.add('kimi')
    else if (TARGETS[raw]) out.add(raw)
    else throw new Error(`不支持的目标 "${raw}"。运行 node install.mjs --list 查看支持列表。`)
  }
  return [...out]
}

try {
  const opts = parseArgs(process.argv.slice(2))
  if (opts.help || (!opts.list && !opts.targets.length)) {
    usage()
    process.exit(opts.help ? 0 : 1)
  }
  if (opts.list) {
    listTargets()
    process.exit(0)
  }
  if (!existsSync(join(SKILL_SRC, 'SKILL.md'))) {
    throw new Error(`未找到技能源目录: ${SKILL_SRC}`)
  }

  const chosen = expandTargets(opts.targets)
  const home = homedir()
  const baseDir = opts.global ? home : opts.project

  for (const id of chosen) {
    const spec = TARGETS[id]
    const rel = opts.global ? spec.global : spec.project
    const dest = resolve(baseDir, rel, SKILL_NAME)
    const lessonsDest = join(dest, 'references', 'lessons.jsonl')
    const hadLessons = existsSync(lessonsDest)

    if (opts.dryRun) {
      console.log(`[dry-run] ${id} (${spec.label}) -> ${dest}${hadLessons && !opts.freshLessons ? ' (保留已有 lessons.jsonl)' : ''}`)
      continue
    }

    let preservedLessons = null
    if (hadLessons && !opts.freshLessons) {
      preservedLessons = readFileSync(lessonsDest, 'utf8')
    }

    mkdirSync(dest, { recursive: true })
    cpSync(SKILL_SRC, dest, { recursive: true, force: true })

    if (preservedLessons !== null) {
      writeFileSync(lessonsDest, preservedLessons, 'utf8')
    }

    const note = preservedLessons !== null ? '（已自动保留原有经验库 lessons.jsonl）' : ''
    console.log(`已安装 [${id}] ${spec.label} -> ${dest}${note}`)
  }
} catch (err) {
  console.error(`安装失败: ${err.message}`)
  process.exit(1)
}
