# 开发进度（AI 协作留痕）

> 规则：每完成一个功能追加一条记录，写清「改了什么 / 动了哪些文件 / 怎么验收 / 还剩什么」。
> 每次改动对应一个独立 commit，提交信息用中文描述功能。

## 一、进度总表

| # | 功能 | 状态 | 主要文件 |
|---|------|------|----------|
| 1 | 文本对齐内核（听写判定重构，可识别拼错/写错/漏弱读词） | ✅ 已完成 | `static/align.js`、`static/index.html`、`tests/align.test.js` |
| 2 | 逐句默写（背完凭记忆整句默写，含完成度判定） | ⬜ 待做 | 待定 |
| 3 | 听写错因沉淀（错词本 + 薄弱句回灌艾宾浩斯） | ⬜ 待做 | 待定 |
| 4 | 同速复述量化（时长比 / WPM / 停顿） | ⬜ 待做 | 待定 |
| 5 | band 维度折算与证据链 | ⬜ 待做 | 待定 |

## 二、变更记录

### 2026-12-06 · #1 文本对齐内核

**发现的问题**
原 `computeWordDiff()` 用的是最长公共子序列（LCS），只能给出 `ok / miss / extra` 三种结果。写错一个词时，它会被同时算成「漏一个 + 多一个」，**同一处错误扣两遍分**，正确率被低估；而且分不清「拼错（recieve）」和「写成了别的词（dog）」，也没法区分「漏掉 the 这种弱读功能词」和「漏掉实词」。

**这次做了什么**
1. 新增 `static/align.js`（零依赖，普通 `<script>` 即可引入，同时兼容 CommonJS 供测试）：
   - `analyze()`：规范化 + 保留原始大小写的显示文本；缩写展开（don't → do not，40 条）、数字转英文（3 → three、3.5 → three point five）、连字符拆分、弯引号统一、去标点。
   - `alignTokens()`：Levenshtein 动态规划 + 回溯，输出 `ok / sub / miss / extra` 四类操作。
   - `classify()`：把错误分成五类 —— `spelling`（编辑距离 ≤2）、`wrongWord`、`missing`（实词漏写）、`weak`（漏掉功能词，多为连读/弱读）、`extra`（多写）。
   - `diffText()`：返回 `result / accuracy / wer / orderConsistency / exact / counts`。
   - `diffSentences()`：多句汇总，给「句准确率（整句全对才计）」与「词准确率」。
2. 改 `static/index.html`：
   - `computeWordDiff()` 改为调用 `AlignCore.diffText()`，**返回结构保持 `{ result, accuracy }` 不变**，旧调用处无需改动；`legacyWordDiff()` 保留为兜底（align.js 未加载时仍可用）。
   - 红笔批改新增橙色「拼错/写错」样式 `.diff-sub`，鼠标悬停显示「你写的是：xxx」。
   - 结果框新增一行错因说明（漏写实词 / 漏弱读词 / 拼错 / 写成别的词 / 多写 + 语序提醒）。
   - 页面底部引入 `<script src="/static/align.js"></script>`。
3. 新增 `tests/align.test.js`（Node 内置测试运行器，13 条用例）。

**验收**
```
node --test tests/align.test.js   # 13 passed
python3 -m pytest -q              # 5 passed（原有 smoke 测试未被破坏）
```
- 完全相同 → 100%；大小写/标点差异 → 仍 100%。
- `recieve` vs `receive` → 判为 `spelling`，只扣一次分（4 词错 1 个 = 75%）。
- `don't` vs `do not`、`3` vs `three`、`well-known` vs `well known` → 判为完全正确。
- 漏 `the` → `weak`；漏 `new` → `missing`；多一个词 → `extra`；`cat→dog` → `wrongWord`。

**自测中发现并修掉的瑕疵**
第一次在真实页面上跑批改时，"少写两个 the" 被误报成"语序与原句不一致"——原因是语序一致性的分母用了原文词数，少词必然拉低比值。已改为以"两句话共有的词数"为分母（`commonTokenCount`），并补了回归用例（漏词不得触发语序告警）。

**遗留 / 下一步**
- 默认键盘输入、句子级时间轴均未触碰，原有功能全部保留。
- 这套内核接下来会被 #2 逐句默写、#4 同速复述直接复用，不再各写一套比对。
- 尚未做的：把每次批改结果写入持久化（错词本 / 历史正确率曲线），留给 #3。
