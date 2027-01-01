"""Validate the packed-derived or unpacked GLB's actual right-wrist local quaternion limits.
For a packed GLB, use tools/characters/unpack.mjs first. Meshopt quantized quaternions are supported.
"""
import sys,json,struct
from pathlib import Path
import numpy as np
from scipy.spatial.transform import Rotation as R, Slerp
b=Path(sys.argv[1]).read_bytes();n=struct.unpack_from('<I',b,12)[0];j=json.loads(b[20:20+n]);raw=b[28+n:]
def ar(idx):
 a=j['accessors'][idx];v=j['bufferViews'][a['bufferView']]
 cols={'SCALAR':1,'VEC4':4}[a['type']]
 dt={5126:'<f4',5122:'<i2',5123:'<u2',5121:'u1',5120:'i1'}[a['componentType']]
 out=np.ndarray((a['count'],cols),dtype=dt,buffer=raw,offset=v.get('byteOffset',0)+a.get('byteOffset',0),strides=(v.get('byteStride',cols*np.dtype(dt).itemsize),np.dtype(dt).itemsize)).astype(float)
 if a.get('normalized'):out=np.clip(out/np.iinfo(np.dtype(dt)).max,-1,1)
 return out
id=next(i for i,v in enumerate(j['nodes']) if v.get('name')=='RightHand')
rest=R.from_quat(j['nodes'][id].get('rotation',[0,0,0,1]));Y=np.array([0.,1.,0.]);worst=[0.,0.];total=0
for a in j['animations']:
 c=next(c for c in a['channels'] if c['target']['node']==id and c['target']['path']=='rotation')
 s=a['samplers'][c['sampler']];t=ar(s['input']).ravel();q=R.from_quat(ar(s['output']))
 samples=np.linspace(t[0],t[-1],max(17,int((t[-1]-t[0])*96)+1));r=rest.inv()*(Slerp(t,q)(samples) if len(t)>1 else R.from_quat(np.tile(q.as_quat()[0],(len(samples),1))));d=r.apply(Y)
 swing=np.rad2deg(np.arccos(np.clip(d@Y,-1,1)));tw=[]
 for mat,dd in zip(r,d):
  axis=np.cross(Y,dd);m=np.linalg.norm(axis);swingrot=R.from_rotvec(axis/max(m,1e-12)*np.arctan2(m,Y@dd));tw.append(abs(np.rad2deg((swingrot.inv()*mat).as_rotvec()[1])))
 mx=[float(np.max(swing)),float(np.max(tw))];worst=np.maximum(worst,mx);total+=len(samples)
 print(a['name'],f'swing <= {mx[0]:.3f}°, axial twist <= {mx[1]:.3f}° ({len(samples)} samples)')
print('all',total,'samples, max',worst)
assert worst[0]<=12.2 and worst[1]<=.3, 'wrist anatomy limit exceeded'
