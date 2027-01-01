import sys, numpy as np, struct,json
from scipy.spatial.transform import Rotation as R
from pathlib import Path
b=Path(sys.argv[1]).read_bytes();n=struct.unpack_from('<I',b,12)[0];j=json.loads(b[20:20+n]);raw=b[28+n:]
def ar(idx):
 a=j['accessors'][idx];v=j['bufferViews'][a['bufferView']]
 dt={5126:'<f4',5123:'<u2',5125:'<u4',5121:'u1'}[a['componentType']];cols={'SCALAR':1,'VEC3':3,'VEC4':4,'VEC2':2,'MAT4':16}[a['type']]
 return np.ndarray((a['count'],cols),dtype=dt,buffer=raw,offset=v.get('byteOffset',0)+a.get('byteOffset',0),strides=(v.get('byteStride',cols*np.dtype(dt).itemsize),np.dtype(dt).itemsize))
nodes=j['nodes'];names={v['name']:i for i,v in enumerate(nodes)};parents={c:i for i,v in enumerate(nodes) for c in v.get('children',[])}
def local(i):
 d=nodes[i];m=np.eye(4);m[:3,:3]=R.from_quat(d.get('rotation',[0,0,0,1])).as_matrix()@np.diag(d.get('scale',[1,1,1]));m[:3,3]=d.get('translation',[0,0,0]);return m
def glob(i):return glob(parents[i])@local(i) if i in parents else local(i)
p=j['meshes'][0]['primitives'][0]; xyz=ar(p['attributes']['POSITION']);joints=ar(p['attributes']['JOINTS_0']);w=ar(p['attributes']['WEIGHTS_0']);ibm=ar(j['skins'][0]['inverseBindMatrices']).reshape(-1,4,4).transpose(0,2,1)
jn=j['skins'][0]['joints'];jnames=[nodes[i]['name'] for i in jn];meshnode=next(i for i,v in enumerate(nodes) if 'mesh' in v and 'skin' in v)
xyz0=xyz
def pts_hand(side):
 h=glob(names[side+'Hand']);inv=np.linalg.inv(h)
 pos=xyz0@inv[:3,:3].T+inv[:3,3]
 kn=np.array([(inv@glob(names[side+'Hand'+f+'1']))[:3,3] for f in ['Index','Middle','Ring','Pinky']])
 mid=kn.mean(axis=0);H=mid/np.linalg.norm(mid);pn=np.cross(kn[0],kn[3]);pn=pn/np.linalg.norm(pn)*(-1 if side=='Left' else 1)
 A=(kn[0]-kn[3]);A-=H*(A@H)+pn*(A@pn);A/=np.linalg.norm(A);mat=np.array([A,H,pn]).T;mat[:,1]=np.cross(pn,A) if np.dot(np.cross(pn,A),H)>0 else -np.cross(pn,A)
 return pos,mat,mid,inv
