#!/usr/bin/env node
// 完整解码主画面，逐条检查音轨。只给复看位置，不给成片签字。
import { basename, extname } from 'node:path'
import { closeSync, openSync, readSync, statSync } from 'node:fs'
import { probe, filePath, run, rational, round, parseCLI, isMain, readJSON } from './media.mjs'

/**
 * Inspect top-level ISO BMFF / MP4 boxes without reading media payloads
 * to determine whether `moov` appears before `mdat` (+faststart).
 */
export function inspectMp4Faststart(path) {
  const ext = extname(path).toLowerCase()
  if (!['.mp4', '.m4v', '.mov'].includes(ext)) {
    return { is_mp4: false, has_moov: false, has_mdat: false, moov_before_mdat: null, atoms: [] }
  }
  const size = statSync(path).size
  const fd = openSync(path, 'r')
  const buf = Buffer.alloc(16)
  const atoms = []
  let offset = 0, guard = 0
  try {
    while (offset + 8 <= size && guard < 256) {
      guard++
      const n = readSync(fd, buf, 0, Math.min(16, size - offset), offset)
      if (n < 8) break
      const s32 = buf.readUInt32BE(0)
      const type = buf.subarray(4, 8).toString('ascii')
      let boxSize = s32
      if (s32 === 1) {
        if (n < 16) break
        boxSize = Number(buf.readBigUInt64BE(8))
      } else if (s32 === 0) {
        boxSize = size - offset
      }
      if (!Number.isFinite(boxSize) || boxSize < 8) break
      atoms.push(type)
      offset += boxSize
    }
  } finally {
    closeSync(fd)
  }
  const moovIdx = atoms.indexOf('moov'), mdatIdx = atoms.indexOf('mdat')
  const hasMoov = moovIdx !== -1, hasMdat = mdatIdx !== -1
  return { is_mp4: true, has_moov: hasMoov, has_mdat: hasMdat, moov_before_mdat: hasMoov && hasMdat ? moovIdx < mdatIdx : null, atoms }
}

/**
 * Compute byte-level SHA-256 hash of a compressed audio stream (packet payload)
 * without re-encoding, to verify lossless audio pass-through during video repair/remux.
 */
export function computeAudioStreamHash(path, streamSpec = '0:a:0') {
  const item = filePath(path)
  const res = run('ffmpeg', ['-v', 'error', '-nostdin', '-protocol_whitelist', 'file', '-i', item, '-map', streamSpec, '-c:a', 'copy', '-f', 'hash', '-hash', 'sha256', '-'], 180000)
  const m = res.stdout.match(/SHA256=([0-9a-fA-F]{64})/)
  if (!m) throw Error('未读取到音轨哈希输出：' + res.stdout.trim())
  return m[1].toLowerCase()
}

function spots(log,pattern) {
  return [...log.matchAll(pattern)].map(m=>({start_s:+m[1],end_s:+m[2]}))
}
function pairs(log,name,end) {
  const found=[],re=new RegExp(name+'_(start|end)[:=]\\s*(-?[.0-9e+\\-]+)','gi')
  let start=null
  for(const [,what,value] of log.matchAll(re)){
    if(!Number.isFinite(+value)) continue
    if(what==='start')start=+value
    else if(start!==null){found.push({start_s:start,end_s:+value});start=null}
  }
  if(start!==null)found.push({start_s:start,end_s:end,open:true})
  return found
}
function decode(path,stream,filters){
  const flag=stream.type==='audio'?'-af':'-vf'
  return run('ffmpeg',['-hide_banner','-nostdin','-nostats','-xerror','-protocol_whitelist','file','-i',path,'-map','0:'+stream.index,flag,filters,'-f','null','-'],600000).stderr
}
function endpoints(s){
  return s.start_s===null||s.duration_s===null?null:round(s.start_s+s.duration_s)
}
// 全幅均值可能漏掉黑底细线。逐帧比较亮度，仅给变化外接框，不能推断主体和运动质量。
function detailPass(path,v,intervals) {
  const graph='format=gray,tblend=all_mode=difference,bbox=min_val=36,metadata=mode=print:file=-'
  const text=run('ffmpeg',['-hide_banner','-loglevel','error','-nostdin','-xerror','-protocol_whitelist','file','-i',path,'-map','0:'+v.index,'-an','-vf',graph,'-f','null','-'],600000).stdout
  const boxes=[]
  for(const item of text.split(/(?=^frame:)/m)){
    const at=item.match(/pts_time:([.0-9e+\-]+)/i)
    if(!at)continue
    const bbox=Object.fromEntries([...item.matchAll(/lavfi\.bbox\.(x1|x2|y1|y2|w|h)=(\d+)/g)].map(m=>[m[1],+m[2]]))
    if(bbox.w&&bbox.h)boxes.push({time_s:+at[1],...bbox})
  }
  for(const span of intervals){
    // 跳过起点这一次跨镜比较，防止将进入定格时的切换算成段内活动。
    const region=boxes.filter(b=>b.time_s>span.start_s+.0001&&(span.end_s===null||b.time_s<span.end_s-.0001))
    span.changes={pairs:region.length,first:region[0]??null,last:region.at(-1)??null}
  }
  return {threshold:36,changed_pairs:boxes.length,scope:'解码相邻画格亮度差超过阈值的外接框。计数包含切镜、颗粒和压缩变化，不代表演员在动。段内计数不含起止点。'}
}
// 对照剪点表寻找素材内部的强突变。阈值用来提名复看位置，不能认定漏剪或自动下刀。
function cutCompare(path,v,filename){
  const d=readJSON(filePath(filename))
  if(!d||!Array.isArray(d.cuts)||!d.cuts.length||!Number.isSafeInteger(d.fps)||d.fps<1)throw Error('对照表需要整数 fps 和非空 cuts')
  const plan=[]
  let current=0
  for(const c of d.cuts){
    if(!c||!Number.isSafeInteger(c.in_frame)||!Number.isSafeInteger(c.out_frame)||c.in_frame<0||c.in_frame>=c.out_frame||
        (c.at_frame!==undefined&&current!==c.at_frame))throw Error('对照表没有可确定的顺排区间，请先用 cut.mjs 检查')
    if(current)plan.push({id:c.id,frame:current})
    current+=c.out_frame-c.in_frame
  }
  if(d.fps!==rational(v.fps)||d.fps!==rational(v.nominal_fps)||v.start_s!==0||v.frames!==current)throw Error('对照表与视频的帧率、总帧数或起点不同，不能按同一时间基复查')
  const filter="scale=240:-2,select='gt(scene,0.20)',metadata=mode=print:key=lavfi.scene_score:file=-"
  const log=run('ffmpeg',['-nostdin','-hide_banner','-v','error','-xerror','-protocol_whitelist','file','-i',path,'-map','0:'+v.index,'-an','-vf',filter,'-f','null','-'],600000).stdout
  const candidates=[]
  for(const m of log.matchAll(/pts_time:([.0-9e+\-]+)[^\n]*\n\s*lavfi\.scene_score=([.0-9e+\-]+)/g)){
    const f=Math.round(+m[1]*d.fps)
    const near=plan.find(p=>Math.abs(p.frame-f)<=1)
    candidates.push({frame:f,time_s:round(f/d.fps),score:+m[2],near_id:near?.id??null})
  }
  // 保留每一刀，包括画面变化很小的删帧。按声明的源区间回推切点两侧，不能直接判定穿帮。
  const unexpected=candidates.filter(c=>!plan.some(p=>Math.abs(c.frame-p.frame)<=1))
  const starts=[0,...plan.map(p=>p.frame)]
  const frames=[...new Set([...starts.slice(1),...unexpected.map(c=>c.frame)])].sort((a,b)=>a-b)
  let index=0
  const joins=[]
  for(const frame of frames){
    if(frame<=0||frame>=current)continue
    while(index+1<starts.length&&starts[index+1]<=frame)index++
    const boundary=starts[index]===frame
    const left=boundary?index-1:index
    const source=(i,f)=>({src:d.cuts[i].src??null,frame:d.cuts[i].in_frame+f-starts[i]})
    const before=source(left,frame-1),after=source(index,frame)
    const same=before.src&&before.src===after.src
    const gap=same?after.frame-before.frame-1:null
    const kind=!boundary?'段内候选':!before.src||!after.src?'来源未标':!same?'跨素材':
      gap>0?'同源跳过':gap<0?'同源回跳':'同源连续'
    joins.push({frame,time_s:round(frame/d.fps),kind,before,after,gap_frames:gap})
  }
  return {scope:'缩至宽 240 后检测强画面变化，允许距预定剪点一帧。闪光和急动可能误报，柔切、景别相似、暗场可能漏报。源帧按直切表推算，需回原片确认。',threshold:.20,
    planned:plan.length,detected:candidates.length,unexpected,joins,
    subtle:plan.filter(p=>!candidates.some(c=>Math.abs(c.frame-p.frame)<=1)),candidates}
}
export function review(input,expect='auto',detail=false,timeline=null,opts={}){
  if(!['auto','required','absent'].includes(expect)) throw Error('--audio 只能为 auto、required 或 absent')
  const path=filePath(input),meta=probe(path),v=meta.videos[0],errors=[],notes=[]
  if(!v)throw Error('没有可播放画面，附图不计作视频')
  const log=decode(path,v,'blackdetect=d=0.10:pix_th=0.10,freezedetect=n=-55dB:d=0.6')
  const frames=Number(log.match(/frame=\s*(\d+)\s+fps=/)?.[1]??0)
  if(!frames)errors.push('没有解码到画格')
  if(v.frames!==null&&v.frames!==frames)notes.push('封装帧数与解码计数不同，检查时间戳、变帧率或损坏')
  const video={...v,decoded_frames:frames,black:spots(log,/black_start:([.0-9e+\-]+)\s+black_end:([.0-9e+\-]+)/gi),freeze:pairs(log,'freeze',v.duration_s)}
  if(detail)video.local_change=detailPass(path,v,[...video.black,...video.freeze])
  if(timeline)video.cut_review=cutCompare(path,v,timeline)
  if(meta.videos.length>1)notes.push('多视频轨，仅检查第一条非封面视频流')
  if(rational(v.fps)!==rational(v.nominal_fps))notes.push('平均帧率与标称值不同，逐帧核对时间基')
  const faststart=inspectMp4Faststart(path)
  if(faststart.is_mp4&&faststart.has_moov&&faststart.has_mdat&&!faststart.moov_before_mdat){
    const msg='MP4 的 moov 位于 mdat 之后，缺少 +faststart（在线播放与拖动前建议用 -movflags +faststart 复封装）'
    if(opts?.requireFaststart)errors.push(msg)
    else notes.push(msg)
  }
  if(!meta.audios.length){
    if(expect==='required')errors.push('要求音轨但文件没有音轨')
    else if(expect==='auto')notes.push('无音轨，请确认全静音意图')
  }else if(expect==='absent')errors.push('要求无音轨，但发现音轨')
  const audio=meta.audios.map(a=>{
    const aLog=decode(path,a,'silencedetect=noise=-50dB:d=0.40,loudnorm=I=-16:TP=-1:LRA=11:print_format=json')
    const data=aLog.match(/\{\s*"input_i"[^{}]*\}/)?.[0]
    if(!data)throw Error('未获得音轨 '+a.index+' 的响度报告，未判通过')
    const meter=JSON.parse(data),val=x=>Number.isFinite(+x)?+x:x
    const start=a.start_s===null||v.start_s===null?null:round(a.start_s-v.start_s)
    const end=endpoints(a)===null||endpoints(v)===null?null:round(endpoints(a)-endpoints(v))
    if(start===null||end===null)notes.push('音轨 '+a.index+' 起止元数据不全，不能判断端点差')
    else if(Math.max(Math.abs(start),Math.abs(end))>0.1)notes.push('音轨 '+a.index+' 与视频端点差超过 0.1 秒，请核实有意偏移与尾音')
    if(!Number.isFinite(+meter.input_i))notes.push('音轨 '+a.index+' 综合响度未达可测区间，检查极短音轨或静默意图')
    if(+meter.input_tp>=0)notes.push('音轨 '+a.index+' 真峰值达到或超过 0 dBTP，复听是否失真')
    return {...a,delta_start_s:start,delta_end_s:end,integrated_LUFS:val(meter.input_i),true_peak_dBTP:val(meter.input_tp),range_LU:val(meter.input_lra),silence:pairs(aLog,'silence',a.duration_s)}
  })
  let audio_verification=null
  if(opts?.verifyAudioSource){
    const refPath=filePath(opts.verifyAudioSource)
    const streamSpec=opts.audioStream||'0:a:0'
    const expected=computeAudioStreamHash(refPath,streamSpec)
    const actual=computeAudioStreamHash(path,streamSpec)
    const matched=expected===actual
    audio_verification={reference:basename(refPath),stream:streamSpec,expected_sha256:expected,actual_sha256:actual,matched}
    if(!matched)errors.push('原音轨流 sha256 不一致（预期 '+expected.slice(0,16)+'…，实得 '+actual.slice(0,16)+'…），原声已被改写')
  }
  return {file:basename(path),ok:!errors.length,scope:'本地解码和技术信号检测，非连续视听或艺术审片。时间为各流解码时间，可能有非零起点。',container_s:meta.container_s,faststart,audio_verification,video,audio,extra_streams:[...meta.others,...meta.videos.slice(1)],
    thresholds:{black_s:0.10,black_pixel:0.10,freeze_s:0.6,freeze_dB:-55,silence_s:0.40,silence_dB:-50},notes,errors}
}
function main(){
  const o=parseCLI(process.argv.slice(2),['audio','timeline','verify-audio-source','audio-stream'],['json','detail','require-faststart'])
  if(!o.file)throw Error('用法 node review_media.mjs 影片.mp4 [--audio auto|required|absent] [--detail] [--timeline 剪辑.json] [--verify-audio-source 原片.mp4] [--require-faststart] [--json]')
  const r=review(o.file,o.audio,o.detail,o.timeline,{
    verifyAudioSource:o['verify-audio-source'],
    audioStream:o['audio-stream'],
    requireFaststart:!!o['require-faststart']
  })
  if(o.json)console.log(JSON.stringify(r,null,2))
  else{
    const v=r.video
    console.log(r.file+'  '+v.width+'×'+v.height+'  '+v.fps+' fps  '+v.duration_s+' 秒  解码 '+v.decoded_frames+' 帧  旋转 '+v.rotation+'°')
    if(r.faststart?.is_mp4&&r.faststart.moov_before_mdat!==null){
      console.log('faststart  '+(r.faststart.moov_before_mdat?'已前置（moov 在 mdat 前）':'未前置（建议 -movflags +faststart）'))
    }
    if(r.audio_verification){
      console.log('原音轨核对  '+(r.audio_verification.matched?'字节级一致':'不一致')+'  '+r.audio_verification.actual_sha256.slice(0,16)+'… vs '+r.audio_verification.reference)
    }
    const list=(name,a)=>console.log(name+' '+a.length+' 段 '+a.slice(0,16).map(x=>x.start_s+'–'+(x.end_s??'?')+(x.changes?'〔局部变化 '+x.changes.pairs+' 对〕':'')).join(' ')+(a.length>16?' …详见 --json':''))
    list('近黑',v.black);list('近静帧',v.freeze)
    if(v.local_change)console.log(v.local_change.scope)
    if(v.cut_review){
      const c=v.cut_review
      console.log('剪点 '+c.planned+'，强变化 '+c.detected+'，未落入剪点的强变化 '+c.unexpected.length+' 处 '+c.unexpected.slice(0,16).map(x=>x.time_s+'s').join(' '))
      for(const j of c.joins.slice(0,24))console.log(j.time_s+'s '+j.kind+'  '+(j.before.src??'?')+'['+j.before.frame+'] → '+(j.after.src??'?')+'['+j.after.frame+']')
      if(c.joins.length>24)console.log('其余位置见 --json 的 video.cut_review.joins')
      console.log(c.scope)
    }
    for(const a of r.audio){
      console.log('音轨 '+a.index+'  '+a.sample_rate+' Hz  '+a.channels+' 声道  '+a.integrated_LUFS+' LUFS  '+a.true_peak_dBTP+' dBTP  相对画面首尾差 '+a.delta_start_s+' / '+a.delta_end_s+' 秒')
      list('低声段',a.silence)
    }
    for(const x of r.notes)console.log('复查  '+x)
    for(const x of r.errors)console.error('错误  '+x)
    console.log(r.scope)
  }
  process.exitCode=r.ok?0:1
}
if(isMain(import.meta.url)){try{main()}catch(e){console.error('媒体检查未完成：'+e.message);process.exitCode=2}}
