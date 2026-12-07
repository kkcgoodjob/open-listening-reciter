/*!
 * keywords.js — 复述关键词卡：从一句话里抽「主谓宾」骨架（零依赖 UMD）
 *
 * 浏览器挂 window.Keywords，Node 下 require 供测试。
 * 不追求语言学正确，只求给复述者的钩子够硬：谁 + 干了什么 + 对谁/什么。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Keywords = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // 常见谓语动词（原形 + 高频变形直接收进来，省得靠后缀猜错）
  var VERBS = ('abandon accept achieve add admit affect agree allow answer appear apply argue arrive ask avoid ' +
    'become begin believe belong bring build buy call carry cause change choose claim come compare complain ' +
    'complete consider continue create cut decide decline decrease deliver demand describe develop die ' +
    'disagree discover discuss do draw drive drop earn eat encourage enjoy establish expect explain fail fall ' +
    'feel fight fill find finish focus follow forget gain get give go grow guess happen hate have hear help ' +
    'hold hope identify ignore improve include increase indicate influence inform invest keep know lack land ' +
    'lead learn leave let like limit live look lose love maintain make manage matter mean meet mention mind ' +
    'miss move need notice offer open pay perform place plan play point prefer prepare present prevent produce ' +
    'promise protect prove provide publish pull push put raise reach read realize receive reduce refuse regard ' +
    'remain remember remove repeat replace report require respond result return reveal rise run say see seek ' +
    'seem sell send serve set share show sit solve speak spend stand start stay stop study suggest support ' +
    'suppose take talk teach tell tend think touch treat try turn understand use value wait walk want watch ' +
    'wear win wish wonder work worry write').split(' ').reduce(function (acc, w) {
    acc[w] = 1;
    acc[w + 's'] = 1;
    acc[w + 'ed'] = 1;
    acc[w + 'd'] = 1;
    acc[w + 'ing'] = 1;
    if (/e$/.test(w)) acc[w.slice(0, -1) + 'ing'] = 1;
    return acc;
  }, {});

  // 不规则变形
  ('was were been being had did went gone made took taken got gotten gave given found thought told became ' +
    'came came said seen saw knew known grew grown held kept led left meant met paid put ran said sold sent ' +
    'set showed shown spent stood understood won wrote written brought bought chose chosen drove driven ate ' +
    'eaten fell fallen felt fought forgot forgotten heard lost rose risen ran').split(' ').forEach(function (w) {
    if (w) VERBS[w] = 1;
  });

  var AUX = ('is are was were be been being am do does did has have had will would shall should can could may ' +
    'might must').split(' ').reduce(function (a, w) { a[w] = 1; return a; }, {});

  var DET = ('a an the this that these those my your his her its our their some any no every each all both ' +
    'either neither another much many more most few little several such').split(' ').reduce(function (a, w) {
    a[w] = 1; return a;
  }, {});

  // 遇到这些词，宾语部分就到此为止（从属结构另算）
  var BOUNDARY = ('of in on at for from by with about into over after before than as because although though ' +
    'while when if that which who whom whose where why how and but or so to').split(' ').reduce(function (a, w) {
    a[w] = 1; return a;
  }, {});

  function clean(w) {
    return String(w || '').replace(/^[^A-Za-z']+|[^A-Za-z']+$/g, '');
  }

  function norm(w) {
    return clean(w).toLowerCase();
  }

  function isVerb(w) {
    var n = norm(w);
    if (!n || n.length < 2) return false;
    if (VERBS[n]) return true;
    if (DET[n] || AUX[n] || BOUNDARY[n]) return false;
    if (n.length < 5) return false;
    return /(ed|ing|ise|ize|ify|ate)$/.test(n);
  }

  function isAux(w) { return !!AUX[norm(w)]; }
  function isBe(w) { return /^(is|are|was|were|am|be|been|being)$/.test(norm(w)); }
  /** 像形容词就能当表语：-ful/-ous/-ive/-able/-ible/-al/-ant/-ent/-y/-ed/-ing */
  function isAdjLike(w) {
    var n = norm(w);
    if (!n || n.length < 3) return false;
    if (DET[n] || AUX[n] || BOUNDARY[n]) return false;
    return /(ful|ous|ive|able|ible|al|ant|ent|ary|ory|ic|y|ed|ing|less|ish|ese)$/.test(n);
  }
  function isDet(w) { return !!DET[norm(w)]; }
  function isBoundary(w) { return !!BOUNDARY[norm(w)]; }

  /**
   * 抽主谓宾。
   * @param {string} sentence
   * @returns {{subject:string, verb:string, object:string, tokens:string[], hasVerb:boolean}}
   */
  function svo(sentence) {
    var tokens = String(sentence || '').trim().split(/\s+/).filter(function (w) { return clean(w); });
    var out = { subject: '', verb: '', object: '', tokens: tokens, hasVerb: false };
    if (!tokens.length) return out;

    // 1) 找主干动词：优先实义动词；只有助动词时（The film is interesting）退而求其次
    var verbAt = -1, auxOnly = false;
    // 先看"系动词 + 表语"（were reluctant / is interesting），这种谓语不能只取 were
    for (var b = 1; b < tokens.length - 0; b++) {
      if (isBe(tokens[b]) && tokens[b + 1] && isAdjLike(tokens[b + 1])) { verbAt = b; auxOnly = true; break; }
    }
    if (verbAt === -1) {
      for (var i = 1; i < tokens.length; i++) {
        if (isVerb(tokens[i]) && !isAux(tokens[i])) { verbAt = i; break; }
      }
    }
    if (verbAt === -1) {
      for (var j = 1; j < tokens.length; j++) {
        if (isAux(tokens[j])) { verbAt = j; auxOnly = true; break; }
      }
    }
    if (verbAt === -1) {
      out.subject = tokens.filter(function (w) { return !isDet(w); }).slice(0, 3).join(' ');
      return out;
    }
    out.hasVerb = true;

    // 2) 主语：动词之前、到第一个介词/连词为止的实词；没有实词就用原样
    var subjectTokens = [];
    for (var a = 0; a < verbAt; a++) {
      if (isBoundary(tokens[a]) || isAux(tokens[a])) break;
      subjectTokens.push(tokens[a]);
    }
    var subj = subjectTokens.slice();
    while (subj.length > 3) subj.pop();
    var contentOnly = subj.filter(function (w) { return !isDet(w); });
    out.subject = (contentOnly.length ? subj : subjectTokens).slice(0, 3).join(' ');

    // 3) 谓语：往前带助动词链；系动词后面跟形容词/名词的，一并算进谓语
    var vStart = verbAt;
    while (vStart - 1 >= 0 && isAux(tokens[vStart - 1])) vStart -= 1;
    var vEnd = verbAt;
    var beForm = /^(is|are|was|were|am|be|been|being)$/.test(norm(tokens[verbAt]));
    if ((auxOnly || beForm) && tokens[vEnd + 1] && !isBoundary(tokens[vEnd + 1]) && !isDet(tokens[vEnd + 1])
        && (!isVerb(tokens[vEnd + 1]) || isAdjLike(tokens[vEnd + 1]))) {
      vEnd += 1;
    }
    var verbParts = tokens.slice(vStart, vEnd + 1);

    // 4) 宾语：动词之后；遇到"to + 动词"算进谓语（were reluctant to admit），
    //    遇到其它介词/连词，或再来一个动词，就在那里收住
    var obj = [];
    for (var k = vEnd + 1; k < tokens.length; k++) {
      var w = tokens[k], n = norm(w);
      if (!n) continue;
      if (n === 'to' && !obj.length && tokens[k + 1] && isVerb(tokens[k + 1])) {
        verbParts.push(w, tokens[k + 1]);
        k += 1;
        continue;
      }
      if (isBoundary(w)) {
        if (obj.length || verbParts.length > 1) break;
        continue;
      }
      if (/ing$/.test(n) && !obj.length && /(be|been|being|is|are|was|were|am)$/.test(norm(verbParts[verbParts.length - 1]))) {
        verbParts.push(w);
        continue;
      }
      if (isVerb(w) && !/ing$/.test(n) && !obj.length) {
        verbParts.push(w);
        continue;
      }
      if (isDet(w) || isAux(w)) {
        if (obj.length) break;
        continue;
      }
      if (obj.length >= 3) break;
      obj.push(w);
    }
    out.verb = verbParts.join(' ').replace(/[.,;:!?]+$/, '');
    out.object = obj.join(' ').replace(/[.,;:!?]+$/, '');
    return out;
  }

  /** 一句话的"可背钩子"：主谓宾 + 词数，给提示面板直接用 */
  function digest(sentence) {
    var r = svo(sentence);
    var words = String(sentence || '').trim().split(/\s+/).filter(Boolean).length;
    return {
      subject: r.subject,
      verb: r.verb,
      object: r.object,
      hasVerb: r.hasVerb,
      words: words,
      short: [r.subject, r.verb, r.object].filter(Boolean).join(' · ')
    };
  }

  return { svo: svo, digest: digest, isVerb: isVerb, VERBS: VERBS };
});
