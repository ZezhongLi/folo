// 语音输入：检测本机有没有装本地 Whisper；有的话把浏览器录的音转成文字。
// 不下载任何东西：只有"命令行工具 + 已经在本机的模型"都找到时才算可用。
// 支持：whisper.cpp（whisper-cli）、mlx-whisper（mlx_whisper）、openai-whisper（whisper）。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

const HOME = os.homedir();
const RANK = ['large-v3-turbo', 'turbo', 'large-v3', 'large-v2', 'large', 'medium', 'small', 'base', 'tiny'];
const rank = name => { const i = RANK.findIndex(r => name.toLowerCase().includes(r)); return i < 0 ? RANK.length : i; };
const best = list => list.sort((a, b) => rank(path.basename(a)) - rank(path.basename(b)))[0] || null;
const ls = dir => { try { return fs.readdirSync(dir).map(f => path.join(dir, f)); } catch { return []; } };

export function findBin(names, env) {
  const dirs = [...(env.PATH || '').split(path.delimiter), '/opt/homebrew/bin', '/usr/local/bin', path.join(HOME, '.local', 'bin'), path.join(HOME, 'bin')].filter(Boolean);
  for (const n of names) for (const d of dirs) {
    const p = path.join(d, n);
    try { fs.accessSync(p, fs.constants.X_OK); if (fs.statSync(p).isFile()) return p; } catch { /* 继续找 */ }
  }
  return null;
}
function userModel(env) {
  if (env.FOLO_WHISPER_MODEL) return env.FOLO_WHISPER_MODEL;
  try { return JSON.parse(fs.readFileSync(env.FOLO_CONFIG || path.join(HOME, '.folo', 'config.json'), 'utf8')).whisperModel || null; } catch { return null; }
}
/** whisper.cpp 的 ggml 模型：用户指定的 > ~/.folo/models > 常见位置（包括本机其他听写软件已经下载好的）。 */
function findGgmlModel(env) {
  const given = userModel(env);
  if (given && given.endsWith('.bin') && fs.existsSync(given)) return given;
  const dirs = [
    path.join(HOME, '.folo', 'models'), path.join(HOME, '.cache', 'whisper.cpp'), path.join(HOME, '.cache', 'whisper-cpp'), path.join(HOME, 'models'),
    '/opt/homebrew/share/whisper-cpp/models', '/usr/local/share/whisper-cpp/models',
    path.join(HOME, 'Library', 'Application Support', 'ru.starmel.OpenSuperWhisper', 'whisper-models'),
    path.join(HOME, 'Library', 'Application Support', 'MacWhisper', 'models'),
  ];
  return best(dirs.flatMap(ls).filter(f => /ggml-.*\.bin$/.test(path.basename(f)) && !/for-tests/.test(f)));
}

let cache = null;
/** @returns {{available: boolean, engine?: string, bin?: string, model?: string}} */
export function detectVoice(env = process.env, { fresh = false } = {}) {
  if (!fresh && cache && Date.now() - cache.at < 60_000) return cache.v;
  let v = { available: false };
  if (/^(off|0|false)$/i.test(env.FOLO_VOICE || '')) { cache = { at: Date.now(), v }; return v; }   // FOLO_VOICE=off 关闭语音输入
  const given = userModel(env);
  const cpp = findBin(['whisper-cli', 'whisper-cpp'], env);
  const ggml = cpp && findGgmlModel(env);
  if (cpp && ggml) v = { available: true, engine: 'whisper.cpp', bin: cpp, model: ggml };
  if (!v.available) {
    const mlx = findBin(['mlx_whisper'], env);
    const repo = mlx && (given && given.includes('/') && !given.endsWith('.bin') ? given
      : (m => m && path.basename(m).replace(/^models--/, '').replace(/--/g, '/'))(best(ls(path.join(HOME, '.cache', 'huggingface', 'hub')).filter(d => /models--mlx-community--whisper/.test(d)))));
    if (mlx && repo) v = { available: true, engine: 'mlx-whisper', bin: mlx, model: repo };
  }
  if (!v.available) {
    const ow = findBin(['whisper'], env);
    const pt = ow && best(ls(path.join(HOME, '.cache', 'whisper')).filter(f => f.endsWith('.pt')));
    if (ow && pt) v = { available: true, engine: 'openai-whisper', bin: ow, model: path.basename(pt, '.pt') };
  }
  cache = { at: Date.now(), v };
  return v;
}

// 中文加一个很短的提示，让输出用简体并带标点。实测更长的提示会让模型漏掉口述的代码片段（比如"a 负二冒号"）。
const PROMPTS = { zh: '简体中文。' };
const WHISPER_LANGS = new Set(['zh', 'en', 'ja', 'ko', 'es', 'fr', 'de', 'it', 'pt', 'ru']);

function run(bin, args, { timeoutMs = 180_000 } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(bin, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '', err = '';
    child.stdout.on('data', d => { out += d; });
    child.stderr.on('data', d => { err = (err + d).slice(-2000); });
    const timer = setTimeout(() => { child.kill('SIGKILL'); reject(new Error('转写超时')); }, timeoutMs);
    child.on('error', e => { clearTimeout(timer); reject(e); });
    child.on('exit', code => { clearTimeout(timer); code === 0 ? resolve(out) : reject(new Error(`Whisper 退出码 ${code}：${err.trim().split('\n').pop() || ''}`)); });
  });
}
export function cleanTranscript(text) {
  return String(text).replace(/\[[^\]\n]{0,40}\]|\([^)\n]{0,20}(音乐|music|silence|静音|掌声)[^)\n]{0,20}\)/gi, ' ')
    .replace(/^\s*\[?\d\d:\d\d[:.\d]*\s*-->\s*\d\d:\d\d[:.\d]*\]?\s*/gm, '').replace(/\s*\n\s*/g, ' ').replace(/[ \t]{2,}/g, ' ').trim();
}

/** 把一段 16kHz 单声道 WAV 转成文字。 */
export async function transcribe(wav, { language = 'auto', env = process.env } = {}) {
  const v = detectVoice(env);
  if (!v.available) throw new Error('本机没有可用的本地 Whisper');
  if (!Buffer.isBuffer(wav) || wav.length < 44 || wav.toString('ascii', 0, 4) !== 'RIFF' || wav.toString('ascii', 8, 12) !== 'WAVE') throw new Error('音频格式不对（需要 WAV）');
  const lang = WHISPER_LANGS.has(language) ? language : 'auto';
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'folo-voice-'));
  const file = path.join(dir, 'audio.wav');
  try {
    fs.writeFileSync(file, wav);
    let text;
    if (v.engine === 'whisper.cpp') {
      const args = ['-m', v.model, '-f', file, '-l', lang, '-nt', '-np'];
      if (PROMPTS[lang]) args.push('--prompt', PROMPTS[lang]);
      text = await run(v.bin, args);
    } else {
      const mlx = v.engine === 'mlx-whisper';
      const args = [file, '--model', v.model, '--task', 'transcribe', mlx ? '--output-format' : '--output_format', 'txt', mlx ? '--output-dir' : '--output_dir', dir, '--verbose', 'False'];
      if (lang !== 'auto') args.push('--language', lang);
      if (PROMPTS[lang]) args.push(mlx ? '--initial-prompt' : '--initial_prompt', PROMPTS[lang]);
      if (!mlx) args.push('--fp16', 'False');
      await run(v.bin, args);
      text = fs.readFileSync(path.join(dir, 'audio.txt'), 'utf8');
    }
    return cleanTranscript(text);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}
