# Repair Grakk's held props in hand-local metric coordinates; preserve all torso and limb motion.
# Run as python solve.py input.glb output.glb
import json, struct, sys, numpy as np
from pathlib import Path
from scipy.spatial.transform import Rotation as R
from scipy.optimize import minimize

import grakk_grip_reader as a
j=a.j; buf=bytearray(a.raw); p=a.p; nodes=a.nodes; names=a.names; parents=a.parents; jn=a.jn; jnames=a.jnames
positions=a.xyz.astype(float); inds=a.joints; weights=a.w
restd={i:a.local(i) for i in range(len(nodes))}
def nrm(v):return v/np.linalg.norm(v)
def arr(idx):
 aa=j['accessors'][idx];v=j['bufferViews'][aa['bufferView']]; dt={5126:'<f4',5123:'<u2',5125:'<u4',5121:'u1'}[aa['componentType']];cols={'SCALAR':1,'VEC3':3,'VEC4':4,'VEC2':2,'MAT4':16}[aa['type']];return np.ndarray((aa['count'],cols),dtype=dt,buffer=buf,offset=v.get('byteOffset',0)+aa.get('byteOffset',0),strides=(v.get('byteStride',cols*np.dtype(dt).itemsize),np.dtype(dt).itemsize))
fixed={}; extra=[]
for side,prop in [('Right','Axe'),('Left','Shield')]:
 pos,frame,mid,inv=a.pts_hand(side); hip=a.glob(names[side+'Hand']); framepos=(pos-mid)@frame
 center=np.array([0.,-.8,6.4] if side=='Right' else [0.,-.8,6.4]); radius=3.15 if side=='Right' else 2.65
 propidx=jnames.index(prop); prop_mask=np.sum((inds==propidx)*weights,axis=1)>.99
 # The original axe's haft is centred about Y=-.8, Z=2.15, but is slightly tilted along the knuckles.
 # Shift its centre towards the palm, not through the palm. Shield face is on the back of the fist.
 shift=np.array([0.,0.,4.25]) if side=='Right' else np.array([0.,0.,-8.5])
 delta=hip[:3,:3]@frame@shift
 positions[prop_mask]+=delta
 # Grip axis: original axe slopes Y ~= .086*x; shield grip aligned with knuckles.
 slope=.087 if side=='Right' else 0.
 def cylinder_distance(q):
  return np.sqrt((q[:,1]-center[1]-slope*q[:,0])**2/(1+slope*slope)+(q[:,2]-center[2])**2)
 # For each finger flex about its hinge in anatomical direction; bind rest positions and skin under
 # actual blend weights. Float GLTF positions are in metres but rest bone coordinates in centimetres.
 for f in ['Index','Middle','Ring','Pinky','Thumb']:
  fs=[names[side+'Hand'+f+str(k)] for k in range(1,5)]
  L=[inv@a.glob(i) for i in fs]
  fc=[(m[:3,3]-mid)@frame for m in L]
  jointids=[jn.index(i) for i in fs]
  mask=np.sum(np.isin(inds,jointids)*weights,axis=1)>.30
  v=positions[mask]; vlocal=pos[mask]; iv=inds[mask]; wv=weights[mask]; init=vlocal.copy()
  # Each link's local rotation changes only its flexion. Thumb is allowed a separate opposition angle.
  def matrices(params):
   mats=[]; previous=None
   for k,i in enumerate(fs):
    base=L[k] if previous is None else previous@restd[i]
    if k<3:
     # Hinge defined from each distal bone's bind direction and the palm normal. Positive flexion towards palm.
     y=nrm(base[:3,:3][:,1]); normal=frame[:,2]
     axis=nrm(np.cross(y,normal))
     if k==0 and f=='Thumb':
      # Thumb opposition toward the center of the hand in addition to flexion.
      axis=nrm(np.cross(y,nrm(-frame[:,0] + .38*frame[:,2])))
     rr=R.from_rotvec(axis*np.radians(params[k])).as_matrix()
     base=base.copy();base[:3,:3]=rr@base[:3,:3]
    mats.append(base);previous=base
   return mats
  def evaluate(params):
   ms=matrices(params)
   q=vlocal.copy()
   for i,mb,rb in zip(jointids,ms,L):
    ww=np.sum((iv==i)*wv,axis=1)
    tf=mb@np.linalg.inv(rb)
    moved=vlocal@tf[:3,:3].T+tf[:3,3]
    q+=(moved-vlocal)*ww[:,None]
   return (q-mid)@frame
  if f!='Thumb':
   # Soft surface contact of each segment; avoid both any intersection and visibly floating fingers.
   ref=np.array([25.,55.,42.]); bounds=[(0,65),(15,88),(8,78)]
  else:
   ref=np.array([8.,8.,10.]);bounds=[(-16,35),(-20,30),(-20,35)]
  def err(x):
   q=evaluate(x);d=cylinder_distance(q)
   pen=np.maximum(radius-.1-d,0)
   # lower radial quantiles of each phalanx are the reachable skin surface
   near=[]
   for i in jointids[:3]:
    z=d[np.sum((iv==i)*wv,axis=1)>.45]
    if len(z):near.append((np.quantile(z,.12)-(radius+.22))**2)
   return 80*np.mean(pen**2)+12*np.max(pen**2)+2*np.mean(near)+.0017*np.sum((x-ref)**2)
  res=minimize(err,ref,bounds=bounds,method='Powell',options={'maxiter':100,'xtol':.025})
  x=res.x;ms=matrices(x);d=cylinder_distance(evaluate(x))
  print(side,f,np.round(x,1),'min clearance cm',round(float(d.min()-radius),2),'p10',round(float(np.quantile(d,.1)-radius),2))
  for k,i in enumerate(fs[:3]):
   mt=ms[k] if k==0 else np.linalg.inv(ms[k-1])@ms[k]
   fixed[i]=R.from_matrix(mt[:3,:3]).as_quat()
  # Keep bind translations and tip positions.
 if side=='Left':
  # A physical centre grip: brown leather-covered crossbar and two sturdy mounting brackets.
  # Ends sit beyond the finger span; all are joined to the shield's rigid joint. The front plate has
  # no hand intersections because it was translated back by 8.5 cm.
  def world(q): return hip[:3,:3]@(frame@np.asarray(q)+mid)+hip[:3,3]
  def vecworld(q):return nrm(hip[:3,:3]@frame@np.asarray(q))
  def cylinder(st,en,r,n=12):
   st=np.array(st);en=np.array(en);ax=nrm(en-st);u=nrm(np.cross(ax,[0,0,1] if abs(ax[2])<.9 else [0,1,0]));v=np.cross(ax,u)
   ps=[];ns=[];ts=[];ix=[]
   for i in range(n):
    d=u*np.cos(2*np.pi*i/n)+v*np.sin(2*np.pi*i/n)
    for end in (st,en): ps.append(world(end+d*r));ns.append(vecworld(d))
   for i in range(n):
    k=2*i;t=2*((i+1)%n);ix.extend([k,t,k+1,t,t+1,k+1])
   # closed ends; independent cap normals
   for end,sign in ((st,-1),(en,1)):
    base=len(ps);ps.append(world(end));ns.append(vecworld(ax*sign))
    for i in range(n):
     d=u*np.cos(2*np.pi*i/n)+v*np.sin(2*np.pi*i/n);ps.append(world(end+r*d));ns.append(vecworld(ax*sign))
    for i in range(n):
     z=base+1+i;z2=base+1+(i+1)%n;ix.extend([base,z,z2] if sign>0 else [base,z2,z])
   # Choose UV from actual leather axe shaft (centremost vertices around its grip).
   return np.array(ps),np.array(ns),np.array(ix,dtype=np.uint32).reshape(-1,3)[:,[0,2,1]].flatten()
  for st,en,r in [((-12,-.8,6.4),(12,-.8,6.4),2.65),((-11.8,-.8,-11),(-11.8,-.8,6.4),1.8),((11.8,-.8,-11),(11.8,-.8,6.4),1.8)]:
   extra.append((*cylinder(st,en,r),propidx))
# Write constant per-bone rotation tracks, shared by every clip, rather than corruptively recurling each pose.
for anim in j['animations']:
 for channel in anim['channels']:
  node=channel['target']['node'];path=channel['target']['path']
  if path=='rotation' and node in fixed:
   samp=anim['samplers'][channel['sampler']];ac=samp['output'];data=arr(ac);q=fixed[node]
   # preserve quaternion sign consistent with preceding key.
   data[:]=q if np.dot(data[0],q)>=0 else -q
# Append new unified arrays for grip geometry.
oldattrs=p['attributes'];uv=a.ar(oldattrs['TEXCOORD_0']).copy();norm=a.ar(oldattrs['NORMAL']).copy()
# use actual axe leather near grip, flat UV in safe texture texel
rm=a.pts_hand('Right');rightcoords=(rm[0]-rm[2])@rm[1];mask=np.sum((inds==jnames.index('Axe'))*weights,axis=1)>.99
pick=np.where(mask)[0][np.argmin(np.linalg.norm(rightcoords[mask]-np.array([0.,-1.4,5.35]),axis=1))]
uv_sample=uv[pick]
ps=[positions];ns=[norm];us=[uv];js=[inds];ws=[weights];ix=[a.ar(p['indices']).reshape(-1).astype(np.uint32)]; offset=len(positions)
for pp,nn,ii,bone in extra:
 count=len(pp);ps.append(pp);ns.append(nn);us.append(np.tile(uv_sample,(count,1)));ji=np.zeros((count,4),dtype=inds.dtype);ji[:,0]=bone;js.append(ji);ww=np.zeros((count,4),dtype=np.float32);ww[:,0]=1.;ws.append(ww);ix.append(ii+offset);offset+=count
def append(data,component,typ,target=None):
 global buf
 data=np.ascontiguousarray(data); pad=(-len(buf))%4;buf.extend(b'\x00'*pad);at=len(buf);blob=data.tobytes();buf.extend(blob);v={'buffer':0,'byteOffset':at,'byteLength':len(blob)}
 if target:v['target']=target
 vindex=len(j['bufferViews']);j['bufferViews'].append(v)
 out={'bufferView':vindex,'componentType':component,'count':len(data),'type':typ}
 if typ=='VEC3':
  out['min']=[float(x) for x in data.min(0)];out['max']=[float(x) for x in data.max(0)]
 i=len(j['accessors']);j['accessors'].append(out);return i
p['attributes']={'POSITION':append(np.vstack(ps).astype('<f4'),5126,'VEC3',34962),'NORMAL':append(np.vstack(ns).astype('<f4'),5126,'VEC3',34962),'TEXCOORD_0':append(np.vstack(us).astype('<f4'),5126,'VEC2',34962),'JOINTS_0':append(np.vstack(js).astype('<u2'),5123,'VEC4',34962),'WEIGHTS_0':append(np.vstack(ws).astype('<f4'),5126,'VEC4',34962)}
p['indices']=append(np.concatenate(ix).astype('<u4'),5125,'SCALAR',34963)
buf.extend(b'\x00'*((-len(buf))%4));j['buffers'][0]['byteLength']=len(buf);jsn=json.dumps(j,separators=(',',':')).encode();jsn+=b' '*((-len(jsn))%4)
Path(sys.argv[2]).write_bytes(struct.pack('<III',0x46546c67,2,12+8+len(jsn)+8+len(buf))+struct.pack('<II',len(jsn),0x4e4f534a)+jsn+struct.pack('<II',len(buf),0x004e4942)+buf)
print('triangles',len(np.concatenate(ix))//3,'UV',uv_sample,'fixed tracks',len(fixed))
