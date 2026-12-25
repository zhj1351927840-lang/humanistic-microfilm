import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'

import { computeAudioStreamHash, inspectMp4Faststart, review } from '../scripts/review_media.mjs'
import {
  findChromiumExecutable,
  initCode2VideoProject,
  renderCode2Video,
  verifyCode2Video,
} from '../scripts/code2video.mjs'

test('review_media verifies MP4 faststart and lossless audio stream sha256', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hm-review-media-'))
  try {
    const src = path.join(dir, 'src.mp4')
    const remux = path.join(dir, 'remux.mp4')
    const changed = path.join(dir, 'changed.mp4')

    execFileSync('ffmpeg', [
      '-y', '-v', 'error',
      '-f', 'lavfi', '-i', 'testsrc2=size=320x180:rate=24:duration=2',
      '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=48000:duration=2',
      '-c:v', 'libx264', '-pix_fmt', 'yuv420p',
      '-c:a', 'aac', '-b:a', '96k',
      src,
    ], { stdio: 'pipe' })

    execFileSync('ffmpeg', [
      '-y', '-v', 'error', '-i', src,
      '-vf', 'hflip', '-c:v', 'libx264', '-pix_fmt', 'yuv420p',
      '-c:a', 'copy', '-movflags', '+faststart',
      remux,
    ], { stdio: 'pipe' })

    execFileSync('ffmpeg', [
      '-y', '-v', 'error', '-i', src,
      '-f', 'lavfi', '-i', 'sine=frequency=520:sample_rate=48000:duration=2',
      '-map', '0:v:0', '-map', '1:a:0',
      '-c:v', 'copy', '-c:a', 'aac', '-b:a', '96k',
      '-movflags', '+faststart',
      changed,
    ], { stdio: 'pipe' })

    assert.equal(inspectMp4Faststart(src).moov_before_mdat, false)
    assert.equal(inspectMp4Faststart(remux).moov_before_mdat, true)
    assert.equal(computeAudioStreamHash(src), computeAudioStreamHash(remux))
    assert.notEqual(computeAudioStreamHash(src), computeAudioStreamHash(changed))

    const okRep = review(remux, 'required', false, null, {
      verifyAudioSource: src,
      requireFaststart: true,
    })
    assert.equal(okRep.ok, true, okRep.errors.join('; '))
    assert.equal(okRep.audio_verification.matched, true)

    const noFastRep = review(src, 'required', false, null, { requireFaststart: true })
    assert.equal(noFastRep.ok, false)

    const badAudioRep = review(changed, 'required', false, null, { verifyAudioSource: src })
    assert.equal(badAudioRep.ok, false)
    assert.equal(badAudioRep.audio_verification.matched, false)
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('code2video renders deterministically and verifies frames independently', async (t) => {
  let chromeExe = null
  try {
    chromeExe = findChromiumExecutable()
  } catch {
    t.skip('No local Chrome/Edge binary available in test environment')
    return
  }
  assert.ok(fs.existsSync(chromeExe))

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hm-code2video-'))
  try {
    const starterDir = path.join(dir, 'starter')
    initCode2VideoProject(starterDir)
    const outMp4 = path.join(dir, 'demo.mp4')
    const probeJson = path.join(dir, 'probe.json')

    const res = await renderCode2Video({
      entryHtml: path.join(starterDir, 'index.html'),
      outPath: outMp4,
      width: 640,
      height: 360,
      fps: 30,
      frames: 30,
      probeOut: probeJson,
      probeSelectors: { clicks: '#clicks', progress: '#progress' },
    })
    assert.equal(res.totalFrames, 30)

    const specPath = path.join(dir, 'verify.json')
    fs.writeFileSync(specPath, JSON.stringify({
      width: 640,
      height: 360,
      fps: 30,
      expected_frames: 30,
      require_faststart: true,
      frame_assertions: [
        { frame: 0, non_black: true, expect_dom: { clicks: '0', progress: '0/100' } },
        { frame: 14, non_black: true, expect_dom: { clicks: '10,754', progress: '86/100' } },
        { frame: 29, non_black: true, expect_dom: { clicks: '12,481', progress: '100/100' } },
      ],
    }))

    const rep = verifyCode2Video({
      videoPath: outMp4,
      specPath,
      probePath: probeJson,
      outDir: path.join(dir, 'frames'),
    })
    assert.equal(rep.passed, true, rep.failures.join('; '))
    assert.equal(rep.actualFrames, 30)
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})
