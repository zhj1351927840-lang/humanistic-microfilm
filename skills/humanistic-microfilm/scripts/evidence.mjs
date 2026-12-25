#!/usr/bin/env node
// 对本地影片做离散证据帧复核。按解码器输出的显示顺序选帧，不插帧、变速或输出新视频。
import { mkdirSync,existsSync,writeFileSync,readFileSync } from 'node:fs'
import { resolve,join } from 'node:path'
import { createHash } from 'node:crypto'
import { isMain,parseCLI,probe,filePath,readJSON,run } from './media.mjs'
const need=(v,msg)=>{if(!v)throw Error(msg)}
const frame=x=>Number.isSafeInteger(x)&&x>=0
const span=(x,n)=>frame(x)&&x<n
const rounded=x=>Number(x.toFixed(7))
export function planEvidence(n,events,ids=[],step=24){
  need(frame(n)&&n>0,'没有可用画格')
  need(frame(step)&&step>=1&&step<=1000000,'步长必须是 1–1000000 之间的整数帧数')
  need(Array.isArray(events)&&Array.isArray(ids)&&(events.length||ids.length),'请给 --events 事件数组文件或 --frames 帧号清单')
  const selected=new Set(),names=new Set()
  for(const i of ids){need(span(i,n),'指定帧超界 '+i);selected.add(i)}
  const windows=events.map(e=>{
    need(e&&typeof e.id==='string'&&e.id.trim()&&!names.has(e.id),'事件编号无效或重复')
    names.add(e.id)
    const a=e.in_frame,b=e.out_frame
    need(span(a,n)&&frame(b)&&b>a&&b<=n,e.id+' 需要 0 ≤ in_frame < out_frame ≤ 实际帧数')
    const times=[a-1,a,Math.floor((a+b-1)/2),b-1,b].filter(x=>span(x,n))
    times.forEach(x=>selected.add(x))
    // 若每隔 step 帧采一格，存在 step 种整数起始相位。只判断窗口中是否至少有一格被取中。
    const first=a+((step-a%step)%step)
    return {id:e.id,in_frame:a,out_frame:b,frames:b-a,check_frames:[...new Set(times)],
      phases_hit:Math.min(b-a,step),phases_total:step,zero_phase:first<b?first:null}
  })
  const checks=[...selected].sort((a,b)=>a-b)
  need(checks.length<=96,'本工具给关键的少量证据取样。一次最多 96 个不同画格，请按场分组')
  return {count:n,step_frames:step,windows,checks}
}
export function evidence(file,o={}){
  const p=filePath(file),v=probe(p).videos[0]
  need(v,'未找到主视频轨')
  const cmd=['-v','error','-protocol_whitelist','file','-select_streams',String(v.index),'-show_entries','frame=best_effort_timestamp_time','-of','json',p]
  const response=run('ffprobe',cmd,240000)
  need(!response.stderr.trim(),'探测时出现解码错误，请先核实原片')
  const times=JSON.parse(response.stdout).frames?.map(x=>Number(x.best_effort_timestamp_time))
  need(times?.length&&times.every((x,i)=>Number.isFinite(x)&&(!i||x>times[i-1])),'需要可严格排序的画面时间戳')
  const ids=o.frames===undefined?[]:String(o.frames).split(',').map(s=>{
    need(/^[0-9]+$/.test(s.trim()),'--frames 使用逗号分开的整数')
    return Number(s)
  })
  const plan=planEvidence(times.length,o.events?readJSON(filePath(o.events)):[],ids,Number(o.step??24))
  const width=Number(o.width??640)
  need(frame(width)&&width>=64&&width<=4096,'输出宽度为 64 至 4096 像素')
  const rows=plan.checks.map(i=>({frame:i,pts_s:times[i],elapsed_s:rounded(times[i]-times[0])}))
  const info={scope:'以第一条非封面视频流的解码器输出显示顺序为准。帧号从零起，事件右端点不计入。命中只表示抽到某一格，不证明内容、时延、动作、声音或观众读懂。按帧跨步不同于按秒采样。',
    stream:v.index,metadata_frames:v.frames,decoded_frames:times.length,step_frames:plan.step_frames,windows:plan.windows,rows}
  if(o.out){
    const dir=resolve(o.out)
    need(!existsSync(dir),'输出目录已存在，改用新目录')
    mkdirSync(dir,{recursive:true})
    const select=plan.checks.map(x=>'eq(n\\,'+x+')').join('+')
    const filter='select='+select+',showinfo,scale='+width+':-2:flags=lanczos,setsar=1'
    const out=run('ffmpeg',['-nostdin','-hide_banner','-nostats','-n','-loglevel','info','-xerror','-copyts','-protocol_whitelist','file','-i',p,'-map','0:'+v.index,'-an','-map_metadata','-1','-vf',filter,'-fps_mode','passthrough','-threads','2','-start_number','0','-f','image2',join(dir,'%03d.png')],240000)
    const stamps=[...out.stderr.matchAll(/\bn:\s*\d+\s+pts:\s*[-\d]+\s+pts_time:\s*([.0-9e+\-]+)/gi)].map(m=>Number(m[1]))
    need(stamps.length===rows.length,'抽帧数与回读时间戳不匹配，请弃用该目录')
    for(const [i,row] of rows.entries()){
      const tol=Math.max(.00001,Math.abs(row.pts_s)*.000006)
      need(Number.isFinite(stamps[i])&&Math.abs(stamps[i]-row.pts_s)<tol,'帧时标不符，请弃用该目录')
      row.file=String(i).padStart(3,'0')+'.png'
      const buffer=readFileSync(join(dir,row.file))
      need(buffer.length>50&&buffer.toString('ascii',1,4)==='PNG','未取到有效 PNG')
      row.sha256=createHash('sha256').update(buffer).digest('hex')
    }
    writeFileSync(join(dir,'evidence.json'),JSON.stringify(info,null,2)+'\n',{flag:'wx'})
  }
  return info
}
if(isMain(import.meta.url)){
  try{
    const o=parseCLI(process.argv.slice(2),['events','frames','step','out','width'],['json'])
    need(o.file,'用法 node evidence.mjs 影片.mp4 --events 事件.json [--frames 12,16,20] [--step 24] [--out 新目录] [--width 640] [--json]')
    const r=evidence(o.file,o)
    if(o.json)console.log(JSON.stringify(r,null,2))
    else{
      console.log('解码 '+r.decoded_frames+' 帧，定位 '+r.rows.length+' 个不同画格')
      for(const e of r.windows)console.log(e.id+'　步长 '+e.phases_total+' 帧，命中起始相位 '+e.phases_hit+' 种，从第 0 帧开始'+(e.zero_phase===null?'漏掉':'命中第 '+e.zero_phase+' 帧'))
      for(const e of r.rows)console.log(e.frame+'  '+e.pts_s+' 秒  '+(e.file??''))
      console.log(r.scope)
    }
  }catch(e){console.error('证据帧读取失败。'+e.message);process.exitCode=2}
}
