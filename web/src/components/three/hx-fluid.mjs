const svgURL="data:image/svg+xml;base64,PD94bWwgdmVyc2lvbj0iMS4wIiBlbmNvZGluZz0iVVRGLTgiPz4KPHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHhtbG5zOnhsaW5rPSJodHRwOi8vd3d3LnczLm9yZy8xOTk5L3hsaW5rIiB3aWR0aD0iMjA4LjUyIiBoZWlnaHQ9IjIzMi41NSIgdmlld0JveD0iNjI2LjI4IDM0NC43NSAyMDguNTIgMjMyLjU1Ij4KPGRlZnM+CjxjbGlwUGF0aCBpZD0iY2xpcC0wIj4KPHBhdGggY2xpcC1ydWxlPSJub256ZXJvIiBkPSJNIDc4OS44NDc2NTYgMzU5Ljc0NjA5NCBMIDgxNy42Njc5NjkgMzU5Ljc0NjA5NCBMIDgxNy42Njc5NjkgNDQxLjM3ODkwNiBMIDc4OS44NDc2NTYgNDQxLjM3ODkwNiBaIE0gNzg5Ljg0NzY1NiAzNTkuNzQ2MDk0ICIvPgo8L2NsaXBQYXRoPgoKPGNsaXBQYXRoIGlkPSJjbGlwLTEiPgo8cGF0aCBjbGlwLXJ1bGU9Im5vbnplcm8iIGQ9Ik0gNjQzLjQwMjM0NCAzNjIuNSBMIDY3MC4zMDQ2ODggMzYyLjUgTCA2NzAuMzA0Njg4IDU1OS4zOTA2MjUgTCA2NDMuNDAyMzQ0IDU1OS4zOTA2MjUgWiBNIDY0My40MDIzNDQgMzYyLjUgIi8+CjwvY2xpcFBhdGg+Cgo8Y2xpcFBhdGggaWQ9ImNsaXAtMiI+CjxwYXRoIGNsaXAtcnVsZT0ibm9uemVybyIgZD0iTSA2NDMgNDMyIEwgODE4IDQzMiBMIDgxOCA1NjAgTCA2NDMgNTYwIFogTSA2NDMgNDMyICIvPgo8L2NsaXBQYXRoPgo8Y2xpcFBhdGggaWQ9ImNsaXAtMyI+CjxwYXRoIGNsaXAtcnVsZT0ibm9uemVybyIgZD0iTSA3MTIuNDk2MDk0IDQzMi4yMDcwMzEgQyA2NTQuMTAxNTYyIDQzMi4yMDcwMzEgNjQzLjQwMjM0NCA0OTEuNTE5NTMxIDY0My40MDIzNDQgNDkxLjUxOTUzMSBMIDY0My40MDIzNDQgNTU5LjM5MDYyNSBMIDY3MS41MjczNDQgNTU5LjM5MDYyNSBMIDY3MS4yMjI2NTYgNTAwLjk5NjA5NCBDIDY3MC42MTMyODEgNDYxLjU1ODU5NCA3MTEuMjczNDM4IDQ2MC45NDUzMTIgNzExLjI3MzQzOCA0NjAuOTQ1MzEyIEwgNzQ1LjgyMDMxMiA0NjAuNjQwNjI1IEMgNzkwLjQ1NzAzMSA0NjAuMzM1OTM4IDc4OS44NDc2NTYgNDk5LjE2NDA2MiA3ODkuODQ3NjU2IDQ5OS4xNjQwNjIgTCA3ODkuODQ3NjU2IDU1OS4zOTA2MjUgTCA4MTcuNjY3OTY5IDU1OS4zOTA2MjUgTCA4MTcuNjY3OTY5IDQ5OS43NzM0MzggQyA4MTcuMzYzMjgxIDQzMi41MTE3MTkgNzQ3Ljk2MDkzOCA0MzIuMjA3MDMxIDc0Ny45NjA5MzggNDMyLjIwNzAzMSBaIE0gNzEyLjQ5NjA5NCA0MzIuMjA3MDMxICIvPgo8L2NsaXBQYXRoPgoKPC9kZWZzPgo8ZyBjbGlwLXBhdGg9InVybCgjY2xpcC0wKSI+CjxwYXRoIGZpbGwtcnVsZT0ibm9uemVybyIgZmlsbD0iIzI4M2ZmNCIgZD0iTSA4MTcuNjY3OTY5IDM1OS43NDYwOTQgTCA3ODkuODQ3NjU2IDM1OS43NDYwOTQgTCA3ODkuODQ3NjU2IDQ0MS4zNzg5MDYgTCA4MTcuNjY3OTY5IDQ0MS4zNzg5MDYgWiBNIDgxNy42Njc5NjkgMzU5Ljc0NjA5NCAiLz4KPC9nPgo8ZyBjbGlwLXBhdGg9InVybCgjY2xpcC0xKSI+CjxwYXRoIGZpbGwtcnVsZT0ibm9uemVybyIgZmlsbD0iIzI4M2ZmNCIgZD0iTSA2NzAuMzA0Njg4IDM2Mi41IEwgNjQzLjQwMjM0NCAzNjIuNSBMIDY0My40MDIzNDQgNTU5LjM5MDYyNSBMIDY3MC4zMDQ2ODggNTU5LjM5MDYyNSBaIE0gNjcwLjMwNDY4OCAzNjIuNSAiLz4KPC9nPgo8ZyBjbGlwLXBhdGg9InVybCgjY2xpcC0yKSI+CjxnIGNsaXAtcGF0aD0idXJsKCNjbGlwLTMpIj4KPHBhdGggZmlsbC1ydWxlPSJub256ZXJvIiBmaWxsPSIjMjgzZmY0IiBkPSJNIDgxNy42MjEwOTQgNDI5LjI5Njg3NSBMIDY0MS4yNzczNDQgNDMyLjI0MjE4OCBMIDY0My40NDkyMTkgNTYyLjMwMDc4MSBMIDgxOS43OTI5NjkgNTU5LjM1NTQ2OSBaIE0gODE3LjYyMTA5NCA0MjkuMjk2ODc1ICIvPgo8L2c+CjwvZz4KPC9zdmc+Cg=="
function sampleMark(N,still){
 const mask=document.createElement('canvas')
 mask.width=1043;mask.height=1163
 const ctx=mask.getContext('2d')
 ctx.drawImage(still,0,0,1043,1163)
 const pixels=ctx.getImageData(0,0,1043,1163).data
 let state=29
 const random=()=>((state=Math.imul(1664525,state)+1013904223>>>0)/4294967296)
 const out=[]
 for(let j=0;j<N;j++)for(let i=0;i<N;i++){
  const x=(i+.08+.84*random())/N-.5,y=(j+.08+.84*random())/N-.5
  const u=Math.floor(x*1000+521.5),v=Math.floor(581.5-y*1000)
  if(u>=0&&u<1043&&pixels[4*(v*1043+u)+3]>127)out.push(x,y,2*random()-1,2*random()-1)
 }
 return new Float32Array(out)
}
function initialState(W,still){
 let seed=108,N,data,home,mob,age,life,kind
const rnd=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
 const points=sampleMark(W<600?245:329,still)
 N=points.length/4
 data=new Float32Array(N*4);home=new Float32Array(N*2)
 ;[mob,age,life,kind]=Array.from({length:4},()=>new Float32Array(N))
 for(let i=0;i<N;i++){
  const t=rnd(),x=points[4*i],y=points[4*i+1]
  kind[i]=t<.50?0:t<.75?1:2
  mob[i]=.7+.6*rnd()
  home[2*i]=data[4*i]=x;home[2*i+1]=data[4*i+1]=y
  life[i]=1.45+rnd()*1.55;age[i]=rnd()*life[i]
  if(kind[i]===2){
   const q=rnd(),side=rnd()<.5?-1:1
   let X,Y
   if(q<.34){X=-.37+.067*side;Y=rnd()-.5}
   else if(q<.57){X=.366+.068*side;Y=.092+.405*rnd()}
   else if(q<.76){X=.366+.068*side;Y=-.5+.3*rnd()}
   else {const a=rnd()*Math.PI;X=(.279+.067*side)*Math.cos(a)+(a>Math.PI/2?-.083:.083);Y=-.21+(.277+.067*side)*Math.sin(a)}
   home[2*i]=data[4*i]=X+.003*(rnd()-.5);home[2*i+1]=data[4*i+1]=Y+.003*(rnd()-.5)
  }
  data[4*i+2]=kind[i]===2?.7+.65*rnd():1.05+rnd()**2*1.35
 }
 return {N,home,mob,age,life,kind,data}
}
function liquid(canvas,initial){
 const g=canvas.getContext('webgl2',{alpha:true,antialias:false})
 if(!g||!g.getExtension('EXT_color_buffer_float'))throw Error('需要支持浮点纹理的 WebGL 2 浏览器')
 const S=192,P=Math.ceil(Math.sqrt(initial.N)),tex=[],programs=[],verts=`#version 300 es
 out vec2 uv;
 void main(){uv=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(uv*2.-1.,0,1);}`
 function program(v,f){
  let p=g.createProgram()
  for(const [type,src] of [[g.VERTEX_SHADER,v],[g.FRAGMENT_SHADER,f]]){
   const sh=g.createShader(type);g.shaderSource(sh,src);g.compileShader(sh)
   if(!g.getShaderParameter(sh,g.COMPILE_STATUS))throw Error(g.getShaderInfoLog(sh))
   g.attachShader(p,sh);g.deleteShader(sh)
  }
  g.linkProgram(p);if(!g.getProgramParameter(p,g.LINK_STATUS))throw Error(g.getProgramInfoLog(p))
  programs.push(p);return p
 }
 function target(n=S,arr=null){
  const t=g.createTexture(),f=g.createFramebuffer()
  g.bindTexture(g.TEXTURE_2D,t)
  for(const k of [g.TEXTURE_WRAP_S,g.TEXTURE_WRAP_T])g.texParameteri(g.TEXTURE_2D,k,g.CLAMP_TO_EDGE)
  for(const k of [g.TEXTURE_MIN_FILTER,g.TEXTURE_MAG_FILTER])g.texParameteri(g.TEXTURE_2D,k,n===S&&!arr?g.LINEAR:g.NEAREST)
  g.texImage2D(g.TEXTURE_2D,0,n===S&&!arr?g.RGBA16F:g.RGBA32F,n,n,0,g.RGBA,g.FLOAT,arr)
  g.bindFramebuffer(g.FRAMEBUFFER,f);g.framebufferTexture2D(g.FRAMEBUFFER,g.COLOR_ATTACHMENT0,g.TEXTURE_2D,t,0)
  if(g.checkFramebufferStatus(g.FRAMEBUFFER)!==g.FRAMEBUFFER_COMPLETE)throw Error('浮点缓冲区不可用')
  const r={t,f,n};tex.push(r);return r
 }
 const shader=body=>program(verts,`#version 300 es
 precision highp float;precision highp sampler2D;
 in vec2 uv;out vec4 frag;
 uniform sampler2D A,B,C,D;
 uniform float dt,clock;
 uniform vec2 point,moveBy;
 const float h=1./192.;
 const vec2 X=vec2(h,0),Y=vec2(0,h);
 vec2 rot(vec2 x){return vec2(-x.y,x.x);}
 vec2 eddy(vec2 p,vec2 c,float r){vec2 d=p-c;return rot(d)*exp(-dot(d,d)/(r*r));}
 vec2 back(){vec2 v=texture(A,uv).xy;return uv-.5*dt*texture(A,uv-.25*dt*v).xy;}
 void main(){
 ${body}
 }`)
 // World coordinates span [-1,1]. Velocity is in logo heights / second.
 const transport=shader(`
 vec2 p=uv*2.-1.;
 vec2 q=back();
 vec2 v=texture(A,q).xy;
 vec2 avg=(texture(A,q-X).xy+texture(A,q+X).xy+texture(A,q-Y).xy+texture(A,q+Y).xy)*.25;
 v=mix(v,avg,min(.24,dt*2.4))*exp(-1.2*dt);
 vec2 d=p-point;
 float a=clamp(-dot(d,moveBy)/max(dot(moveBy,moveBy),.000001),0.,1.);
 vec2 r=d+a*moveBy;
 v+=moveBy*4.5*exp(-dot(r,r)*162.);
 float t=clock*.38;
 vec2 f=eddy(p,vec2(-.37+.11*sin(t),.25+.17*cos(t)),.21)*2.4
 -eddy(p,vec2(.28+.1*cos(t),.16+.09*sin(t)),.19)*2.8
 +eddy(p,vec2(.38,-.29+.13*sin(t)),.18)*2.1
 -eddy(p,vec2(-.26,-.24+.15*cos(t)),.2)*2.6;
 for(int i=0;i<10;i++){
   float b=float(i)*32.37;
   vec2 c=vec2(.52*sin(b+t*.83),.49*cos(3.15*b+t));
   f+=eddy(p,c,.096)*4.5*cos(b);
 }
 v+=dt*.32*f;
 frag=vec4(v*min(1.,3./max(.001,length(v))),0,1);`)
 const curl=shader(`float w=texture(A,uv+X).y-texture(A,uv-X).y-texture(A,uv+Y).x+texture(A,uv-Y).x;
 frag=vec4(w*.5,0,0,1);`)
 const confine=shader(`vec2 grad=vec2(abs(texture(B,uv+X).r)-abs(texture(B,uv-X).r),abs(texture(B,uv+Y).r)-abs(texture(B,uv-Y).r));
 vec2 v=texture(A,uv).xy-rot(grad)/(length(grad)+.0001)*texture(B,uv).r*dt*8.;
 v*=smoothstep(0.,.045,min(min(uv.x,1.-uv.x),min(uv.y,1.-uv.y)));
 frag=vec4(v,0,1);`)
 // Backward divergence paired with forward pressure gradient.
 const divergence=shader(`vec2 v=texture(A,uv).xy;
 frag=vec4(v.x-texture(A,uv-X).x+v.y-texture(A,uv-Y).y,0,0,1);`)
 const pressure=shader(`float p=texture(A,uv-X).r+texture(A,uv+X).r+texture(A,uv-Y).r+texture(A,uv+Y).r;
 frag=vec4((p-texture(B,uv).r)*.25,0,0,1);`)
 const project=shader(`float p=texture(B,uv).r;
 vec2 v=texture(A,uv).xy-vec2(texture(B,uv+X).r-p,texture(B,uv+Y).r-p);
 frag=vec4(v,0,1);`)
 const particle=shader(`
 vec4 prev=texture(B,uv),home=texture(C,uv),info=texture(D,uv);
 vec2 x=prev.xy,v=prev.zw;
 float type=home.z;
 if(type>1.5 && mod(clock+info.y,info.z)<dt){x=home.xy;v=vec2(0);}
 vec2 flow=texture(A,x*.5+.5).xy;
 float speed=length(flow);
 float pull=type<.5?8.5:(type<1.5?2.1:.27);
 float follow=type<.5?.46:(type<1.5?.94:1.);
 float fast=smoothstep(.24,1.1,speed);
 vec2 target=flow*mix(follow,1.,fast)+(home.xy-x)*pull*(1.-.83*fast)/home.w;
 v=mix(v,target,1.-exp(-dt*(type>1.5?42.:21.)));
 frag=vec4(x+v*dt,v);`)
 const dots=program(`#version 300 es
 precision highp float;precision highp sampler2D;
 uniform sampler2D A,B,C;
 uniform float scale,clock;
 uniform vec2 size;
 out float opacity;
 void main(){
 ivec2 id=ivec2(gl_VertexID%${P},gl_VertexID/${P});
 vec4 a=texelFetch(A,id,0),b=texelFetch(B,id,0),c=texelFetch(C,id,0);
 float age=mod(clock+c.y,c.z);
 opacity=b.z<.5?.97:(b.z<1.5?.8:.56*min(1.,min(age*3.,(c.z-age)*1.8)));
 gl_Position=vec4(a.xy*size,0,1);gl_PointSize=max(1.12,scale*c.x);
 }`,`#version 300 es
 precision highp float;in float opacity;out vec4 frag;
 void main(){float a=opacity*(1.-smoothstep(.22,.5,length(gl_PointCoord-.5)));frag=vec4(vec3(.11,.19,.955)*a,a);}`)
 const arr=()=>new Float32Array(P*P*4),H=arr(),I=arr(),Z=arr()
 for(let i=0;i<initial.N;i++){
  const x=initial.home[i*2],y=initial.home[i*2+1]
  H.set([x,y,initial.kind[i],initial.mob[i]],4*i);Z.set([x,y,0,0],4*i)
  I.set([initial.data[4*i+2],initial.age[i],initial.life[i],0],4*i)
 }
 let a=target(),b=target(),p=target(),q=target(),aux=target(),state=target(P,Z),next=target(P,arr()),home=target(P,H),info=target(P,I)
 const cache=new Map()
 function use(pr,out,inputs){
  g.useProgram(pr);g.bindFramebuffer(g.FRAMEBUFFER,out?out.f:null)
  g.viewport(0,0,out?out.n:canvas.width,out?out.n:canvas.height)
  if(!cache.has(pr))cache.set(pr,Object.fromEntries('A B C D point moveBy dt clock size scale'.split(' ').map(k=>[k,g.getUniformLocation(pr,k)])))
  const u=cache.get(pr)
  inputs.forEach((t,i)=>{g.activeTexture(g.TEXTURE0+i);g.bindTexture(g.TEXTURE_2D,t.t);g.uniform1i(u['ABCD'[i]],i)})
  return u
 }
 function pass(pr,out,...inputs){use(pr,out,inputs);g.drawArrays(g.TRIANGLES,0,3)}
 return {
  step(dt,time,x,y,dx,dy){
   g.disable(g.BLEND)
   const u=use(transport,b,[a])
   g.uniform1f(u.clock,time);g.uniform1f(u.dt,dt)
   g.uniform2f(u.point,x,y);g.uniform2f(u.moveBy,dx,dy);g.drawArrays(g.TRIANGLES,0,3)
   pass(curl,aux,b)
   g.uniform1f(use(confine,a,[b,aux]).dt,dt);g.drawArrays(g.TRIANGLES,0,3)
   pass(divergence,aux,a)
   for(let i=0;i<24;i++){pass(pressure,q,p,aux);[p,q]=[q,p]}
   pass(project,b,a,p);[a,b]=[b,a]
   const t=use(particle,next,[a,state,home,info])
   g.uniform1f(t.clock,time);g.uniform1f(t.dt,dt);g.drawArrays(g.TRIANGLES,0,3);[state,next]=[next,state]
  },
  draw(time,w,h,U,D){
   const t=use(dots,null,[state,home,info])
   g.uniform1f(t.clock,time);g.uniform2f(t.size,2*U/w,2*U/h);g.uniform1f(t.scale,D*Math.max(.85,U/(w<600?245:325)))
   g.enable(g.BLEND);g.blendFunc(g.ONE,g.ONE_MINUS_SRC_ALPHA);g.clear(g.COLOR_BUFFER_BIT);g.drawArrays(g.POINTS,0,initial.N)
  },
  dispose(){
   g.useProgram(null);g.bindFramebuffer(g.FRAMEBUFFER,null)
   for(const {f,t} of tex){g.deleteFramebuffer(f);g.deleteTexture(t)}
   programs.forEach(pr=>g.deleteProgram(pr));cache.clear()
  }
 }
}
// Pass a dedicated, sized, position:relative (or absolute) decorative container.
// Leave the host mounted only while the landing intro is visible.
export function mountHXFluid(host, { onReady, onFallback, pointerSurface = host } = {}) {
 const canvas=document.createElement('canvas'),still=new Image()
 const media=matchMedia('(prefers-reduced-motion: reduce)')
 const events=new AbortController(),signal=events.signal
 const listen=(el,type,fn)=>el.addEventListener(type,fn,{passive:true,signal})
 let gpu,frame=0,last=0,time=0,W,H,D,U,mouse=null,prev=null,visible=true,broken=false,ready=false,decoded=false
 still.alt='';still.src=svgURL
 for(const node of [canvas,still]){
  node.setAttribute('aria-hidden','true')
  Object.assign(node.style,{position:'absolute',inset:'0',margin:'auto',pointerEvents:'none',display:'block'})
  host.appendChild(node)
 }
 Object.assign(canvas.style,{width:'100%',height:'100%'})
 function clearPointer(){mouse=prev=null}
 function resize(){
  W=Math.max(1,host.clientWidth);H=Math.max(1,host.clientHeight)
  D=Math.min(2,devicePixelRatio||1);U=Math.min(.53*H,.59*W,485)
  still.style.height=U*1.163+'px';still.style.width='auto'
  if(canvas.width!==Math.round(W*D))canvas.width=Math.round(W*D)
  if(canvas.height!==Math.round(H*D))canvas.height=Math.round(H*D)
  clearPointer()
 }
 function fallback(e){
  if(signal.aborted||broken)return
  broken=true;cancelAnimationFrame(frame);canvas.style.display='none';still.style.display='block'
  onFallback?.(e)
  if(!ready){ready=true;onReady?.()}
 }
 function render(ms){
  if(signal.aborted||broken)return
  const dt=last?Math.max(.001,Math.min(.035,(ms-last)*.001)):1/60
  last=ms;time+=dt
  const x=mouse?.x??9,y=mouse?.y??9
  let dx=prev?x-prev.x:0,dy=prev?y-prev.y:0
  const distance=Math.hypot(dx,dy)
  const gain=distance>.65?0:Math.min(1,.11/Math.max(.00001,distance),4*dt/Math.max(.00001,distance))
  prev=mouse
  gpu.step(dt,time,x,y,dx*gain,dy*gain)
  gpu.draw(time,W,H,U,D)
  frame=requestAnimationFrame(render)
  if(!ready){ready=true;onReady?.()}
 }
 function sync(){
  if(signal.aborted||broken||!decoded)return
  cancelAnimationFrame(frame);last=0;clearPointer()
  const off=media.matches
  canvas.style.display=off?'none':'block';still.style.display=off?'block':'none'
  if(off){if(!ready){ready=true;onReady?.()}return}
  if(document.hidden||!visible)return
  try{
   if(!gpu)gpu=liquid(canvas,initialState(W,still))
   render(performance.now())
  }catch(e){fallback(e)}
 }
 function move(e){
  if(!e.isPrimary||media.matches||!visible||broken)return
  if(e.target.closest?.('button,input,textarea,a,select,[role="button"],[contenteditable]'))return clearPointer()
  const rect=host.getBoundingClientRect()
  if(!rect.width||!rect.height||e.clientX<rect.left||e.clientX>rect.right||e.clientY<rect.top||e.clientY>rect.bottom)return clearPointer()
  mouse={x:((e.clientX-rect.left)/rect.width-.5)*W/U,y:(.5-(e.clientY-rect.top)/rect.height)*H/U}
 }
 listen(pointerSurface,'pointermove',move)
 for(const type of ['pointerleave','pointercancel','pointerup'])listen(pointerSurface,type,clearPointer)
 listen(window,'blur',clearPointer);listen(window,'resize',resize)
 listen(document,'visibilitychange',sync);listen(media,'change',sync)
 listen(canvas,'webglcontextlost',fallback)
 const ro=new ResizeObserver(resize),io=new IntersectionObserver(([entry])=>{
  if(visible!==entry.isIntersecting){visible=entry.isIntersecting;sync()}
 })
 resize();ro.observe(host);io.observe(host)
 still.decode().then(()=>{decoded=true;sync()}).catch(fallback)
 return ()=>{events.abort();cancelAnimationFrame(frame);io.disconnect();ro.disconnect();gpu?.dispose();canvas.remove();still.remove()}
}
