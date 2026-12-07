"""周报邮件：配置判定、错误翻译、真正把信交给 SMTP（用假服务器）。"""

import smtplib

import pytest

from backend import mailer


def test_status_lists_what_is_missing():
    st = mailer.status({})
    assert st["configured"] is False
    assert "SMTP 服务器" in st["missing"]
    assert "授权码" in st["missing"]
    assert st["port"] == 465 and st["ssl"] is True


def test_preset_guesses_port_and_ssl_per_provider():
    cfg = {"mail_host": "smtp.gmail.com", "mail_user": "a@b.com", "mail_pass": "x", "mail_to": "a@b.com"}
    st = mailer.status(cfg)
    assert st["port"] == 587
    assert st["ssl"] is False
    assert st["configured"] is True
    assert "Gmail" in st["note"]


def test_to_defaults_to_sender_when_blank():
    c = mailer.config({"mail_host": "smtp.qq.com", "mail_user": "me@qq.com", "mail_pass": "p", "mail_to": ""})
    assert c["to"] == "me@qq.com"


def test_send_refuses_when_not_configured():
    with pytest.raises(mailer.MailError) as exc:
        mailer.send({}, "主题", "正文")
    assert "还没配好" in str(exc.value)


def test_send_refuses_empty_body():
    cfg = {"mail_host": "smtp.qq.com", "mail_user": "a@qq.com", "mail_pass": "p", "mail_to": "a@qq.com"}
    with pytest.raises(mailer.MailError):
        mailer.send(cfg, "主题", "   ")


class _FakeSMTP:
    def __init__(self, host, port, timeout=None, context=None):
        self.host, self.port = host, port
        self.logged = None
        self.mail = []

    def login(self, user, password):
        self.logged = (user, password)

    def sendmail(self, frm, to, body):
        self.mail.append((frm, to, body))

    def quit(self):
        pass

    def ehlo(self):
        pass


def test_send_builds_utf8_multipart_and_logs_in(monkeypatch):
    fake = {}

    def factory(host, port, timeout=None, context=None):
        fake["s"] = _FakeSMTP(host, port)
        return fake["s"]

    monkeypatch.setattr(smtplib, "SMTP_SSL", factory)
    cfg = {"mail_host": "smtp.qq.com", "mail_user": "me@qq.com", "mail_pass": "授权码", "mail_to": "me@qq.com"}
    out = mailer.send(cfg, "雅思精听周报", "正文第一行\n正文第二行", "<b>html</b>")
    assert out["sent"] is True and out["to"] == "me@qq.com"
    s = fake["s"]
    assert s.logged == ("me@qq.com", "授权码")
    frm, to, body = s.mail[0]
    assert to == ["me@qq.com"]
    assert "雅思精听周报" in body or "=?utf-8?" in body.lower()
    assert "multipart/alternative" in body
    assert "正文第一行" in body or "utf-8" in body.lower()


def test_auth_error_becomes_readable(monkeypatch):
    class Boom(_FakeSMTP):
        def login(self, user, password):
            raise smtplib.SMTPAuthenticationError(535, b"bad auth")

    monkeypatch.setattr(smtplib, "SMTP_SSL", lambda h, p, timeout=None, context=None: Boom(h, p))
    cfg = {"mail_host": "smtp.qq.com", "mail_user": "a@qq.com", "mail_pass": "bad", "mail_to": "a@qq.com"}
    with pytest.raises(mailer.MailError) as exc:
        mailer.send(cfg, "t", "b")
    assert "授权码" in str(exc.value)
