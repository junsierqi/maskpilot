"""Fixture-only protocol and authorization controls; no Native acceptance claims."""
import importlib.util
import ipaddress
from http.client import HTTPConnection
from http.server import ThreadingHTTPServer
from pathlib import Path
import struct
import tempfile
import sys
import threading
import unittest
import zlib

sys.dont_write_bytecode = True
_scratch = Path(__file__).resolve().parents[1] / 'artifacts' / 'scratch'
_scratch.mkdir(parents=True, exist_ok=True)
if _scratch.is_symlink() or _scratch.resolve() != _scratch:
    raise RuntimeError('Engineering temporary output cannot traverse linked roots')
tempfile.tempdir = str(_scratch)

spec = importlib.util.spec_from_file_location('observer', Path(__file__).parent / 'helpers/remote-network-observer.py')
observer = importlib.util.module_from_spec(spec)
spec.loader.exec_module(observer)


class ObserverControls(unittest.TestCase):
    def test_concurrent_writes_and_snapshots_keep_one_sequence_window(self):
        with tempfile.TemporaryDirectory() as directory:
            Path(directory, 'logs').mkdir()
            lab = observer.Lab({'root': directory, 'adminKey': 'admin-secret', 'proxyPassword': 'proxy-secret', 'turnPassword': 'turn-secret'})
            thread = threading.Thread(target=lambda: [lab.event('concurrent-control', index=index) for index in range(100)])
            thread.start()
            for _ in range(25):
                value = lab.snapshot(0)
                self.assertEqual([row['seq'] for row in value['events']], list(range(1, value['seq'] + 1)))
            thread.join(3)
            self.assertFalse(thread.is_alive())
            self.assertEqual(lab.snapshot(0)['seq'], 100)

    def test_stun_decodes_observed_address_and_fingerprint_for_both_families(self):
        transaction = bytes(range(12))
        packet = struct.pack('!HHI', 1, 8, 0x2112A442) + transaction + struct.pack('!HHI', 0x8028, 4, 0)
        for address in ['192.0.2.17', '2001:db8::1234']:
            reply = observer.build_stun_response(packet, (address, 45678))
            kind, size, cookie = struct.unpack('!HHI', reply[:8])
            self.assertEqual((kind, size, cookie), (0x101, len(reply) - 20, 0x2112A442))
            self.assertEqual(reply[8:20], transaction)
            self.assertEqual(struct.unpack('!H', reply[26:28])[0] ^ 0x2112, 45678)
            width = len(ipaddress.ip_address(address).packed)
            mask = bytes.fromhex('2112a442') + transaction
            decoded = bytes(value ^ mask[index] for index, value in enumerate(reply[28:28 + width]))
            self.assertEqual(str(ipaddress.ip_address(decoded)), address)
            self.assertEqual(struct.unpack('!I', reply[-4:])[0], zlib.crc32(reply[:-8]) ^ 0x5354554E)

    def test_malformed_stun_is_not_answered(self):
        good = struct.pack('!HHI', 1, 0, 0x2112A442) + bytes(12)
        bad_attribute = struct.pack('!HHI', 1, 4, 0x2112A442) + bytes(12) + struct.pack('!HH', 6, 100)
        for data in [b'', good[:-1], good + b'x', b'\x01\x01' + good[2:], good[:4] + bytes(4) + good[8:], bad_attribute]:
            self.assertIsNone(observer.build_stun_response(data, ('192.0.2.17', 12345)))

    def test_dns_reply_cannot_accept_wrong_transaction_or_truncation(self):
        question = observer.dns_question('native.mp096.test', 19)
        answer = struct.pack('!HHHHHH', 19, 0x8400, 1, 1, 0, 0) + question[12:]
        answer += b'\xc0\x0c' + struct.pack('!HHIH', 1, 1, 0, 4) + ipaddress.ip_address('192.0.2.17').packed
        self.assertEqual(observer.dns_a(answer, 19), '192.0.2.17')
        for data, identifier in [(answer, 20), (answer[:-1], 19), (answer[:11], 19), (answer[:2] + b'\x84\x05' + answer[4:], 19)]:
            with self.assertRaises(ValueError):
                observer.dns_a(data, identifier)

    def test_proxy_and_metrics_reject_missing_credentials_and_external_targets(self):
        with tempfile.TemporaryDirectory() as directory:
            Path(directory, 'logs').mkdir()
            config = {'root': directory, 'bind4': '127.0.0.1', 'zone': 'mp096.test',
                      'adminKey': 'private-admin-test-key', 'proxyUsername': 'owner', 'proxyPassword': 'private-proxy-test-key',
                      'turnPassword': 'private-turn-test-key', 'ports': {'http': 18096, 'https': 18496, 'turn': 34796, 'turnTls': 53496}}
            lab = observer.Lab(config)
            self.assertEqual(lab.target('api6.ipify.org', 443, tunnel=True), 'api6.ipify.org')
            self.assertEqual(lab.target('ipv4.icanhazip.com', 443, tunnel=True), 'ipv4.icanhazip.com')
            for host, port, tunnel in [('api6.ipify.org', 80, True), ('api6.ipify.org', 443, False), ('api6.ipify.org.evil', 443, True)]:
                with self.assertRaises(ValueError):
                    lab.target(host, port, tunnel=tunnel)
            for host, port in [('example.com', 80), ('169.254.169.254', 80), ('127.0.0.1', 22), ('mp096.test.evil', 18096)]:
                with self.assertRaises(ValueError):
                    lab.target(host, port, tunnel=True)
            for role, secure, target in [('proxy', False, 'http://example.com/'), ('origin', False, '/events'), ('origin', True, '/events')]:
                server = ThreadingHTTPServer(('127.0.0.1', 0), observer.handler(lab, role, secure))
                thread = threading.Thread(target=server.serve_forever, daemon=True); thread.start()
                try:
                    connection = HTTPConnection('127.0.0.1', server.server_port, timeout=3)
                    connection.request('GET', target)
                    response = connection.getresponse(); response.read(); connection.close()
                    self.assertEqual(response.status, 407 if role == 'proxy' else 403)
                finally:
                    server.shutdown(); server.server_close(); thread.join(3)
            lab.event('test-redaction', value=config['adminKey'] + config['proxyPassword'] + config['turnPassword'])
            contents = Path(directory, 'logs/events.jsonl').read_text()
            for key in ['adminKey', 'proxyPassword', 'turnPassword']:
                self.assertNotIn(config[key], contents)


if __name__ == '__main__':
    unittest.main()
