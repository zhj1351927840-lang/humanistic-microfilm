#!/usr/bin/env node
// 静态场面排演。用有限视线段检验声明的阻挡物，画面和俯视图共用同一组世界坐标。
import { writeFileSync } from 'node:fs'
import { extname } from 'node:path'
import { isMain, parseCLI, readJSON, filePath } from './media.mjs'

const EPS = 1e-8
const rnd = n => +n.toFixed(6)
const add = (a,b) => a.map((x,i)=>x+b[i])
const sub = (a,b) => a.map((x,i)=>x-b[i])
const scale = (a,k) => a.map(x=>x*k)
const dot = (a,b) => a.reduce((s,x,i)=>s+x*b[i],0)
const cross = ([a,b,c],[d,e,f]) => [b*f-c*e,c*d-a*f,a*e-b*d]
const len = a => Math.hypot(...a)
const unit = a => {
  const n=len(a)
  if(n<EPS)throw Error('方向无法确定。检查镜心与目标是否重合，或上方与视线是否平行')
  return scale(a,1/n)
}
function need(ok,msg){ if(!ok)throw Error(msg) }
const obj = v => !!v && typeof v==='object' && !Array.isArray(v)
const vec = v => Array.isArray(v)&&v.length===3&&v.every(x=>Number.isFinite(x)&&Math.abs(x)<=1e6)
const dict = (v,label,relation=false) => {
  if(v===undefined)return {}
  need(obj(v),label+' 应是以名称为键的对象')
  for(const id of Object.keys(v))need(id.trim()===id&&id&&!/[\x00-\x1F]/.test(id)&&(relation||!id.includes('>'))&&id!=='@',label+' 编号不合法')
  return v
}

// 原点到目标的线段，以参数 0、1 表示两端。平行于某个面时单独判定。
// 只接触起点或终点不算遮挡。沿面擦过、正中薄板算命中，按保守边缘处理。
export function traceBox(a,b,[lo,hi]){
  const v=sub(b,a)
  let enter=0,exit=1
  for(let i=0;i<3;i++){
    if(Math.abs(v[i])<EPS){
      if(a[i]<lo[i]-EPS||a[i]>hi[i]+EPS)return null
    }else{
      const p=(lo[i]-a[i])/v[i],q=(hi[i]-a[i])/v[i]
      enter=Math.max(enter,Math.min(p,q))
      exit=Math.min(exit,Math.max(p,q))
      if(enter>exit+EPS)return null
    }
  }
  return exit<=EPS||enter>=1-EPS?null:enter
}
function nearBlock(a,b,boxes){
  let t=Infinity,hit=null
  for(const [k,x] of Object.entries(boxes)){
    const d=traceBox(a,b,x)
    if(d!==null&&d<t){t=d;hit=k}
  }
  return hit
}
export function camera(eye,look,hfov,aspect,up){
  need(vec(eye)&&vec(look),'cam 与 look 均需 [横坐标,进深,高度]')
  need(Number.isFinite(hfov)&&hfov>0.1&&hfov<179,'hfov 应为大于 0.1 且小于 179 的水平视角度数')
  need(Number.isFinite(aspect)&&aspect>0,'画幅比例无效')
  const f=unit(sub(look,eye))
  if(up===undefined)up=Math.abs(f[2])>1-1e-12?[0,1,0]:[0,0,1]
  need(vec(up),'up 必须是三维向量')
  const r=unit(cross(f,up)),u=unit(cross(r,f)),half=Math.tan(hfov*Math.PI/360)
  function local(p){const d=sub(p,eye);return [dot(d,r),dot(d,u),dot(d,f)]}
  function uv([x,y,z]){
    if(z<=EPS)return null
    return [.5+x/(2*z*half),.5-y*aspect/(2*z*half)]
  }
  function project(p){
    const q=local(p),xy=uv(q)
    return {uv:xy,z:q[2],inside:!!xy&&xy.every(x=>x>=-EPS&&x<=1+EPS)}
  }
  return {eye,f,r,u,half,local,uv,project}
}
const mix=(p,q,t)=>add(p,scale(sub(q,p),t))
const present=(x,k)=>Object.hasOwn(x,k)
function readFrame(raw,prev,i){
  const pos='frames['+i+']'
  need(obj(raw)&&Number.isFinite(raw.t)&&raw.t>=0&&(i===0||raw.t>prev.t),pos+' 的 t 应为非负且严格递增的秒数')
  need(!present(raw,'checks'),pos+' 使用 check 单数，未执行 checks')
  need(raw.cut===undefined||typeof raw.cut==='boolean',pos+' 的 cut 应为布尔值')
  const f={t:raw.t,cut:raw.cut===true,label:raw.label??'',check:dict(raw.check,pos+'.check',true)}
  need(typeof f.label==='string',pos+' 的 label 应为文字')
  for(const field of ['cam','look','hfov','up'])f[field]=present(raw,field)?raw[field]:prev[field]
  for(const field of ['actors','points','boxes']){
    f[field]={...dict(prev[field],field),...dict(raw[field],pos+'.'+field)}
    for(const [k,v] of Object.entries(f[field])){
      if(v===null){delete f[field][k];continue}
      if(field==='boxes'){
        need(Array.isArray(v)&&v.length===2&&v.every(vec)&&v[0].every((x,j)=>x<=v[1][j]),pos+' 中 '+k+' 应给出由小到大的两个三维角点')
      }else need(vec(v),pos+' 的 '+k+' 坐标无效')
    }
  }
  f.panels=Object.fromEntries(Object.entries({...dict(prev.panels,'panels'),...dict(raw.panels,pos+'.panels')}).filter(([,v])=>v!==null))
  const all=[...Object.keys(f.actors),...Object.keys(f.points)]
  need(all.length&&new Set(all).size===all.length,pos+' 至少需要一个点或眼位，编号不可重用')
  return f
}
// 按文字面朝自己时的左上、右上、左下三个标记重建平行四边形。
// 正反面与无遮挡分开报告。九条采样线只供复看，不能替观众判断字能否认出。
function panelViews(f,aspect){
  const cam=camera(f.cam,f.look,f.hfov,aspect,f.up)
  const targets={...f.actors,...f.points}
  const report=(id,keys)=>{
    need(Array.isArray(keys)&&keys.length===3&&keys.every(k=>typeof k==='string'&&k.length)&&new Set(keys).size===3,'panels 中 '+id+' 需按正面左上、右上、左下填写三个不同的点名')
    const missing=keys.filter(k=>!present(targets,k))
    if(missing.length)return {status:'missing',missing}
    const [tl,tr,bl]=keys.map(k=>targets[k])
    const right=sub(tr,tl),down=sub(bl,tl)
    const normal=cross(down,right),l=len(normal)
    if(len(right)<EPS||len(down)<EPS||l<=EPS*len(right)*len(down))return {status:'degenerate'}
    const axis=scale(normal,1/l),at=(x,y)=>add(tl,add(scale(right,x),scale(down,y)))
    const center=at(.5,.5),grid=[0,.5,1]
    const samples=grid.flatMap(y=>grid.map(x=>at(x,y)))
    const projected=samples.map(cam.project)
    const extent=(a,b,v)=>{
      const p=projected[a].uv,q=projected[b].uv
      if(!p||!q)return null
      return rnd(Math.hypot(p[0]-q[0],(p[1]-q[1])/aspect)*(v?aspect:1))
    }
    const from=(key,p)=>{
      const view=sub(p,center),d=len(view),cos=d<=EPS?0:dot(axis,view)/d
      const side=cos>EPS?'front':cos< -EPS?'back':'edge'
      const blocks=samples.map(target=>nearBlock(p,target,f.boxes))
      const clear=blocks.filter((v,i)=>!v&&(key!=='@'||projected[i].inside)).length
      return [key,{side,cosine:rnd(cos),clear,blockers:blocks}]
    }
    const observers=Object.fromEntries(Object.entries({'@':f.cam,...f.actors}).map(([name,p])=>from(name,p)))
    return {status:'sampled',normal:axis.map(rnd),observers,inside:projected.filter(p=>p.inside).length,
      mid_width:extent(3,5,false),mid_height:extent(1,7,true),uv:projected.map(p=>p.uv?.map(rnd)??null)}
  }
  return Object.fromEntries(Object.entries(f.panels).map(([id,keys])=>[id,report(id,keys)]))
}
function inspect(f,aspect){
  const c=camera(f.cam,f.look,f.hfov,aspect,f.up)
  const targets={...f.actors,...f.points}
  const points=Object.fromEntries(Object.entries(targets).map(([id,p])=>{
    const {uv,z,inside}=c.project(p),by=nearBlock(f.cam,p,f.boxes)
    const state=!inside?'out':by?'blocked':'visible'
    return [id,{state,by,uv:uv?.map(rnd)??null,depth_m:rnd(z)}]
  }))
  const checks=[]
  for(let [k,want] of Object.entries(f.check)){
    const pair=k.split('>')
    const from=pair.length===1?'@':pair[0],id=pair.at(-1)
    need(pair.length<=2&&present(targets,id)&&(from==='@'||present(targets,from)),f.t+' 秒的检查点不存在 '+k)
    let by,got
    if(from==='@'){
      need(['visible','out','blocked','hidden'].includes(want),'镜头检查仅支持 visible、blocked、out、hidden')
      ;({by,state:got}=points[id])
    }else{
      need(['clear','blocked'].includes(want),'点对点检查仅支持 clear、blocked')
      need(len(sub(targets[from],targets[id]))>EPS,'观察点与目标重合 '+k)
      by=nearBlock(targets[from],targets[id],f.boxes)
      got=by?'blocked':'clear'
    }
    checks.push({from,id,want,got,by,match:want==='hidden'?got!=='visible':want===got})
  }
  return {t:f.t,label:f.label,cut:!!f.cut,cam:f.cam,look:f.look,hfov:f.hfov,points,checks}
}
function axisSide(f,axis){
  const pts={...f.actors,...f.points}
  const [a,b]=axis.map(k=>pts[k])
  if(!a||!b)return null
  const ab=sub(b,a),ac=sub(f.cam,a)
  const s=ab[0]*ac[1]-ab[1]*ac[0]
  return Math.abs(s)<EPS?0:Math.sign(s)
}
function traverse(start,end,aspect,n){
  const span=end.t-start.t,d= len(sub(end.cam,start.cam))
  const summary={from:start.t,to:end.t,distance_m:rnd(d),avg_m_s:rnd(d/span),intersects:[],changes:[],line_changes:[],unmodeled:[]}
  const a={...start.actors,...start.points},b={...end.actors,...end.points}
  const still={}
  for(const id of new Set([...Object.keys(start.boxes),...Object.keys(end.boxes)])){
    if(present(start.boxes,id)&&JSON.stringify(start.boxes[id])===JSON.stringify(end.boxes[id])){
      const box=start.boxes[id]
      Object.defineProperty(still,id,{value:box,enumerable:true})
      const t=traceBox(start.cam,end.cam,box)
      if(t!==null)summary.intersects.push({box:id,t:rnd(start.t+span*t)})
      else for(const f of [start,end]){
        if(f.cam.every((x,k)=>x>=box[0][k]-EPS&&x<=box[1][k]+EPS)){
          summary.intersects.push({box:id,t:f.t,endpoint:true})
        }
      }
    }else summary.unmodeled.push('变化中的阻挡物 '+id)
  }
  const ids=Object.keys(a).filter(k=>present(b,k))
  const changedTargets=new Set([...Object.keys(a),...Object.keys(b)].filter(k=>!ids.includes(k)))
  for(const k of changedTargets)summary.unmodeled.push('出现或退出的点 '+k)
  if(!n||Object.keys(start.boxes).length!==Object.keys(still).length||Object.keys(end.boxes).length!==Object.keys(still).length||JSON.stringify(start.up)!==JSON.stringify(end.up)){
    summary.samples=0
    if(JSON.stringify(start.up)!==JSON.stringify(end.up))summary.unmodeled.push('画面上方向变化')
    return summary
  }
  const last=new Map(),lastPair=new Map()
  const pairs=Array.from(new Set([...Object.keys(start.check),...Object.keys(end.check)]))
    .filter(k=>k.includes('>')&&!k.startsWith('@>')&&k.split('>').every(id=>ids.includes(id)))
  let lastTime=start.t
  summary.samples=n+2
  for(let i=0;i<=n+1;i++){
    const t=i/(n+1),cam=mix(start.cam,end.cam,t),now=rnd(start.t+t*span)
    const c=camera(cam,mix(start.look,end.look,t),start.hfov+t*(end.hfov-start.hfov),aspect,start.up)
    for(let id of ids){
      const p=mix(a[id],b[id],t)
      const state=c.project(p).inside?nearBlock(cam,p,still)?'blocked':'visible':'out'
      if(last.has(id)&&last.get(id)!==state)summary.changes.push({id,window:[lastTime,now],before:last.get(id),after:state})
      last.set(id,state)
    }
    for(const pair of pairs){
      const [from,to]=pair.split('>')
      const x=mix(a[from],b[from],t),y=mix(a[to],b[to],t)
      const by=nearBlock(x,y,still)
      const state=len(sub(x,y))<EPS?'coincident':by?'blocked':'clear'
      if(lastPair.has(pair)&&lastPair.get(pair)!==state){
        summary.line_changes.push({pair,window:[lastTime,now],before:lastPair.get(pair),after:state,by})
      }
      lastPair.set(pair,state)
    }
    lastTime=now
  }
  return summary
}
export function rehearse(d,between=0){
  need(obj(d)&&Array.isArray(d.frames)&&d.frames.length,'需要非空 frames')
  need(!present(d,'check')&&!present(d,'checks'),'检查条件需要写入具体 frames 项的 check，顶层检查没有生效')
  const ratio=d.aspect??[16,9]
  need(Array.isArray(ratio)&&ratio.length===2&&ratio.every(x=>Number.isFinite(x)&&x>0),'aspect 应为宽高正数对')
  const aspect=ratio[0]/ratio[1]
  need(Number.isInteger(between)&&between>=0&&between<=1000,'--between 取 0 到 1000 的整数')
  need(!present(d,'axis')||Array.isArray(d.axis)&&d.axis.length===2&&d.axis[0]!==d.axis[1]&&d.axis.every(k=>typeof k==='string'),'axis 指明两个不同的目标编号')
  let prev=d,issues=[],moves=[],frames=[],poses=[]
  for(let i=0;i<d.frames.length;i++){
    const f=readFrame(d.frames[i],prev,i)
    const r=inspect(f,aspect)
    if(Object.keys(f.panels).length)r.panels=panelViews(f,aspect)
    if(d.axis)r.axis_side=axisSide(f,d.axis)
    for(const check of r.checks)if(!check.match)issues.push({code:'EXPECT',t:f.t,...check})
    if(i&&!f.cut){
      const move=traverse(prev,f,aspect,between)
      moves.push(move)
    }
    frames.push(r);poses.push(f);prev=f
  }
  if(d.axis)need(frames.some(x=>x.axis_side!==null),'axis 所指的两点从未同时存在')
  const result={ok:issues.length===0,aspect:ratio,frames,moves,issues,
    scope:'ok 只指所列时刻的指定检查。中段插值变化、通视变化和镜心穿盒仅供复看，不会据此否决有意遮挡。眼位和标记点不会挡光。点间通视不等于人物看见、看懂或听到。未验动作与场地安全。'}
  if(frames.some(f=>f.panels))result.scope+=' 单面道具只核所列时刻。朝向与九个采样点的通视独立呈报，不参与 ok，不代表观众读得清。'
  Object.defineProperty(result,'poses',{value:poses})
  return result
}

const palette=['#86e4dc','#ffbc79','#f3a7c6','#adbaff','#e0db86','#9eda95']
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const fmt=n=>Math.round(n*100)/100
const txt=(x,y,s,size=13,color='#dfe7ec',weight=400)=>'<text x="'+fmt(x)+'" y="'+fmt(y)+'" fill="'+color+'" font-size="'+size+'" font-weight="'+weight+'">'+esc(s)+'</text>'
const poly=(ps,c,stroke='none',a=1)=>'<polygon points="'+ps.map(p=>p.map(fmt).join(',')).join(' ')+'" fill="'+c+'" stroke="'+stroke+'" opacity="'+a+'"/>'
const line=(p,q,c,w=1,dash='')=>'<line x1="'+fmt(p[0])+'" y1="'+fmt(p[1])+'" x2="'+fmt(q[0])+'" y2="'+fmt(q[1])+'" stroke="'+c+'" stroke-width="'+w+'" '+(dash?'stroke-dasharray="'+dash+'"':'')+'/>'
const dotMark=(x,y,r,c)=>'<circle cx="'+fmt(x)+'" cy="'+fmt(y)+'" r="'+r+'" fill="'+c+'"/>'
const rect=(x,y,w,h,c)=>'<rect x="'+fmt(x)+'" y="'+fmt(y)+'" width="'+fmt(w)+'" height="'+fmt(h)+'" fill="'+c+'"/>'
const short=(s,n)=>Array.from(s).length>n?Array.from(s).slice(0,n-1).join('')+'…':s

// 把长方体各面裁到镜前与画幅内。色块为构图参考，是否被挡按数值报告。
function clip(ps,axis,bound,sign){
  let out=[]
  for(let i=0;i<ps.length;i++){
    const a=ps[i],b=ps[(i+1)%ps.length]
    const ina=sign*(a[axis]-bound)>=0,inb=sign*(b[axis]-bound)>=0
    if(ina)out.push(a)
    if(ina!==inb)out.push(mix(a,b,(bound-a[axis])/(b[axis]-a[axis])))
  }
  return out
}
function faces(cam,boxes,pixel){
  const parts=[]
  for(const [lo,hi] of Object.values(boxes)){
    const corners=Array.from({length:8},(_,i)=>cam.local(lo.map((v,k)=>i&(1<<k)?hi[k]:v)))
    const ids=[[0,1,3,2],[4,5,7,6],[0,1,5,4],[2,3,7,6],[0,2,6,4],[1,3,7,5]]
    ids.forEach((f,i)=>{
      const pts=clip(f.map(k=>corners[k]),2,.001,1)
      if(pts.length<3)return
      let shape=pts.map(cam.uv)
      for(let ax of [0,1])shape=clip(clip(shape,ax,0,1),ax,1,-1)
      if(shape.length<3)return
      parts.push({depth:pts.reduce((v,p)=>v+p[2],0)/pts.length,
        body:poly(shape.map(pixel),['#354957','#3c5260','#263843','#2a3d49','#304450','#2f434e'][i],'#546975')})
    })
  }
  return parts.sort((a,b)=>b.depth-a.depth).map(p=>p.body).join('')
}
export function sheet(data){
  const ratio=data.aspect[0]/data.aspect[1],poses=data.poses
  need(ratio>=.2&&ratio<=5,'极端宽高比请只看数值报告')
  const keys=[...new Set(poses.flatMap(f=>Object.keys({...f.actors,...f.points})))]
  const color=k=>palette[keys.indexOf(k)%palette.length]
  const coords=poses.flatMap(f=>[f.cam,f.look,...Object.values(f.points),...Object.values(f.actors),...Object.values(f.boxes).flat()])
  const limits=[0,1].map(i=>coords.reduce((a,v)=>[Math.min(a[0],v[i]),Math.max(a[1],v[i])],[Infinity,-Infinity]))
  const center=limits.map(([a,b])=>(a+b)/2)
  const height=336,scaleMap=Math.min(385/Math.max(.5,limits[0][1]-limits[0][0]),268/Math.max(.5,limits[1][1]-limits[1][0]))
  const top=([x,y])=>[946+(x-center[0])*scaleMap,height/2-(y-center[1])*scaleMap]
  const extra=Math.ceil(keys.length/4)*23
  const H=169+poses.length*(height+89+extra)
  let s='<svg xmlns="http://www.w3.org/2000/svg" width="1216" height="'+H+'" viewBox="0 0 1216 '+H+'" font-family="Microsoft YaHei,Noto Sans CJK SC,sans-serif">'+rect(0,0,1216,H,'#101920')
  s+=txt(40,49,'镜位与通视',25,'#eff5f7',600)+txt(40,79,'左侧为摄影机中所见的点和简化遮挡，右侧为等比例俯视。图中点的大小只为标记，眼位不代表身体轮廓。',14)
  s+=txt(920,49,data.aspect.join(' ∶ ')+'     '+poses.length+' 个静态位置',16,'#86e4dc')
  const width=Math.min(676,height*ratio),h=width/ratio
  const pixel=([x,y])=>[40+(676-width)/2+x*width,(height-h)/2+y*h]
  for(const [i,f] of poses.entries()){
    const r=data.frames[i],cam=camera(f.cam,f.look,f.hfov,ratio,f.up)
    const targets={...f.actors,...f.points}
    const pos=top(f.cam)
    const head=(i+1).toString().padStart(2,'0')+'    '+f.t+' 秒  '+(f.cut?'换镜   ':'')+short(f.label,23)
    s+='<g transform="translate(0 '+(137+i*(height+89+extra))+')">'
    s+=txt(40,-14,head,17,'#f2ede5',600)+txt(742,-14,'横向视角 '+f.hfov+'°    ·    上为 +Y    ·    标尺 1 米',13)
    s+=rect(40,0,676,height,'#0b1117')+rect(...pixel([0,0]),width,h,'#192832')
    for(const x of [1/3,2/3])s+=line(pixel([x,0]),pixel([x,1]),'#273d49')+line(pixel([0,x]),pixel([1,x]),'#273d49')
    s+=faces(cam,f.boxes,pixel)
    const [left,upper]=pixel([0,0])
    s+='<defs><clipPath id="m'+i+'">'+rect(738,0,438,height,'white')+'</clipPath></defs><g clip-path="url(#m'+i+')">'
    s+=rect(738,0,438,height,'#16232d')
    if(scaleMap>8){
      for(let x=top([0,0])[0]%scaleMap+738-(738%scaleMap);x<1176;x+=scaleMap)s+=line([x,0],[x,height],'#22343f')
      for(let y=top([0,0])[1]%scaleMap;y<height;y+=scaleMap)s+=line([738,y],[1176,y],'#22343f')
    }
    for(const [id,[lo,hi]] of Object.entries(f.boxes)){
      const a=top(lo),b=top(hi)
      s+=rect(a[0],b[1],Math.max(2,b[0]-a[0]),Math.max(2,a[1]-b[1]),'#526877')+txt(a[0]+3,b[1]+14,short(id,8),11,'#cbdce2')
    }
    for(let j=1;j<poses.length;j++){
      if(!poses[j].cut)s+=line(top(poses[j-1].cam),top(poses[j].cam),'#e6dfcd',1.6,'4 3')
    }
    const dist=Math.max(.1,len(sub(f.look,f.cam)))
    const ray=k=>top(add(f.cam,scale(add(cam.f,scale(cam.r,k*cam.half)),dist)))
    s+=poly([pos,ray(-1),ray(1)],'#98d7f1','none',.10)+line(pos,ray(-1),'#6395a9')+line(pos,ray(1),'#6395a9')+line(pos,top(f.look),'#7293a0',1,'2 4')
    for(const c of r.checks){
      const src=c.from==='@'?f.cam:targets[c.from]
      s+=line(top(src),top(targets[c.id]),c.match?'#79d4b9':'#f3755f',1.4,'5 3')
    }
    s+=dotMark(...pos,6,'#faf2e0')+txt(pos[0]+9,pos[1]+4,'机',13)
    for(const [id,p] of Object.entries(targets)){
      const xy=top(p)
      s+=dotMark(...xy,4.8,color(id))+txt(xy[0]+7,xy[1]-6,short(id,7),12,color(id))
    }
    s+=line([755,height-13],[755+scaleMap,height-13],'#ffffff',3)+'</g>'
    for(const [j,id] of keys.entries()){
      const q=r.points[id]
      if(!q)continue
      if(q.state==='visible'){
        const [x,y]=pixel(q.uv)
        const ylab=Math.max(upper+16,y-9)
        const leftward=q.uv[0]>.74
        s+=dotMark(x,y,6.4,'#111a20')+dotMark(x,y,4.4,color(id))+txt(leftward?Math.max(left,x-14*short(id,7).length-9):x+9,ylab,short(id,7),13,color(id),600)
      }
      const state=q.state==='visible'?'在画内':q.state==='out'?'画外':'被 '+short(q.by,6)+' 挡'
      s+=txt(40+(j%4)*284,height+25+Math.floor(j/4)*23,short(id,9)+'   '+state,14,color(id))
    }
    const bad=r.checks.filter(c=>!c.match).map(x=>x.from+' → '+x.id).join('、')
    s+=txt(40,height+extra+28,bad?'与预期不符    '+short(bad,62):'指定检查 '+r.checks.length+' 项',13,bad?'#ff9085':'#9caeb9')+'</g>'
  }
  return s+txt(40,H-16,'简图不模拟镜头畸变、肤色、焦点或表演。遮挡以报告中标记点与指定长方体的关系为准。',12,'#92a4ac')+'</svg>\n'
}
if(isMain(import.meta.url)){
  try{
    const o=parseCLI(process.argv.slice(2),['svg','between'],['json'])
    need(o.file,'用法 node stage.mjs 场面.json [--between 8] [--svg 新图.svg] [--json]')
    const r=rehearse(readJSON(filePath(o.file)),o.between===undefined?0:Number(o.between))
    if(o.svg){
      need(extname(o.svg).toLowerCase()==='.svg','只可输出新的 .svg 静态图')
      writeFileSync(o.svg,sheet(r),{flag:'wx'})
    }
    if(o.json)console.log(JSON.stringify(r,null,2))
    else{
      for(const f of r.frames)console.log(f.t+' 秒　'+Object.entries(f.points).map(([k,v])=>k+' '+(v.state==='visible'?'画内':v.state==='out'?'画外':'被挡 '+v.by)).join('，'))
      for(const f of r.frames)for(const [id,v] of Object.entries(f.panels??{})){
        const heads={front:'正面',edge:'侧缘',back:'背面'}
        const label=v.status==='missing'?'缺 '+v.missing.join('、'):v.status==='degenerate'?'三个标记重合或共线':Object.entries(v.observers).map(([name,a])=>(name==='@'?'镜头':name)+' '+heads[a.side]+' '+a.clear+'/9').join('，')
        console.log(f.t+' 秒　单面道具 '+id+'　'+label)
      }
      for(const m of r.moves){
        console.log(m.from+'–'+m.to+' 秒　镜心直线路程 '+m.distance_m+' 米，标记点显隐变化 '+m.changes.length+' 处')
        for(const x of m.line_changes)console.log('点间通视变化 '+x.pair+' '+x.window.join('–')+' 秒 '+x.before+' → '+x.after+(x.by?' '+x.by:''))
        for(const x of m.intersects)console.log('复查机位路径与 '+x.box+' 相交，约 '+x.t+' 秒')
        for(const x of m.unmodeled)console.log('未插值 '+x)
      }
      for(const e of r.issues)console.error('预期不符 '+e.t+' 秒 '+e.from+' → '+e.id+' '+e.want+' / '+e.got)
      console.log(r.scope)
    }
    process.exitCode=r.ok?0:1
  }catch(e){console.error('静态排演失败。'+e.message);process.exitCode=2}
}
