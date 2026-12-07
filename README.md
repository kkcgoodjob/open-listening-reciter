# Open Listening Reciter

**能红笔批改的本地精听工作台**：把一段英文音频拆成句子，听写、精读、挖空、复述四步走完，错词错句自动进本、按遗忘曲线排复习——数据全部留在自己电脑上。

当前应用版本：`3.27.0`（发布标签 `v0.31.0`）｜ Windows 便携包，Python 源码可直接跑

![首屏：素材库、四步练习与今日目标](docs/screenshots/01-overview.png)

## 它到底解决什么

市面上的精听工具大多只能"听 + 看译文"，听写完对不对、哪个词听错了、下次该练哪句，全靠自己记。

这个项目把这条链补全了：

1. **听写完立刻知道错在哪**：逐词对齐原文，拼错 / 写错 / 漏实词 / 漏虚词 / 多写分开算，红笔标在你自己写的那句话上。
2. **错的东西会自己排队回来**：错词、错句、生词分别记账，按 6 小时 → 1 → 2 → 4 → 7 → 14 → 28 天的曲线排期。
3. **不联网也能用**：转写用本机 Whisper，词典与翻译有本地缓存，学习记录在本机 SQLite；只有你主动配置 AI 或翻译服务时才出网。

## 四步练习法

每一篇素材都按固定四步推进，右上角「下一步」一路走到底。

### 第 1 步 · 精听听写

盲听一句、写一句，写完 `Ctrl+Enter` 红笔批改。批改结果是**词级 diff**：绿=对、红=漏写、橙=拼错、灰=多写；点任意红/橙词可一键收进错词本（再点一下移出），鼠标停在单词上自动出释义卡，拖选一串词直接给整句翻译。

![红笔批改](docs/screenshots/02-dictation-redpen.png)

配套细节：听写草稿按句留存（切句再回来字还在，回填不重复记错）、清空分「只清文字」和「全清」两档、`Ctrl+Space` 在听写框里也能播当前句。

### 第 2 步 · 精读与时间轴

原文按生词本状态上色（生词蓝 / 学习中黄 / 已知绿），一键切意群、一键翻全篇；双击单词查词。挂载原声后可为每句打 A/B 点，单句复读精确到 0.1 秒。

![精读三色与时间轴打点](docs/screenshots/03-intensive-read.png)

### 第 3 步 · 挖空与模糊背诵

模糊（Blur）、四级挖空、全盲背诵三档递进，逐步撤掉文字支撑。

### 第 4 步 · 原速复述与录音自检

录下自己的复述，自动给出时长比、语速、停顿、起句延迟与 0–100 分，折算流利与连贯（FC）维度分；分数按句画成时间轴柱子，一眼看到哪句最弱。双轨波形把原声和你的录音上下对齐，直接写"比原声晚 0.42 秒"。

![复述评分与时间轴](docs/screenshots/04-retell-score.png)

## 错题本：错词和错句分开记

- **错词本**：按词聚合，拼错 / 写错 / 漏写分开计数，可整条加入词汇工作台参与复习。
- **错句本**：按句记录原句、你当时写的、这一句里到底漏听/听错在哪几处、当时正确率，可一键「去重听」跳回原句重写。

两者各自逐条删除、各自清空，互不牵连。

![错题本](docs/screenshots/07-mistake-book.png)

## 报告、周报与写作

- **自检报告**：单篇成绩单 + 近 7/30 天汇总，六指标并排，并逐条给「距下一档还差什么」。
- **学习周报**：把最近 7 天的录音分数、错题、口语、词汇排成一封邮件，可配自己的 SMTP 每周一自动发；不配邮箱就只在本机看。
- **PDF 学习笔记**：报告一键导出 PDF，不依赖外部组件。
- **写作**：粘贴作文看字数、句长、词汇多样性、连接词与冠词标点问题，历史版本可逐项对比、词级 diff 看改在哪；想要 band 估计可自行接 OpenAI 兼容接口（DeepSeek / 硅基流动 / 本地 Ollama），不配就只有本地规则体检。

![学习周报](docs/screenshots/05-weekly-report.png)

## 口语话题库

Part 1 短问 40 题、Part 2 cue card 16 张、Part 3 追问 30 题，cue card 带 1 分钟准备 + 2 分钟陈述计时环，练完记次数与时长。

![Part 2 cue card 计时](docs/screenshots/06-speaking-cue-card.png)

## 功能清单

**素材进来**

- 21 个实测可直连的英语播客 / 演讲源，缓存音频后自动转写并生成逐句文本库。
- 本地音频上传、RSS、SRT / VTT / LRC 字幕直接切句。
- 本地 Whisper 三档模型（tiny / base / small）可选，带下载进度；不装模型也能用手动打点。
- 导入前先体检：句数、词数、不重复词数、生词占比，超过 20% 提醒偏难。
- 素材库可改标题 / 换分类 / 建自定义分类 / 批量移动 / 批量删除 / 批量归档 / 按难度或掌握度排序。
- 音频缓存面板：列出每个文件大小与引用关系，无引用可一键清；文件丢了标「缺音频」并可就地补。

**练习与评分**

- 循环四档（关 / 单句 / 本段 / 整篇）、自动留白（0–8 秒）、自动开录、影子跟读。
- 复述提示三级（关 / 首词 / 主谓宾骨架 / 原文+译文），并记录这句用了几级提示 → 报告里单列「脱稿率」。
- 多 take 回听（同句留最近 3 次）、逐次进步曲线、填充词统计、词汇量与输入输出比。
- 全文背诵检测：不看稿整篇背，转写后逐句判「背下来 / 卡壳 / 没背出来」。
- 语调曲线（F0 + 句尾升降 + 与上次 DTW 相似度）、词级 IPA 与中文母语者易错点提示。
- 音素评分通道：预留外接模型目录，未接通时明确返回"不可用"，不影响其他功能。

**记忆与复习**

- 生词本三色（不认识 / 模糊 / 认识）、按篇目筛选、批量改状态、到期徽标、CSV / Markdown 导出。
- 句子级艾宾浩斯：低于 70 分的句子自动排期，复习中心一键跳回原句打卡；旧记录自动迁移、历史低分句可扫库补排。
- 难句本 / Anki：一键导出 zip（cards.tsv + 每句 1–3 秒原声切片），导进 Anki 就有声卡。
- 真题库：**不内置任何题目**，导入自己的题干与答案后逐题作答、当场批改、只重做错题，带正确率与 7 天趋势。
- 3D 知识星图：一篇一颗星，越熟越亮。

**工程与本地优先**

- 便携包冷启动自动重试；8000 端口被占用时自动换 8001–8010；连不上有「重试连接」与 `app.log` 提示。
- 全局搜索（`Ctrl+K`）跨篇搜标题 / 英文句子 / 中文译文，点结果直接跳句。
- 考试倒计时（`D-n`）、今日目标（分钟 / 句子 / 连续天数 / 热力图）、打卡卡片。
- 专注模式三档：轻档只关通知；中档再收起其他窗口、仍可切屏；深档锁前台，切屏与关闭都被拦，长按 3 秒或 `Ctrl+Alt+Shift+Q` 才能退，最长 4 小时自动解除。
- 一键备份导入导出、数据目录可迁移、代理自动识别。

## 下载与运行

从 [Releases](https://github.com/kkcgoodjob/open-listening-reciter/releases/latest) 下载最新一版，两个资产按**日期 + 尾号**命名：

- `IELTSRecite_<日期><尾号>_portable.zip`：Windows 便携包（约 145 MB），解压即用；本地 Whisper 模型可在界面里按需下载。
- `IELTSRecite_<日期><尾号>_source.zip`：仅源码（约 2 MB），不是可执行包，给想自己跑或改代码的人。

包名里的时间戳形如 `20261207z`：前面是打包日期，末尾字母表示当天第几个包（`a`、`b`…`z`，满了次日从 `a` 重新起）。升级时旧包可以整个删掉，`data/` 目录留着就不丢记录。

Windows 使用步骤：

1. 解压整个 ZIP，不要只把 `IELTSRecite.exe` 拖出来。
2. 双击 `IELTSRecite.exe`，程序起本地服务后自动打开浏览器。
3. 首次启动生成空的 `data/`，不含任何人的学习记录、音频或密钥。
4. 退出请关程序窗口；所有数据在 EXE 同级的 `data/`。

校验下载（PowerShell）：

```powershell
Get-FileHash .\IELTSRecite_<日期><尾号>_portable.zip -Algorithm SHA256
```

## 从源码启动

环境要求：Python 3.10–3.13（Windows 推荐 3.12）。

```powershell
python -m venv .venv
.venv\Scripts\python.exe -m pip install -r requirements.txt
.venv\Scripts\python.exe -m uvicorn backend.main:app --host 127.0.0.1 --port 8000
```

也可以直接 `start.bat`（Windows）/ `bash start.sh`（macOS、Linux）。需要本地转写再装：

```powershell
.venv\Scripts\python.exe -m pip install -r requirements-whisper.txt
```

## 测试

后端与前端各有一套，都是语言原生测试，不需要额外框架：

```bash
python -m pytest -q     # 后端 64 条（跑前先停服务、删掉 data/，否则首启动用例会挂）
npm install             # 只为测试装 jsdom，业务代码零依赖
npm test                # 前端 292 条：内核 + 页面级回归
```

`npm test` 的三档脚本：`npm run test:core`（对齐 / 评分 / 报告内核）、`npm run test:ui`（jsdom 页面回归）、`npm test`（全跑）。CI 在 Windows 上执行后端冒烟测试与 Python 编译检查。

## 构建 Windows 便携包

```bat
build_app.bat
```

产物在 `dist\IELTSRecite\`，PyInstaller 配置见 `IELTSRecite.spec`。离线转写依赖用 `make_wheels.bat` 生成；`wheels/` 与模型缓存不进 Git。

## 数据、隐私与备份

- 默认数据目录：程序同级 `data/`（可用 `IELTS_DATA_DIR` 或 `config.json` 改）。
- 主库 `data/recite.db`，音频 `data/audio/`，模型 `data/models/`，AI 密钥 `data/ai_config.json`。
- 服务只监听 `127.0.0.1`；关闭程序不会向本项目服务器上传任何学习数据，项目本身也不运行远端用户服务器。
- 公开仓库与 Release 不含 `recite.db`、个人音频、API Key、日志或模型缓存。提交前请读 [`SECURITY.md`](SECURITY.md) 与 [`docs/CONTENT_POLICY.md`](docs/CONTENT_POLICY.md)。

## 当前边界

说清楚不做什么，比列功能更有用：

- **不做完整模考系统**：没有 Listening / Reading 标准 40 题答题卡与整套计时（真题库是自建题库 + 逐题批改，不是官方卷面）。
- **不评 Speaking 四项分**：发音、语法、词汇、流利度里只有"流利与连贯"用时长和停顿做了折算（FC），其余三项不打分；音素功能给的是**这个词该怎么念**（cmudict + 规则兜底），不是对你录音的音素识别；音素评分留了外接模型的通道，默认未接通。
- **写作不是评分器**：本地只做规则体检（字数、句长、多样性、连接词、冠词标点、空泛词），不是 band 分；要 band 估计得自己接 AI 接口，结果仅供参考。
- **没有账号体系**：没有云同步、多设备、教师端、运营后台、订阅和客服；换机器请用备份导出。
- **Linux / macOS 未出安装包**：源码可跑，打包只做 Windows。

## 版本与文档

一版一节，四段固定（改了什么 / 为什么 / 怎么改 / 怎么验）：[`docs/版本记录.md`](docs/版本记录.md)；只要一份单调递增的改动列表就看 [`CHANGELOG.md`](CHANGELOG.md)。最新一版是 `v0.31.0`（应用 `3.27.0`），加了学习周报邮件、PDF 学习笔记与音素评分通道。

口径与定位：

- [`docs/METHOD.md`](docs/METHOD.md)：分数怎么来的、为什么不评发音。
- [`docs/COMPARISON.md`](docs/COMPARISON.md)：和常见精听产品差在哪。
- [`docs/dev/CODE_MAP.md`](docs/dev/CODE_MAP.md)：功能 → 文件 → 函数锚点 → 状态的对照表，改代码前先看这张。
- [`docs/dev/PROGRESS.md`](docs/dev/PROGRESS.md)：每一项功能的来龙去脉。

## 目录结构

```text
backend/                 FastAPI API、本地数据、RSS、转写、翻译、周报邮件、PDF 导出
static/                  单页界面（index.html）+ 对齐/评分/词汇/复习/报告/星图等前端内核
tests/                   后端 pytest 与首次启动冒烟测试
docs/                    口径、定位、商标、内容政策、版本记录；dev/ 是代码地图与进度
docs/screenshots/        产品截图（本 README 用图）
.github/workflows/       Windows CI
desktop_launcher.py      桌面启动入口（选端口、起服务、开浏览器）
IELTSRecite.spec         Windows 构建配置
requirements*.txt        运行、转写、测试依赖
```

## 贡献与许可

欢迎问题、文档修正、测试、可复现 bug 修复与明确授权的原创练习素材。开始前读 [`CONTRIBUTING.md`](CONTRIBUTING.md) 与 [`CODE_OF_CONDUCT.md`](CODE_OF_CONDUCT.md)。

- 应用源代码：Apache License 2.0；本仓库原创文档：CC BY 4.0。
- 第三方依赖、模型、名称与素材遵循各自许可证；未经授权的 IELTS 官方题目、音频、PDF、书籍与商标素材不随本项目分发。
- 完整说明见 [`LICENSE`](LICENSE)、[`NOTICE`](NOTICE)、[`docs/THIRD_PARTY_NOTICES.md`](docs/THIRD_PARTY_NOTICES.md)。

> 本项目是独立开源软件，与 IELTS、British Council、IDP、Cambridge University Press & Assessment 及其关联机构没有隶属、授权或背书关系。详见 [`docs/TRADEMARKS.md`](docs/TRADEMARKS.md)。
