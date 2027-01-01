"""Fit Tripo rigid R props to their original rendering attachment contracts.

Usage: python tools/characters/r_props.py <Tripo source directory> <repo root>.
Raw source directory contains SMASH-R-*.glb; use the final v2 variants for jar/stake.
Pass "-" as the first argument to rebuild from the checked-in source copies.
Keeps an embedded 1024px source copy (preserved UV/geometry) and 512px game GLB;
pack the latter with the regular meshopt pipeline. No mesh decimation.
"""
import io, json, struct, sys, hashlib
from pathlib import Path
import numpy as np
from PIL import Image

MODELS = {'standard': 'standard', 'kimchiJar': 'kimchiJar-v2', 'stake': 'stake-v2',
          'shuttle': 'shuttle', 'anchor': 'anchor'}

def read_glb(path):
    b = path.read_bytes()
    magic, version, size, n, kind = struct.unpack_from('<5I', b)
    assert magic == 0x46546c67 and version == 2 and size == len(b) and kind == 0x4e4f534a
    m = json.loads(b[20:20+n]); start = 20+n
    size, kind = struct.unpack_from('<2I', b, start)
    assert kind == 0x004e4942
    return m, b[start+8:start+8+size]

def write_glb(path, m, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    j = json.dumps(m, separators=(',',':')).encode();j += b' '*(-len(j)%4)
    data += b'\0'*(-len(data)%4)
    path.write_bytes(struct.pack('<5I',0x46546c67,2,28+len(j)+len(data),len(j),0x4e4f534a)+j+struct.pack('<2I',len(data),0x004e4942)+data)

def accessor(doc, data, idx):
    a=doc['accessors'][idx];v=doc['bufferViews'][a['bufferView']]
    t={5126:'<f4',5125:'<u4',5123:'<u2',5121:'u1'}[a['componentType']]
    n={'VEC3':3,'VEC2':2,'SCALAR':1}[a['type']]
    stride=v.get('byteStride',np.dtype(t).itemsize*n)
    return np.ndarray((a['count'],n),dtype=t,buffer=data,offset=v.get('byteOffset',0)+a.get('byteOffset',0),strides=(stride,np.dtype(t).itemsize)).copy()

def geometry(m, data):
    prim=m['meshes'][0]['primitives'][0]
    return accessor(m,data,prim['attributes']['POSITION']),accessor(m,data,prim['indices']).reshape(-1,3)

def eye_center(v, f):
    # Find a real through-hole along front/back, not the top bounding-box point.
    # Project onto X/Y, then sample points on the symmetry axis and locate the upper gap.
    tri=v[f][:,:,:2]; a,b,c=tri.transpose(1,0,2)
    area=(b[:,0]-a[:,0])*(c[:,1]-a[:,1])-(b[:,1]-a[:,1])*(c[:,0]-a[:,0])
    valid=abs(area)>1e-9
    def hit(x,y):
        p=np.array([x,y])
        q=p-a; r=p-b; s=p-c
        e1=(b[:,0]-a[:,0])*q[:,1]-(b[:,1]-a[:,1])*q[:,0]
        e2=(c[:,0]-b[:,0])*r[:,1]-(c[:,1]-b[:,1])*r[:,0]
        e3=(a[:,0]-c[:,0])*s[:,1]-(a[:,1]-c[:,1])*s[:,0]
        return bool(np.any(valid & (((e1>=-1e-9)&(e2>=-1e-9)&(e3>=-1e-9))|((e1<=1e-9)&(e2<=1e-9)&(e3<=1e-9)))))
    ys=np.linspace(0.70,0.999,600)
    empty=np.array([not hit(0,y) for y in ys])
    groups=np.split(np.where(empty)[0],np.where(np.diff(np.where(empty)[0])>1)[0]+1)
    holes=[g for g in groups if len(g)>15 and g[0]>0 and g[-1]<len(ys)-1]
    assert holes, 'No clear through-hole at upper center'
    g=max(holes,key=lambda z:len(z))
    y=(ys[g[0]]+ys[g[-1]])/2
    xs=np.linspace(-.15,.15,601); clear=np.array([not hit(x,y) for x in xs]); j=np.argmin(abs(xs))
    assert clear[j]
    l=r=j
    while l>0 and clear[l-1]: l-=1
    while r<len(xs)-1 and clear[r+1]: r+=1
    assert r-l>10 and l>0 and r<len(xs)-1
    x=(xs[l]+xs[r])/2
    # The lip occupies the narrow top section; use its fore/aft midpoint for the actual eye.
    ring=v[v[:,1]>ys[g[0]]]
    z=(ring[:,2].min()+ring[:,2].max())/2
    return np.array([x,y,z]),[float(xs[r]-xs[l]),float(ys[g[-1]]-ys[g[0]])]

def retexture(m,data,res):
    assert len(m['images'])==1
    im=m['images'][0];idx=im['bufferView']; bv=m['bufferViews'][idx]
    off=bv.get('byteOffset',0);img=Image.open(io.BytesIO(data[off:off+bv['byteLength']])).convert('RGB')
    img.thumbnail((res,res),Image.Resampling.LANCZOS)
    stream=io.BytesIO();img.save(stream,'JPEG',quality=89,optimize=True)
    out=bytearray()
    for i,b in enumerate(m['bufferViews']):
        off=b.get('byteOffset',0);raw=stream.getvalue() if i==idx else data[off:off+b['byteLength']]
        out.extend(b'\0'*(-len(out)%4));b['byteOffset']=len(out);b['byteLength']=len(raw);out.extend(raw)
    im['mimeType']='image/jpeg';m['buffers'][0]['byteLength']=len(out)
    return bytes(out)

def main():
    sources,root=map(Path,sys.argv[1:3]); report={}
    for name,fn in MODELS.items():
        source=root/f'art-source/props/{name}/tripo/{name}_tripo.glb'
        raw=str(sources)!='-'
        p=sources/f'SMASH-R-{fn}.glb' if raw else source
        m,data=read_glb(p);v,f=geometry(m,data)
        assert len(m['nodes'])==1 and not m.get('skins') and len(m['materials'])==1
        assert abs(v[:,1].min())<.001
        info={'triangles':len(f),'sha256':hashlib.sha256(p.read_bytes()).hexdigest()}
        if raw:
            data=retexture(m,data,1024);write_glb(source,m,data)
        data=retexture(m,data,512)
        n=m['nodes'][0];n['name']=f'R-{name}'
        if name in ['shuttle','anchor']:
            eye,opening=eye_center(v,f); target=1.96 if name=='shuttle' else 1.54
            scale=np.full(3,target/eye[1]);offset=np.array([-eye[0]*scale[0],0,-eye[2]*scale[2]])
            info.update(eye_raw=eye.tolist(),eye_height=target,opening_m=(np.array(opening)*scale[0]).tolist())
        elif name=='standard':
            scale=np.full(3,3.03/v[:,1].max());offset=np.zeros(3)
        elif name=='stake':
            scale=np.full(3,1.95/v[:,1].max());offset=np.zeros(3)
        else:
            size=np.ptp(v,axis=0);scale=np.array([1.08/max(size[0],size[2]),.90/size[1],1.08/max(size[0],size[2])]);offset=np.array([0,-.45,0])
        n['scale']=scale.tolist();n['translation']=offset.tolist()
        pts=v*scale+offset;info['bounds']=[pts.min(0).tolist(),pts.max(0).tolist()]
        output=root/f'assets/characters/{name}.glb';write_glb(output,m,data)
        report[name]=info
    print(json.dumps(report,indent=2))
if __name__=='__main__':main()
