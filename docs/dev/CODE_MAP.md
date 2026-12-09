# 功能—代码地图（CODE_MAP）

这份文档的作用只有一个：**想改某个功能时，三秒内知道该动哪个文件的哪一段**。

规矩（每次改功能都要遵守）：

1. 改完功能，先更新本文件里对应的那一行（功能 → 文件 → 函数/行号 → 状态），再写 `PROGRESS.md` 和 `CHANGELOG.md`，最后提交。三者缺一，下次就找不到。
2. 行号是「当前 commit 的近似值」，用来缩小范围，不作为精确定位依据；**函数名才是稳定锚点**。大改后顺手把行号刷新一遍。
3. 状态图例：`在用` / `实验`（有开关或只在特定模式生效）/ `废`（确认无用，可删）/ `存疑`（疑似无用但其实有坑，删之前先看备注）。
4. 新增功能必须在本文件注册；**如果新写的东西和这里某一项重叠，先合并再写，不要出现两套**（逐句默写就是这么被回退的）。

最后同步：commit（本次「前端页面级测试 + 三个真 bug 修复」）。文件总量：后端 2186 行，前端 `index.html` 约 4315 行 + 6 个内核模块 2036 行。

---

## 0. 本轮新增（真题库 / 星图 / 音素）

| 功能 | 文件 | 稳定锚点 | 状态 |
|---|---|---|---|
| 真题导入与批改（后端） | `backend/exam.py` | `parse_any` / `parse_json_text` / `parse_csv_text` / `normalize_question` / `normalize_set` / `template_payload` | 在用 |
| 真题端点 | `backend/main.py` | `GET /api/exam/template`、`POST /api/exam/parse`（`ExamParseRequest`） | 在用 |
| 真题库 UI | `static/index.html` | `openExamBank` / `renderExamList` / `importExamText` / `examFromPassage` / `startExam` / `renderExamQuestion` / `submitExamAnswer` / `nextExamQuestion` / `finishExam` / `playExamSentence` / `bindExam` | 在用 |
| 音素（后端） | `backend/phoneme.py` | `word_info` / `sentence_report` / `_to_ipa` / `_rule_g2p` / `_hints_for` | 在用 |
| 音素端点 | `backend/main.py` | `GET /api/phoneme`、`POST /api/phoneme/sentence`（`PhonemeSentenceRequest`） | 在用 |
| 音素 UI | `static/index.html` | `fetchPhoneme` / `showPhonemeForCurrent` / `loadFlashIpa` / `annotateAsrPhonemes` / `bindPhoneme` | 在用 |
| 星图内核 | `static/star.js` | `layout` / `rotate` / `project`（`zc = dist - z`）/ `hitTest` / `color` | 在用 |
| 星图 UI | `static/index.html` | `starPoints` / `openStarMap` / `bindStarInteractions` / `starLoop` / `closeStarMap` | 在用 |
| 复述提示脚手架 | `static/index.html` | `hintContent` / `renderHintPanel` / `skeletonOf` / `bindHints`（`state.hintLevel` / `state.hintUse`） | 在用 |
| 自动留白 | `static/index.html` | `scheduleAutoGap` / `cancelAutoGap` / `paintAutoGapButton`（`state.autoGap`，`AUTO_GAP_STEPS`） | 在用 |
| 多 take 回听 | `static/index.html` | `pushTake` / `renderTakes` / `markTakeScore`（`sessionRecordings[key].takes`） | 在用 |
| 音频库存 / 清理 | `backend/main.py` | `audio_inventory` / `audio_prune` / `audio_refetch`、`_audio_ref_map` / `_passages_from_state` | 在用 |
| 素材库编辑与分类 | `static/index.html` | `openPassageEdit` / `refreshEditAudioStatus` / `ensureEditableCopy` / `deletePassageById`；`paintCategoryChips` / `createCategory` / `deleteCategory` | 在用 |
| 音频缓存 UI | `static/index.html` | `loadAudioInventory` / `isAudioMissing` / `renderAudioCache` / `pruneAudio`、`saveStateNow` | 在用 |
| 素材库搜索 / 批量 | `static/index.html` | `libraryQuery`、`toggleBatchMode` / `toggleBatchPick` / `batchMoveToCategory` / `batchDeletePassages`、`paintBatchBar` | 在用 |
| 缓存保留策略 | `backend/main.py`、`static/index.html` | `AudioPruneRequest.older_than_days`、`pruneAudio(names, orphans, days)`、`selKeepDays` | 在用 |
| 写作体检 | `static/writing.js`、`static/index.html` | `WritingCoach.analyze` / `toMarkdown`；`runEssayAnalyze` / `renderEssayResult` | 在用 |
| 批量归档 | `static/index.html` | `archiveMetaFor`、`batchArchivePassages` | 在用 |
| 写作历史 / 对比 | `static/writing.js`、`static/index.html` | `compare`；`recordEssay` / `renderEssayHistory` / `compareEssays` / `loadEssayIntoEditor` / `deleteEssayRecord` | 在用 |
| AI 增强 / 写作批改 | `backend/ai.py`、`backend/main.py`、`static/index.html` | `status` / `save_config` / `chat` / `review_essay` / `entitlement`；`loadAiReviewStatus` / `runEssayAi` / `renderEssayAi` / `recordEssayAI` | 在用 |
| 生词本三色 | `static/index.html` | `loadVocab` / `renderVocab` / `vocabStateOf` / `refreshVocabBadge`（徽标 `#vocabBadge`，评分走 `POST /api/vocab/review`） | 在用 |
| 脱稿率 | `static/report.js` | `buildReport` 的 `stats.hintFree` / `hintFreeRate`、`toMarkdown` 的「提示」列 | 在用 |
| 全局搜索 | `static/index.html` | `renderGlobalSearch` / `openGlobalSearch` / `jumpFromGlobalSearch`（入口 `#btnGlobalSearch`，Ctrl/Cmd+K） | 在用 |
| 考试倒计时 | `static/index.html` | `examDaysLeft` / `paintExamCountdown`（`state.examDate`，顶栏 `#examCountdown`） | 在用 |
| 本篇高频词 | `static/index.html` | `passageKeywords` / `renderKeywords` / `addKeywordToVocab`（`POST /api/vocab`） | 在用 |
| 生词本导出 | `static/index.html` | `vocabCSV` / `exportVocabCSV`；Markdown 分支在 `#btnExportVocabMd` 监听里 | 在用 |
| 学习周报 | `static/index.html` | `weeklyReport` / `exportWeeklyReport` / `downloadText`（入口 `#btnWeeklyReport`） | 在用 |
| 写作按题目分组 | `static/index.html` | `essayTaskFilter` / `renderEssayHistory`（`#essayHistoryFilter`，分组标题用 `ESSAY_TASK_LABEL`） | 在用 |
| 词级 diff | `static/writing.js`、`static/index.html` | `wordDiff` / `wordTokens` / `joinTokens`；对比面板 `compareEssays` 里渲染 `del` / `ins` | 在用 |
| 真题库做题统计 | `static/index.html` | `examStats`（累计次数/题量/正确率）；`renderExamList` 里 `#examStatsLine` 与每套「近 N 次」 | 在用 |
| 生词本按篇目筛选 | `static/index.html` | `vocabSource` / `renderVocab`（`#vocabSourceFilter`，按 `source_pid` 对照 `getAllPassages()`） | 在用 |
| 真题库 7 天趋势 | `static/index.html` | `renderExamTrend`（`examStats().days`，`#examTrend`） | 在用 |
| 生词本批量改状态 | `static/index.html` | `vocabPicked` / `gradeVocabPicked` / `updateVocabPickedUI`（`POST /api/vocab/review`） | 在用 |
| 写作历史导出整包 | `static/index.html` | `#btnEssayExportAll` 监听（Markdown 由 `downloadText` 落盘） | 在用 |
| 素材库排序 | `static/index.html` | `librarySort` / `passageLastAt` / `renderPassageList`（`#librarySort`） | 在用 |
| 搜索入口布局 | `static/index.html` | `#btnGlobalSearch`（侧栏顶部，`#sidebarCol`）/ `#btnGlobalSearchMobile`（`lg:hidden` 顶栏图标）/ `openGlobalSearch` 自动聚焦 | 在用 |
| 八段复习曲线 | `static/review.js`、`static/index.html` | `EBBINGHAUS_DAYS`（`[0.25,1,2,4,7,14,28]`）/ `STAGE_LABELS` / `intervalText` / `stageLabel` / `statusText`；界面侧 `passageReviewText` / `migrateReviewSchedules`（`EBBINGHAUS_DAYS` 与 `EBB_DAYS` 同源） | 在用 |
| 距下一档差什么 | `static/report.js`、`static/index.html` | `bandGaps(stats)`（`buildReport` 返回 `gaps`，`toMarkdown` 第四节）；渲染 `gapBlock`（`#reportGaps`） | 在用 |
| 点词跳播（词级时间） | `backend/main.py`、`static/index.html` | `transcribe_file_with_words`（`POST /api/audio/asr` 多返回 `words[]`）；`playClip` / `findAsrWord` / `playUserWord` / `bindAsrCompare`（chip `[data-asr-word]`） | 在用 |
| 录音取源（防旧录音） | `static/index.html` | `recordingSource` / `latestTake`（`sessionRecordings`）；`paintRecordingRow` / `currentRecordingUrl` / `compareRecordingAsr` / `playUserWord` 全部走它 | 在用 |
| 双轨波形 / 延迟量化 | `static/waveform.js`、`static/index.html` | `envelope` / `onsetMs` / `offsetMs` / `compare`；`decodePcm` / `paintWave` / `renderDualWave` / `bindDualWave`（按钮 `.btn-dual-wave`，画布 `#waveRef` `#waveMine`，文案 `#dualWaveText`） | 在用 |
| 精读三色 / 已知词计数 | `static/index.html` | `vocabIndex` / `indexVocab` / `paintWordStatus`（`.gs-w.ws-new / ws-learning / ws-known`）/ `paintWordCounts`（`#wordStatusLegend`、`#wsNew/#wsLearning/#wsKnown`）/ `loadVocabIndex` | 在用 |
| 后端连接重试 | `static/index.html`、`desktop_launcher.py` | `probeBackend` / `scheduleBackendRetry` / `#btnRetryBackend`、`#backendOfflineBanner`；`pick_port` / `is_our_app` / `alert` / `open_browser_when_ready` | 在用 |

口径提醒：音素给的是**目标读音**（cmudict 优先、规则兜底，`source` 字段可区分），不是对录音的音素识别；真题库**不内置任何题**，只提供导入与批改流程。

---

## 1. 运行链路

```
双击 IELTSRecite.exe（打包版）        或   start.bat（源码版）
        │                                     │
        └── desktop_launcher.py ──────────────┘
              ├─ 决定数据目录  APP_DIR/data  （可用 config.json / IELTS_DATA_DIR 改）
              ├─ 注入 libs/ 到 sys.path + DLL 目录（faster-whisper 这类可选组件）
              ├─ 起 uvicorn  backend.main:app  @ 127.0.0.1:8000
              └─ 等 /api/health 通 → 打开默认浏览器
                        │
                 static/index.html（单页，样式+主逻辑全内联）
                        └─ 末尾按顺序加载  align.js → speech.js → vocab.js → gloss.js → review.js → report.js → star.js
                           状态 state（约 40 个字段）通过 /api/state 整包存进 SQLite kv_store
```

- `desktop_launcher.py:19-38` — `FROZEN / BUNDLE_DIR / APP_DIR / DATA_DIR / LIBS_DIR` 全部路径来源，改目录结构先看这里。
- `desktop_launcher.py:132-150` — `--pip install --target <libs>`：把 exe 自己当解释器跑 pip，这是「便携版能装 Whisper」的全部秘密。
- `static/index.html:931` — `ENABLE_BACKEND_API`（关掉就是纯前端预览版，很多能力会退化）。
- `static/index.html:949` — `STORAGE_KEY = 'swj_ielts_recite_v3_pro'`（localStorage 兜底副本的键）。

---

## 2. 目录速览

| 路径 | 行数 | 干什么 |
| --- | --- | --- |
| `backend/main.py` | 2186 | 唯一后端文件：接口 + 内核 + SQLite + 代理 + 翻译 + Whisper |
| `static/index.html` | 4289 | 唯一页面：结构 + 样式 + 全部交互逻辑 |
| `static/align.js` | 308 | 听写批改内核（对齐/错因分类/漏虚词） |
| `static/speech.js` | 293 | 录音能量分析（复述量化 / FC 折算 / 时间轴 / 录音清理） |
| `static/report.js` | 499 | 自检报告（单篇 + 跨篇汇总 + Markdown 导出） |
| `static/review.js` | 119 | 句子级艾宾浩斯排期 |
| `static/vocab.js` | 547 | 词汇工作台（词典面板、生词本、复习） |
| `static/gloss.js` | 460 | 正文划词/句译（悬停取词、整篇翻译、行内译文） |
| `desktop_launcher.py` | 196 | 桌面入口 / 装组件 / 起服务 |
| `start.bat` / `build_app.bat` / `make_wheels.bat` | 64 / 57 / 39 | 源码启动 / 打包 / 生成离线 wheels |
| `tests/*.test.js` | 579 | 四个内核的 Node 单测（59 条） |
| `tests/ui.test.js` + `tests/helpers/page.js` | 300 左右 | 页面级测试（11 条）：把 index.html 跑在 jsdom 里点按钮，验渲染与交互 |
| `tests/test_smoke.py` | 65 | 后端冒烟（5 条） |

---

## 3. 后端接口表（`backend/main.py`）

### 3.1 状态与设置

| 功能 | 路由 | 处理函数 | 行号 | 状态 |
| --- | --- | --- | --- | --- |
| 首页 | `GET /` | `serve_index` | 810 | 在用 |
| 健康检查（前端据此判断在线/离线） | `GET /api/health` | `health_check` | 817 | 在用 |
| 读设置 | `GET /api/settings` | `get_settings` | 882 | 在用 |
| 写设置（数据目录/代理/翻译/录音策略） | `POST /api/settings` | `update_settings` | 954 | 在用 |
| 网络与代理探测 | `GET /api/net/status` | `net_status` | 908 | 在用 |
| 读全量进度 | `GET /api/state` | `get_state` | 2130 | 在用 |
| 写全量进度 | `POST /api/state` | `put_state` | 2139 | 在用 |

### 3.2 Whisper（可选组件）

| 功能 | 路由 | 处理函数 | 行号 | 状态 |
| --- | --- | --- | --- | --- |
| 组件状态（已装？多大？可否离线装） | `GET /api/whisper/status` | `whisper_status` | 1089 | 在用 |
| 一键安装 / 升级 | `POST /api/whisper/install` | `whisper_install` | 1119 | 在用 |
| 依赖是否可 import | — | `_whisper_importable` | 1027 | 在用 |
| 组 pip 命令（frozen 走 exe 自举） | — | `_pip_cmd` | 1040 | 在用 |
| 后台线程装包 + 写日志 | — | `_run_whisper_install` | 1047 | 在用 |
| 模型缓存（懒加载，进程内单例） | — | `get_whisper_model` | 673 | 在用 |
| av 版本兼容性闸门（<19） | — | `_ensure_whisper_deps` | 710 | 在用 |
| 音频 → 逐句带时间戳 | — | `transcribe_audio_to_sentences` | 728 | 在用 |

### 3.3 缓存任务（拉取中心）

后台线程下载音频 → 转写 → 写进素材库；支持暂停/继续/取消，页面关掉也继续跑。

| 功能 | 路由 / 函数 | 位置 | 状态 |
| --- | --- | --- | --- |
| 任务列表（前端 1.5s 轮询这个） | `GET /api/cache/jobs` | `cache_jobs` | 在用 |
| 开始缓存一集 | `POST /api/cache/start` | `cache_start` | 在用 |
| 暂停（只在下载阶段有效） | `POST /api/cache/pause` | `cache_pause` | 在用 |
| 继续 | `POST /api/cache/resume` | `cache_resume` | 在用 |
| 停止并删除文件 / 移除记录 | `POST /api/cache/cancel` | `cache_cancel` | 在用 |
| 任务线程主体 | — | `_run_cache_job` | 在用 |
| 带进度/暂停/续传的下载 | — | `_download_with_progress` | 在用 |
| 转写阶段进度估算（渐近值） | — | `_tick_progress` | 在用 |
| 转写 / 网页稿 / 摘要兜底 | — | `_transcribe_for_job` | 在用 |
| 把篇目写进库（页面关着也生效） | — | `_merge_passage_into_state` | 在用 |
| 任务对外字段裁剪 | — | `_public_job` | 在用 |
| 结束超过 1 小时的记录清理 | — | `_prune_cache_jobs` | 在用 |

进度口径：下载段 0–68%（真实字节数 / Content-Length），转写段 68–95%（按耗时渐近估算），写入库 97%，完成 100%。

### 3.4 素材导入与音频

| 功能 | 路由 | 处理函数 | 行号 | 状态 |
| --- | --- | --- | --- | --- |
| 内置官方源列表 | `GET /api/sources` | `get_sources` | 849 | 在用 |
| RSS 抓取（BBC 等） | `POST /api/rss/fetch` | `fetch_rss` | 1952 | 在用 |
| 导入单集（网页/音频链接，含转写） | `POST /api/episodes/import` | `import_episode` | 2018 | 在用 |
| 缓存音频转文字 | `POST /api/audio/transcribe` | `transcribe_cached_audio` | 1996 | 在用 |
| 上传录音/音频 | `POST /api/audio/upload` | `upload_audio` | 2075 | 在用 |
| 转写用户录音（只出文本，给词级对照用） | `POST /api/audio/asr` | `transcribe_user_recording` / `transcribe_file_to_text` | — | 在用 |
| 取音频文件 | `GET /audio/{filename}` | `serve_audio` | 2111 | 在用 |
| 删音频文件 | `DELETE /api/audio/{filename}` | `delete_audio` | 2120 | 在用 |
| 网页正文/字幕抓取 | — | `try_scrape_transcript` | 634 | 在用 |
| 下载远端音频 | — | `download_audio` | 757 | 在用 |
| URL 猜扩展名 | — | `_guess_ext` | 750 | 在用 |

### 3.5 句子切分（决定「一句」的边界，影响所有逐句功能）

> 最小句长（2026-12-06 起）：**一句至少 5 个词**（`MIN_SENTENCE_WORDS=5`）。不足 5 词的碎片由 `merge_short_sentences()` 并进相邻句；前端 `mergeShortSentences()` 同口径（文本导入、字幕导入都走它）。

> 时间轴口径（2026-12-06 起）：转写开 `word_timestamps=True`，由 `sentences_from_words()` 按词尾标点拼句并留白（`PAD_HEAD=0.18` / `PAD_TAIL=0.30`）；前一句 `end` 不超过后一句首词起点。段级 `merge_segments_into_sentences()` 只在模型没给词级时间时兜底。

| 功能 | 函数 | 行号 | 备注 |
| --- | --- | --- | --- |
| 文本切句 | `split_into_sentences` | 571 | 缩写保护表 `_ABBREV` 在 560 附近；小数点保护 `_protect_multi_dot_token` 560 |
| Whisper 片段合并成句 | `merge_segments_into_sentences` | 593 | 按标点+时长合并，改时间轴精度看这里 |

### 3.6 词典 / 生词本 / 词汇

| 功能 | 路由 | 处理函数 | 行号 | 状态 |
| --- | --- | --- | --- | --- |
| 查词（缓存优先，可强制刷新） | `GET /api/dict/{word}` | `dict_lookup` | 1245 | 在用 |
| 扫描生词（按 Zipf 低频） | `GET /api/words/scan` | `scan_words` | 1299 | 在用 |
| 生词本列表 | `GET /api/vocab` | `vocab_list` | 1339 | 在用 |
| 加词 | `POST /api/vocab` | `vocab_add` | 1385 | 在用 |
| 删词 | `DELETE /api/vocab/{word}` | `vocab_delete` | 1407 | 在用 |
| SM-2 复习打分 | `POST /api/vocab/review` | `vocab_review` | 1421 | 在用 |
| 词汇统计 | `GET /api/dict-stats` | `dict_stats` | 1462 | 在用 |
| 词频/难度分级 | — | `_freq_table` / `_zipf` / `_freq_band` | 1136 / 1146 / 1165 | 在用 |
| 有道解析与抓取 | — | `_parse_youdao` / `_fetch_youdao` | 1177 / 1218 | 在用 |
| 语料例句 | — | `_corpus_hits` | 1226 | 在用 |

### 3.7 翻译（句子 / 整篇）

| 功能 | 路由 | 处理函数 | 行号 | 状态 |
| --- | --- | --- | --- | --- |
| 批量翻译 | `POST /api/translate` | `translate_texts` | 1772 | 在用 |
| 引擎清单（含是否已配置） | `GET /api/translate/engines` | `translate_engines` | 1782 | 在用 |
| 厂商预设（百炼/DeepSeek 等） | `GET /api/translate/presets` | `translate_presets` | 1826 | 在用 |
| 本地 Ollama 模型 | `GET /api/ollama/models` | `ollama_models` | 1850 | 在用 |
| 连通性测试 | `POST /api/translate/test` | `translate_test` | 1874 | 在用 |
| 整篇翻译（分段+落库） | `POST /api/passage/translate` | `translate_passage` | 1894 | 在用 |
| 翻译编排（AI 批量 / 机器兜底） | — | `_translate_many` / `_translate_one` | 1723 / 1670 | 在用 |
| AI 品牌分发 | — | `_mt_ai_batch` / `_ai_batch_split` / `_parse_json_array` | 1591 / 1578 / 1524 | 在用 |
| 机器翻译通道 | — | `_mt_baidu` / `_mt_google` / `_mt_mymemory` | 1636 / 1649 / 1658 | 在用 |
| 译文缓存 | — | `_trans_cached` / `_trans_store` | 1486 / 1492 | 在用 |
| 识别用户填的是哪家 | — | `_ai_cfg` | 1501 | 在用 |

### 3.8 基础设施

| 功能 | 函数 | 行号 | 备注 |
| --- | --- | --- | --- |
| 建表 | `init_db` | 487 | 4 张表见第 4 节 |
| 数据目录解析（env > config.json > data/） | `_resolve_data_dir` | 176 | 换盘靠它，前端「保存」调 `/api/settings` |
| 新目录播种旧数据 | `_seed_new_data_dir` | 184 | 换目录时复制进度与音频 |
| 代理探测与解析 | `_env_proxy` / `_registry_proxy` / `_port_alive` / `_proxy_candidates` / `_resolve_proxy` | 76–157 | 墙内下载模型依赖这套 |
| httpx 客户端工厂 | `_http_client` | 158 | 统一超时/重定向/代理 |
| libs 注入 | `_ensure_libs_on_path` | 219 | 与 launcher 的注入互为兜底 |

请求体模型：`FetchRSSRequest`(784)、`ImportEpisodeRequest`(789)、`TranscribeRequest`(800)、`StatePayload`(805)、`SettingsPayload`(861)、`TranslatePayload`(872)、`PassageTranslatePayload`(876)、`VocabAdd`(1376)、`ReviewReq`(1416)、`TranslateTestPayload`(1872)。

---

## 4. 数据层

SQLite 文件：`<DATA_DIR>/recite.db`，建表在 `backend/main.py:487 init_db`。

| 表 | 存什么 | 谁写 |
| --- | --- | --- |
| `kv_store` | 唯一一行 `app_state` = 前端整个 `state` 的 JSON | `POST /api/state` |
| `dict_cache` | 查词结果缓存（断网可回看） | `dict_lookup` |
| `vocab` | 生词本 + SM-2 复习参数（interval/ease/reps/lapses） | `vocab_add` / `vocab_review` |
| `trans_cache` | 句级译文缓存（同一句只翻一次） | `_trans_store` |

磁盘目录：`<DATA_DIR>/audio/`（上传与录音，命名 `upload_<ts>_<hash>.wav`）、`<DATA_DIR>/models/`（Whisper 模型缓存，走 `hf-mirror.com`）、`libs/`（可选组件，跟程序目录走而不跟数据目录走）、`config.json`（数据目录与代理等覆盖项）。

---

## 5. 前端页面结构（`static/index.html`）

### 5.1 四步主流程（顶部 `data-step` 页签在 313–322，面板 `panelStep1..4`）

| 步骤 | 面板 | 渲染函数 | 主要功能 | DOM 关键 id |
| --- | --- | --- | --- | --- |
| 第 1 步 盲听听写 | `panelStep1`(369) | `renderStep1`(2714) / `sentenceCardHtml`(2726) | 逐句听写 + 批改 + 错词沉淀 + 漏虚词提示 | `btnCheckDictation`、`btnRevealSentence`、`weakHintBox` |
| 第 2 步 逐句精读 | `panelStep2`(402) | `renderStep2`(2893) / `buildParagraphs`(2837) / `paragraphBlockHtml`(2801) / `paintParaCn`(2783) | 精读视图（按句/按段切换）、原生音频时间轴、行内译文、划词 | `btnModeSentence`、`btnModePara`、`btnTranslateAll`、`btnToggleTranslation` |
| 第 3 步 挖空背诵 / 模糊跟读 | `panelStep3`(441) | `renderStep3`(2923) / `buildClozeHtml`(1650) | 阶梯挖空（1–3 级）、Blur 模糊、原速影子跟读 | `btnReshuffleCloze`、`btnStartSync`、`btnResetSync` |
| 第 4 步 复述 | `panelStep4`(477) | `renderStep4`(2963) / `renderRecitationCard`(1911) / `renderScoreTimeline`(2985) | 录音 → 量化评分 → 句子时间轴 → 回听 | `btnRecordToggle`、`btnSaveRecording`、`btnPlaySentence` |

### 5.2 弹窗一览（都靠 `classList` 显隐，没有路由）

| 弹窗 | id / 行号 | 渲染函数 | 内容 |
| --- | --- | --- | --- |
| 素材库（手机） | `mobileLibraryModal` 538 | `renderPassageList` 2290 | 篇目列表、分类、归档区 |
| 难句本 | `hardSentencesModal` 549 | `renderHardSentencesModal` 1176 | 手动标记的难句 + 导出 Anki TSV |
| 错词本 | `mistakesModal` 575 | `renderMistakesModal` 1674 | 按出错次数排序，可一键入词汇工作台 |
| 自检报告 | `reportModal` 598 | `renderReportModal` 1911 / `renderRollup` 2008 | 本篇 / 近 7 天 / 近 30 天，导出 Markdown |
| RSS 源 | `rssModal` 627 | `openRssModal` 2705 / `renderOfficialSources` 2715 / `fetchOfficialRss` 2767 | 官方源与自定义 feed |
| 复习中心 | `reviewModal` 664 | `renderReviewModal` 1271（含按篇目 / 按句子两段） | 到期篇目与到期句子、打卡、跳句 |
| 导入 | `importModal` 695 | 绑定在 `bindEvents` 4181 起 | 链接/文件导入、Whisper 开关 |
| 设置 | `settingsModal` 727 | `openSettings` 3084 / `closeSettings` 3134 | 录音保留策略、数据目录、Whisper、翻译、代理、外观、快捷键 |
| 词汇工作台 | 由 `vocab.js` 管理 | `window.Vocab.open*` | 查词 / 生词本 / 复习 |

### 5.3 前端主要逻辑函数

| 功能 | 函数（行号） | 依赖 |
| --- | --- | --- |
| 进度整包存取 | `persistPayload`(1038) / `saveState`(1080) / `initBackendIfAvailable`(1101) | `/api/state`、localStorage |
| 篇目与当前句 | `getAllPassages`(1157) / `getActivePassage`(1175) / `tsKey`(1183) / `getSentenceTimestamp`(1185) | state |
| 播放控制 | `playSentenceAt`(1404) / `playRangeAt`(1436) / `playFullPassage`(1463) / `stopSpeech`(1399) / `updateABText`(1477) | 原生 `<audio>`、TTS |
| 原生音频时间轴 | `syncNativeAudioUI`(1488) / `transcribeCurrentNativeAudio`(1513) | `/api/audio/transcribe` |
| 听写批改 | `computeWordDiff`(1596) / `normalizeWord`(1587) / `describeAlignErrors`(1601) / `legacyWordDiff`(1615) / `renderWeakHint`(2317) | `AlignCore` |
| 错词沉淀 | `recordMistakes`(1683) / `renderMistakeBadge`(1724) | state.mistakes、难句本 |
| 挖空 | `buildClozeHtml`(1650) / `seededRand`(1645) | state.clozeLevel/Scope/Seed |
| 录音 | `recordingKey`(1757) / `paintRecordingRow`(1762) / `saveRecording`(1801) / `deleteRecording`(1820) / `analyzeRecording`(1853) | `SpeechCore`、`/api/audio/upload` |
| 录音清理策略 | `collectSavedRecordings`(2424) / `pruneRecordings`(2432) / `renderRetentionHint`(2461) / `policyLabel`(2457) | `SpeechCore.pickExpired`、state.recRetention |
| 时间轴 | `renderScoreTimeline`(2985) | `SpeechCore.summarizeTimeline` |
| 自检报告 | `collectSentenceRows`(1955) / `buildCurrentReport`(1968) / `downloadReport`(2274) / `copyReport`(2291) | `ReportCore` |
| 句子级复习 | `scheduleSentenceReview`(2521) / `maybeEnqueueSentence`(2531) / `completeSentenceReview`(2539) / `getDueSentenceKeys`(2550) | `ReviewCore` |
| 篇目级复习 | `schedulePassageReview`(1278) / `completeReviewStep`(1289) / `getDueReviewIds`(1311) / `renderReviewBadge`(1316) | state.reviews |
| 归档 | `archivePassage`(2560) / `restorePassage`(2585) / `renderArchiveState`(2593) / `isArchived`(2558) | state.archived |
| 拉取中心链接（常驻 + × 关渠道） | `upsertFeedLink` / `removeFeedLink` / `renderSavedLinks` / `episodeRowHtml` | state.feedLinks |
| 缓存任务（进度/暂停/停止） | `startCacheJob` / `cacheAction` / `pollCacheJobs` / `renderCacheBadge` / `bindCachePanel` / `cacheProgressHtml` / `jobForUrl` | `/api/cache/*`，1.5s 轮询 |
| 后端任务完成后刷新素材库 | `refreshStateFromBackend` | `/api/state` |
| Whisper 安装/模型下载进度条 | `paintWhisper` | `/api/whisper/status` 的 install_progress / model_progress |
| 历史低分句补排（扫库→补进复习） | `collectBackfillCandidates` / `backfillSentenceReviews` / `renderBackfillBox` | `static/review.js` 的 `pickCandidates`，按钮 `#btnBackfillReview` |
| 逐次尝试历史（最近 12 次） | `recordAttempt` | `state.speech[key].attempts` |
| 复述卡片里的进步曲线 | `attemptsSparkline` | 纯字符串拼 SVG 柱 |
| 录音转写 → 词级对照（C4） | `compareRecordingAsr` / `renderAsrCompare` / `currentRecordingUrl` | `POST /api/audio/asr` + `AlignCore.diffText` |
| 十篇里程碑 | `renderMilestones` | `ReportCore.buildMilestones`，报告里 `data-scope="milestone"` |
| 字幕导入（srt/vtt/lrc） | `static/subtitle.js`·`parse` / `mergeShort` | 导入弹窗 `#importSubtitleFile`，写 `state.timestamps[...].source='subtitle'` |
| 全文背诵检测（C10） | `bindRecite` / `finishRecite` / `renderReciteResult` | `static/recite.js`·`evaluate` + `POST /api/audio/asr`，弹窗 `#reciteModal` |
| 六指标看板（E2） | `buildMetrics`（内核）/ `renderMetrics` / `sparkline` | 报告 `data-scope="metrics"`，数据源 `collectSentenceRows`（含 `hitRate`） |
| 意群切分（B10） | `static/chunking.js`·`split` / `render` | 开关 `#btnToggleChunking` + `state.showChunking`，句卡内紫色一行 |
| 语调曲线（C9） | `prosodyBlock` + `ProsodyCore.extractContour/resample/compare/summarize` | 在白框里由 `analyzeRecording` 顺带算，曲线存 `attempts[].prosodyCurve` |
| 填充词与卡壳重复（C8） | `static/filler.js`·`analyze` | 渲染在词级对照卡片里；犹豫音计数、话语标记只报数 |
| 词汇量 / 输入输出比（E1） | `static/lexical.js`·`analyze` / `ioRatio` | 报告 passage 里的「词汇」块，输出词数来自 `state.recite[pid]` |
| 整篇抽句（B9） | `pickSpotSentence` | 句导航「抽一句」，弱句加权、最近 3 句不重复，记 `state.spotHistory` |
| PDF 报告（E4） | `exportReportPdf` | 复用 `ReportCore.toMarkdown` → 新窗口 HTML + 浏览器打印 |
| 数据集导出（E12/H1） | `static/dataset.js`·`buildRows` / `toCsv` / `dataCard` + `exportDataset` | 报告 footer「导出数据集」，篇目 id 哈希、不含录音译文 |
| 字幕编辑器（A8） | `bindSubEditor` / `renderSubRows` / `drawWave` / `prepareWave` | `static/waveform.js`·`peaks`，入口在原生音频盒「字幕编辑器」 |
| 书签（句子级） | `toggleBookmark` / `isBookmarked` / `renderBookmarkBadge` / `renderBookmarkModal` | `state.bookmarks[pid]`，导航栏 `#btnBookmarkCurrent` + 面板 `#bookmarkModal` |
| 句子状态留底/恢复 | `snapshotPassage` / `restorePassageSnapshot` / `latestSnapshot` | `state.passageSnapshots[pid]`（保留最近 3 份），换音频/重转写前自动存 |
| 篇目重建后状态继承 | `adoptPassageState` | 按"标题 + 句数"认亲，`renderAll` 首步调用 |
| 最小 5 词合并 | `mergeShortSentences`（前端）/ `merge_short_sentences`（后端） | 文本导入、字幕导入、转写拼句全部生效 |
| 句界按音频能量校准 | `audio_envelope_db` / `_gap_valley` / `_trim_energy_start`（后端） | 句尾切两句之间的静音谷底，句首切真正起声处；没有音频时退回 `PAD_HEAD/PAD_TAIL` |
| 播放定点停 | `armSegmentStop` / `cancelSegmentStop` / `segmentStopFor`（前端） | rAF 逐帧比对 `currentTime`，提前 `STOP_LEAD=0.03s` 停并回落到句尾；同时被下一句句首夹住 |
| 今日目标环 | `goalProgress` / `renderGoalCard` / `editDailyGoal` | `state.dailyGoal={minutes,sentences}`、`state.sentencesByDay`；侧栏 `#goalArc` |
| 连续学习天数 | `studyStreak(byDay)` | 今天没学不算断，从昨天往前数 |
| 学习热力图 | `heatCells` / `heatColor` / `renderHeatmap` / `bindHeatmap` | 26 周 × 7 = 182 格，`#heatmapGrid` / `#heatmapSummary` / `#heatmapDetail` |
| 批量导入 | `enqueueBatch` / `runBatchQueue` / `processBatchItem` / `discardBatchPassage` | 多文件排队，逐条上传+转写；失败清空壳篇目，可单条重试 |
| 错词本分析 | `mistakeStats` / `renderMistakeStats` | 写错/写漏/拼错分组 + 高频词 Top8，`#mistakeStats` |
| 语境闪卡 | `buildFlashDeck` / `renderFlashcard` / `openFlashcards` / `bindFlashcards` / `contextForWord` / `highlightWord` | 牌堆来自 `state.mistakes`（带 `pid`/`idx`），背面高亮原句并跳句；`#flashcardModal` / `#flashCard` / `#btnFlashcards` / `#btnFlashJump` |
| 句子片段导出 | `clipRangesFor` / `concatSegments` / `floatToWavBlob` / `downloadBlob` / `exportClips` | 前端 `decodeAudioData` 切 wav（16bit 单声道），整篇句间 0.3s；按钮 `#btnExportClip` / `#btnExportAllClips` |
| 素材难度分级 | `passageDifficulty` / `difficultyTone` | 句均词数/词均长度/长词占比/唯一词比 → 0~100 → A2/B1/B2/C1（启发式估算），列表 chip |
| 四步流程推进 | `gotoStep` / `btnPrevStep` / `btnNextStep` | `state.stepByPassage[pid]` 按篇记忆，已进 `persistPayload` |
| 今日教练 | `coachPlan` / `renderCoach` / `bindCoach` | 到期复习 + 目标差额 + 落后篇目 + 高频错词，`#coachList` / `#coachBadge` / `.coach-go` |
| 打卡卡片 | `buildShareCanvas` / `openShareCard` | 纯 canvas 720×1000 PNG，`#shareCardModal` / `#sharePreview` / `#btnShareCard` |
| 紧凑侧栏 | `renderCompact` | `state.compact` → 侧栏加 `lg:hidden`；`#btnCompact` / `#btnExpandSide` |
| 艾宾浩斯三对象联动 | `ebbinghausDue` / `wordReviewsDue` / `enqueueWordReview` / `advanceWordReview` / `retentionCurves` / `drawRetention` / `renderReviewSummary` | 词级队列 `state.wordReviews`；复习中心三格汇总 + `#retentionCurve`；曲线 `R=exp(-t/(间隔×1.44))` |
| 空态文案 | `paintEmptyHint`(3418) | 有归档时指路「显示已归档」 |
| 列表与头部渲染 | `renderPassageList`(1333) / `renderHeader`(2657) / `renderSentenceNav`(2678) / `renderActiveStep`(3385) / `renderAll`(3401) | 全部 |
| 设置与外观 | `applyAppearance`(3485) / `renderAccentPresets`(3592) / `paintWhisper`(3604) / `refreshWhisper`(3671) / `startWhisperInstall`(3686) | `/api/settings`、`/api/whisper/*` |
| 翻译设置 | `paintEngineCards`(3760) / `paintTranslateBadge`(3773) / `applyVendorPreset`(3790) / `saveTranslateSettings`(3835) / `testTranslate`(3868) / `detectOllama`(3888) | `/api/translate/*` |
| 数据目录与代理 | `saveDataDir`(3896) / `saveProxy`(3920) / `testProxy`(3945) | `/api/settings`、`/api/net/status` |
| 快捷键 | `getHotkeys`(3469) / `comboFromEvent`(3500) / `findHotkeyAction`(3536) / `runHotkeyAction`(3541) / `assignHotkey`(3552) / `renderHotkeyRows`(3569) / `renderHotkeyHints`(3583) | state.hotkeys |
| 全局事件绑定 | `bindEvents`(3977) | 所有 `btn*` |
| 统计 | `renderStats`(2305) | state.studyByDay |
| 工具 | `showToast`(1196) / `escapeHtml`(1204) / `formatTime`(2953) / `splitSentences`(1509, 前端兜底切句) | — |

---

## 6. 前端内核模块 API（都是 UMD：浏览器挂 `window.*`，Node 下 `require` 可测）

### `AlignCore` — `static/align.js`（听写批改的唯一真相）

`analyze(text)` 分词归一 · `expandToken` 缩写展开 · `numberToWords` 数字读法 · `wordDistance` 词级编辑距离 · `alignTokens(a,b)` Levenshtein DP + 回溯 · `lcsLength` · `commonTokenCount` · `classify(ops)` 分 spelling/wrongWord/missing/weak/extra · `weakMissing(ops)` 漏掉的功能词及位置（连读嫌疑提示） · `diffText` · `diffSentences` · `CONTRACTIONS`。

改判定标准（什么算错、错因怎么分）只改这里，`index.html` 的 `computeWordDiff` 只是转接。

### `SpeechCore` — `static/speech.js`（录音 → 数字）

`buildEnvelope(blob|buffer, frameMs=20)` 能量包络 · `analyzeEnvelope` 切说话段/停顿（阈值=10% 分位且不高于峰值一半） · `measureRecitation` 时长比/WPM/0–100 分 · `estimateFluencyBand` 只折算口语 FC · `summarizeTimeline` 时间轴统计 · `pickExpired(list,{policy,now,keepLast})` 录音保留策略 · `percentile`。

### `ReportCore` — `static/report.js`（把数字写成话）

`buildReport`(单篇) · `buildRollup`(近 7/30 天) · `toMarkdown`(按 kind 分派) · `sentenceAdvice`(单句评语，含 74 分兜底话术) · `fmtStamp` / `fmtTime` · `PASS_SCORE`(85，报告里"通过"的线)。

### `ReviewCore` — `static/review.js`（句子级排期）

`EBBINGHAUS_DAYS=[1,2,4,7,15]` · `AUTO_THRESHOLD=70` · `nextAt` · `create` · `isDue` · `advance`（未到期拒绝，5 轮毕业） · `shouldAutoEnqueue(score)` · `summarize`（`total = active + finished`，别再把 due 加一遍） · `statusText`。

### `Vocab` — `static/vocab.js`（词汇工作台）

`Vocab.openWord(word)` 打开词典并查词 · `Vocab.open(tab)` 打开指定页签（`dict` / `book` / `review`）。面板内部状态自管，不与主 `state` 混。

### `Keywords` — `static/keywords.js`（主谓宾抽取，复述提示第 2 档）

`svo(sentence)` → `{subject, verb, object, tokens, hasVerb}` · `digest(sentence)` → 再加 `words` / `short`（面板一行用） · `isVerb` / `VERBS` 词表。
规则顺序：先看「系动词 + 形容词表语」整块当谓语（`were reluctant` / `is interesting`），否则找第一个非助动词作主干；助动词链前向扩展（`has been` + `working` 进行时并进来）；主语在第一个介词/连词处截断、保留限定词（`The majority`）；宾语只收到介词/连词边界，`to + 动词` 仅在宾语为空时并入谓语。没谓语就退回"前三个实词当主语"，永远不留空。

### `ReciteCore` — `static/recite.js`（整篇背诵完成度）

`tokenize` 归一化分词 · `evaluate({sentences, transcript})` 把整篇参考词流与转写作一次单调对齐，返回 `completion / words{total,matched} / sentences[{hitRate,status}] / missedWords`。`status` 三档：`ok`(≥0.8) / `partial`(≥0.4) / `miss`。语序错乱会被算成漏词，不需要额外打顺序分。

### `GrammarCore` — `static/grammar.js`（本句语法点）

| 导出 | 用途 |
| --- | --- |
| `detect(en)` | 最多 3 条 `{key,label,note,use}`；`RULES` 顺序即优先级 |
| `summary(en)` | 一句话摘要（"被动语态 + 完成时"），给提示用 |
| `RULES` | 11 条规则表，含中文 `note`（为什么这么写）与 `use`（怎么用） |

入口：`index.html`·`grammarChipsHtml()` → `sentenceCardHtml`，点击由 `bindGrammarChips()` 展开 `[data-gram-box]`。

### `TopicBank` — `static/topics.js`（口语话题库）

| 导出 | 用途 |
| --- | --- |
| `part1()` / `part3()` | 各 10 类，`{cat, qs}`，40 问 / 30 问 |
| `part2()` / `cueCard(id)` | 16 张 cue card，`{id,title,bullets×4}` |
| `allQuestions()` / `stats()` | 平铺 86 条 / 汇总 |

入口：`#topicsModal` + `renderTopicBody()` + `startCuePhase('prep'|'speak')`（`CUE_PREP=60`/`CUE_SPEAK=120`），记录进 `state.topicLog`。


### `WeeklyCore` — `static/weekly.js`（学习周报）

| 导出 | 用途 |
| --- | --- |
| `build({now,days,state,passages,vocab})` | 返回 `{subject,text,html,stats}`；窗口内录音、环比、最好/最弱、错题、口语、词汇、下周建议 |
| `mailtoLink(subject,text)` | 不配 SMTP 时调系统邮件客户端 |

入口：`#weeklyModal`（页头「周报」）→ `renderWeekly()`；发送走 `POST /api/mail/send`，自动发送在 `maybeAutoWeekly()`（周一首次打开、距上次 ≥6 天）。

### `backend/mailer.py`（周报邮件）

`smtplib` + `email.mime`；`status()` 给缺失项与常见服务商预设，`send()` 把鉴权失败/收件被拒/连接失败翻译成中文 `MailError`。配置键：`mail_host / mail_port / mail_user / mail_pass / mail_to / mail_ssl / mail_auto`。

### `backend/pdf_notes.py`（PDF 学习笔记）

`build(passage, extras) -> bytes`；reportlab platypus 排 A4。字体顺序：Windows `msyh/simsun` → Linux `wqy/uming/droid` → macOS `PingFang` → `STSong-Light` CID 兜底。入口 `POST /api/export/pdf` ← 报告弹窗「导出 PDF 笔记」。

### `backend/phoneme_engine.py`（音素评分选做通道）

| 导出 | 用途 |
| --- | --- |
| `status(data_dir,cfg)` | 引擎档位、模型目录体积、torch/transformers 是否在、缺什么、安装路线 |
| `set_dir(...)` | 记录模型目录（默认 `data/models/phoneme`，可外置） |
| `score(...)` | 接通则跑 wav2vec2 CTC 出词级命中；未接通返回 `available:false` |
| `_word_align` | 期望词 vs 听到词的顺序对齐，给"没听出来"的词 |

入口：设置 →「音素评分（选做组件）」；已接通时 `compareRecordingAsr()` 之后追加 `maybePhonemeScore()` 的复核段。

### `SubtitleCore` — `static/subtitle.js`（字幕解析）

`parse(text, ext)` → `[{ en, cn, start, end }]`（srt / vtt / lrc 自动识别）· `mergeShort(cues, maxGap)` 合并过短相邻条。
双语字幕按语种分行：含中日韩字的行进 `cn`，其余进 `en`；只有中文时整条当 `en` 用。合并时 `cn` 一起拼，且 `prevCjk === cueCjk` 才合并，避免中英混拼。

### `ChunkingCore` — `static/chunking.js`（意群切分）

`split(text)` → `{chunks, words, marks}` · `render(text)` → `a / b / c`。只按"文本里看得见的边界"切：标点、并列/从属连词、关系词、过长片段（>12 词硬切），过短片段（<2 词）并回前一块。`BREAK_WORDS` 是唯一词表，改规则只改这里。

### `ProsodyCore` — `static/prosody.js`（语调曲线 + DTW）

`extractContour(pcm, sr)` 自相关求 F0（40ms 帧 / 20ms 跳，静音与低置信帧留 `null`，再过中值滤波）· `resample(contour, n)` 等间隔取 n 点 · `toSemitones` 转半音并减均值（只留形状） · `compare(a, b)` DTW 平均代价 → `similarity 0..1` · `summarize` 句尾下坠（半音）/音域。没有参考音时只比"这次 vs 上次"。

### `WaveformCore` — `static/waveform.js`（波形）

`peaks(pcm, buckets, sampleRate)` 压成 0..1 的桶包络（静音保持 0，不因归一化被抬高）· `rangeToRatio(start,end,duration)` 映射到画布比例 · `checkRanges(items)` 找重叠 / 空隙>1.5s / 起止倒置 / 未打点。

### `DatasetCore` — `static/dataset.js`（练习数据集）

`buildRows(state)` 一行一次录音尝试（老的单条记录按一次算）· `toCsv(rows)` 固定列序 · `dataCard(rows)` 生成列说明 Markdown · `hashId` 把篇目 id 换成 `p+hash`，不暴露标题。

### `FillerCore` — `static/filler.js`（填充词）

`analyze(transcript, {durationSec})` → 犹豫音（um/uh/er/hmm，直接算）/ 话语标记（like/you know/basically…，只报数）/ 连续重复卡壳（"the the"）/ 每 100 词与每分钟次数。词表是 `HESITATIONS` 与 `DISCOURSE` 两个常量。

### `LexicalCore` — `static/lexical.js`（词汇量与输入输出比）

`analyze(text)` → `total / unique / ttr / contentWords`（虚词表 `FUNCTION_WORDS`）· `ioRatio(inputWords, outputWords)` → `ratio / percent / verdict(paraphrase|close|overlong)`，缺一边返回 `null`。

### `Gloss` — `static/gloss.js`（正文译文/划词）

`wrap` 给正文挂事件 · `onRender` 渲染后补挂 · `fillAll` / `translateAll` 整篇翻译 · `refreshCn` 刷新行内译文 · `ensureSentenceCn` 单句补译 · `hide` 关浮层 · `lookup` 取词 · `_batch` 批量。

---

## 7. 状态字段（`static/index.html:950` 的 `state`）

| 字段 | 用途 | 主要读写点 |
| --- | --- | --- |
| `customPassages` / `activeId` / `activeCategory` | 篇目数据、当前篇、分类筛选 | `getAllPassages`、`renderPassageList` |
| `activeStep` / `sentenceIdx` | 第几步、第几句 | 页签点击 3525、`renderSentenceNav` |
| `mastered` / `hardSentences` / `notes` | 已掌握标记、难句本、笔记 | `toggleHardSentence`、`renderStep*` |
| `timestamps` | 每句起止时间（原生音频对齐） | `transcribeCurrentNativeAudio` |
| `reviews` | 篇目级艾宾浩斯 | `schedulePassageReview`、`completeReviewStep` |
| `sentenceReviews` | 句子级艾宾浩斯（key=`pid::idx`） | `maybeEnqueueSentence`、`completeSentenceReview` |
| `mistakes` / `mistakeSentences` | 错词本 / 同句连错计数 | `recordMistakes` |
| `speech` | 每句复述战绩 `{score,ratio,wpm,pauseCount,recUrl,at,attempts[]}` | `analyzeRecording`、`renderRecitationCard` |
| `speech[key].attempts[]` | 最近 12 次 `{score,band,wpm,pauseCount,startMs,prosodyCurve,tailDrop,hitRate}` | `recordAttempt`、`buildMetrics` |
| `showChunking` | 是否在句卡显示意群切分 | `#btnToggleChunking` |
| `recite[pid]` | 整篇背诵存档 `{at,completion,matched,total,outputWords,ttr}` | `finishRecite`、报告词汇块 |
| `spotHistory[]` | 抽句历史（最近 10 次，最近 3 句不重复抽） | `pickSpotSentence` |
| `bookmarks` | `{pid: [idx...]}` 句子级书签 | `toggleBookmark`、`renderBookmarkModal` |
| `passageSnapshots` | `{pid: [{at,reason,sentences,timestamps,speech,mastered,hard,bookmarks}]}` 最近 3 份 | `snapshotPassage`、`restorePassageSnapshot` |
| `archived` | 归档快照 `{at,sentences,recorded,avgScore,mastered}` | `archivePassage`、`restorePassage` |
| `feedLinks` | 拉取中心保存的渠道与节目链接（关窗不清空） | `upsertFeedLink`、`renderSavedLinks` |
| `recRetention` / `autoSaveRecording` | 录音保留策略 / 是否自动存盘 | `pruneRecordings`、设置面板 |
| `studySeconds` / `studyByDay` / `studyDay` | 今日专注、按天记账（跨篇汇总靠它） | `renderStats`、`buildRollup` |
| `stepByPassage` | 每篇上次停在哪一步（1–4） | `gotoStep`、篇目点击恢复 |
| `wordReviews` | 错词的艾宾浩斯队列（与篇目/句子同口径 1/2/4/7/15 天） | `recordMistakes` 满 2 次排队、`advanceWordReview` |
| `compact` | 侧栏是否收起 | `renderCompact` |
| `mistakes[word].pid / .idx` | 这个错词最近一次出错的句（闪卡还原语境） | `recordMistakes`、`contextForWord` |
| `clozeLevel` / `clozeScope` / `clozeSeed` | 挖空难度、范围、随机种子 | `buildClozeHtml` |
| `wpm` | 参考语速（FC 折算的基准之一） | `renderStep4` |
| `hotkeys` | 快捷键绑定（`KeyboardEvent.code` 形式） | `assignHotkey`、`runHotkeyAction` |
| `appearance` | 主题 / 主色 / 字号 / 行高 / 圆角（写 CSS 变量） | `applyAppearance` |
| `showTranslation` / `paraMode` / `loopSentence` / `savedAt` | 显示开关、精读视图（会话级）、单句循环、最后保存时间 | 各处渲染 |

不进 `state`、只活在内存的：`backendOnline`、`whisperAvailable`、`sessionAudioUrls`、`sessionRecordings`（未保存的录音，关页即失）、`abPointA/B`、`mediaRecorder`、`recordedChunks`、`syncTimerId`。

---

## 8. 测试覆盖映射

`npm test`（= `node --test tests/*.test.js`）**144 条**；`python3 -m pytest -q` **11 条**。

| 测试文件 | 条数 | 覆盖模块 | 说人话 |
| --- | --- | --- | --- |
| `tests/align.test.js` | 17 | `AlignCore` | 拼错/写错/漏词/多写/语序/漏虚词 |
| `tests/speech.test.js` | 16 | `SpeechCore` | 包络切段、停顿阈值、FC 扣分、时间轴、保留策略 |
| `tests/report.test.js` | 22 | `ReportCore` | 单篇报告字段、跨篇汇总口径、Markdown 文案、十篇里程碑、六指标序列 |
| `tests/review.test.js` | 11 | `ReviewCore` | 排期推进、未到期拒绝、70 分门槛、毕业 |
| `tests/recite.test.js` | 5 | `ReciteCore` | 全文一致 100%、漏整句、半句卡壳、语序错乱扣分、空输入 |
| `tests/chunking.test.js` | 6 | `ChunkingCore` | 标点边界、连词边界、词首误匹配、短片段合并、超长硬切 |
| `tests/prosody.test.js` | 7 | `ProsodyCore` | F0 提取、静音不猜、升降调、自比 1.0、跨音高同形状、形状相反、数据不足返回 null |
| `tests/subtitle.test.js` | 5 | `SubtitleCore` | srt/vtt/lrc 解析、碎片合并 |
| `tests/filler.test.js` | 5 | `FillerCore` | 犹豫音/话语标记分开、重复卡壳、每分钟次数、空输入 |
| `tests/lexical.test.js` | 5 | `LexicalCore` | 唯一率、实词计数、输入输出比三档、缺数据返回 null |
| `tests/waveform.test.js` | 6 | `WaveformCore` | 桶数、静音保持 0、空输入、区间比例、重叠/空隙/倒置 |
| `tests/dataset.test.js` | 5 | `DatasetCore` | 一行一次尝试、id 哈希、缺失留空、CSV 表头、数据卡片 |
| `tests/ui.test.js` | 34 | 整页（jsdom） | 首屏渲染、步骤切换、听写批改、时间轴、报告、归档与恢复、复习徽标、设置面板、离线兜底、拉取链接常驻、缓存进度与暂停、Whisper 进度条、历史低分句补排 |
| `tests/test_smoke.py` | 9 | 后端 | 首启空库、state 存取、健康检查、缓存任务参数校验、Whisper 进度字段 |

**页面级测试怎么跑**（`tests/helpers/page.js` 是脚手架，不是业务代码）：

1. `npm install` 装 jsdom（唯一开发依赖，`node_modules/` 已 gitignore）；
2. `npm test` 或 `npm run test:ui`；
3. 脚手架做三件事：`/static/*.js` 从磁盘喂给页面、假 `fetch` 顶掉后端（可传 `state` / `backendOffline` / `localState` / `routes` 定制）、补 jsdom 缺的 `audio.play` 等能力；
4. 页面里的 `let state` 是全局词法绑定，**不是** window 属性，读写一律走 `page.eval('state')` 或 `page.state`。

**跑测试前必须停服务并删 `data/`**（pytest 侧），否则 `tests/conftest.py` 复制过来的 `recite.db` 会让「首次运行 state 必须为 null」失败。

**CI 现状**：GitHub Actions 只跑 pytest + compileall。想加 `npm test` 需要改 `.github/workflows/ci.yml`，而当前推代码用的 token 没有 `workflow` scope，push 会被 remote 拒绝——要么在网页端改，要么给 token 补 scope。

## 9. 打包与发布

| 文件 | 干什么 | 关键点 |
| --- | --- | --- |
| `start.bat` | 建 `.venv` → 装依赖 → 起服务 | 源码用户入口 |
| `build_app.bat` | PyInstaller one-dir → `dist\IELTSRecite\` | 打包前必须删 `dist\IELTSRecite\data` 和 `app.log`，否则混进发布包 |
| `make_wheels.bat` | 下载 wheels 到本地目录 | 放 exe 旁边 → 安装按钮自动变「离线安装」 |
| `desktop_launcher.py` | 入口 / 装组件 / 起服务 | `--pip install --target libs` 是便携版装 Whisper 的核心 |
| `wait_ready.py` | 等端口就绪 | 打包与 CI 用 |

发布流程：`git tag` → `gh release create` → 上传 zip + `SHA256SUMS.txt` → `PROGRESS.md` / `CHANGELOG.md` / 本文档同步。

---

## 10. 废弃 / 存疑清单（删之前看备注）

| 项 | 位置 | 判定 | 说明 |
| --- | --- | --- | --- |
| 逐句默写 | — | `废`（已删） | 与第 1 步听写重叠，`git checkout` 回退，PROGRESS 标 ⛔ |
| `legacyWordDiff` | `index.html:1560` | `实验` | `computeWordDiff` 在 `AlignCore` 不存在时兜底；离线预览版会走到它，别删 |
| `loadLocalState` | `index.html`·`function loadLocalState` | `在用` | 已在 `DOMContentLoaded` 里读取并重渲染，纯前端/后端挂掉时能续上进度；`savedAt` 比后端旧就不覆盖 |
| `sessionRecordings` | `index.html:1700` | `在用` | 未保存录音的唯一载体，5 处引用，不是缓存垃圾 |
| `app.log` 进 zip | 构建产物 | `废` | 构建期日志被 Compress-Archive 一起打了，无害但脏，重新打包前删 |
| `lcsLength` | `align.js` | `在用` | 对外 API + 测试在用，但页面主流程不再直接调它（语序一致性已改分母） |

---

## 11. 改动落点速查（「我想改 X」→「去哪改」）

| 想改什么 | 先看这里 |
| --- | --- |
| 听写判错标准、错因分类、连读提示 | `static/align.js` + `index.html:1541 computeWordDiff` |
| 复述评分、FC 档位、停顿阈值 | `static/speech.js`（`analyzeEnvelope` / `measureRecitation` / `estimateFluencyBand`） |
| 时间轴柱子颜色/文案/点击行为 | `index.html:2665 renderScoreTimeline` + `SpeechCore.summarizeTimeline` |
| 报告口径、评语话术、导出格式 | `static/report.js`（`buildReport` / `buildRollup` / `toMarkdown` / `sentenceAdvice`） |
| 复习间隔、自动入队门槛 | `static/review.js`（`EBBINGHAUS_DAYS` / `AUTO_THRESHOLD`） |
| 切句边界（一句变长变短） | `backend/main.py:571 split_into_sentences`（缩写表在 560 附近） |
| Whisper 安装/升级/离线安装 | `backend/main.py:1027-1135` + `desktop_launcher.py:132-150` + 设置面板 `index.html:813` |
| 翻译引擎、厂商预设、缓存策略 | `backend/main.py:1486-1950` + `index.html:3143-3269` |
| 数据目录迁移、代理 | `backend/main.py:76-218` + `index.html:3279-3358` |
| 页面样式、主题色、字号 | `index.html` 顶部 `<style>` + `applyAppearance`(3485) + `state.appearance` |
| 快捷键 | `state.hotkeys` + `index.html:2881-3003` |
| 艾宾浩斯补排 | `review.js`·`pickCandidates` + `index.html`·`collectBackfillCandidates` / `backfillSentenceReviews` |
| 拉取中心 / 缓存任务（进度、暂停、删除） | `backend/main.py`·`_run_cache_job` 一组 + `index.html`·`renderSavedLinks` / `pollCacheJobs` |
| Whisper 安装进度 | `backend/main.py`·`_watch_whisper_install` / `_watch_model_progress` + `paintWhisper` |
| 全文背诵完成度、三档判定阈值 | `static/recite.js`（`OK_RATE` / `PARTIAL_RATE` / `evaluate`）+ `index.html`·`finishRecite` |
| 复述关键词（主谓宾） | `static/keywords.js`·`svo`/`digest` + `index.html`·`hintContent`（level 2/3） |
| 复述范围与自动开录 | `index.html`·`reciteSpan` / `state.reciteSpan` / `beginRecording`·`startSilenceWatch` |
| Anki 媒体包 | `POST /api/anki/export` → `_cut_wav`（源是 16k wav 用标准库直接切 → fw decode_audio → av → ffmpeg） |
| 循环四档 | `index.html`·`state.loopMode` / `loopMode()` / `setLoopMode()` / `armSegmentStop` 分流 |
| 难度自评 | `index.html`·`state.difficulty` / `setDifficulty` / `paintDifficulty`（`DIFFICULTY_GAP`/`DIFFICULTY_REPEATS`） |
| 双语字幕 | `static/subtitle.js`·`isCjk` + `parseSrtLike` 按语种分行、`mergeShort` 带译文 |
| 本句语法点 | `static/grammar.js`·`detect` + `index.html`·`grammarChipsHtml`/`bindGrammarChips` |
| 口语话题库 / cue card 计时 | `static/topics.js` + `index.html`·`#topicsModal`/`renderTopicBody`/`startCuePhase` |
| 背景音（粉噪/棕噪/雨声 + ducking） | `index.html`·`noiseBuffer`/`startNoise`/`cycleNoise`/`duckNoise`、`state.noiseKind` |
| 学习周报 + 邮件 | `static/weekly.js`·`build` + `backend/mailer.py` + `POST /api/mail/send` |
| PDF 学习笔记 | `backend/pdf_notes.py`·`build` + `POST /api/export/pdf` + `#btnNotesPdf` |
| 音素评分（选做） | `backend/phoneme_engine.py` + `GET/POST /api/phoneme/engine`、`POST /api/phoneme/score` |
| 意群怎么切、哪些词算边界 | `static/chunking.js`（`BREAK_WORDS` / `MAX_WORDS`） |
| 语调曲线、F0 参数、DTW 相似度 | `static/prosody.js`（`DEFAULTS` / `compare` / `summarize`）+ `prosodyBlock` |
| 六指标口径与卡片 | `static/report.js`·`buildMetrics` + `index.html`·`renderMetrics` |
| 一句最少几个词、碎片怎么并 | `backend/main.py`·`MIN_SENTENCE_WORDS` / `merge_short_sentences` + `index.html`·`mergeShortSentences` |
| 书签、句子状态恢复 | `index.html`·`toggleBookmark` / `snapshotPassage` / `restorePassageSnapshot` / `adoptPassageState` |
| 句尾咬到下一句第一个词 / 播放晚停 | `backend/main.py`·`_gap_valley` + `index.html`·`armSegmentStop` |
| 断句时间轴差半个词、句尾被切 | `backend/main.py`·`sentences_from_words` / `PAD_HEAD` / `PAD_TAIL` + 字幕编辑器「整篇微调」 |
| 字幕编辑器 / 波形 / 时间轴校对 | `static/waveform.js` + `index.html`·`bindSubEditor` / `prepareWave` / `drawWave` |
| 数据集导出字段 | `static/dataset.js`（`COLUMNS` / `buildRows` / `dataCard`） |
| 当前篇目怎么选（归档/空态） | `index.html`·`getActivePassage`：归档篇目不再当当前篇目 |
| 进度从哪来（后端 / 浏览器兜底） | `initBackendIfAvailable` + `loadLocalState` + `DOMContentLoaded` 那次重渲染 |
| 错题本拆错词/错句，各自删除 | `static/index.html` | `recordMistakeSentence` `renderMistakeSentences` `deleteMistakeSentence` `paintMistakeTabs` `#tabMistakeSents` `#btnClearMistakeSentences` `data-del-mistake-word` `data-del-mistake-sent` `data-redo-mistake` `state.mistakeSentencesLog` | 已完成 v0.21.0 |
| 听写草稿按句留存 + 清空两档 | `static/index.html` | `state.dictationDrafts` `saveDictationDraft` `draftOf` `paintDictationCheck` `clearDictationBox` `renderStep1` `#clearDictationMenu` `#btnClearDraftOnly` `#btnClearDraftAndSentence` | 已完成 v0.22.0 |
| 专注模式 轻/中/深 | `static/focus.js` `focus_guard.py` `backend/main.py` `static/index.html` | `FocusCore.effects` `apply` `stop` `/api/focus` `setFocusLevel` `applyFocusUI` `#btnFocusMode` `#focusModal` `#focusPill` `#btnFocusExit` | 已完成 v0.23.0 |
| 听写区快捷键 + 一键多绑 | `static/index.html` | `DEFAULT_HOTKEYS` `hotkeyList` `getHotkeys` `migrateHotkeys` `findHotkeyAction` `assignHotkey` `renderHotkeyRows` `renderHotkeyHints` | 已完成 v0.24.0 |
| 批改区划词查词 / 翻译 | `static/index.html` | `showSelPop` `diffSelection` `ensureSelPop` `placeSelPop` `initDictationWordTools` `#selTransPop` | 已完成 v0.25.0 |
| 错词点选收放 | `static/index.html` | `toggleMistakeWord` `syncDiffMarks` `data-mw` `data-in` | 已完成 v0.25.0 |
| 批改区悬停查词 | `static/index.html` | `initDictationWordTools`（mouseover/mouseout）`data-hw` `showSelPop({pinned:false})` | 已完成 v0.26.0 |
| 点词听原声 | `static/index.html` | `wordTimeWindow` `playWordWindow` `data-sp="play"/"sentence"` `#abStatusText` | 已完成 v0.27.0 |
| 自造文章（后端） | `backend/composer.py` | `compose` `compose_template` `compose_ai` `grade` `pos_guess` `zipf` `band` `options` | 已完成 v0.32.0 |
| 自造文章端点 | `backend/main.py` | `GET /api/compose/options` `POST /api/compose/article`（`ComposePayload`） | 已完成 v0.32.0 |
| 自造文章 UI | `static/index.html` | `composeOpen` `composeAddKw` `composeTakeMistakes` `composeTakeVocab` `generateCompose` `renderComposeResult` `composeHighlight` `saveComposePassage` `bindCompose` `#composeModal` `#btnComposeFromMistakes` | 已完成 v0.32.0 |
| 英文词频表 | `backend/data/freq_en.json` | `_freq_table` / `_zipf`（`backend/main.py`）、`composer.zipf` 共读一份 | 已完成 v0.32.0 |
| 真题引用 + 本地书架（后端） | `backend/resources.py` | `CATEGORIES` `LOCAL_FOLDERS` `local_root` `ensure_dirs` `payload` | 已完成 v0.33.0 |
| 真题引用端点 | `backend/main.py` | `GET /api/exam/resources` `POST /api/exam/resources/open` | 已完成 v0.33.0 |
| 真题引用 UI | `static/index.html` | `loadExamResources` `renderExamResources` `#examResBox` `#btnExamResources` `#btnExamOpenDir` | 已完成 v0.33.0 |
| 自造文章每词两次 | `backend/composer.py` | `compose_template`（`reps=2`）/ `_examples` / `compose_ai(examples, extra_hint)` / `grade` 的 `occurrences` `weak` | 已完成 v0.33.0 |
| 口语题卡解析（后端） | `backend/speaking.py` | `parse_text` `parse_json_text` `parse_any`（Part 1/2/3、`#` 分类、Describe + 要点） | 已完成 v0.34.0 |
| 口语题卡端点 | `backend/main.py` | `POST /api/speaking/parse`（`SpeakingParseRequest`） | 已完成 v0.34.0 |
| 书架文件读取/导音频 | `backend/resources.py` | `resolve_file` `read_text` `import_audio`（复制 + 找同名字幕）；`POST /api/exam/resources/read` `POST /api/exam/resources/import-audio`（`ShelfFileRequest`） | 已完成 v0.34.0 |
| 源码启动选端口 | `start.bat` / `start.sh` / `pick_port.py` / `wait_ready.py` | `choose` / `is_our_app` / `port_in_use`（8000→8010 顺延；`wait_ready.py <port>` 校验 `mode`） | 已完成 v0.35.1 |
| 自造文章接生词本 | `static/index.html` | `composeFromVocab`（`#btnComposeFromVocab`，优先 `vocabPicked`，否则按 `vocabSource` 筛选取 `zipf` 最低的 12 个）/ `composeTakeBoth`（`#btnComposeTakeBoth`）/ `composeMistakeWords` `composeVocabWords` / `composeOpen` 无 seed 时错词→生词回退 | 已完成 v0.35.0 |
| 书架导入 UI | `static/index.html` | `shelfImportAudio`（字幕切句 / 占位句）`shelfImportSpeaking` `state.customTopics` `topicCueById` `topicPart1List/3List` | 已完成 v0.34.0 |
| 口语题卡导入 UI | `static/index.html` | `importSpeakingCards` `topicImportMsg` `#btnTopicImport` `#topicImportBox` `#btnTopicParse` `#btnTopicClear` | 已完成 v0.34.0 |

| 内置源目录 | `backend/feed_catalog.py` | `SOURCES`（42 条）/ `CATEGORY_ORDER`（12 类）/ `categories()` `by_id()`；`main.py` 里 `OFFICIAL_SOURCES` 只是别名 | 已完成 v0.36.0 |
| 音频并发下载 | `backend/downloader.py` | `Downloader._probe`（Range 0-0 判 206）/ `_parallel`（8 段 seek 写 `.part`）/ `_single`（回退与续传）/ `_Meter`（进度 + `speed_bps`）；`IELTS_DL_CONNECTIONS` 1–16 | 已完成 v0.36.0 |
| 下载调用方 | `backend/main.py` | `download_audio()`（`asyncio.to_thread`）/ `_download_with_progress()`（job 直传，`DownloadCancelled` → `_CacheCancelled`） | 已完成 v0.36.0 |
| 源目录分组切换 | `static/index.html` | `rssGroupMode`（`localStorage['olr.rssGroupMode']`）/ `LEVEL_META` `LEVEL_ORDER` / `rssGroupKey` `rssGroupMeta` `rssGroups` / `renderRssGroupToggle` / `#rssGroupModeToggle` | 已完成 v0.37.0 |
| 播放下一句联动 | `static/index.html` | `playNextSentence`（`#btnPlayNextSentence`）/ `#btnNextSentence` 在 `activeStep===1` 补 `playSentenceAt` / `renderSentenceNav` 末句置灰 | 已完成 v0.38.0 |
| 下载文本策略 | `backend/main.py` | `_initial_text_for_job`（只抓网页稿）/ `_run_cache_job`（`status="scraping"`、无稿占位）/ `/api/episodes/import`（无 summary 兜底） | 已完成 v0.39.0 |
| 转写任务 API | `backend/main.py` | `TranscriptionCancelled` / `transcribe_audio_to_sentences(progress,should_cancel)` / `_TRANSCRIBE_JOBS` `_run_transcribe_job` / `/api/transcribe/start|jobs|cancel` | 已完成 v0.39.0 |
| 转写进度 UI | `static/index.html` | `#transcribeProgressRow` / `#btnCancelTranscribe` / `transcribeJobId` `setTranscribeRunning` `setTranscribeProgress` `pollTranscribeJob` `applyTranscribedSentences` | 已完成 v0.39.0 |
| 听多少写多少 | `static/index.html` | `state.listenWriteMode/heardMaxSec/dictationRange` / `noteHeardPosition` `heardBoundary` `renderListenWriteReveal` `commitHeardRange` `toggleListenWriteMode` | 已完成 v0.39.0 |
| 自选听写范围 | `static/index.html` | `activeDictationRange` `rangeStartIdx` `rangeEndIdx` `applyDictationRange` `clearDictationRange` `renderDictationRangeBar` / `#dictationRangeBar` | 已完成 v0.39.0 |
