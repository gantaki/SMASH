"""Apply the clearance solver's local upper-arm rotation corrections without re-exporting GLTF.
python grakk_wrist_apply.py wrist-fixed.glb corrections.json final.glb
"""
import sys, json, struct
from pathlib import Path
import numpy as np
from scipy.spatial.transform import Rotation as R,Slerp
b=bytearray(Path(sys.argv[1]).read_bytes());n=struct.unpack_from('<I',b,12)[0]
j=json.loads(b[20:20+n]);start=28+n
def ar(idx):
 a=j['accessors'][idx];v=j['bufferViews'][a['bufferView']]
 cols={'SCALAR':1,'VEC4':4}[a['type']];assert a['componentType']==5126
 return np.ndarray((a['count'],cols),dtype='<f4',buffer=b,offset=start+v.get('byteOffset',0)+a.get('byteOffset',0),strides=(v.get('byteStride',cols*4),4))
id=next(i for i,v in enumerate(j['nodes']) if v.get('name')=='RightArm')
cor=json.loads(Path(sys.argv[2]).read_text())
for a in j['animations']:
 if a['name'] not in cor:continue
 channel=next(c for c in a['channels'] if c['target']['node']==id and c['target']['path']=='rotation');s=a['samplers'][channel['sampler']]
 t=ar(s['input']).ravel();q=ar(s['output']);F=cor[a['name']]
 # The correction lattice contains every authored 24 fps key. Verify exact sample alignment.
 assert len(F)==len(t),(a['name'],len(F),len(t))
 frames=np.array([f['frame'] for f in F]);assert np.max(abs(frames-frames[0]-(t-t[0])*24))<.001
 d=R.from_quat([f['quat_xyzw'] for f in F]);v=(R.from_quat(q)*d).as_quat()
 for k in range(1,len(v)):
  if v[k]@v[k-1]<0:v[k]*=-1
 if v[0]@q[0]<0:v*=-1
 q[:]=v
Path(sys.argv[3]).write_bytes(b)
