"""Build the Tripo Ferro. Blender 4.3.2. See tools/ferro/README.md.
Coordinates in cm: x left, d forward, z up. The roster faces glTF +Z.
"""
import bpy, bmesh, math, sys, struct, json
from pathlib import Path
from math import sin, cos, pi, radians
from mathutils import Vector as V, Matrix, Euler, Quaternion
args=sys.argv[sys.argv.index('--')+1:]
dest=Path(args[0]).resolve()
dest.mkdir(exist_ok=True,parents=True)
src=Path(__file__).resolve().parents[2]/'art-source/characters/ferro/tripo/ferro_tripo.glb'
bpy.ops.wm.read_factory_settings(use_empty=True)
scene=bpy.context.scene
scene.render.fps=30
scene.render.film_transparent=True
scene.render.engine='CYCLES'
scene.cycles.samples=80
scene.cycles.use_denoising=False
scene.view_settings.view_transform='Standard'
bpy.context.preferences.filepaths.save_version=0
def xyz(p):
    x,d,z=p
    return V((x,-d,z))*.01

def obj(name,data):
    o=bpy.data.objects.new(name,data)
    scene.collection.objects.link(o)
    return o

# Weld by position for connected components only. A vertex on a UV seam keeps
# its own normal and UV. Check each shell against the source before weighting.
buf=src.read_bytes()
end=20+struct.unpack_from('<I',buf,12)[0]
doc=json.loads(buf[20:end])
def view(index):
    a=doc['bufferViews'][index]
    start=end+8+a.get('byteOffset',0)
    return buf[start:start+a['byteLength']]
def read(i,fmt):
    return list(struct.iter_unpack('<'+fmt,view(doc['accessors'][i]['bufferView'])))
raw,normals,uvs,tris=read(0,'3f'),read(1,'3f'),read(2,'2f'),read(3,'3I')
points=[tuple(round(c,5) for c in p) for p in raw]
edges={p:set() for p in points}
for a,b,c in tris:
    for i,j in [(a,b),(b,c),(c,a)]:
        edges[points[i]].add(points[j])
        edges[points[j]].add(points[i])
parts={}
for p in sorted(edges):
    if p in parts:continue
    index=len(set(parts.values()))
    stack=[p]
    while stack:
        q=stack.pop()
        if q in parts:continue
        parts[q]=index
        stack.extend(edges[q])
ids=[parts[p] for p in points]
assert len(set(ids))==35 and len(tris)==25756
bind={7:'Spine',15:'Hips',16:'Disc1',18:'Head',19:'Core',17:'Head',23:'Head',0:'Disc0',25:'Disc2'}
sides=[(-1,'Right'),(1,'Left')]
digits=['Thumb','Index','Middle','Ring','Little']
for (_,side),indices in zip(sides,[[1,5,3,4,11,14,13,12,9,10,8,6,2],[27,31,29,30,20,24,21,22,26,28,32,33,34]]):
    for i,suffix in zip(indices,['ForeArm','ForeArm','ForeArm','Hand','UpLeg','Leg','Leg','Rib',*digits]):
        bind[i]=side+suffix
centers={}
def local(x,y,z):return V((216*x,216*(z-.04),216*y+12))
for i,name in bind.items():
    verts=[local(*p) for p,k in zip(raw,ids) if k==i]
    centers[i]=V([(min(x[j] for x in verts)+max(x[j] for x in verts))*.5 for j in range(3)])
assert (centers[19]-V((0,0,124))).length<1
arm=bpy.data.armatures.new('Magnetic suspension')
rig=obj('Ferro',arm)
arm.display_type='STICK'
rig.show_in_front=True
bpy.context.view_layer.objects.active=rig
rig.select_set(True)
bpy.ops.object.mode_set(mode='EDIT')
anchors={}
parents={}
def bone(name,p,parent=None,length=4.5):
    b=arm.edit_bones.new(name)
    anchors[name]=V(p)
    parents[name]=parent
    b.head=xyz(p)
    b.tail=b.head+V((0,length/100,0))
    if parent:b.parent=arm.edit_bones[parent]

bone('Hips',(0,0,96))
bone('Spine02',(0,0,105),'Hips')
bone('Spine01',(0,0,124),'Spine02')
bone('Spine',(0,0,152),'Spine01')
bone('neck',(0,0,157),'Spine')
bone('Head',(0,2,171),'neck')
bone('head_end',(0,2,196),'Head')
bone('headfront',(0,19,178),'Head')
bone('Core',centers[19],'Spine')
for s,h in sides:
    for chain,parent in [
        ([('UpLeg',15,0,91),('Leg',20,-2,61),('Foot',19,0,30),('ToeBase',19,5,14)],'Hips'),
        ([('Shoulder',34,0,155),('Arm',51,0,150),('ForeArm',57,0,127),('Hand',57,1,94)],'Spine')]:
        for k,x,d,z in chain:
            bone(h+k,(s*x,d,z),parent)
            parent=h+k
    bone(h+'Rib',(s*21,0,124),'Spine')
    for x,d,z,digit in zip([50,50,55,59,64],[4,0,-.5,-.6,-.3],[88,83,83,83,83],digits):
        bone(h+digit,(s*x,d,z),h+'Hand',2.4)
for i,k in enumerate([0,16,25,0,25]):
    bone('Disc'+str(i),centers[k],'Spine')
bpy.ops.object.mode_set(mode='OBJECT')

def linear(hexa):
    return tuple(((int(hexa[i:i+2],16)/255+.055)/1.055)**2.4 for i in [0,2,4])+(1,)
def material(name,base,emit=0):
    m=bpy.data.materials.new(name)
    m.use_nodes=True
    m.diffuse_color=linear(base)
    bs=m.node_tree.nodes.get('Principled BSDF')
    bs.inputs['Base Color'].default_value=linear(base)
    bs.inputs['Metallic'].default_value=.19
    bs.inputs['Roughness'].default_value=.42
    bs.inputs['Emission Color'].default_value=linear(base)
    bs.inputs['Emission Strength'].default_value=emit
    return m
forge=material('Forge','514452')
core=material('Lodestone','14D8D1',.72)
flux=material('Flux','17FFD6',1.9)
jpg=dest/'Enamel.jpg'
jpg.write_bytes(view(doc['images'][0]['bufferView']))
tex=bpy.data.images.load(str(jpg))
tex.pack()
for mat in [forge,core]:
    tree=mat.node_tree
    a=tree.nodes.new('ShaderNodeTexImage')
    a.image=tex
    a.location=(-430,320)
    bs=tree.nodes.get('Principled BSDF')
    tree.links.new(a.outputs[0],bs.inputs['Base Color'])
    if mat==core:tree.links.new(a.outputs[0],bs.inputs['Emission Color'])

vs=[xyz(local(*p)) for p in raw]
weights=[{bind[i]:1} for i in ids]
faces=tris.copy()
slots=[int(ids[f[0]]==19) for f in faces]
# Two extra rings unfold from the lateral ones only during the five-shot fan.
for orig,joint in [(0,'Disc3'),(25,'Disc4')]:
    remap={}
    for i,k in enumerate(ids):
        if k==orig:
            remap[i]=len(vs)
            vs.append(vs[i]);uvs.append(uvs[i]);normals.append(normals[i]);weights.append({joint:1})
    for f in tris:
        if f[0] in remap:
            faces.append(tuple(remap[i] for i in f));slots.append(0)

# Magnetic bridges. The ends ride the plates. The middle follows both joints.
# UV.x is the longitudinal phase, UV.y separates the two windings.
def strand(a,b,p,q,curve,r,phase=0,steps=8):
    start=len(vs)
    tangent=(V(q)-V(p)).normalized()
    u=tangent.orthogonal().normalized()
    v=tangent.cross(u)
    for i in range(steps+1):
        t=i/steps
        m=sin(pi*t)
        c=V(p).lerp(V(q),t)+V(curve)*m
        for k in range(3):
            angle=k*2*pi/3
            normal=cos(angle)*u+sin(angle)*v
            vs.append(xyz(c+r*(1.12-.4*m)*normal))
            normals.append((normal.x,normal.z,normal.y))
            uvs.append((t,phase))
            weights.append({a:1-t,b:t})
            if i:
                j=start+3*i+k
                n=start+3*i+(k+1)%3
                faces.extend([(j-3,n-3,n),(j-3,n,j)])
                slots.extend([2,2])
for s,h in sides:
    for name,end,bow in [(h+'ForeArm',(s*57,0,120),12),(h+'Rib',(s*20,0,124),-3),
                         ('Spine',(s*29,0,152),6),('Hips',(s*11,0,97),-2)]:
        for side in [-1,1]:
            strand('Core',name,anchors['Core'],end,(s*(bow*.45+side*2),side*3,bow+side*3),
                   .51 if side==1 else .29,int(side==1))
    strand('Spine','Head',(s*5,1,148),(s*3,2,170),(s*1.9,1,0),.46)
    strand(h+'UpLeg',h+'Leg',(s*19,1,74),(s*20,0,56),(s*1.5,0,0),.4)
    strand('Spine',h+'ForeArm',(s*48,0,145),(s*57,0,121),(s*3,-3,2),.48)
    strand('Hips',h+'UpLeg',(s*11,0,95),(s*17,1,82),(s*1,2,0),.42)
mesh=bpy.data.meshes.new('Ferro • 35 shells')
mesh.from_pydata(vs,[],faces)
for m in (forge,core,flux):mesh.materials.append(m)
uv=mesh.uv_layers.new(name='Tripo')
for poly,mi in zip(mesh.polygons,slots):
    poly.material_index=mi
    poly.use_smooth=True
for loop in mesh.loops:
    u,v=uvs[loop.vertex_index]
    uv.data[loop.index].uv=(u,1-v)
mesh.update()
mesh.normals_split_custom_set_from_vertices([(x,-z,y) for x,y,z in normals])
body=obj('Orbit',mesh)
body.parent=rig
groups={n:body.vertex_groups.new(name=n) for n in anchors}
for i,w in enumerate(weights):
    for j,val in w.items():
        if val>0:groups[j].add([i],val,'REPLACE')
body.modifiers.new('Rigid shells','ARMATURE').object=rig
print('Triangles',len(faces),'Bones',len(anchors))

def ease(t,a,b):
    u=max(0,min(1,(t-a)/(b-a)))
    return u*u*(3-2*u)

def pulse(t,a,b,c,d):
    return ease(t,a,b)*(1-ease(t,c,d))

def rotation(pitch=0,bank=0,yaw=0):
    return Euler(tuple(map(radians,(-pitch,bank,yaw))),'XYZ').to_quaternion()

def pose(clip,t):
    # Keep a forward model of parent frames for the independent launch paths.
    frames={}
    def setbone(n,offset=(0,0,0),pitch=0,bank=0,yaw=0,size=1,world=None,orient=None):
        b=rig.pose.bones[n]
        par=parents[n]
        pos,q=frames[par] if par else (V(),Quaternion())
        loc=xyz(anchors[n]-anchors[par]) if par else xyz(anchors[n])
        b.location=xyz(offset) if world is None else q.inverted()@(xyz(world)-pos)-loc
        b.rotation_quaternion=rotation(pitch,bank,yaw) if orient is None else q.inverted()@orient
        b.scale=(size,)*3
        frames[n]=pos+q@(loc+b.location),q@b.rotation_quaternion

    def env(names,*keys):
        return pulse(t,*keys) if clip in names.split() else 0
    loop=clip in ('idle','walk','run','suspend')
    w=2*pi*t
    def wave(phase=0,cycles=1):
        return sin(w*cycles+phase) if loop else 0
    glide={'walk':.43,'run':1}.get(clip,0)
    single=clip in ('attack','backhand')
    hand=-1 if clip=='attack' else 1
    heavy=clip=='polarity'
    ult=clip=='singularity'
    charge=env('attack backhand',0,.29,.33,.50)+env('polarity flux fluxGate',0,.32,.41,.565)
    cast=env('attack backhand',.30,.50,.555,.93)+env('polarity flux fluxGate',.39,.565,.62,.985)
    load=env('singularity',0,.20,.29,.44)
    fire=env('singularity',.284,.44,.51,.88)
    recoil=env('singularity',.44,.555,.59,.84)+env('polarity',.565,.665,.68,.91)
    split=env('disassemble',.04,.41,.5,.92)
    gate=clip=='fluxGate'
    field=gate or clip=='flux'
    hit=env('flinch',0,.18,.22,.85)
    settle=env('flinch',.32,.59,.63,1)
    brace=env('plating',0,.24,.59,1)
    catch=env('recall',.1,.44,.51,1)
    out=env('deploy',0,.44,.54,1)+int(clip=='suspend')
    yaw=(hand*(38*charge-32*cast) if single else 0)+13*hit-5*settle+12*out
    lift=3.6*wave()+glide*1.1*wave(.3,2)+10*load-4*fire-5*brace-4*charge+3*cast-6*split
    setbone('Hips',(1.8*wave(.4)+5*hit,4*cast-8*hit-5*recoil,lift),
            -glide*12+5*hit,glide*wave()*5,2*wave()+yaw*.19)
    setbone('Spine02',(0,0,-8*split),0,0,split*58)
    setbone('Spine01',(0,0,15*split),0,0,-split*58)
    setbone('Spine',(0,2*cast,1.4*wave(-.8)+split*7),
            -8*glide+13*hit-6*settle+7*charge-11*cast+7*load-14*fire+11*recoil,
            -9*hit+4*settle+wave(.1)*2,yaw*.81)
    setbone('neck')
    setbone('Head',(0,1,2+split*16+wave(-1.2)), -4+10*glide-7*charge+7*cast+14*hit-10*settle+6*load-5*out,
            -3-3*wave()+6*hit,-yaw*.88+6*wave(-.45)+split*39)
    setbone('head_end');setbone('headfront')
    setbone('Core',(39*out+9*catch,3+56*out+17*catch+9*cast+14*fire-9*hit,
                    wave(.6)*2+21*out-2*load),0,0,35*wave()+130*split,
            1.06+.038*wave(.8)+.14*charge+.25*load+.12*out-.33*split-.18*hit+.12*catch)
    for s,h in sides:
        setbone(h+'Shoulder')
        setbone(h+'Arm')
        spread=4*out+20*split+6*load-3*brace+4*hit+2.5*charge
        setbone(h+'Rib',(s*(spread+wave(-.4)*.9),2*brace,2*out-4*hit-7*split),
                11*split,s*(-12*out+12*split-9*load+6*hit),s*(15*brace+11*out))
        setbone(h+'UpLeg',(s*(9*split+3*load),-9*split,-5*split),
                s*(9+glide*(14+9*wave(-.35)))-glide*17+5*cast-7*hit,
                -s*(3+10*load+7*split),s*(7+split*31))
        setbone(h+'Leg',(s*7*split,-7*split,-4*split),
                -8+4*s*wave(-1)-glide*21-20*split-9*fire,s*3)
        setbone(h+'Foot');setbone(h+'ToeBase')
        # Aim the floating forearms in the character frame, independently
        # of chest yaw. Last entry controls the sweep of the five fingers.
        arm=[60,6,119,40+wave(-.6)*6,-12,13,20] if s>0 else [68,27,120,149+wave(-.7)*6,12,2,38]
        arm[2]+=s*3*wave(-1.3)+lift
        def reach(k,x,d,z,pitch,bank,turn,grip):
            for j,value in enumerate((x,d,z,pitch,bank,turn,grip)):
                arm[j]+=(value-arm[j])*k
        reach(glide,59,-12,125+wave(-.5)*3,-20+18*s*wave(),-19,26,31)
        reach(hit,67,-13,128+10*s,88+32*s,-29,23,44)
        reach(settle,55,12,116,34,-10,-12,19)
        reach(split,83,-44*s,135+29*s,88*s,-51,64,38)
        reach(brace,33,34,110+5*s,137,42,-18,54)
        reach(out,40 if s>0 else 68,26 if s>0 else -3,108 if s>0 else 125,96 if s>0 else 37,5,6,4)
        reach(catch,36,27,122,111,29,-19,49)
        reach(load,82,11,144,145,-17,18,0)
        reach(fire,34,37,135,87,5,-18,4)
        reach(recoil*.55,53,14,148,112,-18,16,32)
        if single:
            if s==hand:
                reach(charge,67,-30,137,126,-22,40,48)
                reach(cast,29,36,130,85,0,-20,0)
            else:
                reach(charge,44,27,117,60,11,-23,18)
                reach(cast,72,-26,121,9,-28,42,35)
        if heavy:
            reach(charge,40,28,114,132,10,-12,51)
            reach(cast,42,39,123,93,0,-7,4)
        if field:
            reach(charge,30,32,122,105,20,-6,38)
            if gate:
                reach(cast,83,38,139,117,-18,31,0)
            else:
                reach(cast,74,32,130,84,-13,58,0)
        x,d,z,p,r,a,grip=arm
        setbone(h+'ForeArm',world=(s*x,d,z),orient=rotation(p,s*r,s*a)@rotation(yaw=s*175*ease(p,94,142)))
        setbone(h+'Hand',(0,0,-1.5*split),-8+6*wave(-1.4)*s-18*cast-21*fire,0,s*(9+12*brace))
        for j,digit in enumerate(digits):
            curl=(grip+3*wave(-.7-.2*j))*(.56+.14*j)
            setbone(h+digit,pitch=curl if j else 0,bank=s*(curl*.69 if not j else (2-j)*2),yaw=s*(-.6*curl if not j else 0))
    # The three real rings become projectiles at release. They contract,
    # then rebuild in orbit. Extra projections have no visible rest pose.
    for i,k in enumerate([-1,0,1,-2,2]):
        outer=i>=3
        side=0 if k==0 else (1 if k>0 else -1)
        name='Disc'+str(i)
        rest=anchors[name]
        normal=V((side*.21,-.755,-.62)) if k else V((-.031,.483,.875))
        flat=normal.normalized().rotation_difference(V((0,0,1)) if k==0 else V((0,0,-1)))
        angle=wave(i*2.1)
        pos=V((rest.x+4*angle,rest.y-5+4*wave(i*2+.7),rest.z+5+lift*.62+3*wave(i*2-.7)))
        ori=rotation(6*angle,7*wave(i*2+.5),7*angle)
        scale=.0001 if outer else 1.
        def target(weight,dest,rot,sz=1):
            nonlocal pos,ori,scale
            pos=pos.lerp(V(dest),weight)
            ori=ori.slerp(rot,weight)
            scale+=(sz-scale)*weight
        target(split,(side*112,-30+side*24,233 if not k else 205-17*side),rotation(66,side*46,75),.79)
        target(hit,(rest.x*1.18,rest.y-27,rest.z+10-16*k),rotation(-29,27*k,-33*k))
        target(brace,(k*26,94,151 if not k else 122),rotation(90,0,0)@flat,.82)
        target(out,(k*59,-24,222 if not k else 193),rotation(-15,15*k,17*k))
        if single and k==hand:
            target(charge,(k*79,15,184),rotation(25,-18*k,0)@flat)
            target(cast,(k*8,96,146),flat,1.06)
        if heavy:
            target(charge,(k*42,48,214 if not k else 183),rotation(0,k*23)@flat,1.06)
            target(cast,(0,111,147+(-11,11,0,0,0)[i]),flat,1.27)
        if field:
            target(charge,(k*43,37,213 if not k else 174),rotation(30,k*26)@flat)
            if gate:
                target(cast,(k*105,92,184 if k else 226),rotation(90,0,k*10)@flat,1.17)
            else:
                target(cast,(k*83,71,146 if k else 211),rotation(80,0,k*25)@flat)
        if ult:
            target(load,(k*42,21-abs(k)*10,243-abs(k)**2*11),rotation(57,-k*9,k*6)@flat,1.05)
            target(fire,(98*sin(radians(20*k)),110*cos(radians(20*k)),165-abs(k)*6),flat,.91)
        # Clear the collar before dropping the guard or stacking the discs.
        if clip=='plating':
            pos.z+=sin(brace*pi)*31
        if field or heavy:
            pos.z+=sin(charge*pi)*(1-cast)*19
        if field:
            pos.z+=25*sin(cast*pi)
        if heavy:
            pos.z+=(1-abs(k))*sin(pi*cast)*5
        if (single and k==hand) or heavy or ult:
            release=.5 if single else .565 if heavy else .44
            back=.91 if single else .96
            hide=pulse(t,release,release+.064,back-.17,back)
            scale*=1-.9999*hide
            # The visible part leaves the palm and the returning ring reforms
            # overhead. Avoid drawing a backwards shot through the helmet.
            if t>release:
                pos.y+=28*pulse(t,release,release+.07,release+.09,release+.19)
                pos.z+=sin(pi*cast)*22 if heavy else 0
        if outer and not ult:scale=.0001
        if outer and ult:scale*=1-ease(t,.49,.55)
        setbone(name,world=pos,orient=ori,size=max(.0001,scale))

# Length in frames at 30 Hz. Event times are also the client's strike ratios.
clips={'idle':96,'walk':54,'run':33,'flinch':14,'attack':18,'backhand':18,
       'polarity':37,'disassemble':23,'plating':17,'flux':27,'fluxGate':27,
       'deploy':18,'suspend':96,'recall':17,'singularity':39}
rig.animation_data_create()
for name,length in clips.items():
    act=bpy.data.actions.new(name)
    act.use_fake_user=True
    rig.animation_data.action=act
    count=length
    last={}
    for j in range(count+1):
        pose(name,j/count)
        for b in rig.pose.bones:
            if j and b.rotation_quaternion.dot(last[b.name])<0:
                b.rotation_quaternion=-b.rotation_quaternion
            last[b.name]=b.rotation_quaternion.copy()
            for prop in ['rotation_quaternion','location','scale']:
                b.keyframe_insert(prop,frame=j)
    rig.animation_data.action=None
for name in clips:
    track=rig.animation_data.nla_tracks.new()
    track.name=name
    track.strips.new(name,0,bpy.data.actions[name])
for b in rig.pose.bones: b.matrix_basis=Matrix.Identity(4)
scene.frame_set(0)
body.select_set(True)

def export(name):
    bpy.ops.export_scene.gltf(filepath=str(dest/name),export_format='GLB',use_selection=True,
        export_skins=True,export_animations=True,export_animation_mode='NLA_TRACKS',export_force_sampling=True,
        export_image_format='JPEG',export_jpeg_quality=92,export_optimize_animation_size=True)

export('Ferro.glb')
# The match uses a smaller atlas and simplified geometry. Keep the full
# resolution mesh and image in the editable scene.
small=tex.copy()
small.scale(1024,1024)
for m in (forge,core):m.node_tree.nodes.get('Image Texture').image=small
export('arena.glb')
for m in (forge,core):m.node_tree.nodes.get('Image Texture').image=tex
bpy.data.images.remove(small)
for track in list(rig.animation_data.nla_tracks): rig.animation_data.nla_tracks.remove(track)
rig.animation_data.action=bpy.data.actions['idle']
scene.frame_start=0;scene.frame_end=95;scene.frame_set(0)
body.select_set(False)

# Native procedural plasma for the editable Blender version, sampled in rest space.
tree=core.node_tree
tree.nodes.clear()
def node(kind,x,y):
    m=tree.nodes.new('ShaderNode'+kind)
    m.location=(x,y)
    return m
coord=node('TexCoord',-890,0)
freq=node('VectorMath',-670,0);freq.operation='SCALE';freq.inputs['Scale'].default_value=1.55
noise=node('TexNoise',-430,0);noise.noise_dimensions='4D'
noise.inputs['W'].driver_add('default_value').driver.expression='frame/55'
noise.inputs['Scale'].default_value=7
noise.inputs['Detail'].default_value=3
noise.inputs['Distortion'].default_value=1.4
ramp=node('ValToRGB',-160,0)
stops=ramp.color_ramp.elements
stops[0].position=.24;stops[0].color=linear('004F79')
stops[1].position=.69;stops[1].color=linear('E1FFFF')
for v,c in [(.4,'00556C'),(.465,'00D6D6'),(.49,'DDFFFF'),(.516,'006884'),(.58,'00CFCA')]:
    stops.new(v).color=linear(c)
em=node('Emission',170,0);em.inputs[1].default_value=1.7
out=node('OutputMaterial',410,0)
for a,b in [(coord.outputs['Generated'],freq.inputs[0]),(freq.outputs[0],noise.inputs['Vector']),
            (noise.outputs[0],ramp.inputs[0]),(ramp.outputs[0],em.inputs[0]),(em.outputs[0],out.inputs[0])]:
    tree.links.new(a,b)
scene.world=bpy.data.worlds.new('Studio')
scene.world.color=(.18,.22,.29)
def studio(name,p,power,color):
    light=bpy.data.lights.new(name,'AREA')
    light.energy=power;light.shape='DISK';light.size=3;light.color=color
    o=obj(name,light);o.location=p
    o.rotation_euler=(V((0,0,1.25))-o.location).to_track_quat('-Z','Y').to_euler()
studio('Key',(-3,-4,5),430,(1,.80,.68))
studio('Fill',(4,-2,3),320,(.58,.78,1))
studio('Edge',(1,2,3),600,(1,.45,.22))
# Light spill follows the core when it leaves the chest.
bulb=bpy.data.lights.new('Core spill','POINT')
bulb.energy=4.5;bulb.color=(.01,1,.85);bulb.shadow_soft_size=.13;bulb.use_shadow=False
light=obj('Core spill',bulb)
light.parent=rig;light.parent_type='BONE';light.parent_bone='Core'
light.location=(0,-.045,0)
camera=obj('Portrait',bpy.data.cameras.new('Portrait'))
camera.location=(1.72,-6,2.25)
camera.rotation_euler=(V((0,0,1.19))-camera.location).to_track_quat('-Z','Y').to_euler()
camera.data.type='ORTHO';camera.data.ortho_scale=2.94
scene.camera=camera;scene.render.resolution_x=960;scene.render.resolution_y=1280
scene.use_nodes=True
comp=scene.node_tree
comp.nodes.clear()
layers=comp.nodes.new('CompositorNodeRLayers')
glow=comp.nodes.new('CompositorNodeGlare')
glow.glare_type='FOG_GLOW';glow.threshold=1.4;glow.size=7;glow.location.x=330
result=comp.nodes.new('CompositorNodeComposite');result.location.x=590
comp.links.new(layers.outputs[0],glow.inputs[0]);comp.links.new(glow.outputs[0],result.inputs[0])
for space in bpy.context.screen.areas:
    if space.type=='VIEW_3D':
        v=space.spaces.active
        v.overlay.show_overlays=False
        v.shading.color_type='TEXTURE'
        v.region_3d.view_location=(0,0,1.2);v.region_3d.view_distance=3.5
        v.region_3d.view_rotation=camera.rotation_euler.to_quaternion()
for act in bpy.data.actions:
    event={'attack':9,'backhand':9,'polarity':21,'flux':15,'singularity':17,
           'disassemble':10,'fluxGate':15,'flinch':3,'plating':4,'deploy':8,'recall':7}.get(act.name)
    if event:act.pose_markers.new('Contact').frame=event
bpy.ops.wm.save_as_mainfile(filepath=str(dest/'Ferro.blend'),compress=True)
