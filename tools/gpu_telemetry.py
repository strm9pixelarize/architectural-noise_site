#!/usr/bin/env python3
"""GPU テレメトリ書き出し (ホスト側常駐)

Server Information パネル用の GPU ライブ値 (使用率 / VRAM / 温度 / 消費電力) を
nvidia-smi から 2 秒ごとに取得し、telemetry-gpu.json へ原子的に書き出す。
collector コンテナ内からは nvidia-smi を叩けないため、静的情報の
generate_info.py と同じくホスト側 systemd で動かす。

出力形式: {"gpu": {"name": str, "usage": %, "vram_used": bytes,
                   "vram_total": bytes, "temp": ℃, "power": W} | None,
           "ts": epoch}
nvidia-smi が無い / 失敗した場合は gpu=None (フロント側はカードを隠す)。
"""
import json
import os
import subprocess
import time

OUT_PATH = os.environ.get(
    "GPU_TELEMETRY_OUT",
    "/DATA/AppData/architectural-noise/html/telemetry-gpu.json",
)
INTERVAL = 2.0
QUERY = "name,utilization.gpu,memory.used,memory.total,temperature.gpu,power.draw"


def _num(text, scale=1):
    try:
        return float(text) * scale
    except (TypeError, ValueError):
        return None


def read_gpu():
    try:
        res = subprocess.run(
            ["nvidia-smi", f"--query-gpu={QUERY}", "--format=csv,noheader,nounits"],
            capture_output=True, text=True, timeout=5,
        )
        if res.returncode != 0 or not res.stdout.strip():
            return None
        parts = [p.strip() for p in res.stdout.strip().splitlines()[0].split(",")]
        if len(parts) < 6:
            return None
        name, util, used, total, temp, power = parts[:6]
        mib = 1024 * 1024
        return {
            "name": name,
            "usage": _num(util),
            "vram_used": _num(used, mib),
            "vram_total": _num(total, mib),
            "temp": _num(temp),
            "power": _num(power),
        }
    except Exception:
        return None


def main():
    while True:
        payload = {"gpu": read_gpu(), "ts": time.time()}
        tmp = OUT_PATH + ".tmp"
        try:
            with open(tmp, "w") as f:
                json.dump(payload, f)
            os.replace(tmp, OUT_PATH)
        except OSError:
            pass
        time.sleep(INTERVAL)


if __name__ == "__main__":
    main()
