#!/usr/bin/env node
// 观看窗口试排。只问一种假定的看法在时间上是否可能，不预测视线、理解或真实观众。
import { isMain,parseCLI,readJSON,filePath } from './media.mjs'

const requireValue=(test,label)=>{if(!test)throw Error(label)}
const obj=x=>x&&typeof x==='object'&&!Array.isArray(x)
const keys=(o,list,key)=>{for(const f of Object.keys(o))requireValue(list.includes(f),key+' 未识别的字段 '+f)}
const name=s=>typeof s==='string'&&s.length>0&&s.trim()===s
const ms=(n,k)=>{
  requireValue(Number.isFinite(n)&&n>=0&&Number.isSafeInteger(Math.round(n*1000))&&Math.abs(Math.round(n*1000)-n*1000)<1e-6,k+' 要求非负秒数，以毫秒为最小单位')
  return Math.round(n*1000)
}
function prepare(data){
  requireValue(obj(data)&&Array.isArray(data.cues),'需要 cues 数组')
  keys(data,['period_s','watch_s','turn_s','loop','entries_s','first_zones','cues','title'],'顶层')
  const period=ms(data.period_s,'period_s'),watch=ms(data.watch_s,'watch_s'),turn=ms(data.turn_s,'turn_s')
  requireValue(period>0&&watch>0&&typeof data.loop==='boolean','片长和观看时间必须为正数，loop 为 true 或 false')
  const loop=data.loop
  const entries=(data.entries_s===undefined?[0]:data.entries_s)
  requireValue(Array.isArray(entries)&&entries.length,'entries_s 为非空入场时刻数组')
  const starts=entries.map(t=>ms(t,'entries_s'))
  requireValue(new Set(starts).size===starts.length&&starts.every(x=>x<period),'入场时刻需各不相同且在首轮之内')
  const cues=data.cues
  requireValue(cues.length>=1&&cues.length<=12,'先单独取一个观看问题，填 1 至 12 条关键线索')
  const ids=cues.map(k=>k?.id)
  requireValue(ids.every(name)&&new Set(ids).size===ids.length,'线索 id 应是不同的非空名称')
  const items=cues.map((c,i)=>{
    const id=ids[i]
    requireValue(obj(c)&&name(c.zone)&&Array.isArray(c.windows)&&c.windows.length,id+' 需有 zone 与非空 windows')
    keys(c,['id','zone','hold_s','windows','after','seam'],id)
    const hold=ms(c.hold_s,id+' hold_s')
    requireValue(hold>0,id+' 辨认时间需为正数')
    const list=c.windows.map(p=>{
      requireValue(Array.isArray(p)&&p.length===2,id+' 的每个窗口写作 [始,终]')
      const a=ms(p[0],id),b=ms(p[1],id)
      requireValue(a<b&&b<=period,id+' 的窗口需在首轮内，且有正时长')
      return [a,b]
    }).sort((a,b)=>a[0]-b[0])
    for(let j=1;j<list.length;j++)requireValue(list[j][0]>=list[j-1][1],id+' 的窗口重叠，可连续看的合写为一个窗口')
    const deps=c.after===undefined?[]:c.after
    requireValue(Array.isArray(deps)&&deps.every(v=>ids.includes(v)&&v!==id)&&new Set(deps).size===deps.length,id+' after 只能指定不同的其他线索')
    const prereq=deps.reduce((m,d)=>m|(1<<ids.indexOf(d)),0)
    requireValue(c.seam===undefined||typeof c.seam==='boolean',id+' seam 应为布尔值')
    if(c.seam){
      requireValue(loop&&list[0][0]===0&&list.at(-1)[1]===period,id+' 只有循环且首尾都可看才可指定 seam')
      if(list.length>1){
        // 首尾连续的同一目标，可以在上一轮末尾开始，下一轮开头看完。
        const last=list.pop(),first=list.shift()
        list.push([last[0],period+first[1]])
      }else list[0][1]=Infinity
    }
    return {id,zone:c.zone,hold,prereq,list:list.filter(([a,b])=>b-a>=hold)}
  })
  const zones=data.first_zones===undefined?[null]:data.first_zones
  requireValue(Array.isArray(zones)&&zones.length&&new Set(zones).size===zones.length&&zones.every(z=>z===null||items.some(k=>k.zone===z)),'first_zones 选实际存在的区域名或 null 表示不限方向')
  const max=items.reduce((sum,c)=>sum+period*3+turn+c.hold,period+watch)
  requireValue(Number.isSafeInteger(max),'总时间超过可准确表示的范围')
  let mask=0
  for(let i=0;i<items.length;i++)for(const [j,d] of items.entries())if((mask&d.prereq)===d.prereq)mask|=1<<j
  requireValue(mask===(1<<items.length)-1,'after 中出现循环，先拆开彼此等待的线索')
  return {period,watch,turn,loop,starts,items,zones}
}

// 结束得早的一条路径可以原地等待。已认到的项目和最后所在区域相同时，只需保留最早结束的那种次序。
function earliest(item,t,plan){
 let best=Infinity
 for(const [from,to] of item.list){
   const anchor=plan.loop?Math.floor((t-from)/plan.period)*plan.period:0
   const start=Math.max(t,anchor+from)
   if(start+item.hold<=anchor+to)best=Math.min(best,start)
   else if(plan.loop)best=Math.min(best,anchor+from+plan.period)
 }
 return best
}
function route(plan,t0,zone){
  const {items,turn,watch}=plan
  const n=1<<items.length,slots=new Array(n)
  slots[0]=new Map([[null,{end:t0,trace:null}]])
  for(let mask=0;mask<n-1;mask++){
    if(!slots[mask])continue
    for(const [last,old] of slots[mask]){
      for(let j=0;j<items.length;j++){
        const cue=items[j],bit=1<<j
        if((mask&bit)||(cue.prereq&mask)!==cue.prereq||(!mask&&zone!==null&&cue.zone!==zone))continue
        const shift=last!==null&&last!==cue.zone?turn:0
        const start=earliest(cue,old.end+shift,plan)
        if(!Number.isFinite(start))continue
        const finish=start+cue.hold
        const m=slots[mask|bit]??=new Map()
        if(finish>=(m.get(cue.zone)?.end??Infinity))continue
        const row={id:cue.id,zone:cue.zone,start_s:start/1000,end_s:finish/1000,turn_s:shift/1000,wait_s:(start-old.end-shift)/1000}
        m.set(cue.zone,{end:finish,trace:{prev:old.trace,row}})
      }
    }
    slots[mask]=undefined
  }
  const win=[...(slots.at(-1)?.values()??[])].sort((a,b)=>a.end-b.end)[0]
  const path=[]
  for(let p=win?.trace;p;p=p.prev)path.push(p.row)
  const need=win?win.end-t0:null
  return {entry_s:t0/1000,first_zone:zone,possible:need!==null&&need<=watch,need_s:need===null?null:need/1000,
    late_s:need===null?null:Math.max(0,need-watch)/1000,path:path.reverse()}
}
export function tryWindows(data){
 const plan=prepare(data)
 const rows=plan.starts.flatMap(t=>plan.zones.map(zone=>route(plan,t,zone)))
 const impossible=rows.filter(r=>!r.possible).length
 return {ok:!impossible,total:rows.length,failed:impossible,short:plan.items.filter(x=>!x.list.length).map(x=>x.id),rows,
  scope:'只验列出的入场点和首次看完的区域。线索需各看一次，不许拆看、同时看或看见未来。允许提前知道去哪儿等，求所给窗口内最早能看全的次序。视角、耗时与换看成本由作者指定。零失败不代表吸引注意、理解、读字或无缝循环。'}
}
if(isMain(import.meta.url)){
 try{
   const o=parseCLI(process.argv.slice(2),[],['json'])
   requireValue(o.file,'用法 node windows.mjs 观看窗口.json [--json]')
   const r=tryWindows(readJSON(filePath(o.file)))
   if(o.json)console.log(JSON.stringify(r,null,2))
   else{
     for(const a of r.rows){
       const when=a.need_s===null?'没有可行顺序':'最早看完需 '+a.need_s+' 秒'+(a.late_s?'，差 '+a.late_s+' 秒':'')
       console.log(a.entry_s+' 秒入场　先看 '+(a.first_zone??'不限')+'　'+when+'　'+a.path.map(x=>x.id+'@'+x.start_s).join(' → '))
     }
     if(r.short.length)console.log('没有足够长的单次窗口 '+r.short.join('、'))
     console.log(r.scope)
   }
   process.exitCode=r.ok?0:1
 }catch(e){console.error('观看窗口输入有误。'+e.message);process.exitCode=2}
}
