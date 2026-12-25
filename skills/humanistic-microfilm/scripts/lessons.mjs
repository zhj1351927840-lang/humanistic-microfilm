#!/usr/bin/env node
// 经验属于本地技能。只读写固定数据文件，不执行条目文本。
import { closeSync, fsyncSync, openSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const file = fileURLToPath(new URL('../references/lessons.jsonl', import.meta.url))
const stages = ['构思','剧作','表演','画面','生成','剪辑','声音','审片']
const states = ['待验证','已核实','用户偏好','已停用']
const fields = ['主题','阶段','状态','适用','发现','下次','例外','依据']
const out = value => console.log(JSON.stringify(value))
function normalize(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input) ||
      Object.keys(input).some(k=>![...fields,'版本','时间'].includes(k))) throw Error('条目格式或字段有误')
  const row = {}
  for (const key of fields) {
    const v = input[key]
    if (typeof v !== 'string' || !v.trim() || v.length > (key==='主题'?50:300) || /[\x00-\x1f]/.test(v)) {
      throw Error('请填写简短单行字段「'+key+'」')
    }
    // 凭据和私密原文须在输入前排除。此处只兜底拦下明显误贴的内容。
    if (/(?:https?:\/\/|[a-z]:[\\/]|[\w.+-]+@[\w.-]+\.\w+|(?:bearer\s+|sk-)[\w.-]{10,}|(?:api[_ -]?key|cookie|token|password|密钥|密码)\s*[:=：])/i.test(v)) {
      throw Error('请移除链接、绝对路径、联系方式或凭据，改用匿名摘要')
    }
    row[key] = v.trim().normalize('NFC')
  }
  if (!stages.includes(row.阶段) || !states.includes(row.状态)) throw Error('阶段或状态不在约定范围内')
  if (!Number.isSafeInteger(input.版本) || input.版本<0) throw Error('版本必须为非负整数，新条目用 0')
  return {...row,版本:input.版本}
}
const same = (a,b) => fields.every(k=>a[k]===b[k])
function read() {
  const rows = [], current = new Map()
  const raw = readFileSync(file,'utf8').replace(/^\uFEFF/,'')
  for (const line of raw.split(/\r?\n/)) {
    if (!line.trim()) continue
    const v = JSON.parse(line), row = normalize(v)
    if (row.版本 !== (current.get(row.主题)?.版本 ?? 0)+1 || !Number.isFinite(Date.parse(v.时间))) {
      throw Error('历史版本或时间异常，保留原文件，请先检查')
    }
    row.时间 = v.时间
    rows.push(row)
    current.set(row.主题,row)
  }
  return {rows,current,raw}
}
function save(batch) {
  if (!Array.isArray(batch) || !batch.length) throw Error('输入应为非空数组')
  const entries = batch.map(normalize)
  if (new Set(entries.map(r=>r.主题)).size!==entries.length) throw Error('同批同主题请合并成一条')
  // 独占临时文件，先检查整批，再原子替换。并发写入失败时由调用方重读合并。
  const tmp = file+'.pending'
  const fd = openSync(tmp,'wx')
  let committed=false, closed=false
  try {
    const {current,raw} = read()
    const append=[]
    for (const item of entries) {
      const old = current.get(item.主题)
      if (old && same(old,item)) continue
      if ((old?.版本 ?? 0)!==item.版本) throw Error('版本冲突，请重读后合并，未写入本批')
      if (!old && item.状态==='已停用') throw Error('不能停用不存在的条目')
      append.push({...item,版本:item.版本+1,时间:new Date().toISOString()})
    }
    if (append.length) {
      const next = raw+(raw && !raw.endsWith('\n')?'\n':'')+append.map(r=>JSON.stringify(r)+'\n').join('')
      writeFileSync(fd,next,'utf8')
      fsyncSync(fd)
      closeSync(fd)
      closed=true
      renameSync(tmp,file)
      committed=true
    }
    const after = read().current
    if (!entries.every(e=>same(after.get(e.主题),e))) throw Error('回读不一致，请检查最新版本')
    out({写入:append.length,跳过重复:batch.length-append.length,已核对:entries.map(e=>[e.主题,after.get(e.主题).版本])})
  } finally {
    if (!closed) closeSync(fd)
    if (!committed) unlinkSync(tmp)
  }
}
try {
  const [op='list',...args]=process.argv.slice(2)
  if (op==='save' && !args.length) save(JSON.parse(readFileSync(0,'utf8').replace(/^\uFEFF/,'')))
  else if (op==='history' && args.length===1) {
    const found=read().rows.filter(r=>r.主题===args[0])
    if (!found.length) throw Error('没有这个主题的记录')
    found.forEach(out)
  } else if (op==='list' && args.every(s=>stages.includes(s))) {
    for (const r of read().current.values()) {
      if (!args.length) out({主题:r.主题,阶段:r.阶段,状态:r.状态,版本:r.版本})
      else if (args.includes(r.阶段) && r.状态!=='已停用') out(r)
    }
  } else throw Error('用法 lessons.mjs list [阶段…] | history 主题 | save（标准输入）')
} catch(e) {
  console.error(e instanceof SyntaxError?'数据格式错误，请检查输入及经验文件。':e.code==='EEXIST'?'另一次写入进行中或留有未提交文件，请核对后再试。':e.message)
  process.exitCode=1
}
