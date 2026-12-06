/*!
 * filler.js — 填充词与自我重复（零依赖 UMD）
 * 只数"转写里确实出现了的词"，并且把它们分成两类：
 *   1. 犹豫音（um / uh / er / hmm）：基本没有别的用法，出现就是填充；
 *   2. 话语标记（like / you know / basically / actually / sort of）：也可能是正常用词，
 *      所以只报数量 + 原文，让人自己回听判断，不直接扣分。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.FillerCore = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var HESITATIONS = ['um', 'uh', 'er', 'erm', 'ah', 'hmm', 'mm', 'mmm', 'eh'];
  var DISCOURSE = ['like', 'you know', 'i mean', 'basically', 'actually', 'sort of', 'kind of', 'well', 'right'];

  function tokenize(text) {
    return String(text || '')
      .toLowerCase()
      .replace(/[^a-z'\s]/g, ' ')
      .split(/\s+/)
      .filter(Boolean);
  }

  function countPhrase(tokens, phrase) {
    var parts = phrase.split(' ');
    if (parts.length === 1) return tokens.filter(function (t) { return t === phrase; }).length;
    var n = 0;
    for (var i = 0; i + parts.length <= tokens.length; i++) {
      var ok = true;
      for (var k = 0; k < parts.length; k++) if (tokens[i + k] !== parts[k]) { ok = false; break; }
      if (ok) n++;
    }
    return n;
  }

  /** 连续重复同一个词（"I I think" / "the the"）算一次卡壳 */
  function countStalls(tokens) {
    var stalls = [];
    for (var i = 1; i < tokens.length; i++) {
      if (tokens[i] === tokens[i - 1]) stalls.push(tokens[i]);
    }
    return stalls;
  }

  /**
   * @param {string} transcript 转写文本
   * @param {{durationSec?:number}} opts 有录音时长就额外给"每分钟次数"
   */
  function analyze(transcript, opts) {
    var o = opts || {};
    var tokens = tokenize(transcript);
    var hesitation = HESITATIONS.map(function (w) {
      return { word: w, count: countPhrase(tokens, w) };
    }).filter(function (x) { return x.count > 0; });
    var discourse = DISCOURSE.map(function (w) {
      return { word: w, count: countPhrase(tokens, w) };
    }).filter(function (x) { return x.count > 0; });
    var stalls = countStalls(tokens);
    var hesitationTotal = hesitation.reduce(function (a, b) { return a + b.count; }, 0);
    var discourseTotal = discourse.reduce(function (a, b) { return a + b.count; }, 0);
    var per100 = tokens.length ? Math.round((hesitationTotal / tokens.length) * 1000) / 10 : 0;
    var perMinute = o.durationSec && o.durationSec > 0
      ? Math.round((hesitationTotal / (o.durationSec / 60)) * 10) / 10
      : null;
    return {
      kind: 'filler',
      words: tokens.length,
      hesitation: hesitation,
      discourse: discourse,
      hesitationTotal: hesitationTotal,
      discourseTotal: discourseTotal,
      stalls: stalls,
      stallTotal: stalls.length,
      per100Words: per100,
      perMinute: perMinute
    };
  }

  return {
    HESITATIONS: HESITATIONS,
    DISCOURSE: DISCOURSE,
    tokenize: tokenize,
    analyze: analyze
  };
});
