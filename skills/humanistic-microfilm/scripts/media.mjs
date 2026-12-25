// 本地短片工具共享的输入检查、进程超时和媒体信息读取。只读普通本地文件。
import { spawnSync } from 'node:child_process'
import { readFileSync, statSync } from 'node:fs'
import { resolve, extname } from 'node:path'
import { pathToFileURL } from 'node:url'

export const isMain = url => !!process.argv[1] && pathToFileURL(resolve(process.argv[1])).href===url
export const readJSON = path => JSON.parse(readFileSync(path,'utf8').replace(/^\uFEFF/,''))
export const round = n => Number(n.toFixed(6))
export const number = x => x!==null && x!=='' && Number.isFinite(+x)?+x:null
export const rational = s => {
  const [a,b=1] = String(s).split('/').map(Number)
  return Number.isFinite(a/b) && a/b>0 ? a/b : null
}
export function run(tool,args,timeout=180000){
  const p=spawnSync(tool,args,{encoding:'utf8',windowsHide:true,timeout,maxBuffer:32*1024*1024,stdio:['ignore','pipe','pipe']})
  if(p.error)throw Error(tool+' 未运行完成。'+(p.error.code==='ETIMEDOUT'?'超时，未作通过判断':p.error.message))
  if(p.status!==0)throw Error(tool+' 执行失败。'+p.stderr.slice(-1600))
  return p
}
export function filePath(value,base='.'){
  if(typeof value!=='string'||!value.trim()||/^(?:[\\/]{2}|[a-z]+:\/\/)/i.test(value))throw Error('请指定普通本地文件 '+String(value))
  const path=resolve(base,value)
  if(!statSync(path).isFile())throw Error('不是普通文件 '+path)
  return path
}
export function probe(path){
  const item=filePath(path)
  if(!/^\.(?:mp4|mov|mkv|webm|avi|m4v|mxf|mpg|mpeg|mts|ts|flv|wmv|wav|aac|mp3|flac|ogg|aif|aiff|m4a|opus)$/i.test(extname(item)))throw Error('请先转换为普通本地音视频格式 '+item)
  const p=run('ffprobe',['-v','error','-protocol_whitelist','file','-show_streams','-show_format','-of','json',item],30000)
  const meta=JSON.parse(p.stdout)
  const streams=(meta.streams||[]).map(s=>{
    const basic={index:s.index,codec:s.codec_name,type:s.codec_type,start_s:number(s.start_time),duration_s:number(s.duration)}
    if(s.codec_type==='video')return {...basic,attached:!!s.disposition?.attached_pic,width:s.width,height:s.height,sar:s.sample_aspect_ratio??null,
      rotation:number(s.side_data_list?.find(x=>x.rotation!==undefined)?.rotation??s.tags?.rotate)??0,
      fps:s.avg_frame_rate,nominal_fps:s.r_frame_rate,frames:number(s.nb_frames),pixel:s.pix_fmt,range:s.color_range,space:s.color_space,transfer:s.color_transfer}
    if(s.codec_type==='audio')return {...basic,channels:s.channels,sample_rate:number(s.sample_rate),layout:s.channel_layout}
    return basic
  })
  const videos=streams.filter(s=>s.type==='video'&&!s.attached),audios=streams.filter(s=>s.type==='audio')
  return {container_s:number(meta.format?.duration),videos,audios,others:streams.filter(s=>!videos.includes(s)&&!audios.includes(s))}
}
export function parseCLI(args,values=[],switches=[]){
  const opt={}
  for(let i=0;i<args.length;i++){
    const arg=args[i]
    if(arg.startsWith('--')){
      const key=arg.slice(2)
      if(Object.hasOwn(opt,key))throw Error('参数重复 '+arg)
      if(switches.includes(key))opt[key]=true
      else if(values.includes(key)&&args[i+1]&&!args[i+1].startsWith('--'))opt[key]=args[++i]
      else throw Error('不支持的参数或缺值 '+arg)
    }else if(!opt.file) opt.file=arg
    else throw Error('只接受一个输入文件')
  }
  return opt
}
