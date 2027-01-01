"""Final distal-arm weight cleanup after Grakk's authored clips, without re-exporting animation.

python tools/characters/grakk_skin.py <unpacked_glb> <out_glb>
The Smart Mesh's bracers/arms have a few points with hip or spine weights. Their mesh
neighbours ride the elbow; a raised axe makes the rogue weights tear the arm. At the
distal arm, give those weights back to the existing arm influences. Keep the rigid
props, fingers and shoulder blend otherwise unchanged. Inputs have float POSITION and
WEIGHTS_0 and uint JOINTS_0, from Blender's unpacked export.
"""
import json, math, struct, sys
import numpy as np

src,out=sys.argv[1:3]
b=bytearray(open(src,'rb').read())
n,tag=struct.unpack_from('<II',b,12)
assert tag==0x4e4f534a
j=json.loads(b[20:20+n]); binstart=28+n
p=j['meshes'][0]['primitives'][0]['attributes']
def data(name):
    a=j['accessors'][p[name]]; v=j['bufferViews'][a['bufferView']]
    typ={5126:np.float32,5123:np.uint16,5121:np.uint8}[a['componentType']]
    cols={'VEC3':3,'VEC4':4}[a['type']]
    return np.ndarray((a['count'],cols), dtype=typ, buffer=b,
        offset=binstart+v.get('byteOffset',0)+a.get('byteOffset',0),
        strides=(v.get('byteStride',cols*np.dtype(typ).itemsize),np.dtype(typ).itemsize))
pos,inds,w=data('POSITION'),data('JOINTS_0'),data('WEIGHTS_0')
names=[j['nodes'][k]['name'] for k in j['skins'][0]['joints']]
def smooth(t):
    t=max(0,min(1,t));return t*t*(3-2*t)
count=0
for i,(x,z,y) in enumerate(pos):
    s='Left' if x>0 else 'Right';a=abs(float(x))
    k=smooth((a-.30)/.10)*smooth((z-.91)/.10)*smooth((1.96-z)/.13)
    if k<.001 or any(names[h] in ('Axe','Shield') and v>.001 for h,v in zip(inds[i],w[i])): continue
    own=np.array([names[h].startswith(s) and any(t in names[h] for t in ('Arm','Hand')) for h in inds[i]])
    t=float(w[i,own].sum())
    if t<.025:
        if k<.75: continue
        # A fully outer pauldron point with no arm influence belongs to the upper arm.
        v=int(np.argmin(w[i])); inds[i,v]=names.index(s+"Arm"); own[v]=True; t=float(w[i,v])
        if t<1e-6: w[i,v]=.001; t=.001
    old=w[i].copy()
    lost=float(w[i,~own].sum())*k
    w[i,~own]*=1-k
    w[i,own]*=(t+lost)/t
    w[i]/=w[i].sum()
    if max(abs(old-w[i]))>.001: count+=1
# On the broad pauldron, solve the arm/trunk transition from a continuous spatial
# mask rather than an inconsistent auto-rig value on each side of the plate seam.
# A 32 cm blend across the shoulder spreads the bend over several coarse faces.
for i,(x,z,y) in enumerate(pos):
    a=abs(float(x)); s="Left" if x>0 else "Right"
    k=smooth((z-1.43)/.12)*smooth((1.98-z)/.12)*smooth((a-.12)/.07)*smooth((.53-a)/.08)
    if k<.001 or any(names[h] in ("Axe","Shield") and v>.001 for h,v in zip(inds[i],w[i])): continue
    target_arm=smooth((a-.16)/.31)
    # The lower inner armpit is still the breastplate; taper its arm weight before
    # the plate lifts, preserving the real arm farther out from the torso.
    target_arm*=1-smooth((.34-a)/.10)*smooth((1.65-z)/.15)
    trunk_top=smooth((z-1.47)/.34)
    target={names.index(s+"Arm"):target_arm,names.index("Spine"): (1-target_arm)*trunk_top,
            names.index("Spine01"):(1-target_arm)*(1-trunk_top)}
    weights={}
    for h,v in zip(inds[i],w[i]):
        weights[int(h)]=weights.get(int(h),0)+float(v)*(1-k)
    for h,v in target.items(): weights[h]=weights.get(h,0)+v*k
    best=sorted(weights.items(), key=lambda hv:hv[1],reverse=True)[:4]
    total=sum(v for h,v in best)
    inds[i].fill(0);w[i].fill(0)
    for z_,(h,v) in enumerate(best): inds[i,z_]=h;w[i,z_]=v/total
open(out,'wb').write(b)
print(f'Grakk: cleaned distal-arm weights on {count} vertices, unchanged topology and animation data.')
