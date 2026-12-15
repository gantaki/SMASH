// Runtime finish for the material slots in ferro.glb. All field elements are
// skinned except one billboard on the Core bone. No post-processing dependency.
import * as T from 'three';

const vertex = /* glsl */`
#include <common>
#include <skinning_pars_vertex>
varying vec3 N, P, tint;
#ifdef ENAMEL
  uniform mat3 atlasMatrix;
  varying vec2 enamelUv;
#endif
void main(){
  #include <beginnormal_vertex>
  #include <skinbase_vertex>
  #include <skinnormal_vertex>
  #include <begin_vertex>
  #include <skinning_vertex>
  N = normalize(normalMatrix * objectNormal);
  P = (modelViewMatrix*vec4(transformed,1.)).xyz;
  #ifdef ENAMEL
    enamelUv = (atlasMatrix * vec3(uv, 1.)).xy;
  #endif
  tint = vec3(1.);
  #ifdef USE_COLOR
    tint = color.rgb;
  #endif
  gl_Position = projectionMatrix*vec4(P,1.);
}`;
const prelude = /* glsl */`
varying vec3 N,P,tint;
#ifdef ENAMEL
  uniform sampler2D atlas;
  varying vec2 enamelUv;
#endif
uniform vec3 source;
uniform float time, strength, flash, visibility;
const vec3 cyan = vec3(.012,1.,.84);
float sq(float x){return x*x;}
void main(){
  vec3 n=normalize(N);
  vec3 ray=normalize(-P);
  float rim=1.-max(0.,dot(n,ray));
  vec3 delta=(viewMatrix*vec4(source,1.)).xyz-P;
  float d=length(delta);
  float pulse=strength*(.91+.09*sin(5.*time));
  vec3 col;
`;
const output = /* glsl */`
  gl_FragColor=vec4(col+vec3(1.,.85,.72)*flash,visibility);
  #include <colorspace_fragment>
}`;
const forge = /* glsl */`
  #ifdef ENAMEL
    vec3 paint = texture2D(atlas,enamelUv).rgb;
  #else
    vec3 paint = tint;
  #endif
  // The cyan enamel of the visor and ring inlays doubles as an emission mask.
  float ion = smoothstep(.06,.34,min(paint.g,paint.b)-paint.r);
  vec3 key=normalize(vec3(-.55,.85,.6));
  float nl=dot(n,key);
  float band=.14+.18*smoothstep(-.34,-.28,nl)+.38*smoothstep(.24,.29,nl)+.36*smoothstep(.72,.76,nl);
  vec3 refl=reflect(-ray,n);
  float seam=pow(abs(sin(refl.y*5.+.4*refl.x+.25)),24.);
  float spec=pow(max(dot(refl,key),0.),30.);
  float kicker=max(0.,dot(n,normalize(vec3(.78,.45,-.25))));
  vec3 bright=mix(vec3(.24,.27,.37),sqrt(paint),.74);
  col=paint*(.27+.93*band)+bright*(.07*seam+.055*max(0.,refl.y)+.97*spec);
  col+=vec3(.58,.21,.08)*pow(kicker,5.)*(rim+.25);
  col+=vec3(.07,.12,.20)*pow(rim,3.);
  col+=cyan*ion*(.54+.68*pulse);
  col+=cyan*pulse*(.014+.53*max(0.,dot(n,normalize(delta))))/(1.+50.*sq(max(0.,d-.13)));
`;
const plasma = /* glsl */`
  // Surface coordinates follow the real sphere, including oblique camera angles.
  vec3 radial=normalize(-delta);
  vec3 q=radial*mat3(viewMatrix);
  float t=time*1.4;
  float curl=1.9*q.y+t*.59;
  q.xz=mat2(cos(curl),sin(curl),-sin(curl),cos(curl))*q.xz;
  vec3 p=q*2.6;
  for (int i=0;i<4;i++) {
    p+=.48*sin(1.7*p.yzx+vec3(t,-t*.63,t*.31)+float(i)*1.55);
  }
  float f=sin(dot(p,vec3(1.9,1.,.7))+t*.64);
  float whirl=sin(p.y*3.5+p.x*1.2-t);
  float bands=exp(-6.*abs(f))+.58*exp(-8.*abs(whirl));
  float facing=clamp(dot(ray,radial),0.,1.);
  rim=1.-facing;
  float heart=pow(facing,10.);
  col=mix(vec3(.001,.019,.087),vec3(.008,.68,.62),.44+.43*f);
  col+=vec3(.43,1.4,1.55)*bands;
  col+=vec3(.70,1.25,1.15)*(heart*heart*.78+pow(rim,3.5));
  col+=vec3(.01,.3,.52)*pow(rim,.65);
  col*=1.46*pulse/(.74+pulse);
`;
const light = /* glsl */`
  col=vec3(.032,1.4,1.12)*(.6+.4*pulse)+vec3(.25,0.,0.)*pow(1.-rim,4.);
`;
const arc = /* glsl */`
  float beam=pow(.5+.5*cos(d*25.-time*5.5),6.);
  col=vec3(.025,.96,.77)*pulse*(.51+.84*beam)+vec3(.49,.85,1.)*beam;
`;
const glowVertex = /* glsl */`
varying vec2 v;
void main(){
  v=uv*2.-1.;
  vec4 p=modelViewMatrix*vec4(0.,0.,0.,1.);
  p.xy+=position.xy*length(modelMatrix[0].xyz);
  gl_Position=projectionMatrix*p;
}`;
const glowFragment = /* glsl */`
varying vec2 v;
uniform float time,strength,visibility;
void main(){
  float r=length(v);
  float a=atan(v.y,v.x);
  float pulse=.95+.05*cos(5.*time);
  float ray=pow(abs(cos(a*4.+.35*sin(3.*a+time)+r*2.)),12.);
  float rays=ray*exp(-6.*r)*.52;
  float torus=exp(-72.*abs(r-.242-.006*cos(a*5.-time*3.)));
  float haze=.77*exp(-4.4*r)*smoothstep(.19,.27,r)*(1.3+.15*cos(a*9.+time));
  float white=.18*exp(-10.*r);
  vec3 glow=vec3(.015,.94,.84)*(rays+torus*.35+haze)+vec3(.2,1.,1.)*white;
  gl_FragColor=vec4(glow*sqrt(strength)*visibility*pulse*(1.-smoothstep(.76,1.,r)),0.);
}`;
// Weld normals only for the outline so the faceted enamel remains crisp.
function silhouette(body:T.SkinnedMesh) {
  const g=body.geometry.clone(), p=g.attributes.position!, n=g.attributes.normal!;
  const byPoint=new Map(), normals:T.Vector3[]=[];
  for(let i=0;i<p.count;i++){
    const key=[p.getX(i),p.getY(i),p.getZ(i)].map(x=>Math.round(x*1e5)).join(',');
    if(!byPoint.has(key))byPoint.set(key,new T.Vector3());
    normals.push(byPoint.get(key).add(new T.Vector3().fromBufferAttribute(n,i)));
  }
  normals.forEach((v,i)=>{v.normalize();n.setXYZ(i,v.x,v.y,v.z);});
  const ink=new T.SkinnedMesh(g,new T.ShaderMaterial({
    side:T.BackSide,
    vertexShader:vertex.replace('gl_Position =','P.xy+=N.xy*.0045; P.z-=.008; gl_Position ='),
    fragmentShader:'void main(){gl_FragColor=vec4(.062,.041,.065,1.);}'
  }));
  ink.bind(body.skeleton,body.bindMatrix);
  ink.frustumCulled=false;
  body.add(ink);
  return ink;
}

// Instanced, traveling flecks of suspended iron. The spiral is evaluated in
// local space, so the field follows a rotated or uniformly scaled character.
function filings(root:T.Object3D,core:T.Object3D,uniforms:Record<string,T.IUniform>){
  const ends=['LeftForeArm','RightForeArm','LeftRib','RightRib','Spine','Spine02'].map(n=>root.getObjectByName(n)!);
  const count=24;
  const dots=new T.InstancedMesh(new T.PlaneGeometry(1,1),
    new T.ShaderMaterial({uniforms,transparent:true,premultipliedAlpha:true,depthWrite:false,
      blending:T.AdditiveBlending,
      vertexShader:`
      varying vec2 v;
      void main(){
        v=uv*2.-1.;
        vec4 p=modelViewMatrix*instanceMatrix*vec4(0.,0.,0.,1.);
        p.xy+=position.xy*instanceMatrix[0].x*length(modelMatrix[0].xyz);
        gl_Position=projectionMatrix*p;
      }`,
      fragmentShader:`
      varying vec2 v;
      uniform float strength,visibility;
      void main(){
        float d=length(v);
        vec3 c=vec3(.035,.98,.85)*pow(max(0.,1.-d),4.)+vec3(.55,.98,1.)*(1.-smoothstep(.045,.14,d));
        gl_FragColor=vec4(c*strength*visibility,0.);
      }`
    }),ends.length*count);
  dots.frustumCulled=false;
  root.add(dots);
  const m=new T.Matrix4(),inv=new T.Matrix4(),a=new T.Vector3(),b=a.clone(),p=a.clone(),u=a.clone(),v=a.clone();
  return {dots,update(t:number){
    inv.copy(root.matrixWorld).invert();
    core.getWorldPosition(a).applyMatrix4(inv);
    ends.forEach((o,j)=>{
      o.getWorldPosition(b).applyMatrix4(inv);
      u.subVectors(b,a).normalize();
      v.set(0,0,1).cross(u).normalize();
      u.cross(v).normalize();
      for(let i=0;i<count;i++){
        const x=(i*.618+t*(.35+.07*(i%3)))%1;
        const w=Math.sin(Math.PI*x);
        const r=(.023+.015*(i%5))*w;
        const angle=3.2*x+t*(j%2 ? 1:-1)+2.1*(i%3);
        p.lerpVectors(a,b,x).addScaledVector(u,r*Math.sin(angle)).addScaledVector(v,r*Math.cos(angle));
        const radius=(.020+.011*(i%6))*w;
        dots.setMatrixAt(j*count+i,m.makeScale(radius,radius,radius).setPosition(p));
      }
    });
    dots.instanceMatrix.needsUpdate=true;
  }};
}

export function coreMaterial(){
  return new T.ShaderMaterial({uniforms:{visibility:{value:1},time:{value:0},strength:{value:1.32},flash:{value:0},source:{value:new T.Vector3()}},vertexShader:vertex,fragmentShader:prelude+plasma+output});
}

export function attachField(root:T.Object3D, game=false){
  const core=root.getObjectByName('Core')!;
  const uniforms={visibility:{value:1},flash:{value:0},time:{value:0},strength:{value:1},source:{value:new T.Vector3()}};
  const layers:Record<string,string>={Forge:forge,Ion:light,Lodestone:plasma,Flux:arc};
  const swaps:[T.SkinnedMesh<T.BufferGeometry,T.Material>,T.Material,boolean][]=[];
  root.traverse(mesh=>{
    if(!(mesh instanceof T.SkinnedMesh) || Array.isArray(mesh.material))return;
    const slot=mesh.material.name;
    if(!layers[slot])return;
    swaps.push([mesh,mesh.material,mesh.frustumCulled]);
    mesh.frustumCulled=false;
    // Meshopt stores the UV range in KHR_texture_transform. The full
    // resolution viewer has the same atlas but an identity transform.
    const map=slot==='Forge' ? (mesh.material as T.MeshStandardMaterial).map : null;
    map?.updateMatrix();
    mesh.material=new T.ShaderMaterial({name:slot,
      defines:map ? {ENAMEL:1} : {},
      uniforms:map ? {...uniforms,atlas:{value:map},atlasMatrix:{value:map.matrix}} : uniforms,
      vertexShader:vertex,fragmentShader:prelude+layers[slot]+output,
      vertexColors:slot==='Forge' && !map,side:T.DoubleSide});
  });
  const glow=new T.Mesh(new T.PlaneGeometry(.87,.87),new T.ShaderMaterial({
    uniforms,vertexShader:glowVertex,fragmentShader:glowFragment,transparent:true,
    blending:T.AdditiveBlending,premultipliedAlpha:true,depthWrite:false
  }));
  glow.renderOrder=2;
  core.add(glow);
  const ink=game ? null : silhouette(swaps.find(([,m])=>m.name==='Forge')![0]);
  const motes=filings(root,core,uniforms);
  return {
    // One scalar drives the opaque armour and both premultiplied additive layers.
    setOpacity(value:number){ uniforms.visibility.value=value; },
    update(time:number,strength=1,flash=0){
      uniforms.flash.value=flash;
      uniforms.time.value=time;
      uniforms.strength.value=strength;
      glow.visible=motes.dots.visible=strength>0;
      if(strength===0)return;
      core.getWorldPosition(uniforms.source.value);
      motes.update(time);
    },
    dispose(){
      for(const fx of [glow,ink,motes.dots]){
        if(!fx)continue;
        fx.removeFromParent();fx.geometry.dispose();fx.material.dispose();
      }
      motes.dots.dispose();
      for(const [mesh,m,c] of swaps){mesh.material.dispose();mesh.material=m;mesh.frustumCulled=c;}
    }
  };
}
