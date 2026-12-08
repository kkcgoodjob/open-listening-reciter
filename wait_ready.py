"""等本地服务起来：`python wait_ready.py [port]`，默认 8000。"""

import json
import sys
import time
import urllib.request

port = sys.argv[1] if len(sys.argv) > 1 else "8000"
URL = f"http://127.0.0.1:{port}/api/health"

for _ in range(80):
    try:
        opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
        with opener.open(URL, timeout=1) as resp:
            if resp.status == 200:
                data = json.loads(resp.read().decode("utf-8", "replace"))
                if data.get("mode") == "local_fullstack":
                    sys.exit(0)
    except Exception:
        time.sleep(0.5)

sys.exit(1)
