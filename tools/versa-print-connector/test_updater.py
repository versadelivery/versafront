import io
import json
import os
import queue
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory

import app as connector_app


class FakeResponse:
    def __init__(self, body, status=200):
        self._body = body.encode("utf-8") if isinstance(body, str) else body
        self.status = status

    def read(self):
        return self._body

    def __enter__(self):
        return self

    def __exit__(self, exc_type, exc, tb):
        return False


class SilentUpdaterTests(unittest.TestCase):
    def test_version_parsing_and_comparison(self):
        self.assertEqual(connector_app.parse_version_tuple("1.1.55"), (1, 1, 55))
        self.assertEqual(connector_app.parse_version_tuple("v1.2.0"), (1, 2, 0))
        self.assertIsNone(connector_app.parse_version_tuple("<html>502</html>"))
        self.assertIsNone(connector_app.parse_version_tuple(""))

        self.assertTrue(connector_app.is_newer_version("1.1.56", "1.1.55"))
        self.assertTrue(connector_app.is_newer_version("1.2", "1.1.99"))
        self.assertFalse(connector_app.is_newer_version("1.1.55", "1.1.55"))
        self.assertFalse(connector_app.is_newer_version("1.1.54", "1.1.55"))
        self.assertFalse(connector_app.is_newer_version("invalid", "1.1.55"))

    def test_auto_update_cooldown_and_max_attempts(self):
        with TemporaryDirectory() as tmp:
            cfg_file = Path(tmp) / "config.json"

            self.assertTrue(connector_app.should_auto_update("1.1.56", {}, now=1000))

            connector_app.record_auto_update_attempt(cfg_file, "1.1.56", now=1000)
            cfg = json.loads(cfg_file.read_text())
            self.assertFalse(connector_app.should_auto_update("1.1.56", cfg, now=1000 + 60))
            self.assertTrue(
                connector_app.should_auto_update(
                    "1.1.56", cfg, now=1000 + connector_app.AUTO_UPDATE_RETRY_COOLDOWN_SECONDS
                )
            )
            self.assertTrue(connector_app.should_auto_update("1.1.57", cfg, now=1000 + 10))

            connector_app.record_auto_update_attempt(cfg_file, "1.1.56", now=2000)
            connector_app.record_auto_update_attempt(cfg_file, "1.1.56", now=3000)
            cfg = json.loads(cfg_file.read_text())
            self.assertEqual(cfg["auto_update_attempt"]["attempts"], 3)
            self.assertFalse(connector_app.should_auto_update("1.1.56", cfg, now=999999))

            # Keeping attempt when still on older version, clearing once upgraded
            connector_app.clear_auto_update_attempt(cfg_file, installed_version="1.1.55")
            self.assertIn("auto_update_attempt", json.loads(cfg_file.read_text()))

            connector_app.clear_auto_update_attempt(cfg_file, installed_version="1.1.56")
            self.assertNotIn("auto_update_attempt", json.loads(cfg_file.read_text()))

    def test_validate_windows_installer(self):
        with self.assertRaises(RuntimeError):
            connector_app.validate_windows_installer(b"<html>error</html>")
        with self.assertRaises(RuntimeError):
            connector_app.validate_windows_installer(b"MZ" + b"\x00" * 100)
        valid = b"MZ" + b"\x00" * connector_app.MIN_WINDOWS_INSTALLER_BYTES
        connector_app.validate_windows_installer(valid)

    def test_fetch_latest_release_uses_direct_url_first(self):
        called_urls = []

        def fake_opener(request, timeout=12):
            called_urls.append(request.full_url)
            if request.full_url == connector_app.LATEST_VERSION_URL:
                return FakeResponse("1.1.58\n")
            raise AssertionError(f"Unexpected URL: {request.full_url}")

        win = connector_app.fetch_latest_release(platform_name="nt", opener=fake_opener)
        self.assertEqual(win["version"], "1.1.58")
        self.assertEqual(win["url"], connector_app.LATEST_WINDOWS_URL)
        self.assertEqual(called_urls, [connector_app.LATEST_VERSION_URL])

        linux = connector_app.fetch_latest_release(platform_name="posix", opener=fake_opener)
        self.assertEqual(linux["version"], "1.1.58")
        self.assertEqual(linux["url"], connector_app.LATEST_LINUX_URL)

    def test_fetch_latest_release_falls_back_to_github_api(self):
        api_payload = json.dumps([
            {
                "tag_name": "versa-print-connector-59-1",
                "name": "Conector VersaDelivery (build 59)",
                "html_url": "https://github.com/versadelivery/versafront/releases/tag/versa-print-connector-59-1",
                "assets": [
                    {"name": "versa-print-connector-version.txt", "browser_download_url": "https://example.test/ver.txt"},
                    {"name": "VersaPrintConnectorSetup.exe", "browser_download_url": "https://example.test/setup.exe"},
                ],
            }
        ])

        def fake_opener(request, timeout=12):
            if request.full_url == connector_app.LATEST_VERSION_URL:
                raise RuntimeError("CDN temporarily unavailable")
            if request.full_url == connector_app.GITHUB_RELEASES_URL:
                return FakeResponse(api_payload)
            if request.full_url == "https://example.test/ver.txt":
                return FakeResponse("1.1.59")
            raise AssertionError(f"Unexpected URL: {request.full_url}")

        release = connector_app.fetch_latest_release(platform_name="nt", opener=fake_opener)
        self.assertEqual(release["version"], "1.1.59")
        self.assertEqual(release["url"], "https://example.test/setup.exe")

    def test_write_windows_silent_updater_script(self):
        with TemporaryDirectory() as tmp:
            installer = Path(tmp) / "João" / "VersaPrintConnectorSetup-1.1.58.exe"
            log_file = Path(tmp) / "update.log"
            script_path = connector_app.write_windows_silent_updater_script(
                installer, script_dir=tmp, log_path=log_file
            )
            content = script_path.read_text(encoding="utf-8")
            self.assertIn("chcp 65001 >nul", content)
            self.assertIn("ping -n 3 127.0.0.1 >nul", content)
            self.assertIn("/VERYSILENT /SUPPRESSMSGBOXES /NORESTART /CLOSEAPPLICATIONS", content)
            self.assertNotIn("/RESTARTAPPLICATIONS", content)
            self.assertIn(f'"{installer}"', content)
            self.assertIn(f'/LOG="{log_file}"', content)
            self.assertIn('del /f /q "%~f0"', content)

    def test_connector_server_update_hint_header_and_cooldown(self):
        events = queue.Queue()
        connector = connector_app.Connector(events, version="1.1.55")

        connector._handle_server_headers({"X-Min-Connector-Version": "1.1.55"})
        self.assertTrue(events.empty())

        connector._handle_server_headers({"x-min-connector-version": "1.1.56"})
        self.assertEqual(events.get_nowait(), ("server_update_hint", "1.1.56"))

        # Same version inside cooldown is ignored
        connector._handle_server_headers({"X-Min-Connector-Version": "1.1.56"})
        self.assertTrue(events.empty())

        # Newer version immediately emits again
        connector._handle_server_headers({"X-Min-Connector-Version": "1.1.57"})
        self.assertEqual(events.get_nowait(), ("server_update_hint", "1.1.57"))

    @unittest.skipUnless(os.name == "nt", "Windows mutex test")
    def test_windows_single_instance_mutex(self):
        name = f"Local\\VersaPrintConnectorTestMutex_{os.getpid()}"
        handle1 = connector_app.acquire_single_instance_mutex(mutex_name=name, wait_seconds=0)
        self.assertIsNotNone(handle1)
        try:
            handle2 = connector_app.acquire_single_instance_mutex(mutex_name=name, wait_seconds=0)
            self.assertIsNone(handle2)
        finally:
            connector_app.release_single_instance_mutex(handle1)

        handle3 = connector_app.acquire_single_instance_mutex(mutex_name=name, wait_seconds=0)
        self.assertIsNotNone(handle3)
        connector_app.release_single_instance_mutex(handle3)


if __name__ == "__main__":
    unittest.main()
