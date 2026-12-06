/*!
 * prosody.js — 语调曲线与 DTW 比对（零依赖 UMD）
 * 只做能算出来的量：自相关基频 F0 轮廓 + 半音空间的 DTW 距离。
 * 不判断"像不像母语者"，因为那需要参考音；没有参考音时只比较"你这次 vs 你上次"。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.ProsodyCore = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var DEFAULTS = { frameMs: 40, hopMs: 20, minHz: 70, maxHz: 400, rmsGate: 0.008, minCorr: 0.32 };

  function rmsOf(buf, from, len) {
    var sum = 0;
    for (var i = 0; i < len; i++) { var v = buf[from + i] || 0; sum += v * v; }
    return Math.sqrt(sum / Math.max(1, len));
  }

  function framePitch(buf, from, len, sr, minHz, maxHz, minCorr) {
    var lagMin = Math.max(2, Math.floor(sr / maxHz));
    var lagMax = Math.min(len - 2, Math.ceil(sr / minHz));
    if (lagMax <= lagMin) return null;
    var energy = 0;
    for (var i = 0; i < len; i++) energy += (buf[from + i] || 0) * (buf[from + i] || 0);
    if (energy <= 0) return null;
    var bestLag = -1, bestCorr = 0;
    for (var lag = lagMin; lag <= lagMax; lag++) {
      var corr = 0, e2 = 0;
      for (var k = 0; k + lag < len; k++) {
        var a = buf[from + k] || 0, b = buf[from + k + lag] || 0;
        corr += a * b; e2 += b * b;
      }
      var norm = corr / Math.sqrt(energy * (e2 || 1e-12));
      if (norm > bestCorr) { bestCorr = norm; bestLag = lag; }
    }
    if (bestLag < 0 || bestCorr < minCorr) return null;
    return { hz: sr / bestLag, corr: bestCorr };
  }

  function medianFilter(values, win) {
    var w = win || 3, half = Math.floor(w / 2);
    return values.map(function (v, i) {
      if (v === null) return null;
      var seg = [];
      for (var k = i - half; k <= i + half; k++) {
        var x = values[k];
        if (x !== null && x !== undefined) seg.push(x);
      }
      if (!seg.length) return v;
      seg.sort(function (a, b) { return a - b; });
      return seg[Math.floor(seg.length / 2)];
    });
  }

  /**
   * @param {Float32Array|number[]} samples mono PCM，-1..1
   * @returns {{points: Array<{t:number, hz:number|null}>, voicedCount:number}}
   */
  function extractContour(samples, sampleRate, opts) {
    var o = Object.assign({}, DEFAULTS, opts || {});
    var frame = Math.max(64, Math.round(sampleRate * o.frameMs / 1000));
    var hop = Math.max(32, Math.round(sampleRate * o.hopMs / 1000));
    var points = [];
    for (var start = 0; start + frame <= samples.length; start += hop) {
      var rms = rmsOf(samples, start, frame);
      var pitch = rms < o.rmsGate ? null : framePitch(samples, start, frame, sampleRate, o.minHz, o.maxHz, o.minCorr);
      points.push({ t: start / sampleRate, hz: pitch ? Math.round(pitch.hz * 10) / 10 : null });
    }
    var hzList = medianFilter(points.map(function (p) { return p.hz; })).map(function (v) {
      return v === null ? null : Math.round(v * 10) / 10;
    });
    points = points.map(function (p, i) { return { t: Math.round(p.t * 1000) / 1000, hz: hzList[i] }; });
    return { points: points, voicedCount: hzList.filter(function (v) { return v !== null; }).length };
  }

  /** 取有声段，等间隔重采样成 n 个点；不足 3 个有声帧返回 null */
  function resample(contour, n) {
    var voiced = (contour && contour.points ? contour.points : contour || []).filter(function (p) { return p.hz !== null && p.hz > 0; });
    if (voiced.length < 3) return null;
    var out = [];
    var count = n || 24;
    for (var i = 0; i < count; i++) {
      var pos = (i / (count - 1)) * (voiced.length - 1);
      var lo = Math.floor(pos), hi = Math.min(voiced.length - 1, lo + 1);
      var frac = pos - lo;
      out.push(voiced[lo].hz * (1 - frac) + voiced[hi].hz * frac);
    }
    return out;
  }

  /** 转半音并减去自身均值：只留形状，去掉男女声整体高低差 */
  function toSemitones(values) {
    if (!values || !values.length) return null;
    var semis = values.map(function (hz) { return 12 * Math.log(hz / 100) / Math.LN2; });
    var mean = semis.reduce(function (a, b) { return a + b; }, 0) / semis.length;
    return semis.map(function (v) { return v - mean; });
  }

  /** DTW 平均代价 → 0..1 相似度（1 = 形状一致） */
  function compare(curveA, curveB) {
    var a = toSemitones(curveA), b = toSemitones(curveB);
    if (!a || !b) return null;
    var n = a.length, m = b.length;
    var prev = new Array(m + 1).fill(Infinity);
    prev[0] = 0;
    for (var i = 1; i <= n; i++) {
      var cur = new Array(m + 1).fill(Infinity);
      cur[0] = Infinity;
      for (var j = 1; j <= m; j++) {
        var cost = Math.abs(a[i - 1] - b[j - 1]);
        cur[j] = cost + Math.min(prev[j], cur[j - 1], prev[j - 1]);
      }
      prev = cur;
    }
    var meanCost = prev[m] / (n + m);
    var similarity = Math.max(0, Math.min(1, 1 - meanCost / 4));
    return {
      similarity: Math.round(similarity * 1000) / 1000,
      meanCost: Math.round(meanCost * 100) / 100,
      points: { a: a.length, b: b.length }
    };
  }

  /** 句尾是否下坠：最后 25% 相对前 75% 的半音差（负 = 下坠） */
  function summarize(curve) {
    var semis = toSemitones(curve);
    if (!semis || semis.length < 4) return null;
    var cut = Math.floor(semis.length * 0.75);
    var head = semis.slice(0, cut), tail = semis.slice(cut);
    var avg = function (arr) { return arr.reduce(function (x, y) { return x + y; }, 0) / arr.length; };
    var drop = avg(tail) - avg(head);
    var min = Math.min.apply(null, semis), max = Math.max.apply(null, semis);
    return {
      tailDrop: Math.round(drop * 10) / 10,
      range: Math.round((max - min) * 10) / 10,
      trend: drop < -0.8 ? 'falling' : (drop > 0.8 ? 'rising' : 'flat')
    };
  }

  return {
    DEFAULTS: DEFAULTS,
    extractContour: extractContour,
    resample: resample,
    toSemitones: toSemitones,
    compare: compare,
    summarize: summarize
  };
});
