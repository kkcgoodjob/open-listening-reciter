/**
 * speech.js — 同速复述量化内核（Open Listening Reciter）
 *
 * 只做一件事：把你的录音和原句对比，算出「你快了还是慢了、中间停了几次、起句犹豫了多久」。
 * 不依赖语音识别，纯信号处理，离线可用；有 whisper 时可以再叠词级比对。
 *
 * 输入是单声道 PCM（AudioBuffer.getChannelData(0)），输出是可直接上屏的指标。
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.SpeechCore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

  /** 按帧算 RMS 能量包络 */
  function buildEnvelope(pcm, sampleRate, frameMs) {
    frameMs = frameMs || 20;
    var hop = Math.max(1, Math.round(sampleRate * frameMs / 1000));
    var frames = Math.floor(pcm.length / hop);
    var env = new Float32Array(frames);
    for (var i = 0; i < frames; i++) {
      var sum = 0, base = i * hop;
      for (var j = 0; j < hop; j++) {
        var v = pcm[base + j] || 0;
        sum += v * v;
      }
      env[i] = Math.sqrt(sum / hop);
    }
    return { env: env, frameMs: frameMs };
  }

  function percentile(values, p) {
    if (!values.length) return 0;
    var arr = Array.prototype.slice.call(values).sort(function (a, b) { return a - b; });
    var idx = clamp(Math.round((arr.length - 1) * p), 0, arr.length - 1);
    return arr[idx];
  }

  /**
   * 从能量包络里切出「说话段」和「停顿」
   * @param {Float32Array} env
   * @param {number} frameMs
   * @param {{minGapMs?:number, minPauseMs?:number, minSpeechMs?:number}} [opts]
   */
  function analyzeEnvelope(env, frameMs, opts) {
    opts = opts || {};
    var minGapMs = opts.minGapMs || 150;      // 小于这个的词间空隙不算停顿
    var minPauseMs = opts.minPauseMs || 300;  // 超过这个才算一次"卡住"
    var minSpeechMs = opts.minSpeechMs || 100;

    // 噪声底取低分位（整段几乎都在说话时，20% 分位会取到人声本身，导致切不出句子）
    var noise = percentile(env, 0.1);
    var peak = percentile(env, 0.95);
    var thr = Math.max(noise * 2.2, peak * 0.12, 0.003);
    // 兜底：阈值不能高过峰值的一半，否则全程说话也会被判成"没开口"
    if (peak > 0) thr = Math.min(thr, peak * 0.5);

    var isSpeech = new Uint8Array(env.length);
    for (var i = 0; i < env.length; i++) isSpeech[i] = env[i] > thr ? 1 : 0;

    // 把词间短空隙并回说话段，避免每个词都被切碎
    var gapFrames = Math.round(minGapMs / frameMs);
    for (i = 0; i < env.length; i++) {
      if (isSpeech[i]) continue;
      var run = 0, k = i;
      while (k < env.length && !isSpeech[k]) { run++; k++; }
      if (run < gapFrames && i > 0 && k < env.length) {
        for (var m = i; m < k; m++) isSpeech[m] = 1;
      }
      i = k - 1;
    }

    var segments = [], cur = -1;
    for (i = 0; i < env.length; i++) {
      if (isSpeech[i] && cur === -1) cur = i;
      if (!isSpeech[i] && cur !== -1) {
        segments.push({ startMs: cur * frameMs, endMs: i * frameMs });
        cur = -1;
      }
    }
    if (cur !== -1) segments.push({ startMs: cur * frameMs, endMs: env.length * frameMs });
    segments = segments.filter(function (s) { return s.endMs - s.startMs >= minSpeechMs; });

    var speechMs = 0;
    segments.forEach(function (s) { speechMs += s.endMs - s.startMs; });

    var pauses = [];
    for (i = 1; i < segments.length; i++) {
      var dur = segments[i].startMs - segments[i - 1].endMs;
      if (dur >= minPauseMs) {
        pauses.push({ startMs: segments[i - 1].endMs, endMs: segments[i].startMs, durMs: dur });
      }
    }
    var pauseTotalMs = pauses.reduce(function (a, p) { return a + p.durMs; }, 0);
    var longestPauseMs = pauses.reduce(function (a, p) { return Math.max(a, p.durMs); }, 0);

    return {
      durationMs: env.length * frameMs,
      segments: segments,
      speechMs: speechMs,
      startMs: segments.length ? segments[0].startMs : 0,
      endMs: segments.length ? segments[segments.length - 1].endMs : 0,
      spanMs: segments.length ? segments[segments.length - 1].endMs - segments[0].startMs : 0,
      pauses: pauses,
      pauseTotalMs: pauseTotalMs,
      longestPauseMs: longestPauseMs,
      threshold: thr,
    };
  }

  function fmtSec(ms) { return (ms / 1000).toFixed(1) + 's'; }

  /**
   * 复述/背诵量化：和你这句的原声时长、词数比
   * @param {Float32Array} pcm 单声道样本
   * @param {number} sampleRate
   * @param {{durationMs?:number, words?:number}} [ref] 原句时长与词数；缺省也能算停顿和起句延迟
   */
  function measureRecitation(pcm, sampleRate, ref) {
    ref = ref || {};
    var built = buildEnvelope(pcm, sampleRate, 20);
    var a = analyzeEnvelope(built.env, built.frameMs);

    var spanMs = a.spanMs;
    var ratio = (ref.durationMs && spanMs > 0) ? spanMs / ref.durationMs : null;
    var speechSec = a.speechMs / 1000;
    var wpm = (ref.words && speechSec > 0.5) ? Math.round(ref.words / (speechSec / 60)) : null;
    var refWpm = (ref.words && ref.durationMs) ? Math.round(ref.words / (ref.durationMs / 60000)) : null;

    var timeScore = ratio === null ? null : clamp(100 - Math.abs(ratio - 1) * 250, 0, 100);
    var pauseScore = clamp(100 - a.pauses.length * 10 - (a.longestPauseMs > 800 ? 10 : 0), 0, 100);
    var startScore = clamp(100 - a.startMs / 15, 0, 100);

    var score = Math.round(timeScore === null
      ? 0.7 * pauseScore + 0.3 * startScore
      : 0.5 * timeScore + 0.35 * pauseScore + 0.15 * startScore);

    var advice = [];
    if (ratio !== null) {
      if (ratio > 1.05) advice.push('比原声慢 ' + Math.round((ratio - 1) * 100) + '%，先压住语速再逐词咬准');
      else if (ratio < 0.95) advice.push('比原声快 ' + Math.round((1 - ratio) * 100) + '%，小心吞音和连读糊在一起');
      else advice.push('时长贴合原声，节奏已经跟上了');
    }
    if (a.pauses.length) {
      advice.push('中间停 ' + a.pauses.length + ' 次（共 ' + fmtSec(a.pauseTotalMs) + '，最长 ' + fmtSec(a.longestPauseMs) + '），多是忘词');
    } else if (spanMs > 0) {
      advice.push('全程没有明显卡顿');
    }
    if (a.startMs > 800) advice.push('起句犹豫 ' + fmtSec(a.startMs) + '，开口前先把第一意群想好');

    var level = score >= 85 ? 'smooth' : (score >= 70 ? 'close' : 'rough');

    return {
      score: score,
      level: level,
      durationMs: a.durationMs,
      spanMs: spanMs,
      speechMs: a.speechMs,
      ratio: ratio,
      wpm: wpm,
      refWpm: refWpm,
      startMs: a.startMs,
      pauses: a.pauses,
      pauseCount: a.pauses.length,
      pauseTotalMs: a.pauseTotalMs,
      longestPauseMs: a.longestPauseMs,
      segments: a.segments,
      advice: advice,
    };
  }

  /**
   * 把整篇每句的复述战绩压成一条时间轴
   * @param {Array<{idx:number, score?:number, ratio?:number, wpm?:number, pauseCount?:number}>} points
   */
  function summarizeTimeline(points) {
    var bars = (points || []).map(function (p) {
      var has = typeof p.score === 'number' && isFinite(p.score);
      var score = has ? Math.max(0, Math.min(100, Math.round(p.score))) : null;
      return {
        idx: p.idx,
        score: score,
        level: score === null ? 'empty' : (score >= 85 ? 'smooth' : (score >= 70 ? 'close' : 'rough')),
        ratio: (p.ratio === undefined ? null : p.ratio),
        wpm: (p.wpm === undefined ? null : p.wpm),
        pauseCount: p.pauseCount || 0,
      };
    });
    var scored = bars.filter(function (b) { return b.score !== null; });
    var avg = scored.length
      ? Math.round(scored.reduce(function (a, b) { return a + b.score; }, 0) / scored.length)
      : null;
    var worst = null, best = null;
    scored.forEach(function (b) {
      if (!worst || b.score < worst.score) worst = { idx: b.idx, score: b.score };
      if (!best || b.score > best.score) best = { idx: b.idx, score: b.score };
    });
    return {
      bars: bars,
      covered: scored.length,
      total: bars.length,
      avg: avg,
      worst: worst,
      best: best,
      passCount: scored.filter(function (b) { return b.score >= 85; }).length,
    };
  }

  return {
    buildEnvelope: buildEnvelope,
    analyzeEnvelope: analyzeEnvelope,
    measureRecitation: measureRecitation,
    summarizeTimeline: summarizeTimeline,
    percentile: percentile,
  };
});
