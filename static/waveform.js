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

  /**
   * 按固定时长切桶的能量包络（默认 20ms 一桶），给"起声点/有声段"这类测量用。
   * 和 peaks() 的区别：peaks 为了画图会按像素宽度切桶并归一化到 1；
   * 这个按时长切、保留真实毫秒数，两个文件之间才可比。
   *
   * @returns {{peaks:number[], bucketMs:number, durationMs:number}}
   */
  function envelope(pcm, sampleRate, bucketMs) {
    var sr = sampleRate || 16000;
    var step = Math.max(1, Math.round((bucketMs || 20) * sr / 1000));
    var n = pcm ? pcm.length : 0;
    if (!n) return { peaks: [], bucketMs: bucketMs || 20, durationMs: 0 };
    var count = Math.ceil(n / step);
    var out = new Array(count).fill(0);
    for (var b = 0; b < count; b++) {
      var from = b * step;
      var to = Math.min(n, from + step);
      var peak = 0;
      for (var i = from; i < to; i++) {
        var v = pcm[i] < 0 ? -pcm[i] : pcm[i];
        if (v > peak) peak = v;
      }
      out[b] = peak;
    }
    return { peaks: out, bucketMs: (step / sr) * 1000, durationMs: (n / sr) * 1000 };
  }

  /** 第一个超过"最大峰值 × ratio"的桶的毫秒数；整段太轻就返回 null */
  function onsetMs(env, ratio) {
    if (!env || !env.peaks || !env.peaks.length) return null;
    var max = Math.max.apply(null, env.peaks);
    if (!(max > 0)) return null;
    var th = max * (ratio == null ? 0.15 : ratio);
    for (var i = 0; i < env.peaks.length; i++) {
      if (env.peaks[i] >= th) return Math.round(i * env.bucketMs);
    }
    return null;
  }

  /** 最后一个还超过阈值的桶的毫秒数（有声段末端） */
  function offsetMs(env, ratio) {
    if (!env || !env.peaks || !env.peaks.length) return null;
    var max = Math.max.apply(null, env.peaks);
    if (!(max > 0)) return null;
    var th = max * (ratio == null ? 0.15 : ratio);
    for (var i = env.peaks.length - 1; i >= 0; i--) {
      if (env.peaks[i] >= th) return Math.round((i + 1) * env.bucketMs);
    }
    return null;
  }

  /**
   * 双轨对比：原声 vs 我的。
   *
   * 只报三个能量出来的数：起声点差（晚/早多少毫秒）、有声段长度差、有声段长度比。
   * 不做音素或发音判断——"像不像"这件事这里不测。
   *
   * @param {Float32Array|number[]} mine 我的录音 PCM
   * @param {Float32Array|number[]} ref 原声 PCM
   * @returns {{refMs, mineMs, delayMs, refVoicedMs, mineVoicedMs, durationDiffMs, durationRatio}|null}
   */
  function compare(mine, ref, sampleRate) {
    var a = envelope(mine, sampleRate, 20);
    var b = envelope(ref, sampleRate, 20);
    var aOn = onsetMs(a);
    var bOn = onsetMs(b);
    if (aOn === null || bOn === null) return null;
    var aOff = offsetMs(a);
    var bOff = offsetMs(b);
    var mineVoiced = aOff === null ? null : Math.max(0, aOff - aOn);
    var refVoiced = bOff === null ? null : Math.max(0, bOff - bOn);
    return {
      refMs: bOn,
      mineMs: aOn,
      delayMs: aOn - bOn,
      refVoicedMs: refVoiced,
      mineVoicedMs: mineVoiced,
      durationDiffMs: (mineVoiced !== null && refVoiced !== null) ? mineVoiced - refVoiced : null,
      durationRatio: (mineVoiced !== null && refVoiced) ? Math.round((mineVoiced / refVoiced) * 1000) / 1000 : null
    };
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

  return {
    peaks: peaks,
    rangeToRatio: rangeToRatio,
    checkRanges: checkRanges,
    envelope: envelope,
    onsetMs: onsetMs,
    offsetMs: offsetMs,
    compare: compare
  };
});
