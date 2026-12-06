import sys
import time
import urllib.request

URL = "http://127.0.0.1:8000/api/health"

for _ in range(80):
    try:
        with urllib.request.urlopen(URL, timeout=1) as resp:
            if resp.status == 200:
                sys.exit(0)
    except Exception:
        time.sleep(0.5)

sys.exit(1)
