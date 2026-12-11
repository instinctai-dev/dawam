#!/usr/bin/env python3
"""Tiny static server for the demo: python3 serve.py [port]"""
import http.server, socketserver, sys, os

os.chdir(os.path.dirname(os.path.abspath(__file__)))
port = int(sys.argv[1]) if len(sys.argv) > 1 else 8080


class Handler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {
        **http.server.SimpleHTTPRequestHandler.extensions_map,
        '.webmanifest': 'application/manifest+json',
        '.woff2': 'font/woff2',
        '.js': 'text/javascript',
        '.svg': 'image/svg+xml',
    }

    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()

    def log_message(self, *args):
        pass


with socketserver.TCPServer(('', port), Handler) as httpd:
    print(f'Dawam demo → http://localhost:{port}/')
    httpd.serve_forever()
