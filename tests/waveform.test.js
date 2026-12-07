const test = require('node:test');
const assert = require('node:assert');
const W = require('../static/waveform.js');

test('peaks：桶数固定，整段有声时归一化到 1', () => {
  const pcm = new Array(1000).fill(0.5);
  const r = W.peaks(pcm, 50, 1000);
  assert.equal(r.peaks.length, 50);
  assert.equal(r.peaks[0], 1);
  assert.equal(r.bucketMs, 20);
});

test('peaks：静音段保持 0，不因为归一化被抬高', () => {
  const pcm = new Array(1000).fill(0);
  for (let i = 0; i < 500; i++) pcm[i] = 0.4;
  const r = W.peaks(pcm, 10, 1000);
  assert.ok(r.peaks[0] > 0);
  assert.ok(r.peaks.slice(5).every(v => v === 0), '后半段应全为 0');
});

test('peaks：空输入不炸，返回全 0', () => {
  const r = W.peaks([], 20, 16000);
  assert.equal(r.peaks.length, 20);
  assert.ok(r.peaks.every(v => v === 0));
});

test('rangeToRatio：正常区间按比例，越界裁掉，反向返回 null', () => {
  assert.deepEqual(W.rangeToRatio(2, 4, 10), { from: 0.2, to: 0.4 });
  assert.deepEqual(W.rangeToRatio(-1, 20, 10), { from: 0, to: 1 });
  assert.equal(W.rangeToRatio(6, 4, 10), null);
  assert.equal(W.rangeToRatio(1, 2, 0), null);
});

test('checkRanges：重叠、空隙、缺失、倒置都能认出来', () => {
  const items = [
    { no: 1, start: 0, end: 3 },
    { no: 2, start: 2.5, end: 5 },
    { no: 3, start: 9, end: 8 },
    { no: 4, start: null, end: null }
  ];
  const types = W.checkRanges(items).map(x => x.type);
  assert.ok(types.includes('overlap'));
  assert.ok(types.includes('reversed'));
  assert.ok(types.includes('missing'));
});

test('checkRanges：干净的时间轴不出提示', () => {
  assert.deepEqual(W.checkRanges([{ no: 1, start: 0, end: 2 }, { no: 2, start: 2.2, end: 4 }]), []);
});

// ---------------- 双轨：包络 / 起声点 / 两段对比 ----------------

function tone(sr, fromMs, toMs) {
  const pcm = new Float32Array(Math.round((sr * 2400) / 1000));
  const a = Math.round((sr * fromMs) / 1000);
  const b = Math.round((sr * toMs) / 1000);
  for (let i = a; i < b; i++) pcm[i] = 0.5 * Math.sin(i / 12);
  return pcm;
}

test('envelope：按 20ms 切桶，保留真实毫秒', () => {
  const sr = 16000;
  const env = W.envelope(tone(sr, 100, 700), sr, 20);
  assert.equal(env.bucketMs, 20);
  assert.equal(env.durationMs, 2400);
  assert.ok(Math.abs(env.peaks.filter(v => v > 0).length - 30) <= 1, '有声约 600ms ≈ 30 桶');
});

test('onset / offset：起声点与有声段末端', () => {
  const sr = 16000;
  const env = W.envelope(tone(sr, 200, 900), sr, 20);
  assert.ok(Math.abs(W.onsetMs(env) - 200) <= 20);
  assert.ok(Math.abs(W.offsetMs(env) - 900) <= 20);
});

test('compare：晚开口 200ms、有声段短 100ms 都能量出来', () => {
  const sr = 16000;
  const ref = tone(sr, 100, 1000);
  const mine = tone(sr, 300, 1100);
  const r = W.compare(mine, ref, sr);
  assert.ok(Math.abs(r.delayMs - 200) <= 20, '应报晚 200ms，实际 ' + r.delayMs);
  assert.ok(Math.abs(r.refVoicedMs - 900) <= 40);
  assert.ok(Math.abs(r.mineVoicedMs - 800) <= 40);
  assert.ok(r.durationRatio > 0.85 && r.durationRatio < 0.95);
});

test('compare：几乎无声的录音返回 null，不硬算', () => {
  const sr = 16000;
  const ref = tone(sr, 100, 900);
  const silent = new Float32Array(sr * 2);
  assert.equal(W.compare(silent, ref, sr), null);
});
