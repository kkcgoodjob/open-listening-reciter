backend/data/freq_en.json —— 英文词频表，运行时只读，供「词频分级 / 生词本 band / 自造文章难度判定」使用。

- 来源：`FrequencyWords`（https://github.com/hermitdave/FrequencyWords）的 `content/2018/en/en_50k.txt`，MIT License，基于 OpenSubtitles 2018 语料。
- 处理：只保留纯字母词，取前 25,000 个，值 = log10(每十亿词出现次数)；以 "the" = 6.75 标定总词量，和 `backend/main.py` 的 `_freq_band`（5.5 / 4.3 / 3.3）同一把尺。
- 约定：表外的词一律按「生僻」处理（表只覆盖高频段，这是刻意的保守估计）。
- 重建方法：重新下载 `en_50k.txt`，按上面的公式生成，只替换本文件即可。
