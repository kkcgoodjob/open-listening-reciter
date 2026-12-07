'use strict';

/**
 * 语法点解释：给"这句为什么这么写 + 口语写作怎么用"
 * 只求认出最典型的几类结构，宁可漏检也不乱标。
 */

const test = require('node:test');
const assert = require('node:assert');

const G = require('../static/grammar.js');

test('被动语态：be + 过去分词 + by 要认出来', () => {
  const r = G.detect('The report was written by a former student.');
  const keys = r.map(x => x.key);
  assert.ok(keys.includes('passive'), '应命中 passive');
  assert.ok(r.every(x => x.note && x.use), '每条都要有中文解释和用法');
});

test('虚拟语气：If + had done … would have done', () => {
  const r = G.detect('If the council had built more houses, rents would have been lower.');
  const keys = r.map(x => x.key);
  assert.ok(keys.includes('subjunctive'), '应命中虚拟语气');
  assert.ok(!keys.includes('modalperfect'), '虚拟语气时不该再重复报情态完成');
});

test('倒装：否定词置首 Not only does …', () => {
  const r = G.detect('Not only does it save time, but it also cuts cost.');
  assert.ok(r.map(x => x.key).includes('inversion'));
});

test('强调句：It was … that …', () => {
  const r = G.detect('It was the noise that woke me up.');
  assert.ok(r.map(x => x.key).includes('cleft'));
});

test('定语从句：which / who 引导', () => {
  const r = G.detect('The book, which I bought last year, is still unread.');
  assert.ok(r.map(x => x.key).includes('relative'));
});

test('非谓语：不定式 / 分词开头或补充说明', () => {
  const r = G.detect('Walking home, she noticed the shop was closed.');
  assert.ok(r.map(x => x.key).includes('nonfinite'));
});

test('最多 3 条，简单句不硬凑', () => {
  assert.equal(G.detect('I like tea.').length, 0);
  const many = G.detect('If it had not been for the rain, the trip which we planned would have been perfect.');
  assert.ok(many.length <= 3);
});

test('summary 给一句话摘要，RULES 是数组且都有 key/label', () => {
  assert.ok(Array.isArray(G.RULES) && G.RULES.length >= 10);
  G.RULES.forEach(r => { assert.ok(r.key && r.label && r.note && r.use); });
  const s = G.summary('The window was broken by the boys.');
  assert.match(s, /被动/);
});
