const test = require('node:test');
const assert = require('node:assert');
const F = require('../static/filler.js');

test('犹豫音单独计数，不跟话语标记混在一起', () => {
  const r = F.analyze('Um I think uh the answer is, um, difficult');
  assert.equal(r.hesitationTotal, 3);
  assert.deepEqual(r.hesitation.map(x => x.word).sort(), ['uh', 'um']);
  assert.equal(r.discourseTotal, 0);
});

test('like / you know 只报数不扣分', () => {
  const r = F.analyze('It is like a habit and you know it takes time');
  const words = r.discourse.map(x => x.word);
  assert.ok(words.includes('like'));
  assert.ok(words.includes('you know'));
  assert.equal(r.hesitationTotal, 0);
});

test('连续重复词算卡壳', () => {
  const r = F.analyze('I I think the the task is hard');
  assert.equal(r.stallTotal, 2);
  assert.deepEqual(r.stalls, ['i', 'the']);
});

test('每分钟次数：有录音时长才给，没有就给 null', () => {
  const r = F.analyze('um uh er well', { durationSec: 30 });
  assert.equal(r.perMinute, 6);
  assert.equal(F.analyze('um uh').perMinute, null);
});

test('空转写：全 0，不报错', () => {
  const r = F.analyze('');
  assert.equal(r.words, 0);
  assert.equal(r.hesitationTotal, 0);
  assert.equal(r.per100Words, 0);
});
