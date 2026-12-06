/*!
 * chunking.js — 意群切分（零依赖 UMD）
 * 只做"从文本里能明确看到的边界"：标点、并列连词、从属连词、关系词、介词短语，
 * 不去猜语义重点，也不给"哪里该重读"的主观判断。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.ChunkingCore = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // 能稳定引出新意群的词（都取"词首出现"才算，避免 minority 里的 or）
  var BREAK_WORDS = [
    'and', 'but', 'so', 'because', 'although', 'though', 'while', 'whereas',
    'which', 'that', 'who', 'whose', 'when', 'if', 'unless', 'before', 'after',
    'as', 'since', 'until', 'in order to', 'rather than', 'instead of',
    'according to', 'due to', 'in terms of', 'on the other hand', 'however',
    'therefore', 'for example', 'such as'
  ];

  // 太短的片段不独立成意群；太长（超过 maxWords）就硬切一刀，免得一口气读不完
  var MIN_WORDS = 2;
  var MAX_WORDS = 12;

  function normalize(text) {
    return String(text || '').replace(/\s+/g, ' ').trim();
  }

  function splitByPunctuation(text) {
    var parts = normalize(text).split(/(?<=[,;:.!?])\s+|\s*[—–]\s*/);
    return parts.map(function (p) { return p.trim(); }).filter(Boolean);
  }

  function startsWithBreakWord(clause) {
    var low = clause.toLowerCase();
    for (var i = 0; i < BREAK_WORDS.length; i++) {
      var w = BREAK_WORDS[i];
      if (low === w) return w;
      if (low.indexOf(w + ' ') === 0) return w;
    }
    return null;
  }

  /** 把一个标点片段再按"连词/关系词开头"切开 */
  function subSplit(clause) {
    var words = clause.split(' ');
    var out = [];
    var cur = [];
    for (var i = 0; i < words.length; i++) {
      var w = words[i];
      var isBreak = i > 0 && startsWithBreakWord(words.slice(i).join(' '));
      // 只有已经攒够 MIN_WORDS 才允许在这里断，避免 "and" 前面只剩一个词
      if (isBreak && cur.length >= MIN_WORDS) {
        out.push(cur.join(' '));
        cur = [];
      }
      cur.push(w);
    }
    if (cur.length) out.push(cur.join(' '));
    return out;
  }

  function hardWrap(chunk) {
    var words = chunk.split(' ');
    if (words.length <= MAX_WORDS) return [chunk];
    var mid = Math.ceil(words.length / 2);
    return [words.slice(0, mid).join(' '), words.slice(mid).join(' ')];
  }

  /**
   * @returns {{chunks: string[], words: number, marks: number[]}}
   * marks 是"建议停顿处"的累计词数（用于在原文里插斜杠）
   */
  function split(text) {
    var sentences = splitByPunctuation(text);
    var chunks = [];
    sentences.forEach(function (clause) {
      subSplit(clause).forEach(function (c) {
        hardWrap(c).forEach(function (cc) { chunks.push(cc); });
      });
    });
    // 合并过短片段到前一块
    var merged = [];
    chunks.forEach(function (c) {
      var w = c.split(' ').filter(Boolean).length;
      if (w < MIN_WORDS && merged.length && merged[merged.length - 1].split(' ').length + w <= MAX_WORDS) {
        merged[merged.length - 1] = merged[merged.length - 1] + ' ' + c;
      } else {
        merged.push(c);
      }
    });
    var marks = [];
    var acc = 0;
    merged.forEach(function (c) {
      acc += c.split(' ').filter(Boolean).length;
      marks.push(acc);
    });
    marks.pop(); // 最后一块后面不需要停顿
    return {
      chunks: merged.filter(function (c) { return c.trim(); }),
      words: merged.reduce(function (a, c) { return a + c.split(' ').filter(Boolean).length; }, 0),
      marks: marks
    };
  }

  /** 渲染成 "a / b / c" 的文本形式，给界面直接用 */
  function render(text) {
    return split(text).chunks.join(' / ');
  }

  return {
    BREAK_WORDS: BREAK_WORDS,
    MIN_WORDS: MIN_WORDS,
    MAX_WORDS: MAX_WORDS,
    split: split,
    render: render
  };
});
