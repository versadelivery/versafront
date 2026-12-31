#!/usr/bin/env python3
import json
import os
import queue
import re
import shutil
import subprocess
import sys
import tarfile
import tempfile
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime
from pathlib import Path
from io import BytesIO
from tkinter import BOTH, END, LEFT, RIGHT, X, PhotoImage, StringVar, Tk, Text, ttk, messagebox
from PIL import Image
try:
    import pystray
except ImportError:
    pystray = None
try:
    import keyring
except ImportError:
    keyring = None

from receipt import DEFAULT_WIDTH, build_receipt, escpos, unwrap

CONFIG_FILE = Path.home() / ".config" / "versa-print-connector" / "config.json"
API_URL = "https://web-production-9043c.up.railway.app"
GREEN = "#008F4C"
GREEN_DARK = "#006B39"
INK = "#18221D"
MUTED = "#65716B"
SURFACE = "#F4F7F5"
GITHUB_RELEASES_URL = "https://api.github.com/repos/versadelivery/versafront/releases?per_page=20"
LATEST_VERSION_URL = "https://github.com/versadelivery/versafront/releases/latest/download/versa-print-connector-version.txt"
LATEST_WINDOWS_URL = "https://github.com/versadelivery/versafront/releases/latest/download/VersaPrintConnectorSetup.exe"
LATEST_LINUX_URL = "https://github.com/versadelivery/versafront/releases/latest/download/versa-print-connector-linux.tar.gz"
LATEST_RELEASE_PAGE_URL = "https://github.com/versadelivery/versafront/releases/latest"
UPDATE_CHECK_INTERVAL_MS = 30 * 60 * 1000
SERVER_HINT_COOLDOWN_SECONDS = 10 * 60
AUTO_UPDATE_RETRY_COOLDOWN_SECONDS = 15 * 60
AUTO_UPDATE_MAX_ATTEMPTS_PER_VERSION = 3
MIN_WINDOWS_INSTALLER_BYTES = 100 * 1024
SINGLE_INSTANCE_MUTEX_NAME = "Local\\VersaPrintConnectorSingleInstance"
PAPER_OPTIONS = {"Automático (80 mm)": DEFAULT_WIDTH, "58 mm": 384, "80 mm": 576}
SHOP_STATUS_LABELS = {
    "draft": "Rascunho",
    "paused": "Pausada",
    "archived": "Arquivada",
}
_UNSET = object()
if os.name == "nt":
    CONFIG_FILE = Path(os.environ["LOCALAPPDATA"]) / "VersaPrintConnector" / "config.json"

ONLINE_STATUS = "Conectado e aguardando pedidos"
OFFLINE_STATUS = "Sem conexão, tentando de novo"
PRINT_FAILED_MESSAGE = "A impressora não respondeu. Confira se ela está ligada, com papel e com o cabo encaixado."
PRINT_STUCK_SECONDS = 15
PRINT_MAX_SECONDS = 120
LOGIN_RETRY_MS = 15 * 1000
PRINT_LOCK = threading.Lock()


def normalize_shop_id(value):
    if value is None or isinstance(value, bool):
        return None
    text = str(value).strip()
    if not text:
        return None
    return int(text) if text.isdigit() else text


def normalize_shop_entry(raw):
    data = unwrap(raw) if isinstance(raw, dict) else {}
    if not isinstance(data, dict):
        return None
    shop_id = normalize_shop_id(data.get("id"))
    if shop_id is None:
        return None
    name = str(data.get("name") or "").strip() or f"Loja #{shop_id}"
    return {
        "id": shop_id,
        "name": name,
        "slug": str(data.get("slug") or "").strip(),
        "status": str(data.get("status") or "").strip().lower(),
        "approved": data.get("approved"),
        "blocked": bool(data.get("blocked")),
        "address": str(data.get("address") or "").strip(),
    }


def extract_login_shops(payload):
    if not isinstance(payload, dict):
        return {"shops": [], "active_shop_id": None, "group_name": "", "has_accessible_shops": False}
    data = payload.get("data")
    if isinstance(data, dict) and isinstance(data.get("attributes"), dict):
        attrs = data["attributes"]
    elif isinstance(payload.get("attributes"), dict):
        attrs = payload["attributes"]
    else:
        attrs = payload

    group = attrs.get("group")
    group_name = str(group.get("name") or "").strip() if isinstance(group, dict) else ""

    raw_accessible = attrs.get("accessible_shops")
    has_accessible_shops = isinstance(raw_accessible, list)

    shops = []
    seen_ids = set()
    if has_accessible_shops:
        for entry in raw_accessible:
            normalized = normalize_shop_entry(entry)
            if normalized and normalized["id"] not in seen_ids:
                seen_ids.add(normalized["id"])
                shops.append(normalized)

    fallback_shop = None
    raw_shop = attrs.get("shop")
    if isinstance(raw_shop, dict):
        unwrapped_shop = unwrap(raw_shop)
        if isinstance(unwrapped_shop, dict):
            if unwrapped_shop.get("id") is None:
                fallback_id = normalize_shop_id(attrs.get("active_shop_id") or attrs.get("shop_id"))
                if fallback_id is not None:
                    unwrapped_shop = dict(unwrapped_shop)
                    unwrapped_shop["id"] = fallback_id
            fallback_shop = normalize_shop_entry(unwrapped_shop)

    if not shops and fallback_shop:
        shops.append(fallback_shop)

    active_shop_id = normalize_shop_id(attrs.get("active_shop_id"))
    if active_shop_id is None and fallback_shop:
        active_shop_id = fallback_shop["id"]
    if active_shop_id is None and len(shops) == 1:
        active_shop_id = shops[0]["id"]

    return {
        "shops": shops,
        "active_shop_id": active_shop_id,
        "group_name": group_name,
        "has_accessible_shops": has_accessible_shops,
    }


def resolve_shop_selection(shops, saved_shop_id=None, active_shop_id=None, explicit_empty=False):
    saved_id = normalize_shop_id(saved_shop_id)
    normalized_shops = [s for s in (shops or []) if isinstance(s, dict) and normalize_shop_id(s.get("id")) is not None]
    if not normalized_shops:
        if explicit_empty:
            return {
                "selected_shop": None,
                "requires_selection": False,
                "stale_saved_shop": saved_id is not None,
                "no_shops_available": True,
            }
        return {
            "selected_shop": None,
            "requires_selection": False,
            "stale_saved_shop": False,
            "no_shops_available": False,
        }
    if len(normalized_shops) == 1:
        only = normalized_shops[0]
        return {
            "selected_shop": only,
            "requires_selection": False,
            "stale_saved_shop": saved_id is not None and saved_id != normalize_shop_id(only.get("id")),
            "no_shops_available": False,
        }
    if saved_id is not None:
        for shop in normalized_shops:
            if normalize_shop_id(shop.get("id")) == saved_id:
                return {
                    "selected_shop": shop,
                    "requires_selection": False,
                    "stale_saved_shop": False,
                    "no_shops_available": False,
                }
    return {
        "selected_shop": None,
        "requires_selection": True,
        "stale_saved_shop": saved_id is not None,
        "no_shops_available": False,
    }


def default_shop_candidate(shops, active_shop_id=None):
    if not shops:
        return None
    active_id = normalize_shop_id(active_shop_id)
    if active_id is not None:
        for shop in shops:
            if normalize_shop_id(shop.get("id")) == active_id:
                return shop
    for shop in shops:
        if shop.get("status") in ("", "published") and not shop.get("blocked") and shop.get("approved") is not False:
            return shop
    return shops[0]


def format_shop_option_label(shop):
    name = str(shop.get("name") or "").strip() or f"Loja #{shop.get('id')}"
    if shop.get("blocked"):
        return f"{name} (Bloqueada)"
    if shop.get("approved") is False:
        return f"{name} (Aguardando aprovação)"
    status_label = SHOP_STATUS_LABELS.get(str(shop.get("status") or "").strip().lower())
    if status_label:
        return f"{name} ({status_label})"
    return name


def build_shop_options(shops):
    raw_labels = [format_shop_option_label(shop) for shop in shops]
    counts = {}
    for label in raw_labels:
        counts[label] = counts.get(label, 0) + 1
    labels = []
    label_to_shop = {}
    id_to_label = {}
    for shop, base_label in zip(shops, raw_labels):
        label = f"{base_label} #{shop['id']}" if counts[base_label] > 1 else base_label
        labels.append(label)
        label_to_shop[label] = shop
        id_to_label[normalize_shop_id(shop.get("id"))] = label
    return labels, label_to_shop, id_to_label


def format_connection_status(connected, shop_name="", has_printer=True, needs_shop_selection=False, offline=False):
    clean_shop = str(shop_name or "").strip()
    if offline:
        return OFFLINE_STATUS
    if needs_shop_selection:
        return "Selecione a loja desta estação"
    if connected:
        return f"Conectado — {clean_shop}" if clean_shop else ONLINE_STATUS
    if not has_printer:
        return f"Loja selecionada — {clean_shop}" if clean_shop else "Conta conectada"
    return f"Conectando — {clean_shop}" if clean_shop else "Desconectado"


def format_tray_title(connected, shop_name="", logged_in=False, needs_shop_selection=False, offline=False):
    clean_shop = str(shop_name or "").strip()
    if needs_shop_selection:
        title = "VersaDelivery · Selecione uma loja"
    elif offline and clean_shop:
        title = f"VersaDelivery · Sem conexão — {clean_shop}"
    elif offline:
        title = "VersaDelivery · Sem conexão"
    elif connected and clean_shop:
        title = f"VersaDelivery · Conectado — {clean_shop}"
    elif connected:
        title = "VersaDelivery · Conectado"
    elif logged_in and clean_shop:
        title = f"VersaDelivery · {clean_shop}"
    else:
        title = "VersaDelivery · Impressão"
    return title[:120]


def load_config_file(config_file=None):
    target = Path(CONFIG_FILE if config_file is None else config_file)
    try:
        loaded = json.loads(target.read_text())
        return loaded if isinstance(loaded, dict) else {}
    except Exception:
        return {}


def save_config_file(updates=None, config_file=None, remove_keys=()):
    target = Path(CONFIG_FILE if config_file is None else config_file)
    saved = load_config_file(target)
    if updates:
        saved.update(updates)
    for key in remove_keys:
        saved.pop(key, None)
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(json.dumps(saved))
    return saved


def save_selected_shop(config_file, shop_id, shop_name):
    normalized_id = normalize_shop_id(shop_id)
    if normalized_id is None:
        return clear_saved_shop(config_file)
    return save_config_file(
        {"shop_id": normalized_id, "shop_name": str(shop_name or "").strip()},
        config_file=config_file,
    )


def clear_saved_shop(config_file):
    return save_config_file(config_file=config_file, remove_keys=("shop_id", "shop_name"))


def parse_version_tuple(value):
    text = str(value or "").strip().lstrip("vV")
    if not text:
        return None
    parts = text.split(".")
    if not all(part.isdigit() for part in parts):
        return None
    return tuple(int(part) for part in parts)


def is_newer_version(candidate, current):
    cand = parse_version_tuple(candidate)
    curr = parse_version_tuple(current)
    if cand is None or curr is None:
        return False
    max_len = max(len(cand), len(curr))
    cand_padded = cand + (0,) * (max_len - len(cand))
    curr_padded = curr + (0,) * (max_len - len(curr))
    return cand_padded > curr_padded


def should_auto_update(version, config, now=None):
    if not parse_version_tuple(version):
        return False
    attempt = (config or {}).get("auto_update_attempt")
    if not isinstance(attempt, dict) or attempt.get("version") != version:
        return True
    try:
        attempts = int(attempt.get("attempts") or 0)
        last_at = float(attempt.get("at") or 0)
    except (TypeError, ValueError):
        return True
    if attempts >= AUTO_UPDATE_MAX_ATTEMPTS_PER_VERSION:
        return False
    current_time = time.time() if now is None else float(now)
    return (current_time - last_at) >= AUTO_UPDATE_RETRY_COOLDOWN_SECONDS


def record_auto_update_attempt(config_file, version, now=None):
    current_time = time.time() if now is None else float(now)
    try:
        saved = json.loads(Path(config_file).read_text()) if Path(config_file).exists() else {}
        if not isinstance(saved, dict):
            saved = {}
    except Exception:
        saved = {}
    previous = saved.get("auto_update_attempt")
    attempts = 1
    if isinstance(previous, dict) and previous.get("version") == version:
        try:
            attempts = int(previous.get("attempts") or 0) + 1
        except (TypeError, ValueError):
            attempts = 1
    saved["auto_update_attempt"] = {"version": version, "at": current_time, "attempts": attempts}
    Path(config_file).parent.mkdir(parents=True, exist_ok=True)
    Path(config_file).write_text(json.dumps(saved))


def clear_auto_update_attempt(config_file, installed_version=None):
    try:
        path = Path(config_file)
        if not path.exists():
            return
        saved = json.loads(path.read_text())
        if not isinstance(saved, dict) or "auto_update_attempt" not in saved:
            return
        attempt = saved.get("auto_update_attempt")
        if installed_version is not None and isinstance(attempt, dict):
            target = attempt.get("version")
            if target and is_newer_version(target, installed_version):
                return
        saved.pop("auto_update_attempt", None)
        path.write_text(json.dumps(saved))
    except Exception:
        pass


def validate_windows_installer(payload):
    if not isinstance(payload, (bytes, bytearray)) or len(payload) < MIN_WINDOWS_INSTALLER_BYTES or payload[:2] != b"MZ":
        raise RuntimeError("O instalador baixado está incompleto ou corrompido.")


def fetch_latest_release(platform_name=None, opener=urllib.request.urlopen):
    target_platform = os.name if platform_name is None else platform_name
    headers = {"User-Agent": "VersaPrintConnector"}
    try:
        req = urllib.request.Request(LATEST_VERSION_URL, headers=headers)
        with opener(req, timeout=12) as response:
            direct_version = response.read().decode("utf-8", errors="replace").strip()
        if parse_version_tuple(direct_version):
            return {
                "version": direct_version,
                "url": LATEST_WINDOWS_URL if target_platform == "nt" else LATEST_LINUX_URL,
                "release_url": LATEST_RELEASE_PAGE_URL,
            }
    except Exception:
        pass

    api_headers = {"Accept": "application/vnd.github+json", "User-Agent": "VersaPrintConnector"}
    request = urllib.request.Request(GITHUB_RELEASES_URL, headers=api_headers)
    with opener(request, timeout=12) as response:
        releases = json.loads(response.read())
    release = next((item for item in releases if item.get("tag_name", "").startswith("versa-print-connector-")), None)
    if not release:
        raise RuntimeError("Ainda não há uma versão publicada para o conector.")
    assets = {asset["name"]: asset["browser_download_url"] for asset in release.get("assets", [])}
    version_url = assets.get("versa-print-connector-version.txt")
    version = ""
    if version_url:
        with opener(urllib.request.Request(version_url, headers=headers), timeout=12) as response:
            version = response.read().decode("utf-8", errors="replace").strip()
    if not version:
        version = release.get("name", "").rsplit(" ", 1)[-1].rstrip(")")
    package_name = "VersaPrintConnectorSetup.exe" if target_platform == "nt" else "versa-print-connector-linux.tar.gz"
    package_url = assets.get(package_name)
    if not parse_version_tuple(version) or not package_url:
        raise RuntimeError("A versão mais recente ainda não tem um instalador disponível para este sistema.")
    return {"version": version, "url": package_url, "release_url": release.get("html_url") or LATEST_RELEASE_PAGE_URL}


def write_windows_silent_updater_script(installer_path, script_dir=None, log_path=None):
    target_dir = Path(tempfile.gettempdir()) if script_dir is None else Path(script_dir)
    target_dir.mkdir(parents=True, exist_ok=True)
    script_path = target_dir / "versa-print-connector-update.cmd"
    installer_escaped = str(installer_path).replace("%", "%%")
    log_flag = ""
    if log_path:
        log_escaped = str(log_path).replace("%", "%%")
        log_flag = f' /LOG="{log_escaped}"'
    content = (
        "@echo off\r\n"
        "chcp 65001 >nul\r\n"
        "ping -n 3 127.0.0.1 >nul\r\n"
        f'"{installer_escaped}" /VERYSILENT /SUPPRESSMSGBOXES /NORESTART /CLOSEAPPLICATIONS{log_flag}\r\n'
        f'del /f /q "{installer_escaped}" >nul 2>&1\r\n'
        'del /f /q "%~f0" >nul 2>&1\r\n'
    )
    script_path.write_bytes(content.encode("utf-8"))
    return script_path


def acquire_single_instance_mutex(mutex_name=SINGLE_INSTANCE_MUTEX_NAME, wait_seconds=6.0):
    if os.name != "nt":
        return True
    import ctypes
    from ctypes import wintypes

    kernel32 = ctypes.WinDLL("kernel32", use_last_error=True)
    kernel32.CreateMutexW.argtypes = [wintypes.LPVOID, wintypes.BOOL, wintypes.LPCWSTR]
    kernel32.CreateMutexW.restype = wintypes.HANDLE
    kernel32.CloseHandle.argtypes = [wintypes.HANDLE]
    kernel32.CloseHandle.restype = wintypes.BOOL

    deadline = time.monotonic() + max(0.0, float(wait_seconds))
    while True:
        ctypes.set_last_error(0)
        handle = kernel32.CreateMutexW(None, False, mutex_name)
        err = ctypes.get_last_error()
        if handle and err != 183:
            return handle
        if handle:
            kernel32.CloseHandle(handle)
        if time.monotonic() >= deadline:
            return None
        time.sleep(0.3)


def release_single_instance_mutex(handle):
    if os.name != "nt" or not handle or handle is True:
        return
    try:
        import ctypes
        from ctypes import wintypes

        kernel32 = ctypes.WinDLL("kernel32", use_last_error=True)
        kernel32.CloseHandle.argtypes = [wintypes.HANDLE]
        kernel32.CloseHandle.restype = wintypes.BOOL
        kernel32.CloseHandle(handle)
    except Exception:
        pass


class ApiError(RuntimeError):
    def __init__(self, message, status=None, detail="", payload=None):
        super().__init__(message)
        self.status = int(status) if status is not None else None
        self.status_code = self.status
        self.detail = str(detail or "")
        self.payload = payload if isinstance(payload, dict) else None
        self.code = str(self.payload.get("code") or "").strip() if self.payload else ""
        self.error_message = (
            str(self.payload.get("error") or "").strip()
            if self.payload and self.payload.get("error")
            else str(message or "").strip()
        )

    @property
    def is_shop_access_denied(self):
        return self.status == 403 and (
            self.code == "SHOP_ACCESS_DENIED" or "SHOP_ACCESS_DENIED" in self.detail
        )


class LoginDenied(RuntimeError):
    pass


class PrintError(RuntimeError):
    """A frase vai para a tela, o web e o app; `detail` (texto do sistema) só para o registro."""

    def __init__(self, message, detail=""):
        super().__init__(message)
        self.detail = detail


def printed_ids_file():
    return CONFIG_FILE.with_name("printed-ids.json")


def load_printed_ids():
    try:
        return set(json.loads(printed_ids_file().read_text()))
    except Exception:
        return set()


def server_unreachable(error):
    """Sem rede ou servidor fora do ar: vale tentar de novo sozinho."""
    return isinstance(error, ApiError) and (error.status is None or error.status >= 500)


def api_message(status, detail):
    if status == 401:
        return "Seu acesso venceu."
    if status >= 500:
        return "O servidor não respondeu agora. Tentando de novo."
    try:
        message = json.loads(detail)["error"]
    except Exception:
        message = None
    return message if isinstance(message, str) and message else f"O servidor recusou o pedido (erro {status})."


def missing_printer_message(printer):
    return f"A impressora {printer} não foi encontrada neste computador. Escolha outra nas configurações."


def http(method, url, token=None, body=None, timeout=30, extra_headers=None, return_headers=False):
    data = json.dumps(body).encode() if body is not None else None
    headers = {"Content-Type": "application/json"}
    if extra_headers:
        headers.update(extra_headers)
    if token: headers["Authorization"] = f"Bearer {token}"
    request = urllib.request.Request(url, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(request, timeout=timeout) as response:
            raw = response.read()
            payload = json.loads(raw) if raw else None
            if return_headers:
                return response.status, payload, dict(response.headers.items())
            return response.status, payload
    except urllib.error.HTTPError as error:
        detail = error.read().decode(errors="replace")
        try:
            error_payload = json.loads(detail) if detail else None
        except Exception:
            error_payload = None
        raise ApiError(
            api_message(error.code, detail),
            error.code,
            detail=detail,
            payload=error_payload,
        ) from error
    except (OSError, ValueError) as error:  # URLError, tempo esgotado, resposta que não é JSON
        raise ApiError("Sem internet ou servidor fora do ar.") from error


def list_printers():
    if os.name == "nt":
        result = subprocess.run(
            ["powershell.exe", "-NoProfile", "-Command", "Get-Printer | Select-Object -ExpandProperty Name"],
            capture_output=True, text=True, creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
        )
        return [line.strip() for line in result.stdout.splitlines() if line.strip()]
    result = subprocess.run(["lpstat", "-a"], capture_output=True, text=True)
    return [line.split()[0] for line in result.stdout.splitlines() if line.strip()]


def wait_printed(printer, job_id, read_state, cancel, sleep=time.sleep, now=time.monotonic):
    """O spooler aceitar não quer dizer que saiu: espera o trabalho sumir da fila."""
    started, stuck_since = now(), None
    while now() - started < PRINT_MAX_SECONDS:
        state = read_state(printer, job_id)
        if state in ("gone", "printed"):
            return
        if state == "printing":
            stuck_since = None
        elif stuck_since is None:
            stuck_since = now()
        elif now() - stuck_since >= PRINT_STUCK_SECONDS:
            break
        sleep(0.5)
    # Cancela para não sair papel depois; se o trabalho já não existe, saiu no último instante
    if not cancel(printer, job_id):
        return
    raise RuntimeError(PRINT_FAILED_MESSAGE)


def _lpstat(*args):
    # LC_ALL=C: o texto do CUPS muda com o idioma do sistema
    return subprocess.run(["lpstat", *args], capture_output=True, text=True, env={**os.environ, "LC_ALL": "C"})


def cups_read_state(printer, job_id):
    queued = _lpstat("-o", printer)
    if queued.returncode:
        return "error"
    if not any(line.split()[:1] == [job_id] for line in queued.stdout.splitlines()):
        return "gone"
    printing = re.search(rf"now printing {re.escape(job_id)}(?!\d)", _lpstat("-p", printer).stdout)
    return "printing" if printing else "waiting"


def cups_cancel(printer, job_id):
    result = subprocess.run(["cancel", job_id], capture_output=True)
    return result.returncode == 0 or cups_read_state(printer, job_id) != "gone"


def _winspool():
    import ctypes
    from ctypes import wintypes

    spooler = ctypes.WinDLL("winspool.drv", use_last_error=True)
    spooler.OpenPrinterW.argtypes = [wintypes.LPCWSTR, ctypes.POINTER(wintypes.HANDLE), wintypes.LPVOID]
    spooler.OpenPrinterW.restype = wintypes.BOOL
    spooler.GetJobW.argtypes = [wintypes.HANDLE, wintypes.DWORD, wintypes.DWORD, wintypes.LPVOID, wintypes.DWORD, ctypes.POINTER(wintypes.DWORD)]
    spooler.GetJobW.restype = wintypes.BOOL
    spooler.SetJobW.argtypes = [wintypes.HANDLE, wintypes.DWORD, wintypes.DWORD, wintypes.LPVOID, wintypes.DWORD]
    spooler.SetJobW.restype = wintypes.BOOL
    spooler.ClosePrinter.argtypes = [wintypes.HANDLE]
    return spooler


ERROR_INVALID_PARAMETER = 87  # o trabalho não existe mais
ERROR_INVALID_PRINTER_NAME = 1801


def windows_job_state(status):
    if status & (0x80 | 0x1000):  # impresso / completo (impressora que guarda documentos fica assim)
        return "printed"
    if status & (0x2 | 0x20 | 0x40 | 0x200):  # erro, desligada, sem papel, bloqueada
        return "error"
    return "printing" if status & 0x10 else "waiting"


def windows_read_state(printer, job_id):
    import ctypes
    from ctypes import wintypes

    class JOB_INFO_1(ctypes.Structure):
        _fields_ = [("JobId", wintypes.DWORD)] + [
            (name, wintypes.LPWSTR)
            for name in ("pPrinterName", "pMachineName", "pUserName", "pDocument", "pDatatype", "pStatus")
        ] + [(name, wintypes.DWORD) for name in ("Status", "Priority", "Position", "TotalPages", "PagesPrinted")] + [
            ("Submitted", wintypes.WORD * 8)
        ]

    spooler, handle = _winspool(), wintypes.HANDLE()
    if not spooler.OpenPrinterW(printer, ctypes.byref(handle), None):
        return "error"
    try:
        needed = wintypes.DWORD()
        spooler.GetJobW(handle, job_id, 1, None, 0, ctypes.byref(needed))
        if not needed.value:
            return "gone" if ctypes.get_last_error() == ERROR_INVALID_PARAMETER else "error"
        buffer = ctypes.create_string_buffer(needed.value)
        if not spooler.GetJobW(handle, job_id, 1, buffer, needed.value, ctypes.byref(needed)):
            return "gone" if ctypes.get_last_error() == ERROR_INVALID_PARAMETER else "error"
        return windows_job_state(JOB_INFO_1.from_buffer(buffer).Status)
    finally:
        spooler.ClosePrinter(handle)


def windows_cancel(printer, job_id):
    import ctypes
    from ctypes import wintypes

    spooler, handle = _winspool(), wintypes.HANDLE()
    if not spooler.OpenPrinterW(printer, ctypes.byref(handle), None):
        return True
    try:
        if spooler.SetJobW(handle, job_id, 0, None, 5):  # JOB_CONTROL_DELETE
            return True
        return ctypes.get_last_error() != ERROR_INVALID_PARAMETER
    finally:
        spooler.ClosePrinter(handle)


def print_raw(printer, data, title="VersaDelivery"):
    """Só volta sem erro quando o trabalho saiu da fila de impressão do computador."""
    with PRINT_LOCK:  # teste manual e pedido não disputam a fila
        _print_raw(printer, data, title)


def _print_raw(printer, data, title):
    if os.name != "nt":
        result = subprocess.run(
            ["lp", "-d", printer, "-o", "raw", "-t", title], input=data, capture_output=True,
            env={**os.environ, "LC_ALL": "C"},
        )
        if result.returncode:
            raise PrintError("O computador não aceitou a impressão. Confira a impressora selecionada.",
                             result.stderr.decode(errors="replace").strip())
        request = re.search(r"request id is (\S+-\d+)", result.stdout.decode(errors="replace"))
        if request:
            wait_printed(printer, request.group(1), cups_read_state, cups_cancel)
        return

    import ctypes
    from ctypes import wintypes

    class DOC_INFO_1(ctypes.Structure):
        _fields_ = [("pDocName", wintypes.LPWSTR), ("pOutputFile", wintypes.LPWSTR), ("pDatatype", wintypes.LPWSTR)]

    spooler, handle = _winspool(), wintypes.HANDLE()
    spooler.StartDocPrinterW.argtypes = [wintypes.HANDLE, wintypes.DWORD, wintypes.LPBYTE]
    spooler.StartDocPrinterW.restype = wintypes.DWORD
    spooler.StartPagePrinter.argtypes = [wintypes.HANDLE]
    spooler.WritePrinter.argtypes = [wintypes.HANDLE, wintypes.LPVOID, wintypes.DWORD, ctypes.POINTER(wintypes.DWORD)]
    spooler.EndPagePrinter.argtypes = [wintypes.HANDLE]
    spooler.EndDocPrinter.argtypes = [wintypes.HANDLE]
    if not spooler.OpenPrinterW(printer, ctypes.byref(handle), None):
        code = ctypes.get_last_error()
        if code == ERROR_INVALID_PRINTER_NAME:
            raise RuntimeError(missing_printer_message(printer))
        raise ctypes.WinError(code)
    try:
        document = DOC_INFO_1(title, None, "RAW")
        job_id = spooler.StartDocPrinterW(handle, 1, ctypes.cast(ctypes.byref(document), wintypes.LPBYTE))
        if not job_id: raise ctypes.WinError(ctypes.get_last_error())
        try:
            spooler.StartPagePrinter(handle)
            written, buffer = wintypes.DWORD(), ctypes.create_string_buffer(data)
            if not spooler.WritePrinter(handle, buffer, len(data), ctypes.byref(written)): raise ctypes.WinError(ctypes.get_last_error())
            if written.value != len(data): raise RuntimeError("O spooler não recebeu todos os dados")
            spooler.EndPagePrinter(handle)
        finally: spooler.EndDocPrinter(handle)
    finally: spooler.ClosePrinter(handle)
    wait_printed(printer, job_id, windows_read_state, windows_cancel)


class Connector:
    def __init__(self, events, version="", api_url=None):
        self.events = events
        self.stop_event = threading.Event()
        self.token = None
        self.api_url = api_url or API_URL
        self.version = (version or "").strip()
        self.printer = ""
        self.paper_width = DEFAULT_WIDTH
        self.shop_id = None
        self.shop_name = ""
        self.accessible_shops = []
        self.active_shop_id = None
        self.group_name = ""
        self._explicit_empty_shops = False
        self.worker = None
        self.printing = threading.Event()
        self._print_lock = threading.Lock()
        self._last_hint_version = None
        self._last_hint_at = 0.0
        self.credentials = None  # só em memória, para entrar de novo quando o acesso vence
        # Saíram no papel e o servidor ainda não confirmou; em disco para valer depois de reiniciar
        self.unconfirmed = load_printed_ids()

    def is_printing(self):
        return self.printing.is_set()

    def _can_poll(self):
        if not self.printer or not self.token:
            return False
        if len(self.accessible_shops) >= 2 and self.shop_id is None:
            return False
        if self._explicit_empty_shops and self.shop_id is None:
            return False
        return True

    def _stop_worker(self, wait=False):
        self.stop_event.set()
        old_worker = self.worker
        if wait and old_worker and old_worker.is_alive() and old_worker is not threading.current_thread():
            old_worker.join(timeout=4)

    def _sync_worker(self, restart=False):
        if not self._can_poll():
            self._stop_worker(wait=False)
            return
        if restart or not self.worker or not self.worker.is_alive() or self.stop_event.is_set():
            self._stop_worker(wait=False)
            self.stop_event = threading.Event()
            worker_stop = self.stop_event
            self.worker = threading.Thread(
                target=self.loop,
                args=(worker_stop, self.shop_id, self.shop_name),
                daemon=True,
            )
            self.worker.start()

    def keep_unconfirmed(self, job_id, keep):
        (self.unconfirmed.add if keep else self.unconfirmed.discard)(job_id)
        try:
            printed_ids_file().parent.mkdir(parents=True, exist_ok=True)
            printed_ids_file().write_text(json.dumps(list(self.unconfirmed)))
        except OSError:
            pass  # sem disco, a memória ainda evita repetir enquanto o conector está aberto

    def login(self, email, password):
        self._stop_worker(wait=True)
        if not self.api_url:
            self.api_url = API_URL
        credentials = {"email": email.strip().lower(), "password": password}
        session_info = self._authenticate(credentials)
        self.credentials = credentials
        return session_info

    def _authenticate(self, credentials):
        _, payload = http("POST", f"{self.api_url}/login", body=credentials, timeout=15)
        self.token = payload["token"]
        session_info = extract_login_shops(payload)
        if session_info["shops"] or session_info["has_accessible_shops"] or not self.accessible_shops:
            self.accessible_shops = list(session_info["shops"])
            self.active_shop_id = session_info["active_shop_id"]
            self.group_name = session_info["group_name"]
            self._explicit_empty_shops = bool(session_info["has_accessible_shops"] and not self.accessible_shops)
        return session_info

    def refresh_session(self):
        if not self.token:
            return {"shops": [], "active_shop_id": None, "group_name": "", "has_accessible_shops": False}
        _, payload = self.request("GET", "/auth/me", include_shop=False)
        session_info = extract_login_shops(payload)
        self.accessible_shops = list(session_info["shops"])
        self.active_shop_id = session_info["active_shop_id"]
        self.group_name = session_info["group_name"]
        self._explicit_empty_shops = bool(session_info["has_accessible_shops"] and not self.accessible_shops)
        return session_info

    def configure_shop(self, shop_id, shop_name=""):
        normalized_id = normalize_shop_id(shop_id)
        clean_name = str(shop_name or "").strip()
        changed = (normalized_id != self.shop_id) or (clean_name != self.shop_name)
        self.shop_id = normalized_id
        self.shop_name = clean_name
        self._sync_worker(restart=changed)

    def configure_printer(self, printer, paper_width):
        self.printer, self.paper_width = printer, paper_width
        self._sync_worker(restart=False)

    def stop(self, wait=False):
        self._stop_worker(wait=wait)
        self.token = None
        self.credentials = None
        self.shop_id = None
        self.shop_name = ""
        self.accessible_shops = []
        self.active_shop_id = None
        self.group_name = ""
        self._explicit_empty_shops = False

    def _build_headers(self, shop_id=_UNSET, include_shop=True):
        headers = {}
        if self.version:
            headers["X-Connector-Version"] = self.version
        if include_shop:
            effective_shop_id = self.shop_id if shop_id is _UNSET else normalize_shop_id(shop_id)
            if effective_shop_id is not None:
                headers["X-Shop-Id"] = str(effective_shop_id)
        return headers or None

    def request(self, method, path, return_headers=False, **kwargs):
        include_shop = kwargs.pop("include_shop", True)
        shop_id = kwargs.pop("shop_id", _UNSET)

        def send():
            extra_headers = self._build_headers(shop_id=shop_id, include_shop=include_shop)
            return http(
                method,
                f"{self.api_url}{path}",
                token=self.token,
                body=kwargs.get("json"),
                extra_headers=extra_headers,
                return_headers=return_headers,
            )

        try:
            return send()
        except ApiError as error:
            credentials = self.credentials
            if error.status != 401 or not credentials:
                raise
        try:
            self._authenticate(credentials)
        except ApiError as error:
            if server_unreachable(error):
                raise
            raise LoginDenied(str(error)) from error
        return send()

    def request_with_headers(self, method, path, **kwargs):
        return self.request(method, path, return_headers=True, **kwargs)

    def _handle_server_headers(self, headers):
        if not headers:
            return
        min_version = ""
        for key, val in headers.items():
            if str(key).lower() == "x-min-connector-version":
                min_version = str(val or "").strip()
                break
        if not min_version or not is_newer_version(min_version, self.version):
            return
        now = time.monotonic()
        if min_version == self._last_hint_version and (now - self._last_hint_at) < SERVER_HINT_COOLDOWN_SECONDS:
            return
        self._last_hint_version = min_version
        self._last_hint_at = now
        self.events.put(("server_update_hint", min_version))

    def _handle_shop_access_denied(self, error, active_shop_id, active_shop_name):
        if self.shop_id == active_shop_id:
            self.shop_id = None
            self.shop_name = ""
        self.events.put((
            "shop_access_denied",
            {
                "shop_id": active_shop_id,
                "shop_name": active_shop_name,
                "message": error.error_message or "Você não tem acesso a esta loja.",
            },
        ))

    def poll_once(self, shop_id=_UNSET, shop_name=None, state=None):
        active_shop_id = self.shop_id if shop_id is _UNSET else normalize_shop_id(shop_id)
        active_shop_name = self.shop_name if shop_name is None else str(shop_name or "").strip()
        next_query = urllib.parse.urlencode({"consumer": "desktop", "version": self.version}) if self.version else "consumer=desktop"
        job, printed = None, False
        try:
            status, job, headers = self.request_with_headers("GET", f"/print_jobs/next?{next_query}", shop_id=active_shop_id)
            if state is not None and state.get("offline"):
                state["offline"] = False
                self.events.put((
                    "status",
                    {
                        "text": format_connection_status(True, active_shop_name),
                        "offline": False,
                        "shop_id": active_shop_id,
                        "shop_name": active_shop_name,
                    },
                ))
            self._handle_server_headers(headers)
            if status == 204:
                return "empty"
            self.printing.set()
            try:
                order_id = unwrap(job["order"]).get("id")
                if job["id"] in self.unconfirmed:
                    printed = True
                    self.events.put(("log", f"Pedido #{order_id} já saiu no papel; só confirmando"))
                else:
                    self.events.put(("log", f'Imprimindo pedido #{order_id} ({job["receipt_mode"]})'))
                    print_raw(self.printer, escpos(build_receipt(job, self.paper_width), self.paper_width), f'Versa-{job["id"]}')
                    printed = True
                    self.keep_unconfirmed(job["id"], True)
                self.request("PATCH", f'/print_jobs/{job["id"]}/complete', shop_id=active_shop_id)
                self.keep_unconfirmed(job["id"], False)
                self.events.put(("log", "Impressão enviada com sucesso"))
            finally:
                self.printing.clear()
            return "printed"
        except LoginDenied as error:
            self.events.put(("login_error", (str(error), True)))
            return "login_denied"
        except ApiError as error:
            if error.is_shop_access_denied:
                self._handle_shop_access_denied(error, active_shop_id, active_shop_name)
                return "shop_access_denied"
            # Se o papel já saiu, não marcar falha: a fila imprimiria de novo
            if job and job.get("id") and not printed:
                try:
                    self.request("PATCH", f'/print_jobs/{job["id"]}/fail', json={"error": str(error)}, shop_id=active_shop_id)
                except ApiError as fail_error:
                    if fail_error.is_shop_access_denied:
                        self._handle_shop_access_denied(fail_error, active_shop_id, active_shop_name)
                        return "shop_access_denied"
                except Exception:
                    pass
            if state is not None and server_unreachable(error) and not state.get("offline"):
                state["offline"] = True
                self.events.put((
                    "status",
                    {
                        "text": OFFLINE_STATUS,
                        "offline": True,
                        "shop_id": active_shop_id,
                        "shop_name": active_shop_name,
                    },
                ))
            self.events.put(("log", f"Erro: {error}"))
            return "error"
        except Exception as error:
            # Se o papel já saiu, não marcar falha: a fila imprimiria de novo
            if job and job.get("id") and not printed:
                try:
                    self.request("PATCH", f'/print_jobs/{job["id"]}/fail', json={"error": str(error)}, shop_id=active_shop_id)
                except ApiError as fail_error:
                    if fail_error.is_shop_access_denied:
                        self._handle_shop_access_denied(fail_error, active_shop_id, active_shop_name)
                        return "shop_access_denied"
                except Exception:
                    pass
            detail = error.detail if isinstance(error, PrintError) else ""
            self.events.put(("log", f"Erro: {error} ({detail})" if detail else f"Erro: {error}"))
            return "error"

    def loop(self, stop_event=None, shop_id=_UNSET, shop_name=None):
        active_stop = self.stop_event if stop_event is None else stop_event
        active_shop_id = self.shop_id if shop_id is _UNSET else normalize_shop_id(shop_id)
        active_shop_name = self.shop_name if shop_name is None else str(shop_name or "").strip()
        status_text = format_connection_status(True, active_shop_name)
        self.events.put((
            "status",
            {"text": status_text, "offline": False, "shop_id": active_shop_id, "shop_name": active_shop_name},
        ))
        state = {"offline": False}
        while not active_stop.wait(3):
            outcome = self.poll_once(shop_id=active_shop_id, shop_name=active_shop_name, state=state)
            if outcome == "login_denied":
                return
            if outcome == "shop_access_denied":
                active_stop.set()
                return
            if outcome == "error":
                active_stop.wait(5)


class App:
    def __init__(self, start_in_background=False, instance_mutex=None):
        self.root = Tk(); self.root.title("VersaDelivery · Impressão")
        self.root.geometry("820x720"); self.root.minsize(680, 620); self.root.configure(bg=SURFACE)
        self.root.protocol("WM_DELETE_WINDOW", self.close_window)
        self.instance_mutex = instance_mutex
        self._quitting = False
        self.tray_icon = None
        self.window_icon = None
        self.installed_version = self.read_version()
        clear_auto_update_attempt(CONFIG_FILE, self.installed_version)
        self.events = queue.Queue()
        self.connector = Connector(self.events, version=self.installed_version)
        saved = self.load_config()
        self.email = StringVar(value=saved.get("email", ""))
        self.password = StringVar()
        self.printer = StringVar(value=saved.get("printer", ""))
        self.paper_width = StringVar(value=saved.get("paper_width", "Automático (80 mm)"))
        self.shop_id = normalize_shop_id(saved.get("shop_id"))
        self.shop_name = StringVar(value=str(saved.get("shop_name") or "").strip())
        self.accessible_shops = []
        self.group_name = ""
        self.needs_shop_selection = False
        self._shop_options_map = {}
        self._shop_selection_var = StringVar()
        self._shop_address_var = StringVar()
        self.status = StringVar(value="Desconectado")
        self.logged_in = False
        self.connected = False
        self.offline = False
        self.testing = False
        self.login_retry = None
        self.reconnecting = False  # entrando sozinho ao abrir: não mandar para a tela de senha
        self.printer_warning = ""
        self.start_in_background = start_in_background
        self.activity = []
        self.latest_release = None
        self.update_result = None
        self.update_checking = False
        self.update_downloading = False
        self.pending_update = None
        self.body = None
        self.login_button = None
        self.printers = None
        self.shop_selector = None
        self.settings_shop_selector = None
        self._current_view = None
        self.build_styles()
        self.refresh_printer_names()
        self.create_tray_icon()
        self.root.after(250, self.process_events)
        saved_email = self.email.get()
        try:
            saved_password = keyring.get_password("VersaPrintConnector", saved_email) if saved_email and keyring else None
        except Exception:
            saved_password = None
        if saved_email and saved_password:
            self.password.set(saved_password)
            reconnecting = f"Reconectando — {self.shop_name.get()}…" if self.shop_name.get() else "Reconectando à sua conta…"
            self.show_dashboard(reconnecting)
            self.root.after(150, lambda: self.login(automatic=True))
        else:
            self.show_login()
        self.check_for_updates(silent=True)
        self.root.after(UPDATE_CHECK_INTERVAL_MS, self.scheduled_update_check)

    @staticmethod
    def load_config():
        return load_config_file(CONFIG_FILE)

    def active_shop_record(self):
        if self.shop_id is None:
            return None
        for shop in self.accessible_shops:
            if normalize_shop_id(shop.get("id")) == self.shop_id:
                return shop
        return None

    def build_styles(self):
        style = ttk.Style(self.root); style.theme_use("clam")
        try:
            self.window_icon = PhotoImage(file=self.asset_path("versa-icon.png"))
            self.root.iconphoto(True, self.window_icon)
        except Exception:
            pass
        style.configure("TFrame", background=SURFACE)
        style.configure("Card.TFrame", background="white")
        style.configure("TLabel", background=SURFACE, foreground=INK, font=("TkDefaultFont", 10))
        style.configure("Muted.TLabel", background=SURFACE, foreground=MUTED, font=("TkDefaultFont", 10))
        style.configure("Card.TLabel", background="white", foreground=INK, font=("TkDefaultFont", 10))
        style.configure("CardMuted.TLabel", background="white", foreground=MUTED, font=("TkDefaultFont", 10))
        style.configure("Section.TLabel", background="white", foreground=INK, font=("TkDefaultFont", 11, "bold"))
        style.configure("TEntry", padding=(10, 9), fieldbackground="white", bordercolor="#DDE5E0")
        style.configure("TCombobox", padding=(10, 8), fieldbackground="white", bordercolor="#DDE5E0")
        style.configure("Primary.TButton", background=GREEN, foreground="white", padding=(16, 10), borderwidth=0, font=("TkDefaultFont", 10, "bold"))
        style.map("Primary.TButton", background=[("active", GREEN_DARK), ("disabled", "#A7C7B5")])
        style.configure("Secondary.TButton", background="white", foreground=INK, padding=(12, 9), bordercolor="#DDE5E0")
        style.configure("Card.TButton", background="white", foreground=INK, padding=(12, 9), bordercolor="#E3EAE6")
        style.configure("Title.TLabel", background=SURFACE, foreground=INK, font=("TkDefaultFont", 22, "bold"))
        style.configure("CardTitle.TLabel", background="white", foreground=INK, font=("TkDefaultFont", 20, "bold"))
        style.configure("Body.TLabel", background=SURFACE, foreground=MUTED, font=("TkDefaultFont", 10))

    def clear_body(self):
        if self.body:
            self.body.destroy()
        self.log = None
        self.update_button = None
        self.update_status = None
        self.settings_update_button = None
        self.settings_update_status = None
        self.dashboard_status = None
        self.dashboard_description = None
        self.dashboard_dot = None
        self.login_button = None
        self.printers = None
        self.shop_selector = None
        self.settings_shop_selector = None
        self._shop_options_map = {}
        self.body = ttk.Frame(self.root, padding=24)
        self.body.pack(fill=BOTH, expand=True)

    def render_brand(self, parent, action=None):
        header = ttk.Frame(parent); header.pack(fill=X, pady=(0, 20))
        try:
            self.logo_image = PhotoImage(file=self.asset_path("logo-connector.png"))
            ttk.Label(header, image=self.logo_image).pack(side=LEFT, anchor="center")
        except Exception:
            ttk.Label(header, text="VersaDelivery", font=("TkDefaultFont", 20, "bold")).pack(side=LEFT)
        ttk.Label(header, text="IMPRESSÃO", foreground=GREEN, background=SURFACE, font=("TkDefaultFont", 9, "bold")).pack(side=RIGHT, anchor="center")
        if action:
            ttk.Button(header, text="Configurações", style="Secondary.TButton", command=action).pack(side=RIGHT, padx=(0, 12))

    def _populate_shop_selector(self, combobox):
        labels, label_to_shop, id_to_label = build_shop_options(self.accessible_shops)
        self._shop_options_map = label_to_shop
        combobox["values"] = labels
        target_id = self.shop_id
        if target_id not in id_to_label:
            candidate = default_shop_candidate(self.accessible_shops, self.connector.active_shop_id)
            target_id = candidate["id"] if candidate else None
        selected_label = id_to_label.get(target_id, labels[0] if labels else "")
        self._shop_selection_var.set(selected_label)
        self._update_selected_shop_address()
        combobox.bind("<<ComboboxSelected>>", lambda _event: self._update_selected_shop_address())

    def _update_selected_shop_address(self):
        shop = self._shop_options_map.get(self._shop_selection_var.get())
        if shop and shop.get("address"):
            self._shop_address_var.set(shop["address"])
        else:
            self._shop_address_var.set("")

    def _confirm_selected_shop(self, navigate_dashboard=True):
        shop = self._shop_options_map.get(self._shop_selection_var.get())
        if not shop:
            messagebox.showwarning("Loja necessária", "Escolha uma loja antes de continuar.")
            return False
        return self.select_shop(shop["id"], navigate_dashboard=navigate_dashboard)

    def show_login(self, error=None):
        self._current_view = "login"
        self.clear_body()
        shell = self.body
        self.render_brand(shell)
        card = ttk.Frame(shell, style="Card.TFrame", padding=28)
        card.pack(fill=X, expand=False, pady=(22, 0))
        ttk.Label(card, text="Acesse sua conta", style="CardTitle.TLabel").pack(anchor="w")
        ttk.Label(card, text="Entre uma vez para manter o conector ligado à sua conta.", style="CardMuted.TLabel", wraplength=620).pack(anchor="w", pady=(7, 24))
        form = ttk.Frame(card, style="Card.TFrame"); form.pack(fill=X)
        ttk.Label(form, text="E-mail", style="Card.TLabel").pack(anchor="w", pady=(0, 5))
        ttk.Entry(form, textvariable=self.email).pack(fill=X, pady=(0, 14))
        ttk.Label(form, text="Senha", style="Card.TLabel").pack(anchor="w", pady=(0, 5))
        ttk.Entry(form, textvariable=self.password, show="•").pack(fill=X)
        self.login_error = StringVar(value=error or "")
        ttk.Label(card, textvariable=self.login_error, foreground="#B42318", background="white", wraplength=620).pack(anchor="w", pady=(12, 0))
        self.login_button = ttk.Button(card, text="Entrar", style="Primary.TButton", command=self.login)
        self.login_button.pack(anchor="e", pady=(18, 0))
        ttk.Label(shell, text="Suas credenciais ficam salvas com segurança neste computador.", style="Muted.TLabel").pack(anchor="w", pady=(18, 0))

    def show_shop_selection(self, warning=None):
        if not self.logged_in:
            self.show_login()
            return
        self._current_view = "shop_selection"
        self.clear_body()
        shell = self.body
        self.render_brand(shell)
        card = ttk.Frame(shell, style="Card.TFrame", padding=28)
        card.pack(fill=X, expand=False, pady=(16, 0))
        ttk.Label(card, text="Escolha a loja desta estação", style="CardTitle.TLabel").pack(anchor="w")
        subtitle = "Esta estação de impressão atende uma loja por vez. Escolha qual unidade receberá os pedidos neste computador."
        if self.group_name:
            subtitle = f"{self.group_name} · {subtitle}"
        ttk.Label(card, text=subtitle, style="CardMuted.TLabel", wraplength=660).pack(anchor="w", pady=(7, 18))

        if warning:
            ttk.Label(card, text=warning, foreground="#B42318", background="white", wraplength=660).pack(anchor="w", pady=(0, 14))

        if self.accessible_shops:
            form = ttk.Frame(card, style="Card.TFrame"); form.pack(fill=X)
            ttk.Label(form, text="Loja desta estação de impressão", style="Card.TLabel").pack(anchor="w", pady=(0, 6))
            self.shop_selector = ttk.Combobox(form, textvariable=self._shop_selection_var, state="readonly")
            self.shop_selector.pack(fill=X)
            self._populate_shop_selector(self.shop_selector)
            ttk.Label(form, textvariable=self._shop_address_var, style="CardMuted.TLabel", wraplength=660).pack(anchor="w", pady=(8, 0))

            actions = ttk.Frame(card, style="Card.TFrame"); actions.pack(fill=X, pady=(20, 0))
            if self.shop_id is not None and not self.needs_shop_selection:
                ttk.Button(actions, text="← Voltar", style="Secondary.TButton", command=self.show_dashboard).pack(side=LEFT)
            else:
                ttk.Button(actions, text="Sair da conta", style="Secondary.TButton", command=self.logout).pack(side=LEFT)
            ttk.Button(actions, text="Conectar esta loja", style="Primary.TButton", command=self._confirm_selected_shop).pack(side=RIGHT)
        else:
            ttk.Label(
                card,
                text="Nenhuma loja disponível foi encontrada para esta conta. Verifique suas permissões ou atualize a lista.",
                style="CardMuted.TLabel",
                wraplength=660,
            ).pack(anchor="w", pady=(4, 16))
            actions = ttk.Frame(card, style="Card.TFrame"); actions.pack(fill=X)
            ttk.Button(actions, text="Sair da conta", style="Secondary.TButton", command=self.logout).pack(side=LEFT)
            ttk.Button(actions, text="Atualizar lojas", style="Primary.TButton", command=lambda: self.refresh_shops_async(warning=warning)).pack(side=RIGHT)

        ttk.Label(shell, text=f"Conta conectada: {self.email.get().strip()}", style="Muted.TLabel").pack(anchor="w", pady=(16, 0))

    def show_dashboard(self, headline=None):
        self._current_view = "dashboard"
        self.clear_body()
        shell = self.body
        self.render_brand(shell, self.show_settings)
        top = ttk.Frame(shell); top.pack(fill=X, pady=(0, 18))
        ttk.Label(top, text="Pedidos", style="Title.TLabel").pack(side=LEFT)
        account = self.email.get().strip()
        active_shop_name = self.shop_name.get().strip()
        account_label = f"{active_shop_name} · {account}" if active_shop_name and account else (active_shop_name or account)
        ttk.Label(top, text=account_label, style="Muted.TLabel").pack(side=RIGHT, anchor="s", pady=(0, 4))

        card = ttk.Frame(shell, style="Card.TFrame", padding=22); card.pack(fill=X)
        status_row = ttk.Frame(card, style="Card.TFrame"); status_row.pack(fill=X)
        online = self.connected and not self.offline
        dot = "●" if online else "○"
        dot_color = GREEN if online else "#9AA69F"
        self.dashboard_dot = ttk.Label(status_row, text=dot, foreground=dot_color, background="white", font=("TkDefaultFont", 16, "bold"))
        self.dashboard_dot.pack(side=LEFT, padx=(0, 10))
        if self.offline:
            state_text = OFFLINE_STATUS
        elif self.connected:
            state_text = format_connection_status(True, active_shop_name)
        else:
            state_text = headline or format_connection_status(
                False,
                active_shop_name,
                has_printer=bool(self.printer.get()),
                needs_shop_selection=self.needs_shop_selection,
            )
        self.dashboard_status = ttk.Label(status_row, text=state_text, style="Section.TLabel")
        self.dashboard_status.pack(side=LEFT)
        if len(self.accessible_shops) >= 2 and self.shop_id is not None:
            ttk.Button(status_row, text="Trocar loja", style="Secondary.TButton", command=self.show_shop_selection).pack(side=RIGHT)

        active_shop = self.active_shop_record()
        if self.needs_shop_selection:
            self.dashboard_description = ttk.Label(
                card,
                text="Escolha qual loja esta estação de impressão vai atender para começar a receber pedidos.",
                style="CardMuted.TLabel",
                wraplength=680,
            )
            self.dashboard_description.pack(anchor="w", pady=(12, 0))
            ttk.Button(card, text="Escolher loja", style="Primary.TButton", command=self.show_shop_selection).pack(anchor="w", pady=(14, 0))
        elif not self.printer.get():
            self.dashboard_description = ttk.Label(
                card,
                text="Escolha uma impressora nas configurações para começar a receber pedidos.",
                style="CardMuted.TLabel",
                wraplength=680,
            )
            self.dashboard_description.pack(anchor="w", pady=(12, 0))
            ttk.Button(card, text="Configurar impressora", style="Secondary.TButton", command=self.show_settings).pack(anchor="w", pady=(14, 0))
        elif not self.connected:
            self.dashboard_description = ttk.Label(card, text=headline or "A conexão com a fila de impressão está sendo iniciada.", style="CardMuted.TLabel")
            self.dashboard_description.pack(anchor="w", pady=(10, 0))
        else:
            self.dashboard_description = ttk.Label(card, text=f"Imprimindo em {self.printer.get()} · {self.paper_width.get()}", style="CardMuted.TLabel")
            self.dashboard_description.pack(anchor="w", pady=(10, 0))
        if len(self.accessible_shops) >= 2 and active_shop and active_shop.get("address"):
            ttk.Label(card, text=f"Unidade: {active_shop['name']} — {active_shop['address']}", style="CardMuted.TLabel", wraplength=680).pack(anchor="w", pady=(6, 0))
        if self.printer_warning:
            ttk.Label(card, text=self.printer_warning, foreground="#B42318", background="white", wraplength=680).pack(anchor="w", pady=(10, 0))

        activity_header = ttk.Frame(shell); activity_header.pack(fill=X, pady=(23, 8))
        ttk.Label(activity_header, text="ATIVIDADE RECENTE", foreground=MUTED, background=SURFACE, font=("TkDefaultFont", 9, "bold")).pack(side=LEFT)
        ttk.Label(activity_header, text=f"Versão {self.installed_version}", style="Muted.TLabel").pack(side=RIGHT)
        log_frame = ttk.Frame(shell, style="Card.TFrame", padding=2); log_frame.pack(fill=BOTH, expand=True)
        self.log = Text(log_frame, height=10, state="disabled", font=("TkFixedFont", 9), bg="white", fg=INK, relief="flat", padx=12, pady=10, wrap="word", insertbackground=GREEN)
        self.log.pack(fill=BOTH, expand=True)
        self.log.config(state="normal")
        for line in self.activity[-100:]:
            self.log.insert(END, f"{line}\n")
        self.log.config(state="disabled")

        bottom = ttk.Frame(shell); bottom.pack(fill=X, pady=(12, 0))
        self.update_status = StringVar(value="Verificando atualizações…")
        ttk.Label(bottom, textvariable=self.update_status, style="Muted.TLabel").pack(side=LEFT)
        self.update_button = ttk.Button(bottom, text="Verificar atualizações", style="Secondary.TButton", command=self.check_for_updates)
        self.update_button.pack(side=RIGHT)
        ttk.Button(bottom, text="Minimizar", style="Secondary.TButton", command=self.minimize).pack(side=RIGHT, padx=(0, 8))
        if self.update_downloading and self.latest_release:
            self.update_status.set(f"Atualizando automaticamente para {self.latest_release['version']}…")
            self.update_button.config(text="Atualizando…", state="disabled")
        elif self.latest_release and self.is_newer(self.latest_release["version"], self.installed_version):
            self.show_update_available()
        elif self.update_result == "current":
            self.update_status.set(f"Atualização automática ativa · versão {self.installed_version}")
        elif self.update_result:
            self.update_status.set(self.update_result)

    def show_update_available(self):
        message = f"Versão {self.latest_release['version']} disponível"
        if self.update_status and self.update_button:
            self.update_status.set(message)
            self.update_button.config(text="Atualizar agora", command=self.install_update, style="Primary.TButton", state="normal")
        if self.settings_update_status and self.settings_update_button:
            self.settings_update_status.set(message)
            self.settings_update_button.config(text="Atualizar agora", command=self.install_update, style="Primary.TButton", state="normal")

    def current_update_widgets(self):
        if self.update_button:
            return self.update_status, self.update_button
        if self.settings_update_button:
            return self.settings_update_status, self.settings_update_button
        return None, None

    def show_settings(self):
        if not self.logged_in:
            if self.reconnecting:
                self.add_activity("As configurações abrem assim que a conexão voltar.")
                return
            self.show_login()
            return
        self._current_view = "settings"
        self.clear_body()
        shell = self.body
        self.render_brand(shell)
        heading = ttk.Frame(shell); heading.pack(fill=X, pady=(0, 14))
        ttk.Button(heading, text="← Voltar", style="Secondary.TButton", command=self.show_dashboard).pack(side=LEFT)
        ttk.Label(heading, text="Configurações", style="Title.TLabel").pack(side=LEFT, padx=(14, 0))

        account = ttk.Frame(shell, style="Card.TFrame", padding=16); account.pack(fill=X, pady=(0, 12))
        ttk.Label(account, text="CONTA", style="Section.TLabel").pack(anchor="w")
        account_info = self.email.get().strip()
        if self.shop_name.get().strip() and len(self.accessible_shops) <= 1:
            account_info = f"{account_info} · {self.shop_name.get().strip()}"
        ttk.Label(account, text=account_info, style="Card.TLabel").pack(anchor="w", pady=(8, 0))
        account_actions = ttk.Frame(account, style="Card.TFrame"); account_actions.pack(fill=X, pady=(10, 0))
        ttk.Button(account_actions, text="Encerrar conector", style="Secondary.TButton", command=self.quit).pack(side=LEFT)
        ttk.Button(account_actions, text="Sair da conta", style="Secondary.TButton", command=self.logout).pack(side=RIGHT)

        if len(self.accessible_shops) >= 2 or (self.needs_shop_selection and self.accessible_shops):
            shop_card = ttk.Frame(shell, style="Card.TFrame", padding=16); shop_card.pack(fill=X, pady=(0, 12))
            ttk.Label(shop_card, text="LOJA DESTA ESTAÇÃO DE IMPRESSÃO", style="Section.TLabel").pack(anchor="w", pady=(0, 8))
            shop_row = ttk.Frame(shop_card, style="Card.TFrame"); shop_row.pack(fill=X)
            self.settings_shop_selector = ttk.Combobox(shop_row, textvariable=self._shop_selection_var, state="readonly")
            self.settings_shop_selector.grid(row=0, column=0, sticky="ew", padx=(0, 8))
            shop_row.columnconfigure(0, weight=1)
            self._populate_shop_selector(self.settings_shop_selector)
            ttk.Button(
                shop_row,
                text="Trocar loja",
                style="Primary.TButton",
                command=lambda: self._confirm_selected_shop(navigate_dashboard=True),
            ).grid(row=0, column=1)
            ttk.Label(shop_card, textvariable=self._shop_address_var, style="CardMuted.TLabel", wraplength=680).pack(anchor="w", pady=(6, 0))

        card = ttk.Frame(shell, style="Card.TFrame", padding=16); card.pack(fill=X)
        ttk.Label(card, text="IMPRESSORA", style="Section.TLabel").pack(anchor="w", pady=(0, 10))
        form = ttk.Frame(card, style="Card.TFrame"); form.pack(fill=X)
        ttk.Label(form, text="Impressora", style="Card.TLabel").grid(row=0, column=0, sticky="w", pady=4)
        self.printers = ttk.Combobox(form, textvariable=self.printer, state="readonly")
        self.printers.grid(row=1, column=0, sticky="ew", pady=(3, 8))
        self.refresh_printer_names()
        ttk.Label(form, text="Largura do papel", style="Card.TLabel").grid(row=2, column=0, sticky="w", pady=4)
        self.paper_widths = ttk.Combobox(form, textvariable=self.paper_width, values=list(PAPER_OPTIONS), state="readonly")
        self.paper_widths.grid(row=3, column=0, sticky="ew", pady=(3, 4)); form.columnconfigure(0, weight=1)
        if self.printer_warning:
            ttk.Label(card, text=self.printer_warning, foreground="#B42318", background="white", wraplength=680).pack(anchor="w", pady=(8, 0))
        actions = ttk.Frame(card, style="Card.TFrame"); actions.pack(fill=X, pady=(10, 0))
        ttk.Button(actions, text="Atualizar lista", style="Secondary.TButton", command=self.refresh_printer_names).pack(side=LEFT)
        ttk.Button(actions, text="Imprimir teste", style="Secondary.TButton", command=self.test).pack(side=RIGHT)
        ttk.Button(actions, text="Salvar impressora", style="Primary.TButton", command=self.save_printer).pack(side=RIGHT, padx=(0, 8))

        version = ttk.Frame(shell, style="Card.TFrame", padding=14); version.pack(fill=X, pady=(12, 0))
        ttk.Label(version, text=f"Conector VersaDelivery · versão {self.installed_version}", style="Card.TLabel").pack(side=LEFT)
        settings_update_message = "Verificando atualizações…"
        if self.update_downloading and self.latest_release:
            settings_update_message = f"Atualizando automaticamente para {self.latest_release['version']}…"
        elif self.update_result == "current":
            settings_update_message = f"Atualização automática ativa · versão {self.installed_version}"
        elif self.latest_release and self.is_newer(self.latest_release["version"], self.installed_version):
            settings_update_message = f"Versão {self.latest_release['version']} disponível"
        elif self.update_result:
            settings_update_message = self.update_result
        self.settings_update_status = StringVar(value=settings_update_message)
        ttk.Label(version, textvariable=self.settings_update_status, style="CardMuted.TLabel").pack(side=LEFT, padx=(14, 0))
        self.settings_update_button = ttk.Button(version, text="Verificar atualização", style="Secondary.TButton", command=self.check_for_updates)
        self.settings_update_button.pack(side=RIGHT)
        if self.update_downloading:
            self.settings_update_button.config(text="Atualizando…", state="disabled")
        elif self.latest_release and self.is_newer(self.latest_release["version"], self.installed_version):
            self.show_update_available()

    def refresh_printer_names(self):
        try:
            names = list_printers()
        except Exception as error:
            names = []
            self.add_activity(f"Não foi possível consultar impressoras: {error}")
        if self.printers is not None and (not hasattr(self.printers, "winfo_exists") or self.printers.winfo_exists()):
            self.printers["values"] = names
        saved = self.load_config().get("printer")
        warning = ""
        if names and saved and self.printer.get() == saved and saved not in names:
            warning = missing_printer_message(saved)
            if warning != self.printer_warning:
                self.add_activity(warning)
        elif names and not self.printer.get():
            self.printer.set(names[0])
        self.printer_warning = warning

    def select_shop(self, shop_id, navigate_dashboard=True):
        target_id = normalize_shop_id(shop_id)
        selected = next((s for s in self.accessible_shops if normalize_shop_id(s.get("id")) == target_id), None)
        if not selected:
            self.add_activity("Não foi possível selecionar a loja informada.")
            return False
        self.shop_id = selected["id"]
        self.shop_name.set(selected["name"])
        self.needs_shop_selection = False
        save_selected_shop(CONFIG_FILE, selected["id"], selected["name"])
        self.connector.configure_shop(selected["id"], selected["name"])
        self.connected = self.connector._can_poll()
        status_text = format_connection_status(self.connected, selected["name"], has_printer=bool(self.printer.get()))
        self.status.set(status_text)
        self.add_activity(f"Loja desta estação definida: {selected['name']}")
        self.update_tray_icon()
        if navigate_dashboard or self._current_view in ("shop_selection", "dashboard"):
            self.show_dashboard(status_text)
        elif self._current_view == "settings":
            self.show_settings()
        return True

    def save_printer(self):
        if not self.printer.get():
            messagebox.showwarning("Impressora necessária", "Escolha uma impressora antes de salvar.")
            return
        if self.paper_width.get() not in PAPER_OPTIONS:
            self.paper_width.set("Automático (80 mm)")
        if self.settings_shop_selector and self.settings_shop_selector.winfo_exists():
            pending_shop = self._shop_options_map.get(self._shop_selection_var.get())
            if pending_shop and pending_shop["id"] != self.shop_id:
                self.shop_id = pending_shop["id"]
                self.shop_name.set(pending_shop["name"])
                self.needs_shop_selection = False
                self.connector.configure_shop(pending_shop["id"], pending_shop["name"])
                self.add_activity(f"Loja desta estação definida: {pending_shop['name']}")
        updates = {
            "email": self.email.get().strip().lower(),
            "printer": self.printer.get(),
            "paper_width": self.paper_width.get(),
        }
        if self.shop_id is not None:
            updates["shop_id"] = self.shop_id
            updates["shop_name"] = self.shop_name.get().strip()
        save_config_file(updates, config_file=CONFIG_FILE)
        self.connector.configure_printer(self.printer.get(), PAPER_OPTIONS[self.paper_width.get()])
        self.printer_warning = ""
        self.connected = self.connector._can_poll()
        status_text = format_connection_status(
            self.connected,
            self.shop_name.get().strip(),
            has_printer=True,
            needs_shop_selection=self.needs_shop_selection,
            offline=self.offline,
        )
        self.status.set(status_text)
        self.add_activity(f"Impressora configurada: {self.printer.get()}")
        self.update_tray_icon()
        if self.needs_shop_selection:
            self.show_shop_selection()
        else:
            self.show_dashboard(status_text)

    def logout(self):
        self.cancel_login_retry()
        self.reconnecting = False
        self.connector.stop()
        self.connected = False
        self.offline = False
        try:
            if keyring and self.email.get():
                keyring.delete_password("VersaPrintConnector", self.email.get().strip().lower())
        except Exception:
            pass
        save_config_file(config_file=CONFIG_FILE, remove_keys=("email", "shop_id", "shop_name"))
        self.email.set(""); self.password.set(""); self.logged_in = False
        self.shop_id = None
        self.shop_name.set("")
        self.accessible_shops = []
        self.group_name = ""
        self.needs_shop_selection = False
        self.status.set("Desconectado")
        self.update_tray_icon()
        self.show_login()

    @staticmethod
    def read_version():
        try:
            base = Path(getattr(sys, "_MEIPASS", Path(__file__).parent))
            return (base / "VERSION").read_text().strip()
        except Exception:
            return "0.0.0"

    @staticmethod
    def version_tuple(value):
        return parse_version_tuple(value) or (0,)

    @classmethod
    def is_newer(cls, candidate, current):
        return is_newer_version(candidate, current)

    def scheduled_update_check(self):
        self.check_for_updates(silent=True)
        self.root.after(UPDATE_CHECK_INTERVAL_MS, self.scheduled_update_check)

    def check_for_updates(self, silent=False):
        if self.update_checking or self.update_downloading or self.pending_update:
            return
        self.update_checking = True
        status_widget, button = self.current_update_widgets()
        if not silent:
            if button:
                button.config(state="disabled")
            if status_widget:
                status_widget.set("Verificando atualizações…")

        def check():
            try:
                release = fetch_latest_release()
                self.events.put(("update_checked", release))
            except Exception as error:
                self.events.put(("update_check_error", {"message": str(error), "silent": silent}))
        threading.Thread(target=check, daemon=True).start()

    def maybe_start_auto_update(self):
        if not self.logged_in or self.update_downloading or self.pending_update or not self.latest_release:
            return
        target_version = self.latest_release.get("version")
        if not is_newer_version(target_version, self.installed_version):
            return
        if not should_auto_update(target_version, self.load_config()):
            self.add_activity(
                f"Atualização automática para {target_version} pausada após tentativas recentes; clique em 'Atualizar agora' se quiser tentar manualmente."
            )
            return
        self.add_activity(f"Atualização automática: baixando versão {target_version} em segundo plano…")
        self.install_update(automatic=True)

    def install_update(self, automatic=False):
        if self.update_downloading or self.pending_update:
            return
        if not self.latest_release:
            self.check_for_updates(silent=automatic)
            return
        self.update_downloading = True
        target_version = self.latest_release["version"]
        if not automatic:
            clear_auto_update_attempt(CONFIG_FILE)
        status_widget, button = self.current_update_widgets()
        if button:
            button.config(state="disabled", text="Atualizando…" if automatic else "Baixando atualização…")
        if status_widget:
            status_widget.set(
                f"Atualizando automaticamente para {target_version}…" if automatic else f"Baixando versão {target_version}…"
            )

        url = self.latest_release["url"]

        def download():
            try:
                request = urllib.request.Request(url, headers={"User-Agent": "VersaPrintConnector"})
                with urllib.request.urlopen(request, timeout=90) as response:
                    payload = response.read()
                if os.name == "nt":
                    validate_windows_installer(payload)
                    temp_dir = Path(tempfile.gettempdir())
                    part_path = temp_dir / f"VersaPrintConnectorSetup-{target_version}.exe.part"
                    final_path = temp_dir / f"VersaPrintConnectorSetup-{target_version}.exe"
                    part_path.write_bytes(payload)
                    os.replace(part_path, final_path)
                    self.events.put(("update_ready", {"installer": str(final_path), "version": target_version, "automatic": automatic}))
                    return
                stage = Path(tempfile.mkdtemp(prefix="versa-print-connector-update-"))
                expected = {"app.py", "receipt.py", "VERSION", "assets/logo-connector.png", "assets/versa-icon.png"}
                with tarfile.open(fileobj=BytesIO(payload), mode="r:gz") as archive:
                    for member in archive.getmembers():
                        relative = Path(member.name)
                        if relative.is_absolute() or ".." in relative.parts or not member.isfile():
                            continue
                        local = Path(*relative.parts[1:]) if relative.parts and relative.parts[0] == "versa-print-connector" else relative
                        if local.as_posix() not in expected:
                            continue
                        source = archive.extractfile(member)
                        if source:
                            destination = stage / local
                            destination.parent.mkdir(parents=True, exist_ok=True)
                            destination.write_bytes(source.read())
                if not all((stage / name).is_file() for name in ("app.py", "receipt.py", "VERSION")):
                    shutil.rmtree(stage, ignore_errors=True)
                    raise RuntimeError("O pacote baixado está incompleto.")
                self.events.put(("update_ready", {"stage": str(stage), "version": target_version, "automatic": automatic}))
            except Exception as error:
                self.events.put(("update_error", {"message": str(error), "version": target_version, "automatic": automatic}))
        threading.Thread(target=download, daemon=True).start()

    def try_apply_pending_update(self):
        if not self.pending_update:
            return
        if self.connector.is_printing():
            self.root.after(1000, self.try_apply_pending_update)
            return
        payload = self.pending_update
        self.pending_update = None
        self.launch_update(payload)

    def launch_update(self, payload):
        version = payload.get("version") or (self.latest_release or {}).get("version") or ""
        if version:
            record_auto_update_attempt(CONFIG_FILE, version)
        self.add_activity(f"Instalando versão {version} em segundo plano; o conector vai reiniciar automaticamente…")
        status_widget, button = self.current_update_widgets()
        if status_widget:
            status_widget.set(f"Instalando versão {version}… reiniciando")
        if button:
            button.config(state="disabled", text="Reiniciando…")
        self.connector.stop(wait=True)
        if os.name == "nt":
            log_path = Path(tempfile.gettempdir()) / "versa-print-connector-update.log"
            script_path = write_windows_silent_updater_script(payload["installer"], log_path=log_path)
            flags = getattr(subprocess, "CREATE_NO_WINDOW", 0) | getattr(subprocess, "DETACHED_PROCESS", 0)
            subprocess.Popen(
                ["cmd.exe", "/c", str(script_path)],
                stdin=subprocess.DEVNULL,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
                close_fds=True,
                creationflags=flags,
            )
            self.quit()
            return
        app_dir = Path(__file__).resolve().parent
        stage = payload["stage"]
        updater = Path(stage) / "apply_update.py"
        updater.write_text('''import shutil, subprocess, sys, time\nfrom pathlib import Path\nstage, app_dir, python = Path(sys.argv[1]), Path(sys.argv[2]), sys.argv[3]\ntime.sleep(1.5)\nfor relative in ("app.py", "receipt.py", "VERSION", "assets/logo-connector.png", "assets/versa-icon.png"):\n    source = stage / relative\n    if source.is_file():\n        target = app_dir / relative\n        target.parent.mkdir(parents=True, exist_ok=True)\n        shutil.copy2(source, target)\nsubprocess.Popen([python, str(app_dir / "app.py"), "--background"], stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, start_new_session=True)\nshutil.rmtree(stage, ignore_errors=True)\n''')
        subprocess.Popen(
            [sys.executable, str(updater), stage, str(app_dir), sys.executable],
            stdin=subprocess.DEVNULL,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            close_fds=True,
            start_new_session=True,
        )
        self.quit()

    def add_activity(self, message):
        line = f"[{datetime.now():%H:%M:%S}] {message}"
        self.activity.append(line)
        self.activity = self.activity[-200:]
        try:
            if self.log and self.log.winfo_exists():
                self.log.config(state="normal"); self.log.insert(END, f"{line}\n"); self.log.see(END); self.log.config(state="disabled")
        except Exception:
            pass

    def cancel_login_retry(self):
        if self.login_retry:
            self.root.after_cancel(self.login_retry)
            self.login_retry = None

    def login(self, automatic=False):
        self.cancel_login_retry()
        email, password = self.email.get().strip().lower(), self.password.get()
        printer = self.printer.get()
        paper_label = self.paper_width.get()
        if not email or not password:
            if hasattr(self, "login_error"):
                self.login_error.set("Informe o e-mail e a senha da sua conta.")
            return
        self.reconnecting = automatic
        if self.login_button and self.login_button.winfo_exists():
            self.login_button.config(text="Entrando…", state="disabled")

        def authenticate():
            try:
                saved_before = self.load_config()
                if not isinstance(saved_before, dict):
                    saved_before = {}
                saved_email = str(saved_before.get("email") or "").strip().lower()
                candidate_shop_id = saved_before.get("shop_id") if (not saved_email or saved_email == email) else None

                session_info = self.connector.login(email, password)
                if not keyring:
                    raise RuntimeError("O armazenamento seguro de credenciais não está instalado.")
                keyring.set_password("VersaPrintConnector", email, password)

                resolution = resolve_shop_selection(
                    session_info["shops"],
                    saved_shop_id=candidate_shop_id,
                    active_shop_id=session_info["active_shop_id"],
                    explicit_empty=bool(session_info["has_accessible_shops"] and not session_info["shops"]),
                )
                selected = resolution["selected_shop"]
                updates = {"email": email, "printer": printer, "paper_width": paper_label}
                remove_keys = ()
                if selected:
                    updates["shop_id"] = selected["id"]
                    updates["shop_name"] = selected["name"]
                else:
                    remove_keys = ("shop_id", "shop_name")
                save_config_file(updates, config_file=CONFIG_FILE, remove_keys=remove_keys)

                if selected:
                    self.connector.configure_shop(selected["id"], selected["name"])
                else:
                    self.connector.configure_shop(None, "")
                if printer:
                    self.connector.configure_printer(printer, PAPER_OPTIONS.get(paper_label, DEFAULT_WIDTH))
                self.events.put(("login_success", {"automatic": automatic, "session": session_info, "resolution": resolution}))
            except Exception as error:
                # Sem internet ao ligar o computador: espera, sem voltar para a tela de senha
                if automatic and server_unreachable(error):
                    self.events.put(("login_retry", str(error)))
                else:
                    self.events.put(("login_error", (str(error), automatic)))
        threading.Thread(target=authenticate, daemon=True).start()

    def refresh_shops_async(self, warning=None):
        def fetch():
            try:
                session_info = self.connector.refresh_session()
                self.events.put(("shops_refreshed", {"session": session_info, "warning": warning}))
            except Exception as error:
                self.events.put(("log", f"Não foi possível atualizar a lista de lojas: {error}"))
        threading.Thread(target=fetch, daemon=True).start()

    def handle_shop_access_denied(self, info):
        denied_id = normalize_shop_id(info.get("shop_id")) if isinstance(info, dict) else None
        denied_name = str(info.get("shop_name") or "").strip() if isinstance(info, dict) else ""
        api_msg = str(info.get("message") or "Você não tem acesso a esta loja.").strip() if isinstance(info, dict) else "Você não tem acesso a esta loja."
        if self.shop_id is not None and denied_id is not None and self.shop_id != denied_id:
            return
        self.connected = False
        self.offline = False
        self.shop_id = None
        self.shop_name.set("")
        self.needs_shop_selection = True
        self.connector.configure_shop(None, "")
        clear_saved_shop(CONFIG_FILE)
        if denied_id is not None:
            self.accessible_shops = [s for s in self.accessible_shops if normalize_shop_id(s.get("id")) != denied_id]
            self.connector.accessible_shops = list(self.accessible_shops)
        shop_label = f" ({denied_name})" if denied_name else ""
        warning = f"Acesso negado à loja{shop_label}: {api_msg} Selecione outra loja para continuar imprimindo."
        self.status.set("Selecione outra loja")
        self.add_activity(warning)
        self.update_tray_icon()
        if self.logged_in:
            self.show_shop_selection(warning=warning)
            self.show_window()
            self.refresh_shops_async(warning=warning)

    @staticmethod
    def asset_path(name):
        base = Path(getattr(sys, "_MEIPASS", Path(__file__).parent))
        return base / "assets" / name

    def build_tray_menu(self):
        if not pystray:
            return None
        status_label = (
            format_connection_status(
                self.connected,
                self.shop_name.get().strip(),
                has_printer=bool(self.printer.get()),
                needs_shop_selection=self.needs_shop_selection,
                offline=self.offline,
            )
            if self.logged_in
            else "Desconectado"
        )
        items = [
            pystray.MenuItem(status_label, None, enabled=False),
            pystray.Menu.SEPARATOR,
            pystray.MenuItem("Abrir VersaDelivery", lambda _icon, _item: self.events.put(("show_window", None)), default=True),
        ]
        if self.logged_in and len(self.accessible_shops) >= 2:
            labels, label_to_shop, _ = build_shop_options(self.accessible_shops)
            shop_items = []
            for label in labels:
                sid = label_to_shop[label]["id"]
                shop_items.append(
                    pystray.MenuItem(
                        label,
                        lambda _icon, _item, target_id=sid: self.events.put(("select_shop", target_id)),
                        checked=lambda _item, target_id=sid: self.shop_id == target_id,
                        radio=True,
                    )
                )
            items.append(pystray.MenuItem("Trocar loja", pystray.Menu(*shop_items)))
        if self.logged_in:
            items.append(pystray.MenuItem("Configurações", lambda _icon, _item: self.events.put(("show_settings", None))))
        items.extend([
            pystray.Menu.SEPARATOR,
            pystray.MenuItem("Sair", lambda _icon, _item: self.events.put(("quit", None))),
        ])
        return pystray.Menu(*items)

    def update_tray_icon(self):
        if not self.tray_icon:
            return
        try:
            self.tray_icon.title = format_tray_title(
                self.connected,
                self.shop_name.get().strip(),
                logged_in=self.logged_in,
                needs_shop_selection=self.needs_shop_selection,
                offline=self.offline,
            )
            menu = self.build_tray_menu()
            if menu is not None:
                self.tray_icon.menu = menu
                if hasattr(self.tray_icon, "update_menu"):
                    self.tray_icon.update_menu()
        except Exception:
            pass

    def create_tray_icon(self):
        if os.name != "nt" or not pystray:
            return
        try:
            image = Image.open(self.asset_path("versa-icon.png")).convert("RGBA")
            title = format_tray_title(
                self.connected,
                self.shop_name.get().strip(),
                logged_in=self.logged_in,
                needs_shop_selection=self.needs_shop_selection,
            )
            self.tray_icon = pystray.Icon("VersaPrintConnector", image, title, self.build_tray_menu())
            self.tray_icon.run_detached()
        except Exception as error:
            self.events.put(("log", f"Não foi possível iniciar o ícone da bandeja: {error}"))

    def close_window(self):
        if self.tray_icon:
            self.minimize()
        else:
            self.quit()

    def minimize(self):
        if self.tray_icon:
            self.root.withdraw()
        else:
            # Keep a recovery path if Windows cannot initialize the notification icon.
            self.root.iconify()
        if self.connected:
            self.add_activity("Janela minimizada; impressão continua ativa em segundo plano")

    def show_window(self):
        self.root.deiconify()
        self.root.lift()
        self.root.focus_force()

    def quit(self):
        if self._quitting:
            return
        self._quitting = True
        self.connector.stop()
        if self.tray_icon:
            try:
                self.tray_icon.stop()
            except Exception:
                pass
        release_single_instance_mutex(self.instance_mutex)
        self.instance_mutex = None
        try:
            self.root.destroy()
        except Exception:
            pass

    def test(self):
        if not self.printer.get():
            messagebox.showwarning("Impressora necessária", "Escolha uma impressora nas configurações antes de testar.")
            return
        item = {"attributes": {
            "name": "Galinha Matriz", "item_type": "unit", "quantity": 1, "price": 28.0, "total_price": 28.0,
            "selected_prepare_methods": [{"name": "Corte padrão - Coxa cortada"}],
            "selected_steps": [{"step_name": "Montagem", "option_name": "Inteira", "include_in_print": True}],
            "selected_extras": [{"name": "Tempero da casa", "price": 4.0}], "complements": [],
            "observation": "Conector funcionando",
        }}
        attributes = {
            "created_at": datetime.now().isoformat(), "withdrawal": False,
            "total_items_price": 28.0, "total_price": 28.0, "payment_method": "manual_pix",
            "customer": {"data": {"attributes": {"name": "Teste da impressora"}}},
            "items": {"data": [item]},
        }
        active_shop_name = self.shop_name.get().strip()
        if active_shop_name:
            attributes["shop"] = {"data": {"attributes": {"name": active_shop_name}}}
            if len(self.accessible_shops) > 1:
                attributes["is_multishop"] = True
        paper_width = PAPER_OPTIONS.get(self.paper_width.get(), DEFAULT_WIDTH)
        sample = {"receipt_mode": "summary", "font_size": "medium", "order": {"data": {"id": "TESTE", "attributes": attributes}}}
        if self.testing:
            return
        self.testing = True
        self.add_activity("Imprimindo teste…")
        printer = self.printer.get()

        # Em outra thread: esperar a impressora pode levar 15 s e a janela não pode travar
        def run():
            try:
                print_raw(printer, escpos(build_receipt(sample, paper_width), paper_width), "Teste VersaDelivery")
                self.events.put(("test_done", None))
            except Exception as error:
                self.events.put(("test_done", str(error)))
        threading.Thread(target=run, daemon=True).start()

    def process_events(self):
        while not self.events.empty():
            kind, value = self.events.get()
            if kind == "show_window":
                self.show_window()
            elif kind == "show_settings":
                self.show_window()
                if self.logged_in:
                    self.show_settings()
            elif kind == "select_shop":
                self.select_shop(value, navigate_dashboard=False)
            elif kind == "quit":
                self.quit()
                return
            elif kind == "status":
                if not self.logged_in or self.needs_shop_selection:
                    continue
                if isinstance(value, dict):
                    event_shop_id = normalize_shop_id(value.get("shop_id"))
                    if self.shop_id is not None and event_shop_id is not None and event_shop_id != self.shop_id:
                        continue
                    is_offline = bool(value.get("offline"))
                    status_text = value.get("text") or (
                        OFFLINE_STATUS if is_offline else format_connection_status(True, self.shop_name.get().strip())
                    )
                else:
                    status_text = str(value)
                    is_offline = status_text == OFFLINE_STATUS
                self.connected = True
                self.offline = is_offline
                self.status.set(status_text)
                self.update_tray_icon()
                if self.dashboard_status and self.dashboard_status.winfo_exists():
                    self.dashboard_status.config(text=status_text)
                    if self.dashboard_description and self.dashboard_description.winfo_exists():
                        self.dashboard_description.config(text=f"Imprimindo em {self.printer.get()} · {self.paper_width.get()}")
                    if self.dashboard_dot and self.dashboard_dot.winfo_exists():
                        self.dashboard_dot.config(
                            text="○" if self.offline else "●",
                            foreground="#9AA69F" if self.offline else GREEN,
                        )
            elif kind == "login_retry":
                self.offline = True
                self.status.set(OFFLINE_STATUS)
                self.add_activity(value)
                self.update_tray_icon()
                if self.dashboard_status and self.dashboard_status.winfo_exists():
                    self.dashboard_status.config(text=OFFLINE_STATUS)
                self.login_retry = self.root.after(LOGIN_RETRY_MS, lambda: self.login(automatic=True))
            elif kind == "test_done":
                self.testing = False
                if value:
                    self.add_activity(f"Teste não impresso: {value}")
                    messagebox.showerror("Erro", f"Não foi possível imprimir o teste: {value}")
                else:
                    self.add_activity("Teste impresso")
                    messagebox.showinfo("Teste", "Teste impresso. Confira o papel.")
            elif kind == "login_success":
                if isinstance(value, dict):
                    automatic = bool(value.get("automatic"))
                    session = value.get("session") or {"shops": [], "active_shop_id": None, "group_name": ""}
                    resolution = value.get("resolution") or resolve_shop_selection(session.get("shops") or [])
                else:
                    automatic = bool(value)
                    session = {"shops": [], "active_shop_id": None, "group_name": ""}
                    resolution = resolve_shop_selection([])
                self.logged_in = True
                self.offline = False
                self.reconnecting = False
                self.accessible_shops = list(session.get("shops") or [])
                self.group_name = str(session.get("group_name") or "").strip()
                selected = resolution.get("selected_shop")
                self.needs_shop_selection = bool(resolution.get("requires_selection"))
                if selected:
                    self.shop_id = selected["id"]
                    self.shop_name.set(selected["name"])
                    self.connected = bool(self.printer.get())
                    status_text = format_connection_status(self.connected, selected["name"], has_printer=bool(self.printer.get()))
                    self.status.set(status_text)
                    self.add_activity(f"Conta conectada — loja ativa: {selected['name']}")
                    self.update_tray_icon()
                    self.show_dashboard(status_text)
                    if automatic and self.start_in_background and self.connected:
                        self.root.after(700, self.minimize)
                elif self.needs_shop_selection:
                    self.shop_id = None
                    self.shop_name.set("")
                    self.connected = False
                    self.status.set("Selecione a loja desta estação")
                    self.update_tray_icon()
                    warning = (
                        "A loja configurada anteriormente não está mais disponível nesta conta. Escolha outra unidade."
                        if resolution.get("stale_saved_shop")
                        else None
                    )
                    self.add_activity("Conta conectada; selecione qual loja esta estação vai atender")
                    self.show_shop_selection(warning=warning)
                    if automatic:
                        self.show_window()
                elif resolution.get("no_shops_available"):
                    self.shop_id = None
                    self.shop_name.set("")
                    self.connected = False
                    self.needs_shop_selection = True
                    self.status.set("Nenhuma loja disponível")
                    self.update_tray_icon()
                    warning = "Nenhuma loja vinculada a esta conta está disponível no momento."
                    self.add_activity(warning)
                    self.show_shop_selection(warning=warning)
                    if automatic:
                        self.show_window()
                else:
                    self.shop_id = None
                    self.shop_name.set("")
                    self.connected = bool(self.printer.get())
                    status_text = ONLINE_STATUS if self.connected else "Conta conectada"
                    self.status.set(status_text)
                    self.add_activity("Conta conectada com sucesso")
                    self.update_tray_icon()
                    self.show_dashboard(status_text)
                    if automatic and self.start_in_background and self.connected:
                        self.root.after(700, self.minimize)
                self.maybe_start_auto_update()
            elif kind == "shop_access_denied":
                self.handle_shop_access_denied(value)
            elif kind == "shops_refreshed":
                if self.logged_in and self.needs_shop_selection and isinstance(value, dict):
                    session = value.get("session") or {}
                    self.accessible_shops = list(session.get("shops") or [])
                    if session.get("group_name"):
                        self.group_name = str(session.get("group_name") or "").strip()
                    self.update_tray_icon()
                    if self._current_view == "shop_selection":
                        self.show_shop_selection(warning=value.get("warning"))
            elif kind == "login_error":
                error, automatic = value
                self.connector.stop()
                self.connected = False
                self.offline = False
                self.reconnecting = False
                self.logged_in = False
                self.accessible_shops = []
                self.needs_shop_selection = False
                self.update_tray_icon()
                self.show_login(f"Não foi possível entrar: {error}")
                self.show_window()
            elif kind == "log":
                self.add_activity(value)
            elif kind == "server_update_hint":
                self.add_activity(f"Nova versão recomendada pelo servidor (mínima {value}); verificando atualização automática…")
                self.check_for_updates(silent=True)
            elif kind == "update_checked":
                self.update_checking = False
                self.latest_release = value
                status_widget, button = self.current_update_widgets()
                if self.is_newer(value["version"], self.installed_version):
                    self.update_result = f"Versão {value['version']} disponível"
                    self.show_update_available()
                    self.maybe_start_auto_update()
                else:
                    self.update_result = "current"
                    if status_widget:
                        status_widget.set(f"Atualização automática ativa · versão {self.installed_version}")
                    if button:
                        button.config(text="Verificar novamente", state="normal", style="Secondary.TButton")
            elif kind == "update_check_error":
                self.update_checking = False
                message = value["message"] if isinstance(value, dict) else str(value)
                silent_err = value.get("silent", False) if isinstance(value, dict) else False
                self.update_result = f"Não foi possível verificar: {message}"
                if not silent_err:
                    status_widget, button = self.current_update_widgets()
                    if status_widget:
                        status_widget.set(self.update_result)
                    if button:
                        button.config(text="Tentar novamente", state="normal", style="Secondary.TButton")
            elif kind == "update_ready":
                self.update_downloading = False
                if self.connector.is_printing():
                    self.pending_update = value
                    self.add_activity("Atualização baixada; aguardando término da impressão atual para reiniciar…")
                    status_widget, _ = self.current_update_widgets()
                    if status_widget:
                        status_widget.set("Aguardando fim da impressão para atualizar…")
                    self.root.after(1000, self.try_apply_pending_update)
                else:
                    self.launch_update(value)
                    return
            elif kind == "update_error":
                self.update_downloading = False
                message = value["message"] if isinstance(value, dict) else str(value)
                version = value.get("version", "") if isinstance(value, dict) else ""
                automatic_err = value.get("automatic", False) if isinstance(value, dict) else False
                if automatic_err and version:
                    record_auto_update_attempt(CONFIG_FILE, version)
                    self.add_activity(f"Falha na atualização automática ({version}): {message}")
                    status_widget, button = self.current_update_widgets()
                    if status_widget:
                        status_widget.set("Falha na atualização automática; tentaremos novamente")
                    if button:
                        button.config(text="Atualizar agora", command=self.install_update, state="normal", style="Primary.TButton")
                else:
                    messagebox.showerror("Falha na atualização", message)
                    status_widget, button = self.current_update_widgets()
                    if status_widget:
                        status_widget.set("Falha ao baixar atualização")
                    if button:
                        button.config(text="Tentar novamente", command=self.install_update, state="normal", style="Secondary.TButton")
            else:
                self.add_activity(str(value))
        self.root.after(250, self.process_events)

    def run(self): self.root.mainloop()


if __name__ == "__main__":
    bg = "--background" in sys.argv
    mutex = acquire_single_instance_mutex(wait_seconds=6.0 if bg else 1.5)
    if mutex is None:
        if not bg:
            try:
                root = Tk()
                root.withdraw()
                messagebox.showinfo(
                    "Conector VersaDelivery",
                    "O Conector VersaDelivery já está aberto em segundo plano (ícone perto do relógio do Windows).",
                )
                root.destroy()
            except Exception:
                pass
        sys.exit(0)
    App(start_in_background=bg, instance_mutex=mutex).run()
