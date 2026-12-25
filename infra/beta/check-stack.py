"""Fails if oracle-stack.zip does not match its sources (run build-stack.sh after changing them)."""
import pathlib
import sys
import zipfile

here = pathlib.Path(__file__).parent
files = {"main.tf": "oracle-stack/main.tf", "schema.yaml": "oracle-stack/schema.yaml", "bootstrap.sh": "bootstrap.sh"}
with zipfile.ZipFile(here / "oracle-stack.zip") as z:
    stale = [n for n, p in files.items() if n not in z.namelist() or z.read(n) != (here / p).read_bytes()]
if stale or len(files) != len(zipfile.ZipFile(here / "oracle-stack.zip").namelist()):
    sys.exit(f"oracle-stack.zip is out of date ({', '.join(stale)}). Run infra/beta/build-stack.sh.")
print("oracle-stack.zip is up to date")
