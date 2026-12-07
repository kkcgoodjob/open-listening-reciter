const test = require('node:test');
const assert = require('node:assert');
const S = require('../static/subtitle.js');

const SRT = `1
00:00:01,000 --> 00:00:03,500
The majority of us put things off

2
00:00:03,600 --> 00:00:06,000
until the last possible moment.

3
00:00:07,000 --> 00:00:09,000
Researchers say it is about emotions.`;

const VTT = `WEBVTT

00:00:01.000 --> 00:00:03.000
<c.yellow>Hello</c> there.

00:00:03.200 --> 00:00:05.000
How are you?`;

const LRC = `[00:01.00]First line
[00:04.50]Second line
[00:09.00]Third line`;

test('srt：解析出起止时间与文本', () => {
  const cues = S.parse(SRT, 'srt');
  assert.equal(cues.length, 3);
  assert.equal(cues[0].start, 1);
  assert.equal(cues[0].end, 3.5);
  assert.match(cues[0].en, /^The majority/);
  assert.equal(cues[2].start, 7);
});

test('vtt：去掉 WEBVTT 头与内联标签', () => {
  const cues = S.parse(VTT, 'vtt');
  assert.equal(cues.length, 2);
  assert.equal(cues[0].en, 'Hello there.');
  assert.equal(cues[1].end, 5);
});

test('lrc：只有起点时用下一句起点补终点，最后一句 +5 秒', () => {
  const cues = S.parse(LRC, 'lrc');
  assert.equal(cues.length, 3);
  assert.equal(cues[0].start, 1);
  assert.equal(cues[0].end, 4.5);
  assert.equal(cues[2].end, 14);
});

test('不传扩展名时按内容猜格式', () => {
  assert.equal(S.parse(SRT).length, 3);
  assert.equal(S.parse(VTT).length, 2);
  assert.equal(S.parse(LRC).length, 3);
  assert.deepEqual(S.parse('随便一段没有时间轴的文字'), []);
});

test('mergeShort：同一句被拆成两行时合并，带句号的保持独立', () => {
  const merged = S.mergeShort([
    { en: 'The majority of us', start: 0, end: 1.2 },
    { en: 'put things off', start: 1.4, end: 2.6 },
    { en: 'It is done.', start: 2.8, end: 3.4 }
  ]);
  assert.equal(merged.length, 2);
  assert.equal(merged[0].en, 'The majority of us put things off');
  assert.equal(merged[0].end, 2.6);
});

test('双语字幕：同一条里中英各一行时拆成 en + cn，不再拼成一串', () => {
  const srt = [
    '1',
    '00:00:01,000 --> 00:00:03,000',
    'The majority were reluctant to admit it.',
    '大多数人不愿承认。',
    '',
    '2',
    '00:00:03,200 --> 00:00:05,000',
    'It is difficult.',
    '这很难。',
    ''
  ].join('\n');
  const cues = S.parse(srt, 'srt');
  assert.equal(cues.length, 2);
  assert.equal(cues[0].en, 'The majority were reluctant to admit it.');
  assert.equal(cues[0].cn, '大多数人不愿承认。');
  assert.equal(cues[1].cn, '这很难。');
});

test('单语字幕：中文行当译文，英文行当原文；只有中文时当原文用', () => {
  const srt = '1\n00:00:01,000 --> 00:00:02,000\n只有中文的一句\n';
  const cues = S.parse(srt, 'srt');
  assert.equal(cues[0].en, '只有中文的一句');
  assert.equal(cues[0].cn, '');
});

test('mergeShort：合并时译文跟着走，中英不混拼', () => {
  const merged = S.mergeShort([
    { en: 'The majority were', cn: '大多数人', start: 0, end: 1 },
    { en: 'reluctant to admit it.', cn: '不愿承认。', start: 1.1, end: 3 }
  ]);
  assert.equal(merged.length, 1);
  assert.equal(merged[0].en, 'The majority were reluctant to admit it.');
  assert.equal(merged[0].cn, '大多数人 不愿承认。');
});
