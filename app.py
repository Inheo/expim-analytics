"""Локальное демо: python3 app.py [--port 8080] [--db expim.sqlite3]."""
import argparse
from contextlib import closing
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
import sqlite3
from urllib.parse import parse_qs, urlsplit

import ledger

ROOT = Path(__file__).resolve().parent
ASSETS = {"/": ("index.html", "text/html"), "/ui.css": ("ui.css", "text/css"),
          "/ui.js": ("ui.js", "text/javascript")}


class Handler(BaseHTTPRequestHandler):
    def send(self, status, content, mime="application/json"):
        if mime == "application/json":
            content = json.dumps(content, ensure_ascii=False).encode()
        self.send_response(status)
        self.send_header("Content-Type", mime + "; charset=utf-8")
        self.send_header("Content-Length", str(len(content)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Content-Security-Policy", "default-src 'self'; style-src 'self' 'unsafe-inline'; "
                         "frame-ancestors 'none'; form-action 'self'; base-uri 'none'")
        self.end_headers()
        self.wfile.write(content)

    def serve(self):
        path = urlsplit(self.path)
        hosts = {f"{host}:{self.server.server_port}" for host in ("127.0.0.1", "localhost")}
        host = self.headers.get("Host", "")
        if host not in hosts:
            return self.send(403, {"error": "Используйте локальный адрес."})
        if self.command == "GET" and path.path in ASSETS:
            name, mime = ASSETS[path.path]
            return self.send(200, (ROOT / "static" / name).read_bytes(), mime)

        with closing(ledger.connect(self.server.db_path)) as db:
            if self.command == "GET" and path.path == "/api/report":
                query = parse_qs(path.query)
                return self.send(200, ledger.report(db, query.get("start", [None])[0], query.get("end", [None])[0]))
            if self.command == "POST" and path.path in ("/api/operations", "/api/reset"):
                origin = self.headers.get("Origin")
                if origin and origin != "http://" + host:
                    return self.send(403, {"error": "Запрос с другого сайта отклонён."})
                if self.headers.get_content_type() != "application/json":
                    return self.send(415, {"error": "Ожидается JSON."})
                length = int(self.headers.get("Content-Length", "0"))
                if not 0 < length <= 8192:
                    return self.send(400, {"error": "Проверьте размер запроса."})
                body = json.loads(self.rfile.read(length))
                if path.path == "/api/operations":
                    return self.send(201, {"id": ledger.add(db, body)})
                if body != {"confirm": True}:
                    raise ledger.InputError("Подтвердите возврат к исходным данным.")
                ledger.reset_demo(db)
                return self.send(200, {"ok": True})
        self.send(404, {"error": "Адрес не найден."})

    def do_GET(self):
        try:
            self.serve()
        except ledger.InputError as e:
            self.send(422, {"error": str(e)})
        except (ValueError, RecursionError):
            self.send(400, {"error": "Не удалось прочитать данные запроса."})
        except sqlite3.Error as e:
            self.log_error("SQLite: %s", e)
            self.send(503, {"error": "Не удалось обратиться к базе. Повторите попытку."})

    do_POST = do_GET


def main():
    parser = argparse.ArgumentParser(description="Аналитика EXPIM")
    parser.add_argument("--db", type=Path, default=ROOT / "expim.sqlite3")
    parser.add_argument("--port", type=int, default=8080)
    args = parser.parse_args()
    with closing(ledger.connect(args.db)) as db:
        ledger.initialize(db)
    with ThreadingHTTPServer(("127.0.0.1", args.port), Handler) as server:
        server.db_path = args.db
        print(f"EXPIM: http://127.0.0.1:{server.server_port}/  (Ctrl+C для остановки)", flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == "__main__":
    main()
