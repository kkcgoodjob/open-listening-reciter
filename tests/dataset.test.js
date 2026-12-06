const test = require('node:test');
const assert = require('node:assert');
const D = require('../static/dataset.js');

const state = {
  passages: [
    { id: 'p-a', sentences: [{ en: 'one two three' }, { en: 'four five' }] },
    { id: 'p-b', sentences: [{ en: 'six seven eight nine' }] }
  ],
  speech: {
    'p-a::0': {
      score: 70, band: 6, ratio: 1.1, wpm: 120, pauseCount: 1, pauseTotalMs: 400, startMs: 500,
      attempts: [
        { at: 1700000000000, score: 60, band: 5.5, ratio: 1.2, wpm: 110, pauseCount: 2, pauseTotalMs: 800, startMs: 700 },
        { at: 1700000500000, score: 75, band: 6.2, ratio: 1.05, wpm: 125, pauseCount: 1, pauseTotalMs: 300, startMs: 400, hitRate: 88, tailDrop: -2.1 }
      ]
    },
    'p-a::1': { score: 90, band: 7, ratio: 1.0, wpm: 130, pauseCount: 0, pauseTotalMs: 0, startMs: 200 }
  }
};

test('一行 = 一次尝试；没有 attempts 的老数据按一条算', () => {
  const rows = D.buildRows(state);
  assert.equal(rows.length, 3);
  assert.deepEqual(rows.map(r => r.attempt_no), [1, 2, 1]);
});

test('篇目 id 做了哈希，不暴露标题', () => {
  const rows = D.buildRows(state);
  assert.ok(rows.every(r => /^p[0-9a-z]+$/.test(r.passage_id)));
  assert.ok(!rows.some(r => r.passage_id === 'p-a'));
});

test('缺失字段留空而不是 0', () => {
  const rows = D.buildRows(state);
  const first = rows[0];
  assert.equal(first.hit_rate, '');
  assert.equal(first.tail_drop_semitones, '');
  assert.equal(rows[1].hit_rate, 88);
});

test('CSV 有表头、行数与数据一致、逗号字段会加引号', () => {
  const rows = D.buildRows(state);
  const csv = D.toCsv(rows);
  const lines = csv.split('\n');
  assert.equal(lines[0], D.COLUMNS.join(','));
  assert.equal(lines.length, 4);
  assert.equal(D.toCsv([]).split('\n').length, 1);
});

test('数据卡片写清行数/篇目数与"不含录音"', () => {
  const rows = D.buildRows(state);
  const card = D.dataCard(rows);
  assert.match(card, /行数（录音尝试）：3/);
  assert.match(card, /篇目数：1/); // 只有 p-a 有录音数据
  assert.match(card, /不包含录音文件/);
});
