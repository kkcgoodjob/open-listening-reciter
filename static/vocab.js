/* vocab.js —— 词汇工作台：词典 / 生词本 / 背单词（SRS）。独立文件，不动主界面。 */
(function () {
  'use strict';

  const STORAGE_KEY = 'swj_ielts_recite_v3_pro';
  const audioUrl = (raw, word) => {
    if (!raw) return 'https://dict.youdao.com/dictvoice?audio=' + encodeURIComponent(word) + '&type=2';
    if (raw.indexOf('http') === 0) return raw;
    return 'https://dict.youdao.com/dictvoice?audio=' + raw;
  };

  const css = `
  .vx-fab{position:fixed;right:18px;bottom:18px;z-index:60;display:flex;align-items:center;gap:6px;
    padding:10px 14px;border-radius:999px;background:var(--accent);color:#fff;font-size:13px;font-weight:600;
    box-shadow:0 6px 18px rgba(0,0,0,.18);cursor:pointer;border:none}
  .vx-fab:hover{background:var(--accent-dark)}
  .vx-fab .dot{width:7px;height:7px;border-radius:99px;background:#fff;opacity:.85}
  .vx-mask{position:fixed;inset:0;z-index:70;background:rgba(20,18,15,.42);display:none;
    align-items:center;justify-content:center;padding:24px}
  .vx-mask.on{display:flex}
  .vx-panel{width:min(1080px,96vw);height:min(760px,92vh);background:var(--card);color:var(--ink);
    border-radius:calc(var(--radius) + 4px);border:1px solid var(--line);display:flex;flex-direction:column;
    overflow:hidden;box-shadow:0 24px 60px rgba(0,0,0,.28)}
  .vx-head{display:flex;align-items:center;gap:14px;padding:14px 18px;border-bottom:1px solid var(--line)}
  .vx-title{font-family:var(--serif);font-size:17px;font-weight:600;letter-spacing:.02em}
  .vx-tabs{display:flex;gap:4px;margin-left:8px}
  .vx-tab{padding:6px 12px;border-radius:999px;font-size:13px;color:var(--muted);background:transparent;border:none;cursor:pointer}
  .vx-tab.on{background:var(--accent-soft);color:var(--accent);font-weight:600}
  .vx-close{margin-left:auto;border:none;background:transparent;color:var(--faint);font-size:20px;cursor:pointer;line-height:1}
  .vx-body{flex:1;overflow:auto;padding:18px}
  .vx-sec{display:none}
  .vx-sec.on{display:block}
  .vx-search{display:flex;gap:8px}
  .vx-input{flex:1;padding:11px 13px;border:1px solid var(--line);border-radius:10px;background:var(--paper);
    color:var(--ink);font-size:15px;font-family:var(--serif)}
  .vx-btn{padding:10px 16px;border-radius:10px;border:1px solid var(--line);background:var(--card);
    color:var(--ink);font-size:13px;font-weight:600;cursor:pointer}
  .vx-btn.primary{background:var(--accent);color:#fff;border-color:var(--accent)}
  .vx-btn.ghost{background:transparent;color:var(--muted)}
  .vx-btn:disabled{opacity:.5;cursor:not-allowed}
  .vx-card{margin-top:16px;padding:18px;border:1px solid var(--line);border-radius:var(--radius);background:var(--paper)}
  .vx-word{font-family:var(--serif);font-size:30px;font-weight:600;letter-spacing:.01em}
  .vx-ph{color:var(--muted);font-size:14px;margin-top:2px;display:flex;gap:12px;flex-wrap:wrap;align-items:center}
  .vx-chip{display:inline-flex;align-items:center;gap:4px;padding:2px 8px;border-radius:999px;font-size:11px;border:1px solid var(--line);color:var(--muted)}
  .vx-chip.hi{background:var(--ok-soft);color:var(--ok);border-color:transparent}
  .vx-chip.mid{background:var(--warn-soft);color:var(--warn);border-color:transparent}
  .vx-chip.low{background:var(--accent-soft);color:var(--accent);border-color:transparent}
  .vx-row{margin-top:14px;display:flex;align-items:center;gap:10px;flex-wrap:wrap}
  .vx-senses{margin-top:14px;font-size:14px;line-height:1.9}
  .vx-senses li{list-style:none;padding-left:12px;position:relative}
  .vx-senses li:before{content:'';position:absolute;left:0;top:.85em;width:5px;height:5px;border-radius:99px;background:var(--accent)}
  .vx-ex{margin-top:12px;padding-top:12px;border-top:1px dashed var(--line);font-size:13px;line-height:1.8;color:var(--muted)}
  .vx-ex b{color:var(--ink);font-weight:500}
  .vx-list{display:flex;flex-direction:column;gap:2px;margin-top:12px}
  .vx-item{display:flex;align-items:center;gap:10px;padding:10px 8px;border-bottom:1px solid var(--line);font-size:13px}
  .vx-item .w{font-family:var(--serif);font-size:16px;min-width:150px;font-weight:600}
  .vx-item .m{flex:1;color:var(--muted);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .vx-item .n{font-size:11px;color:var(--faint);min-width:56px;text-align:right}
  .vx-empty{padding:40px 10px;text-align:center;color:var(--faint);font-size:13px;line-height:2}
  .vx-review{display:flex;flex-direction:column;align-items:center;justify-content:center;height:100%;gap:18px}
  .vx-big{font-family:var(--serif);font-size:44px;font-weight:600}
  .vx-back{font-size:15px;line-height:1.9;color:var(--muted);max-width:640px;text-align:center}
  .vx-grades{display:flex;gap:10px;flex-wrap:wrap;justify-content:center}
  .vx-grade{padding:12px 22px;border-radius:12px;border:1px solid var(--line);background:var(--card);font-size:14px;cursor:pointer}
  .vx-grade.no{color:var(--danger);border-color:var(--danger)}
  .vx-grade.mid{color:var(--warn);border-color:var(--warn)}
  .vx-grade.ok{color:var(--ok);border-color:var(--ok)}
  .vx-prog{font-size:12px;color:var(--faint)}
  .vx-toast{position:fixed;left:50%;bottom:80px;transform:translateX(-50%);z-index:80;background:rgba(20,18,15,.92);
    color:#fff;padding:8px 14px;border-radius:8px;font-size:12px;display:none}
  .vx-toast.on{display:block}
  `;

  const html = [
    '<button class="vx-fab" id="vxFab" title="词汇工作台"><span class="dot"></span>词汇</button>',
    '<div class="vx-mask" id="vxMask">',
    '  <div class="vx-panel">',
    '    <div class="vx-head">',
    '      <div class="vx-title">词汇工作台</div>',
    '      <div class="vx-tabs">',
    '        <button class="vx-tab on" data-tab="dict">词典</button>',
    '        <button class="vx-tab" data-tab="vocab">生词本 <span id="vxDueBadge" class="vx-chip"></span></button>',
    '        <button class="vx-tab" data-tab="review">背单词</button>',
    '      </div>',
    '      <button class="vx-close" id="vxClose">×</button>',
    '    </div>',
    '    <div class="vx-body">',
    '      <section class="vx-sec on" data-sec="dict">',
    '        <div class="vx-search">',
    '          <input class="vx-input" id="vxWord" placeholder="输入任意英文单词，回车查询（例：ubiquitous）" autocomplete="off" />',
    '          <button class="vx-btn primary" id="vxSearch">查询</button>',
    '        </div>',
    '        <div class="vx-row">',
    '          <button class="vx-btn ghost" id="vxScan">从我的语料里提取生词</button>',
    '          <span class="vx-chip" id="vxDictStat"></span>',
    '        </div>',
    '        <div id="vxDictBox"></div>',
    '      </section>',
    '      <section class="vx-sec" data-sec="vocab">',
    '        <div class="vx-row" style="margin-top:0">',
    '          <span class="vx-chip" id="vxVocabStat">加载中…</span>',
    '          <button class="vx-btn" id="vxReviewNow">开始背今天的</button>',
    '          <button class="vx-btn ghost" id="vxRefreshVocab">刷新</button>',
    '        </div>',
    '        <div id="vxVocabList" class="vx-list"></div>',
    '      </section>',
    '      <section class="vx-sec" data-sec="review">',
    '        <div class="vx-review" id="vxReviewBox"></div>',
    '      </section>',
    '    </div>',
    '  </div>',
    '</div>',
    '<div class="vx-toast" id="vxToast"></div>',
  ].join('\n');

  function toast(msg) {
    const t = document.getElementById('vxToast');
    t.textContent = msg;
    t.classList.add('on');
    clearTimeout(t._timer);
    t._timer = setTimeout(() => t.classList.remove('on'), 1800);
  }

  function localState() {
    try {
      return JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
    } catch (e) {
      return {};
    }
  }

  function bandClass(band) {
    if (band === '高频') return 'hi';
    if (band === '中频') return 'mid';
    return 'low';
  }

  async function api(path, opts) {
    const res = await fetch(path, opts);
    if (!res.ok) {
      let detail = res.status;
      try {
        const j = await res.json();
        detail = j.detail || detail;
      } catch (e) {}
      throw new Error(detail);
    }
    return res.json();
  }

  async function searchWord(word) {
    const w = (word || '').trim();
    if (!w) return;
    const box = document.getElementById('vxDictBox');
    box.innerHTML = '<div class="vx-card"><div class="vx-empty">正在查询 ' + w + ' …</div></div>';
    try {
      const d = await api('/api/dict/' + encodeURIComponent(w));
      renderDict(d);
    } catch (e) {
      box.innerHTML =
        '<div class="vx-card"><div class="vx-empty">查不到：' + e.message + '<br>这个词可能太新，或者网络断了（已缓存的词仍可查）</div></div>';
    }
  }

  function renderDict(d) {
    const box = document.getElementById('vxDictBox');
    const senses = (d.senses || []).map((s) => '<li>' + s + '</li>').join('') || '<li>暂无释义</li>';
    const forms = (d.forms || []).length ? '<div class="vx-ex">词形：' + d.forms.join(' · ') + '</div>' : '';
    const examples = (d.examples || [])
      .map((e) => '<div class="vx-ex"><b>' + e.en + '</b><br>' + (e.cn || '') + '</div>')
      .join('');
    const corpus = d.corpus || { count: 0, samples: [] };
    const highlight = (txt) => txt.replace(new RegExp('\\b(' + d.word + '\\w*)', 'ig'), '<b>$1</b>');
    const samples = (corpus.samples || [])
      .map(
        (s) =>
          '<div class="vx-ex">' + highlight(s.text) +
          '<span style="color:var(--faint)"> · ' + (s.title || '') + '</span></div>'
      )
      .join('');
    const zipfText = d.zipf == null ? '' : ' · zipf ' + d.zipf;

    box.innerHTML =
      '<div class="vx-card">' +
      '<div class="vx-word">' + d.word + '</div>' +
      '<div class="vx-ph">' +
      (d.phonetic_uk ? '<span>英 /' + d.phonetic_uk + '/</span>' : '') +
      (d.phonetic_us ? '<span>美 /' + d.phonetic_us + '/</span>' : '') +
      '<button class="vx-btn ghost" data-play="' + audioUrl(d.audio_us, d.word) + '" style="padding:4px 10px">▶ 发音</button>' +
      '</div>' +
      '<div class="vx-row">' +
      '<span class="vx-chip ' + bandClass(d.band) + '">' + d.band + zipfText + '</span>' +
      '<span class="vx-chip">我的语料出现 ' + corpus.count + ' 次</span>' +
      (d.cached ? '<span class="vx-chip">本地缓存</span>' : '') +
      '</div>' +
      '<ul class="vx-senses">' + senses + '</ul>' +
      forms + examples +
      (samples ? '<div class="vx-ex" style="border-top-style:solid">在你导入的篇目里：' + samples + '</div>' : '') +
      '<div class="vx-row">' +
      '<button class="vx-btn primary" id="vxAdd">加入生词本</button>' +
      '<button class="vx-btn ghost" data-refresh="1">重新联网查询</button>' +
      '</div></div>';

    const playBtn = box.querySelector('[data-play]');
    if (playBtn) {
      playBtn.addEventListener('click', (ev) => {
        new Audio(ev.currentTarget.getAttribute('data-play')).play().catch(() => toast('发音加载失败'));
      });
    }
    const addBtn = box.querySelector('#vxAdd');
    if (addBtn) {
      addBtn.addEventListener('click', async (ev) => {
        const st = localState();
        const p = (st.customPassages || []).find((x) => x.id === st.activeId);
        const first = (corpus.samples || [])[0] || {};
        const sent = p ? (p.sentences || [])[first.idx || 0] : null;
        ev.currentTarget.disabled = true;
        try {
          const r = await api('/api/vocab', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              word: d.word,
              meaning: (d.senses || []).join('；').slice(0, 300),
              phonetic: d.phonetic_us || d.phonetic_uk || '',
              source_pid: p ? p.id : null,
              source_idx: first.idx == null ? null : first.idx,
              source_text: sent ? sent.en || '' : '',
            }),
          });
          toast(r.added ? '已加入生词本：' + d.word : r.message || '已在生词本里');
          loadVocab();
        } catch (e) {
          toast('加入失败：' + e.message);
        }
      });
    }
    const reBtn = box.querySelector('[data-refresh]');
    if (reBtn) {
      reBtn.addEventListener('click', async () => {
        const r = await api('/api/dict/' + encodeURIComponent(d.word) + '?refresh=1');
        renderDict(r);
      });
    }
  }

  async function scanCorpus() {
    const box = document.getElementById('vxDictBox');
    const st = localState();
    box.innerHTML = '<div class="vx-card"><div class="vx-empty">正在扫描已导入篇目…</div></div>';
    const url = '/api/words/scan' + (st.activeId ? '?pid=' + encodeURIComponent(st.activeId) : '');
    try {
      const d = await api(url);
      if (!d.candidates.length) {
        box.innerHTML =
          '<div class="vx-card"><div class="vx-empty">扫了 ' + d.scanned_passages + ' 个篇目、' + d.total_words +
          ' 个词，没有新的生词候选。<br>可能都加进生词本了，或者词频阈值太严。</div></div>';
        return;
      }
      const rows = d.candidates
        .map(
          (c) =>
            '<div class="vx-item">' +
            '<input type="checkbox" data-word="' + c.word + '" checked />' +
            '<span class="w">' + c.word + '</span>' +
            '<span class="vx-chip ' + bandClass(c.band) + '">' + c.band + '</span>' +
            '<span class="m">出现 ' + c.count + ' 次 · ' + (c.sentence || '').slice(0, 90) + '</span>' +
            '<button class="vx-btn ghost" data-add="' + c.word + '">加入</button>' +
            '</div>'
        )
        .join('');
      box.innerHTML =
        '<div class="vx-card"><div class="vx-row" style="margin-top:0">' +
        '<strong>' + d.candidates.length + '</strong> 个生词候选（词频低于 ' + d.threshold + '）' +
        '<span class="vx-chip">扫了 ' + d.scanned_passages + ' 篇 / ' + d.total_words + ' 词 / ' + d.unique_words + ' 个不同词</span>' +
        '<button class="vx-btn primary" id="vxAddAll">全部加入生词本</button>' +
        '</div><div class="vx-list">' + rows + '</div></div>';

      box.querySelectorAll('[data-add]').forEach((btn) =>
        btn.addEventListener('click', async () => {
          await addCandidate(d.candidates.find((c) => c.word === btn.getAttribute('data-add')));
          btn.textContent = '已加入';
          btn.disabled = true;
        })
      );
      const allBtn = box.querySelector('#vxAddAll');
      if (allBtn) {
        allBtn.addEventListener('click', async (ev) => {
          const picked = [].slice
            .call(box.querySelectorAll('input[data-word]:checked'))
            .map((c) => c.getAttribute('data-word'));
          ev.currentTarget.disabled = true;
          let n = 0;
          for (let i = 0; i < picked.length; i++) {
            const c = d.candidates.find((x) => x.word === picked[i]);
            if (!c) continue;
            const ok = await addCandidate(c, true);
            if (ok) n++;
          }
          toast('已加入 ' + n + ' 个生词');
          loadVocab();
        });
      }
    } catch (e) {
      box.innerHTML = '<div class="vx-card"><div class="vx-empty">扫描失败：' + e.message + '</div></div>';
    }
  }

  async function addCandidate(c, silent) {
    if (!c) return false;
    try {
      const r = await api('/api/vocab', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          word: c.word,
          meaning: '',
          phonetic: '',
          source_pid: c.pid,
          source_idx: c.idx,
          source_text: c.sentence || '',
        }),
      });
      if (!silent) toast(r.added ? '已加入：' + c.word : r.message || '已存在');
      return r.added;
    } catch (e) {
      if (!silent) toast('失败：' + e.message);
      return false;
    }
  }

  let VOCAB = [];

  async function loadVocab() {
    try {
      const d = await api('/api/vocab');
      VOCAB = d.items || [];
      const dueCount = d.due;
      document.getElementById('vxVocabStat').textContent = '共 ' + d.total + ' 个 / 到期 ' + dueCount;
      const badge = document.getElementById('vxDueBadge');
      badge.textContent = dueCount ? String(dueCount) : '';
      badge.className = 'vx-chip' + (dueCount ? ' low' : '');
      const list = document.getElementById('vxVocabList');
      if (!VOCAB.length) {
        list.innerHTML =
          '<div class="vx-empty">生词本还是空的。<br>去「词典」标签页查词，或者点「从我的语料里提取生词」批量挑。</div>';
        return;
      }
      list.innerHTML = VOCAB.map(
        (v) =>
          '<div class="vx-item">' +
          '<span class="w" data-look="' + v.word + '" style="cursor:pointer">' + v.word + '</span>' +
          '<span class="vx-chip ' + bandClass(v.band) + '">' + v.band + '</span>' +
          '<span class="m">' + (v.meaning || v.source_text || '—') + '</span>' +
          '<span class="n">' + (v.due_now ? '到期' : '已排期') + '</span>' +
          '<button class="vx-btn ghost" data-del="' + v.word + '">删</button>' +
          '</div>'
      ).join('');

      list.querySelectorAll('[data-look]').forEach((el) =>
        el.addEventListener('click', () => {
          switchTab('dict');
          document.getElementById('vxWord').value = el.getAttribute('data-look');
          searchWord(el.getAttribute('data-look'));
        })
      );
      list.querySelectorAll('[data-del]').forEach((btn) =>
        btn.addEventListener('click', async () => {
          await api('/api/vocab/' + encodeURIComponent(btn.getAttribute('data-del')), { method: 'DELETE' });
          toast('已删除 ' + btn.getAttribute('data-del'));
          loadVocab();
        })
      );
    } catch (e) {
      document.getElementById('vxVocabStat').textContent = '后端未连接';
    }
  }

  let QUEUE = [];
  let IDX = 0;
  let SHOW_BACK = false;
  let STAT = { done: 0, known: 0 };

  async function startReview() {
    try {
      const d = await api('/api/vocab');
      QUEUE = (d.items || []).filter((v) => v.due_now);
      if (!QUEUE.length) QUEUE = (d.items || []).slice(0, 20);
      IDX = 0;
      SHOW_BACK = false;
      STAT = { done: 0, known: 0 };
      switchTab('review');
      renderReview();
    } catch (e) {
      toast('读取生词本失败：' + e.message);
    }
  }

  function renderReview() {
    const box = document.getElementById('vxReviewBox');
    if (!QUEUE.length) {
      box.innerHTML = '<div class="vx-empty">生词本是空的，先去「词典」加几个词。</div>';
      return;
    }
    if (IDX >= QUEUE.length) {
      box.innerHTML =
        '<div class="vx-empty" style="font-size:15px">这一轮背完了 🎉<br>已背 ' + STAT.done +
        ' 个，其中「认识」' + STAT.known + ' 个<br><br>' +
        '<button class="vx-btn primary" id="vxAgain2">再来一轮</button></div>';
      const again = box.querySelector('#vxAgain2');
      if (again) again.addEventListener('click', startReview);
      return;
    }
    const v = QUEUE[IDX];
    const back =
      '<div class="vx-back">' + (v.meaning || '（没有释义，去词典页查一下）') +
      (v.source_text ? '<br><br><span style="color:var(--faint)">' + v.source_text + '</span>' : '') +
      '</div>' +
      '<div class="vx-grades">' +
      '<button class="vx-grade no" data-g="0">不认识 <kbd>1</kbd></button>' +
      '<button class="vx-grade mid" data-g="1">模糊 <kbd>2</kbd></button>' +
      '<button class="vx-grade ok" data-g="2">认识 <kbd>3</kbd></button>' +
      '</div>';
    const front = '<button class="vx-btn primary" id="vxShow" style="padding:14px 34px">显示答案（空格）</button>';

    box.innerHTML =
      '<div class="vx-prog">' + (IDX + 1) + ' / ' + QUEUE.length + ' · 认识 ' + STAT.known + '</div>' +
      '<div class="vx-big">' + v.word + '</div>' +
      '<div class="vx-ph">' + (v.phonetic ? '/' + v.phonetic + '/' : '') +
      '<button class="vx-btn ghost" data-play="' + audioUrl('', v.word) + '" style="padding:4px 10px">▶ 发音</button></div>' +
      (SHOW_BACK ? back : front);

    const play = box.querySelector('[data-play]');
    if (play) play.addEventListener('click', () => new Audio(play.getAttribute('data-play')).play().catch(() => {}));
    const show = box.querySelector('#vxShow');
    if (show) {
      show.addEventListener('click', () => {
        SHOW_BACK = true;
        renderReview();
      });
    }
    box.querySelectorAll('[data-g]').forEach((b) =>
      b.addEventListener('click', () => grade(Number(b.getAttribute('data-g'))))
    );
  }

  async function grade(g) {
    const v = QUEUE[IDX];
    if (!v) return;
    try {
      const r = await api('/api/vocab/review', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ word: v.word, grade: g }),
      });
      const mins = r.in_minutes;
      toast(mins >= 1440 ? '下次 ' + Math.round(mins / 1440) + ' 天后' : '下次 ' + mins + ' 分钟后');
      STAT.done += 1;
      if (g === 2) STAT.known += 1;
    } catch (e) {
      toast('记录失败：' + e.message);
    }
    IDX += 1;
    SHOW_BACK = false;
    renderReview();
    loadVocab();
  }

  function switchTab(tab) {
    document.querySelectorAll('.vx-tab').forEach((b) => b.classList.toggle('on', b.getAttribute('data-tab') === tab));
    document.querySelectorAll('.vx-sec').forEach((s) => s.classList.toggle('on', s.getAttribute('data-sec') === tab));
    if (tab === 'vocab') loadVocab();
    if (tab === 'review' && !QUEUE.length) startReview();
  }

  function openPanel(tab) {
    document.getElementById('vxMask').classList.add('on');
    switchTab(tab || 'dict');
    loadVocab();
    api('/api/dict-stats')
      .then((s) => {
        document.getElementById('vxDictStat').textContent = '词频表 ' + s.freq_words + ' 词 · 已缓存 ' + s.dict_cached + ' 词';
      })
      .catch(() => {});
  }

  function init() {
    const style = document.createElement('style');
    style.textContent = css;
    document.head.appendChild(style);
    const wrap = document.createElement('div');
    wrap.innerHTML = html;
    document.body.appendChild(wrap);

    document.getElementById('vxFab').addEventListener('click', () => openPanel('dict'));
    document.getElementById('vxClose').addEventListener('click', () =>
      document.getElementById('vxMask').classList.remove('on')
    );
    document.getElementById('vxMask').addEventListener('click', (e) => {
      if (e.target.id === 'vxMask') e.currentTarget.classList.remove('on');
    });
    document.querySelectorAll('.vx-tab').forEach((b) =>
      b.addEventListener('click', () => switchTab(b.getAttribute('data-tab')))
    );
    document.getElementById('vxSearch').addEventListener('click', () =>
      searchWord(document.getElementById('vxWord').value)
    );
    document.getElementById('vxWord').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') searchWord(e.target.value);
      e.stopPropagation();
    });
    document.getElementById('vxScan').addEventListener('click', scanCorpus);
    document.getElementById('vxRefreshVocab').addEventListener('click', loadVocab);
    document.getElementById('vxReviewNow').addEventListener('click', startReview);

    document.addEventListener('keydown', (e) => {
      if (!document.getElementById('vxMask').classList.contains('on')) return;
      if (e.key === 'Escape') document.getElementById('vxMask').classList.remove('on');
      const inReview = document.querySelector('.vx-sec[data-sec="review"]').classList.contains('on');
      if (!inReview) return;
      if (e.key === ' ' && !SHOW_BACK) {
        e.preventDefault();
        SHOW_BACK = true;
        renderReview();
      } else if (SHOW_BACK && ['1', '2', '3'].indexOf(e.key) >= 0) {
        e.preventDefault();
        grade(Number(e.key) - 1);
      }
    });
  }

  // 给原文划词面板留的入口：点「完整词条」直接跳到这里查这个词
  window.Vocab = {
    openWord(word) {
      openPanel('dict');
      const input = document.getElementById('vxWord');
      if (input) input.value = word;
      searchWord(word);
    },
    open(tab) {
      openPanel(tab || 'dict');
    }
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
