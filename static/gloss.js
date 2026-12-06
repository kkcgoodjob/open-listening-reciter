/* 原文划词释义 + 整句翻译
 * 依赖 index.html 里的全局 state / saveState / getActivePassage（同一个全局词法环境，classic script 能直接引用）
 */
(function () {
  'use strict';

  var MEM = Object.create(null);          // word -> dict payload
  var pending = Object.create(null);      // word -> Promise
  var hoverTimer = null;
  var hideTimer = null;
  var pinned = false;
  var currentWord = '';
  var pop = null;
  var transBusy = Object.create(null);

  var CSS = [
    '.gs-w{cursor:help;border-radius:3px;transition:background .12s;}',
    '.gs-w:hover{background:#fde68a;box-shadow:inset 0 -1px 0 #d97706;}',
    '.gs-w.gs-known{box-shadow:inset 0 -2px 0 rgba(99,102,241,.35);}',
    '.gs-pop{position:fixed;z-index:9999;max-width:320px;background:#fff;border:1px solid #e2e8f0;',
    'border-radius:12px;box-shadow:0 12px 32px rgba(15,23,42,.18);padding:10px 12px;font-size:13px;',
    'line-height:1.55;color:#0f172a;}',
    '.gs-pop .h{display:flex;align-items:baseline;gap:6px;flex-wrap:wrap;}',
    '.gs-pop .w{font-weight:700;font-size:15px;}',
    '.gs-pop .p{color:#64748b;font-size:12px;font-family:ui-monospace,monospace;}',
    '.gs-pop .sense{margin-top:4px;color:#1e293b;}',
    '.gs-pop .meta{margin-top:6px;color:#94a3b8;font-size:11px;}',
    '.gs-pop .acts{display:flex;gap:6px;margin-top:8px;}',
    '.gs-pop button{border:1px solid #e2e8f0;background:#fff;border-radius:8px;padding:2px 8px;',
    'font-size:11px;color:#475569;cursor:pointer;}',
    '.gs-pop button:hover{background:#eef2ff;color:#4338ca;border-color:#c7d2fe;}',
    '.gs-pop .err{color:#b91c1c;font-size:12px;}',
    '.gs-cn{margin-top:4px;font-size:12px;color:#64748b;line-height:1.6;}',
    '.gs-cn.ph{color:#94a3b8;cursor:pointer;text-decoration:underline dotted #cbd5e1;text-underline-offset:3px;}',
    '.gs-cn.ph:hover{color:#6366f1;}',
    '.gs-cn.loading{color:#94a3b8;font-style:italic;}',
    '.gs-cn .tag{font-size:10px;color:#cbd5e1;margin-left:4px;}'
  ].join('');

  function injectStyle() {
    if (document.getElementById('gs-style')) return;
    var st = document.createElement('style');
    st.id = 'gs-style';
    st.textContent = CSS;
    document.head.appendChild(st);
  }

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  /* 把英文句子切成可悬停的单词 span；标点原样保留 */
  function wrap(text, idx) {
    var src = String(text == null ? '' : text);
    var out = '';
    var re = /[A-Za-z][A-Za-z'’\-]*/g;
    var last = 0;
    var m;
    while ((m = re.exec(src)) !== null) {
      out += esc(src.slice(last, m.index));
      var raw = m[0];
      var clean = raw.toLowerCase().replace(/^['’\-]+|['’\-]+$/g, '');
      if (!clean) {
        out += esc(raw);
      } else {
        out += '<span class="gs-w" data-w="' + esc(clean) + '" data-s="' + idx + '">' + esc(raw) + '</span>';
      }
      last = m.index + raw.length;
    }
    out += esc(src.slice(last));
    return out;
  }

  function ensurePop() {
    if (pop) return pop;
    pop = document.createElement('div');
    pop.className = 'gs-pop';
    pop.style.display = 'none';
    pop.addEventListener('mouseenter', function () { clearTimeout(hideTimer); });
    pop.addEventListener('mouseleave', function () { if (!pinned) hidePop(); });
    document.body.appendChild(pop);
    return pop;
  }

  function hidePop() {
    pinned = false;
    if (pop) pop.style.display = 'none';
  }

  function place(x, y) {
    var el = ensurePop();
    el.style.display = 'block';
    var r = el.getBoundingClientRect();
    var left = Math.min(x + 12, window.innerWidth - r.width - 12);
    var top = y + 18;
    if (top + r.height > window.innerHeight - 8) top = Math.max(8, y - r.height - 12);
    el.style.left = Math.max(8, left) + 'px';
    el.style.top = top + 'px';
  }

  function lookup(word) {
    if (MEM[word]) return Promise.resolve(MEM[word]);
    if (pending[word]) return pending[word];
    var p = fetch('/api/dict/' + encodeURIComponent(word))
      .then(function (r) {
        if (!r.ok) throw new Error('查词失败 ' + r.status);
        return r.json();
      })
      .then(function (d) {
        MEM[word] = d;
        delete pending[word];
        return d;
      })
      .catch(function (e) {
        delete pending[word];
        throw e;
      });
    pending[word] = p;
    return p;
  }

  function renderCard(word, d) {
    var phonetic = d.phonetic_uk || d.phonetic_us || '';
    var senses = (d.senses || []).slice(0, 2);
    var html = '<div class="h"><span class="w">' + esc(word) + '</span>';
    if (phonetic) html += '<span class="p">/' + esc(phonetic) + '/</span>';
    html += '</div>';
    if (senses.length) {
      for (var i = 0; i < senses.length; i++) {
        html += '<div class="sense">' + esc(senses[i]) + '</div>';
      }
    } else {
      html += '<div class="sense" style="color:#94a3b8">没查到释义，可点「完整词条」再看</div>';
    }
    html += '<div class="acts">'
      + '<button data-gs="add">+ 生词本</button>'
      + '<button data-gs="open">完整词条</button>'
      + (d.audio_uk || d.audio_us ? '<button data-gs="say">▶ 发音</button>' : '')
      + '</div>';
    return html;
  }

  function speak(word) {
    var a = new Audio('https://dict.youdao.com/dictvoice?audio=' + encodeURIComponent(word) + '&type=2');
    a.play().catch(function () {});
  }

  function showWord(word, sentenceIdx, x, y) {
    var el = ensurePop();
    currentWord = word;
    el.innerHTML = '<div class="h"><span class="w">' + esc(word) + '</span>'
      + '<span class="p">查询中…</span></div>';
    place(x, y);
    lookup(word).then(function (d) {
      if (currentWord !== word) return;
      el.innerHTML = renderCard(word, d);
      place(x, y);
    }).catch(function () {
      if (currentWord !== word) return;
      el.innerHTML = '<div class="h"><span class="w">' + esc(word) + '</span></div>'
        + '<div class="err">联网查词失败。词典走有道，首次查新词需要网络。</div>';
      place(x, y);
    });
    // 顺手把这句话的中文补上
    if (sentenceIdx != null) ensureSentenceCn(sentenceIdx);
  }

  function cnBoxes(idx) {
    return document.querySelectorAll('.gs-cn[data-idx="' + idx + '"]');
  }

  function paintCn(idx, zh) {
    var boxes = cnBoxes(idx);
    for (var i = 0; i < boxes.length; i++) {
      var b = boxes[i];
      b.classList.remove('loading');
      b.classList.remove('ph');
      b.textContent = zh;
      b.dataset.filled = '1';
    }
    // 按段视图里的整段译文跟着刷新
    if (typeof window.paintParaCn === 'function') window.paintParaCn();
  }

  /* 把 state 里已有的译文重新刷到页面上（按段视图/重新渲染后用） */
  function refreshCn() {
    var p = typeof getActivePassage === 'function' ? getActivePassage() : null;
    if (!p) return;
    var boxes = document.querySelectorAll('.gs-cn[data-idx]');
    for (var i = 0; i < boxes.length; i++) {
      var idx = parseInt(boxes[i].dataset.idx, 10);
      var s = p.sentences[idx];
      if (s && s.cn) paintCn(idx, s.cn);
    }
    if (typeof window.paintParaCn === 'function') window.paintParaCn();
  }

  function ensureSentenceCn(idx) {
    var boxes = cnBoxes(idx);
    if (!boxes.length) return;
    var anyEmpty = false;
    for (var i = 0; i < boxes.length; i++) {
      if (boxes[i].dataset.filled !== '1') anyEmpty = true;
    }
    if (!anyEmpty) return;
    var p = typeof getActivePassage === 'function' ? getActivePassage() : null;
    if (!p) return;
    if (transBusy[p.id + ':' + idx]) return;
    transBusy[p.id + ':' + idx] = true;
    for (var j = 0; j < boxes.length; j++) {
      boxes[j].classList.add('loading');
      boxes[j].classList.remove('ph');
      if (boxes[j].dataset.filled !== '1') boxes[j].textContent = '整句翻译中…';
    }
    fetch('/api/passage/translate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pid: p.id, idxs: [idx] })
    }).then(function (r) { return r.json(); }).then(function (d) {
      var zh = (d.sentences || {})[String(idx)] || '';
      transBusy[p.id + ':' + idx] = false;
      if (zh) {
        paintCn(idx, zh);
        var s = p.sentences[idx];
        if (s && !s.cn) s.cn = zh;
        touchState();
      } else {
        var bs = cnBoxes(idx);
        for (var k = 0; k < bs.length; k++) {
          bs[k].classList.remove('loading');
          bs[k].textContent = '这句没翻出来（网络或翻译源受限）';
        }
      }
    }).catch(function () {
      transBusy[p.id + ':' + idx] = false;
      var bs = cnBoxes(idx);
      for (var k = 0; k < bs.length; k++) {
        bs[k].classList.remove('loading');
        bs[k].textContent = '整句翻译失败：检查网络';
      }
    });
  }

  /* 一键翻译：把本篇还没中文的句子按批翻完，按钮上显示进度，再点一次停止 */
  var batch = { running: false, stop: false, btn: null };

  function translateAll(btn) {
    if (batch.running) {
      batch.stop = true;
      return;
    }
    var p = typeof getActivePassage === 'function' ? getActivePassage() : null;
    if (!p) return;
    if (!state.showTranslation) {
      state.showTranslation = true;
      if (typeof renderStep2 === 'function') renderStep2();
    }
    var todo = [];
    for (var i = 0; i < p.sentences.length; i++) {
      var s = p.sentences[i];
      if (s && s.en && !s.cn) todo.push(i);
    }
    if (!todo.length) {
      if (btn) btn.textContent = '整篇已翻完';
      if (typeof showToast === 'function') showToast('整篇都翻过了');
      return;
    }
    var engineLabel = window.__engineLabel || 'AI/机器翻译';
    if (todo.length > 60 && !window.confirm('还有 ' + todo.length + ' 句要翻（引擎：' + engineLabel + '）。整篇要跑几分钟，中途可以再点一次停下，翻好的会保留。继续？')) {
      return;
    }

    batch.running = true;
    batch.stop = false;
    batch.btn = btn;
    batch.done = 0;
    if (btn) btn.dataset.busy = '1';
    var at = 0, done = 0, fail = 0, total = todo.length;
    var CHUNK = 20;

    function progress() {
      batch.done = done;
      if (!btn) return;
      btn.dataset.busy = '1';
      btn.textContent = '翻译中 ' + done + '/' + total + (fail ? '（失败 ' + fail + '）' : '') + ' · 再点停止';
    }
    function finish(msg) {
      batch.running = false;
      batch.btn = null;
      if (btn) {
        btn.textContent = msg;
        btn.dataset.busy = '0';
        setTimeout(function () {
          if (!batch.running) btn.textContent = '一键翻译本篇';
        }, 4000);
      }
      touchState();
      if (typeof showToast === 'function') showToast(msg);
    }

    function next() {
      if (batch.stop) { finish('已停止（翻好的已保存）'); return; }
      if (at >= total) { finish(fail ? '完成，' + fail + ' 句没翻出来' : '整篇翻译完成'); return; }
      var slice = todo.slice(at, at + CHUNK);
      at += CHUNK;
      for (var m = 0; m < slice.length; m++) {
        var bs = cnBoxes(slice[m]);
        for (var n = 0; n < bs.length; n++) {
          if (bs[n].dataset.filled !== '1') {
            bs[n].classList.add('loading');
            bs[n].classList.remove('ph');
            bs[n].textContent = '翻译中…';
          }
        }
      }
      progress();
      fetch('/api/passage/translate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pid: p.id, idxs: slice })
      }).then(function (r) { return r.json(); }).then(function (d) {
        var map = d.sentences || {};
        for (var m = 0; m < slice.length; m++) {
          var idx = slice[m];
          var zh = map[String(idx)] || '';
          if (zh) {
            paintCn(idx, zh);
            var s = p.sentences[idx];
            if (s && !s.cn) s.cn = zh;
            done++;
          } else {
            fail++;
            var bs = cnBoxes(idx);
            for (var n = 0; n < bs.length; n++) {
              bs[n].classList.remove('loading');
              bs[n].textContent = '未获取到译文';
            }
          }
        }
        progress();
        next();
      }).catch(function () {
        fail += slice.length;
        progress();
        next();
      });
    }
    progress();
    next();
  }

  function onDocMouseOver(e) {
    var t = e.target;
    if (!t || !t.classList || !t.classList.contains('gs-w')) return;
    var word = t.dataset.w;
    if (!word || word.length < 2) return;
    clearTimeout(hoverTimer);
    clearTimeout(hideTimer);
    if (pinned && currentWord === word) return;
    var rect = t.getBoundingClientRect();
    var x = rect.left;
    var y = rect.bottom;
    hoverTimer = setTimeout(function () {
      showWord(word, parseInt(t.dataset.s, 10), x, y);
    }, 200);
  }

  function onDocMouseOut(e) {
    var t = e.target;
    if (!t || !t.classList || !t.classList.contains('gs-w')) return;
    clearTimeout(hoverTimer);
    if (pinned) return;
    hideTimer = setTimeout(function () { hidePop(); }, 220);
  }

  function onDocClick(e) {
    var t = e.target;
    if (t && t.classList && t.classList.contains('gs-w')) {
      var word = t.dataset.w;
      if (!word) return;
      pinned = true;
      var rect = t.getBoundingClientRect();
      showWord(word, parseInt(t.dataset.s, 10), rect.left, rect.bottom);
      return;
    }
    var btn = t && t.closest ? t.closest('.gs-pop button') : null;
    if (btn) {
      var act = btn.dataset.gs;
      if (act === 'say') speak(currentWord);
      if (act === 'open') {
        if (window.Vocab && typeof window.Vocab.openWord === 'function') window.Vocab.openWord(currentWord);
        else window.open('https://dict.youdao.com/result?word=' + encodeURIComponent(currentWord) + '&lang=en', '_blank');
      }
      if (act === 'add') {
        var d = MEM[currentWord] || {};
        fetch('/api/vocab', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            word: currentWord,
            phonetic: d.phonetic_uk || d.phonetic_us || '',
            meaning: (d.senses || [])[0] || '',
            source_pid: state.activeId || '',
            source_text: ''
          })
        }).then(function (r) { return r.json(); }).then(function () {
          btn.textContent = '已加入';
          btn.disabled = true;
          if (typeof showToast === 'function') showToast('已加入生词本：' + currentWord);
        }).catch(function () {
          btn.textContent = '加入失败';
        });
      }
      return;
    }
    if (pop && pop.style.display === 'block' && !pop.contains(t)) hidePop();
  }

  var saveTimer = null;
  function touchState() {
    // 浏览器才是状态的主写者：翻好的中文要立刻进 state 并存盘，否则刷新就丢
    if (typeof saveState !== 'function') return;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(function () {
      try { saveState(); } catch (e) {}
    }, 900);
  }

  function onRender(passage) {
    if (!passage) return;
    // 只挂占位提示，不自动整篇翻译：一篇几百句，逐句请求会把翻译源打爆
    var boxes = document.querySelectorAll('.gs-cn[data-idx]');
    for (var i = 0; i < boxes.length; i++) {
      var b = boxes[i];
      if (b.dataset.filled === '1' || b.textContent.trim()) continue;
      b.classList.add('ph');
      b.textContent = '点这句里的单词看释义，或点这里翻整句（也可用「一键翻译本篇」）';
    }
  }

  function onDocClickSentence(e) {
    var t = e.target;
    if (!t || !t.classList || !t.classList.contains('gs-cn')) return;
    if (t.dataset.filled === '1') return;
    t.classList.remove('ph');
    ensureSentenceCn(parseInt(t.dataset.idx, 10));
  }

  injectStyle();
  document.addEventListener('mouseover', onDocMouseOver, true);
  document.addEventListener('mouseout', onDocMouseOut, true);
  document.addEventListener('click', onDocClick, true);
  document.addEventListener('click', onDocClickSentence, true);
  document.addEventListener('scroll', function () { if (!pinned) hidePop(); }, true);

  window.Gloss = { wrap: wrap, onRender: onRender, fillAll: translateAll, translateAll: translateAll, refreshCn: refreshCn,
                   ensureSentenceCn: ensureSentenceCn, hide: hidePop, lookup: lookup, _batch: batch };
})();
