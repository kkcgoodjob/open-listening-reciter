import os
import tempfile


_TEST_DATA = tempfile.TemporaryDirectory(prefix="open-listening-reciter-tests-")
os.environ["IELTS_DATA_DIR"] = _TEST_DATA.name
