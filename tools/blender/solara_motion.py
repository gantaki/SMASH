"""Blender 4.3, after tripo_rig.py. See art-source/characters/solara/README.md."""
import os
import sys
from math import acos, atan2, cos, degrees, exp, hypot, pi, radians, sin

import bmesh
import bpy
import numpy as np
from mathutils import Euler, Vector

root = os.path.abspath("art-source/characters/solara/build")
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=os.path.abspath(sys.argv[-1]))
sc = bpy.context.scene
sc.render.fps = 24
rig = next(o for o in sc.objects if o.type == "ARMATURE")
body = next(o for o in sc.objects if o.type == "MESH" and o.find_armature())
for o in list(sc.objects):
    if o not in (rig, body):
        bpy.data.objects.remove(o, do_unlink=True)
rig.name, body.name = "SolaraRig", "Solara"
body.data.materials[0].name = "Sunsteel"
bpy.context.view_layer.objects.active = rig
bpy.ops.object.mode_set(mode='EDIT')
bones = rig.data.edit_bones
# glTF has no bone lengths; keep the imported axes but make the sticks editable.
for b in bones:
    b.length = min(b.length, min(((c.head-b.head).length for c in b.children), default=4))
    b.length = max(0.8, b.length)
cols, rows = 5, 4
def name(i, j):
    return f"Cape{i}_{j}"

def cloth(u, t):
    # Wrap the yoke over both pauldrons. The bias folds radiate from the
    # fastening points and transition to longer flutes down the skirt.
    edge = abs(u)
    yoke = exp(-18*t)
    fall = 1-exp(-5*t)
    fold = cos(4.4*pi*u + .55*sin(6*t+u*4))
    x = u*(29+8*fall+10*t*t)
    z = 183-122*t-(1-u*u)*(3+4*t)+1.4*t*fold-2*edge*yoke
    y = 26-2*u*u+6*t+3*fall-9*u*u*fall
    y -= (16+4*edge)*yoke
    y += (1.3+2.2*t)*fold*fall
    y += 1.4*sin(51*t+7*u*u)*exp(-7*t)
    return (x, y, z)

for side in ('Left','Right'):
    arm = bones[side+'Arm']
    plate = bones.new(side+'Pauldron')
    plate.head, plate.tail = arm.head, arm.tail
    plate.parent = arm.parent

for i in range(cols):
    u = i/2-1
    for j in range(rows):
        b = bones.new(name(i,j))
        b.parent = bones[name(i,j-1)] if j else bones["Spine"]
        b.head = cloth(u,j/rows)
        b.tail = cloth(u,(j+1)/rows)
        b.align_roll(Vector((0,-1,0)))
bpy.ops.object.mode_set(mode='OBJECT')
# The uploaded rig shares weights between the pauldrons, wrists and torso.
# Use continuous regional envelopes in bind space, including across UV seams.
def smooth(lo, hi, x):
    t = min(1., max(0., (x-lo)/(hi-lo)))
    return t*t*(3-2*t)


# Long triangles span the hinge between the breastplate and upper arms.
# Give the shoulder gradient samples on both sides of the bend.
bm = bmesh.new()
bm.from_mesh(body.data)
# The source has an open patch on the left gauntlet. Through it the ink
# pass shows the back of the cuff. Weld only the wrist's UV splits, close
# the loop and sample the surrounding ivory enamel on the same atlas.
wrist = [v for v in bm.verts if v.co.x>37 and 119<v.co.z<138]
bmesh.ops.remove_doubles(bm, verts=wrist, dist=.001)
rim = [e for e in bm.edges if e.is_boundary and
       all(v.co.x>41 and 122<v.co.z<135 for v in e.verts)]
if rim:
    uv_layer = bm.loops.layers.uv.active
    atlas = next(n.image for n in body.data.materials[0].node_tree.nodes if n.type=='TEX_IMAGE')
    pixels = np.empty(atlas.size[0]*atlas.size[1]*4, dtype='f')
    atlas.pixels.foreach_get(pixels)
    pixels = pixels.reshape(atlas.size[1],atlas.size[0],4)
    def enamel(uv):
        r,g,b = pixels[int(uv.y*atlas.size[1]),int(uv.x*atlas.size[0]),:3]
        return b+g-abs(r-g)
    nearby = [face for e in rim for v in e.verts for face in v.link_faces]
    centres = [sum((l[uv_layer].uv for l in f.loops),Vector((0,0)))/len(f.loops) for f in nearby]
    swatch = max(centres,key=enamel)
    for face in bmesh.ops.holes_fill(bm,edges=rim,sides=12)['faces']:
        face.smooth = True
        for loop in face.loops:
            loop[uv_layer].uv = swatch
hinge = [e for e in bm.edges if e.calc_length()>6 and
         all(138 < v.co.z < 184 and abs(v.co.x)>6 for v in e.verts)]
bmesh.ops.subdivide_edges(bm,edges=hinge,cuts=1,use_grid_fill=True)
bmesh.ops.triangulate(bm,faces=list(bm.faces))
bm.to_mesh(body.data)
bm.free()


def bind_body():
    groups = body.vertex_groups
    joints = rig.data.bones
    for side in ("Left","Right"):
        groups.new(name=side+"Pauldron")
    for v in body.data.vertices:
        x, y, z = v.co
        side = 'Left' if x > 0 else 'Right'
        x = abs(x)
        old = {groups[w.group].name: w.weight for w in v.groups}
        weights = {}

        def put(n, w):
            if w > .001:
                weights[n] = weights.get(n, 0) + w

        # The axilla separates at 21 cm from centre, with an air gap below.
        gap = min(35, 19 + max(0, 151-z)*.35)
        overlap = 2 + 9*smooth(146, 165, z)
        arm = smooth(gap-overlap, gap+overlap, x)*smooth(190, 179, z)*smooth(80,90,z)
        # Keep the surface separation under the arms where a capsule alone
        # cannot distinguish the inside of a sleeve from the chest.
        if 142 < z < 174:
            mask = sum(w for n,w in old.items() if n.startswith(side))
            mix = smooth(142,149,z)*smooth(174,163,z)*smooth(32,21,x)
            arm += (mask-arm)*mix
        if arm:
            # Distance along the upper arm and the gauntlet, not world height.
            elbow = joints[side+'ForeArm'].head_local
            wrist = joints[side+'Hand'].head_local
            station = (v.co-elbow).dot((wrist-elbow).normalized())
            fore = smooth(-8, 7, station)
            palm = smooth(-4, 4, station-(wrist-elbow).length)
            plate = smooth(140, 167, z)
            put(side+'Pauldron', arm*(1-fore)*plate)
            put(side+'Arm', arm*(1-fore)*(1-plate))
            put(side+'ForeArm', arm*fore*(1-palm))
            hand = side+'Hand'
            # Keep Tripo's finger separation only distal to the knuckles.
            fingers = [(n,w) for n,w in old.items() if n.startswith(hand) and n!=hand
                       and (v.co-joints[n].head_local).length < 7]
            share = sum(w for n,w in fingers)
            put(hand, arm*fore*palm*max(0,1-share))
            for n,w in fingers:
                put(n, arm*fore*palm*w)

        trunk = 1-arm
        if z < 130:
            # Preserve the skirt's continuous transition between the thighs.
            # The leg gradient stops above the boot. Remove any old cross-rig
            # weights and collapse the hanging panel's spinal weights to hips.
            if z > 32:
                for n,w in old.items():
                    if z<56:
                        put(side+'Leg', trunk*w)
                    elif n in ('LeftUpLeg','RightUpLeg',side+'Leg',side+'Foot'):
                        fade = smooth(130,112,z) if n.endswith('UpLeg') else 1
                        put(n, trunk*w*fade)
                        put('Hips',trunk*w*(1-fade))
                    else:
                        put('Hips', trunk*w)
            else:
                shin = smooth(77, 55, z)
                foot = smooth(19, 9, z)
                toe = smooth(-11, -19, y)
                put(side+'UpLeg', trunk*(1-shin))
                put(side+'Leg', trunk*shin*(1-foot))
                put(side+'Foot', trunk*foot*(1-toe))
                put(side+'ToeBase', trunk*foot*toe)
        else:
            chain = [('Hips',130),('Spine02',136),('Spine01',146),
                     ('Spine',158),('Spine',179),('neck',185),('Head',191)]
            for (a,lo),(b,hi) in zip(chain,chain[1:]):
                if z<=hi:
                    alpha = smooth(lo,hi,z)
                    put(a, trunk*(1-alpha))
                    put(b, trunk*alpha)
                    break
            else:
                put('Head', trunk)
        for n in old:
            groups[n].remove([v.index])
        selected = sorted(weights.items(),key=lambda p:-p[1])[:4]
        total = sum(w for n,w in selected)
        assert total > .78, (v.index, weights)
        for n,w in selected:
            groups[n].add([v.index],w/total,'REPLACE')


bind_body()


def soften_seams():
    # Diffuse only through actual surface neighbours. Merge coincident UV
    # splits for the solve, preserving separate meshes across the arm gap.
    mesh = body.data
    co, remap = np.unique(np.round([v.co[:] for v in mesh.vertices], 4),
                          axis=0, return_inverse=True)
    remap = remap.ravel()
    groups = body.vertex_groups
    w = np.zeros((len(co), len(groups)))
    for v in mesh.vertices:
        for g in v.groups:
            w[remap[v.index],g.group] += g.weight
    w /= w.sum(1)[:,None]
    edges = remap[np.array([e.vertices[:] for e in mesh.edges])]
    i,j = np.unique(np.vstack([edges,edges[:,::-1]]),axis=0).T
    d = 1/np.maximum(.8,np.linalg.norm(co[i]-co[j],axis=1))
    d /= np.bincount(i,weights=d,minlength=len(co))[i]
    x,y,z = co.T
    # Keep facial details, hands and feet fully pinned.
    movable = ((z>135)&(z<181)) | ((z>78)&(z<131)&(abs(x)<31))
    for _ in range(10):
        avg = np.zeros_like(w)
        np.add.at(avg,i,w[j]*d[:,None])
        w[movable] = .36*w[movable]+.64*avg[movable]
    # Project any low-weight tails back to adjacent joints. Taper each
    # boundary so vertices on opposite sides still deform continuously.
    def transfer(src,dst,t):
        f = w[:,groups[src].index]*np.clip(t,0,1)
        w[:,groups[src].index] -= f
        w[:,groups[dst].index] += f

    for side,sign in (('Left',1),('Right',-1)):
        lateral = x*sign
        transfer(side+'ForeArm',side+'Arm',(z-148)/7)
        transfer(side+'Arm',side+'Pauldron',(z-158)/13)
        transfer(side+'Pauldron',side+'Arm',np.clip((150-z)/9,0,1)**2)
        transfer(side+'Arm','Spine',(16-lateral)/6)
        transfer(side+'Pauldron','Spine',(17-lateral)/10)
        transfer('neck','Spine',(lateral-11)/5)
        transfer('neck','Spine',(181-z)/5)
        transfer('Spine01','Spine',(lateral-14)/6)
        transfer('Spine',side+'Pauldron',(lateral-20)/10*np.clip((z-150)/10,0,1))
        transfer('Spine',side+'Arm',(lateral-20)/10*np.clip((160-z)/10,0,1))
        transfer(side+'UpLeg','Hips',(-lateral-4)/7)
        transfer(side+'Leg',side+'UpLeg',(z-74)/7)
    transfer('Spine02','Hips',(127-z)/7)
    transfer('Spine02','Spine01',(z-139)/8)
    transfer('Spine01','Spine',(z-149)/9)
    for v in mesh.vertices:
        idx = remap[v.index]
        if not (57 < z[idx] < 194):
            continue
        weights = w[idx]
        ids = [k for k in weights.argsort()[-4:] if weights[k]>.01]
        total = sum(weights[k] for k in ids)
        for g in [g.group for g in v.groups]:
            groups[g].remove([v.index])
        for k in ids:
            groups[int(k)].add([v.index],float(weights[k]/total),'REPLACE')


soften_seams()

# Bilinear skin weights; the first row stays on the thorax.
nx, ny = 48, 36
verts, faces, uv = [], [], []
for j in range(ny+1):
    for i in range(nx+1):
        uv.append((i/nx,1-j/ny))
        verts.append(cloth(2*i/nx-1,j/ny))
        p = len(verts)-1
        if i and j:
            faces.append((p-nx-2,p-nx-1,p,p-1))
mesh = bpy.data.meshes.new("Pleated mantle")
mesh.from_pydata(verts, [], faces)
layer = mesh.uv_layers.new()
for loop in mesh.loops:
    layer.data[loop.index].uv = uv[loop.vertex_index]
for poly in mesh.polygons:
    poly.use_smooth = True
cape = bpy.data.objects.new("Mantle",mesh)
sc.collection.objects.link(cape)
cape.parent = rig
for k,(u,v) in enumerate(uv):
    x, y = 4*u, min(3,4*(1-v)-1)
    for i in range(cols):
        for j in range(-1,rows):
            w = max(0,1-abs(x-i))*max(0,1-abs(y-j))
            if w:
                n = name(i,j) if j>=0 else "Spine"
                group = cape.vertex_groups.get(n) or cape.vertex_groups.new(name=n)
                group.add([k], w, 'ADD')
bpy.context.view_layer.objects.active = cape
solid = cape.modifiers.new('Lining','SOLIDIFY')
solid.thickness = .48
bpy.ops.object.modifier_apply(modifier=solid.name)
cape.modifiers.new("Drape","ARMATURE").object = rig
# The client supplies direct light. Paint only the recesses of the long
# flutes and the nested, sagging seams between the shoulder fastenings.
v,u = np.mgrid[0:512,0:512]/511
d = np.minimum(np.minimum(u,1-u)*.57,v)
x = 2*u-1
t = 1-v
fold = np.cos(4.4*pi*x + .55*np.sin(6*t+4*x))
valley = np.clip((-fold-.48)*2,0,1)*np.clip(t*4,0,1)
shade = np.where(valley>.8, .72, np.where(valley>.16,.87,1.0))
for depth in (.12,.235,.36):
    crease = t - .035 - depth*(1-(x/.88)**2)
    taper = np.clip(1-np.abs(x)/.88,0,1)
    shade *= np.where((crease<0)&(crease>-.052*taper),.79,1)
    shade *= np.where(np.abs(crease)<.007*taper,.64,1)
shade *= np.where((t<.045),.82,1)
rgb = np.stack([.99*shade, .55*shade**1.45, .045*shade],axis=2)
rgb[(d<.021)|((d>.032)&(d<.038))] = [1,.76,.26]
rgb[(d<.006)|((d>.021)&(d<.026))] = [.49,.18,.035]
img = bpy.data.images.new("Saffron",512,512,alpha=False)
img.pixels.foreach_set(np.dstack([rgb,np.ones_like(u)]).astype('f').ravel())
img.pack()
mat = bpy.data.materials.new("Saffron")
mat.use_nodes = True
tree = mat.node_tree
tex = tree.nodes.new('ShaderNodeTexImage')
tex.image = img
tree.links.new(tex.outputs[0],tree.nodes['Principled BSDF'].inputs[0])
mesh.materials.append(mat)

# Poses in anatomical space. Torso inclination, yaw, pelvis drop,
# then right and left arm (forward, lateral, elbow flex, horizontal sweep), grip.
ready = (3,-12,3, 4,17,34,7, 22,20,63,-17, .54)
charge = (13,0,14, 30,9,84,23, 30,9,84,-23,.21)
poses = {
    "spark": (16,[(.29,(10,-46,13,-28,66,43,-24,55,17,62,-15,1)),
                  (.5,(16,16,15,75,10,9,2,-19,29,60,0,1)),
                  (.68,(12,48,10,59,26,27,32,-30,42,12,0,.78))]),
    "gather": (18,[(.44,(-7,0,5,9,57,26,0,9,57,26,0,0)),(1,charge)]),
    "gift": (18,[(0,charge),(.27,(-8,0,3,89,12,9,6,89,12,9,-6,0)),
                 (.6,(1,0,5,36,65,14,0,36,65,14,0,0))]),
    "rise": (14,[(.14,(27,11,21,-53,23,17,0,-42,23,14,0,.9)),
                 (.47,(-12,-21,1,-32,38,52,0,146,14,9,-9,1)),
                 (.81,(32,22,24,54,13,23,8,18,41,32,0,.7))]),
    "wind": (16,[(.2,(11,0,16,57,9,81,25,57,9,81,-25,.7)),
                 (.48,(-9,23,1,29,97,23,6,29,97,23,-6,0)),
                 (.79,(23,-8,19,-19,74,18,0,-19,74,18,0,.12))]),
    "cover": (22,[(.19,(8,-27,11,19,10,99,31,68,12,22,0,.34)),
                  (.66,(13,-21,15,11,11,101,31,82,8,7,5,0))]),
    "flare": (20,[(.25,(-8,14,2,143,18,19,8,-17,33,27,0,0)),
                  (.51,(10,23,10,72,10,13,0,-14,25,35,0,0))]),
    "disc": (23,[(.28,(5,-43,12,-13,78,34,-15,36,15,54,-16,.4)),
                 (.52,(-4,21,5,94,12,12,0,-26,45,10,0,0)),
                 (.71,(10,39,9,55,12,22,43,-31,64,9,0,0))]),
    "sunburst": (36,[(.19,(23,0,22,14,11,105,22,14,11,105,-22,.95)),
                     (.39,(-13,0,4,137,17,18,0,137,17,18,0,.28)),
                     (.5,(-8,0,1,153,23,6,0,153,23,6,0,0)),
                     (.69,(6,0,11,39,78,18,0,39,78,18,0,0)),
                     (.81,(11,0,16,9,72,8,0,9,72,8,0,.12))]),
    "hit": (11,[(.26,(-23,19,12,-15,41,31,0,13,28,74,0,.92))]),
}
loops = dict(idle=72,walk=20,run=12,walkBack=24,runBack=16)
def sample(keys,t):
    for i,((a,p),(b,q)) in enumerate(zip(keys,keys[1:])):
        if a<=t<=b:
            w = (t-a)/(b-a)
            # Monotone cubic tangent through passing poses, zero at reversals.
            def tangent(k):
                if k==0 or k==len(keys)-1:
                    return np.zeros(len(p))
                ta,va = keys[k-1]
                tb,vb = keys[k]
                tc,vc = keys[k+1]
                d = (np.asarray(vb)-va)/(tb-ta)
                e = (np.asarray(vc)-vb)/(tc-tb)
                return np.divide(2*d*e,d+e,out=np.zeros_like(d),where=d*e>0)
            blend = w*w*(3-2*w)
            return (np.array(p)*(1-blend) + np.array(q)*blend +
                    (b-a)*w*(1-w)*((1-w)*tangent(i)-w*tangent(i+1)))
    return ready

def rot(x=0,y=0,z=0):
    return Euler(tuple(map(radians,(x,y,z))),'YXZ').to_quaternion()

basis = {b.name:b.matrix_local.to_quaternion() for b in rig.data.bones}
rig.animation_data_create()
def movement(clip,t):
    back = clip.endswith('Back')
    run = clip.startswith('run')
    gait = clip in loops and clip!='idle'
    phase = 2*pi*t
    breath = sin(phase)
    if gait:
        pitch = (-6 if back else 16) if run else (-3 if back else 7)
        yaw = (-11 if run else -8)*breath*(-1 if back else 1)
        drop = (14 if run else 11)+(3 if run else -5)*cos(2*phase)
        grip = .8 if run else .41
    else:
        keys = poses.get(clip,(0,[]))[1].copy()
        if not keys or keys[0][0]>0:
            keys.insert(0,(0,ready))
        if keys[-1][0]<1:
            keys.append((1,ready))
        pitch,yaw,drop,*arms,grip = sample(keys,t)
        if clip=='idle':
            pitch += 2*breath
            yaw += 4*sin(phase+.3)
            drop += 1.1*breath
    q = {}
    for b in ('Spine02','Spine01','Spine'):
        q[b] = rot(pitch/3,0,yaw/3)
    q["Head"] = rot(-pitch*.72,0,-yaw*.77)
    for s,side in [(-1,'Right'),(1,'Left')]:
        if gait:
            swing = s*breath*(-1 if back else 1)
            reach,spread,bend,sweep = (4+swing*36,18,75+16*sin(phase-.45)*s*(-1 if back else 1),-s*11) if run else (5+swing*21,17,28+9*sin(phase-.45)*s*(-1 if back else 1),-s*8)
        else:
            reach,spread,bend,sweep = arms[:4] if s<0 else arms[4:]
            if clip=='idle':
                reach += 3*breath
                bend += 4*sin(phase+.8*s)
        # Construct each limb from the measured shoulder, elbow and wrist.
        # Neutral palms face each other. Rotate about the humerus to set the
        # elbow plane, then hinge the forearm and curl digits into the palm.
        upper, lower, hand = (side+n for n in ('Arm','ForeArm','Hand'))
        def bind_axis(a, b):
            axis = rig.data.bones[b].head_local-rig.data.bones[a].head_local
            return Vector((0,0,-1)).rotation_difference(axis.normalized())
        arm_bind = bind_axis(upper, lower)
        fore_bind = bind_axis(lower, hand)
        hand_bind = bind_axis(hand, hand+'Middle1')
        lift = min(1, max(0, (reach+spread-36)/104))
        clavicle = rot(0,-s*13*lift,s*min(8,reach*.1))
        q[side+'Shoulder'] = clavicle
        # Abduction opens the elbow outwards, flexion brings the palm back in.
        sweep = sweep*.68
        if gait:
            sweep = -s*(8 if run else 4)
        twist = s*(-12+min(34,spread*.38) + min(44,max(0,reach-83)*.8))
        aim = rot(z=sweep) @ rot(x=-reach) @ rot(y=-s*spread) @ rot(z=twist)
        fore = aim @ rot(x=-bend)
        roll = s*(4 if gait else 3)
        if clip in ('gift','cover','flare','wind','sunburst'):
            roll += s*min(49, max(0,reach-25)*.82+max(0,spread-24)*.45)
        fore = fore @ rot(z=roll*.67)
        wrist = fore @ rot(0,0,roll*.33) @ rot(-5*(1-grip),s*3)
        q[upper] = clavicle.inverted() @ aim @ arm_bind.inverted()
        q[side+'Pauldron'] = rot(-reach*.11,-s*(17*lift+spread*.22),sweep*.16).slerp(q[upper],.22)
        q[lower] = arm_bind @ aim.inverted() @ fore @ fore_bind.inverted()
        q[hand] = fore_bind @ fore.inverted() @ wrist @ hand_bind.inverted()
        for digit in ('Index','Middle','Ring','Pinky'):
            for k in (1,2,3):
                axis = bind_axis(hand+digit+str(k),hand+digit+str(k+1))
                q[hand+digit+str(k)] = axis @ rot(y=s*grip*(48 if k==1 else 57)) @ axis.inverted()
        q[hand+'Thumb1'] = hand_bind @ rot(x=-12*grip,y=-s*13*grip) @ hand_bind.inverted()
        # Solve sagittal two-link IK with constant horizontal speed through stance.
        dy, lift, toe = 0,0,0
        if gait:
            duty = .29 if run else .54
            speed = {'walk':2.34,'run':6.94,'walkBack':1.82,'runBack':4.85}[clip]
            span = speed*100*loops[clip]/24*duty
            f = (t+(.5 if s<0 else 0)+duty/2)%1
            if f<duty:
                dy = span*(f/duty-.5)
            else:
                w = (f-duty)/(1-duty)
                dy = span*(.5*cos(pi*w)+.07*sin(2*pi*w))
                lift = (43 if run else 18)*sin(pi*w)**2
                toe = (37 if run else 21)*sin(pi*w)**2*(1-w)
            if back:
                dy = -dy
        elif clip == "wind":
            jump = sin(pi*min(1,max(0,(t-.12)/.68)))**2
            lift = jump*(33 if s<0 else 19)
            dy = jump*(12 if s<0 else 51)
            toe = 39*jump
        elif clip == "rise":
            jump = sin(pi*min(1,max(0,(t-.15)/.61)))**2
            lift = jump*(51 if s==1 else 26)
            dy = jump*(-35 if s==1 else 42)
            toe = 32*jump
        z = 101.4-drop-lift
        y = dy+2.6
        distance = min(101.35,hypot(y,z))
        alpha = atan2(y,z)-acos((49**2+distance**2-52.4**2)/(98*distance))
        knee = acos((distance**2-49**2-52.4**2)/(98*52.4))
        thigh = degrees(alpha)+1
        shin = degrees(knee)-5
        q[side+'UpLeg'] = rot(thigh,s*(4 if gait else 0))
        q[side+'Leg'] = rot(shin)
        q[side+'Foot'] = rot(-thigh-shin+toe)
    offset = Vector((2.4*cos(phase) if gait else -yaw*.12,-pitch*.15,-drop))
    return q,offset,pitch,yaw

# Damped torsional springs, integrated at 120 Hz. Pre-roll cyclic actions.
def animate(clip,length):
    action = bpy.data.actions.new(clip)
    action.use_fake_user = True
    rig.animation_data.action = action
    action.use_frame_range = True
    action.frame_start,action.frame_end = 0,length
    prev = {}
    state = {}
    cycle = clip in loops
    for f in range(-length*3 if cycle else -24,length+1):
        t = (f%length if cycle else max(0,f))/length
        q,offset,pitch,yaw = movement(clip,t)
        for i in range(cols):
            u = i/2-1
            parent = 0
            for j in range(rows):
                n = name(i,j)
                flutter = sin(2*pi*t-j*.6+u)*(.45+1.3*j)
                flow = {'run':32,'runBack':14,'walk':10,'walkBack':8}.get(clip,0)
                if clip in ('rise','wind','sunburst'):
                    flow += 29*sin(pi*t)**2
                goal = max(1,2+abs(yaw)*.16-pitch*.74+flow*(.48+.18*j)+flutter+abs(u)*1.4)
                x,velocity = state.get(n,(goal,0))
                freq = 25-4*j
                for _ in range(5):
                    velocity += ((goal-x)*freq**2-1.48*freq*velocity)/120
                    x += velocity/120
                state[n] = x,velocity
                q[n] = rot(x-parent, .08*yaw+flutter*.4, .04*yaw)
                parent = x
        if f<0:
            continue
        for n,delta in q.items():
            b = rig.pose.bones[n]
            key = basis[n].inverted() @ delta @ basis[n]
            if n in prev and key.dot(prev[n])<0:
                key.negate()
            prev[n] = key
            b.rotation_quaternion = key
            b.keyframe_insert('rotation_quaternion',frame=f,group=n)
        b = rig.pose.bones["Hips"]
        b.location = basis["Hips"].inverted() @ offset
        b.keyframe_insert('location',frame=f,group="Hips")

for clip,length in loops.items():
    animate(clip,length)
for clip,(length,_) in poses.items():
    animate(clip,length)

# Uniform frame keys keep glTF tracks linear for the runtime mixer.
for action in bpy.data.actions:
    for curve in action.fcurves:
        for point in curve.keyframe_points:
            point.interpolation = "LINEAR"

rig.animation_data.action = bpy.data.actions["idle"]
sc.frame_start,sc.frame_end = 0,71
sc.frame_set(0)
bpy.context.view_layer.objects.active = rig
bpy.context.preferences.filepaths.save_version = 0
bpy.ops.file.pack_all()
bpy.ops.wm.save_as_mainfile(filepath=root+"/solara.blend")
bpy.ops.export_scene.gltf(filepath=root+"/solara.glb",export_format='GLB',export_animation_mode='ACTIONS',
    export_animations=True,export_force_sampling=False,export_optimize_animation_size=True,
    export_image_format='JPEG',export_jpeg_quality=92)
