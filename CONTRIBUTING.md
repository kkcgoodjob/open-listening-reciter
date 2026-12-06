# Contributing

Thank you for improving Open Listening Reciter.

## Before opening an issue

- Search existing issues.
- Use the bug or feature template.
- Remove API keys, personal learning data, private audio, and sensitive paths.
- Include the app version, operating system, and reproducible steps.

## Development setup

```powershell
python -m venv .venv
.venv\Scripts\python.exe -m pip install -r requirements.txt -r requirements-dev.txt
.venv\Scripts\python.exe -m pytest -q
```

Start the local app:

```powershell
.venv\Scripts\python.exe -m uvicorn backend.main:app --host 127.0.0.1 --port 8000
```

## Pull requests

- Keep each pull request focused on one behavior or concern.
- Add or update tests for behavior changes.
- Run the full test suite before pushing.
- Update documentation when interfaces, setup, data formats, or release steps change.
- Do not commit runtime data, generated builds, models, audio, API keys, or ZIPs.

## Content contributions

Only submit content that you created or can redistribute under a compatible
license. Do not submit official IELTS, British Council, IDP, Cambridge, book,
audio, or PDF excerpts without explicit written permission. Every content pack
must identify its source, license, author, and redistribution status.

## License of contributions

By submitting code, you agree that your contribution is licensed under the
Apache License 2.0. Original documentation contributions are licensed under
CC BY 4.0. Content packs must declare their own compatible license.
