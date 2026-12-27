#!/usr/bin/env bash
# Packs the Oracle stack that the "Deploy to Oracle Cloud" button downloads. CI fails if it is out of date.
set -euo pipefail
cd "$(dirname "$0")"
python3 - <<'PY'
import zipfile
files = {"main.tf": "oracle-stack/main.tf", "schema.yaml": "oracle-stack/schema.yaml", "bootstrap.sh": "bootstrap.sh"}
with zipfile.ZipFile("oracle-stack.zip", "w", zipfile.ZIP_DEFLATED) as z:
    for name, path in files.items():
        info = zipfile.ZipInfo(name, (2026, 1, 1, 0, 0, 0))  # fixed date: same input, same bytes
        info.compress_type = zipfile.ZIP_DEFLATED
        z.writestr(info, open(path, "rb").read())
PY
