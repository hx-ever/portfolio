const svgURL="data:image/svg+xml;base64,PD94bWwgdmVyc2lvbj0iMS4wIiBlbmNvZGluZz0iVVRGLTgiPz4KPHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHhtbG5zOnhsaW5rPSJodHRwOi8vd3d3LnczLm9yZy8xOTk5L3hsaW5rIiB3aWR0aD0iMjA4LjUyIiBoZWlnaHQ9IjIzMi41NSIgdmlld0JveD0iNjI2LjI4IDM0NC43NSAyMDguNTIgMjMyLjU1Ij4KPGRlZnM+CjxjbGlwUGF0aCBpZD0iY2xpcC0wIj4KPHBhdGggY2xpcC1ydWxlPSJub256ZXJvIiBkPSJNIDc4OS44NDc2NTYgMzU5Ljc0NjA5NCBMIDgxNy42Njc5NjkgMzU5Ljc0NjA5NCBMIDgxNy42Njc5NjkgNDQxLjM3ODkwNiBMIDc4OS44NDc2NTYgNDQxLjM3ODkwNiBaIE0gNzg5Ljg0NzY1NiAzNTkuNzQ2MDk0ICIvPgo8L2NsaXBQYXRoPgoKPGNsaXBQYXRoIGlkPSJjbGlwLTEiPgo8cGF0aCBjbGlwLXJ1bGU9Im5vbnplcm8iIGQ9Ik0gNjQzLjQwMjM0NCAzNjIuNSBMIDY3MC4zMDQ2ODggMzYyLjUgTCA2NzAuMzA0Njg4IDU1OS4zOTA2MjUgTCA2NDMuNDAyMzQ0IDU1OS4zOTA2MjUgWiBNIDY0My40MDIzNDQgMzYyLjUgIi8+CjwvY2xpcFBhdGg+Cgo8Y2xpcFBhdGggaWQ9ImNsaXAtMiI+CjxwYXRoIGNsaXAtcnVsZT0ibm9uemVybyIgZD0iTSA2NDMgNDMyIEwgODE4IDQzMiBMIDgxOCA1NjAgTCA2NDMgNTYwIFogTSA2NDMgNDMyICIvPgo8L2NsaXBQYXRoPgo8Y2xpcFBhdGggaWQ9ImNsaXAtMyI+CjxwYXRoIGNsaXAtcnVsZT0ibm9uemVybyIgZD0iTSA3MTIuNDk2MDk0IDQzMi4yMDcwMzEgQyA2NTQuMTAxNTYyIDQzMi4yMDcwMzEgNjQzLjQwMjM0NCA0OTEuNTE5NTMxIDY0My40MDIzNDQgNDkxLjUxOTUzMSBMIDY0My40MDIzNDQgNTU5LjM5MDYyNSBMIDY3MS41MjczNDQgNTU5LjM5MDYyNSBMIDY3MS4yMjI2NTYgNTAwLjk5NjA5NCBDIDY3MC42MTMyODEgNDYxLjU1ODU5NCA3MTEuMjczNDM4IDQ2MC45NDUzMTIgNzExLjI3MzQzOCA0NjAuOTQ1MzEyIEwgNzQ1LjgyMDMxMiA0NjAuNjQwNjI1IEMgNzkwLjQ1NzAzMSA0NjAuMzM1OTM4IDc4OS44NDc2NTYgNDk5LjE2NDA2MiA3ODkuODQ3NjU2IDQ5OS4xNjQwNjIgTCA3ODkuODQ3NjU2IDU1OS4zOTA2MjUgTCA4MTcuNjY3OTY5IDU1OS4zOTA2MjUgTCA4MTcuNjY3OTY5IDQ5OS43NzM0MzggQyA4MTcuMzYzMjgxIDQzMi41MTE3MTkgNzQ3Ljk2MDkzOCA0MzIuMjA3MDMxIDc0Ny45NjA5MzggNDMyLjIwNzAzMSBaIE0gNzEyLjQ5NjA5NCA0MzIuMjA3MDMxICIvPgo8L2NsaXBQYXRoPgoKPC9kZWZzPgo8ZyBjbGlwLXBhdGg9InVybCgjY2xpcC0wKSI+CjxwYXRoIGZpbGwtcnVsZT0ibm9uemVybyIgZmlsbD0iIzI4M2ZmNCIgZD0iTSA4MTcuNjY3OTY5IDM1OS43NDYwOTQgTCA3ODkuODQ3NjU2IDM1OS43NDYwOTQgTCA3ODkuODQ3NjU2IDQ0MS4zNzg5MDYgTCA4MTcuNjY3OTY5IDQ0MS4zNzg5MDYgWiBNIDgxNy42Njc5NjkgMzU5Ljc0NjA5NCAiLz4KPC9nPgo8ZyBjbGlwLXBhdGg9InVybCgjY2xpcC0xKSI+CjxwYXRoIGZpbGwtcnVsZT0ibm9uemVybyIgZmlsbD0iIzI4M2ZmNCIgZD0iTSA2NzAuMzA0Njg4IDM2Mi41IEwgNjQzLjQwMjM0NCAzNjIuNSBMIDY0My40MDIzNDQgNTU5LjM5MDYyNSBMIDY3MC4zMDQ2ODggNTU5LjM5MDYyNSBaIE0gNjcwLjMwNDY4OCAzNjIuNSAiLz4KPC9nPgo8ZyBjbGlwLXBhdGg9InVybCgjY2xpcC0yKSI+CjxnIGNsaXAtcGF0aD0idXJsKCNjbGlwLTMpIj4KPHBhdGggZmlsbC1ydWxlPSJub256ZXJvIiBmaWxsPSIjMjgzZmY0IiBkPSJNIDgxNy42MjEwOTQgNDI5LjI5Njg3NSBMIDY0MS4yNzczNDQgNDMyLjI0MjE4OCBMIDY0My40NDkyMTkgNTYyLjMwMDc4MSBMIDgxOS43OTI5NjkgNTU5LjM1NTQ2OSBaIE0gODE3LjYyMTA5NCA0MjkuMjk2ODc1ICIvPgo8L2c+CjwvZz4KPC9zdmc+Cg=="
// Measure local coverage rather than classifying a point as inside or outside.
// A separable Gaussian on the mask is computed once, never on the rendered frame.
function sampleMark(N,still,softness){
 const L=360,S=256,mask=document.createElement('canvas')
 mask.width=mask.height=L
 const ctx=mask.getContext('2d')
 ctx.drawImage(still,(L-1.043*S)/2,(L-1.163*S)/2,1.043*S,1.163*S)
 const pixels=ctx.getImageData(0,0,L,L).data
 const raw=new Float32Array(L*L)
 for(let j=0;j<raw.length;j++)raw[j]=pixels[j*4+3]/255
 function soften(sigma){
  const pass=new Float32Array(L*L),field=new Float32Array(L*L)
  const radius=Math.ceil(sigma*S*3)
  const weights=Float32Array.from({length:radius*2+1},(_,i)=>Math.exp(-.5*((i-radius)/(sigma*S))**2))
  const total=weights.reduce((a,b)=>a+b,0)
  for(let i=0;i<weights.length;i++)weights[i]/=total
  for(let k=0;k<2;k++){
   const src=k?pass:raw,dest=k?field:pass,stride=k?L:1
   for(let j=0;j<src.length;j++){
    const q=src[j]
    if(q===0)continue
    const c=k?Math.floor(j/L):j%L
    const hi=Math.min(radius,L-1-c)
    for(let i=Math.max(-radius,-c);i<=hi;i++)dest[j+i*stride]+=weights[i+radius]*q
   }
  }
  return field
 }
 const body=soften(.010+.023*softness),mist=soften(.024+.061*softness)
 let seed=108
 const rnd=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
 const out=[]
 // Warp density locally to keep the grain from following parallel contour bands.
 const count=Math.ceil(1.36*N)
 for(let j=0;j<count;j++)for(let i=0;i<count;i++){
  const x=(i+rnd())/N-.68,y=(j+rnd())/N-.68
  const u=x+(.35+softness)*(.009*Math.sin(30*y+9*x)+.0045*Math.cos(67*y-27*x))
  const v=y+(.35+softness)*(.010*Math.cos(24*x-13*y)+.003*Math.sin(59*x+51*y))
  const idx=Math.floor(L/2+S*u)+L*Math.floor(L/2-S*v)
  // Keep the small diagonal notch below the detached stroke readable.
  // A continuous reduction in density leaves individual grains free to cross.
  const nx=x-.31,ny=y-.061
  const gap=Math.exp(-((nx*.8-ny*.6)**2/.013+(nx*.6+ny*.8)**2/.00106))
  const d=(.76*body[idx]+.24*mist[idx])*(1-.95*gap)
  if(rnd()<d)out.push(x,y,d)
 }
 return {points:out,rnd}
}
function initialState(W,still,softness){
 const {points,rnd}=sampleMark(W<600?245:329,still,softness)
 const N=points.length/3,home=new Float32Array(N*2)
 const [size,density]=Array.from({length:2},()=>new Float32Array(N))
 for(let i=0;i<N;i++){
  const x=points[3*i],y=points[3*i+1],d=points[3*i+2]
  home[2*i]=x;home[2*i+1]=y;density[i]=d
  // Preserve the previous dot-size sequence without per-grain lifetime timers.
  rnd();rnd();rnd();rnd()
  size[i]=(.99+rnd()**2*1.43)*(.89+.14*d)
 }
 return {N,home,size,density}
}
// Latest arrival is 0.685 s of drift plus 2.19 s of travel. Keep the
// live fluid running during the entire entrance and after the last arrival.
const ASSEMBLY_SECONDS=2.9

// A packet holds neighbouring grains of the finished mark. Spread the packets
// across the screen by rank so the starting cloud has no logo silhouette.
// Keep each grain’s index, home and opacity throughout the flight.
function launchField(initial,cloud){
 const cells=new Map(),packets=[]
 // Jitter the cells so adjacent packets interleave as they settle.
 const cellsPerUnit=Math.sqrt(initial.N)*.39
 const stride=Math.ceil(1.36*cellsPerUnit)+4
 const cell=value=>Math.floor(value*cellsPerUnit+2.8*(Math.random()-.5))
 for(let i=0;i<initial.N;i++){
  const x=initial.home[2*i],y=initial.home[2*i+1]
  const key=cell(x)+stride*cell(y)
  let packet=cells.get(key)
  if(!packet){
   packet={x,y,ids:[]}
   cells.set(key,packet);packets.push(packet)
  }
  packet.ids.push(i)
 }
 // Match broad regions of the cloud to their nearest strokes. Jitter the
 // mapping so that particles approach each stroke from different directions.
 packets.sort((a,b)=>a.y-b.y)
 const band=Math.ceil(packets.length/10)
 for(let start=0;start<packets.length;start+=band){
  const row=packets.slice(start,start+band).sort((a,b)=>a.x-b.x)
  for(let j=0;j<row.length;j++){
   const x=3.6*((j+Math.random())/row.length-.5)+.58*(Math.random()-.5)
   const y=3.6*((start+Math.random()*row.length)/packets.length-.5)
   const lag=Math.random(),skew=Math.random()
   const origin=[x,y,lag,skew]
   for(const i of row[j].ids)cloud.set(origin,4*i)
  }
 }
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
 uniform float dt,clock,air;
 uniform vec2 point,moveBy;
 const float h=1./192.;
 const vec2 X=vec2(h,0),Y=vec2(0,h);
 vec2 rot(vec2 x){return vec2(-x.y,x.x);}
 // A travelling patch of moving air. The return flow on its flanks is
 // the rotated gradient of a smooth stream function, not a per-dot offset.
 float weather(float n){return fract(52.982*n*fract(.06711056*n+.113));}
 vec2 breeze(vec2 p,float seconds,float slot){
   float eventId=floor(seconds/3.65)+slot;
   float start=eventId*3.65+.83*(weather(eventId+14.)-.5);
   float phase=clamp((seconds-start)/(3.90+.92*weather(eventId+7.)),0.,1.);
   float ramp=smoothstep(0.,.33,phase)*(1.-smoothstep(.61,1.,phase));
   float angle=.48*(weather(eventId+21.)-.5)+.14;
   vec2 dir=vec2(cos(angle),sin(angle)),side=rot(dir);
   float crosswind=.72*(weather(eventId+19.)-.5);
   vec2 r=p-dir*mix(-.94,.94,phase)-side*crosswind;
   float width=.17+.085*weather(eventId+9.);
   float x=dot(r,dir)/.39,y=dot(r,side)/width;
   float amp=.093+.060*weather(eventId+27.);
   return amp*ramp*exp(-.5*(x*x+y*y))*((1.-y*y)*dir+(width/.39)*x*y*side);
 }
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
 // Apply the external force to the shared velocity grid before projection.
 float seconds=clock+.42;
 v+=dt*air*(breeze(p,seconds,-1.)+breeze(p,seconds,0.)+breeze(p,seconds,1.));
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
 // Persistent particles respond to local drag and elastic restoring force.
 // The movement is shared by neighbours, with slightly looser attachment at the rim.
 vec2 flow=texture(A,x*.5+.5).xy;
 float d=smoothstep(.10,.98,info.w);
 float pull=mix(3.1,6.8,d);
 float follow=mix(.87,.59,d);
 float fast=smoothstep(.19,1.05,length(flow));
 vec2 target=flow*mix(follow,1.,fast)+(home.xy-x)*pull*(1.-.75*fast);
 v=mix(v,target,1.-exp(-dt*16.));
 frag=vec4(x+v*dt,v);`)
 const dots=program(`#version 300 es
 precision highp float;precision highp sampler2D;
 uniform sampler2D A,B,C,D;
 uniform float scale,phase,intro;
 uniform vec2 size;
 out float opacity;out vec3 ink;
 void main(){
 ivec2 id=ivec2(gl_VertexID%${P},gl_VertexID/${P});
 vec4 a=texelFetch(A,id,0),c=texelFetch(C,id,0);
 // A single point pass. No opacity ramp or second layer for the logo.
 opacity=mix(.45,.98,sqrt(c.w));
 vec2 position=a.xy*size;
 float diameter=max(1.12,scale*c.x);
 ink=vec3(.11,.19,.955);
 if(intro<${ASSEMBLY_SECONDS}){
   vec4 seed=texelFetch(D,id,0);
   // Isotropic coordinates across landscape and portrait viewports.
   vec2 frame=max(size.x,size.y)/size;
   vec2 p=seed.xy*frame;
   float t=intro;
   float timing=.5+.5*sin(2.4*p.x+1.35*p.y+phase);
   float pocket=.5+.5*sin(2.6*p.y-1.65*p.x+1.2*sin(2.3*p.x+phase)+phase);
   float lag=smoothstep(.04,.96,.45*pocket+.55*seed.z);
   float tail=lag*lag*lag;
   float reach=smoothstep(.12,2.35,length(p-texelFetch(B,id,0).xy*size*frame));
   float delay=.075+.13*timing+.16*lag+.32*tail;
   float duration=1.10+.18*reach+.63*lag+.28*tail;
   float u=clamp((t-delay)/duration,0.,1.);
   // Each packet has its own acceleration. Small differences between grains
   // stretch a packet into a wisp while it is moving.
   vec2 grain=c.yz;
   u+=(.46-.92*seed.w+.077*grain.x)*u*(1.-u);
   float gather=clamp(u*u*u*(10.+u*(-15.+6.*u)),0.,1.);
   float wind=phase+(.84+.28*seed.z)*t;
   vec2 q=p;
   q.x+=.33*sin(2.6*q.y+wind)+.12*cos(4.4*q.y-1.2*wind);
   q.y+=.32*cos(2.2*q.x-1.1*wind)+.09*sin(5.2*q.x+wind);
   q.x+=.16*sin(3.3*q.y-1.42*wind);
   float eddy=sin(2.1*p.y+.86*p.x+phase)+.55*cos(2.8*p.x-1.5*p.y);
   float angle=(.60+.35*eddy+.10*grain.y)*gather;
   float sn=sin(angle),cs=cos(angle);
   vec2 path=mat2(cs,sn,-sn,cs)*q;
   float spread=.001+.003*seed.w;
   path+=grain*(spread+.052*gather);
   // Join this grain's own moving GPU state with zero relative velocity.
   position=mix(path/frame,position,gather);
   // Give the leading grains weight while the packet is still together.
   float loose=1.-gather;
   float weight=1.-smoothstep(.03,.82,length(grain));
   diameter+=scale*(.32+weight*(1.6+3.1*seed.w))*loose*(.45+.55*loose);
   ink+=vec3(.30,.34,.045)*loose*(.16+.84*seed.z);
 }
 gl_Position=vec4(position,0,1);gl_PointSize=diameter;
 }`,`#version 300 es
 precision highp float;in float opacity;in vec3 ink;out vec4 frag;
 void main(){float a=opacity*(1.-smoothstep(.22,.5,length(gl_PointCoord-.5)));frag=vec4(ink*a,a);}`)
 const arr=()=>new Float32Array(P*P*4),H=arr(),I=arr(),Z=arr(),cloud=arr()
 // Only the opening changes on reload. Mark samples and idle physics stay fixed.
 const phase=Math.random()*Math.PI*2
 launchField(initial,cloud)
 for(let i=0;i<initial.N;i++){
  const x=initial.home[i*2],y=initial.home[i*2+1]
  H.set([x,y,0,0],4*i);Z.set([x,y,0,0],4*i)
  const r=Math.sqrt(Math.random()),angle=2*Math.PI*Math.random()
  I.set([initial.size[i],r*Math.cos(angle),r*Math.sin(angle),initial.density[i]],4*i)
 }
 let a=target(),b=target(),p=target(),q=target(),aux=target(),state=target(P,Z),next=target(P,arr()),home=target(P,H),info=target(P,I),spawn=target(P,cloud)
 const cache=new Map()
 function bindProgram(pr,out,inputs){
  g.useProgram(pr);g.bindFramebuffer(g.FRAMEBUFFER,out?out.f:null)
  g.viewport(0,0,out?out.n:canvas.width,out?out.n:canvas.height)
  if(!cache.has(pr))cache.set(pr,Object.fromEntries('A B C D point moveBy dt clock air size scale intro phase'.split(' ').map(k=>[k,g.getUniformLocation(pr,k)])))
  const u=cache.get(pr)
  inputs.forEach((t,i)=>{g.activeTexture(g.TEXTURE0+i);g.bindTexture(g.TEXTURE_2D,t.t);g.uniform1i(u['ABCD'[i]],i)})
  return u
 }
 function pass(pr,out,...inputs){bindProgram(pr,out,inputs);g.drawArrays(g.TRIANGLES,0,3)}
 return {
  step(dt,time,x,y,dx,dy,air){
   g.disable(g.BLEND)
   const u=bindProgram(transport,b,[a])
   g.uniform1f(u.air,air);g.uniform1f(u.clock,time);g.uniform1f(u.dt,dt)
   g.uniform2f(u.point,x,y);g.uniform2f(u.moveBy,dx,dy);g.drawArrays(g.TRIANGLES,0,3)
   pass(curl,aux,b)
   g.uniform1f(bindProgram(confine,a,[b,aux]).dt,dt);g.drawArrays(g.TRIANGLES,0,3)
   pass(divergence,aux,a)
   for(let i=0;i<24;i++){pass(pressure,q,p,aux);[p,q]=[q,p]}
   pass(project,b,a,p);[a,b]=[b,a]
   const t=bindProgram(particle,next,[a,state,home,info])
   g.uniform1f(t.clock,time);g.uniform1f(t.dt,dt);g.drawArrays(g.TRIANGLES,0,3);[state,next]=[next,state]
  },
  draw(w,h,U,D,intro){
   const t=bindProgram(dots,null,[state,home,info,spawn])
   g.uniform1f(t.intro,intro)
   g.uniform1f(t.phase,phase)
   g.uniform2f(t.size,2*U/w,2*U/h);g.uniform1f(t.scale,D*Math.max(.85,U/(w<600?245:325)))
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
export function mountHXFluid(host, { onReady, onFallback, pointerSurface = host, softness = 0.08, airflow = 0.50 } = {}) {
 const canvas=document.createElement('canvas'),still=new Image()
 const media=matchMedia('(prefers-reduced-motion: reduce)')
 const events=new AbortController(),signal=events.signal
 const listen=(el,type,fn)=>el.addEventListener(type,fn,{passive:true,signal})
 let gpu,frame=0,last=null,time=0,intro=0,W,H,D,U,mouse=null,prev=null,visible=true,broken=false,ready=false,decoded=false
 // A cold WebGL start can stall the first frame. Absorb up to 600 ms
 // while leaving at least 300 ms for the settled mark in the 3.8 s intro.
 let stallAllowance=.6
 still.alt='';still.src=svgURL
 for(const node of [canvas,still]){
  node.setAttribute('aria-hidden','true')
  Object.assign(node.style,{position:'absolute',inset:'0',margin:'auto',pointerEvents:'none',display:'block'})
  host.appendChild(node)
 }
 still.style.display=media.matches?'block':'none'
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
  const elapsed=last===null?0:Math.max(0,(ms-last)*.001)
  const dt=elapsed?Math.max(.001,Math.min(.035,elapsed)):1/60
  if(intro<ASSEMBLY_SECONDS){
   const stall=Math.min(stallAllowance,Math.max(0,elapsed-1/15))
   stallAllowance-=stall
   intro=Math.min(ASSEMBLY_SECONDS,intro+(elapsed-stall))
  }
  last=ms;time+=dt
  const x=mouse?.x??9,y=mouse?.y??9
  let dx=prev?x-prev.x:0,dy=prev?y-prev.y:0
  const distance=Math.hypot(dx,dy)
  const gain=distance>.65?0:Math.min(1,.11/Math.max(.00001,distance),4*dt/Math.max(.00001,distance))
  prev=mouse
  gpu.step(dt,time,x,y,dx*gain,dy*gain,Math.max(0,Math.min(2,airflow)))
  gpu.draw(W,H,U,D,intro)
  frame=requestAnimationFrame(render)
  if(!ready){ready=true;onReady?.()}
 }
 function sync(){
  if(signal.aborted||broken||!decoded)return
  cancelAnimationFrame(frame);last=null;clearPointer()
  const off=media.matches
  canvas.style.display=off?'none':'block';still.style.display=off?'block':'none'
  if(off){intro=ASSEMBLY_SECONDS;if(!ready){ready=true;onReady?.()}return}
  if(document.hidden||!visible)return
  try{
   if(!gpu)gpu=liquid(canvas,initialState(W,still,Math.min(1,Math.max(0,softness))))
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
