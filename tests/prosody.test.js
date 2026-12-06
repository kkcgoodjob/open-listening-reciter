const test = require('node:test');
const assert = require('node:assert');
const P = require('../static/prosody.js');

const SR = 16000;
function tone(hz, sec, amp = 0.3) {
  const n = Math.round(SR * sec);
  const out = new Array(n);
  for (let i = 0; i < n; i++) out[i] = amp * Math.sin(2 * Math.PI * hz * i / SR);
  return out;
}
function concat(...parts) { return parts.reduce((a, b) => a.concat(b), []); }

test('纯音 150Hz 的基频轮廓落在 150 附近', () => {
  const c = P.extractContour(tone(150, 0.6), SR);
  const voiced = c.points.filter(p => p.hz !== null);
  assert.ok(voiced.length > 5, '应该抓到有声帧');
  const avg = voiced.reduce((a, p) => a + p.hz, 0) / voiced.length;
  assert.ok(Math.abs(avg - 150) < 6, `avg=${avg}`);
});

test('静音段不产生基频（不猜）', () => {
  const c = P.extractContour(new Array(SR).fill(0), SR);
  assert.equal(c.voicedCount, 0);
});

test('先 150Hz 后 200Hz：轮廓整体上行，句尾判 rising', () => {
  const c = P.extractContour(concat(tone(150, 0.5), tone(200, 0.5)), SR);
  const curve = P.resample(c, 20);
  assert.ok(curve && curve.length === 20);
  const s = P.summarize(curve);
  assert.equal(s.trend, 'rising');
});

test('同一条曲线自比相似度为 1', () => {
  const a = P.resample(P.extractContour(tone(180, 0.8), SR), 24);
  const r = P.compare(a, a);
  assert.equal(r.similarity, 1);
});

test('整体音高不同但形状相同 → 仍然高相似（去均值只看形状）', () => {
  const low = P.resample(P.extractContour(concat(tone(120, 0.3), tone(100, 0.3)), SR), 24);
  const high = P.resample(P.extractContour(concat(tone(240, 0.3), tone(200, 0.3)), SR), 24);
  const r = P.compare(low, high);
  assert.ok(r.similarity > 0.85, `similarity=${r.similarity}`);
});

test('形状相反（升 vs 降）相似度明显更低', () => {
  const up = P.resample(P.extractContour(concat(tone(110, 0.4), tone(200, 0.4)), SR), 24);
  const down = P.resample(P.extractContour(concat(tone(200, 0.4), tone(110, 0.4)), SR), 24);
  const r = P.compare(up, down);
  assert.ok(r.similarity < 0.75, `similarity=${r.similarity}`);
});

test('数据不足时返回 null 而不是瞎给分', () => {
  assert.equal(P.resample(P.extractContour(new Array(SR).fill(0), SR), 24), null);
  assert.equal(P.compare(null, [1, 2, 3]), null);
  assert.equal(P.summarize([100]), null);
});
