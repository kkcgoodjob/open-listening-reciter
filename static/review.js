/*!
 * review.js — 句子级艾宾浩斯复习内核（零依赖 UMD）
 * 浏览器挂 window.ReviewCore，Node 下 require 供测试。
 *
 * 只管"什么时候该复习、这次打卡算不算数"，不碰 DOM，也不碰录音。
 * 间隔沿用篇目级的 1 / 2 / 4 / 7 / 15 天。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.ReviewCore = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var EBBINGHAUS_DAYS = [1, 2, 4, 7, 15];
  var AUTO_THRESHOLD = 70;   // 复述/听写综合分低于这个值才自动排进复习
  var DAY = 86400000;

  function num(v) { return typeof v === 'number' && isFinite(v) ? v : null; }

  /** 第 stage 轮结束后，下一次该在什么时候复习；跑完 5 轮返回 null（表示毕业） */
  function nextAt(stage, now) {
    if (stage >= EBBINGHAUS_DAYS.length) return null;
    return now + EBBINGHAUS_DAYS[stage] * DAY;
  }

  /** 新建一条复习记录（第 0 轮，1 天后到期） */
  function create(now, meta) {
    var base = meta || {};
    return {
      stage: 0,
      lastAt: now,
      nextAt: nextAt(0, now),
      score: num(base.score),
      source: base.source || 'speech',
      addedAt: now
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
      return { ok: false, reason: 'finished', rec: rec, message: '这句已经完成全部 5 轮复习' };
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
      addedAt: rec.addedAt
    };
    return {
      ok: true,
      reason: 'ok',
      rec: updated,
      message: finished
        ? '恭喜！这句已完成全部 5 轮复习'
        : '打卡成功！下次复习安排在 ' + EBBINGHAUS_DAYS[stage] + ' 天后'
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

  /** "第 2/5 轮 · 3 天后复习" 这类状态文案 */
  function statusText(rec, now) {
    if (!rec) return '未排期';
    if (rec.stage >= EBBINGHAUS_DAYS.length) return '已完成全部 5 轮复习';
    if (isDue(rec, now)) return '第 ' + (rec.stage + 1) + '/5 轮 · 今日到期需复习';
    var left = Math.max(0, Math.ceil((rec.nextAt - now) / DAY));
    return '第 ' + (rec.stage + 1) + '/5 轮 · ' + (left === 0 ? '今天稍后复习' : left + ' 天后复习');
  }

  return {
    EBBINGHAUS_DAYS: EBBINGHAUS_DAYS,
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
