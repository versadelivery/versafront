#!/usr/bin/env python3
import io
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
        path = source / name
        data = path.read_bytes()
        # Checkout no Windows traz CRLF, que quebra o install.sh e o shebang no Linux.
        if path.suffix != ".png":
            data = data.replace(b"\r\n", b"\n")
        info = archive.gettarinfo(path, arcname=f"versa-print-connector/{name}")
        info.size = len(data)
        archive.addfile(info, io.BytesIO(data))

print(f"Pacote Linux gerado em {output}")
