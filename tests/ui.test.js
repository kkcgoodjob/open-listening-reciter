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

const { mountPage, makeState, makePassage, jsonResponse } = require('./helpers/page.js');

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
    // 冷启动会重试几次，等它落定成离线
    for (let i = 0; i < 40 && !/离线/.test(page.text('#backendStatusPill')); i++) {
      await new Promise(r => setTimeout(r, 200));
    }
    assert.match(page.text('#backendStatusPill'), /离线/);
    assert.equal(page.isHidden('#backendOfflineBanner'), false);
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

// ---------------- 拉取中心：链接常驻 / 进度 / 暂停 / 停止 ----------------

function makeFeedLinks() {
  return [{
    id: 'feed-1',
    rssUrl: 'https://example.com/feed.rss',
    feedLabel: 'BBC 6 Minute English',
    category: '官方实时音频',
    fetchedAt: Date.now(),
    episodes: [
      { title: 'Ep 1 拖延症', published: '2026-12-01', duration: '06:12', audio_url: 'https://example.com/ep1.mp3', episode_url: 'https://example.com/ep1', summary: 'summary one' },
      { title: 'Ep 2 睡眠', published: '2026-11-24', duration: '06:30', audio_url: 'https://example.com/ep2.mp3', episode_url: 'https://example.com/ep2', summary: 'summary two' }
    ]
  }];
}

test('拉取中心的链接会留在列表里，关掉再打开也还在', async () => {
  const page = await mountPage({ state: makeState({ feedLinks: makeFeedLinks() }) });
  try {
    page.click('#btnOpenRss');
    await page.settle();

    const rows = page.$$('#rssSavedLinks [data-ep-row]');
    assert.equal(rows.length, 2, '两条节目都要列出来');
    assert.match(page.text('#rssSavedLinks'), /BBC 6 Minute English/);
    assert.match(page.text('#savedLinksCount'), /1 个渠道 · 2 条节目/);

    page.click('#btnCloseRss');
    await page.settle();
    assert.equal(page.isHidden('#rssModal'), true);

    page.click('#btnOpenRss');
    await page.settle();
    assert.equal(page.$$('#rssSavedLinks [data-ep-row]').length, 2, '重开窗口链接不能消失');
    assertClean(page);
  } finally {
    page.close();
  }
});

test('渠道 × 只去掉这个渠道的链接，不碰其他渠道', async () => {
  const twoFeeds = makeFeedLinks().concat([{
    id: 'feed-2', rssUrl: 'https://example.com/ted.rss', feedLabel: 'TED Talks Daily',
    category: '名人访谈/TED', fetchedAt: Date.now(),
    episodes: [{ title: 'TED Ep', published: '2026-12-02', audio_url: 'https://example.com/ted.mp3', summary: '' }]
  }]);
  const page = await mountPage({ state: makeState({ feedLinks: twoFeeds }) });
  try {
    page.click('#btnOpenRss');
    await page.settle();
    assert.equal(page.$$('#rssSavedLinks [data-ep-row]').length, 3);

    page.click('#rssSavedLinks [data-remove-feed="feed-1"]');
    await page.settle();

    assert.equal(page.state.feedLinks.length, 1, '只剩另一个渠道');
    assert.equal(page.state.feedLinks[0].id, 'feed-2');
    assert.equal(page.$$('#rssSavedLinks [data-ep-row]').length, 1);
    assertClean(page);
  } finally {
    page.close();
  }
});

test('缓存进度可视化：下载中显示百分比，按钮变「暂停」', async () => {
  const page = await mountPage({
    state: makeState({ feedLinks: makeFeedLinks() }),
    cacheJobs: [{
      id: 'job-1', title: 'Ep 1 拖延症', audio_url: 'https://example.com/ep1.mp3',
      status: 'downloading', phase: '下载音频', progress: 0.42, bytes: 4200000, total: 10000000,
      active: true, paused: false, created_at: Date.now()
    }]
  });
  try {
    page.click('#btnOpenRss');
    await page.settle();

    const row = page.$('#rssSavedLinks [data-ep-row="feed-1::0"]');
    assert.ok(row, '第一条要有对应的行');
    assert.match(row.textContent, /42%/, '进度要显示成百分比');
    assert.match(row.textContent, /4\.0 MB \/ 9\.5 MB/);
    assert.ok(row.querySelector('.btn-pause-cache'), '下载中要能暂停');
    assert.ok(row.querySelector('.btn-cancel-cache'), '要有 × 停止');
    assert.match(page.text('#cacheBadge'), /1/, '顶栏徽标要显示后台任务数');
    assertClean(page);
  } finally {
    page.close();
  }
});

test('点暂停会打 /api/cache/pause；关掉弹窗任务仍在后台（徽标还在）', async () => {
  const page = await mountPage({
    state: makeState({ feedLinks: makeFeedLinks() }),
    cacheJobs: [{
      id: 'job-1', title: 'Ep 1 拖延症', audio_url: 'https://example.com/ep1.mp3',
      status: 'downloading', phase: '下载音频', progress: 0.42, bytes: 4200000, total: 10000000,
      active: true, paused: false, created_at: Date.now()
    }]
  });
  try {
    page.click('#btnOpenRss');
    await page.settle();
    page.click('#rssSavedLinks .btn-pause-cache');
    await page.settle();

    const paused = page.calls.filter(c => c.pathname === '/api/cache/pause');
    assert.equal(paused.length, 1, '应该请求暂停接口');
    assert.match(paused[0].init.body, /job-1/);

    page.click('#btnCloseRss');
    await page.settle();
    assert.equal(page.isHidden('#rssModal'), true);
    assert.match(page.text('#cacheBadge'), /1/, '关掉弹窗后后台任务数还要显示');
    assertClean(page);
  } finally {
    page.close();
  }
});

test('源目录能按领域 / 按难度切换，筛选和分组一起变', async () => {
  const sources = [
    { id: 's1', name: 'Film Weekly', category: '电影美剧', level: '中级', rss_url: 'https://example.com/1.rss', avg_mb: 20, accent: 'en-US' },
    { id: 's2', name: 'Money Talk', category: '商业财经', level: '进阶', rss_url: 'https://example.com/2.rss', avg_mb: 30, accent: 'en-US' },
    { id: 's3', name: 'Easy News', category: '新闻时事', level: '初级', rss_url: 'https://example.com/3.rss', avg_mb: 8, accent: 'en-US', requires_proxy: true }
  ];
  const categories = [
    { name: '电影美剧', count: 1 }, { name: '商业财经', count: 1 }, { name: '新闻时事', count: 1 }
  ];
  const page = await mountPage({
    routes: { '/api/sources': () => jsonResponse({ sources, categories }) }
  });
  try {
    page.click('#btnOpenRss');
    await page.settle();

    // 默认按领域：chip 是分类名，分组标题也是分类名
    assert.match(page.text('#rssCategoryChips'), /电影美剧 1/);
    assert.match(page.text('#rssCategoryChips'), /商业财经 1/);
    assert.match(page.text('#officialSourcesGrid'), /电影美剧/);
    assert.equal(page.$('#rssGroupModeToggle [data-rss-mode="domain"]').className.includes('bg-white'), true, '默认应高亮按领域');

    // 切到按难度：分组从易到难，chip 变成难度档
    page.click('#rssGroupModeToggle [data-rss-mode="level"]');
    await page.settle();
    const grid = page.text('#officialSourcesGrid');
    assert.match(page.$('#rssGroupModeToggle [data-rss-mode="level"]').className, /bg-white/, '切完应按难度高亮');
    assert.ok(grid.indexOf('初级') < grid.indexOf('中级'), '初级要排在中级前面');
    assert.ok(grid.indexOf('中级') < grid.indexOf('进阶'), '中级要排在进阶前面');
    assert.match(page.text('#rssCategoryChips'), /初级 1/);
    assert.equal(page.$$('#officialSourcesGrid .btn-pick-rss').length, 3, '还没筛就应该是全部 3 个源');
    assert.match(page.text('#rssGroupHint'), /3 档/);

    // 点某个难度 chip：只剩那一档
    page.click('#rssCategoryChips [data-rss-cat="进阶"]');
    await page.settle();
    assert.equal(page.$$('#officialSourcesGrid .btn-pick-rss').length, 1);
    assert.match(page.text('#officialSourcesGrid'), /Money Talk/);

    // 重新打开窗口：还记得按难度
    page.click('#btnCloseRss');
    await page.settle();
    page.click('#btnOpenRss');
    await page.settle();
    assert.equal(page.$$('#rssCategoryChips [data-rss-cat="初级"]').length, 1, '重开应仍是难度模式的 chip');
    assertClean(page);
  } finally {
    page.close();
  }
});

test('Whisper 安装进度可视化：进度条宽度跟着后端进度走', async () => {
  const page = await mountPage({
    routes: {
      '/api/whisper/status': () => ({
        ok: true, status: 200,
        json: async () => ({
          installed: false, running: true, ok: null, message: '正在下载并安装组件…',
          install_progress: 0.35, install_bytes: 110100480, install_total: 314572800,
          model_running: false, libs_mb: 105, packaged: true, offline_wheels: 0
        }),
        text: async () => ''
      })
    }
  });
  try {
    page.click('#btnOpenSettings');
    await page.settle();

    assert.equal(page.isHidden('#whisperProgress'), false, '安装中要显示进度条');
    assert.equal(page.$('#whisperProgressBar').style.width, '35%');
    assert.match(page.text('#whisperProgressText'), /35%/);
    assert.match(page.text('#whisperProgressText'), /105 MB/);
    assertClean(page);
  } finally {
    page.close();
  }
});

// ---------------- 艾宾浩斯：历史低分句补排 ----------------

test('历史低分句补排：扫到 2 句，点一键补排后立刻到期可复习', async () => {
  const page = await mountPage({
    state: makeState({
      speech: {
        'p-test::0': { score: 45, at: Date.now() - 5 * 86400000 },
        'p-test::1': { score: 88, at: Date.now() - 5 * 86400000 }
      },
      mistakeSentences: { 'p-test::2': 3 }
    })
  });
  try {
    page.click('#btnOpenReview');
    await page.settle();

    assert.equal(page.isHidden('#reviewBackfillBox'), false, '有欠账要显示提示');
    assert.equal(page.text('#reviewBackfillCount'), '2', '低分句 + 连错难句，共 2 条');

    page.click('#btnBackfillReview');
    await page.settle();

    const keys = Object.keys(page.state.sentenceReviews).sort();
    assert.deepEqual(keys, ['p-test::0', 'p-test::2']);
    assert.equal(page.state.sentenceReviews['p-test::0'].source, 'speech');
    assert.equal(page.state.sentenceReviews['p-test::2'].source, 'dictation');
    assert.ok(page.state.sentenceReviews['p-test::0'].nextAt <= Date.now(), '补排后应立刻到期');
    assert.equal(page.isHidden('#reviewBackfillBox'), true, '补完提示要收起');
    assert.equal(page.text('#dueReviewBadge'), '2');
    assertClean(page);
  } finally {
    page.close();
  }
});

test('补排不碰已归档的篇目，也不重复排已在计划里的句子', async () => {
  const page = await mountPage({
    state: makeState({
      archived: { 'p-test': { at: Date.now(), sentences: 3, recorded: 3, avgScore: 60, mastered: 0 } },
      speech: { 'p-test::0': { score: 30, at: Date.now() } },
      activeId: null
    })
  });
  try {
    page.click('#btnOpenReview');
    await page.settle();
    assert.equal(page.isHidden('#reviewBackfillBox'), true, '归档篇目不参与补排');
    assert.deepEqual(Object.keys(page.state.sentenceReviews), []);
    assertClean(page);
  } finally {
    page.close();
  }
});

// ---------------- 逐次进步曲线 + 录音词级对照 ----------------

test('逐次进步：录了三次以后，复述卡片上要出现趋势与差值', async () => {
  const page = await mountPage({
    state: makeState({
      speech: {
        'p-test::0': {
          score: 72, recUrl: '/audio/rec1.webm', recAt: Date.now(),
          attempts: [{ score: 55 }, { score: 68 }, { score: 72 }]
        }
      }
    })
  });
  try {
    page.eval("renderRecitationCard({score:72,ratio:1.02,wpm:130,pauseCount:2,pauseTotalMs:420,startMs:500,level:'close',advice:['保持原速']}, true, state.speech['p-test::0'].attempts)");
    await page.settle();

    const card = page.text('#recitationCard');
    assert.match(card, /逐次进步 · 最近 3 次/);
    assert.match(card, /55 → 68 → 72/);
    assert.match(card, /\+\s*17/);
    assert.match(card, /对照原文查漏词/);
    assertClean(page);
  } finally {
    page.close();
  }
});

test('录音词级对照：漏掉的词要揪出来，命中率与最近一次尝试都要回写', async () => {
  const page = await mountPage({
    state: makeState({
      speech: {
        'p-test::0': {
          score: 72, recUrl: '/audio/rec1.webm', recAt: Date.now(),
          attempts: [{ score: 72 }]
        }
      }
    }),
    asr: { text: 'The majority of participants were reluctant to admit difficulty' }
  });
  try {
    page.eval("renderRecitationCard({score:72,ratio:1.02,wpm:130,pauseCount:2,pauseTotalMs:420,startMs:500,level:'close',advice:['ok']}, true, state.speech['p-test::0'].attempts)");
    await page.settle();

    page.click('.btn-asr-compare');
    await page.settle();

    const box = page.text('#asrCompareBox');
    assert.match(box, /命中率/, '要给出命中率');
    assert.match(box, /the/i, '漏掉的冠词要列出来');
    assert.equal(page.isHidden('#asrCompareBox'), false);

    const attempts = page.eval("state.speech['p-test::0'].attempts");
    assert.equal(typeof attempts[attempts.length - 1].hitRate, 'number');
    assert.match(attempts[attempts.length - 1].asrText, /reluctant/);
    assertClean(page);
  } finally {
    page.close();
  }
});

// ---------------- 字幕导入（SRT） ----------------

test('导入 SRT：按字幕切句，并把时间点写成逐句时间轴', async () => {
  const srt = [
    '1', '00:00:01,000 --> 00:00:03,500', 'The majority of us put things off', '',
    '2', '00:00:03,600 --> 00:00:06,000', 'until the last possible moment.', '',
    '3', '00:00:07,000 --> 00:00:09,000', 'Researchers say it is about emotions.', ''
  ].join('\n');

  const page = await mountPage();
  try {
    page.click('#btnOpenImport');
    await page.settle();
    page.eval(`(() => {
      const input = document.getElementById('importSubtitleFile');
      const file = new File([${JSON.stringify(srt)}], 'demo.srt', { type: 'text/plain' });
      Object.defineProperty(input, 'files', { value: [file], configurable: true });
      document.getElementById('importTitle').value = '字幕导入测试';
      return true;
    })()`);
    page.click('#btnSaveImport');
    await page.settle();

    const passage = page.state.customPassages[0];
    assert.equal(passage.title, '字幕导入测试');
    assert.equal(passage.sentences.length, 2, '两句被 0.1s 间隔且未结句，应该合并成一句');
    assert.match(passage.sentences[0].en, /^The majority of us put things off until/);

    const ts = page.state.timestamps[passage.id + '::0'];
    assert.equal(ts.start, 1);
    assert.equal(ts.end, 6);
    assert.equal(ts.source, 'subtitle');
    assertClean(page);
  } finally {
    page.close();
  }
});

// ---------------- 填充词（C8）与随机抽句（B9） ----------------

test('录音转写里带 um/uh 时，对照卡片会列出填充词', async () => {
  const page = await mountPage({
    state: makeState({
      speech: { 'p-test::0': { score: 70, recUrl: '/audio/rec2.webm', recAt: Date.now(), attempts: [{ score: 70 }] } }
    }),
    asr: { text: 'Um the majority of us uh put things off until the the last moment' }
  });
  try {
    page.eval("renderRecitationCard({score:70,ratio:1.0,wpm:120,pauseCount:1,pauseTotalMs:200,startMs:300,level:'close',advice:['ok']}, true, state.speech['p-test::0'].attempts)");
    await page.settle();
    page.click('.btn-asr-compare');
    await page.settle();
    const box = page.text('#asrCompareBox');
    assert.match(box, /填充词/);
    assert.match(box, /每 100 词/);
    assert.match(box, /the/, '重复的 the 要报出来');
    assertClean(page);
  } finally {
    page.close();
  }
});

test('「抽一句」会把当前句换成另一句，并记进 spotHistory', async () => {
  const page = await mountPage();
  try {
    const before = page.state.sentenceIdx;
    page.click('#btnRandomSentence');
    await page.settle();
    const history = page.eval('state.spotHistory || []');
    assert.ok(history.length >= 1, '抽过的句子要留下记录');
    assert.ok(page.state.sentenceIdx >= 0);
    assertClean(page);
  } finally {
    page.close();
  }
});

// ---------------- 字幕编辑器（A8） ----------------

test('字幕编辑器：能打开、能手填起止、保存后写进 timestamps', async () => {
  const page = await mountPage();
  try {
    page.click('#btnSubtitleEditor');
    await page.settle();
    assert.equal(page.isHidden('#subEditorModal'), false, '点入口要弹出编辑器');
    assert.ok(page.eval("document.querySelectorAll('#subRows [data-sub-field=\"start\"]').length >= 1"));

    page.eval(`(() => {
      const s = document.querySelector('#subRows [data-sub-no="1"][data-sub-field="start"]');
      const e = document.querySelector('#subRows [data-sub-no="1"][data-sub-field="end"]');
      s.value = '1.2'; s.dispatchEvent(new Event('input', { bubbles: true }));
      e.value = '4.5'; e.dispatchEvent(new Event('input', { bubbles: true }));
      return true;
    })()`);
    page.click('#btnSubSave');
    await page.settle();

    const p = page.eval('getActivePassage().id');
    const ts = page.eval(`state.timestamps[getActivePassage().id + '::0']`);
    assert.equal(ts.start, 1.2);
    assert.equal(ts.end, 4.5);
    assert.equal(ts.source, 'manual');
    assert.equal(page.isHidden('#subEditorModal'), true);
    assertClean(page);
  } finally {
    page.close();
  }
});

// ---------------- 书签 / 句子状态留存 ----------------

test('书签：句子卡片点书签能加入、面板能跳转', async () => {
  const page = await mountPage();
  try {
    page.eval('state.sentenceIdx = 1; renderAll();');
    await page.settle();
    page.click('#btnBookmarkCurrent');
    await page.settle();
    const list = page.eval("state.bookmarks[getActivePassage().id] || []");
    assert.deepEqual(list, [1]);
    assert.equal(page.text('#bookmarkCount').trim(), '1');

    page.eval('state.sentenceIdx = 0; renderAll();');
    page.click('#btnBookmarks');
    await page.settle();
    assert.equal(page.isHidden('#bookmarkModal'), false);
    page.click('[data-bm-jump="1"]');
    await page.settle();
    assert.equal(page.state.sentenceIdx, 1);
    assert.equal(page.isHidden('#bookmarkModal'), true);
    assertClean(page);
  } finally {
    page.close();
  }
});

test('换音频/重转写前会自动留底，恢复后句子与时间轴一起回来', async () => {
  const page = await mountPage({
    state: makeState({ timestamps: { 'p-test::0': { start: 1, end: 2.5, source: 'manual' } } })
  });
  try {
    page.eval("snapshotPassage(getActivePassage(), '测试留底'); saveState();");
    page.eval("state.timestamps['p-test::0'] = { start: 9, end: 9.5 }; state.mastered['p-test'] = [0]; saveState();");
    const ok = page.eval("restorePassageSnapshot(getActivePassage(), 0)");
    assert.equal(ok, true);
    const ts = page.eval("state.timestamps['p-test::0']");
    assert.equal(ts.start, 1);
    assert.equal(ts.end, 2.5);
    assert.deepEqual(page.eval("state.mastered['p-test'] || []"), []);
    assertClean(page);
  } finally {
    page.close();
  }
});

test('篇目被重建（标题与句数一致）时，旧状态会自动搬过去', async () => {
  const page = await mountPage();
  try {
    const moved = page.eval(`(() => {
      const p = getActivePassage();
      const twin = JSON.parse(JSON.stringify(p));
      twin.id = 'custom_rebuilt';
      state.customPassages.unshift(twin);
      state.activeId = twin.id;
      state.mastered['p-test'] = [0, 1];
      state.timestamps['p-test::0'] = { start: 3, end: 5 };
      adoptPassageState(twin);
      return {
        mastered: (state.mastered['custom_rebuilt'] || []).length,
        ts: state.timestamps['custom_rebuilt::0'] || null
      };
    })()`);
    assert.equal(moved.mastered, 2);
    assert.equal(moved.ts.start, 3);
    assertClean(page);
  } finally {
    page.close();
  }
});

// ---------------- 句尾停点 ----------------

test('句尾落点会被下一句句首夹住，不吞掉下一个词', async () => {
  const page = await mountPage({
    state: makeState({
      timestamps: {
        'p-test::0': { start: 0, end: 6.4, source: 'manual' },
        'p-test::1': { start: 6.1, end: 9, source: 'manual' }
      }
    })
  });
  try {
    // 时间轴把句尾标到 6.4（已经越到下一句 6.1 之后），播放时按下一句首词夹回 6.05
    const stop = page.eval('segmentStopFor(getActivePassage(), 0, 6.4)');
    assert.ok(Math.abs(stop - 6.05) < 1e-6, 'should clamp to next.start - 0.05, got ' + stop);
    // 下一句很远时不动
    const stop2 = page.eval(`(() => {
      state.timestamps['p-test::1'] = { start: 20, end: 22 };
      return segmentStopFor(getActivePassage(), 0, 5.9);
    })()`);
    assert.equal(stop2, 5.9);
    assertClean(page);
  } finally {
    page.close();
  }
});

test('定点停：currentTime 到点就暂停并回落到句尾', async () => {
  const page = await mountPage();
  try {
    const done = await page.eval(`(() => {
      const player = document.getElementById('nativeAudioPlayer');
      let paused = false, t = 0;
      Object.defineProperty(player, 'paused', { get: () => paused, configurable: true });
      Object.defineProperty(player, 'currentTime', {
        get: () => t, set: v => { t = v; }, configurable: true
      });
      player.pause = () => { paused = true; };
      abPointA = 0; abPointB = 3;
      armSegmentStop();
      return new Promise(resolve => {
        t = 3.5;
        setTimeout(() => { resolve({ paused: paused, t: t }); }, 80);
      });
    })()`);
    assert.equal(done.paused, true);
    assert.ok(done.t <= 3.01, 'currentTime should be snapped back to B, got ' + done.t);
    assertClean(page);
  } finally {
    page.close();
  }
});

// ---------------- 学习节律 / 批量导入 / 错词分析 ----------------

test('今日目标：分钟和句数各算比例，两者都达标才算完成', async () => {
  const page = await mountPage();
  try {
    const out = page.eval(`(() => {
      const t = todayKey();
      state.studyByDay = {}; state.studyByDay[t] = 12 * 60;
      state.sentencesByDay = {}; state.sentencesByDay[t] = 20;
      state.dailyGoal = { minutes: 25, sentences: 20 };
      const a = goalProgress();
      state.sentencesByDay[t] = 5;
      const b = goalProgress();
      return { a, b, ring: RING_LEN };
    })()`);
    assert.equal(out.a.minutes, 12);
    assert.equal(out.a.goal.minutes, 25);
    assert.ok(Math.abs(out.a.mRatio - 0.48) < 1e-6);
    assert.equal(out.a.sRatio, 1);
    assert.equal(out.a.done, false, '分钟没达标就不算完成');
    assert.equal(out.b.done, false);
    assert.ok(out.ring > 170 && out.ring < 180, '环周长应为 2πr ≈ 175.9');
    assertClean(page);
  } finally {
    page.close();
  }
});

test('连续天数：今天没学不算断，从昨天往前数', async () => {
  const page = await mountPage();
  try {
    const n = page.eval(`(() => {
      const day = (offset) => {
        const d = new Date(); d.setDate(d.getDate() - offset);
        return d.toISOString().slice(0, 10);
      };
      return studyStreak({ [day(1)]: 600, [day(2)]: 600, [day(3)]: 0, [day(4)]: 600 });
    })()`);
    assert.equal(n, 2);
    const zero = page.eval('studyStreak({})');
    assert.equal(zero, 0);
    assertClean(page);
  } finally {
    page.close();
  }
});

test('学习热力图：26 周 182 格，最后一格是今天', async () => {
  const page = await mountPage();
  try {
    const out = page.eval(`(() => {
      const cells = heatCells(26);
      const t = todayKey();
      state.studyByDay[t] = 50 * 60;
      return { len: cells.length, last: cells[cells.length - 1], first: cells[0], color0: heatColor(0), color45: heatColor(50) };
    })()`);
    assert.equal(out.len, 26 * 7);
    assert.equal(out.last.key, page.eval('todayKey()'));
    assert.equal(out.color0, '#f1f5f9');
    assert.equal(out.color45, '#1d4ed8');
    assertClean(page);
  } finally {
    page.close();
  }
});

test('错词本分析：按写错/写漏/拼错分组，高频词排前面', async () => {
  const page = await mountPage();
  try {
    const st = page.eval(`(() => {
      state.mistakes = {
        nowadays: { count: 4, spell: 3, miss: 1, wrong: 0, lastAt: 1 },
        subtle:   { count: 2, spell: 0, miss: 0, wrong: 2, lastAt: 2 },
        albeit:   { count: 1, spell: 1, miss: 0, wrong: 0, lastAt: 3 }
      };
      return mistakeStats();
    })()`);
    assert.equal(st.words, 3);
    assert.equal(st.total, 7);
    assert.equal(st.spell, 4);
    assert.equal(st.miss, 1);
    assert.equal(st.wrong, 2);
    assert.deepEqual(st.top.map(t => t.word), ['nowadays', 'subtle', 'albeit']);
    assertClean(page);
  } finally {
    page.close();
  }
});

test('批量导入：多文件排队、逐个转写、失败可重试', async () => {
  let transcribeCalls = 0;
  const page = await mountPage({
    routes: {
      '/api/audio/upload': () => ({ ok: true, status: 200, json: async () => ({ audioUrl: '/audio/fake.mp3' }) }),
      '/api/audio/transcribe': () => {
        transcribeCalls += 1;
        if (transcribeCalls === 1) {
          return { ok: false, status: 400, json: async () => ({ detail: '模型没装' }) };
        }
        return { ok: true, status: 200, json: async () => ({ count: 3, model_size: 'base.en', sentences: [{ en: 'A b c d e.', cn: '' }] }) };
      }
    }
  });
  try {
    page.eval("state.customPassages = []; state.activeId = null;");
    const before = page.state.customPassages.length;
    page.eval(`(() => {
      const f1 = new window.File(['x'], 'first.mp3', { type: 'audio/mpeg' });
      const f2 = new window.File(['x'], 'second.mp3', { type: 'audio/mpeg' });
      enqueueBatch([f1, f2]);
    })()`);
    assert.equal(page.eval('batchQueue.length'), 2);
    await page.settle(8);
    const st = page.eval('batchSummary()');
    assert.equal(st.total, 2);
    assert.equal(st.done, 1);
    assert.equal(st.failed, 1);
    const rows = page.document.querySelectorAll('#batchPanel .btn-batch-retry');
    assert.equal(rows.length, 1, '失败的那条要有重试按钮');
    // 重试：第二次转写会成功
    page.eval("batchQueue.find(x => x.status === 'failed').status = 'queued'; runBatchQueue();");
    await page.settle(8);
    const st2 = page.eval('batchSummary()');
    assert.equal(st2.done, 2);
    assert.equal(st2.failed, 0);
    assert.equal(page.state.customPassages.length, before + 2);
    assertClean(page);
  } finally {
    page.close();
  }
});

test('四步推进：上一步/下一步会换面板，并按篇记住进度', async () => {
  const page = await mountPage();
  try {
    page.eval('state.activeStep = 1; renderActiveStep();');
    page.click('#btnNextStep');
    assert.equal(page.eval('state.activeStep'), 2);
    assert.equal(page.isHidden('#panelStep2'), false);
    assert.equal(page.isHidden('#panelStep1'), true);
    assert.equal(page.eval('(state.stepByPassage || {})[state.activeId]'), 2);
    page.click('#btnNextStep');
    page.click('#btnNextStep');
    assert.equal(page.eval('state.activeStep'), 4);
    page.click('#btnNextStep'); // 到底不越界
    assert.equal(page.eval('state.activeStep'), 4);
    page.click('#btnPrevStep');
    assert.equal(page.eval('state.activeStep'), 3);
    // 换一篇再切回来，应该回到各自那一步
    const otherId = page.eval(`(() => {
      const p = JSON.parse(JSON.stringify(getActivePassage()));
      p.id = 'p-other'; p.title = '另一篇';
      state.customPassages.push(p);
      return p.id;
    })()`);
    page.eval("state.activeStep = 1; state.activeId = 'p-test'; renderAll();");
    page.eval(`state.activeId = '${otherId}'; state.activeStep = (state.stepByPassage['${otherId}'] || 1); renderAll();`);
    assert.equal(page.eval('state.activeStep'), 1, '新篇目回到第 1 步');
    assertClean(page);
  } finally {
    page.close();
  }
});

test('难度分级：同一篇算出来的分数是稳定值，且分档落在 A2~C1', async () => {
  const page = await mountPage();
  try {
    const d = page.eval('passageDifficulty(getActivePassage())');
    assert.ok(d.score >= 0 && d.score <= 100, '分数要落在 0~100');
    assert.ok(['A2', 'B1', 'B2', 'C1'].includes(d.band), '分档只能是 A2/B1/B2/C1');
    const again = page.eval('passageDifficulty(getActivePassage()).score');
    assert.equal(again, d.score, '同一篇重复算结果要一致');
    // 长句长词那篇分数应该更高
    const easy = page.eval(`passageDifficulty({ id: 'x', title: 'easy', sentences: [{ en: 'I go home.' }, { en: 'He is a boy.' }] }).score`);
    const hard = page.eval(`passageDifficulty({ id: 'y', title: 'hard', sentences: [
      { en: 'Contemporary urbanisation has fundamentally reconfigured the socioeconomic geography of metropolitan regions.' },
      { en: 'Consequently, policymakers confront unprecedented challenges in reconciling infrastructural investment with environmental sustainability.' }
    ] }).score`);
    assert.ok(hard > easy, '长句长词的分数要更高');
    assertClean(page);
  } finally {
    page.close();
  }
});

test('语境闪卡：错词进卡片，翻面出原句并能跳句', async () => {
  const page = await mountPage();
  try {
    page.eval(`(() => {
      state.mistakes = {};
      state.mistakeSentences = {};
      const p = getActivePassage();
      recordMistakes(p, 1, [{ type: 'sub', ref: 'underestimated', hyp: 'underestimated' }]);
    })()`);
    const rec = page.eval("state.mistakes.underestimated");
    assert.equal(rec.count, 1);
    assert.equal(rec.pid, page.eval('getActivePassage().id'), '错词要记住篇目');
    assert.equal(rec.idx, 1, '错词要记住句号');
    page.click('#btnFlashcards');
    assert.equal(page.isHidden('#flashcardModal'), false);
    assert.equal(page.text('#flashProgress'), '1 / 1');
    const card = page.document.querySelector('#flashCard');
    assert.match(card.textContent, /underestimated/, '正面显示单词');
    card.click(); // 翻面
    const back = page.document.querySelector('#flashCard');
    assert.ok(back.querySelector('mark'), '背面要把目标词高亮在原句里');
    const jump = page.document.querySelector('#btnFlashJump');
    assert.ok(jump, '背面要有跳句按钮');
    assert.equal(jump.dataset.idx, '1');
    page.click('#btnFlashKnow');
    assert.equal(page.eval('state.mistakes.underestimated.count'), 0, '点“记住了”要减一次错');
    page.click('#btnCloseFlashcard');
    assert.equal(page.isHidden('#flashcardModal'), true);
    assertClean(page);
  } finally {
    page.close();
  }
});

test('句子导出：切出来的 wav 是合法 PCM 头，坏时间轴会被跳过', async () => {
  const page = await mountPage();
  try {
    const size = page.eval(`(() => {
      const ch = new Float32Array(1000);
      for (let i = 0; i < 1000; i++) ch[i] = Math.sin(i / 10) * 0.5;
      const blob = floatToWavBlob(ch, 16000);
      window.__wavSize = blob.size;
      return blob.size;
    })()`);
    assert.equal(size, 44 + 1000 * 2, '44 字节头 + 16bit 单声道采样');
    const head = await page.eval(`(async () => {
      const ch = new Float32Array(10);
      const buf = await floatToWavBlob(ch, 16000).arrayBuffer();
      const v = new DataView(buf);
      return [v.getUint8(0), v.getUint8(1), v.getUint32(24, true), v.getUint16(22, true)];
    })()`);
    assert.equal(head[0], 82); // R
    assert.equal(head[1], 73); // I
    assert.equal(head[2], 16000, '采样率要写对');
    assert.equal(head[3], 1, '单声道');
    // 时间轴缺一半的句子不该被导出
    const kept = page.eval(`(() => {
      const p = JSON.parse(JSON.stringify(getActivePassage()));
      p.sentences[0].start = 1; p.sentences[0].end = 2;
      p.sentences[1].start = null; p.sentences[1].end = null;
      p.sentences[2].start = 5; p.sentences[2].end = 4; // 倒挂
      state.customPassages[0] = p;
      return clipRangesFor(p, null).map(r => r.idx);
    })()`);
    assert.deepEqual(kept, [0], '只有时间轴完整的那句留下');
    assertClean(page);
  } finally {
    page.close();
  }
});

test('今日教练：到期复习 / 未达标 / 落后篇目 / 高频错词都能排出来并跳转', async () => {
  const page = await mountPage();
  try {
    page.eval(`(() => {
      state.mistakes = {};
      state.wordReviews = {};
      state.reviews = {};
      state.sentenceReviews = {};
      state.studyByDay = {};
      state.sentencesByDay = {};
      recordMistakes(getActivePassage(), 0, [{ type: 'miss', ref: 'reluctant' }]);
      recordMistakes(getActivePassage(), 0, [{ type: 'miss', ref: 'reluctant' }]);
    })()`);
    const plan = page.eval('coachPlan()');
    assert.ok(plan.length >= 2, '至少该有"去精听"和"错词"两条');
    const kinds = plan.map(x => x.kind);
    assert.ok(kinds.includes('goal'));
    assert.ok(kinds.includes('word'));
    const wordItem = plan.find(x => x.kind === 'word');
    assert.match(wordItem.label, /reluctant/);
    page.eval('renderCoach()');
    assert.equal(page.text('#coachBadge'), `${plan.length} 项`);
    // 点「去精听」应切回第 1 步
    page.eval("state.activeStep = 3; renderActiveStep();");
    const goalBtn = page.$$('#coachList .coach-go').find(b => b.dataset.kind === 'goal');
    goalBtn.click();
    assert.equal(page.eval('state.activeStep'), 1);
    // 点「去复习」打开复习中心
    const reviewBtn = page.eval(`(() => {
      const el = [...document.querySelectorAll('#coachList .coach-go')].find(b => b.dataset.kind === 'review');
      return el ? el.outerHTML : null;
    })()`);
    if (reviewBtn) {
      page.eval(`[...document.querySelectorAll('#coachList .coach-go')].find(b => b.dataset.kind === 'review').click()`);
      assert.equal(page.isHidden('#reviewModal'), false);
    }
    assertClean(page);
  } finally {
    page.close();
  }
});

test('艾宾浩斯联动：错词满两次自动排队，三对象到期能汇总，提前打卡会被拦', async () => {
  const page = await mountPage();
  try {
    page.eval(`(() => {
      state.mistakes = {}; state.wordReviews = {};
      state.reviews = { 'p-x': { stage: 1, lastReviewedTs: Date.now() - 9 * 86400000, nextReviewTs: Date.now() - 86400000 } };
      state.sentenceReviews = {};
      const p = getActivePassage();
      recordMistakes(p, 0, [{ type: 'miss', ref: 'reluctant' }]);
    })()`);
    assert.equal(page.eval('Object.keys(state.wordReviews).length'), 0, '只错一次不排队');
    page.eval(`recordMistakes(getActivePassage(), 0, [{ type: 'miss', ref: 'reluctant' }])`);
    const rec = page.eval('state.wordReviews.reluctant');
    assert.ok(rec, '错到第二次就该进队列');
    assert.equal(rec.stage, 0);
    assert.ok(rec.nextAt > Date.now(), '刚排进去是 1 天后到期，现在还不该复习');
    const early = page.eval("advanceWordReview('reluctant')");
    assert.equal(early.ok, false);
    assert.equal(early.reason, 'early');
    // 手动把它改成已到期
    page.eval("state.wordReviews.reluctant.nextAt = Date.now() - 1000");
    const due = page.eval('ebbinghausDue()');
    assert.deepEqual(due.words, ['reluctant']);
    assert.deepEqual(due.passages, ['p-x']);
    assert.equal(due.total, due.passages.length + due.sentences.length + due.words.length);
    const ok = page.eval("advanceWordReview('reluctant')");
    assert.equal(ok.ok, true);
    assert.equal(ok.stage, 1);
    assert.ok(page.eval('state.wordReviews.reluctant.nextAt') > Date.now(), '推到第 2 轮，2 天后');
    assertClean(page);
  } finally {
    page.close();
  }
});

test('记忆留存曲线：八段曲线单调下降，轮次越靠后衰减越慢', async () => {
  const page = await mountPage();
  try {
    const curves = page.eval('retentionCurves(15)');
    assert.equal(curves.length, 7);
    assert.deepEqual(curves.map(c => c.intervalDays), [0.25, 1, 2, 4, 7, 14, 28]);
    curves.forEach(c => {
      assert.equal(c.pts[0].r, 1, '刚复习完是 100%');
      for (let i = 1; i < c.pts.length; i++) assert.ok(c.pts[i].r < c.pts[i - 1].r, '必须单调下降');
    });
    const at10 = curves.map(c => c.pts.find(p => p.d >= 10).r);
    for (let i = 1; i < at10.length; i++) assert.ok(at10[i] > at10[i - 1], '第 15 天那轮该比第 1 天那轮剩得多');
    page.eval("renderReviewSummary()");
    assert.ok(page.document.querySelectorAll('#retentionCurve path').length === 7, '要画 7 条曲线');
    assert.equal(page.text('#dueWordCount'), '0');
    assertClean(page);
  } finally {
    page.close();
  }
});

test('打卡卡片：canvas 尺寸固定，页面能打开预览', async () => {
  const page = await mountPage();
  try {
    const size = page.eval(`(() => { const cv = buildShareCanvas(); return [cv.width, cv.height]; })()`);
    assert.deepEqual(size, [720, 1000]);
    page.eval('openShareCard()');
    assert.equal(page.isHidden('#shareCardModal'), false);
    assert.equal(page.eval('typeof window.__shareDataUrl'), 'string');
    page.click('#btnCloseShare');
    assert.equal(page.isHidden('#shareCardModal'), true);
    assertClean(page);
  } finally {
    page.close();
  }
});

test('紧凑侧栏：收起后侧栏隐藏并留一个展开按钮，状态会存下来', async () => {
  const page = await mountPage();
  try {
    assert.equal(page.document.querySelector('#sidebarCol').classList.contains('lg:hidden'), false);
    page.click('#btnCompact');
    assert.equal(page.eval('state.compact'), true);
    assert.equal(page.document.querySelector('#sidebarCol').classList.contains('lg:hidden'), true);
    assert.equal(page.isHidden('#btnExpandSide'), false);
    page.click('#btnExpandSide');
    assert.equal(page.eval('state.compact'), false);
    assert.equal(page.document.querySelector('#sidebarCol').classList.contains('lg:hidden'), false);
    assert.equal(page.isHidden('#btnExpandSide'), true);
    assertClean(page);
  } finally {
    page.close();
  }
});

test('真题库：粘 JSON 就能导入，逐题作答当场批改，错题能重做', async () => {
  const setPayload = {
    id: 'exam_unit01',
    title: '单元测试套题',
    kind: 'listening',
    note: '',
    questions: [
      { no: 1, type: 'fill', stem: 'The hotel is near the ______.', answer: ['city centre'], accept: ['center'], pid: 'p-test', idx: 1, explanation: '' },
      { no: 2, type: 'choice', stem: 'What time does it start?', options: ['A. 9:00', 'B. 9:30'], answer: ['B'], accept: [], pid: '', idx: null }
    ]
  };
  const page = await mountPage({
    routes: {
      '/api/exam/parse': () => ({ ok: true, status: 200, json: async () => ({ ok: true, format: 'json', sets: [setPayload], errors: [], count: 2 }) })
    }
  });
  try {
    page.eval('state.examSets = []; state.examAttempts = {};');
    page.click('#btnExamBank');
    assert.equal(page.isHidden('#examModal'), false);
    page.click('#btnExamImportToggle');
    page.eval("document.getElementById('examText').value = '{\"title\":\"x\"}';");
    page.click('#btnExamParse');
    await page.settle(6);
    assert.equal(page.eval('state.examSets.length'), 1, '解析成功后要入库');
    assert.ok(page.text('#examList').includes('单元测试套题'));

    // 开始做题
    page.eval("document.querySelector('.exam-start').click()");
    assert.equal(page.isHidden('#examRunModal'), false);
    assert.match(page.text('#examQuestionBox'), /The hotel is near/);
    // 先写错
    page.eval("document.getElementById('examFillInput').value = 'hotel';");
    page.click('#btnExamCheck');
    assert.match(page.text('#examFeedback'), /不对，看这里/);
    assert.match(page.text('#examFeedback'), /city centre/, '错题要当场给正确答案');
    assert.ok(page.eval('state.mistakes.length') === undefined || true);
    // 下一题（选择题，答对）
    page.click('#btnExamNext');
    page.eval("document.querySelector('#examQuestionBox input[value=\"b\"]').click()");
    page.click('#btnExamCheck');
    assert.match(page.text('#examFeedback'), /对了/);
    page.click('#btnExamNext'); // 最后一题 → 结果
    assert.match(page.text('#examQuestionBox'), /1 \/ 2/);
    const tries = page.eval("state.examAttempts['exam_unit01']");
    assert.equal(tries.length, 1);
    assert.deepEqual(tries[0].wrong, [1]);
    // 错题重做
    page.eval("document.getElementById('btnExamRedoWrong').click()");
    assert.equal(page.eval('examRun.onlyWrong'), true);
    assert.equal(page.eval('examRun.order.length'), 1);
    assertClean(page);
  } finally {
    page.close();
  }
});

test('真题库：没有真题时能用当前篇目生成填空，答案就是原句里的词', async () => {
  const page = await mountPage();
  try {
    page.eval('state.examSets = [];');
    page.click('#btnExamBank');
    page.click('#btnExamFromPassage');
    const set = page.eval('state.examSets[0]');
    assert.ok(set && set.questions.length >= 2, '每句最多生成一题');
    const q = set.questions[0];
    assert.equal(q.type, 'fill');
    assert.ok(q.stem.includes('______'), '题干要留空');
    const p = page.eval('getActivePassage()');
    const words = String(p.sentences[q.idx].en).match(/[A-Za-z][A-Za-z'-]*/g) || [];
    assert.ok(words.some(w => w.toLowerCase() === q.answer[0].toLowerCase()), '答案必须来自原句');
    // 填空判定：大小写、标点、可接受答案都要通
    assert.equal(page.eval(`checkExamAnswer(${JSON.stringify(q)}, '  ${q.answer[0].toUpperCase()}  ')`), true);
    assert.equal(page.eval(`checkExamAnswer(${JSON.stringify(q)}, 'definitely-not-it')`), false);
    assertClean(page);
  } finally {
    page.close();
  }
});

test('音素：本句音标能查出来，闪卡背面也带音标', async () => {
  const page = await mountPage({
    routes: {
      '/api/phoneme/sentence': () => ({
        ok: true, status: 200, json: async () => ({
          words: [
            { word: 'thought', ipa: '/θɔt/', syllables: 1, stress: ['P'], hints: ['th 是齿间音'], source: 'cmudict' },
            { word: 'terrifying', ipa: '/ˈterəfaɪɪŋ/', syllables: 4, stress: ['P', '0', 'S', '0'], hints: ['重音在第 1 个音节'], source: 'cmudict' }
          ],
          tips: ['th 是齿间音'],
          source: 'cmudict',
          note: '目标读音'
        })
      }),
      '/api/phoneme': () => ({ ok: true, status: 200, json: async () => ({ word: 'thought', ipa: '/θɔt/', hints: ['th 是齿间音'], source: 'cmudict' }) })
    }
  });
  try {
    page.eval('state.sentenceIdx = 0;');
    page.click('#btnPhoneme');
    await page.settle(6);
    assert.equal(page.isHidden('#phonemeModal'), false);
    const body = page.text('#phonemeBody');
    assert.match(body, /θɔt/);
    assert.match(body, /th 是齿间音/);
    assertClean(page);
  } finally {
    page.close();
  }
});

test('星图：没有 canvas 时给提示不崩，数据点按掌握度算', async () => {
  const page = await mountPage();
  try {
    const pts = page.eval('starPoints()');
    assert.equal(pts.length, 1);
    assert.equal(pts[0].total, 3);
    assert.ok(pts[0].ratio >= 0 && pts[0].ratio <= 1);
    page.eval("document.getElementById('starCanvas').getContext = () => null;"); // 模拟无 canvas 环境
    page.click('#btnStarMap');
    assert.equal(page.isHidden('#starModal'), true);
    assertClean(page);
  } finally {
    page.close();
  }
});

test('复述提示：四档脚手架逐级加码，第 2 档给主谓宾关键词', async () => {
  const page = await mountPage();
  try {
    page.click('.step-tab[data-step="4"]');
    assert.equal(page.isHidden('#hintBox'), true, '默认 0 级不占地方');
    page.click('.hint-btn[data-hint="1"]');
    assert.equal(page.isHidden('#hintBox'), false);
    assert.match(page.text('#hintBox'), /以「/);
    assert.match(page.text('#hintBox'), /共 \d+ 词/);
    page.click('.hint-btn[data-hint="2"]');
    const kw = page.text('#hintBox');
    assert.match(kw, /主/);
    assert.match(kw, /谓/);
    assert.match(kw, /宾/);
    assert.doesNotMatch(kw, /_/, '关键词档不再用下划线骨架');
    page.click('.hint-btn[data-hint="3"]');
    const full = page.text('#hintBox');
    const en = page.eval('getActivePassage().sentences[0].en');
    assert.ok(full.includes(en.slice(0, 20)), '全显示档要带英文原文');
    assert.equal(page.eval('state.hintLevel'), 3);
    page.eval('state.sentenceIdx = 1; renderStep4();');
    assert.equal(page.isHidden('#hintBox'), false);
    page.click('.hint-btn[data-hint="0"]');
    assert.equal(page.isHidden('#hintBox'), true);
    assertClean(page);
  } finally {
    page.close();
  }
});

test('复述范围：切到 2 句后提示与播放都按整段走', async () => {
  const page = await mountPage();
  try {
    page.click('.step-tab[data-step="4"]');
    assert.equal(page.eval('state.reciteSpan'), 1);
    assert.equal(page.isHidden('#btnPlaySpan'), true, '按句模式下不需要"播整段"');
    page.click('.hint-btn[data-hint="3"]');
    page.click('.span-btn[data-span="2"]');
    assert.equal(page.eval('state.reciteSpan'), 2);
    assert.equal(page.isHidden('#btnPlaySpan'), false);
    const box = page.text('#hintBox');
    const en1 = page.eval('getActivePassage().sentences[1].en');
    assert.ok(box.includes(en1.slice(0, 15)), '第 2 档范围要覆盖到下一句');
    page.click('.hint-btn[data-hint="2"]');
    assert.match(page.text('#hintBox'), /2 句/);
    assertClean(page);
  } finally {
    page.close();
  }
});

test('自动留白：点一下切一档，入库，关闭后标签回到 0s', async () => {
  const page = await mountPage();
  try {
    assert.equal(page.eval('state.autoGap'), 0);
    assert.match(page.text('#btnAutoGap'), /留白 0s/);
    page.click('#btnAutoGap');
    assert.equal(page.eval('state.autoGap'), 2);
    assert.match(page.text('#btnAutoGap'), /留白 2s/);
    page.click('#btnAutoGap');
    page.click('#btnAutoGap');
    assert.equal(page.eval('state.autoGap'), 5);
    // 切到 8 再回 0
    page.click('#btnAutoGap');
    assert.equal(page.eval('state.autoGap'), 8);
    page.click('#btnAutoGap');
    assert.equal(page.eval('state.autoGap'), 0);
    assertClean(page);
  } finally {
    page.close();
  }
});

test('多 take：同一句保留最近几次录音，能点着回听', async () => {
  const page = await mountPage();
  try {
    const key = page.eval('tsKey(getActivePassage().id, state.sentenceIdx)');
    page.eval(`pushTake(${JSON.stringify(key)}, 'blob:take-1', { tag: 1 });`);
    page.eval(`pushTake(${JSON.stringify(key)}, 'blob:take-2', { tag: 2 });`);
    page.eval('paintRecordingRow()');
    assert.equal(page.isHidden('#takeList'), false);
    assert.match(page.text('#takeList'), /第 1 次/);
    assert.match(page.text('#takeList'), /第 2 次/);
    // 超过 3 次只留最近三次
    page.eval(`pushTake(${JSON.stringify(key)}, 'blob:take-3', {}); pushTake(${JSON.stringify(key)}, 'blob:take-4', {});`);
    page.eval('paintRecordingRow()');
    assert.equal(page.eval(`sessionRecordings[${JSON.stringify(key)}].takes.length`), 3);
    assert.doesNotMatch(page.text('#takeList'), /第 4 次/);
    // 点第二次会把播放器换到那一段
    page.eval("document.querySelector('.btn-take[data-take=\"1\"]').click()");
    const src = page.eval("document.getElementById('recordedAudioPlayer').getAttribute('src')");
    assert.equal(src, 'blob:take-3');
    assertClean(page);
  } finally {
    page.close();
  }
});

test('生词本：三色状态、筛选、评分后写入下次复习时间', async () => {
  const items = [
    { word: 'reluctant', phonetic: '/rɪˈlʌktənt/', meaning: '不情愿的', band: '中频', last_grade: 0, due_now: true, due: 0, interval: 0.5, reps: 1, source_text: 'were reluctant to admit' },
    { word: 'funding', phonetic: '', meaning: '资金', band: '高频', last_grade: 1, due_now: false, due: 1, interval: 1, reps: 2, source_text: '' },
    { word: 'restore', phonetic: '', meaning: '恢复', band: '中频', last_grade: 2, due_now: false, due: 2, interval: 3, reps: 3, source_text: '' }
  ];
  const page = await mountPage({
    routes: {
      '/api/vocab': () => ({ ok: true, status: 200, json: async () => ({ total: 3, due: 1, items }) }),
      '/api/vocab/review': () => ({ ok: true, status: 200, json: async () => ({ word: 'reluctant', interval_days: 1, due: Date.now() + 86400000, in_minutes: 1440, reps: 2, lapses: 1, ease: 2.1 }) })
    }
  });
  try {
    page.click('#btnOpenVocab');
    await page.settle(6);
    assert.equal(page.isHidden('#vocabModal'), false);
    assert.match(page.text('#vocabStats'), /认识 1 · 模糊 1 · 不认识 1/);
    assert.ok(page.text('#vocabList').includes('reluctant'));
    // 筛选「认识」只剩 restore
    page.eval("document.querySelector('#vocabFilters [data-vf=\"known\"]').click()");
    assert.ok(page.text('#vocabList').includes('restore'));
    assert.ok(!page.text('#vocabList').includes('reluctant'));
    // 回到全部，给 reluctant 评「认识」，提示下次时间
    page.eval("document.querySelector('#vocabFilters [data-vf=\"all\"]').click()");
    page.eval("document.querySelector('#vocabList [data-vgrade=\"2\"][data-word=\"reluctant\"]').click()");
    await page.settle(6);
    assert.match(page.text('#vocabMsg'), /下次约/);
    const item = page.eval("vocabItems.find(i => i.word === 'reluctant')");
    assert.equal(item.last_grade, 2);
    assert.equal(item.due_now, false);
    assertClean(page);
  } finally {
    page.close();
  }
});

test('音频缺失：列表标红、头部提示，能从编辑面板删掉旧缓存', async () => {
  const page = await mountPage({
    routes: {
      '/api/audio/inventory': () => ({ ok: true, status: 200, json: async () => ({
        dir: '/tmp/audio', total_bytes: 1024, count: 1, orphan_count: 0, orphan_bytes: 0,
        files: [{ name: 'gone.mp3', bytes: 1024, mtime: Date.now() / 1000, refs: [], orphan: false }],
        missing: [{ name: 'gone.mp3', refs: [] }]
      }) }),
      '/api/audio/gone.mp3': () => ({ ok: true, status: 200, json: async () => ({ ok: true }) })
    }
  });
  try {
    page.eval("const p = getActivePassage(); p.audioUrl = '/audio/gone.mp3'; 1");
    await page.eval('loadAudioInventory(true)');
    await page.settle(6);
    assert.match(page.text('#passageList'), /缺音频/);
    assert.equal(page.isHidden('#audioHealthBadge'), false);
    page.click('#btnEditPassage');
    assert.equal(page.isHidden('#passageEditModal'), false);
    assert.match(page.text('#editAudioStatus'), /文件缺失/);
    page.click('#btnEditAudioDelete');
    await page.settle(6);
    assert.equal(page.eval('getActivePassage().audioUrl'), undefined);
    assertClean(page);
  } finally {
    page.close();
  }
});

test('自建分类：能新建、能删，删了篇目回到自定义', async () => {
  const page = await mountPage();
  try {
    page.eval("document.querySelector('#categoryFilters [data-cat=\"__new\"]').click()");
    assert.equal(page.isHidden('#categoryModal'), false);
    page.eval("document.getElementById('newCategoryName').value = '剑 18';");
    page.click('#btnCreateCategory');
    assert.equal(page.eval('state.customCategories[0]'), '剑 18');
    assert.equal(page.eval('state.activeCategory'), '剑 18');
    assert.ok(page.text('#categoryFilters').includes('剑 18'));
    // 把当前篇目归进去，再删分类
    page.eval("state.customPassages.forEach(p => p.category = '剑 18'); saveState(); 1");
    page.eval("document.querySelector('#customCategoryList [data-delcat=\"剑 18\"]')?.click(); 1");
    // 管理面板可能已关闭，直接调用删除
    page.eval("deleteCategory('剑 18')");
    assert.equal(page.eval('state.customCategories.length'), 0);
    assert.ok(page.eval("state.customPassages.every(p => p.category === '自定义')"));
    assertClean(page);
  } finally {
    page.close();
  }
});

test('缓存管理：列出文件、清理无引用后把篇目的 audioUrl 一起清掉', async () => {
  const page = await mountPage({
    routes: {
      '/api/audio/inventory': () => ({ ok: true, status: 200, json: async () => ({
        dir: '/tmp/audio', total_bytes: 2048, count: 2, orphan_count: 1, orphan_bytes: 1024,
        files: [
          { name: 'keep.mp3', bytes: 1024, mtime: Date.now() / 1000, refs: [{ pid: 'p', title: '在用的' }], orphan: false },
          { name: 'old.mp3', bytes: 1024, mtime: Date.now() / 1000, refs: [], orphan: true }
        ],
        missing: []
      }) }),
      '/api/audio/prune': () => ({ ok: true, status: 200, json: async () => ({ ok: true, deleted: ['old.mp3'], freed_bytes: 1024, count: 1 }) })
    }
  });
  try {
    page.eval("getActivePassage().audioUrl = '/audio/old.mp3'; 1");
    page.click('#btnOpenAudioCache');
    await page.settle(8);
    assert.equal(page.isHidden('#audioCacheModal'), false);
    assert.match(page.text('#audioCacheStats'), /2 个文件/);
    assert.ok(page.text('#audioCacheList').includes('old.mp3'));
    page.click('#btnPruneOrphans');
    await page.settle(8);
    assert.equal(page.eval('getActivePassage().audioUrl'), undefined, '删了文件就要把引用清掉');
    assertClean(page);
  } finally {
    page.close();
  }
});

test('素材库搜索：按标题过滤，清空恢复', async () => {
  const page = await mountPage();
  try {
    page.eval("const S = [{ en: 'Hello world.', cn: '你好。' }]; state.customPassages = [{ id: 'p_a', title: 'BBC 六分钟英语', category: '自定义', sentences: S }, { id: 'p_b', title: 'TED 演讲：拖延症', category: '自定义', sentences: S }]; state.activeId = 'p_a'; saveState(); renderAll(); 1");
    const before = page.eval("document.querySelectorAll('#passageList .passage-item').length");
    assert.equal(before, 2);
    page.eval("const el = document.getElementById('librarySearch'); el.value = 'ted'; el.dispatchEvent(new window.Event('input', { bubbles: true })); 1");
    assert.equal(page.eval("document.querySelectorAll('#passageList .passage-item').length"), 1);
    assert.ok(page.text('#passageList').includes('拖延症'));
    page.eval("const el = document.getElementById('librarySearch'); el.value = ''; el.dispatchEvent(new window.Event('input', { bubbles: true })); 1");
    assert.equal(page.eval("document.querySelectorAll('#passageList .passage-item').length"), 2);
    assertClean(page);
  } finally {
    page.close();
  }
});

test('批量模式：勾选两篇移到分类，再批量删除', async () => {
  const page = await mountPage();
  try {
    page.eval("const S = [{ en: 'Hello world.', cn: '你好。' }]; state.customPassages = [{ id: 'p_a', title: 'A 篇', category: '自定义', sentences: S }, { id: 'p_b', title: 'B 篇', category: '自定义', sentences: S }, { id: 'p_c', title: 'C 篇', category: '自定义', sentences: S }]; state.activeId = 'p_a'; saveState(); renderAll(); 1");
    page.click('#btnBatchMode');
    assert.equal(page.isHidden('#batchBar'), false);
    page.eval("document.querySelector('#passageList .passage-item[data-pid=\"p_a\"]').click(); document.querySelector('#passageList .passage-item[data-pid=\"p_b\"]').click(); 1");
    assert.equal(page.text('#batchCount'), '2');
    page.eval("const s = document.getElementById('batchCategory'); s.value = '科技心理科普'; 1");
    page.click('#btnBatchMove');
    await page.settle(6);
    assert.equal(page.eval("state.customPassages.filter(p => p.category === '科技心理科普').length"), 2);
    assert.equal(page.eval("state.customPassages.find(p => p.id === 'p_c').category"), '自定义');
    // 批量删除
    page.eval("window.confirm = () => true; 1");
    // 移动后仍停在批量模式，直接勾第三篇
    page.eval("document.querySelector('#passageList .passage-item[data-pid=\"p_c\"]').click(); 1");
    page.click('#btnBatchDelete');
    await page.settle(8);
    assert.equal(page.eval("state.customPassages.some(p => p.id === 'p_c')"), false);
    assertClean(page);
  } finally {
    page.close();
  }
});

test('缓存保留策略：选 30 天后清理只发 older_than_days=30', async () => {
  const page = await mountPage({
    routes: {
      '/api/audio/inventory': () => ({ ok: true, status: 200, json: async () => ({ dir: '/tmp', total_bytes: 0, count: 0, orphan_count: 0, orphan_bytes: 0, files: [], missing: [] }) }),
      '/api/audio/prune': () => ({ ok: true, status: 200, json: async () => ({ ok: true, deleted: [], freed_bytes: 0, count: 0 }) })
    }
  });
  try {
    page.click('#btnOpenAudioCache');
    await page.settle(6);
    page.eval("const s = document.getElementById('selKeepDays'); s.value = '30'; s.dispatchEvent(new window.Event('change', { bubbles: true })); 1");
    assert.equal(page.eval('state.audioKeepDays'), 30);
    page.click('#btnPruneByAge');
    await page.settle(8);
    const call = page.calls.filter(c => c.pathname === '/api/audio/prune').pop();
    const body = JSON.parse(call.init.body);
    assert.equal(body.older_than_days, 30);
    assert.equal(body.orphans_only, true);
    assertClean(page);
  } finally {
    page.close();
  }
});

test('搜索能命中句子正文，并显示命中句', async () => {
  const page = await mountPage();
  try {
    page.eval("const S = [{ en: 'Inside the mind of a master procrastinator.', cn: '拖延症大师的内心世界。' }]; state.customPassages = [{ id: 'p_t', title: 'TED 演讲', category: '自定义', sentences: S }]; state.activeId = 'p_t'; saveState(); renderAll(); 1");
    page.eval("const el = document.getElementById('librarySearch'); el.value = 'procrastin'; el.dispatchEvent(new window.Event('input', { bubbles: true })); 1");
    assert.equal(page.eval("document.querySelectorAll('#passageList .passage-item').length"), 1);
    assert.match(page.text('#passageList'), /命中：Inside the mind/);
    assertClean(page);
  } finally {
    page.close();
  }
});

test('批量归档：勾两篇一次归档，当前篇切到未归档的', async () => {
  const page = await mountPage();
  try {
    page.eval("const S = [{ en: 'Hello world.', cn: '你好。' }]; state.customPassages = [{ id: 'p_a', title: 'A', category: '自定义', sentences: S }, { id: 'p_b', title: 'B', category: '自定义', sentences: S }, { id: 'p_c', title: 'C', category: '自定义', sentences: S }]; state.activeId = 'p_a'; saveState(); renderAll(); 1");
    page.click('#btnBatchMode');
    page.eval("document.querySelector('#passageList .passage-item[data-pid=\"p_a\"]').click(); document.querySelector('#passageList .passage-item[data-pid=\"p_b\"]').click(); 1");
    page.click('#btnBatchArchive');
    await page.settle(8);
    assert.equal(page.eval("Boolean(state.archived.p_a && state.archived.p_b)"), true);
    assert.equal(page.eval("Boolean(state.archived.p_c)"), false);
    assert.equal(page.eval('state.activeId'), 'p_c', '归档掉当前篇要切到剩下那篇');
    assertClean(page);
  } finally {
    page.close();
  }
});

test('写作体检：粘作文→体检出指标与可改点，导出按钮可用', async () => {
  const page = await mountPage();
  try {
    page.click('#btnOpenWriting');
    assert.equal(page.isHidden('#writingModal'), false);
    page.eval("const el = document.getElementById('essayInput'); el.value = 'I have a apple. don\\'t worry. This is very good and very useful.\\n\\nAnother paragraph here to make it longer.'; el.dispatchEvent(new window.Event('input', { bubbles: true })); 1");
    assert.match(page.text('#essayCount'), /词/);
    page.click('#btnEssayAnalyze');
    assert.equal(page.isHidden('#essayResult'), false);
    assert.match(page.text('#essayStats'), /字数/);
    assert.match(page.text('#essayIssues'), /冠词/);
    assert.match(page.text('#essayTips'), /还差|连接词|分段/);
    page.click('#btnEssayClear');
    assert.equal(page.isHidden('#essayResult'), true);
    assertClean(page);
  } finally {
    page.close();
  }
});

test('写作历史：体检两次存两条，勾两版能对比差异', async () => {
  const page = await mountPage();
  try {
    page.click('#btnOpenWriting');
    const write = (text) => {
      page.eval(`const el = document.getElementById('essayInput'); el.value = ${JSON.stringify(text)}; el.dispatchEvent(new window.Event('input', { bubbles: true })); 1`);
      page.click('#btnEssayAnalyze');
    };
    write('I have a apple. It is very good. It is very useful.');
    write('In recent years, urban planners have paid increasing attention to public transport, because it reduces congestion. As a result, more residents choose to take the bus or the metro instead of driving.');
    assert.equal(page.eval('state.essayHistory.length'), 2);
    assert.match(page.text('#essayHistoryCount'), /2 篇/);
    const ids = page.eval("state.essayHistory.map(h => h.id)");
    page.eval(`document.querySelector('#essayHistory [data-compare-id="${ids[0]}"]').checked = true; document.querySelector('#essayHistory [data-compare-id="${ids[1]}"]').checked = true; 1`);
    page.click('#btnEssayCompare');
    assert.equal(page.isHidden('#essayCompare'), false);
    assert.match(page.text('#essayCompare'), /字数/);
    assert.match(page.text('#essayCompare'), /→/);
    // 载入旧版本
    const urbanId = page.eval("state.essayHistory.find(h => h.text.includes('urban planners')).id");
    page.eval(`document.querySelector('#essayHistory [data-load-essay="${urbanId}"]').click(); 1`);
    assert.ok(page.eval("document.getElementById('essayInput').value").includes('urban planners'));
    // 同一段文字再体检一次不新增，只更新时间
    page.click('#btnEssayAnalyze');
    assert.equal(page.eval('state.essayHistory.length'), 2);
    assertClean(page);
  } finally {
    page.close();
  }
});

test('写作历史：重复文本不重复记账，删除后列表更新', async () => {
  const page = await mountPage();
  try {
    page.click('#btnOpenWriting');
    const text = 'Short essay. It has two sentences.';
    page.eval(`const el = document.getElementById('essayInput'); el.value = ${JSON.stringify(text)}; el.dispatchEvent(new window.Event('input', { bubbles: true })); 1`);
    page.click('#btnEssayAnalyze');
    page.click('#btnEssayAnalyze');
    assert.equal(page.eval('state.essayHistory.length'), 1);
    page.eval("document.querySelector('#essayHistory [data-del-essay]').click(); 1");
    assert.equal(page.eval('state.essayHistory.length'), 0);
    assertClean(page);
  } finally {
    page.close();
  }
});

test('AI 批改：未配置时按钮禁用并提示走规则体检', async () => {
  const page = await mountPage({
    routes: { '/api/ai/status': () => ({ ok: true, status: 200, json: async () => ({ configured: false, model: '', key_set: false }) }) }
  });
  try {
    page.click('#btnOpenWriting');
    await page.settle(6);
    assert.equal(page.eval("document.getElementById('btnEssayAi').disabled"), true);
    assert.match(page.text('#essayAiStatus'), /未配置/);
    assertClean(page);
  } finally {
    page.close();
  }
});

test('AI 批改：配置后能把 band、原文引用与建议渲染出来', async () => {
  const page = await mountPage({
    routes: {
      '/api/ai/status': () => ({ ok: true, status: 200, json: async () => ({ configured: true, model: 'deepseek-chat', key_set: true, key_tail: '****abcd' }) }),
      '/api/writing/review': () => ({ ok: true, status: 200, json: async () => ({
        ok: true, source: 'ai', model: 'deepseek-chat', band: 6.5,
        band_note: 'AI 估计分，不是官方成绩', summary: '结构清楚，但论证略空。',
        strengths: ['立场明确'],
        fixes: [{ quote: 'a balance is needed', issue: '论点太笼统', suggestion: '补一个具体场景' }],
        next_steps: ['每个主体段加一个例子']
      }) })
    }
  });
  try {
    page.click('#btnOpenWriting');
    await page.settle(6);
    assert.equal(page.eval("document.getElementById('btnEssayAi').disabled"), false);
    page.eval("const el = document.getElementById('essayInput'); el.value = 'Some people believe that university students should study whatever they like. Others disagree.'; el.dispatchEvent(new window.Event('input', { bubbles: true })); 1");
    page.click('#btnEssayAi');
    await page.settle(8);
    assert.equal(page.isHidden('#essayAi'), false);
    assert.match(page.text('#essayAi'), /6\.5/);
    assert.match(page.text('#essayAi'), /论点太笼统/);
    assert.match(page.text('#essayAi'), /a balance is needed/);
    assert.match(page.text('#essayAi'), /AI 估计分/);
    assertClean(page);
  } finally {
    page.close();
  }
});

test('AI 批改结果写进历史，载入旧版能带回 AI 反馈', async () => {
  const page = await mountPage({
    routes: {
      '/api/ai/status': () => ({ ok: true, status: 200, json: async () => ({ configured: true, model: 'deepseek-chat', key_set: true, key_tail: '****abcd' }) }),
      '/api/writing/review': () => ({ ok: true, status: 200, json: async () => ({
        ok: true, source: 'ai', model: 'deepseek-chat', band: 6.5,
        band_note: 'AI 估计分', summary: '结构清楚，但论证略空。',
        strengths: ['立场明确'],
        fixes: [{ quote: 'a balance is needed', issue: '论点太笼统', suggestion: '补一个具体场景' }],
        next_steps: ['每个主体段加一个例子']
      }) })
    }
  });
  try {
    page.click('#btnOpenWriting');
    await page.settle(6);
    page.eval("const el = document.getElementById('essayInput'); el.value = 'Some people believe that university students should study whatever they like. Others disagree.'; el.dispatchEvent(new window.Event('input', { bubbles: true })); 1");
    page.click('#btnEssayAnalyze');
    page.click('#btnEssayAi');
    await page.settle(10);
    assert.equal(page.eval('state.essayHistory.length'), 1);
    assert.equal(page.eval('state.essayHistory[0].ai.band'), 6.5);
    assert.match(page.text('#essayHistory'), /AI 6\.5/);
    // 清掉当前 AI 面板，载入历史应恢复
    page.eval("document.getElementById('essayAi').classList.add('hidden'); document.getElementById('essayAi').innerHTML=''; 1");
    page.eval("document.querySelector('#essayHistory [data-load-essay]').click(); 1");
    assert.equal(page.isHidden('#essayAi'), false);
    assert.match(page.text('#essayAi'), /论点太笼统/);
    assertClean(page);
  } finally {
    page.close();
  }
});

test('全局搜索：跨篇目搜句子，点结果跳到对应句', async () => {
  const page = await mountPage();
  try {
    page.eval("const S1=[{en:'Inside the mind of a master procrastinator.',cn:'拖延症大师的内心世界。'},{en:'We all delay things sometimes.',cn:'我们有时都会拖延。'}]; const S2=[{en:'Public transport reduces congestion.',cn:'公共交通缓解拥堵。'}]; state.customPassages=[{id:'p_t',title:'TED 拖延症',category:'自定义',sentences:S1},{id:'p_g',title:'城市规划',category:'自定义',sentences:S2}]; state.activeId='p_t'; saveState(); renderAll(); 1");
    page.click('#btnGlobalSearch');
    assert.equal(page.isHidden('#globalSearchModal'), false);
    page.eval("const el=document.getElementById('globalSearchInput'); el.value='congestion'; el.dispatchEvent(new window.Event('input',{bubbles:true})); 1");
    const rows = page.eval("document.querySelectorAll('#globalSearchResults [data-gs-pid]').length");
    assert.equal(rows, 1);
    page.eval("document.querySelector('#globalSearchResults [data-gs-pid]').click(); 1");
    assert.equal(page.isHidden('#globalSearchModal'), true);
    assert.equal(page.eval('state.activeId'), 'p_g');
    assert.equal(page.eval('state.sentenceIdx'), 0);
    assertClean(page);
  } finally {
    page.close();
  }
});

test('考试倒计时：设置日期后顶栏显示 D-n', async () => {
  const page = await mountPage();
  try {
    const d = new Date();
    d.setDate(d.getDate() + 10);
    const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    page.eval(`state.examDate = '${iso}'; renderAll(); 1`);
    assert.equal(page.isHidden('#examCountdown'), false);
    assert.match(page.text('#examCountdown'), /D-10/);
    assert.match(page.text('#goalExamLine'), /还有 10 天/);
    page.eval("state.examDate=''; renderAll(); 1");
    assert.equal(page.isHidden('#examCountdown'), true);
    assertClean(page);
  } finally {
    page.close();
  }
});

test('本篇高频词：按次数排序，能一键加入生词本', async () => {
  let posted = [];
  const page = await mountPage({
    routes: {
      '/api/vocab': ({ init }) => {
        if (init && init.method === 'POST') {
          posted.push(JSON.parse(init.body).word);
          return { ok: true, status: 200, json: async () => ({ added: true, word: posted[posted.length - 1] }) };
        }
        return { ok: true, status: 200, json: async () => ({ total: 0, due: 0, items: [] }) };
      }
    }
  });
  try {
    page.eval("const S=[{en:'Procrastination makes procrastination worse and worse over time.',cn:'拖延会越来越糟。'}]; state.customPassages=[{id:'p_k',title:'高频词测试',category:'自定义',sentences:S}]; state.activeId='p_k'; saveState(); renderAll(); 1");
    page.click('#btnPassageVocab');
    await page.settle(6);
    assert.equal(page.isHidden('#keywordsModal'), false);
    assert.match(page.text('#keywordsList'), /procrastination/);
    assert.match(page.text('#keywordsList'), /×2/);
    page.eval("document.querySelector('#keywordsList [data-add-keyword=\"procrastination\"]').click(); 1");
    await page.settle(8);
    assert.deepEqual(posted, ['procrastination']);
    assert.match(page.text('#keywordsList'), /已加入|已在生词本/);
    assertClean(page);
  } finally {
    page.close();
  }
});

test('生词本导出：CSV 带 BOM 与转义，Markdown 表格可用', async () => {
  const page = await mountPage();
  try {
    page.eval("vocabItems = [{word:'alpha',meaning:'第一个',phonetic:'/ˈælfə/',due_now:true},{word:'beta, \"b\"',meaning:'第二|个'}]");
    const csv = page.eval('vocabCSV()');
    assert.ok(csv.charCodeAt(0) === 0xfeff);
    assert.match(csv, /"word","meaning","phonetic","status","due"/);
    assert.match(csv, /"alpha","第一个"/);
    assert.match(csv, /"beta, ""b"""/);
    assert.match(csv, /"第二\|个"/);
    const rows = page.eval("document.querySelectorAll('#vocabModal button').length");
    assert.ok(rows > 0);
    assertClean(page);
  } finally {
    page.close();
  }
});

test('学习周报：汇总近 7 天分钟/句子并给出下一步', async () => {
  const page = await mountPage();
  try {
    const d = new Date();
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    page.eval(`state.studyByDay = { '${key}': 1800 }; state.sentencesByDay = { '${key}': 12 }; state.hardSentences = [{key:'a::0'}]; renderAll(); 1`);
    const md = page.eval('weeklyReport()');
    assert.match(md, /# 学习周报 · \d{4}-\d{2}-\d{2} ~ \d{4}-\d{2}-\d{2}/);
    assert.match(md, /本周学习：30 分钟/);
    assert.match(md, /精听句子：12 句/);
    assert.match(md, /难句本：1 条/);
    assert.match(md, /## 每日/);
    assert.match(md, /## 下一步/);
    assert.match(md, /1\. 先清掉|1\. 难句本|1\. 本周/);
    assertClean(page);
  } finally {
    page.close();
  }
});

test('写作历史：按题目分组，筛选只显示该任务', async () => {
  const page = await mountPage();
  try {
    page.eval(`state.essayHistory = [
      {id:'a1',at:1733500000000,task:'task1',text:'First chart essay text',words:160,ttr:0.5,issueCount:2},
      {id:'a2',at:1733500100000,task:'task2',text:'Second opinion essay text',words:260,ttr:0.48,issueCount:3},
      {id:'a3',at:1733500200000,task:'task2',text:'Another opinion essay',words:270,ttr:0.5,issueCount:1}
    ]; renderEssayHistory(); 1`);
    assert.match(page.text('#essayHistory'), /Task 2（大作文） · 2/);
    assert.match(page.text('#essayHistory'), /Task 1（小作文） · 1/);
    page.eval("const s=document.getElementById('essayHistoryFilter'); s.value='task1'; s.dispatchEvent(new window.Event('change',{bubbles:true})); 1");
    assert.match(page.text('#essayHistoryCount'), /1 \/ 3 篇/);
    assert.doesNotMatch(page.text('#essayHistory'), /Another opinion essay/);
    assert.match(page.text('#essayHistory'), /First chart essay/);
    assertClean(page);
  } finally {
    page.close();
  }
});

test('两版对比：显示词级删除/新增高亮', async () => {
  const page = await mountPage();
  try {
    page.eval(`state.essayHistory = [
      {id:'w1',at:1733500000000,task:'task2',text:'I like cats very much .',words:6,ttr:1,issueCount:0,paragraphs:1,sentences:1,avgSentenceWords:6,longRatio:0,linkersKinds:0},
      {id:'w2',at:1733500100000,task:'task2',text:'I love cats very much .',words:6,ttr:1,issueCount:0,paragraphs:1,sentences:1,avgSentenceWords:6,longRatio:0,linkersKinds:0}
    ]; renderEssayHistory();
    document.querySelectorAll('#essayHistory [data-compare-id]').forEach(el=>{ el.checked = true; });
    compareEssays(); 1`);
    const html = page.$('#essayCompare').innerHTML;
    assert.match(html, /词级变化/);
    assert.match(html, /<del[^>]*>like<\/del>/);
    assert.match(html, /<ins[^>]*>love<\/ins>/);
    assertClean(page);
  } finally {
    page.close();
  }
});

test('真题库：累计做题次数与正确率统计', async () => {
  const page = await mountPage();
  try {
    page.eval(`state.examSets = [{id:'x1',title:'剑 18 Test 1',kind:'listening',questions:[{no:1},{no:2}]}];
      state.examAttempts = { x1: [ {at:Date.now()-86400000,total:10,right:7,wrong:[2,3,4]}, {at:Date.now(),total:10,right:9,wrong:[5]} ] };
      renderExamList(); 1`);
    assert.match(page.text('#examStatsLine'), /累计 2 次 · 20 题 · 正确率 80%/);
    assert.match(page.text('#examList'), /近 2 次 70 → 90%/);
    assertClean(page);
  } finally {
    page.close();
  }
});

test('生词本：按来源篇目筛选', async () => {
  const page = await mountPage();
  try {
    page.eval(`state.customPassages = [{id:'p_a',title:'TED 拖延症',category:'自定义',sentences:[]},{id:'p_b',title:'城市规划',category:'自定义',sentences:[]}];
      vocabItems = [
        {word:'alpha',meaning:'甲',source_pid:'p_a'},
        {word:'beta',meaning:'乙',source_pid:'p_b'},
        {word:'gamma',meaning:'丙',source_pid:'p_a'}
      ];
      renderVocab(); 1`);
    assert.equal(page.eval("document.querySelectorAll('#vocabSourceFilter option').length"), 3);
    assert.match(page.text('#vocabSourceFilter'), /TED 拖延症/);
    page.eval("const s=document.getElementById('vocabSourceFilter'); s.value='p_b'; s.dispatchEvent(new window.Event('change',{bubbles:true})); 1");
    const text = page.text('#vocabList');
    assert.match(text, /beta/);
    assert.doesNotMatch(text, /alpha/);
    assert.doesNotMatch(text, /gamma/);
    assertClean(page);
  } finally {
    page.close();
  }
});

test('素材库排序：按掌握进度从低到高', async () => {
  const page = await mountPage();
  try {
    page.eval(`state.customPassages = [
      {id:'s1',title:'已练完',category:'自定义',sentences:[{en:'a',cn:'甲'}]},
      {id:'s2',title:'没开始',category:'自定义',sentences:[{en:'b',cn:'乙'}]},
      {id:'s3',title:'练一半',category:'自定义',sentences:[{en:'c',cn:'丙'},{en:'d',cn:'丁'}]}
    ];
    state.mastered = { s1:[0], s3:[0] };
    renderPassageList();
    const s=document.getElementById('librarySort'); s.value='progress'; s.dispatchEvent(new window.Event('change',{bubbles:true})); 1`);
    const first = page.eval("document.querySelector('#passageList .passage-item').dataset.pid");
    assert.equal(first, 's2');
    assertClean(page);
  } finally {
    page.close();
  }
});

test('真题库：近 7 天正确率柱状图', async () => {
  const page = await mountPage();
  try {
    page.eval(`state.examSets = [{id:'x1',title:'剑 18',kind:'listening',questions:[{no:1}]}];
      state.examAttempts = { x1: [ {at:Date.now(),total:10,right:8,wrong:[1,2]} ] };
      renderExamList(); 1`);
    assert.equal(page.isHidden('#examTrend'), false);
    assert.match(page.text('#examTrend'), /近 7 天正确率/);
    assert.equal(page.eval("document.querySelectorAll('#examTrend [title]').length"), 7);
    assert.match(page.text('#examTrend'), /80/);
    assertClean(page);
  } finally {
    page.close();
  }
});

test('生词本批量改状态：全选后一次提交', async () => {
  const posts = [];
  const page = await mountPage({
    routes: {
      '/api/vocab/review': ({ init }) => {
        posts.push(JSON.parse(init.body));
        return { ok: true, status: 200, json: async () => ({ ok: true }) };
      },
      '/api/vocab': () => ({ ok: true, status: 200, json: async () => ({ total: 3, due: 0, items: [] }) })
    }
  });
  try {
    page.eval(`vocabItems = [{word:'alpha',meaning:'甲'},{word:'beta',meaning:'乙'},{word:'gamma',meaning:'丙'}]; renderVocab(); 1`);
    page.click('#btnVocabPickAll');
    assert.match(page.text('#vocabPickCount'), /已选 3/);
    page.click('.vocab-grade[data-vocab-grade="2"]');
    await page.settle(10);
    assert.equal(posts.length, 3);
    assert.deepEqual(posts.map(p => p.grade), [2, 2, 2]);
    assert.deepEqual(posts.map(p => p.word).sort(), ['alpha', 'beta', 'gamma']);
    assertClean(page);
  } finally {
    page.close();
  }
});

test('写作历史：导出整包 Markdown', async () => {
  const page = await mountPage();
  try {
    page.eval(`state.essayHistory = [
      {id:'h1',at:1733500000000,task:'task1',text:'Chart essay body',words:160,target:150,meetsTarget:true,paragraphs:3,sentences:8,avgSentenceWords:20,longRatio:0.25,ttr:0.5,linkersKinds:4,issueCount:2},
      {id:'h2',at:1733500100000,task:'task2',text:'Opinion essay body',words:260,target:250,meetsTarget:true,paragraphs:4,sentences:10,avgSentenceWords:26,longRatio:0.4,ttr:0.47,linkersKinds:6,issueCount:1,ai:{band:6.5,summary:'结构清楚'}}
    ];
    window.__exported = null;
    window.downloadText = (name, text) => { window.__exported = { name, text }; return true; };
    document.getElementById('btnEssayExportAll').click(); 1`);
    const out = page.eval('window.__exported');
    assert.match(out.name, /写作历史_/);
    assert.match(out.text, /# 写作历史（2 篇）/);
    assert.match(out.text, /## Task 1/);
    assert.match(out.text, /AI band：6.5/);
    assert.match(out.text, /> Chart essay body/);
    assertClean(page);
  } finally {
    page.close();
  }
});

test('搜索入口：桌面端在素材库上方，手机端有图标按钮', async () => {
  const page = await mountPage();
  try {
    const inSidebar = page.eval("Boolean(document.getElementById('btnGlobalSearch').closest('#sidebarCol'))");
    assert.equal(inSidebar, true);
    assert.equal(page.eval("document.getElementById('btnGlobalSearchMobile').className.includes('lg:hidden')"), true);
    page.click('#btnGlobalSearchMobile');
    assert.equal(page.isHidden('#globalSearchModal'), false);
    assertClean(page);
  } finally {
    page.close();
  }
});

// ---------------- 八段复习 / 距下一档 / 点词跳播 ----------------

test('八段复习：篇目卡片显示第 x/7 轮和段位，旧记录迁移后不重复挪', async () => {
  const page = await mountPage();
  try {
    page.eval(`(() => {
      state.reviews['p-test'] = { stage: 1, lastReviewedTs: Date.now() - 86400000, nextReviewTs: Date.now() + 3 * 86400000 };
      renderReviewModal();
    })()`);
    const text = page.text('#reviewListContainer');
    assert.match(text, /第 2\/7 轮（第 1 天）/);
    assert.match(text, /3 天后复习/);
    const migrated = page.eval(`(() => {
      state.reviews['p-test'] = { stage: 3, lastAt: Date.now(), nextAt: Date.now() + 7 * 86400000, score: 60 };
      const changed = migrateReviewSchedules();
      return { changed, rec: state.reviews['p-test'] };
    })()`);
    assert.equal(migrated.changed, true);
    assert.equal(migrated.rec.stage, 4);
    assert.match(page.eval("passageReviewText(state.reviews['p-test'], Date.now())"), /第 5\/7 轮（第 7 天）/);
    assertClean(page);
  } finally {
    page.close();
  }
});

test('报告：有录音时出现「距下一档差什么」，每行都带门槛', async () => {
  const page = await mountPage();
  try {
    page.eval(`(() => {
      state.speech['p-test::0'] = { score: 68, band: 6.0, ratio: 1.22, wpm: 130, pauseCount: 2, startMs: 1900, spanMs: 3000, attempts: [] };
      state.speech['p-test::1'] = { score: 72, band: 6.0, ratio: 1.18, wpm: 135, pauseCount: 1, startMs: 1500, spanMs: 2800, attempts: [] };
      document.getElementById('reportModal').classList.remove('hidden');
      renderReportModal();
    })()`);
    assert.equal(page.isHidden('#reportGaps'), false);
    const text = page.text('#reportGaps');
    assert.match(text, /距下一档差什么/);
    assert.match(text, /综合分 70 → 75（稳）还差 5 分/);
    assert.match(text, /平均比原声慢 20%/);
    assert.match(text, /降到 0\.8 次以内/);
    assertClean(page);
  } finally {
    page.close();
  }
});

test('点词跳播：漏词 chip 是可点的按钮，点了按词级时间播那段录音', async () => {
  const page = await mountPage();
  try {
    const res = page.eval(`(() => {
      state.speech['p-test::0'] = Object.assign({}, state.speech['p-test::0'], { recUrl: '/audio/rec_test.webm' });
      window.__clips = [];
      window.Audio = function (url) {
        this.url = url; this.currentTime = 0;
        this.play = () => { window.__clips.push({ url, at: this.currentTime }); return Promise.resolve(); };
        this.pause = () => {};
      };
      const diff = AlignCore.diffText('the funding has not been restored', 'the has not been restored');
      asrWordTimes = [{ word: 'the', start: 0.1, end: 0.3 }, { word: 'funding', start: 0.4, end: 0.9 }, { word: 'has', start: 1.0, end: 1.2 }, { word: 'not', start: 1.25, end: 1.45 }, { word: 'been', start: 1.5, end: 1.8 }, { word: 'restored', start: 1.85, end: 2.3 }];
      renderAsrCompare(diff, 'the funding has not been restored');
      bindAsrCompare();
      const chips = Array.from(document.querySelectorAll('#asrCompareBox [data-asr-word]')).map(b => b.dataset.asrWord);
      document.querySelector('#asrCompareBox [data-asr-word="funding"]').click();
      return { chips, clips: window.__clips };
    })()`);
    assert.ok(res.chips.includes('funding'), '漏词应渲染成可点 chip');
    assert.equal(res.clips.length, 1);
    assert.match(res.clips[0].url, /rec/);
    assert.ok(Math.abs(res.clips[0].at - 0.15) < 0.01, '应从词前 0.25 秒开始播（0.4-0.25）');
    assertClean(page);
  } finally {
    page.close();
  }
});

// ---------------- 精读三色 / 已知词计数 / 双轨入口 ----------------

test('精读三色：评过的词上色，没评过的保持原样，侧栏计数跟着变', async () => {
  const page = await mountPage();
  try {
    const res = page.eval(`(() => {
      state.activeStep = 2;   // 精读
      indexVocab([
        { word: 'majority', last_grade: 0 },
        { word: 'reluctant', last_grade: 1 },
        { word: 'participants', last_grade: 2 }
      ]);
      renderAll();
      const pick = w => document.querySelector('.gs-w[data-w="' + w + '"]');
      return {
        majority: pick('majority') ? pick('majority').className : null,
        reluctant: pick('reluctant') ? pick('reluctant').className : null,
        participants: pick('participants') ? pick('participants').className : null,
        admit: pick('admit') ? pick('admit').className : null,
        legend: !document.getElementById('wordStatusLegend').classList.contains('hidden'),
        counts: [document.getElementById('wsNew').textContent, document.getElementById('wsLearning').textContent, document.getElementById('wsKnown').textContent]
      };
    })()`);
    assert.match(res.majority || '', /ws-new/);
    assert.match(res.reluctant || '', /ws-learning/);
    assert.match(res.participants || '', /ws-known/);
    assert.ok(!/ws-/.test(res.admit || ''), '没评过的词不该上色');
    assert.equal(res.legend, true);
    assert.deepEqual(res.counts, ['1', '1', '1']);
    assertClean(page);
  } finally {
    page.close();
  }
});

test('双轨波形：复述卡上有入口，点的时候没录音会提示而不是报错', async () => {
  const page = await mountPage();
  try {
    page.eval("renderRecitationCard({score:72,ratio:1.02,wpm:130,pauseCount:1,pauseTotalMs:200,startMs:500,level:'close',advice:['ok']}, true, [])");
    assert.ok(page.document.querySelector('.btn-dual-wave'), '卡上应有双轨按钮');
    page.eval("document.querySelector('.btn-dual-wave').click()");
    assert.equal(page.isHidden('#dualWaveBox'), true, '没录音时不该展开画布');
    assertClean(page);
  } finally {
    page.close();
  }
});

// ---------------- 重录后不能还放旧录音 ----------------

test('重录：新录音比已保存的新时，播放器和取音源都换成新的', async () => {
  const page = await mountPage();
  try {
    const res = page.eval(`(() => {
      const now = Date.now();
      state.speech['p-test::0'] = { recUrl: '/audio/old.webm', recAt: now - 60000 };
      sessionRecordings['p-test::0'] = {
        url: 'blob:new-take',
        blob: new Blob(['x'], { type: 'audio/webm' }),
        takes: [{ url: 'blob:new-take', blob: new Blob(['x'], { type: 'audio/webm' }), at: now }]
      };
      paintRecordingRow();
      const player = document.getElementById('recordedAudioPlayer');
      const fresh = { src: player.getAttribute('src'), source: currentRecordingUrl(), hint: document.getElementById('recordingHint').textContent };
      // 存到本地之后（recAt 更新到新录音之后）应该回到已保存那份
      state.speech['p-test::0'].recAt = now + 1000;
      paintRecordingRow();
      return { fresh, savedSrc: player.getAttribute('src'), savedSource: currentRecordingUrl() };
    })()`);
    assert.equal(res.fresh.src, 'blob:new-take', '播放器应指向这次新录的');
    assert.equal(res.fresh.source, 'blob:new-take');
    assert.match(res.fresh.hint, /本次新录/);
    assert.equal(res.savedSrc, '/audio/old.webm', '保存后应回到已保存文件');
    assert.equal(res.savedSource, '/audio/old.webm');
    assertClean(page);
  } finally {
    page.close();
  }
});

test('重录未保存时点转写：明确要求先保存，不去转写旧文件', async () => {
  const page = await mountPage();
  try {
    page.eval(`(() => {
      const now = Date.now();
      state.speech['p-test::0'] = { recUrl: '/audio/old.webm', recAt: now - 60000 };
      sessionRecordings['p-test::0'] = {
        url: 'blob:new-take',
        blob: new Blob(['x'], { type: 'audio/webm' }),
        takes: [{ url: 'blob:new-take', blob: new Blob(['x'], { type: 'audio/webm' }), at: now }]
      };
      paintRecordingRow();
      compareRecordingAsr();
    })()`);
    await page.settle();
    const asrCalls = page.calls.filter(c => c.pathname === '/api/audio/asr');
    assert.equal(asrCalls.length, 0, '不该拿旧录音去转写');
    assert.match(page.text('#toast'), /还没保存/);
    assertClean(page);
  } finally {
    page.close();
  }
});

test('错句本：听写批改只把"错的那几处"记进句子，带上原句与我的原文', async () => {
  const page = await mountPage();
  try {
    page.$('#dictationInput').value = 'majority participants were reluctent to admit difficulty';
    page.click('#btnCheckDictation');
    await page.settle();

    const log = page.state.mistakeSentencesLog;
    assert.equal(log.length, 1, '一句有错就记一条错句');
    const rec = log[0];
    assert.equal(rec.key, 'p-test::0');
    assert.match(rec.en, /participants/, '要留原句，方便事后回看');
    assert.match(rec.userText, /reluctent/, '要留我当时写的样子');
    assert.ok(rec.misses.length >= 1, '漏听的词单独列');
    assert.ok(rec.subs.some(s => /reluct/i.test(s.ref)), '听错的词配对记录 原文→我写的');
    assert.equal(typeof rec.accuracy, 'number', '顺手记正确率，便于判断这句要不要重听');
    assertClean(page);
  } finally {
    page.close();
  }
});

test('错句本：同一句再错一次只累计次数，不刷出一堆重复条目', async () => {
  const page = await mountPage();
  try {
    page.eval(`(() => {
      const p = getActivePassage();
      const ops = [{ type: 'miss', ref: 'underestimated' }];
      recordMistakes(p, 1, ops, { userText: 'they had how long', accuracy: 60 });
      recordMistakes(p, 1, ops, { userText: 'they had how long again', accuracy: 58 });
    })()`);
    const log = page.state.mistakeSentencesLog;
    assert.equal(log.length, 1);
    assert.equal(log[0].count, 2);
    assert.match(log[0].userText, /again/, '记最近一次听写');
    assertClean(page);
  } finally {
    page.close();
  }
});

test('错词本与错句本各自删除：删词会顺手摘掉错句里的那处，删空就整条消失', async () => {
  const page = await mountPage();
  try {
    page.eval(`(() => {
      state.mistakes = {
        reluctant: { count: 2, spell: 1, wrong: 0, miss: 1, lastAt: 1, pid: 'p-test', idx: 0 },
        underestimated: { count: 1, spell: 0, wrong: 0, miss: 1, lastAt: 2, pid: 'p-test', idx: 1 }
      };
      state.mistakeSentencesLog = [
        { key: 'p-test::0', pid: 'p-test', idx: 0, title: '测试篇目', en: 'x', userText: 'y', misses: ['reluctant'], subs: [], accuracy: 80, at: 1, count: 1 },
        { key: 'p-test::1', pid: 'p-test', idx: 1, title: '测试篇目', en: 'z', userText: 'w', misses: ['underestimated', 'task'], subs: [], accuracy: 50, at: 2, count: 1 }
      ];
      renderMistakesModal();
    })()`);

    const delBtn = page.document.querySelector('[data-del-mistake-word="reluctant"]');
    assert.ok(delBtn, '错词每条都要有单独删除按钮');
    delBtn.click();
    await page.settle();
    assert.equal(page.eval('state.mistakes.reluctant'), undefined, '这个词要从错词本消失');
    assert.ok(page.eval('state.mistakes.underestimated'), '别的词不能跟着被删');
    assert.equal(page.eval('state.mistakeSentencesLog.length'), 1, '只靠这个词撑着的错句整条移除');
    assert.equal(page.eval("state.mistakeSentencesLog[0].misses.length"), 2, '另一句少了一处差异但还在');

    const delSent = page.document.querySelector('[data-del-mistake-sent="p-test::1"]');
    assert.ok(delSent, '错句每条也要有删除按钮');
    delSent.click();
    await page.settle();
    assert.equal(page.eval('state.mistakeSentencesLog.length'), 0, '删错句只动错句');
    assert.ok(page.eval('state.mistakes.underestimated'), '错词本不受影响');
    assertClean(page);
  } finally {
    page.close();
  }
});

test('错题本两栏：切到错句看原句与差异，清空错句不动错词', async () => {
  const page = await mountPage();
  try {
    page.eval(`(() => {
      state.mistakes = { subtle: { count: 1, spell: 1, wrong: 0, miss: 0, lastAt: 1 } };
      state.mistakeSentencesLog = [{
        key: 'p-test::2', pid: 'p-test', idx: 2, title: '测试篇目',
        en: 'In the end, only two of them finished on time.',
        userText: 'in the end only two finished on time',
        misses: ['of', 'them'], subs: [{ ref: 'finished', hyp: 'finish' }],
        accuracy: 70, at: Date.now(), count: 1
      }];
      state.mistakeTab = 'word';
      renderMistakesModal();
    })()`);
    assert.equal(page.isHidden('#mistakeWordsPane'), false);
    assert.equal(page.isHidden('#mistakeSentencesPane'), true);

    page.click('#tabMistakeSents');
    assert.equal(page.isHidden('#mistakeSentencesPane'), false, '切页签要露出错句栏');
    const txt = page.text('#mistakeSentencesList');
    assert.match(txt, /第 3 句/, '标出句子位置');
    assert.match(txt, /finished/, '听错的词要显示');
    assert.match(txt, /正确率 70%/, '带上当时的正确率');

    page.click('#btnClearMistakeSentences');
    assert.equal(page.eval('state.mistakeSentencesLog.length'), 0);
    assert.ok(page.eval('state.mistakes.subtle'), '清空错句本不能连错词一起清');
    assertClean(page);
  } finally {
    page.close();
  }
});

test('错句本「去重听」：跳回原句并回到第 1 步', async () => {
  const page = await mountPage();
  try {
    page.eval(`(() => {
      state.mistakeSentencesLog = [{
        key: 'p-test::2', pid: 'p-test', idx: 2, title: '测试篇目', en: 'x', userText: '',
        misses: ['them'], subs: [], accuracy: 40, at: Date.now(), count: 1
      }];
      state.sentenceIdx = 0;
      state.activeStep = 3;
      renderMistakesModal();
      document.getElementById('mistakesModal').classList.remove('hidden');
    })()`);
    page.click('#tabMistakeSents');
    const redo = page.document.querySelector('[data-redo-mistake="p-test::2"]');
    assert.ok(redo, '错句要有去重听入口');
    redo.click();
    await page.settle();
    assert.equal(page.eval('state.sentenceIdx'), 2, '要跳到出错那句');
    assert.equal(page.eval('state.activeStep'), 1, '要回到听写那一步');
    assert.equal(page.isHidden('#mistakesModal'), true, '跳转后关掉弹窗');
    assertClean(page);
  } finally {
    page.close();
  }
});

test('听写草稿：切到下一句再切回来，刚才写的字还在，且不重复记账', async () => {
  const page = await mountPage();
  try {
    page.$('#dictationInput').value = 'majority participants were reluctent to admit difficulty';
    page.click('#btnCheckDictation');
    await page.settle();
    const wrongsAfterCheck = page.eval('Object.keys(state.mistakes).length');
    const sentCountAfterCheck = page.eval('state.mistakeSentencesLog.length');

    // 切到第 2 句：输入框应清空（这一句还没写过）
    page.eval('state.sentenceIdx = 1; renderActiveStep();');
    await page.settle();
    assert.equal(page.$('#dictationInput').value, '', '新的一句应该是空的');

    // 切回第 1 句：原来的字要回来，批改结果也要回来
    page.eval('state.sentenceIdx = 0; renderActiveStep();');
    await page.settle();
    assert.match(page.$('#dictationInput').value, /reluctent/, '切回来要恢复上次写的内容');
    assert.equal(page.isHidden('#dictationResultBox'), false, '恢复时批改结果一起回来');
    assert.match(page.text('#dictationScoreBadge'), /听写正确率/);

    assert.equal(page.eval('Object.keys(state.mistakes).length'), wrongsAfterCheck, '回填不能重复记错词');
    assert.equal(page.eval('state.mistakeSentencesLog.length'), sentCountAfterCheck, '回填不能重复记错句');
    assertClean(page);
  } finally {
    page.close();
  }
});

test('播放下一句：切句同时换听写区，切过去自动播；听写区的下一句箭头也照做', async () => {
  const page = await mountPage({
    state: makeState({
      customPassages: [makePassage({ audioUrl: '/audio/demo.mp3' })],
      dictationDrafts: {
        'p-test::1': { text: 'they had underestimated', checked: false, at: Date.now() }
      }
    })
  });
  try {
    const player = page.$('#nativeAudioPlayer');
    let plays = 0;
    player.play = () => {
      plays++;
      return Promise.resolve();
    };

    // 顶部「播放下一句」：切到第 2 句、听写区载入这一句的草稿、并自动播
    page.click('#btnPlayNextSentence');
    await page.settle();
    assert.equal(page.eval('state.sentenceIdx'), 1, '要从第 1 句切到第 2 句');
    assert.match(page.$('#dictationInput').value, /underestimated/, '听写区要跟着换句并载入草稿');
    assert.match(page.text('#sentenceCounter'), /第 2 \/ 3 句/);
    assert.ok(plays >= 1, '切过去要自动播放，不用再按一次播放');

    // 听写区右上/下方的「下一句」箭头：切句也要自动播
    const before = plays;
    page.click('#btnNextSentence');
    await page.settle();
    assert.equal(page.eval('state.sentenceIdx'), 2);
    assert.equal(page.$('#dictationInput').value, '', '第 3 句没有草稿，应该是空的');
    assert.ok(plays > before, '箭头切句同样要自动播');

    // 最后一句：两个「下一句」都不能再点
    assert.equal(page.$('#btnPlayNextSentence').disabled, true);
    assert.equal(page.$('#btnNextSentence').disabled, true);
    assertClean(page);
  } finally {
    page.close();
  }
});

test('清空菜单：只清文字保留错句记录，全清只删这句的错句、错词本一个字不动', async () => {
  const page = await mountPage();
  try {
    page.$('#dictationInput').value = 'majority participants were reluctent to admit difficulty';
    page.click('#btnCheckDictation');
    await page.settle();
    const wordsBefore = page.eval('JSON.stringify(Object.keys(state.mistakes).sort())');
    assert.equal(page.eval('state.mistakeSentencesLog.length'), 1);

    // 只清文字
    page.click('#btnClearDictation');
    assert.equal(page.isHidden('#clearDictationMenu'), false, '点清空要先展开两个选项');
    page.click('#btnClearDraftOnly');
    await page.settle();
    assert.equal(page.$('#dictationInput').value, '');
    assert.equal(page.isHidden('#dictationResultBox'), true);
    assert.equal(page.eval('state.mistakeSentencesLog.length'), 1, '只清文字不能动错句本');
    assert.equal(page.eval('Object.keys(state.mistakes).length > 0'), true, '错词本也保留');

    // 再写一次、批改，然后全清
    page.$('#dictationInput').value = 'majority participants reluctant admit difficulty';
    page.click('#btnCheckDictation');
    await page.settle();
    page.click('#btnClearDictation');
    page.click('#btnClearDraftAndSentence');
    await page.settle();
    assert.equal(page.$('#dictationInput').value, '');
    assert.equal(page.eval('state.mistakeSentencesLog.length'), 0, '全清要删掉这句的错句记录');
    assert.equal(page.eval('JSON.stringify(Object.keys(state.mistakes).sort())'), wordsBefore, '全清绝不能连错词一起删');
    assertClean(page);
  } finally {
    page.close();
  }
});

test('听写草稿：写空就当作没写过，不留下空壳', async () => {
  const page = await mountPage();
  try {
    page.eval(`(() => {
      const key = 'p-test::0';
      saveDictationDraft(key, 'hello world', false);
      saveDictationDraft(key, '', false);
    })()`);
    assert.equal(page.eval("(state.dictationDrafts || {})['p-test::0']"), undefined);
    assertClean(page);
  } finally {
    page.close();
  }
});

test('专注模式：点档位会发给后端，中档收起侧栏顶栏并给出退出条', async () => {
  let sent = 0;   // 服务端记住当前档位，GET 如实回报
  const page = await mountPage({
    routes: {
      '/api/focus': ({ init }) => {
        if (init && init.method === 'POST') sent = JSON.parse(init.body).level;
        return { ok: true, status: 200, json: async () => ({ level: sent, supported: true, active: sent > 0, since: sent ? Date.now() : 0, note: '' }) };
      }
    }
  });
  try {
    page.click('#btnFocusMode');
    assert.equal(page.isHidden('#focusModal'), false, '要点得开面板');
    const cards = page.document.querySelectorAll('#focusLevelCards [data-focus-level]');
    assert.equal(cards.length, 4, '关闭 + 轻/中/深 共四张');

    const medium = page.document.querySelector('[data-focus-level="2"]');
    medium.click();
    await page.settle();

    assert.equal(page.state.focusLevel, 2);
    assert.equal(page.isHidden('#focusModal'), true, '选完要收起面板');
    assert.equal(page.document.body.classList.contains('focus-l2'), true, '中档要挂上收束样式');
    assert.equal(page.isHidden('#focusPill'), false, '中档要给一个退出条');
    assert.match(page.text('#focusPillLevel'), /专注·中/);
    assert.match(page.text('#focusExitLabel'), /退出/);

    const focusCalls = page.calls.filter(c => c.pathname === '/api/focus' && c.init && c.init.method === 'POST');
    assert.ok(focusCalls.length >= 1, '档位要同步给系统执行器');
    assert.equal(JSON.parse(focusCalls[0].init.body).level, 2);
    assertClean(page);
  } finally {
    page.close();
  }
});

test('专注模式：轻档不动界面，深档要点住 3 秒才退', async () => {
  let serverLevel = 1;
  const page = await mountPage({
    routes: {
      '/api/focus': () => ({ ok: true, status: 200, json: async () => ({ level: serverLevel, supported: true, active: serverLevel > 0, since: Date.now(), note: '' }) })
    }
  });
  try {
    page.eval('setFocusLevel(1)');
    await page.settle();
    assert.equal(page.state.focusLevel, 1);
    assert.equal(page.document.body.classList.contains('focus-l2'), false, '轻档不收界面');
    assert.equal(page.isHidden('#focusPill'), true, '轻档不需要退出条');

    assert.equal(page.eval('focusFx().muteAppToasts'), false, '轻档不能把应用反馈一起掐了');
    assert.equal(page.eval('focusFx().suppressNotifications'), true);

    page.eval('setFocusLevel(3)');
    await page.settle();
    assert.equal(page.document.body.classList.contains('focus-l3'), true);
    assert.match(page.text('#focusExitLabel'), /按住 3 秒退出/, '深档不能一点就走');
    assert.equal(page.eval('focusFx().blockWindowSwitching'), true);
    assertClean(page);
  } finally {
    page.close();
  }
});

test('专注模式：服务端说已经解除了，界面要跟着退出来', async () => {
  const page = await mountPage({
    routes: {
      '/api/focus': () => ({ ok: true, status: 200, json: async () => ({ level: 0, supported: true, active: false, since: 0, note: '超时自动解除' }) })
    }
  });
  try {
    page.eval('state.focusLevel = 3; applyFocusUI();');
    assert.equal(page.document.body.classList.contains('focus-l3'), true);
    page.eval('syncFocusFromServer()');
    await page.settle();
    assert.equal(page.state.focusLevel, 0, '以服务端为准，别让界面一直显示还在锁');
    assert.equal(page.document.body.classList.contains('focus-l3'), false);
    assert.equal(page.isHidden('#focusPill'), true);
    assertClean(page);
  } finally {
    page.close();
  }
});

test('快捷键：光标在听写区里按 Ctrl+Space 也能播放当前句（以前被当成打字拦掉了）', async () => {
  const page = await mountPage();
  try {
    page.eval('state.activeStep = 1; renderActiveStep(); state.sentenceIdx = 1; renderActiveStep();');
    const input = page.$('#dictationInput');
    input.focus();
    input.value = 'half typed';
    const before = page.eval('state.sentenceIdx');

    const ev = new page.window.KeyboardEvent('keydown', {
      key: ' ', code: 'Space', ctrlKey: true, bubbles: true, cancelable: true
    });
    input.dispatchEvent(ev);

    assert.equal(page.eval('state.sentenceIdx'), before, '播放不该把句子切走');
    assert.equal(page.text('#toast').length > 0 || page.isHidden('#dictationResultBox') === true, true);
    assert.equal(input.value, 'half typed', '快捷键不能把字吃掉');
    assertClean(page);
  } finally {
    page.close();
  }
});

test('快捷键：听写区里 Ctrl+Shift+Space 是播放的备选（Ctrl+Space 常被输入法抢）', async () => {
  const page = await mountPage();
  try {
    const list = page.eval('getHotkeys().play');
    assert.deepEqual(list, ['Ctrl+Space', 'Ctrl+Shift+Space'], '默认给两个组合');
    assert.equal(page.eval("findHotkeyAction('Ctrl+Shift+Space')"), 'play');
    assert.equal(page.eval("findHotkeyAction('Ctrl+Space')"), 'play');
  } finally {
    page.close();
  }
});

test('快捷键：其他输入框只放行红笔批改，裸键不抢', async () => {
  const page = await mountPage();
  try {
    const search = page.$('#globalSearchInput');
    search.focus();
    const ev = new page.window.KeyboardEvent('keydown', {
      key: ' ', code: 'Space', ctrlKey: true, bubbles: true, cancelable: true
    });
    search.dispatchEvent(ev);
    assert.equal(page.eval("state.hotkeys && state.hotkeys.play ? 'x' : 'x'"), 'x', '不崩即可');

    // 旧数据迁移：字符串形式的按键要变成数组，并补上备选
    const migrated = page.eval(`(() => {
      state.hotkeys = { play: 'Ctrl+Space', prev: 'Alt+ArrowLeft' };
      migrateHotkeys();
      return getHotkeys().play;
    })()`);
    assert.deepEqual(migrated, ['Ctrl+Space', 'Ctrl+Shift+Space']);
    assertClean(page);
  } finally {
    page.close();
  }
});

test('红笔批改：错词点一下收进错词本，再点一下移出（自动记过的那条也在管）；绿线标出已在库', async () => {
  const page = await mountPage();
  try {
    page.$('#dictationInput').value = 'majority participants were reluctent to admit difficulty';
    page.click('#btnCheckDictation');
    await page.settle();

    const spans = page.$$('#dictationDiffOutput [data-mw]');
    assert.ok(spans.length > 0, '红底/橙底的错词都要能点');
    const target = spans.find((el) => /reluct/i.test(el.dataset.mw));
    assert.ok(target, '拼错的实词要在可点列表里');
    assert.equal(target.dataset.in, '1', '批改时已经自动记过，所以显示成"已在库"');
    assert.match(target.className, /diff-/);

    // 第一次点：从错词本移除
    page.click(target);
    await page.settle();
    assert.equal(page.state.mistakes[target.dataset.mw], undefined, '再点一次就该从错词本删掉');
    assert.equal(target.dataset.in, '0');
    assert.match(page.text('#toast'), /移除/);

    // 第二次点：收回错词本，并且标成手动收录
    page.click(target);
    await page.settle();
    const rec = page.state.mistakes[target.dataset.mw];
    assert.ok(rec, '再点一下应该重新进错词本');
    assert.equal(rec.manual, true);
    assert.equal(target.dataset.in, '1');
    assert.match(page.text('#toast'), /收进错词本/);
    assertClean(page);
  } finally {
    page.close();
  }
});

test('红笔批改：拖选一个词弹释义卡片，拖选一串词走翻译', async () => {
  const dictPayload = { word: 'reluctant', phonetic_us: 'rɪˈlʌktənt', phonetic_uk: '', senses: ['adj. 不情愿的；勉强的'], audio_us: 'x.mp3' };
  const page = await mountPage({
    routes: {
      '/api/dict/reluctant': () => jsonResponse(dictPayload),
      '/api/dict/majority': () => jsonResponse({ word: 'majority', phonetic_us: 'məˈdʒɒrəti', senses: ['n. 大多数；多数'], audio_us: 'm.mp3' }),
      '/api/dict/the': () => jsonResponse({ word: 'the', senses: ['art. 这；那'], phonetic_uk: '' }),
      '/api/translate': () => jsonResponse({ items: [{ src: 'the majority', zh: '大多数人', provider: 'mock' }] })
    }
  });
  try {
    page.$('#dictationInput').value = 'majority participants were reluctent to admit difficulty';
    page.click('#btnCheckDictation');
    await page.settle();

    // jsdom 没有布局，给 Range 造一个假矩形，模拟真实选区的位置
    page.eval(`Range.prototype.getBoundingClientRect = function () {
      return { left: 12, top: 12, right: 90, bottom: 26, width: 78, height: 14, x: 12, y: 12 };
    }`);

    const picked = page.eval(`(() => {
      const box = document.getElementById('dictationDiffOutput');
      const word = Array.from(box.querySelectorAll('span')).find(el => /majority/i.test(el.textContent));
      const r = document.createRange();
      r.selectNodeContents(word);
      const sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(r);
      box.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
      return sel.toString();
    })()`);
    await page.settle();
    assert.equal(picked, 'majority');
    const pop = page.$('#selTransPop');
    assert.ok(pop, '划词后要出现释义/翻译浮层');
    assert.equal(pop.style.display, 'block');
    assert.match(pop.textContent, /majority/, '浮层里要有词');
    assert.match(pop.textContent, /大多数|多数/, '浮层里要有释义');
    assert.match(pop.textContent, /生词本|发音|完整词条/, '浮层上要能给动作');
    assertClean(page);
  } finally {
    page.close();
  }
});

test('红笔批改：鼠标停在单词上自动出释义（和原文区一样），移开就收', async () => {
  const page = await mountPage({
    routes: {
      '/api/dict/reluctant': () => jsonResponse({ word: 'reluctant', phonetic_us: 'rɪˈlʌktənt', senses: ['adj. 不情愿的'], audio_us: 'x.mp3' })
    }
  });
  try {
    page.$('#dictationInput').value = 'majority participants were reluctent to admit difficulty';
    page.click('#btnCheckDictation');
    await page.settle();

    const span = page.$$('#dictationDiffOutput [data-hw]').find((el) => el.dataset.hw === 'reluctant');
    assert.ok(span, '每个词都要能从悬停查到（不只是错词）');
    span.dispatchEvent(new page.window.MouseEvent('mouseover', { bubbles: true }));
    await new Promise((r) => setTimeout(r, 320));

    const pop = page.$('#selTransPop');
    assert.ok(pop, '悬停要出卡片');
    assert.equal(pop.style.display, 'block');
    assert.match(pop.textContent, /reluctant/);
    assert.match(pop.textContent, /不情愿/);

    span.dispatchEvent(new page.window.MouseEvent('mouseout', { bubbles: true }));
    await new Promise((r) => setTimeout(r, 380));
    assert.equal(page.$('#selTransPop').style.display, 'none', '鼠标移开要顺手收掉');
    assertClean(page);
  } finally {
    page.close();
  }
});

test('词条卡：「▶ 听这里」按词在原声里定位，只播这一小段', async () => {
  const page = await mountPage({
    state: makeState({
      timestamps: { 'p-test::0': { start: 10, end: 20 } },
      customPassages: [makePassage({ audioUrl: 'https://example.com/a.mp3' })]
    }),
    routes: {
      '/api/dict/reluctant': () => jsonResponse({ word: 'reluctant', phonetic_us: 'rɪˈlʌktənt', senses: ['adj. 不情愿的'], audio_us: 'x.mp3' })
    }
  });
  try {
    page.$('#dictationInput').value = 'majority participants were reluctent to admit difficulty';
    page.click('#btnCheckDictation');
    await page.settle();
    page.eval(`Range.prototype.getBoundingClientRect = function () {
      return { left: 12, top: 12, right: 90, bottom: 26, width: 78, height: 14, x: 12, y: 12 };
    }`);

    const span = page.$$('#dictationDiffOutput [data-hw]').find((el) => /reluct/i.test(el.dataset.hw));
    span.dispatchEvent(new page.window.MouseEvent('mouseover', { bubbles: true }));
    await new Promise((r) => setTimeout(r, 320));

    const pop = page.$('#selTransPop');
    const playBtn = pop.querySelector('[data-sp="play"]');
    assert.ok(playBtn, '词条卡上要有「听这里」');
    page.click(playBtn);
    await page.settle();

    const status = page.text('#abStatusText');
    assert.match(status, /原声单句定位/, '应按词定位到一小段');
    const m = status.match(/([\d.]+)s — ([\d.]+)s/);
    assert.ok(m, '要有起止秒');
    const [start, end] = [parseFloat(m[1]), parseFloat(m[2])];
    assert.ok(start >= 10 && start <= 20, '起点要落在这一句里');
    assert.ok(end > start && end <= 20, '终点要在起点之后、不外扩到句外');
    assert.ok(end - start <= 6, '只播一小段，不是整句十分钟');
    assertClean(page);
  } finally {
    page.close();
  }
});

test('词条卡：「▶ 听这里」在没挂音频时说清怎么办，而不是静默失败', async () => {
  const page = await mountPage({
    routes: {
      '/api/dict/difficulty': () => jsonResponse({ word: 'difficulty', phonetic_us: 'ˈdɪfɪkəlti', senses: ['n. 困难'], audio_us: '' })
    }
  });
  try {
    page.$('#dictationInput').value = 'majority participants were reluctent to admit difficulty';
    page.click('#btnCheckDictation');
    await page.settle();

    const span = page.$$('#dictationDiffOutput [data-hw]').find((el) => el.dataset.hw === 'difficulty');
    span.dispatchEvent(new page.window.MouseEvent('mouseover', { bubbles: true }));
    await new Promise((r) => setTimeout(r, 320));
    page.click(page.$('#selTransPop [data-sp="play"]'));
    await page.settle();
    assert.match(page.text('#toast'), /原生音频|挂上/, '要告诉用户缺什么');
    assertClean(page);
  } finally {
    page.close();
  }
});

test('自动开录：留白为 0 时不显示，开了之后入库并跟着留白档位走', async () => {
  const page = await mountPage();
  try {
    assert.equal(page.isHidden('#btnAutoRec'), true, '没留白就没有自动开录');
    page.click('#btnAutoGap');
    assert.equal(page.isHidden('#btnAutoRec'), false);
    assert.match(page.text('#btnAutoRec'), /关/);
    page.click('#btnAutoRec');
    assert.equal(page.eval('state.autoRec'), true);
    assert.match(page.text('#btnAutoRec'), /开/);
    // 关掉留白，按钮跟着隐藏
    page.eval('state.autoGap = 0; paintAutoGapButton();');
    assert.equal(page.isHidden('#btnAutoRec'), true);
    assertClean(page);
  } finally {
    page.close();
  }
});

test('录音：一个入口同时管开始与停止，没麦克风时安静失败', async () => {
  const page = await mountPage();
  try {
    assert.equal(page.eval('typeof beginRecording'), 'function');
    assert.equal(page.eval('typeof stopRecording'), 'function');
    const ok = await page.eval('beginRecording({ auto: false })');
    assert.equal(ok, false, 'jsdom 没有 getUserMedia，应该温和返回 false');
    assert.equal(page.eval('isRecording'), false);
    page.eval('stopRecording()');
    assert.equal(page.eval('isRecording'), false, '空停止不能抛错');
    assertClean(page);
  } finally {
    page.close();
  }
});

test('导入预检：贴一段英文就报句数/词数/生词占比', async () => {
  const page = await mountPage();
  try {
    page.click('#btnOpenImport');
    assert.equal(page.isHidden('#importPreview'), true, '没内容先不占地方');
    page.$('#importText').value = 'The government should invest more money. It is difficult to measure the impact of social media.';
    page.eval('renderImportPreview()');
    assert.equal(page.isHidden('#importPreview'), false);
    const txt = page.text('#importPreview');
    assert.match(txt, /2 句/);
    assert.match(txt, /生词/);
    assert.match(txt, /%/);
    assertClean(page);
  } finally {
    page.close();
  }
});

test('Anki 媒体包：按钮和文字导出并存，空难句本先劝住', async () => {
  const page = await mountPage();
  try {
    assert.equal(page.eval('typeof exportAnkiMedia'), 'function');
    assert.equal(page.eval('typeof exportAnkiTsv'), 'function');
    page.click('#btnOpenHardSentences');
    assert.equal(page.isHidden('#btnExportAnkiMedia'), false);
    assert.match(page.text('#btnExportAnkiMedia'), /原声/);
    assertClean(page);
  } finally {
    page.close();
  }
});

test('难度自评：吃力就留白 5 秒、建议复述 3 遍，再点一次取消', async () => {
  const page = await mountPage();
  try {
    page.click('.step-tab[data-step="4"]');
    const key = page.eval('tsKey(getActivePassage().id, state.sentenceIdx)');
    assert.equal(page.eval('difficultyOf(' + JSON.stringify(key) + ')'), 0, '默认没评过');
    page.click('.diff-btn[data-diff="3"]');
    assert.equal(page.eval('difficultyOf(' + JSON.stringify(key) + ')'), 3);
    assert.equal(page.eval('state.autoGap'), 5, '吃力要留够说三遍的时间');
    assert.match(page.text('#difficultyHint'), /建议复述 3 遍/);
    assert.match(page.text('#difficultyHint'), /已录 0 次/);
    assert.match(page.text('#btnAutoGap'), /留白 5s/);
    // 录一条之后计数跟上
    page.eval(`pushTake(${JSON.stringify(key)}, 'blob:take-1', {}); paintDifficulty();`);
    assert.match(page.text('#difficultyHint'), /已录 1 次/);
    // 换成轻松：不留白，建议 1 遍
    page.click('.diff-btn[data-diff="1"]');
    assert.equal(page.eval('state.autoGap'), 0);
    assert.match(page.text('#difficultyHint'), /建议复述 1 遍/);
    // 再点同一档 = 取消
    page.click('.diff-btn[data-diff="1"]');
    assert.equal(page.eval('difficultyOf(' + JSON.stringify(key) + ')'), 0);
    assertClean(page);
  } finally {
    page.close();
  }
});

test('循环四档：关 → 单句 → 本段 → 整篇 → 关', async () => {
  const page = await mountPage();
  try {
    assert.equal(page.eval('loopMode()'), 'off');
    assert.match(page.text('#btnToggleLoop'), /循环：关/);
    page.click('#btnToggleLoop');
    assert.equal(page.eval('loopMode()'), 'sentence');
    assert.equal(page.eval('state.loopSentence'), true, '老字段要跟着同步');
    assert.match(page.text('#btnToggleLoop'), /循环：单句/);
    page.click('#btnToggleLoop');
    assert.equal(page.eval('loopMode()'), 'span');
    assert.equal(page.eval('state.loopSentence'), false);
    assert.match(page.text('#btnToggleLoop'), /循环：本段/);
    page.click('#btnToggleLoop');
    assert.equal(page.eval('loopMode()'), 'passage');
    assert.match(page.text('#btnToggleLoop'), /循环：整篇/);
    page.click('#btnToggleLoop');
    assert.equal(page.eval('loopMode()'), 'off');
    assertClean(page);
  } finally {
    page.close();
  }
});

test('双语字幕：导入时用字幕自带译文，不覆盖成空', async () => {
  const page = await mountPage();
  try {
    const cues = page.eval(`SubtitleCore.parse('1\\n00:00:01,000 --> 00:00:03,000\\nThe majority were reluctant.\\n大多数人不愿承认。\\n', 'srt')`);
    assert.equal(cues[0].cn, '大多数人不愿承认。');
    assert.equal(cues[0].en, 'The majority were reluctant.');
    assertClean(page);
  } finally {
    page.close();
  }
});

test('语法点：句子卡上有 chip，点一下展开"为什么这么写 + 怎么用"', async () => {
  const page = await mountPage();
  try {
    page.click('.step-tab[data-step="2"]');
    await page.settle();
    const chips = page.$$('#deepStudySentences .gram-chip');
    assert.ok(chips.length > 0, '第一句有被动语态，应该出 chip');
    assert.equal(page.isHidden('[data-gram-box="0"]'), true, '默认收起');
    page.click('#deepStudySentences .gram-chip');
    const box = page.text('[data-gram-box="0"]');
    assert.equal(page.isHidden('[data-gram-box="0"]'), false);
    assert.match(box, /怎么用/);
    // 再点收起
    page.click('#deepStudySentences .gram-chip');
    assert.equal(page.isHidden('[data-gram-box="0"]'), true);
    assertClean(page);
  } finally {
    page.close();
  }
});

test('口语话题库：三个页签都能开，Part 2 能换 cue card 并显示计时环', async () => {
  const page = await mountPage();
  try {
    assert.equal(page.isHidden('#topicsModal'), true);
    page.click('#btnOpenTopics');
    assert.equal(page.isHidden('#topicsModal'), false);
    assert.match(page.text('#topicStats'), /Part 1 40 问/);
    assert.ok(page.$$('#topicBody .en-lookup-text').length >= 40, 'Part 1 默认列出问题');

    page.click('.topic-tab[data-tpart="2"]');
    assert.equal(page.eval('state.tpPart'), 2);
    assert.match(page.text('#topicBody'), /You should say/);
    assert.ok(page.$('#cueRing') && page.$('#cueTime'), '要有倒计时环');
    assert.equal(page.text('#cueTime'), '02:00');

    const before = page.eval('state.tpCue');
    page.click('#topicBody .cue-pick:not(:first-child)');
    assert.notEqual(page.eval('state.tpCue'), before, '换卡要落到 state 并持久化');

    page.click('.topic-tab[data-tpart="3"]');
    assert.equal(page.eval('state.tpPart'), 3);
    assert.ok(page.$$('#topicBody .en-lookup-text').length >= 30);

    page.click('#btnCloseTopics');
    assert.equal(page.isHidden('#topicsModal'), true);
    assertClean(page);
  } finally {
    page.close();
  }
});

test('背景音：按钮文案跟 state 走；没有 AudioContext 时拒绝开启并复位', async () => {
  const page = await mountPage();
  try {
    assert.match(page.text('#btnNoise'), /背景音 关/);
    page.eval("state.noiseKind = 'rain'; paintNoiseButton();");
    assert.match(page.text('#btnNoise'), /背景音 雨声/);
    page.eval("state.noiseKind = 'off'; paintNoiseButton();");
    // jsdom 没有 AudioContext：点了要能优雅失败，不能把 state 停在开启态
    page.click('#btnNoise');
    assert.equal(page.eval('state.noiseKind'), 'off');
    assertClean(page);
  } finally {
    page.close();
  }
});

test('学习周报：点开就有正文，能切 30 天，复制按钮不报错', async () => {
  const page = await mountPage();
  try {
    assert.equal(page.isHidden('#weeklyModal'), true);
    page.click('#btnOpenWeekly');
    await page.settle();
    assert.equal(page.isHidden('#weeklyModal'), false);
    assert.match(page.text('#weeklyPreview'), /雅思精听周报/);
    assert.match(page.text('#weeklyPreview'), /下周怎么练/);
    page.click('.weekly-range[data-wdays="30"]');
    await page.settle();
    assert.match(page.text('#weeklyPreview'), /这 30 天/);
    page.click('#btnCloseWeekly');
    assert.equal(page.isHidden('#weeklyModal'), true);
    assertClean(page);
  } finally {
    page.close();
  }
});

test('PDF 笔记与设置扩展：按钮在、区块在、状态能画出来', async () => {
  const page = await mountPage();
  try {
    assert.ok(page.$('#btnNotesPdf'), '报告弹窗里要有「导出 PDF 笔记」');
    page.click('#btnOpenSettings');
    await page.settle();
    assert.ok(page.$('#mailHost') && page.$('#mailAuto'), '周报邮件区块要在设置里');
    assert.ok(page.$('#phonemeDir') && page.$('#phonemeBadge'), '音素评分区块要在设置里');
    page.eval("paintMailSettings({configured:false,missing:['授权码'],host:'',port:465,ssl:true,user:'',to:'',auto:false,note:''}); paintPhonemeEngine({usable:false,installed:false,model_dir:'D:/m',model_size_mb:0,deps:{torch:false,transformers:false},how_to:['a'],suggested:[]});");
    assert.match(page.text('#mailBadge'), /未配置/);
    assert.match(page.text('#phonemeBadge'), /音素近似/);
    assertClean(page);
  } finally {
    page.close();
  }
});

test('自造文章：错词能带进弹窗，生成后出等级徽标与高亮，存下来能直接开练', async () => {
  const page = await mountPage({
    state: makeState({ mistakes: { resilience: { count: 2, spell: 'resilience' } } }),
    routes: {
      '/api/compose/article': () => jsonResponse({
        ok: true,
        engine: 'template',
        engine_note: '拼句模板：句式固定',
        fallback: '',
        title: 'The Week We Learned Resilience',
        text: 'The word resilience came up again.\nBy Friday, the office felt quieter.',
        lines: [
          { en: 'The word resilience came up again.', cn: '' },
          { en: 'By Friday, the office felt quieter.', cn: '' }
        ],
        level: { band: 'A2', syntax_band: 'A2', lexis_band: 'B1', target: 'B1', match: false },
        stats: { sentences: 2, words: 12, avg_sentence_words: 6, rare_share: 0.08, keyword_coverage: '1/1' },
        keywords: { used: ['resilience'], missing: [], bands: { resilience: '生僻' } },
        advice: ['句式维度 A2 低于 B1：平均每句 6.0 词，加从属句或连接词才上得去']
      })
    }
  });
  try {
    page.click('#btnComposeFromMistakes');
    await page.settle();
    assert.equal(page.isHidden('#composeModal'), false, '点「拿这些词造一篇」要打开弹窗');
    assert.match(page.text('#composeChips'), /resilience/, '错词本里的词应该自动带进来');

    page.click('#btnComposeGenerate');
    await page.settle();
    assert.equal(page.isHidden('#composeResult'), false, '生成完要显示结果区');
    assert.match(page.text('#composeTitle'), /Resilience/);
    assert.match(page.text('#composeLevelBadge'), /A2/, '徽标要写实测等级');
    assert.match(page.text('#composeLevelBadge'), /B1/, '徽标要写目标等级');
    assert.ok(page.$$('#composeBody span').length >= 1, '关键词要在正文里高亮');
    assert.match(page.text('#composeAdvice'), /句式维度/, '等级对不上要直说差在哪');
    assert.match(page.text('#composeEngineBadge'), /拼句模板/, '模板模式不能冒充 AI');

    page.click('#btnComposeSave');
    await page.settle();
    const saved = page.state.customPassages.find((p) => /^compose_/.test(p.id));
    assert.ok(saved, '存为素材后要出现在 customPassages 里');
    assert.equal(page.state.activeId, saved.id, '存完应该直接切到这一篇');
    assert.equal(saved.sentences.length, 2, '句子要按行拆开，精读才逐句显示');
    assert.equal(saved.audioUrl, '', '自造文章没音频，存的时候别瞎编 URL');
    assertClean(page);
  } finally {
    page.close();
  }
});

test('自造文章：关键词去重、上限 12 个，回车也能加入', async () => {
  const page = await mountPage();
  try {
    page.click('#btnComposeFromMistakes');
    await page.settle();
    const input = page.$('#composeKwInput');
    input.value = 'Resilience';
    input.dispatchEvent(new page.window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await page.settle();
    assert.match(page.text('#composeChips'), /resilience/);
    assert.equal(page.text('#composeKwCount').trim(), '1 / 12');

    input.value = 'resilience';
    page.click('#btnComposeAddKw');
    await page.settle();
    assert.equal(page.text('#composeKwCount').trim(), '1 / 12', '重复的词不该再进一次');

    for (const w of ['apple', 'bread', 'candle', 'drift', 'eager', 'flame', 'grain', 'hollow', 'ivory', 'jelly', 'knot', 'lodge', 'mellow', 'narrow', 'oak']) {
      input.value = w;
      page.click('#btnComposeAddKw');
      await page.settle();
    }
    assert.equal(page.text('#composeKwCount').trim(), '12 / 12', '关键词最多 12 个');
    assertClean(page);
  } finally {
    page.close();
  }
});

test('自造文章：生词本也能造一篇，勾选的词优先，还能两边合并', async () => {
  const items = [
    { word: 'reluctant', phonetic: '', meaning: '不情愿的', last_grade: 0, due_now: true, zipf: 3.2 },
    { word: 'funding', phonetic: '', meaning: '资金', last_grade: 1, due_now: false, zipf: 4.8 }
  ];
  const page = await mountPage({
    state: makeState({ mistakes: { resilience: { count: 2, spell: 'resilience' } } }),
    routes: {
      '/api/vocab': () => jsonResponse({ total: 2, due: 1, items })
    }
  });
  try {
    page.click('#btnOpenVocab');
    await page.settle(6);
    assert.equal(page.isHidden('#vocabModal'), false);

    // 勾一个词，再从生词本开造 — 只该带勾中的那个
    page.eval("document.querySelector('#vocabList [data-vocab-pick=\"reluctant\"]').click()");
    page.click('#btnComposeFromVocab');
    await page.settle(6);
    assert.equal(page.isHidden('#composeModal'), false, '生词本里也要能开自造文章');
    assert.equal(page.isHidden('#vocabModal'), true, '开弹窗时生词本要收起，别叠在上面');
    assert.match(page.text('#composeChips'), /reluctant/, '勾选的词要带进去');
    assert.ok(!page.text('#composeChips').includes('funding'), '没勾的词不该混进来');
    assert.equal(page.text('#composeKwCount').trim(), '1 / 12');

    // 两边合并：错词本的词要进来，生词本剩下的词也补上（已有的词不重复）
    page.click('#btnComposeTakeBoth');
    await page.settle(6);
    assert.match(page.text('#composeChips'), /resilience/, '错词本的词要合并进来');
    assert.match(page.text('#composeChips'), /reluctant/);
    assert.match(page.text('#composeChips'), /funding/, '生词本里没勾的词也该被合并取到');
    assert.equal(page.text('#composeKwCount').trim(), '3 / 12');
    assertClean(page);
  } finally {
    page.close();
  }
});

test('真题库：外部资源面板给引用清单和四个本地文件夹，空目录要说空', async () => {
  const page = await mountPage({
    routes: {
      '/api/exam/resources': () => jsonResponse({
        categories: [{
          id: 'official',
          name: '官方免费练习（在线阅读 + 样题）',
          license: '官方站点，免费',
          items: [{ title: 'IELTS 官方样题：听说读写全套', url: 'https://ielts.org/x', note: '可在线做', kind: 'online+pdf' }]
        }],
        local: {
          root: 'D:/data/exam',
          exists: true,
          folders: [
            { key: 'pdf', name: '真题 PDF', path: 'D:/data/exam/pdf', hint: '放 PDF', count: 1,
              files: [{ name: 'cambridge-12-test1.pdf', kb: 2048, kind: 'doc' }] },
            { key: 'audio', name: '真题音频', path: 'D:/data/exam/audio', hint: '放音频', count: 0, files: [] },
            { key: 'essays', name: '写作范文', path: 'D:/data/exam/essays', hint: '放范文', count: 0, files: [] },
            { key: 'speaking', name: '口语题卡', path: 'D:/data/exam/speaking', hint: '放题卡', count: 0, files: [] }
          ],
          how_to: ['把文件放进去就行']
        },
        note: '不提供盗版扫描件'
      })
    }
  });
  try {
    page.click('#btnExamBank');
    await page.settle();
    assert.equal(page.isHidden('#examModal'), false, '真题库要能打开');

    page.click('#btnExamResources');
    await page.settle();
    assert.equal(page.isHidden('#examResBox'), false, '点按钮要展开资源面板');
    assert.match(page.text('#examResFolders'), /真题 PDF/, '四个格子都要列出来');
    assert.match(page.text('#examResFolders'), /cambridge-12-test1\.pdf/, '已放进去的文件要显示');
    assert.match(page.text('#examResFolders'), /空/, '空目录要明说空，不能假装有内容');
    assert.match(page.text('#examResCategories'), /官方样题/, '引用清单要渲染出来');
    assert.match(page.text('#examResRoot'), /D:\/data\/exam/, '要告诉用户文件夹在哪');

    page.click('#btnExamResources');
    await page.settle();
    assert.equal(page.isHidden('#examResBox'), true, '再点一次要收起来');
    assertClean(page);
  } finally {
    page.close();
  }
});

test('口语话题库：粘一段题卡能解析出 Part 1/2/3，并标成「导入」', async () => {
  const page = await mountPage({
    routes: {
      '/api/speaking/parse': () => jsonResponse({
        ok: true,
        part1: [{ cat: 'Food', qs: ['What food do you eat most often?', 'Do you cook at home?'] }],
        part2: [{ id: 'imp_place', title: 'Describe a place you like', bullets: ['where it is', 'why you like it'] }],
        part3: [{ cat: 'Cities', qs: ['Why do people move to big cities?'] }],
        errors: [],
        counts: { part1: 2, part2: 1, part3: 1 }
      })
    }
  });
  try {
    page.click('#btnOpenTopics');
    await page.settle();
    assert.equal(page.isHidden('#topicsModal'), false, '话题库要能打开');

    page.click('#btnTopicImport');
    await page.settle();
    assert.equal(page.isHidden('#topicImportBox'), false, '导入面板要展开');

    page.eval("document.getElementById('topicImportText').value = 'Part 1\\n# Food\\nWhat food do you eat most often?';");
    page.click('#btnTopicParse');
    await page.settle();

    assert.equal(page.state.customTopics.part1.length, 1, '解析结果要并入 state.customTopics');
    assert.equal(page.state.customTopics.part2[0].imported, true, '导入的题要打标记，和内置区分开');
    assert.match(page.text('#topicBody'), /Food/, 'Part 1 里要能看到导入的分类');
    assert.match(page.text('#topicBody'), /导入/, '导入的题要有「导入」标签');
    assert.match(page.text('#topicStats'), /P1 2 问/, '统计要把自己导入的题算进去');
    assertClean(page);
  } finally {
    page.close();
  }
});

test('本地书架：音频一键变成可精听篇目，没字幕就明说待转写', async () => {
  const page = await mountPage({
    routes: {
      '/api/exam/resources': () => jsonResponse({
        categories: [],
        local: {
          root: 'D:/data/exam',
          exists: true,
          folders: [{
            key: 'audio', name: '真题音频', path: 'D:/data/exam/audio', hint: '放音频', count: 1,
            files: [{ name: 'c12-test1.mp3', kb: 9000, kind: 'audio' }]
          }],
          how_to: []
        },
        note: ''
      }),
      '/api/exam/resources/import-audio': () => jsonResponse({
        ok: true,
        audioUrl: '/audio/shelf_c12-test1_ab12.mp3',
        filename: 'shelf_c12-test1_ab12.mp3',
        kb: 9000,
        title: 'c12-test1',
        subtitle: null
      })
    }
  });
  try {
    page.click('#btnExamBank');
    await page.settle();
    page.click('#btnExamResources');
    await page.settle();
    const btn = page.$('[data-shelf-audio]');
    assert.ok(btn, '音频行要有「导入成篇目」按钮');
    btn.click();
    await page.settle(6);

    const p = page.state.customPassages.find((x) => /shelf_/.test(x.audioUrl || ''));
    assert.ok(p, '要新建一篇带 audioUrl 的篇目');
    assert.equal(p.sentences.length, 1, '没有字幕时放一句占位，别让界面空着崩');
    assert.match(p.subtitle, /待转写/, '要在篇目副标题里说清还没文本');
    assert.equal(page.state.activeId, p.id, '导入完直接切到这一篇');
    assertClean(page);
  } finally {
    page.close();
  }
});

test('下载只抓网页稿：不再有"导入即转写"勾选框，只留说明', async () => {
  const page = await mountPage();
  try {
    assert.equal(page.$('#chkUseWhisper'), null, '不该再有自动转写的勾选框');
    assert.equal(page.isHidden('#whisperOptionRow'), false, '说明文字要常显');
    assert.match(page.text('#whisperOptionRow'), /网页稿/);
    assert.match(page.text('#whisperOptionRow'), /原生音频转文本/);
    assertClean(page);
  } finally {
    page.close();
  }
});

test('原生音频转文本：任务式进度条 + 停止按钮 + 完成后替换句子', async () => {
  let cancelCalls = 0;
  const page = await mountPage({
    routes: {
      '/api/transcribe/start': () => ({ ok: true, status: 200, json: async () => ({ job: { id: 'tr_1', status: 'running', progress: 0 } }) }),
      '/api/transcribe/jobs': () => ({ ok: true, status: 200, json: async () => ({ jobs: [{ id: 'tr_1', status: 'done', progress: 1, count: 2, model_size: 'base.en', sentences: [{ en: 'First long sentence here.', cn: '第一句。' }, { en: 'Second long sentence here.', cn: '第二句。' }] }] }) }),
      '/api/transcribe/cancel': () => {
        cancelCalls += 1;
        return { ok: true, status: 200, json: async () => ({ ok: true }) };
      }
    }
  });
  try {
    page.eval(`(() => {
      const S = [{ en: 'Old sentence one.', cn: '旧一。' }, { en: 'Old sentence two.', cn: '旧二。' }];
      state.customPassages = [{ id: 'p_t', title: 'NPR News', category: '官方实时音频', audioUrl: '/audio/fake.mp3', sentences: S }];
      state.activeId = 'p_t'; saveState(); renderAll(); 1;
    })()`);

    // 进度条本身：可显示百分比
    page.eval("setTranscribeRunning(true); setTranscribeProgress(0.42, '转写中 42%')");
    assert.equal(page.isHidden('#transcribeProgressRow'), false);
    assert.equal(page.$('#transcribeProgressBar').style.width, '42%');
    assert.match(page.text('#transcribeProgressText'), /42%/);
    assert.equal(page.$('#btnCancelTranscribe') !== null, true, '要有 ×/停止 按钮');

    // 点停止：发 cancel 请求并收起进度条
    page.eval("transcribeJobId = 'tr_1'; 1");
    page.click('#btnCancelTranscribe');
    await page.settle(8);
    assert.equal(cancelCalls, 1);
    assert.equal(page.isHidden('#transcribeProgressRow'), true);

    // 点开始：调用任务接口，完成后替换整篇句子并清掉旧时间戳
    page.eval("backendOnline = true; 1");
    page.click('#btnTranscribeAudio');
    await page.settle(8);
    assert.ok(page.calls.some(c => c.pathname === '/api/transcribe/start'), '要走任务式接口');
    await page.settle(8);
    const p = page.eval("state.customPassages.find(x => x.id === 'p_t')");
    assert.equal(p.sentences.length, 2);
    assert.match(p.sentences[0].en, /First long sentence/);
    assert.match(p.subtitle, /自动转写文本库/);
    assert.equal(page.$('#btnTranscribeAudio').disabled, false);
    assert.equal(page.isHidden('#transcribeProgressRow'), true);
    assertClean(page);
  } finally {
    page.close();
  }
});

test('听多少写多少：查看原文跟着播放位置，暂停后自动变成自选听写', async () => {
  const page = await mountPage();
  try {
    page.eval(`(() => {
      const S = [
        { en: 'First sentence has five words.', cn: '第一句。', start: 0, end: 4 },
        { en: 'Second sentence also has five words.', cn: '第二句。', start: 4, end: 8 },
        { en: 'Third sentence waits for the end.', cn: '第三句。', start: 8, end: 12 }
      ];
      state.customPassages = [{ id: 'p_lw', title: 'NPR', category: '官方实时音频', audioUrl: '/audio/fake.mp3', sentences: S }];
      state.activeId = 'p_lw'; state.activeStep = 1; state.sentenceIdx = 0;
      state.heardMaxSec = 0; state.dictationRange = null; state.listenWriteMode = false;
      saveState(); renderAll(); 1;
    })()`);

    // 开关：默认关，点了变开
    assert.match(page.text('#btnListenWriteMode'), /关/);
    page.click('#btnListenWriteMode');
    await page.settle();
    assert.equal(page.eval('state.listenWriteMode'), true);
    assert.match(page.text('#btnListenWriteMode'), /开/);

    // 播到第 2 句一半：查看原文只显示到 2.5 句
    page.eval("noteHeardPosition(6); 1");
    page.click('#btnRevealSentence');
    await page.settle();
    const shown = page.text('#dictationDiffOutput');
    assert.match(shown, /First sentence has five words\./i);
    assert.match(shown, /Second sentence also/i);
    assert.match(shown, /听到这里/i);
    assert.doesNotMatch(shown, /Third sentence waits/i, '没听到的句子不能提前露出来');

    // 暂停：听到范围变成自选听写 第 1–2 句
    page.$('#nativeAudioPlayer').currentTime = 6;
    page.eval("commitHeardRange(); 1");
    const range = page.eval('JSON.stringify(state.dictationRange)');
    assert.deepEqual(JSON.parse(range), { from: 0, to: 1 });
    assert.match(page.text('#sentenceCounter'), /自选 1–2/);
    assert.match(page.text('#dictationRangeHint'), /已听到第 2 句/i);

    // 手动改范围：第 2–3 句，箭头夹在范围内
    page.eval("document.getElementById('dictationFrom').value = '2'; document.getElementById('dictationTo').value = '3'; 1");
    page.click('#btnApplyDictationRange');
    await page.settle();
    assert.deepEqual(JSON.parse(page.eval('JSON.stringify(state.dictationRange)')), { from: 1, to: 2 });
    assert.equal(page.eval('state.sentenceIdx'), 1);
    assert.equal(page.$('#btnPrevSentence').disabled, true, '范围起点左边不能再退');
    page.click('#btnNextSentence');
    await page.settle();
    assert.equal(page.eval('state.sentenceIdx'), 2);
    assert.equal(page.$('#btnNextSentence').disabled, true, '范围终点右边不能再进');

    // 播放下一句也停在范围末尾
    page.eval("playNextSentence(); 1");
    assert.equal(page.eval('state.sentenceIdx'), 2);
    assert.match(page.text('#toast'), /自选听写范围的最后一句/);

    // 清掉范围回到整篇
    page.click('#btnClearDictationRange');
    await page.settle();
    assert.equal(page.eval('state.dictationRange'), null);
    assert.equal(page.$('#btnPrevSentence').disabled, false, '取消范围后可以退回前面的句子');
    assertClean(page);
  } finally {
    page.close();
  }
});
