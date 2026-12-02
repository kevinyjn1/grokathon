#!/usr/bin/env python3
"""Start both apps and the tunnel. Never kills a process it did not start."""

import json
import os
import signal
import socket
import ssl
import subprocess
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent
LOGS = ROOT / "logs"
CLOUDFLARED = "/opt/homebrew/bin/cloudflared"
PIDS = LOGS / "launcher.json"
KNOWN = {"--fresh", "--tunnel", "--practice", "--phone", "--phone-off"}


def unknown_arguments(argv):
    return [arg for arg in argv if arg not in KNOWN]


def holders(port):
    result = subprocess.run(
        ["lsof", "-nP", f"-iTCP:{port}", "-sTCP:LISTEN"],
        text=True,
        capture_output=True,
    )
    lines = [line for line in result.stdout.splitlines() if line and not line.startswith("COMMAND")]
    return lines


def require_free(port):
    busy = holders(port)
    if busy:
        print(f"Port {port} is taken:")
        print("\n".join(busy))
        raise SystemExit(1)


def read_routes(path):
    """Route legs and the clean and bad place lists. Empty when there is no ledger."""
    import sqlite3

    path = Path(path)
    if not path.exists():
        return []
    conn = sqlite3.connect(path, timeout=5)
    try:
        last = None
        for _ in range(5):
            try:
                conn.execute("PRAGMA wal_checkpoint(PASSIVE)")
                return conn.execute("SELECT key, service, body, saved_at FROM route_cache").fetchall()
            except sqlite3.OperationalError as exc:
                last = exc
                time.sleep(0.2)
        if last:
            raise last
        return []
    except sqlite3.OperationalError:
        return []
    finally:
        conn.close()


def restore_routes(rows):
    """Put carried routes into the ledger that is current. No ride rows come with them."""
    if not rows:
        return
    from ledger import connect

    with connect() as conn:
        conn.executemany(
            "INSERT OR REPLACE INTO route_cache (key, service, body, saved_at) VALUES (?, ?, ?, ?)",
            rows,
        )


def archive_ledger(data=None):
    """Move the ledger aside. Never deletes it. Returns the routes to carry over."""
    data = Path(data) if data else ROOT / "data"
    carried = read_routes(data / "ledger.sqlite")
    archive = data / "archive"
    archive.mkdir(parents=True, exist_ok=True)
    stamp = time.strftime("%Y%m%d-%H%M%S")
    moved = False
    for suffix in ("", "-wal", "-shm"):
        src = data / f"ledger.sqlite{suffix}"
        if not src.exists():
            continue
        dest = archive / f"ledger-{stamp}.sqlite{suffix}"
        if dest.exists():
            dest = archive / f"ledger-{stamp}-{time.time_ns()}.sqlite{suffix}"
        src.rename(dest)
        print(f"archived {src.name} -> archive/{dest.name}")
        moved = True
    if not moved:
        print("no ledger to archive")
    return carried


def app_env():
    """The apps read the public address from .env. Do not pin it in the child."""
    copied = os.environ.copy()
    copied.pop("LEDGER_PATH", None)
    copied.pop("PUBLIC_HOST", None)
    copied.pop("PUBLIC_BASE_URL", None)
    copied["CUSTOMER_PORT"] = "8642"
    copied["CREW_PORT"] = "8643"
    copied["CREW_PUBLIC_PORT"] = "8644"
    return copied


def write_public(url, path=None):
    path = Path(path) if path else ROOT / ".env"
    lines = path.read_text().splitlines() if path.exists() else []
    found = False
    out = []
    for line in lines:
        if line.startswith("PUBLIC_HOST="):
            continue
        if line.startswith("PUBLIC_BASE_URL="):
            out.append(f"PUBLIC_BASE_URL={url}")
            found = True
        else:
            out.append(line)
    if not found:
        out.append(f"PUBLIC_BASE_URL={url}")
    tmp = path.with_name(f".{path.name}.{time.time_ns()}.tmp")
    tmp.write_text("\n".join(out) + "\n")
    os.replace(tmp, path)


def stop_recorded_tunnel(path=None):
    """Stop the cloudflared this launcher recorded. Leave every other process alone."""
    path = Path(path) if path else PIDS
    if not path.exists():
        return
    try:
        data = json.loads(path.read_text())
    except json.JSONDecodeError:
        return
    pid = data.get("tunnel")
    if not pid:
        return
    result = subprocess.run(["ps", "-p", str(pid), "-o", "command="], text=True, capture_output=True)
    if "cloudflared" not in result.stdout:
        return
    try:
        os.kill(int(pid), signal.SIGTERM)
    except ProcessLookupError:
        return
    deadline = time.time() + 5
    while time.time() < deadline:
        try:
            os.kill(int(pid), 0)
        except ProcessLookupError:
            return
        time.sleep(0.1)


def wait_ready(url, ok):
    deadline = time.time() + 10
    while time.time() < deadline:
        try:
            with urllib.request.urlopen(url, timeout=2) as response:
                if response.status in ok:
                    return True
        except urllib.error.HTTPError as err:
            if err.code in ok:
                return True
        except urllib.error.URLError:
            time.sleep(0.2)
    return False


def stop(started):
    for proc in started:
        if proc is not None and proc.poll() is None:
            proc.terminate()
    for proc in started:
        if proc is None:
            continue
        try:
            proc.wait(timeout=5)
        except subprocess.TimeoutExpired:
            proc.kill()


def wait_resolve(url):
    host = urllib.parse.urlparse(url).hostname
    deadline = time.time() + 90
    last = None
    while time.time() < deadline:
        try:
            socket.getaddrinfo(host, 443)
            return
        except socket.gaierror as exc:
            last = exc
            time.sleep(0.5)
    raise SystemExit(f"The tunnel address did not resolve: {last}")


def tunnel_command(http2=True):
    command = [CLOUDFLARED, "tunnel", "--url", "http://127.0.0.1:8644"]
    if http2:
        command = [CLOUDFLARED, "tunnel", "--protocol", "http2", "--url", "http://127.0.0.1:8644"]
    return command


def _rejected_protocol(text):
    lowered = text.lower()
    return "flag provided but not defined: -protocol" in lowered or "unknown flag: --protocol" in lowered


def open_tunnel(announce=True):
    stop_recorded_tunnel()
    tunnel = None
    http2 = True
    said_reject = False
    for attempt in range(5):
        if tunnel and tunnel.poll() is None:
            tunnel.terminate()
            try:
                tunnel.wait(timeout=5)
            except subprocess.TimeoutExpired:
                tunnel.kill()
        tunnel_log = open(LOGS / "tunnel.log", "w")
        tunnel = subprocess.Popen(
            tunnel_command(http2),
            cwd=ROOT,
            stdout=tunnel_log,
            stderr=subprocess.STDOUT,
            start_new_session=True,
        )
        url = ""
        text = ""
        deadline = time.time() + 15
        while time.time() < deadline and tunnel.poll() is None and not url:
            time.sleep(0.5)
            text = (LOGS / "tunnel.log").read_text(errors="replace")
            for token in text.split():
                if token.startswith("https://") and "trycloudflare.com" in token:
                    url = token.rstrip("|")
        if not url:
            text = (LOGS / "tunnel.log").read_text(errors="replace")
        if http2 and _rejected_protocol(text):
            http2 = False
            if not said_reject:
                print("cloudflared rejected --protocol http2; leaving it out")
                said_reject = True
            continue
        if url:
            return tunnel, url
        if announce:
            if "failed to parse quick Tunnel ID" in text:
                print(f"tunnel attempt {attempt + 1} failed to parse its id")
            else:
                print(f"tunnel attempt {attempt + 1} did not return an address")
    return tunnel, ""


def probe(url):
    def get(path):
        req = urllib.request.Request(url + path, headers={"User-Agent": "the-long-way/1.0"})
        try:
            with urllib.request.urlopen(req, timeout=20) as response:
                return response.status
        except urllib.error.HTTPError as err:
            return err.code

    page = get("/")
    health = get("/api/health")
    data = json.dumps({"rideId": "probe"}).encode()
    req = urllib.request.Request(
        url + "/api/grok/intake/probe",
        data=data,
        method="POST",
        headers={"Content-Type": "application/json", "User-Agent": "the-long-way/1.0"},
    )
    try:
        with urllib.request.urlopen(req, timeout=20) as response:
            callback = response.status
    except urllib.error.HTTPError as err:
        callback = err.code
    print(f"public / {page}")
    print(f"public /api/health {health}")
    print(f"public callback {callback}")
    if page != 404 or health != 404 or callback != 403:
        raise SystemExit("The public address is not limited to the Grok callbacks.")


def wait_probe_405(url):
    """True once the public callback answers GET with 405."""
    deadline = time.time() + 30
    target = url.rstrip("/") + "/api/grok/intake/probe"
    while time.time() < deadline:
        request = urllib.request.Request(target, method="GET", headers={"User-Agent": "the-long-way/1.0"})
        try:
            with urllib.request.urlopen(request, timeout=5) as response:
                if response.status == 405:
                    return True
        except urllib.error.HTTPError as err:
            if err.code == 405:
                return True
        except urllib.error.URLError:
            pass
        time.sleep(0.4)
    return False


def heal_tunnel():
    """Same steps as --tunnel. Keep the new process only when the probe answers 405."""
    LOGS.mkdir(exist_ok=True)
    stop_recorded_tunnel()
    tunnel, url = open_tunnel(announce=False)
    if not tunnel or not url:
        if tunnel is not None and tunnel.poll() is None:
            tunnel.terminate()
        raise RuntimeError("The tunnel did not start.")
    record_pids({"tunnel": tunnel.pid})
    write_public(url)
    try:
        wait_resolve(url)
    except SystemExit as exc:
        raise RuntimeError(str(exc)) from None
    if not wait_probe_405(url):
        raise RuntimeError("The probe did not answer 405.")
    return url


def replace_tunnel():
    """Replace only the tunnel. Both apps keep running."""
    LOGS.mkdir(exist_ok=True)
    stop_recorded_tunnel()
    tunnel, url = open_tunnel()
    if not tunnel or not url:
        print((LOGS / "tunnel.log").read_text(errors="replace")[-500:])
        raise SystemExit("The tunnel did not start.")
    write_public(url)
    wait_resolve(url)
    probe(url)
    record_pids({"tunnel": tunnel.pid})
    print(f"Public {url}")


def supervise(work):
    """Run work(started). On any failure, stop every process work appended."""
    started = []
    try:
        work(started)
    except BaseException:
        stop(started)
        raise
    return started


def phone_off():
    """Turn off the two app proxies. Leave the callback tunnel alone. Never reset."""
    ports = ("443", "8443")
    for port in ports:
        result = subprocess.run(["tailscale", "serve", f"--https={port}", "off"])
        if result.returncode != 0:
            raise SystemExit(f"Tailscale serve did not turn off port {port}.")


def tailscale_self():
    result = subprocess.run(["tailscale", "status", "--json"], text=True, capture_output=True)
    if result.returncode != 0 or not result.stdout.strip():
        raise SystemExit("Tailscale is not running.")
    try:
        data = json.loads(result.stdout)
    except json.JSONDecodeError:
        raise SystemExit("Tailscale is not running.")
    if data.get("BackendState") != "Running":
        raise SystemExit("Tailscale is not running.")
    if not data.get("CertDomains"):
        raise SystemExit("Tailscale has no certificate name.")
    dns = ((data.get("Self") or {}).get("DNSName") or "").strip()
    name = dns[:-1] if dns.endswith(".") else dns
    if not name:
        raise SystemExit("Tailscale has no name.")
    return name


def _https_status(name, port):
    host = name if port == 443 else f"{name}:{port}"
    try:
        ip = socket.getaddrinfo(name, port, socket.AF_INET)[0][4][0]
    except socket.gaierror:
        found = subprocess.run(["tailscale", "ip", "-4"], text=True, capture_output=True)
        ip = (found.stdout or "").strip().splitlines()
        ip = ip[0] if found.returncode == 0 and ip else ""
    if not ip:
        return 0
    context = ssl.create_default_context()
    try:
        with socket.create_connection((ip, port), timeout=10) as raw:
            with context.wrap_socket(raw, server_hostname=name) as tls:
                tls.sendall(
                    (
                        f"GET /api/health HTTP/1.1\r\n"
                        f"Host: {host}\r\n"
                        f"User-Agent: the-long-way/1.0\r\n"
                        f"Connection: close\r\n\r\n"
                    ).encode()
                )
                data = b""
                while b"\r\n" not in data:
                    chunk = tls.recv(256)
                    if not chunk:
                        break
                    data += chunk
    except (OSError, ssl.SSLError):
        return 0
    parts = data.split(b"\r\n", 1)[0].split()
    if len(parts) < 2 or not parts[1].isdigit():
        return 0
    return int(parts[1])


def wait_https(name, port):
    deadline = time.time() + 15
    while time.time() < deadline:
        if _https_status(name, port) == 200:
            return True
        time.sleep(0.4)
    return False


def attach_phone(started):
    """Proxy the two apps on the tailnet and keep the Mac awake while they run."""
    name = tailscale_self()
    customer = subprocess.run(
        ["tailscale", "serve", "--bg", "--https=443", "http://127.0.0.1:8642"],
    )
    crew = subprocess.run(
        ["tailscale", "serve", "--bg", "--https=8443", "http://127.0.0.1:8643"],
    )
    if customer.returncode != 0 or crew.returncode != 0:
        phone_off()
        raise SystemExit("Tailscale serve did not start.")
    if not wait_https(name, 443) or not wait_https(name, 8443):
        phone_off()
        raise SystemExit("The phone address did not answer.")
    caffeine = subprocess.Popen(
        ["caffeinate", "-i", "-s"],
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
        start_new_session=True,
    )
    started.append(caffeine)
    return name, caffeine.pid


def record_pids(extra):
    LOGS.mkdir(exist_ok=True)
    previous = {}
    if PIDS.exists():
        try:
            previous = json.loads(PIDS.read_text())
        except json.JSONDecodeError:
            previous = {}
    previous.update(extra)
    PIDS.write_text(json.dumps(previous))


def print_phone(name):
    print(f"https://{name}/phone")
    print(f"https://{name}/*")


def seed_practice_cache(target):
    """Copy cached roads into the practice ledger so a ride does not wait on the network."""
    import sqlite3

    previous = os.environ.get("LEDGER_PATH")
    os.environ["LEDGER_PATH"] = str(target)
    from ledger import init as init_ledger
    init_ledger()
    if previous is None:
        os.environ.pop("LEDGER_PATH", None)
    else:
        os.environ["LEDGER_PATH"] = previous
    main = ROOT / "data" / "ledger.sqlite"
    if not main.exists():
        return
    src = sqlite3.connect(main)
    dst = sqlite3.connect(target)
    try:
        rows = src.execute("SELECT key, service, body, saved_at FROM route_cache").fetchall()
    except sqlite3.Error:
        rows = []
    if rows:
        dst.executemany(
            "INSERT OR REPLACE INTO route_cache (key, service, body, saved_at) VALUES (?, ?, ?, ?)",
            rows,
        )
        dst.commit()
    src.close()
    dst.close()


def practice(phone=False):
    """Both apps, a local pretend Grok, and a ledger that is emptied each start."""
    require_free(8642)
    require_free(8643)
    require_free(8644)
    pretend_port = 8900
    require_free(pretend_port)
    data = ROOT / "data"
    data.mkdir(exist_ok=True)
    for suffix in ("", "-wal", "-shm"):
        path = data / f"practice.sqlite{suffix}"
        if path.exists():
            path.unlink()
    env = {
        "PATH": os.environ.get("PATH", ""),
        "HOME": os.environ.get("HOME", ""),
        "PRACTICE": "1",
        "LEDGER_PATH": str(data / "practice.sqlite"),
        "CUSTOMER_PORT": "8642",
        "CREW_PORT": "8643",
        "CREW_PUBLIC_PORT": "8644",
        "PUBLIC_BASE_URL": "http://127.0.0.1:8644",
        "GROK_INTAKE_WEBHOOK_URL": f"http://127.0.0.1:{pretend_port}/plan",
        "GROK_INTAKE_BEARER": "practice",
        "GROK_DISPATCH_WEBHOOK_URL": f"http://127.0.0.1:{pretend_port}/dispatch",
        "GROK_DISPATCH_BEARER": "practice",
        "PHOTON_OFFLINE": "1",
    }
    seed_practice_cache(data / "practice.sqlite")
    LOGS.mkdir(exist_ok=True)
    customer_log = open(LOGS / "customer.log", "w")
    crew_log = open(LOGS / "crew.log", "w")
    found = {}

    def work(started):
        grok = subprocess.Popen(
            [sys.executable, "-u", "-c", f"import pretend; pretend.serve({pretend_port})"],
            cwd=ROOT,
            env=env,
            stdout=open(LOGS / "pretend.log", "w"),
            stderr=subprocess.STDOUT,
            start_new_session=True,
        )
        started.append(grok)
        customer = subprocess.Popen(
            [sys.executable, "-u", "customer.py"],
            cwd=ROOT,
            env=env,
            stdout=customer_log,
            stderr=subprocess.STDOUT,
            start_new_session=True,
        )
        started.append(customer)
        crew = subprocess.Popen(
            [sys.executable, "-u", "crew.py"],
            cwd=ROOT,
            env=env,
            stdout=crew_log,
            stderr=subprocess.STDOUT,
            start_new_session=True,
        )
        started.append(crew)
        if not wait_ready("http://127.0.0.1:8642/api/health", {200}):
            raise SystemExit("The customer app did not answer on port 8642.")
        if not wait_ready("http://127.0.0.1:8643/api/health", {200}):
            raise SystemExit("The crew app did not answer on port 8643.")
        if not wait_ready("http://127.0.0.1:8644/api/grok/intake/probe", {405}):
            raise SystemExit("The callback port did not answer on 8644.")
        if phone:
            name, caffeine_pid = attach_phone(started)
            record_pids({"customer": customer.pid, "crew": crew.pid, "caffeinate": caffeine_pid})
            found["name"] = name
        print("Customer http://127.0.0.1:8642")
        print("Crew http://127.0.0.1:8643")
        print(f"Pretend Grok http://127.0.0.1:{pretend_port}")
        if found.get("name"):
            print_phone(found["name"])
        signal.pause()

    try:
        supervise(work)
    except KeyboardInterrupt:
        print("stopped")


def main():
    unknown = unknown_arguments(sys.argv[1:])
    if unknown:
        print(f"Unknown argument: {unknown[0]}")
        return
    if "--phone-off" in sys.argv:
        phone_off()
        return
    phone = "--phone" in sys.argv
    if "--practice" in sys.argv:
        practice(phone=phone)
        return
    if "--tunnel" in sys.argv:
        replace_tunnel()
        return
    require_free(8642)
    require_free(8643)
    require_free(8644)
    carried = archive_ledger() if "--fresh" in sys.argv else []
    os.environ.pop("LEDGER_PATH", None)
    os.environ.pop("PUBLIC_HOST", None)
    from ledger import init

    init()
    if carried:
        restore_routes(carried)
    LOGS.mkdir(exist_ok=True)
    customer_log = open(LOGS / "customer.log", "w")
    crew_log = open(LOGS / "crew.log", "w")
    env = app_env()
    found = {}

    def work(started):
        customer = subprocess.Popen(
            [sys.executable, "-u", "customer.py"],
            cwd=ROOT,
            env=env,
            stdout=customer_log,
            stderr=subprocess.STDOUT,
            start_new_session=True,
        )
        started.append(customer)
        crew = subprocess.Popen(
            [sys.executable, "-u", "crew.py"],
            cwd=ROOT,
            env=env,
            stdout=crew_log,
            stderr=subprocess.STDOUT,
            start_new_session=True,
        )
        started.append(crew)
        tunnel, url = open_tunnel()
        if tunnel:
            started.append(tunnel)
        if not url:
            print((LOGS / "tunnel.log").read_text(errors="replace")[-500:])
            raise SystemExit("The tunnel did not start.")
        if not wait_ready("http://127.0.0.1:8642/api/health", {200}):
            raise SystemExit("The customer app did not answer on port 8642.")
        if not wait_ready("http://127.0.0.1:8643/api/health", {200}):
            raise SystemExit("The crew app did not answer on port 8643.")
        if not wait_ready("http://127.0.0.1:8644/api/grok/intake/probe", {405}):
            raise SystemExit("The callback port did not answer on 8644.")
        record = {"customer": customer.pid, "crew": crew.pid, "tunnel": tunnel.pid}
        if phone:
            name, caffeine_pid = attach_phone(started)
            found["name"] = name
            record["caffeinate"] = caffeine_pid
        PIDS.write_text(json.dumps(record))
        write_public(url)
        wait_resolve(url)
        probe(url)
        found["url"] = url

    supervise(work)
    print("Customer http://127.0.0.1:8642")
    print("Crew http://127.0.0.1:8643")
    print("Stage http://127.0.0.1:8642/stage")
    print(f"Public {found['url']}")
    if found.get("name"):
        print_phone(found["name"])


if __name__ == "__main__":
    main()
