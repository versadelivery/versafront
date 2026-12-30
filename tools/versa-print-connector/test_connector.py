import io
import queue
import subprocess
import tempfile
import unittest
import urllib.error
from pathlib import Path
from unittest import mock

import app


class FakeClock:
    def __init__(self):
        self.seconds = 0.0

    def now(self):
        return self.seconds

    def sleep(self, seconds):
        self.seconds += seconds


def wait(states, cancel_result=True):
    """Roda wait_printed com um spooler falso; o último estado se repete."""
    clock, cancels = FakeClock(), []

    def read_state(_printer, _job):
        return states(clock.seconds) if callable(states) else states

    def cancel(_printer, job):
        cancels.append(job)
        return cancel_result

    app.wait_printed("POS80", 7, read_state, cancel, sleep=clock.sleep, now=clock.now)
    return clock.seconds, cancels


class WaitPrintedTests(unittest.TestCase):
    def test_unplugged_printer_fails_and_cancels(self):
        for state in ("waiting", "error"):
            clock, cancels = FakeClock(), []
            with self.assertRaisesRegex(RuntimeError, "A impressora não respondeu"):
                app.wait_printed("POS80", 7, lambda *_: state, lambda *_: cancels.append(1) or True,
                                 sleep=clock.sleep, now=clock.now)
            self.assertEqual(cancels, [1])
            self.assertLess(clock.seconds, 17)

    def test_slow_printer_is_not_cancelled(self):
        _, cancels = wait(lambda s: "printing" if s < 60 else "gone")
        self.assertEqual(cancels, [])

    def test_printing_has_a_limit(self):
        with self.assertRaises(RuntimeError):
            wait("printing")

    def test_kept_document_counts_as_printed(self):
        self.assertEqual(app.windows_job_state(0x80), "printed")
        self.assertEqual(app.windows_job_state(0x80 | 0x10), "printed")
        self.assertEqual(app.windows_job_state(0x1000), "printed")
        self.assertEqual(app.windows_job_state(0), "waiting")
        self.assertEqual(app.windows_job_state(0x10), "printing")
        self.assertEqual(app.windows_job_state(0x10 | 0x40), "error")
        self.assertEqual(wait("printed"), (0, []))

    def test_job_gone_while_cancelling_counts_as_printed(self):
        _, cancels = wait("waiting", cancel_result=False)
        self.assertEqual(cancels, [7])


class LinuxPrintTests(unittest.TestCase):
    def run_print(self, queued_lines, cancel_code=0):
        calls, clock = [], FakeClock()

        def fake_run(command, **_kwargs):
            calls.append(command)
            if command[0] == "lp":
                return subprocess.CompletedProcess(command, 0, b"request id is POS-12 (1 file(s))\n", b"")
            if command[0] == "cancel":
                return subprocess.CompletedProcess(command, cancel_code, b"", b"")
            stdout = queued_lines if command[1] == "-o" else "printer POS is idle."
            return subprocess.CompletedProcess(command, 0, stdout, "")

        original = app.wait_printed
        with mock.patch.object(app.os, "name", "posix"), mock.patch.object(app.subprocess, "run", fake_run), \
                mock.patch.object(app, "wait_printed", lambda *a: original(*a, sleep=clock.sleep, now=clock.now)):
            app.print_raw("POS", b"x")
        return calls

    def test_accepted_but_stuck_job_is_cancelled_and_fails(self):
        with self.assertRaisesRegex(RuntimeError, "A impressora não respondeu"):
            self.run_print("POS-12  loja  1024  data\n")

    def test_job_that_left_the_queue_is_success(self):
        calls = self.run_print("POS-123  loja  1024  data\n")
        self.assertNotIn(["cancel", "POS-12"], calls)

    def test_refused_by_lp_shows_portuguese_and_keeps_detail_for_the_log(self):
        refused = subprocess.CompletedProcess([], 1, b"", b"lp: The printer or class does not exist.\n")
        with mock.patch.object(app.os, "name", "posix"), mock.patch.object(app.subprocess, "run", return_value=refused):
            with self.assertRaisesRegex(app.PrintError, "O computador não aceitou a impressão") as caught:
                app.print_raw("POS", b"x")
        self.assertIn("does not exist", caught.exception.detail)


class LostConfirmationTests(unittest.TestCase):
    def test_paper_that_came_out_is_not_printed_again(self):
        job = {"id": 7, "receipt_mode": "complete", "order": {"id": 99}}
        completes = []

        def fake_http(method, url, **_kwargs):
            if method == "GET":
                return 200, job, {}
            completes.append(url.rsplit("/", 1)[-1])
            if len(completes) == 1:  # o papel saiu e a internet caiu antes de avisar
                raise app.ApiError("Sem internet ou servidor fora do ar.")
            return 200, {}

        def run(connector, polls):
            connector.stop_event = mock.Mock(wait=mock.Mock(side_effect=polls))
            connector.loop()

        with tempfile.TemporaryDirectory() as folder, \
                mock.patch.object(app, "CONFIG_FILE", Path(folder) / "config.json"), \
                mock.patch.object(app, "http", fake_http), mock.patch.object(app, "build_receipt"), \
                mock.patch.object(app, "escpos", return_value=b"x"), mock.patch.object(app, "print_raw") as paper:
            run(app.Connector(queue.Queue()), [False, False, True])  # poll, pausa do erro, sai
            restarted = app.Connector(queue.Queue())  # conector reiniciado: a fila devolve o mesmo pedido
            run(restarted, [False, True])
            self.assertEqual(app.load_printed_ids(), set())

        self.assertEqual(paper.call_count, 1)
        self.assertEqual(completes, ["complete", "complete"])


def http_error(status, body):
    return urllib.error.HTTPError("http://x", status, "x", {}, io.BytesIO(body.encode()))


class ApiErrorTests(unittest.TestCase):
    def message(self, side_effect):
        with mock.patch.object(app.urllib.request, "urlopen", side_effect=side_effect):
            with self.assertRaises(app.ApiError) as caught:
                app.http("GET", "http://x")
        return str(caught.exception), caught.exception.status

    def test_messages_are_plain_portuguese(self):
        self.assertEqual(self.message(http_error(401, '{"error":"Não autorizado"}')), ("Seu acesso venceu.", 401))
        self.assertEqual(self.message(http_error(422, '{"error":"E-mail ou senha inválidos"}')),
                         ("E-mail ou senha inválidos", 422))
        self.assertEqual(self.message(http_error(500, '{"error":"Internal Server Error"}'))[0],
                         "O servidor não respondeu agora. Tentando de novo.")
        for offline in (urllib.error.URLError("x"), TimeoutError()):
            self.assertEqual(self.message(offline), ("Sem internet ou servidor fora do ar.", None))


class ReloginTests(unittest.TestCase):
    def connector(self):
        connector = app.Connector(queue.Queue())
        connector.credentials, connector.token = {"email": "a@b.c", "password": "x"}, "velho"
        return connector

    def test_expired_token_logs_in_again(self):
        connector = self.connector()

        def fake_http(method, url, token=None, **_kwargs):
            if url.endswith("/login"):
                return 200, {"token": "novo"}
            if token == "velho":
                raise app.ApiError("Seu acesso venceu.", 401)
            return 200, {"ok": token}

        with mock.patch.object(app, "http", fake_http):
            self.assertEqual(connector.request("PATCH", "/print_jobs/1/complete"), (200, {"ok": "novo"}))

    def test_refused_password_reaches_the_screen(self):
        connector = self.connector()
        connector.stop_event = mock.Mock(wait=mock.Mock(return_value=False))

        def fake_http(method, url, **_kwargs):
            if url.endswith("/login"):
                raise app.ApiError("E-mail ou senha inválidos", 422)
            raise app.ApiError("Seu acesso venceu.", 401)

        with mock.patch.object(app, "http", fake_http):
            connector.loop()
        events = [connector.events.get_nowait() for _ in range(connector.events.qsize())]
        self.assertIn(("login_error", ("E-mail ou senha inválidos", True)), events)


class StartupWithoutInternetTests(unittest.TestCase):
    def login_event(self, error):
        fake = mock.Mock(login_retry=None, events=queue.Queue())
        fake.email.get.return_value = "a@b.c"
        fake.password.get.return_value = "x"
        fake.connector.login.side_effect = error
        now = mock.Mock(side_effect=lambda target, daemon: mock.Mock(start=target))
        with mock.patch.object(app.threading, "Thread", now):
            app.App.login(fake, automatic=True)
        return fake.events.get_nowait()[0]

    def test_retries_offline_and_only_asks_password_when_refused(self):
        self.assertEqual(self.login_event(app.ApiError("Sem internet ou servidor fora do ar.")), "login_retry")
        self.assertEqual(self.login_event(app.ApiError("fora", 503)), "login_retry")
        self.assertEqual(self.login_event(app.ApiError("E-mail ou senha inválidos", 422)), "login_error")


class SavedPrinterTests(unittest.TestCase):
    def refresh(self, saved, selected, names):
        fake = mock.Mock(spec=["load_config", "printer", "printers", "add_activity", "printer_warning"])
        fake.printers, fake.printer_warning = {}, ""
        fake.load_config.return_value = {"printer": saved} if saved else {}
        fake.printer.get.return_value = selected
        with mock.patch.object(app, "list_printers", return_value=names):
            app.App.refresh_printer_names(fake)
        return fake

    def test_missing_saved_printer_is_not_replaced(self):
        fake = self.refresh("POS80", "POS80", ["PDF"])
        fake.printer.set.assert_not_called()
        self.assertIn("A impressora POS80 não foi encontrada", fake.printer_warning)

    def test_suggests_first_printer_when_none_saved(self):
        self.refresh(None, "", ["PDF"]).printer.set.assert_called_once_with("PDF")


if __name__ == "__main__":
    unittest.main()
