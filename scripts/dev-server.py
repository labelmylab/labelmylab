#!/usr/bin/env python3
"""Static file server for local development: like `python3 -m http.server`, but never cached, so edits to the
ES modules show up on the next reload. Usage: python3 scripts/dev-server.py [port]   (default 8123)"""
import sys
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer


class NoCache(SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()


if __name__ == "__main__":
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8123
    ThreadingHTTPServer(("", port), NoCache).serve_forever()
