const test = require('node:test');
const assert = require('node:assert');
const R = require('../static/recite.js');

const SENTENCES = [
  'The majority of us put things off until the last possible moment.',
  'Researchers say procrastination is about emotions, not time management.',
  'You delay because the task makes you feel uncomfortable.'
];

test('全文一字不差：完成度 100%，三句都算背下来', () => {
  const out = R.evaluate({ sentences: SENTENCES, transcript: SENTENCES.join(' ') });
  assert.equal(out.completion, 1);
  assert.equal(out.words.total, out.words.matched);
  assert.deepEqual(out.sentences.map(s => s.status), ['ok', 'ok', 'ok']);
  assert.equal(out.okCount, 3);
});

test('漏掉整句：那一句判没背，其余照常', () => {
  const out = R.evaluate({ sentences: SENTENCES, transcript: SENTENCES[0] + ' ' + SENTENCES[2] });
  assert.equal(out.sentences[1].status, 'miss');
  assert.equal(out.sentences[1].hitRate, 0);
  assert.equal(out.sentences[0].status, 'ok');
  assert.ok(out.completion < 1 && out.completion > 0.5);
  assert.ok(out.missedWords.length > 0);
});

test('说了一半：判卡壳，命中率在 0.4–0.8 之间', () => {
  const half = 'The majority of us put things off';
  const out = R.evaluate({ sentences: [SENTENCES[0]], transcript: half });
  assert.equal(out.sentences[0].status, 'partial');
  assert.ok(out.sentences[0].hitRate >= 0.4 && out.sentences[0].hitRate < 0.8);
});

test('语序错乱会体现成漏词，不会因为顺序对就白给分', () => {
  const scrambled = 'moment possible last the until off things put us of majority The';
  const out = R.evaluate({ sentences: [SENTENCES[0]], transcript: scrambled });
  assert.ok(out.sentences[0].hitRate < 0.5, '倒着说要扣分');
});

test('标点大小写不影响判定；空转写给 0 而不是报错', () => {
  const out = R.evaluate({ sentences: ['Hello world'], transcript: '  HELLO,   world! ' });
  assert.equal(out.sentences[0].hitRate, 1);
  const empty = R.evaluate({ sentences: ['Hello world'], transcript: '' });
  assert.equal(empty.completion, 0);
  assert.equal(empty.sentences[0].status, 'miss');
  assert.deepEqual(R.evaluate({ sentences: [], transcript: '' }).sentences, []);
});
