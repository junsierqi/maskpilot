import hashlib
import json
import socket
import sys
import threading

# Controlled receipt-only endpoint. It never synthesizes a STUN response.
endpoint = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
endpoint.bind(("0.0.0.0", 0))
route = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
route.connect(("1.1.1.1", 80))  # Select an interface without sending a packet.
host = route.getsockname()[0]
route.close()
print(json.dumps({"kind": "ready", "host": host, "port": endpoint.getsockname()[1],
                  "sourceSha256": hashlib.sha256(__maskpilot_stun_source__.encode("utf8")).hexdigest()}), flush=True)


def receive():
    while True:
        try:
            data, _ = endpoint.recvfrom(65535)
            if len(data) >= 20 and data[:2] == b"\x00\x01" and data[4:8] == b"\x21\x12\xa4\x42":
                print(json.dumps({"kind": "binding"}), flush=True)
        except OSError:
            return


threading.Thread(target=receive, daemon=True).start()
sys.stdin.read()
endpoint.close()
