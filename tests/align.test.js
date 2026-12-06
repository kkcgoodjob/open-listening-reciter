const test = require('node:test');
const assert = require('node:assert');
const A = require('../static/align.js');

test('完全一致：正确率 100，exact 为 true', () => {
  const d = A.diffText('The quick brown fox jumps.', 'The quick brown fox jumps.');
  assert.strictEqual(d.accuracy, 100);
  assert.strictEqual(d.exact, true);
  assert.strictEqual(d.counts.spelling + d.counts.missing + d.counts.extra + d.counts.wrongWord, 0);
});

test('大小写与标点不影响判定', () => {
  const d = A.diffText('Hello, world!', 'hello world');
  assert.strictEqual(d.accuracy, 100);
  assert.strictEqual(d.exact, true);
});

test('拼错一个词：判为 spelling，且只扣一次分（不是漏+多扣两次）', () => {
  const d = A.diffText('I receive the letter.', 'I recieve the letter.');
  assert.strictEqual(d.counts.spelling, 1);
  assert.strictEqual(d.counts.missing, 0);
  assert.strictEqual(d.counts.extra, 0);
  // 4 个词错 1 个 -> 75
  assert.strictEqual(d.accuracy, 75);
  const sub = d.result.find(op => op.type === 'sub');
  assert.strictEqual(sub.text, 'receive');
  assert.strictEqual(sub.userText, 'recieve');
});

test('漏掉功能词：判为 weak（弱读没听出来）', () => {
  const d = A.diffText('He is a teacher of the school.', 'He is teacher school.');
  assert.ok(d.counts.weak >= 2);
  assert.strictEqual(d.counts.missing, 0);
});

test('漏掉实词：判为 missing', () => {
  const d = A.diffText('The government announced a new policy.', 'The government announced a policy.');
  assert.strictEqual(d.counts.missing, 1);
});

test('多写一个词：判为 extra', () => {
  const d = A.diffText('She studies psychology.', 'She studies clinical psychology.');
  assert.strictEqual(d.counts.extra, 1);
});

test('数字与英文单词等价：3 vs three', () => {
  const d = A.diffText('It costs 3 dollars.', 'It costs three dollars.');
  assert.strictEqual(d.accuracy, 100);
  assert.strictEqual(d.exact, true);
});

test('缩写展开等价：don\'t vs do not', () => {
  const d = A.diffText("I don't know.", 'I do not know.');
  assert.strictEqual(d.accuracy, 100);
  assert.strictEqual(d.exact, true);
});

test('连字符拆分等价：well-known vs well known', () => {
  const d = A.diffText('It is a well-known fact.', 'It is a well known fact.');
  assert.strictEqual(d.accuracy, 100);
});

test('写成完全不同的词：判为 wrongWord 而非拼写', () => {
  const d = A.diffText('The cat sat on the mat.', 'The dog sat on the mat.');
  assert.strictEqual(d.counts.wrongWord, 1);
  assert.strictEqual(d.counts.spelling, 0);
});

test('词都对但顺序串了：orderConsistency 明显低于 1', () => {
  const d = A.diffText('one two three four five', 'three four five one two');
  assert.ok(d.orderConsistency < 0.7, `orderConsistency=${d.orderConsistency}`);
  assert.ok(d.accuracy < 40, `accuracy=${d.accuracy}`);
});

test('只是漏词不应被误判成语序乱', () => {
  const d = A.diffText('The majority of the participants were reluctant to admit it.', 'The majority of participants were reluctant to admit it.');
  assert.strictEqual(d.counts.weak, 1);
  assert.ok(d.orderConsistency > 0.99, `orderConsistency=${d.orderConsistency}`);
});

test('空输入：正确率 0，不崩', () => {
  const d = A.diffText('Some reference text.', '');
  assert.strictEqual(d.accuracy, 0);
  assert.strictEqual(d.exact, false);
  assert.ok(d.result.every(op => op.type === 'miss'));
});

test('多句汇总：句准确率按整句全对计算', () => {
  const r = A.diffSentences([
    { id: 0, ref: 'I like tea.', hyp: 'I like tea.' },
    { id: 1, ref: 'He reads books.', hyp: 'He reads book.' },
  ]);
  assert.strictEqual(r.sentenceAccuracy, 0.5);
  assert.ok(r.wordAccuracy > 0.5 && r.wordAccuracy < 1);
  assert.strictEqual(r.sentences.length, 2);
  assert.strictEqual(r.counts.spelling, 1);
});

test('漏虚词 → 连读嫌疑点，带原文位置', () => {
  const d = A.diffText('He walked to the shop and bought a book', 'He walked shop bought book');
  const spots = A.weakMissing(d.result);
  assert.deepEqual(spots.map(s => s.word), ['to', 'the', 'and', 'a']);
  assert.deepEqual(spots.map(s => s.index), [2, 3, 5, 7]);
});

test('没漏虚词时连读嫌疑点为空', () => {
  const d = A.diffText('The funding was restored.', 'The funding was restored');
  assert.deepEqual(A.weakMissing(d.result), []);
});

test('漏实词不算连读嫌疑', () => {
  const d = A.diffText('Researchers recommend that students review notes.',
                       'Researchers recommend students review notes');
  const spots = A.weakMissing(d.result);
  assert.deepEqual(spots.map(s => s.word), ['that']);
  assert.equal(spots[0].index, 2);
});
