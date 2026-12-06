const test = require('node:test');
const assert = require('node:assert');
const R = require('../static/review.js');

const NOW = new Date('2026-12-06T20:00:00+08:00').getTime();
const DAY = 86400000;

test('新建记录：第 0 轮，1 天后到期', () => {
  const rec = R.create(NOW, { score: 62, source: 'speech' });
  assert.equal(rec.stage, 0);
  assert.equal(rec.nextAt, NOW + DAY);
  assert.equal(rec.score, 62);
  assert.equal(rec.source, 'speech');
});

test('间隔是 1/2/4/7/15 天', () => {
  assert.deepEqual(R.EBBINGHAUS_DAYS, [1, 2, 4, 7, 15]);
  assert.equal(R.nextAt(1, NOW), NOW + 2 * DAY);
  assert.equal(R.nextAt(3, NOW), NOW + 7 * DAY);
  assert.equal(R.nextAt(5, NOW), null);
});

test('未到期不能打卡，且不改记录', () => {
  const rec = R.create(NOW, { score: 60 });
  const res = R.advance(rec, NOW + 3600000);
  assert.equal(res.ok, false);
  assert.equal(res.reason, 'early');
  assert.equal(res.rec.stage, 0);
  assert.match(res.message, /还没到复习时间/);
});

test('到期打卡推进一轮，并排下一次', () => {
  const rec = R.create(NOW, { score: 60 });
  const res = R.advance(rec, NOW + DAY + 1000);
  assert.equal(res.ok, true);
  assert.equal(res.rec.stage, 1);
  assert.equal(res.rec.nextAt, NOW + DAY + 1000 + 2 * DAY);
  assert.equal(res.rec.score, 60);
  assert.match(res.message, /2 天后/);
});

test('走完第 5 轮就毕业，不再排期', () => {
  let rec = R.create(NOW, { score: 60 });
  let t = NOW;
  for (let i = 0; i < 5; i++) {
    rec = R.advance(rec, rec.nextAt).rec;
    t = rec.lastAt;
  }
  assert.equal(rec.stage, 5);
  assert.equal(rec.nextAt, null);
  assert.equal(R.isDue(rec, t + 999 * DAY), false);
  assert.equal(R.advance(rec, t + 999 * DAY).reason, 'finished');
});

test('自动入队门槛：低于 70 分，拿不到分不排', () => {
  assert.equal(R.shouldAutoEnqueue(69), true);
  assert.equal(R.shouldAutoEnqueue(70), false);
  assert.equal(R.shouldAutoEnqueue(95), false);
  assert.equal(R.shouldAutoEnqueue(null), false);
  assert.equal(R.shouldAutoEnqueue(undefined), false);
});

test('统计到期/进行中/毕业', () => {
  const map = {
    a: R.create(NOW - 3 * DAY, {}),          // 到期
    b: R.create(NOW, {}),                    // 未到期
    c: { stage: 5, nextAt: null }            // 毕业
  };
  const s = R.summarize(map, NOW);
  assert.deepEqual(s, { due: 1, active: 2, finished: 1, total: 3 });
});

test('状态文案：到期、未到期、毕业', () => {
  assert.match(R.statusText(R.create(NOW - 2 * DAY, {}), NOW), /今日到期需复习/);
  assert.match(R.statusText(R.create(NOW, {}), NOW), /1 天后复习/);
  assert.match(R.statusText({ stage: 5, nextAt: null }, NOW), /已完成全部 5 轮/);
  assert.equal(R.statusText(null, NOW), '未排期');
});

// ---------------- 补排：从历史成绩里挑该复习的句子 ----------------

test('pickCandidates 只挑低于阈值、且不在计划里的句子', () => {
  const items = [
    { key: 'p1::0', score: 42 },
    { key: 'p1::1', score: 88 },
    { key: 'p1::2', score: 69.9 },
    { key: 'p1::3', score: null },
    { key: 'p2::0', score: 55 }
  ];
  const picked = R.pickCandidates(items, { 'p2::0': { stage: 1 } }, 70);
  assert.deepEqual(picked.map(c => c.key), ['p1::0', 'p1::2']);
  assert.equal(picked[0].score, 42);
});

test('pickCandidates 正好 70 分不算低分；缺分数且不是难句就不排', () => {
  const picked = R.pickCandidates([
    { key: 'a::0', score: 70 },
    { key: 'a::1', score: null },
    { key: 'a::2', score: null, hard: true, source: 'dictation' }
  ], {}, 70);
  assert.deepEqual(picked.map(c => c.key), ['a::2']);
  assert.equal(picked[0].score, null);
  assert.equal(picked[0].source, 'dictation');
});

test('pickCandidates 分数未知的排在有分数的后面；空输入给空数组', () => {
  const picked = R.pickCandidates([
    { key: 'b::1', score: null, hard: true },
    { key: 'b::2', score: 30 }
  ], {}, 70);
  assert.deepEqual(picked.map(c => c.key), ['b::2', 'b::1']);
  assert.deepEqual(R.pickCandidates([], {}, 70), []);
  assert.deepEqual(R.pickCandidates(null, null, 70), []);
});
