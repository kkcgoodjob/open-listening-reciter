/*!
 * subtitle.js — 字幕解析内核（零依赖 UMD）
 * 浏览器挂 window.SubtitleCore，Node 下 require 供测试。
 * 支持 srt / vtt / lrc，输出 [{ en, cn, start, end }]（秒）。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SubtitleCore = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function toSeconds(stamp) {
    // 00:00:01,200 / 00:01.20 / 1:02:03.400
    var s = String(stamp || '').trim().replace(',', '.');
    var parts = s.split(':');
    if (!parts.length) return null;
    var sec = 0;
    for (var i = 0; i < parts.length; i++) {
      var v = parseFloat(parts[i]);
      if (!isFinite(v)) return null;
      sec = sec * 60 + v;
    }
    return isFinite(sec) ? Math.round(sec * 1000) / 1000 : null;
  }

  function cleanText(s) {
    return String(s || '')
      .replace(/\r/g, '')
      .replace(/<[^>]+>/g, '')          // vtt / srt 内联标签
      .replace(/\{\\[^}]*\}/g, '')      // ass 风格特效
      .replace(/&nbsp;/g, ' ')
      .replace(/[ \t]+/g, ' ')
      .trim();
  }

  function isCjk(s) {
    return /[\u3400-\u9fff\u3040-\u30ff\uac00-\ud7af]/.test(String(s || ''));
  }

  function parseSrtLike(text) {
    var blocks = String(text || '').replace(/\r/g, '').split(/\n{2,}/);
    var out = [];
    blocks.forEach(function (block) {
      var lines = block.split('\n').map(function (l) { return l.trim(); }).filter(Boolean);
      if (!lines.length) return;
      var timeIdx = -1;
      var m = null;
      for (var i = 0; i < lines.length; i++) {
        m = lines[i].match(/(\d{1,2}:\d{2}(?::\d{2})?[.,]\d{1,3})\s*-->\s*(\d{1,2}:\d{2}(?::\d{2})?[.,]\d{1,3})/);
        if (m) { timeIdx = i; break; }
      }
      if (timeIdx < 0) return;
      var start = toSeconds(m[1]);
      var end = toSeconds(m[2]);
      // 双语字幕常见形态：同一条里中文一行、英文一行（或反过来）。按语种分行收，
      // 别把两种语言拼成一句——拼一起既不能跟读，也没法当译文用。
      var bodyLines = lines.slice(timeIdx + 1).map(cleanText).filter(Boolean);
      var enParts = [];
      var cnParts = [];
      bodyLines.forEach(function (line) {
        if (isCjk(line)) cnParts.push(line);
        else enParts.push(line);
      });
      if (!enParts.length && cnParts.length) enParts = cnParts.splice(0, cnParts.length);
      var en = enParts.join(' ').trim();
      var cn = cnParts.join(' ').trim();
      if (!en || start === null) return;
      out.push({ en: en, cn: cn, start: start, end: end === null ? start : end });
    });
    return out;
  }

  function parseLrc(text) {
    var out = [];
    String(text || '').replace(/\r/g, '').split('\n').forEach(function (line) {
      var m = line.match(/^\[(\d{1,3}:\d{2}(?:[.:]\d{1,3})?)\]\s*(.+)$/);
      if (!m) return;
      var start = toSeconds(m[1].replace(':', ':'));
      var body = cleanText(m[2]);
      if (!body || start === null) return;
      out.push({ en: body, cn: '', start: start, end: null });
    });
    out.sort(function (a, b) { return a.start - b.start; });
    // lrc 只有起始时间：用下一句的起始当结束，最后一句 +5s
    out.forEach(function (cue, i) {
      var next = out[i + 1];
      cue.end = cue.end === null || cue.end === undefined
        ? (next ? next.start : cue.start + 5)
        : cue.end;
    });
    return out;
  }

  /** 主入口：按扩展名或内容自动判断格式 */
  function parse(text, ext) {
    var src = String(text || '');
    var kind = String(ext || '').toLowerCase().replace('.', '');
    if (!kind) {
      if (/^WEBVTT/i.test(src.trim())) kind = 'vtt';
      else if (/\[\d{1,3}:\d{2}/.test(src)) kind = 'lrc';
      else if (/-->/.test(src)) kind = 'srt';
    }
    if (kind === 'lrc') return parseLrc(src);
    return parseSrtLike(src);
  }

  /** 合并过短的相邻字幕（同一句被切成两行的情况） */
  function mergeShort(cues, maxGap) {
    var gap = maxGap === undefined ? 0.35 : maxGap;
    var out = [];
    (cues || []).forEach(function (cue) {
      var prev = out[out.length - 1];
      var startsUpper = /^[A-Z]/.test(cue.en || '');
      var prevWords = prev ? prev.en.split(/\s+/).filter(Boolean).length : 0;
      // 合并条件：间隔很近、上一句没结束标点，且这一句不是"新起一句"（大写开头且上一句已经够长）
      var sameSentence = !startsUpper || prevWords < 3;
      var prevCjk = prev ? isCjk(prev.en) : false;
      var cueCjk = isCjk(cue.en);
      if (prev && cue.start - prev.end <= gap && !/[.!?…]$/.test(prev.en) && sameSentence && prevCjk === cueCjk) {
        prev.en = (prev.en + ' ' + cue.en).replace(/\s+/g, ' ').trim();
        prev.cn = [prev.cn, cue.cn].filter(Boolean).join(' ').trim();
        prev.end = cue.end;
        return;
      }
      out.push({ en: cue.en, cn: cue.cn || '', start: cue.start, end: cue.end });
    });
    return out;
  }

  return { parse: parse, mergeShort: mergeShort, toSeconds: toSeconds };
});
