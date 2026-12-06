/**
 * align.js — 文本对齐内核（Open Listening Reciter）
 *
 * 把「用户写的」和「标准原文」对齐，算差异、给分类。
 * 听写 / 默写 / 背诵检查 / 复述转写后的文本比对，全部走这一份，
 * 避免每个功能各写一套阈值。
 *
 * 无依赖，浏览器直接 <script> 引入即可，同时兼容 CommonJS 供测试使用。
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.AlignCore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  // ---------- 缩写展开 ----------
  // 原文是 don't，用户写 do not，不展开会被判成 1 个替换
  var CONTRACTIONS = {
    "don't": 'do not', "doesn't": 'does not', "didn't": 'did not',
    "isn't": 'is not', "aren't": 'are not', "wasn't": 'was not', "weren't": 'were not',
    "can't": 'cannot', "couldn't": 'could not', "won't": 'will not',
    "wouldn't": 'would not', "shouldn't": 'should not', "mustn't": 'must not',
    "haven't": 'have not', "hasn't": 'has not', "hadn't": 'had not',
    "i'm": 'i am', "it's": 'it is', "that's": 'that is', "there's": 'there is',
    "here's": 'here is', "what's": 'what is', "let's": 'let us',
    "he's": 'he is', "she's": 'she is', "you're": 'you are',
    "we're": 'we are', "they're": 'they are',
    "i've": 'i have', "we've": 'we have', "they've": 'they have', "you've": 'you have',
    "i'll": 'i will', "we'll": 'we will', "they'll": 'they will',
    "you'll": 'you will', "he'll": 'he will', "she'll": 'she will',
    "i'd": 'i would', "you'd": 'you would', "we'd": 'we would', "they'd": 'they would',
  };

  // ---------- 数字转英文 ----------
  // 原文 "3 years"，用户写 "three years"，不转换就是 1 个替换
  var ONES = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine',
    'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
  var TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];

  function intToWords(num) {
    if (num < 20) return ONES[num];
    if (num < 100) {
      var t = Math.floor(num / 10), o = num % 10;
      return o === 0 ? TENS[t] : TENS[t] + ' ' + ONES[o];
    }
    if (num < 1000) {
      var h = Math.floor(num / 100), rest = num % 100;
      return rest === 0 ? ONES[h] + ' hundred' : ONES[h] + ' hundred ' + intToWords(rest);
    }
    if (num < 1000000) {
      var th = Math.floor(num / 1000), r2 = num % 1000;
      return r2 === 0 ? intToWords(th) + ' thousand' : intToWords(th) + ' thousand ' + intToWords(r2);
    }
    return String(num).split('').map(function (d) { return ONES[Number(d)]; }).join(' ');
  }

  function numberToWords(input) {
    var raw = String(input).trim();
    if (/^\d+[.,]\d+$/.test(raw)) {
      var parts = raw.split(/[.,]/);
      return intToWords(Number(parts[0])) + ' point ' +
        parts[1].split('').map(function (d) { return ONES[Number(d)]; }).join(' ');
    }
    var n = Number(raw.replace(/,/g, ''));
    if (!isFinite(n)) return raw;
    return intToWords(Math.trunc(Math.abs(n)));
  }

  /**
   * 单个词条规范化：返回 0~n 个规范词（缩写会展开成多个）
   * 例："don't" -> ["do","not"]；"3" -> ["three"]；"well-known" -> ["well","known"]
   */
  function expandToken(raw) {
    var s = String(raw).toLowerCase()
      .replace(/[\u2018\u2019\u02bc\u0060\u00b4]/g, "'")   // 弯引号 -> 直撇号
      .replace(/[\u2010-\u2015]/g, '-');                    // 各种破折号 -> 连字符

    // 缩写展开（必须在去撇号之前）
    if (CONTRACTIONS[s]) s = CONTRACTIONS[s];
    else s = s.replace(/'/g, '');                           // 未收录缩写：去撇号；所有格 Tom's -> toms

    // 数字 -> 英文
    s = s.replace(/\d+(?:[.,]\d+)?/g, function (m) { return ' ' + numberToWords(m) + ' '; });

    // 连字符当分隔、其余非字母数字去掉
    s = s.replace(/-/g, ' ').replace(/[^a-z0-9\s]/g, ' ');

    return s.split(/\s+/).filter(Boolean);
  }

  /**
   * 规范化整段文本，返回 { tokens, display }
   * tokens  用于比较
   * display 用于渲染（尽量保留原始大小写与标点）
   */
  function analyze(text) {
    var rawTokens = String(text == null ? '' : text).trim().split(/\s+/).filter(Boolean);
    var tokens = [];
    var display = [];
    for (var i = 0; i < rawTokens.length; i++) {
      var parts = expandToken(rawTokens[i]);
      for (var k = 0; k < parts.length; k++) {
        tokens.push(parts[k]);
        // 一个原始词展开成多个时（don't/3/well-known），显示规范化后的词，避免重复渲染
        display.push(parts.length === 1 ? rawTokens[i] : parts[k]);
      }
    }
    return { tokens: tokens, display: display };
  }

  /**
   * 词级编辑距离，只用于判断"两个词像不像"（拼错 vs 写成了别的词）
   */
  function wordDistance(a, b) {
    var s = a || '', t = b || '';
    if (s === t) return 0;
    var n = s.length, m = t.length;
    if (n === 0) return m;
    if (m === 0) return n;
    var prev = new Array(m + 1), cur = new Array(m + 1);
    for (var j = 0; j <= m; j++) prev[j] = j;
    for (var i = 1; i <= n; i++) {
      cur[0] = i;
      for (j = 1; j <= m; j++) {
        var cost = s[i - 1] === t[j - 1] ? 0 : 1;
        cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
      }
      var tmp = prev; prev = cur; cur = tmp;
    }
    return prev[m];
  }

  // 功能词：漏掉通常意味着连读/弱读没听出来，不是"不认识"
  var FUNCTION_WORDS = {};
  ('a an the of to and or but in on at for with as is are was were be been being am that this these those ' +
    'it its he she they we you i his her their our your my me him them us do does did have has had not no so ' +
    'if then than from by about into over after before up down out off will would can could should may might ' +
    'must there here what which who when where how why').split(' ').forEach(function (w) { FUNCTION_WORDS[w] = 1; });

  /**
   * 最小编辑对齐（带回溯）
   * op.type: ok 相同 / sub 替换 / miss 漏词 / extra 多词
   */
  function alignTokens(refTokens, hypTokens, refDisplay, hypDisplay) {
    var n = refTokens.length, m = hypTokens.length;
    var dp = [];
    for (var i = 0; i <= n; i++) {
      dp.push(new Array(m + 1).fill(0));
      dp[i][0] = i;
    }
    for (var j = 0; j <= m; j++) dp[0][j] = j;

    for (i = 1; i <= n; i++) {
      for (j = 1; j <= m; j++) {
        if (refTokens[i - 1] === hypTokens[j - 1]) dp[i][j] = dp[i - 1][j - 1];
        else dp[i][j] = Math.min(dp[i - 1][j - 1] + 1, dp[i - 1][j] + 1, dp[i][j - 1] + 1);
      }
    }

    var ops = [];
    i = n; j = m;
    while (i > 0 || j > 0) {
      if (i > 0 && j > 0 && refTokens[i - 1] === hypTokens[j - 1] && dp[i][j] === dp[i - 1][j - 1]) {
        ops.push({ type: 'ok', text: refDisplay[i - 1], ref: refTokens[i - 1], hyp: hypTokens[j - 1] });
        i--; j--;
      } else if (i > 0 && j > 0 && dp[i][j] === dp[i - 1][j - 1] + 1) {
        ops.push({ type: 'sub', text: refDisplay[i - 1], ref: refTokens[i - 1], hyp: hypTokens[j - 1], userText: hypDisplay[j - 1] });
        i--; j--;
      } else if (i > 0 && dp[i][j] === dp[i - 1][j] + 1) {
        ops.push({ type: 'miss', text: refDisplay[i - 1], ref: refTokens[i - 1] });
        i--;
      } else {
        ops.push({ type: 'extra', text: hypDisplay[j - 1], hyp: hypTokens[j - 1] });
        j--;
      }
    }
    ops.reverse();
    return { ops: ops, distance: dp[n][m], refLength: n, hypLength: m };
  }

  /** 最长公共子序列长度，用于"词都对但顺序串了"的判断 */
  function lcsLength(a, b) {
    var n = a.length, m = b.length;
    if (!n || !m) return 0;
    var prev = new Array(m + 1).fill(0), cur = new Array(m + 1).fill(0);
    for (var i = 1; i <= n; i++) {
      for (var j = 1; j <= m; j++) {
        cur[j] = a[i - 1] === b[j - 1] ? prev[j - 1] + 1 : Math.max(prev[j], cur[j - 1]);
      }
      var t = prev; prev = cur; cur = t;
    }
    return prev[m];
  }

  /** 两段文本共有的词数（按多重集合计），用于给语序一致性做分母 */
  function commonTokenCount(a, b) {
    var bag = Object.create(null);
    a.forEach(function (w) { bag[w] = (bag[w] || 0) + 1; });
    var common = 0;
    b.forEach(function (w) {
      if (bag[w] > 0) { bag[w]--; common++; }
    });
    return common;
  }

  /** 错误分类：weak 弱读漏词 / missing 实词漏写 / extra 多词 / spelling 拼错 / wrongWord 写成别的词 */
  function classify(ops) {
    var counts = { weak: 0, missing: 0, extra: 0, spelling: 0, wrongWord: 0 };
    ops.forEach(function (op) {
      if (op.type === 'ok') return;
      if (op.type === 'miss') counts[FUNCTION_WORDS[op.ref] ? 'weak' : 'missing']++;
      else if (op.type === 'extra') counts.extra++;
      else if (op.type === 'sub') counts[wordDistance(op.ref, op.hyp) <= 2 ? 'spelling' : 'wrongWord']++;
    });
    return counts;
  }

  /**
   * 连读/弱读嫌疑点：用户漏掉的"功能词"（the / of / a / to ...）。
   * 只做提示，不做发音判断——漏听虚词通常意味着那里的连读、弱读没抓住。
   * @param {Array} ops diffText().result
   * @returns {Array<{word:string, index:number}>} index 是它在原文里的词序号（从 0 开始）
   */
  function weakMissing(ops) {
    var out = [];
    var refIdx = -1;
    (ops || []).forEach(function (op) {
      if (op.type === 'extra') return;      // 多写的词不占原文位置
      refIdx += 1;
      if (op.type === 'miss' && FUNCTION_WORDS[String(op.ref).toLowerCase()]) {
        out.push({ word: op.ref, index: refIdx });
      }
    });
    return out;
  }

  /**
   * 主入口：对齐一段文本
   * @param {string} reference 标准原文
   * @param {string} attempt   用户输入
   * @returns {{result:Array, accuracy:number, wer:number, orderConsistency:number,
   *            exact:boolean, counts:object, refLength:number, hypLength:number}}
   */
  function diffText(reference, attempt) {
    var ref = analyze(reference);
    var hyp = analyze(attempt);
    var aligned = alignTokens(ref.tokens, hyp.tokens, ref.display, hyp.display);
    var refLength = ref.tokens.length;
    var distance = aligned.distance;

    var wer = refLength === 0 ? (hyp.tokens.length === 0 ? 0 : 1) : distance / refLength;
    var accuracy = Math.max(0, Math.min(100, Math.round((1 - wer) * 100)));
    // 语序一致性：只看两句话都有的词，它们的先后顺序是否被打乱。
    // 分母用"共有词数"而不是原文词数，否则少写几个词就会被误判成语序乱。
    var common = commonTokenCount(ref.tokens, hyp.tokens);
    var orderConsistency = common === 0 ? 1 : Math.min(1, lcsLength(ref.tokens, hyp.tokens) / common);

    return {
      result: aligned.ops,
      accuracy: accuracy,
      wer: wer,
      orderConsistency: orderConsistency,
      exact: distance === 0 && hyp.tokens.length === refLength,
      counts: classify(aligned.ops),
      refLength: refLength,
      hypLength: hyp.tokens.length,
    };
  }

  /**
   * 多句汇总：逐句默写 / 整篇背诵检查用
   * @param {Array<{id?:any, ref:string, hyp:string}>} pairs
   */
  function diffSentences(pairs) {
    var totalRef = 0, totalDist = 0, exactCount = 0;
    var counts = { weak: 0, missing: 0, extra: 0, spelling: 0, wrongWord: 0 };
    var sentences = pairs.map(function (p) {
      var d = diffText(p.ref, p.hyp);
      totalRef += d.refLength;
      totalDist += Math.round(d.wer * d.refLength);
      if (d.exact) exactCount++;
      Object.keys(counts).forEach(function (k) { counts[k] += d.counts[k]; });
      return { id: p.id, accuracy: d.accuracy, exact: d.exact, counts: d.counts, result: d.result };
    });
    return {
      sentences: sentences,
      sentenceAccuracy: pairs.length ? exactCount / pairs.length : 0,
      wordAccuracy: totalRef ? Math.max(0, 1 - totalDist / totalRef) : 0,
      counts: counts,
    };
  }

  return {
    CONTRACTIONS: CONTRACTIONS,
    analyze: analyze,
    expandToken: expandToken,
    numberToWords: numberToWords,
    wordDistance: wordDistance,
    alignTokens: alignTokens,
    lcsLength: lcsLength,
    commonTokenCount: commonTokenCount,
    classify: classify,
    weakMissing: weakMissing,
    diffText: diffText,
    diffSentences: diffSentences,
  };
});
