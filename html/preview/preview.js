const photos=['/heroImage/gsx-s1000rqm4.webp', '/heroImage/my-room.webp', '/heroImage/nothing_products.webp', '/heroImage/tokyo_station.webp']
, root=document.documentElement, $=s=>document.getElementById(s),hero=$('hero'),camera=$('camera'),quality=$('quality'),reduce=matchMedia('(prefers-reduced-motion: reduce)');
const slides=[['Mobility','Architectural','Noise','GSX-S1000','バイクも、コードも、音楽も。ねるるの個人実験室。'],['Studio','After','Hours','My room','自宅の片隅から、サイトとラジオを動かす。'],['Devices','Daily','Objects','Nothing','日々使う道具の、形と手触りを記録する。'],['Field notes','Tokyo','Station','東京駅','街を歩いて見つけた、光と構造の記録。']];
let current=0,level,visible=true;
photos.forEach((src,i)=>{let img=new Image();img.className='photo';img.alt='';img.src=src;camera.append(img);let b=document.createElement('button');b.style.backgroundImage='url('+src+')';b.ariaLabel=slides[i][3];b.onclick=()=>go(i);$('thumbs').append(b)});
function go(n){current=(n+4)%4;const [tag,a,b,c,d]=slides[current];$('topic').textContent='/ '+tag;$('title').innerHTML='<span><b>'+a+'</b></span><span><b>'+b+'<i>.</i><i class="star"></i></b></span>';$('desc').textContent=d;$('caption').textContent=c;$('number').innerHTML='<em>0'+(current+1)+'</em>　/　04';photos.forEach((_,i)=>{camera.children[i].classList.toggle('on',i===current);let t=$('thumbs').children[i];t.classList.toggle('active',i===current);t.setAttribute('aria-pressed',i===current)});sample()}
function setLevel(v){level=reduce.matches?'lite':v;root.className=level;camera.style.translate='none';camera.style.transform='';quality.options[0].textContent=quality.value==='auto'?'Auto · '+level:'FX · Auto'}
function choose(){setLevel(quality.value==='auto'?(navigator.hardwareConcurrency<=4||navigator.connection?.saveData?'balanced':'high'):quality.value)}
quality.onchange=choose;reduce.onchange=choose;choose();
let sampling=false;
function sample(){if(sampling||quality.value!=='auto'||level==='lite')return;sampling=true;let prev=0,slow=0,n=0;function tick(t){if(document.hidden||!visible||quality.value!=='auto'){sampling=false;return}if(prev&&t-prev>26)slow++;prev=t;if(++n<27)requestAnimationFrame(tick);else{sampling=false;if(slow>9)setLevel(level==='high'?'balanced':'lite')}}requestAnimationFrame(tick)}
$('prev').onclick=()=>go(current-1);$('next').onclick=()=>go(current+1);go(0);$('room').src=photos[1];
let start;hero.ontouchstart=e=>start=e.touches[0];hero.ontouchend=e=>{if(!start)return;let end=e.changedTouches[0],x=start.clientX-end.clientX;if(Math.abs(x)>55&&Math.abs(x)>Math.abs(start.clientY-end.clientY))go(current+Math.sign(x))};
hero.onpointermove=e=>{if(level==='high'&&e.pointerType==='mouse')camera.style.transform='scale(1.04) translate('+(0.5-e.clientX/innerWidth)*3+'%,'+(0.5-e.clientY/hero.offsetHeight)*3+'%)'};hero.onpointerleave=()=>camera.style.transform='';
new IntersectionObserver(([e])=>visible=e.isIntersecting).observe(hero);document.onvisibilitychange=()=>root.classList.toggle('paused',document.hidden);
onscroll=()=>{$('progress').style.transform='scaleX('+scrollY/Math.max(1,root.scrollHeight-innerHeight)+')';if(visible&&level==='high')camera.style.translate='0 '+scrollY*.17+'px';else camera.style.translate='none'};
[['Castation*','音楽とラジオをひとつのプレイヤーに。','castation'],['Synchestra','スマホから複数のデバイスを操作する。','synchestra'],['LED Controller','自宅サーバーから LED 電光掲示板へ。','led-controller'],['GSX-S1000X','GSX-S1000 の外装スワップ計画。','gsx-s1000x']].forEach(([a,b,c],i)=>$('works').insertAdjacentHTML('beforeend','<div class="entry"><a class="work" href="https://github.com/strm9pixelarize/'+c+'"><small><em>0'+(i+1)+'</em></small><b>'+a+'</b><p>'+b+'</p><span>↗</span></a><button class="peek" aria-label="'+a+' の画像" aria-expanded="false">画像</button></div>'));
const projectImages=[...['/castation/images/logo-card.webp', '/heroImage/phone-server.webp', '/heroImage/led-signage.jpg']
,photos[0]],section=$('projects'),stage=$('stage'),entries=Array.from($('works').children),base=$('base'),soft=$('soft'),mobile=matchMedia('(max-width:800px)');
let active=-1,pinned=-1,localURL='';
base.onload=()=>{
 const w=base.naturalWidth,h=base.naturalHeight,k=640/Math.max(w,h);
 soft.width=Math.max(1,Math.round(w*k));soft.height=Math.max(1,Math.round(h*k));
 const ctx=soft.getContext('2d');ctx.filter='blur(8px)';ctx.drawImage(base,-18,-18,soft.width+36,soft.height+36);
};
base.onerror=()=>{if(localURL){$('resetBg').click();alert('この画像を読み込めませんでした。')}};
base.src=photos[3];
$('pick').onclick=()=>$('fileBg').click();
function changeBg(file){
 if(localURL)URL.revokeObjectURL(localURL);
 localURL=file?URL.createObjectURL(file):'';
 base.src=localURL||photos[3];$('resetBg').hidden=!file;
}
$('fileBg').onchange=e=>{const f=e.target.files[0];if(f)changeBg(f);e.target.value=''};
$('resetBg').onclick=()=>changeBg(null);
const shots=projectImages.map(src=>{const img=new Image();img.className='shot';img.alt='';img.src=src;stage.append(img);return img});
function reveal(n){
 if(active===n)return;
 active=n;section.classList.toggle('preview',n>=0);
 entries.forEach((row,i)=>{
  row.classList.toggle('selected',n===i);shots[i].classList.toggle('current',n===i);
  const btn=row.querySelector('button');btn.setAttribute('aria-expanded',String(n===i));btn.textContent=n===i?'閉じる':'画像';
 });
 if(n>=0){
  const title=entries[n].querySelector('b').textContent;
  $('label').textContent='0'+(n+1)+'　/　'+title;
  shots[n].alt=title;
  if(mobile.matches)entries[n].after(stage);
 }else if(mobile.matches)$('works').after(stage);
}
entries.forEach((row,i)=>{
 const a=row.querySelector('a');
 row.onpointerenter=e=>{if(e.pointerType==='mouse'&&!mobile.matches)reveal(i)};
 row.onpointerleave=e=>{if(e.pointerType==='mouse'&&!mobile.matches)reveal(pinned)};
 a.onfocus=()=>{if(a.matches(':focus-visible')&&!mobile.matches)reveal(i)};
 a.onblur=()=>reveal(pinned);
 row.querySelector('button').onclick=()=>{pinned=pinned===i?-1:i;reveal(pinned)};
});
mobile.onchange=()=>{pinned=-1;reveal(-1);$('works').after(stage)};
document.addEventListener('keydown',e=>{if(e.key==='Escape'){pinned=-1;reveal(-1)}});
const observer=new IntersectionObserver(entries=>entries.forEach(e=>{if(e.isIntersecting){e.target.classList.replace('wait','show');observer.unobserve(e.target)}}));document.querySelectorAll('article>*,main h2,.work').forEach(el=>{el.classList.add('wait');observer.observe(el)});
const audio=new Audio(),radio=$('radio');$('bars').innerHTML=Array.from({length:14},(_,i)=>'<u style="animation-delay:-'+i*.19+'s;height:'+(28+65*Math.abs(Math.sin(i*.8)))+'%"></u>').join('');
function state(msg,symbol){$('station').textContent=msg;$('play').textContent=symbol;radio.classList.toggle('playing',symbol==='■')}
radio.onclick=async()=>{if(!audio.paused){audio.pause();state('Neruru Radio','▶');return}radio.disabled=true;state('Connecting','…');try{if(!audio.src){let data=await(await fetch('https://cast.architectural-n.net/api/nowplaying/nerurus_room_rest',{signal:AbortSignal.timeout(7000)})).json();if(!data.station?.listen_url)throw Error();audio.src=data.station.listen_url}await audio.play();state('On air','■')}catch{state('再接続','▶')}finally{radio.disabled=false}};audio.onerror=audio.onended=()=>{radio.disabled=false;state('再接続','▶')};
