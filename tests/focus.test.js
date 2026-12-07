'use strict';

/**
 * focus.js 的纯逻辑测试：只管"这一档到底关掉了什么"，不碰 DOM。
 */
const test = require('node:test');
const assert = require('node:assert');
const Focus = require('../static/focus.js');

test('档位只有 0/1/2/3，越界与脏值都夹回去', () => {
  assert.equal(Focus.normalize(0), 0);
  assert.equal(Focus.normalize(1), 1);
  assert.equal(Focus.normalize(2.4), 2);
  assert.equal(Focus.normalize(3), 3);
  assert.equal(Focus.normalize(9), 3);
  assert.equal(Focus.normalize(-2), 0);
  assert.equal(Focus.normalize('deep'), 0);
  assert.equal(Focus.normalize(null), 0);
  assert.equal(Focus.normalize(undefined), 0);
});

test('每一档的效果表：轻只掐通知，中收窗口不拦切屏，深才按住手', () => {
  const off = Focus.effects(0);
  assert.equal(off.suppressNotifications, false);
  assert.equal(off.hideOtherWindows, false);
  assert.equal(off.blockWindowSwitching, false);

  const light = Focus.effects(1);
  assert.equal(light.suppressNotifications, true, '轻档关系统通知');
  assert.equal(light.muteAppToasts, false, '轻档不掐应用自己的反馈');
  assert.equal(light.hideOtherWindows, false, '轻档不动窗口');
  assert.equal(light.blockWindowSwitching, false);

  const medium = Focus.effects(2);
  assert.equal(medium.suppressNotifications, true);
  assert.equal(medium.muteAppToasts, true);
  assert.equal(medium.hideOtherWindows, true, '中档收起别的窗口');
  assert.equal(medium.hideSidebar, true);
  assert.equal(medium.blockWindowSwitching, false, '中档必须允许切屏查资料');
  assert.equal(medium.blockAppLaunch, false);

  const deep = Focus.effects(3);
  assert.equal(deep.blockWindowSwitching, true);
  assert.equal(deep.blockAppLaunch, true);
  assert.equal(deep.requireHoldToExit, true, '深档不能一点就走');
  assert.equal(deep.showExitPill, true);
});

test('从轻升到深算加深，降档不算；同一档不算', () => {
  assert.equal(Focus.isEscalation(0, 1), true);
  assert.equal(Focus.isEscalation(1, 3), true);
  assert.equal(Focus.isEscalation(3, 1), false);
  assert.equal(Focus.isEscalation(2, 2), false);
});

test('summary 说的是人话，且不吹牛：不承诺"拦进程"这种做不到的', () => {
  assert.equal(Focus.summary(0), '无限制');
  assert.match(Focus.summary(1), /系统通知已关/);
  assert.doesNotMatch(Focus.summary(1), /窗口/);
  assert.match(Focus.summary(2), /其他窗口已收起/);
  assert.match(Focus.summary(3), /切屏已拦/);
  assert.match(Focus.summary(3), /压回后面/, '措辞是"压回后面"，不是"禁止启动"');
});

test('深档 4 小时自动解除，避免把自己关在里面', () => {
  const start = 1_700_000_000_000;
  assert.equal(Focus.shouldAutoRelease(3, start, start + 1000), false);
  assert.equal(Focus.shouldAutoRelease(3, start, start + Focus.MAX_DEEP_MS - 1), false);
  assert.equal(Focus.shouldAutoRelease(3, start, start + Focus.MAX_DEEP_MS), true);
  assert.equal(Focus.shouldAutoRelease(2, start, start + 999_999_999), false, '中档不自动解除');
  assert.equal(Focus.shouldAutoRelease(3, 0, start), false);
});

test('计时条：mm:ss 进位到 h:mm:ss', () => {
  assert.equal(Focus.formatElapsed(0), '00:00');
  assert.equal(Focus.formatElapsed(9_000), '00:09');
  assert.equal(Focus.formatElapsed(65_000), '01:05');
  assert.equal(Focus.formatElapsed(3_600_000), '1:00:00');
  assert.equal(Focus.formatElapsed(3_723_000), '1:02:03');
});

test('深档提示只在深档给，并且说清两个出口', () => {
  assert.equal(Focus.unlockHint(2), '');
  const hint = Focus.unlockHint(3);
  assert.match(hint, /3 秒/);
  assert.match(hint, /Ctrl\+Alt\+Shift\+Q/);
});
