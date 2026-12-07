/*!
 * focus.js — 专注模式内核（零依赖 UMD）
 * 浏览器挂 window.FocusCore，Node 下 require 供测试。
 *
 * 只回答"这一档到底关掉了什么"，不碰 DOM、不调系统接口：
 * 真正锁窗、拦快捷键由 focus_guard.py 做，界面只按这里给出的效果表执行。
 *
 * 三档是按"打扰来自哪一层"分的：
 *   1 轻 —— 只掐通知（系统弹窗、应用自己的提示），人还能随便切窗口；
 *   2 中 —— 再加"眼前只有这一件事"：别的窗口收起来，但仍允许你切出去看资料；
 *   3 深 —— 再加"手被按住"：切屏、开始菜单、Alt+F4 都拦掉，只剩这个界面。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.FocusCore = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var LEVELS = [
    {
      level: 0, key: 'off', name: '关闭', short: '关',
      desc: '正常使用，通知照常弹。'
    },
    {
      level: 1, key: 'light', name: '轻', short: '轻',
      desc: '只掐打扰：系统通知关掉，应用里的操作反馈照留。窗口照常切。'
    },
    {
      level: 2, key: 'medium', name: '中', short: '中',
      desc: '眼前只留这一件事：别的窗口收起来，屏幕中间不再蹦小提示，但不拦你切屏，需要查资料随时切。'
    },
    {
      level: 3, key: 'deep', name: '深', short: '深',
      desc: '手被按住：切屏、开始菜单、关窗口都被拦，前台只认这个界面。退出要按住解锁键 3 秒。'
    }
  ];

  // 深档最多锁这么久，防止把自己关在里面出不来
  var MAX_DEEP_MS = 4 * 60 * 60 * 1000;
  // 深档退出：按住解锁键的时长
  var UNLOCK_HOLD_MS = 3000;

  function normalize(level) {
    var n = Number(level);
    if (!isFinite(n)) return 0;
    n = Math.round(n);
    if (n < 0) return 0;
    if (n > 3) return 3;
    return n;
  }

  function meta(level) {
    return LEVELS[normalize(level)];
  }

  function sameOrHigher(a, b) { return normalize(a) >= normalize(b); }

  /**
   * 这一档的实际效果。界面和系统执行器都按这张表走，别在别处再写一遍 if。
   * blockAppLaunch 只做"尽力"——用户态没有驱动，开出来的程序能被立刻压回去，
   * 但拦不住它启动；界面文案里如实说，不承诺做不到的事。
   */
  function effects(level) {
    var n = normalize(level);
    return {
      suppressNotifications: n >= 1,  // 系统通知
      muteAppToasts: n >= 2,          // 应用自己的浮层提示（轻档保留，它是操作反馈不是打扰）
      hideSidebar: n >= 2,            // 收起素材库/侧栏，只留当前任务
      hideOtherWindows: n >= 2,       // 收起别的窗口
      blockWindowSwitching: n >= 3,   // 拦 Alt+Tab / Win / Ctrl+Esc
      blockAppLaunch: n >= 3,         // 新开的程序立刻被压回后面（尽力）
      requireHoldToExit: n >= 3,      // 退出要按住
      showExitPill: n >= 2
    };
  }

  /** 从 a 档切到 b 档，是不是"加深"——加深前要给一次确认 */
  function isEscalation(from, to) { return normalize(to) > normalize(from); }

  /** 深档退出提示 */
  function unlockHint(level) {
    if (normalize(level) < 3) return '';
    return '按住下面这个按钮 3 秒（或按 Ctrl+Alt+Shift+Q）退出深档';
  }

  /** 深档是否已经超时该自动放人 */
  function shouldAutoRelease(level, startedAt, now) {
    if (normalize(level) < 3) return false;
    if (!startedAt) return false;
    var t = Number(now || Date.now());
    return t - Number(startedAt) >= MAX_DEEP_MS;
  }

  /** 00:12:34，给专注计时条用 */
  function formatElapsed(ms) {
    var s = Math.max(0, Math.floor(Number(ms || 0) / 1000));
    var h = Math.floor(s / 3600);
    var m = Math.floor((s % 3600) / 60);
    var sec = s % 60;
    var pad = function (v) { return v < 10 ? '0' + v : String(v); };
    return (h > 0 ? h + ':' : '') + pad(m) + ':' + pad(sec);
  }

  /** 界面上那句"这一档到底关了什么"，别让用户猜 */
  function summary(level) {
    var e = effects(level);
    var parts = [];
    if (e.suppressNotifications) parts.push('系统通知已关');
    if (e.muteAppToasts) parts.push('应用提示静音');
    if (e.hideOtherWindows) parts.push('其他窗口已收起');
    if (e.blockWindowSwitching) parts.push('切屏已拦');
    if (e.blockAppLaunch) parts.push('新程序会被压回后面');
    return parts.length ? parts.join(' · ') : '无限制';
  }

  return {
    LEVELS: LEVELS,
    MAX_DEEP_MS: MAX_DEEP_MS,
    UNLOCK_HOLD_MS: UNLOCK_HOLD_MS,
    normalize: normalize,
    meta: meta,
    sameOrHigher: sameOrHigher,
    effects: effects,
    isEscalation: isEscalation,
    unlockHint: unlockHint,
    shouldAutoRelease: shouldAutoRelease,
    formatElapsed: formatElapsed,
    summary: summary
  };
});
