function renderServerInfo() {
    if (!configServerInfo) return;

    if (configServerInfo.os?.version) {
        safeSetText('info-os-version', configServerInfo.os.version);
    }
    if (configServerInfo.kernel) {
        safeSetText('info-kernel-spec', `${configServerInfo.kernel.release || '--'} (${configServerInfo.kernel.architecture || '--'})`);
    }
    if (configServerInfo.host) {
        safeSetText('info-host-family', `${configServerInfo.host.vendor || ''} ${configServerInfo.host.name || '--'}`.trim());
    }

    if (configServerInfo.cpu?.cpu) {
        safeSetText('info-cpu-model', configServerInfo.cpu.cpu);
        const cores = configServerInfo.cpu.cores;
        if (cores) {
            safeSetText('detail-cpu-cores', `${cores.physical || '--'} Physical / ${cores.logical || '--'} Logical`);
        }
        if (configServerInfo.cpu.frequency?.base) {
            safeSetText('detail-cpu-freq', `${configServerInfo.cpu.frequency.base} MHz`);
        }
        if (configServerInfo.cpu.march) {
            safeSetText('detail-cpu-arch', configServerInfo.cpu.march);
        }
    }

    if (configServerInfo.memory?.total) {
        safeSetText('info-mem-spec', `Total ${formatBytes(configServerInfo.memory.total)}`);
        safeSetText('detail-mem-total', formatBytes(configServerInfo.memory.total));
    }
    if (Array.isArray(configServerInfo.swap) && configServerInfo.swap[0]) {
        const sw = configServerInfo.swap[0];
        safeSetText('detail-swap-spec', `${formatBytes(sw.used)} / ${formatBytes(sw.total)}`);
    }

    if (Array.isArray(configServerInfo.localip) && configServerInfo.localip[0]) {
        const net = configServerInfo.localip[0];
        safeSetText('info-host-spec', net.name || '--');
        safeSetText('detail-net-iface', net.name || '--');
        safeSetText('detail-net-ip', net.ipv4 || '--');
    }

    if (Array.isArray(configServerInfo.disk) && configServerInfo.disk[0]) {
        const d = configServerInfo.disk[0];
        safeSetText('info-gpu-spec', d.mountpoint || '/');
        safeSetText('detail-disk-mount', d.mountpoint || '/');
        safeSetText('detail-disk-fs', d.filesystem || '--');
    }
}

function formatBytes(bytes, decimals = 1) {
    if (!bytes || bytes === 0) return '0 B';
    const k = 1024;
    const dm = decimals < 0 ? 0 : decimals;
    const sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(dm)) + ' ' + sizes[i];
}

function formatSpeed(bytesPerSec) {
    if (!bytesPerSec || bytesPerSec === 0) return '0 B/s';
    return formatBytes(bytesPerSec) + '/s';
}

// テレメトリ履歴グラフ（直近60点 = 2秒間隔で約2分）
const TELEMETRY_HISTORY_MAX = 60;
const telemetryHistory = { cpu: [], mem: [] };

function pushTelemetryHistory(cpuVal, memVal) {
    if (typeof cpuVal === 'number' && isFinite(cpuVal)) {
        telemetryHistory.cpu.push(cpuVal);
        if (telemetryHistory.cpu.length > TELEMETRY_HISTORY_MAX) telemetryHistory.cpu.shift();
    }
    if (typeof memVal === 'number' && isFinite(memVal)) {
        telemetryHistory.mem.push(memVal);
        if (telemetryHistory.mem.length > TELEMETRY_HISTORY_MAX) telemetryHistory.mem.shift();
    }
    drawTelemetryChart();
}

function drawTelemetryChart() {
    const canvas = document.getElementById('telemetry-chart');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Retina 対応: 表示サイズに合わせて内部解像度を合わせる
    const dpr = window.devicePixelRatio || 1;
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (w === 0 || h === 0) return;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    // グリッド（25%刻み、0〜100%固定）
    ctx.strokeStyle = 'rgba(100, 116, 139, 0.18)';
    ctx.lineWidth = 1;
    for (let i = 1; i <= 3; i++) {
        const y = (h / 4) * i;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
        ctx.stroke();
    }

    const drawSeries = (values, color, fill) => {
        if (values.length < 2) return;
        const stepX = w / (TELEMETRY_HISTORY_MAX - 1);
        const offsetX = w - stepX * (values.length - 1);
        ctx.beginPath();
        values.forEach((v, i) => {
            const x = offsetX + stepX * i;
            const y = h - (Math.max(0, Math.min(100, v)) / 100) * h;
            if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        });
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.8;
        ctx.stroke();
        // 面の塗り
        const lastX = offsetX + stepX * (values.length - 1);
        ctx.lineTo(lastX, h);
        ctx.lineTo(offsetX, h);
        ctx.closePath();
        ctx.fillStyle = fill;
        ctx.fill();
    };

    drawSeries(telemetryHistory.mem, '#0ea5e9', 'rgba(14, 165, 233, 0.10)');
    drawSeries(telemetryHistory.cpu, '#fca73f', 'rgba(252, 167, 63, 0.15)');

    if (telemetryHistory.cpu.length < 2 && telemetryHistory.mem.length < 2) {
        ctx.fillStyle = 'rgba(100, 116, 139, 0.7)';
        ctx.font = '10px "JetBrains Mono", monospace';
        ctx.fillText('collecting data...', 6, h - 6);
    }
}

// テレメトリ受信データの表示反映 (収集係が書く telemetry.json を読む)
function updateTelemetryUI(data) {
    try {
        if (data.cpu?.cpu?.usage !== undefined) {
            const cpuUsage = data.cpu.cpu.usage.toFixed(1);
            safeSetText('metric-cpu', `${cpuUsage}%`);
        }

        if (data.memory?.memory) {
            const mem = data.memory.memory;
            const used = formatBytes(mem.used);
            const pct = ((mem.used / mem.total) * 100).toFixed(0);
            safeSetText('metric-ram', `${used} (${pct}%)`);
        }

        if (data.network?.network) {
            const net = data.network.network;
            const rx = formatSpeed(net.rx_sec);
            const tx = formatSpeed(net.tx_sec);
            safeSetText('metric-net', `↓${rx} ↑${tx}`);
        }

        if (data.disk?.drive) {
            const disk = data.disk.drive;
            const used = formatBytes(disk.used);
            const total = formatBytes(disk.size);
            safeSetText('metric-disk', `${used} / ${total}`);
        }

        const cpuVal = data.cpu?.cpu?.usage;
        const memVal = data.memory?.memory
            ? (data.memory.memory.used / data.memory.memory.total) * 100
            : undefined;
        pushTelemetryHistory(cpuVal, memVal);

    } catch (e) {
        console.warn('[Telemetry Error]', e);
    }
}


// GPU テレメトリの表示反映 (telemetry-gpu.json)
// データが無い / gpu が null の間はカード自体を隠す
function updateGpuUI(data) {
    const card = document.getElementById('gpu-card');
    if (!card) return;
    const gpu = data?.gpu;
    if (!gpu) {
        card.classList.add('hidden');
        return;
    }
    card.classList.remove('hidden');
    if (gpu.name) safeSetText('info-gpu-name', gpu.name);
    if (typeof gpu.usage === 'number') safeSetText('metric-gpu', `${gpu.usage.toFixed(1)}%`);
    if (gpu.vram_used != null && gpu.vram_total) {
        safeSetText('detail-gpu-vram', `${formatBytes(gpu.vram_used)} / ${formatBytes(gpu.vram_total)}`);
    }
    if (typeof gpu.temp === 'number') safeSetText('detail-gpu-temp', `${Math.round(gpu.temp)}°C`);
    if (typeof gpu.power === 'number') safeSetText('detail-gpu-power', `${gpu.power.toFixed(0)} W`);
}

// テレメトリ取得の開始: 収集係が2秒ごとに書き出す JSON を2秒ごとに読みに行く
function startTelemetry() {
    stopTelemetry();
    initTelemetryTarget();

    telemetryHistory.cpu.length = 0;
    telemetryHistory.mem.length = 0;

    const fetchTelemetry = async () => {
        try {
            const res = await fetch(telemetryTarget === 'sub' ? '/telemetry-sub.json' : '/telemetry.json', { cache: 'no-store' });
            if (!res.ok) return;
            updateTelemetryUI(await res.json());
        } catch (e) {
            // ファイルがまだ無い・一時的な失敗は無視して次回に任せる
        }
        // GPU はメインサーバーのみ (ホスト側の gpu_telemetry.py が書き出す)
        if (telemetryTarget === 'main') {
            try {
                const res = await fetch('/telemetry-gpu.json', { cache: 'no-store' });
                if (res.ok) updateGpuUI(await res.json());
            } catch (e) {}
        }
    };
    fetchTelemetry();
    telemetryTimer = setInterval(fetchTelemetry, 2000);
}

// テレメトリ取得の停止
function stopTelemetry() {
    if (telemetryTimer) {
        clearInterval(telemetryTimer);
        telemetryTimer = null;
    }
}


// テレメトリ表示対象の切替 (メインサーバー / サブサーバー)
// 静的情報はメイン分が SSI で埋め込まれた configServerInfo、サブ分は
// 収集係が書き出す /info-sub.json を切り替えて renderServerInfo し直す。
let telemetryTarget = 'main';
let telemetryTargetReady = false;
let mainServerInfoCache = null;
let subServerInfoCache = null;

function initTelemetryTarget() {
    if (telemetryTargetReady) return;
    telemetryTargetReady = true;
    // PJAX でドロワーが差し替わっても効くよう委譲で受ける
    document.addEventListener('click', (e) => {
        const btn = e.target.closest && e.target.closest('[data-tele-target]');
        if (btn) setTelemetryTarget(btn.dataset.teleTarget);
    });
    // PJAX で戻ってきたドロワーにも選択状態を反映する
    document.addEventListener('an-pjax', () => {
        document.querySelectorAll('[data-tele-target]').forEach(btn => {
            btn.classList.toggle('tele-target-active', btn.dataset.teleTarget === telemetryTarget);
        });
    });
    let saved = 'main';
    try { saved = localStorage.getItem('an-telemetry-target') || 'main'; } catch (e) {}
    if (saved === 'sub') setTelemetryTarget('sub');
}

async function setTelemetryTarget(target) {
    telemetryTarget = target === 'sub' ? 'sub' : 'main';
    try { localStorage.setItem('an-telemetry-target', telemetryTarget); } catch (e) {}
    document.querySelectorAll('[data-tele-target]').forEach(btn => {
        btn.classList.toggle('tele-target-active', btn.dataset.teleTarget === telemetryTarget);
    });
    if (mainServerInfoCache === null && configServerInfo) mainServerInfoCache = configServerInfo;
    if (telemetryTarget === 'sub') {
        const gpuCard = document.getElementById('gpu-card');
        if (gpuCard) gpuCard.classList.add('hidden');
        if (!subServerInfoCache) {
            try {
                const res = await fetch('/info-sub.json', { cache: 'no-store' });
                if (res.ok) subServerInfoCache = await res.json();
            } catch (e) {}
        }
        if (subServerInfoCache) {
            configServerInfo = subServerInfoCache;
            renderServerInfo();
        }
    } else if (mainServerInfoCache) {
        configServerInfo = mainServerInfoCache;
        renderServerInfo();
    }
    // ポーリング中なら取得先も切り替える (startTelemetry が履歴もリセットする)
    if (telemetryTimer) startTelemetry();
}
