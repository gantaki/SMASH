"""Legacy procedural Solara, retained for comparison. For the Tripo build see solara_motion.py."""
import bpy, math, os
from math import sin, cos, pi, radians
from mathutils import Vector as V, Euler

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.fps = 24
root = os.path.abspath('art-source/characters/solara')
os.makedirs(root + '/build', exist_ok=True)
# Single swatch atlas with a hand-placed facial UV island from the character's front reference.
colors = ['ffedd7','ffc02f','9c5417','2448ba','102451','c57544','fff7ed','c5afab','ff990b','542319','ffdf72','922e11','fff6aa','172649']
W,G,B,U,D,S,H,L,Y,K,A,M,F,N = range(len(colors))
atlas = bpy.data.images.new('Sun enamel',512,512,alpha=False)
pixels = [1.,1.,1.,1.] * (512*512)
src = bpy.data.images.load(root+'/reference.png')
for i,c in enumerate(colors):
    rgba = [int(c[k:k+2],16)/255 for k in (0,2,4)]+[1]
    for r in range(32):
        j=(r*512+i*32)*4
        pixels[j:j+128]=rgba*32
for j in range(256):
    a=((1535-j)*1024+384)*4
    pixels[(j+64)*2048:(j+64)*2048+1024]=src.pixels[a:a+1024]
atlas.pixels[:] = pixels
atlas.pack()
mat=bpy.data.materials.new('Dawn')
mat.use_nodes=True
tree=mat.node_tree
tex=tree.nodes.new('ShaderNodeTexImage')
tex.image=atlas
tree.links.new(tex.outputs[0],tree.nodes.get('Principled BSDF').inputs[0])
verts=[]; faces=[]; groups={}; uv=[]; joints={}
def joint(name,parent,x,y,z):
    joints[name]=(parent,(x,y,z))
def vertex(co,owner):
    idx=len(verts)
    verts.append(co)
    groups.setdefault(owner,[]).append(idx)
    return idx

def face(ids,color):
    faces.append(ids)
    if color=='skin':
        uv.extend([((126+verts[i][0]*531)/512, (64+224-(verts[i][2]-1.478)*492)/512) for i in ids])
    else:
        uv.extend([((color*32+16)/512,16/512)]*len(ids))

def shell(b,c,rows,n=12,tilt=0):
    """Rings (height, center X, center Y, half width, depth, optional band color)."""
    last=None
    for row in rows:
        z,x,y,w,d,*paint=row
        ring=[]
        for k in range(n):
            angle=2*pi*k/n
            ring.append(vertex((x+w*sin(angle),y-d*cos(angle),z+tilt*sin(angle)),b))
        if last is None: face(ring[::-1],c)
        else:
            for k in range(n):
                j=(k+1)%n
                paintId=paint[0] if paint else c
                if paintId=='skin' and cos(2*pi*(k+.5)/n)<.3: paintId=S
                face([last[k],last[j],ring[j],ring[k]],paintId)
        last=ring
    face(last,c)

def oval(b,c,x,y,z,w,d,h,n=10,m=6):
    rows=[]
    for i in range(m+1):
        a=.01+(pi-.02)*i/m
        rows.append((z-h*cos(a),x,y,w*sin(a),d*sin(a)))
    shell(b,c,rows,n)

def strip(b,c,pts,n=8):
    # Tube swept along a curved path, each control point carries a radius.
    last=None
    side=V((1,0,0))
    for i,pt in enumerate(pts):
        p=V(pt[:3])
        axis=(V(pts[min(i+1,len(pts)-1)][:3])-V(pts[max(i-1,0)][:3])).normalized()
        if abs(axis.dot(side))>.98: side=axis.orthogonal()
        up=axis.cross(side).normalized()
        side=up.cross(axis).normalized()
        ring=[vertex(p+pt[3]*(cos(2*pi*k/n)*side+sin(2*pi*k/n)*up),b) for k in range(n)]
        if last:
            for k in range(n):
                j=(k+1)%n
                face([last[k],last[j],ring[j],ring[k]],c)
        else: face(ring[::-1],c)
        last=ring
    face(last,c)

def plate(b,c,points,thick=.009):
    a=[vertex((x,y,z),b) for x,y,z in points]
    d=[vertex((x,y+thick,z),b) for x,y,z in points]
    face(a,c); face(d[::-1],c)
    for i in range(len(a)):face([a[i-1],d[i-1],d[i],a[i]],c)

hip='Hips'; chest='Spine02'; head='Head'
joint(hip,None,0,0,.86)
joint('Spine',hip,0,0,.96)
joint('Spine01','Spine',0,0,1.07)
joint(chest,'Spine01',0,0,1.19)
joint('Neck',chest,0,0,1.41)
joint(head,'Neck',0,0,1.49)
joint('head_end',head,0,0,1.799)
joint('headfront',head,0,-.158,1.61)
oval(hip,D,0,0,.87,.211,.143,.148)
shell('Spine',U,[(.87,0,0,.21,.14),(.99,0,0,.144,.123),(1.185,0,0,.17,.15)])
shell(hip,G,[(.885,0,0,.222,.158),(.922,0,0,.225,.16,W),(.951,0,0,.209,.154),(.976,0,0,.202,.15,B)])
shell('Spine01',W,[(.935,0,0,.17,.139),(.986,0,0,.165,.138),(1.066,0,0,.174,.152),(1.133,0,0,.193,.162)])
shell(chest,W,[(1.037,0,0,.176,.159),(1.052,0,0,.2,.171,B),(1.078,0,0,.206,.178,G),(1.214,0,-.023,.255,.201),(1.302,0,-.01,.255,.18),(1.365,0,0,.26,.136),(1.43,0,0,.105,.102)],20)
# The rising sun follows the curvature of the breastplate.
plate(chest,G,[(.082*cos(i*pi/12),-.182-.048*sin(i*pi/12),1.078+.083*sin(i*pi/12)) for i in range(13)],.018)
for i in range(-2,3):
    angle=i*.47
    def ray(t,r,y):
        return (r*sin(t),y+.057*abs(sin(t))**2,1.078+r*cos(t))
    plate(chest,G,[ray(angle-.16,.094,-.242),ray(angle+.16,.094,-.242),ray(angle+.09,.161,-.248),ray(angle,.25,-.209 if i==0 else -.241),ray(angle-.09,.161,-.248)],.014)
for k in (1,.76):
    plate(hip,G if k==1 else A,[(x*k,-.185-k*-.009,z*k+.93) for x,z in [(0,-.073),(.061,0),(0,.073),(-.061,0)]])
# Split padded tabard and flared hip guards
for s in (-1,1):
    pts=[(-.113,.621),(0,.564),(.113,.621),(.09,.9),(-.09,.9)]
    for k,c in [(1,G),(.87,W)]:
        plate(hip,c,[(x*k,s*(.204+(1-k)*.06-.08*(z-.6)),.75+(z-.75)*k) for x,z in pts],.008)
shell('Neck',S,[(1.345,0,0,.094,.096),(1.565,0,0,.083,.08)])
shell(chest,G,[(1.338,0,0,.154,.135),(1.454,0,0,.147,.142,W),(1.465,0,0,.15,.143)])
for j in range(3):
    shell(chest,Y if j!=1 else G,[(1.334+j*.025,0,0,.166,.157),(1.36+j*.025,0,0,.202,.184),(1.39+j*.025,0,0,.161,.153)],16,.022*(-1)**j)
# Model jaw, temples, brow and bridge from the portrait. UVs only on the front of the head.
shell(head,S,[(1.494,0,-.066,.055,.06),(1.517,0,-.048,.089,.094,'skin'),(1.568,0,-.019,.113,.121,'skin'),(1.623,0,-.012,.128,.129,'skin'),(1.674,0,-.006,.126,.136,'skin'),(1.736,0,.004,.112,.112,'skin'),(1.758,0,.01,.078,.091)],22)
shell(head,S,[(1.594,0,-.132,.026,.012),(1.611,0,-.142,.026,.027,'skin'),(1.665,0,-.127,.011,.013,'skin')],8)
oval(head,L,0,.049,1.668,.15,.125,.147,16)
for i in range(-4,5):
    x=i*.031
    z=1.794-.0038*i*i
    strip(head,H if i%2==0 else W,[(x*.78,-.108,z-.073,.017),(x,-.081,z-.028,.04),(x,.007,z,.05),(x*.92,.107,z-.037,.044),(x*.68,.167,z-.114,.029),(x*.53,.142,z-.18,.002)],9)
for i in range(10):
    oval(head,H if i%2 else L,.14+.019*sin(i*.31),-.095+.021*i,1.731-i*.008+.005*(i%2),.018,.022,.018,6,4)
for s,side in [(-1,'Right'),(1,'Left')]:
    oval(head,S,s*.125,-.004,1.599,.028,.024,.047)
    arm=side+'Arm'; fore=side+'ForeArm'; hand=side+'Hand'
    leg=side+'UpLeg'; shin=side+'Leg'; foot=side+'Foot'
    joint(arm,chest,s*.267,0,1.318)
    joint(fore,arm,s*.328,0,1.023)
    joint(hand,fore,s*.346,-.037,.785)
    joint(leg,hip,s*.119,0,.865)
    joint(shin,leg,s*.146,-.016,.456)
    joint(foot,shin,s*.161,0,.118)
    joint(side+'ToeBase',foot,s*.161,-.131,.056)
    shell(leg,U,[(.416,s*.146,0,.067,.074),(.533,s*.147,0,.094,.107),(.688,s*.135,0,.126,.136),(.83,s*.119,0,.125,.131),(.91,s*.112,0,.083,.109)])
    shell(leg,W,[(.685,s*.21,.002,.096,.164),(.716,s*.21,0,.105,.178,G),(.864,s*.159,0,.096,.152),(.89,s*.159,0,.095,.151,G)],10,-s*.038)
    shell(shin,W,[(.093,s*.16,0,.075,.089),(.141,s*.16,0,.082,.096,G),(.209,s*.16,0,.068,.08),(.335,s*.149,0,.098,.107),(.393,s*.148,0,.091,.103,G),(.466,s*.146,0,.071,.085)])
    oval(shin,G,s*.146,-.082,.455,.095,.063,.112,8)
    oval(shin,W,s*.146,-.099,.455,.081,.058,.092,8)
    strip(shin,G,[(s*.16,-.083,.144,.012),(s*.15,-.108,.341,.016),(s*.146,-.116,.38,.008)])
    shell(foot,W,[(0,s*.161,-.067,.087,.166),(.038,s*.161,-.067,.09,.17,G),(.076,s*.161,-.065,.086,.158),(.12,s*.161,-.017,.08,.121),(.168,s*.16,0,.07,.075,G)])
    shell(arm,U,[(.98,s*.325,0,.062,.068),(1.053,s*.325,0,.084,.09),(1.237,s*.29,0,.093,.112),(1.389,s*.265,0,.079,.089)])
    # Fluted ivory pauldrons follow the upper arm.
    joint(side+"Pauldron",chest,s*.267,0,1.318)
    shell(side+"Pauldron",G,[(1.209,s*.304,0,.14,.162),(1.236,s*.304,0,.158,.183,B),(1.279,s*.304,0,.166,.19),(1.379,s*.269,0,.148,.17,W),(1.431,s*.247,0,.1,.12,W),(1.465,s*.225,0,.027,.071)],12,-.052*s)
    strip(side+"Pauldron",G,[(s*.458,0,1.206,.02),(s*.411,0,1.328,.018),(s*.334,0,1.408,.02),(s*.222,0,1.481,.014)])
    oval(fore,D,s*.329,0,1.016,.077,.081,.075)
    shell(fore,W,[(.76,s*.346,-.037,.064,.068),(.795,s*.346,-.037,.075,.076,G),(.929,s*.335,-.015,.092,.098),(.959,s*.335,-.012,.106,.103,G),(1.005,s*.332,-.008,.09,.093),(1.052,s*.33,0,.09,.082,G)])
    strip(fore,G,[(s*.346,-.103,.782,.012),(s*.335,-.119,.94,.014)])
    oval(hand,W,s*.346,-.048,.727,.064,.064,.092)
    for k in range(4):
        x=s*(.303+.029*k)
        strip(hand,W,[(x,-.081,.722,.019),(x,-.089,.659,.018),(x,-.062,.621+abs(k-1.5)*.009,.016)],6)
    oval(hand,G,s*.293,-.096,.701,.024,.031,.048,7)
# Panels pivot from the shoulder and waist, their hem swaying behind the legs.
joint("Mantle",chest,-.1,.139,1.391)
joint("Hem","Mantle",-.134,.235,.978)
rows=[]
for j in range(11):
    row=[]
    for i in range(13):
        u=i/12; t=j/10
        x=-.12-.077*t+(u-.5)*(.33+.18*t)
        y=.153+.206*t+.028*sin(u*pi*6)+.029*sin(pi*t)
        z=1.386-1.10*t+.158*t*u
        row.append(vertex((x,y,z),"Mantle" if j<=4 else "Hem"))
    rows.append(row)
for j in range(10):
    for i in range(12):
        a,b=rows[j],rows[j+1]
        face([a[i],a[i+1],b[i+1],b[i]], G if i in (0,11) or j==9 else (Y if i%4!=2 else A))
# Create a single skinned mesh. Rigid armour panels have one influence, with inset sleeves covering moving joints.
mesh=bpy.data.meshes.new('Solara')
mesh.from_pydata(verts,[],faces)
skin=bpy.data.objects.new('Sunplate',mesh)
scene.collection.objects.link(skin)
mesh.materials.append(mat)
layer=mesh.uv_layers.new()
for loop,p in zip(layer.data,uv): loop.uv=p
bpy.context.view_layer.objects.active=skin
skin.select_set(True)
bpy.ops.object.mode_set(mode='EDIT')
bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.mesh.normals_make_consistent(inside=False)
bpy.ops.object.mode_set(mode='OBJECT')
for name,ids in groups.items(): skin.vertex_groups.new(name=name).add(ids,1,'REPLACE')
bpy.ops.object.armature_add(enter_editmode=True)
rig=bpy.context.object
rig.name='SolaraRig'
bones=rig.data.edit_bones
bones.remove(bones[0])
for name,(parent,point) in joints.items():
    bone=bones.new(name)
    bone.head=point
    bone.tail=V(point)+V((0,0,.068))
    if parent: bone.parent=bones[parent]
bpy.ops.object.mode_set(mode='OBJECT')
skin.parent=rig
skin.modifiers.new('Armour','ARMATURE').object=rig
# Angles in the character's standing frame, converted once to each joint's bone axes.
rig.animation_data_create()
bases={b.name:b.matrix_local.to_quaternion() for b in rig.data.bones}
# Each beat: fraction, torso pitch/twist, right reach/fold/open, left reach/fold/open, hip drop.
moves={
 'spark':(16,[(.32, -8,-46, 22,37,78, 36,57,6,.058),(.5,11,8,86,7,10, -19,33,32,.082),(.70,9,55,63,18,-17,-45,38,25,.051)]),
 'gather':(13,[(1,-9,-5,25,76,18,25,76,18,.07)]),
 'gift':(14,[(0,-9,-5,25,76,18,25,76,18,.07),(.3,9,0,78,15,6,78,15,6,.025)]),
 'rise':(16,[(.14,26,0,-52,16,20,-52,16,20,.115),(.48,-15,25,132,20,28,-38,22,41,0),(.76,27,-12,48,12,7,-10,10,47,.12)]),
 'wind':(18,[(.22,12,0,36,85,15,36,85,15,.08),(.51,-15,0,20,13,96,20,13,96,0),(.78,22,0,6,6,61,6,6,61,.092)]),
 'cover':(19,[(.2,7,-24,15,67,12,74,24,8,.075),(.68,4,-13,24,67,12,75,15,14,.045)]),
 'flare':(15,[(.25,-7,12,134,9,17,-17,35,32,.012),(.58,14,22,64,8,7,-15,22,25,.074)]),
 'disc':(19,[(.28,-4,29,-21,33,12,24,64,48,.043),(.56,5,-19,10,35,32,89,5,13,.038)]),
 'dawn':(32,[(.2,20,0,13,87,20,13,87,20,.1),(.5,-14,0,142,8,48,142,8,48,0),(.69,-5,0,10,10,92,10,10,92,.025)]),
 'hit':(10,[(.29,-21,12,12,42,27,8,45,31,.045)]),
}
rest=(0,0,0,-7,30,8,-7,30,8,.009)
for name,(length,beats) in {**moves,'idle':(64,[]),'walk':(21,[]),'run':(15,[])}.items():
    action=bpy.data.actions.new(name)
    action.use_fake_user=True
    rig.animation_data.action=action
    keys=([rest] if not beats or beats[0][0]>0 else [])+beats+[(1,*rest[1:])]
    for frame in range(length+1):
        t=frame/length
        lo,hi=next((a,b) for a,b in zip(keys,keys[1:]) if a[0]<=t<=b[0])
        k=(t-lo[0])/(hi[0]-lo[0]); k=k*k*(3-2*k)
        pitch,twist,r,e,o,l,f,p,drop=[a*(1-k)+b*k for a,b in zip(lo[1:],hi[1:])]
        rot={}
        phase=t*2*pi
        if name=='idle':
            pitch=2*sin(phase); drop=.01*(1-cos(phase)); e+=4*sin(phase); f-=3*sin(phase)
        gait=name in ('run','walk')
        fast=name=='run'
        if gait:
            pitch=14 if fast else 5
            twist=12*cos(phase)
            drop=1.
        for s,side in [(-1,'Right'),(1,'Left')]:
            reach,bend,spread=(r,e,o) if s<0 else (l,f,p)
            knee=0 if gait else math.degrees(2*math.acos(1-max(0,drop)/.76))
            thigh=knee*.5
            if gait:
                v=cos(phase)*s
                knee=(16 if fast else 8)+(78 if fast else 37)*max(0,-sin(phase)*s)
                thigh=(46 if fast else 26)*v+.48*knee
                reach=-(46 if fast else 26)*v-(19 if fast else 9)
                bend=(74 if fast else 30)-12*v
                # Place the lower sole on the ground, allowing a brief airborne running stride.
                a1,a2=radians(thigh),radians(thigh-knee)
                height=.747-.409*cos(a1)-.338*cos(a2)+.016*(sin(a1)-sin(a2))
                drop=min(drop,height)
            if name in ('wind','rise'):
                h=sin(pi*t)**4
                knee+=h*65
                thigh+=h*(102 if s==-1 else 25)
            # The top plate lifts with the arm but stays clear of the ear.
            rot[side+'Pauldron']=(-reach*.33,-s*min(35,spread*.45+max(0,reach-50)*.28),0)
            rot[side+'Arm']=(-reach,-s*spread,0)
            rot[side+'ForeArm']=(-bend,s*7,0)
            rot[side+'UpLeg']=(-thigh,0,0)
            rot[side+'Leg']=(knee,0,0)
            rot[side+'Foot']=(thigh-knee,0,0)
        if fast: drop-=.135*cos(phase)**6
        for b in ('Spine','Spine01','Spine02'):
            rot[b]=(pitch/3,0,twist/3)
        rot['Head']=(-pitch*.66,0,-twist*.7)
        rot["Mantle"]=(9+pitch*.65+(12 if fast else 7 if gait else 3)+4*sin(phase),6,0)
        rot["Hem"]=(2+5*cos(phase)+(4 if fast else 0),4*sin(phase),8*sin(phase))
        for bone in rig.pose.bones:
            base=bases[bone.name]
            q=Euler(tuple(map(radians,rot.get(bone.name,(0,0,0)))),'YXZ').to_quaternion()
            bone.rotation_quaternion=base.inverted()@q@base
            bone.keyframe_insert('rotation_quaternion',frame=frame)
        pelvis=rig.pose.bones[hip]
        pelvis.location=bases[hip].inverted()@V((.023*sin(phase) if gait else 0,0,-drop))
        pelvis.keyframe_insert('location',frame=frame)
rig.animation_data.action=bpy.data.actions['idle']
scene.frame_start=0
scene.frame_end=64
scene.frame_set(0)
bpy.context.preferences.filepaths.save_version=0
bpy.ops.file.pack_all()
bpy.ops.wm.save_as_mainfile(filepath=root+'/build/solara_legacy.blend')
bpy.ops.export_scene.gltf(filepath=root+'/build/solara_legacy.glb',export_format='GLB',export_animation_mode='ACTIONS',
    export_animations=True,export_force_sampling=True,export_optimize_animation_size=False)
print('SOLARA',len(mesh.vertices),'vertices',sum(len(poly.vertices)-2 for poly in mesh.polygons),'triangles')
