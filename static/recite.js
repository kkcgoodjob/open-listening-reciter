/*!
 * recite.js — 全文背诵完成度（零依赖 UMD）
 * 浏览器挂 window.ReciteCore，Node 下 require 供测试。
 *
 * 思路：把整篇的每句拆成词，按顺序拼成一条参考词流；
 * 转写出来的词流跟它做一次词级对齐，就能算出
 * "哪一句背下来了 / 哪一句卡壳 / 哪一句根本没背"。
 * 对齐本身是单调的，所以语序错乱会体现成"漏一个 + 多一个"，
 * 不需要额外再做顺序打分。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.ReciteCore = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var OK_RATE = 0.8;      // 单句命中 80% 以上算背下来了
  var PARTIAL_RATE = 0.4; // 40% 以上算卡壳

  function tokenize(text) {
    return String(text || '')
      .toLowerCase()
      .replace(/[\u2018\u2019]/g, "'")
      .replace(/[^a-z0-9'\s]/g, ' ')
      .split(/\s+/)
      .map(function (w) { return w.replace(/^'+|'+$/g, ''); })
      .filter(Boolean);
  }

  /** 词级 Levenshtein 对齐，返回每个参考词是否被说中 */
  function matchRef(refTokens, hypTokens) {
    var n = refTokens.length, m = hypTokens.length;
    var dp = [];
    for (var i = 0; i <= n; i++) { dp.push(new Array(m + 1).fill(0)); dp[i][0] = i; }
    for (var j = 0; j <= m; j++) dp[0][j] = j;
    for (i = 1; i <= n; i++) {
      for (j = 1; j <= m; j++) {
        if (refTokens[i - 1] === hypTokens[j - 1]) dp[i][j] = dp[i - 1][j - 1];
        else dp[i][j] = Math.min(dp[i - 1][j - 1] + 1, dp[i - 1][j] + 1, dp[i][j - 1] + 1);
      }
    }
    var matched = new Array(n).fill(false);
    i = n; j = m;
    while (i > 0 && j > 0) {
      if (refTokens[i - 1] === hypTokens[j - 1] && dp[i][j] === dp[i - 1][j - 1]) {
        matched[i - 1] = true;
        i--; j--;
      } else if (dp[i][j] === dp[i - 1][j - 1] + 1) { i--; j--; }
      else if (dp[i][j] === dp[i - 1][j] + 1) { i--; }
      else { j--; }
    }
    return { matched: matched, distance: dp[n][m] };
  }

  /**
   * sentences: 原文逐句字符串数组
   * transcript: 整段背诵的转写文本
   * 返回 { completion, words:{total,matched}, sentences:[...], missedWords:[...] }
   */
  function evaluate(input) {
    var sentences = (input && input.sentences) || [];
    var transcript = (input && input.transcript) || '';
    var refTokens = [];
    var ranges = [];
    sentences.forEach(function (s, idx) {
      var toks = tokenize(s);
      ranges.push({ no: idx + 1, en: s, start: refTokens.length, length: toks.length });
      refTokens = refTokens.concat(toks);
    });
    var hypTokens = tokenize(transcript);
    var res = matchRef(refTokens, hypTokens);
    var matchedTotal = res.matched.filter(Boolean).length;

    var missedWords = [];
    var rows = ranges.map(function (r) {
      var matched = 0;
      for (var k = r.start; k < r.start + r.length; k++) {
        if (res.matched[k]) matched += 1;
        else if (missedWords.length < 24 && refTokens[k]) missedWords.push(refTokens[k]);
      }
      var hitRate = r.length ? matched / r.length : 0;
      var status = hitRate >= OK_RATE ? 'ok' : (hitRate >= PARTIAL_RATE ? 'partial' : 'miss');
      return {
        no: r.no,
        en: r.en,
        total: r.length,
        matched: matched,
        hitRate: Math.round(hitRate * 100) / 100,
        status: status
      };
    });

    var completion = refTokens.length ? Math.round((matchedTotal / refTokens.length) * 1000) / 1000 : 0;
    var okCount = rows.filter(function (r) { return r.status === 'ok'; }).length;
    return {
      kind: 'recite',
      completion: completion,
      words: { total: refTokens.length, matched: matchedTotal },
      sentences: rows,
      okCount: okCount,
      partialCount: rows.filter(function (r) { return r.status === 'partial'; }).length,
      missCount: rows.filter(function (r) { return r.status === 'miss'; }).length,
      missedWords: missedWords
    };
  }

  return {
    OK_RATE: OK_RATE,
    PARTIAL_RATE: PARTIAL_RATE,
    tokenize: tokenize,
    evaluate: evaluate
  };
});
