"""Provision only the explicit, owned Linux network-acceptance namespace."""
import grp
import hashlib
import ipaddress
import json
import os
from pathlib import Path
import pwd
import secrets
import shutil
import socket
import subprocess
import sys
import time

ROOT = Path('/opt/maskpilot-network-acceptance/mp096')
USER = 'maskpilot-mp096'
PORTS = {'http': 18096, 'https': 18496, 'proxy': 18896, 'dns': 15396,
         'stun': 13496, 'turn': 34796, 'turnTls': 53496}

def command(arguments, timeout=30):
    result = subprocess.run(arguments, text=True, capture_output=True, timeout=timeout)
    if result.returncode:
        raise RuntimeError('Command failed: ' + arguments[0] + '\n' + result.stderr[-2500:])
    return result.stdout

def store(path, value, mode=0o600):
    path.write_text(value, encoding='utf-8')
    path.chmod(mode)

def owned_root():
    if ROOT.resolve() != ROOT or ROOT.parent.is_symlink():
        raise RuntimeError('Task root is linked or noncanonical')
    marker = ROOT / '.owner.json'
    expected = {'schemaVersion': 1, 'task': 'MP-096', 'purpose': 'controlled-network-acceptance'}
    if ROOT.exists():
        if not marker.is_file() or json.loads(marker.read_text()) != expected:
            raise RuntimeError('Existing task directory has unknown ownership')
    else:
        ROOT.mkdir(parents=True, mode=0o750)
        store(marker, json.dumps(expected))

def choose_ipv6():
    rows = json.loads(command(['ip', '-j', 'address']))
    for row in rows:
        if row['ifname'] == 'lo' or row['ifname'].startswith(('br-', 'docker', 'veth')):
            continue
        for address in row.get('addr_info', []):
            if address.get('family') == 'inet6' and address.get('scope') == 'global' \
                    and not address.get('temporary') and not address.get('deprecated'):
                value = ipaddress.ip_address(address['local'])
                if value.is_global:
                    return str(value)
    return None

def check_ports(bind4, bind6):
    for family, host in [(socket.AF_INET, bind4)] + ([(socket.AF_INET6, bind6)] if bind6 else []):
        for port in PORTS.values():
            for kind in [socket.SOCK_STREAM, socket.SOCK_DGRAM]:
                with socket.socket(family, kind) as probe:
                    if family == socket.AF_INET6:
                        probe.setsockopt(socket.IPPROTO_IPV6, socket.IPV6_V6ONLY, 1)
                    probe.bind((host, port))

def prepare(params):
    owned_root()
    client_file = ROOT / 'client.json'
    if client_file.exists():
        for name in ['server.json', 'named.conf', 'zone.db', 'turnserver.conf', 'tls/server.key', 'tls/server.crt']:
            if not (ROOT / name).is_file():
                raise RuntimeError('Partial setup requires inspection; refusing to accept incomplete preparation')
        print(json.dumps({'phase': 'already-prepared', 'root': str(ROOT)}), flush=True)
        return
    bind4 = str(ipaddress.IPv4Address(params['bind4']))
    bind6 = choose_ipv6()
    check_ports(bind4, bind6)
    baseline = {'resolvSha256': hashlib.sha256(Path('/etc/resolv.conf').read_bytes()).hexdigest(),
                'containers': command(['docker', 'ps', '-q']).split() if shutil.which('docker') else [],
                'listeners': command(['ss', '-H', '-lntu']), 'createdAt': time.time()}
    for unit in ['coturn.service', 'named.service', 'bind9.service']:
        active = subprocess.run(['systemctl', 'is-active', unit], capture_output=True, text=True, timeout=15)
        enabled = subprocess.run(['systemctl', 'is-enabled', unit], capture_output=True, text=True, timeout=15)
        if active.stdout.strip() in ['active', 'activating', 'reloading'] or enabled.stdout.strip() in ['enabled', 'enabled-runtime']:
            raise RuntimeError('Existing package service must not be modified: ' + unit)
    store(ROOT / 'baseline.json', json.dumps(baseline, indent=2))
    print(json.dumps({'phase': 'installing-isolated-test-dependencies'}), flush=True)
    for unit in ['coturn.service', 'named.service', 'bind9.service']:
        command(['systemctl', 'mask', '--runtime', unit])
    environment = {**os.environ, 'DEBIAN_FRONTEND': 'noninteractive'}
    for arguments in [['apt-get', 'update', '-qq'],
                      ['apt-get', 'install', '-y', '--no-install-recommends', 'coturn', 'bind9']]:
        result = subprocess.run(arguments, text=True, capture_output=True, timeout=360, env=environment)
        if result.returncode:
            raise RuntimeError('Package setup failed: ' + result.stderr[-2500:])
    for unit in ['coturn.service', 'named.service', 'bind9.service']:
        subprocess.run(['systemctl', 'disable', unit], capture_output=True, text=True, check=False)
    try:
        account = pwd.getpwnam(USER)
    except KeyError:
        command(['useradd', '--system', '--user-group', '--no-create-home', '--shell', '/usr/sbin/nologin', USER])
        account = pwd.getpwnam(USER)
    group = grp.getgrnam(USER).gr_gid
    os.chown(ROOT, 0, group)
    ROOT.chmod(0o750)
    for name in ['logs', 'state', 'tls']:
        path = ROOT / name
        path.mkdir(mode=0o750, exist_ok=True)
        os.chown(path, account.pw_uid, group)
    config = {'schemaVersion': 1, 'root': str(ROOT), 'bind4': bind4, 'bind6': bind6,
              'zone': 'mp096.test', 'ports': PORTS, 'adminKey': secrets.token_urlsafe(32),
              'proxyUsername': 'mp096', 'proxyPassword': secrets.token_urlsafe(32),
              'turnUsername': 'mp096', 'turnPassword': secrets.token_urlsafe(32),
              'relayMin': 49300, 'relayMax': 49331}
    tls = ROOT / 'tls'
    command(['openssl', 'req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '7',
             '-keyout', str(tls / 'ca.key'), '-out', str(tls / 'ca.crt'), '-subj', '/CN=MaskPilot-MP096-Test-CA',
             '-addext', 'basicConstraints=critical,CA:TRUE', '-addext', 'keyUsage=critical,keyCertSign,cRLSign'])
    command(['openssl', 'req', '-newkey', 'rsa:2048', '-nodes', '-keyout', str(tls / 'server.key'),
             '-out', str(tls / 'server.csr'), '-subj', '/CN=MaskPilot-MP096-Observer'])
    sans = 'IP:' + bind4 + (',IP:' + bind6 if bind6 else '') + ',DNS:*.mp096.test,DNS:mp096.test'
    store(tls / 'extensions.cnf', 'subjectAltName=' + sans + '\nbasicConstraints=critical,CA:FALSE\nkeyUsage=critical,digitalSignature,keyEncipherment\nextendedKeyUsage=serverAuth\n')
    command(['openssl', 'x509', '-req', '-in', str(tls / 'server.csr'), '-CA', str(tls / 'ca.crt'),
             '-CAkey', str(tls / 'ca.key'), '-CAcreateserial', '-out', str(tls / 'server.crt'),
             '-days', '7', '-extfile', str(tls / 'extensions.cnf')])
    for name in ['ca.key', 'server.key']:
        (tls / name).chmod(0o600)
    os.chown(tls / 'server.key', account.pw_uid, group)
    config['caPem'] = (tls / 'ca.crt').read_text()
    store(ROOT / 'server.json', json.dumps(config, indent=2))
    os.chown(ROOT / 'server.json', account.pw_uid, group)
    store(client_file, json.dumps(config, indent=2))
    addresses6 = f'listen-on-v6 port {PORTS["dns"]} {{ {bind6}; }};' if bind6 else 'listen-on-v6 { none; };'
    named = f'''options {{ directory "{ROOT}/state"; recursion no; allow-query {{ any; }};
listen-on port {PORTS['dns']} {{ {bind4}; }}; {addresses6}
dnssec-validation no; pid-file "{ROOT}/state/named.pid"; session-keyfile "{ROOT}/state/session.key"; }};
controls {{ }};
logging {{ channel task_queries {{ file "{ROOT}/logs/dns.log" versions 3 size 5m; severity info; print-time yes; }}; category queries {{ task_queries; }}; }};
zone "mp096.test" {{ type primary; file "{ROOT}/zone.db"; allow-transfer {{ none; }}; }};
'''
    store(ROOT / 'named.conf', named, 0o640)
    zone = f'$TTL 0\n@ IN SOA ns.mp096.test. hostmaster.mp096.test. (1 60 30 3600 0)\n@ IN NS ns.mp096.test.\n@ IN A {bind4}\nns IN A {bind4}\n* IN A {bind4}\n'
    if bind6:
        zone += f'@ IN AAAA {bind6}\nns IN AAAA {bind6}\n* IN AAAA {bind6}\n'
    store(ROOT / 'zone.db', zone, 0o640)
    turn = [f'listening-port={PORTS["turn"]}', f'tls-listening-port={PORTS["turnTls"]}',
            f'listening-ip={bind4}', f'relay-ip={bind4}', 'realm=mp096.test', 'fingerprint', 'lt-cred-mech',
            f'user={config["turnUsername"]}:{config["turnPassword"]}', 'no-multicast-peers', 'no-dtls',
            'no-tcp-relay', 'user-quota=16', 'total-quota=32', 'max-bps=1048576', 'bps-capacity=16777216',
            'min-port=49300', 'max-port=49331', 'denied-peer-ip=0.0.0.0-255.255.255.255',
            f'allowed-peer-ip={bind4}', f'cert={tls}/server.crt', f'pkey={tls}/server.key',
            f'pidfile={ROOT}/state/turn.pid', f'userdb={ROOT}/state/turn.sqlite',
            f'log-file={ROOT}/logs/turn.log', 'simple-log', 'verbose']
    if bind6:
        turn += [f'listening-ip={bind6}', f'relay-ip={bind6}', 'denied-peer-ip=::-ffff:ffff:ffff:ffff:ffff:ffff:ffff:ffff', f'allowed-peer-ip={bind6}']
    store(ROOT / 'turnserver.conf', '\n'.join(turn) + '\n')
    os.chown(ROOT / 'turnserver.conf', account.pw_uid, group)
    for name in ['named.conf', 'zone.db']:
        os.chown(ROOT / name, 0, group)
    print(json.dumps({'phase': 'prepared', 'bind4': bind4, 'bind6': bind6, 'ports': PORTS,
                      'packages': command(['dpkg-query', '-W', '-f=${Package} ${Version}\n', 'coturn', 'bind9'])}), flush=True)

def activate():
    owned_root()
    if not (ROOT / 'observer.py').is_file():
        raise RuntimeError('Observer source must be uploaded before activation')
    # Keep named inside the distribution's AppArmor paths without weakening its profile.
    dns_config = Path('/etc/bind/maskpilot-mp096')
    dns_state = Path('/var/cache/bind/maskpilot-mp096')
    dns_logs = Path('/var/log/named/maskpilot-mp096')
    account = pwd.getpwnam(USER)
    for directory in [dns_config, dns_state, dns_logs]:
        if directory.resolve() != directory or directory.parent.is_symlink():
            raise RuntimeError('DNS directory is linked or noncanonical')
        marker = directory / '.maskpilot-owner'
        if directory.exists() and (not marker.is_file() or marker.read_text() != 'MP-096\n'):
            raise RuntimeError('DNS directory has unknown ownership')
        directory.mkdir(parents=True, exist_ok=True, mode=0o750)
        store(marker, 'MP-096\n', 0o640)
        os.chown(directory, account.pw_uid, account.pw_gid)
    named = (ROOT / 'named.conf').read_text().replace(str(ROOT / 'state'), str(dns_state))
    named = named.replace(str(ROOT / 'logs/dns.log'), str(dns_logs / 'dns.log'))
    named = named.replace(str(ROOT / 'zone.db'), str(dns_config / 'zone.db'))
    for name, value in [('named.conf', named), ('zone.db', (ROOT / 'zone.db').read_text())]:
        store(dns_config / name, value, 0o640)
        os.chown(dns_config / name, 0, account.pw_gid)
    config = json.loads((ROOT / 'server.json').read_text())
    config['dnsLogPath'] = str(dns_logs / 'dns.log')
    store(ROOT / 'server.json', json.dumps(config, indent=2))
    os.chown(ROOT / 'server.json', account.pw_uid, account.pw_gid)
    command(['named-checkconf', str(dns_config / 'named.conf')])
    command(['named-checkzone', 'mp096.test', str(dns_config / 'zone.db')])
    executables = {'dns': f'/usr/sbin/named -f -c {dns_config}/named.conf',
                   'turn': f'/usr/bin/turnserver -c {ROOT}/turnserver.conf',
                   'observer': f'/usr/bin/python3 {ROOT}/observer.py {ROOT}/server.json'}
    for name, executable in executables.items():
        working = str(dns_state) if name == 'dns' else str(ROOT / 'state')
        writable = f'{dns_state} {dns_logs}' if name == 'dns' else f'{ROOT}/logs {ROOT}/state'
        limits = 'MemoryMax=256M\nTasksMax=128\nCPUQuota=100%\n' if name == 'observer' else ''
        # coturn otherwise continues with defaults when its selected file is unreadable.
        preflight = f'ExecStartPre=/usr/bin/test -r {ROOT}/turnserver.conf\n' if name == 'turn' else ''
        unit = f'''[Unit]
Description=MaskPilot MP-096 controlled network {name}
After=network-online.target
StartLimitIntervalSec=30
StartLimitBurst=3
[Service]
User={USER}
Group={USER}
WorkingDirectory={working}
{preflight}ExecStart={executable}
Restart=on-failure
RestartSec=2
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=strict
ProtectHome=true
ReadWritePaths={writable}
{limits}
[Install]
WantedBy=multi-user.target
'''
        store(Path('/etc/systemd/system') / f'maskpilot-mp096-{name}.service', unit, 0o644)
    command(['systemctl', 'daemon-reload'])
    for name in executables:
        command(['systemctl', 'enable', '--now', f'maskpilot-mp096-{name}.service'])
    print(json.dumps({'phase': 'activated', 'services': list(executables)}), flush=True)

if sys.platform != 'linux' or os.geteuid() != 0:
    raise RuntimeError('Provisioning requires the explicitly authorized Linux test host root')
params = globals().get('PARAMS')
if params is None:
    params = json.loads(sys.stdin.read())
mode = params.get('mode')
if mode == 'prepare':
    prepare(params)
elif mode == 'activate':
    activate()
elif mode == 'status':
    owned_root()
    print(json.dumps({'services': command(['systemctl', 'is-active', 'maskpilot-mp096-dns', 'maskpilot-mp096-turn', 'maskpilot-mp096-observer']).split(),
                      'resolvUnchanged': hashlib.sha256(Path('/etc/resolv.conf').read_bytes()).hexdigest() == json.loads((ROOT / 'baseline.json').read_text())['resolvSha256']}), flush=True)
elif mode == 'deactivate':
    owned_root()
    units = [f'maskpilot-mp096-{name}.service' for name in ['dns', 'turn', 'observer']]
    command(['systemctl', 'disable', '--now', *units])
    states = [subprocess.run(['systemctl', 'is-active', unit], capture_output=True, text=True, timeout=15).stdout.strip() for unit in units]
    if any(state != 'inactive' for state in states):
        raise RuntimeError('Task service shutdown was not acknowledged')
    print(json.dumps({'phase': 'deactivated', 'states': states, 'dataRetained': True}), flush=True)
else:
    raise RuntimeError('Explicit prepare/activate/status/deactivate mode is required')
