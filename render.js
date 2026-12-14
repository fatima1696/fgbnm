const fs = require('fs');
const path = require('path');
const http = require('http');
const { spawn, execFileSync } = require('child_process');

const FPS = 60;
const DURATION = 30.0;
const TOTAL_FRAMES = Math.round(FPS * DURATION); // 1,800 frames
const BUILD_DIR = path.join(__dirname, 'build');

fs.mkdirSync(BUILD_DIR, { recursive: true });

// ---------------------------------------------------------------------------
// CLI Argument Parser
// ---------------------------------------------------------------------------
const args = process.argv.slice(2);
function getArg(name, defaultVal = null) {
  const prefix = `--${name}=`;
  const found = args.find((a) => a.startsWith(prefix));
  if (found) return found.slice(prefix.length);
  if (args.includes(`--${name}`)) return true;
  return defaultVal;
}

const isAudioOnly = Boolean(getArg('audio-only', false));
const isAssemble = Boolean(getArg('assemble', false));
const shardIndex = parseInt(getArg('shard', '0'), 10);
const totalShards = parseInt(getArg('shards', '19'), 10);
const jpegQuality = parseInt(process.env.JPEG_QUALITY || '92', 10);

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// ---------------------------------------------------------------------------
// Lightweight Local Static File Server for Puppeteer
// ---------------------------------------------------------------------------
function startStaticServer(rootDir) {
  const mimeTypes = {
    '.html': 'text/html',
    '.js': 'application/javascript',
    '.css': 'text/css',
    '.json': 'application/json',
    '.png': 'image/png',
    '.jpg': 'image/jpeg'
  };
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const cleanUrl = req.url.split('?')[0];
      const relPath = cleanUrl === '/' ? 'index.html' : cleanUrl.replace(/^\/+/, '');
      const filePath = path.join(rootDir, relPath);
      if (!filePath.startsWith(rootDir) || !fs.existsSync(filePath)) {
        res.writeHead(404);
        res.end('Not Found');
        return;
      }
      const ext = path.extname(filePath);
      res.writeHead(200, { 'Content-Type': mimeTypes[ext] || 'application/octet-stream' });
      fs.createReadStream(filePath).pipe(res);
    });
    server.listen(0, '127.0.0.1', () => {
      resolve({ server, port: server.address().port });
    });
  });
}

// ---------------------------------------------------------------------------
// TTS Helper with Retries, Backoff & Voice/Offline Fallback
// ---------------------------------------------------------------------------
async function synthesizeLineWithRetry(text, outPath) {
  const voices = [
    { voice: 'en-US-AndrewNeural', rate: '-3%', pitch: '-1Hz' },
    { voice: 'en-US-AndrewNeural', rate: '+0%', pitch: '+0Hz' },
    { voice: 'en-US-GuyNeural', rate: '-2%', pitch: '+0Hz' },
    { voice: 'en-US-AriaNeural', rate: '-2%', pitch: '+0Hz' }
  ];

  for (let attempt = 0; attempt < 6; attempt++) {
    const cfg = voices[Math.min(attempt, voices.length - 1)];
    try {
      execFileSync(
        'edge-tts',
        [
          '--voice', cfg.voice,
          '--rate=' + cfg.rate,
          '--pitch=' + cfg.pitch,
          '--text', text,
          '--write-media', outPath
        ],
        { stdio: 'inherit' }
      );
      if (fs.existsSync(outPath) && fs.statSync(outPath).size > 500) {
        return;
      }
    } catch (err) {
      const waitMs = 1500 * (attempt + 1);
      console.warn(`[Audio] edge-tts attempt ${attempt + 1} failed (${cfg.voice}). Retrying in ${waitMs}ms...`);
      await sleep(waitMs);
    }
  }

  // Last-resort offline fallback using espeak-ng if Microsoft blocks runner IP
  console.warn('[Audio] Falling back to offline espeak-ng synthesis for line...');
  const wavFallback = outPath.replace(/\.mp3$/, '.wav');
  execFileSync('espeak-ng', ['-v', 'en-us', '-s', '160', '-w', wavFallback, text], { stdio: 'inherit' });
  execFileSync('ffmpeg', ['-y', '-i', wavFallback, '-codec:a', 'libmp3lame', '-qscale:a', '2', outPath], { stdio: 'inherit' });
}

// ---------------------------------------------------------------------------
// Mode 1: Audio Generation (edge-tts Neural Voice + Multi-Layered Foley/UI SFX)
// ---------------------------------------------------------------------------
async function generateAudio() {
  console.log('[Audio] Synthesizing neural voiceover + multi-layered medical foley/UI SFX...');

  const lines = [
    { start: 0.0, text: 'Every pill you swallow actually needs a FULL GLASS of water to travel safely.' },
    { start: 3.0, text: 'When you wash it down with just a single tiny sip, the pill can GET STUCK halfway down.' },
    { start: 6.0, text: 'Instead of reaching your stomach, it parks directly against the moist lining of your FOOD PIPE.' },
    { start: 9.0, text: 'Gelatin capsules are actually THREE TIMES MORE LIKELY to adhere to that tissue than smooth tablets.' },
    { start: 13.0, text: 'Trapped in place, the outer shell slowly dissolves and releases concentrated medicine onto THAT ONE SPOT.' },
    { start: 17.0, text: 'Roughly two hours later, that localized chemical irritation triggers a sharp CHEST PAIN that makes every swallow hurt.' },
    { start: 21.0, text: 'To protect your esophagus, always drink a FULL GLASS OF WATER and stay upright for at least ten minutes afterward.' },
    { start: 26.0, text: 'Be honest with yourself—do you take your pills with a full glass, a quick sip, or completely DRY?' }
  ];

  const voiceInputs = [];
  const filterParts = [];

  for (let idx = 0; idx < lines.length; idx++) {
    const line = lines[idx];
    const mp3Path = path.join(BUILD_DIR, `line_${idx}.mp3`);
    await synthesizeLineWithRetry(line.text, mp3Path);
    await sleep(600); // Pace WebSocket connections to avoid Edge TTS rate limiting

    voiceInputs.push('-i', mp3Path);
    const delayMs = Math.round(line.start * 1000);
    filterParts.push(`[${idx}:a]adelay=${delayMs}|${delayMs},volume=1.35[v${idx}]`);
  }

  const voiceMixLabels = lines.map((_, idx) => `[v${idx}]`).join('');
  const voiceTrackPath = path.join(BUILD_DIR, 'narration_mix.wav');
  execFileSync(
    'ffmpeg',
    [
      '-y',
      ...voiceInputs,
      '-filter_complex',
      `${filterParts.join(';')};${voiceMixLabels}amix=inputs=${lines.length}:normalize=0,loudnorm=I=-14:TP=-1.5:LRA=11[vout]`,
      '-map', '[vout]',
      '-ar', '48000',
      '-ac', '2',
      '-t', String(DURATION),
      voiceTrackPath
    ],
    { stdio: 'inherit' }
  );

  // Layer 1: Subtle Room Tone + Internal Rhythmic Heartbeat Pulse (04s-21s)
  const ambiencePath = path.join(BUILD_DIR, 'sfx_ambience.wav');
  execFileSync(
    'ffmpeg',
    [
      '-y',
      '-f', 'lavfi', '-i', `anoisesrc=d=${DURATION}:c=pink:r=48000:a=0.008`,
      '-f', 'lavfi', '-i', `sine=f=56:d=${DURATION}:r=48000`,
      '-filter_complex',
      `[0:a]lowpass=f=320[room];` +
      `[1:a]tremolo=f=1.25:d=0.92,volume='if(between(t,4,21),0.09,0.0)':eval=frame[hb];` +
      `[room][hb]amix=inputs=2:normalize=0[amb]`,
      '-map', '[amb]',
      '-ac', '2',
      ambiencePath
    ],
    { stdio: 'inherit' }
  );

  // Layer 2: Water Pour/Gulp Foley (0.3s & 21.3s) + Dry Sip Adhesion (5.2s)
  const foleyPath = path.join(BUILD_DIR, 'sfx_foley.wav');
  execFileSync(
    'ffmpeg',
    [
      '-y',
      '-f', 'lavfi', '-i', 'anoisesrc=d=1.4:c=white:r=48000:a=0.06',
      '-f', 'lavfi', '-i', 'anoisesrc=d=1.6:c=white:r=48000:a=0.07',
      '-f', 'lavfi', '-i', 'sine=f=240:d=0.22:r=48000',
      '-filter_complex',
      `[0:a]bandpass=f=850:w=400,afade=t=in:d=0.15,afade=t=out:st=0.9:d=0.5,adelay=300|300[w1];` +
      `[1:a]bandpass=f=820:w=420,afade=t=in:d=0.15,afade=t=out:st=1.0:d=0.6,adelay=21200|21200[w2];` +
      `[2:a]afade=t=out:st=0.05:d=0.17,volume=0.12,adelay=5300|5300[stick];` +
      `[w1][w2][stick]amix=inputs=3:normalize=0,apad=whole_dur=${DURATION}[fout]`,
      '-map', '[fout]',
      '-ar', '48000',
      '-ac', '2',
      '-t', String(DURATION),
      foleyPath
    ],
    { stdio: 'inherit' }
  );

  // Layer 3: Granular Dissolution Fizz (13s-17s) + Pain Pulse Throb (17s-21s)
  const mechSfxPath = path.join(BUILD_DIR, 'sfx_mech.wav');
  execFileSync(
    'ffmpeg',
    [
      '-y',
      '-f', 'lavfi', '-i', 'anoisesrc=d=3.8:c=white:r=48000:a=0.03',
      '-f', 'lavfi', '-i', 'sine=f=92:d=3.8:r=48000',
      '-filter_complex',
      `[0:a]highpass=f=2400,afade=t=in:d=0.4,afade=t=out:st=3.2:d=0.6,adelay=13100|13100[fizz];` +
      `[1:a]tremolo=f=1.4:d=0.85,volume=0.11,afade=t=in:d=0.3,afade=t=out:st=3.2:d=0.6,adelay=17100|17100[pain];` +
      `[fizz][pain]amix=inputs=2:normalize=0,apad=whole_dur=${DURATION}[mout]`,
      '-map', '[mout]',
      '-ar', '48000',
      '-ac', '2',
      '-t', String(DURATION),
      mechSfxPath
    ],
    { stdio: 'inherit' }
  );

  // Layer 4: Medical HUD / UI Chimes (6.0s, 9.0s, 17.0s, 22.0s)
  const uiSfxPath = path.join(BUILD_DIR, 'sfx_ui.wav');
  execFileSync(
    'ffmpeg',
    [
      '-y',
      '-f', 'lavfi', '-i', 'sine=f=1180:d=0.18:r=48000',
      '-f', 'lavfi', '-i', 'sine=f=880:d=0.22:r=48000',
      '-f', 'lavfi', '-i', 'sine=f=1320:d=0.20:r=48000',
      '-f', 'lavfi', '-i', 'sine=f=1046:d=0.35:r=48000',
      '-filter_complex',
      `[0:a]afade=t=out:st=0.02:d=0.16,volume=0.09,adelay=6050|6050[u1];` +
      `[1:a]afade=t=out:st=0.02:d=0.20,volume=0.09,adelay=9050|9050[u2];` +
      `[2:a]afade=t=out:st=0.02:d=0.18,volume=0.08,adelay=17050|17050[u3];` +
      `[3:a]afade=t=out:st=0.05:d=0.30,volume=0.12,adelay=22000|22000[u4];` +
      `[u1][u2][u3][u4]amix=inputs=4:normalize=0,apad=whole_dur=${DURATION}[uout]`,
      '-map', '[uout]',
      '-ar', '48000',
      '-ac', '2',
      '-t', String(DURATION),
      uiSfxPath
    ],
    { stdio: 'inherit' }
  );

  // Master Mix: Narration + Ambience + Foley + Mechanism SFX + UI Chimes
  const masterAudioPath = path.join(BUILD_DIR, 'master_audio.wav');
  execFileSync(
    'ffmpeg',
    [
      '-y',
      '-i', voiceTrackPath,
      '-i', ambiencePath,
      '-i', foleyPath,
      '-i', mechSfxPath,
      '-i', uiSfxPath,
      '-filter_complex',
      `[0:a][1:a][2:a][3:a][4:a]amix=inputs=5:normalize=0,alimiter=limit=0.95[master]`,
      '-map', '[master]',
      '-ar', '48000',
      '-ac', '2',
      '-t', String(DURATION),
      masterAudioPath
    ],
    { stdio: 'inherit' }
  );

  console.log(`[Audio] Master audio ready: ${masterAudioPath}`);
}

// ---------------------------------------------------------------------------
// Mode 2: Parallel Shard Video Rendering (Canvas toDataURL -> FFmpeg Pipe)
// ---------------------------------------------------------------------------
async function renderShard(shard, shards) {
  const puppeteer = require('puppeteer');
  const startFrame = Math.floor((shard * TOTAL_FRAMES) / shards);
  const endFrame = Math.floor(((shard + 1) * TOTAL_FRAMES) / shards);
  const frameCount = endFrame - startFrame;
  const paddedShard = String(shard).padStart(2, '0');
  const segmentPath = path.join(BUILD_DIR, `segment_${paddedShard}.mp4`);

  console.log(`[Shard ${paddedShard}/${shards}] Rendering frames ${startFrame}..${endFrame - 1} (${frameCount} frames)`);

  const { server, port } = await startStaticServer(__dirname);
  const browser = await puppeteer.launch({
    headless: 'new',
    args: [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--use-gl=angle',
      '--use-angle=swiftshader',
      '--enable-webgl',
      '--ignore-gpu-blocklist',
      '--disable-dev-shm-usage'
    ]
  });

  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 1080, height: 1920, deviceScaleFactor: 1 });
    await page.goto(`http://127.0.0.1:${port}/index.html`, { waitUntil: 'networkidle0' });
    await page.waitForFunction('window.__SCENE_READY__ === true', { timeout: 60000 });

    const ffmpeg = spawn(
      'ffmpeg',
      [
        '-y',
        '-f', 'image2pipe',
        '-vcodec', 'mjpeg',
        '-framerate', String(FPS),
        '-i', '-',
        '-c:v', 'libx264',
        '-preset', 'medium',
        '-crf', '18',
        '-pix_fmt', 'yuv420p',
        '-movflags', '+faststart',
        segmentPath
      ],
      { stdio: ['pipe', 'inherit', 'inherit'] }
    );

    const qualityFloat = jpegQuality / 100;

    for (let f = startFrame; f < endFrame; f++) {
      const t = f / FPS;
      const base64Data = await page.evaluate((timeSec, q) => {
        window.renderFrame(timeSec);
        const canvas = document.getElementById('compositeCanvas');
        const dataUrl = canvas.toDataURL('image/jpeg', q);
        return dataUrl.slice(dataUrl.indexOf(',') + 1);
      }, t, qualityFloat);

      const buf = Buffer.from(base64Data, 'base64');
      if (!ffmpeg.stdin.write(buf)) {
        await new Promise((resolve) => ffmpeg.stdin.once('drain', resolve));
      }
    }

    ffmpeg.stdin.end();
    await new Promise((resolve, reject) => {
      ffmpeg.on('close', (code) => {
        if (code === 0) resolve();
        else reject(new Error(`FFmpeg exited with code ${code}`));
      });
    });

    console.log(`[Shard ${paddedShard}] Completed: ${segmentPath}`);
  } finally {
    await browser.close();
    server.close();
  }
}

// ---------------------------------------------------------------------------
// Mode 3: Stream-Copy Concatenation + Audio Mux
// ---------------------------------------------------------------------------
function assembleFinalVideo() {
  console.log('[Assemble] Concatenating segments and muxing master audio...');
  const files = fs
    .readdirSync(BUILD_DIR)
    .filter((f) => /^segment_\d+\.mp4$/.test(f))
    .sort();

  if (files.length === 0) {
    throw new Error('No segment_*.mp4 files found in build/');
  }

  const concatListPath = path.join(BUILD_DIR, 'concat_list.txt');
  const concatContent = files.map((f) => `file '${path.join(BUILD_DIR, f)}'`).join('\n');
  fs.writeFileSync(concatListPath, concatContent, 'utf8');

  const stitchedVideoPath = path.join(BUILD_DIR, 'stitched_video.mp4');
  execFileSync(
    'ffmpeg',
    [
      '-y',
      '-f', 'concat',
      '-safe', '0',
      '-i', concatListPath,
      '-c', 'copy',
      stitchedVideoPath
    ],
    { stdio: 'inherit' }
  );

  const masterAudioPath = path.join(BUILD_DIR, 'master_audio.wav');
  const outputPath = path.join(__dirname, 'output.mp4');

  execFileSync(
    'ffmpeg',
    [
      '-y',
      '-i', stitchedVideoPath,
      '-i', masterAudioPath,
      '-c:v', 'copy',
      '-c:a', 'aac',
      '-b:a', '192k',
      '-shortest',
      '-movflags', '+faststart',
      outputPath
    ],
    { stdio: 'inherit' }
  );

  console.log(`[Assemble] Final video created: ${outputPath}`);
}

// ---------------------------------------------------------------------------
// Entrypoint
// ---------------------------------------------------------------------------
(async () => {
  try {
    if (isAudioOnly) {
      await generateAudio();
    } else if (isAssemble) {
      assembleFinalVideo();
    } else {
      await renderShard(shardIndex, totalShards);
    }
  } catch (err) {
    console.error(err);
    process.exit(1);
  }
})();
