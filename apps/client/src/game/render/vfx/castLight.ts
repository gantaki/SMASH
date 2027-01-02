// A single warmed program for every casting socket. These are local strokes, in view space.
// Shape numbers are the profiles in castGesture.ts. Nothing here runs on a looping clock.
export const castLight = /* glsl */ `
  float stroke(float d) { return 1.-smoothstep(.012,.091,abs(d)); }
  float petal(vec2 p, vec2 r) { return 1.-smoothstep(.35,1.,length(p/r)); }
  float motif(vec2 v, float shape, float k){
    vec2 p = abs(v);
    float x = p.x, y = v.y, r = length(p);
    float a = atan(p.y,p.x+.0001);
    float d = .48+.13*(1.-k);
    if (shape == 1.) { // flame, rising in two curls
      float lick = x-.16-.17*sin(5.*y+1.2*k);
      return stroke(lick)*smoothstep(-.4,.22,y)*(1.-smoothstep(.36,.83,y)) + petal(v-vec2(0.,.23),vec2(.15,.62));
    }
    if (shape == 2.) return stroke(max(x*.89+.41*p.y,p.y)-d)*(.58+.42*smoothstep(.12,.3,x));
    if (shape == 3.) return stroke(max(x,p.y*1.35)-d)*(1.-smoothstep(.04,.14,min(x,p.y))) + stroke(x-.41)*petal(p-vec2(.4,.34),vec2(.21,.26));
    if (shape == 4.) return smoothstep(.4,.53,length(v-vec2(.18,.13)))*(1.-smoothstep(d,d+.1,r));
    if (shape == 5.) return stroke(length(vec2(x-.34,y*.8))-.34)*smoothstep(.19,.44,x)*(1.-smoothstep(.15,.58,-y));
    if (shape == 6.) return stroke(sin(5.*a)*r*.8)*smoothstep(.14,.34,r)*(1.-smoothstep(.54,.91,r));
    if (shape == 7.) { // six chambers
      float sector = mod(atan(v.y,v.x+.0001)+.52+.5*k,1.0472)-.5236;
      return petal(vec2(r-d,sector*r),vec2(.15,.13));
    }
    if (shape == 8.) return stroke(length(vec2((x-.43-.25*y)*1.35,y-.08))-.32)*smoothstep(.02,.35,x);
    if (shape == 9.) return stroke(x-.41+.26*y)*petal(p-vec2(.45,.23),vec2(.37,.6)) + .65*stroke(x-.23+.26*y)*petal(v,vec2(.52,.79));
    if (shape == 10.) return max(stroke(length(v-vec2(-.3,.21))-.28),stroke(length(v-vec2(.26,-.32))-.18));
    if (shape == 11.) return petal(v-vec2(0.,.31),vec2(.17,.58)) + petal(vec2(x-.32,y+.13+.28*k),vec2(.11,.26));
    if (shape == 12.) return max(stroke(min(x,p.y)*.98)*.66,stroke(max(max(x,p.y),.72*(x+p.y))-d)*(.56+.44*cos(8.*a)));
    if (shape == 13.) return stroke(x+p.y-.69)*smoothstep(.0,.16,p.y) + .65*stroke(v.x-v.y)*(1.-smoothstep(.23,.43,r));
    if (shape == 14.) return max(stroke(r-.41),stroke(r-.69))*smoothstep(.41,.74,x/max(r,.01));
    if (shape == 15.) return stroke(x-.41+.61*y)*smoothstep(-.52,-.22,y)*(1.-smoothstep(.4,.71,y));
    if (shape == 16.) return stroke(x-.52+.82*p.y)*(1.-smoothstep(.43,.64,p.y)) + .63*stroke(y)*smoothstep(.22,.47,x);
    if (shape == 17.) return stroke(length(vec2(x*1.62,p.y))-.66)*smoothstep(.08,.23,x) + petal(vec2(x-.6,p.y),vec2(.2,.095));
    if (shape == 18.) return max(stroke(r-.35),stroke(min(min(x,p.y),abs(x-p.y)*.71))*smoothstep(.28,.46,r));
    if (shape == 19.) return stroke(abs(y)-.26*sin(4.5*x+.44*k))*(1.-smoothstep(.48,.8,x));
    if (shape == 21.) return petal(v-vec2(0.,-.3+.2*k),vec2(.3,.34))*(1.-smoothstep(.2,.5,y)) + stroke(x-.3*(.5-y))*smoothstep(-.3,0.,y)*(1.-smoothstep(.36,.52,y)); // a drop of blood
    return stroke(length(vec2(x*1.5,p.y))-.59)*.84 + stroke(x)*(1.-smoothstep(.23,.5,p.y));
  }
`;
