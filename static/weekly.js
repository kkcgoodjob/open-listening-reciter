/*!
 * weekly.js — 学习周报内核（零依赖 UMD）
 * 浏览器挂 window.WeeklyCore，Node 下可 require 供测试。
 *
 * 只做一件事：把这一周真实发生过的数字排成一封能读的邮件。
 * 不预测、不夸大、不补数据——哪项这周没发生就写"没动"，不硬凑成一句漂亮话。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.WeeklyCore = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var DAY = 86400000;

  function pad(n) { return n < 10 ? '0' + n : String(n); }

  function dayKey(ms) {
    var d = new Date(ms);
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }

  function shortDay(ms) {
    var d = new Date(ms);
    return pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }

  function round(v, n) {
    var p = Math.pow(10, n == null ? 1 : n);
    return Math.round(v * p) / p;
  }

  function mean(list) {
    var vals = list.filter(function (v) { return typeof v === 'number' && isFinite(v); });
    if (!vals.length) return null;
    var sum = 0;
    for (var i = 0; i < vals.length; i++) sum += vals[i];
    return round(sum / vals.length, 1);
  }

  function within(ms, from, to) {
    return typeof ms === 'number' && isFinite(ms) && ms >= from && ms < to;
  }

  /** "pid::idx" → {pid, idx}；老数据里也允许直接用 key */
  function splitKey(key) {
    var i = String(key).lastIndexOf('::');
    if (i < 0) return { pid: String(key), idx: 0 };
    return { pid: String(key).slice(0, i), idx: Number(String(key).slice(i + 2)) || 0 };
  }

  function collectScores(state, from, to) {
    var out = [];
    var speech = state.speech || {};
    Object.keys(speech).forEach(function (key) {
      var rec = speech[key];
      if (!rec) return;
      var at = typeof rec.at === 'number' ? rec.at : null;
      if (!within(at, from, to)) return;
      if (typeof rec.score !== 'number') return;
      var parts = splitKey(key);
      out.push({ key: key, pid: parts.pid, idx: parts.idx, score: rec.score, at: at, band: rec.band });
    });
    return out;
  }

  function titleOf(rows, passages) {
    var map = {};
    (passages || []).forEach(function (p) { map[p.id] = p.title || '未命名篇目'; });
    rows.forEach(function (r) {
      var p = (passages || []).filter(function (x) { return x.id === r.pid; })[0];
      r.title = map[r.pid] || (p && p.title) || '未命名篇目';
      var sent = p && p.sentences && p.sentences[r.idx];
      r.en = (sent && sent.en) || '';
    });
    return rows;
  }

  function studyMinutes(state, from, to) {
    var by = state.studyByDay || {};
    var total = 0;
    Object.keys(by).forEach(function (k) {
      var t = Date.parse(k + 'T12:00:00');
      if (!isFinite(t) || t < from - DAY || t >= to) return;
      total += Number(by[k]) || 0;
    });
    return Math.round(total / 60);
  }

  function mistakesTop(state, from, to, limit) {
    var out = [];
    var mistakes = state.mistakes || {};
    Object.keys(mistakes).forEach(function (word) {
      var r = mistakes[word] || {};
      if (!within(r.lastAt, from, to) && !(r.count > 0 && !r.lastAt)) return;
      out.push({ word: word, count: Number(r.count) || 0 });
    });
    out.sort(function (a, b) { return b.count - a.count; });
    return out.slice(0, limit || 5);
  }

  function build(input) {
    input = input || {};
    var state = input.state || {};
    var passages = input.passages || [];
    var now = typeof input.now === 'number' ? input.now : Date.now();
    var days = Number(input.days) || 7;
    var from = now - days * DAY;
    var prevFrom = from - days * DAY;

    var rows = titleOf(collectScores(state, from, now), passages);
    var prevRows = collectScores(state, prevFrom, from);
    var avg = mean(rows.map(function (r) { return r.score; }));
    var prevAvg = mean(prevRows.map(function (r) { return r.score; }));

    var best = null;
    var worst = null;
    rows.forEach(function (r) {
      if (!best || r.score > best.score) best = r;
      if (!worst || r.score < worst.score) worst = r;
    });

    var daysWithAudio = {};
    rows.forEach(function (r) { daysWithAudio[dayKey(r.at)] = true; });
    var activeDays = Object.keys(daysWithAudio).sort();

    var topicLog = (state.topicLog || []).filter(function (t) { return within(t.at, from, now); });
    var speakSec = topicLog.reduce(function (a, t) { return a + (Number(t.speakSec) || 0); }, 0);
    var cueCount = {};
    topicLog.forEach(function (t) { cueCount[t.id] = (cueCount[t.id] || 0) + 1; });
    var topCue = Object.keys(cueCount).sort(function (a, b) { return cueCount[b] - cueCount[a]; })[0] || '';

    var mistakeLog = (state.mistakeSentencesLog || []).filter(function (m) { return within(m.at, from, now); });
    var essays = (state.essayHistory || []).filter(function (e) { return within(e.at, from, now); });
    var newSentences = 0;
    var sbd = state.sentencesByDay || {};
    Object.keys(sbd).forEach(function (k) {
      var t = Date.parse(k + 'T12:00:00');
      if (isFinite(t) && t >= from - DAY && t < now) newSentences += Number(sbd[k]) || 0;
    });
    var minutes = studyMinutes(state, from, now);
    var vocab = input.vocab || null;

    var stats = {
      days: days,
      from: dayKey(from),
      to: dayKey(now),
      records: rows.length,
      prevRecords: prevRows.length,
      avgScore: avg,
      prevAvgScore: prevAvg,
      activeDays: activeDays.length,
      minutes: minutes,
      best: best ? { title: best.title, en: best.en, score: best.score } : null,
      worst: worst ? { title: worst.title, en: worst.en, score: worst.score } : null,
      cueCards: topicLog.length,
      speakMinutes: Math.round(speakSec / 60),
      topCue: topCue,
      mistakeSentences: mistakeLog.length,
      topMistakes: mistakesTop(state, from, now, 5),
      essays: essays.length,
      masteredThisWeek: newSentences,
      vocab: vocab,
      hardCount: (state.hardSentences || []).length
    };

    var lines = [];
    var subject = '雅思精听周报 · ' + stats.to.replace(/-/g, '/') + '（' + stats.from.slice(5) + ' ~ ' + stats.to.slice(5) + '）';
    lines.push(subject);
    lines.push('');

    if (rows.length) {
      var delta = prevAvg === null ? null : round(avg - prevAvg, 1);
      lines.push('一句话：这 ' + days + ' 天录了 ' + rows.length + ' 句，平均 ' + avg + ' 分' +
        (delta === null ? '（上周没有可比数据）' : '，比上一周' + (delta >= 0 ? '高 ' : '低 ') + Math.abs(delta) + ' 分') +
        '；练了 ' + stats.activeDays + ' 天，累计专注 ' + minutes + ' 分钟。');
    } else {
      lines.push('一句话：这 ' + days + ' 天没有新的录音。不评判，先把下一句录起来比什么都强。');
    }
    lines.push('');

    lines.push('一、跟读 / 复述');
    if (rows.length) {
      lines.push('- 录音 ' + rows.length + ' 句，平均 ' + avg + ' 分');
      if (best) lines.push('- 最好：「' + (best.en || best.title) + '」' + best.score + ' 分');
      if (worst) lines.push('- 最弱：「' + (worst.en || worst.title) + '」' + worst.score + ' 分（建议回到这句，连录 3 遍再看分）');
      lines.push('- 有录音的日期：' + activeDays.map(function (k) { return k.slice(5); }).join('、'));
    } else {
      lines.push('- 没录。');
    }
    lines.push('');

    lines.push('二、听写与错题');
    lines.push('- 新错句 ' + stats.mistakeSentences + ' 条，错词本共 ' + Object.keys(state.mistakes || {}).length + ' 个词');
    if (stats.topMistakes.length) {
      lines.push('- 错得最多的：' + stats.topMistakes.map(function (m) { return m.word + '（' + m.count + ' 次）'; }).join('、'));
    }
    lines.push('');

    lines.push('三、口语');
    if (topicLog.length) {
      lines.push('- cue card ' + topicLog.length + ' 次，累计陈述 ' + stats.speakMinutes + ' 分钟');
      if (topCue) lines.push('- 练得最多：' + topCue);
    } else {
      lines.push('- 这周没开 cue card 计时。');
    }
    lines.push('');

    lines.push('四、词汇与写作');
    if (vocab) {
      lines.push('- 生词本：共 ' + (vocab.total || 0) + ' 个，认识 ' + (vocab.known || 0) + ' / 模糊 ' + (vocab.fuzzy || 0) + ' / 不认识 ' + (vocab.unknown || 0));
    }
    lines.push('- 新掌握句子 ' + newSentences + ' 句；难句本累计 ' + stats.hardCount + ' 条');
    if (essays.length) lines.push('- 写作体检 ' + essays.length + ' 次');
    lines.push('');

    lines.push('五、下周怎么练（按这周的数据给，不是口号）');
    var advice = [];
    if (worst && worst.score < 80) advice.push('把「' + (worst.en || worst.title).slice(0, 40) + '…」设成固定练习句，每天 3 遍，三天后回看分数');
    if (stats.topMistakes.length) advice.push('先钉死 ' + stats.topMistakes.slice(0, 2).map(function (m) { return m.word; }).join(' 和 ') + '，它们已经错了不止一次');
    if (!topicLog.length) advice.push('开一次 cue card（60 秒准备 + 120 秒陈述），口语这块目前是空白');
    else if (topicLog.length < 3) advice.push('口语这周只练了 ' + topicLog.length + ' 次，下周至少 3 次，Part 3 追问也抽两个');
    if (newSentences < 10) advice.push('掌握进度偏慢，先把已练过的句子标熟，再去加新篇目');
    if (!advice.length) advice.push('节奏是稳的：保持每天 ' + Math.max(1, Math.round(minutes / Math.max(1, stats.activeDays))) + ' 分钟，别加量，先把最弱那句追上');
    advice.forEach(function (a, i) { lines.push((i + 1) + '. ' + a); });

    var text = lines.join('\n');
    var html = [
      '<div style="font-family:-apple-system,BlinkMacSystemFont,\'Segoe UI\',Roboto,\'PingFang SC\',\'Microsoft YaHei\',sans-serif;max-width:640px;margin:0 auto;color:#1f2937;line-height:1.7">',
      '<h2 style="margin:0 0 4px;font-size:18px">雅思精听周报</h2>',
      '<div style="color:#6b7280;font-size:12px;margin-bottom:14px">' + stats.from + ' ~ ' + stats.to + ' · 应用内本地生成，数据没离开这台电脑</div>',
      rows.length
        ? '<p style="margin:0 0 14px"><b>一句话：</b>这 ' + days + ' 天录了 ' + rows.length + ' 句，平均 ' + avg + ' 分；练了 ' + stats.activeDays + ' 天，累计专注 ' + minutes + ' 分钟。</p>'
        : '<p style="margin:0 0 14px"><b>一句话：</b>这 ' + days + ' 天没有新的录音。</p>',
      '<pre style="white-space:pre-wrap;font-family:inherit;background:#f8fafc;border:1px solid #e5e7eb;border-radius:10px;padding:12px;margin:0">' +
        text.split('\n').slice(3).join('\n').replace(/&/g, '&amp;').replace(/</g, '&lt;') + '</pre>',
      '<div style="color:#9ca3af;font-size:11px;margin-top:12px">Open Listening Reciter · 每周一封，内容只来自你自己的练习记录</div>',
      '</div>'
    ].join('');

    return { subject: subject, text: text, html: html, stats: stats };
  }

  function mailtoLink(subject, text) {
    return 'mailto:?subject=' + encodeURIComponent(subject || '') + '&body=' + encodeURIComponent(text || '');
  }

  return { build: build, mailtoLink: mailtoLink, _internals: { dayKey: dayKey, splitKey: splitKey, mean: mean } };
});
