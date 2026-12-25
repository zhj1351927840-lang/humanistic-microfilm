import test from 'node:test'
import assert from 'node:assert/strict'
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'

// 每次调用都是全新进程，只操作空白测试副本，不能把模拟经验写入约定的正式库。
test('经验的读取、修订、停用和异常保护',t=>{
  const root=mkdtempSync(join(tmpdir(),'lessons-test-'))
  const scripts=join(root,'scripts'), refs=join(root,'references')
  mkdirSync(scripts)
  mkdirSync(refs)
  const cli=join(scripts,'lessons.mjs'), data=join(refs,'lessons.jsonl')
  copyFileSync(new URL('../scripts/lessons.mjs',import.meta.url),cli)
  writeFileSync(data,'')
  t.after(()=>{
    unlinkSync(data)
    unlinkSync(cli)
    rmdirSync(scripts)
    rmdirSync(refs)
    rmdirSync(root)
  })
  function run(args,batch,fail=false){
    const r=spawnSync(process.execPath,[cli,...args],{cwd:root,encoding:'utf8',input:JSON.stringify(batch),timeout:5000})
    assert.equal(r.status,fail?1:0,r.stderr)
    if(fail) return r.stderr
    return r.stdout.trim().split('\n').filter(Boolean).map(line=>JSON.parse(line))
  }
  const first={版本:0,主题:'样例',阶段:'画面',状态:'待验证',适用:'雨天',发现:'镜面反射',下次:'看倒影',例外:'雾天',依据:'试拍'}
  const save=batch=>run(['save'],batch)[0]
  assert.equal(save([first]).写入,1)
  assert.equal(save([first]).跳过重复,1)
  assert.equal(run(['list','画面'])[0].版本,1)
  assert.deepEqual(run(['list','剪辑']),[])
  const revised={...first,版本:1,状态:'已核实',依据:'已查原片'}
  assert.equal(save([revised]).写入,1)
  const initial=readFileSync(data,'utf8')
  const other={...first,主题:'另一条'}
  for(const batch of [[other,{...first,版本:1,发现:'过时写入'}],[other,other],[{...other,依据:'https://example.invalid'}],[{...other,依据:''}]]){
    run(['save'],batch,true)
    assert.equal(readFileSync(data,'utf8'),initial)
  }
  writeFileSync(data+'.pending','占用')
  run(['save'],[other],true)
  assert.equal(readFileSync(data+'.pending','utf8'),'占用')
  unlinkSync(data+'.pending')
  assert.equal(save([{...revised,版本:2,状态:'已停用',依据:'出现反例'}]).写入,1)
  assert.deepEqual(run(['list','画面']),[])
  assert.deepEqual(run(['history','样例']).map(x=>x.状态),['待验证','已核实','已停用'])
  writeFileSync(data,'{')
  run(['save'],[other],true)
  assert.equal(readFileSync(data,'utf8'),'{')
})
