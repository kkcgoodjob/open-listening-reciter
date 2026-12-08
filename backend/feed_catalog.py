"""内置播客目录：全部链接在 2026-12-08 本机实测过。

规则：
- 只收官方 RSS（节目方或托管平台给出的地址），不收第三方搬运、不收盗版转录。
- 直连能通（HTTP 200/206 且是 XML）的才放在常规分类；本机超时的放「官方实时音频」并标
  `requires_proxy`，界面会打「需代理」角标，不会让人以为点了就能下。
- `avg_mb` 只是给用户一个"这期大概多大"的预估，真实大小以下载时的 Content-Length 为准。
"""

from __future__ import annotations

CATEGORY_ORDER = [
    "电影美剧",
    "名人访谈 / TED",
    "科技心理科普",
    "商业财经",
    "科学环境",
    "历史人文",
    "健康医学",
    "新闻时事",
    "教育学习",
    "体育",
    "有趣的雅思口语",
    "官方实时音频",
]

SOURCES = [
    # ---------- 电影美剧 ----------
    {
        "id": "rewatchables",
        "name": "The Rewatchables",
        "category": "电影美剧",
        "description": "The Ringer 出品 · 每期重看一部电影，聊导演手法与名场面",
        "rss_url": "https://feeds.megaphone.fm/the-rewatchables",
        "accent": "en-US",
        "level": "进阶",
        "avg_mb": 96,
    },
    {
        "id": "big_picture",
        "name": "The Big Picture",
        "category": "电影美剧",
        "description": "影评人圆桌 · 颁奖季、类型片与产业深度讨论",
        "rss_url": "https://feeds.megaphone.fm/the-big-picture",
        "accent": "en-US",
        "level": "进阶",
        "avg_mb": 154,
    },
    {
        "id": "pchh",
        "name": "Pop Culture Happy Hour",
        "category": "电影美剧",
        "description": "NPR 流行文化圆桌 · 语速适中、观点密集，适合精听",
        "rss_url": "https://feeds.npr.org/510282/podcast.xml",
        "accent": "en-US",
        "level": "中级",
        "avg_mb": 23,
    },
    {
        "id": "hdtgm",
        "name": "How Did This Get Made?",
        "category": "电影美剧",
        "description": "吐槽烂片 · 口语与俚语密度高，练真实语感",
        "rss_url": "https://feeds.simplecast.com/Ao0C24M8",
        "accent": "en-US",
        "level": "进阶",
        "avg_mb": 44,
    },
    {
        "id": "cinema_therapy",
        "name": "Cinema Therapy",
        "category": "电影美剧",
        "description": "心理咨询师 + 导演拆解电影里的心理议题（本机直连超时，需代理）",
        "rss_url": "https://feeds.simplecast.com/l2i9YnTd",
        "accent": "en-US",
        "level": "中级",
        "avg_mb": 56,
        "requires_proxy": True,
    },

    # ---------- 名人访谈 / TED ----------
    {
        "id": "how_i_built_this",
        "name": "How I Built This",
        "category": "名人访谈 / TED",
        "description": "创始人访谈 · 叙事结构极清晰，学讲故事的首选",
        "rss_url": "https://feeds.megaphone.fm/VMP2035168248",
        "accent": "en-US",
        "level": "中级",
        "avg_mb": 57,
    },
    {
        "id": "fresh_air",
        "name": "Fresh Air (NPR)",
        "category": "名人访谈 / TED",
        "description": "NPR 老牌访谈 · 提问设计值得直接模仿",
        "rss_url": "https://feeds.npr.org/381444908/podcast.xml",
        "accent": "en-US",
        "level": "进阶",
        "avg_mb": 48,
    },
    {
        "id": "ted_radio_hour",
        "name": "TED Radio Hour",
        "category": "名人访谈 / TED",
        "description": "TED 演讲主题串联 · 练观点与论述（TED 官方 Daily 源在国内不可达，用这版替代）",
        "rss_url": "https://feeds.npr.org/510298/podcast.xml",
        "accent": "en-US",
        "level": "进阶",
        "avg_mb": 48,
    },
    {
        "id": "no_stupid_questions",
        "name": "No Stupid Questions",
        "category": "名人访谈 / TED",
        "description": "心理学家 Angela Duckworth 问答 · 句子短、逻辑清楚",
        "rss_url": "https://feeds.simplecast.com/dfh_verV",
        "accent": "en-US",
        "level": "中级",
        "avg_mb": 40,
    },
    {
        "id": "my_unsung_hero",
        "name": "My Unsung Hero",
        "category": "名人访谈 / TED",
        "description": "Hidden Brain 团队短篇 · 每集 5–10 分钟，通勤精听刚好",
        "rss_url": "https://feeds.simplecast.com/_EGvSe3D",
        "accent": "en-US",
        "level": "初级",
        "avg_mb": 12,
    },

    # ---------- 科技心理科普 ----------
    {
        "id": "hidden_brain",
        "name": "Hidden Brain",
        "category": "科技心理科普",
        "description": "心理学与人类行为深度叙事 · 故事感强、听感上瘾",
        "rss_url": "https://feeds.simplecast.com/kwWc0lhf",
        "accent": "en-US",
        "level": "进阶",
        "avg_mb": 45,
    },
    {
        "id": "freakonomics",
        "name": "Freakonomics Radio",
        "category": "科技心理科普",
        "description": "经济学思维看日常 · 雅思写作论证素材库",
        "rss_url": "https://feeds.simplecast.com/Y8lFbOT4",
        "accent": "en-US",
        "level": "进阶",
        "avg_mb": 56,
    },
    {
        "id": "science_vs",
        "name": "Science Vs",
        "category": "科技心理科普",
        "description": "用证据拆解流行说法 · 高频出现研究、数据类表达",
        "rss_url": "https://feeds.megaphone.fm/sciencevs",
        "accent": "en-US",
        "level": "中级",
        "avg_mb": 41,
    },
    {
        "id": "radiolab",
        "name": "Radiolab",
        "category": "科技心理科普",
        "description": "声音设计教科书级 · 练长句与修辞（本机直连超时，需代理）",
        "rss_url": "https://feeds.simplecast.com/EmVW7VGp",
        "accent": "en-US",
        "level": "进阶",
        "avg_mb": 55,
        "requires_proxy": True,
    },
    {
        "id": "ologies",
        "name": "Ologies",
        "category": "科技心理科普",
        "description": "每期聊一门学科 · 学术词汇多，适合冲 7+",
        "rss_url": "https://feeds.simplecast.com/FO6kxYGj",
        "accent": "en-US",
        "level": "高阶",
        "avg_mb": 85,
    },

    # ---------- 商业财经 ----------
    {
        "id": "planet_money",
        "name": "Planet Money (NPR)",
        "category": "商业财经",
        "description": "用故事讲经济 · 20 分钟一集，数字与因果表达密集",
        "rss_url": "https://feeds.npr.org/510289/podcast.xml",
        "accent": "en-US",
        "level": "中级",
        "avg_mb": 23,
    },
    {
        "id": "the_indicator",
        "name": "The Indicator (NPR)",
        "category": "商业财经",
        "description": "每天 6 分钟讲一个经济指标 · 短平快，适合碎片精听",
        "rss_url": "https://feeds.npr.org/510325/podcast.xml",
        "accent": "en-US",
        "level": "中级",
        "avg_mb": 8,
    },
    {
        "id": "marketplace",
        "name": "Marketplace",
        "category": "商业财经",
        "description": "美式财经日更 · 商业词汇与市场叙事，口播清晰",
        "rss_url": "https://feeds.publicradio.org/public_feeds/marketplace",
        "accent": "en-US",
        "level": "中级",
        "avg_mb": 14,
    },
    {
        "id": "hbr_ideacast",
        "name": "HBR IdeaCast",
        "category": "商业财经",
        "description": "哈佛商业评论访谈 · 管理、职场与组织表达，写作可借用",
        "rss_url": "http://feeds.harvardbusiness.org/harvardbusiness/ideacast",
        "accent": "en-US",
        "level": "进阶",
        "avg_mb": 30,
    },

    # ---------- 科学环境 ----------
    {
        "id": "short_wave",
        "name": "Short Wave (NPR)",
        "category": "科学环境",
        "description": "每天 10 分钟科学小课 · 气候、生物、太空都有",
        "rss_url": "https://feeds.npr.org/510351/podcast.xml",
        "accent": "en-US",
        "level": "中级",
        "avg_mb": 12,
    },
    {
        "id": "science_friday",
        "name": "Science Friday",
        "category": "科学环境",
        "description": "科学记者对谈研究者 · 练「解释复杂概念」的说法",
        "rss_url": "https://feeds.simplecast.com/h18ZIZD_",
        "accent": "en-US",
        "level": "进阶",
        "avg_mb": 45,
    },
    {
        "id": "nasa_curious",
        "name": "NASA's Curious Universe",
        "category": "科学环境",
        "description": "NASA 官方科普 · 太空与地球科学，术语密度适中",
        "rss_url": "https://feeds.megaphone.fm/NATIONALAERONAUTICSANDSPACEADMINISTRATION8162188566",
        "accent": "en-US",
        "level": "中级",
        "avg_mb": 30,
    },

    # ---------- 历史人文 ----------
    {
        "id": "throughline",
        "name": "Throughline (NPR)",
        "category": "历史人文",
        "description": "用一个历史脉络解释当下新闻 · 时间线与因果表达范本",
        "rss_url": "https://feeds.npr.org/510333/podcast.xml",
        "accent": "en-US",
        "level": "进阶",
        "avg_mb": 45,
    },
    {
        "id": "rest_is_history",
        "name": "The Rest Is History",
        "category": "历史人文",
        "description": "两位历史学者对谈 · 英音、幽默、叙事密度高",
        "rss_url": "https://feeds.megaphone.fm/GLT4787413333",
        "accent": "en-GB",
        "level": "高阶",
        "avg_mb": 70,
    },
    {
        "id": "sysk",
        "name": "Stuff You Should Know",
        "category": "历史人文",
        "description": "什么都能聊明白 · 解释型口语，适合学「讲清楚一件事」",
        "rss_url": "https://feeds.simplecast.com/54nAGcIl",
        "accent": "en-US",
        "level": "中级",
        "avg_mb": 55,
    },
    {
        "id": "invisible",
        "name": "99% Invisible",
        "category": "历史人文",
        "description": "设计如何塑造日常 · 短篇、结构精巧，写作模仿友好",
        "rss_url": "https://feeds.simplecast.com/BqbsxVfO",
        "accent": "en-US",
        "level": "进阶",
        "avg_mb": 25,
    },

    # ---------- 健康医学 ----------
    {
        "id": "happiness_lab",
        "name": "The Happiness Lab",
        "category": "健康医学",
        "description": "耶鲁心理学教授讲幸福感 · 实验证据 + 可执行建议",
        "rss_url": "https://www.omnycontent.com/d/playlist/e73c998e-6e60-432f-8610-ae210140c5b1/96c5c41e-0bc8-4661-b184-ae32006cd726/d623ef0b-3fee-4c26-b815-ae32006cd739/podcast.rss",
        "accent": "en-US",
        "level": "中级",
        "avg_mb": 40,
    },
    {
        "id": "zoe_science",
        "name": "ZOE Science & Nutrition",
        "category": "健康医学",
        "description": "营养学研究者对谈 · 健康类雅思写作的高质量论据",
        "rss_url": "https://feeds.megaphone.fm/ZOELIMITED9301524082",
        "accent": "en-GB",
        "level": "高阶",
        "avg_mb": 60,
    },
    {
        "id": "life_kit",
        "name": "Life Kit (NPR)",
        "category": "健康医学",
        "description": "生活技能指南 · 睡眠、运动、理财，句子短、指令清楚",
        "rss_url": "https://feeds.npr.org/510338/podcast.xml",
        "accent": "en-US",
        "level": "初级",
        "avg_mb": 15,
    },

    # ---------- 新闻时事 ----------
    {
        "id": "npr_news_now",
        "name": "NPR News Now",
        "category": "新闻时事",
        "description": "5 分钟新闻简报 · 每天更新，练新闻语体与地名",
        "rss_url": "https://feeds.npr.org/500005/podcast.xml",
        "accent": "en-US",
        "level": "中级",
        "avg_mb": 5,
    },
    {
        "id": "cnn_5things",
        "name": "CNN 5 Things",
        "category": "新闻时事",
        "description": "5 条新闻 5 分钟 · 播报清晰，适合影子跟读",
        "rss_url": "https://feeds.megaphone.fm/WMHY2007701094",
        "accent": "en-US",
        "level": "中级",
        "avg_mb": 6,
    },
    {
        "id": "the_daily",
        "name": "The Daily (NYT)",
        "category": "新闻时事",
        "description": "纽约时报每日深度 · 叙事 + 采访，20 分钟一期",
        "rss_url": "https://feeds.simplecast.com/Sl5CSM3S",
        "accent": "en-US",
        "level": "进阶",
        "avg_mb": 22,
    },

    # ---------- 教育学习 ----------
    {
        "id": "ted_ed",
        "name": "TED-Ed",
        "category": "教育学习",
        "description": "TED 教育短课 · 5 分钟讲清一个概念，学术表达范本",
        "rss_url": "https://feeds.megaphone.fm/ted-ed",
        "accent": "en-US",
        "level": "中级",
        "avg_mb": 8,
    },

    # ---------- 体育 ----------
    {
        "id": "espn_daily",
        "name": "ESPN Daily",
        "category": "体育",
        "description": "体育新闻深度 · 赛事叙事与数据表达，口语节奏快",
        "rss_url": "https://feeds.megaphone.fm/ESP8348692127",
        "accent": "en-US",
        "level": "进阶",
        "avg_mb": 25,
    },

    # ---------- 有趣的雅思口语 ----------
    {
        "id": "ielts_energy",
        "name": "IELTS Energy English 7+",
        "category": "有趣的雅思口语",
        "description": "三位前雅思考官 · 直接讲评分标准与高分表达，最对口",
        "rss_url": "https://feeds.megaphone.fm/ALLE4310393056",
        "accent": "en-US",
        "level": "雅思 6.5–7+",
        "avg_mb": 35,
    },
    {
        "id": "all_ears_english",
        "name": "All Ears English",
        "category": "有趣的雅思口语",
        "description": "两个美国老师聊地道说法 · 每集一个连接词/短语",
        "rss_url": "https://feeds.megaphone.fm/allearsenglish",
        "accent": "en-US",
        "level": "中级",
        "avg_mb": 35,
    },
    {
        "id": "espresso_english",
        "name": "Espresso English",
        "category": "有趣的雅思口语",
        "description": "2 分钟一个知识点 · 最短最轻，碎片时间专用",
        "rss_url": "https://rss.libsyn.com/shows/56803/destinations/212704.xml",
        "accent": "en-US",
        "level": "初级",
        "avg_mb": 2,
    },
    {
        "id": "influency",
        "name": "The InFluency Podcast",
        "category": "有趣的雅思口语",
        "description": "发音与流利度专项 · 连读、重音、语调拆得很细（本机直连超时，需代理）",
        "rss_url": "https://rss.libsyn.com/shows/529522/destinations/4554797.xml",
        "accent": "en-US",
        "level": "中级",
        "avg_mb": 13,
        "requires_proxy": True,
    },

    # ---------- 官方实时音频（国内直连超时，需代理） ----------
    {
        "id": "bbc_6min",
        "name": "BBC 6 Minute English",
        "category": "官方实时音频",
        "description": "6 分钟地道英音对话 + 官方网页文稿（国内直连超时，需代理）",
        "rss_url": "https://podcasts.files.bbci.co.uk/p02pc9tn.rss",
        "accent": "en-GB",
        "level": "雅思 6.0–6.5",
        "avg_mb": 6,
        "requires_proxy": True,
    },
    {
        "id": "bbc_global",
        "name": "BBC Global News Podcast",
        "category": "官方实时音频",
        "description": "BBC 全球新闻双日更 · 英音新闻语体（国内直连超时，需代理）",
        "rss_url": "https://podcasts.files.bbci.co.uk/p02nq0gn.rss",
        "accent": "en-GB",
        "level": "进阶",
        "avg_mb": 30,
        "requires_proxy": True,
    },
    {
        "id": "climate_q",
        "name": "The Climate Question (BBC)",
        "category": "官方实时音频",
        "description": "BBC 气候专题 · 环境类雅思写作论点（国内直连超时，需代理）",
        "rss_url": "https://podcasts.files.bbci.co.uk/w13xtvb6.rss",
        "accent": "en-GB",
        "level": "进阶",
        "avg_mb": 28,
        "requires_proxy": True,
    },
    {
        "id": "ted_daily",
        "name": "TED Talks Daily",
        "category": "官方实时音频",
        "description": "每日 TED 演讲（acast 托管，国内直连超时，需代理）",
        "rss_url": "https://feeds.acast.com/public/shows/67587e77c705e441797aff96",
        "accent": "en-US",
        "level": "进阶",
        "avg_mb": 30,
        "requires_proxy": True,
    },
]


def categories() -> list[dict]:
    counts: dict[str, int] = {}
    for s in SOURCES:
        counts[s["category"]] = counts.get(s["category"], 0) + 1
    return [
        {
            "name": c,
            "count": counts.get(c, 0),
            "requires_proxy": c == "官方实时音频",
        }
        for c in CATEGORY_ORDER
    ]


def by_id(source_id: str) -> dict | None:
    for s in SOURCES:
        if s["id"] == source_id:
            return s
    return None
