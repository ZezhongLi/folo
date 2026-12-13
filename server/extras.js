// 两个可选功能（视频讲解、语音输入）的状态和安装步骤。技能在第一次使用时据此问用户要不要装，
// 用户确认后按这里给出的命令逐条执行。这里只检测和列出步骤，不安装任何东西。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { detectVoice, findBin } from './voice.js';
import { detectVideo, detectNarration } from './video.js';

export const VOICE_MODEL = {
  file: 'ggml-large-v3-turbo-q5_0.bin',
  url: 'https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-large-v3-turbo-q5_0.bin',
  size: 'about 550 MB',
};
export const EDGE_VOICES = { zh: 'zh-CN-YunyangNeural', en: 'en-US-AndrewNeural' };
const off = v => /^(off|0|false)$/i.test(v || '');
const sh = s => /^[\w@%+=:,./~-]+$/.test(s) ? s : `'${s.replaceAll("'", `'\\''`)}'`;

/**
 * @param {object} o
 * @param {NodeJS.ProcessEnv} [o.env]
 * @param {string} [o.platform]
 * @param {string} [o.home]     用户主目录
 * @param {string} o.folo       调用 folo 命令行的写法，例如 node "/x/bin/folo.js"
 * @param {object} [o.config]   ~/.folo/config.json 的内容
 */
export function extrasStatus({ env = process.env, platform = process.platform, home = os.homedir(), folo, config = {} }) {
  const mac = platform === 'darwin';
  const has = n => findBin([n], env);
  const uv = has('uv'), pipx = has('pipx'), brew = mac && has('brew');
  // 装 Python 命令行工具用哪个：uv > pipx > 先用 Homebrew 装 uv
  const pyTool = () => uv || pipx ? [] : brew
    ? [{ run: 'brew install uv', what: 'uv, a small installer for Python command-line tools (via Homebrew)', size: 'about 40 MB' }]
    : [{ run: 'curl -LsSf https://astral.sh/uv/install.sh | sh', what: 'uv, a small installer for Python command-line tools (official install script from astral.sh)', size: 'about 40 MB' }];
  const pyInstall = pkg => uv || !pipx ? `uv tool install ${pkg}` : `pipx install ${pkg}`;

  // ---- 视频讲解：Manim，旁白可选 ----
  const vid = detectVideo(env, { fresh: true });
  const nar = detectNarration(env);
  const video = { installed: !!vid.available, switchedOff: off(env.FOLO_VIDEO), latex: !!vid.tex, narration: nar.engine };
  if (!video.installed && !video.switchedOff) {
    video.what = 'Each lesson gets a "Make the video" card: the tutor writes a 1–2 minute animation with chapters and subtitles, rendered on this computer with Manim (the open-source engine behind 3Blue1Brown\'s videos). The animation code runs in a sandbox with no network access (macOS).';
    video.steps = [...pyTool(), { run: pyInstall('manim'), what: 'Manim Community, the animation engine', size: 'about 200 MB', time: '1–3 minutes' }];
    if (!mac) video.note = 'Outside macOS Manim may also need the Cairo and Pango system libraries (see https://docs.manim.community/en/stable/installation.html), and there is no sandbox, so only a terminal session can render videos.';
  }
  if (!video.switchedOff && nar.engine === 'off') {
    const setVoice = spec => ({ run: `${folo} extras narration ${sh(spec)}`, what: 'Remember the narration voice in ~/.folo/config.json' });
    video.narrationOptions = [
      { id: 'none', label: 'Subtitles only, no voice', steps: [] },
      ...(mac ? [{ id: 'system', label: 'The macOS voice: fully on this computer; sounds robotic unless a better voice is downloaded in System Settings → Accessibility → Spoken Content', steps: [setVoice('system')] }] : []),
      {
        id: 'edge', label: 'Microsoft neural voice: sounds like a real explainer video; the narration text (only that) is sent to Microsoft through the unofficial Edge read-aloud service',
        voices: EDGE_VOICES,
        steps: [
          ...(has('edge-tts') ? [] : [...pyTool(), { run: pyInstall('edge-tts'), what: 'edge-tts, the client for that voice service', size: 'under 10 MB' }]),
          setVoice(`edge:${EDGE_VOICES.zh}`),
        ],
        note: `Use the voice that matches the language of the explanations: ${EDGE_VOICES.zh} for Chinese, ${EDGE_VOICES.en} for English.`,
      },
    ];
  }

  // ---- 语音输入：whisper.cpp + 模型 ----
  const voi = detectVoice(env, { fresh: true });
  const voice = { installed: !!voi.available, switchedOff: off(env.FOLO_VOICE) };
  if (!voice.installed && !voice.switchedOff) {
    voice.what = 'A microphone button in the input boxes of the study page: speak instead of typing. Audio is transcribed on this computer with Whisper and never uploaded.';
    if (mac && brew) {
      const models = path.join(home, '.folo', 'models');
      voice.steps = [
        ...(findBin(['whisper-cli', 'whisper-cpp'], env) ? [] : [{ run: 'brew install whisper-cpp', what: 'whisper.cpp, the speech-to-text program (via Homebrew)', size: 'about 10 MB' }]),
        { run: `mkdir -p ${sh(models)} && curl -fL -o ${sh(path.join(models, VOICE_MODEL.file))} ${VOICE_MODEL.url}`, what: 'The Whisper large-v3-turbo model from Hugging Face (good with Chinese, English and both mixed)', size: VOICE_MODEL.size, time: 'a few minutes, depending on the connection' },
        { run: `${folo} stop`, what: 'Restart the study service so the page shows the microphone button' },
      ];
      voice.note = 'The first time the microphone button is pressed, the browser asks for permission to use the microphone.';
    } else {
      voice.manual = mac
        ? 'Homebrew is needed first and its installer asks for the computer password, so the user has to install it in their own terminal: see https://brew.sh. After that, run the extras command again.'
        : 'Automatic setup is only available on macOS. See "Voice input" in the README: https://github.com/ZezhongLi/folo#voice-input';
    }
  }

  const missing = (video.steps ? ['video'] : []).concat(voice.steps || voice.manual ? ['voice'] : []);
  return { asked: !!config.extrasAsked, missing, ask: !config.extrasAsked && missing.length > 0, video, voice };
}

/** "off"、"system"、"system:<声音>"、"edge:<声音>"；不认识的返回 null。 */
export function parseNarration(spec) {
  const m = /^\s*(off|none|system|edge)\s*(?::\s*([\w .()\-]{1,80}))?\s*$/i.exec(String(spec || ''));
  if (!m) return null;
  const engine = m[1].toLowerCase(), voice = (m[2] || '').trim();
  if (engine === 'off' || engine === 'none') return 'off';
  if (engine === 'edge' && !/^[\w-]+$/.test(voice)) return null;
  return voice ? `${engine}:${voice}` : engine;
}
