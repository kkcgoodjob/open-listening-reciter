/*!
 * star.js — 知识星图（纯伪 3D，零依赖 UMD）
 * 浏览器挂 window.StarCore，Node 下 require 供测试。
 *
 * 只做三件事：球面布点、旋转投影、点选最近星点。渲染交给页面 canvas。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.StarCore = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /** 斐波那契球面：点分布均匀，不会在极点堆一团 */
  function layout(n, radius) {
    const r = radius || 1;
    const count = Math.max(1, n | 0);
    const pts = [];
    const golden = Math.PI * (3 - Math.sqrt(5));
    for (let i = 0; i < count; i++) {
      const y = count === 1 ? 0 : 1 - (i / (count - 1)) * 2;
      const ring = Math.sqrt(Math.max(0, 1 - y * y));
      const theta = golden * i;
      pts.push({ x: Math.cos(theta) * ring * r, y: y * r, z: Math.sin(theta) * ring * r });
    }
    return pts;
  }

  /** 绕 Y 轴转 yaw，再绕 X 轴转 pitch */
  function rotate(p, yaw, pitch) {
    const cy = Math.cos(yaw), sy = Math.sin(yaw);
    const cp = Math.cos(pitch), sp = Math.sin(pitch);
    const x1 = p.x * cy + p.z * sy;
    const z1 = -p.x * sy + p.z * cy;
    const y2 = p.y * cp - z1 * sp;
    const z2 = p.y * sp + z1 * cp;
    return { x: x1, y: y2, z: z2 };
  }

  /**
   * 透视投影。z 越大越近（朝观察者）。
   * 返回屏幕坐标 + 缩放，可见性只用来决定透明度。
   */
  function project(p, w, h, opts) {
    const o = opts || {};
    const fov = o.fov || 520;
    const zoom = o.zoom || 1;
    const dist = (o.dist || 3.2) * (1 / zoom);
    const zc = dist - p.z;   // z 越大 = 越靠近观察者，所以减去它
    const scale = zc > 0.01 ? fov / zc : 0;
    return {
      x: w / 2 + p.x * scale,
      y: h / 2 + p.y * scale,
      z: p.z,
      scale: scale,
      depth: (p.z + 1) / 2      // 0（最远）~ 1（最近）
    };
  }

  /** 找离鼠标最近、且在半径内的点；找不到返回 -1 */
  function hitTest(items, x, y, maxDist) {
    const limit = maxDist || 18;
    let best = -1;
    let bestD = limit;
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      const d = Math.hypot(it.x - x, it.y - y);
      if (d < bestD) { bestD = d; best = i; }
    }
    return best;
  }

  /** 掌握度 → 颜色（0 灰蓝，1 亮青绿） */
  function color(ratio) {
    const r = Math.max(0, Math.min(1, ratio || 0));
    const cold = [100, 116, 139];
    const warm = [16, 185, 129];
    const mix = cold.map((c, i) => Math.round(c + (warm[i] - c) * r));
    return `rgb(${mix[0]},${mix[1]},${mix[2]})`;
  }

  return { layout, rotate, project, hitTest, color };
});
