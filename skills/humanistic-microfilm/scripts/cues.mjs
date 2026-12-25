#!/usr/bin/env node
// 纸上排练。把声明的动作、对白与受力条件按起点和先后关系排开，分别试短时和留量两端。
import { dirname, extname } from 'node:path'
import { writeFileSync } from 'node:fs'
import { filePath, isMain, parseCLI, probe, readJSON } from './media.mjs'

const eps=1e-6
const pos=x=>Number.isFinite(x)&&x>0
const time=x=>Number.isFinite(x)&&x>=0
const obj=x=>x!==null&&typeof x==='object'&&!Array.isArray(x)
const name=x=>typeof x==='string'&&!!x&&x.trim()===x&&!/[\x00-\x1F]/.test(x)
const fix=x=>+x.toFixed(6)
const ask=(ok,msg)=>{if(!ok)throw Error(msg)}
const arr=(v,label)=>{if(v===undefined)return [];ask(Array.isArray(v),label+' 应为数组');return v}
function states(v,label){
  if(v===undefined)return {}
  ask(obj(v)&&Object.entries(v).every(([k,x])=>name(k)&&name(x)),label+' 的状态名及值需要非空文字')
  return v
}
function fields(v,keys,label){
  ask(obj(v),label+' 必须是对象')
  for(const k of Object.keys(v))ask(keys.includes(k),label+' 有未识别的字段 '+k)
}
function band(x,label){
  if(typeof x==='number')x=[x,x]
  ask(Array.isArray(x)&&x.length===2&&x.every(pos)&&x[0]<=x[1],label+' 需要正数或 [最短,最长] 秒')
  return x
}
function lengthOf(e,rate,base,cache){
  const id=e.id
  ask(!(e.dur_s!==undefined&&e.audio!==undefined),id+' 时长和实声范围只能给一种')
  if(e.say!==undefined)ask(name(e.say),id+' 的 say 需为非空实际读法')
  if(e.audio!==undefined){
    const a=e.audio
    fields(a,['file','in_s','out_s'],id+'.audio')
    const p=filePath(a.file,base)
    if(!cache.has(p))cache.set(p,probe(p).audios[0]?.duration_s)
    const max=cache.get(p),s=a.in_s===undefined?0:a.in_s,t=a.out_s===undefined?max:a.out_s
    ask(pos(max)&&time(s)&&pos(t)&&t>s&&t<=max+eps,id+' 声轨首轨时长不明或源区间越界')
    return {range:[t-s,t-s],source:'声轨区间',take:[s,t]}
  }
  if(e.dur_s!==undefined)return {range:band(e.dur_s,id+'.dur_s'),source:'声明'}
  ask(e.say,id+' 没有 dur_s、audio 或可估读的 say')
  const spoken=e.say.replace(/[\s\p{P}]/gu,'')
  ask(/^\p{Script=Han}+$/u.test(spoken)&&!/[\/／…]/u.test(e.say),id+' 请把数字、单位、停顿和多轮台词拆开写成中文实际读法，或直接给 dur_s')
  const n=Array.from(spoken).length
  return {range:[n/rate[1],n/rate[0]],source:'估读',characters:n}
}
function orderOf(d,base){
  fields(d,['title','limit_s','han_rate','initial','events'],'排练单')
  ask(pos(d.limit_s),'limit_s 需要正数秒')
  const rate=band(d.han_rate===undefined?[3.5,4.5]:d.han_rate,'每秒字数 han_rate')
  const initial=states(d.initial,'initial')
  const cache=new Map(),queue=new Map()
  for(const e of arr(d.events,'events')){
    fields(e,['id','label','after','dur_s','at_s','from_s','by_s','say','audio','uses','needs','sets'],'事件')
    const id=e.id
    ask(name(id)&&!queue.has(id),'事件编号无效或重复 '+String(id))
    if(e.label!==undefined)ask(name(e.label),id+' 的 label 为空')
    for(const k of ['at_s','from_s','by_s'])if(e[k]!==undefined)ask(time(e[k]),id+' 的 '+k+' 需要非负秒数')
    ask(e.at_s===undefined||e.from_s===undefined,id+' 不同时指定固定起点和最早起点')
    const uses=arr(e.uses,id+'.uses')
    ask(uses.every(name)&&new Set(uses).size===uses.length,id+' 的独占资源名称无效或重复')
    const after=arr(e.after,id+'.after').map(dep=>{
      const a=typeof dep==='string'?{id:dep}:dep
      fields(a,['id','edge','wait_s'],id+'.after')
      ask(name(a.id)&&(a.edge===undefined||['start','end'].includes(a.edge))&&(a.wait_s===undefined||time(a.wait_s)),id+' 前置条件格式错误')
      return {id:a.id,edge:a.edge??'end',wait_s:a.wait_s??0}
    })
    const timing=lengthOf(e,rate,base,cache)
    ask(timing.range.every(pos),id+' 时长无法计算')
    queue.set(id,{id,label:e.label??e.say??id,...timing,uses,after,needs:states(e.needs,id+'.needs'),sets:states(e.sets,id+'.sets'),
      at_s:e.at_s,from_s:e.from_s,by_s:e.by_s})
  }
  ask(queue.size,'events 至少需要一项')
  const done=new Set(),ready=[]
  while(queue.size){
    let advanced=false
    for(const [id,e] of queue){
      for(const a of e.after)ask(done.has(a.id)||queue.has(a.id),id+' 引用了不存在的前置事件 '+a.id)
      if(e.after.every(a=>done.has(a.id))){
        ready.push(e);done.add(id);queue.delete(id);advanced=true
      }
    }
    ask(advanced,'先后条件成环，未能排入 '+Array.from(queue.keys()).join('、'))
  }
  return {ready,initial,rate}
}

function runOnce(limit,plan,side){
  const assigned=new Map(),errors=[],notes=[],tracks=new Map(),marks=[]
  let end=0,longest=[]
  for(const e of plan.ready){
    let s=e.at_s??e.from_s??0,via=[]
    for(const a of e.after){
      const p=assigned.get(a.id)
      const min=(a.edge==='start'?p.start:p.end)+a.wait_s
      if(min>s){s=min;via=p.path}
    }
    const t=s+e.range[side instanceof Set?Number(side.has(e.id)):side]
    ask(Number.isFinite(t)&&t>s,e.id+' 无法表达时长，请核对时间尺度')
    const row={id:e.id,label:e.label,start:s,end:t,source:e.source,path:[...via,e.id]}
    assigned.set(e.id,row)
    if(t>end){end=t;longest=row.path}
    if(e.at_s!==undefined&&s>e.at_s+eps)errors.push({code:'ANCHOR',id:e.id,wanted_s:e.at_s,late_s:fix(s-e.at_s),path:row.path})
    if(e.by_s!==undefined&&t>e.by_s+eps)errors.push({code:'DUE',id:e.id,deadline_s:e.by_s,late_s:fix(t-e.by_s),path:row.path})
    for(const k of e.uses){
      if(!tracks.has(k))tracks.set(k,[])
      for(const p of tracks.get(k)){
        const overlap=Math.min(t,p.end)-Math.max(s,p.start)
        if(overlap>eps)notes.push({code:'RESOURCE',id:e.id,other:p.id,key:k,overlap_s:fix(overlap)})
      }
      tracks.get(k).push(row)
    }
    for(const [k,v] of Object.entries(e.needs))marks.push({at:s,id:e.id,k,v,write:false})
    for(const [k,v] of Object.entries(e.sets))marks.push({at:t,id:e.id,k,v,write:true})
  }
  if(end>limit+eps)errors.push({code:'LIMIT',late_s:fix(end-limit),path:longest})
  // 每组同一时刻先完成前一动作，再开始后一动作。并发写入矛盾时将状态重置为未知。
  marks.sort((a,b)=>a.at-b.at)
  const state=new Map(Object.entries(plan.initial).map(([k,v])=>[k,{id:'起始',v}]))
  for(let i=0;i<marks.length;){
    let j=i+1
    while(j<marks.length&&marks[j].at-marks[i].at<=eps)j++
    const current=marks.slice(i,j),writes=new Map()
    for(const m of current.filter(v=>v.write)){
      if(writes.has(m.k)&&writes.get(m.k)?.v!==m.v){
        errors.push({code:'CONFLICT',id:m.id,key:m.k,at_s:fix(m.at),other:writes.get(m.k)?.id??'多项'})
        writes.set(m.k,null)
      }else writes.set(m.k,m)
    }
    for(const [k,m] of writes)state.set(k,m)
    for(const m of current.filter(v=>!v.write)){
      const fact=state.get(m.k)
      if(!fact)notes.push({code:'UNKNOWN',id:m.id,key:m.k,want:m.v,at_s:fix(m.at)})
      else if(fact.v!==m.v)errors.push({code:'STATE',id:m.id,key:m.k,want:m.v,got:fact.v,from:fact.id,at_s:fix(m.at)})
    }
    i=j
  }
  const rows=Array.from(assigned.values(),({start,end,id,label,source})=>({id,label,start_s:fix(start),end_s:fix(end),source})).sort((a,b)=>a.start_s-b.start_s)
  return {end_s:fix(end),margin_s:fix(limit-end),longest,rows,errors,notes}
}
// 相互独立的两段动作未必同时偏快或偏慢。只保存第一次暴露同类新问题的可复现场景。
function crossCheck(limit,plan,brief,roomy){
  const variable=plan.ready.filter(x=>x.range[0]!==x.range[1]).map(x=>x.id)
  const compact=variable.length<=9&&plan.ready.length<=100
  const signature=e=>JSON.stringify([e.code,e.id,e.key,e.other,e.want,e.got])
  const known=new Set([brief,roomy].flatMap(p=>[...p.errors,...p.notes]).map(signature))
  const witnesses=[]
  let tries=0
  const run=long=>{
    const result=runOnce(limit,plan,long)
    tries++
    for(const [severity,list] of [['冲突',result.errors],['复查',result.notes]])for(const e of list){
      const key=signature(e)
      if(known.has(key))continue
      known.add(key)
      witnesses.push({severity,slow:[...long],issue:e})
    }
  }
  if(variable.length>1){
    if(compact){
      for(let mask=1;mask<(2**variable.length)-1;mask++)run(new Set(variable.filter((k,i)=>(mask>>i)&1)))
    }else{
      for(const id of variable.slice(0,32)){
        run(new Set([id]))
        run(new Set(variable.filter(x=>x!==id)))
      }
    }
  }
  return {mode:compact?'遍历各事件的长短端点组合':'只反转前 32 个可变事件之一，分别试快与慢',variable,extra_cases:tries,witnesses,
    scope:'只有 slow 中列出的事件取长端，其他取短端。只列两次同向试排未发现的首个同类反例。中间时值、实际触发与资源重新安排仍需另验。'}
}
export function rehearseCues(d,base='.',stress=false){
  const plan=orderOf(d,base)
  const brief=runOnce(d.limit_s,plan,0),roomy=runOnce(d.limit_s,plan,1)
  const estimated=plan.ready.filter(e=>e.source==='估读').map(e=>e.id)
  const variation=stress?crossCheck(d.limit_s,plan,brief,roomy):null
  return {ok:!brief.errors.length&&!roomy.errors.length&&!variation?.witnesses.some(x=>x.severity==='冲突'),limit_s:d.limit_s,han_rate:plan.rate,estimated,variation,
    brief,roomy,scope:'两种试排均按最早可开工时刻。未自动移动独占资源，不枚举区间内所有排列。状态只在起点读取、终点写入，明示的同一时刻先写后读。估读不作硬性语速结论。'}
}

const esc=x=>String(x).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
export function cueSheet(r){
  const width=1240,ox=295,w=746,top=133,row=59
  const total=Math.max(r.limit_s,r.brief.end_s,r.roomy.end_s),count=r.brief.rows.length
  const height=top+row*count+85
  const x=a=>ox+w*(a/total)
  const text=(a,b,s,c='#f4eddf',size=14)=>'<text x="'+a+'" y="'+b+'" fill="'+c+'" font-size="'+size+'">'+esc(s)+'</text>'
  const rect=(x,y,w,h,c)=>'<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" fill="'+c+'"/>'
  const sec=a=>Number(a.toFixed(3))
  let svg='<svg xmlns="http://www.w3.org/2000/svg" width="'+width+'" height="'+height+'" viewBox="0 0 '+width+' '+height+'" font-family="Microsoft YaHei,Noto Sans CJK SC,sans-serif">'
  svg+=rect(0,0,width,height,'#101920')+text(32,48,'纸上排练',undefined,25)
  svg+=text(32,80,'短时试排  '+sec(r.brief.end_s)+' 秒','#86e4dc')+text(291,80,'留量试排  '+sec(r.roomy.end_s)+' 秒','#ffbc79')+text(564,80,'可用  '+sec(r.limit_s)+' 秒')
  svg+=text(850,80,'按声明试算，先看越界，再查手位与接话')
  for(let i=0;i<=8;i++){
    const t=i/8*total
    svg+=rect(x(t),top-7,1,count*row,'#304450')+text(x(t)-5,top-19,sec(t),'#b1c0cb',12)
  }
  const band=(y,c,z)=>rect(x(z.start_s),y,Math.max(1,x(z.end_s)-x(z.start_s)),11,c)
  const rs=new Map(r.roomy.rows.map(z=>[z.id,z]))
  r.brief.rows.forEach((a,i)=>{
    const y=top+i*row,b=rs.get(a.id)
    const name=Array.from(a.label)
    const label=name.slice(0,15).join('')+(name.length>15?'…':'')
    const risk=[...r.brief.errors,...r.roomy.errors].some(e=>e.id===a.id||e.other===a.id)
    const note=[...r.brief.notes,...r.roomy.notes].some(e=>e.id===a.id||e.other===a.id)
    svg+=text(31,y+15,label)+text(31,y+35,a.source+(risk?'    条件冲突':note?'    需复查':''),risk?'#ff9686':note?'#ffbc79':'#94a7b5',12)
    svg+=band(y+3,'#86e4dc',a)+band(y+21,'#ffbc79',b)
    svg+=text(1062,y+13,sec(a.start_s)+' – '+sec(a.end_s),'#86e4dc',13)+text(1062,y+32,sec(b.start_s)+' – '+sec(b.end_s),'#ffbc79',13)
    svg+=rect(32,y+46,width-65,1,'#23323e')
  })
  svg+=rect(x(r.limit_s)-1,top-8,2,count*row,'#f08b74')
  return svg+text(32,height-51,'红线是所给时长。每一行上方为短时试排，下方为留量试排。数字是起止秒数，取整显示。','#ccdae1')+
    text(32,height-25,'两端都通过仍需核对真实表演、并行动作及状态。精确数据和冲突定位见报告。','#95abb7')+'</svg>\n'
}
const express=e=>{
  const t=e.id?e.id+'　':''
  if(e.code==='RESOURCE')return t+e.key+' 与 '+e.other+' 同时占用 '+e.overlap_s+' 秒'
  if(e.code==='UNKNOWN')return t+e.key+' 的前态未给，需 '+e.want
  if(e.code==='CONFLICT')return t+e.key+' 与 '+e.other+' 同时写成不同状态'
  if(e.code==='STATE')return t+e.key+' 应为 '+e.want+'，从 '+e.from+' 承接到的是 '+e.got
  return t+({DUE:'晚于指定结束',ANCHOR:'赶不上固定起点',LIMIT:'超出全片'}[e.code])+' '+e.late_s+' 秒　'+e.path.join(' → ')
}
if(isMain(import.meta.url)){
  try{
    const o=parseCLI(process.argv.slice(2),['svg'],['json','stress'])
    ask(o.file,'用法 node cues.mjs 排练.json [--stress] [--json] [--svg 新文件.svg]')
    const path=filePath(o.file)
    const r=rehearseCues(readJSON(path),dirname(path),o.stress)
    if(o.svg){
      ask(extname(o.svg).toLowerCase()==='.svg','只输出新 .svg 静态图')
      writeFileSync(o.svg,cueSheet(r),{flag:'wx'})
    }
    if(o.json)console.log(JSON.stringify(r,null,2))
    else{
      for(const [label,pass] of [['短时',r.brief],['留量',r.roomy]]){
        console.log(label+'试排到 '+pass.end_s+' 秒，余量 '+pass.margin_s+' 秒。'+pass.longest.join(' → '))
        for(const e of pass.errors)console.log('冲突　'+express(e))
        for(const e of pass.notes)console.log('复查　'+express(e))
      }
      if(r.variation){
        const v=r.variation
        console.log('交错试排 '+v.extra_cases+' 次，'+v.mode)
        for(const x of v.witnesses)console.log(x.severity+'　'+express(x.issue)+'。取长端 '+x.slow.join('、'))
        console.log(v.scope)
      }
      if(r.estimated.length)console.log('仅按文字估读 '+r.estimated.join('、')+'，请以实声替换。')
      console.log(r.scope)
    }
    process.exitCode=r.ok?0:1
  }catch(e){console.error('排练单读取失败。'+e.message);process.exitCode=2}
}
