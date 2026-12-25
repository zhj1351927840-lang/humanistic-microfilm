#!/usr/bin/env node
// 区分素材总长、选用区间和成片位置。仅对简单直切按画格输出预演，不猜变速或转场。
import { resolve, dirname, join, extname, basename } from 'node:path'
import { existsSync, realpathSync } from 'node:fs'
import { filePath, readJSON, run, probe, rational, round, parseCLI, isMain } from './media.mjs'

const integer = x=>Number.isSafeInteger(x)&&x>=0
const valid = x=>typeof x==='string' && !!x.trim() && x===x.trim()
const pos = x=>Number.isFinite(x) && x>0
const object = x=>x!==null && typeof x==='object'&&!Array.isArray(x)
const add=(a,code,id,message)=>a.push({code,id,message})
const delta=0.00001

function checkRanges(rows, errors, notes){
  const used=new Map()
  let next=0
  for(const c of rows){
    if(Math.abs(c.start_s-next)>delta) add(errors,'POSITION',c.id,'时间线有空档或重叠，上段止于 '+round(next)+' 秒')
    if(c.in_s<0||c.out_s>c.source_s+delta) add(errors,'OUT_OF_SOURCE',c.id,'取用 '+c.in_s+'–'+c.out_s+' 秒，源长 '+c.source_s+' 秒')
    const before=used.get(c.key)||[]
    for(const other of before){
      if(Math.min(other.out_s,c.out_s)-Math.max(other.in_s,c.in_s)>delta&&!c.allow_reuse){
        add(notes,'REUSE',c.id,'与 '+other.id+' 复用源帧。若是有意回返，在后段声明 allow_reuse')
      }
    }
    before.push(c);used.set(c.key,before)
    next=c.end_s
  }
  return next
}
function sourceKey(file){
  const p=realpathSync.native(file)
  return process.platform==='win32'?p.toLowerCase():p
}
function planOffsets(d,dir,errors,notes){
  if(!object(d.offsets)||!pos(d.totalDur)||!Object.keys(d.offsets).length)throw Error('旧时间线需要 totalDur 和 offsets 对象')
  const rows=[]
  for(const [id,s] of Object.entries(d.offsets)){
    if(!/^[\p{L}\p{N}_-]+$/u.test(id)||!object(s)||![s.start,s.end,s.ss,s.dur].every(Number.isFinite)||!pos(s.dur)||s.start<0||s.ss<0||s.end<=s.start)throw Error('旧时间线编号或秒数无效 '+id)
    if(Math.abs(s.end-s.start-s.dur)>delta)add(errors,'DURATION',id,'成片入出点与取用时长不一致')
    const file=join(dir,id+'.mp4')
    const v=probe(file).videos[0]
    if(!v||!pos(v.duration_s))throw Error(id+' 源视频时长未知')
    if(v.start_s!==0)add(notes,'START',id,'源流起点非零或未知，复查原时间基')
    rows.push({id,key:sourceKey(file),file:basename(file),source_s:v.duration_s,in_s:s.ss,out_s:round(s.ss+s.dur),start_s:round(s.start),end_s:round(s.end),tail_s:round(v.duration_s-s.ss-s.dur)})
  }
  rows.sort((a,b)=>a.start_s-b.start_s)
  const duration=checkRanges(rows,errors,notes)
  if(Math.abs(duration-d.totalDur)>delta)add(errors,'TOTAL','offsets','成片终点与 totalDur 不一致')
  return {rows,duration,mode:'offsets',scope:'仅核对旧式原速秒数范围；不证明成片已采用该镜，也未验证跳帧、声音或内容。'}
}

function planFrames(d,base,errors,notes){
  if(!integer(d.fps)||!d.fps||d.fps>240)throw Error('fps 需是 1–240 的整数。请将非整数帧率或变帧率素材另行套底')
  if(!integer(d.target_frames)||!d.target_frames)throw Error('target_frames 必须是目标总帧数')
  if(!Array.isArray(d.cuts)||!d.cuts.length) throw Error('cuts 需要非空剪辑数组')
  if(!object(d.sources))throw Error('sources 需是编号到文件路径的映射')
  const ids=new Set(),cache=new Map(), rows=[]
  let frame=0
  for(const c of d.cuts){
    if(!object(c)||!valid(c.id)||ids.has(c.id))throw Error('每段需要唯一的非空 id')
    ids.add(c.id)
    for(const key of Object.keys(c))if(!['id','src','in_frame','out_frame','at_frame','allow_reuse','note'].includes(key))throw Error(c.id+' 无法解释的剪辑字段 '+key+'，请勿用本工具猜测变速、音轨或转场')
    if(!integer(c.in_frame)||!integer(c.out_frame)||c.out_frame<=c.in_frame) throw Error(c.id+' 的帧区间无效，右端点不包含')
    if(c.at_frame!==undefined&&c.at_frame!==frame)add(errors,'POSITION',c.id,'应从第 '+frame+' 帧开始')
    if(c.allow_reuse!==undefined&&typeof c.allow_reuse!=='boolean') throw Error(c.id+' 的 allow_reuse 需为布尔值')
    if(!valid(c.src)||!Object.hasOwn(d.sources,c.src))throw Error(c.id+' 引用了不存在的源片')
    const file=filePath(d.sources[c.src],base),key=sourceKey(file)
    if(!cache.has(key))cache.set(key,probe(file).videos[0])
    const v=cache.get(key)
    if(!v)throw Error(c.id+' 未发现视频轨')
    if(rational(v.fps)!==d.fps||rational(v.nominal_fps)!==d.fps) add(errors,'RATE',c.id,'源片帧率与项目不一致，需重新核实帧号')
    if(!pos(v.duration_s)||!integer(v.frames)||v.frames<1)throw Error(c.id+' 源帧数或时长未知，请先转为明确的恒定帧率素材')
    if(Math.abs(v.duration_s*d.fps-v.frames)>0.01)add(errors,'TIMEBASE',c.id,'容器中帧数与时长不匹配，核实时间基')
    if(v.sar&&v.sar!=='1:1'&&v.sar!=='0:1')add(errors,'SAR',c.id,'非方形像素需先明确显示比例')
    if(v.rotation)add(errors,'ROTATION',c.id,'请先在副本中统一旋转方向')
    if(['smpte2084','arib-std-b67'].includes(v.transfer))add(errors,'HDR',c.id,'高动态范围需另做色彩管理')
    const next=frame+c.out_frame-c.in_frame
    const sec=f=>round(f/d.fps)
    rows.push({...c,key,file:basename(file),source_frames:v.frames,source_s:sec(v.frames),in_s:sec(c.in_frame),out_s:sec(c.out_frame),
      start_frame:frame,end_frame:next,start_s:sec(frame),end_s:sec(next),tail_s:sec(v.frames-c.out_frame)})
    frame=next
  }
  const duration=checkRanges(rows,errors,notes)
  if(frame!==d.target_frames)add(errors,'TOTAL','cuts','累计 '+frame+' 帧，目标 '+d.target_frames+' 帧')
  if((d.mute===true)===valid(d.mix))throw Error('选择独立全片 mix 路径或明确 mute=true，二者选一。不会自动带入各源片声音')
  if(d.mute!==undefined&&typeof d.mute!=='boolean')throw Error('mute 应为布尔值')
  if(d.mix!==undefined&&!valid(d.mix))throw Error('mix 应为本地混音路径')
  const mixFile=d.mix?filePath(d.mix,base):null
  if(mixFile){
    const a=probe(mixFile).audios[0]
    if(!a||!pos(a.duration_s))throw Error('全片混音没有可测的声音轨')
    if(Math.abs(a.duration_s-duration)>0.001)add(errors,'MIX','mix','混音长 '+a.duration_s+' 秒，画面长 '+duration+' 秒。请先确认声尾并对齐')
    if(a.channels>2)add(errors,'MIX','mix','请先明确多声道的折叠方案')
  }
  for(const k of ['width','height'])if(!integer(d[k])||d[k]<2||d[k]>8192||d[k]%2)throw Error(k+' 需为 2–8192 的偶数')
  return {rows,duration,frames:frame,fps:d.fps,mixFile,mode:'frames',scope:'核对声明的恒速直切与源文件元数据，渲染仅为预演；需另验解码、声画同步、色彩和内容。'}
}

function render(plan,d,output){
  if(extname(output).toLowerCase()!=='.mp4'||existsSync(output))throw Error('请给出新的 .mp4 路径，不会覆盖已有文件')
  const args=['-hide_banner','-loglevel','error','-nostdin','-n','-xerror','-filter_complex_threads','4']
  const graph=[]
  for(const [i,s] of plan.rows.entries()){
    args.push('-threads','2','-protocol_whitelist','file','-i',s.key)
    graph.push('['+i+':V:0]trim=start_frame='+s.in_frame+':end_frame='+s.out_frame+',setpts=N/('+d.fps+'*TB),scale='+d.width+':'+d.height+':force_original_aspect_ratio=decrease:force_divisible_by=2:flags=lanczos,pad='+d.width+':'+d.height+':(ow-iw)/2:(oh-ih)/2,setsar=1,format=yuv420p[v'+i+']')
  }
  if(plan.mixFile)args.push('-protocol_whitelist','file','-i',plan.mixFile)
  graph.push(plan.rows.map((_,i)=>'[v'+i+']').join('')+'concat=n='+plan.rows.length+':v=1:a=0,setpts=N/('+d.fps+'*TB)[out]')
  args.push('-filter_complex',graph.join(';'),'-map','[out]','-map_metadata','-1')
  if(plan.mixFile)args.push('-map',plan.rows.length+':a:0','-af','asetpts=PTS-STARTPTS','-c:a','aac','-b:a','192k','-ar','48000')
  else args.push('-an')
  args.push('-c:v','libx264','-threads','6','-preset','fast','-crf','16','-r',String(d.fps),'-movflags','+faststart',output)
  run('ffmpeg',args,600000)
  const out=probe(output)
  if(out.videos[0]?.frames!==plan.frames||!!out.audios.length!==!!plan.mixFile)throw Error('导出帧数或声轨不符，请勿使用此预演文件')
  return basename(output)
}
export function cut(file,options={}){
  const input=filePath(file),d=readJSON(input)
  if(!object(d))throw Error('时间线必须是对象')
  const errors=[],notes=[]
  const plan=options.clips?planOffsets(d,resolve(options.clips),errors,notes):planFrames(d,dirname(input),errors,notes)
  if(options.clips&&options.render)throw Error('旧时间线仅支持核对，不直接重渲染')
  const output=options.render&&!errors.length?render(plan,d,resolve(options.render)):null
  return {ok:!errors.length,mode:plan.mode,scope:plan.scope,seconds:plan.duration,frames:plan.frames,fps:plan.fps,output,
    cuts:plan.rows.map(({key,...rest})=>rest),errors,notes}
}
function main(){
  const o=parseCLI(process.argv.slice(2),['render','clips'],['json'])
  if(!o.file)throw Error('用法 node cut.mjs 剪辑.json [--render 新文件.mp4 | --clips 旧工程源片目录] [--json]')
  const r=cut(o.file,o)
  if(o.json)console.log(JSON.stringify(r,null,2))
  else{
    console.log(r.cuts.length+' 段，'+r.seconds+' 秒，'+r.errors.length+' 处错误，'+r.notes.length+' 处复核')
    for(const tag of ['errors','notes'])for(const x of r[tag])console.log('['+x.code+'] '+x.id+' '+x.message)
    if(r.output)console.log('已输出工作样片 '+r.output)
    console.log(r.scope)
  }
  process.exitCode=r.ok?0:1
}
if(isMain(import.meta.url)){try{main()}catch(e){console.error('剪辑核对未完成：'+e.message);process.exitCode=2}}
