"""Equalize the small left pincer to the existing large right pincer, without changing UVs, indices or PBR maps.
Usage:
  python gochu_claws_equal.py source.glb prior_rig.glb prior_joints.json output.glb new_joints.json
The source can be the original 4K PBR export or its base-color-only copy; geometry is the same.
The prior rig supplies the expertly reviewed pincer membership, preventing the upper arm/headband/lower arm
from being accidentally scaled. Work in the same mirrored normalized coordinates as gochu_rig.py.
Both hand+jaw core bounds are measured (> .75 combined skin weight), then the smaller claw is mapped
to the mirror of the larger claw's full 3D bounding box. Feather that map through the existing wrist skin
weight so the originally welded, continuous geometry stays welded; exact UV and triangle bytes are untouched.
Adjust wrist/jaw joint coordinates consistently so the same clip script can be used.
"""
import copy, json, sys, struct, pathlib, hashlib
import numpy as np
from scipy.spatial import cKDTree

src,prior_rig,oldcfg,out,newcfg=sys.argv[1:6]
class GLB:
    def __init__(self,path):
        b=pathlib.Path(path).read_bytes()
        mg,v,sz=struct.unpack_from('<III',b)
        assert (mg,v,sz)==(0x46546c67,2,len(b))
        n,t=struct.unpack_from('<II',b,12);assert t==0x4e4f534a
        self.j=json.loads(b[20:20+n])
        length,ty=struct.unpack_from('<II',b,20+n);assert ty==0x004e4942
        self.buf=bytearray(b[28+n:28+n+length])
    def acc(self,i):
        a=self.j['accessors'][i];bv=self.j['bufferViews'][a['bufferView']]
        dt=np.dtype({5126:'<f4',5123:'<u2',5125:'<u4',5121:'u1',5122:'<i2',5120:'i1'}[a['componentType']]);c={'VEC2':2,'VEC3':3,'VEC4':4,'SCALAR':1,'MAT4':16}[a['type']]
        return np.ndarray((a['count'],c),dt,buffer=self.buf,offset=bv.get('byteOffset',0)+a.get('byteOffset',0),strides=(bv.get('byteStride',dt.itemsize*c),dt.itemsize))
    def ihash(self):
        return [hashlib.sha256(self.buf[self.j['bufferViews'][i['bufferView']]['byteOffset']:self.j['bufferViews'][i['bufferView']]['byteOffset']+self.j['bufferViews'][i['bufferView']]['byteLength']]).hexdigest() for i in self.j['images']]
    def save(self,path):
        d=json.dumps(self.j,separators=(',',':')).encode();d+=b' '*((-len(d))%4)
        self.buf+=b'\0'*((-len(self.buf))%4)
        data=struct.pack('<III',0x46546c67,2,12+8+len(d)+8+len(self.buf))+struct.pack('<II',len(d),0x4e4f534a)+d+struct.pack('<II',len(self.buf),0x004e4942)+self.buf
        pathlib.Path(path).write_bytes(data)
s=GLB(src);r=GLB(prior_rig)
p=s.j['meshes'][0]['primitives'][0];rp=r.j['meshes'][0]['primitives'][0]
assert p['mode']==4 if 'mode'in p else True
pos=s.acc(p['attributes']['POSITION']);normal=s.acc(p['attributes']['NORMAL'])
# Blender axes, feet midpoint centering, mirror like gochu_rig.py.
raw=pos[:,[0,2,1]].astype(np.float64);raw[:,1]*=-1
lo,hi=raw[:,2].min(),raw[:,2].max();height=hi-lo
feet=raw[raw[:,2]<lo+.10*height]
center=np.array([(feet[:,0].min()+feet[:,0].max())*.5,(feet[:,1].min()+feet[:,1].max())*.5,lo])
v=(raw-center)/height;v[:,0]*=-1
# Previous rig positions are already height=2.24 in its exported mesh, +X his left.
rv=r.acc(rp['attributes']['POSITION'])[:,[0,2,1]].astype(np.float64)*np.array([1,-1,1])/2.24
dist,ix=cKDTree(rv).query(v)
assert dist.max()<3e-5, f'prior rig does not correspond to this source: max vertex match error {dist.max()}'
names=[r.j['nodes'][i]['name'] for i in r.j['skins'][0]['joints']]
j=r.acc(rp['attributes']['JOINTS_0']);w=r.acc(rp['attributes']['WEIGHTS_0'])
left=np.sum(w*np.isin(j,[names.index('LeftHand'),names.index('ClawJawL')]),axis=1)[ix]
right=np.sum(w*np.isin(j,[names.index('RightHand'),names.index('ClawJawR')]),axis=1)[ix]
vl=v[left>.75];vr=v[right>.75]*np.array([-1,1,1])
cl=(vl.min(0)+vl.max(0))/2;cr=(vr.min(0)+vr.max(0))/2
sl=np.ptp(vl,axis=0);sr=np.ptp(vr,axis=0);scale=sr/sl
print('old claw bound dimensions L, R:',sl,sr,'scale',scale)
def transform(x):
    return cr+(x-cl)*scale
# High-confidence surface fully transplanted to same-sized pincer; keep nonadjacent body geometry exact.
# Feather lower-weight pincer membership from 0.08 to 0.75. The region gate is outside the sleeve, pouch,
# headband and lower hand. For UV-duplicate vertices the nearest rig match is geometrically identical.
alpha=np.clip((left-.08)/(.75-.08),0.,1.);alpha=alpha*alpha*(3.-2.*alpha)
alpha*=((v[:,0]>.160)&(v[:,2]>.678))
delta=transform(v)-v;new=v+alpha[:,None]*delta
assert np.allclose(new[right>.75],v[right>.75])
print('new left core bounds',np.ptp(new[left>.75],axis=0),'target',sr)
assert np.allclose(np.ptp(new[left>.75],axis=0),sr,atol=1e-5)
# Reassign positions in the original coordinate frame. Leave unaffected floats unmodified.
xyz=new.copy();xyz[:,0]*=-1;xyz=xyz*height+center
xyz=xyz[:,[0,2,1]];xyz[:,2]*=-1
changed=alpha>1e-6
oldpos=pos.copy()
pos[changed]=xyz[changed]
# The core's scaling requires inverse-transpose normals; taper the normal correction across the same
# wrist transition. Normals remain normalized and UV/normal-map channels untouched.
diag=1+alpha[:,None]*(scale[[0,2,1]]-1)
nn=normal.astype(np.float64)/diag;nn/=np.linalg.norm(nn,axis=1,keepdims=True)
normal[changed]=nn[changed]
for a,key in [(pos,'POSITION'),(normal,'NORMAL')]:
    record=s.j['accessors'][p['attributes'][key]]
    if key=='POSITION' or 'min' in record:record['min']=a.min(0).tolist()
    if key=='POSITION' or 'max' in record:record['max']=a.max(0).tolist()
# Same count and topology, exact original UVs/map chunks.
texturehash=s.ihash()
uvhash=hashlib.sha256(s.acc(p['attributes']['TEXCOORD_0']).tobytes()).hexdigest()
idxhash=hashlib.sha256(s.acc(p['indices']).tobytes()).hexdigest()
s.save(out);o=GLB(out)
assert texturehash==o.ihash()
assert uvhash==hashlib.sha256(o.acc(p['attributes']['TEXCOORD_0']).tobytes()).hexdigest()
assert idxhash==hashlib.sha256(o.acc(p['indices']).tobytes()).hexdigest()
assert np.all(o.acc(p['attributes']['POSITION'])[~changed]==oldpos[~changed])
cfg=json.loads(pathlib.Path(oldcfg).read_text())
# Wrist itself lies inside the feather, so move the joint halfway toward the new claw; fixed tip and
# jaw chain follow the full map. This is the same bone topology and clip setup, not a new auto-rig.
wrist=np.array(cfg['upper_L'][-2]);cfg['upper_L'][-2]=(wrist+(transform(wrist)-wrist)*.50).tolist()
cfg['upper_L'][-1]=transform(np.array(cfg['upper_L'][-1])).tolist()
cfg['jaw_L']=[transform(np.array(point)).tolist() for point in cfg['jaw_L']]
cfg['jaw_radius']['L']=cfg['jaw_radius']['R']
pathlib.Path(newcfg).write_text(json.dumps(cfg,indent=2)+'\n')
print(f'changed={changed.sum()} of {len(v)} vertices; topology={len(s.acc(p["indices"]))//3} triangles; exact UV/index/map byte hashes confirmed')
print('bbox size L/R',np.ptp(new[left>.75],axis=0).tolist(),sr.tolist(),'; wrist',cfg['upper_L'][-2])
