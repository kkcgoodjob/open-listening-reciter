/*!
 * waveform.js — 波形缩略图（零依赖 UMD）
 * 只做一件事：把 PCM 压成 N 个桶的振幅包络，给字幕编辑器画图用。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.WaveformCore = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /**
   * @param {Float32Array|number[]} pcm
   * @param {number} buckets 桶数（= 画布像素宽度，一般 600–900）
   * @returns {{peaks:number[], bucketMs:number}} peaks 0..1
   */
  function peaks(pcm, buckets, sampleRate) {
    var n = pcm ? pcm.length : 0;
    var count = Math.max(1, Math.floor(buckets || 600));
    if (!n) return { peaks: new Array(count).fill(0), bucketMs: 0 };
    var size = Math.ceil(n / count);
    var out = new Array(count).fill(0);
    for (var b = 0; b < count; b++) {
      var from = b * size;
      var to = Math.min(n, from + size);
      var peak = 0;
      for (var i = from; i < to; i++) {
        var v = pcm[i] < 0 ? -pcm[i] : pcm[i];
        if (v > peak) peak = v;
      }
      out[b] = peak;
    }
    // 归一化到 0..1（有声段最多的那个桶记为 1），静音段保持 0
    var max = Math.max.apply(null, out);
    if (max > 0) out = out.map(function (v) { return Math.round((v / max) * 1000) / 1000; });
    return { peaks: out, bucketMs: sampleRate ? Math.round((size / sampleRate) * 1000) : 0 };
  }

  /** 把句子的起止秒数换成画布上的 x 范围（0..1 比例），越界自动裁到 [0,1] */
  function rangeToRatio(start, end, duration) {
    if (!duration || duration <= 0) return null;
    var a = Math.max(0, Math.min(1, (start || 0) / duration));
    var b = Math.max(0, Math.min(1, (end === null || end === undefined ? duration : end) / duration));
    if (b <= a) return null;
    return { from: a, to: b };
  }

  /** 相邻句子重叠/有空隙时给个提示（不自动改数据） */
  function checkRanges(items) {
    var issues = [];
    for (var i = 0; i < (items || []).length; i++) {
      var it = items[i];
      if (it.start === null || it.end === null) { issues.push({ no: it.no, type: 'missing' }); continue; }
      if (it.end <= it.start) issues.push({ no: it.no, type: 'reversed' });
      var next = items[i + 1];
      if (next && next.start !== null && it.end !== null) {
        if (next.start < it.end - 0.05) issues.push({ no: it.no, type: 'overlap' });
        else if (next.start - it.end > 1.5) issues.push({ no: it.no, type: 'gap' });
      }
    }
    return issues;
  }

  return { peaks: peaks, rangeToRatio: rangeToRatio, checkRanges: checkRanges };
});
