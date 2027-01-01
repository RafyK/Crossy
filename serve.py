"""
Crossy Crew — Local Web Server & Auto Photo Loader.
Run: python serve.py
Serves the game at http://localhost:8000 and automatically exposes any
images dropped into the ./photos/ folder via /api/photos.
"""

import http.server
import json
import os
import socketserver
import urllib.parse

PORT = int(os.environ.get("PORT", "8000"))
ROOT_DIR = os.path.dirname(os.path.abspath(__file__))
PHOTOS_DIR = os.path.join(ROOT_DIR, "photos")
IMAGE_EXTS = {".jpg", ".jpeg", ".png", ".webp", ".gif", ".bmp"}


class CrossyCrewHandler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=ROOT_DIR, **kwargs)

    def do_GET(self):
        parsed = urllib.parse.urlparse(self.path)
        if parsed.path == "/api/photos":
            items = []
            if os.path.isdir(PHOTOS_DIR):
                for fname in sorted(os.listdir(PHOTOS_DIR)):
                    ext = os.path.splitext(fname)[1].lower()
                    if ext in IMAGE_EXTS:
                        stem = os.path.splitext(fname)[0]
                        nice_name = stem.replace("_", " ").replace("-", " ").strip().title()[:20] or "Friend"
                        items.append({
                            "name": nice_name,
                            "url": "/photos/" + urllib.parse.quote(fname),
                        })
            payload = json.dumps(items).encode("utf-8")
            self.send_response(200)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Cache-Control", "no-store")
            self.send_header("Content-Length", str(len(payload)))
            self.end_headers()
            self.wfile.write(payload)
            return
        super().do_GET()


if __name__ == "__main__":
    os.makedirs(PHOTOS_DIR, exist_ok=True)
    socketserver.TCPServer.allow_reuse_address = True
    with socketserver.TCPServer(("127.0.0.1", PORT), CrossyCrewHandler) as httpd:
        print(f"Crossy Crew running at http://localhost:{PORT}")
        print(f"Drop people photos into: {PHOTOS_DIR}")
        try:
            httpd.serve_forever()
        except KeyboardInterrupt:
            print("\nServer stopped.")
