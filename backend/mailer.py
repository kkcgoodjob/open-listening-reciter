"""周报邮件：用你自己的邮箱 SMTP 把学习周报发出去。

为什么不走我们的服务器：这个程序是本地单机的，没有后端云。想"自动发到邮箱"只有一条路——
用你自己的 SMTP（QQ 邮箱 / 163 / Gmail 的"授权码"那种）。配置写在 `config.json`，
授权码只在本机，不上传任何地方。

支持的两种连接：
- `ssl=True`  → SMTPS，常见 465 端口（QQ/163 默认）
- `ssl=False` → 587 端口 STARTTLS
"""

from __future__ import annotations

import smtplib
import ssl
from email.header import Header
from email.mime.multipart import MIMEMultipart
from email.mime.text import MIMEText
from email.utils import formataddr, formatdate
from typing import Any, Dict, Optional

REQUIRED_KEYS = ("mail_host", "mail_user", "mail_pass", "mail_to")

# 常见服务商的默认端口，填了 host 就能猜出 port/ssl，省一次手填
PRESETS = {
    "smtp.qq.com": {"port": 465, "ssl": True, "note": "QQ 邮箱：设置 → 账户 → 开启 SMTP，用「授权码」当密码"},
    "smtp.163.com": {"port": 465, "ssl": True, "note": "163 邮箱：设置 → POP3/SMTP/IMAP，用「授权码」"},
    "smtp.126.com": {"port": 465, "ssl": True, "note": "126 邮箱同上，授权码当密码"},
    "smtp.gmail.com": {"port": 587, "ssl": False, "note": "Gmail：需要「应用专用密码」，且多数网络要走代理"},
    "smtp.outlook.com": {"port": 587, "ssl": False, "note": "Outlook：SMTP AUTH 需在账户里开启"},
    "smtp.sina.com": {"port": 465, "ssl": True, "note": "新浪邮箱：设置里开启 SMTP 服务"},
}


class MailError(RuntimeError):
    """带人话的错误，前端直接显示 detail。"""


def config(cfg: Dict[str, Any]) -> Dict[str, Any]:
    host = (cfg.get("mail_host") or "").strip()
    preset = PRESETS.get(host.lower(), {})
    port = int(cfg.get("mail_port") or preset.get("port") or 465)
    use_ssl = cfg.get("mail_ssl")
    if use_ssl is None:
        use_ssl = bool(preset.get("ssl", True))
    return {
        "host": host,
        "port": port,
        "ssl": bool(use_ssl),
        "user": (cfg.get("mail_user") or "").strip(),
        "pass": cfg.get("mail_pass") or "",
        "to": (cfg.get("mail_to") or "").strip() or (cfg.get("mail_user") or "").strip(),
        "auto": bool(cfg.get("mail_auto")),
        "from_name": (cfg.get("mail_from_name") or "雅思精听周报").strip(),
        "preset_note": preset.get("note", ""),
    }


def status(cfg: Dict[str, Any]) -> Dict[str, Any]:
    c = config(cfg)
    missing = []
    if not c["host"]:
        missing.append("SMTP 服务器")
    if not c["user"]:
        missing.append("发件邮箱")
    if not c["pass"]:
        missing.append("授权码")
    if not c["to"]:
        missing.append("收件邮箱")
    return {
        "configured": not missing,
        "missing": missing,
        "host": c["host"],
        "port": c["port"],
        "ssl": c["ssl"],
        "user": c["user"],
        "to": c["to"],
        "auto": c["auto"],
        "presets": [{"host": k, **v} for k, v in PRESETS.items()],
        "note": c["preset_note"],
    }


def send(cfg: Dict[str, Any], subject: str, text: str, html: Optional[str] = None) -> Dict[str, Any]:
    c = config(cfg)
    missing = status(cfg)["missing"]
    if missing:
        raise MailError("还没配好：" + "、".join(missing) + "（设置 → 周报邮件）")
    if not subject.strip():
        raise MailError("标题不能为空")
    if not (text.strip() or (html or "").strip()):
        raise MailError("正文是空的，先点「生成周报」")

    msg = MIMEMultipart("alternative")
    msg["Subject"] = Header(subject, "utf-8")
    msg["From"] = formataddr((str(Header(c["from_name"], "utf-8")), c["user"]))
    msg["To"] = c["to"]
    msg["Date"] = formatdate(localtime=True)
    msg.attach(MIMEText(text, "plain", "utf-8"))
    if html:
        msg.attach(MIMEText(html, "html", "utf-8"))

    try:
        ctx = ssl.create_default_context()
        if c["ssl"]:
            server = smtplib.SMTP_SSL(c["host"], c["port"], timeout=25, context=ctx)
        else:
            server = smtplib.SMTP(c["host"], c["port"], timeout=25)
            server.ehlo()
            try:
                server.starttls(context=ctx)
                server.ehlo()
            except smtplib.SMTPException:
                pass  # 有些中继不提供 STARTTLS，继续明文登录（本地网络内常见）
        try:
            server.login(c["user"], c["pass"])
            server.sendmail(c["user"], [x.strip() for x in c["to"].split(",") if x.strip()], msg.as_string())
        finally:
            try:
                server.quit()
            except Exception:
                pass
    except smtplib.SMTPAuthenticationError as exc:
        raise MailError("登录被拒：授权码不对，或邮箱没开 SMTP 服务。" + str(exc.smtp_code or "")) from exc
    except smtplib.SMTPRecipientsRefused as exc:
        raise MailError("收件地址被拒：" + str(exc.recipients)) from exc
    except (OSError, smtplib.SMTPException) as exc:
        raise MailError(f"连不上或发不出去：{type(exc).__name__}: {exc}") from exc
    return {"sent": True, "to": c["to"], "host": c["host"], "port": c["port"], "ssl": c["ssl"]}
