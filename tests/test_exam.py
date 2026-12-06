import json

from backend import exam as ex


def test_template_is_importable_and_empty():
    tpl = ex.template_payload()
    assert isinstance(tpl["json"], dict) and tpl["csv"].strip()
    parsed = ex.parse_any(json.dumps(tpl["json"], ensure_ascii=False), "json")
    assert parsed["sets"], "模板本身要能被解析，否则用户照抄就报错"
    assert parsed["sets"][0]["questions"], "模板要带一道示例题"


def test_json_set_keeps_binding_and_accepts_aliases():
    payload = {
        "title": "剑 18 Test 1 Section 1",
        "questions": [
            {"no": 1, "type": "fill", "stem": "The ____ is 25 pounds.",
             "answer": "twenty five", "accept": "25;25 pounds", "pid": "p1", "idx": 2},
        ],
    }
    res = ex.parse_any(json.dumps(payload, ensure_ascii=False), "auto")
    q = res["sets"][0]["questions"][0]
    assert res["format"] == "json"
    assert q["answer"] == ["twenty five"]
    assert q["accept"] == ["25", "25 pounds"]
    assert q["pid"] == "p1" and q["idx"] == 2
    assert res["sets"][0]["id"].startswith("exam_")


def test_csv_with_header_and_bad_rows_does_not_abort():
    text = (
        "set,no,type,stem,options,answer,accept,pid,idx,explanation\n"
        "TestA,1,fill,The ____ opens at nine.,,nine,,p1,0,\n"
        "TestA,2,choice,Where?,A. hall | B. garden,B,,p1,1,因为说了 garden\n"
        "TestA,3,essay,作文题不支持,,x,,,,\n"
    )
    res = ex.parse_any(text, "csv")
    assert res["format"] == "csv"
    assert res["count"] == 2
    assert res["errors"], "坏行要报错但不能让整份解析失败"
    qs = res["sets"][0]["questions"]
    assert qs[1]["options"] == ["A. hall", "B. garden"]
    assert qs[1]["explanation"].startswith("因为")


def test_question_without_answer_is_reported_not_crashing():
    res = ex.parse_any(json.dumps({"title": "x", "questions": [{"no": 1, "stem": "___"}]}), "json")
    assert res["sets"] == []
    assert any("答案" in e for e in res["errors"])
