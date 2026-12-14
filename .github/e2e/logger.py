# Receives the desktop test's messages (GET /log?m=...) and prints them.
import http.server, sys, urllib.parse
class H(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        m = urllib.parse.parse_qs(urllib.parse.urlparse(self.path).query).get("m", [""])[0]
        print("APP:", m, flush=True)
        self.send_response(204); self.send_header("Access-Control-Allow-Origin", "*"); self.end_headers()
    def log_message(self, *a): pass
http.server.HTTPServer(("127.0.0.1", 8765), H).serve_forever()
