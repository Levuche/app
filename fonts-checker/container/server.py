"""
The fonts checker's web server (app#1145), in the Cloudflare Container.

POST /check with a font's bytes answers 200 with the font as WOFF2, or 422
with {"reason": ...} when it can't be kept (check_font.py). GET /health
answers 200 once it's ready. Only the checker Worker can reach it.
"""

from __future__ import annotations

import json
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

from check_font import MAX_SENT_BYTES, Refused, prepare_font


class Handler(BaseHTTPRequestHandler):
    def _send(self, status: int, body: bytes, kind: str) -> None:
        self.send_response(status)
        self.send_header("Content-Type", kind)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _refuse(self, reason: str) -> None:
        self._send(422, json.dumps({"reason": reason}).encode(), "application/json")

    def do_GET(self) -> None:  # noqa: N802 (the standard library's name)
        if self.path == "/health":
            self._send(200, b"ok", "text/plain")
        else:
            self._send(404, b"", "text/plain")

    def do_POST(self) -> None:  # noqa: N802
        if self.path != "/check":
            self._send(404, b"", "text/plain")
            return
        length = int(self.headers.get("Content-Length") or 0)
        if length <= 0 or length > MAX_SENT_BYTES:
            self._refuse("too-big")
            return
        sent = self.rfile.read(length)
        try:
            prepared = prepare_font(sent)
        except Refused as refused:
            self._refuse(refused.reason)
            return
        self._send(200, prepared, "font/woff2")

    def log_message(self, *_args) -> None:
        # Font bytes and creators' names stay out of the logs.
        return


if __name__ == "__main__":
    ThreadingHTTPServer(("0.0.0.0", 8080), Handler).serve_forever()
