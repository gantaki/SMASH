// Selected V5 / A preview shaders. The four-channel noise atlas is shared by every blood layer.
import * as T from "three";
import { shareTexture } from "../../gfx.ts";
const PALU = "uniform vec3 uCore,uYel,uMid,uEdge,uDark;";
const END = "#include <colorspace_fragment>\n}";
export const RITE_SPHERE_V = `varying vec2 vUv;uniform float uSize;
void main(){vUv=uv;vec4 c=modelViewMatrix*vec4(0.,0.,0.,1.);gl_Position=projectionMatrix*(c+vec4(position.xy*uSize,0.,0.));}`;
export const RITE_SPHERE_F = `uniform float uAlpha,uTime,uHeal; ${PALU} varying vec2 vUv;
void main(){
 vec2 q=(vUv-.5)*2.;float r=length(q);
 vec2 p=q/.58;float d=length(p);
 float body=1.-smoothstep(.88,1.02,d);
 float z=sqrt(max(0.,1.-dot(p,p)));
 vec3 normal=normalize(vec3(p,z+.0001));
 float l=max(0.,dot(normal,normalize(vec3(-.44,.50,.84))));
 float lit=.24+.76*l;
 float edge=smoothstep(.64,.99,d);
 vec3 c=mix(uEdge,uMid,.46+.48*lit);
 c=mix(c,uYel,.10+.48*lit*pow(z,.7));
 vec2 h=p-vec2(-.26,.26);
 float spark=exp(-dot(h,h)*15.);
 c=mix(c,uCore,spark*.68+pow(z,3.)*.18);
 c=mix(mix(uEdge,uMid,lit*.57)+uCore*spark*.44,c,uHeal);
 float halo=exp(-r*r*5.2)*smoothstep(1.,.72,r)*.57;
 vec3 tint=mix(uMid,uYel,.30*uHeal);
 float a=body+(1.-body)*halo;
 vec3 color=mix(tint,c,body/max(a,.0001));
 gl_FragColor=vec4(color,a*uAlpha);
 ${END}`;
export const bloodNoiseGLSL = `
uniform sampler2D uNoise;
vec4 texN(vec2 p){return texture2D(uNoise,p);}
vec2 warpN(vec2 p,float t){return texN(p+vec2(.042*t,-.027*t)).rb-.5;}
float flowN(vec2 p,float t){vec2 q=p+warpN(p*.73,t)*.36;vec4 n=texN(q+vec2(-.059*t,.026*t));return .59*n.r+.25*n.b+.16*n.a;}
float raggedN(vec2 p,float t){vec4 n=texN(p+vec2(.023*t,-.047*t));return .57*n.r+.43*n.a;}
float lineB(float d,float w){return exp(-pow(d/max(w,.0001),2.));}
`;
export const STRIPV = `uniform vec3 uFrom,uTo;uniform float uWidth,uBend,uT,uPhase,uStyle;varying vec2 vUv;
void main(){vUv=uv;float t=uv.x;vec3 d=uTo-uFrom+vec3(.00001,0.,0.);vec3 c=mix(uFrom,uTo,t);vec3 lateral=normalize(cross(normalize(d),vec3(0.,1.,.0001)));
c+=lateral*sin(t*3.14159)*uBend;c.y+=sin(t*3.14159)*abs(uBend)*.4;
vec3 side=normalize(cross(normalize(d),normalize(cameraPosition-c)));
float w=uWidth*(uStyle<.5?(.11+.89*pow(max(0.,sin(3.14159*t)),.74)):uStyle<1.5?(.42+.58*pow(max(0.,sin(3.14159*t)),.32)):(.08+.92*pow(max(0.,sin(3.14159*t)),.98)));
c+=side*((uv.y-.5)*w+sin(t*12.566-uT*6.+uPhase)*uWidth*(uStyle<.5?.13:uStyle<1.5?.035:.23)*sin(t*3.14159));gl_Position=projectionMatrix*viewMatrix*vec4(c,1.);}`;
export const STRIPF = `uniform float uT,uAlpha,uStyle,uHeal,uPhase; ${PALU} varying vec2 vUv;
${bloodNoiseGLSL}
void main(){
 float x=vUv.x,y=(vUv.y-.5)*2.,t=uT+uPhase*.41;
 vec2 p=vec2(x*2.35,y*.46);
 vec4 d=texN(p*.57+vec2(-t*.21,t*.03));
 float cShift=(d.r-.5)*.81+sin(x*14.-t*9.)*.14;
 float warped=y-cShift*sin(x*3.14159);
 float f=flowN(vec2(x*1.72-t*.36,warped*.43),t);
 float adv=raggedN(vec2(x*2.8-t*.48,warped*.9+uPhase*.13),t);
 float spine=lineB(warped,.21+.16*d.b);
 float rim=lineB(abs(warped)-(.37+.17*d.r),.23);
 float wobble=sin(x*26.-t*11.+d.b*6.28);
 float tendril=lineB(warped-(d.b-.50)*.5-.24*wobble,.078+.045*d.r);
 float fade=smoothstep(0.,.20,x)*smoothstep(1.,.945,x);
 float grain=smoothstep(.22,.74,f)*(.5+.5*adv);
 float mass=exp(-pow(warped/(.66+.26*d.r),2.))*smoothstep(.15,.55,f);
 float alpha=(.83*mass+.36*rim*grain+.49*tendril)*fade*uAlpha;
 vec3 c=mix(uDark,uEdge,.36+.45*grain);
 c=mix(c,uMid,clamp(.65*spine+.64*tendril+.46*rim*adv,0.,1.));
 c=mix(c,uYel,clamp((spine*.33+tendril*.65)*smoothstep(.25,.68,adv),0.,1.));
 c=mix(c,uCore,spine*pow(adv,3.)*uHeal*.60);
 gl_FragColor=vec4(c,clamp(alpha,0.,.94));
 ${END}`;
export const RICHF = `uniform float uA,uProgress,uPulse,uStyle,uTime; ${PALU} varying vec3 vL;
${bloodNoiseGLSL}
void main(){
 vec2 p=vL.xz;float r=length(p),a=atan(p.y,p.x),t=uTime;
 float reveal=smoothstep(.0,.13,uProgress*1.13-r);
 float radiusMask=smoothstep(1.015,.975,r);
 vec2 warped=p+warpN(p*.86+vec2(.5),t)*.14;
 float body=flowN(warped*.92+vec2(.32),t);
 float fine=raggedN(warped*2.3+vec2(.5),t);
 float turb=(body-.50)*.20+(fine-.5)*.075;
 float rimR=.89+turb+.025*sin(a*7.+t*.6);
 float rim1=lineB(r-rimR,.060+.032*body);
 float rim2=lineB(r-rimR+.052+.024*sin(a*11.-t*.8),.025+.015*fine);
 float edge=lineB(r-.967,.009);
 float angle=a+2.25*log(max(.055,r))+t*.46+(body-.5)*1.5;
 float curled=abs(sin(angle*4.0));
 float veins=lineB(curled,.15+.17*fine)*smoothstep(.13,.33,r)*smoothstep(.98,.77,r);
 float veinGlow=lineB(curled,.31+.19*fine)*smoothstep(.19,.32,r)*smoothstep(.97,.72,r)*smoothstep(.27,.63,body);
 float branch=lineB(abs(sin(angle*8.+r*16.+t*.32)),.075+.09*fine)*smoothstep(.40,.64,r)*smoothstep(.95,.83,r)*smoothstep(.36,.65,fine);
 float crest=smoothstep(.41,.70,body)*rim1;
 float wash=smoothstep(.94,.59,r)*smoothstep(.32,.68,body)*.22;
 float stroke=(rim1*.68+rim2*.80+veins*.87+branch*.51+edge*.44)*(.55+.45*fine);
 float core=rim2*crest*.92+veins*pow(fine,2.)*.67+branch*.35;
 float burst=lineB(r-(.06+.93*uPulse)+(body-.50)*.12,.06+.045*fine)
   *step(.001,uPulse)*(1.-smoothstep(.57,1.,uPulse));
 float trail=lineB(r-(.03+.93*uPulse),.14)*(1.-uPulse)*step(.001,uPulse)*.28;
 float dark=rim1*.66+stroke*.28+wash+trail+veinGlow*.28;
 vec3 c=mix(uDark,uEdge,.22+.38*body);
 c=mix(c,uMid,clamp(stroke*.95+burst*.9+veinGlow*.33,0.,1.));
 c=mix(c,uYel,clamp(core*.56+burst*.52,0.,1.));
 c=mix(c,uCore,burst*crest*.35);
 float alpha=radiusMask*reveal*clamp((dark+stroke*.68+burst*.88)*uA,0.,.9);
 gl_FragColor=vec4(c,alpha);
 ${END}`;
export const PULSEF = `uniform float uAge,uMode,uTime; ${PALU} varying vec3 vL;
${bloodNoiseGLSL}
void main(){
 vec2 p=vL.xz;float r=length(p),a=atan(p.y,p.x),k=uAge,t=uTime;
 float f=flowN(p*1.4+vec2(.18),t+k*.7),n=raggedN(p*3.3+vec2(.8),t);
 float wave=.09+.84*(1.-pow(1.-k,2.4));
 float jag=(f-.5)*(.14+.07*k)+.04*sin(a*9.+f*6.28);
 float edge=lineB(r-wave+jag,.035+.027*n);
 float follow=lineB(r-wave*.83+jag,.095+.04*f);
 float angle=a+(f-.5)*1.62;
 float fragments=pow(abs(sin(angle*6.+n*5.)),2.8)*smoothstep(.30,.70,n);
 float filaments=fragments*smoothstep(.05,.20,r)*smoothstep(wave+.10,wave-.15,r);
 float splash=filaments*.43+edge*.85+follow*.46;
 float dark=follow*.75+filaments*.36+exp(-r*r*5.)*(1.-k)*.26;
 vec3 c=mix(uDark,uEdge,.50+.24*f);
 c=mix(c,uMid,smoothstep(.06,.73,splash));c=mix(c,uYel,edge*pow(f,.8)*.72);
 c=mix(c,uCore,edge*pow(n,5.)*.50);
 float fall=1.-smoothstep(.30,1.,k);
 gl_FragColor=vec4(c,clamp((dark+splash*.70)*fall*smoothstep(1.03,.96,r),0.,.96));
 ${END}`;
export const MISTV = `varying vec2 vUv;uniform float uSize;
void main(){vUv=uv;vec4 c=modelViewMatrix*vec4(0.,0.,0.,1.);gl_Position=projectionMatrix*(c+vec4(position.xy*uSize,0.,0.));}`;
export const MISTF = `uniform float uTime,uAge,uAlpha,uSpin,uSeed; ${PALU} varying vec2 vUv;
${bloodNoiseGLSL}
void main(){vec2 p=(vUv-.5)*2.;float r=length(p),a=atan(p.y,p.x),t=uTime;
 float spin=a+uSpin+log(max(.06,r))*1.65;vec2 q=vec2(cos(spin),sin(spin))*r*1.5;
 float f=flowN(q+vec2(uSeed*.15,-t*.073),t),n=raggedN(q*1.4+vec2(.5,t*.05),t);
 float outer=smoothstep(1.0,.48,r),inner=smoothstep(.10,.38,r);
 float wisps=outer*inner*pow(abs(sin(spin*2.+f*4.5)),2.3)*smoothstep(.23,.66,f);
 float tendrils=lineB(abs(sin(spin*3.+f*2.3)),.19)*outer*inner*smoothstep(.30,.68,n);
 float ring=lineB(r-.52+(f-.5)*.28,.13+.06*f)*smoothstep(.28,.62,n);
 float core=exp(-r*r*12.)*.68;
 float v=wisps*.85+tendrils*.89+ring*.5+core*.58;
 vec3 c=mix(uDark,uEdge,.40+.40*f);c=mix(c,uMid,smoothstep(.10,.66,v));
 c=mix(c,uYel,clamp(tendrils*.64+ring*.38+core*.7,0.,1.));
 c=mix(c,uCore,core*pow(n,2.)*.43);
 gl_FragColor=vec4(c,clamp((v*.85+wisps*.30)*uAlpha,0.,.96));
 ${END}`;
export const AURAV = `uniform float uTime,uAlpha;uniform sampler2D uNoise;varying vec2 vP;varying float vBand;varying float vHeight;
void main(){
 vec3 p=position;float r=length(p.xz),a=atan(p.z,p.x);
 float k=clamp((r-.77)/.57,0.,1.);float envelope=sin(k*3.14159265);
 float phase=a-uTime*1.12;
 vec2 q=vec2(cos(phase),sin(phase))*.54+vec2(.5)+vec2(k*.28,-k*.14);
 float n=texture2D(uNoise,q).r;
 float wave=.5+.5*sin(a*3.-uTime*4.3+(n-.5)*2.1);
 float swell=.5+.5*sin(a*6.-uTime*6.4+n*2.7);
 float crest=.065+.40*pow(wave,1.55)+.095*swell+.085*(n-.5);
 p.y+=pow(max(envelope,0.),1.8)*crest*uAlpha;
 p.xz*=1.+.060*envelope*sin(a*5.-uTime*3.9)+.044*envelope*(n-.5);
 vP=position.xz;vBand=k;vHeight=p.y;
 gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
}`;
export const AURAF = `uniform float uTime,uAlpha,uAge; ${PALU} varying vec2 vP;varying float vBand;varying float vHeight;
${bloodNoiseGLSL}
void main(){
 float a=atan(vP.y,vP.x),k=vBand,t=uTime;
 float phase=a-t*1.12;
 vec2 turn=vec2(cos(phase),sin(phase));
 vec2 uv=turn*1.16+vec2(.52)+vec2(k*.71,-k*.45);
 float flow=flowN(uv,t),n=raggedN(uv*1.7,t);
 float water=.5+.5*sin(a*3.-t*4.3+(flow-.5)*2.1);
 float foam=.5+.5*sin(a*8.-t*7.+flow*7.);
 float inside=smoothstep(.02,.20,k)*(1.-smoothstep(.76,.985,k));
 float waveCenter=.50+(flow-.5)*.24+.055*sin(a*5.-t*3.7);
 float ridge=lineB(k-waveCenter,.115+.025*n);
 float curl=lineB(k-waveCenter-.10-.06*sin(a*6.-t*5.+n*5.),.047+.03*flow);
 float vein=lineB(k-.29-(flow-.5)*.33,.034+.025*n)*(.60+.40*foam);
 float plasma=smoothstep(.34,.66,flow)*(.48+.52*n);
 float bright=clamp(ridge*.65+curl*.55+vein*.51,0.,1.);
 vec3 c=mix(uDark,uEdge,.38+.39*plasma);
 c=mix(c,uMid,clamp(.12+.62*bright+.13*water+.12*plasma,0.,1.));
 c=mix(c,uYel,clamp(curl*.28+ridge*.11*plasma+vein*.16,0.,1.));
 c=mix(c,uCore,pow(foam*n,4.)*curl*.36);
 float opacity=inside*(.68+.21*plasma+bright*.15)*uAlpha;
 gl_FragColor=vec4(c,clamp(opacity,0.,.96));
 ${END}`;

const BLOOD_N = 256;
const lerp = (a:number,b:number,k:number) => a+(b-a)*k;
function hash2(x:number,y:number,seed:number){let n=Math.imul(x+seed*19,0x9e3779b1)^Math.imul(y+seed*31,0x85ebca77);n=Math.imul(n^(n>>>16),0x7feb352d);n=Math.imul(n^(n>>>15),0x846ca68b);return ((n^(n>>>16))>>>0)/4294967295;}
function tileNoise(x:number,y:number,nx:number,ny:number,seed:number){x=x*nx;y=y*ny;let ix=Math.floor(x),iy=Math.floor(y),fx=x-ix,fy=y-iy;fx=fx*fx*(3-2*fx);fy=fy*fy*(3-2*fy);
 const mod=(a:number,b:number)=>((a%b)+b)%b;const v=(a:number,b:number)=>hash2(mod(a,nx),mod(b,ny),seed);
 return lerp(lerp(v(ix,iy),v(ix+1,iy),fx),lerp(v(ix,iy+1),v(ix+1,iy+1),fx),fy);}
function fb(x:number,y:number,seed:number,ax=1,ay=1){let f=0,amp=.56,total=0;for(let i=0;i<5;i++){let k=4<<i;f+=tileNoise(x,y,k*ax,k*ay,seed+7*i)*amp;total+=amp;amp*=.54;}return f/total;}
let atlas:T.DataTexture|undefined;
export function bloodTexture():T.DataTexture {
 if(atlas) return atlas;
 const buf=new Uint8Array(BLOOD_N*BLOOD_N*4);
 for(let y=0;y<BLOOD_N;y++)for(let x=0;x<BLOOD_N;x++){
  const u=x/BLOOD_N,v=y/BLOOD_N,dx=fb(u,v,17),dy=fb(u,v,84);
  const a=fb(u+.16*(dx-.5),v+.16*(dy-.5),9),b=1-Math.abs(2*fb(u,v,43)-1),c=fb(u+.16*(dy-.5),v,61,1,3),d=fb(u,v,137,3,2);
  const i=(y*BLOOD_N+x)*4;buf[i]=Math.round(255*a);buf[i+1]=Math.round(255*b);buf[i+2]=Math.round(255*c);buf[i+3]=Math.round(255*d);
 }
 const t=new T.DataTexture(buf,BLOOD_N,BLOOD_N,T.RGBAFormat);t.wrapS=t.wrapT=T.RepeatWrapping;t.magFilter=T.LinearFilter;t.minFilter=T.LinearMipmapLinearFilter;t.generateMipmaps=true;t.needsUpdate=true;
 return atlas=shareTexture(t);
}
export const FLOORV = `varying vec3 vL; void main(){vL=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`;
