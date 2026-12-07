'use strict';

/**
 * 学习周报：把这一周真实发生过的数字排成一封信。
 * 断言放在"数字对不对、没有的数据有没有硬编"，不测文笔。
 */

const test = require('node:test');
const assert = require('node:assert');

const W = require('../static/weekly.js');

const DAY = 86400000;
const NOW = new Date('2026-12-07T20:00:00+08:00').getTime();

function fixture() {
  return {
    now: NOW,
    days: 7,
    vocab: { total: 42, due: 9, known: 12, fuzzy: 18, unknown: 12 },
    passages: [
      { id: 'p1', title: 'Labour market', sentences: [{ en: 'The report was written by a former student.' }, { en: 'Rents would have been lower.' }] },
      { id: 'p2', title: 'Climate talk', sentences: [{ en: 'Not only does it save time.' }] }
    ],
    state: {
      speech: {
        'p1::0': { score: 88, at: NOW - 1 * DAY },
        'p1::1': { score: 62, at: NOW - 2 * DAY },
        'p2::0': { score: 80, at: NOW - 3 * DAY },
        'p1::0#old': { score: 50, at: NOW - 10 * DAY },
        'p2::0#old': { score: 70, at: NOW - 9 * DAY }
      },
      studyByDay: { '2026-12-06': 1800, '2026-12-05': 1200, '2026-11-20': 9000 },
      sentencesByDay: { '2026-12-06': 6, '2026-12-04': 4 },
      mistakes: { reluctant: { count: 4, lastAt: NOW - DAY }, council: { count: 2, lastAt: NOW - 2 * DAY } },
      mistakeSentencesLog: [{ at: NOW - DAY }, { at: NOW - 2 * DAY }, { at: NOW - 30 * DAY }],
      topicLog: [{ id: 'p2_place', at: NOW - DAY, speakSec: 120 }, { id: 'p2_place', at: NOW - 2 * DAY, speakSec: 100 }],
      essayHistory: [{ at: NOW - DAY }],
      hardSentences: [{ pid: 'p1', idx: 1 }]
    }
  };
}

test('周报：只统计窗口内的录音，上一窗口只用于对比', () => {
  const r = W.build(fixture());
  assert.equal(r.stats.records, 3, '本周 3 条，上上周那两条不能算进来');
  assert.equal(r.stats.prevRecords, 2);
  assert.equal(r.stats.avgScore, 76.7, '(88+62+80)/3');
  assert.equal(r.stats.prevAvgScore, 60, '(50+70)/2');
  assert.match(r.text, /比上一周高 16\.7 分/);
});

test('周报：最好 / 最弱要能指回具体句子，并给重录建议', () => {
  const r = W.build(fixture());
  assert.equal(r.stats.best.score, 88);
  assert.match(r.stats.best.en, /The report/);
  assert.equal(r.stats.worst.score, 62);
  assert.match(r.text, /最弱/);
  assert.match(r.text, /连录 3 遍/);
});

test('周报：专注分钟只加窗口内的学习时长', () => {
  const r = W.build(fixture());
  assert.equal(r.stats.minutes, 50, '1800+1200 秒 = 50 分钟；11-20 那 9000 秒不算');
  assert.equal(r.stats.activeDays, 3);
});

test('周报：口语、错句、写作、生词都照实写，没有就写没有', () => {
  const r = W.build(fixture());
  assert.equal(r.stats.cueCards, 2);
  assert.equal(r.stats.speakMinutes, 4);
  assert.equal(r.stats.mistakeSentences, 2, '30 天前那条不算本周');
  assert.equal(r.stats.essays, 1);
  assert.equal(r.stats.masteredThisWeek, 10);
  assert.match(r.text, /生词本：共 42 个/);
  assert.match(r.text, /reluctant（4 次）/);

  const empty = fixture();
  empty.state.speech = {};
  empty.state.topicLog = [];
  const r2 = W.build(empty);
  assert.equal(r2.stats.records, 0);
  assert.match(r2.text, /没有新的录音/);
  assert.match(r2.text, /这周没开 cue card 计时/);
});

test('周报：建议按数据给，最弱句和重复错词要被点名', () => {
  const r = W.build(fixture());
  assert.match(r.text, /下周怎么练/);
  assert.match(r.text, /reluctant/);
  assert.ok(r.text.split('\n').filter(l => /^\d\. /.test(l)).length >= 2);
});

test('周报：主题带日期，mailto 链接可编码中文', () => {
  const r = W.build(fixture());
  assert.match(r.subject, /雅思精听周报/);
  assert.match(r.subject, /2026\/12\/07/);
  const link = W.mailtoLink(r.subject, r.text);
  assert.ok(link.startsWith('mailto:?subject='));
  assert.ok(!/[^\x00-\x7f]/.test(link), 'mailto 里不能留原始中文');
  assert.match(r.html, /<pre/);
});
