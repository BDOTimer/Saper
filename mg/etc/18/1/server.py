import http.server
import os
import sys
import threading
import webbrowser

ROOT = os.path.dirname(os.path.abspath(__file__))
BASE_PORT = int(os.environ.get("PORT", "8765"))


class Handler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {
        **http.server.SimpleHTTPRequestHandler.extensions_map,
        ".html": "text/html; charset=utf-8",
        ".js": "text/javascript; charset=utf-8",
        ".mjs": "text/javascript; charset=utf-8",
        ".css": "text/css; charset=utf-8",
        ".json": "application/json; charset=utf-8",
        ".glb": "model/gltf-binary",
        ".jpg": "image/jpeg",
        ".jpeg": "image/jpeg",
        ".png": "image/png",
        ".svg": "image/svg+xml",
    }

    def end_headers(self):
        self.send_header("Cache-Control", "no-cache")
        super().end_headers()

    def log_message(self, fmt, *args):
        pass


def main():
    httpd = None
    port = BASE_PORT
    for candidate in range(BASE_PORT, BASE_PORT + 30):
        try:
            httpd = http.server.ThreadingHTTPServer(
                ("127.0.0.1", candidate),
                lambda *a, **kw: Handler(*a, directory=ROOT, **kw),
            )
            port = candidate
            break
        except OSError:
            continue
    if httpd is None:
        print("No free port found")
        return 1
    url = f"http://127.0.0.1:{port}/"
    print("")
    print("  Hollow Wake | Orpheus  -  local server")
    print("  " + url)
    print("")
    print("  Keep this window open while playing. Close it or press Ctrl+C to stop.")
    if "--no-open" not in sys.argv:
        threading.Timer(0.6, lambda: webbrowser.open(url)).start()
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        httpd.server_close()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
