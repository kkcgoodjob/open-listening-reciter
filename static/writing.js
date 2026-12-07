/**
 * 写作体检内核：纯规则、不联网、不给假分数。
 * 目标是把「雅思写作四项评分里能自动量化的部分」摊开给用户看：
 * 任务长度、段落、句长分布、词汇多样性、连接词、常见机械错误。
 *
 * 用法：
 *   const r = WritingCoach.analyze(essay, { task: 'task2' });
 * 返回：{ words, sentences, paragraphs, avgSentenceWords, longRatio, ttr,
 *        linkers: {total, kinds, used: []}, repeated: [{word, count}],
 *        issues: [{type, msg, hint}], checklist: [{label, value, tone}],
 *        tips: [string], target, meetsTarget, version }
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.WritingCoach = factory();
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  const VERSION = 1;

  const TARGETS = { task1: 150, task2: 250, general: 180 };

  const STOPWORDS = new Set(('a an the and or but if while of to in on at for with from by as is are was were be been being ' +
    'it its this that these those i you he she we they me him her us them my your his their our ' +
    'do does did done have has had not no so than then there here which who whom whose what when where why how ' +
    'can could will would shall should may might must also just very really more most much many some any ' +
    'about into over under between among during before after above below up down out off again further once ' +
    'all both each few other such only own same too s t don now').split(/\s+/));

  const LINKERS = [
    'however', 'nevertheless', 'nonetheless', 'therefore', 'thus', 'consequently', 'moreover', 'furthermore',
    'in addition', 'additionally', 'besides', 'on the other hand', 'in contrast', 'by contrast', 'whereas',
    'although', 'even though', 'despite', 'in spite of', 'because', 'since', 'as a result', 'due to',
    'for example', 'for instance', 'such as', 'namely', 'in particular', 'first', 'firstly', 'second',
    'secondly', 'third', 'finally', 'lastly', 'in conclusion', 'to conclude', 'overall', 'in summary',
    'to sum up', 'in short', 'meanwhile', 'subsequently', 'initially', 'eventually'
  ];

  const WEAK_WORDS = {
    'very': 'quite / remarkably / particularly（或直接换成更强的形容词）',
    'really': 'genuinely / considerably',
    'a lot of': 'a considerable number of / a great deal of',
    'lots of': 'numerous / a wide range of',
    'things': 'factors / aspects / issues（说清楚是什么）',
    'stuff': 'material / elements',
    'good': 'beneficial / effective / favourable',
    'bad': 'detrimental / harmful / adverse',
    'get': 'obtain / receive / become（看语境）',
    'big': 'substantial / significant',
    'nice': 'pleasant / favourable'
  };

  const CONTRACTIONS = /\b\w+'(?:t|re|ve|ll|d|m)\b|\b(?:can|won|isn|aren|doesn|didn|don|wasn|weren)'t\b/gi;

  const A_EXCEPTIONS = ['university', 'universities', 'user', 'users', 'unique', 'unit', 'union', 'european', 'one', 'useful', 'usual', 'uniform'];

  function splitSentences(text) {
    return String(text || '')
      .replace(/\s+/g, ' ')
      .split(/(?<=[.!?])\s+/)
      .map(s => s.trim())
      .filter(s => s.length > 0);
  }

  function words(text) {
    const m = String(text || '').match(/[A-Za-z][A-Za-z'’-]*/g) || [];
    return m.map(w => w.replace(/[’]/g, "'"));
  }

  function countLinkers(lowerText) {
    const used = [];
    LINKERS.forEach(l => {
      const re = new RegExp('\\b' + l.replace(/ /g, '\\s+') + '\\b', 'g');
      const n = (lowerText.match(re) || []).length;
      if (n > 0) used.push({ linker: l, count: n });
    });
    return { total: used.reduce((a, b) => a + b.count, 0), kinds: used.length, used };
  }

  function repeatedContentWords(list) {
    const map = new Map();
    list.forEach(raw => {
      const w = raw.toLowerCase();
      if (w.length < 4 || STOPWORDS.has(w)) return;
      map.set(w, (map.get(w) || 0) + 1);
    });
    return [...map.entries()]
      .filter(([, c]) => c >= 4)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([word, count]) => ({ word, count }));
  }

  function findIssues(text, metrics) {
    const issues = [];
    const push = (type, msg, hint) => issues.push({ type, msg, hint });

    const aVowel = text.match(/\ba\s+([aeiou][a-z]+)/gi) || [];
    aVowel.slice(0, 3).forEach(m => {
      const word = m.split(/\s+/)[1] || '';
      if (A_EXCEPTIONS.some(x => word.toLowerCase().startsWith(x))) return;
      push('冠词', `「${m}」应为 an`, '元音音素开头的词前用 an，注意 university 这类发音是 /juː/ 的例外');
    });

    const anConsonant = text.match(/\ban\s+([bcdfgjklmnpqrstvwxyz][a-z]+)/gi) || [];
    anConsonant.slice(0, 3).forEach(m => {
      const word = (m.split(/\s+/)[1] || '').toLowerCase();
      if (['hour', 'honest', 'honor', 'honour', 'heir'].some(x => word.startsWith(x))) return;
      push('冠词', `「${m}」应为 a`, '辅音音素开头用 a，hour / honest 这类不发音 h 例外');
    });

    if (/\S {2,}\S/.test(text)) push('格式', '有多余空格', '句内、标点后只留一个空格');
    if (/[A-Za-z],[A-Za-z]/.test(text)) push('格式', '逗号后缺空格', '逗号后补一个空格，读起来才像英文');
    if (/\s+[.,!?]/.test(text)) push('格式', '标点前多了空格', '英文标点紧跟单词，不留空格');

    const sentences = metrics.sentenceList;
    const lowerStarts = sentences.filter(s => /^[a-z]/.test(s)).slice(0, 2);
    lowerStarts.forEach(s => push('大小写', `句子开头小写：${s.slice(0, 24)}…`, '每句首字母大写'));

    const dup = text.match(/\b([A-Za-z]{3,})\s+\1\b/i);
    if (dup) push('重复', `连续重复用词：${dup[1]}` , '删掉一个，或换个说法');

    const contra = text.match(CONTRACTIONS);
    if (contra) push('语域', `用了缩写 ${contra.slice(0, 3).join('、')}`, '学术写作把 don\'t 写成 do not，it\'s 写成 it is');

    Object.keys(WEAK_WORDS).forEach(w => {
      const re = new RegExp('\\b' + w.replace(/ /g, '\\s+') + '\\b', 'gi');
      const n = (text.match(re) || []).length;
      if (n >= 2) push('用词', `「${w}」出现 ${n} 次`, '可换成：' + WEAK_WORDS[w]);
    });

    if (metrics.words >= 120 && metrics.paragraphs < 3) {
      push('结构', `只有 ${metrics.paragraphs} 段`, 'Task 2 建议 4 段：引言 / 两个主体段 / 结论');
    }
    if (metrics.avgSentenceWords > 28) {
      push('句长', `平均句长 ${metrics.avgSentenceWords} 词`, '过长容易失控，挑 1–2 句拆成短句');
    }
    if (metrics.longRatio > 0.45) {
      push('句长', `${Math.round(metrics.longRatio * 100)}% 的句子超过 25 词`, '长短句交替，别一路长句');
    }
    const uniqTypes = new Set(issues.map(i => i.type));
    if (uniqTypes.size >= 5) return issues.slice(0, 8);
    return issues;
  }

  function analyze(text, opts) {
    const options = opts || {};
    const task = TARGETS[options.task] ? options.task : 'task2';
    const target = TARGETS[task];
    const raw = String(text || '');
    const list = words(raw);
    const sentenceList = splitSentences(raw);
    const paragraphs = raw.split(/\n\s*\n/).map(p => p.trim()).filter(Boolean);
    const lower = raw.toLowerCase();

    const wordCount = list.length;
    const sentenceCount = sentenceList.length;
    const lengths = sentenceList.map(s => words(s).length).filter(n => n > 0);
    const avg = lengths.length ? lengths.reduce((a, b) => a + b, 0) / lengths.length : 0;
    const longRatio = lengths.length ? lengths.filter(n => n > 25).length / lengths.length : 0;
    const uniq = new Set(list.map(w => w.toLowerCase()));
    const ttr = wordCount ? uniq.size / wordCount : 0;
    const linkers = countLinkers(lower);
    const repeated = repeatedContentWords(list);

    const metrics = {
      words: wordCount,
      sentences: sentenceCount,
      paragraphs: paragraphs.length,
      avgSentenceWords: Math.round(avg * 10) / 10,
      longRatio: Math.round(longRatio * 100) / 100,
      ttr: Math.round(ttr * 1000) / 1000,
      sentenceList
    };

    const issues = wordCount ? findIssues(raw, metrics) : [];
    const meetsTarget = wordCount >= target;

    const checklist = [
      { label: '字数', value: `${wordCount} / ${target}`, tone: meetsTarget ? 'ok' : 'warn' },
      { label: '段落', value: String(metrics.paragraphs), tone: metrics.paragraphs >= 3 ? 'ok' : 'warn' },
      { label: '句子', value: String(sentenceCount), tone: sentenceCount >= 8 ? 'ok' : 'warn' },
      { label: '平均句长', value: `${metrics.avgSentenceWords} 词`, tone: metrics.avgSentenceWords > 28 ? 'warn' : 'ok' },
      { label: '长句占比', value: `${Math.round(metrics.longRatio * 100)}%`, tone: metrics.longRatio > 0.45 ? 'warn' : 'ok' },
      { label: '词汇多样性', value: ttr.toFixed(2), tone: ttr < 0.4 ? 'warn' : 'ok' },
      { label: '连接词', value: `${linkers.total} 次 / ${linkers.kinds} 种`, tone: linkers.kinds >= 3 ? 'ok' : 'warn' }
    ];

    const tips = [];
    if (!meetsTarget) tips.push(`还差 ${target - wordCount} 词到 ${task === 'task1' ? 'Task 1' : 'Task 2'} 下限，先补够再谈表达。`);
    if (linkers.kinds < 3) tips.push('连接词种类偏少，至少凑齐「递进 / 转折 / 因果 / 举例」各一个。');
    if (ttr < 0.4) tips.push('同一个词反复出现，挑最高频的两三个换同义表达。');
    if (metrics.paragraphs < 3) tips.push('分段是最容易拿分的地方：引言—主体—结论，先把骨架搭出来。');
    if (!tips.length) tips.push('基础指标都过了，下一步挑 3 句最长的句子手动拆短，读一遍是否更清楚。');

    const { sentenceList: _ignored, ...rest } = metrics;
    return {
      version: VERSION,
      task,
      target,
      meetsTarget,
      ...rest,
      linkers,
      repeated,
      issues,
      checklist,
      tips
    };
  }

  // 导出 Markdown 体检单，方便存进笔记
  function toMarkdown(result, essay) {
    const lines = [];
    lines.push('# 写作体检单', '');
    lines.push(`- 任务：${result.task === 'task1' ? 'Task 1' : result.task === 'general' ? 'General' : 'Task 2'}`);
    lines.push(`- 字数：${result.words} / ${result.target}${result.meetsTarget ? '' : '（未达标）'}`);
    lines.push(`- 段落：${result.paragraphs} · 句子：${result.sentences} · 平均句长：${result.avgSentenceWords} 词`);
    lines.push(`- 词汇多样性（TTR）：${result.ttr} · 长句占比：${Math.round(result.longRatio * 100)}%`);
    lines.push(`- 连接词：${result.linkers.total} 次 / ${result.linkers.kinds} 种`);
    lines.push('', '## 体检项', '');
    result.checklist.forEach(c => lines.push(`- ${c.tone === 'ok' ? '✅' : '⚠️'} ${c.label}：${c.value}`));
    lines.push('', '## 可改点', '');
    if (result.issues.length) {
      result.issues.forEach(i => lines.push(`- **${i.type}** ${i.msg} —— ${i.hint}`));
    } else {
      lines.push('- 没扫到机械错误（冠词 / 格式 / 缩写 / 重复）。');
    }
    if (result.repeated.length) {
      lines.push('', '## 高频词', '');
      result.repeated.forEach(r => lines.push(`- ${r.word} × ${r.count}`));
    }
    lines.push('', '## 下一步', '');
    result.tips.forEach(t => lines.push(`- ${t}`));
    if (essay) {
      lines.push('', '## 原文', '', '```text', String(essay).trim(), '```');
    }
    lines.push('', '> 这是规则体检，不是考官评分；band 分请以人工批改为准。');
    return lines.join('\n');
  }

  // 两版对比：只比能客观量化的项，delta 以「新 - 旧」为准
  function compare(oldR, newR) {
    if (!oldR || !newR) return { rows: [], verdict: '缺一篇结果，先各体检一次' };
    const metric = (label, a, b, higherBetter, unit) => {
      const delta = Math.round((b - a) * 1000) / 1000;
      return {
        label,
        from: a,
        to: b,
        delta,
        unit: unit || '',
        better: delta === 0 ? 'same' : ((delta > 0) === higherBetter ? 'up' : 'down')
      };
    };
    // 兼容两种形状：analyze() 的完整结果，以及历史里的精简快照（linkersKinds / issueCount）
    const kinds = r => (r.linkers ? r.linkers.kinds : (r.linkersKinds || 0));
    const issueN = r => (Array.isArray(r.issues) ? r.issues.length : (r.issueCount || 0));
    const rows = [
      metric('字数', oldR.words, newR.words, true),
      metric('段落', oldR.paragraphs, newR.paragraphs, true),
      metric('平均句长', oldR.avgSentenceWords, newR.avgSentenceWords, false, ' 词'),
      metric('长句占比', Math.round(oldR.longRatio * 100), Math.round(newR.longRatio * 100), false, '%'),
      metric('词汇多样性', oldR.ttr, newR.ttr, true),
      metric('连接词种类', kinds(oldR), kinds(newR), true, ' 种'),
      metric('可改点', issueN(oldR), issueN(newR), false, ' 处')
    ];
    // 两版都有 AI 估计时才比 band，否则这一行没有意义
    const oldBand = oldR.ai && typeof oldR.ai.band === 'number' ? oldR.ai.band : null;
    const newBand = newR.ai && typeof newR.ai.band === 'number' ? newR.ai.band : null;
    if (oldBand !== null && newBand !== null) rows.push(metric('AI band', oldBand, newBand, true));
    const improved = rows.filter(r => r.better === 'up').length;
    const worse = rows.filter(r => r.better === 'down').length;
    const verdict = improved > worse
      ? `共 ${improved} 项变好、${worse} 项变差，整体在往前走。`
      : improved === worse
        ? `变好 ${improved} 项、变差 ${worse} 项，各有取舍。`
        : `变好 ${improved} 项、变差 ${worse} 项，这一版指标退步了，先看字数与句长是不是被改坏了。`;
    return { rows, verdict };
  }


  // 词级 diff：给「两版对比」用。按词（含标点）做 LCS，返回连续片段。
  // 只做展示，不参与任何评分；超长文本直接放弃比对，避免 O(n*m) 卡住页面。
  function wordTokens(text) {
    return String(text || '').match(/[A-Za-z0-9']+|[^\sA-Za-z0-9']/g) || [];
  }

  function joinTokens(tokens) {
    let out = '';
    tokens.forEach((t, i) => {
      const punct = /^[.,!?;:…'"()\-–—]$/.test(t);
      if (i === 0 || punct) out += t;
      else out += ' ' + t;
    });
    return out;
  }

  function wordDiff(oldText, newText) {
    const a = wordTokens(oldText);
    const b = wordTokens(newText);
    if (!a.length || !b.length) return [{ type: 'same', tokens: b.length ? b : a, text: joinTokens(b.length ? b : a) }];
    if (a.length * b.length > 250000) {
      return [{ type: 'same', tokens: b, text: joinTokens(b) }];
    }
    const n = a.length;
    const m = b.length;
    const dp = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
    for (let i = 1; i <= n; i++) {
      for (let j = 1; j <= m; j++) {
        dp[i][j] = a[i - 1].toLowerCase() === b[j - 1].toLowerCase()
          ? dp[i - 1][j - 1] + 1
          : Math.max(dp[i - 1][j], dp[i][j - 1]);
      }
    }
    const stack = [];
    let i = n;
    let j = m;
    while (i > 0 || j > 0) {
      if (i > 0 && j > 0 && a[i - 1].toLowerCase() === b[j - 1].toLowerCase()) {
        stack.push({ type: 'same', token: a[i - 1] }); i--; j--;
      } else if (j > 0 && (i === 0 || dp[i][j - 1] >= dp[i - 1][j])) {
        stack.push({ type: 'add', token: b[j - 1] }); j--;
      } else {
        stack.push({ type: 'del', token: a[i - 1] }); i--;
      }
    }
    const out = [];
    stack.reverse().forEach(seg => {
      const last = out[out.length - 1];
      if (last && last.type === seg.type) last.tokens.push(seg.token);
      else out.push({ type: seg.type, tokens: [seg.token] });
    });
    out.forEach(seg => { seg.text = joinTokens(seg.tokens); });
    return out;
  }

  return { VERSION, TARGETS, analyze, toMarkdown, compare, wordDiff };

});
