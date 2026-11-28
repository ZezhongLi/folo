// Node 文件系统上的 JSON 读写（本机服务和命令行用）。
import fs from 'node:fs';
import path from 'node:path';
import { fileIo } from './util.js';

export const { readJson, writeJson, appendLine, readLines } = fileIo(fs, path);
