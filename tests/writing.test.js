'use strict';

const test = require('node:test');
const assert = require('node:assert');
const WritingCoach = require('../static/writing.js');

const ESSAY = `Some people believe that university students should study whatever they like. Others think they should only study subjects that will be useful in the future.

On the one hand, allowing students to choose their own subjects can increase motivation. When a student is genuinely interested in a topic, he or she is more likely to spend extra hours reading. As a result, the quality of learning tends to be higher.

On the other hand, there is a strong argument for guiding students towards practical fields. However, a lot of graduates find it hard to get a good job, and this can be very frustrating for them and their families.

In conclusion, I believe a balance is needed. Universities should let students choose, but they should also provide clear information about employment prospects so that the decision is an informed one.`;

test('analyze：字数、段落、句长与连接词都能算出来', () => {
  const r = WritingCoach.analyze(ESSAY, { task: 'task2' });
  assert.ok(r.words > 120, `words=${r.words}`);
  assert.equal(r.paragraphs, 4);
  assert.ok(r.sentences >= 8);
  assert.ok(r.avgSentenceWords > 0);
  assert.ok(r.linkers.kinds >= 2, '至少识别出 on the one hand / however / in conclusion 这些');
  assert.equal(r.target, 250);
  assert.equal(r.meetsTarget, false);
});

test('analyze：能扫出冠词、缩写、格式问题', () => {
  const bad = "I have a apple. don't worry about it.  This sentence has  two spaces, and this one,is missing a space.";
  const r = WritingCoach.analyze(bad, { task: 'task1' });
  const types = r.issues.map(i => i.type);
  assert.ok(types.includes('冠词'));
  assert.ok(types.includes('语域'));
  assert.ok(types.includes('格式'));
});

test('analyze：Task 1 字数门槛是 150', () => {
  const short = 'The chart shows sales in three regions. Overall, sales rose steadily.';
  const r = WritingCoach.analyze(short, { task: 'task1' });
  assert.equal(r.target, 150);
  assert.equal(r.meetsTarget, false);
  assert.ok(r.tips.some(t => t.includes('还差')));
});

test('analyze：空文本不炸', () => {
  const r = WritingCoach.analyze('', { task: 'task2' });
  assert.equal(r.words, 0);
  assert.equal(r.sentences, 0);
  assert.deepEqual(r.issues, []);
});

test('analyze：异常任务名回退到 Task 2', () => {
  const r = WritingCoach.analyze(ESSAY, { task: 'unknown' });
  assert.equal(r.task, 'task2');
});

test('toMarkdown：包含体检项与原文，并注明不是 band 分', () => {
  const r = WritingCoach.analyze(ESSAY, { task: 'task2' });
  const md = WritingCoach.toMarkdown(r, ESSAY);
  assert.ok(md.includes('# 写作体检单'));
  assert.ok(md.includes('字数'));
  assert.ok(md.includes('## 原文'));
  assert.ok(md.includes('不是考官评分'));
});

test('analyze：同一段文字反复堆 very 会被点名', () => {
  const r = WritingCoach.analyze('It is very good. It is very useful. It is very important.', { task: 'task1' });
  assert.ok(r.issues.some(i => i.msg.includes('very')));
});

test('compare：新版本变好/变差能判对方向', () => {
  const oldR = WritingCoach.analyze('I have a apple. It is very good. It is very useful.', { task: 'task1' });
  const newR = WritingCoach.analyze(ESSAY, { task: 'task1' });
  const d = WritingCoach.compare(oldR, newR);
  const words = d.rows.find(r => r.label === '字数');
  assert.equal(words.better, 'up', '字数变多应为变好');
  const issues = d.rows.find(r => r.label === '可改点');
  assert.equal(typeof issues.delta, 'number');
  assert.ok(d.verdict.length > 0);
});

test('compare：缺一篇时给出提示而不是崩', () => {
  const d = WritingCoach.compare(null, null);
  assert.deepEqual(d.rows, []);
  assert.match(d.verdict, /缺一篇/);
});

test('compare：平均句长变短算变好', () => {
  const longOne = WritingCoach.analyze('This is an extremely long sentence that keeps going and going with many many words inside it because the writer never stops.', { task: 'task1' });
  const shortOne = WritingCoach.analyze('This is short. It is clear. Readers like it.', { task: 'task1' });
  const d = WritingCoach.compare(longOne, shortOne);
  assert.equal(d.rows.find(r => r.label === '平均句长').better, 'up');
});

test('compare：两版都有 AI band 才比 band', () => {
  const a = WritingCoach.analyze(ESSAY, { task: 'task2' });
  const b = WritingCoach.analyze(ESSAY + ' Another sentence here.', { task: 'task2' });
  a.ai = { band: 6.0 };
  b.ai = { band: 6.5 };
  const d = WritingCoach.compare(a, b);
  const band = d.rows.find(r => r.label === 'AI band');
  assert.ok(band, '两版都有 band 时应出现对比行');
  assert.equal(band.better, 'up');

  delete b.ai;
  const d2 = WritingCoach.compare(a, b);
  assert.equal(d2.rows.some(r => r.label === 'AI band'), false, '缺一侧 band 就不比');
});

test('wordDiff：删除/新增/相同片段与标点', () => {
  const segs = WritingCoach.wordDiff('I like cats .', 'I love cats .');
  assert.deepEqual(segs.map(s => s.type), ['same', 'del', 'add', 'same']);
  assert.equal(segs[1].text, 'like');
  assert.equal(segs[2].text, 'love');
  assert.equal(segs[3].text, 'cats.');
  assert.deepEqual(WritingCoach.wordDiff('same text', 'same text').map(s => s.type), ['same']);
  assert.equal(WritingCoach.wordDiff('', 'hello world')[0].type, 'same');
});
