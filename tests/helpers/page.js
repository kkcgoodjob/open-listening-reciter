'use strict';

/**
 * 把 static/index.html 塞进 jsdom，当成真浏览器用。
 *
 * 只做三件事：
 * 1. 把 /static/*.js（六个内核模块）从磁盘喂给页面，vendor 的 Tailwind/Lucide 给空文件（页面里对 lucide 有 if 判断）；
 * 2. 用假 fetch 顶掉后端，返回固定的 /api/state 等响应，顺便把请求记下来给断言用；
 * 3. 补几个 jsdom 没有的浏览器能力（audio.play、createObjectURL、clipboard）。
 *
 * 页面里的 `let state` 是全局词法绑定，不是 window 属性，
 * 所以读写状态统一走 page.eval('state')，不要用 window.state。
 */

const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, requestInterceptor } = require('jsdom');

const ROOT = path.resolve(__dirname, '..', '..');
const STATIC_DIR = path.join(ROOT, 'static');
const ORIGIN = 'http://127.0.0.1:8000';

// 页面里 <script src="/static/*.js"> 从磁盘读；vendor 的 Tailwind/Lucide 直接给空文件，
// 页面里对 lucide 的调用都有 if 判断，跑不跑它不影响逻辑。
function staticFilesInterceptor(request) {
  const { pathname } = new URL(request.url, ORIGIN);
  if (pathname.startsWith('/static/') && !pathname.startsWith('/static/vendor/')) {
    const file = path.join(STATIC_DIR, pathname.slice('/static/'.length));
    if (fs.existsSync(file)) {
      return new Response(fs.readFileSync(file), { headers: { 'Content-Type': 'application/javascript' } });
    }
  }
  return new Response('', { headers: { 'Content-Type': 'application/javascript' } });
}

function jsonResponse(data, ok = true, status = 200) {
  return {
    ok,
    status,
    json: async () => data,
    text: async () => JSON.stringify(data)
  };
}

function makePassage(over = {}) {
  return {
    id: 'p-test',
    title: '测试篇目',
    subtitle: 'A short passage for tests',
    category: '自定义',
    audioUrl: '',
    expressions: [],
    sentences: [
      { en: 'The majority of the participants were reluctant to admit the difficulty.', cn: '大多数参与者不愿承认难度。' },
      { en: 'They had underestimated how long the task would take.', cn: '他们低估了任务要花多久。' },
      { en: 'In the end, only two of them finished on time.', cn: '最后只有两个人按时完成。' }
    ],
    ...over
  };
}

function makeState(over = {}) {
  return {
    customPassages: [makePassage()],
    activeId: 'p-test',
    activeStep: 1,
    sentenceIdx: 0,
    mastered: {},
    hardSentences: [],
    timestamps: {},
    notes: {},
    reviews: {},
    archived: {},
    sentenceReviews: {},
    recRetention: 'keep',
    mistakes: {},
    mistakeSentences: {},
    speech: {},
    autoSaveRecording: false,
    studySeconds: 0,
    studyByDay: {},
    studyDay: '2026-12-06',
    savedAt: Date.now(),
    ...over
  };
}

function defaultRoute(pathname, ctx) {
  switch (pathname) {
    case '/api/health':
      return jsonResponse({ status: 'ok', mode: 'local_fullstack', version: '2.7.0', whisper_available: false });
    case '/api/sources':
      return jsonResponse({ sources: [], categories: [] });
    case '/api/state':
      return ctx.remoteState ? jsonResponse({ state: ctx.remoteState }) : jsonResponse({ state: null });
    case '/api/settings':
      return jsonResponse({ data_dir: 'D:\\data', rec_retention: 'keep' });
    case '/api/whisper/status':
      return jsonResponse({ installed: false, running: false, libs_mb: 0, message: '', packaged: true });
    case '/api/net/status':
      return jsonResponse({ online: false, proxy: '' });
    case '/api/dict-stats':
      return jsonResponse({ freq_words: 0, dict_cached: 0 });
    case '/api/audio/asr':
      return jsonResponse(ctx.asr || { text: '' });
    case '/api/cache/jobs':
      return jsonResponse({ jobs: ctx.cacheJobs || [] });
    case '/api/cache/start':
      return jsonResponse({ started: true, job: ctx.startedJob || { id: 'job-1', status: 'queued', progress: 0, active: true } });
    case '/api/cache/pause':
    case '/api/cache/resume':
    case '/api/cache/cancel':
      return jsonResponse({ ok: true, job: { id: 'job-1', status: 'cancelled', active: false } });
    case '/api/vocab':
      return jsonResponse({ words: [] });
    case '/api/translate/engines':
      return jsonResponse({ engines: [] });
    case '/api/translate/presets':
      return jsonResponse({ presets: [] });
    default:
      return jsonResponse({ detail: 'not found' }, false, 404);
  }
}

async function settle(win, rounds = 4) {
  for (let i = 0; i < rounds; i++) {
    await new Promise((resolve) => win.setTimeout(resolve, 0));
  }
}

/**
 * @param {object} [opts]
 * @param {object|null|false} [opts.state] 后端 /api/state 返回的进度；false = 后端返回 null（首启）
 * @param {boolean} [opts.backendOffline] /api/health 直接 500，模拟后端没起
 * @param {object} [opts.routes] 额外/覆盖的路由：{ '/api/xxx': ({pathname, init, calls}) => response }
 * @param {object} [opts.localState] 预先写进浏览器 localStorage 的进度（模拟上次没存上后端）
 */
async function mountPage(opts = {}) {
  const calls = [];
  const errors = [];
  const virtualConsole = new VirtualConsole();
  virtualConsole.on('jsdomError', (err) => errors.push(err));
  virtualConsole.on('error', (...args) => errors.push(new Error(args.join(' '))));

  const remoteState = opts.state === false ? null : (opts.state || makeState());
  const ctx = { remoteState, backendOffline: Boolean(opts.backendOffline), calls, cacheJobs: opts.cacheJobs || [], startedJob: opts.startedJob, asr: opts.asr };

  const html = fs.readFileSync(path.join(STATIC_DIR, 'index.html'), 'utf8');

  const dom = new JSDOM(html, {
    url: ORIGIN + '/',
    runScripts: 'dangerously',
    resources: { interceptors: [requestInterceptor(staticFilesInterceptor)] },
    pretendToBeVisual: true,
    virtualConsole,
    beforeParse(window) {
      // ---- 假 fetch：路由表优先，其次默认路由 ----
      window.fetch = async (input, init = {}) => {
        const url = typeof input === 'string' ? input : (input && input.url) || String(input);
        const { pathname } = new URL(url, ORIGIN);
        calls.push({ pathname, init });
        const custom = opts.routes && opts.routes[pathname];
        if (typeof custom === 'function') return custom({ pathname, init, calls });
        if (ctx.backendOffline && pathname === '/api/health') {
          return jsonResponse({ detail: 'offline' }, false, 500);
        }
        return defaultRoute(pathname, ctx);
      };

      // ---- jsdom 缺的浏览器能力，补最小可运行版本 ----
      window.HTMLMediaElement.prototype.play = function play() {
        this.dispatchEvent(new window.Event('play'));
        return Promise.resolve();
      };
      window.HTMLMediaElement.prototype.pause = function pause() {};
      window.HTMLMediaElement.prototype.load = function load() {};
      window.scrollTo = () => {};
      window.URL.createObjectURL = () => 'blob:test';
      window.URL.revokeObjectURL = () => {};
      if (!window.navigator.clipboard) {
        Object.defineProperty(window.navigator, 'clipboard', {
          value: { writeText: async () => {} },
          configurable: true
        });
      }
      window.confirm = () => true;
      window.alert = () => {};
      if (opts.localState) {
        window.localStorage.setItem('swj_ielts_recite_v3_pro', JSON.stringify(opts.localState));
      }
    }
  });

  await new Promise((resolve) => {
    const doc = dom.window.document;
    if (doc.readyState === 'complete') resolve();
    else dom.window.addEventListener('load', resolve, { once: true });
  });
  await settle(dom.window);

  const page = {
    dom,
    window: dom.window,
    document: dom.window.document,
    calls,
    errors,
    /** 在页面全局作用域里求值（能拿到 let state） */
    eval: (code) => dom.window.eval(code),
    get state() {
      return dom.window.eval('state');
    },
    /** 直接改页面状态后重渲染，等同用户操作后的结果 */
    setState(patch) {
      dom.window.eval(`Object.assign(state, ${JSON.stringify(patch)})`);
    },
    render() {
      dom.window.eval('renderAll()');
    },
    async settle(rounds = 4) {
      await settle(dom.window, rounds);
    },
    $(sel) {
      return dom.window.document.querySelector(sel);
    },
    $$(sel) {
      return Array.from(dom.window.document.querySelectorAll(sel));
    },
    click(sel) {
      const el = typeof sel === 'string' ? dom.window.document.querySelector(sel) : sel;
      if (!el) throw new Error(`元素不存在：${sel}`);
      el.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true, cancelable: true }));
      return el;
    },
    isHidden(sel) {
      const el = typeof sel === 'string' ? dom.window.document.querySelector(sel) : sel;
      if (!el) return true;
      return el.classList.contains('hidden') || el.style.display === 'none';
    },
    text(sel) {
      const el = typeof sel === 'string' ? dom.window.document.querySelector(sel) : sel;
      return el ? el.textContent.replace(/\s+/g, ' ').trim() : '';
    },
    close() {
      dom.window.close();
    }
  };

  return page;
}

module.exports = { mountPage, makeState, makePassage, jsonResponse, settle, ORIGIN, STATIC_DIR };
