# 未发布（十三）：六指标看板、全文背诵检测、语调曲线、意群切分

- **六指标看板**：报告里新增「六指标」，把综合分 / FC 折算 / 时长比 / 语速 / 停顿次数 / 词级命中并排画成六条曲线，一眼看出是哪一项在拖分。
- **全文背诵检测**：第 4 步「整篇背一遍」——不看稿从头背到尾，录完自动转写，逐句告诉你「背下来了 / 卡壳 / 没背出来」，并给出全文完成度和没说出来的词。
- **语调曲线**：每次复述顺带画一条基频 F0 曲线，标出「句尾下坠 X 个半音」，并和你上一次的曲线做 DTW 比对给出相似度（只比形状，不比男女声音高）。
- **意群切分**：第 2 步「显示出意群」，按标点与连词把长句切成 `A / B / C`，读的时候知道在哪儿换气。
- 新增零依赖内核 `static/recite.js` / `prosody.js` / `chunking.js`，`npm test` 从 90 条涨到 110 条。

# 未发布（十二）：尝试历史与曲线、录音词级对照、十篇里程碑、字幕导入

- **逐次进步**：复述卡片底部显示最近 12 次的分数柱与差值，知道这句到底有没有变好。
- **录音词级对照**：把录音转成文字跟原句逐词对一遍，列出漏读 / 读错的词与命中率。
- **十篇里程碑**：报告里新增一栏，按篇目顺序看「未开始 / 进行中 / 已完成」和均分折线。
- **字幕导入**：支持 SRT / VTT / LRC，自动切句并把字幕时间点当作逐句时间轴。

# 未发布（十一）：历史低分句补排

- 复习中心顶部会提示「有 N 句历史低分句还没进计划」——来自你以前录过的复述分数和连错两次的难句。
- 点「一键补排」即可全部排进艾宾浩斯队列，并且立刻算到期，不用再等一天；已归档篇目不扫。

# 未发布（十）：拉取中心的链接会留下，缓存能暂停、能看进度

- 拉取完的节目链接常驻在「已保存的链接」里，关窗口、刷页面都还在；每个渠道有 × 可以单独关掉。
- 缓存改成后台任务：关掉弹窗照样下载，顶栏徽标显示还在跑几个，跑完自动进素材库。
- 每条节目都有进度条和 `4.0 MB / 9.5 MB · 42%` 明细；下载中可「暂停 / 继续」，× 是停止并删除文件。
- Whisper 安装与模型下载也有进度条（组件约 300MB、base.en 模型约 145MB）。

# 未发布（九）：界面也有了自动化测试，顺手修掉归档与徽标的三个 bug

- 新增页面级测试：把 `static/index.html` 放进 jsdom 真的点按钮，11 条用例覆盖首屏、步骤切换、听写批改、时间轴、报告、归档、复习徽标、设置面板、离线兜底。`npm test` 现在 70 条。
- 归档修好：归档最后一篇后不再"素材库空了、编辑器还停在它上面"，直接回到空态；空态文案会提示还有几篇在归档里、去哪儿恢复。
- 徽标修好：页面刚打开时到期复习数不再显示 0，也不会因为渲染顺序把状态误标成"离线模式"。
- 浏览器兜底生效：`loadLocalState()` 真正接上了，后端没起时也能接着上次练，且不会用旧副本盖掉数据库里的新进度。

# 打包验证：便携版自己装 Whisper（v0.2.0 发布包实测）

20 MB 的便携包里没有 Python 依赖，音频转文字靠应用内一键安装，不用另外装 Python。

- 设置 →「AI 转文本组件（Whisper）」→ 一键安装：把包内自带的 pip 当解释器，装到程序目录的 `libs`（跟程序走，换数据目录不受影响），装完即时生效。
- 实测：约 40 秒装完，`libs` 286.3 MB，`av 18.1.1`；随后用一段合成英文音频跑通转写，逐词一致。
- 完全离线可用 `make_wheels.bat` 生成 wheels 目录放 exe 旁边，按钮会自动切成「离线安装」。

# v0.2.0：从"能练"到"知道练得怎么样"

这一版没有推翻任何旧功能，都是增量接入。核心变化是：软件开始能对练习过程给出可核对的数据，而不是只记录"练过了"。

- 听写判定换成词级对齐内核，区分拼错 / 写错 / 漏实词 / 漏虚词 / 多写。
- 错词本：红笔批改自动沉淀，按次数排序，一键进词汇工作台。
- 同速复述量化 + 流利度（FC）折算，每条扣分都写清依据。
- 复述分数时间轴：一句一根柱，点击跳句。
- 录音默认临时保留可回听，可开启自动保存并自选保留策略。
- 自检报告：单篇 + 近 7/30 天汇总，可导出 Markdown。
- 收尾归档：收起但数据不删，随时恢复。
- 句子级艾宾浩斯：低于 70 分自动排期，复习中心可一键跳回。
- 连读/弱读嫌疑提示：漏掉的虚词高亮，建议 0.75 倍速跟读。

# 未发布（八）：练完的篇目可以收起来；复习下沉到「句子」

## 收尾归档

篇目头部多了「归档」。练透的篇目收进归档区，列表立刻清爽，录音、分数、错词一条不删。

- 默认不在素材库出现；左下角「显示已归档（N）」随时展开。
- 归档卡片上写着"某日收尾 · 录 2/2 句 · 平均 78 分"，点「恢复」回到列表。
- 归档当前篇目会自动切到下一篇，不会停在空白页。

## 句子级艾宾浩斯

以前复习只能整篇排期，可真正该回炉的往往是"这一篇的第 2 句"。

- 复述或听写**低于 70 分**的句子，自动排进复习：1 → 2 → 4 → 7 → 15 天。
- 复习中心分成两段：「按篇目」照旧，「按句子」列出篇目 + 第几句 + 上次分数 + 当前轮次。
- 到期的标红置顶，一键「去复述」跳到那一句；打卡按轮次往后推。
- 没到时间不让打卡——"提前打卡会让遗忘曲线失效"。
- 同一句已经在计划里，不会被反复重置；分数拿不到的句子不排，不猜。

# 未发布（七）：近 7 / 30 天汇总，看清"这一周练得对不对"

报告弹窗顶部多了三个切换：**本篇 / 近 7 天 / 近 30 天**。

- 换到近 7 天，看到的是这周的整体盘：练了几天、累计多少分钟、平均几分、几句过了 85。
- 按天一行一天：哪天只录了 1 句、哪天平均分掉到 70，一眼看出来。
- 按篇目排序，最烂的排最前，附"最弱一句"是哪句。
- 「最该回炉的句子」只收 85 分以下的；如果这周录的全在 85 以上，它会直接说"可以换更难的素材了"。
- 底部建议会点出频率问题，比如"这 7 天只有 3 天在练，稳定性比单次时长更重要"。
- 导出的文件名也会变：`练习汇总_近7天_20261206.md`。

现在每次计时会按天记账，之前只有"今日专注"，跨天就清零，汇总拿不到按天数据。

# 未发布（六）：整篇自检报告，能看也能导出

顶栏多了一个「自检报告」：练完一篇，不用自己拼数字了。

- 一张总览：已录音几句、平均分、FC 折算均值与区间、85 分以上几句、最弱一句是第几句。
- 一张逐句表：综合分、FC、时长比、语速、停顿，外加"跟上了 / 差一点 / 要重练"的标签。
- 需要重练的句子单独列出来，每句配一条能立刻执行的话，比如"比原声慢 28%，先把语速压到跟原声一致""句中断了 3 次，按意群切分后一口气说完"。
- 错词本按出现次数排好，直接看出哪个词最该今天回炉。
- 底部两个按钮：**复制 Markdown** 和 **导出 .md**，存档、贴群里、发给口语搭子都行。

报告只写时长、停顿这类能测出来的东西；词汇、语法、发音依旧不下结论。

# 未发布（五）：流利度折算（只折算 FC，不编造另三项）

第 4 步的自检卡片底部多了一行：**流利度折算 ≈ 7.0（口语 FC 维度）**，后面跟着"为什么是这个分"。

- 折算依据只有能量化的东西：与原声的时长偏差、停顿占说话时长的比例、断了几次、最长一次停了多久、起句犹豫多久。
- 每一项扣分都会写成一句人话，例如"时长偏差 8%，节奏基本跟上；停顿只占 11%，基本流畅"。
- **词汇、语法、发音三项不折算**：那需要语义和音素级评估，靠现有数据只能瞎猜，页面上也直接写明这一点。
- 分数夹在 4.0–8.0 之间、按 0.5 取整，避免给出比考官还精确的假精度。

# 未发布（四）：录音可以留下来了

第 4 步的录音，现在一边出分一边能自己回听，而且存不存由你决定。

- **默认临时保留**：录完就能回放、切句再切回来还在，刷新或关页面才释放，不占磁盘。
- **可选自动保存**：设置 → 录音 → 勾上「自动保存每次复述录音」，之后每段录音写进本地 `data/audio`，下次打开还能回听同一句当时怎么说的。
- 临时录音旁边有「保存这段录音」，想留档随手一点；已保存的有「删除录音」，连文件带记录一起清掉。
- 状态行会明确告诉你这段是"临时"还是"已保存到本地（时间）"，不用猜。

# 未发布（三）：复述分数时间轴

第 4 步顶部多了一条时间轴：一根柱子 = 一句。

- 高度是分数、颜色分三档（≥85 绿 / 70–84 黄 / <70 红 / 未录灰），悬停能看到这句的时长比、WPM 和停顿数。
- 点任意柱子直接跳到那一句，重录即可，不用翻页找。
- 卡片右上角给出「平均分 · 通过几句 · 最弱是哪句」，一眼看出整篇哪里最虚。
- 每录完一句自动刷新，未录的句子不会把平均分拉低。

# 未发布（二）：错词本 + 同速复述自检

## 听写错词自动沉淀
- 批改时把写错、写漏的**实词**记进「错词本」（顶部新增入口），漏 the/of/a 这类虚词不入库——那是连读问题，不是词汇问题。
- 词条按错误次数排序，标签区分「拼错 / 写错 / 漏写」，可一键「加入词汇工作台」写进生词本。
- 同一句**连错 2 次**自动加入难句本，不用手动收藏。

## 第 4 步录音现在会给分
- 录完自动算出：综合分、**时长比**（比原声快/慢多少）、**WPM**（含原声参照）、**停顿处数与时长**、**起句延迟**。
- 直接给建议：「比原声慢 8%，先压住语速再逐词咬准」「中间停 1 次（0.7s），多是忘词」。
- 打过时间轴的句子用时间轴做参照；没打点就只算停顿与起句，卡片上会标注。
- 纯本地信号处理，不联网、不需要语音识别。

## 工程
- 新增 `static/speech.js`（复述量化内核）与 6 条 Node 测试；CI 增加 Node 22 步骤跑前端核心测试。

# 未发布：听写判定换成对齐内核

- 红笔批改不再用「最长公共子序列」，改用编辑距离对齐：写错一个词只扣一次分（以前会同时算漏写+多写，扣两遍）。
- 新增「拼错 / 写成别的词」的区分：拼错（recieve）显示橙色，悬停能看到你写的原词；写成别的词（cat→dog）单独计数。
- 漏词分两类：漏掉 the / of 这类弱读功能词算「连读没听出来」，漏掉实词算「没记住」，提示文案分开。
- 缩写、数字、连字符不再误判：don't / do not、3 / three、well-known / well known 视为同一句。
- 结果框下面多一行错因小结，句子里词都对但顺序串了会额外提醒。

# v2.6.3：一个专用的翻译接口面板（三档任选）

设置里原来的「引擎下拉 + 一堆输入框」换成了三张卡，点哪张用哪张：

## ① 免费接口（默认）
- 直接调 `api.mymemory.translated.net`，**零配置**，国内可直连。
- 限制写在面板上：匿名额度约 5000 字符/天、长句偶尔漏译；整篇翻时个别句子失败，再点一次「一键翻译本篇」会补上。
- 新装默认就是这一档，不填任何东西也能翻。

## ② 厂商 API
- 内置 7 家预设 + 自定义：硅基流动 SiliconFlow、DeepSeek、火山方舟（豆包）、阿里通义千问、智谱 GLM、Moonshot Kimi、OpenAI，全部走 OpenAI 兼容的 `/chat/completions`。
- 选中厂商后**接口地址和模型名自动填好**（模型名带下拉候选，也能手输），只需贴自己的 API Key。
- 自定义那档可以接任何 OpenAI 兼容端点（本地 LM Studio、vLLM、公司内网网关都行）。

## ③ 本地模型
- 自动探测本机 Ollama（默认 `http://127.0.0.1:11434/v1`），「刷新本机模型」会列出已装模型供选择（这台机器是 `qwen3.5:9b`）。
- 走 Ollama 原生接口并关闭思考模式（`think:false`）+ `format:json` + 8192 上下文，8 句约 6 秒；模型偶尔把两句并一句时自动对半拆批重试，实在不行才退回免费接口。

## 公共行为
- 面板右上角徽标实时显示当前档位：`免费 MyMemory` / `厂商 API` / `本地 · 模型名`。
- 「测一句」按当前档位试翻一句并把结果/错误直接写在下面。
- 不管用哪档，译文都写进 `data/recite.db`（`trans_cache` + 篇目 `cn`），同一句永不重复翻；换档也不会丢已翻好的。
- 旧配置自动兼容：`mymemory → free`、`ai → vendor`。

# v2.6.2（按你这次的两条反馈改）

## 1. 按段落真的按段落了
之前「按段」只是把一句句卡片套了个外框，看着还是一句一行。现在每段是**一整块连续英文**（句子之间自然连排，单词照样悬停出释义），下面直接挂这一段的整段中文；需要发音、打点、收藏时展开「逐句精修」，里面还是原来的句子卡。

- 段头给你：段落 N · 几句 · #起–#止 · 起止时间
- 「▶ 播放整段」从段首时间戳播到段尾
- 「译此段」只翻这一段（段内已译的句子跳过）

实测 293 句那篇：54 段，首段 4 句、63 个可悬停单词，54 段译文全部有内容，切回「按句」立即还原 293 张句子卡。

## 2. 翻译改用本地大模型（也可以换云端 AI）
新增翻译引擎设置：**设置 → 翻译引擎**。

- 默认走本机 Ollama（`http://127.0.0.1:11434/v1`），「检测本机 Ollama」会列出已装模型并自动填好。
- 也支持任何 OpenAI 兼容的云端接口（SiliconFlow / DeepSeek / 火山方舟…），填地址 + 模型 + Key 即可。
- 引擎可选：自动（AI 优先，失败退回机器翻译）/ 只用 AI / MyMemory / 百度 / Google。
- 关键细节：走 Ollama 时用的是原生 `/api/chat` 并关掉「思考」（`think:false`）+ `format:json` + 上下文 8192，同样 8 句从 26 秒降到 6.5 秒；偶尔模型把两句并成一句（条数对不上）会自动对半拆批重试，实在不行才退回机器翻译。

**译文全部保留**：每句译文写进 `data/recite.db` 的 `trans_cache` 与篇目 `cn` 字段，同一句永不重复翻；关掉程序、换机器（带上 data 目录）都还在。旧的两篇已用本地模型整篇重译：293 + 628 句，`trans_cache` 里 826 条全部来自 AI。

## 顺带
- 整篇一键翻译的批量从 8 句提到 20 句/次，整篇 900 句级别现在 4–5 分钟跑完（本地 9B 模型）。
- 顶部“翻译引擎”徽标会显示「AI 就绪 / 未配置 AI / MyMemory」，「测一句」能直接看到当前链路通不通。

# 修复记录（v2.0 Pro → v2.6）

## 〇·新（v2.6）：原文划词释义 + 整句翻译 + 程序自己走代理

# v2.6.1 补丁（按你的四条要求改）

1. **精读里的词频去掉了**：划词浮层只剩「音标 + 中文释义 + 三个按钮」，不再显示 zipf 分档，也不再统计"在你导入的篇目里出现 N 次"。（词汇面板里那个完整词条仍保留分档，那是词典页。）
2. **一键翻译本篇**：精读工具栏多一个按钮。点一下就从第一篇没翻译的句子开始，每批 8 句并发翻，按钮上实时显示 `翻译中 12/277`；**再点一次停止**，翻好的全部保留，下次点会接着翻剩下的。生成时不再一句句点。
3. **查看原文也能划词 + 有整句译文**：精听精写里点「查看原文」，露出来的原文每个词都能悬停出释义，下面自动挂这句的中文。难句本里的句子也一并支持划词。
4. **精读支持「按句 / 按段」切换**：工具栏左上角两个按钮。按段时按「句间静音 ≥0.8s 或累计 6 句」切段，每段给一个标题（段落 N · #起–#止 · 几句 · 起止时间），段内仍是原来的句子卡片（发音、打点、收藏都在）。

实测（293 句那篇）：切成 54 段，首段 4 句 `00:00 — 00:21.84`；一键翻译 15 秒推进 8 句并持续刷新进度；点停止后按钮变「已停止（翻好的已保存）」，4 秒后复位成「一键翻译本篇」。

顺带把整篇翻译改成服务端并发（4 路），比之前串行快约 4 倍。

### 1. 原文里悬停 / 点单词就出释义
Step 2 的英文句子按词切成 `<span class="gs-w">`（一期 293 句约 4615 个词），鼠标悬停 200ms 出浮层：
音标 · 词频段 · 前两条中文释义 · 在你导入的篇目里出现几次，底部三个按钮「+ 生词本 / 完整词条 / ▶ 发音」。
点一下即钉住（再点空白处消失），点「完整词条」直接跳到词汇面板并把这个词查好。
实测：`if` → /ɪf/ · 高频 · conj. 如果…（语料出现 52 次）；`doom-scrolling` 这种带连字符的复合词也能整词命中（未收录，但有释义）。
浮层自动避开屏幕右/下边界（实测 right=1167 < 视口 1474，无溢出）。

### 2. 句子下方挂整句中文
每句英文下面多一行中文。三种触发方式：
- 点这句话里的任意单词 → 这句的中文自动补上；
- 直接点那行占位提示（"点这句里的单词看释义，或点这里翻整句"）；
- 打开「显示中文翻译」时，占位提示会全部出现在每句下面。

**故意不做"一键翻译全文"自动跑**：一篇 293 句，逐句请求会把免费翻译源打爆（MyMemory 匿名额度约 5000 字符/天），所以是按需触发；翻过的写进 `trans_cache` 表和篇目 `cn` 字段，第二次不再联网。
翻译源顺序：百度（自己填 appid/key 才启用）→ Google（走代理）→ MyMemory（国内直连可用的兜底）。
实测（GB 网络、代理节点挂掉的情况下）：`So Behemoth tells the story of a fictional cellist named Alex Sarian.` → 「《巨兽》讲述的是一位名叫Alex Sarian的虚构大提琴家的故事。」provider=mymemory，并已写回 `app_state`。

### 3. 程序现在真的会用你开的代理
**根因**：Python 只读 `HTTP_PROXY / HTTPS_PROXY` 环境变量，**完全不看 Windows 的「系统代理」**。所以 Clash 开着、浏览器能翻，程序照样直连超时——之前拉 TED / BBC RSS 报 `ConnectTimeout` 就是这个。
现在：
- 自动读注册表 `HKCU\...\Internet Settings` 的 ProxyEnable / ProxyServer（本机识别到 `http://127.0.0.1:7897`，来源「系统代理」）；
- 注册表没有就扫常见端口 7897 / 7890 / 10809 / 10808 / 1080 / 8889，逐个 TCP 探活；
- 设置面板新增「网络代理」：自动 / 手动填 / 关闭 三档，加一个「测一下」按钮，分别列出每个目标「直连」和「代理」的连通性与耗时；
- 拉 RSS、下载音频、抓网页稿、查有道、装 Whisper（pip 子进程）全部走同一个 `_http_client()`；
- 国内源（有道词典、MyMemory、百度翻译）显式 `use_proxy=False`，避免被挂掉的节点带死——第一版把 MyMemory 也塞进代理，结果 `ConnectError`，走直连才通。

实测（本机当前状态）：TED / BBC 直连 6.1s 超时、代理 5.2s `ConnectError`——**代理端口在监听，但出国全部不通**。mihomo 日志给出的原因是节点 `hk01ngnmsl.sys-metric-report.com:8443` `context deadline exceeded` / `i/o timeout`，即订阅里的节点本身连不上（这个域名形态很像占位/失效节点）。这不是程序的问题，换节点或更新订阅即可，换完点「测一下」会立刻变成「通 xxx ms」。

### 4. 顺手修的
- `/api/dict/stats` 改名 `/api/dict-stats` 后 vocab.js 还指着旧地址，统计行一直是空的 → 已改。
- `/api/passage/translate` 写库时 `INSERT OR REPLACE` 少了 `kv_store.updated_at`（NOT NULL）→ 500。改成 `ON CONFLICT DO UPDATE` 后正常。

---

改动范围：`backend/main.py`、`static/index.html`、`start.bat`、`start.sh`、`requirements*.txt`、`README.md`，新增 `static/vendor/`、`wait_ready.py`、`.gitignore`。
所有改动都在本机跑过冒烟测试，验证结果见文末。

## 〇·新（v2.3）：界面重做 + 可配置快捷键/外观/缓存 + 便携打包

一次解决四个使用中最碍事的问题。

### 1. 快捷键可以自己改
原来 `Ctrl+Space` 被写死在全局 keydown 里，和中文输入法的切换键冲突，且无法改。现在：
- 键位用 `修饰键 + KeyboardEvent.code` 归一化表示（`Ctrl+Space`、`Alt+ArrowLeft`、`Alt+KeyL`…），匹配与显示分离；
- 设置面板里点键位框 → 直接按下新组合 → 立即生效，`Esc` 取消；
- 新组合被别的动作占用时**拒绝写入并提示是谁占了**，不会静默覆盖；
- 侧栏"高频快捷键"卡片改为动态渲染，跟着配置走；
- 光标在输入框里时仍然只放行"红笔批改"，其余组合键交还输入法——这条原有行为保留。

实测：把播放改成 `Alt+Space` 后新键位触发 1 次、`Ctrl+Space` 触发 0 次；输入框内按 `Alt+Space` 不劫持；与"上一句"冲突时提示"「Alt + 空格」已经用于「播放当前句」"。

### 2. 界面：白纸极简排版 + 工作台结构
不再逐段改 Tailwind 类，而是加一层 `static/theme.css` 变量皮肤，把 indigo/slate 色板整体映射到纸质调色：
- 米白纸底 + 纯白卡片 + 1px 细描边，去掉所有阴影；
- 强调色收成一个（默认印泥赭红 `#9a3f2f`），步骤标签改成"下划线选中态"，减少色块；
- 英文句子换衬线字体、字号/行高走变量，专门为长时间精读调过；
- 听写框改成"一条底线"的手写式输入，聚焦时底线变强调色；
- 新增夜间主题（同一套变量换值）。
所有可调项都暴露成 CSS 变量，界面里改的是 `<html style>`，`theme.css` 里改的是默认值，两边互不干扰。

### 3. 缓存位置可选
- 数据目录优先级：`IELTS_DATA_DIR` 环境变量 > `config.json` 的 `data_dir` > 默认 `data/`；
- 新增 `GET/POST /api/settings`：写入前会**实际探测目录可写**，写不了直接报错；被环境变量接管时明确提示改不动；
- 切换目录后首次启动会把旧的 `recite.db` 和 `audio/` 复制到新目录，避免"换了盘进度归零"（实测 2 个篇目 + 24MB/44MB 音频完整迁移）；
- `/api/health` 与设置面板都显示当前生效目录。

### 4. 可以打包成桌面软件分享
新增 `desktop_launcher.py` + `build_app.bat`（PyInstaller one-dir）：
- 双击 exe → 起本地服务 → 轮询 `/api/health` → 自动开浏览器；端口被占时直接开页面，不会起第二份；
- 数据目录自动指向 exe 同级的 `data/`（`--add-data` 把 `static`、`backend` 打进包内只读区，进度写到包外）；
- 输出 `dist\IELTSRecite\` 约 35MB，压缩后可直接发给没装 Python 的人。

踩到一个坑并修掉：`--windowed` 打包后 `sys.stdout/stderr` 是 `None`，第一句 `print()` 就抛异常、进程静默退出。现在启动器会把标准输出接到空设备，并把真正的诊断写进 exe 同级的 `app.log`。另把 uvicorn 的 `log_config` 关掉——默认配置会往 `None` 流上挂 handler。

打包版默认 `--exclude-module faster_whisper/ctranslate2/av`，所以 35MB；需要 AI 转文本就用源码版。

### v2.3.1：便携版也能接源，但提示要说人话

实测打包版：`/api/sources` 返回 21 条，RSS 拉取正常，导入 22 秒出 13 句（文本来自 official_webpage 兜底）。

唯一不适用的是 Whisper 缺失的提示——原来让用户去跑 `.venv\Scripts\pip install`，而打包版没有 `.venv`，照着做必然失败。现在按 `sys.frozen` 分支：打包版直接说「本身不含 Whisper，要逐句时间轴请用源码版」；源码版才提示装依赖。

### v2.3 验证
```
health / index / theme.css          200（源码版 + 打包版各测一遍）
设置面板                            5 个快捷键行、6 个色板、3 个滑块、目录回显正常
快捷键录制 Alt+Space                生效；旧 Ctrl+Space 失效；输入框内不劫持
冲突检测                            拒绝写入 + 提示占用者
夜间主题 + 字号 19px + 行高 2.3      立即生效，state 持久化
缓存目录换到 D:\ielts-cachetest2    重启后 health 显示新目录，2 篇目 + 2 音频迁移完成
打包版 IELTSRecite.exe              首启 12 秒内可访问，首页 130KB 含设置入口，data 落在 exe 旁
运行时异常                          0
```

## 〇·新（v2.5）：词典 + 生词本 + 背单词

### 1. 词典（右下角「词汇」按钮）
- 查任意英文单词：中文释义、英/美音标、真人发音、词形变化、双语例句；
- 数据走有道 `jsonapi`，**查过就写进本地 SQLite 缓存**，断网还能回看；
- 每个词都标两套频次：**通用词频分档**（高频 / 中频 / 低频 / 生僻，内置 57,294 词的 zipf 表，跟包只占 0.82MB）＋ **在你自己语料里出现几次、出现在哪句**。

### 2. 生词自动分析
- 「从我的语料里提取生词」：扫已导入篇目，按词频门槛（默认 zipf < 3.9，即非常用词）筛候选，显示每个词出现次数和例句；
- 支持单个加入 / 勾选批量加入；已在生词本里的自动跳过。

### 3. 生词本
- 词条带音标、释义、来源句、频段、复习状态；
- 点词直接跳回词典看详情，可删除。

### 4. 背单词（不是简单翻卡）
- 简化版 **SM-2 间隔重复**：不认识 → 10 分钟后再来（并降 ease）；模糊 → 间隔 ×0.6；认识 → 间隔 ×ease；
- 正面只有词 + 发音，空格翻面，`1/2/3` 打分，顶部显示进度与本轮「认识」数；
- 到期词自动进队列，没到期时取 20 个自由复习。

### 5. 顺手修掉一个会吞数据的问题
打包好的库 + 另一个没有 localStorage 的浏览器（比如无头截图）打开同一端口时，那个空状态会把服务端的篇目覆盖掉。现在 `/api/state` 加了防护：**服务端已有篇目时，拒绝用空状态覆盖**，除非显式 `?force=1`。

## 〇·新（v2.4）：便携版自带 pip，装 Whisper 只要点一下

用户的原话是"便携版要保留 pip 功能"。做成了：**exe 自己就是 pip 解释器**。

### 1. `IELTSRecite.exe --pip <任意 pip 参数>`
`desktop_launcher.py` 新增 `--pip` 分支：frozen 状态下把 exe 当解释器调用 `pip._internal.cli.main`，参数原样透传。也就是说：

```
IELTSRecite.exe --pip --version
IELTSRecite.exe --pip install --target libs 某个包
IELTSRecite.exe --pip list
```

都能用，不需要系统装 Python。构建时 `build_app.bat` 加了 `--collect-submodules pip --collect-data pip`，exe 从 35MB 涨到 38.9MB。

### 2. 踩到的坑：frozen 下 pip 一装包就崩
`--pip --version` 正常，但 `--pip install` 直接抛：

```
pip._vendor.distlib.DistlibException: Unable to locate finder for 'pip._vendor.distlib'
```

原因不在 pip 逻辑，而在 `pip/_vendor/distlib/scripts.py`：Windows 分支在**模块导入时**就要 `finder(DISTLIB_PACKAGE).iterator("")` 去读自带的 `.exe` 启动器模板，而 `distlib.resources` 的 finder 是拿 `type(loader)` 去 `_finder_registry` 查表的——PyInstaller 冻结后 loader 是 `FrozenImporter`，这个表里没有，直接抛异常。

**绕法**：在启动器里先注册一个空实现的 `pip._vendor.distlib.scripts` 替身（`ScriptMaker` 返回空列表），因为这条链路根本不需要生成控制台脚本（faster-whisper / av / ctranslate2 都没有 entry_points）。pip 导入时直接命中替身，后续安装流程完全正常。

实测：`--pip install --target <临时目录> six` → `Successfully installed six-1.17.0`。

### 3. 设置面板新增「AI 转文本组件（Whisper）」
- `GET /api/whisper/status`：是否已装、是否在装、`libs` 占用体积、pip 日志末尾 6 行；
- `POST /api/whisper/install`：后台线程跑 `--pip install --upgrade --target <程序目录>/libs faster-whisper av<19`，日志落程序目录下的 `whisper_install.log`；
- 面板上「一键安装」按钮 + 实时滚动日志 + "打开组件目录"（复制路径），装完徽标从"未安装"变"已就绪"，不用重启程序；
- 卸载＝删掉程序目录下的 `libs` 整个文件夹。

实测（干净的便携包，没有任何 Python 环境）：点安装 → 3 分钟内装完 **286MB / 23 个包**（faster-whisper 1.2.1、ctranslate2 4.9.2、av 18.1.1、tokenizers、onnxruntime、numpy…）→ 立刻用它转写 24MB 的播客：**160 秒出 279 句**，带 start/end 时间戳。

### 4. 顺手修掉两个会咬人的细节
- **`libs` 改成追加到 `sys.path` 末尾**：pip 装依赖时会顺带装 `anyio`、`h11`、`click`、`packaging` 这些和 FastAPI/uvicorn 重名的包，插到最前会把程序内置版本顶掉。现在是内置优先、缺什么才去 `libs` 里找。
- **打包后数据目录解析**：原来 `BASE_DIR` 用 `__file__`，冻结后指到 PyInstaller 的临时解包目录；启动器又强行 `setdefault("IELTS_DATA_DIR")`，导致设置面板里改缓存目录永远显示"被环境变量接管"。现在后端自己判断 `sys.frozen`：数据/配置放 exe 同级，静态资源走 `_MEIPASS`，启动器不再碰这个环境变量。

### v2.4.1：离线装也行

不想让收包的人连 PyPI？跑一次 `make_wheels.bat` 得到 `wheels\`（24 个 wheel，87.8MB），丢到 exe 旁边即可：安装接口检测到本地 wheel 就自动加 `--no-index --find-links wheels`，完全不走网络，按钮文案也会变成「离线安装（本地 24 个 wheel）」。

实测（冻结态、`--no-index` 断网语义）：9 秒装完 286.3MB / 24 个包，比在线快一个数量级——wheel 已在本地，纯解压。

### v2.4 验证
```
exe --pip --version                 pip 26.3
exe --pip install six（冻结态）      Successfully installed six-1.17.0
干净目录一键安装 Whisper            286.3MB / 23 包 / 约 3 分钟，installed=true
安装后直接转写 ep_2670811785bc.mp3  160 秒 → 279 句，首句 "If you've ever found yourself doom scrolling..."
设置面板 Whisper 区块              徽标"已就绪"、占用 286.3 MB、0 个 JS 报错
缓存目录回显                       显示 exe\data，不再提示被环境变量接管
```

## 〇、v2.2：清空内置语料 + 分类素材源

### 1. 删掉 8 篇硬编码内置语料
**问题**：`BUILTIN_PASSAGES` 占掉 170 行 JS，内容固定且**全部没有配套音频**，Step 1 盲听/听写对它们永远不可用；主题也只有电影一篇能对上，其余与雅思题库无关。
**改法**：整块删除，`BUILTIN_PASSAGES` 留空数组（保留引用不炸），`state.activeId` 默认 `null`；删除篇目后不再回落到"内置第一篇"，改为回落到剩余篇目或空状态。

### 2. 空库不再白屏：新增引导页
`renderAll()` 现在按有无篇目切换 `#emptyState` / `#workArea`：空库时展示一张引导卡（说明导入链路）+ 4 张分类卡片（带可用源数量），点卡片直接打开对应分类的源面板。所有 `const p = getActivePassage()` 处统一补 `if (!p) return;`（共 18 处），另在删除、翻句、收藏、加复习、笔记 5 个直接取 `.id` 的 handler 里补前置判断——空库时任何交互都不再抛 `Cannot read properties of null`。

### 3. 源列表从"前端硬编码 4 条"改为读取后端目录
原来 `VERIFIED_RSS_SOURCES` 是前端第二份拷贝（且含已不可达的 BBC/TED），与后端 `OFFICIAL_SOURCES` 各写一遍，改一处必漂移。现在前端启动时 `GET /api/sources`，用返回的 `sources` + `categories` 渲染，**只维护后端一份**；`/api/sources` 同时返回每个分类的 `count` 和 `requires_proxy` 标记。

### 4. 源面板按分类分组 + 需代理徽标
弹窗顶部新增分类 chips（全部 / 电影美剧 / 名人访谈·TED / 科技心理科普 / 雅思口语 / 需代理），列表按分类分组渲染，每个源显示难度标签、单集大小、"需代理"黄色徽标。导入时把该源的 `category` 一起提交，篇目自动落到对应分类下（原来一律写死 `官方实时音频`）。

### 5. 源目录重建：21 个实测可用的分类源
探测方式不再拍脑袋：先用 iTunes Search API（`entity=podcast`）反查每个节目的真实 `feedUrl`，再对每个 feed 做一次真实 GET + 字节校验（确认有 `<enclosure>` 音频），共 81 个候选过滤出 41 个可用，再人工筛出 21 个。

| 分类 | 源 |
| --- | --- |
| 电影美剧 | The Rewatchables、The Big Picture、Pop Culture Happy Hour、How Did This Get Made?、Cinema Therapy |
| 名人访谈 / TED | How I Built This、Fresh Air、TED Radio Hour、No Stupid Questions、My Unsung Hero |
| 科技心理科普 | Hidden Brain、Freakonomics Radio、Science Vs、Radiolab、Ologies |
| 有趣的雅思口语 | IELTS Energy English 7+、All Ears English、Espresso English、The InFluency Podcast |
| 官方实时音频（需代理） | BBC 6 Minute English、TED Talks Daily |

**已弃用的源**（都实测过，别再试）：`esl.culips.com`（3 次串行 ConnectTimeout）、`lexfridman.com/feed/podcast/`（首次成功、后续连续超时，不稳定）、`rss.art19.com/tim-ferriss-show`（请求挂起不返回）、`voanews.com`、`allearsenglish.com` 站点首页（域名不通，但 megaphone 上的 feed 是通的）。

### 6. 本机网络实测结论（2026-12）
- 可直连：`megaphone.fm`、`simplecast.com`、`npr.org`、`libsyn.com`（部分 `art19`）、`itunes.apple.com`。
- 不可达：`bbci.co.uk`、`acast.com`、`huggingface.co`（故默认走 `hf-mirror.com`）、`voanews.com`。
- 因此 BBC / TED 两个源保留但标 `requires_proxy`，其余 19 个开箱可用。

### 7. v2.2 验证
```
GET /api/sources                     200  21 源 / 5 分类（5,5,5,4,2），官方源 requires_proxy=true
空库首屏                              引导卡 + 4 张分类卡片（含源数量），工作区隐藏，无异常
点「有趣的雅思口语」卡片                弹窗打开，只列该分类 4 源，chips 显示数量
切「全部」chip                        21 源 / 5 个分组标题 / 需代理徽标正常
拉取 Espresso English                 10 集，首集 "2-Minute Tip: Live or Live?"
导入首集                              2.39MB 音频缓存成功，生成 13 句，category=有趣的雅思口语
四步渲染                              Step2 13 句 / Step3 挖空+Blur / Step4 158 词卡拉OK
听写批改                              原句输入 → 正确率 100%，红笔对照正常
删除该篇                              回空状态，activeId=null，空状态卡片 4 张
运行时异常                            0
```

## 〇·补（v2.2.1）：装完 Whisper 后转文本报 `metadata_errors`

**现象**：点「原生音频转文本」弹出 `音频转文本失败: TypeError: open() got an unexpected keyword argument 'metadata_errors'`，篇目只能退回 RSS summary。

**根因**：不是模型下载、不是网络、也不是 huggingface_hub。faster-whisper 打开音频走的是 PyAV —— `av.open(input_file, mode="r", metadata_errors="ignore")`（`faster_whisper/audio.py:46`）。PyAV 19 把这个参数删了（文档里只剩 `metadata_encoding`），而 faster-whisper 的依赖只声明 `av>=11`，于是 pip 装到 av 19.x 必崩。实测：av 19.0.2 报错，av 18.1.1 正常。

**修法**：
1. `requirements-whisper.txt` 锁 `av>=11,<19`，并注释写明原因，避免重装环境再次踩坑。
2. 后端新增 `_ensure_whisper_deps()`：av 不支持该参数时直接抛出可照做的提示（`pip install "av<19"`），不再把裸 `TypeError` 甩给用户。
3. `/api/health` 增加 `av_version` 和 `whisper_deps_ok`，装错版本一眼可见。

**验证**：av 18.1.1 下 `decode_audio` 与 `WhisperModel('small.en').transcribe` 实测通过——60 秒音频 9.4 秒出稿（约 6 倍速），11 段时间戳正常；health 返回 `{"whisper_available":true,"whisper_deps_ok":true,"av_version":"18.1.1"}`。
## 一、会导致"数据丢了 / 功能废了"的问题

### 1. 分句把 6.5 / U.S. / e.g. 全部切碎
**位置**：`backend/main.py::split_into_sentences`、`static/index.html::splitSentences`
**现象**：`Prof. Smith scored 6.5 in IELTS.` 被切成 `Prof.` / `Smith scored 6.` / `5 in IELTS.`，雅思材料里数字和缩写密度极高，导入一篇就是一堆垃圾句子。
**修法**：分句前先把小数点、`U.S./e.g./a.m.` 这类多点缩写、`Mr./Dr./etc./No.` 这类单点缩写、以及 `...` 省略号替换成占位符，切完再还原。缩写后紧跟大写字母时判定为真正的句末（`... in the U.S. He said` 能正确断开）。
**验证**：6 条样例全部切分正确，见文末。

### 2. Whisper 的镜像兜底是死代码，模型永远下不下来
**位置**：`backend/main.py` 顶部
**原因**：`huggingface_hub` 在 import 时就把 `HF_ENDPOINT` 读进模块常量，而 `import faster_whisper` 已经触发了 import，之后再 `os.environ["HF_ENDPOINT"] = ...` 完全无效（实测 `constants.ENDPOINT` 不变）。
**修法**：把环境变量设置提到文件最顶部、所有第三方 import 之前，默认 `https://hf-mirror.com`，可用 `IELTS_HF_ENDPOINT` 覆盖；模型缓存固定到 `data/models/`，先试本地缓存再联网；失败时抛出带下载源和路径的明确错误。

### 3. 给内置篇目挂载 MP3，刷新就消失
**位置**：`static/index.html`（`localAudioFileInput` 处理）
**原因**：直接改 `BUILTIN_PASSAGES` 里对象的 `audioUrl`，而落盘只存 `customPassages`，刷新后内置对象重建，改动蒸发，磁盘还留一个孤儿 `upload_*.mp3`。
**修法**：新增 `ensureCustomCopy(p)`，任何对内置篇目的写入（挂音频、转写文本）都先落成 `customPassages` 里的副本再改。

### 4. 转写后篇目在列表里出现两份，且进度指向错句
**位置**：`static/index.html`（`transcribeCurrentNativeAudio`、`getAllPassages`）
**原因**：转写后 `unshift({...p})` 造了个副本，同时内置原对象还在，列表里同名两条；`p.sentences` 整体替换后，`mastered` / `hardSentences` 里的**旧下标**还在，指向完全不同的句子。
**修法**：`getAllPassages()` 按 id 去重；转写时清掉该篇目的 `mastered`、`hardSentences`、`timestamps`。

### 5. 启动时服务端旧数据覆盖本地新进度
**位置**：`static/index.html::initBackendIfAvailable`、`saveState`
**现象**：离线背了一晚上，第二天联网打开，被 SQLite 里的旧快照盖回去。
**修法**：状态快照里带 `savedAt` 时间戳，启动时比较本地与远端：远端更新才覆盖，本地更新则反向推给后端，两边都没有就初始化推送。

### 6. 转写接口把整个服务卡死
**位置**：`backend/main.py`（`/api/audio/transcribe`、`/api/episodes/import`）
**原因**：`async def` 里直接跑 CPU 密集的 `model.transcribe()`，事件循环被占满，转写期间音频流、页面、任何请求全部挂起。
**修法**：用 `starlette.concurrency.run_in_threadpool` 包起来。

## 二、逻辑 bug

| # | 位置 | 问题 | 修法 |
|---|---|---|---|
| 7 | `normalizeWord` | 弯撇号 `don’t` 与直撇号 `don't` 归一化后不相等，内置语料全是弯撇号 → 听写永远拿不到 100% | 先统一 `‘’ʼ\`´` 为 `'`，再剥掉所有非字母数字（`don't` ≡ `dont`） |
| 8 | `computeWordDiff` | 正确率分母含纯标点 token，永远达不到满分 | 分母改为"有实义的词"数量 |
| 9 | `completeReviewStep` | 不检查到期时间，连点 5 次"复习打卡"就能把一篇推到"完成"，1/2/4/7/15 形同虚设 | 未到期时拒绝并提示还剩几小时 |
| 10 | `schedulePassageReview` | 已完成 5 轮的篇目无法重新排期，"加入复习"点了没反应 | 已完成则从第 1 天重新开始，并给二次确认文案 |
| 11 | 专注时长 | 标签叫"今日专注"，实际是只增不减的累计值；切到后台标签页也在涨 | 按 `studyDay` 跨天清零，`document.hidden` 时不计数 |
| 12 | 全局 keydown | `Ctrl+Space` 被无条件劫持，笔记框里切不了中文输入法；`Ctrl+Enter` 同理 | 光标在 input/textarea/contenteditable 时放行（仅保留 Ctrl+Enter 提交批改） |
| 13 | `renderStep1` | 每次切句都清空听写框，切去 Step 2 再回来输入就没了 | 记录 `pid::idx`，只有换句或主动点"清空"才清 |
| 14 | 删除篇目 | 只删 JSON，不删音频文件、不删 `timestamps` / `hardSentences`，难句本留下点进去是幽灵句 | 一并清理，并调用 `DELETE /api/audio/{file}` |
| 15 | RSS 报错 | `str(httpx.ConnectTimeout())` 是空串，前端只看到"拉取官方 RSS 失败：" | 统一 `f"{type(exc).__name__}: {exc}"`，并附"国内网络 BBC/TED 需代理"的提示 |

## 三、健壮性与安全

- **CORS 收紧**：`allow_origins=["*"]` → 仅允许 `http://127.0.0.1:8000` / `localhost:8000`。原来的通配符意味着你随手打开的任意网页都能读 `/api/state`（笔记、进度），并借本机服务抓任意 URL（SSRF）。
- **上传不再全量进内存**：改为 1MB 分块写盘，默认上限 300MB（`IELTS_MAX_UPLOAD_MB` 可调），超限返回 413；空文件拒绝。
- **远程音频下载加上限**：默认 400MB（`IELTS_MAX_DOWNLOAD_MB`），超限中断并删除半截文件。
- **新增 `DELETE /api/audio/{filename}`**：删除篇目时回收磁盘，文件名走 `basename` 白名单。
- **localStorage 写满不再静默失败**：`QuotaExceededError` 现在会弹 toast 提示导出备份（原来 `catch(e){}` 吞掉，篇目一多进度就悄悄不再保存）。
- **前端依赖本地化**：`cdn.tailwindcss.com` / `unpkg` / Google Fonts 三个外链全部下载到 `static/vendor/`，断网或 CDN 抽风也能正常渲染（Tailwind 是运行时 JIT，没网时整页会变成无样式纯文本）。
- **Whisper 从必装依赖降为可选**：拆出 `requirements-whisper.txt`，`start.bat` 里安装失败只提示不中断——原来 pip 一旦装不上，整个 app 连启动都不行。
- **启动顺序修正**：原来先开浏览器再起服务，首屏必然"无法连接"；现在先起 uvicorn、轮询 `/api/health` 就绪后再开浏览器（`wait_ready.py`）。
- **去掉 `--reload`**：自用场景没必要，编辑文件会重启进程、打断正在跑的转写。
- **`.gitignore`**：排除 `.venv/`、`data/`、`__pycache__/`。

## 四、遗留的可选优化（本次未动）

- `static/index.html` 仍是单文件（v2.2 删掉内置语料后约 2400 行），想长期维护建议拆成 `app.js` + `render.js`。
- ~~内置 8 篇没有配套音频~~ → v2.2 已删除内置语料，全部改为源导入，不存在此问题。
- 难句导出的 Anki 卡片只有文本，没有 `[sound:...]` 音频切片。
- ~~`/api/sources` 前端未使用~~ → v2.2 已改为前端唯一数据源，漂移风险消除。
- 无多用户 / 无鉴权（本地自用场景可接受，但别把这个端口暴露到局域网）。

## 五、本次冒烟测试结果

```
GET  /api/health                    200  {"whisper_available":false,"hf_endpoint":"https://hf-mirror.com"}
GET  /                              200  含 /static/vendor/tailwind-3.4.17.js
GET  /static/vendor/*.js            200  407KB / 356KB
POST /api/state + GET /api/state    200  往返一致，带 savedAt
POST /api/audio/upload              200  {"bytes":...}
DELETE /api/audio/{file}            200  再 GET 返回 404
POST /api/audio/upload（超限）       413  超 1MB 上限被拒（测试时把上限调成 1MB）
POST /api/audio/transcribe          501  未装 faster-whisper 时给出安装命令而非 500
POST /api/rss/fetch（BBC）          502  "拉取 RSS 失败：ConnectTimeout: ..."（国内不可达，属预期）
POST /api/rss/fetch（Hidden Brain） 200  正常返回节目列表
GET  /audio/..%2F..%2Frequirements   404  路径穿越被 basename 拦下
OPTIONS 带外域 Origin                无 ACAO 头，跨站读不到
分句单元测试                         6/6 通过（6.5 / U.S. / e.g. / $1,299.99 / a.m. / No. 5 均不再被切碎）
```

另外用无头 Chrome + CDP 跑了一轮真实交互（页面无任何运行时异常）：

```
篇目列表 8 条，切到 Step2 渲染 6 句，挖空/Blur 正常
内置篇目写副本后列表仍 8 条（去重生效）
把含弯撇号的句子原样输入 → 听写正确率 100%（改前会判错）
艾宾浩斯：未到期打卡被拒（提示还剩 24 小时），到期后可推进一轮 → 2 天后
输入框内按 Ctrl+Space 不触发播放；页面空白处按 Ctrl+Space 正常触发
切到 Step2 再切回，听写草稿仍在；换句后才清空
跨天（studyDay 改成 2000-01-01）后 11 秒内自动清零，UI 显示今日 0 分钟
```
