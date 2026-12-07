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
   * 「距下一档差什么」：不只给分，给下一档的门槛与差距。
   *
   * 只看能量出来的量（分数、命中率、时长比、停顿、起句延迟、覆盖率），
   * 词汇/语法/发音一律不下结论；某项没数据就不出现，不编。
   *
   * @returns {Array<{key,label,text,level}>} level: 'gap' 还不够 / 'ok' 已到最高档
   */
  function bandGaps(stats) {
    var s = stats || {};
    var out = [];

    function pct(v) { return Math.round(v * 100) + '%'; }

    // 1) 综合分：60 及格 / 75 稳 / 85 熟
    if (num(s.avgScore) !== null) {
      var score = s.avgScore;
      var tiers = [{ v: 60, name: '及格线' }, { v: 75, name: '稳' }, { v: 85, name: '熟' }];
      var hit = null;
      for (var i = 0; i < tiers.length; i++) { if (score < tiers[i].v) { hit = tiers[i]; break; } }
      if (hit) {
        out.push({ key: 'score', label: '综合分', level: 'gap',
          text: '综合分 ' + score + ' → ' + hit.v + '（' + hit.name + '）还差 ' + Math.round(hit.v - score) + ' 分' });
      } else {
        out.push({ key: 'score', label: '综合分', level: 'ok', text: '综合分 ' + score + '，已经在「熟」这一档' });
      }
    }

    // 2) 词级命中：70 听清大半 / 85 基本听全 / 93 几乎不漏
    if (num(s.hitRate) !== null) {
      var hr = s.hitRate;
      var htiers = [{ v: 70, name: '听清大半' }, { v: 85, name: '基本听全' }, { v: 93, name: '几乎不漏' }];
      var hhit = null;
      for (var j = 0; j < htiers.length; j++) { if (hr < htiers[j].v) { hhit = htiers[j]; break; } }
      if (hhit) {
        out.push({ key: 'hitRate', label: '词级命中', level: 'gap',
          text: '词级命中 ' + Math.round(hr) + '% → ' + hhit.v + '%（' + hhit.name + '）还差 ' + Math.round(hhit.v - hr) + ' 个百分点' });
      } else {
        out.push({ key: 'hitRate', label: '词级命中', level: 'ok', text: '词级命中 ' + Math.round(hr) + '%，几乎不漏词' });
      }
    }

    // 3) 时长比：原声 ±10% 是可接受窗口（说话习惯不同，不要求 1.00）
    if (num(s.avgRatio) !== null) {
      var r = s.avgRatio;
      if (r > 1.1) {
        out.push({ key: 'ratio', label: '时长比', level: 'gap',
          text: '平均比原声慢 ' + Math.round((r - 1) * 100) + '% → 先压到 +10% 以内，把语速追平再追清晰度' });
      } else if (r < 0.9) {
        out.push({ key: 'ratio', label: '时长比', level: 'gap',
          text: '平均比原声快 ' + Math.round((1 - r) * 100) + '% → 放到 -10% 以内，快过原声容易吞音' });
      } else {
        out.push({ key: 'ratio', label: '时长比', level: 'ok', text: '时长比 ' + pct(r) + '，和原声基本同步' });
      }
    }

    // 4) 停顿：每句 1.5 处以内算顺，0.8 以内算稳
    if (num(s.avgPause) !== null) {
      var pc = s.avgPause;
      if (pc > 1.5) {
        out.push({ key: 'pause', label: '句内停顿', level: 'gap',
          text: '平均每句断 ' + (Math.round(pc * 10) / 10) + ' 次 → 降到 1.5 次以内（先按意群切分）' });
      } else if (pc > 0.8) {
        out.push({ key: 'pause', label: '句内停顿', level: 'gap',
          text: '平均每句断 ' + (Math.round(pc * 10) / 10) + ' 次 → 降到 0.8 次以内就是「稳」档' });
      } else {
        out.push({ key: 'pause', label: '句内停顿', level: 'ok', text: '平均每句断 ' + (Math.round(pc * 10) / 10) + ' 次，气口很干净' });
      }
    }

    // 5) 起句延迟：1.5 秒内算自然，0.8 秒内算顺
    if (num(s.avgStartMs) !== null) {
      var st = s.avgStartMs;
      if (st > 1500) {
        out.push({ key: 'start', label: '起句延迟', level: 'gap',
          text: '按播放到开口平均 ' + (st / 1000).toFixed(1) + 's → 收到 1.5s 内（先默念第一个意群）' });
      } else if (st > 800) {
        out.push({ key: 'start', label: '起句延迟', level: 'gap',
          text: '按播放到开口平均 ' + (st / 1000).toFixed(1) + 's → 收到 0.8s 内更像即时反应' });
      } else {
        out.push({ key: 'start', label: '起句延迟', level: 'ok', text: '起句延迟 ' + (st / 1000).toFixed(1) + 's，接得上原声' });
      }
    }

    // 6) 覆盖率：没录的句子不进统计，先说清这条
    if (num(s.coverage) !== null && s.coverage < 1) {
      var miss = (num(s.total) || 0) - (num(s.recorded) || 0);
      out.push({ key: 'coverage', label: '覆盖率', level: 'gap',
        text: '还有 ' + miss + ' 句没录 → 补齐后这些均值才有代表性' });
    }
    return out;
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
        hitRate: num(s.hitRate),
        hint: num(s.hint) || 0,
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
    // 这几项要更细的小数位：0.1 的精度会把 1.13 的时长比压成 1.1，门槛判断就错了
    function meanFine(list, digits) {
      var vals = list.filter(function (v) { return num(v) !== null; });
      if (!vals.length) return null;
      return round(vals.reduce(function (a, b) { return a + b; }, 0) / vals.length, digits);
    }
    stats.hitRate = meanFine(recorded.map(function (r) { return r.hitRate; }), 1);
    stats.avgRatio = meanFine(recorded.map(function (r) { return r.ratio; }), 3);
    stats.avgPause = meanFine(recorded.map(function (r) { return r.pauseCount; }), 2);
    stats.avgStartMs = meanFine(recorded.map(function (r) { return r.startMs; }), 0);
    stats.hintFree = recorded.filter(function (r) { return !r.hint; }).length;
    stats.hintFreeRate = recorded.length ? round(stats.hintFree / recorded.length, 2) : 0;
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
      kind: 'passage',
      title: input.title || '未命名篇目',
      generatedAt: now,
      generatedAtText: fmtTime(now),
      stamp: fmtStamp(now),
      stats: stats,
      rows: rows,
      mistakes: mistakes,
      hard: hard,
      advice: advice,
      gaps: bandGaps(stats)
    };
  }


  function dayKey(ms) {
    var d = new Date(ms);
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }

  /**
   * 跨篇目汇总（最近 N 天）。
   * @param {Object} input
   * @param {number} [input.rangeDays] 默认 7
   * @param {number} [input.now]
   * @param {Array} input.passages [{title, sentences:[{en,cn}], points:{idx: rec}}]
   * @param {Object} [input.studyByDay] {'2026-12-06': 秒}
   * @param {Array} [input.mistakes]
   */
  function buildRollup(input) {
    input = input || {};
    var now = num(input.now) || Date.now();
    var days = num(input.rangeDays) || 7;
    var cutoff = now - days * 86400000;
    var rows = [];

    (input.passages || []).forEach(function (p) {
      var points = p.points || {};
      Object.keys(points).forEach(function (idx) {
        var r = points[idx] || {};
        var score = num(r.score);
        var at = num(r.at);
        if (score === null || at === null || at < cutoff) return;
        var sent = (p.sentences || [])[Number(idx)] || {};
        rows.push({
          title: p.title || '未命名篇目', no: Number(idx) + 1, score: score,
          band: num(r.band), ratio: num(r.ratio), wpm: num(r.wpm), at: at,
          en: sent.en || '', cn: sent.cn || ''
        });
      });
    });

    var dayMap = {};
    rows.forEach(function (r) {
      var k = dayKey(r.at);
      (dayMap[k] = dayMap[k] || []).push(r);
    });
    var studyByDay = input.studyByDay || {};
    var byDay = Object.keys(dayMap).sort().reverse().map(function (k) {
      var list = dayMap[k];
      return {
        date: k,
        recorded: list.length,
        avgScore: mean(list.map(function (r) { return r.score; })),
        minutes: Math.round((num(studyByDay[k]) || 0) / 60)
      };
    });

    var byPassage = [];
    (input.passages || []).forEach(function (p) {
      var mine = rows.filter(function (r) { return r.title === (p.title || '未命名篇目'); });
      if (!mine.length) return;
      var worst = mine[0];
      mine.forEach(function (r) { if (r.score < worst.score) worst = r; });
      byPassage.push({
        title: p.title || '未命名篇目',
        recorded: mine.length,
        total: (p.sentences || []).length,
        avgScore: mean(mine.map(function (r) { return r.score; })),
        worstNo: worst.no,
        worstScore: worst.score
      });
    });
    byPassage.sort(function (a, b) { return (a.avgScore || 0) - (b.avgScore || 0); });

    // "最该回炉"只列没到 85 的；全都在 85 以上时不要硬凑名单
    var weakest = rows.filter(function (r) { return r.score < PASS_SCORE; })
      .sort(function (a, b) { return a.score - b.score; }).slice(0, 5);

    var totals = {
      days: days,
      recorded: rows.length,
      passages: byPassage.length,
      avgScore: mean(rows.map(function (r) { return r.score; })),
      fcAvg: mean(rows.map(function (r) { return r.band; })),
      passCount: rows.filter(function (r) { return r.score >= PASS_SCORE; }).length,
      activeDays: byDay.length,
      minutes: Math.round(Object.keys(studyByDay).reduce(function (sum, k) {
        return dayKey(Date.parse(k)) === k && Date.parse(k) >= cutoff - 86400000 ? sum + (num(studyByDay[k]) || 0) : sum;
      }, 0) / 60)
    };

    var mistakes = (input.mistakes || []).map(function (m) {
      return { word: m.word, count: num(m.count) || 0, kinds: m.kinds || '' };
    }).sort(function (a, b) { return b.count - a.count; }).slice(0, 10);

    var advice = [];
    if (!rows.length) {
      advice.push('这 ' + days + ' 天还没有录音记录，先录几句拿到数据');
    } else {
      if (totals.avgScore !== null && totals.avgScore >= PASS_SCORE) {
        advice.push('平均 ' + totals.avgScore + ' 分，整体已经跟得上原速，可以把重点放到错词和长难句');
      } else {
        advice.push('平均 ' + totals.avgScore + ' 分，先别追求句数，挑最弱的几句反复跟读更划算');
      }
      if (totals.activeDays < days / 2) {
        advice.push('这 ' + days + ' 天只有 ' + totals.activeDays + ' 天在练，稳定性比单次时长更重要');
      }
      if (weakest.length) {
        advice.push('最该回炉的是「' + weakest[0].title + '」第 ' + weakest[0].no + ' 句（' + weakest[0].score + ' 分）');
      } else {
        advice.push('这段时间录过的句子都在 85 分以上，可以换更难的素材了');
      }
      if (mistakes.length) {
        advice.push('错词里「' + mistakes[0].word + '」出现 ' + mistakes[0].count + ' 次，今天先把它过掉');
      }
    }

    return {
      kind: 'rollup',
      days: days,
      generatedAt: now,
      generatedAtText: fmtTime(now),
      stamp: fmtStamp(now),
      totals: totals,
      byDay: byDay,
      byPassage: byPassage,
      weakest: weakest,
      mistakes: mistakes,
      advice: advice
    };
  }

  function rollupToMarkdown(r) {
    var t = r.totals;
    var L = [];
    L.push('# 听力精练汇总 · 最近 ' + r.days + ' 天');
    L.push('');
    L.push('生成时间：' + r.generatedAtText);
    L.push('');
    L.push('## 一、总体');
    L.push('');
    L.push('| 指标 | 数值 |');
    L.push('| --- | --- |');
    L.push('| 练习天数 | ' + t.activeDays + ' / ' + r.days + ' 天 |');
    L.push('| 累计时长 | ' + t.minutes + ' 分钟 |');
    L.push('| 录音句数 | ' + t.recorded + ' 句（覆盖 ' + t.passages + ' 篇） |');
    L.push('| 平均综合分 | ' + dec(t.avgScore) + ' |');
    L.push('| FC 折算均值 | ' + band(t.fcAvg) + ' |');
    L.push('| 达到 85 分 | ' + t.passCount + ' 句 |');
    L.push('');
    L.push('## 二、按天');
    L.push('');
    if (!r.byDay.length) {
      L.push('（这段没有练习记录）');
    } else {
      L.push('| 日期 | 录音句数 | 平均分 | 时长 |');
      L.push('| --- | --- | --- | --- |');
      r.byDay.forEach(function (d) {
        L.push('| ' + d.date + ' | ' + d.recorded + ' | ' + dec(d.avgScore) + ' | ' + d.minutes + ' 分钟 |');
      });
    }
    L.push('');
    L.push('## 三、按篇目');
    L.push('');
    if (!r.byPassage.length) {
      L.push('（暂无）');
    } else {
      L.push('| 篇目 | 已录/总句 | 平均分 | 最弱一句 |');
      L.push('| --- | --- | --- | --- |');
      r.byPassage.forEach(function (p) {
        L.push('| ' + cell(p.title) + ' | ' + p.recorded + '/' + p.total + ' | ' + dec(p.avgScore) +
          ' | 第 ' + p.worstNo + ' 句（' + p.worstScore + ' 分） |');
      });
    }
    L.push('');
    L.push('## 四、最该回炉的句子');
    L.push('');
    if (!r.weakest.length) {
      L.push('（暂无）');
    } else {
      r.weakest.forEach(function (s) {
        L.push('- ' + s.score + ' 分 · 「' + cell(s.title) + '」第 ' + s.no + ' 句：' + cell(s.en));
      });
    }
    L.push('');
    L.push('## 五、错词');
    L.push('');
    if (!r.mistakes.length) {
      L.push('（暂无沉淀）');
    } else {
      L.push('| 词 | 次数 |');
      L.push('| --- | --- |');
      r.mistakes.forEach(function (m) { L.push('| ' + cell(m.word) + ' | ' + m.count + ' |'); });
    }
    L.push('');
    L.push('## 六、下一步');
    L.push('');
    if (!r.advice.length) L.push('- 暂无');
    r.advice.forEach(function (a) { L.push('- ' + a); });
    L.push('');
    L.push('> 说明：只用时长、停顿这类可测量的量，词汇、语法、发音不做评估。');
    L.push('');
    return L.join('\n');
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
    if (report && report.kind === 'rollup') return rollupToMarkdown(report);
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
    L.push('| 无提示录完（脱稿） | ' + s.hintFree + ' / ' + s.recorded + '（' + Math.round((s.hintFreeRate || 0) * 100) + '%） |');
    L.push('| 最好一句 | ' + (s.best ? '第 ' + s.best.no + ' 句（' + s.best.score + ' 分）' : '—') + ' |');
    L.push('');
    L.push('## 二、逐句成绩');
    L.push('');
    if (!r.rows.length) {
      L.push('（这篇还没有句子）');
    } else {
      L.push('| # | 综合分 | FC 折算 | 时长比 | 语速 | 停顿 | 提示 | 状态 |');
      L.push('| --- | --- | --- | --- | --- | --- | --- | --- |');
      r.rows.forEach(function (row) {
        L.push('| ' + row.no + ' | ' + (row.score === null ? '—' : row.score) + ' | ' + band(row.band) + ' | ' +
          pct(row.ratio) + ' | ' + (row.wpm === null ? '—' : row.wpm + ' WPM') + ' | ' +
          row.pauseCount + ' 处 | ' + (row.hint ? row.hint + ' 级' : '无') + ' | ' + LEVEL_TEXT[row.level] + ' |');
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
    L.push('## 四、距下一档差什么');
    L.push('');
    if (!r.gaps || !r.gaps.length) {
      L.push('- 数据还不够，至少录一句再看');
    } else {
      r.gaps.forEach(function (g) { L.push('- ' + (g.level === 'ok' ? '✓ ' : '→ ') + g.text); });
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

  /**
   * 六指标看板：把逐句数据转成 6 条序列（每句一个点），用于按篇切换的 sparkline。
   * 六个指标都是"可测量的量"，不猜词汇与发音。
   * rows: [{ no, score, band, ratio, wpm, pauseCount, hitRate }]
   */
  function buildMetrics(rows) {
    var list = rows || [];
    var defs = [
      { key: 'score', label: '综合分', unit: '分', pick: function (r) { return num(r.score); } },
      { key: 'band', label: 'FC 折算', unit: '', pick: function (r) { return num(r.band); } },
      { key: 'ratio', label: '时长比', unit: '%', pick: function (r) { return num(r.ratio) === null ? null : Math.round(r.ratio * 100); } },
      { key: 'wpm', label: '语速', unit: 'WPM', pick: function (r) { return num(r.wpm); } },
      { key: 'pauseCount', label: '停顿次数', unit: '处', pick: function (r) { return num(r.pauseCount); } },
      { key: 'hitRate', label: '词级命中', unit: '%', pick: function (r) { return num(r.hitRate); } }
    ];
    var series = defs.map(function (d) {
      var values = list.map(function (r) {
        var v = d.pick(r);
        return v === null || v === undefined ? null : v;
      });
      var real = values.filter(function (v) { return v !== null; });
      return {
        key: d.key,
        label: d.label,
        unit: d.unit,
        values: values,
        count: real.length,
        min: real.length ? Math.min.apply(null, real) : null,
        max: real.length ? Math.max.apply(null, real) : null,
        avg: real.length ? Math.round((real.reduce(function (a, b) { return a + b; }, 0) / real.length) * 10) / 10 : null
      };
    });
    return { kind: 'metrics', labels: list.map(function (r) { return r.no; }), series: series, total: list.length };
  }

  /**
   * 十篇里程碑：按篇目顺序给出「未开始 / 进行中 / 已完成」与平均分折线数据。
   * passages: [{ title, archived, sentences: [], points: {idx: rec}, mastered: n }]
   */
  function buildMilestones(input) {
    var passages = (input && input.passages) || [];
    var items = passages.map(function (p) {
      var sentences = p.sentences || [];
      var points = p.points || {};
      var scored = [];
      sentences.forEach(function (_, i) {
        var rec = points[i];
        if (rec && num(rec.score) !== null) scored.push(num(rec.score));
      });
      var avg = scored.length ? Math.round(scored.reduce(function (a, b) { return a + b; }, 0) / scored.length) : null;
      var coverage = sentences.length ? scored.length / sentences.length : 0;
      var masteredPct = sentences.length ? Math.min(1, (p.mastered || 0) / sentences.length) : 0;
      var done = Boolean(p.archived) || (coverage >= 0.8 && masteredPct >= 0.8 && avg !== null && avg >= PASS_SCORE);
      var status = !scored.length ? 'todo' : (done ? 'done' : 'doing');
      return {
        title: p.title,
        status: status,
        avg: avg,
        recorded: scored.length,
        total: sentences.length,
        coverage: coverage,
        masteredPct: masteredPct
      };
    });
    var done = items.filter(function (i) { return i.status === 'done'; }).length;
    var doing = items.filter(function (i) { return i.status === 'doing'; }).length;
    var todo = items.filter(function (i) { return i.status === 'todo'; }).length;
    var avgs = items.filter(function (i) { return i.avg !== null; }).map(function (i) { return i.avg; });
    return {
      kind: 'milestone',
      items: items,
      stats: {
        done: done,
        doing: doing,
        todo: todo,
        total: items.length,
        avgAll: avgs.length ? Math.round(avgs.reduce(function (a, b) { return a + b; }, 0) / avgs.length) : null
      }
    };
  }

  return {
    PASS_SCORE: PASS_SCORE,
    buildReport: buildReport,
    buildRollup: buildRollup,
    buildMilestones: buildMilestones,
    buildMetrics: buildMetrics,
    toMarkdown: toMarkdown,
    sentenceAdvice: sentenceAdvice,
    bandGaps: bandGaps,
    fmtStamp: fmtStamp,
    fmtTime: fmtTime
  };
});
