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
// Keep the soft outline and reduce touching pairs in the stroke interiors.
// sampleMark emits one jittered sample per cell, so look in adjacent cells.
function separate(home,resolution){
 const n=home.length/2,stride=Math.ceil(resolution*1.36)+4
 const buckets=new Int32Array(stride*stride),next=new Int32Array(n)
 const gap=.64/resolution
 for(let pass=0;pass<3;pass++){
  buckets.fill(-1)
  for(let i=0;i<n;i++){
   const x=home[2*i],y=home[2*i+1]
   const slot=2+Math.floor((x+.68)*resolution)+(2+Math.floor((y+.68)*resolution))*stride
   for(let v=-stride;v<=stride;v+=stride)for(let k=slot+v-1;k<=slot+v+1;k++){
    for(let j=buckets[k];j>=0;j=next[j]){
     const dx=x-home[2*j],dy=y-home[2*j+1],d=dx*dx+dy*dy
     if(d>=gap*gap||d===0)continue
     const s=.49*(gap/Math.sqrt(d)-1)
     home[2*i]+=dx*s;home[2*i+1]+=dy*s
     home[2*j]-=dx*s;home[2*j+1]-=dy*s
    }
   }
   next[i]=buckets[slot];buckets[slot]=i
  }
 }
}
function initialState(W,still,softness){
 const resolution=W<600?106:150
 const {points,rnd}=sampleMark(resolution,still,softness)
 const N=points.length/3,home=new Float32Array(N*2)
 const [size,density]=Array.from({length:2},()=>new Float32Array(N))
 for(let i=0;i<N;i++){
  const x=points[3*i],y=points[3*i+1],d=points[3*i+2]
  home[2*i]=x;home[2*i+1]=y;density[i]=d
  size[i]=(2.08+2.45*rnd()**1.68)*(.89+.14*d)
 }
 separate(home,resolution)
 return {N,home,size,density}
}
// Latest possible arrival is 1.42 × .72 + 1.95 = 2.9724 s.
const ASSEMBLY_SECONDS=3.0

// Plan one distinct, permanent path per sampled HX point. One circumference
// coordinate, one schedule and two Bézier controls per particle. Route choice
// happens once, before the first frame. There is no on-frame random noise.
function planRoutes({N,home},launch,details,targets,phase,W,H,random){
 const short=Math.min(W,H),ex=W/short,ey=H/short
 const unit=2*Math.min(.53*H,.59*W,485)/short
 const TAU=2*Math.PI,offset=random(),golden=.618033988749895
 const bearing=new Float32Array(N),order=new Uint32Array(N)
 for(let i=0;i<N;i++){
  const x=home[i*2],y=home[i*2+1]
  bearing[i]=(Math.atan2(y,x)+TAU+1.4*(random()+random()-1))%TAU
  order[i]=i
 }
 order.sort((a,b)=>bearing[a]-bearing[b])
 // Approximate space-time clearance with a local occupancy grid. Prefer a
 // free curve while allowing legitimate crossings and dense final strokes.
 // A 4096-step sine table for scoring only. The renderer evaluates the
 // continuous curves, independent of this sampling grid.
 const table=Float32Array.from({length:4096},(_,i)=>Math.sin(TAU*i/4096))
 const sn=t=>table[Math.round(t*(4096/TAU))&4095]
 const cs=t=>table[(Math.round(t*(4096/TAU))+1024)&4095]
 const hz=24,steps=1+Math.ceil(ASSEMBLY_SECONDS*hz)
 const spacing=Math.max(.0135,ex/400,ey/400),cols=Math.ceil(2*ex/spacing)+8,rows=Math.ceil(2*ey/spacing)+8
 const plane=cols*rows
 const cost=new Uint8Array(plane*steps)
 const samples=new Int32Array(steps),saved=new Int32Array(steps)
 const bound=(q,extent)=>q/Math.sqrt(1+(q/(.90*extent))**2)
 const d=.042,rx=ex+d,ry=ey+d
 const permutation=Uint32Array.from({length:N},(_,i)=>i)
 for(let j=0;j<N;j++){
  const ix=j+Math.floor(random()*(N-j))
  const rank=permutation[ix]
  permutation[ix]=permutation[j]
  // Shuffle to distribute any first-choice advantage around the screen.
  const i=order[rank],k=4*i
  const edge=(rank+.15+.70*random())/N
  const release=(offset+rank*golden+.004*random())%1
  let x=rx,y=edge*4*(rx+ry)
  if(y>ry){
   let s=y-ry
   if(s<2*rx){x=rx-s;y=ry}
   else if((s-=2*rx)<2*ry){x=-rx;y=ry-s}
   else if((s-=2*ry)<2*rx){x=s-rx;y=-ry}
   else y=-ry+s-2*rx
  }
  const tx=home[i*2]*unit,ty=home[i*2+1]*unit
  const ax=tx-x,ay=ty-y,distance=Math.sqrt(ax*ax+ay*ay)
  const nx=-ay*Math.min(1,1.3/distance),ny=ax*Math.min(1,1.3/distance)
  const turn=TAU*edge
  const wind=.43*Math.sin(2*turn+phase)+.26*Math.cos(3*turn-phase)
  const sector=.50+.30*Math.cos(2*turn-phase)+.20*Math.sin(3*turn+phase)
  const delay=.01+.51*sector+(1.41-.51*sector)*release**.82
  const duration=1.05+.47*Math.min(1,distance/2.15)+.43*random()-.28*delay
  const skew=.82*(random()-.5)-.19
  launch[k]=edge;launch[k+1]=skew;launch[k+2]=delay;launch[k+3]=duration
  let best=Infinity,count=0
  const bendSeed=random(),hookSeed=random()
  for(let trial=0;trial<5;trial++){
   // Rotate through independent alternatives without changing other flights.
   const side=wind+.88*(2*((bendSeed+.754877666*trial)%1)-1)
   const hook=2*((hookSeed+.569840291*trial)%1)-1
   const h1x=bound(x+ax*(.64+.18*hook)+nx*side,ex)
   const h1y=bound(y+ay*(.64+.18*hook)+ny*side,ey)
   const h2x=bound(tx-nx*(.49*hook-.33*side)-ax*(.17+.17*side),ex)
   const h2y=bound(ty-ny*(.49*hook-.33*side)-ay*(.17+.17*side),ey)
   let score=0,n=0
   for(let f=Math.ceil(delay*hz);f<steps;f++){
    const u=(f/hz-delay)/duration
    if(u>=1)break
    const t=u+skew*u*(1-u),p=t+t*t*(1-t),v=1-p
    if(p>.84)break
    let px=x*v*v*v+3*p*v*(v*h1x+p*h2x)+tx*p*p*p
    let py=y*v*v*v+3*p*v*(v*h1y+p*h2y)+ty*p*p*p
    // Evaluate the same transverse shears used by the vertex shader.
    const time=f/hz,fade=16*p*p*v*v
    px+=fade*(.078*sn(3.3*py+phase+1.9*time)+.029*cs(5.1*py-1.3*time))
    py+=fade*(.080*cs(2.8*px-phase-1.6*time)+.024*sn(5.3*px+1.4*time))
    const cell=f*plane+(4+Math.floor((py+ey)/spacing))*cols+4+Math.floor((px+ex)/spacing)
    score+=cost[cell]*(1-p*p)
    samples[n++]=cell
    if(score>=best)break
   }
   if(score<best){
    details[k+1]=h1x/ex;details[k+2]=h1y/ey
    targets[k+2]=h2x/ex;targets[k+3]=h2y/ey
    best=score;count=n;saved.set(samples)
   }
   if(best===0)break
  }
  for(let m=0;m<count;m++){
   const c=saved[m]
   cost[c]+=6
   cost[c-1]++;cost[c+1]++;cost[c-cols]++;cost[c+cols]++
  }
 }
}
function liquid(canvas,initial,width,height){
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
 uniform sampler2D A,B,C,D,E;
 uniform float scale,phase,intro,turn,settle;
 uniform vec2 size;
 out float opacity; out vec3 pigment;
 // Walk counterclockwise from the middle of the right edge. Add clearance for
 // the full point sprite. Nothing is scaled, faded or drawn over the mark.
 vec2 perimeter(float id,vec2 e){
   float s=id*4.*(e.x+e.y);
   vec2 p=vec2(e.x,s);
   if(s>e.y){
     s-=e.y;
     if(s<2.*e.x)return vec2(e.x-s,e.y);
     s-=2.*e.x;
     if(s<2.*e.y)return vec2(-e.x,e.y-s);
     s-=2.*e.y;
     if(s<2.*e.x)return vec2(s-e.x,-e.y);
     return vec2(e.x,-e.y+s-2.*e.x);
   }
   return p;
 }
 void main(){
   ivec2 id=ivec2(gl_VertexID%${P},gl_VertexID/${P});
   vec4 a=texelFetch(A,id,0),c=texelFetch(C,id,0);
   opacity=mix(.57,.98,sqrt(c.w))*mix(.64,1.,smoothstep(1.85,3.8,c.x));
   gl_PointSize=max(1.12,scale*c.x);
   vec2 position=a.xy*size;
   if(intro<${ASSEMBLY_SECONDS.toFixed(2)}){
     vec4 r=texelFetch(D,id,0);
     vec2 e=max(size.x,size.y)/size;
     vec2 start=perimeter(r.x,e+.042);
     vec2 h1=c.yz*e,h2=texelFetch(B,id,0).zw*e;
     float u=clamp((intro-r.z)/r.w,0.,1.);
     // Distinct velocity profiles with zero final velocity relative to the
     // moving target. An exact one-to-one handoff to the live fluid.
     float t=u+r.y*u*(1.-u);
     float p=t+t*t*(1.-t),v=1.-p;
     vec2 P=start*v*v*v+3.*p*v*(v*h1+p*h2)+position*e*p*p*p;
     // Composed transverse shears add a broad drift without point sources.
     float w=16.*p*p*v*v;
     P.x+=w*(.078*sin(3.3*P.y+phase+1.9*intro)+.029*cos(5.1*P.y-1.3*intro));
     P.y+=w*(.080*cos(2.8*P.x-phase-1.6*intro)+.024*sin(5.3*P.x+1.4*intro));
     position=P/e;
   }
   // Each grain keeps a fixed, softened blue until it takes on its model color.
   const vec3 base=vec3(239.,244.,255.)/255.;
   pigment=mix(vec3(.175,.267,.907),base,mix(.255,.157,c.w));
   if(turn>0.){
     vec4 goal=texelFetch(E,id,0);
     vec4 r=texelFetch(D,id,0);
     float f=clamp((turn-.16*goal.w)/.84,0.,1.);
     float u=f*f*(3.-2.*f);
     float wave=4.*u*(1.-u);
     vec2 ortho=vec2(size.x/size.y,1);
     vec2 src=position;
     position=mix(position,goal.xy,u);
     position.y+=wave*(.092*sin(4.0*src.x+5.7*u+src.y)+.15*(r.z-.5)+.076*cos(4.*src.y+2.65*u));
     position.x+=wave*ortho.x*(.13*sin(4.*src.y+4.*u)+.14*(r.x-.5));
     uint raw=uint(goal.z);
     vec3 albedo=vec3((raw>>16u)&255u,(raw>>8u)&255u,raw&255u)/255.;
     pigment=mix(pigment,albedo,smoothstep(.35,.94,u));
     opacity*=1.-settle;
   }
   gl_Position=vec4(position,0,1);
 }`,`#version 300 es
 precision highp float;in float opacity;in vec3 pigment;out vec4 frag;
 void main(){
   float d=length(gl_PointCoord-.5);
   float a=opacity*(1.-smoothstep(.20,.5,d));
   frag=vec4(pigment*a,a);
 }`)
 const arr=()=>new Float32Array(P*P*4),H=arr(),I=arr(),Z=arr(),cloud=arr()
 // Only the opening changes on reload. Mark samples and idle physics stay fixed.
 const phase=Math.random()*Math.PI*2
 for(let i=0;i<initial.N;i++){
  const x=initial.home[i*2],y=initial.home[i*2+1]
  H.set([x,y,0,0],4*i);Z.set([x,y,0,0],4*i)
  I[i*4]=initial.size[i];I[i*4+3]=initial.density[i]
 }
 planRoutes(initial,cloud,I,H,phase,width,height,Math.random)
 let a=target(),b=target(),p=target(),q=target(),aux=target(),state=target(P,Z),next=target(P,arr()),home=target(P,H),info=target(P,I),spawn=target(P,cloud)
 const portrait=target(P,arr())
 g.clearColor(0,0,0,0)
 const cache=new Map()
 function bindProgram(pr,out,inputs){
  g.useProgram(pr);g.bindFramebuffer(g.FRAMEBUFFER,out?out.f:null)
  g.viewport(0,0,out?out.n:canvas.width,out?out.n:canvas.height)
  if(!cache.has(pr))cache.set(pr,Object.fromEntries('A B C D E turn settle point moveBy dt clock air size scale intro phase'.split(' ').map(k=>[k,g.getUniformLocation(pr,k)])))
  const u=cache.get(pr)
  inputs.forEach((t,i)=>{g.activeTexture(g.TEXTURE0+i);g.bindTexture(g.TEXTURE_2D,t.t);g.uniform1i(u['ABCDE'[i]],i)})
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
  retarget(data){
   g.bindTexture(g.TEXTURE_2D,portrait.t)
   g.texSubImage2D(g.TEXTURE_2D,0,0,0,P,P,g.RGBA,g.FLOAT,data)
  },
  draw(w,h,U,D,intro,turn,settle){
   const dt=bindProgram(dots,null,[state,home,info,spawn,portrait])
   g.uniform1f(dt.intro,intro)
   g.uniform1f(dt.phase,phase)
   g.uniform2f(dt.size,2*U/w,2*U/h);g.uniform1f(dt.scale,D*Math.max(.85,U/(w<600?245:325)))
   g.uniform1f(dt.turn,turn);g.uniform1f(dt.settle,settle)
   g.clear(g.COLOR_BUFFER_BIT)
   g.enable(g.BLEND);g.blendFunc(g.ONE,g.ONE_MINUS_SRC_ALPHA)
   g.drawArrays(g.POINTS,0,initial.N);g.disable(g.BLEND)
  },
  dispose(){
   g.useProgram(null);g.bindFramebuffer(g.FRAMEBUFFER,null)
   for(const {f,t} of tex){g.deleteFramebuffer(f);g.deleteTexture(t)}
   programs.forEach(pr=>g.deleteProgram(pr));cache.clear()
  }
 }
}

// Stratified points in the actual projected pose. Each receives one HX ID.
// The local y/x order keeps the transport coherent without crossing every path.
function mapPose({source,rect:r},initial,W,H){
 const mask=document.createElement('canvas'),h=640,w=Math.max(1,Math.min(1024,Math.round(h*r.width/r.height)))
 mask.width=w;mask.height=h
 const ctx=mask.getContext('2d')
 ctx.drawImage(source,0,0,w,h)
 const rgba=ctx.getImageData(0,0,w,h).data
 const pixels=[]
 for(let i=0;i<w*h;i++)if(rgba[4*i+3]>145)pixels.push(i)
 const {home,N}=initial
 if(!pixels.length)throw Error('Empty hxever projection')
 const ids=Array.from({length:N},(_,i)=>i)
 const picks=ids.map(i=>pixels[Math.floor((i+Math.random())*pixels.length/N)])
 const result=new Float32Array(Math.ceil(Math.sqrt(N))**2*4)
 const jitter=Float32Array.from(ids,()=>Math.random()*.04)
 ids.sort((i,j)=>(home[2*j+1]+jitter[j])-(home[2*i+1]+jitter[i]))
 for(let start=0;start<N;start+=124){
   const ix=ids.slice(start,start+124).sort((a,b)=>home[2*a]-home[2*b])
   const patch=picks.slice(start,start+124).sort((a,b)=>a%w-b%w)
   ix.forEach((id,k)=>{
     const p=patch[k],x=r.left+(p%w+.5)*r.width/w,y=r.top+(Math.floor(p/w)+.5)*r.height/h
     const rgb=rgba[p*4]*65536+rgba[p*4+1]*256+rgba[p*4+2]
     result.set([x*2/W-1,1-y*2/H,rgb,Math.random()],id*4)
   })
 }
 return result
}

// Pass a dedicated, sized, position:relative (or absolute) decorative container.
// Leave the host mounted only while the landing intro is visible.
export function mountHXFluid(host, { onReady, onFallback, onComplete, onInteract, onTransition, getPose, isFading, pointerSurface = host, softness = 0.08, airflow = 0.50 } = {}) {
 const canvas=document.createElement('canvas'),still=new Image()
 const media=matchMedia('(prefers-reduced-motion: reduce)')
 const events=new AbortController(),signal=events.signal
 const listen=(el,type,fn)=>el.addEventListener(type,fn,{passive:true,signal})
 let gpu,frame=0,last=null,time=0,intro=0,W,H,D,U,mouse=null,prev=null,visible=true,broken=false,ready=false,decoded=false
 // The clock only advances on visible frames. Budget cold-start stalls
 // separately so HX reaches full density before the pose starts moving.
 let stallAllowance=.6,holdUntil=3.53,turnStart=null,initial,pose,lastNotice=-Infinity
 const clamp=v=>Math.min(1,Math.max(0,v))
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
  if(isFading())return
  if(intro<ASSEMBLY_SECONDS){
   const stall=Math.min(stallAllowance,Math.max(0,elapsed-1/15))
   stallAllowance-=stall
   intro+=elapsed-stall
  }else intro+=elapsed
  last=ms;time+=dt
  const x=mouse?.x??9,y=mouse?.y??9
  let dx=prev?x-prev.x:0,dy=prev?y-prev.y:0
  const distance=Math.hypot(dx,dy)
  const gain=distance>.65?0:Math.min(1,.11/Math.max(.00001,distance),4*dt/Math.max(.00001,distance))
  prev=mouse
  gpu.step(dt,time,x,y,dx*gain,dy*gain,Math.max(0,Math.min(2,airflow)))
  if(intro>=holdUntil){
   // Choose the first live pose once. A late model never changes a grain's
   // destination halfway through a flight. Reproject after a viewport change.
   if(!pose||pose.width!==W||pose.height!==H){
    const next=getPose()
    if(next){
     gpu.retarget(mapPose(next,initial,W,H))
     pose={width:W,height:H,still:next.still}
    }
   }
   if(pose&&turnStart===null)turnStart=intro
   if(!pose&&intro>holdUntil+.4)throw Error('No hxever pose available')
  }
  const age=turnStart===null?0:intro-turnStart
  const turn=clamp(age/1.54),ramp=clamp((age-1.35)/.44)
  const settle=ramp*ramp*(3-2*ramp)
  if(age>=.59)onTransition(settle,pose.still)
  gpu.draw(W,H,U,D,intro,turn,settle)
  if(settle===1){onComplete();return}
  frame=requestAnimationFrame(tick)
  if(!ready){ready=true;onReady?.()}
 }
 function tick(ms){
  try{render(ms)}catch(e){fallback(e)}
 }
 function sync(){
  if(signal.aborted||broken||!decoded)return
  cancelAnimationFrame(frame);last=null;clearPointer()
  const off=media.matches
  canvas.style.display=off?'none':'block';still.style.display=off?'block':'none'
  if(off){intro=ASSEMBLY_SECONDS;if(!ready){ready=true;onReady?.()}return}
  if(document.hidden||!visible)return
  try{
   if(!gpu){
    initial=initialState(W,still,clamp(softness))
    gpu=liquid(canvas,initial,W,H)
   }
   render(performance.now())
  }catch(e){fallback(e)}
 }
 function move(e){
  if(!e.isPrimary||media.matches||!visible||broken||turnStart!==null)return
  if(e.target.closest?.('button,input,textarea,a,select,[role="button"],[contenteditable]'))return clearPointer()
  const rect=host.getBoundingClientRect()
  if(!rect.width||!rect.height||e.clientX<rect.left||e.clientX>rect.right||e.clientY<rect.top||e.clientY>rect.bottom)return clearPointer()
  if(mouse&&Math.hypot(e.clientX-mouse.clientX,e.clientY-mouse.clientY)>=2){
   holdUntil=Math.min(12,Math.max(holdUntil,intro+1.8))
   if(intro-lastNotice>=.15){lastNotice=intro;onInteract()}
  }
  mouse={clientX:e.clientX,clientY:e.clientY,x:((e.clientX-rect.left)/rect.width-.5)*W/U,y:(.5-(e.clientY-rect.top)/rect.height)*H/U}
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
