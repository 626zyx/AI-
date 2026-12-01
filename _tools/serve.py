import http.server
import argparse
from functools import partial
from pathlib import Path
import sys
import socket
import webbrowser

ROOT = Path(__file__).resolve().parent.parent

class H(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map,
                      '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.html': 'text/html'}
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()

class DemoServer(http.server.ThreadingHTTPServer):
    allow_reuse_address = sys.platform != 'win32'

    def server_bind(self):
        # Windows SO_REUSEADDR can let another server bind the same address.
        if sys.platform == 'win32':
            self.socket.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
        super().server_bind()

if __name__ == '__main__':
    parser = argparse.ArgumentParser(description='Serve the demo without browser caching.')
    parser.add_argument('--port', type=int, default=8080)
    parser.add_argument('--open-browser', action='store_true')
    args = parser.parse_args()
    try:
        server = DemoServer(
            ('127.0.0.1', args.port), partial(H, directory=str(ROOT)))
    except OSError as error:
        print(f'无法启动服务：{error}', file=sys.stderr)
        print(f'请检查端口 {args.port} 是否被另一份 Demo 占用。未打开浏览器。', file=sys.stderr)
        sys.exit(1)
    url = f'http://127.0.0.1:{server.server_port}/'
    print(f'服务目录：{ROOT}\n访问地址：{url}', flush=True)
    if args.open_browser:
        webbrowser.open(url)
    with server:
        server.serve_forever()
