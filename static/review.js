/*!
 * review.js — 句子级艾宾浩斯复习内核（零依赖 UMD）
 * 浏览器挂 window.ReviewCore，Node 下 require 供测试。
 *
 * 只管"什么时候该复习、这次打卡算不算数"，不碰 DOM，也不碰录音。
 * 间隔是八段（Echo Loop 口径）：当天 6 小时 → D1 → D2 → D4 → D7 → D14 → D28 结业。
 * 当天那一轮挡掉最大的一块遗忘，D28 给"这篇结业"的收尾感。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.ReviewCore = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // 单位是天；0.25 天 = 6 小时，是"学完当天再回来一次"的那一轮
  var EBBINGHAUS_DAYS = [0.25, 1, 2, 4, 7, 14, 28];
  var STAGE_LABELS = ['当天 6 小时后', '第 1 天', '第 2 天', '第 4 天', '第 7 天', '第 14 天', '第 28 天'];
  var SCHED_VERSION = 2;   // 1 = 旧的 1/2/4/7/15 五轮；2 = 八段
  var AUTO_THRESHOLD = 70;   // 复述/听写综合分低于这个值才自动排进复习
  var DAY = 86400000;

  function num(v) { return typeof v === 'number' && isFinite(v) ? v : null; }

  /** 0.25 → "6 小时后"，1 → "1 天后" */
  function intervalText(days) {
    var d = num(days);
    if (d === null) return '';
    if (d < 1) return Math.max(1, Math.round(d * 24)) + ' 小时后';
    return d + ' 天后';
  }

  /** 每一段的间隔文案，给界面和导出共用 */
  function stageLabel(stage) {
    if (stage >= EBBINGHAUS_DAYS.length) return '已结业（D28）';
    return STAGE_LABELS[stage] || intervalText(EBBINGHAUS_DAYS[stage]);
  }

  /**
   * 旧记录迁移：旧版第 s 轮（0..4）的 nextAt 是按 1/2/4/7/15 算的，
   * 直接套新数组会整体提前。做法是把轮次往后挪一位（旧 s → 新 s+1），
   * nextAt 原样保留，所以用户已经排好的时间不变；旧版第 5 轮=毕业 → 新 7 轮。
   * 迁移过的记录打 sched 标记，重复调用不会再挪。
   */
  function migrate(rec) {
    if (!rec || rec.sched === SCHED_VERSION) return rec;
    var stage = num(rec.stage);
    if (stage === null) return rec;
    var done = stage >= 5;
    var next = done ? EBBINGHAUS_DAYS.length : Math.min(EBBINGHAUS_DAYS.length, stage + 1);
    return {
      stage: next,
      lastAt: num(rec.lastAt),
      nextAt: done ? null : num(rec.nextAt),
      score: rec.score === undefined ? null : rec.score,
      source: rec.source || 'speech',
      addedAt: num(rec.addedAt),
      sched: SCHED_VERSION
    };
  }

  /** 第 stage 轮结束后，下一次该在什么时候复习；跑完八段返回 null（表示结业） */
  function nextAt(stage, now) {
    if (stage >= EBBINGHAUS_DAYS.length) return null;
    return now + EBBINGHAUS_DAYS[stage] * DAY;
  }

  /** 新建一条复习记录（第 0 轮，6 小时后到期） */
  function create(now, meta) {
    var base = meta || {};
    return {
      stage: 0,
      lastAt: now,
      nextAt: nextAt(0, now),
      score: num(base.score),
      source: base.source || 'speech',
      addedAt: now,
      sched: SCHED_VERSION
    };
  }

  /** 是否到期（毕业的不算） */
  function isDue(rec, now) {
    if (!rec) return false;
    if (rec.stage >= EBBINGHAUS_DAYS.length) return false;
    return num(rec.nextAt) !== null && rec.nextAt <= now;
  }

  /**
   * 打卡推进一轮。
   * 返回 { ok, reason, rec, message }
   * - ok=false 时不修改任何东西，调用方原样保留旧记录
   */
  function advance(rec, now) {
    if (!rec) return { ok: false, reason: 'missing', rec: rec, message: '这句不在复习计划里' };
    if (rec.stage >= EBBINGHAUS_DAYS.length) {
      return { ok: false, reason: 'finished', rec: rec, message: '这句已经结业（八段走完）' };
    }
    if (!isDue(rec, now)) {
      var hours = Math.max(1, Math.ceil((rec.nextAt - now) / 3600000));
      return { ok: false, reason: 'early', rec: rec, message: '还没到复习时间（约 ' + hours + ' 小时后），提前打卡会让遗忘曲线失效' };
    }
    var stage = rec.stage + 1;
    var finished = stage >= EBBINGHAUS_DAYS.length;
    var updated = {
      stage: stage,
      lastAt: now,
      nextAt: nextAt(stage, now),
      score: rec.score,
      source: rec.source,
      addedAt: rec.addedAt,
      sched: SCHED_VERSION
    };
    return {
      ok: true,
      reason: 'ok',
      rec: updated,
      message: finished
        ? '恭喜！这句已经走完八段，D28 结业'
        : '打卡成功！下次复习：' + intervalText(EBBINGHAUS_DAYS[stage])
    };
  }

  /** 分数够差才自动进复习队列；分数拿不到就不排（不猜） */
  function shouldAutoEnqueue(score) {
    var v = num(score);
    return v !== null && v < AUTO_THRESHOLD;
  }

  /**
   * 从历史成绩里挑出「该复习但还没排期」的句子（补排用，纯函数）。
   * items: [{ key, score, hard, source }]
   *   - score 有值且 < 阈值 → 候选（来源按 source）
   *   - score 为 null 但 hard=true（连错两次的难句）→ 候选，分数未知
   *   - score >= 阈值 → 跳过（掌握得还行，且不在本次补排范围）
   * existing: state.sentenceReviews，已在计划里的跳过，不重启轮次
   * 返回按分数从低到高排序（分数未知的排最后）
   */
  function pickCandidates(items, existing, threshold) {
    var th = num(threshold);
    if (th === null) th = AUTO_THRESHOLD;
    var seen = {};
    Object.keys(existing || {}).forEach(function (k) { seen[k] = true; });
    var out = [];
    (items || []).forEach(function (it) {
      if (!it || !it.key || seen[it.key]) return;
      var s = num(it.score);
      if (s === null) {
        if (it.hard) out.push({ key: it.key, score: null, source: it.source || 'dictation' });
        return;
      }
      if (s >= th) return;
      out.push({ key: it.key, score: s, source: it.source || 'speech' });
    });
    out.sort(function (a, b) {
      if (a.score === null && b.score === null) return 0;
      if (a.score === null) return 1;
      if (b.score === null) return -1;
      return a.score - b.score;
    });
    return out;
  }

  /** 统计：到期几条、进行中几条、毕业几条 */
  function summarize(map, now) {
    var due = 0, active = 0, finished = 0;
    Object.keys(map || {}).forEach(function (k) {
      var rec = map[k];
      if (!rec) return;
      if (rec.stage >= EBBINGHAUS_DAYS.length) { finished += 1; return; }
      active += 1;
      if (isDue(rec, now)) due += 1;
    });
    return { due: due, active: active, finished: finished, total: active + finished };
  }

  /** "第 2/7 轮（第 1 天）· 3 天后复习" 这类状态文案 */
  function statusText(rec, now) {
    if (!rec) return '未排期';
    var total = EBBINGHAUS_DAYS.length;
    if (rec.stage >= total) return '已结业（八段走完）';
    var head = '第 ' + (rec.stage + 1) + '/' + total + ' 轮（' + stageLabel(rec.stage) + '）';
    if (isDue(rec, now)) return head + ' · 到期需复习';
    var ms = Math.max(0, rec.nextAt - now);
    var text = ms < DAY ? intervalText(ms / DAY) : Math.ceil(ms / DAY) + ' 天后';
    return head + ' · ' + (ms === 0 ? '现在就能复习' : text + '复习');
  }

  return {
    EBBINGHAUS_DAYS: EBBINGHAUS_DAYS,
    STAGE_LABELS: STAGE_LABELS,
    SCHED_VERSION: SCHED_VERSION,
    TOTAL_STAGES: EBBINGHAUS_DAYS.length,
    intervalText: intervalText,
    stageLabel: stageLabel,
    migrate: migrate,
    AUTO_THRESHOLD: AUTO_THRESHOLD,
    nextAt: nextAt,
    create: create,
    isDue: isDue,
    advance: advance,
    shouldAutoEnqueue: shouldAutoEnqueue,
    pickCandidates: pickCandidates,
    summarize: summarize,
    statusText: statusText
  };
});
