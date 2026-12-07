'use strict';

/**
 * 复述关键词卡：主谓宾抽取
 * 目标是"够用的钩子"，不是语言学正确——所以断言放在"这三块都在、且不是整句照抄"。
 */

const test = require('node:test');
const assert = require('node:assert');

const Keywords = require('../static/keywords.js');

test('主谓宾：系表结构要把表语算进谓语，别只剩一个 were', () => {
  const r = Keywords.svo('The majority of the participants were reluctant to admit the difficulty.');
  assert.match(r.subject, /majority/i);
  assert.match(r.verb, /reluctant/i, 'were reluctant 应该整体是谓语');
  assert.match(r.object, /difficulty/i);
  assert.ok(r.subject.length < 30 && r.verb.length < 40, '钩子要短，不能整句照抄');
});

test('主谓宾：情态动词 + 实义动词，宾语取核心名词', () => {
  const r = Keywords.svo('The government should invest more money in public transport.');
  assert.equal(r.subject, 'The government');
  assert.match(r.verb, /should invest/);
  assert.match(r.object, /money/);
});

test('主谓宾：进行时别把动词当宾语', () => {
  const r = Keywords.svo('She has been working on this project for three years.');
  assert.match(r.verb, /has been working/);
});

test('主谓宾：名词短语（没有谓语）也要给个主语，不能空着', () => {
  const r = Keywords.svo('Time management');
  assert.equal(r.hasVerb, false);
  assert.match(r.subject, /Time management/);
});

test('digest：给出词数与一行短骨架，提示面板直接用', () => {
  const d = Keywords.digest('The government should invest more money in public transport.');
  assert.equal(d.words, 9);
  assert.match(d.short, /government/);
  assert.equal(d.hasVerb, true);
});
