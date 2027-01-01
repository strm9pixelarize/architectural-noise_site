// rAF cadence and synchronous Canvas submission time, not GPU timings.
export function mount(getQuality, redraw) {
  const effects = {background:true, dots:true, glow:true, ripples:true, signal:true};
  const host = document.createElement('div');
  document.body.append(host);
  const panel = host.attachShadow({mode:'open'});
  panel.innerHTML = `
    <style>
      :host{position:fixed;left:10px;bottom:10px;z-index:50;color:#ebf6ff;
        font:12px/1.55 monospace;max-width:calc(100vw - 20px)}
      details{background:#021422f5;border:1px solid #476075;border-radius:12px;
        padding:10px 14px;max-height:60svh;overflow:auto}
      summary,button,select,label{cursor:pointer}
      summary{font-weight:bold;color:#ffb847}
      pre{font:inherit;margin:8px 0;white-space:pre-wrap}
      button,select{font:inherit;color:inherit;border:1px solid #526775;
        background:#102635;border-radius:5px;padding:4px 8px}
      label{display:inline-flex;align-items:center;padding:5px 4px}
      input{accent-color:#ffb847}
      small{display:block;color:#afc4d5}
    </style>
    <details open><summary>AN / PERFORMANCE</summary>
      <pre aria-live="off">計測中…</pre>
      <label>基準 <select><option>60</option><option>90</option><option>120</option><option>144</option></select> Hz</label>
      <button type="button">計測リセット</button>
      <div>${Object.keys(effects).map((key,i)=>'<label><input type="checkbox" checked name="'+key+'">'+['背景','粒子','発光','波紋','波形'][i]+'</label>').join('')}</div>
      <small>直近約1秒 ｜ 欠落は基準Hzから推定<br>背景はJS実行時間のみ ｜ 最悪値はリセット以降</small>
    </details>`;
  const output = panel.querySelector('pre');
  const hz = panel.querySelector('select');
  let quality, prev, elapsed, count, missed, draws, cost, worst;
  function clearWindow() {
    elapsed = count = missed = draws = cost = 0;
  }
  function reset() {
    quality = getQuality();
    prev = null;
    worst = 0;
    clearWindow();
    output.textContent = '計測中…';
  }
  panel.querySelector('button').onclick = reset;
  panel.addEventListener('change', ({target}) => {
    if (target.type === 'checkbox') {
      effects[target.name] = target.checked;
      redraw();
    }
    reset();
  });
  document.addEventListener('visibilitychange', reset);
  function tick(now) {
    requestAnimationFrame(tick);
    if (document.hidden) return;
    if (quality !== getQuality()) reset();
    if (prev !== null) {
      const dt = now-prev;
      elapsed += dt;
      count++;
      worst = Math.max(worst,dt);
      missed += Math.max(0,Math.round(dt*Number(hz.value)/1000)-1);
    }
    prev = now;
    if (elapsed < 1000) return;
    const fps = n => (1000*n/elapsed).toFixed(1);
    output.textContent = [
      quality.toUpperCase()+'  /  rAF '+fps(count)+' fps',
      '平均間隔 '+(elapsed/count).toFixed(1)+' ms',
      '最悪間隔 '+worst.toFixed(1)+' ms',
      '推定欠落 '+(100*missed/(count+missed)).toFixed(1)+' %',
      '背景 '+fps(draws)+' fps  /  '+(draws?(cost/draws).toFixed(2)+' ms':'—')
    ].join('\n');
    clearWindow();
  }
  reset();
  requestAnimationFrame(tick);
  return {effects, record(ms) { draws++; cost+=ms; }};
}
