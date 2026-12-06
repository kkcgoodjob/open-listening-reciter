/*!
 * report.js — 整篇自检报告内核（零依赖 UMD）
 * 浏览器挂 window.ReportCore，Node 下可 require 供测试。
 *
 * 只做"把已算好的数字排成一份人看得懂的成绩单"，不做任何新的语音分析：
 * 输入是 state.speech / state.mistakes / state.hardSentences 里已经存下来的东西，
 * 输出是结构化报告对象 + Markdown 文本。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.ReportCore = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var PASS_SCORE = 85;

  function num(v) {
    return typeof v === 'number' && isFinite(v) ? v : null;
  }

  function round(v, digits) {
    var p = Math.pow(10, digits == null ? 0 : digits);
    return Math.round(v * p) / p;
  }

  function mean(list) {
    var vals = list.filter(function (v) { return num(v) !== null; });
    if (!vals.length) return null;
    var sum = vals.reduce(function (a, b) { return a + b; }, 0);
    return round(sum / vals.length, 1);
  }

  function pad(n) { return n < 10 ? '0' + n : String(n); }

  function fmtTime(ms) {
    var d = new Date(ms);
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) +
      ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
  }

  function fmtStamp(ms) {
    var d = new Date(ms);
    return '' + d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate());
  }

  function levelOf(score) {
    if (num(score) === null) return 'unrecorded';
    if (score >= PASS_SCORE) return 'pass';
    if (score >= 70) return 'fair';
    return 'weak';
  }

  var LEVEL_TEXT = { pass: '跟上了', fair: '差一点', weak: '要重练', unrecorded: '未录音' };

  /** 单句的针对性建议：只用存下来的客观量，不猜发音和用词 */
  function sentenceAdvice(row) {
    var tips = [];
    if (num(row.score) === null) {
      tips.push('还没录音，先录一遍拿到基线分');
      return tips;
    }
    if (row.ratio !== null && row.ratio > 1.15) {
      tips.push('比原声慢 ' + Math.round((row.ratio - 1) * 100) + '%，先把语速压到跟原声一致，再追清晰度');
    } else if (row.ratio !== null && row.ratio < 0.85) {
      tips.push('比原声快 ' + Math.round((1 - row.ratio) * 100) + '%，容易吞音，放慢一点把每个词咬住');
    }
    if (row.pauseCount >= 2) {
      tips.push('句中断了 ' + row.pauseCount + ' 次，按意群切分后整句一口气说完');
    }
    if (row.startMs !== null && row.startMs > 1500) {
      tips.push('起句犹豫 ' + (row.startMs / 1000).toFixed(1) + 's，先在心里默念第一个意群再开口');
    }
    if (!tips.length) {
      // 没有触发任何具体问题，但分也不高：别硬夸"可以进下一句"，如实说差在哪
      if (row.score < PASS_SCORE) tips.push('整体还差一口气（' + row.score + ' 分），再跟两遍原声把节奏追平');
      else tips.push('节奏和停顿都在位，可以进下一句');
    }
    return tips;
  }

  /**
   * 组装报告。
   * @param {Object} input
   * @param {string} input.title 篇目名
   * @param {number} [input.generatedAt]
   * @param {Array} input.sentences [{no, en, cn, score, band, ratio, wpm, refWpm, pauseCount, pauseTotalMs, spanMs, startMs, recorded}]
   * @param {Array} [input.mistakes] [{word, count, spell, wrong, miss}]
   * @param {Array} [input.hardSentences] [{no, en, cn}] 或原文 [{en, cn, idx}]
   * @param {number} [input.studySeconds]
   */
  function buildReport(input) {
    input = input || {};
    var now = num(input.generatedAt) || Date.now();
    var rows = (input.sentences || []).map(function (s, i) {
      var score = num(s.score);
      return {
        no: num(s.no) || i + 1,
        en: s.en || '',
        cn: s.cn || '',
        score: score,
        band: num(s.band),
        ratio: num(s.ratio),
        wpm: num(s.wpm),
        refWpm: num(s.refWpm),
        pauseCount: num(s.pauseCount) || 0,
        pauseTotalMs: num(s.pauseTotalMs),
        spanMs: num(s.spanMs),
        startMs: num(s.startMs),
        level: levelOf(score)
      };
    });
    rows.forEach(function (r) { r.tips = sentenceAdvice(r); });

    var recorded = rows.filter(function (r) { return r.score !== null; });
    var weakest = null;
    recorded.forEach(function (r) {
      if (!weakest || r.score < weakest.score) weakest = r;
    });
    var best = null;
    recorded.forEach(function (r) {
      if (!best || r.score > best.score) best = r;
    });

    var stats = {
      total: rows.length,
      recorded: recorded.length,
      coverage: rows.length ? round(recorded.length / rows.length, 2) : 0,
      avgScore: mean(recorded.map(function (r) { return r.score; })),
      fcAvg: mean(recorded.map(function (r) { return r.band; })),
      fcMin: null,
      fcMax: null,
      passCount: recorded.filter(function (r) { return r.score >= PASS_SCORE; }).length,
      weakest: weakest ? { no: weakest.no, score: weakest.score } : null,
      best: best ? { no: best.no, score: best.score } : null,
      studyMinutes: num(input.studySeconds) ? Math.round(input.studySeconds / 60) : 0
    };
    var bands = recorded.map(function (r) { return r.band; }).filter(function (v) { return v !== null; });
    if (bands.length) {
      stats.fcMin = Math.min.apply(null, bands);
      stats.fcMax = Math.max.apply(null, bands);
    }

    var mistakes = (input.mistakes || []).map(function (m) {
      var count = num(m.count) || 0;
      var kinds = [];
      if (num(m.spell)) kinds.push('拼错 ' + m.spell);
      if (num(m.wrong)) kinds.push('写错 ' + m.wrong);
      if (num(m.miss)) kinds.push('漏写 ' + m.miss);
      return { word: m.word, count: count, kinds: kinds.join(' / ') || '—' };
    }).sort(function (a, b) {
      if (b.count !== a.count) return b.count - a.count;
      return a.word < b.word ? -1 : a.word > b.word ? 1 : 0;
    });

    var hard = (input.hardSentences || []).map(function (h, i) {
      return {
        no: num(h.no) || (num(h.idx) !== undefined && num(h.idx) !== null ? h.idx + 1 : i + 1),
        en: h.en || '',
        cn: h.cn || ''
      };
    });

    var advice = [];
    if (!rows.length) advice.push('这篇还没有句子，先导入或补全篇目再练');
    if (rows.length && !recorded.length) advice.push('一句都还没录音，先去第 4 步录一段拿到基线');
    if (recorded.length && stats.avgScore !== null && stats.avgScore >= PASS_SCORE) {
      advice.push('整体已经在跟得上的水平（平均 ' + stats.avgScore + ' 分），可以把精力放到错词回炉上');
    }
    if (weakest && weakest.score < 70) {
      advice.push('第 ' + weakest.no + ' 句只有 ' + weakest.score + ' 分，是这篇的最短板，建议先单独循环这一句');
    }
    if (recorded.length && recorded.length < rows.length) {
      advice.push('还有 ' + (rows.length - recorded.length) + ' 句没录，补齐后分数均值才有代表性');
    }
    if (mistakes.length) {
      advice.push('错词本里最高频的是「' + mistakes[0].word + '」（' + mistakes[0].count + ' 次），优先把它加入词汇工作台');
    }
    if (stats.coverage === 1 && stats.avgScore !== null && stats.avgScore >= PASS_SCORE && !mistakes.length) {
      advice.push('这篇可以标记收尾：全句跟得上、没有沉淀错词');
    }

    return {
      title: input.title || '未命名篇目',
      generatedAt: now,
      generatedAtText: fmtTime(now),
      stamp: fmtStamp(now),
      stats: stats,
      rows: rows,
      mistakes: mistakes,
      hard: hard,
      advice: advice
    };
  }

  function cell(v) {
    return String(v == null ? '' : v).replace(/\|/g, '\\|').replace(/\n/g, ' ');
  }

  function pct(v) { return v === null ? '—' : Math.round(v * 100) + '%'; }
  function dec(v) { return v === null ? '—' : String(round(v, 1)); }
  // band 是 0.5 一档的，统一保留一位小数（7 -> 7.0），别让人误以为是整数分
  function band(v) { return v === null ? '—' : round(v, 1).toFixed(1); }

  /** 导出 Markdown：给用户存档、贴群、发老师都够用 */
  function toMarkdown(report) {
    var r = report;
    var s = r.stats;
    var L = [];
    L.push('# 听力精练自检报告 · ' + r.title);
    L.push('');
    L.push('生成时间：' + r.generatedAtText + (s.studyMinutes ? '　|　本次练习时长：' + s.studyMinutes + ' 分钟' : ''));
    L.push('');
    L.push('## 一、总体');
    L.push('');
    L.push('| 指标 | 数值 |');
    L.push('| --- | --- |');
    L.push('| 句子总数 | ' + s.total + ' |');
    L.push('| 已录音 | ' + s.recorded + ' / ' + s.total + ' |');
    L.push('| 平均综合分 | ' + dec(s.avgScore) + ' |');
    L.push('| 流利度折算（FC 维度） | ' + (s.fcAvg === null ? '—' : band(s.fcAvg) + '（区间 ' + band(s.fcMin) + '–' + band(s.fcMax) + '）') + ' |');
    L.push('| 达到 85 分 | ' + s.passCount + ' 句 |');
    L.push('| 最弱一句 | ' + (s.weakest ? '第 ' + s.weakest.no + ' 句（' + s.weakest.score + ' 分）' : '—') + ' |');
    L.push('| 最好一句 | ' + (s.best ? '第 ' + s.best.no + ' 句（' + s.best.score + ' 分）' : '—') + ' |');
    L.push('');
    L.push('## 二、逐句成绩');
    L.push('');
    if (!r.rows.length) {
      L.push('（这篇还没有句子）');
    } else {
      L.push('| # | 综合分 | FC 折算 | 时长比 | 语速 | 停顿 | 状态 |');
      L.push('| --- | --- | --- | --- | --- | --- | --- |');
      r.rows.forEach(function (row) {
        L.push('| ' + row.no + ' | ' + (row.score === null ? '—' : row.score) + ' | ' + band(row.band) + ' | ' +
          pct(row.ratio) + ' | ' + (row.wpm === null ? '—' : row.wpm + ' WPM') + ' | ' +
          row.pauseCount + ' 处 | ' + LEVEL_TEXT[row.level] + ' |');
      });
      L.push('');
      var need = r.rows.filter(function (row) { return row.level !== 'pass'; });
      if (need.length) {
        L.push('### 需要再看一眼的句子');
        L.push('');
        need.forEach(function (row) {
          L.push('**第 ' + row.no + ' 句**（' + (row.score === null ? '未录音' : row.score + ' 分') + '）');
          L.push('');
          L.push('> ' + cell(row.en));
          if (row.cn) L.push('');
          if (row.cn) L.push(cell(row.cn));
          L.push('');
          row.tips.forEach(function (t) { L.push('- ' + t); });
          L.push('');
        });
      }
    }
    L.push('## 三、错词本');
    L.push('');
    if (!r.mistakes.length) {
      L.push('（暂无沉淀）');
    } else {
      L.push('| 词 | 次数 | 类型 |');
      L.push('| --- | --- | --- |');
      r.mistakes.forEach(function (m) {
        L.push('| ' + cell(m.word) + ' | ' + m.count + ' | ' + cell(m.kinds) + ' |');
      });
    }
    L.push('');
    L.push('## 四、难句本');
    L.push('');
    if (!r.hard.length) {
      L.push('（暂无收藏）');
    } else {
      r.hard.forEach(function (h) {
        L.push('- 第 ' + h.no + ' 句：' + cell(h.en));
      });
    }
    L.push('');
    L.push('## 五、下一步建议');
    L.push('');
    if (!r.advice.length) L.push('- 暂无');
    r.advice.forEach(function (a) { L.push('- ' + a); });
    L.push('');
    L.push('> 说明：综合分与 FC 折算都来自时长、停顿这类可测量的量；词汇、语法、发音没有做评估，本报告不对其下结论。');
    L.push('');
    return L.join('\n');
  }

  return {
    PASS_SCORE: PASS_SCORE,
    buildReport: buildReport,
    toMarkdown: toMarkdown,
    sentenceAdvice: sentenceAdvice,
    fmtStamp: fmtStamp,
    fmtTime: fmtTime
  };
});
