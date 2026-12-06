'use strict';

const test = require('node:test');
const assert = require('node:assert');
const Star = require('../static/star.js');

test('星图布点：数量对、都在球面上、不重复', () => {
  const pts = Star.layout(48, 2);
  assert.equal(pts.length, 48);
  pts.forEach(p => {
    const r = Math.hypot(p.x, p.y, p.z);
    assert.ok(Math.abs(r - 2) < 1e-6, `半径应为 2，实际 ${r}`);
  });
  const keys = new Set(pts.map(p => [p.x, p.y, p.z].map(v => v.toFixed(4)).join(',')));
  assert.equal(keys.size, 48, '点不应重合');
  // 极端：0 个点也不能炸
  assert.equal(Star.layout(0).length, 1);
});

test('旋转：0 角度不变，转半圈 x/z 取反', () => {
  const p = { x: 0.3, y: 0.4, z: 0.5 };
  const same = Star.rotate(p, 0, 0);
  assert.ok(Math.abs(same.x - p.x) < 1e-9 && Math.abs(same.y - p.y) < 1e-9 && Math.abs(same.z - p.z) < 1e-9);
  const half = Star.rotate(p, Math.PI, 0);
  assert.ok(Math.abs(half.x + p.x) < 1e-9);
  assert.ok(Math.abs(half.z + p.z) < 1e-9);
  // 旋转不改变到原点的距离
  const r0 = Math.hypot(p.x, p.y, p.z);
  const r1 = Math.hypot(half.x, half.y, half.z);
  assert.ok(Math.abs(r0 - r1) < 1e-9);
});

test('投影：中心点落在画面中心，越近越大', () => {
  const near = Star.project({ x: 0, y: 0, z: 1 }, 800, 600);
  const far = Star.project({ x: 0, y: 0, z: -1 }, 800, 600);
  assert.equal(near.x, 400);
  assert.equal(near.y, 300);
  assert.ok(near.scale > far.scale, '近的点缩放更大');
  assert.ok(near.depth > far.depth);
  // 左右方向：x 为正应落在右半边
  assert.ok(Star.project({ x: 1, y: 0, z: 0 }, 800, 600).x > 400);
});

test('点选：命中最近的点，超出阈值返回 -1', () => {
  const items = [{ x: 10, y: 10 }, { x: 100, y: 100 }];
  assert.equal(Star.hitTest(items, 12, 11, 18), 0);
  assert.equal(Star.hitTest(items, 98, 102, 18), 1);
  assert.equal(Star.hitTest(items, 50, 50, 18), -1);
});

test('颜色：0 偏灰、1 偏绿，越熟越亮', () => {
  const cold = Star.color(0);
  const warm = Star.color(1);
  assert.equal(cold, 'rgb(100,116,139)');
  assert.equal(warm, 'rgb(16,185,129)');
  const mid = Star.color(0.5);
  assert.ok(mid !== cold && mid !== warm);
  // 越界值要夹住
  assert.equal(Star.color(-3), cold);
  assert.equal(Star.color(9), warm);
});
