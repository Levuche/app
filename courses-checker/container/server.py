"""
The web server of the course file checker, in the Cloudflare Container.

POST /check with a file's bytes (their number in X-File-Bytes) answers 200
with {"verdict": "clean" | "harmful" | "unsure", "sha256", "listsDays"}, and
503 when ClamAV didn't say: the Worker then tries again. GET /health answers
200 once ClamAV has read its lists. Only the checker Worker can reach it.
"""

from __future__ import annotations

import hashlib
import json
import os
import socket
import subprocess
import sys
import tempfile
import threading
import time
from datetime import datetime, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

WORK = os.environ.get("CHECK_WORK", "/work")
SOCKET = os.path.join(WORK, "clamd.sock")
MAX_BYTES = 2_000_000_000
PIECE = 1024 * 1024
SCAN_SECONDS = 660

# ClamAV says these of a file it couldn't look through, not of a harmful one.
UNSURE = ("Heuristics.Limits.Exceeded", "Heuristics.Encrypted")


class Broken(Exception):
    """The file didn't come whole."""


def ask_clamd(command: str, timeout: float = 10) -> str:
    """One question to ClamAV, and its answer."""
    with socket.socket(socket.AF_UNIX, socket.SOCK_STREAM) as clamd:
        clamd.settimeout(timeout)
        clamd.connect(SOCKET)
        clamd.sendall(f"z{command}\0".encode())
        said = b""
        while not said.endswith(b"\0"):
            piece = clamd.recv(4096)
            if not piece:
                break
            said += piece
    return said.rstrip(b"\0").decode("utf-8", "replace").strip()


def verdict_of(said: str) -> str | None:
    """What ClamAV's answer comes to; None when it is no answer."""
    if said.endswith(" FOUND"):
        name = said[: -len(" FOUND")].rsplit(": ", 1)[-1]
        return "unsure" if name.startswith(UNSURE) else "harmful"
    return "clean" if said.endswith(": OK") else None


def lists_days(version: str, now: datetime | None = None) -> float | None:
    """How old the lists are: "ClamAV 1.4.3/27800/Thu Jan  1 09:00:00 2027"."""
    parts = version.split("/")
    if len(parts) != 3:
        return None
    try:
        made = datetime.strptime(" ".join(parts[2].split()), "%a %b %d %H:%M:%S %Y")
    except ValueError:
        return None
    age = (now or datetime.now(timezone.utc)) - made.replace(tzinfo=timezone.utc)
    return round(age.total_seconds() / 86400, 1)


def pieces(stream, length: int | None):
    """The body, whether its length was said before or with each piece."""
    if length is not None:
        left = length
        while left > 0:
            piece = stream.read(min(PIECE, left))
            if not piece:
                raise Broken
            left -= len(piece)
            yield piece
        return
    while True:
        line = stream.readline(100)
        try:
            size = int(line.split(b";")[0].strip(), 16)
        except ValueError as error:
            raise Broken from error
        if size == 0:
            while stream.readline(1000).strip():
                pass
            return
        yield from pieces(stream, size)
        stream.readline(10)


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def _send(self, status: int, body: object) -> None:
        said = json.dumps(body).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(said)))
        # Part of a body may be left unread: never read it as a next request.
        self.send_header("Connection", "close")
        self.end_headers()
        self.wfile.write(said)
        self.close_connection = True

    def do_GET(self) -> None:  # noqa: N802 (the standard library's name)
        if self.path != "/health":
            self._send(404, {})
            return
        try:
            up = ask_clamd("PING") == "PONG"
        except OSError:
            up = False
        self._send(200 if up else 503, {"up": up})

    def do_POST(self) -> None:  # noqa: N802
        if self.path != "/check":
            self._send(404, {})
            return
        path = None
        try:
            expected = int(self.headers.get("X-File-Bytes") or -1)
            if not 0 < expected <= MAX_BYTES:
                self._send(400, {"error": "size"})
                return
            chunked = "chunked" in (self.headers.get("Transfer-Encoding") or "")
            length = None if chunked else int(self.headers.get("Content-Length") or 0)
            digest = hashlib.sha256()
            size = 0
            with tempfile.NamedTemporaryFile(dir=WORK, delete=False) as kept:
                path = kept.name
                for piece in pieces(self.rfile, length):
                    size += len(piece)
                    if size > expected:
                        raise Broken
                    digest.update(piece)
                    kept.write(piece)
            if size != expected:
                raise Broken
            verdict = verdict_of(ask_clamd(f"SCAN {path}", SCAN_SECONDS))
            if verdict is None:
                self._send(503, {"error": "no-answer"})
                return
            self._send(
                200,
                {
                    "verdict": verdict,
                    "sha256": digest.hexdigest(),
                    "listsDays": lists_days(ask_clamd("VERSION")),
                },
            )
        except (Broken, ValueError):
            self._send(400, {"error": "broken"})
        except OSError:
            self._send(503, {"error": "no-answer"})
        finally:
            if path and os.path.exists(path):
                os.unlink(path)

    def log_message(self, *_args) -> None:
        # What creators upload stays out of the logs.
        return


def keep_clamd() -> None:
    """Runs ClamAV. Without it nothing can be checked, so the container ends
    with it, and the next file starts a new one."""
    done = subprocess.run(
        ["clamd", "--config-file", os.path.join(os.path.dirname(__file__), "clamd.conf")],
        check=False,
    )
    print(f"clamd ended with {done.returncode}", file=sys.stderr, flush=True)
    time.sleep(1)
    os._exit(1)


if __name__ == "__main__":
    threading.Thread(target=keep_clamd, daemon=True).start()
    ThreadingHTTPServer(("0.0.0.0", 8080), Handler).serve_forever()
