/*!
 * grammar.js — 本句语法点识别（零依赖 UMD）
 * 浏览器挂 window.GrammarCore，Node 下 require 供测试。
 *
 * 口径：只解释"这一句里真出现了的结构"，不做语法体系课。
 * 每条给 label（结构名）+ note（这句为什么这么写）+ use（口语/写作怎么用上）。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.GrammarCore = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var PARTICIPLES = (
    'made given taken done seen known shown held built sent found written spoken driven broken ' +
    'chosen taught brought caught kept left paid read run sold told thought understood won lost ' +
    'set put cut hit hurt let begun become come gone got gotten laid led lent meant met paid ' +
    'rode risen said sat slept spent stood stuck sung swum thrown worn woken'
  ).split(' ');

  function words(s) {
    return String(s || '').split(/\s+/).filter(Boolean);
  }

  function isParticiple(w) {
    var n = String(w || '').toLowerCase().replace(/[^a-z]/g, '');
    if (!n) return false;
    if (PARTICIPLES.indexOf(n) >= 0) return true;
    return /(ed|en)$/.test(n) && n.length > 3;
  }

  var RULES = [
    {
      key: 'passive',
      label: '被动语态',
      test: function (t) {
        return /\b(am|is|are|was|were|be|been|being)\s+[a-z]+(ed|en)\b/i.test(t) ||
          new RegExp('\\b(am|is|are|was|were|be|been|being)\\s+(' + PARTICIPLES.join('|') + ')\\b', 'i').test(t);
      },
      note: '这句把"承受动作的人/物"提到了主语位置，动作执行者被省略或不重要——听力里常靠它藏主语。',
      use: '口语里想说"这事不是我干的/这事被处理了"时用它，比硬找主语自然。'
    },

    {
      key: 'subjunctive',
      label: '虚拟语气',
      test: function (t) {
        return /\bif\b[^.]*\b(were|had)\b[^.]*\b(would|could|might|should)\b/i.test(t) ||
          /\b(wish|suggest|insist|demand|recommend)\b[^.]*\b(that\b)?\s*(were|be|had)\b/i.test(t) ||
          /\b(would|could|might)\s+have\s+\w+(ed|en)\b/i.test(t);
      },
      note: '这句说的是"没发生/不真实"的情况，所以动词往回退一步（were / had done / would have done）。',
      use: 'Part 3 假设题（If governments invested more…）几乎必用。'
    },

    {
      key: 'inversion',
      label: '倒装',
      test: function (t) {
        return /^(never|rarely|seldom|hardly|scarcely|not only|no sooner|little|only)\b/i.test(t.trim());
      },
      note: '否定或 only 开头，助动词被提到主语前面——这是为了强调，不是在提问。',
      use: '写作想强调时用一次就够：Not only does it save time, but it also…'
    },

    {
      key: 'cleft',
      label: '强调句',
      test: function (t) {
        return /^it\s+(is|was)\b[^.]*\b(that|who)\b/i.test(t.trim());
      },
      note: 'It is/was … that … 把想强调的部分夹在中间，去掉框架句子依然成立。',
      use: '口语里强调原因或时间：It was the traffic that made me late.'
    },

    {
      key: 'modalperfect',
      label: '情态动词 + 完成式',
      test: function (t) {
        return /\b(must|might|could|should|would|may)\s+have\s+\w+(ed|en)\b/i.test(t);
      },
      note: '对过去的事做推测或后悔（must have done / should have done），不是现在时。',
      use: 'Part 3 推测原因：They might have underestimated how long it would take.'
    },

    {
      key: 'perfect',
      label: '完成时',
      test: function (t) {
        return /\b(have|has|had)\s+(been\s+)?\w+(ed|en|ing)\b/i.test(t);
      },
      note: 'have/has/had + 过去分词（或 been doing），说的是"到现在为止"的结果或持续。',
      use: '口语讲经历用 I have tried…，讲持续用 I have been doing… 比一般过去更准。'
    },

    {
      key: 'relative',
      label: '定语从句',
      test: function (t, w) {
        var idx = w.findIndex(function (x) { return /^(which|who|whom|whose)$/i.test(x.replace(/[^a-z]/gi, '')); });
        if (idx <= 0) return false;
        return w.length - idx >= 3;
      },
      note: '名词后面跟 which/who/whose 再把话说下去，等于用一个从句给这个名词补充信息。',
      use: '口语答案想加细节又不想断句时最有用：先说名词，再 which 补一句。'
    },

    {
      key: 'nounclause',
      label: '名词性从句',
      test: function (t) {
        return /\b(think|know|believe|say|find|show|suggest|mean|realize|notice|promise|decide|explain|argue)\s+(that|what|whether|how|why)\b/i.test(t) ||
          /^(what|whether|that|how|why)\b/i.test(t.trim());
      },
      note: '这句把一个完整句子当成"一件事"来用（当宾语或主语），所以后面语序仍是陈述语序。',
      use: '写作里最稳的扩句方式：I think that… / What matters is that…'
    },

    {
      key: 'comparison',
      label: '比较结构',
      test: function (t) {
        return /\b(more|less|fewer)\b[^.]{0,40}\bthan\b/i.test(t) || /\bas\s+\w+\s+as\b/i.test(t) ||
          /\b\w+er\s+than\b/i.test(t) || /\bthe\s+(most|least)\b/i.test(t);
      },
      note: '这句在拿两个东西比，比较对象常被省略——听力题最爱在这里设陷阱。',
      use: '口语 Part 3 对比两边观点时直接用 more … than / as … as。'
    },

    {
      key: 'adverbial',
      label: '状语从句',
      test: function (t) {
        return /\b(because|although|though|while|whereas|unless|if|once|since|after|before|when|until|even though|as soon as|so that)\b/i.test(t);
      },
      note: '这句有一半是在交代条件/原因/时间/让步，主句才是重点——听的时候先抓主句。',
      use: '口语里给理由（because）、给对比（although）都靠它，注意别两个连词一起用。'
    },

    {
      key: 'nonfinite',
      label: '非谓语',
      test: function (t) {
        return /(^|[,;]\s*)[a-z]+ing\b/i.test(t) || /\bto\s+[a-z]+\b/i.test(t) || /(^|[,;]\s*)[a-z]+ed\b/i.test(t);
      },
      note: '句子里有动词没带主语（to do / doing / done），它是依附在主句上的补充动作。',
      use: '写作提分点：用 doing/done 开头能把两个短句压成一句。'
    }
  ];

  /** 返回这句命中的语法点（最多 3 条，按 RULES 顺序） */
  function detect(sentence) {
    var text = String(sentence || '');
    if (!text.trim()) return [];
    var w = words(text);
    var out = [];
    for (var i = 0; i < RULES.length && out.length < 3; i++) {
      var r = RULES[i];
      var hit = false;
      try { hit = r.test(text, w); } catch (e) { hit = false; }
      if (hit) out.push({ key: r.key, label: r.label, note: r.note, use: r.use });
    }
    // 虚拟语气已经含了 would have done，别再单列一条"情态动词 + 完成式"
    if (out.some(function (x) { return x.key === 'subjunctive'; })) {
      out = out.filter(function (x) { return x.key !== 'modalperfect'; });
    }
    return out;
  }

  /** 给面板用的一行摘要：没有命中就给空串 */
  function summary(sentence) {
    var list = detect(sentence);
    return list.map(function (x) { return x.label; }).join(' · ');
  }

  return { detect: detect, summary: summary, RULES: RULES };
});
