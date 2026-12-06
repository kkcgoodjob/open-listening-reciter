const test = require('node:test');
const assert = require('node:assert');
const S = require('../static/speech.js');

const SR = 16000;

// 合成一段音频：静音 / 正弦波（模拟说话），durMs 毫秒
function build(parts) {
  const total = parts.reduce((n, p) => n + Math.round(SR * p.ms / 1000), 0);
  const pcm = new Float32Array(total);
  let off = 0;
  for (const p of parts) {
    const n = Math.round(SR * p.ms / 1000);
    if (p.tone) {
      const amp = p.amp || 0.35;
      for (let i = 0; i < n; i++) pcm[off + i] = amp * Math.sin(2 * Math.PI * 180 * i / SR);
    }
    off += n;
  }
  return pcm;
}

test('切出两段说话、中间一次 500ms 停顿', () => {
  const pcm = build([
    { ms: 200 },                       // 起句前静音
    { ms: 600, tone: true },
    { ms: 500 },                       // 卡住
    { ms: 400, tone: true },
  ]);
  const { env, frameMs } = S.buildEnvelope(pcm, SR, 20);
  const a = S.analyzeEnvelope(env, frameMs);

  assert.strictEqual(a.segments.length, 2);
  assert.strictEqual(a.pauses.length, 1);
  assert.ok(Math.abs(a.startMs - 200) < 60, `startMs=${a.startMs}`);
  assert.ok(Math.abs(a.pauseTotalMs - 500) < 80, `pause=${a.pauseTotalMs}`);
  assert.ok(Math.abs(a.speechMs - 1000) < 80, `speech=${a.speechMs}`);
});

test('时长贴合原声 -> 高分且提示节奏跟上', () => {
  const pcm = build([{ ms: 100 }, { ms: 1400, tone: true }, { ms: 100 }]);
  const r = S.measureRecitation(pcm, SR, { durationMs: 1400, words: 28 });
  assert.ok(r.ratio > 0.95 && r.ratio < 1.05, `ratio=${r.ratio}`);
  assert.ok(r.score >= 85, `score=${r.score}`);
  assert.ok(r.advice.join(' ').includes('贴合'));
});

test('比原声慢 60% -> 扣分并提示放慢', () => {
  const pcm = build([{ ms: 100 }, { ms: 2240, tone: true }, { ms: 100 }]);
  const r = S.measureRecitation(pcm, SR, { durationMs: 1400, words: 28 });
  assert.ok(r.ratio > 1.4, `ratio=${r.ratio}`);
  assert.ok(r.score < 75, `score=${r.score}`);
  assert.ok(r.advice.join(' ').includes('慢'));
});

test('多次停顿 -> 停顿分被扣，提示卡顿次数', () => {
  const pcm = build([
    { ms: 100 }, { ms: 400, tone: true }, { ms: 450 },
    { ms: 400, tone: true }, { ms: 450 },
    { ms: 400, tone: true }, { ms: 100 },
  ]);
  const r = S.measureRecitation(pcm, SR, { durationMs: 1200, words: 24 });
  assert.strictEqual(r.pauseCount, 2);
  assert.ok(r.advice.join(' ').includes('停 2 次'));
  assert.ok(r.score < 85, `score=${r.score}`);
});

test('全静音不崩，也不会被当成说完', () => {
  const pcm = build([{ ms: 1200 }]);
  const r = S.measureRecitation(pcm, SR, { durationMs: 1000, words: 20 });
  assert.strictEqual(r.segments.length, 0);
  assert.strictEqual(r.spanMs, 0);
  assert.ok(Number.isFinite(r.score));
});

test('没有原声参考时只给停顿与起句评分，不崩', () => {
  const pcm = build([{ ms: 100 }, { ms: 800, tone: true }]);
  const r = S.measureRecitation(pcm, SR, {});
  assert.strictEqual(r.ratio, null);
  assert.ok(r.score > 0);
});

test('时间轴汇总：平均分 / 通过句数 / 最弱句 / 未录为空', () => {
  const t = S.summarizeTimeline([
    { idx: 0, score: 86, ratio: 1.02, wpm: 150, pauseCount: 0 },
    { idx: 1, score: 72, ratio: 1.18, wpm: 132, pauseCount: 1 },
    { idx: 2 },
  ]);
  assert.strictEqual(t.avg, 79);
  assert.strictEqual(t.passCount, 1);
  assert.strictEqual(t.covered, 2);
  assert.strictEqual(t.total, 3);
  assert.deepStrictEqual(t.worst, { idx: 1, score: 72 });
  assert.strictEqual(t.bars[0].level, 'smooth');
  assert.strictEqual(t.bars[1].level, 'close');
  assert.strictEqual(t.bars[2].level, 'empty');
  assert.strictEqual(t.bars[2].score, null);
});

test('时间轴汇总：一句都没录时 avg 与最弱句为 null', () => {
  const t = S.summarizeTimeline([{ idx: 0 }, { idx: 1 }]);
  assert.strictEqual(t.avg, null);
  assert.strictEqual(t.worst, null);
  assert.strictEqual(t.covered, 0);
});

test('时间轴汇总：越界分数被夹到 0–100', () => {
  const t = S.summarizeTimeline([{ idx: 0, score: 120 }, { idx: 1, score: -5 }]);
  assert.strictEqual(t.bars[0].score, 100);
  assert.strictEqual(t.bars[1].score, 0);
});

test('FC 折算：时长贴合且无卡顿 -> 7.5 档', () => {
  const pcm = build([{ ms: 100 }, { ms: 1400, tone: true }, { ms: 100 }]);
  const r = S.measureRecitation(pcm, SR, { durationMs: 1400, words: 28 });
  const b = S.estimateFluencyBand(r);
  assert.strictEqual(b.band, 7.5);
  assert.ok(b.reasons.length > 0);
  assert.ok(b.caveat.includes('发音'));
});

test('FC 折算：明显偏慢 + 多次停顿 -> 6 分以下', () => {
  const pcm = build([
    { ms: 200 }, { ms: 700, tone: true }, { ms: 500 },
    { ms: 700, tone: true }, { ms: 500 },
    { ms: 700, tone: true }, { ms: 500 },
    { ms: 700, tone: true },
  ]);
  const r = S.measureRecitation(pcm, SR, { durationMs: 1400, words: 28 });
  const b = S.estimateFluencyBand(r);
  assert.ok(b.band <= 6, `band=${b.band}`);
  assert.strictEqual(b.level !== 'good', true);
});

test('FC 折算：没录到人声时给 null 而不是瞎打分', () => {
  const pcm = build([{ ms: 1000 }]);
  const r = S.measureRecitation(pcm, SR, { durationMs: 1000, words: 20 });
  const b = S.estimateFluencyBand(r);
  assert.strictEqual(b.band, null);
});

// ---------- 录音保留策略 ----------
const rec = (key, daysAgo, now) => ({ key, recAt: now - daysAgo * 86400000 });

test('保留策略 keep：一条都不清', () => {
  const now = Date.now();
  const list = [rec('a', 100, now), rec('b', 1, now)];
  assert.deepEqual(S.pickExpired(list, { policy: 'keep', now }), []);
});

test('保留策略 days30：只清 30 天以前的', () => {
  const now = Date.now();
  const list = [rec('a', 45, now), rec('b', 10, now), rec('c', 31, now)];
  const out = S.pickExpired(list, { policy: 'days30', now }).map(x => x.key);
  assert.deepEqual(out.sort(), ['a', 'c']);
});

test('保留策略 count50：只清超出条数的老录音', () => {
  const now = Date.now();
  const list = [];
  for (let i = 0; i < 55; i++) list.push(rec('k' + i, i, now));
  const out = S.pickExpired(list, { policy: 'count50', now, keepLast: 50 });
  assert.equal(out.length, 5);
  assert.deepEqual(out.map(x => x.key).sort(), ['k50', 'k51', 'k52', 'k53', 'k54']);
});

test('保留策略：没有 recAt 的条目不动，避免误删临时录音', () => {
  const now = Date.now();
  const list = [{ key: 'tmp' }, rec('old', 60, now)];
  const out = S.pickExpired(list, { policy: 'days30', now });
  assert.deepEqual(out.map(x => x.key), ['old']);
});
