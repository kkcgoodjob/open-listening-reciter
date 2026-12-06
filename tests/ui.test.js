'use strict';

/**
 * 页面级回归测试：把 static/index.html 真的跑起来，点按钮，看界面变成什么样。
 *
 * 覆盖的是「渲染 + 交互」这一层 —— 六个内核模块有自己的单测，
 * 但 "点了批改会不会出红字""归档后列表会不会少一篇" 以前只能靠人眼看。
 *
 * 跑法：npm install 之后 node --test tests/ui.test.js
 */

const test = require('node:test');
const assert = require('node:assert');

const { mountPage, makeState, makePassage } = require('./helpers/page.js');

function assertClean(page) {
  const real = page.errors.filter((e) => {
    const msg = String(e && (e.stack || e.message || e));
    // jsdom 不实现这些：页面会静默兜底，不算失败
    return !/Not implemented|Could not parse CSS|WebSocket/.test(msg);
  });
  assert.deepEqual(real.map((e) => String(e && (e.message || e)).slice(0, 200)), [], '页面不应抛未捕获异常');
}

test('首屏：后端给了篇目就能渲染出来，不显示空态', async () => {
  const page = await mountPage();
  try {
    assert.equal(page.state.activeId, 'p-test');
    assert.equal(page.$$('#passageList .passage-item').length, 1);
    assert.equal(page.text('#libraryCount'), '1 篇');
    assert.equal(page.text('#sentenceCounter'), '第 1 / 3 句');
    assert.equal(page.isHidden('#emptyState'), true);
    assert.equal(page.isHidden('#workArea'), false);
    assertClean(page);
  } finally {
    page.close();
  }
});

test('步骤切换：点第 2 步只亮精读面板，逐句卡片全部渲染', async () => {
  const page = await mountPage();
  try {
    page.click('.step-tab[data-step="2"]');
    await page.settle();

    assert.equal(page.state.activeStep, 2);
    assert.equal(page.isHidden('#panelStep2'), false);
    assert.equal(page.isHidden('#panelStep1'), true);
    assert.equal(page.$$('#deepStudySentences .en-lookup-text').length, 3);
    // 第 1、3 步才有的逐句导航条应该收起来
    assert.equal(page.isHidden('#sentenceNavBar'), true);
    assertClean(page);
  } finally {
    page.close();
  }
});

test('听写批改：漏词要批出来、正确率上屏、错词进错词本、漏虚词给连读提示', async () => {
  const page = await mountPage();
  try {
    // 原文：The majority of the participants were reluctant to admit the difficulty.
    // 故意漏掉三个 the / 一个 of，另外 reluctant 拼错
    page.$('#dictationInput').value = 'majority participants were reluctent to admit difficulty';
    page.click('#btnCheckDictation');
    await page.settle();

    assert.equal(page.isHidden('#dictationResultBox'), false, '批改结果区要露出来');
    assert.match(page.text('#dictationScoreBadge'), /听写正确率 \d+%/);
    assert.match(page.text('#dictationErrorDetail'), /漏|错/);

    const mistakes = page.state.mistakes;
    assert.ok(Object.keys(mistakes).length > 0, '实词出错要进错词本');
    assert.ok(Object.keys(mistakes).some((w) => /reluct/i.test(w)), '拼错的实词应该被记下来');
    assert.ok(
      !Object.keys(mistakes).some((w) => /^(the|of|to|were|had)$/i.test(w)),
      '虚词漏掉属于连读问题，不该进错词本'
    );

    assert.equal(page.isHidden('#weakHintBox'), false, '漏了功能词应该给连读/弱读提示');
    assert.match(page.text('#weakHintBox'), /连读|弱读|0\.75/);
    assertClean(page);
  } finally {
    page.close();
  }
});

test('时间轴：一句一根柱，未录的留空柱，摘要给出平均分与通过数', async () => {
  const page = await mountPage({
    state: makeState({
      speech: {
        'p-test::0': { score: 92, ratio: 1.02, wpm: 138, pauseCount: 0 },
        'p-test::1': { score: 68, ratio: 1.31, wpm: 96, pauseCount: 2 }
      }
    })
  });
  try {
    page.click('.step-tab[data-step="4"]');
    await page.settle();

    const bars = page.$$('#scoreTimeline button[data-tl-idx]');
    assert.equal(bars.length, 3, '3 句就是 3 根柱子');
    assert.match(page.$('#scoreTimeline').innerHTML, /bg-emerald-500/, '92 分应该是绿色');
    assert.match(page.$('#scoreTimeline').innerHTML, /bg-rose-500/, '68 分应该是红色');
    assert.match(page.$('#scoreTimeline').innerHTML, /bg-slate-200/, '没录的那句是灰柱');

    assert.match(page.text('#scoreTimeline'), /平均 80 分/);
    assert.match(page.text('#scoreTimeline'), /通过 1\/3 句/);
    assert.match(page.text('#scoreTimeline'), /最弱 第 2 句/);
    assertClean(page);
  } finally {
    page.close();
  }
});

test('自检报告：点开就有内容，含逐句表与未录音提示', async () => {
  const page = await mountPage();
  try {
    assert.equal(page.isHidden('#reportModal'), true);
    page.click('#btnOpenReport');
    await page.settle();

    assert.equal(page.isHidden('#reportModal'), false);
    const body = page.text('#reportBody');
    assert.match(body, /第 1 句|逐句|句/);
    assert.match(body, /3/, '三句都要进表');
    assert.match(body, /未录音|还没有录音|—/);
    assertClean(page);
  } finally {
    page.close();
  }
});

test('归档：点一下就收起、记下快照，列表里不再出现', async () => {
  const page = await mountPage();
  try {
    page.click('#btnArchivePassage');
    await page.settle();

    const arch = page.state.archived['p-test'];
    assert.ok(arch, 'state.archived 要留下快照');
    assert.equal(arch.sentences, 3);
    assert.equal(arch.recorded, 0);
    assert.equal(page.$$('#passageList .passage-item').length, 0, '归档后默认从列表收起');
    assert.equal(page.isHidden('#emptyState'), false, '没有可练篇目时回到空态');
    assert.equal(page.state.activeId, null, '归档最后一篇后不该还停在它上面');
    assert.match(page.text('#emptyStateHint'), /归档/, '空态文案要指路到「显示已归档」');

    // 从「显示已归档」里点恢复，篇目要回到列表并重新成为当前篇目
    page.setState({ showArchived: true });
    page.render();
    await page.settle();
    page.click('#passageList [data-restore-pid="p-test"]');
    await page.settle();
    assert.equal(page.state.archived['p-test'], undefined);
    assert.equal(page.$$('#passageList .passage-item').length, 1);
    assertClean(page);
  } finally {
    page.close();
  }
});

test('复习徽标：到期句子会被计数并标红', async () => {
  const now = Date.now();
  const page = await mountPage({
    state: makeState({
      sentenceReviews: {
        'p-test::1': { stage: 0, lastAt: now - 86400000, nextAt: now - 3600000, score: 62, source: 'speech', addedAt: now - 86400000 }
      }
    })
  });
  try {
    assert.equal(page.text('#dueReviewBadge'), '1');
    assert.match(page.$('#dueReviewBadge').className, /bg-rose-600/, '有到期项要标红');

    page.click('#btnOpenReview');
    await page.settle();
    assert.equal(page.isHidden('#reviewModal'), false);
    assert.match(page.text('#reviewListContainer'), /第 2 句|去复述/);
    assertClean(page);
  } finally {
    page.close();
  }
});

test('设置面板：能打开、能回显录音保留策略、能关掉', async () => {
  const page = await mountPage({ state: makeState({ recRetention: 'days30' }) });
  try {
    page.click('#btnOpenSettings');
    await page.settle();

    assert.equal(page.isHidden('#settingsModal'), false);
    assert.equal(page.$('#selRecRetention').value, 'days30', '保留策略要回显当前值');

    page.click('#btnCloseSettings');
    await page.settle();
    assert.equal(page.isHidden('#settingsModal'), true);
    assertClean(page);
  } finally {
    page.close();
  }
});

test('离线兜底：后端没起时读浏览器里的进度，界面照常能用', async () => {
  const localState = makeState({
    activeId: 'p-local',
    customPassages: [makePassage({ id: 'p-local', title: '离线篇目' })],
    savedAt: Date.now()
  });
  const page = await mountPage({ backendOffline: true, localState });
  try {
    assert.equal(page.state.activeId, 'p-local', 'localStorage 里的进度要能恢复');
    assert.equal(page.$$('#passageList .passage-item').length, 1);
    assert.match(page.text('#backendStatusPill'), /离线模式/);
    assert.equal(page.isHidden('#workArea'), false);
    assertClean(page);
  } finally {
    page.close();
  }
});

test('离线兜底不回退：后端进度更新时，不能被浏览器里的旧副本覆盖', async () => {
  const localState = makeState({
    activeId: 'p-old',
    customPassages: [makePassage({ id: 'p-old', title: '旧副本' })],
    savedAt: Date.now() - 3600000
  });
  const page = await mountPage({ localState });
  try {
    assert.equal(page.state.activeId, 'p-test', '以后端（更新）的进度为准');
    assert.equal(page.$$('#passageList .passage-item').length, 1);
    assert.doesNotMatch(page.text('#passageList'), /旧副本/);
    assertClean(page);
  } finally {
    page.close();
  }
});

test('归档自动切篇：还有别的篇目时，当前篇目自动挪到下一篇', async () => {
  const page = await mountPage({
    state: makeState({
      customPassages: [
        makePassage({ id: 'p-a', title: 'A 篇' }),
        makePassage({ id: 'p-b', title: 'B 篇' })
      ],
      activeId: 'p-a'
    })
  });
  try {
    page.click('#btnArchivePassage');
    await page.settle();

    assert.ok(page.state.archived['p-a']);
    assert.equal(page.state.activeId, 'p-b', '要自动切到下一篇未归档的');
    assert.equal(page.text('#activeTitle'), 'B 篇');
    assert.equal(page.$$('#passageList .passage-item').length, 1);
    assert.equal(page.isHidden('#workArea'), false, '还有可练篇目就不该回到空态');
    assertClean(page);
  } finally {
    page.close();
  }
});
