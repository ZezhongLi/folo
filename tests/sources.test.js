// 资料：遍历、切块、地图、检索、引文核对、登记表。PDF 提取器在大部分测试里换成假的；本机能读 PDF 时另测一个真的。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import * as S from '../server/sources.js';
import { Store } from '../server/store.js';

const tmp = () => fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'folo-src-')));
const write = (root, rel, text) => { const f = path.join(root, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); return f; };
const fakePdf = pages => async () => ({ pageCount: pages.length, pages, labels: pages.map((_, i) => String(i + 21)), outline: [{ title: 'Chapter 1', page: 1, depth: 1 }] });

test('chunkFile: markdown splits by heading with line numbers; code by size', () => {
  const md = '# Title\nintro\n\n## Part A\nalpha\n```\n# not a heading\n```\n## Part B\nbeta';
  const cs = S.chunkFile('n.md', 'text', md);
  assert.deepEqual(cs.map(c => [c.lines, c.heading]), [[[1, 3], 'Title'], [[4, 8], 'Title › Part A'], [[9, 10], 'Title › Part B']]);
  const code = Array.from({ length: 450 }, (_, i) => (i % 50 === 0 ? `function f${i}() {` : '  x++;')).join('\n');
  const cc = S.chunkFile('a.js', 'code', code);
  assert.ok(cc.length >= 3);
  assert.equal(cc[0].lines[0], 1);
  assert.equal(cc.at(-1).lines[1], 450);
  for (let i = 1; i < cc.length; i++) assert.equal(cc[i].lines[0], cc[i - 1].lines[1] + 1);
  assert.deepEqual(S.codeSymbols('export async function load() {}\nclass Store {}\n  def inner():\ndef top():\nconst h = (x) => x'), ['load', 'Store', 'top', 'h']);
});

test('walkFolder: skips dot files, vendored dirs, secrets, binaries, symlinks out of the folder', async () => {
  const root = tmp(), outside = tmp();
  write(root, 'README.md', '# Hi');
  write(root, 'src/app.js', 'export function app() {}');
  write(root, 'node_modules/x/index.js', 'x');
  write(root, '.hidden/a.md', 'a');
  write(root, '.env', 'KEY=1');
  write(root, 'keys/server.PEM', 'x');
  write(root, 'img/logo.png', 'x');
  write(root, 'package-lock.json', '{}');
  write(outside, 'secret.txt', 'top secret');
  fs.symlinkSync(path.join(outside, 'secret.txt'), path.join(root, 'notes.md'));
  const w = await S.walkFolder(root, { useGit: false });
  assert.deepEqual(w.files.sort(), ['README.md', 'src/app.js']);
  assert.ok(w.skipped.secret >= 2 && w.skipped.link === 1 && w.skipped.binary === 1 && w.skipped.generated === 1);
});

test('git folder: follows .gitignore, never runs commands from the repo config', async t => {
  try { execFileSync('git', ['--version']); } catch { return t.skip('git not installed'); }
  const root = tmp(), marker = path.join(tmp(), 'pwned');
  const git = (...a) => execFileSync('git', ['-C', root, ...a], { stdio: 'ignore' });
  git('init', '-q');
  write(root, '.gitignore', 'secret/\n*.log\n');
  write(root, 'a.py', 'def main():\n    pass\n');
  write(root, 'secret/x.md', 'no');
  write(root, 'debug.log', 'no');
  write(root, 'cfg/.env.local', 'TOKEN=1');
  git('add', '-A'); git('-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-qm', 'init');
  // 仓库配置里的命令：fsmonitor 和过滤器。读资料时都不能被执行。
  git('config', 'core.fsmonitor', `touch ${marker}`);
  git('config', 'filter.evil.clean', `touch ${marker}`);
  write(root, '.gitattributes', '*.py filter=evil\n');
  write(root, 'a.py', 'def main():\n    return 1\n');
  const data = await S.buildIndex(root, { pdf: fakePdf([]) });
  assert.deepEqual(data.files.map(f => f.path).sort(), ['.gitattributes', '.gitignore', 'a.py']);   // 忽略的、像密钥的都不在
  assert.match(data.git.commit, /^[0-9a-f]{7,}$/);
  assert.equal(fs.existsSync(marker), false, 'a command from the repo config ran');
});

test('buildIndex: PDF pages, page labels, pages without text, fingerprint and diff', async () => {
  const root = tmp();
  const f = write(root, 'book.pdf', '%PDF-fake');
  const pdf = fakePdf(['Chapter 1. Lists are mutable sequences of objects.', '   ', 'Slicing returns a new list containing the selected items.']);
  const d = await S.buildIndex(f, { pdf });
  assert.equal(d.kind, 'file');
  assert.equal(d.files[0].pages, 3);
  assert.deepEqual(d.files[0].noTextPages, [2]);
  assert.equal(d.files[0].labels[0], '21');
  assert.equal(d.chunks.length, 2);
  assert.equal(S.pageLabel(d.files[0], 3), 'p.23 (PDF p.3)');
  assert.equal(S.hasText(d, { pages: [2, 2] }), false);
  assert.equal(S.hasText(d, { pages: [1, 2] }), true);
  const map = S.sourceMap(d);
  assert.match(map.text, /Chapter 1 \(p\.1\)/);
  const notes = tmp();
  write(notes, 'a.md', '# A\none');
  const d1 = await S.buildIndex(notes, { useGit: false });
  write(notes, 'b.md', '# B\ntwo');
  fs.utimesSync(path.join(notes, 'a.md'), new Date(), new Date(Date.now() + 5000));
  const d2 = await S.buildIndex(notes, { useGit: false });
  assert.notEqual(d1.fingerprint, d2.fingerprint);
  assert.deepEqual(S.diffFiles(d1, d2), { added: ['b.md'], changed: ['a.md'], removed: [] });
});

test('buildIndex: skips minified files and files with keys inside; refuses empty folders', async () => {
  const root = tmp();
  write(root, 'ok.md', '# fine');
  write(root, 'bundle.js', 'x'.repeat(20_000));
  write(root, 'deploy.md', 'use -----BEGIN OPENSSH PRIVATE KEY----- abc');
  write(root, 'cfg.txt', 'token ghp_' + 'a'.repeat(36));
  const d = await S.buildIndex(root, { useGit: false });
  assert.deepEqual(d.files.map(f => f.path), ['ok.md']);
  assert.equal(d.stats.skipped.secret, 2);
  assert.equal(d.stats.skipped.generated, 1);
  await assert.rejects(S.buildIndex(tmp(), { useGit: false }), /没有能读的文字/);
});

const doc = {
  kind: 'folder',
  files: [{ path: 'book.pdf', kind: 'pdf', pages: 3 }, { path: 'src/list.py', kind: 'code', lines: 6 }, { path: 'notes/中文.md', kind: 'text', lines: 3 }],
  chunks: [
    { file: 'book.pdf', page: 1, text: 'Python lists are mu-\ntable: you can change\nan element in place.' },
    { file: 'book.pdf', page: 2, text: 'The slice a[1:3] returns a “new list”; the original\nis not changed.' },
    { file: 'book.pdf', page: 3, text: 'continues on the next page and ends here.' },
    { file: 'src/list.py', lines: [1, 6], text: 'def head(xs):\n    """Return the first item."""\n    return xs[0]\n\n\ndef tail(xs):' },
    { file: 'notes/中文.md', lines: [1, 3], heading: '切片', text: '# 切片\n切片会 **复制** 出一个新的列表，\n原来的列表不变。' },
  ],
};

test('matchQuote: tolerant of spacing, case, hyphenation, quotes, markdown and line numbers', () => {
  const ok = (q, hint) => { const r = S.matchQuote(doc, q, hint); assert.ok(r.ok, `${q}: ${r.error}`); return r; };
  assert.deepEqual(ok('Python lists are mutable: you can change an element in place.'), { ok: true, file: 'book.pdf', page: 1 });
  ok('the slice A[1:3] returns a "new list"');
  assert.deepEqual(ok('def tail(xs):'), { ok: true, file: 'src/list.py', lines: [6, 6] });
  assert.deepEqual(ok('2\t    """Return the first item."""\n3\t    return xs[0]'), { ok: true, file: 'src/list.py', lines: [2, 3] });
  assert.deepEqual(ok('切片会复制出一个新的列表，原来的列表不变。'), { ok: true, file: 'notes/中文.md', lines: [2, 3] });
  ok('Python lists are mutable … an element in place');           // 省略号：几段按顺序
  ok('the original is not changed. continues on the next page');   // 跨页
  assert.equal(S.matchQuote(doc, 'an element in place … Python lists are mutable').ok, false);   // 顺序反了
  const miss = S.matchQuote(doc, 'Tuples are immutable and cannot be changed at all.');
  assert.equal(miss.ok, false);
  assert.match(miss.error, /not found/);
  assert.equal(S.matchQuote(doc, 'lists').ok, false);              // 太短
  assert.match(S.matchQuote(doc, 'x'.repeat(500)).error, /too long/);
});

test('readRange, sourceMap and search', () => {
  const r = S.readRange(doc, { file: 'src/list.py', lines: [2, 3] });
  assert.match(r.text, /^=== src\/list\.py lines 2-3 ===\n2\t {4}"""Return/);
  assert.match(S.readRange(doc, { file: 'book.pdf', pages: [2, 3] }).text, /p\.2 ===[\s\S]*p\.3 ===/);
  assert.throws(() => S.readRange(doc, {}), /pass `file`/);
  assert.throws(() => S.readRange(doc, { file: '../etc/passwd' }), /No file/);
  const big = { kind: 'file', files: [{ path: 'big.txt', kind: 'text', lines: 4000 }], chunks: [{ file: 'big.txt', lines: [1, 4000], text: Array.from({ length: 4000 }, (_, i) => `line ${i + 1} ${'x'.repeat(20)}`).join('\n') }] };
  const part = S.readRange(big, {});
  assert.ok(part.truncated && part.text.length <= S.LIMITS.readChars && part.next.lines[0] > 1);
  assert.match(S.sourceMap(doc).text, /src\/list\.py — 6 lines/);
  const hits = S.searchIndex(doc, '切片 复制');
  assert.equal(hits[0].file, 'notes/中文.md');
  assert.equal(S.searchIndex(doc, 'slice original')[0].page, 2);
  assert.deepEqual(S.excerpt(doc, { file: 'src/list.py', lines: [3, 3] }).mark, [3, 3]);
});

test('forbiddenPath: disk root, home, dot folders, system folders, the study folder', () => {
  const home = '/Users/kim', ws = '/Users/kim/my-learning';
  const no = p => assert.ok(S.forbiddenPath(p, { home, workspace: ws }), p);
  const yes = p => assert.equal(S.forbiddenPath(p, { home, workspace: ws }), null, p);
  for (const p of ['/', home, '/Users', '/Users/kim/.ssh', '/Users/kim/.aws/credentials', '/Users/kim/.SSH', '/Users/kim/Library/Mail', '/etc', '/System/x', ws, '/Users/kim/my-learning/topics/py/plan.json']) no(p);
  for (const p of ['/Users/kim/code/folo', '/Users/kim/Documents/book.pdf', '/Volumes/USB/notes']) yes(p);
  assert.equal(S.forbiddenPath('/Users/kim/my-learning/topics/py/sources/files/a.pdf', { home, workspace: ws, uploadsDir: '/Users/kim/my-learning/topics/py/sources/files' }), null);
});

function fakeApp() {
  const root = tmp();
  const store = new Store(root, fs);
  store.write('py', 'topic', { id: 'py', title: 'Py' });
  const app = { store, n: 0, indexed: [], changed() { this.n++; }, onSourcesIndexed(t, s) { this.indexed.push(s); } };
  return app;
}

test('Sources: add, index, proposals, verify, relink, remove', async () => {
  const app = fakeApp();
  const src = new S.Sources(app, { pdf: fakePdf(['Slicing returns a new list containing the selected items.']), useGit: false });
  const notes = tmp();
  write(notes, 'a.md', '# Lists\nA list keeps its items in order and can grow.');
  const it = src.add('py', { path: notes });
  assert.match(it.id, /^s[0-9a-f]{6}$/);
  assert.equal(it.status, 'indexing');
  await src.index('py', it.id);
  assert.equal(src.get('py', it.id).status, 'ready');
  assert.deepEqual(app.indexed, [it.id]);
  assert.throws(() => src.add('py', { path: notes }), /已经添加过/);
  assert.throws(() => src.add('py', { path: 'relative/x' }), /完整路径/);
  assert.throws(() => src.add('py', { path: app.store.root }), /学习文件夹/);

  // 核对：服务自己填 title 和 verified；必须出自知识点挂的资料
  const v = src.verify('py', { sourceId: it.id, quote: 'A list keeps its items in order', verified: false, title: 'fake' });
  assert.deepEqual(v.source, { sid: it.id, title: path.basename(notes), file: 'a.md', lines: [2, 2], quote: 'A list keeps its items in order', verified: true });
  assert.match(src.verify('py', { sourceId: it.id, quote: 'A list keeps its items in order' }, { sids: ['sother'] }).error, /one of this knowledge point/);
  assert.match(src.verify('py', { sourceId: 'nope', quote: 'whatever text here' }).error, /资料不存在/);

  // Claude 的提议：确认之前不读、不能用
  const book = write(tmp(), 'book.pdf', 'x');
  const p = src.add('py', { path: book, proposed: true, by: 'terminal' });
  assert.equal(p.status, 'proposed');
  assert.equal(src.usable('py', p.id), false);
  assert.throws(() => src.data('py', p.id), /还没有被学习者确认/);
  src.confirm('py', p.id);
  await src.index('py', p.id);
  assert.equal(src.usable('py', p.id), true);

  // 资料被搬走：读取失败，但保留上一次的结果；重新指定位置后恢复
  const moved = notes + '-moved';
  fs.renameSync(notes, moved);
  src.reindex('py', it.id);
  await src.index('py', it.id);
  assert.equal(src.get('py', it.id).status, 'error');
  assert.ok(src.usable('py', it.id));
  assert.ok(src.verify('py', { sourceId: it.id, quote: 'A list keeps its items in order' }).source);
  src.reindex('py', it.id, { to: moved });
  await src.index('py', it.id);
  assert.equal(src.get('py', it.id).status, 'ready');
  assert.equal(src.get('py', it.id).path, moved);

  src.remove('py', it.id);
  assert.equal(fs.existsSync(src.cacheFile('py', it.id)), false);
  assert.deepEqual(src.list('py').map(x => x.id), [p.id]);
});

test('Sources: a topic deleted while indexing is not recreated', async () => {
  const app = fakeApp();
  let release;
  const slow = () => new Promise(r => { release = () => r({ pageCount: 1, pages: ['Some text long enough to count as a page.'], outline: [] }); });
  const src = new S.Sources(app, { pdf: slow, useGit: false });
  const it = src.add('py', { path: write(tmp(), 'b.pdf', 'x') });
  await new Promise(r => setTimeout(r, 20));
  fs.rmSync(app.store.topicDir('py'), { recursive: true });
  src.forgetTopic('py');
  release();
  await src.index('py', it.id);
  assert.equal(fs.existsSync(app.store.topicDir('py')), false);
  assert.equal(fs.existsSync(src.cacheFile('py', it.id)), false);
});

/** 一个最小的、带文字层的 PDF。 */
function tinyPdf(lines) {
  const content = `BT /F1 14 Tf 72 720 Td ${lines.map((l, i) => `${i ? '0 -20 Td ' : ''}(${l}) Tj`).join(' ')} ET`;
  const objs = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>', '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>', `<< /Length ${content.length} >>\nstream\n${content}\nendstream`, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
  let out = '%PDF-1.4\n';
  const offs = objs.map((o, i) => { const at = out.length; out += `${i + 1} 0 obj\n${o}\nendobj\n`; return at; });
  const x = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offs.map(o => String(o).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${x}\n%%EOF\n`;
  return out;
}
test('extractPdf: reads a real PDF when this computer can, file name with quotes is harmless', async t => {
  const dir = tmp();
  const f = write(dir, `it's "odd" $(touch pwned) ').pdf`, tinyPdf(['Folo reads real PDF files.', 'Second line of text here.']));
  let r;
  try { r = await S.extractPdf(f); } catch (e) { if (/没有读取 PDF 文字的工具/.test(e.message)) return t.skip('no PDF text tool on this computer'); throw e; }
  assert.equal(r.pageCount, 1);
  assert.match(r.pages[0].replace(/\s+/g, ' '), /Folo reads real PDF files\. ?Second line/);
  assert.equal(fs.existsSync(path.join(dir, 'pwned')), false);
  assert.equal(fs.existsSync('pwned'), false);
});
