// One static vertex per particle. Only the clock changes between frames.
const vertex = `
attribute vec2 seed;
uniform vec2 viewport;
uniform float density;
uniform float time;
varying mediump float opacity;
void main() {
  float z = seed.y;
  float u = abs(seed.x*2.0-1.0);
  float wave = sin(u*11.0+z*13.0-time*.52)+.45*sin(u*22.0-z*9.0+time*.7);
  float y = .58+.34*z*z-u*.24+u*z*.08+u*.053*wave;
  float size = .9+z*z*2.1;
  vec2 center = vec2(seed.x,y)+.5*size/viewport;
  gl_Position = vec4(center*vec2(2.,-2.)+vec2(-1.,1.),0.,1.);
  gl_PointSize = max(1.,size*density);
  opacity = clamp((u-.09-z*.4)*4.,0.,1.)*(.3+.68*z)*(.65+.35*cos(z*35.+u*6.-time*.3));
}`;
const fragment = `
precision mediump float;
varying mediump float opacity;
void main() {
  float a = opacity*(1.-smoothstep(.30,.55,length(gl_PointCoord-.5)));
  gl_FragColor = vec4(vec3(1.,.965,.906)*a,a);
}`;

export function createParticles(sea, lost) {
  const layer = document.createElement('canvas');
  layer.setAttribute('aria-hidden','true');
  layer.style.cssText='position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:-1';
  const gl = layer.getContext('webgl',{alpha:true,depth:false,antialias:false});
  if (!gl) return null;
  const program = gl.createProgram();
  function attach(type, source) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader,source);
    gl.compileShader(shader);
    gl.attachShader(program,shader);
    gl.deleteShader(shader);
  }
  attach(gl.VERTEX_SHADER,vertex);
  attach(gl.FRAGMENT_SHADER,fragment);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program,gl.LINK_STATUS)) {
    console.warn('Particle shader',gl.getProgramInfoLog(program));
    gl.deleteProgram(program);
    return null;
  }
  gl.useProgram(program);
  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
  const seed = gl.getAttribLocation(program,'seed');
  gl.enableVertexAttribArray(seed);
  gl.vertexAttribPointer(seed,2,gl.FLOAT,false,0,0);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
  const clock = gl.getUniformLocation(program,'time');
  const viewport = gl.getUniformLocation(program,'viewport');
  const density = gl.getUniformLocation(program,'density');
  let count=0, previous='';
  layer.addEventListener('webglcontextlost',()=>{layer.remove();lost()}, {once:true});
  sea.before(layer);
  return function render(time,w,h,dense,enabled) {
    layer.hidden = !enabled;
    if (!enabled) return;
    const key = [w,h,sea.width,sea.height,dense].join('/');
    if (previous!==key) {
      layer.width=sea.width;
      layer.height=sea.height;
      gl.viewport(0,0,layer.width,layer.height);
      gl.uniform2f(viewport,w,h);
      gl.uniform1f(density,layer.width/w);
      const points=[], rows=dense?84:48;
      for (let j=0;j<rows;j++) {
        const z=j/rows;
        for (let x=0;x<w;x+=(dense?3:5)+z*z*6) {
          if (Math.abs(x*2/w-1)>=.09+z*.4) points.push(x/w,z);
        }
      }
      count=points.length/2;
      gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(points),gl.STATIC_DRAW);
      if (gl.getError()!==gl.NO_ERROR) {
        gl.deleteBuffer(buffer);
        gl.deleteProgram(program);
        layer.remove();
        lost();
        return;
      }
      previous=key;
    }
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniform1f(clock,time);
    gl.drawArrays(gl.POINTS,0,count);
  };
}
