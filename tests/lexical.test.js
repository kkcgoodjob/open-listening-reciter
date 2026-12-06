const test = require('node:test');
const assert = require('node:assert');
const L = require('../static/lexical.js');

test('唯一词汇率：全不重复 = 1', () => {
  const r = L.analyze('alpha beta gamma delta');
  assert.equal(r.total, 4);
  assert.equal(r.unique, 4);
  assert.equal(r.ttr, 1);
});

test('翻来覆去一个词，唯一率掉下去', () => {
  const r = L.analyze('very very very very good');
  assert.equal(r.unique, 2);
  assert.equal(r.ttr, 0.4);
});

test('虚词单独计数，供"实词量"参考', () => {
  const r = L.analyze('the cat sat on the mat');
  assert.equal(r.contentWords, 3);
});

test('输入输出比：只拎几个词判 paraphrase，啰嗦判 overlong', () => {
  assert.equal(L.ioRatio(10, 4).verdict, 'paraphrase');
  assert.equal(L.ioRatio(10, 20).verdict, 'overlong');
  assert.equal(L.ioRatio(10, 10).verdict, 'close');
  assert.equal(L.ioRatio(10, 8).percent, 80);
});

test('缺一边数据返回 null（不瞎给比例）', () => {
  assert.equal(L.ioRatio(10, null), null);
  assert.equal(L.ioRatio(0, 5), null);
  assert.equal(L.ioRatio(undefined, undefined), null);
});
