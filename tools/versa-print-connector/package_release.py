#!/usr/bin/env python3
import os
import tarfile
from pathlib import Path

source = Path(__file__).parent
output = Path(os.environ.get("VERSA_CONNECTOR_OUTPUT_DIR", source.parents[1] / "public" / "downloads"))
output.mkdir(parents=True, exist_ok=True)
files = ["app.py", "receipt.py", "requirements.txt", "README.md", "install.sh", "VERSION", "assets/logo-connector.png"]
if (source / "assets/versa-icon.png").exists():
    files.append("assets/versa-icon.png")

with tarfile.open(output / "versa-print-connector-linux.tar.gz", "w:gz") as archive:
    for name in files:
        archive.add(source / name, arcname=f"versa-print-connector/{name}")

print(f"Pacote Linux gerado em {output}")
