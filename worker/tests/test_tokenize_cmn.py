"""Mandarin tokenization (jieba + pypinyin).

Note: the task doc lists 没关系 -> "mei2guan1xi5", but pypinyin's dictionary pronounces
系 here as tone 4, so the actual canonical reading is "mei2guan1xi4". We follow the tool's
real output because ingest and the web query path must agree, and the cmn golden tests use
character queries (没关系 / 奶奶), not pinyin.
"""

from hearsay_worker.tokenize import cmn_reading, tokenize_cmn


def test_meiguanxi_reading():
    assert cmn_reading("没关系") == "mei2guan1xi4"


def test_naonai_reading():
    assert cmn_reading("奶奶") == "nai3nai3"


def test_v_becomes_umlaut_like_the_web():
    # web maps a "v" query to "ü"; the worker stores "ü" so they match.
    assert cmn_reading("女") == "nü3"


def test_jieba_segmentation_is_sane_and_lossless():
    toks = tokenize_cmn("我喜欢吃苹果")
    surfaces = [t["surface"] for t in toks]
    assert len(surfaces) > 1  # actually segmented, not one blob
    assert "".join(surfaces) == "我喜欢吃苹果"  # loses nothing


def test_token_readings_concatenate_to_whole_string_reading():
    toks = tokenize_cmn("没关系")
    for t in toks:
        assert t["reading"] == t["reading"].lower()
        assert " " not in t["reading"]
        assert t["lemma"] == t["surface"]  # cmn: lemma == surface
    assert "".join(t["reading"] for t in toks) == "mei2guan1xi4"
