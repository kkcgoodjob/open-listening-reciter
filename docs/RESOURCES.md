# 真题 / 范文 / 口语题：引用清单与本地书架

这个仓库**不打包、也不链接**任何受版权保护的真题原文（剑桥雅思 1–19 是商业出版物，
网上流传的扫描版 PDF + 音频基本都来自盗版镜像）。

那怎么练真题？两条路，都在应用里：

1. **在线**：用官方免费放的样题，浏览器里直接做；
2. **离线**：把你合法持有的 PDF / 音频放进本机的一个固定文件夹，应用负责列清单。

打开方式：顶部工具栏「真题库」→「外部资源 / 本地书架」。

---

## 一、本地书架放哪

点「建好并打开文件夹」会在你的数据目录下建四个格子（数据目录 = 程序目录下的 `data/`，
也可以通过 `IELTS_DATA_DIR` 环境变量或 `config.json` 换位置）：

| 文件夹 | 放什么 | 命名建议 |
| --- | --- | --- |
| `data/exam/pdf/` | 真题册 PDF | `cambridge-12-test1.pdf` |
| `data/exam/audio/` | 对应听力音频（mp3 / m4a / wav） | `cambridge-12-test1-s1.mp3` |
| `data/exam/essays/` | 写作范文、批改稿 | `task2-2026-03-07-environment.md` |
| `data/exam/speaking/` | 当季口语题卡（一行一题） | `part2-2026-q1.txt` |

应用只做三件事：建目录、列出文件名和大小、在资源管理器里打开。
**不上传、不解析 PDF、不再分发**。你的文件放进去还是你的文件，卸载程序也不会被带走（数据目录独立于程序目录）。

### 放进去之后怎么用

| 文件 | 面板上的按钮 | 会发生什么 |
| --- | --- | --- |
| `audio/` 里的 mp3 / m4a / wav | 「导入成篇目」 | 复制一份进应用音频目录，新建一篇可精听篇目。旁边有同名 `.srt` / `.vtt` / `.txt` 就顺带切成逐句并写时间轴；没有就用一句占位，之后点「原生音频转文本」生成逐句（需本地转写模型） |
| `speaking/` 里的 txt / md / csv / json | 「导入口语题卡」 | 读成纯文本 → 自动解析成 Part 1 / 2 / 3，并入口语话题库，标「导入」 |
| `essays/`、`pdf/` 里的文件 | 无 | 只列清单。PDF 不做 OCR，范文目前也不自动进写作批改 |

导入的音频会复制一份到应用的 `data/audio/`，书架原件不动；删缓存不会动书架。

---

## 二、在线与可下载的来源（2026-12-08 实测可访问）

### 官方免费样题（听说读写全套）

- IELTS 官方样题：<https://ielts.org/take-a-test/preparation-resources/sample-test-questions>
  官方放的样题，四科各一套，可以在线做，也能下载 PDF；口语部分带示范视频。
- IELTS 官方备考资源总入口：<https://ielts.org/take-a-test/preparation-resources>
- IDP 官方 IELTS 频道：<https://www.idp.com/ielts/>
  另一家主办方的入口，部分市场有免费练习和机考模拟。

> British Council 的免费练习页在部分网络（含本机测试环境）连不上，所以没写进应用里的清单。
> 你在自己能打开的网络下可以直接访问，不影响使用。

### 评分标准（写作 / 口语）

- <https://www.ielts.org/for-organisations/ielts-scoring-in-detail>
  四个评分维度的官方描述（TR / CC / LR / GRA，FC / LR / GRA / P）。对照自己的作文和口语录音用。

### 写作范文（可下载的开放语料）

- HuggingFace `chillies/IELTS-writing-task-2-evaluation`：<https://huggingface.co/datasets/chillies/IELTS-writing-task-2-evaluation>
  带分数的 Task 2 范文语料，下载 JSON / CSV 后放 `data/exam/essays/`，或直接按题号摘成 md。

### 口语题库（当季）

- `tya123233/ielts-speaking-questions-2026-sep-dec`：<https://github.com/tya123233/ielts-speaking-questions-2026-sep-dec>
  按季整理的考生回忆题，JSON / CSV 结构，适合批量转成练习卡。

### AI 生成套题（生成而非分发）

- `LuchoBazz/ielts-ai-dataset`：<https://github.com/LuchoBazz/ielts-ai-dataset>
  按剑桥题型格式生成、明确声明不含原书内容的套题，练流程够用，别当真题分数看。

### 词汇（同域参考）

- `designfuchen/word-atlas`：<https://github.com/designfuchen/word-atlas>
  IELTS 词汇 + FSRS 复习的开源项目，词表和分组方式可以借鉴。

---

## 三、哪些源不要碰

搜 GitHub 上"IELTS"能搜到一堆 50–90 星的仓库，内容是剑桥真题 PDF + 全套音频（1 GB 以上）。
这些是盗版扫描件的镜像，**本项目不引用、不镜像、不写进应用清单**：

- 一旦链接过去，等于把版权风险转给使用者和仓库；
- 这类仓库经常被 DMCA 下架，链接触发 404 比没有更糟；
- 本项目是 Apache-2.0，对外承诺"不随包分发受版权内容"，这条线不能破。

要练真题原文，最干净的做法只有一条：**买正版（纸质或官方电子版），自己放进本地书架**。

---

## 四、导入题目（不是导入原文）

本地书架只管"原文在哪"，题目的作答与批改还是要导入题干和答案，两种格式：

- JSON：`{"title": "...", "questions": [{"no": 1, "type": "blank", "stem": "...", "answer": "..."}]}`
- CSV / TSV：列 `set,no,type,stem,options,answer,accept,pid,idx,explanation`

应用内「真题库 → 导入题库」可以粘贴文本或选文件；点「看模板」能下到带注释的空模板。

---

## 五、口语题卡怎么写

纯文本，三行规则：

```
Part 1
# Food
What food do you eat most often?
Do you cook at home?

Part 2
Describe a place you like to spend time in
- where it is
- how often you go there
- what you do there
- and explain why you like it

Part 3
# Cities
Why do people move to big cities?
```

- `Part 1 / Part 2 / Part 3` 单独一行切段；没写就当 Part 1。
- `# 分类名` 开一个新的分类；不写就归到「导入题卡」。
- Part 2 里每见到 `Describe ...` 开一张 cue card，后面的 `-` 行是它的要点；`You should say:` 这类提示行会被忽略。

JSON 也可以：`{"part1":[{"cat":"Food","qs":[...]}],"part2":[{"title":"Describe ...","bullets":[...]}],"part3":[...]}`。
