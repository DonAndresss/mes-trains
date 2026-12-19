"""Serveur local de développement : sert le dossier web/ sur http://127.0.0.1:8080 sans cache navigateur.

Usage :  py tools/serve.py        (depuis le dossier mes-trains)
"""
import functools
import http.server
import pathlib

WEB = pathlib.Path(__file__).resolve().parent.parent / "web"


class NoCache(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, ".webmanifest": "application/manifest+json", ".js": "text/javascript"}

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()


if __name__ == "__main__":
    handler = functools.partial(NoCache, directory=str(WEB))
    print("Mes Trains : http://127.0.0.1:8080")
    http.server.ThreadingHTTPServer(("127.0.0.1", 8080), handler).serve_forever()
