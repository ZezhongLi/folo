// 本机（Node）用的 App：把 Node 的文件系统、后台 Claude、语音检测、资料读取和视频渲染接到 app.js 上。
import fs from 'node:fs';
import { App as BaseApp, BROWSER_ACTIONS } from './app.js';
import { Background } from './background.js';
import { detectVoice } from './voice.js';
import { Sources } from './sources.js';
import { video } from './video.js';

export class App extends BaseApp {
  constructor(root, opts = {}) { super(root, { fs, Background, detectVoice, Sources, video, ...opts }); }
}
export { BROWSER_ACTIONS };
