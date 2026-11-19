"""Bounded test-only origin/proxy/STUN observers; no product runtime semantics."""
import base64
import hashlib
import hmac
from http import cookies
from http.client import HTTPConnection
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import ipaddress
import json
from pathlib import Path
import re
import select
import signal
import socket
import socketserver
import ssl
import struct
import sys
import threading
import time
from urllib.parse import parse_qs, urlsplit
import uuid
import zlib

MAGIC = 0x2112A442

def stun_response(data, address):
    if len(data) < 20:
        return None
    kind, length, magic = struct.unpack('!HHI', data[:8])
    if kind != 1 or magic != MAGIC or length % 4 or len(data) != 20 + length:
        return None
    transaction = data[8:20]
    address = ipaddress.ip_address(address[0].split('%')[0])
    # The port is supplied separately by the server, not taken from packet contents.
    return transaction, address

def build_stun_response(data, peer):
    parsed = stun_response(data, peer)
    if parsed is None:
        return None
    transaction, address = parsed
    mask = struct.pack('!I', MAGIC) + transaction
    encoded = bytes(value ^ mask[index] for index, value in enumerate(address.packed))
    value = struct.pack('!BBH', 0, 1 if address.version == 4 else 2, peer[1] ^ (MAGIC >> 16)) + encoded
    attribute = struct.pack('!HH', 0x0020, len(value)) + value
    fingerprint = False
    offset = 20
    while offset < len(data):
        if offset + 4 > len(data):
            return None
        kind, length = struct.unpack('!HH', data[offset:offset + 4])
        if offset + 4 + length > len(data):
            return None
        fingerprint |= kind == 0x8028 and length == 4
        offset += 4 + ((length + 3) & ~3)
    header = struct.pack('!HHI', 0x0101, len(attribute) + (8 if fingerprint else 0), MAGIC) + transaction
    response = header + attribute
    if fingerprint:
        response += struct.pack('!HHI', 0x8028, 4, zlib.crc32(response) ^ 0x5354554E)
    return response

def dns_question(name, identifier):
    labels = name.rstrip('.').split('.')
    if not labels or any(not re.fullmatch('[a-z0-9-]{1,63}', label) for label in labels):
        raise ValueError('Unsupported controlled DNS name')
    return struct.pack('!HHHHHH', identifier, 0x0100, 1, 0, 0, 0) + b''.join(bytes([len(label)]) + label.encode('ascii') for label in labels) + b'\0\0\1\0\1'

def skip_dns_name(data, offset):
    for _ in range(128):
        if offset >= len(data):
            raise ValueError('Truncated DNS name')
        size = data[offset]
        if size & 0xC0 == 0xC0:
            if offset + 1 >= len(data):
                raise ValueError('Truncated DNS pointer')
            return offset + 2
        offset += 1
        if size == 0:
            return offset
        if size > 63 or offset + size > len(data):
            raise ValueError('Malformed DNS name')
        offset += size
    raise ValueError('DNS name exceeds fixture bound')

def dns_a(data, identifier):
    if len(data) < 12:
        raise ValueError('Truncated DNS reply')
    actual, flags, questions, answers, _, _ = struct.unpack('!HHHHHH', data[:12])
    if actual != identifier or not flags & 0x8000 or flags & 15 or questions != 1:
        raise ValueError('Controlled DNS reply rejected')
    offset = skip_dns_name(data, 12) + 4
    for _ in range(answers):
        offset = skip_dns_name(data, offset)
        if offset + 10 > len(data):
            raise ValueError('Truncated DNS answer')
        kind, cls, _, size = struct.unpack('!HHIH', data[offset:offset + 10])
        offset += 10
        if offset + size > len(data):
            raise ValueError('Truncated DNS data')
        if kind == 1 and cls == 1 and size == 4:
            return str(ipaddress.IPv4Address(data[offset:offset + 4]))
        offset += size
    raise ValueError('Controlled DNS answer has no IPv4 address')

class Lab:
    def __init__(self, config):
        self.config = config
        self.root = Path(config['root'])
        self.events = self.root / 'logs/events.jsonl'
        self.lock = threading.Lock()
        self.sequence = 0
        if self.events.exists():
            last = self.events.read_bytes()[-32768:].splitlines()
            if last:
                self.sequence = json.loads(last[-1])['seq']
        self.boot = uuid.uuid4().hex

    def redact(self, text):
        for key in ['adminKey', 'proxyPassword', 'turnPassword']:
            text = text.replace(self.config[key], '[redacted]')
        return text

    def event(self, kind, **fields):
        with self.lock:
            self.sequence += 1
            record = {'seq': self.sequence, 'boot': self.boot, 'time': time.time(), 'kind': kind, **fields}
            if self.events.exists() and self.events.stat().st_size > 8 * 1024 ** 2:
                self.events.replace(self.events.with_suffix('.jsonl.1'))
            with self.events.open('a', encoding='utf-8') as stream:
                stream.write(self.redact(json.dumps(record)) + '\n')

    def snapshot(self, since):
        with self.lock:
            return self._snapshot(since)

    def _snapshot(self, since):
        records = []
        if self.events.exists():
            for line in self.events.read_bytes()[-2 * 1024 ** 2:].splitlines():
                try:
                    row = json.loads(line)
                    if row['seq'] > since:
                        records.append(row)
                except (ValueError, KeyError):
                    continue
        return {'boot': self.boot, 'seq': self.sequence, 'events': records[-2000:]}

    def query_dns(self, data):
        if not 12 <= len(data) <= 4096:
            raise ValueError('DNS query exceeds fixture bounds')
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as client:
            client.settimeout(3)
            client.connect((self.config['bind4'], self.config['ports']['dns']))
            client.send(data)
            return client.recv(8192)

    def target(self, host, port, tunnel=False):
        if host is None or len(host) > 253:
            raise ValueError('Invalid controlled target')
        host = host.lower().rstrip('.')
        direct = host in [self.config['bind4'], self.config.get('bind6')]
        zoned = host.endswith('.' + self.config['zone'])
        allowed = [self.config['ports']['http'], self.config['ports']['https'], self.config['ports']['turn'], self.config['ports']['turnTls']]
        if direct or zoned:
            if port not in allowed:
                raise ValueError('Controlled target port refused')
            if zoned:
                identifier = int.from_bytes(uuid.uuid4().bytes[:2], 'big')
                address = dns_a(self.query_dns(dns_question(host, identifier)), identifier)
                if address != self.config['bind4']:
                    raise ValueError('Controlled DNS response escaped observer')
                self.event('proxy-dns', host=host, address=address)
                return address
            return host
        if tunnel and host in ['api.ipify.org', 'api6.ipify.org', 'ipv4.icanhazip.com'] and port == 443:
            return host
        raise ValueError('Proxy target outside controlled allowlist')

def handler(lab, role, secure=False):
    class Handler(BaseHTTPRequestHandler):
        protocol_version = 'HTTP/1.1'

        def setup(self):
            super().setup()
            self.connection.settimeout(12)

        def log_message(self, *_args):
            pass

        def send_bytes(self, status, body=b'', content_type='application/json', headers=None):
            self.send_response(status)
            self.send_header('content-type', content_type)
            self.send_header('content-length', str(len(body)))
            self.send_header('cache-control', 'no-store')
            self.send_header('connection', 'close')
            for name, value in (headers or {}).items():
                self.send_header(name, value)
            self.end_headers()
            self.close_connection = True
            if body:
                self.wfile.write(body)

        def json(self, status, value, headers=None):
            self.send_bytes(status, json.dumps(value).encode(), headers=headers)

        def authorized_proxy(self):
            expected = 'Basic ' + base64.b64encode((lab.config['proxyUsername'] + ':' + lab.config['proxyPassword']).encode()).decode()
            if not hmac.compare_digest(self.headers.get('proxy-authorization', ''), expected):
                lab.event('proxy-auth', source=self.client_address[0], accepted=False)
                self.json(407, {'error': 'Proxy authentication required'}, {'proxy-authenticate': 'Basic realm="mp096"'})
                return False
            return True

        def do_CONNECT(self):
            if role != 'proxy' or not self.authorized_proxy():
                if role != 'proxy':
                    self.json(405, {'error': 'Unsupported method'})
                return
            upstream = None
            sent = received = 0
            target_host = None
            connection_id = uuid.uuid4().hex
            try:
                target = urlsplit('//' + self.path)
                if target.username or target.password or target.path or target.query or target.fragment:
                    raise ValueError('Malformed CONNECT authority')
                target_host = target.hostname
                port = target.port or 443
                address = lab.target(target_host, port, tunnel=True)
                upstream = socket.create_connection((address, port), timeout=10)
                self.wfile.write(b'HTTP/1.1 200 Connection Established\r\n\r\n')
                self.wfile.flush()
                self.close_connection = True
                lab.event('proxy-connect', source=self.client_address[0], host=target_host, port=port, accepted=True,
                          connectionId=connection_id, upstreamLocal=upstream.getsockname()[0], upstreamPeer=upstream.getpeername()[0])
                until = time.monotonic() + 20
                while time.monotonic() < until:
                    readable, _, _ = select.select([self.connection, upstream], [], [], .5)
                    for current in readable:
                        data = current.recv(32768)
                        if not data:
                            return
                        other = upstream if current is self.connection else self.connection
                        other.sendall(data)
                        if current is self.connection:
                            sent += len(data)
                        else:
                            received += len(data)
                        until = time.monotonic() + 20
            except (ValueError, OSError) as error:
                if upstream is None:
                    lab.event('proxy-connect-failed', source=self.client_address[0], host=target_host,
                              connectionId=connection_id, errorType=type(error).__name__, errorNumber=getattr(error, 'errno', None))
                    self.json(502, {'error': 'Controlled proxy CONNECT unavailable'})
            finally:
                if upstream is not None:
                    upstream.close()
                    lab.event('proxy-tunnel-closed', host=target_host, connectionId=connection_id, sentBytes=sent, receivedBytes=received)

        def proxy_get(self):
            if not self.authorized_proxy():
                return
            upstream = None
            try:
                target = urlsplit(self.path)
                if target.scheme != 'http' or target.username or target.password or target.fragment:
                    raise ValueError('Controlled proxy supports absolute HTTP requests')
                port = target.port or 80
                address = lab.target(target.hostname, port)
                upstream = HTTPConnection(address, port, timeout=10)
                headers = {name: self.headers[name] for name in ['user-agent', 'accept', 'accept-language', 'cookie'] if name in self.headers}
                headers['host'] = target.netloc
                upstream.request('GET', (target.path or '/') + ('?' + target.query if target.query else ''), headers=headers)
                response = upstream.getresponse()
                body = response.read(65537)
                if len(body) > 65536:
                    raise ValueError('Controlled origin body exceeds bound')
                lab.event('proxy-http', source=self.client_address[0], host=target.hostname, port=port, status=response.status)
                self.send_bytes(response.status, body, response.getheader('content-type', 'application/octet-stream'))
            except (ValueError, OSError):
                self.json(502, {'error': 'Controlled proxy origin unavailable'})
            finally:
                if upstream:
                    upstream.close()

        def do_GET(self):
            if role == 'proxy':
                self.proxy_get()
                return
            url = urlsplit(self.path)
            query = parse_qs(url.query)
            if url.path == '/health':
                self.json(200, {'schemaVersion': 1, 'boot': lab.boot, 'service': 'controlled-remote-observer'})
                return
            if url.path in ['/snapshot', '/events', '/logs/dns', '/logs/turn', '/dns-query']:
                expected = lab.config['adminKey']
                if not secure or not hmac.compare_digest(self.headers.get('x-maskpilot-observer-key', ''), expected):
                    self.json(403, {'error': 'Private observer capability required'})
                    return
                if url.path in ['/snapshot', '/events']:
                    try:
                        since = int(query.get('since', ['0'])[0])
                        if since < 0:
                            raise ValueError()
                    except ValueError:
                        self.json(400, {'error': 'Invalid sequence'})
                        return
                    self.json(200, lab.snapshot(lab.sequence if url.path == '/snapshot' else since))
                    return
                if url.path.startswith('/logs/'):
                    path = Path(lab.config.get('dnsLogPath', str(lab.root / 'logs/dns.log'))) if url.path.endswith('dns') else lab.root / 'logs/turn.log'
                    text = path.read_bytes()[-131072:].decode('utf-8', 'replace') if path.exists() else ''
                    self.json(200, {'text': lab.redact(text)})
                    return
                try:
                    raw = query.get('dns', [''])[0]
                    if len(raw) > 6000:
                        raise ValueError()
                    packet = base64.urlsafe_b64decode(raw + '=' * (-len(raw) % 4))
                    answer = lab.query_dns(packet)
                    self.send_bytes(200, answer, 'application/dns-message')
                except (ValueError, OSError):
                    self.json(400, {'error': 'Controlled DNS query unavailable'})
                return
            if url.path == '/favicon.ico':
                self.send_bytes(204)
                return
            if url.path not in ['/', '/page', '/echo']:
                self.json(404, {'error': 'Unknown controlled path'})
                return
            nonce = query.get('nonce', [''])[0]
            if nonce and not re.fullmatch('[a-zA-Z0-9_-]{1,96}', nonce):
                self.json(400, {'error': 'Invalid correlation nonce'})
                return
            parsed = cookies.SimpleCookie()
            try:
                parsed.load(self.headers.get('cookie', ''))
                owner = parsed['mp096_owner'].value if 'mp096_owner' in parsed else ''
            except cookies.CookieError:
                owner = ''
            record = {'source': self.client_address[0], 'family': ipaddress.ip_address(self.client_address[0]).version,
                      'sourceGlobal': ipaddress.ip_address(self.client_address[0]).is_global,
                      'host': self.headers.get('host', '')[:300], 'nonce': nonce, 'owner': owner[:160],
                      'userAgent': self.headers.get('user-agent', '')[:512]}
            lab.event('origin', **record)
            if url.path == '/echo':
                self.json(200, record)
            else:
                self.send_bytes(200, b'<!doctype html><title>Remote network acceptance</title><main>Controlled remote network observer</main>', 'text/html; charset=utf-8')
    return Handler

class IPv6HTTPServer(ThreadingHTTPServer):
    address_family = socket.AF_INET6

    def server_bind(self):
        self.socket.setsockopt(socket.IPPROTO_IPV6, socket.IPV6_V6ONLY, 1)
        super().server_bind()

class IPv6UDPServer(socketserver.UDPServer):
    address_family = socket.AF_INET6

    def server_bind(self):
        self.socket.setsockopt(socket.IPPROTO_IPV6, socket.IPV6_V6ONLY, 1)
        super().server_bind()

def serve(config):
    lab = Lab(config)
    servers = []
    context = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    context.minimum_version = ssl.TLSVersion.TLSv1_2
    context.load_cert_chain(str(lab.root / 'tls/server.crt'), str(lab.root / 'tls/server.key'))
    for host, cls in [(config['bind4'], ThreadingHTTPServer)] + ([(config['bind6'], IPv6HTTPServer)] if config.get('bind6') else []):
        for role, key, secure in [('origin', 'http', False), ('origin', 'https', True), ('proxy', 'proxy', False)]:
            server = cls((host, config['ports'][key]), handler(lab, role, secure))
            server.daemon_threads = True
            if secure:
                server.socket = context.wrap_socket(server.socket, server_side=True)
            servers.append(server)
        class Stun(socketserver.BaseRequestHandler):
            def handle(self):
                data, reply = self.request
                answer = build_stun_response(data, self.client_address)
                if answer is None:
                    return
                lab.event('stun-binding', source=self.client_address[0], sourcePort=self.client_address[1],
                          family=ipaddress.ip_address(self.client_address[0]).version, transaction=data[8:20].hex())
                reply.sendto(answer, self.client_address)
        udp = (IPv6UDPServer if cls is IPv6HTTPServer else socketserver.UDPServer)((host, config['ports']['stun']), Stun)
        servers.append(udp)
    for server in servers:
        threading.Thread(target=server.serve_forever, daemon=True).start()
    stopped = threading.Event()
    for event in [signal.SIGINT, signal.SIGTERM]:
        signal.signal(event, lambda *_args: stopped.set())
    print(json.dumps({'ready': True, 'boot': lab.boot, 'listeners': len(servers)}), flush=True)
    stopped.wait()
    for server in servers:
        server.shutdown()
        server.server_close()

if __name__ == '__main__':
    serve(json.loads(Path(sys.argv[1]).read_text(encoding='utf-8')))
