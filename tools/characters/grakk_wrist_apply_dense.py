"""Apply sub-frame clearance corrections at their sampled time; add only RightArm rotation keys."""
import sys,json,struct
from pathlib import Path
import numpy as np
from scipy.spatial.transform import Rotation as R,Slerp
b=Path(sys.argv[1]).read_bytes();n=struct.unpack_from('<I',b,12)[0];j=json.loads(b[20:20+n]);raw=bytearray(b[28+n:])
def ar(idx):
 a=j['accessors'][idx];v=j['bufferViews'][a['bufferView']]
 cols={'SCALAR':1,'VEC4':4}[a['type']];assert a['componentType']==5126
 return np.ndarray((a['count'],cols),dtype='<f4',buffer=raw,offset=v.get('byteOffset',0)+a.get('byteOffset',0),strides=(v.get('byteStride',cols*4),4)).copy()
def append(x,kind):
 x=np.ascontiguousarray(x,dtype='<f4');raw.extend(b'\0'*((-len(raw))%4));off=len(raw);raw.extend(x.tobytes())
 v=len(j['bufferViews']);j['bufferViews'].append({'buffer':0,'byteOffset':off,'byteLength':x.nbytes})
 i=len(j['accessors']);a={'bufferView':v,'componentType':5126,'type':kind,'count':len(x)}
 if kind=='SCALAR':a.update({'min':[float(x.min())],'max':[float(x.max())]})
 j['accessors'].append(a);return i
id=next(i for i,v in enumerate(j['nodes']) if v.get('name')=='RightArm')
cor=json.loads(Path(sys.argv[2]).read_text())
for a in j['animations']:
 if a['name'] not in cor:continue
 ch=next(c for c in a['channels'] if c['target']['node']==id and c['target']['path']=='rotation');s=a['samplers'][ch['sampler']]
 t=ar(s['input']).ravel();q=ar(s['output']);F=cor[a['name']]
 frames=np.array([f['frame'] for f in F]);T=t[0]+(frames-frames[0])/24
 assert abs(T[-1]-t[-1])<.001;T[-1]=t[-1]
 d=R.from_quat([f['quat_xyzw'] for f in F]);v=(Slerp(t,R.from_quat(q))(np.clip(T,t[0],t[-1]))*d).as_quat()
 for k in range(1,len(v)):
  if v[k]@v[k-1]<0:v[k]*=-1
 if v[0]@q[0]<0:v*=-1
 s['input']=append(T,'SCALAR');s['output']=append(v,'VEC4')
 print(a['name'],len(t),'->',len(T),'samples, duration unchanged',T[-1])
raw.extend(b'\0'*((-len(raw))%4));j['buffers'][0]['byteLength']=len(raw)
head=json.dumps(j,separators=(',',':')).encode();head+=b' '*((-len(head))%4)
Path(sys.argv[3]).write_bytes(struct.pack('<III',0x46546c67,2,12+8+len(head)+8+len(raw))+struct.pack('<II',len(head),0x4e4f534a)+head+struct.pack('<II',len(raw),0x004e4942)+raw)
