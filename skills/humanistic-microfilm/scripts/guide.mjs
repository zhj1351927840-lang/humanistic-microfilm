#!/usr/bin/env node
// 只列用途，或精确读取指定小节。由创作者理解任务，不对整句创作委托做自动打分。
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { isMain } from './media.mjs'

const root=fileURLToPath(new URL('../references/',import.meta.url))
const chapters={
 'story-and-dramaturgy':['剧作','一句念头与生活观察','动机、利益、冲突和人际关系','观众知情顺序与悬念','跨年、并行、群像与长片','收尾与删解释'],
 imagination:['构思','私人兴趣与不为情节服务的乐趣','没有旧稿的求新、材料和类比','同题多稿、重复与第二案','风格参考和原创迁移'],
 voices:['对白','只改一句接回原动作','语气、潜台词、三人争话、方言和个性','谁听到了什么、称呼和直说','给真人演员动作、排练与倾听'],
 'performance-and-realism':['导演','走位、镜子、现场空间','构图、注意、遮挡、群戏与轴线','运动、高度、焦距与焦点','光比、灯光、颜色、美术和换景','分镜、动作衔接、持物和视线连续'],
 'retention-and-sound':['听与剪','一处声音的对照','声源、听点、环境、配音、对白接缝与拟音','语速、时长、口播、拍点、动作计时','剪点、节奏、音乐、同步与留白'],
 forms:['媒介','时长、画幅、路过观看、循环、全景与转头','片种、喜剧、动作、广告、儿童、纪实和动画','现场安全与真实人物','群舞、身体、抽象艺术与跨空间','采访、档案、证据与权利'],
 'generative-form':['生成语言','生成如何参与表演、因果和观看','端点相同而过程不同的试验','记录创作过程'],
 'model-routing':['制作','入口能力、计费与权限','按难点选路线、动作和一致性','资产、额度、时长与失败预案','可投喂的提示正文','团队交接、现场次序与锁画','选条、修改与失效范围'],
 'production-lessons':['实制经验','奇观替换、人物回应与片名','跨镜跟踪对象、遮挡与自动切镜','备用镜头、动作状态与原声试接','复盘取证、归类与下次复验','经验自动读写、反馈与更正'],
 selection:['选稿','初次感受和证据','多稿取舍与代价','判断分歧和反例','剪不剪、停不停'],
 'acceptance-gate':['验收','冷读、试映、观众意见','最先失效的是哪里','字幕、声画和技术复查','交付状态和证据范围'],
 rehearsal:['静态排演','无提示复述与反事实','机位投影、通视、单面道具和轨迹图','动作依赖、手位、抢话和估时表','抽样漏帧与精确取帧','双屏、入场时间与观看窗口'],
 'media-checks':['素材','目录批查与显示时标','整片找候选切点与镜头联系表'],
 tools:['文件接口','分镜与预算字段','备用条冲突与撤源试算','帧区间、直切和工作样片','匿名分段看听','黑帧、响度、冻结与剪点检测']
}
export function catalog(){
 return Object.entries(chapters).flatMap(([name,[area,...items]])=>items.map((topic,i)=>({id:name+'#'+(i+1),area,topic})))
}
export function openSection(id){
 const item=catalog().find(x=>x.id===id)
 if(!item)throw Error('小节编号不存在，先用 --list 核对。仅从固定参考目录读取')
 const [stem,n]=id.split('#')
 const text=readFileSync(join(root,stem+'.md'),'utf8').replace(/\r\n/g,'\n')
 const parts=text.split(/^## /m)
 if(parts.length!==chapters[stem].length||!parts[n]?.trim())throw Error('参考小节数已变，请改读 '+stem+'.md 并核对目录')
 return {...item,file:'references/'+stem+'.md',body:'## '+parts[n].trim()}
}
if(isMain(import.meta.url)){
  try{
    let args=process.argv.slice(2)
    const json=args.includes('--json')
    args=args.filter(s=>s!=='--json')
    if(!args.length||args.length===1&&args[0]==='--list'){
      const lines=Object.entries(chapters).map(([stem,[area,...parts]])=>area+'  '+stem+'   '+parts.map((t,j)=>(j+1)+' '+t).join(' / '))
      console.log(json?JSON.stringify(catalog(),null,2):'用法　文件名#序号。例 voices#2\n'+lines.join('\n'))
    }else{
      if(args[0]!=='--id'||args.length!==2)throw Error('用法 node guide.mjs --list 或 node guide.mjs --id "voices#2"')
      const m=openSection(args[1])
      console.log(json?JSON.stringify(m,null,2):m.file+'　'+m.id+'\n\n'+m.body)
    }
  }catch(e){console.error('小节读取失败。'+e.message);process.exitCode=2}
}
