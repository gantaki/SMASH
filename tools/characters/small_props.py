"""Fit six private Tripo game props to the existing view-space contracts.
Usage: python tools/characters/small_props.py <raw export dir or -> <repo root>
Retain 1024px raw geometry/texture, write 256px projectile/512px companion game GLB.
"""
import io, json, sys, hashlib
from pathlib import Path
import numpy as np
from PIL import Image,ImageDraw
from scipy.ndimage import label, binary_fill_holes, distance_transform_edt
from r_props import read_glb, write_glb, geometry, accessor, retexture

MODELS={'hystrixQuill':'quill','zariNeedle':'needle','borzaTrap':'trap','effigy':'effigy','votive':'votive','boulder':'boulder'}

def axis_frame(v,negate):
    _,E=np.linalg.eigh(np.cov(v.T))
    z=E[:,-1]
    if (z[0]>0) != negate: z=-z
    y=E[:,0]
    return np.stack([np.cross(y,z),y,z],axis=1)

def eye(v,f):
    # Find the enclosed opening in the XZ projection, independent of UV seams.
    p=v[:,[0,2]]; low=p.min(0)-.01; high=p.max(0)+.01
    k=1100/np.ptp(p[:,1]); xy=(p-low)*k
    im=Image.new('1',tuple(np.ceil((high-low)*k).astype(int)+1));draw=ImageDraw.Draw(im)
    for face in f: draw.polygon([tuple(q) for q in xy[face]],fill=1)
    arr=np.array(im); holes=binary_fill_holes(arr)&~arr
    labs,n=label(holes)
    assert n,'Needle has no through-hole'
    counts=np.bincount(labs.ravel());counts[0]=0; hole=labs==counts.argmax()
    pos=np.array(np.unravel_index(np.argmax(distance_transform_edt(hole)),hole.shape))[::-1]/k+low
    ring=v[v[:,2]<pos[1]+.10]
    y=(ring[:,1].min()+ring[:,1].max())/2
    return np.array([pos[0],y,pos[1]]),np.ptp(np.argwhere(hole),axis=0)[::-1]/k

def append(doc,data,a,values):
    vals=np.asarray(values,dtype='<f4')
    data.extend(b'\0'*(-len(data)%4)); off=len(data);data.extend(vals.tobytes())
    doc['bufferViews'].append({'buffer':0,'byteOffset':off,'byteLength':vals.nbytes,'target':34962})
    ac=doc['accessors'][a]
    ac.update(bufferView=len(doc['bufferViews'])-1,byteOffset=0,componentType=5126,min=vals.min(0).tolist(),max=vals.max(0).tolist())
    ac.pop('normalized',None)

def quill_texture(m,data,v,f):
    # The generator painted the blunt root magenta. Repaint its UV islands along the
    # actual fitted Z coordinate: ivory shaft, umber band, magenta pointed end.
    # Keep the original texture's painted value variation.
    attr=m['meshes'][0]['primitives'][0]['attributes']
    uv=accessor(m,data,attr['TEXCOORD_0'])
    bv=m['bufferViews'][m['images'][0]['bufferView']]
    off=bv.get('byteOffset',0)
    img=Image.open(io.BytesIO(data[off:off+bv['byteLength']])).convert('RGB')
    W,H=img.size
    # glTF UV v=0 corresponds to top of image.
    coords=uv*np.array([W-1,H-1]); z=v[:,2]+.5
    t=np.full((H,W),np.nan,np.float32)
    for face in f:
        q=coords[face]; lo=np.maximum(0,np.floor(q.min(0)).astype(int)); hi=np.minimum([W-1,H-1],np.ceil(q.max(0)).astype(int))
        xx,yy=np.meshgrid(np.arange(lo[0],hi[0]+1),np.arange(lo[1],hi[1]+1))
        a,b,c=q; den=(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0])
        if abs(den)<1e-6:continue
        w1=((xx-a[0])*(c[1]-a[1])-(yy-a[1])*(c[0]-a[0]))/den
        w2=((b[0]-a[0])*(yy-a[1])-(b[1]-a[1])*(xx-a[0]))/den
        inside=(w1>=-.001)&(w2>=-.001)&(w1+w2<=1.001)
        t[yy[inside],xx[inside]]=(z[face[0]]*(1-w1-w2)+z[face[1]]*w1+z[face[2]]*w2)[inside]
    missing=np.isnan(t); assert not missing.all()
    _,indices=distance_transform_edt(missing,return_indices=True)
    t=t[tuple(indices)]
    value=np.asarray(img).astype(float).mean(2)/255
    rgb=np.stack([np.interp(t,[0,.22,.29,.34,.72,1],p) for p in zip([246,225,183],[221,192,150],[91,53,48],[181,48,138],[236,88,208],[255,182,245])],axis=2)
    rgb*=np.clip(.82+(value-.45)*.3,.70,1.07)[:,:,None]
    out=io.BytesIO();Image.fromarray(np.uint8(np.clip(rgb,0,255))).save(out,'JPEG',quality=89,optimize=True)
    return replace_image(m,data,out.getvalue())

def jade_texture(m,data):
    # The raw crystal was blue-green; preserve its painted tonal variation but
    # recover Krom's emerald jade palette from the existing rendered R.
    bv=m['bufferViews'][m['images'][0]['bufferView']];off=bv.get('byteOffset',0)
    img=Image.open(io.BytesIO(data[off:off+bv['byteLength']])).convert('RGB')
    a=np.asarray(img).astype(float);r,g,b=a.transpose(2,0,1)
    k=np.clip((np.minimum(g,b)-r-6)/30,0,1)
    new=np.stack([r*.85+g*.12,g*1.30+24,b*.65+g*.12],axis=-1)
    a=a*(1-k[:,:,None])+new*k[:,:,None]
    out=io.BytesIO();Image.fromarray(np.uint8(np.clip(a,0,255))).save(out,'JPEG',quality=89,optimize=True)
    return replace_image(m,data,out.getvalue())

def replace_image(m,data,raw):
    idx=m['images'][0]['bufferView'];out=bytearray()
    for i,b in enumerate(m['bufferViews']):
        off=b.get('byteOffset',0);x=raw if i==idx else data[off:off+b['byteLength']]
        out.extend(b'\0'*(-len(out)%4));b.update(byteOffset=len(out),byteLength=len(x));out.extend(x)
    m['images'][0]['mimeType']='image/jpeg';m['buffers'][0]['byteLength']=len(out)
    return bytes(out)

def main():
    sources,root=map(Path,sys.argv[1:3]);report={}
    for name,fn in MODELS.items():
        src=root/f'art-source/props/{name}/tripo/{name}_tripo.glb'
        raw=str(sources)!='-';p=sources/f'SMASH-small-{fn}.glb' if raw else src
        m,data=read_glb(p);v,f=geometry(m,data)
        assert len(m['nodes'])==1 and not m.get('skins') and len(m['materials'])==1
        info={'triangles':len(f),'sha256':hashlib.sha256(p.read_bytes()).hexdigest()}
        if raw:
            data=retexture(m,data,1024);write_glb(src,m,data)
        data=retexture(m,data,256 if name in ('hystrixQuill','zariNeedle') else 512)
        R=np.eye(3);size=np.ptp(v,axis=0);mid=(v.max(0)+v.min(0))/2
        if name=='hystrixQuill':
            R=axis_frame(v,True);v=v@R;mid=(v.max(0)+v.min(0))/2
            radius=np.linalg.norm(v[:,:2]-mid[:2],axis=1).max()
            s=np.array([1/radius,1/radius,1/np.ptp(v[:,2])]);off=-mid*s
        elif name=='zariNeedle':
            R=axis_frame(v,False);v=v@R;center,opening=eye(v,f)
            s=np.array([.268/np.ptp(v[:,0]),.09/np.ptp(v[:,1]),1.127/(v[:,2].max()-center[2])])
            off=np.array([0,0,-.477])-center*s
            info.update(eye=center.tolist(),opening=(opening*s[[0,2]]).tolist())
        elif name=='borzaTrap':
            R=np.array([[1,0,0],[0,0,-1],[0,1,0]])
            v=v@R;mid=(v.max(0)+v.min(0))/2
            s=np.array([1.92/max(np.ptp(v[:,0]),np.ptp(v[:,2])),.40/np.ptp(v[:,1]),1.92/max(np.ptp(v[:,0]),np.ptp(v[:,2]))])
            off=-np.array([mid[0],v[:,1].min(),mid[2]])*s
        elif name=='effigy':
            s=np.array([1.12/max(size[0],size[2]),1.48/size[1],1.12/max(size[0],size[2])]);off=-np.array([mid[0],v[:,1].min(),mid[2]])*s
        elif name=='votive':
            s=np.array([.54/max(size[0],size[2]),.50/size[1],.54/max(size[0],size[2])]);off=-np.array([mid[0],v[:,1].min(),mid[2]])*s
        else:
            s=np.full(3,1.4/max(size));off=-mid*s
        pts=v*s+off
        if name=='hystrixQuill':data=quill_texture(m,data,pts,f)
        if name=='boulder':data=jade_texture(m,data)
        a=m['meshes'][0]['primitives'][0]['attributes'];norm=accessor(m,data,a['NORMAL'])@R/s;norm/=np.linalg.norm(norm,axis=1)[:,None]
        data=bytearray(data);append(m,data,a['POSITION'],pts);append(m,data,a['NORMAL'],norm)
        m['nodes'][0]['name']=f'Small-{name}';m['buffers'][0]['byteLength']=len(data)
        out=root/f'assets/characters/{name}.glb';write_glb(out,m,bytes(data))
        info['bounds']=[pts.min(0).tolist(),pts.max(0).tolist()];report[name]=info
    print(json.dumps(report,indent=2))
if __name__=='__main__':main()
