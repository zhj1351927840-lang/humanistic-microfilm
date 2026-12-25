#!/usr/bin/env node
// 将短片分装为不透露片名、目的和答案的抽帧页及分段听音代理。禁止把它当作连续观看。
import { mkdirSync, writeFileSync, existsSync, statSync } from 'node:fs'
import { resolve, join } from 'node:path'
import { parseCLI, isMain, probe, filePath, round, run } from './media.mjs'

function numeric(v,min,max,name){
  const x=Number(v)
  if(!Number.isFinite(x)||x<min||x>max)throw Error(name+' 必须在 '+min+' 和 '+max+' 之间')
  return x
}
export function pack(file,o){
  const path=filePath(file),meta=probe(path),v=meta.videos[0],a=o.mute?null:meta.audios[0]
  if(!v||!Number.isFinite(v.duration_s)||v.duration_s<=0)throw Error('未能读取主画面的确切时长')
  const d=v.duration_s,start=numeric(o.from??0,0,d,'from'),end=numeric(o.to??d,start,d,'to')
  if(end-start<.001)throw Error('检查区间为空')
  const fps=numeric(o.fps??2,.1,12,'fps')
  const span=numeric(o.page??Math.min(8,36/fps),.1,12,'page')
  if(fps*Math.min(span,end-start)>36+1e-8)throw Error('每页至多 36 格，请缩短 page 或降低 fps')
  if(!o.out)throw Error('用 --out 指定一个新的目录')
  const dir=resolve(o.out)
  if(existsSync(dir))throw Error('不会改写既有目录 '+dir)
  const total=Math.ceil((end-start)/span-1e-8)
  if(total>150)throw Error('一次最多 150 页，用 --from 和 --to 分段处理')
  const delta=a&&a.start_s!==null&&v.start_s!==null?a.start_s-v.start_s:null
  if(a&&(delta===null||Math.abs(delta)>.02||v.start_s!==0))throw Error('流起点未知、非零或差异较大，先明确声画关系，或用 --mute 只看画面')
  if(!a&&v.start_s!==0)throw Error('主画面起点非零或未知。请先在副本中明确时间基')
  const info={scope:'按页先记所见所闻再进下一页。左至右、上至下。仅供抽帧冷读，不能判断逐帧连续、精确同步或原混音质量。',sample_fps:fps,
    audio:a?'首条音轨转为 16kHz 单声道听音副本，不评原始空间感':'未提供声音，不凭此推断原作是否有声',pages:[]}
  const vertical=(v.width<v.height)!==Boolean(Math.abs(v.rotation)%180)
  mkdirSync(dir,{recursive:true})
  for(let i=0;i<total;i++){
    const s=round(start+i*span),e=round(Math.min(end,start+(i+1)*span)),len=round(e-s)
    const n=Math.max(1,Math.ceil(len*fps-1e-6)),cols=Math.ceil(Math.sqrt(n)),rows=Math.ceil(n/cols)
    const id=String(i+1).padStart(3,'0')
    const jpg=id+'.jpg',wav=id+'.wav'
    const width=vertical?180:320
    const base=['-nostdin','-n','-hide_banner','-v','error','-protocol_whitelist','file','-ss',String(s),'-t',String(len),'-i',path,'-map_metadata','-1']
    // 这是近似抽样。尾页不足一个采样周期时取进点附近的画格。
    const rate=len*fps<1?'select=eq(n\\,0)':'fps='+fps+':round=up:eof_action=pass'
    const grid='scale='+width+':-2,tile='+cols+'x'+rows+':nb_frames='+n+':padding=2:margin=2:color=0x171717'
    run('ffmpeg',[...base,'-map','0:'+v.index,'-vf',rate+','+grid,'-frames:v','1','-q:v','2',join(dir,jpg)])
    if(!existsSync(join(dir,jpg))||statSync(join(dir,jpg)).size<100)throw Error('第 '+id+' 页未抽到画格。检查区间是否含完整可解码帧')
    let audio=null
    if(a&&(a.duration_s===null||s<a.duration_s+(delta||0))){
      run('ffmpeg',[...base,'-map','0:'+a.index,'-ar','16000','-ac','1','-c:a','pcm_s16le',join(dir,wav)])
      if(statSync(join(dir,wav)).size>80)audio=wav
    }
    info.pages.push({page:id,start_s:s,end_s:e,grid:cols+'x'+rows,picture:jpg,audio})
  }
  writeFileSync(join(dir,'pages.json'),JSON.stringify(info,null,2),'utf8')
  return info
}
if(isMain(import.meta.url)){
  try{
    const o=parseCLI(process.argv.slice(2),['out','from','to','fps','page'],['mute','json'])
    if(!o.file)throw Error('用法 node screening_pack.mjs 影片.mp4 --out 新目录 [--from 0 --to 8 --fps 2 --page 8 --mute --json]')
    const info=pack(o.file,o)
    console.log(o.json?JSON.stringify(info,null,2):'已生成 '+info.pages.length+' 页。'+info.scope)
  }catch(e){console.error('冷读材料未完成：'+e.message);process.exitCode=2}
}
