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
// Mode 1: Audio Generation (edge-tts Neural Voice + Multi-Layered Foley/UI SFX)
// ---------------------------------------------------------------------------
function generateAudio() {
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

  lines.forEach((line, idx) => {
    const mp3Path = path.join(BUILD_DIR, `line_${idx}.mp3`);
    execFileSync(
      'edge-tts',
      [
        '--voice', 'en-US-AndrewNeural',
        '--rate=-3%',
        '--pitch=-1Hz',
        '--text', line.text,
        '--write-media', mp3Path
      ],
      { stdio: 'inherit' }
    );
    voiceInputs.push('-i', mp3Path);
    const delayMs = Math.round(line.start * 1000);
    filterParts.push(`[${idx}:a]adelay=${delayMs}|${delayMs},volume=1.35[v${idx}]`);
  });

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

  console.log(
