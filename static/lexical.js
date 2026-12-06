/*!
 * lexical.js — 词汇量与输入输出比（零依赖 UMD）
 * 两个都能从文本直接算、不需要任何猜测的指标：
 *   - 唯一词汇率（type-token ratio）：说话时翻来覆去只用同一个词，比值会很低；
 *   - 输入输出比：复述输出的词数 / 原句词数，衡量"你是把整句搬出来还是只拎了几个词"。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.LexicalCore = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var FUNCTION_WORDS = ('a an the and or but if of to in on at for with from by as is are was were be been ' +
    'it its this that these those i you he she we they me him her us them my your his our their ' +
    'do does did have has had not no so than then there here').split(' ');

  function tokenize(text) {
    return String(text || '')
      .toLowerCase()
      .replace(/[^a-z0-9'\s]/g, ' ')
      .split(/\s+/)
      .map(function (w) { return w.replace(/^'+|'+$/g, ''); })
      .filter(Boolean);
  }

  /** 唯一词汇：total 词数 / unique 不同词数 / ttr 比值（0–1，保留两位） */
  function analyze(text) {
    var tokens = tokenize(text);
    var set = {};
    tokens.forEach(function (t) { set[t] = true; });
    var unique = Object.keys(set).length;
    return {
      kind: 'lexical',
      total: tokens.length,
      unique: unique,
      ttr: tokens.length ? Math.round((unique / tokens.length) * 100) / 100 : 0,
      contentWords: tokens.filter(function (t) { return FUNCTION_WORDS.indexOf(t) === -1; }).length
    };
  }

  /**
   * 输入输出比：outputWords 是你复述里说出来的词数，inputWords 是原句词数。
   * 只有两边都有数才算，缺一边返回 null（不瞎给比例）。
   */
  function ioRatio(inputWords, outputWords) {
    if (typeof inputWords !== 'number' || typeof outputWords !== 'number') return null;
    if (inputWords <= 0) return null;
    var ratio = outputWords / inputWords;
    return {
      kind: 'ioRatio',
      inputWords: inputWords,
      outputWords: outputWords,
      ratio: Math.round(ratio * 100) / 100,
      percent: Math.round(ratio * 100),
      verdict: ratio < 0.6 ? 'paraphrase' : ratio > 1.3 ? 'overlong' : 'close'
    };
  }

  return {
    FUNCTION_WORDS: FUNCTION_WORDS,
    tokenize: tokenize,
    analyze: analyze,
    ioRatio: ioRatio
  };
});
