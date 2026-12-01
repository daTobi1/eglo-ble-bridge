import http.server, functools, os, sys
ROOT = os.path.dirname(os.path.abspath(__file__))
FRONT = os.path.join(ROOT, '..', 'custom_components', 'ha_satelliten', 'frontend')
class H(http.server.SimpleHTTPRequestHandler):
    def translate_path(self, path):
        p = path.split('?')[0]
        if p.startswith('/ha/'): return os.path.join(FRONT, p[4:])
        name = p.rsplit('/', 1)[-1]
        if name in ('fakehass.js', 'plan.svg', 'page.html', 'iconList.json'): return os.path.join(ROOT, name)
        return os.path.join(ROOT, 'page.html')
    def log_message(self, *a): pass
http.server.ThreadingHTTPServer(('127.0.0.1', int(sys.argv[1])), H).serve_forever()
