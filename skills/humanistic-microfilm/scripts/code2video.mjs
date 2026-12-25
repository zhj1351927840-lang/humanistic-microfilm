#!/usr/bin/env node
/**
 * Local zero-dependency Code2Video renderer & independent frame verifier.
 *
 * Uses native Node 24 WebSocket + local Chrome/Edge CDP + FFmpeg to render
 * deterministic HTML/CSS/SVG motion graphics (titles, data dashboards, UI demos,
 * transparent overlays) frame-by-frame and verify the rendered output independently.
 *
 * Subcommands:
 *   init   <dir>                                Scaffold a starter template + verify.json
 *   render <entry.html> --out <file>            Render HTML frame-by-frame to MP4/MOV/WEBM
 *          [--width 1280] [--height 720] [--fps 30] [--duration 5 | --frames 150]
 *          [--dpr 1] [--transparent] [--audio <path>] [--crf 18]
 *          [--probe-out <probe.json>] [--probe-selectors <json>] [--chrome <path>]
 *   verify <video> --spec <verify.json>         Independently verify rendered specs & keyframes
 *          [--probe <probe.json>] [--out-dir <dir>] [--json]
 */

import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { probe as probeMedia, rational } from './media.mjs';
import { inspectMp4Faststart } from './review_media.mjs';

const MIME_TYPES = new Map([
  ['.html', 'text/html; charset=utf-8'],
  ['.htm', 'text/html; charset=utf-8'],
  ['.js', 'application/javascript; charset=utf-8'],
  ['.mjs', 'application/javascript; charset=utf-8'],
  ['.css', 'text/css; charset=utf-8'],
  ['.json', 'application/json; charset=utf-8'],
  ['.svg', 'image/svg+xml'],
  ['.png', 'image/png'],
  ['.jpg', 'image/jpeg'],
  ['.jpeg', 'image/jpeg'],
  ['.webp', 'image/webp'],
  ['.woff', 'font/woff'],
  ['.woff2', 'font/woff2'],
  ['.ttf', 'font/ttf'],
  ['.otf', 'font/otf'],
]);

function parseFlags(argv) {
  const positionals = [];
  const flags = {};
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (!token.startsWith('--')) {
      positionals.push(token);
      continue;
    }
    const eq = token.indexOf('=');
    if (eq > 2) {
      flags[token.slice(2, eq)] = token.slice(eq + 1);
      continue;
    }
    const key = token.slice(2);
    const next = argv[i + 1];
    if (next !== undefined && !next.startsWith('--')) {
      flags[key] = next;
      i += 1;
    } else {
      flags[key] = true;
    }
  }
  return { positionals, flags };
}

/** Locate an installed local Chrome or Edge binary without requiring Puppeteer/Playwright. */
export function findChromiumExecutable(explicitPath = null) {
  const envPath = process.env.CODE2VIDEO_CHROME || process.env.CHROME_PATH || null;
  const candidates = [
    explicitPath,
    envPath,
    process.env.LOCALAPPDATA &&
      path.join(process.env.LOCALAPPDATA, 'Google', 'Chrome', 'Application', 'chrome.exe'),
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  ].filter(Boolean);

  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  throw new Error(
    'No local Chrome/Edge executable found. Pass --chrome <path> or set CODE2VIDEO_CHROME.',
  );
}

function startStaticServer(rootDir) {
  return new Promise((resolve, reject) => {
    const absRoot = path.resolve(rootDir);
    const server = http.createServer((req, res) => {
      const reqUrl = new URL(req.url || '/', 'http://127.0.0.1');
      let rel = decodeURIComponent(reqUrl.pathname).replace(/^\/+/, '');
      if (!rel) rel = 'index.html';
      const filePath = path.resolve(absRoot, rel);
      if (!filePath.startsWith(absRoot)) {
        res.writeHead(403);
        res.end('Forbidden');
        return;
      }
      if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
        res.writeHead(404);
        res.end('Not Found');
        return;
      }
      const ext = path.extname(filePath).toLowerCase();
      res.writeHead(200, {
        'Content-Type': MIME_TYPES.get(ext) || 'application/octet-stream',
        'Cache-Control': 'no-store',
      });
      fs.createReadStream(filePath).pipe(res);
    });
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({
        server,
        baseUrl: `http://127.0.0.1:${addr.port}`,
        close: () => new Promise((r) => server.close(() => r())),
      });
    });
  });
}

async function launchHeadlessBrowser(chromePath, width, height) {
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'code2video-chrome-'));
  const args = [
    '--headless=new',
    '--remote-debugging-port=0',
    `--user-data-dir=${userDataDir}`,
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-background-networking',
    '--disable-background-timer-throttling',
    '--disable-renderer-backgrounding',
    '--disable-extensions',
    '--disable-sync',
    '--metrics-recording-only',
    '--mute-audio',
    '--hide-scrollbars',
    '--force-device-scale-factor=1',
    `--window-size=${width},${height}`,
    'about:blank',
  ];

  const proc = spawn(chromePath, args, {
    stdio: ['ignore', 'ignore', 'pipe'],
    windowsHide: true,
  });

  const wsUrl = await new Promise((resolve, reject) => {
    let stderrBuf = '';
    const timer = setTimeout(() => {
      reject(new Error(`Timed out waiting for Chrome DevTools endpoint. stderr:\n${stderrBuf.slice(-800)}`));
    }, 20000);

    proc.stderr.on('data', (chunk) => {
      stderrBuf += chunk.toString('utf8');
      const m = stderrBuf.match(/DevTools listening on (ws:\/\/[^\s]+)/);
      if (m) {
        clearTimeout(timer);
        resolve(m[1]);
      }
    });
    proc.once('exit', (code) => {
      clearTimeout(timer);
      reject(new Error(`Chrome exited early (code=${code}). stderr:\n${stderrBuf.slice(-800)}`));
    });
    proc.once('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
  });

  async function close() {
    try {
      proc.kill();
    } catch {
      // ignore
    }
    await new Promise((r) => setTimeout(r, 150));
    try {
      fs.rmSync(userDataDir, { recursive: true, force: true });
    } catch {
      // Windows may briefly hold lock on profile files
    }
  }

  return { proc, wsUrl, userDataDir, close };
}

async function createCdpSession(browserWsUrl) {
  const ws = new WebSocket(browserWsUrl);
  await new Promise((resolve, reject) => {
    ws.addEventListener('open', resolve, { once: true });
    ws.addEventListener('error', (e) => reject(new Error(`CDP WebSocket error: ${e.message || 'failed'}`)), {
      once: true,
    });
  });

  let nextId = 1;
  const pending = new Map();
  const eventListeners = new Map();

  ws.addEventListener('message', (ev) => {
    const msg = JSON.parse(String(ev.data));
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) {
        reject(new Error(`CDP ${msg.error.code || ''}: ${msg.error.message || JSON.stringify(msg.error)}`));
      } else {
        resolve(msg.result || {});
      }
      return;
    }
    if (msg.method) {
      const key = `${msg.sessionId || ''}:${msg.method}`;
      const list = eventListeners.get(key) || [];
      for (const fn of list) fn(msg.params || {});
    }
  });

  function send(method, params = {}, sessionId = null) {
    const id = nextId++;
    const payload = { id, method, params };
    if (sessionId) payload.sessionId = sessionId;
    return new Promise((resolve, reject) => {
      pending.set(id, { resolve, reject });
      ws.send(JSON.stringify(payload));
    });
  }

  function onceEvent(method, sessionId = null, timeoutMs = 30000) {
    const key = `${sessionId || ''}:${method}`;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        cleanup();
        reject(new Error(`Timed out waiting for CDP event ${method}`));
      }, timeoutMs);
      const handler = (params) => {
        cleanup();
        resolve(params);
      };
      const cleanup = () => {
        clearTimeout(timer);
        const list = eventListeners.get(key) || [];
        const idx = list.indexOf(handler);
        if (idx >= 0) list.splice(idx, 1);
      };
      if (!eventListeners.has(key)) eventListeners.set(key, []);
      eventListeners.get(key).push(handler);
    });
  }

  async function close() {
    try {
      ws.close();
    } catch {
      // ignore
    }
  }

  return { send, onceEvent, close };
}

function buildFfmpegArgs({ outPath, fps, transparent, audioPath, crf }) {
  const ext = path.extname(outPath).toLowerCase();
  const args = [
    '-y',
    '-v',
    'error',
    '-f',
    'image2pipe',
    '-vcodec',
    'png',
    '-framerate',
    String(fps),
    '-i',
    'pipe:0',
  ];

  if (audioPath) {
    args.push('-i', path.resolve(audioPath));
  }

  args.push('-map', '0:v:0');
  if (audioPath) {
    args.push('-map', '1:a:0', '-shortest');
  }

  if (transparent) {
    if (ext === '.webm') {
      args.push('-c:v', 'libvpx-vp9', '-pix_fmt', 'yuva420p', '-auto-alt-ref', '0', '-b:v', '0', '-crf', String(crf));
    } else if (ext === '.mov') {
      args.push('-c:v', 'prores_ks', '-profile:v', '4444', '-pix_fmt', 'yuva444p10le');
    } else {
      throw new Error(`Transparent output requires .webm or .mov extension (got "${ext}").`);
    }
  } else {
    args.push(
      '-c:v',
      'libx264',
      '-preset',
      'medium',
      '-crf',
      String(crf),
      '-pix_fmt',
      'yuv420p',
      '-r',
      String(fps),
    );
  }

  if (audioPath) {
    args.push('-c:a', ext === '.webm' ? 'libopus' : 'aac', '-b:a', '192k');
  } else {
    args.push('-an');
  }

  if (ext === '.mp4' || ext === '.mov' || ext === '.m4v') {
    args.push('-movflags', '+faststart');
  }

  args.push(outPath);
  return args;
}

/**
 * Render an HTML composition deterministically frame-by-frame to video.
 */
export async function renderCode2Video({
  entryHtml,
  outPath,
  width = 1280,
  height = 720,
  fps = 30,
  duration = null,
  frames = null,
  dpr = 1,
  transparent = false,
  audioPath = null,
  crf = 18,
  probeOut = null,
  probeSelectors = null,
  chromePath = null,
  onProgress = null,
} = {}) {
  const absHtml = path.resolve(entryHtml);
  if (!fs.existsSync(absHtml)) {
    throw new Error(`Entry HTML not found: ${absHtml}`);
  }
  const absOut = path.resolve(outPath);
  fs.mkdirSync(path.dirname(absOut), { recursive: true });

  const effFps = Number(fps);
  if (!Number.isFinite(effFps) || effFps <= 0) {
    throw new Error(`Invalid fps: ${fps}`);
  }
  const totalFrames =
    frames !== null && frames !== undefined
      ? Math.round(Number(frames))
      : Math.round(Number(duration ?? 5) * effFps);
  if (!Number.isInteger(totalFrames) || totalFrames <= 0) {
    throw new Error(`Invalid totalFrames (${totalFrames}). Pass --duration or --frames.`);
  }
  const effDuration = totalFrames / effFps;
  const effWidth = Math.round(Number(width));
  const effHeight = Math.round(Number(height));
  const effDpr = Number(dpr) || 1;

  const resolvedChrome = findChromiumExecutable(chromePath);
  const rootDir = path.dirname(absHtml);
  const relEntry = path.basename(absHtml);

  const staticSrv = await startStaticServer(rootDir);
  const browser = await launchHeadlessBrowser(resolvedChrome, effWidth, effHeight);
  let cdp = null;
  let ff = null;

  try {
    cdp = await createCdpSession(browser.wsUrl);
    const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });

    await cdp.send('Page.enable', {}, sessionId);
    await cdp.send('Runtime.enable', {}, sessionId);
    await cdp.send(
      'Emulation.setDeviceMetricsOverride',
      {
        width: effWidth,
        height: effHeight,
        deviceScaleFactor: effDpr,
        mobile: false,
      },
      sessionId,
    );
    if (transparent) {
      await cdp.send(
        'Emulation.setDefaultBackgroundColorOverride',
        { color: { r: 0, g: 0, b: 0, a: 0 } },
        sessionId,
      );
    }

    const pageUrl = `${staticSrv.baseUrl}/${encodeURIComponent(relEntry)}?width=${effWidth}&height=${effHeight}&fps=${effFps}&frames=${totalFrames}`;
    const loadPromise = cdp.onceEvent('Page.loadEventFired', sessionId, 30000);
    await cdp.send('Page.navigate', { url: pageUrl }, sessionId);
    await loadPromise;

    // Wait for web fonts & initial layout settle
    await cdp.send(
      'Runtime.evaluate',
      {
        expression: `(async () => {
          if (document.fonts && document.fonts.ready) await document.fonts.ready;
          await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
          return typeof window.renderFrame === 'function';
        })()`,
        awaitPromise: true,
        returnByValue: true,
      },
      sessionId,
    );

    const ffArgs = buildFfmpegArgs({
      outPath: absOut,
      fps: effFps,
      transparent,
      audioPath,
      crf,
    });
    ff = spawn('ffmpeg', ffArgs, { stdio: ['pipe', 'ignore', 'pipe'], windowsHide: true });
    let ffStderr = '';
    ff.stderr.on('data', (d) => {
      ffStderr += d.toString('utf8');
    });

    const ffDone = new Promise((resolve, reject) => {
      ff.once('error', reject);
      ff.once('close', (code) => {
        if (code === 0) resolve();
        else reject(new Error(`ffmpeg exited with code ${code}: ${ffStderr.trim()}`));
      });
    });

    const selectorMap =
      probeSelectors && typeof probeSelectors === 'object' ? probeSelectors : null;
    const probeRecords = [];

    for (let f = 0; f < totalFrames; f += 1) {
      const timeSec = f / effFps;
      const evalExpr = `(async () => {
        const meta = ${JSON.stringify({
          frame: f,
          totalFrames,
          fps: effFps,
          duration: effDuration,
          width: effWidth,
          height: effHeight,
        })};
        let state = null;
        if (typeof window.renderFrame === 'function') {
          state = await window.renderFrame(${f}, ${timeSec}, meta);
        }
        await new Promise(r => requestAnimationFrame(r));
        const selectors = ${JSON.stringify(selectorMap)};
        let dom = null;
        if (selectors) {
          dom = {};
          for (const [k, sel] of Object.entries(selectors)) {
            const el = document.querySelector(sel);
            dom[k] = el ? el.textContent.trim() : null;
          }
        }
        return { state, dom };
      })()`;

      const evalRes = await cdp.send(
        'Runtime.evaluate',
        { expression: evalExpr, awaitPromise: true, returnByValue: true },
        sessionId,
      );
      if (evalRes.exceptionDetails) {
        throw new Error(
          `Page error on frame ${f}: ${evalRes.exceptionDetails.text || JSON.stringify(evalRes.exceptionDetails)}`,
        );
      }

      if (probeOut) {
        const val = evalRes.result?.value || {};
        probeRecords.push({
          frame: f,
          time_s: Number(timeSec.toFixed(6)),
          state: val.state ?? null,
          dom: val.dom ?? null,
        });
      }

      const shot = await cdp.send(
        'Page.captureScreenshot',
        { format: 'png', fromSurface: true },
        sessionId,
      );
      const pngBuf = Buffer.from(shot.data, 'base64');
      if (!ff.stdin.write(pngBuf)) {
        await new Promise((r) => ff.stdin.once('drain', r));
      }

      if (onProgress && (f === 0 || f === totalFrames - 1 || (f + 1) % Math.max(1, Math.floor(effFps)) === 0)) {
        onProgress({ frame: f + 1, totalFrames });
      }
    }

    ff.stdin.end();
    await ffDone;

    if (probeOut) {
      const absProbe = path.resolve(probeOut);
      fs.mkdirSync(path.dirname(absProbe), { recursive: true });
      fs.writeFileSync(
        absProbe,
        `${JSON.stringify(
          {
            entry: absHtml,
            output: absOut,
            width: effWidth,
            height: effHeight,
            fps: effFps,
            total_frames: totalFrames,
            frames: probeRecords,
          },
          null,
          2,
        )}\n`,
        'utf8',
      );
    }

    const stat = fs.statSync(absOut);
    return {
      outPath: absOut,
      bytes: stat.size,
      width: effWidth,
      height: effHeight,
      fps: effFps,
      totalFrames,
      duration: effDuration,
      probeOut: probeOut ? path.resolve(probeOut) : null,
    };
  } finally {
    if (ff && !ff.killed) {
      try {
        ff.stdin.destroy();
      } catch {
        // ignore
      }
    }
    if (cdp) await cdp.close();
    await browser.close();
    await staticSrv.close();
  }
}

function countActualVideoFrames(videoPath) {
  const res = spawnSync(
    'ffprobe',
    [
      '-v',
      'error',
      '-select_streams',
      'v:0',
      '-count_frames',
      '-show_entries',
      'stream=nb_read_frames,nb_frames',
      '-of',
      'json',
      videoPath,
    ],
    { encoding: 'utf8' },
  );
  if (res.status !== 0) return null;
  const parsed = JSON.parse(res.stdout || '{}');
  const s = parsed.streams?.[0];
  return Number(s?.nb_read_frames || s?.nb_frames) || null;
}

function extractFrameAndMeasureLuma(videoPath, frameIdx, outPngPath) {
  fs.mkdirSync(path.dirname(outPngPath), { recursive: true });
  const res = spawnSync(
    'ffmpeg',
    [
      '-y',
      '-v',
      'error',
      '-i',
      videoPath,
      '-vf',
      `select=eq(n\\,${frameIdx})`,
      '-fps_mode',
      'passthrough',
      '-frames:v',
      '1',
      outPngPath,
    ],
    { encoding: 'utf8' },
  );
  if (res.status !== 0 || !fs.existsSync(outPngPath)) {
    return { extracted: false, error: res.stderr.trim() || 'frame not found' };
  }

  // Measure mean luma (YAVG) on the extracted frame without lavfi path escaping issues
  const statRes = spawnSync(
    'ffmpeg',
    [
      '-v',
      'error',
      '-i',
      outPngPath,
      '-vf',
      'format=yuv420p,signalstats,metadata=print:file=-',
      '-f',
      'null',
      '-',
    ],
    { encoding: 'utf8' },
  );
  const mYavg = String(statRes.stdout || '').match(/lavfi\.signalstats\.YAVG=([\d.]+)/);
  const yavg = mYavg ? Number(mYavg[1]) : null;
  return {
    extracted: true,
    path: outPngPath,
    bytes: fs.statSync(outPngPath).size,
    yavg: Number.isFinite(yavg) ? Number(yavg.toFixed(2)) : null,
  };
}

/**
 * Independently verify a rendered Code2Video file against a separate verification spec.
 * Never evaluates rendering formulas; checks real encoded specs, extracted frames,
 * and observed DOM/state snapshots against independent expected values.
 */
export function verifyCode2Video({
  videoPath,
  specPath,
  probePath = null,
  outDir = null,
} = {}) {
  const absVideo = path.resolve(videoPath);
  const absSpec = path.resolve(specPath);
  const spec = JSON.parse(fs.readFileSync(absSpec, 'utf8'));
  const probeData = probePath ? JSON.parse(fs.readFileSync(path.resolve(probePath), 'utf8')) : null;

  const rawMeta = probeMedia(absVideo);
  const v0 = rawMeta.videos[0] || null;
  const info = {
    video: v0 ? { width: v0.width, height: v0.height, fps: rational(v0.fps) || rational(v0.nominal_fps) } : null,
  };
  const actualFrames = countActualVideoFrames(absVideo);
  const faststart = inspectMp4Faststart(absVideo);

  const checks = [];
  const failures = [];

  if (!info.video) {
    failures.push('Missing video stream');
  } else {
    if (spec.width && info.video.width !== spec.width) {
      failures.push(`Width mismatch: expected ${spec.width}, got ${info.video.width}`);
    } else if (spec.width) {
      checks.push(`Width: ${info.video.width}px`);
    }

    if (spec.height && info.video.height !== spec.height) {
      failures.push(`Height mismatch: expected ${spec.height}, got ${info.video.height}`);
    } else if (spec.height) {
      checks.push(`Height: ${info.video.height}px`);
    }

    if (spec.fps && info.video.fps && Math.abs(info.video.fps - spec.fps) > 0.05) {
      failures.push(`FPS mismatch: expected ${spec.fps}, got ${info.video.fps.toFixed(3)}`);
    } else if (spec.fps) {
      checks.push(`FPS: ${info.video.fps?.toFixed(2)}`);
    }

    if (spec.expected_frames && actualFrames !== spec.expected_frames) {
      failures.push(`Frame count mismatch: expected ${spec.expected_frames}, got ${actualFrames}`);
    } else if (spec.expected_frames) {
      checks.push(`Exact frame count: ${actualFrames}`);
    }
  }

  if (spec.require_faststart && faststart.is_mp4) {
    if (faststart.moov_before_mdat) {
      checks.push('MP4 faststart: moov before mdat');
    } else {
      failures.push('MP4 faststart required but moov is after mdat');
    }
  }

  const probeByFrame = new Map((probeData?.frames || []).map((r) => [r.frame, r]));
  const evidenceDir = outDir
    ? path.resolve(outDir)
    : path.join(path.dirname(absVideo), 'code2video_verify_frames');
  const frameResults = [];

  for (const assertion of spec.frame_assertions || []) {
    const fIdx = Number(assertion.frame);
    const pngPath = path.join(
      evidenceDir,
      assertion.extract_png || `frame_${String(fIdx).padStart(4, '0')}.png`,
    );
    const extRes = extractFrameAndMeasureLuma(absVideo, fIdx, pngPath);
    const rec = { frame: fIdx, extracted: extRes.extracted, png: extRes.path || null, yavg: extRes.yavg ?? null };

    if (!extRes.extracted) {
      failures.push(`Frame #${fIdx}: failed to extract from video (${extRes.error})`);
      frameResults.push(rec);
      continue;
    }

    if (assertion.non_black && extRes.yavg !== null && extRes.yavg < 18) {
      failures.push(`Frame #${fIdx}: appears near-black (YAVG=${extRes.yavg} < 18)`);
    }

    if (assertion.expect_dom || assertion.expect_state) {
      const obs = probeByFrame.get(fIdx);
      if (!obs) {
        failures.push(`Frame #${fIdx}: missing probe observation (pass --probe <probe.json>)`);
      } else {
        if (assertion.expect_dom) {
          for (const [k, expectedVal] of Object.entries(assertion.expect_dom)) {
            const actualVal = obs.dom?.[k];
            if (String(actualVal) !== String(expectedVal)) {
              failures.push(
                `Frame #${fIdx} DOM[${k}] mismatch: expected "${expectedVal}", got "${actualVal}"`,
              );
            } else {
              checks.push(`Frame #${fIdx} DOM[${k}] == "${actualVal}"`);
            }
          }
        }
        if (assertion.expect_state) {
          for (const [k, expectedVal] of Object.entries(assertion.expect_state)) {
            const actualVal = obs.state?.[k];
            if (actualVal !== expectedVal) {
              failures.push(
                `Frame #${fIdx} state[${k}] mismatch: expected ${JSON.stringify(expectedVal)}, got ${JSON.stringify(actualVal)}`,
              );
            } else {
              checks.push(`Frame #${fIdx} state[${k}] == ${JSON.stringify(actualVal)}`);
            }
          }
        }
      }
    }

    frameResults.push(rec);
  }

  return {
    passed: failures.length === 0,
    video: absVideo,
    spec: absSpec,
    actualFrames,
    faststart,
    checks,
    failures,
    frameResults,
  };
}

/** Scaffold a clean starter Code2Video project following workspace visual guidelines. */
export function initCode2VideoProject(targetDir) {
  const absDir = path.resolve(targetDir);
  fs.mkdirSync(absDir, { recursive: true });

  const html = `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <title>Code2Video Starter</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    html, body {
      width: 100%;
      height: 100%;
      overflow: hidden;
      background: #0b1020;
      color: #f8fafc;
      font-family: "Microsoft YaHei", "PingFang SC", "Segoe UI", sans-serif;
      display: flex;
      align-items: center;
      justify-content: center;
    }
    /* Keep main UI card within 70%-84% of viewport area for crisp readability */
    .stage {
      width: 78%;
      height: 76%;
      background: linear-gradient(145deg, #131b34 0%, #0f172a 100%);
      border: 1px solid rgba(148, 163, 184, 0.25);
      border-radius: 24px;
      padding: 44px 52px;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      box-shadow: 0 28px 80px rgba(0, 0, 0, 0.45);
    }
    .eyebrow {
      font-size: 18px;
      letter-spacing: 0.14em;
      color: #38bdf8;
      font-weight: 600;
      text-transform: uppercase;
    }
    .metric-row {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      margin-top: 12px;
    }
    /* Direct text update (never DOM odometer/rolling digits that ghost during motion) */
    .counter {
      font-size: 92px;
      font-weight: 800;
      font-variant-numeric: tabular-nums;
      letter-spacing: -0.02em;
      color: #ffffff;
    }
    .badge {
      font-size: 24px;
      color: #94a3b8;
      font-variant-numeric: tabular-nums;
    }
    .bars {
      width: 100%;
      height: 220px;
    }
  </style>
</head>
<body>
  <div class="stage">
    <div>
      <div class="eyebrow" id="title">PRODUCT METRICS · DETERMINISTIC RENDER</div>
      <div class="metric-row">
        <div class="counter" id="clicks">0</div>
        <div class="badge" id="progress">0/100</div>
      </div>
    </div>
    <svg class="bars" viewBox="0 0 800 220" preserveAspectRatio="none">
      <rect x="20" y="190" width="140" height="0" rx="10" fill="#38bdf8" id="bar1" />
      <rect x="220" y="190" width="140" height="0" rx="10" fill="#818cf8" id="bar2" />
      <rect x="420" y="190" width="140" height="0" rx="10" fill="#34d399" id="bar3" />
      <rect x="620" y="190" width="140" height="0" rx="10" fill="#fbbf24" id="bar4" />
    </svg>
  </div>
  <script>
    const clicksEl = document.getElementById('clicks');
    const progEl = document.getElementById('progress');
    const bars = [
      { el: document.getElementById('bar1'), target: 130 },
      { el: document.getElementById('bar2'), target: 175 },
      { el: document.getElementById('bar3'), target: 150 },
      { el: document.getElementById('bar4'), target: 185 },
    ];

    // Deterministic frame hook called by scripts/code2video.mjs
    window.renderFrame = function renderFrame(frame, timeSec, meta) {
      const p = Math.min(1, Math.max(0, frame / Math.max(1, meta.totalFrames - 1)));
      const easeOutCubic = 1 - Math.pow(1 - p, 3);
      const clicks = Math.round(12481 * easeOutCubic);
      const pct = Math.round(100 * easeOutCubic);

      clicksEl.textContent = clicks.toLocaleString('en-US');
      progEl.textContent = pct + '/100';

      for (let i = 0; i < bars.length; i += 1) {
        const delay = i * 0.08;
        const bp = Math.min(1, Math.max(0, (p - delay) / (1 - delay)));
        const h = Math.round(bars[i].target * (1 - Math.pow(1 - bp, 3)));
        bars[i].el.setAttribute('y', String(200 - h));
        bars[i].el.setAttribute('height', String(h));
      }

      return { clicks, pct };
    };

    // Initial preview frame when opened manually in a browser
    window.renderFrame(0, 0, { frame: 0, totalFrames: 90, fps: 30, duration: 3 });
  </script>
</body>
</html>
`;

  const verifySpec = {
    width: 1280,
    height: 720,
    fps: 30,
    expected_frames: 90,
    require_faststart: true,
    frame_assertions: [
      {
        frame: 0,
        non_black: true,
        expect_dom: { clicks: '0', progress: '0/100' },
      },
      {
        frame: 44,
        non_black: true,
        expect_dom: { clicks: '10,868', progress: '87/100' },
      },
      {
        frame: 89,
        non_black: true,
        expect_dom: { clicks: '12,481', progress: '100/100' },
      },
    ],
  };

  const readme = `# Code2Video 模板工程

## 1. 本地零依赖快速渲染与独立验收（推荐日常使用）

\`\`\`powershell
node scripts/code2video.mjs render index.html --out out.mp4 --width 1280 --height 720 --fps 30 --frames 90 --probe-out probe.json --probe-selectors '{"clicks":"#clicks","progress":"#progress"}'
node scripts/code2video.mjs verify out.mp4 --spec verify.json --probe probe.json
node scripts/review_media.mjs out.mp4 --require-faststart
\`\`\`

需要透明背景叠加到 Muse 生成视频上方时，加 \`--transparent\` 并输出 \`.webm\` 或 \`.mov\`：

\`\`\`powershell
node scripts/code2video.mjs render index.html --out overlay.webm --transparent --fps 30 --frames 90
\`\`\`

## 2. 复杂多轨 HTML 时间轴（可选 HyperFrames）

如果需要交互式浏览器时间轴预览 UI 或 GSAP 复杂编排，可直接使用开源 HyperFrames CLI：

\`\`\`powershell
npx hyperframes init my-video
npx hyperframes render --output out.mp4
\`\`\`
`;

  fs.writeFileSync(path.join(absDir, 'index.html'), html, 'utf8');
  fs.writeFileSync(path.join(absDir, 'verify.json'), `${JSON.stringify(verifySpec, null, 2)}\n`, 'utf8');
  fs.writeFileSync(path.join(absDir, 'README.md'), readme, 'utf8');

  return {
    dir: absDir,
    files: ['index.html', 'verify.json', 'README.md'].map((f) => path.join(absDir, f)),
  };
}

function printUsage() {
  console.log(`Code2Video (zero-dependency HTML/CSS/SVG -> deterministic video renderer & verifier)

Usage:
  node scripts/code2video.mjs init   <dir>
  node scripts/code2video.mjs render <entry.html> --out <out.mp4|out.webm|out.mov>
                                     [--width 1280] [--height 720] [--fps 30] [--duration 5 | --frames 150]
                                     [--dpr 1] [--transparent] [--audio <file>] [--crf 18]
                                     [--probe-out <probe.json>] [--probe-selectors '{"key":"#sel"}']
                                     [--chrome <path>]
  node scripts/code2video.mjs verify <video> --spec <verify.json> [--probe <probe.json>] [--out-dir <dir>] [--json]
`);
}

async function main() {
  const [sub, ...rest] = process.argv.slice(2);
  if (!sub || sub === '--help' || sub === '-h') {
    printUsage();
    process.exit(0);
  }
  const { positionals, flags } = parseFlags(rest);

  if (sub === 'init') {
    const dir = positionals[0];
    if (!dir) throw new Error('init requires <dir>');
    const res = initCode2VideoProject(dir);
    console.log(`[OK] Initialized Code2Video starter at ${res.dir}`);
    for (const f of res.files) console.log(`  - ${f}`);
    return;
  }

  if (sub === 'render') {
    const entry = positionals[0];
    if (!entry || !flags.out) {
      throw new Error('render requires <entry.html> and --out <file>');
    }
    const probeSelectors = flags['probe-selectors']
      ? JSON.parse(String(flags['probe-selectors']))
      : null;

    const res = await renderCode2Video({
      entryHtml: entry,
      outPath: flags.out,
      width: flags.width ? Number(flags.width) : 1280,
      height: flags.height ? Number(flags.height) : 720,
      fps: flags.fps ? Number(flags.fps) : 30,
      duration: flags.duration !== undefined ? Number(flags.duration) : null,
      frames: flags.frames !== undefined ? Number(flags.frames) : null,
      dpr: flags.dpr ? Number(flags.dpr) : 1,
      transparent: Boolean(flags.transparent),
      audioPath: flags.audio || null,
      crf: flags.crf ? Number(flags.crf) : 18,
      probeOut: flags['probe-out'] || null,
      probeSelectors,
      chromePath: flags.chrome || null,
      onProgress: ({ frame, totalFrames }) => {
        process.stdout.write(`\rRendering frame ${frame}/${totalFrames}...`);
        if (frame === totalFrames) process.stdout.write('\n');
      },
    });
    console.log(
      `[OK] Rendered ${res.outPath} (${(res.bytes / 1024).toFixed(1)} KB, ${res.width}x${res.height}@${res.fps}fps, ${res.totalFrames} frames)`,
    );
    return;
  }

  if (sub === 'verify') {
    const video = positionals[0];
    if (!video || !flags.spec) {
      throw new Error('verify requires <video> and --spec <verify.json>');
    }
    const rep = verifyCode2Video({
      videoPath: video,
      specPath: flags.spec,
      probePath: flags.probe || null,
      outDir: flags['out-dir'] || null,
    });
    if (flags.json) {
      console.log(JSON.stringify(rep, null, 2));
    } else {
      console.log(`=== Code2Video Verify: ${path.basename(rep.video)} ===`);
      for (const c of rep.checks) console.log(`  [PASS] ${c}`);
      for (const f of rep.failures) console.log(`  [FAIL] ${f}`);
      console.log(`Result: ${rep.passed ? 'PASS' : 'FAIL'} (${rep.failures.length} fail)`);
    }
    process.exit(rep.passed ? 0 : 1);
  }

  throw new Error(`Unknown subcommand "${sub}". Use --help for usage.`);
}

const isEntry =
  process.argv[1] &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isEntry) {
  main().catch((err) => {
    console.error(`[ERROR] ${err?.message || String(err)}`);
    process.exit(1);
  });
}
