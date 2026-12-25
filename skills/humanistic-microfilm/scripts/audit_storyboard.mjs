#!/usr/bin/env node
// 分镜只校验可判断的结构与制作条件。剧情、动机、节奏是否成立，留给冷读和实剪。
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const num = Number.isFinite
const positive = x => num(x) && x > 0
const nonblank = x => typeof x === 'string' && !!x.trim()
const record = x => x !== null && typeof x === 'object' && !Array.isArray(x)
const present = x => x !== undefined
const eps = 0.00001
const fmt = x => String(+x.toFixed(4))

export function audit(d, stage = 'plan') {
  const errors = [], warnings = []
  const issue = (level,code,at,message) => level.push({code,at,message})
  const err = (code,at,msg) => issue(errors,code,at,msg)
  const note = (code,at,msg) => issue(warnings,code,at,msg)
  const ready = stage === 'generate'
  const risk = ready ? err : note
  const summary = {stage, shots:0, seconds:0, generation_requests:0, dialogue_turns:0, zh_chars:0, en_words:0, speech_cues:0, counted_from:"none", untranscribed_cues:0}
  const result = () => ({ok: !errors.length, summary, errors, warnings, scope:'仅检查已声明的时间、引用和制作条件，未验实际素材、授权、模型能力或艺术效果。'})
  if (!['plan','generate'].includes(stage)) err('STAGE','stage','只支持 plan 或 generate')
  if (!record(d)) { err('TYPE','$','根节点应为对象'); return result() }

  function table(field) {
    const map = new Map(), rows = []
    const val = d[field]
    if (!present(val)) return {map,rows}
    if (!Array.isArray(val)) { err('TYPE',field,'应为数组'); return {map,rows} }
    val.forEach((row,i) => {
      const at = field+'['+i+']'
      if (!record(row)) {err('TYPE',at,'应为对象'); return}
      rows.push(row)
      if (!nonblank(row.id) || row.id!==row.id.trim()) err('ID',at,'缺少字符串编号或编号带有首尾空格')
      else if (map.has(row.id)) err('DUPLICATE',at,'重复编号 '+row.id)
      else map.set(row.id,row)
    })
    return {map,rows}
  }
  function refs(value,known,at,code) {
    if (!present(value)) return []
    if (!Array.isArray(value)) {err('TYPE',at,'引用必须是编号数组');return []}
    const ok = new Set()
    for(const id of value){
      if(!nonblank(id) || !known.has(id)) err(code,at,'不存在的引用 '+String(id))
      else if(ok.has(id)) err('DUP_REF',at,'重复引用 '+id)
      else ok.add(id)
    }
    return [...ok]
  }
  const assets=table('assets'), gens=table('generation_blocks'), blocks=table('retention_blocks')
  const shots=table('shots'), cues=table('audio_cues')
  if(!shots.rows.length) err('SHOTS','shots','至少需要一个镜头')
  if(!positive(d.target_duration_s)) err('TIME','target_duration_s','需要正数秒')
  if(present(d.model_max_clip_s) && !positive(d.model_max_clip_s)) err('GEN_LIMIT','model_max_clip_s','单次上限应为正数秒')
  if(present(d.silent_film) && typeof d.silent_film!=='boolean') err('TYPE','silent_film','旧字段应为布尔值')
  if(present(d.speech) && !['dialogue','sparse','voiceover','none','indistinct'].includes(d.speech)) err('SPEECH','speech','未知言语模式')
  if(present(d.audio) && !['designed','continuous','mute'].includes(d.audio)) err('AUDIO','audio','未知声轨模式')
  const noWords=d.silent_film===true || d.speech==='none' || d.audio==='mute'
  if((d.silent_film===true || d.audio==='mute') && present(d.speech) && d.speech!=='none') err('SPEECH_CONFLICT','speech','言语声明与无对白或全静音冲突')
  const usage = new Map(), ranges = new Map()
  const hasStates = shots.rows.some(s=>present(s.state_in)||present(s.state_out))
  let t=0, spoken=false
  function measure(line){
    const zh=(line.match(/\p{Script=Han}/gu)||[]).length
    const en=(line.match(/[A-Za-z]+(?:['’-][A-Za-z]+)*|[0-9]+/g)||[]).length
    return {zh,en,turns:line.split(/\s*\/\s*/).filter(nonblank).length,estimate:zh/4.4+en/2.8}
  }
  function totalSpeech(item,source) {
    summary.zh_chars+=item.zh;summary.en_words+=item.en;summary.dialogue_turns+=item.turns
    summary.counted_from=source
  }
  for(const [i,s] of shots.rows.entries()){
    const at='shots['+i+'] '+(s.id??'')
    if(!positive(s.dur_s)){err('TIME',at,'dur_s 必须是正数');continue}
    const end=t+s.dur_s
    if(!num(end)){err('TIME',at,'累计时长溢出');continue}
    for(const [k,expect] of [['start_s',t],['end_s',end]]) {
      if(present(s[k]) && (!num(s[k])||Math.abs(s[k]-expect)>eps)) err('SHOT_RANGE',at,k+' 与顺排位置 '+fmt(expect)+' 秒不符')
    }
    ranges.set(s.id,[t,end])
    t=end
    if(!nonblank(s.action) && !nonblank(s.visual)) err('VISUAL',at,'缺少可见内容，黑场或静帧也可明写')
    if(hasStates && (!nonblank(s.state_in)||!nonblank(s.state_out))) note('STATE',at,'本表有镜头状态，此镜缺少起始或结束状态，复核需要承接的动作')
    if(present(s.retention_block) && !blocks.map.has(s.retention_block)) err('BLOCK_REF',at,'未知段落 '+String(s.retention_block))
    if(present(s.source) && !nonblank(s.source)) err('SOURCE',at,'source 应描述既有素材或其他画面来源')
    if(present(s.gen_block)){
      if(!gens.map.has(s.gen_block)) err('GEN_REF',at,'未知生成块 '+String(s.gen_block))
      else usage.set(s.gen_block,(usage.get(s.gen_block)??0)+s.dur_s)
    }else if((ready||gens.rows.length) && !nonblank(s.source)) err('SOURCE',at,'需写生成块 gen_block 或其他画面来源 source')
    if(present(s.dialogue) && typeof s.dialogue!=='string') err('TYPE',at,'dialogue 需为字符串')
    if(present(s.speech_window_s) && !positive(s.speech_window_s)) err('TIME',at,'speech_window_s 应为正数秒')
    if(nonblank(s.dialogue)){
      spoken=true
      const item=measure(s.dialogue)
      totalSpeech(item,'shots')
      const est=item.estimate, window=positive(s.speech_window_s)?s.speech_window_s:s.dur_s
      if(est>window*1.05) note('SPEECH_TIME',at,'对白粗估 '+est.toFixed(1)+' 秒，窗口 '+fmt(window)+' 秒。核实读法、换气及跨镜时间')
    }
  }
  summary.shots=shots.rows.length
  summary.seconds=+fmt(t)
  if(positive(d.target_duration_s) && Math.abs(t-d.target_duration_s)>eps) err('TOTAL','shots','顺排 '+fmt(t)+' 秒，目标 '+d.target_duration_s+' 秒')
  for(const k of ['peak_ts','final_image_ts']){
    if(present(d[k]) && (!num(d[k])||d[k]<0||d[k]>=t)) err('MARKER',k,'标记应落在实际可见画面内，不含结束点')
  }
  const interval=(row,at)=>{
    if(!num(row.start_s) || !num(row.end_s) || row.start_s<0 || row.end_s<=row.start_s || row.end_s>t+eps){
      err('RANGE',at,'需满足 0 ≤ 起点 < 终点 ≤ 成片时长');return false
    }
    return true
  }
  let cursor=0
  if(present(d.retention_blocks) && !blocks.rows.length) err('COVERAGE','retention_blocks','已声明连续分段但没有内容。若不分段请一并移除关联引用')
  for(const [i,b] of blocks.rows.entries()){
    const at='retention_blocks['+i+'] '+(b.id??'')
    const ids=refs(b.shots,shots.map,at+'.shots','SHOT_REF')
    if(!interval(b,at)) continue
    const gap=b.start_s-cursor
    if(Math.abs(gap)>eps) err(gap>0?'GAP':'OVERLAP',at,'相对上一段终点 '+fmt(cursor)+' 秒有 '+fmt(Math.abs(gap))+' 秒'+(gap>0?'空档':'重叠'))
    cursor=b.end_s
    if(!nonblank(b.gift)) note('PURPOSE',at,'未写观众在此段获得的体验或等待的事')
    if(!present(b.sound) && !d.audio) note('SOUND',at,'该段未说明声音或静默意图')
    if(present(b.sound) && !record(b.sound) && !nonblank(b.sound)) err('TYPE',at+'.sound','应为声音说明或对象')
    if(record(b.sound) && !nonblank(b.sound.sfx_event) && !nonblank(b.sound.description) && !['named-silence','continuous'].includes(b.sound.mode)) note('SOUND',at,'声音对象中缺少可核对的事件或持续方式')
    if(d.audio==='mute' && record(b.sound) && ['diegetic','non-diegetic','both'].includes(b.sound.mode)) err('AUDIO_CONFLICT',at,'全静音声明和分段声源冲突')
    for(const id of ids){
      const s=shots.map.get(id)
      if(present(s.retention_block) && s.retention_block!==b.id) err('BLOCK_LINK',at,id+' 的段落反向引用不符')
      const r=ranges.get(id)
      if(r && (r[1]<=b.start_s+eps||r[0]>=b.end_s-eps)) err('BLOCK_TIME',at,id+' 与段落时间没有交集')
    }
  }
  if(blocks.rows.length && Math.abs(cursor-t)>eps) err('COVERAGE','retention_blocks','末段结束 '+fmt(cursor)+' 秒，需覆盖至 '+fmt(t)+' 秒')
  for(const [id,s] of shots.map){
    const b=blocks.map.get(s.retention_block)
    if(!b)continue
    const r=ranges.get(id)
    if(r && (r[0]<b.start_s-eps||r[1]>b.end_s+eps)) err('BLOCK_TIME',id,'镜头超出指定段落。跨段镜头请用各段 shots 表达交集')
    if(Array.isArray(b.shots) && !b.shots.includes(id)) err('BLOCK_LINK',id,'段落未列出反向引用的镜头')
  }
  const countCues=summary.counted_from!=='shots'
  for(const [i,c] of cues.rows.entries()){
    const at='audio_cues['+i+']'
    interval(c,at)
    if(!nonblank(c.event))err('SOUND',at,'缺少声音事件说明')
    if(['dialogue','voiceover'].includes(c.kind)){
      spoken=true
      summary.speech_cues++
      if(present(c.text)&&typeof c.text!=='string')err('TYPE',at,'语音正文 text 应为字符串')
      if(nonblank(c.text)){
        const item=measure(c.text)
        if(countCues)totalSpeech(item,'audio_cues')
        const sec=c.end_s-c.start_s
        if(positive(sec)&&item.estimate>sec*1.05)note('CUE_TIME',at,'估读 '+item.estimate.toFixed(1)+' 秒，实排 '+fmt(sec)+' 秒。请听原声核实，不据估算改速')
      }else summary.untranscribed_cues++
    }
    if(d.audio==='mute' && c.kind!=='silence')err('AUDIO_CONFLICT',at,'全静音项目不能有可听事件')
  }
  if(noWords&&spoken) err('SPEECH_CONFLICT','speech','无对白声明与实写对白或旁白冲突。无对白有声用 speech=none，无声用 audio=mute')
  const needed=new Set()
  for(const [i,g] of gens.rows.entries()){
    const at='generation_blocks['+i+'] '+(g.id??'')
    const ids=refs(g.assets,assets.map,at+'.assets','ASSET_REF')
    if(present(g.reused) && typeof g.reused!=='boolean') err('TYPE',at,'reused 应为布尔值')
    if(!positive(g.duration_s)) err('GEN_TIME',at,'duration_s 应为正数秒')
    if(!usage.has(g.id)){note('UNUSED',at,'未被镜头引用，未计入本次生成');continue}
    const used=usage.get(g.id)
    if(positive(g.duration_s) && used>g.duration_s+eps){
      note('SOURCE_RISK',at,'原速不复用需 '+fmt(used)+' 秒，计划 '+g.duration_s+' 秒。'+(nonblank(g.coverage_note)?'已记方案，待验 '+g.coverage_note:'核对实片或列明补足方式'))
    }
    if(g.reused===true)continue
    for(const id of ids)needed.add(id)
    const cap=g.max_clip_s??d.model_max_clip_s
    if(present(g.max_clip_s) && !positive(g.max_clip_s))err('GEN_LIMIT',at,'单次上限须为正数秒')
    if(positive(cap)&&g.duration_s>cap+eps)err('GEN_LIMIT',at,'计划时长超出声明的单次上限 '+cap+' 秒')
    if(!positive(cap) && ready) note('CAP_UNKNOWN',at,'未给单次上限，生成前须按入口复核')
    if(!nonblank(g.prompt))risk('PROMPT',at,'缺少可提交的生成描述')
    const attempts=present(g.attempts)?g.attempts:1
    if(!Number.isSafeInteger(attempts)||attempts<1)err('ATTEMPTS',at,'attempts 应为至少 1 的整数，包含预留重试')
    else summary.generation_requests+=attempts
  }
  for(const id of needed){
    const a=assets.map.get(id)
    if(a.status!=='locked')risk('ASSET_LOCK',id,'被待生镜头引用，尚未标为 locked')
    if(!nonblank(a.passport) && !nonblank(a.role)) risk('ASSET_ROLE',id,'缺少参考用途或辨认描述')
  }
  if(present(d.max_requests)){
    if(!Number.isSafeInteger(d.max_requests)||d.max_requests<0)err('BUDGET','max_requests','应为非负整数')
    else if(summary.generation_requests>d.max_requests) err('BUDGET','max_requests','预排 '+summary.generation_requests+' 次，超出 '+d.max_requests+' 次上限')
  }
  if(ready && !summary.generation_requests)note('NO_GENERATION','generation_blocks','本表未发现待提交的生成块')
  return result()
}

function main(){
  const args=process.argv.slice(2)
  let stage='plan',file,asJSON=false
  for(let i=0;i<args.length;i++){
    if(args[i]==='--json')asJSON=true
    else if(args[i]==='--stage')stage=args[++i]??''
    else if(!file&&!args[i].startsWith('--'))file=args[i]
    else throw Error('参数无法识别 '+args[i])
  }
  if(!file || !['plan','generate'].includes(stage))throw Error('用法 node audit_storyboard.mjs 分镜.json [--stage plan|generate] [--json]')
  const r=audit(JSON.parse(readFileSync(resolve(file),'utf8').replace(/^\uFEFF/,'')),stage)
  if(asJSON)console.log(JSON.stringify(r,null,2))
  else{
    const s=r.summary
    const words=s.counted_from==='none'?'无可统计的对白正文':(s.counted_from==='shots'?'仅按镜头':'仅按声轨正文')+'统计 '+s.zh_chars+' 个汉字、'+s.en_words+' 个英文词或数字组'
    console.log('SUMMARY: '+s.shots+' 镜 | '+s.seconds+' 秒 | 预排生成 '+s.generation_requests+' 次 | '+s.speech_cues+' 段语音事件 | '+words)
    console.log('RESULT:  '+r.errors.length+' error(s), '+r.warnings.length+' warning(s)')
    for(const [tag,list] of [['ERROR',r.errors],['WARN',r.warnings]])for(const x of list)console.error('  '+tag+' ['+x.code+'] '+x.at+'  '+x.message)
    console.log(r.scope)
  }
  process.exitCode=r.ok?0:1
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
  try{main()}catch(e){console.error('分镜读取失败：'+e.message);process.exitCode=2}
}
