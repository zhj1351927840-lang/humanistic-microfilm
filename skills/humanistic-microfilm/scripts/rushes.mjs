#!/usr/bin/env node
// 批量读取画面时标，或把一条片的候选镜头排成静态联系表。始终不写视频。
import { existsSync, lstatSync, readdirSync, mkdirSync, writeFileSync, statSync } from 'node:fs'
import { resolve,join,basename } from 'node:path'
import { isMain, filePath, parseCLI, probe, run, rational, round } from './media.mjs'
const need=(v,msg)=>{if(!v)throw Error(msg)}
const index=x=>Number.isSafeInteger(x)&&x>=0
const video=/\.(mov|mp4|mkv|mxf|webm|m4v|avi|mpeg|mpg|ts|mts|wmv|flv)$/i
const row=line=>Object.fromEntries(line.split('|').slice(1).filter(k=>k.includes('=')).map(k=>k.split('=')))
const tick=v=>v!==undefined&&/^-?\d+$/.test(v)&&Number.isSafeInteger(Number(v))?Number(v):null
export function classify(pts){
  need(Array.isArray(pts),'时标须为数组')
  const fail=why=>({kind:'undetermined',why})
  if(pts.length<3)return fail('少于三格')
  if(pts.some(p=>!Number.isSafeInteger(p)))return fail('有画格缺明确时标或超出整数精度')
  const n=pts.length-1,span=pts.at(-1)-pts[0]
  if(!Number.isSafeInteger(span)||span<=0)return fail('总时标跨度无效')
  let min=Infinity,max=0,drift=0,at=null
  const counts=new Map()
  for(let i=1;i<=n;i++){
    const delta=pts[i]-pts[i-1]
    if(delta<=0)return fail('时标重复或逆序，第 '+i+' 帧')
    min=Math.min(min,delta);max=Math.max(max,delta)
    counts.set(delta,(counts.get(delta)??0)+1)
    const err=Math.abs(pts[i]-pts[0]-(i/n)*span)
    if(err>drift){drift=err;at=i}
  }
  // 仅凭平均速率会漏掉局部重复或跳跃。一格时间基量化也会有相邻的两种间隔。
  const kind=min===max?'uniform':max-min<=1&&drift<=1+1e-6?'quantized':'irregular'
  return {kind,min_ticks:min,max_ticks:max,max_drift_ticks:round(drift),max_drift_at:kind==='uniform'?null:at,
    intervals:counts.size,common_ticks:[...counts].sort((a,b)=>b[1]-a[1]).slice(0,6)}
}
function examine(path){
  const src=filePath(path)
  need(video.test(src),'不在支持的本地视频后缀中')
  const raw=run('ffprobe',['-v','error','-protocol_whitelist','file','-select_streams','V:0','-show_entries','stream=index,time_base,r_frame_rate,avg_frame_rate,nb_frames:frame=best_effort_timestamp,duration','-of','compact',src],300000)
  need(!raw.stderr.trim(),'探测时出现解码错误')
  let s=null,pts=[],tail=null
  for(const line of raw.stdout.split(/\r?\n/)){
    if(line.startsWith('frame|')){
      const d=row(line)
      pts.push(tick(d.best_effort_timestamp))
      tail=tick(d.duration)
    }else if(line.startsWith('stream|'))s=row(line)
  }
  const tb=rational(s?.time_base)
  need(s&&index(Number(s.index))&&tb&&pts.length,'无主画面、时标或有效时间基')
  const cadence=classify(pts),notes=[]
  if(tick(s.nb_frames)!==null&&tick(s.nb_frames)!==pts.length)notes.push('读出帧数与封装声明不符')
  if(rational(s.r_frame_rate)!==rational(s.avg_frame_rate))notes.push('平均与标称速率不同')
  if(tail&&cadence.min_ticks&&!(tail>=cadence.min_ticks&&tail<=cadence.max_ticks))notes.push('最后一格声明的持续时间不同')
  return {path:src,pts,tb,stream:Number(s.index),brief:{file:basename(src),time_base:s.time_base,
    avg_rate:s.avg_frame_rate,nominal_rate:s.r_frame_rate,frames:pts.length,first_pts:pts[0],last_duration:tail,...cadence,notes}}
}
export function scan(path){
  need(typeof path==='string'&&path.trim()&&!/^(?:[\\/]{2}|[a-z]+:\/\/)/i.test(path),'只接受本地目录')
  const d=resolve(path)
  need(lstatSync(d).isDirectory(),'请给出本地实际目录')
  const items=readdirSync(d,{withFileTypes:true}).filter(x=>x.isFile()&&video.test(x.name)).sort((a,b)=>a.name.localeCompare(b.name,'zh'))
  need(items.length,'该目录顶层没有支持的普通视频文件')
  const files=items.map(x=>{
    try{return examine(join(d,x.name)).brief}
    catch(e){return {file:x.name,kind:'error',why:e.message}}
  })
  return {ok:files.every(x=>x.kind!=='error'&&x.kind!=='undetermined'),files,
    scope:'只查当前目录顶层普通视频的第一条非封面流。按解码器输出的显示时标估计间隔，非拍摄模式证明。尾格持续时间另列。时间基量化、丢帧或剪辑拼接也会影响结果。'}
}
function propose(ex,threshold){
  const vf="scale=240:-2,select='gt(scene,"+threshold+")',metadata=mode=print:key=lavfi.scene_score:file=-"
  const result=run('ffmpeg',['-nostdin','-hide_banner','-v','error','-xerror','-copyts','-protocol_whitelist','file','-i',ex.path,'-map','0:'+ex.stream,'-an','-vf',vf,'-f','null','-'],360000)
  const mapping=new Map(ex.pts.map((t,i)=>[t,i]))
  const out=[]
  for(const block of result.stdout.split(/(?=^frame:)/m)){
    if(!block.trim())continue
    const p=block.match(/\bpts:\s*(-?\d+)\s+pts_time:\s*([\d.e+\-]+)/i)
    const m=block.match(/lavfi\.scene_score=([\d.e+\-]+)/i)
    need(p&&m&&Number.isFinite(+m[1]),'无法读取候选切点元数据')
    const t=tick(p[1])
    need(mapping.has(t)&&Math.abs(t*ex.tb-(+p[2]))<Math.max(1e-4,Math.abs(+p[2])*1e-5),'转场时标未映回原始画格')
    const frame=mapping.get(t)
    if(frame>0)out.push({frame,score:Number(m[1])})
  }
  return out
}
export function assignSegments(frames,cuts){
  need(index(frames)&&frames&&Array.isArray(cuts),'画格范围或切点格式错误')
  const b=[0,...cuts,frames]
  const spans=[]
  for(let i=1;i<b.length;i++){
    const a=b[i-1],z=b[i]
    need(index(z)&&z>a,'切点是顺排新镜头首帧，严格递增且不含零和全片终点')
    spans.push({shot:i,in_frame:a,out_frame:z,chosen:a+Math.floor((z-a-1)/2)})
  }
  return spans
}
export function overview(input,o){
  need(o.out,'--out 需要新的目录')
  const dest=resolve(o.out)
  need(!existsSync(dest),'不会覆盖已有目录')
  const ex=examine(input),meta=probe(ex.path).videos[0]
  need(ex.brief.kind!=='undetermined'||(ex.pts.length<3&&ex.pts.every(Number.isSafeInteger)&&ex.pts.every((x,i)=>i===0||x>ex.pts[i-1])),'缺少能对应到源帧的有序时标')
  const threshold=Number(o.threshold??.2)
  need(threshold>0&&threshold<1,'--threshold 应在 0 与 1 之间')
  need(!(o.threshold!==undefined&&o.cuts!==undefined),'手动切点与自动阈值只用一个')
  const candidates=o.cuts===undefined?propose(ex,threshold):null
  const cuts=candidates?candidates.map(x=>x.frame):o.cuts==='none'?[]:o.cuts.split(',').map(x=>{
    need(/^\d+$/.test(x.trim()),'--cuts 用逗号隔开帧号，单一镜头写 none')
    return Number(x)
  })
  const segments=assignSegments(ex.pts.length,cuts)
  need(segments.length<=864,'候选超过 864 段，请提高阈值或给明确切点')
  const vertical=(meta.width<meta.height)!==Boolean(Math.abs(meta.rotation)%180)
  const width=vertical?198:352,height=vertical?352:198,pages=[]
  mkdirSync(dest,{recursive:true})
  for(let start=0;start<segments.length;start+=36){
    const pack=segments.slice(start,start+36)
    const columns=Math.ceil(Math.sqrt(pack.length*(vertical?1.7:1)))
    const cols=Math.min(columns,pack.length),rows=Math.ceil(pack.length/cols)
    const filter='select='+pack.map(v=>'eq(n\\,'+v.chosen+')').join('+')+',showinfo,scale='+width+':'+height+':force_original_aspect_ratio=decrease:force_divisible_by=2:reset_sar=1,pad='+width+':'+height+':(ow-iw)/2:(oh-ih)/2:color=0x141414,tile='+cols+'x'+rows+':nb_frames='+pack.length+':padding=4:margin=4:color=0x141414'
    const name='page-'+String(pages.length+1).padStart(2,'0')+'.png'
    const res=run('ffmpeg',['-nostdin','-hide_banner','-nostats','-v','info','-xerror','-n','-copyts','-protocol_whitelist','file','-i',ex.path,'-map','0:'+ex.stream,'-an','-map_metadata','-1','-vf',filter,'-frames:v','1','-threads','2','-update','1',join(dest,name)],360000)
    const t=[...res.stderr.matchAll(/\bn:\s*\d+\s+pts:\s*(-?\d+)\s+pts_time:/g)].map(m=>Number(m[1]))
    need(t.length===pack.length&&statSync(join(dest,name)).size>80,'抽帧数与镜头不符，请弃用未完成目录')
    pack.forEach((r,i)=>{
      need(ex.pts[r.chosen]===t[i],'抽帧时标不一致，请弃用未完成目录')
      Object.assign(r,{page:name,row:Math.floor(i/cols)+1,col:i%cols+1,pts_s:round(t[i]*ex.tb),elapsed_s:round((t[i]-ex.pts[0])*ex.tb)})
    })
    pages.push({name,cols,rows,count:pack.length})
  }
  const data={ok:true,file:ex.brief,mode:candidates?'自动找候选':'指定切点',threshold:candidates?threshold:null,candidates,pages,segments,
    scope:'每段按显示帧号取中间较早一格。静态联系表从左向右、从上到下。自动切点可能把闪光和快速运动当作切换，也可能漏掉暗切、叠化与相似景别。'}
  writeFileSync(join(dest,'shots.json'),JSON.stringify(data,null,2)+'\n',{flag:'wx'})
  return data
}
if(isMain(import.meta.url)){
  try{
    const o=parseCLI(process.argv.slice(2),['out','threshold','cuts'],['json','scan'])
    need(o.file,'用法 node rushes.mjs 素材目录 --scan 或 node rushes.mjs 样片.mp4 --out 新目录 [--cuts 25,126 | --threshold .2] [--json]')
    if(o.scan)need(o.out===undefined&&o.cuts===undefined&&o.threshold===undefined,'批量时标复查和单片镜头总览请分开使用')
    const r=o.scan?scan(o.file):overview(o.file,o)
    if(o.json)console.log(JSON.stringify(r,null,2))
    else{
      const names={uniform:'间隔相同',quantized:'与时间基取整相容',irregular:'间隔变化，查原片',undetermined:'无法判定',error:'读取失败'}
      if(o.scan)for(const x of r.files)console.log(x.file+'　'+names[x.kind]+'　'+(x.why||x.notes?.join('、')||''))
      else console.log(r.mode+' '+r.segments.length+' 段，静态图 '+r.pages.length+' 页，位置见 shots.json')
      console.log(r.scope)
    }
    process.exitCode=r.ok?0:1
  }catch(e){console.error('本地素材检查失败。'+e.message);process.exitCode=2}
}
