"""Gochu's six-limbed, articulated custom crab rig.

blender -b --factory-startup --python tools/blender/gochu_rig.py -- raw.glb rig.glb [--joints joints.json] [--mirror]
On Tripo's non-humanoid export, discard any auto-rig. Keep the original topology (only weld split UV vertices).
The main skeleton names match the 24-bone Meshy convention; the second pair of arms and two jaws have their own
deform bones. Coordinates in joints.json are normalized height=1, feet midpoint=(0,0,0), Blender axes
x his left, y backwards, z up (game +Z forward). The original Gochu asset was mirrored before importing the clips,
so --mirror swaps the front-view big claw to the game's RightHand. Corresponding face winding is reversed.
"""
import math, sys, pathlib, json
import bpy, bmesh
from mathutils import Matrix, Vector
from mathutils.geometry import intersect_point_line

HEIGHT=2.24
TEXTURE=1024
UNIT=.01
# These defaults follow the four-view design; joints.json carries measured adjustments for the selected mesh.
# Each entry is normalized in the dimensions described above. Big claw on his right after mirroring.
DEFAULT={
    "spine":[(0,0,.54),(0,0,.59),(0,0,.67),(0,.005,.76),(0,.005,.81),(0,-.018,.86),(0,-.03,1.0)],
    "upper_L":[(.06,.0,.77),(.13,0,.78),(.29,-.008,.68),(.36,-.015,.76),(.39,-.02,.86)],
    "upper_R":[(-.06,.0,.77),(-.13,0,.78),(-.31,-.015,.68),(-.40,-.02,.78),(-.48,-.02,.96)],
    "lower_L":[(.105,.0,.725),(.22,.0,.61),(.32,-.004,.51),(.35,-.005,.45)],
    "lower_R":[(-.105,.0,.725),(-.22,.0,.61),(-.32,-.004,.51),(-.35,-.005,.45)],
    "leg_L":[(.055,.0,.54),(.085,-.025,.36),(.085,.01,.18),(.09,.005,.05),(.09,-.09,.012)],
    "leg_R":[(-.055,.0,.54),(-.085,-.025,.36),(-.085,.01,.18),(-.09,.005,.05),(-.09,-.09,.012)],
    "jaw_L":[(.355,-.015,.77),(.33,-.05,.855)],
    "jaw_R":[(-.385,-.02,.81),(-.32,-.055,.92)]
}
args=sys.argv[sys.argv.index('--')+1:]
src,out=args[:2]
data=json.loads(pathlib.Path(args[args.index('--joints')+1]).read_text()) if '--joints' in args else {}
pts={**DEFAULT,**{k:v for k,v in data.items() if k in DEFAULT}}
mirror='--mirror' in args
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
for ob in bpy.context.scene.objects:
    if ob.type=='ARMATURE':ob.animation_data_clear()
bpy.context.view_layer.update()
meshes=[o for o in bpy.context.scene.objects if o.type=='MESH']
def select_only(*objs):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:o.select_set(True)
    bpy.context.view_layer.objects.active=objs[0]
for ob in meshes:
    mw=ob.matrix_world.copy();ob.parent=None;ob.matrix_world=mw
    for mod in list(ob.modifiers):ob.modifiers.remove(mod)
    select_only(ob);bpy.ops.object.transform_apply(location=True,rotation=True,scale=True)
select_only(*meshes)
if len(meshes)>1:bpy.ops.object.join()
body=bpy.context.object;body.name='Gochu'
for o in list(bpy.data.objects):
    if o!=body:bpy.data.objects.remove(o)
body.vertex_groups.clear()
me=body.data
vs=[v.co.copy() for v in me.vertices];lo,hi=min(v.z for v in vs),max(v.z for v in vs);h=hi-lo
feet=[v for v in vs if v.z<lo+h*.10]
cx=(min(v.x for v in feet)+max(v.x for v in feet))*.5
cy=(min(v.y for v in feet)+max(v.y for v in feet))*.5
for v in me.vertices:
    v.co.x=(v.co.x-cx)/h*(-1 if mirror else 1);v.co.y=(v.co.y-cy)/h;v.co.z=(v.co.z-lo)/h
bm=bmesh.new();bm.from_mesh(me);before=len(bm.verts)
if mirror:bmesh.ops.reverse_faces(bm,faces=list(bm.faces))
bmesh.ops.remove_doubles(bm,verts=bm.verts,dist=1e-5)
bm.normal_update();bm.to_mesh(me);bm.free();me.update()
print(f'[gochu] welded {before} -> {len(me.vertices)}, triangles={sum(len(p.vertices)-2 for p in me.polygons)}, mirror={mirror}')
J={}; ruler={}
def add_bone(name,head,tail,parent=None,deform=True):
    head,tail=Vector(head),Vector(tail)
    assert (tail-head).length>.001,(name,head,tail)
    J[name]=(head,tail,parent,deform)
def chain(names, points, parent=None):
    for i,n in enumerate(names):
        add_bone(n,points[i],points[i+1],parent)
        parent=n
# Meshy's naming is from the hips up: Spine02->Spine01->Spine.
spn=['Hips','Spine02','Spine01','Spine','neck','Head']
chain(spn,pts['spine'])
head=Vector(pts["spine"][-2]);top=Vector(pts["spine"][-1])
add_bone('head_end',top,top+Vector((0,0,.015)),'Head',False)
add_bone('headfront',head+Vector((0,-.10,.03)),head+Vector((0,-.125,.03)),'Head',False)
for side,ab in [('Left','L'),('Right','R')]:
    upper=[side+x for x in ('Shoulder','Arm','ForeArm','Hand')]
    chain(upper,pts['upper_'+ab],'Spine')
    lower=['Lower'+side+x for x in ('Arm','ForeArm','Hand')]
    chain(lower,pts['lower_'+ab],'Spine01')
    leg=[side+x for x in ('UpLeg','Leg','Foot','ToeBase')]
    chain(leg,pts['leg_'+ab],'Hips')
    add_bone('ClawJaw'+ab,*pts['jaw_'+ab],side+'Hand')
    ruler[('upper',ab)]=upper[1:]
    ruler[('lower',ab)]=lower
    ruler[('leg',ab)]=leg

arm_data=bpy.data.armatures.new('GochuRig')
rig=bpy.data.objects.new('Armature',arm_data);bpy.context.collection.objects.link(rig)
select_only(rig);bpy.ops.object.mode_set(mode='EDIT')
for name,(a,b,parent,deform) in J.items():
    eb=arm_data.edit_bones.new(name);eb.head=a;eb.tail=b;eb.use_deform=deform
    if parent:eb.parent=arm_data.edit_bones[parent]
    # Keep useful rotation axes: align local Z as close as possible to front unless degenerate. This stabilizes
    # claw jaw pivots and allows pose-space corrections between distinct topological forms.
    z=Vector((0,-1,0))
    if abs((b-a).normalized().dot(z))>.96:z=Vector((0,0,1))
    eb.align_roll(z)
bpy.ops.object.mode_set(mode='OBJECT')

def smooth(t):
    t=max(0.,min(1.,t));return t*t*(3.-2.*t)
def mix_dist(p,a,b):
    v=b-a;t=(p-a).dot(v)/v.length_squared;t0=max(0.,min(1.,t))
    return (p-a-v*t0).length,t,v.length
def dist(p,n):
    a,b=J[n][:2];return mix_dist(p,a,b)
def nearest(p,names):
    return min((dist(p,n)[0], n, dist(p,n)[1]) for n in names)
def joint_weights(p,names):
    # Along a shell, one bone; just at a hinge, two neighbors. Never mix two separate arms solely
    # because their tips pass near one another.
    d,n,t=nearest(p,names);i=names.index(n);weights={n:1.}
    L=(J[n][1]-J[n][0]).length
    near=min(.30,.022/max(.02,L))
    if i>0 and t<near:
        u=.5*(1-smooth(t/max(.001,near)));weights[n]=1-u;weights[names[i-1]]=u
    elif i+1<len(names) and t>1-near:
        q=.5*smooth((t-(1-near))/max(.001,near));weights[n]=1-q;weights[names[i+1]]=q
    return weights

# Group disconnected chitin islands by geometric region. This lets whole hard claws and armor move as pieces
# even where their broad silhouette is far from a bone's centerline.
adj=[[] for _ in me.vertices]
for e in me.edges:
    a,b=e.vertices;adj[a].append(b);adj[b].append(a)
islands=[];seen=set()
for i in range(len(adj)):
    if i in seen:continue
    todo=[i];seen.add(i);island=[]
    while todo:
        v=todo.pop();island.append(v)
        for w in adj[v]:
            if w not in seen:seen.add(w);todo.append(w)
    islands.append(island)
print('[gochu] islands:',sorted((len(v) for v in islands),reverse=True)[:25])
radii={
    'upper':{'Arm':.065,'ForeArm':.060,'Hand':.1},'lower':{'Arm':.055,'ForeArm':.04,'Hand':.04},
    'leg':{'UpLeg':.068,'Leg':.045,'Foot':.057,'ToeBase':.075}}
def chain_score(p,key):
    kind,ab=key;names=ruler[key]
    best=(1e8,None)
    for n in names:
        d,t,L=dist(p,n)
        suffix=n.split('Left')[-1].split('Right')[-1]
        r=radii[kind].get(suffix,.045)
        if kind=='upper' and n.endswith('Hand') and ab=='R':r*=1.35
        # Radius-normalized distance, but not wide enough for a claw to steal the face.
        sc=d/r
        if sc<best[0]:best=sc,n
    if (ab=='L' and p.x<0) or (ab=='R' and p.x>0):best=(best[0]+4,best[1])
    if kind in ('upper','lower') and abs(p.x)<.084:best=(best[0]+2,best[1])
    if kind=='leg' and p.z>.58:best=(best[0]+3,best[1])
    return best
def classify(p):
    # Head, facial mandibles, bandana and eyestalks ride the Head; at large lateral distance the pincer wins.
    if p.z>.83 and (abs(p.x)<.115 or (0<p.x<.205 and p.y>.043)):return ('center','Head')
    # Waist pouch, belt, hooks and apron: do not drag with the thigh or a crossing thin arm.
    if (.39<p.z<.575 and abs(p.x)<.046) or (.555<p.z<.631 and abs(p.x)<.115) or (.495<p.z<.625 and -.14<p.x<-.061 and p.y<.035) or (.510<p.z<.61 and .055<p.x<.115 and p.y<.035):return ('center','Hips')
    # For the center, evaluate a trunk capsule much wider than limb capsules.
    d,n,t=nearest(p,spn)
    center=d/(.075 if p.z>.55 else .067)
    if p.z<.34:center+=2.3
    if p.z>.84:center*=.75
    score,key=min((chain_score(p,k)[0],k) for k in ruler)
    # Use a body/limb smooth transition exactly at their root, not across two limbs.
    return ('center',n) if center<score else key
vertex_key=[classify(v.co) for v in me.vertices]
# A truly separate solid claw jaw piece must not transfer its broad side to the forearm. For sufficiently small
# islands centered outside the torso, use their region vote consistently, then feather at the segment joints.
for island in islands:
    if len(island)<12 or len(island)>.16*len(me.vertices):continue
    center=sum((me.vertices[i].co for i in island),Vector())/len(island)
    key=classify(center)
    if key[0]=='center' or abs(center.x)<.13:continue
    votes=sum(vertex_key[i]==key for i in island)
    if votes/len(island)>.54:
        for i in island:
            if vertex_key[i][0]=='center' and vertex_key[i][1] in ('Head','Hips'):continue
            vertex_key[i]=key
def add(weights,n,q):
    if q>1e-5:weights[n]=weights.get(n,0)+q

jaw_debug={}
weights_out=[]
for v,key in zip(me.vertices,vertex_key):
    p=v.co
    if key[0]=='center':
        n=key[1]
        weights=joint_weights(p,spn)
        if n=='Head' or p.z>=.83:weights={'Head':1.}
        elif n=='Hips' or p.z<.55:weights={'Hips':1.}
    else:
        kind,ab=key;names=ruler[key];weights=joint_weights(p,names)
        # Body side of the root fades into the trunk. The limb remains fully segmented beyond its shell shoulder.
        root=J[names[0]][0]
        side=1 if ab=='L' else -1
        if kind in ['upper','lower']:
            w=smooth((side*(p.x-root.x)+.018)/.045)
            if w<.999:
                weights={n:x*w for n,x in weights.items()}
                add(weights,'Spine' if kind=='upper' else 'Spine01',1-w)
        elif kind=='leg' and p.z>root.z-.035:
            w=1-smooth((p.z-(root.z-.035))/.05)
            weights={n:x*w for n,x in weights.items()}
            add(weights,'Hips',1-w)
        # The movable pincer finger. Compare its centerline to the fixed finger line represented by the Hand;
        # require being well beyond the hinge, away from the other finger, with the hinge collar feathered.
        if kind=='upper':
            hand=names[-1];jaw='ClawJaw'+ab
            jd,jt,jl=dist(p,jaw);hd,ht,hl=dist(p,hand)
            ja,jb=J[jaw][:2];direction=(jb-ja).normalized();forward=(p-ja).dot(direction)
            # Radius is mapped per side in measured config. A jaw on the inner side of the claw can only
            # take geometry on its side of the hinge plane.
            radial=data.get('jaw_radius',{}).get(ab,.04 if ab=='L' else .06)
            inner=side*(p.x-ja.x) < .008
            q=smooth((forward-.008)/.035)*smooth((radial-jd)/max(.008,radial*.45))
            q*=smooth((hd-jd+.008)/.028)
            if not inner and ab=='R':q*=.35
            if q>0.001:
                q=min(1,q*1.15)
                weights={n:w*(1-q) for n,w in weights.items()}
                add(weights,jaw,q)
                jaw_debug[ab]=jaw_debug.get(ab,0)+int(q>.5)
    weights={n:w for n,w in sorted(weights.items(),key=lambda kv:kv[1],reverse=True)[:4] if w>1e-4}
    total=sum(weights.values())
    assert total>0,(v.index,key,p)
    weights_out.append({n:w/total for n,w in weights.items()})
# Region boundaries are not mesh edges. Smooth only across actual surface neighbors so a fused joint
# deforms over a band of chitin instead of stretching a single triangle. Disconnected geometry cannot
# bleed between the four arms. Keep the entire head/bandana and central panel rigid except near its
# attaching contours; smoothing at those borders makes no holes.
locked={}
for v,k in zip(me.vertices,vertex_key):
    p=v.co
    if k==('center','Head') and p.z>.86 and (abs(p.x)<.1 or p.y>.07):
        locked[v.index]={'Head':1.}
    if k==('center','Hips') and ((abs(p.x)<.020 and p.z>.409 and p.z<.58) or (.575<p.z<.61 and abs(p.x)<.09) or (-.11<p.x<-.074 and .53<p.z<.585 and p.y<.027)):
        locked[v.index]={'Hips':1.}
for iteration in range(6):
    new=[]
    for i,w in enumerate(weights_out):
        if i in locked:
            new.append(locked[i]);continue
        if not adj[i]:
            new.append(w);continue
        av={}
        for q in adj[i]:
            for n,k in weights_out[q].items():add(av,n,k/len(adj[i]))
        # Uniform Laplacian; broad hard islands retain their cores; joints' shared region widens.
        d={n:x*.50 for n,x in w.items()}
        for n,x in av.items():add(d,n,x*.50)
        new.append(d)
    weights_out=new
weights_out=[{n:q/sum(w1.values()) for n,q in w1.items()} for w in weights_out for w1 in [{n:q for n,q in sorted(w.items(),key=lambda kv:kv[1],reverse=True)[:4] if q>.001}]]
groups={n:body.vertex_groups.new(name=n) for n,(_,_,_,d) in J.items() if d}
for i,w in enumerate(weights_out):
    for n,q in w.items():groups[n].add([i],q,'REPLACE')
print('[gochu] jaw core vertices:',jaw_debug)
counts={n:0 for n in groups}
for w in weights_out:
    counts[max(w,key=w.get)]+=1
print('[gochu] dominant weight counts:',counts)
for n,v in counts.items():
    if v<10 and n not in ('neck','ClawJawL','ClawJawR','LeftShoulder','RightShoulder'):print('WARNING sparse',n,v)
mod=body.modifiers.new('Armature','ARMATURE');mod.object=rig;body.parent=rig
body.matrix_parent_inverse=Matrix()
# Normalize units like the rest of the roster and preserve topology.
body.parent=None
for o in (rig,body):
    o.matrix_world=Matrix.Scale(HEIGHT/UNIT,4)@o.matrix_world
    select_only(o);bpy.ops.object.transform_apply(location=True,rotation=True,scale=True)
rig.scale=(UNIT,UNIT,UNIT);body.parent=rig;body.matrix_parent_inverse=Matrix();bpy.context.view_layer.update()
# Keep only the color texture, shrinking to game budget. Full-resolution PBR is kept separately.
for m in me.materials:
    if not m or not m.use_nodes:continue
    tree=m.node_tree;bsdf=next((n for n in tree.nodes if n.type=='BSDF_PRINCIPLED'),None)
    if not bsdf:continue
    s=bsdf.inputs['Base Color'];images=[n for n in tree.nodes if n.type=='TEX_IMAGE' and n.image]
    n=s.links[0].from_node if s.links and s.links[0].from_node.type=='TEX_IMAGE' else next((n for n in images if 'base' in n.image.name.lower() or 'color' in n.image.name.lower()),None)
    if n is None and images:n=images[0]
    for inp in bsdf.inputs:
        if inp.name!='Base Color':
            for link in list(inp.links):tree.links.remove(link)
    if n:
        for link in list(s.links):tree.links.remove(link)
        tree.links.new(n.outputs['Color'],s)
        img=n.image;w,h=img.size;k=min(1.,TEXTURE/max(w,h))
        if k<1:img.scale(round(w*k),round(h*k))
    bsdf.inputs['Metallic'].default_value=0;bsdf.inputs['Roughness'].default_value=.9
select_only(rig,body)
bpy.ops.export_scene.gltf(filepath=out,export_format='GLB',use_selection=True,export_yup=True,export_skins=True,export_animations=False,export_image_format='JPEG')
print('[gochu] wrote',out)
