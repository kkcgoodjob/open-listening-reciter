const test = require('node:test');
const assert = require('node:assert');
const Report = require('../static/report.js');

const base = () => ({
  title: '雅思听力难句 Demo',
  generatedAt: new Date('2026-12-06T19:10:00+08:00').getTime(),
  studySeconds: 840,
  sentences: [
    { no: 1, en: 'The majority of the participants were reluctant to admit it.', cn: '多数参与者不愿承认。', score: 88, band: 7.0, ratio: 1.02, wpm: 180, pauseCount: 0, startMs: 500 },
    { no: 2, en: 'Despite the announcement, the funding has not been restored.', cn: '尽管有公告，资金仍未恢复。', score: 74, band: 6.5, ratio: 1.09, wpm: 165, pauseCount: 1, startMs: 600 },
    { no: 3, en: 'Researchers recommend that students review their notes.', cn: '研究者建议学生复习笔记。', score: 62, band: 6.0, ratio: 1.28, wpm: 150, pauseCount: 3, startMs: 1800 }
  ],
  mistakes: [
    { word: 'difficulty', count: 2, spell: 2 },
    { word: 'restore', count: 1, wrong: 1 },
    { word: 'funding', count: 1, miss: 1 }
  ],
  hardSentences: [{ idx: 2, en: 'Researchers recommend that students review their notes.', cn: '研究者建议学生复习笔记。' }]
});

test('总体统计：均值、通过数、最弱句', () => {
  const r = Report.buildReport(base());
  assert.equal(r.stats.total, 3);
  assert.equal(r.stats.recorded, 3);
  assert.equal(r.stats.coverage, 1);
  assert.equal(r.stats.avgScore, 74.7);
  assert.equal(r.stats.passCount, 1);
  assert.deepEqual(r.stats.weakest, { no: 3, score: 62 });
  assert.deepEqual(r.stats.best, { no: 1, score: 88 });
  assert.equal(r.stats.studyMinutes, 14);
});

test('FC 折算只统计有值的句子', () => {
  const input = base();
  input.sentences[1].band = null;
  const r = Report.buildReport(input);
  assert.equal(r.stats.fcAvg, 6.5);
  assert.equal(r.stats.fcMin, 6.0);
  assert.equal(r.stats.fcMax, 7.0);
  assert.equal(r.rows[1].band, null);
});

test('未录音的句子不进均值，也不当最弱句', () => {
  const input = base();
  input.sentences[2].score = null;
  input.sentences[2].band = null;
  const r = Report.buildReport(input);
  assert.equal(r.stats.recorded, 2);
  assert.equal(r.stats.avgScore, 81);
  assert.equal(r.stats.weakest.no, 2);
  assert.equal(r.rows[2].level, 'unrecorded');
  assert.match(Report.toMarkdown(r), /还有 1 句没录/);
});

test('空篇目：不报错，给出引导', () => {
  const r = Report.buildReport({ title: '空篇' });
  assert.equal(r.stats.total, 0);
  assert.equal(r.stats.avgScore, null);
  assert.equal(r.rows.length, 0);
  assert.ok(r.advice.length >= 1);
  const md = Report.toMarkdown(r);
  assert.match(md, /# 听力精练自检报告 · 空篇/);
  assert.match(md, /（这篇还没有句子）/);
});

test('错词按次数倒序，同次数按字母序', () => {
  const r = Report.buildReport(base());
  assert.deepEqual(r.mistakes.map(m => m.word), ['difficulty', 'funding', 'restore']);
  assert.equal(r.mistakes[0].kinds, '拼错 2');
  assert.equal(r.mistakes[2].kinds, '写错 1');
});

test('逐句建议：慢、碎、 hesitant 各给一条', () => {
  const r = Report.buildReport(base());
  const tips3 = r.rows[2].tips.join(' ');
  assert.match(tips3, /比原声慢 28%/);
  assert.match(tips3, /断了 3 次/);
  assert.match(tips3, /起句犹豫 1.8s/);
  assert.match(r.rows[0].tips.join(' '), /可以进下一句/);
});

test('Markdown 结构完整且表格行数对齐', () => {
  const r = Report.buildReport(base());
  const md = Report.toMarkdown(r);
  assert.match(md, /## 一、总体/);
  assert.match(md, /## 二、逐句成绩/);
  assert.match(md, /## 三、错词本/);
  assert.match(md, /## 四、难句本/);
  assert.match(md, /## 五、下一步建议/);
  const rowLines = md.split('\n').filter(l => /^\| \d+ \| /.test(l));
  assert.equal(rowLines.length, 3);
  assert.match(md, /流利度折算（FC 维度） \| 6\.5（区间 6\.0–7\.0）/);
  assert.match(md, /只差一点|要重练/);
});

test('Markdown 转义竖线，避免表格被撑坏', () => {
  const input = base();
  input.mistakes = [{ word: 'res|tore', count: 1, wrong: 1 }];
  const md = Report.toMarkdown(Report.buildReport(input));
  assert.match(md, /\| res\\\|tore \|/);
});

test('70-84 分且没有具体问题触发时，不硬夸"可以进下一句"', () => {
  const r = Report.buildReport({
    title: 't',
    sentences: [{ no: 1, en: 'x', score: 74, band: 6.5, ratio: 1.05, wpm: 165, pauseCount: 1, startMs: 800 }]
  });
  const tip = r.rows[0].tips.join(' ');
  assert.doesNotMatch(tip, /可以进下一句/);
  assert.match(tip, /还差一口气（74 分）/);
});
