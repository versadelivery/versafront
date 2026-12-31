import io
import json
import queue
import urllib.error
from pathlib import Path
from unittest import mock

import pytest

import app as connector_app


def _login_payload_multishop():
    return {
        "token": "jwt-master-token",
        "data": {
            "id": "10",
            "type": "user",
            "attributes": {
                "id": 10,
                "name": "João",
                "email": "joao@loja.com",
                "role": "owner",
                "is_master": True,
                "active_shop_id": 4,
                "group": {
                    "id": 4,
                    "slug": "casadosertanejo",
                    "name": "Casa do Sertanejo",
                    "status": "active",
                },
                "accessible_shops": [
                    {
                        "id": 4,
                        "slug": "granja-lisboa",
                        "name": "Granja Lisboa",
                        "status": "published",
                        "approved": True,
                        "blocked": False,
                        "address": "Rua X, 100 - Granja Lisboa",
                    },
                    {
                        "id": 7,
                        "slug": "aldeota",
                        "name": "Aldeota",
                        "status": "paused",
                        "approved": True,
                        "blocked": False,
                        "address": "Av. Y, 200 - Aldeota",
                    },
                ],
                "shop": {
                    "data": {
                        "id": "4",
                        "type": "reduced_shop",
                        "attributes": {"name": "Granja Lisboa"},
                    }
                },
            },
        },
    }


def _login_payload_single_shop():
    return {
        "token": "jwt-single-token",
        "data": {
            "id": "22",
            "type": "user",
            "attributes": {
                "id": 22,
                "name": "Maria",
                "email": "maria@loja.com",
                "role": "manager",
                "is_master": False,
                "active_shop_id": 9,
                "accessible_shops": [
                    {
                        "id": 9,
                        "slug": "centro",
                        "name": "Unidade Centro",
                        "status": "published",
                        "approved": True,
                        "address": "Rua Central, 50",
                    }
                ],
                "shop": {
                    "data": {
                        "id": "9",
                        "type": "reduced_shop",
                        "attributes": {"name": "Unidade Centro"},
                    }
                },
            },
        },
    }


def _login_payload_legacy():
    return {
        "token": "jwt-legacy-token",
        "data": {
            "id": "3",
            "type": "user",
            "attributes": {
                "name": "Pedro",
                "email": "pedro@antiga.com",
                "shop": {
                    "data": {
                        "id": "15",
                        "type": "reduced_shop",
                        "attributes": {
                            "name": "Loja Legada",
                            "slug": "loja-legada",
                            "address": "Rua Antiga, 10",
                        },
                    }
                },
            },
        },
    }


def _sample_job(job_id=501):
    return {
        "id": job_id,
        "receipt_mode": "summary",
        "order": {
            "data": {
                "id": "1048",
                "type": "order",
                "attributes": {
                    "created_at": "2026-12-30T10:00:00",
                    "withdrawal": False,
                    "is_multishop": True,
                    "shop": {"data": {"id": "4", "attributes": {"name": "Granja Lisboa"}}},
                    "customer": {"data": {"attributes": {"name": "Ana"}}},
                    "items": {"data": [{"attributes": {"name": "Frango", "quantity": 1, "price": 20.0, "total_price": 20.0}}]},
                },
            }
        },
    }


class FakeHTTPResponse:
    def __init__(self, body=b"", status=200, headers=None):
        self._body = body.encode("utf-8") if isinstance(body, str) else body
        self.status = status
        self.headers = headers or {}

    def read(self):
        return self._body

    def __enter__(self):
        return self

    def __exit__(self, exc_type, exc, tb):
        return False


def test_extract_login_shops_multishop_single_and_legacy():
    multi = connector_app.extract_login_shops(_login_payload_multishop())
    assert multi["group_name"] == "Casa do Sertanejo"
    assert multi["active_shop_id"] == 4
    assert multi["has_accessible_shops"] is True
    assert [s["id"] for s in multi["shops"]] == [4, 7]
    assert [s["name"] for s in multi["shops"]] == ["Granja Lisboa", "Aldeota"]
    assert multi["shops"][1]["status"] == "paused"

    single = connector_app.extract_login_shops(_login_payload_single_shop())
    assert single["active_shop_id"] == 9
    assert len(single["shops"]) == 1
    assert single["shops"][0]["id"] == 9
    assert single["shops"][0]["name"] == "Unidade Centro"

    legacy = connector_app.extract_login_shops(_login_payload_legacy())
    assert legacy["has_accessible_shops"] is False
    assert legacy["active_shop_id"] == 15
    assert len(legacy["shops"]) == 1
    assert legacy["shops"][0]["id"] == 15
    assert legacy["shops"][0]["name"] == "Loja Legada"

    # Minimal legacy payload with no shop object at all stays backwards compatible
    bare = connector_app.extract_login_shops({"token": "t", "data": {"id": "1", "attributes": {"email": "a@b.com"}}})
    assert bare["shops"] == []
    assert bare["active_shop_id"] is None
    assert bare["has_accessible_shops"] is False


def test_resolve_shop_selection_covers_single_multi_saved_stale_and_empty():
    multi_shops = connector_app.extract_login_shops(_login_payload_multishop())["shops"]
    single_shops = connector_app.extract_login_shops(_login_payload_single_shop())["shops"]

    # Single shop auto-selects without friction
    res_single = connector_app.resolve_shop_selection(single_shops)
    assert res_single["selected_shop"]["id"] == 9
    assert res_single["requires_selection"] is False

    # Multishop with no saved shop requires explicit station selection
    res_multi_first = connector_app.resolve_shop_selection(multi_shops, saved_shop_id=None, active_shop_id=4)
    assert res_multi_first["selected_shop"] is None
    assert res_multi_first["requires_selection"] is True
    assert res_multi_first["stale_saved_shop"] is False

    # Multishop with valid saved shop (even as string) restores automatically
    res_multi_saved = connector_app.resolve_shop_selection(multi_shops, saved_shop_id="7", active_shop_id=4)
    assert res_multi_saved["selected_shop"]["id"] == 7
    assert res_multi_saved["selected_shop"]["name"] == "Aldeota"
    assert res_multi_saved["requires_selection"] is False

    # Multishop with stale/revoked saved shop flags stale and requires selection
    res_multi_stale = connector_app.resolve_shop_selection(multi_shops, saved_shop_id=999, active_shop_id=4)
    assert res_multi_stale["selected_shop"] is None
    assert res_multi_stale["requires_selection"] is True
    assert res_multi_stale["stale_saved_shop"] is True

    # Explicit empty accessible_shops reports no shops available
    res_empty = connector_app.resolve_shop_selection([], saved_shop_id=4, explicit_empty=True)
    assert res_empty["no_shops_available"] is True
    assert res_empty["stale_saved_shop"] is True

    # Legacy empty payload stays compatible (no_shops_available=False)
    res_legacy_empty = connector_app.resolve_shop_selection([], explicit_empty=False)
    assert res_legacy_empty["no_shops_available"] is False
    assert res_legacy_empty["requires_selection"] is False


def test_config_persistence_saves_switches_and_clears_shop(tmp_path):
    cfg_path = tmp_path / "config.json"
    connector_app.save_config_file({"email": "joao@loja.com", "printer": "EPSON-TM"}, config_file=cfg_path)

    connector_app.save_selected_shop(cfg_path, 4, "Granja Lisboa")
    saved = connector_app.load_config_file(cfg_path)
    assert saved["email"] == "joao@loja.com"
    assert saved["printer"] == "EPSON-TM"
    assert saved["shop_id"] == 4
    assert saved["shop_name"] == "Granja Lisboa"

    # Switching shop updates shop_id & shop_name while keeping other keys intact
    connector_app.save_selected_shop(cfg_path, "7", "Aldeota")
    saved = connector_app.load_config_file(cfg_path)
    assert saved["shop_id"] == 7
    assert saved["shop_name"] == "Aldeota"
    assert saved["printer"] == "EPSON-TM"

    # Clearing shop removes shop_id & shop_name without wiping email/printer
    connector_app.clear_saved_shop(cfg_path)
    saved = connector_app.load_config_file(cfg_path)
    assert "shop_id" not in saved
    assert "shop_name" not in saved
    assert saved["email"] == "joao@loja.com"
    assert saved["printer"] == "EPSON-TM"


def test_connector_sends_x_shop_id_header_on_next_complete_and_fail(tmp_path, monkeypatch):
    monkeypatch.setattr(connector_app, "CONFIG_FILE", tmp_path / "config.json")
    events = queue.Queue()
    connector = connector_app.Connector(events, version="1.2.0", api_url="https://api.example.test")
    connector.token = "tok-123"
    connector.printer = "EPSON-TM"
    connector.shop_id = 4
    connector.shop_name = "Granja Lisboa"

    recorded = []

    def fake_urlopen(request, timeout=30):
        headers = {k.lower(): v for k, v in request.header_items()}
        recorded.append((request.get_method(), request.full_url, headers))
        if request.get_method() == "GET" and "/print_jobs/next" in request.full_url:
            return FakeHTTPResponse(json.dumps(_sample_job(501)), status=200)
        if request.get_method() == "PATCH" and "/print_jobs/501/complete" in request.full_url:
            return FakeHTTPResponse(json.dumps({"status": "printed"}), status=200)
        if request.get_method() == "PATCH" and "/print_jobs/501/fail" in request.full_url:
            return FakeHTTPResponse(json.dumps({"status": "pending"}), status=200)
        raise AssertionError(f"Unexpected request: {request.get_method()} {request.full_url}")

    monkeypatch.setattr(connector_app.urllib.request, "urlopen", fake_urlopen)
    monkeypatch.setattr(connector_app, "print_raw", lambda printer, data, title: None)

    outcome = connector.poll_once()
    assert outcome == "printed"
    assert len(recorded) == 2
    assert recorded[0][0] == "GET" and "/print_jobs/next" in recorded[0][1]
    assert recorded[0][2]["x-shop-id"] == "4"
    assert recorded[0][2]["x-connector-version"] == "1.2.0"
    assert recorded[1][0] == "PATCH" and recorded[1][1].endswith("/print_jobs/501/complete")
    assert recorded[1][2]["x-shop-id"] == "4"

    # When printing fails, PATCH /print_jobs/{id}/fail must also send X-Shop-Id
    recorded.clear()
    connector.shop_id = 7
    connector.shop_name = "Aldeota"
    monkeypatch.setattr(connector_app, "print_raw", mock.Mock(side_effect=RuntimeError("Impressora offline")))

    outcome_fail = connector.poll_once()
    assert outcome_fail == "error"
    assert len(recorded) == 2
    assert recorded[0][0] == "GET" and recorded[0][2]["x-shop-id"] == "7"
    assert recorded[1][0] == "PATCH" and recorded[1][1].endswith("/print_jobs/501/fail")
    assert recorded[1][2]["x-shop-id"] == "7"


def test_connector_omits_x_shop_id_when_shop_id_not_set(monkeypatch):
    events = queue.Queue()
    connector = connector_app.Connector(events, version="1.2.0", api_url="https://api.example.test")
    connector.token = "tok-legacy"
    connector.printer = "EPSON-TM"
    connector.shop_id = None

    seen_headers = []

    def fake_urlopen(request, timeout=30):
        seen_headers.append({k.lower(): v for k, v in request.header_items()})
        return FakeHTTPResponse(b"", status=204)

    monkeypatch.setattr(connector_app.urllib.request, "urlopen", fake_urlopen)
    assert connector.poll_once() == "empty"
    assert "x-shop-id" not in seen_headers[0]


def test_connector_handles_403_shop_access_denied_clears_shop_and_notifies(monkeypatch):
    events = queue.Queue()
    connector = connector_app.Connector(events, version="1.2.0", api_url="https://api.example.test")
    connector.token = "tok-123"
    connector.printer = "EPSON-TM"
    connector.shop_id = 7
    connector.shop_name = "Aldeota"

    body = json.dumps({"error": "Você não tem acesso a esta loja.", "code": "SHOP_ACCESS_DENIED"}).encode("utf-8")

    def fake_urlopen(request, timeout=30):
        raise urllib.error.HTTPError(
            request.full_url,
            403,
            "Forbidden",
            hdrs={},
            fp=io.BytesIO(body),
        )

    monkeypatch.setattr(connector_app.urllib.request, "urlopen", fake_urlopen)
    outcome = connector.poll_once()
    assert outcome == "shop_access_denied"
    assert connector.shop_id is None
    assert connector.shop_name == ""

    kind, info = events.get_nowait()
    assert kind == "shop_access_denied"
    assert info["shop_id"] == 7
    assert info["shop_name"] == "Aldeota"
    assert "acesso" in info["message"].lower()


def test_connector_does_not_poll_multishop_until_shop_is_selected(monkeypatch):
    events = queue.Queue()
    connector = connector_app.Connector(events, version="1.2.0", api_url="https://api.example.test")

    def fake_urlopen(request, timeout=30):
        return FakeHTTPResponse(json.dumps(_login_payload_multishop()), status=200)

    monkeypatch.setattr(connector_app.urllib.request, "urlopen", fake_urlopen)
    session = connector.login("joao@loja.com", "secret")
    assert len(session["shops"]) == 2
    assert connector.shop_id is None

    started_threads = []
    monkeypatch.setattr(connector, "_sync_worker", lambda restart=False: started_threads.append((connector._can_poll(), connector.shop_id, restart)))

    # Printer configured before shop selection -> cannot poll yet
    connector.configure_printer("EPSON-TM", 576)
    assert started_threads[-1] == (False, None, False)

    # Selecting shop enables polling
    connector.configure_shop(4, "Granja Lisboa")
    assert started_threads[-1] == (True, 4, True)

    # Switching shop restarts polling with the new shop
    connector.configure_shop(7, "Aldeota")
    assert started_threads[-1] == (True, 7, True)


def test_connector_refresh_session_calls_auth_me_without_shop_header(monkeypatch):
    events = queue.Queue()
    connector = connector_app.Connector(events, version="1.2.0", api_url="https://api.example.test")
    connector.token = "tok-123"
    connector.shop_id = 4

    calls = []

    def fake_urlopen(request, timeout=30):
        calls.append((request.get_method(), request.full_url, {k.lower(): v for k, v in request.header_items()}))
        return FakeHTTPResponse(json.dumps(_login_payload_single_shop()), status=200)

    monkeypatch.setattr(connector_app.urllib.request, "urlopen", fake_urlopen)
    session = connector.refresh_session()
    assert len(calls) == 1
    assert calls[0][0] == "GET" and calls[0][1].endswith("/auth/me")
    assert "x-shop-id" not in calls[0][2]
    assert [s["id"] for s in session["shops"]] == [9]


def test_status_tray_title_and_shop_option_formatting():
    assert connector_app.format_connection_status(True, "Granja Lisboa") == "Conectado — Granja Lisboa"
    assert connector_app.format_connection_status(True, "") == "Conectado e aguardando pedidos"
    assert connector_app.format_connection_status(False, "", needs_shop_selection=True) == "Selecione a loja desta estação"

    assert connector_app.format_tray_title(True, "Granja Lisboa", logged_in=True) == "VersaDelivery · Conectado — Granja Lisboa"
    assert len(connector_app.format_tray_title(True, "A" * 200, logged_in=True)) <= 120

    shops = [
        {"id": 4, "name": "Granja Lisboa", "status": "published", "approved": True, "blocked": False},
        {"id": 7, "name": "Aldeota", "status": "paused", "approved": True, "blocked": False},
        {"id": 8, "name": "Nova Filial", "status": "draft", "approved": False, "blocked": False},
        {"id": 9, "name": "Granja Lisboa", "status": "published", "approved": True, "blocked": False},
    ]
    labels, label_to_shop, id_to_label = connector_app.build_shop_options(shops)
    assert labels == [
        "Granja Lisboa #4",
        "Aldeota (Pausada)",
        "Nova Filial (Aguardando aprovação)",
        "Granja Lisboa #9",
    ]
    assert label_to_shop["Aldeota (Pausada)"]["id"] == 7
    assert id_to_label[4] == "Granja Lisboa #4"


class _FakeMenuItem:
    def __init__(self, text, action, checked=None, radio=False, default=False, enabled=True):
        self.text = text
        self.action = action
        self.checked = checked
        self.radio = radio
        self.default = default
        self.enabled = enabled


class _FakeMenu:
    SEPARATOR = object()

    def __init__(self, *items):
        self.items = list(items)


class _FakeTrayIcon:
    def __init__(self, name, image, title, menu):
        self.name = name
        self.image = image
        self.title = title
        self.menu = menu
        self.updated = 0
        self.stopped = False

    def run_detached(self):
        pass

    def update_menu(self):
        self.updated += 1

    def stop(self):
        self.stopped = True


class _FakePystray:
    Menu = _FakeMenu
    MenuItem = _FakeMenuItem
    Icon = _FakeTrayIcon


def test_app_multishop_ui_selection_switch_tray_and_403_recovery(tmp_path, monkeypatch):
    cfg_path = tmp_path / "config.json"
    monkeypatch.setattr(connector_app, "CONFIG_FILE", cfg_path)
    monkeypatch.setattr(connector_app, "list_printers", lambda: ["EPSON-TM-T20"])
    monkeypatch.setattr(connector_app, "pystray", _FakePystray)
    monkeypatch.setattr(connector_app.App, "check_for_updates", lambda self, silent=False: None)
    monkeypatch.setattr(connector_app.App, "scheduled_update_check", lambda self: None)
    monkeypatch.setattr(connector_app.Connector, "_sync_worker", lambda self, restart=False: None)

    app = connector_app.App(start_in_background=False)
    try:
        app.root.withdraw()
        # Attach a fake tray icon regardless of platform
        app.tray_icon = _FakeTrayIcon("VersaPrintConnector", None, "VersaDelivery · Impressão", app.build_tray_menu())

        # Simulate multishop login with no prior saved shop -> opens shop selection screen
        session = connector_app.extract_login_shops(_login_payload_multishop())
        resolution = connector_app.resolve_shop_selection(session["shops"], saved_shop_id=None, active_shop_id=4)
        app.connector.token = "jwt-master"
        app.connector.accessible_shops = list(session["shops"])
        app.connector.active_shop_id = session["active_shop_id"]
        app.printer.set("EPSON-TM-T20")
        app.connector.printer = "EPSON-TM-T20"

        app.events.put(("login_success", {"automatic": False, "session": session, "resolution": resolution}))
        app.process_events()

        assert app.logged_in is True
        assert app.needs_shop_selection is True
        assert app._current_view == "shop_selection"
        assert app.shop_selector is not None
        assert list(app.shop_selector["values"]) == ["Granja Lisboa", "Aldeota (Pausada)"]
        assert app.tray_icon.title == "VersaDelivery · Selecione uma loja"

        # User picks Granja Lisboa -> persists config, updates dashboard & tray
        assert app.select_shop(4) is True
        assert app.shop_id == 4
        assert app.shop_name.get() == "Granja Lisboa"
        assert app.needs_shop_selection is False
        assert app._current_view == "dashboard"
        assert app.dashboard_status.cget("text") == "Conectado — Granja Lisboa"
        assert app.tray_icon.title == "VersaDelivery · Conectado — Granja Lisboa"

        saved = connector_app.load_config_file(cfg_path)
        assert saved["shop_id"] == 4
        assert saved["shop_name"] == "Granja Lisboa"

        # Tray menu exposes "Trocar loja" submenu with radio checkmarks
        swap_item = next(item for item in app.tray_icon.menu.items if isinstance(item, _FakeMenuItem) and item.text == "Trocar loja")
        assert isinstance(swap_item.action, _FakeMenu)
        sub_labels = [sub.text for sub in swap_item.action.items]
        assert sub_labels == ["Granja Lisboa", "Aldeota (Pausada)"]
        assert swap_item.action.items[0].checked(None) is True
        assert swap_item.action.items[1].checked(None) is False

        # Open Settings -> multishop selector is visible and works
        app.show_settings()
        assert app._current_view == "settings"
        assert app.settings_shop_selector is not None
        assert app._shop_selection_var.get() == "Granja Lisboa"

        # Switch shop to Aldeota via tray event
        app.events.put(("select_shop", 7))
        app.process_events()
        assert app.shop_id == 7
        assert app.shop_name.get() == "Aldeota"
        assert connector_app.load_config_file(cfg_path)["shop_id"] == 7
        assert app.tray_icon.title == "VersaDelivery · Conectado — Aldeota"

        # Handle HTTP 403 SHOP_ACCESS_DENIED -> clears saved shop & prompts selection
        monkeypatch.setattr(app, "refresh_shops_async", lambda warning=None: None)
        app.events.put(("shop_access_denied", {"shop_id": 7, "shop_name": "Aldeota", "message": "Você não tem acesso a esta loja."}))
        app.process_events()

        assert app.connected is False
        assert app.shop_id is None
        assert app.shop_name.get() == ""
        assert app.needs_shop_selection is True
        assert app._current_view == "shop_selection"
        assert "shop_id" not in connector_app.load_config_file(cfg_path)
        assert [s["id"] for s in app.accessible_shops] == [4]
        assert any("Acesso negado" in line for line in app.activity)

        # Logout wipes email & shop from config
        app.logout()
        assert app.logged_in is False
        assert app._current_view == "login"
        assert "shop_id" not in connector_app.load_config_file(cfg_path)
    finally:
        app.quit()


def test_app_single_shop_auto_selects_without_extra_friction(tmp_path, monkeypatch):
    cfg_path = tmp_path / "config.json"
    monkeypatch.setattr(connector_app, "CONFIG_FILE", cfg_path)
    monkeypatch.setattr(connector_app, "list_printers", lambda: ["EPSON-TM-T20"])
    monkeypatch.setattr(connector_app, "pystray", _FakePystray)
    monkeypatch.setattr(connector_app.App, "check_for_updates", lambda self, silent=False: None)
    monkeypatch.setattr(connector_app.App, "scheduled_update_check", lambda self: None)
    monkeypatch.setattr(connector_app.Connector, "_sync_worker", lambda self, restart=False: None)

    app = connector_app.App(start_in_background=False)
    try:
        app.root.withdraw()
        app.tray_icon = _FakeTrayIcon("VersaPrintConnector", None, "VersaDelivery · Impressão", app.build_tray_menu())

        session = connector_app.extract_login_shops(_login_payload_single_shop())
        resolution = connector_app.resolve_shop_selection(session["shops"])
        app.connector.token = "jwt-single"
        app.connector.accessible_shops = list(session["shops"])
        app.printer.set("EPSON-TM-T20")
        app.connector.printer = "EPSON-TM-T20"

        app.events.put(("login_success", {"automatic": False, "session": session, "resolution": resolution}))
        app.process_events()

        assert app.logged_in is True
        assert app.needs_shop_selection is False
        assert app._current_view == "dashboard"
        assert app.shop_id == 9
        assert app.shop_name.get() == "Unidade Centro"
        assert app.dashboard_status.cget("text") == "Conectado — Unidade Centro"
        assert app.tray_icon.title == "VersaDelivery · Conectado — Unidade Centro"
        # Tray menu should NOT show "Trocar loja" for single-shop accounts
        assert not any(isinstance(item, _FakeMenuItem) and item.text == "Trocar loja" for item in app.tray_icon.menu.items)

        # Settings screen should NOT show multishop card for single-shop accounts
        app.show_settings()
        assert app.settings_shop_selector is None
    finally:
        app.quit()


def test_relogin_after_401_preserves_x_shop_id_and_accessible_shops(monkeypatch):
    events = queue.Queue()
    connector = connector_app.Connector(events, version="1.2.0", api_url="https://api.example.test")
    connector.credentials = {"email": "joao@loja.com", "password": "secret"}
    connector.token = "expired-tok"
    connector.shop_id = 7
    connector.shop_name = "Aldeota"
    connector.accessible_shops = connector_app.extract_login_shops(_login_payload_multishop())["shops"]

    seen = []

    def fake_http(method, url, token=None, body=None, timeout=30, extra_headers=None, return_headers=False):
        seen.append((method, url, token, dict(extra_headers or {})))
        if url.endswith("/login"):
            return 200, _login_payload_multishop()
        if token == "expired-tok":
            raise connector_app.ApiError("Seu acesso venceu.", 401)
        return (200, {"status": "printed"}, {}) if return_headers else (200, {"status": "printed"})

    monkeypatch.setattr(connector_app, "http", fake_http)
    status, body = connector.request("PATCH", "/print_jobs/99/complete")
    assert status == 200
    assert body == {"status": "printed"}
    assert connector.token == "jwt-master-token"
    assert [s["id"] for s in connector.accessible_shops] == [4, 7]
    # First attempt and post-relogin retry both sent X-Shop-Id: 7
    assert seen[0][3]["X-Shop-Id"] == "7"
    assert seen[1][1].endswith("/login")
    assert seen[2][2] == "jwt-master-token"
    assert seen[2][3]["X-Shop-Id"] == "7"


def test_unconfirmed_print_retry_preserves_x_shop_id_and_skips_reprint_and_fail(tmp_path, monkeypatch):
    monkeypatch.setattr(connector_app, "CONFIG_FILE", tmp_path / "config.json")
    events = queue.Queue()
    connector = connector_app.Connector(events, version="1.2.0", api_url="https://api.example.test")
    connector.token = "tok-123"
    connector.printer = "EPSON-TM"
    connector.shop_id = 4
    connector.shop_name = "Granja Lisboa"

    calls = []
    complete_attempts = 0

    def fake_http(method, url, token=None, body=None, timeout=30, extra_headers=None, return_headers=False):
        nonlocal complete_attempts
        calls.append((method, url, dict(extra_headers or {})))
        if method == "GET":
            return 200, _sample_job(808), {}
        if url.endswith("/complete"):
            complete_attempts += 1
            if complete_attempts == 1:
                raise connector_app.ApiError("Sem internet ou servidor fora do ar.")
            return 200, {"status": "printed"}
        raise AssertionError(f"Unexpected call (must not /fail after paper printed): {method} {url}")

    paper = mock.Mock()
    monkeypatch.setattr(connector_app, "http", fake_http)
    monkeypatch.setattr(connector_app, "print_raw", paper)

    state = {"offline": False}
    assert connector.poll_once(state=state) == "error"
    assert state["offline"] is True
    assert paper.call_count == 1
    assert connector_app.load_printed_ids() == {808}
    assert not any(url.endswith("/fail") for _, url, _ in calls)

    # Next poll recovers online, skips re-printing, and confirms with X-Shop-Id: 4
    assert connector.poll_once(state=state) == "printed"
    assert state["offline"] is False
    assert paper.call_count == 1
    assert connector_app.load_printed_ids() == set()
    complete_headers = [hdrs for _, url, hdrs in calls if url.endswith("/complete")]
    assert len(complete_headers) == 2
    assert all(hdrs["X-Shop-Id"] == "4" for hdrs in complete_headers)


def test_offline_status_updates_tray_and_dashboard_and_recovers_with_shop_name(tmp_path, monkeypatch):
    cfg_path = tmp_path / "config.json"
    monkeypatch.setattr(connector_app, "CONFIG_FILE", cfg_path)
    monkeypatch.setattr(connector_app, "list_printers", lambda: ["EPSON-TM-T20"])
    monkeypatch.setattr(connector_app, "pystray", _FakePystray)
    monkeypatch.setattr(connector_app.App, "check_for_updates", lambda self, silent=False: None)
    monkeypatch.setattr(connector_app.App, "scheduled_update_check", lambda self: None)
    monkeypatch.setattr(connector_app.Connector, "_sync_worker", lambda self, restart=False: None)

    app = connector_app.App(start_in_background=False)
    try:
        app.root.withdraw()
        app.tray_icon = _FakeTrayIcon("VersaPrintConnector", None, "VersaDelivery · Impressão", app.build_tray_menu())
        session = connector_app.extract_login_shops(_login_payload_single_shop())
        resolution = connector_app.resolve_shop_selection(session["shops"])
        app.printer.set("EPSON-TM-T20")
        app.connector.printer = "EPSON-TM-T20"

        app.events.put(("login_success", {"automatic": False, "session": session, "resolution": resolution}))
        app.process_events()
        assert app.tray_icon.title == "VersaDelivery · Conectado — Unidade Centro"

        # Goes offline
        app.events.put(("status", {"text": connector_app.OFFLINE_STATUS, "offline": True, "shop_id": 9, "shop_name": "Unidade Centro"}))
        app.process_events()
        assert app.offline is True
        assert app.dashboard_status.cget("text") == connector_app.OFFLINE_STATUS
        assert app.dashboard_dot.cget("text") == "○"
        assert app.tray_icon.title == "VersaDelivery · Sem conexão — Unidade Centro"

        # Recovers online
        app.events.put(("status", {"text": "Conectado — Unidade Centro", "offline": False, "shop_id": 9, "shop_name": "Unidade Centro"}))
        app.process_events()
        assert app.offline is False
        assert app.dashboard_status.cget("text") == "Conectado — Unidade Centro"
        assert app.dashboard_dot.cget("text") == "●"
        assert app.tray_icon.title == "VersaDelivery · Conectado — Unidade Centro"
    finally:
        app.quit()


