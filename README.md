# Open Listening Reciter

电脑端优先的本地英语精听与背诵工作台，面向 IELTS 备考中的听写、逐句精听、影子跟读、词汇复习和长时间自主练习。

当前应用版本：`2.7.0`

首个开源发布：`v0.1.0` ｜ 当前发布：`v0.2.0`

> 本项目是独立开源软件，与 IELTS、British Council、IDP、Cambridge University Press & Assessment 及其关联机构没有隶属、授权或背书关系。详见 [`docs/TRADEMARKS.md`](docs/TRADEMARKS.md)。

## 为什么是本地版

Open Listening Reciter 不要求账号、运营后台或云端服务：

- FastAPI 只监听 `127.0.0.1`，浏览器界面也由本机启动。
- 学习记录保存在本机 SQLite 数据库。
- 音频、Whisper 模型、词典缓存和翻译缓存都在本地。
- 关闭程序后不会向项目服务器上传学习数据；项目本身不运行远端用户服务器。
- AI 翻译和词典功能只有在用户主动配置或使用时才访问相应第三方服务。

这适合个人电脑上的离线精听、背诵和隐私敏感场景。若未来增加账号、跨设备同步、教师管理或订阅，再单独引入云端服务。

## 下载与运行

请从 GitHub Releases 下载：

- `OpenListeningReciter-portable-v0.1.0.zip`：轻量便携版，首次使用可选安装本地 Whisper。
- `OpenListeningReciter-offline-v0.1.0.zip`：大包离线版，内含基于 CPU 的 `faster-whisper-base.en` 模型和转写依赖，解压后可直接离线转写。

Windows 使用步骤：

1. 解压整个 ZIP，不要只把 EXE 拖出来。
2. 双击 `IELTSRecite.exe`。
3. 程序启动本地服务后会自动打开浏览器。
4. 首次启动会生成空的 `data/`，不包含作者或其他用户的学习记录、音频或密钥。
5. 退出时关闭程序窗口；数据位于 EXE 同级的 `data/`。

发布包使用 SHA-256 校验。下载后可在 PowerShell 中运行：

```powershell
Get-FileHash .\OpenListeningReciter-offline-v0.1.0.zip -Algorithm SHA256
```

## 核心能力

- RSS、本地音频上传和 21 个英语播客素材源。
- 本地 Whisper 转写、逐句时间戳和可选离线模型。
- 听写批改、逐句精听、整段阅读、句子翻译和段落翻译。
- Blur 模糊、四级挖空、全盲背诵和影子跟读录音。
- 难句本、Anki 导出、艾宾浩斯复习和 SM-2 词汇复习。
- 本地词典缓存、词频分档、生词本和语料内出现次数。
- MyMemory、本地 Ollama、OpenAI-compatible 厂商翻译接入。
- 本地持久化、备份导入导出、网络代理识别和数据目录迁移。
- Tailwind 与 Lucide 静态资源已本地化，不依赖页面 CDN。

`v0.2.0` 新增（全部可在界面直接使用）：

- **对齐内核**：词级 Levenshtein 对齐，区分拼错 / 写错 / 漏实词 / 漏虚词 / 多写，同一处错误不再重复扣分。
- **错词本**：红笔批改自动沉淀实词错误，按次数排序，可一键加入词汇工作台。
- **同速复述量化**：录完自动分析时长比、语速、停顿、起句延迟，给出 0–100 分与逐条建议。
- **流利度折算（FC）**：把时长与停顿折算成口语流利与连贯通维度分，并给出每条扣分依据；词汇、语法、发音明确不评估。
- **复述分数时间轴**：一句一根柱，颜色分档，点击跳句。
- **录音留存**：默认临时保留、可回听；可开启自动保存，并自选保留策略（永久 / 30 天 / 90 天 / 最近 50 段）。
- **自检报告**：单篇成绩单与近 7 / 30 天汇总，可复制或导出 Markdown。
- **收尾归档**：练透的篇目收起但数据全留，随时恢复。
- **句子级艾宾浩斯**：复述或听写低于 70 分的句子自动排期（1/2/4/7/15 天），复习中心可一键跳回该句打卡。
- **字幕导入**：SRT / VTT / LRC 直接切句并生成逐句时间轴，不用再手打原文。
- **逐次进步曲线**：每句留最近 12 次复述成绩，卡片里直接看分数走势与差值。
- **录音词级对照**：把录音转写后与原句逐词对齐，指出漏读 / 读错的词与命中率。
- **十篇里程碑**：报告里按篇目顺序看完成度与均分折线。
- **六指标看板**：综合分 / FC 折算 / 时长比 / 语速 / 停顿 / 词级命中六条曲线并排，看是哪一项在拖分。
- **全文背诵检测**：不看稿整篇背一遍，转写后逐句判「背下来了 / 卡壳 / 没背出来」，给出全文完成度。
- **语调曲线**：每次复述画出基频 F0 曲线并标句尾升降，与上一次做 DTW 比对给相似度。
- **意群切分**：一键把长句按标点与连词切成意群，读的时候知道在哪儿换气。
- **填充词统计**：转写后统计 um / uh 密度，话语标记（like / you know）只报数、不扣分。
- **词汇量与输入输出比**：报告里看唯一词汇率，以及整篇复述输出词数相对原文的比例。
- **抽一句**：随机抽句检查，弱句更容易被抽中，防止只记住顺序。
- **导出 PDF**：报告一键打印成 PDF，不依赖额外组件。
- **字幕编辑器**：对着波形点位置，逐句把「起点=当前 / 终点=当前」写进去，保存即成为逐句播放的切点。
- **导出数据集**：一行一次录音尝试的匿名 CSV + 列说明（不含录音、译文、笔记），可自己复盘或公开共享。
- **历史低分句补排**：功能上线前录过的低分句不会漏掉，复习中心一键扫库补进队列，补完立刻可复习。
- **连读/弱读嫌疑提示**：漏掉的虚词会被标出来，提示用 0.75 倍速单独跟读。
- **拉取中心的链接会留下**：拉过的节目源常驻在「已保存的链接」里，关窗口也不丢，每个渠道可单独关闭。
- **缓存可视化与暂停**：后台下载带进度条（`4.0 MB / 9.5 MB · 42%`），可暂停/继续，× 停止并删除半截文件；关掉弹窗照样在跑。
- **Whisper 进度可视化**：组件安装与模型下载都有进度条和已下载体积。
- **真题库（只给框架）**：不内置任何真题；把题干 + 答案按 JSON / CSV 导进来就能逐题作答，提交即批改，答错当场给正确答案与原文、可一键听原句，做完能只重做错题。也能用当前篇目一键生成填空。
- **3D 知识星图**：每篇素材是一颗星，越熟越亮；拖动旋转、滚轮缩放、点星直接进入，空库也有缓慢旋转的星尘。
- **音素层**：逐词 IPA、音节数、重音位置，加中文母语者易错点提示（th / v / w / r / l / -ed / 多音节重音）。明确是"该念成什么"，不是"你念成了什么"。
- **复述提示（三级）**：关 / 首词 / 骨架 / 译文，逐级加码；录音时自动记下这句用了几级提示。
- **脱稿率**：报告里单列"多少句是在无提示下录完"，带提示的分数不混着算。
- **自动留白**：每句播完停 0/2/3/5/8 秒，倒数结束自动下一句，跟读时不用一直点。
- **多 take 回听**：同一句留最近 3 次录音，点哪次听哪次，直接听出自己有没有变顺。
- **生词本三色**：不认识 / 模糊 / 认识三色标记，按状态筛选，评一次按间隔重复排下次；到期的词在顶栏亮徽标。
- **素材库可编辑**：改标题、换分类、删整篇；分类可以自己建，删分类不删篇目。
- **音频缺失检测**：记录还在、文件没了会标「缺音频」，可就地上传新音频或按原始直链重下，句子与成绩不动。
- **音频缓存管理**：列出每个缓存文件的大小/时间/被谁引用，无引用的可一键清；缺文件的篇目可在同一面板里点「去修复」。
- **搜索与批量**：素材库顶部搜标题/分类/来源；「批量」勾多篇后可一次移到某个分类或一次删掉。
- **缓存保留**：可设「只保留最近 7/30/90 天」，清理时只动无引用且过期的文件。

## 当前边界

`v0.1.0` 首先是可用的电脑端精听与背诵工具，不等同于完整 IELTS 模拟考试系统。尚未包含：

- Listening / Reading 标准 40 题答题卡与整套模考计时；
- Writing Task 1 / 2 的四项评分与教师反馈流程；
- Speaking 发音、流利度、词汇和语法四项自动评估；
- 账号、多设备云同步、运营后台、订阅和客服系统。

这些能力适合在后续版本按独立模块逐步加入。

## 从源码启动

环境要求：Python 3.10-3.13，Windows 推荐使用 Python 3.12。

Windows：

```bat
start.bat
```

macOS / Linux：

```bash
bash start.sh
```

手动启动：

```powershell
python -m venv .venv
.venv\Scripts\python.exe -m pip install -r requirements.txt
.venv\Scripts\python.exe -m uvicorn backend.main:app --host 127.0.0.1 --port 8000
```

可选本地转写依赖：

```powershell
.venv\Scripts\python.exe -m pip install -r requirements-whisper.txt
```

## 测试

```powershell
.venv\Scripts\python.exe -m pip install -r requirements-dev.txt
.venv\Scripts\python.exe -m pytest -q
```

CI 在 Windows 上执行后端 API 冒烟测试与 Python 编译检查。

## 构建 Windows 便携包

```bat
build_app.bat
```

产物位于 `dist\IELTSRecite\`。PyInstaller 配置保存在 `IELTSRecite.spec`，可复现本地浏览器式桌面启动、内置 pip 和可选组件目录。

离线转写依赖可用 `make_wheels.bat` 生成，但 `wheels/` 与模型缓存不进入 Git 仓库。

## 数据、隐私与备份

- 默认数据目录：程序同级的 `data/`。
- 主数据库：`data/recite.db`。
- 音频缓存：`data/audio/`。
- 模型缓存：`data/models/`。
- 可用环境变量 `IELTS_DATA_DIR` 指定其他数据目录。
- 页面内的导出备份适合迁移个人学习记录。

公开仓库和 Release 资产不得包含 `recite.db`、个人音频、API Key、日志、模型缓存或诊断包。提交前请阅读 [`SECURITY.md`](SECURITY.md) 与 [`docs/CONTENT_POLICY.md`](docs/CONTENT_POLICY.md)。

## 贡献

欢迎提交问题、文档修正、测试、可复现 bug 修复和明确授权的原创练习素材。开始前请阅读 [`CONTRIBUTING.md`](CONTRIBUTING.md) 与 [`CODE_OF_CONDUCT.md`](CODE_OF_CONDUCT.md)。

## 许可证

- 应用源代码：Apache License 2.0。
- 本仓库原创文档：CC BY 4.0。
- 第三方依赖、模型、名称和素材：遵循各自的许可证或权利声明。
- 未经明确授权的 IELTS 官方题目、音频、PDF、书籍和商标素材不随本项目分发。

完整说明见 [`LICENSE`](LICENSE)、[`NOTICE`](NOTICE) 和 [`docs/THIRD_PARTY_NOTICES.md`](docs/THIRD_PARTY_NOTICES.md)。

## 想改代码先看这张地图

想先搞清楚「分数怎么来的、为什么不评发音」，看 [`docs/METHOD.md`](docs/METHOD.md)；想知道和常见精听产品差在哪，看 [`docs/COMPARISON.md`](docs/COMPARISON.md)。

`docs/dev/CODE_MAP.md` 把每个功能和它对应的文件、函数、行号、状态字段、测试逐条对上，`docs/dev/PROGRESS.md` 记着每一项的来龙去脉。改功能前后都要同步这两份，否则下一次没人找得到入口。

## 测试

后端与前端的四套内核用 Python/Node 原生测试跑，页面本身也有 jsdom 级回归：

```bash
python -m pytest -q          # 后端冒烟（跑前先停服务并删掉 data/）
npm install                  # 只为测试装 jsdom，业务代码零依赖
npm test                     # 70 条：内核 59 + 页面 11
```

## 目录结构

```text
backend/                 FastAPI API、本地数据、RSS、转写和翻译
static/                  浏览器界面与本地化前端资源
tests/                   API 与首次启动冒烟测试
docs/                    发布、商标、内容说明；METHOD.md 口径手册 / COMPARISON.md 定位对比
docs/dev/                功能—代码地图（CODE_MAP）与开发进度（PROGRESS）
.github/workflows/       Windows CI
desktop_launcher.py      PyInstaller 桌面启动入口
IELTSRecite.spec         Windows 构建配置
requirements*.txt        运行、转写和测试依赖
```
