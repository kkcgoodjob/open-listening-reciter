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
