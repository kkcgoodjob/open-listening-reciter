"""内置源目录的体检：条数、分类、去重、链接格式。"""

from urllib.parse import urlparse

from backend import feed_catalog


def test_catalog_has_enough_sources_and_categories() -> None:
    assert len(feed_catalog.SOURCES) >= 40
    assert len(feed_catalog.CATEGORY_ORDER) >= 10
    # 每个分类都要真的有源，避免出现空分类
    used = {s["category"] for s in feed_catalog.SOURCES}
    assert used == set(feed_catalog.CATEGORY_ORDER)


def test_every_source_has_required_fields() -> None:
    for s in feed_catalog.SOURCES:
        assert s["id"] and s["name"] and s["category"] and s["rss_url"]
        scheme = urlparse(s["rss_url"]).scheme
        assert scheme in ("http", "https"), s["rss_url"]
        assert s["avg_mb"] > 0


def test_ids_and_urls_are_unique() -> None:
    ids = [s["id"] for s in feed_catalog.SOURCES]
    urls = [s["rss_url"] for s in feed_catalog.SOURCES]
    assert len(ids) == len(set(ids))
    assert len(urls) == len(set(urls))


def test_proxy_sources_are_labelled() -> None:
    """标了需代理的源，简介里要写明，别让人点了才发现下不动。"""
    for s in feed_catalog.SOURCES:
        if s.get("requires_proxy"):
            assert "需代理" in s["description"], s["id"]


def test_categories_helper_counts_match() -> None:
    cats = feed_catalog.categories()
    assert [c["name"] for c in cats] == feed_catalog.CATEGORY_ORDER
    total = sum(c["count"] for c in cats)
    assert total == len(feed_catalog.SOURCES)


# 前端「按难度」分档用的顺序常量（static/index.html 的 LEVEL_ORDER）
KNOWN_LEVELS = {"初级", "中级", "进阶", "高阶", "雅思 6.0–6.5", "雅思 6.5–7+"}


def test_levels_match_frontend_buckets() -> None:
    """每个源都得有难度标签，且落在前端认识的那几档里，否则会掉进"未标难度"。"""
    for s in feed_catalog.SOURCES:
        assert s.get("level") in KNOWN_LEVELS, s["id"]
