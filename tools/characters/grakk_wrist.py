"""Constrain Grakk's weapon wrist after the solved grip, preserving full animation curves.
Run: python grakk_wrist.py grip-fixed-unpacked.glb wrist-fixed-unpacked.glb
Repose the elbow and distribute pronation to the forearm, never turn the wrist independently
to force a desired weapon heading. Preserve every translation, finger rotation, timing and
bone/mesh/texture. Uses only the three right arm rotation channels.
"""
import math, sys, struct, json
from pathlib import Path
import numpy as np
from scipy.spatial.transform import Rotation as R, Slerp

data=bytearray(Path(sys.argv[1]).read_bytes())
n=struct.unpack_from('<I',data,12)[0]; j=json.loads(data[20:20+n]); start=28+n
nodes=j['nodes']; names={v['name']:i for i,v in enumerate(nodes)}
parents={c:i for i,v in enumerate(nodes) for c in v.get('children',[])}
Y=np.array([0.,1.,0.])
def norm(x):return x/max(np.linalg.norm(x),1e-12)
def angle(a,b):return np.arctan2(np.linalg.norm(np.cross(a,b)),np.clip(a@b,-1.,1.))
def rotate_to(a,b,maxdeg=180):
 a=norm(a);b=norm(b);ax=np.cross(a,b);v=np.linalg.norm(ax)
 if v<1e-8:
  if a@b>0:return R.identity()
  ax=norm(np.cross(a,np.array([1.,0,0]) if abs(a[0])<.9 else np.array([0.,0,1.])))
 else:ax/=v
 return R.from_rotvec(ax*min(angle(a,b),math.radians(maxdeg)))
def about(axis,k):return R.from_rotvec(norm(axis)*k)
def signed_proj(a,b,axis):
 a=norm(a-axis*(a@axis));b=norm(b-axis*(b@axis))
 return math.atan2(np.cross(a,b)@axis,a@b)
def arr(idx):
 a=j['accessors'][idx];v=j['bufferViews'][a['bufferView']]
 cols={'SCALAR':1,'VEC3':3,'VEC4':4}[a['type']]
 assert a['componentType']==5126
 return np.ndarray((a['count'],cols),dtype='<f4',buffer=data,offset=start+v.get('byteOffset',0)+a.get('byteOffset',0),strides=(v.get('byteStride',cols*4),4))
def chan(an,name):
 id=names[name];c=next(c for c in an['channels'] if c['target']['node']==id and c['target']['path']=='rotation')
 s=an['samplers'][c['sampler']]; return arr(s['input']).ravel(),arr(s['output'])
def bind(id):
 d=nodes[id];m=np.eye(4);m[:3,:3]=R.from_quat(d.get('rotation',[0,0,0,1])).as_matrix()@np.diag(d.get('scale',[1,1,1]));m[:3,3]=d.get('translation',[0,0,0])
 return bind(parents[id])@m if id in parents else m
def rest(name):return R.from_quat(nodes[names[name]].get('rotation',[0,0,0,1]))
upbind=bind(names['RightArm']);front=norm((bind(names['headfront'])[:3,3]-bind(names['Head'])[:3,3])*[1,0,1])
bend0=norm(np.linalg.inv(upbind[:3,:3])@front)
bend0=norm(bend0-Y*(bend0@Y))
FA=rest('RightForeArm');FH=rest('RightHand'); AX=rest('Axe')
# The haft lies along the grip's knuckles, nearly transverse to the hand.
shaft_local=AX.apply(Y);blade_local=AX.apply([0.,0.,1.])
haft_dot=shaft_local@FH.inv().apply(Y)
def pose(f,h):
 f0=R.from_quat(f); h0=f0*R.from_quat(h); shaft=h0.apply(shaft_local);blade=h0.apply(blade_local)
 oldD=f0.apply(Y)
 # Aim the forearm toward a plane transverse to the desired axe shaft. Avoid changing the
 # wrist/weapon's position excessively: no more than 28 degrees from the authored forearm.
 perp=oldD-shaft*(oldD@shaft)
 if np.linalg.norm(perp)<1e-6:perp=np.cross(shaft, np.array([0.,1.,0.]))
 want=norm(perp)*math.sqrt(1-haft_dot**2)+shaft*haft_dot
 direction=rotate_to(oldD,want,35).apply(oldD)
 # The elbow hinges in the plane of the two limb segments. Roll the humerus in that plane;
 # same bind bend as key_clips.settle_arm, but do not twist the shoulder through an extreme.
 if min(np.linalg.norm(direction-Y*(direction@Y)),np.linalg.norm(oldD-Y*(oldD@Y)))>.15:
  shoulder_roll=np.clip(signed_proj(oldD,direction,Y),math.radians(-25),math.radians(25))
 else:shoulder_roll=0.
 upper=about(Y,shoulder_roll)
 fbase=upper*FA
 fbase=rotate_to(fbase.apply(Y),direction)*fbase
 hbase=fbase*FH
 # A few degrees of flex/extension are permitted. The old pose had up to 117 degrees.
 hswing=rotate_to(hbase.apply(Y),h0.apply(Y),12)
 hbase=hswing*hbase
 # Fit shaft and blade orientation in the available axial degree of freedom.
 # Roll about the forearm, not about a freely spinning hand.
 def coeff(u,v,w):
  u=u-direction*(u@direction);v=v-direction*(v@direction)
  return np.array([w*(u@v),w*(np.cross(u,v)@direction)])
 c=coeff(hbase.apply(shaft_local),shaft,1.0)+coeff(hbase.apply(blade_local),blade,.45)
 yaw=math.atan2(c[1],c[0])
 return upper,fbase,hbase,direction,yaw,h0,shaft,oldD
def at(t,v,tt):
 if len(t)==1:return np.repeat(v[:1],len(tt),axis=0)
 return Slerp(t,R.from_quat(v))(np.clip(tt,t[0],t[-1])).as_quat()
def put(v,rows):
 rows=np.asarray(rows)
 # keep signs continuous, so the runtime takes the short interpolation arc.
 for k in range(1,len(rows)):
  if rows[k]@rows[k-1]<0:rows[k]*=-1
 if rows[0]@v[0]<0:rows*=-1
 v[:]=rows
if __name__=='__main__':
 for an in j['animations']:
  ta,a=chan(an,'RightArm');tf,f=chan(an,'RightForeArm');th,h=chan(an,'RightHand')
  # Union timestamps are usually the same; locomotion keeps two constant forearm/hand keys.
  times=np.unique(np.concatenate([tf,th]));F=at(tf,f.copy(),times);H=at(th,h.copy(),times)
  poses=[pose(fq,hq) for fq,hq in zip(F,H)]
  # Global bounded search produces a smooth *anatomically possible* axial roll path.
  # Never unwrap 170° to 190° and then snap to the opposite wrist pose.
  choices=np.deg2rad(np.arange(-90,91,5)); cost=[]
  for up,fb,hb,d,yaw,oldh,shaft,oldd in poses:
   target_blade=oldh.apply(blade_local)
   cs=[]
   for r in choices:
    hh=about(d,r)*hb
    cs.append(2.6*(1-hh.apply(shaft_local)@shaft)+.7*(1-hh.apply(blade_local)@target_blade)+.035*(r/math.pi)**2)
   cost.append(cs)
  cost=np.array(cost)
  # The first and last authored carry poses must be shared with idle to avoid a snap.
  first=np.argmin(cost[0]);last=np.argmin(cost[-1])
  dp=np.full_like(cost,np.inf);back=np.zeros_like(cost,dtype=int)
  dp[0,first]=cost[0,first]
  if len(poses)==2 and np.max(abs(cost[0]-cost[-1]))<.001:
   roll=np.repeat(choices[first],2)
  else:
   for i in range(1,len(poses)):
    dt=float(times[i]-times[i-1]);step=max(15.,min(180.,750*dt))
    delta=np.abs(np.rad2deg(choices[:,None]-choices[None,:]))
    trans=.12*(delta/max(12.,step*.6))**2
    trans[delta>step]=np.inf
    row=dp[i-1,:,None]+trans
    back[i]=np.argmin(row,axis=0);dp[i]=cost[i]+np.min(row,axis=0)
   # If the end bears the same pose as the start, use exactly the idle angle at both.
   k=first if np.max(abs(cost[0]-cost[-1]))<.003 and np.isfinite(dp[-1,first]) else int(np.argmin(dp[-1]))
   ids=[k]
   for i in range(len(poses)-1,0,-1):
    k=back[i,k];ids.append(k)
   roll=choices[ids[::-1]]
  excess=np.zeros_like(roll)
  U=[];newF=[];newH=[];errors=[];wr=[]
  for (up,fb,hb,d,_,oldh,shaft,oldd),r,e in zip(poses,roll,excess):
   twist=about(d,r)
   f1=twist*fb
   h1=twist*hb*about(Y,e)
   U.append(up.as_quat());newF.append((up.inv()*f1).as_quat());newH.append((f1.inv()*h1).as_quat())
   errors.append(np.rad2deg(angle(h1.apply(shaft_local),shaft)))
   wh=FH.inv()*(f1.inv()*h1);wr.append(np.rad2deg(angle(Y,wh.apply(Y))))
  # Apply incremental shoulder roll to existing upper-arm track without changing the elbow joint location.
  uu=at(times,np.array(U),ta);put(a,[(R.from_quat(q)*R.from_quat(d)).as_quat() for q,d in zip(a.copy(),uu)])
  put(f,at(times,np.array(newF),tf));put(h,at(times,np.array(newH),th))
  print(an['name'], 'wrist swing max',round(max(wr),2),'shaft change max',round(max(errors),1), 'forearm rot',np.round(np.rad2deg(roll[[0,-1]]),1),flush=True)
 Path(sys.argv[2]).write_bytes(data)
