// ===== 隠しテーマ (コマンドパレット) =====
// パレットで "blue-archive" など (下のエイリアス表記ゆれ込み) と入力すると青基調テーマに切り替わる。
// テーマは localStorage に保存され、script.js を読む全ページで維持される。
const THEME_STORAGE_KEY = 'an-site-theme';
const THEME_BLUE_ARCHIVE = 'blue-archive';
// コマンドの表記ゆれ吸収: 空白・ハイフン・アンダースコアを除去し小文字化してから照合する
function normalizeThemeCommand(q) {
    return (q || '').trim().toLowerCase().replace(/[\s\-_]/g, '');
}
const THEME_COMMAND_ALIASES = ['bluearchive', 'ブルーアーカイブ', 'ブルアーカイブ', 'ブルアカ', 'ぶるあか'];
const THEME_RESET_ALIASES = ['reset', 'リセット', 'りせっと', 'default', 'もとに戻す'];

function applySiteTheme(theme) {
    if (!document.body) return;
    const isBlueArchive = theme === THEME_BLUE_ARCHIVE;
    document.body.classList.toggle('theme-blue-archive', isBlueArchive);
    document.documentElement.classList.toggle('theme-blue-archive', isBlueArchive);
    // ロゴ画像 (img.site-logo) はテーマに合わせて青版と通常版を切り替える
    document.querySelectorAll('img.site-logo').forEach(img => {
        if (!img.dataset.logoDefault) img.dataset.logoDefault = img.getAttribute('src');
        img.src = (isBlueArchive && img.dataset.logoBlue) ? img.dataset.logoBlue : img.dataset.logoDefault;
    });
    // ファビコン (link.site-favicon) もテーマに合わせて切り替える
    document.querySelectorAll('link.site-favicon').forEach(link => {
        if (!link.dataset.faviconDefault) link.dataset.faviconDefault = link.getAttribute('href');
        link.href = (isBlueArchive && link.dataset.faviconBlue) ? link.dataset.faviconBlue : link.dataset.faviconDefault;
    });
    updateWaterSurface(isBlueArchive);
}

// ===== blue-archive テーマ用: 水面 (WebGL コースティクス / Canvas フォールバック) =====
// テーマONのときだけ画面背面に固定Canvasを敷く。
// 本命は WebGL のコースティクス (プールの底のような光の網目) で、
// 解像度は端末の画素密度 (上限1.5倍) まで上げる。
// WebGL が使えない環境では Canvas 2D の簡易水面に落とす。
// どちらも約30fpsに制限し、タブが裏に回ったら描画を止める。
// prefers-reduced-motion では動かさない (style.css の静止グラデーションになる)。
let waterCanvas = null;
let waterMode = null; // 'gl' | '2d'
let waterGl = null;
let waterGlURes = null;
let waterGlUTime = null;
let waterCtx = null;
let waterRafId = null;
let waterLastDraw = 0;
let waterLastRaw = 0;
let waterElapsed = 0;
let waterScale = null; // GL描画の解像度倍率 (適応制御で下がることがある)
let waterFrameCount = 0;
let waterFrameTimeSum = 0;
let waterResizeTimer = null;
let waterFramesDrawn = 0; // 実描画したフレーム数 (診断用)
let waterMaxHeight = 0; // アドレスバーを除いた最大の高さ (バッファはこの高さで固定する)
let themeDesks = [];
let themeDesksWrap = null;
// 右下の木の机 (真上視点・椅子なし・天板はまっさら)。水面Canvasの上に重ねる固定レイヤー
const THEME_DESK_SVG = '<svg viewBox="0 0 300 240" width="100%" aria-hidden="true"><defs><linearGradient id="desk-wood" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#cf9550"/><stop offset="0.55" stop-color="#bb7f36"/><stop offset="1" stop-color="#a26a28"/></linearGradient><linearGradient id="desk-sheen" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffffff" stop-opacity="0.22"/><stop offset="0.45" stop-color="#ffffff" stop-opacity="0.03"/><stop offset="1" stop-color="#ffffff" stop-opacity="0"/></linearGradient><radialGradient id="desk-knot" cx="0.5" cy="0.5" r="0.5"><stop offset="0" stop-color="#6e4413" stop-opacity="0.85"/><stop offset="0.45" stop-color="#8a5a1d" stop-opacity="0.5"/><stop offset="1" stop-color="#8a5a1d" stop-opacity="0"/></radialGradient><filter id="desk-tex" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="0.012 0.22" numOctaves="3" seed="7" result="n"/><feColorMatrix in="n" type="matrix" values="0 0 0 0 0.23 0 0 0 0 0.13 0 0 0 0 0.02 0.9 0.9 0.9 0 -0.9"/></filter><filter id="desk-soft" x="-40%" y="-40%" width="180%" height="180%"><feGaussianBlur stdDeviation="6"/></filter><clipPath id="desk-clip"><rect x="40" y="40" width="196" height="128" rx="10"/></clipPath></defs><rect x="52" y="66" width="196" height="128" rx="12" fill="rgba(8,47,73,0.28)" filter="url(#desk-soft)"/><g fill="#ccd1d6" stroke="#8a9199" stroke-width="1.5"><circle cx="44" cy="44" r="6"/><circle cx="232" cy="44" r="6"/><circle cx="44" cy="164" r="6"/><circle cx="232" cy="164" r="6"/></g><rect x="40" y="40" width="196" height="128" rx="10" fill="url(#desk-wood)"/><g clip-path="url(#desk-clip)"><rect x="40" y="40" width="196" height="128" filter="url(#desk-tex)" opacity="0.55"/><ellipse cx="88" cy="98" rx="17" ry="8" fill="url(#desk-knot)"/><ellipse cx="196" cy="66" rx="12" ry="6" fill="url(#desk-knot)" opacity="0.7"/><ellipse cx="150" cy="140" rx="13" ry="6" fill="url(#desk-knot)" opacity="0.55"/><path d="M40 92 C 100 84, 170 100, 236 90" stroke="rgba(255,235,200,0.20)" stroke-width="5" fill="none"/><rect x="40" y="40" width="196" height="128" fill="url(#desk-sheen)"/></g><rect x="40" y="40" width="196" height="128" rx="10" fill="none" stroke="rgba(80,45,8,0.55)" stroke-width="2.5"/><rect x="50" y="50" width="176" height="108" rx="7" fill="none" stroke="rgba(80,45,8,0.22)" stroke-width="2"/></svg>';

function ensureThemeDesks() {
    if (themeDesks.length) return;
    // 机は 100lvh の固定ラッパーの中に入れる。ラッパーの箱はアドレスバーで
    // 変形しないので、机の位置が上下に動かなくなる (水面Canvasと同じ対策)
    const wrap = document.createElement('div');
    wrap.id = 'theme-desks';
    wrap.style.display = 'none';
    for (let i = 1; i <= 3; i++) {
        const d = document.createElement('div');
        d.className = 'theme-desk theme-desk-' + i;
        d.innerHTML = THEME_DESK_SVG;
        wrap.appendChild(d);
        themeDesks.push(d);
    }
    document.body.appendChild(wrap);
    themeDesksWrap = wrap;
}
let waterBlobs = [];

const WATER_VERTEX_SHADER = 'attribute vec2 p; void main(){ gl_Position = vec4(p, 0.0, 1.0); }';
const WATER_FRAGMENT_SHADER = [
    'precision highp float;',
    'uniform vec2 u_res; uniform float u_time;',
    'float caust(vec2 uv, float time){',
    '  vec2 p = mod(uv * 6.28318, 6.28318) - 250.0;',
    '  vec2 i = vec2(p);',
    '  float c = 1.0;',
    '  float inten = 0.005;',
    '  for (int n = 0; n < 5; n++) {',
    '    float t = time * (1.0 - (3.5 / float(n + 1)));',
    '    i = p + vec2(cos(t - i.x) + sin(t + i.y), sin(t - i.y) + cos(t + i.x));',
    '    c += 1.0 / length(vec2(p.x / (sin(i.x + t) / inten), p.y / (cos(i.y + t) / inten)));',
    '  }',
    '  c /= 5.0; c = 1.17 - pow(c, 1.4);',
    '  return pow(abs(c), 8.0);',
    '}',
    'float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }',
    'void main(){',
    '  float gradY = gl_FragCoord.y / u_res.y;',
    '  vec2 cuv = vec2(gl_FragCoord.x, u_res.y - gl_FragCoord.y) / u_res.x * 1.35;',
    '  float t = u_time * 0.45;',
    '  float c1 = caust(cuv, t);',
    '  float c2 = caust(cuv * 1.7 + 3.1, t * 1.3);',
    '  vec3 deep = mix(vec3(0.45, 0.76, 0.94), vec3(0.58, 0.84, 0.97), gradY);',
    '  vec3 col = deep;',
    '  float floorAmt = pow(1.0 - gradY, 1.3);',
    '  vec3 tileBase = mix(vec3(0.60, 0.65, 0.60), vec3(0.70, 0.74, 0.68), gradY);',
    '  col = mix(deep, tileBase, floorAmt * 0.50);',
    '  float ts = 0.34;',
    '  vec2 tp = cuv / ts;',
    '  vec2 tf = fract(tp);',
    '  vec2 tid = floor(tp);',
    '  float rot = mod(tid.x + tid.y, 2.0);',
    '  vec2 bp = tf * 2.0;',
    '  vec2 bid = floor(bp);',
    '  vec2 bl = fract(bp);',
    '  float vert = mod(bid.x + bid.y + rot, 2.0);',
    '  float gcoord = mix(bl.y, bl.x, vert);',
    '  float grain = 0.95 + 0.05 * sin(gcoord * 26.0 + hash(tid * 3.0 + bid) * 20.0);',
    '  float boardTone = 0.93 + hash(tid * 7.0 + bid * 13.0) * 0.11;',
    '  float bseamX = smoothstep(0.0, 0.05, bl.x) * smoothstep(1.0, 0.95, bl.x);',
    '  float bseamY = smoothstep(0.0, 0.05, bl.y) * smoothstep(1.0, 0.95, bl.y);',
    '  float bseam = mix(0.88, 1.0, bseamX * bseamY);',
    '  float seamX = smoothstep(0.0, 0.03, tf.x) * smoothstep(1.0, 0.97, tf.x);',
    '  float seamY = smoothstep(0.0, 0.03, tf.y) * smoothstep(1.0, 0.97, tf.y);',
    '  float tseam = mix(0.78, 1.0, seamX * seamY);',
    '  col *= mix(1.0, grain * boardTone * bseam * tseam, floorAmt * 0.95);',
    '  col += vec3(0.55, 0.92, 1.0) * c1 * 0.20;',
    '  col += vec3(0.80, 0.98, 1.0) * c2 * 0.11;',
    '  col += vec3(1.0) * pow(c1, 3.0) * 0.05;',
    '  gl_FragColor = vec4(col, 1.0);',
    '}'
].join('\n');

function initWaterGL(canvas) {
    try {
        const gl = canvas.getContext('webgl') || canvas.getContext('experimental-webgl');
        if (!gl) return false;
        const compile = (type, src) => {
            const s = gl.createShader(type);
            gl.shaderSource(s, src);
            gl.compileShader(s);
            return gl.getShaderParameter(s, gl.COMPILE_STATUS) ? s : null;
        };
        const vs = compile(gl.VERTEX_SHADER, WATER_VERTEX_SHADER);
        const fs = compile(gl.FRAGMENT_SHADER, WATER_FRAGMENT_SHADER);
        if (!vs || !fs) return false;
        const prog = gl.createProgram();
        gl.attachShader(prog, vs);
        gl.attachShader(prog, fs);
        gl.linkProgram(prog);
        if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return false;
        gl.useProgram(prog);
        const buf = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, buf);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
        const loc = gl.getAttribLocation(prog, 'p');
        gl.enableVertexAttribArray(loc);
        gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
        waterGlURes = gl.getUniformLocation(prog, 'u_res');
        waterGlUTime = gl.getUniformLocation(prog, 'u_time');
        waterGl = gl;
        return true;
    } catch (e) {
        return false;
    }
}

function makeWaterCanvasElement() {
    const c = document.createElement('canvas');
    c.id = 'theme-water-canvas';
    c.style.cssText = 'position:fixed;top:0;left:0;width:100%;height:100lvh;z-index:-1;pointer-events:none;';
    return c;
}

function ensureWaterCanvas() {
    if (waterCanvas) return;
    waterCanvas = makeWaterCanvasElement();
    document.body.appendChild(waterCanvas);
    if (initWaterGL(waterCanvas)) {
        waterMode = 'gl';
    } else {
        // WebGL の取得に失敗した Canvas では 2D が取れないため作り直す
        const fresh = makeWaterCanvasElement();
        waterCanvas.replaceWith(fresh);
        waterCanvas = fresh;
        waterCtx = waterCanvas.getContext('2d');
        waterMode = '2d';
        waterBlobs = [];
        for (let i = 0; i < 16; i++) {
            waterBlobs.push({
                x: Math.random(), y: Math.random(),
                r: 70 + Math.random() * 160,
                speed: 0.10 + Math.random() * 0.20,
                phase: Math.random() * Math.PI * 2,
                drift: 0.02 + Math.random() * 0.04
            });
        }
    }
    resizeWaterCanvas();
    window.addEventListener('resize', scheduleWaterResize);
}

// スクロール中のアドレスバー出入りで resize が連発すると、そのたびに
// 描画バッファが再確保+クリアされて「最初から再生」したように見える。
// イベントが止んでから1回だけ作り直す (その間はCSS側の伸縮で吸収される)
function scheduleWaterResize() {
    if (waterResizeTimer) clearTimeout(waterResizeTimer);
    waterResizeTimer = setTimeout(resizeWaterCanvas, 250);
}

function resizeWaterCanvas() {
    if (!waterCanvas) return;
    // バッファの高さは「今までで最大の viewport 高さ」で固定する。
    // アドレスバーの出入りでは innerHeight が上下するが、それでバッファを
    // 作り直すとクリア+再配置で「最初から再生」に見えるため、幅が変わるか
    // 高さの最大値が更新されたときだけ作り直す (値は変わらない場合は代入もしない)
    waterMaxHeight = Math.max(waterMaxHeight, window.innerHeight);
    // 要素の箱の高さも最大高さに固定する。追従させるとアドレスバーの出入りごとに
    // 水面全体が縦に伸縮し「場面が切り替わった」ように見えるため
    waterCanvas.style.height = waterMaxHeight + 'px';
    if (waterMode === 'gl') {
        if (waterScale === null) waterScale = Math.min(window.devicePixelRatio || 1, 1.5);
        const w = Math.max(2, Math.round(window.innerWidth * waterScale));
        const h = Math.max(2, Math.round(waterMaxHeight * waterScale));
        if (waterCanvas.width !== w || waterCanvas.height !== h) {
            waterCanvas.width = w;
            waterCanvas.height = h;
            if (waterGl) waterGl.viewport(0, 0, w, h);
        }
    } else {
        const w = Math.max(2, Math.round(window.innerWidth * 0.5));
        const h = Math.max(2, Math.round(waterMaxHeight * 0.5));
        if (waterCanvas.width !== w || waterCanvas.height !== h) {
            waterCanvas.width = w;
            waterCanvas.height = h;
        }
    }
}

function drawWaterGL(now) {
    if (!waterGl) return;
    waterGl.uniform2f(waterGlURes, waterCanvas.width, waterCanvas.height);
    waterGl.uniform1f(waterGlUTime, now / 1000);
    waterGl.drawArrays(waterGl.TRIANGLE_STRIP, 0, 4);
}

function drawWaterSurface(now) {
    if (!waterCtx || !waterCanvas) return;
    const w = waterCanvas.width;
    const h = waterCanvas.height;
    const t = now / 1000;

    // 水のグラデーション (GL版に寄せた濃い青: 上が明るく、下が深い)
    const g = waterCtx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#0e7cc4');
    g.addColorStop(0.45, '#0369a1');
    g.addColorStop(1, '#075985');
    waterCtx.fillStyle = g;
    waterCtx.fillRect(0, 0, w, h);

    // 斜めに流れる光の帯 (2方向) で水面のゆらぎを出す
    waterCtx.save();
    waterCtx.globalCompositeOperation = 'lighter';
    for (let set = 0; set < 2; set++) {
        const angle = set === 0 ? 0.5 : -0.9;
        const spacing = 130 - set * 45;
        const speed = 14 + set * 9;
        waterCtx.save();
        waterCtx.translate(w / 2, h / 2);
        waterCtx.rotate(angle);
        const diag = Math.sqrt(w * w + h * h);
        const off = (t * speed) % spacing;
        for (let x = -diag + off; x < diag; x += spacing) {
            const lg = waterCtx.createLinearGradient(x, 0, x + 46, 0);
            lg.addColorStop(0, 'rgba(125, 211, 252, 0)');
            lg.addColorStop(0.5, 'rgba(125, 211, 252, 0.13)');
            lg.addColorStop(1, 'rgba(125, 211, 252, 0)');
            waterCtx.fillStyle = lg;
            waterCtx.fillRect(x, -diag, 46, diag * 2);
        }
        waterCtx.restore();
    }
    waterCtx.restore();

    // 光だまり: 明るい水色の光が漂いながら明滅する
    for (const b of waterBlobs) {
        const bx = (b.x + Math.sin(t * b.drift + b.phase) * 0.03) * w;
        const by = (b.y + Math.cos(t * b.drift * 0.8 + b.phase) * 0.03) * h;
        const pulse = 0.5 + 0.5 * Math.sin(t * b.speed * 2 + b.phase);
        const alpha = 0.08 + pulse * 0.12;
        const rg = waterCtx.createRadialGradient(bx, by, 0, bx, by, b.r);
        rg.addColorStop(0, 'rgba(186, 230, 253, ' + alpha + ')');
        rg.addColorStop(1, 'rgba(186, 230, 253, 0)');
        waterCtx.fillStyle = rg;
        waterCtx.beginPath();
        waterCtx.arc(bx, by, b.r, 0, Math.PI * 2);
        waterCtx.fill();
    }

    // ゆっくり横に流れる波の帯 (3層)
    for (let layer = 0; layer < 3; layer++) {
        const amp = 6 + layer * 5;
        const len = 0.008 - layer * 0.0018;
        const speed = 0.25 + layer * 0.12;
        const yBase = h * (0.25 + layer * 0.28);
        waterCtx.beginPath();
        waterCtx.moveTo(0, h);
        for (let x = 0; x <= w; x += 8) {
            const y = yBase + Math.sin(x * len + t * speed + layer * 2.1) * amp
                            + Math.sin(x * len * 2.7 - t * speed * 0.7) * amp * 0.4;
            waterCtx.lineTo(x, y);
        }
        waterCtx.lineTo(w, h);
        waterCtx.closePath();
        waterCtx.fillStyle = 'rgba(2, 60, 110, ' + (0.05 + layer * 0.02) + ')';
        waterCtx.fill();
    }
}

function waterLoop(now) {
    waterRafId = requestAnimationFrame(waterLoop);
    if (document.hidden) { waterLastRaw = now; return; }
    if (now - waterLastDraw < 33) return; // 約30fpsに制限
    // 時間は実時刻ではなくデルタ積算で進める (1回最大50ms)。
    // フレーム落ちした分だけ未来へジャンプするのを防ぎ、継ぎ目感を消す
    const delta = waterLastRaw ? Math.min(now - waterLastRaw, 50) : 16;
    waterLastRaw = now;
    waterElapsed += delta;
    waterLastDraw = now;

    // 適応解像度: 平均フレーム間隔が重い状態が続いたら一段下げる (GLのみ)
    if (waterMode === 'gl' && waterScale !== null) {
        waterFrameCount++;
        waterFrameTimeSum += delta;
        if (waterFrameCount >= 90) {
            const avg = waterFrameTimeSum / waterFrameCount;
            if (avg > 40 && waterScale > 0.6) {
                waterScale = Math.max(0.6, waterScale - 0.25);
                resizeWaterCanvas();
            }
            waterFrameCount = 0;
            waterFrameTimeSum = 0;
        }
    }

    waterFramesDrawn++;
    if (waterMode === 'gl') {
        drawWaterGL(waterElapsed);
    } else {
        drawWaterSurface(waterElapsed);
    }
}

// 診断オーバーレイ: URL に ?waterdebug=1 を付けたときだけ表示。
// setInterval で更新するので、rAF が止まっても数字の更新自体は続く。
// frames が止まれば rAF/描画側の問題、size が変わればバッファ再確保の問題と切り分けられる
function setupWaterDebug() {
    if (!/[?&]waterdebug=1/.test(location.search)) return;
    if (document.getElementById('water-debug')) return;
    const box = document.createElement('div');
    box.id = 'water-debug';
    box.style.cssText = 'position:fixed;top:64px;left:8px;z-index:9999;background:rgba(0,0,0,.78);color:#7dd3fc;font:11px/1.5 monospace;padding:6px 8px;border-radius:6px;pointer-events:none;white-space:pre;';
    document.body.appendChild(box);
    setInterval(() => {
        box.textContent =
            'mode: ' + waterMode + '\n' +
            't(s): ' + (waterElapsed / 1000).toFixed(1) + '\n' +
            'frames: ' + waterFramesDrawn + '\n' +
            'size: ' + (waterCanvas ? waterCanvas.width + 'x' + waterCanvas.height : '-') + '\n' +
            'inner: ' + window.innerWidth + 'x' + window.innerHeight + '\n' +
            'scale: ' + waterScale;
    }, 200);
}

function startWaterSurface() {
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        window.__waterMode = 'reduced-motion';
        return;
    }
    ensureWaterCanvas();
    if (!waterCanvas) return;
    window.__waterMode = waterMode;
    document.body.classList.add('water-active');
    waterCanvas.style.display = '';
    ensureThemeDesks();
    if (themeDesksWrap) themeDesksWrap.style.display = '';
    setupWaterDebug();
    if (waterRafId === null) {
        waterLastDraw = 0;
        waterLastRaw = 0;
        waterRafId = requestAnimationFrame(waterLoop);
    }
}

function stopWaterSurface() {
    window.__waterMode = 'off';
    if (themeDesksWrap) themeDesksWrap.style.display = 'none';
    if (document.body) document.body.classList.remove('water-active');
    if (waterRafId !== null) {
        cancelAnimationFrame(waterRafId);
        waterRafId = null;
    }
    if (waterCanvas) waterCanvas.style.display = 'none';
}

function updateWaterSurface(isBlueArchive) {
    if (isBlueArchive) {
        startWaterSurface();
    } else {
        stopWaterSurface();
    }
}


function setSiteTheme(theme) {
    if (theme) {
        try { localStorage.setItem(THEME_STORAGE_KEY, theme); } catch (e) {}
    } else {
        try { localStorage.removeItem(THEME_STORAGE_KEY); } catch (e) {}
    }
    applySiteTheme(theme);
}

function getSiteTheme() {
    try { return localStorage.getItem(THEME_STORAGE_KEY); } catch (e) { return null; }
}

// script.js は </body> 直前で読まれるため、この時点で body に即時適用できる
applySiteTheme(getSiteTheme());
