// All scene coordinates are in CSS pixels.
const sea = $('sea'), ctx = sea.getContext('2d'), brand = $('brand');
const header = document.querySelector('header');
let w, h, frame, last = 0;
// Critically damped follow, preserving velocity across scroll reversals.
let position=0, velocity=0, target=0, dockFrame=0, previousTime=0;
let width, small, headerHeight;
const touchDock = matchMedia('(any-pointer: coarse), (max-width: 800px)');
let scrollLogo;
function logoTransform(t) {
  const x = (w-width)/2*(1-t) + w*.03*t;
  const y = (h*.32-width/8)*(1-t) + (headerHeight-small/4)/2*t;
  return 'translate3d('+x+'px,'+y+'px,0) scale('+(1-t+t*small/width)+')';
}
function paintDock(t) {
  if (!scrollLogo) brand.style.transform = logoTransform(t);
  const fade = Math.max(0, Math.min(1, (t-.68)/.32));
  header.style.setProperty('--glass',fade*fade*(3-2*fade));
}
// Start moving immediately on touch. The same quadratic easing runs in
// the scroll-event fallback if native bounded timelines are unavailable.
function bindLogo() {
  scrollLogo?.cancel();
  scrollLogo = null;
  if (!touchDock.matches || !window.ScrollTimeline ||
      !window.Animation || !('rangeEnd' in Animation.prototype)) return;
  try {
    const timeline = new ScrollTimeline({source:document.scrollingElement, axis:'y'});
    scrollLogo = brand.animate(
      [{transform:logoTransform(0)}, {transform:logoTransform(1)}],
      {timeline, rangeStart:'0px', rangeEnd:(h*.52)+'px',
       easing:'cubic-bezier(.333333,.666667,.666667,1)', fill:'both'}
    );
    if (scrollLogo.timeline !== timeline) throw new Error('Unsupported scroll timeline');
  } catch {
    scrollLogo?.cancel();
    scrollLogo = null;
  }
}
function followDock(now) {
  const dt = Math.max(0, now-previousTime)/1000;
  previousTime = now;
  const rate = 23, decay = Math.exp(-rate*dt);
  const gap = position-target, c = velocity+rate*gap;
  position = target+(gap+c*dt)*decay;
  velocity = (velocity-rate*c*dt)*decay;
  if (Math.abs(position-target)<.0001 && Math.abs(velocity)<.003) {
    position = target;
    velocity = dockFrame = 0;
  } else {
    dockFrame = requestAnimationFrame(followDock);
  }
  paintDock(position);
}
function dock(snap=false) {
  const p = Math.min(1, Math.max(0, scrollY / (h * .52)));
  target = touchDock.matches ? p*(2-p) : p*p*(3-2*p);
  if (snap === true || touchDock.matches || reduce.matches || level==='lite') {
    cancelAnimationFrame(dockFrame);
    velocity = dockFrame = 0;
    position = target;
    paintDock(position);
  } else if (!dockFrame && target!==position) {
    previousTime = performance.now();
    dockFrame = requestAnimationFrame(followDock);
  }
  $('progress').style.transform='scaleX('+scrollY/Math.max(1,root.scrollHeight-innerHeight)+')';
}
function resizeSea() {
  w = sea.clientWidth; h = sea.clientHeight;
  const d = Math.min(devicePixelRatio,level==='high'?1.6:1,2000/w);
  sea.width = w*d; sea.height = h*d;
  ctx.setTransform(d,0,0,d,0,0);
  width = brand.offsetWidth;
  headerHeight = header.offsetHeight;
  small = Math.min(w*.39, headerHeight*2.5);
  bindLogo();
  dock(true); draw(0);
}
function light(x,y,rx,ry,opacity) {
  ctx.save(); ctx.translate(x,y); ctx.scale(rx,ry);
  const g = ctx.createRadialGradient(0,0,0,0,0,1);
  g.addColorStop(0,'#fff5ba');g.addColorStop(.14,'#ffac39');g.addColorStop(.45,'#ff782849');g.addColorStop(1,'#ff702000');
  ctx.globalAlpha=opacity;ctx.fillStyle=g;ctx.fillRect(-1,-1,2,2);ctx.restore();
}
let monitor;
if (new URLSearchParams(location.search).get('debug') === '1') {
  import('./perf.js?v=1').then(({mount}) => {
    monitor = mount(() => level, () => draw(performance.now()/1000));
  }).catch(error => console.warn('Preview monitor unavailable', error));
}
function draw(time) {
  const fx = monitor?.effects;
  const start = monitor && performance.now();
  if (fx && !fx.background) {
    ctx.clearRect(0,0,w,h);
    return;
  }
  const glow = !fx || fx.glow;
  const c=ctx, horizon=h*.55, mid=w/2, dense=level==='high';
  c.clearRect(0,0,w,h);
  if (glow) {
    light(mid,horizon,w*.29,h*.16,.64);
    light(mid,horizon,w*.32,5,.96);
    for(let i=1;i<45;i++){
      light(mid+Math.sin(i*12)*i*.33,horizon+i*h*.004,w*.065*(1+.6*Math.sin(i*19+time)),1.6,.78-i*.016);
    }
  }
  if (!fx || fx.ripples) for(let i=0;i<5;i++){
    const r=((time*.12+i/5)%1);
    c.beginPath();c.ellipse(mid,h*.65,w*.29*r,h*.059*r,0,0,2*Math.PI);
    c.strokeStyle='rgba(255,176,54,'+Math.sin(r*Math.PI)+')';
    c.shadowColor='#ff8000';c.shadowBlur=glow?7:0;c.lineWidth=1.35;c.stroke();
  }
  c.shadowBlur=0;
  // Rows of dots get larger and further apart toward the viewer.
  const rows = fx && !fx.dots ? 0 : (dense ? 84 : 48);
  for(let j=0;j<rows;j++){
    const z=j/rows, step=(dense?3:5)+z*z*6;
    c.fillStyle='#fff6e7';
    for(let x=0;x<w;x+=step){
      const u=Math.abs(x-mid)/mid;
      if(u<.09+z*.4)continue;
      const wave=Math.sin(u*11+z*13-time*.52)+.45*Math.sin(u*22-z*9+time*.7);
      const y=h*(.58+.34*z*z-u*(.24-.08*z)+u*.053*wave);
      c.globalAlpha=Math.max(0,Math.min(1,(u-.09-z*.4)*4))*(.3+.68*z)*(.65+.35*Math.cos(z*35+u*6-time*.3));
      const size=.9+z*z*2.1;
      c.fillRect(x,y,size,size);
    }
  }
  c.globalAlpha=1;
  if (!fx || fx.signal) {
    c.beginPath();
    for(let x=0;x<=w;x+=1){
      const u=Math.abs(x-mid)/mid;
      const y=h*(.614-.093*u*u+.017*Math.sin(17*u+time*.55)*Math.min(1,5*u)-.073*Math.exp(-u*u*600));
      c.lineTo(x,y);
    }
    c.shadowColor='#ff8a00';c.shadowBlur=glow?16:0;c.strokeStyle='#ff9500';c.lineWidth=4;c.stroke();
    c.shadowBlur=glow?6:0;c.lineWidth=1.5;c.strokeStyle='#fff4bd';c.stroke();c.shadowBlur=0;
  }
  if (monitor) monitor.record(performance.now()-start);
}
function animate(now) {
  if(monitor?.effects.background!==false && now-last>=(level==='high'?32:60)){draw(now/1000);last=now}
  frame=requestAnimationFrame(animate);
}
function refresh() {
  cancelAnimationFrame(frame);
  if(document.hidden || !visible)return;
  if (w!==sea.clientWidth || h!==sea.clientHeight || level==='lite' || reduce.matches) resizeSea();
  if(level!=='lite'&&!reduce.matches)frame=requestAnimationFrame(animate);
}
touchDock.addEventListener('change',resizeSea);
addEventListener('scroll',dock,{passive:true});
addEventListener('resize',resizeSea);
document.addEventListener('visibilitychange',refresh);
new MutationObserver(refresh).observe(root,{attributes:true,attributeFilter:['class']});
new IntersectionObserver(([entry])=>{
  visible=entry.isIntersecting;
  refresh();
}).observe(sea);
resizeSea();
sample();
