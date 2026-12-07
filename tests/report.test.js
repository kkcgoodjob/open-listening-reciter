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

// ---------- 跨篇目汇总 ----------
const NOW = new Date('2026-12-06T20:00:00+08:00').getTime();
const day = n => NOW - n * 86400000;

const rollupInput = () => ({
  now: NOW,
  rangeDays: 7,
  passages: [
    {
      title: '篇目 A',
      sentences: [{ en: 'a1' }, { en: 'a2' }, { en: 'a3' }],
      points: {
        0: { score: 90, band: 7.5, at: day(0) },
        1: { score: 60, band: 5.5, at: day(1) },
        2: { score: 88, band: 7.0, at: day(1) }
      }
    },
    {
      title: '篇目 B',
      sentences: [{ en: 'b1' }, { en: 'b2' }],
      points: {
        0: { score: 70, band: 6.0, at: day(2) },
        1: { score: 99, band: 8.0, at: day(30) }   // 超出窗口
      }
    }
  ],
  studyByDay: { '2026-12-06': 600, '2026-12-05': 1200, '2026-11-01': 600 },
  mistakes: [{ word: 'difficulty', count: 2 }, { word: 'funding', count: 1 }]
});

test('汇总：只统计窗口内的录音', () => {
  const r = Report.buildRollup(rollupInput());
  assert.equal(r.kind, 'rollup');
  assert.equal(r.totals.recorded, 4);
  assert.equal(r.totals.days, 7);
  assert.equal(r.totals.avgScore, 77);
  assert.equal(r.totals.passCount, 2);
});

test('汇总：按天倒序，带时长', () => {
  const r = Report.buildRollup(rollupInput());
  assert.deepEqual(r.byDay.map(d => d.date), ['2026-12-06', '2026-12-05', '2026-12-04']);
  assert.equal(r.byDay[0].recorded, 1);
  assert.equal(r.byDay[0].minutes, 10);
  assert.equal(r.byDay[1].recorded, 2);
  assert.equal(r.byDay[1].avgScore, 74);
});

test('汇总：按篇目均分升序，带最弱句', () => {
  const r = Report.buildRollup(rollupInput());
  assert.deepEqual(r.byPassage.map(p => p.title), ['篇目 B', '篇目 A']);
  assert.equal(r.byPassage[0].recorded, 1);
  assert.equal(r.byPassage[0].total, 2);
  assert.equal(r.byPassage[1].worstNo, 2);
  assert.equal(r.byPassage[1].worstScore, 60);
});

test('汇总：累计时长只算窗口内', () => {
  const r = Report.buildRollup(rollupInput());
  assert.equal(r.totals.minutes, 30); // 10 + 20，11-01 那次不算
});

test('汇总：最该回炉按分数升序取前 5', () => {
  const r = Report.buildRollup(rollupInput());
  assert.equal(r.weakest[0].score, 60);
  assert.equal(r.weakest[0].title, '篇目 A');
  assert.equal(r.weakest[0].no, 2);
  assert.ok(r.weakest.length <= 5);
});

test('汇总：空窗口不炸，给出引导', () => {
  const r = Report.buildRollup({ now: NOW, rangeDays: 7, passages: [], mistakes: [] });
  assert.equal(r.totals.recorded, 0);
  assert.equal(r.totals.avgScore, null);
  assert.match(r.advice[0], /还没有录音/);
});

test('汇总 Markdown：六节齐全，表格行数对齐', () => {
  const md = Report.toMarkdown(Report.buildRollup(rollupInput()));
  ['一、总体', '二、按天', '三、按篇目', '四、最该回炉的句子', '五、错词', '六、下一步'].forEach(h => {
    assert.ok(md.includes('## ' + h), h);
  });
  assert.equal(md.split('\n').filter(l => /^\| \d{4}-\d{2}-\d{2} \|/.test(l)).length, 3);
  assert.match(md, /\| 篇目 B \| 1\/2 \| 70 \| 第 1 句（70 分） \|/);
});

test('汇总：最该回炉只列 85 分以下的句子', () => {
  const r = Report.buildRollup(rollupInput());
  assert.ok(r.weakest.every(s => s.score < 85), JSON.stringify(r.weakest.map(s => s.score)));
  assert.deepEqual(r.weakest.map(s => s.score), [60, 70]);
});

test('汇总：全部达标时给出换素材的建议，名单为空', () => {
  const input = rollupInput();
  input.passages = [{ title: 'X', sentences: [{ en: 'x' }], points: { 0: { score: 92, band: 8, at: NOW } } }];
  const r = Report.buildRollup(input);
  assert.equal(r.weakest.length, 0);
  assert.ok(r.advice.some(a => /都在 85 分以上/.test(a)));
});

// ---------------- 十篇里程碑 ----------------

test('buildMilestones 按覆盖率与掌握度分三档，并给出折线数据', () => {
  const { buildMilestones } = require('../static/report.js');
  const out = buildMilestones({
    passages: [
      { title: 'A', sentences: [{}, {}], points: { 0: { score: 90 }, 1: { score: 88 } }, mastered: 2, archived: true },
      { title: 'B', sentences: [{}, {}], points: { 0: { score: 72 } }, mastered: 0 },
      { title: 'C', sentences: [{}, {}], points: {}, mastered: 0 }
    ]
  });
  assert.equal(out.kind, 'milestone');
  assert.deepEqual(out.items.map(i => i.status), ['done', 'doing', 'todo']);
  assert.equal(out.items[0].avg, 89);
  assert.equal(out.items[1].avg, 72);
  assert.equal(out.items[2].avg, null);
  assert.deepEqual(out.stats, { done: 1, doing: 1, todo: 1, total: 3, avgAll: 81 });
});

test('buildMilestones 空输入不炸', () => {
  const { buildMilestones } = require('../static/report.js');
  const out = buildMilestones({ passages: [] });
  assert.deepEqual(out.items, []);
  assert.equal(out.stats.avgAll, null);
});

// ---------------- 六指标看板 ----------------

test('buildMetrics 输出六条序列，缺数据留空不猜', () => {
  const { buildMetrics } = require('../static/report.js');
  const out = buildMetrics([
    { no: 1, score: 72, band: 6.5, ratio: 1.03, wpm: 132, pauseCount: 2, hitRate: 88 },
    { no: 2, score: 64, band: 6.0, ratio: 1.15, wpm: 118, pauseCount: 4 },
    { no: 3, score: null, band: null, ratio: null, wpm: null, pauseCount: null }
  ]);
  assert.equal(out.kind, 'metrics');
  assert.equal(out.series.length, 6);
  const score = out.series.find(s => s.key === 'score');
  assert.deepEqual(score.values, [72, 64, null]);
  assert.equal(score.count, 2);
  assert.equal(score.avg, 68);
  const ratio = out.series.find(s => s.key === 'ratio');
  assert.deepEqual(ratio.values, [103, 115, null]);
  const hit = out.series.find(s => s.key === 'hitRate');
  assert.deepEqual(hit.values, [88, null, null]);
  assert.equal(hit.count, 1);
});

test('buildMetrics 空输入给六条空序列', () => {
  const { buildMetrics } = require('../static/report.js');
  const out = buildMetrics([]);
  assert.equal(out.series.length, 6);
  assert.equal(out.series[0].avg, null);
  assert.deepEqual(out.labels, []);
});

test('脱稿率：带提示的录音照收，但要单独算比例', () => {
  const input = base();
  input.sentences[0].hint = 0;
  input.sentences[1].hint = 2;
  input.sentences[2].hint = 3;
  const r = Report.buildReport(input);
  assert.equal(r.stats.recorded, 3);
  assert.equal(r.stats.hintFree, 1);
  assert.equal(r.stats.hintFreeRate, 0.33);
  assert.equal(r.rows[1].hint, 2, '逐句成绩里要留着这句用了哪级');
  const md = Report.toMarkdown(r);
  assert.ok(md.includes('脱稿') || md.includes('提示'), '成绩单要能看到这件事');
});

// ---------------- 距下一档差什么 ----------------

test('bandGaps：按平均值给出下一档门槛与差距', () => {
  const r = Report.buildReport(base());
  const byKey = Object.fromEntries(r.gaps.map(g => [g.key, g]));
  assert.equal(byKey.score.level, 'gap');
  assert.match(byKey.score.text, /74\.7 → 75/);
  assert.match(byKey.pause.text, /断 1\.3 次/);
  assert.match(byKey.ratio.text, /慢 13%/);
  assert.equal(byKey.start.level, 'gap');
  assert.match(byKey.start.text, /1\.0s → 收到 0\.8s 内/);
});

test('bandGaps：都在高档时打勾，不再催', () => {
  const input = base();
  input.sentences = [
    { no: 1, en: 'a b c', score: 92, band: 7.5, ratio: 1.0, wpm: 170, pauseCount: 0, startMs: 400, hitRate: 96 },
    { no: 2, en: 'd e f', score: 90, band: 7.5, ratio: 0.96, wpm: 175, pauseCount: 0, startMs: 500, hitRate: 95 }
  ];
  const r = Report.buildReport(input);
  const byKey = Object.fromEntries(r.gaps.map(g => [g.key, g]));
  assert.equal(byKey.score.level, 'ok');
  assert.equal(byKey.hitRate.level, 'ok');
  assert.equal(byKey.ratio.level, 'ok');
  assert.equal(byKey.pause.level, 'ok');
  assert.equal(byKey.start.level, 'ok');
});

test('bandGaps：没数据就不编（没录一句时只剩覆盖率提示）', () => {
  const r = Report.buildReport({ title: 'x', sentences: [{ no: 1, en: 'a' }, { no: 2, en: 'b' }] });
  assert.deepEqual(r.gaps.map(g => g.key), ['coverage']);
  assert.match(r.gaps[0].text, /还有 2 句没录/);
});

test('bandGaps：命中率低会算百分点差', () => {
  const g = Report.bandGaps({ hitRate: 78 });
  assert.equal(g[0].key, 'hitRate');
  assert.match(g[0].text, /78% → 85%/);
  assert.match(g[0].text, /还差 7 个百分点/);
});

test('toMarkdown 带上「距下一档差什么」一节', () => {
  const md = Report.toMarkdown(Report.buildReport(base()));
  assert.match(md, /## 四、距下一档差什么/);
  assert.match(md, /→ 综合分 74\.7/);
});
