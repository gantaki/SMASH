"""Efua's temporary rig from the second-round B drawing, in centimetres (left, forward, up).
blender -b --factory-startup -P tools/blender/efua_rig.py -- /tmp/efua.glb
Feed this rest pose to key_clips.py efua. One skin, one colour atlas.
"""
import bpy
import bmesh
import sys
from math import sin, cos, pi
from mathutils import Vector

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene


def xyz(p):
    x, f, z = p
    return Vector((x, -f, z)) * .01


def obj(name, data):
    o = bpy.data.objects.new(name, data)
    scene.collection.objects.link(o)
    return o


arm = bpy.data.armatures.new("Efua")
rig = obj("Armature", arm)
bpy.context.view_layer.objects.active = rig
bpy.ops.object.mode_set(mode="EDIT")


def bone(name, a, b, parent=None):
    joint = arm.edit_bones.new(name)
    joint.head, joint.tail = xyz(a), xyz(b)
    if parent:
        joint.parent = arm.edit_bones[parent]
    return name


# A palette texture lets the standard toon material draw the whole figure in one pass.
skin, light, ink, ebony, wood, ivory, gold, sea, blue, cyan, shadow, pearl = range(12)
palette = ["393451", "655a73", "100f1c", "211c32", "725042", "fff4ca",
           "ffca16", "13ced1", "0a647f", "62ffef", "10334b", "cfb88c"]
verts, faces, colors, weights = [], [], [], []


def vertex(p, w):
    weights.append({w: 1} if isinstance(w, str) else w)
    verts.append(xyz(p))
    return len(verts) - 1


def face(ids, col):
    faces.append(ids)
    colors.append(col)


def bridge(a, b, col):
    for j in range(len(a)):
        face([a[j-1], a[j], b[j], b[j-1]], col(j) if callable(col) else col)


def loft(rows, col, n=12):
    # Horizontal ellipses with one set of bone weights per ring.
    prev = None
    for x, f, z, rx, rf, w in rows:
        ring = [vertex((x + rx*sin(2*pi*j/n), f + rf*cos(2*pi*j/n), z), w) for j in range(n)]
        if prev is None:
            face(ring, col)
        else:
            bridge(prev, ring, col)
        prev = ring
    face(ring[::-1], col)


def oval(p, r, w, col, n=8, rows=4):
    x, f, z = p
    a, b, c = r
    loft([(x, f, z-c*cos(t), a*sin(t), b*sin(t), w)
          for t in [.07+(pi-.14)*i/rows for i in range(rows+1)]], col, n)


def tube(a, b, r, end, w, col, n=7):
    a, b = Vector(a), Vector(b)
    d = (b-a).normalized()
    u = d.orthogonal().normalized()
    v = d.cross(u)
    offsets = [u*cos(2*pi*i/n)+v*sin(2*pi*i/n) for i in range(n)]
    lo = [vertex(a+r*k, w) for k in offsets]
    hi = [vertex(b+end*k, w) for k in offsets]
    bridge(lo, hi, col)
    face(lo[::-1], col)
    face(hi, col)


def mask(w, origin, size, carried=False):
    # Facing outwards in the left palm, smaller pendants at the waist.
    def at(x, f, z):
        local = (z, -f, -x) if carried else (x, f, z)
        return Vector(origin) + Vector(local)*size

    def part(pos, r, col):
        a, b, c = r
        oval(at(*pos), Vector((c,b,a) if carried else r)*size, w, col, 8, 3)

    part((0,0,0), (11,5,16), wood)
    part((0,1,-4), (9,5,12), ebony)
    for s in (-1,1):
        tube(at(s*1.5,6,1), at(s*8,4.5,4), 1.4*size, .5*size, w, cyan if carried else ivory, 5)
        if carried:
            part((s*4,4,10), (1.6,1.5,2.5), ivory)
    tube(at(0,5,4), at(0,7,-6), .8*size, 2*size, w, wood, 4)
    part((0,5,7), (1.8,1.4,3), gold)


hips = bone("Hips", (0,0,122), (0,0,132))
waist = bone("Spine02", (0,0,132), (0,0,145), hips)
ribs = bone("Spine01", (0,0,145), (0,0,159), waist)
chest = bone("Spine", (0,0,159), (0,0,179), ribs)
neck = bone("neck", (0,0,179), (0,0,196), chest)
head = bone("Head", (0,0,196), (0,0,231), neck)
bone("head_end", (0,0,231), (0,0,236), head)
bone("headfront", (0,16,213), (0,20,213), head)
loft([(0,0,114,20,15,hips), (0,0,129,16,12,hips), (0,0,140,13,10,waist),
      (0,0,153,18,13,ribs), (0,1,165,21,15,chest), (0,0,175,27,12,chest),
      (0,0,181,19,9,chest), (0,0,183,7,7,neck), (0,0,197,5,6,neck),
      (0,1,201,7,8,head)], skin)
# Scalloped cowrie cuirass.
loft([(0,1,149,17,13,ribs), (0,2,157,21,15,chest), (0,2,166,22,16,chest),
      (0,1,170,19,13,chest)], ebony)
for row in range(4):
    for j in range(-5,6):
        a = .27*(j+.5*(row%2))
        oval(((19+row)*sin(a), 2+(14+row)*cos(a), 151+row*5+2*cos(5*a)),
             (1.8,1.8,3), chest if row else ribs, ivory if row%2 else pearl, 5, 2)
for z in (185,188,191):
    tube((0,0,z), (0,0,z+1.4), 7.2, 7.2, neck, gold if z==188 else ivory, 12)

# Long wrapped skirt. The split hem mixes in the thigh on each side.
def hem(t):
    return 29 + 9*sin(3*t) + 25*max(0,cos(t-.38))**18 + 4*cos(16*t)


def skirt(t, h):
    z = 127*(1-h) + h*hem(t)
    r = 18 + 23*h + 3*sin(pi*h) + h*2*cos(8*t)
    # Carry the folds over each knee with the near leg. The middle pleat
    # bridges the two legs and the cloth below the knees follows the shins.
    side = "Left" if sin(t)>0 else "Right"
    far = "Right" if side=="Left" else "Left"
    near = .5 + min(.5, abs(sin(t))*1.4)
    k = min(1, max(0, (122-z)/29))
    shin = k*max(0,min(1,(73-z)/26))
    return vertex((r*sin(t), r*.86*cos(t), z), {
        hips:1-k, side+"UpLeg":near*(k-shin), side+"Leg":near*shin, far+"UpLeg":(1-near)*k})


prev = None
for row, h in enumerate([0,.04,.08,.13,.2,.46,.51,.72,.78,.88,.93,1]):
    ring = [skirt(2*pi*j/32, h+(.04*(-1)**j if row in (5,6,7,8,9,10) else 0)) for j in range(32)]
    if prev:
        bridge(prev, ring, lambda j: ebony if row==2 else gold if row in (3,6,10) or j in (2,3)
               else blue if row==8 or j%4==0 else sea)
    prev = ring

# Angular chin, cheekbones and sharply swept white lids.
loft([(0,9,194,5,5,head), (0,6,200,11,10,head), (0,3,211,16,14,head),
      (0,2,222,15,14,head), (0,0,229,11,11,head)], skin, 16)
oval((0,-3,217), (17,17,19), head, ink, 16, 7)
oval((0,-3,237), (11,11,10), head, ebony, 12, 5)
tube((0,-3,231),(0,-3,234),11,11,head,gold,14)
tube((0,17,215),(0,18,205),.9,2.6,head,light,5)
oval((0,16,201),(4,.9,1.25),head,ink)
oval((0,16,219),(1.6,1,3),head,gold)
for s, side in [(-1,"Right"), (1,"Left")]:
    tube((s*2,17,212),(s*16,10,215),2.6,.45,head,ink,6)
    tube((s*3,17.9,212),(s*12,14,214),1.25,.5,head,ivory,6)
    tube((s*2,16.6,215),(s*13,12,219),1.5,.28,head,ink,5)
    oval((s*16,0,208),(2,2,4),head,skin)
    oval((s*16,1,202),(1.8,1.4,3.7),head,gold,6,3)
    for j in range(3):
        tube((s*(8+j*4),16-3*j,123), (s*(9+j*7),21-j*3,112-j*5), .85,.85,hips,ebony,5)
        mask(hips, (s*(9+j*7),21-j*3,112-j*5), .59)
    hip, knee, ankle = (s*12,0,119), (s*16,5,65), (s*19,0,9)
    thigh = bone(side+"UpLeg",hip,knee,hips)
    shin = bone(side+"Leg",knee,ankle,thigh)
    foot = bone(side+"Foot",ankle,(s*19,13,4),shin)
    toe = bone(side+"ToeBase",(s*19,13,4),(s*19,21,4),foot)
    tube(hip,knee,10,7,thigh,skin)
    tube(knee,ankle,7,4.7,shin,skin)
    loft([(s*19,6,0,7,14,foot),(s*19,6,4,7.5,15,foot),(s*19,1,11,5,7,foot)],skin,10)
    tube((s*19,0,11),(s*19,0,14),5.6,5.6,shin,gold)
    sh, el, wr = (s*25,0,175), (s*64,0,175), (s*101,0,175)
    shoulder = bone(side+"Shoulder",(s*6,0,175),sh,chest)
    upper = bone(side+"Arm",sh,el,shoulder)
    lower = bone(side+"ForeArm",el,wr,upper)
    hand = bone(side+"Hand",wr,(s*112,0,175),lower)
    oval(sh,(8,8,8),upper,skin)
    tube(sh,el,7,5,upper,skin,10)
    oval(el,(5,5,5),lower,skin)
    tube(el,wr,5.6,3.6,lower,skin,10)
    for k in (39,90,94,98):
        r = 7.4 if k<50 else 4.9
        tube((s*k,0,175),(s*(k+2.5),0,175),r,r,upper if k<50 else lower,gold if k!=94 else ivory,10)
    oval((s*107,0,175),(8,6,3.6),hand,skin)
    for i, name in enumerate(("Index","Middle","Ring","Pinky","Thumb")):
        parent = hand
        p = Vector((s*112,(1.5-i)*2.85,175)) if i<4 else Vector((s*104,4,174))
        step = Vector((s*[4.4,4.9,4.4,3.9,3.2][i],(.53*(1.5-i) if i<4 else 2.4),-.15))
        for j in range(4):
            parent = bone(hand+name+str(j+1),p,p+step,parent)
            tube(p-.08*step,p+step,1.48-.16*j,.08 if j==3 else 1.36-.16*j,parent,skin if j!=3 else ink,5)
            p += step
    if s==1:
        prop = bone("SpiritMask",(115,0,163),(126,0,163),hand)
        mask(prop,(116,0,163),1,True)
    # Three pairs of plaits per side. Each pair shares a chain, the cowries follow the last link.
    for k in range(3):
        def path(t):
            return Vector((s*(6+4*k+(6+10*k)*t+3*sin(4*t)), -10-13*t-12*sin(2.3*t)-k, 213-(106-8*k)*t))
        links = []
        for j in range(3):
            links.append(bone(f"Braid{side[0]}{k}_{j}",path(j/3),path((j+1)/3),head if j==0 else links[-1]))
        for strand in (-1,1):
            for j in range(19):
                t = j/18
                p = path(t) + Vector((strand*(1+2*t),strand*1.6, strand*4*t))
                a = min(1,int(t*3))
                mix = min(1,t*3-a)
                w = {links[a]:1-mix, links[a+1]:mix}
                ring = [vertex(p+Vector((1.68*sin(j+u*pi/2),1.68*cos(j+u*pi/2),0)),w) for u in range(4)]
                if j:
                    bridge(prev,ring,ebony if j%2 else ink)
                prev = ring
            oval(p,(2.1,2.1,3.9),links[-1],gold if strand==1 else ivory,6,3)
            tube(p-Vector((0,0,3)),p-Vector((0,0,10)),1.7,.1,links[-1],ink,5)

# Ebony halo behind the roots, alternating long and short points.
def ray(t,r):
    return (r*sin(t),-23,216+r*cos(t))


for i in range(24):
    t = i*pi/12
    tube(ray(t,29),ray(t+pi/12,29),1.5,1.5,head,ebony,6)
    if i<=8 or i>=16:
        tube(ray(t,15),ray(t,43 if i%2 else 55),2.4,.15,head,ink,5)
        oval(ray(t,29),(1.9,1.9,1.9),head,gold,5,2)

bpy.ops.object.mode_set(mode="OBJECT")
mesh = bpy.data.meshes.new("Efua")
mesh.from_pydata(verts, [], faces)
body = obj("Efua", mesh)
body.parent = rig
body.modifiers.new("Skin", "ARMATURE").object = rig
groups = {b.name: body.vertex_groups.new(name=b.name) for b in arm.bones}
for i, w in enumerate(weights):
    for name, value in w.items():
        if value > 0:
            groups[name].add([i],value,"REPLACE")
uv = mesh.uv_layers.new()
for poly, color in zip(mesh.polygons, colors):
    for index in poly.loop_indices:
        uv.data[index].uv = ((color%4+.5)/4,(color//4+.5)/4)
bm = bmesh.new()
bm.from_mesh(mesh)
bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
bm.to_mesh(mesh)
bm.free()
mat = bpy.data.materials.new("Ebony and cowrie")
mat.use_nodes = True
tex = mat.node_tree.nodes.new("ShaderNodeTexImage")
image = bpy.data.images.new("Efua palette", 128, 128)
rgb = [tuple(int(c[i:i+2],16)/255 for i in (0,2,4))+(1,) for c in palette]
image.pixels = [v for y in range(128) for x in range(128) for v in rgb[(x//32+4*(y//32))%len(rgb)]]
image.pack()
tex.image = image
mat.node_tree.links.new(tex.outputs["Color"],mat.node_tree.nodes["Principled BSDF"].inputs["Base Color"])
mesh.materials.append(mat)
print("Efua", len(arm.bones), "bones", sum(len(p.vertices)-2 for p in mesh.polygons), "triangles")
bpy.ops.export_scene.gltf(filepath=sys.argv[-1],export_format="GLB",export_animations=False,export_skins=True)
