#!/usr/bin/env node
// 窗口已由人挑定，程序只选一组相容的整段。逐个移除关键来源，检查所谓备用条能否同时成立。
import { isMain, readJSON, filePath, parseCLI } from './media.mjs'

const obj=x=>x&&typeof x==='object'&&!Array.isArray(x)
const id=x=>typeof x==='string'&&x.length&&x===x.trim()
const natural=x=>Number.isSafeInteger(x)&&x>=0
const frames=x=>natural(x)&&x>0
const ok=(v,msg)=>{if(!v)throw Error(msg)}
const list=(v,n)=>{ok(Array.isArray(v),n+' 需是数组');return v}
const noExtra=(x,keys,where)=>{
  ok(obj(x),where+' 需为对象')
  for(const k of Object.keys(x))ok(keys.includes(k),where+' 不识别 '+k)
}
const add=(a,b)=>{ok(natural(a+b),'整数累计超界，请核对帧数或额度');return a+b}
const types=['have','plan','missing']
function compile(d){
  noExtra(d,['title','fps','target_frames','max_requests','budget','unit','sources','shots','stress'],'覆盖单')
  ok(frames(d.fps)&&d.fps<=240&&frames(d.target_frames),'需要整数 fps 和 target_frames')
  ok(natural(d.max_requests),'请写明非负整数 max_requests，全部本地材料用 0')
  if(d.budget!==undefined)ok(natural(d.budget)&&id(d.unit),'预算要用最小计费单位的整数，注明 unit')
  const sources=new Map(),ids=new Set(),shots=[]
  let requests=0,expense=0,total=0
  for(const s of list(d.sources,'sources')){
    noExtra(s,['id','status','frames','usable','requires','requests','cost','note'],'来源')
    ok(id(s.id)&&!sources.has(s.id),'来源编号空白或重复')
    ok(types.includes(s.status),s.id+' 须标 have、plan 或 missing')
    const visual=s.frames!==undefined
    if(visual)ok(frames(s.frames),s.id+' 的 frames 要用正整数')
    if(s.status==='plan'){
      ok(natural(s.requests),s.id+' 计划来源需注明请求次数，本地补取填 0')
      requests=add(requests,s.requests)
      if(d.budget!==undefined)ok(natural(s.cost),s.id+' 缺整数成本 cost，未知时不要承诺总价')
      if(s.cost!==undefined){
        ok(natural(s.cost)&&d.budget!==undefined,'使用 cost 时需同时给 budget 与 unit')
        expense=add(expense,s.cost)
      }
    }else ok(s.requests===undefined&&s.cost===undefined,s.id+' 只给本次计划来源计新增请求和费用')
    const use=visual?list(s.usable,s.id+'.usable'):[]
    if(!visual)ok(s.usable===undefined,'未给帧数的条件不能提供画面 '+s.id)
    let prev=-1
    for(const p of use){
      ok(Array.isArray(p)&&p.length===2&&p.every(natural)&&p[0]<p[1]&&p[1]<=s.frames&&p[0]>=prev,s.id+' 可用区间须有序、无重叠并落在总帧数内')
      prev=p[1]
    }
    sources.set(s.id,{...s,use,need:s.requires===undefined?[]:list(s.requires,s.id+' 前提')})
  }
  ok(sources.size,'未列来源')
  const resolved=new Set()
  // 先验证引用，再把间接依赖全部并入来源。无需上游素材的成品，作为真正独立的 have 项。
  for(const s of sources.values()){
    ok(s.need.every(k=>sources.has(k))&&new Set(s.need).size===s.need.length,s.id+' 的前提未知或重复')
  }
  while(resolved.size<sources.size){
    const before=resolved.size
    for(const [name,s] of sources){
      if(!resolved.has(name)&&s.need.every(k=>resolved.has(k))){
        s.deps=new Set([name,...s.need.flatMap(k=>Array.from(sources.get(k).deps))])
        resolved.add(name)
      }
    }
    ok(resolved.size>before,'来源前提成环，找不到第一个可以取得的素材')
  }
  for(const shot of list(d.shots,'shots')){
    noExtra(shot,['id','frames','options','note'],'镜头')
    ok(id(shot.id)&&!ids.has(shot.id)&&frames(shot.frames),'镜头编号不唯一或帧数不对')
    ids.add(shot.id);total=add(total,shot.frames)
    const options=list(shot.options,shot.id+' 选条').map((o,j)=>{
      noExtra(o,['src','in_frame','note'],shot.id+' 选条')
      const src=sources.get(o.src)
      ok(src&&src.frames&&natural(o.in_frame),shot.id+' 的 '+(j+1)+' 号选条缺可用源或入点')
      const out=add(o.in_frame,shot.frames)
      const valid=src.use.some(([a,b])=>a<=o.in_frame&&out<=b)
      return {src:src.id,in_frame:o.in_frame,out_frame:out,valid,number:j+1}
    })
    shots.push({id:shot.id,frames:shot.frames,options})
  }
  ok(total&&total===d.target_frames,'顺排共 '+total+' 帧，目标 '+d.target_frames+' 帧')
  let failures=d.stress===undefined?Array.from(sources.keys()):list(d.stress,'stress')
  ok(failures.every(x=>sources.has(x))&&new Set(failures).size===failures.length,'复查对象不在来源中或写了两次')
  return {requests,expense,total,sources,shots,failures}
}
const clashes=(a,b)=>a.src===b.src&&a.in_frame<b.out_frame&&b.in_frame<a.out_frame

function simulate(plan,now,loss,maxNodes){
  const gone=Array.from(plan.sources.values()).filter(s=>s.status==='missing'||(now&&s.status!=='have')||s.id===loss).map(s=>s.id)
  const disabled=new Set([...plan.sources].filter(([k,s])=>gone.some(x=>s.deps.has(x))).map(([k])=>k))
  const possible=plan.shots.map(shot=>({...shot,options:shot.options.filter(o=>o.valid&&!disabled.has(o.src))}))
  const empty=possible.filter(s=>!s.options.length).map(s=>s.id)
  const hits=new Map(),used=[],state={visited:0,cut:false}
  let example=null
  // 迭代回溯。先试候选少的镜头，防止第一个可用片段挤掉后面唯一的选择。
  const chain=possible.toSorted((a,b)=>a.options.length-b.options.length)
  const next=Array(chain.length).fill(0)
  let depth=0
  if(!empty.length){
    while(depth>=0&&depth<chain.length){
      const shot=chain[depth]
      if(next[depth]>=shot.options.length){
        next[depth]=0;depth--
        if(depth>=0){hits.delete(chain[depth].id);used.pop()}
        continue
      }
      if(state.visited>=maxNodes){state.cut=true;break}
      state.visited++
      const o=shot.options[next[depth]++]
      const colliding=used.findIndex(p=>clashes(o,p))
      if(colliding>=0){
        if(!example)example={shots:[chain[colliding].id,shot.id],src:o.src,overlap:[Math.max(o.in_frame,used[colliding].in_frame),Math.min(o.out_frame,used[colliding].out_frame)]}
        continue
      }
      hits.set(shot.id,o);used.push(o);depth++
    }
  }
  const feasible=depth===chain.length&&!empty.length
  return {without:loss,disabled:[...disabled],status:feasible?'fits':state.cut?'unknown':'does-not-fit',no_option:empty,
    overlap_example:feasible?null:example,examined:state.visited,chosen:feasible?possible.map(s=>({id:s.id,...hits.get(s.id)})):null}
}

export function coverage(d,maxNodes=50000){
  ok(frames(maxNodes),'搜索上限应是正整数')
  const plan=compile(d)
  const have=simulate(plan,true,null,maxNodes),planned=simulate(plan,false,null,maxNodes)
  const failures=plan.failures.map(k=>simulate(plan,false,k,maxNodes))
  const over=plan.requests>d.max_requests||d.budget!==undefined&&plan.expense>d.budget
  const short=plan.shots.flatMap(s=>s.options.filter(o=>!o.valid).map(o=>({id:s.id,...o})))
  return {ok:planned.status==='fits'&&!over,all_requested_losses_fit:failures.length?failures.every(x=>x.status==='fits')&&!over:null,
    fps:d.fps,frames:plan.total,seconds:plan.total/d.fps,requests:plan.requests,max_requests:d.max_requests,cost:d.budget===undefined?null:plan.expense,
    budget:d.budget??null,unit:d.unit??null,over,short,have,planned,failures,
    scope:'纸面原速直切，窗口含首不含尾。对全部计划按预排请求和声明成本计入，失败也不退回。每次只撤一项及依赖它的材料。检查不复用声明的同一来源帧，不检查真实内容、合法性、独立身份、模型或接缝。'}
}
if(isMain(import.meta.url)){
  try{
    const o=parseCLI(process.argv.slice(2),['max-nodes'],['json'])
    ok(o.file,'用法 node coverage.mjs 覆盖.json [--max-nodes 50000] [--json]')
    const r=coverage(readJSON(filePath(o.file)),Number(o['max-nodes']??50000))
    const label=x=>({fits:'有组合','does-not-fit':'现有选项无解',unknown:'达到枚举上限，未定'})[x.status]
    if(o.json)console.log(JSON.stringify(r,null,2))
    else{
      console.log(r.frames+' 帧，'+r.seconds+' 秒。已得材料 '+label(r.have)+'，计划全中 '+label(r.planned))
      console.log('预排 '+r.requests+' / '+r.max_requests+' 次'+(r.cost===null?'，未核金额':'，费用 '+r.cost+' / '+r.budget+' '+r.unit)+(r.over?'，超出上限':''))
      for(const s of r.short)console.log('可用帧不足　'+s.id+'　'+s.src+' ['+s.in_frame+','+s.out_frame+')')
      for(const x of r.failures)console.log('撤掉 '+x.without+'　'+label(x)+(x.no_option.length?'，缺 '+x.no_option.join('、'):'')+(x.overlap_example?'，如 '+x.overlap_example.shots.join('、')+' 争用 '+x.overlap_example.src:''))
      console.log(r.scope)
    }
    process.exitCode=r.ok?0:r.planned.status==='unknown'&&!r.over?2:1
  }catch(e){console.error('选条核算失败。'+e.message);process.exitCode=2}
}
