const test = require('node:test');
const assert = require('node:assert');
const C = require('../static/chunking.js');

test('标点直接成为意群边界', () => {
  const out = C.split('First, listen for the stress. Then repeat it.');
  assert.deepEqual(out.chunks, ['First,', 'listen for the stress.', 'Then repeat it.']);
});

test('从属连词 / 关系词会引出新意群', () => {
  const out = C.split('People delay because the task makes them feel uncomfortable');
  assert.ok(out.chunks.length >= 2);
  assert.equal(out.chunks[1].split(' ')[0].toLowerCase(), 'because');
});

test('词首匹配不会把 minority 里的 or 当连词', () => {
  const out = C.split('A minority of students organise their notes every day');
  assert.equal(out.chunks.length, 1);
});

test('过短片段并回前一块，不产生孤零零的 "and"', () => {
  const out = C.split('listen and repeat');
  assert.deepEqual(out.chunks, ['listen and repeat']);
});

test('超长意群会硬切，marks 是累计词数且不含结尾', () => {
  const long = 'one two three four five six seven eight nine ten eleven twelve thirteen fourteen';
  const out = C.split(long);
  assert.ok(out.chunks.length >= 2);
  assert.ok(out.chunks.every(c => c.split(' ').length <= C.MAX_WORDS));
  assert.equal(out.marks[out.marks.length - 1], out.words - out.chunks[out.chunks.length - 1].split(' ').length);
});

test('render 给出可读的斜杠形式；空输入返回空串', () => {
  assert.equal(C.render('Listen, and repeat.').includes('/'), true);
  assert.equal(C.render(''), '');
  assert.equal(C.render(null), '');
});
