/*!
 * dataset.js — 练习数据集导出（零依赖 UMD）
 * 目标：把本机练习记录导成一份可复用的匿名数据集，供自己复盘或公开共享。
 * 只导"能被测量的数"，不导录音本身、不导译文、不导笔记正文。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.DatasetCore = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var COLUMNS = [
    'passage_id', 'sentence_no', 'word_count', 'attempt_no', 'attempt_at',
    'score', 'band', 'duration_ratio', 'wpm', 'pause_count', 'pause_total_ms',
    'start_delay_ms', 'hit_rate', 'tail_drop_semitones'
  ];

  function hashId(str) {
    var h = 5381;
    var s = String(str || '');
    for (var i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0;
    return 'p' + h.toString(36);
  }

  function wordsOf(text) {
    return String(text || '').trim().split(/\s+/).filter(Boolean).length;
  }

  /**
   * @param {{passages:Array, speech:Object}} state
   * @returns {Array<Object>} 一行 = 一次录音尝试
   */
  function buildRows(state) {
    var rows = [];
    var passages = (state && state.passages) || [];
    passages.forEach(function (p, pIdx) {
      var pid = hashId(p.id || ('p' + pIdx));
      (p.sentences || []).forEach(function (sen, sIdx) {
        var key = (p.id || ('p' + pIdx)) + '::' + sIdx;
        var rec = (state.speech || {})[key];
        if (!rec) return;
        var attempts = Array.isArray(rec.attempts) && rec.attempts.length
          ? rec.attempts
          : [{ at: rec.at || null, score: rec.score, band: rec.band, ratio: rec.ratio, wpm: rec.wpm, pauseCount: rec.pauseCount, pauseTotalMs: rec.pauseTotalMs, startMs: rec.startMs }];
        attempts.forEach(function (a, i) {
          rows.push({
            passage_id: pid,
            sentence_no: sIdx + 1,
            word_count: wordsOf(sen.en || ''),
            attempt_no: i + 1,
            attempt_at: a.at ? new Date(a.at).toISOString() : '',
            score: numOrEmpty(a.score),
            band: numOrEmpty(a.band),
            duration_ratio: numOrEmpty(a.ratio),
            wpm: numOrEmpty(a.wpm),
            pause_count: numOrEmpty(a.pauseCount),
            pause_total_ms: numOrEmpty(a.pauseTotalMs),
            start_delay_ms: numOrEmpty(a.startMs),
            hit_rate: numOrEmpty(a.hitRate),
            tail_drop_semitones: numOrEmpty(a.tailDrop)
          });
        });
      });
    });
    rows.sort(function (x, y) {
      if (x.passage_id !== y.passage_id) return x.passage_id < y.passage_id ? -1 : 1;
      if (x.sentence_no !== y.sentence_no) return x.sentence_no - y.sentence_no;
      return x.attempt_no - y.attempt_no;
    });
    return rows;
  }

  function numOrEmpty(v) {
    return typeof v === 'number' && isFinite(v) ? Math.round(v * 1000) / 1000 : '';
  }

  function csvCell(v) {
    var s = v === null || v === undefined ? '' : String(v);
    return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }

  function toCsv(rows) {
    var list = rows || [];
    var head = COLUMNS.join(',');
    var body = list.map(function (r) {
      return COLUMNS.map(function (c) { return csvCell(r[c]); }).join(',');
    }).join('\n');
    return body ? head + '\n' + body : head;
  }

  /** 数据说明：跟着 CSV 一起导出，别人拿到知道每列是什么 */
  function dataCard(rows) {
    var list = rows || [];
    var passages = {};
    list.forEach(function (r) { passages[r.passage_id] = true; });
    return [
      '# 雅思精听复述练习数据集',
      '',
      '- 行数（录音尝试）：' + list.length,
      '- 篇目数：' + Object.keys(passages).length,
      '- 生成时间：' + new Date().toISOString(),
      '- 导出工具：Open Listening Reciter（本机导出，未上传任何服务器）',
      '',
      '## 列说明',
      '',
      '| 列 | 含义 |',
      '| --- | --- |',
      '| passage_id | 篇目编号（原名做了哈希，不含标题） |',
      '| sentence_no | 第几句 |',
      '| word_count | 原句词数 |',
      '| attempt_no | 这是第几次录同一句（1 = 第一次） |',
      '| score | 同速复述综合分 0–100（时长比 + 语速 + 停顿 + 起句延迟加权） |',
      '| band | 口语流利与连贯（FC）折算分，仅覆盖 fluency & coherence |',
      '| duration_ratio | 你的时长 / 原句时长（1.0 = 一样长） |',
      '| wpm | 你的语速（词/分钟） |',
      '| pause_count | 停顿次数（>0.3s 的静音段） |',
      '| pause_total_ms | 停顿总时长（毫秒） |',
      '| start_delay_ms | 起句延迟（毫秒） |',
      '| hit_rate | 词级命中率（点过「对照原文查漏词」才有） |',
      '| tail_drop_semitones | 句尾相对句首的半音差（负 = 下坠） |',
      '',
      '## 不含什么',
      '',
      '- 不包含录音文件、转写原文、中文译文、笔记与单词本；',
      '- 不包含任何账号、设备或位置信息；',
      '- 空值表示"这项当时没测"，不是 0。',
      ''
    ].join('\n');
  }

  return {
    COLUMNS: COLUMNS,
    hashId: hashId,
    buildRows: buildRows,
    toCsv: toCsv,
    dataCard: dataCard
  };
});
