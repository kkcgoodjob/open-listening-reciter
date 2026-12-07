'use strict';

/**
 * 口语话题库：Part 1 / Part 2 cue card / Part 3
 * 断言放在"条目够用、id 唯一、cue card 有四点提示"，内容质量人工看过。
 */

const test = require('node:test');
const assert = require('node:assert');

const T = require('../static/topics.js');

test('Part 1：10 类 × 4 问 = 40 问，问题都是问句结尾', () => {
  const p1 = T.part1();
  assert.equal(p1.length, 10);
  const qs = T.allQuestions().filter(q => q.endsWith('?'));
  assert.equal(qs.length, 70, 'Part1 40 问 + Part3 30 问；Part2 是 Describe 标题不算问句');
  p1.forEach(g => g.qs.forEach(q => assert.match(q, /\?$/)));
});

test('Part 2：16 张 cue card，id 唯一、标题以 Describe 开头、正好 4 条提示', () => {
  const p2 = T.part2();
  assert.equal(p2.length, 16);
  const ids = p2.map(c => c.id);
  assert.equal(new Set(ids).size, ids.length, 'id 不能重复');
  p2.forEach(c => {
    assert.match(c.title, /^Describe /);
    assert.equal(c.bullets.length, 4);
    assert.ok(c.bullets.every(b => b.length > 6), '提示不能是空壳');
  });
});

test('Part 3：10 类 × 3 问 = 30 问', () => {
  assert.equal(T.part3().length, 10);
  T.part3().forEach(g => {
    assert.equal(g.qs.length, 3);
    g.qs.forEach(q => assert.match(q, /\?$/));
  });
});

test('cueCard(id) 能按 id 取回，未知 id 返回 null', () => {
  assert.equal(T.cueCard('p2_place').id, 'p2_place');
  assert.equal(T.cueCard('nope'), null);
});

test('stats 汇总：总数与分项对得上', () => {
  const s = T.stats();
  assert.equal(s.part1Cats, 10);
  assert.equal(s.part1Questions, 40);
  assert.equal(s.part3Questions, 30);
  assert.equal(s.cueCards, 16);
  assert.equal(T.allQuestions().length, 86);
});
