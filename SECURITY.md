# Security Policy

## Supported versions

Security fixes are applied to the latest public release and the `main` branch.

## Reporting a vulnerability

Please use GitHub's private vulnerability reporting or a private Security
Advisory. Do not open a public issue containing:

- API keys or access tokens;
- personal learning records;
- imported copyrighted audio;
- local file paths that reveal sensitive information;
- exploitable request details before a fix is available.

Include the affected version, operating system, reproduction steps, impact,
and a minimal sanitized proof of concept when possible.

## Local data boundary

The desktop application binds its HTTP service to `127.0.0.1` by default.
Do not expose that port to a LAN or the public internet. The application has
no built-in authentication because it is designed as a single-user local tool.

Users are responsible for protecting:

- `data/recite.db`;
- `data/audio/`;
- `config.json`, especially third-party API keys;
- backups and exported learning records.

Before publishing logs or screenshots, remove private paths, imported content,
API keys, and learning history.
