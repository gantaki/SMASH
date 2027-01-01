"""Legless flying moth rig from unrigged textured Tripo export, plus exact original lantern.

blender -b --factory-startup --python phalena_rig.py -- body.glb lantern.glb rig.glb [landmarks.json]
Coordinates of landmarks are the normalized 0..1 height mesh, with Blender -Y forward, +X anatomical left;
normalization centers X at symmetry axis, Y on the middle of the torso. No retopology/decimation or fake leg chain.
"""
import bpy, bmesh, sys, math, json
import numpy as np
from mathutils import Matrix, Vector
from pathlib import Path
args=sys.argv[sys.argv.index('--')+1:]; src,lamp_file,out=args[:3]; cfg=json.load(open(args[3])) if len(args)>3 else {}
H=cfg.get('height',1.94); LIFT=cfg.get('lift',.32); TEX=1024; PROP_SIZE=256
bpy.ops.wm.read_factory_settings(use_empty=True)
scene=bpy.context.scene

def select(*objs):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:o.select_set(True)
    bpy.context.view_layer.objects.active=objs[0]

def import_mesh(path,name):
    before=set(bpy.data.objects);bpy.ops.import_scene.gltf(filepath=path)
    meshes=[o for o in bpy.data.objects if o not in before and o.type=='MESH' and len(o.data.polygons)>100]
    assert meshes, f'No mesh in {path}'
    for o in meshes:
        mw=o.matrix_world.copy();o.parent=None;o.matrix_world=mw
        o.animation_data_clear()
        for m in list(o.modifiers):o.modifiers.remove(m)
        for g in list(o.vertex_groups):o.vertex_groups.remove(g)
        select(o);bpy.ops.object.transform_apply(location=True,rotation=True,scale=True)
    select(*meshes)
    if len(meshes)>1:bpy.ops.object.join()
    obj=bpy.context.view_layer.objects.active;obj.name=name
    for o in list(bpy.data.objects):
        if o not in before and o!=obj:bpy.data.objects.remove(o,do_unlink=True)
    return obj

body=import_mesh(src,'Phalena')
# Original Tripo Smart mesh is exported facing glTF +Z, or can explicitly rotate via config.
rot=math.radians(cfg.get('rotate_z',0))
if rot:body.data.transform(Matrix.Rotation(rot,4,'Z'))
P=np.array([v.co[:] for v in body.data.vertices]);mn=P.min(0);mx=P.max(0);height=mx[2]-mn[2];assert height>.03
cx=cfg.get('center_x',float((mn[0]+mx[0])/2))
z=(P[:,2]-mn[2])/height
core=P[(np.abs(P[:,0]-cx)<height*.10)&(z>.35)&(z<.65),1]
cy=cfg.get('center_y',float((np.quantile(core,.1)+np.quantile(core,.9))/2) if len(core) else float((mn[1]+mx[1])/2))
print('[phalena] raw bounds',mn,mx,'normalize',cx,cy,float(mn[2]),height)
# Exact UV-weld only, keeps all faces. No reduction, shape entirely original.
bm=bmesh.new();bm.from_mesh(body.data);n0=len(bm.verts);bmesh.ops.remove_doubles(bm,verts=bm.verts,dist=height*1e-6);bm.to_mesh(body.data);bm.free();body.data.update()
print('[phalena] weld',n0,'->',len(body.data.vertices),'vertices,',len(body.data.polygons),'faces')
for v in body.data.vertices:v.co=(v.co-Vector((cx,cy,mn[2])))/height
P=np.array([v.co[:] for v in body.data.vertices]);print('[phalena] normalized bounds',P.min(0),P.max(0))
# Landmark defaults from front+side sheet. The generation's actual morphology can be overridden by measured positions.
D={
 'hips':(0,0,.43),'body':(0,0,.54),'spine':(0,-.025,.65),'neck':(0,-.085,.715),'head':(0,-.10,.765),'head_top':(0,-.075,.83),
 'ab_root':(0,0,.39),'ab_mid':(0,.02,.22),'ab_tip':(0,.03,.015),
 'shoulder':(.17,-.06,.53),'arm':(.21,-.06,.46),'elbow':(.275,-.07,.37),'wrist':(.34,-.074,.28),'finger':(.39,-.074,.20),
 'wing_root':(.16,.07,.61),'wing_hinge':(.16,.07,.75),'wing_tip':(.43,.30,.70),
 'ant_root':(.055,-.065,.81),'ant_mid':(.13,-.015,.92),'ant_tip':(.23,.09,.92),
 'lamp_grip':(.37,-.10,.245),
}
D.update(cfg.get('landmarks',{}))
# s=+1 left, -1 right. The keys can override asymmetry with explicit `landmarks_right`.
DR=cfg.get('landmarks_right',{})
def p(name,s=1):
    x,y,z=D[name]
    if s<0 and name in DR:return Vector(DR[name])
    return Vector((x*s,y,z))
def world(q):return q*H+Vector((0,0,LIFT))
# name -> (head, tail, parent, radius). Hips is the lower-layer animation channel; no humanoid twist chain.
B={
 'Hips':(p('hips'),p('body'),None,.22),'Spine':(p('body'),p('spine'),'Hips',.21),
 'Neck':(p('spine'),p('neck'),'Spine',.15),'Head':(p('neck'),p('head_top'),'Neck',.12),
 'Abdomen':(p('ab_root'),p('ab_mid'),'Hips',.18),'AbdomenTip':(p('ab_mid'),p('ab_tip'),'Abdomen',.12),
}
for side,s in (('Left',1),('Right',-1)):
    B[side+'Shoulder']=(p('shoulder',s),p('arm',s),'Spine',.035)
    B[side+'Arm']=(p('arm',s),p('elbow',s),side+'Shoulder',.035)
    B[side+'ForeArm']=(p('elbow',s),p('wrist',s),side+'Arm',.027)
    B[side+'Hand']=(p('wrist',s),p('finger',s),side+'ForeArm',.025)
    suffix='L' if s==1 else 'R'
    B['Wing'+suffix]=(p('wing_root',s),p('wing_hinge',s),'Spine',0.)
    # tip bone is an optional independent subtle follow-through hinge, not weighted: one whole wing beats around shoulder pivot.
    B['Antenna'+suffix]=(p('ant_root',s),p('ant_mid',s),'Head',.015)
    B['AntennaTip'+suffix]=(p('ant_mid',s),p('ant_tip',s),'Antenna'+suffix,.015)
    if s<0:
        g=p('lamp_grip',s)
        B['LanternPivot']=(g,g+Vector((0,0,.10)),side+'Hand',0.)
# Bone local Y is up for both wing roots and the lamp, so Three's runtime yaw and damped swing use correct vertical plane.
arm=bpy.data.armatures.new('PhalenaFlight');rig=bpy.data.objects.new('Armature',arm);scene.collection.objects.link(rig)
select(rig);bpy.ops.object.mode_set(mode='EDIT')
for name,(h,t,parent,rad) in B.items():
    b=arm.edit_bones.new(name);b.head=world(h);b.tail=world(t)
    b.roll=0
    if name.startswith('Wing') or name=='LanternPivot':
        # Blender bone local +Y points up; roll align local Z to Blender -Y, glTF +Z forward.
        b.align_roll(Vector((0,-1,0)))
for name,(_,_,par,_) in B.items():
    if par:arm.edit_bones[name].parent=arm.edit_bones[par]
bpy.ops.object.mode_set(mode='OBJECT');bpy.context.view_layer.update()

def smooth(a,b,x):
    if a==b:return float(x>=b)
    k=max(0,min(1,(x-a)/(b-a)));return k*k*(3-2*k)
def segdist(q,a,b):
    ab=b-a;v=q-a;t=max(0,min(1,v.dot(ab)/max(1e-9,ab.length_squared)));return (v-ab*t).length

def chainweights(q,names):
    cand=[]
    for n in names:
        a,b,_,r=B[n];cand.append((segdist(q,a,b),n))
    cand.sort();cand=cand[:2]
    # Opposing tent weights saturate to one near either bone, only blend around shared hinge.
    v=[1/max(.012,d)**4 for d,_ in cand];s=sum(v)
    return {n:w/s for (_,n),w in zip(cand,v)},cand[0][0]

def mix(a,b,t):
    if t<.001:return a
    if t>.999:return b
    r={n:v*(1-t) for n,v in a.items()}
    for n,v in b.items():r[n]=r.get(n,0.)+v*t
    return r

# Detect truly separate wing/antenna shells first; the geometry often consists of body plus detached wings.
N=len(P);parent=list(range(N))
def root(i):
    while parent[i]!=i:parent[i]=parent[parent[i]];i=parent[i]
    return i
for e in body.data.edges:
    a,b=e.vertices;parent[root(a)]=root(b)
pieces={}
for i in range(N):pieces.setdefault(root(i),[]).append(i)
wing_island={}; ant_island={}
for ids in sorted(pieces.values(),key=len,reverse=True):
    if len(ids)<40 or len(ids)>.55*N:continue
    q=P[ids];lo=q.min(0);hi=q.max(0);m=q.mean(0);side='L' if m[0]>0 else 'R';xabs=abs(m[0]);
    if xabs>.16 and m[1]>.04 and m[2]>.43 and m[2]<.84 and hi[2]-lo[2]>.19:
        wing_island.update({i:'Wing'+side for i in ids});print('[phalena] wing island',side,len(ids),lo,hi)
    elif m[2]>.83 and lo[2]>.715 and hi[2]>.92 and abs(m[0])>.04:
        ant_island.update({i:side for i in ids});print('[phalena] antenna island',side,len(ids),lo,hi)

# Geometry-aware weights: body along insect abdomen/thorax axis, narrower arm capsule claims, rear wing masks,
# antenna claims above eyes. This avoids nearest-bone pulling broad breast fur onto thin arms/wing pivots.
wing_sides=set(wing_island.values());antenna_sides=set(ant_island.values())
W=[];arm_inner=cfg.get('arm_inner',.040);arm_outer=cfg.get('arm_outer',.077)
wing_x0,wing_x1=cfg.get('wing_x',[.135,.23]);wing_y0,wing_y1=cfg.get('wing_y',[.015,.125]);wing_z0,wing_z1=cfg.get('wing_z',[.34,.48]);ant_lo,ant_hi=cfg.get('antenna_z',[.79,.86]);
for i,row in enumerate(P):
    x,y,z=row; q=Vector(row);s=1 if x>=0 else -1;side='Left' if s==1 else 'Right';suffix='L' if s==1 else 'R'
    # Smooth axial blend, with torso/face taking full ownership in their clear zones.
    if z<.39:
        t=smooth(.13,.27,z);weights=mix({'AbdomenTip':1.},{'Abdomen':1.},t);weights=mix(weights,{'Hips':1.},smooth(.29,.44,z))
    else:
        weights=mix({'Hips':1.},{'Spine':1.},smooth(.42,.57,z));weights=mix(weights,{'Neck':1.},smooth(.65,.72,z)*(1-smooth(.73,.79,z)));weights=mix(weights,{'Head':1.},smooth(.695,.755,z))
    # Body's own feathers fade at arm root, not at the shoulder shell. Wrist/claw wholly ride their arm.
    armnames=[side+'Shoulder',side+'Arm',side+'ForeArm',side+'Hand'];aw,d=chainweights(q,armnames)
    ac=(1-smooth(arm_inner,arm_outer,d))*smooth(abs(p('arm',s).x)-.055,abs(p('arm',s).x)+.035,abs(x))
    # At the upper wing/arm interface the points behind the body belong to the wing, not the arms.
    ac*=1-smooth(.03,.13,y)*smooth(.38,.5,z)
    if abs(x)>.235 and y<.02 and z<.375:
        ac=max(ac,smooth(.225,.265,abs(x))*(1-smooth(.345,.395,z))*(1-smooth(-.005,.035,y)))
    weights=mix(weights,aw,ac)
    wc=smooth(wing_x0,wing_x1,abs(x))*smooth(wing_y0,wing_y1,y)*smooth(wing_z0,wing_z1,z)*(1-smooth(.895,.935,z))
    if 'wing_plane' in cfg:
        slope,bias,inner,outer=cfg['wing_plane'];wc*=1-smooth(inner,outer,abs(y-(slope*abs(x)+bias)))
    # outer blades all belong to wing, unless an arm in front of torso
    if abs(x)>.29 and y>.13 and .29<z<.90:wc=max(wc,smooth(.29,.36,abs(x))*smooth(.10,.18,y))
    if i in wing_island:wc=1.;wing=wing_island[i]
    else:
        wing='Wing'+suffix
        # Complete detached wing shell has a real hinge. Never tug adjacent ruff at all.
        if wing in wing_sides:wc=0.
    weights=mix(weights,{wing:1.},wc)
    aname=ant_island.get(i,suffix);an=[f'Antenna{aname}',f'AntennaTip{aname}'];antw,ad=chainweights(q,an)
    at=smooth(ant_lo,ant_hi,z)*(1-smooth(.045,.095,ad))
    if z>.865 and .025<abs(x)<.31 and y<.19:at=1.
    at*=1-smooth(.17,.26,y)
    at*=1-smooth(.28,.34,abs(x))
    at*=1-wc
    if i in ant_island:at=1.
    elif suffix in antenna_sides:at=0.
    if i in wing_island:at=0.
    weights=mix(weights,antw,at)
    ws=sorted(((v,n) for n,v in weights.items() if v>.003),reverse=True)[:4];total=sum(v for v,n in ws);assert total
    W.append({n:v/total for v,n in ws})
# Soften assignment on rig's actual welded neighbors only near transitions, to prevent abrupt stretched edges.
# Strong part claims (>97%) remain untouched; this does not blur complete wing, face or lantern islands.
neighbors=[[] for i in range(N)]
for e in body.data.edges:
    a,b=e.vertices;neighbors[a].append(b);neighbors[b].append(a)
for _ in range(2):
    nxt=[]
    for i,w in enumerate(W):
        if max(w.values())>.97 or not neighbors[i]:nxt.append(w);continue
        avg={}
        for j in neighbors[i]:
            for name,value in W[j].items():avg[name]=avg.get(name,0)+value/len(neighbors[i])
        w=mix(w,avg,.22);top=sorted(((v,n) for n,v in w.items() if v>.003),reverse=True)[:4];total=sum(v for v,n in top);nxt.append({n:v/total for v,n in top})
    W=nxt
for name in B:body.vertex_groups.new(name=name)
for i,w in enumerate(W):
    for name,value in w.items():body.vertex_groups[name].add([i],value,'REPLACE')
for v in body.data.vertices:v.co=world(v.co)
body.data.update();print('[phalena] dominant body weights', {n:sum(max(w,key=w.get)==n for w in W) for n in B})

# Separate original carried lantern, ring centered on custom grip joint. It is not R's flying companion.
prop=import_mesh(lamp_file,'CarriedLantern');scale=cfg.get('lantern_scale',1.15);g=world(p('lamp_grip',-1))
for v in prop.data.vertices:v.co=v.co*scale+g
prop.vertex_groups.new(name='LanternPivot').add(range(len(prop.data.vertices)),1.,'REPLACE')

# Keep runtime one base-colour atlas. Preserve high resolution PBR in separate source export rather than toon mesh.
def tex_image(obj):
    for mat in obj.data.materials:
        if not mat or not mat.use_nodes:continue
        nt=mat.node_tree;bsdf=next((n for n in nt.nodes if n.type=='BSDF_PRINCIPLED'),None)
        if not bsdf:continue
        def search(sock,seen):
            for link in sock.links:
                n=link.from_node
                if n in seen:continue
                if n.type=='TEX_IMAGE' and n.image:return n.image
                seen.add(n)
                for inp in n.inputs:
                    img=search(inp,seen)
                    if img:return img
        img=search(bsdf.inputs['Base Color'],set())
        if img:return img
    raise ValueError('No base colour image in '+obj.name)
body_img=tex_image(body);prop_img=tex_image(prop)
body_img.scale(TEX,TEX);prop_img.scale(PROP_SIZE,PROP_SIZE)
A=np.empty((TEX,TEX,4),dtype=np.float32);body_img.pixels.foreach_get(A.ravel());b=np.empty((PROP_SIZE,PROP_SIZE,4),dtype=np.float32);prop_img.pixels.foreach_get(b.ravel());atlas=np.ones((TEX+PROP_SIZE,TEX,4),dtype=np.float32);atlas[:PROP_SIZE,:,:3]=.2;atlas[:PROP_SIZE,:PROP_SIZE]=b;atlas[PROP_SIZE:]=A
image=bpy.data.images.new('Phalena_BaseColor',TEX,TEX+PROP_SIZE,alpha=False);image.pixels.foreach_set(atlas.ravel());image.pack();mat=bpy.data.materials.new('Phalena_Atlas');mat.use_nodes=True;bsdf=next(n for n in mat.node_tree.nodes if n.type=='BSDF_PRINCIPLED');tex=mat.node_tree.nodes.new('ShaderNodeTexImage');tex.image=image;mat.node_tree.links.new(tex.outputs['Color'],bsdf.inputs['Base Color']);bsdf.inputs['Metallic'].default_value=0;bsdf.inputs['Roughness'].default_value=.85
for obj,isprop in ((body,False),(prop,True)):
    me=obj.data;assert me.uv_layers.active is not None
    for uv in me.uv_layers.active.data:
        u,v=uv.uv
        if isprop:uv.uv=(u*PROP_SIZE/TEX,v*PROP_SIZE/(TEX+PROP_SIZE))
        else:uv.uv=(u,(PROP_SIZE+v*TEX)/(TEX+PROP_SIZE))
    me.materials.clear();me.materials.append(mat)
    for poly in me.polygons:poly.material_index=0;poly.use_smooth=True
select(body,prop);bpy.ops.object.join()
body=bpy.context.view_layer.objects.active
assert body.name=='Phalena'
mod=body.modifiers.new('Flight skeleton','ARMATURE');mod.object=rig;body.parent=rig;body.matrix_parent_inverse=Matrix()
# Game's model contract uses centimeter rig under .01 armature scale (e.g. cast focus attaches to weapon bone).
UNIT=.01;body.parent=None
for obj in (rig,body):
    obj.matrix_world=Matrix.Scale(1/UNIT,4)@obj.matrix_world;select(obj);bpy.ops.object.transform_apply(location=True,rotation=True,scale=True)
rig.scale=(UNIT,)*3;body.parent=rig;body.matrix_parent_inverse=Matrix();bpy.context.view_layer.update();select(rig,body)
bpy.ops.export_scene.gltf(filepath=out,export_format='GLB',use_selection=True,export_yup=True,export_skins=True,export_animations=False,export_image_format='JPEG')
print('[phalena] rigged',len(body.data.polygons),'faces and',len(arm.bones),'bones; wrote',out)
