"""The checker's web server, with a made-up ClamAV on its socket. Run with
`python3 -m unittest discover courses-checker/container`."""

import hashlib
import http.client
import json
import os
import socket
import sys
import tempfile
import threading
import unittest
from datetime import datetime, timezone
from http.server import ThreadingHTTPServer

work = tempfile.mkdtemp()
os.environ["CHECK_WORK"] = work
sys.path.insert(0, os.path.dirname(__file__))
import server  # noqa: E402

FOUND = {b"harmful": "Eicar-Test-Signature", b"locked": "Heuristics.Encrypted.Zip"}


class MadeUpClamd(threading.Thread):
    """Answers as clamd does; `silent` says nothing at all."""

    def __init__(self) -> None:
        super().__init__(daemon=True)
        self.silent = False
        self.socket = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
        self.socket.bind(server.SOCKET)
        self.socket.listen()

    def run(self) -> None:
        while True:
            client, _ = self.socket.accept()
            with client:
                asked = b""
                while not asked.endswith(b"\0"):
                    asked += client.recv(4096)
                command = asked[1:-1].decode()
                if self.silent:
                    continue
                client.sendall(self.answer(command).encode() + b"\0")

    @staticmethod
    def answer(command: str) -> str:
        if command == "PING":
            return "PONG"
        if command == "VERSION":
            return "ClamAV 1.4.3/27800/Fri Jan  1 09:00:00 2027"
        path = command.removeprefix("SCAN ")
        with open(path, "rb") as kept:
            name = FOUND.get(kept.read())
        return f"{path}: {name} FOUND" if name else f"{path}: OK"


class ServerTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.clamd = MadeUpClamd()
        cls.clamd.start()
        cls.web = ThreadingHTTPServer(("127.0.0.1", 0), server.Handler)
        threading.Thread(target=cls.web.serve_forever, daemon=True).start()

    @classmethod
    def tearDownClass(cls) -> None:
        cls.web.shutdown()

    def setUp(self) -> None:
        self.clamd.silent = False

    def ask(self, method, path, body=None, headers=None, chunked=False):
        client = http.client.HTTPConnection("127.0.0.1", self.web.server_port, timeout=5)
        client.request(method, path, body, headers or {}, encode_chunked=chunked)
        answer = client.getresponse()
        said = json.loads(answer.read())
        client.close()
        self.assertEqual([n for n in os.listdir(work) if n != "clamd.sock"], [])
        return answer.status, said

    def check(self, body: bytes, size=None):
        return self.ask(
            "POST", "/check", body, {"X-File-Bytes": str(size or len(body))}
        )

    def test_says_what_clamav_found(self) -> None:
        for body, verdict in (
            (b"fine", "clean"),
            (b"harmful", "harmful"),
            (b"locked", "unsure"),
        ):
            status, said = self.check(body)
            self.assertEqual((status, said["verdict"]), (200, verdict))
            self.assertEqual(said["sha256"], hashlib.sha256(body).hexdigest())
            self.assertIsInstance(said["listsDays"], float)

    def test_takes_a_body_in_pieces(self) -> None:
        body = os.urandom(3_000_000)
        status, said = self.ask(
            "POST",
            "/check",
            iter([body[:10], body[10:]]),
            {"X-File-Bytes": str(len(body)), "Transfer-Encoding": "chunked"},
            chunked=True,
        )
        self.assertEqual(status, 200)
        self.assertEqual(said["sha256"], hashlib.sha256(body).hexdigest())

    def test_never_says_clean_when_it_does_not_know(self) -> None:
        self.assertEqual(self.check(b"fine", size=3)[0], 400)
        self.assertEqual(self.ask("POST", "/check", b"fine")[0], 400)
        self.assertEqual(self.check(b"fine", size=server.MAX_BYTES + 1)[0], 400)
        self.clamd.silent = True
        self.assertEqual(self.check(b"fine")[0], 503)
        self.assertEqual(self.ask("GET", "/health")[0], 503)
        self.assertIsNone(server.verdict_of("/work/x: Can't open file ERROR"))
        self.assertIsNone(server.verdict_of(""))

    def test_health_and_other_paths(self) -> None:
        self.assertEqual(self.ask("GET", "/health"), (200, {"up": True}))
        self.assertEqual(self.ask("GET", "/")[0], 404)
        self.assertEqual(self.ask("POST", "/")[0], 404)

    def test_how_old_the_lists_are(self) -> None:
        now = datetime(2027, 1, 11, 9, tzinfo=timezone.utc)
        said = "ClamAV 1.4.3/27800/Fri Jan  1 09:00:00 2027"
        self.assertEqual(server.lists_days(said, now), 10)
        self.assertIsNone(server.lists_days("ClamAV 1.4.3"))


if __name__ == "__main__":
    unittest.main()
