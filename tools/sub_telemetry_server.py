# sub_telemetry_server.py
# サブサーバー側で /proc を読んで、本家サイトのテレメトリと同じ形式の
# JSON を HTTP で返す小さなサーバー (Python 標準ライブラリのみ)。
#
#   GET /telemetry.json  … 本家 telemetry_collector.py と同じ形式のライブ値
#   GET /info.json       … fastfetch 形式の静的情報 (サイトの renderServerInfo が読む部分だけ)
#
# 本家ホストの telemetry_collector.py が TELEMETRY_SUB_URL 経由でこれを取得し、
# telemetry-sub.json / info-sub.json としてサイトに書き出す。
#
# 配置と起動 (.201 側):
#   /DATA/AppData/sub-telemetry/sub_telemetry_server.py に置いて、
#   ops/sub-telemetry.service を systemd に登録する (パスは環境に合わせて調整可)。
# ポートは環境変数 SUB_TELEMETRY_PORT (既定 23752)、bind は SUB_TELEMETRY_HOST
# (既定 0.0.0.0)。LAN 内からの取得だけを想定し、公開はしないこと。
import fcntl
import json
import os
import platform
import re
import shutil
import socket
import struct
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

HOST = os.environ.get("SUB_TELEMETRY_HOST", "0.0.0.0")
PORT = int(os.environ.get("SUB_TELEMETRY_PORT", "23752"))
PROC = "/proc"


def read_cpu_times():
    with open(os.path.join(PROC, "stat")) as f:
        for line in f:
            if line.startswith("cpu "):
                parts = [int(x) for x in line.split()[1:]]
                idle = parts[3] + parts[4]  # idle + iowait
                total = sum(parts)
                return idle, total
    raise RuntimeError("cpu line not found in stat")


def read_mem():
    info = {}
    with open(os.path.join(PROC, "meminfo")) as f:
        for line in f:
            key, _, rest = line.partition(":")
            if key in ("MemTotal", "MemAvailable", "SwapTotal", "SwapFree"):
                info[key] = int(rest.split()[0]) * 1024  # kB -> bytes
    total = info["MemTotal"]
    used = total - info["MemAvailable"]
    return used, total, info.get("SwapTotal", 0), max(0, info.get("SwapTotal", 0) - info.get("SwapFree", 0))


def default_interface():
    try:
        with open(os.path.join(PROC, "net", "route")) as f:
            lines = f.read().splitlines()[1:]
        for line in lines:
            fields = line.split()
            if fields[1] == "00000000":
                return fields[0]
    except Exception:
        pass
    return None


def read_net(iface):
    with open(os.path.join(PROC, "net", "dev")) as f:
        for line in f:
            if ":" not in line:
                continue
            name, _, rest = line.partition(":")
            if name.strip() == iface:
                vals = [int(x) for x in rest.split()]
                return vals[0], vals[8]  # rx bytes, tx bytes
    raise RuntimeError(f"interface {iface} not found")


def iface_ipv4(iface):
    if not iface:
        return None
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        return socket.inet_ntoa(
            fcntl.ioctl(s.fileno(), 0x8915, struct.pack("256s", iface.encode()[:15]))[20:24]
        )
    except Exception:
        return None
    finally:
        s.close()


class Sampler:
    """CPU使用率とネットワーク速度は前回サンプルとの差分で計算する。"""

    def __init__(self):
        self.iface = default_interface()
        self.prev_idle, self.prev_total = read_cpu_times()
        self.prev_rx, self.prev_tx = read_net(self.iface) if self.iface else (0, 0)
        self.prev_t = time.monotonic()

    def sample(self):
        now = time.monotonic()
        dt = max(now - self.prev_t, 0.001)

        idle, total = read_cpu_times()
        d_total = total - self.prev_total
        d_idle = idle - self.prev_idle
        cpu_usage = 0.0 if d_total <= 0 else (1.0 - d_idle / d_total) * 100.0
        self.prev_idle, self.prev_total = idle, total

        if self.iface:
            try:
                rx, tx = read_net(self.iface)
                rx_sec = max(0.0, (rx - self.prev_rx) / dt)
                tx_sec = max(0.0, (tx - self.prev_tx) / dt)
                self.prev_rx, self.prev_tx = rx, tx
            except Exception:
                rx_sec = tx_sec = 0.0
        else:
            rx_sec = tx_sec = 0.0
        self.prev_t = now

        mem_used, mem_total, _, _ = read_mem()
        disk = shutil.disk_usage("/")

        return {
            "cpu": {"cpu": {"usage": round(cpu_usage, 1)}},
            "memory": {"memory": {"used": mem_used, "total": mem_total}},
            "network": {"network": {"rx_sec": rx_sec, "tx_sec": tx_sec}},
            "disk": {"drive": {"used": disk.used, "size": disk.total}},
            "ts": time.time(),
        }


def read_os_release():
    data = {}
    try:
        with open("/etc/os-release") as f:
            for line in f:
                if "=" in line:
                    key, _, val = line.partition("=")
                    data[key.strip()] = val.strip().strip('"')
    except Exception:
        pass
    return data


def read_dmi(name):
    try:
        with open(f"/sys/devices/virtual/dmi/id/{name}") as f:
            return f.read().strip()
    except Exception:
        return ""


def cpu_info():
    model = ""
    mhz = None
    cores_pairs = set()
    phys = core = None
    with open(os.path.join(PROC, "cpuinfo")) as f:
        for line in f:
            if line.startswith("model name"):
                model = line.partition(":")[2].strip()
            elif line.startswith("cpu MHz"):
                try:
                    mhz = float(line.partition(":")[2].strip())
                except ValueError:
                    pass
            elif line.startswith("physical id"):
                phys = line.partition(":")[2].strip()
            elif line.startswith("core id"):
                core = line.partition(":")[2].strip()
                if phys is not None:
                    cores_pairs.add((phys, core))
    logical = os.cpu_count() or 0
    physical = len(cores_pairs) if cores_pairs else logical
    result = {"cpu": model, "cores": {"physical": physical, "logical": logical}, "march": platform.machine()}
    m = re.search(r"@\s*([0-9.]+)\s*GHz", model)
    if m:
        result["frequency"] = {"base": int(float(m.group(1)) * 1000)}
    elif mhz:
        result["frequency"] = {"base": int(mhz)}
    return result


def root_filesystem():
    try:
        with open(os.path.join(PROC, "mounts")) as f:
            for line in f:
                fields = line.split()
                if len(fields) >= 3 and fields[1] == "/":
                    return fields[2]
    except Exception:
        pass
    return ""


def build_info():
    osr = read_os_release()
    _, mem_total, swap_total, swap_used = read_mem()
    iface = default_interface()
    uname = platform.uname()
    return {
        "os": {
            "name": osr.get("NAME", ""),
            "version": osr.get("VERSION", ""),
            "prettyName": osr.get("PRETTY_NAME", ""),
        },
        "kernel": {"release": uname.release, "architecture": uname.machine},
        "host": {"vendor": read_dmi("sys_vendor"), "name": read_dmi("product_name")},
        "cpu": cpu_info(),
        "memory": {"total": mem_total},
        "swap": [{"total": swap_total, "used": swap_used}],
        "localip": [{"name": iface or "", "ipv4": iface_ipv4(iface) or ""}],
        "disk": [{"mountpoint": "/", "filesystem": root_filesystem()}],
    }


SAMPLER = Sampler()
INFO_CACHE = {"data": None, "at": 0.0}


def get_info():
    now = time.monotonic()
    if INFO_CACHE["data"] is None or now - INFO_CACHE["at"] > 300:
        INFO_CACHE["data"] = build_info()
        INFO_CACHE["at"] = now
    return INFO_CACHE["data"]


class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        try:
            if self.path == "/telemetry.json":
                payload = SAMPLER.sample()
            elif self.path == "/info.json":
                payload = get_info()
            else:
                self.send_response(404)
                self.send_header("Content-Type", "text/plain")
                self.end_headers()
                self.wfile.write(b"not found\n")
                return
            body = json.dumps(payload).encode()
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Cache-Control", "no-store")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
        except Exception as e:
            self.send_response(500)
            self.end_headers()
            self.wfile.write(f"error: {e}\n".encode())

    def log_message(self, fmt, *args):
        pass


if __name__ == "__main__":
    server = ThreadingHTTPServer((HOST, PORT), Handler)
    print(f"[sub-telemetry] listening on {HOST}:{PORT} iface={SAMPLER.iface}", flush=True)
    server.serve_forever()
