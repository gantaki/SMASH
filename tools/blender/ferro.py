"""Build Ferro from rigid shells. Blender 4.3, see tools/ferro/README.md.
Design coordinates in cm: x to character left, depth towards viewer, z up.
"""
import bpy, bmesh, math, sys
from pathlib import Path
from math import sin, cos, pi, radians
from mathutils import Vector, Matrix, Euler

dest = Path(sys.argv[sys.argv.index("--")+1]).resolve()
dest.mkdir(exist_ok=True, parents=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.fps = 30
scene.render.film_transparent = True
scene.render.engine='CYCLES'
scene.cycles.samples=16
scene.cycles.use_denoising=False
scene.view_settings.view_transform = 'Standard'
bpy.context.preferences.filepaths.save_version = 0
V = Vector
def xyz(p):
    x,d,z = p
    return V((x,-d,z))/100
def obj(name, data):
    o = bpy.data.objects.new(name, data)
    scene.collection.objects.link(o)
    return o
arm = bpy.data.armatures.new('Flux suspension')
rig = obj('Ferro',arm)
arm.display_type='STICK'
bpy.context.view_layer.objects.active=rig
rig.select_set(True)
bpy.ops.object.mode_set(mode='EDIT')
anchors={}
def bone(name,p,parent=None):
    b=arm.edit_bones.new(name)
    anchors[name]=V(p)
    b.head=xyz(p)
    b.tail=b.head+V((0,.045,0))
    if parent: b.parent=arm.edit_bones[parent]

bone('Hips',(0,0,98))
bone('Spine02',(0,0,105),'Hips')
bone('Spine01',(0,0,118),'Spine02')
bone('Spine',(0,0,145),'Spine01')
bone('neck',(0,0,166),'Spine')
bone('Head',(0,1,185),'neck')
bone('head_end',(0,1,202),'Head')
bone('Core',(0,6,131),'Spine')
sides=[(-1,'Right'),(1,'Left')]
for s,h in sides:
    for chain,parent in [
        ([('UpLeg',13,0,97),('Leg',17,0,65),('Foot',18,-2,32),('ToeBase',18,-3,15)],'Hips'),
        ([('Shoulder',21,0,164),('Arm',37,0,156),('ForeArm',47,1,126),('Hand',47,1,100)],'Spine')]:
        for k,x,y,z in chain:
            bone(h+k,(s*x,y,z),parent)
            parent=h+k
    bone(h+'Rib',(s*17,1,132),'Spine')
    bone(h+'Grip',(s*47,2,89),h+'Hand')
for i,c in enumerate([(-40,-18,189),(0,-24,210),(40,-18,189)]):
    bone('Disc'+str(i),c,'Spine')
bpy.ops.object.mode_set(mode='OBJECT')

# Single color attribute for the metalwork. Core, seams and field are emissive.
ink='181624'; iron='454152'; edge='817989'; slate='333040'
copper='DF692F'; amber='FFAA59'; bronze='873622'; cream='FFE1AF'; pearl='FFEFCE'
def linear(hexcode):
    return tuple(((int(hexcode[i:i+2],16)/255+.055)/1.055)**2.4 for i in [0,2,4])+(1,)
def mat(name,color=None,power=0):
    m=bpy.data.materials.new(name)
    m.use_nodes=True
    tree=m.node_tree
    bsdf=tree.nodes.get('Principled BSDF')
    if color:
        bsdf.inputs['Base Color'].default_value=linear(color)
        bsdf.inputs['Emission Color'].default_value=linear(color)
        bsdf.inputs['Emission Strength'].default_value=power
    else:
        vc=tree.nodes.new('ShaderNodeVertexColor')
        vc.layer_name='Enamel'
        tree.links.new(vc.outputs['Color'],bsdf.inputs['Base Color'])
        bsdf.inputs['Metallic'].default_value=.37
        bsdf.inputs['Roughness'].default_value=.38
    return m
mats=[mat('Forge'),mat('Ion','0BFFEE',2.3),mat('Lodestone','04EDDD',2.0),mat('Flux','07EADA',1.6)]
vs=[]; faces=[]; cols=[]; weights=[]
def add(points,polys,colors,joint,mi=0):
    base=len(vs)
    vs.extend(xyz(p) for p in points)
    if isinstance(joint,str): weights.extend([{joint:1}]*len(points))
    else: weights.extend(joint)
    for n,inds in enumerate(polys):
        faces.append([base+i for i in inds])
        cols.append((colors[n%len(colors)] if type(colors)==list else colors,mi))

def loft(rows,joint,color,mi=0,closed=False):
    n=len(rows[0])
    polys=[]; colors=[]
    for j in range(len(rows) if closed else len(rows)-1):
        c=color[j%len(color)] if type(color)==list else color
        for i in range(n):
            k=(i+1)%n
            a=j*n; b=(j+1)%len(rows)*n
            polys.append([a+i,a+k,b+k,b+i])
            colors.append(c[i%len(c)] if type(c)==list else c)
    if not closed:
        polys.extend([list(range(n)),list(range(len(rows)*n-n,len(rows)*n))])
        colors.extend([colors[0],colors[-1]])
    add(sum(rows,[]),polys,colors,joint,mi)

def tube(a,b,r1,r2,joint,col,n=8,mi=0):
    a,b=V(a),V(b)
    axis=(b-a).normalized()
    u=axis.orthogonal().normalized()
    v=axis.cross(u)
    loft([[p+r*(cos(i*2*pi/n)*u+sin(i*2*pi/n)*v) for i in range(n)] for p,r in [(a,r1),(b,r2)]],joint,col,mi)

def shell(outline,peak,depth,joint,col,trim,side=slate):
    # Folded convex armor piece with raised ridge, chamfered perimeter and a finished back.
    a=[V(p) for p in outline]
    mid=sum(a,V((0,0,0)))/len(a)
    front=V(peak)
    d=V((0,depth,0))
    rows=[[p.lerp(mid,.12)-d for p in a],[p-V((0,.8,0)) for p in a],
          [p.lerp(front,.105) for p in a]]
    N=len(a); points=sum(rows,[])+[front,mid-d*1.4]
    f=[];c=[]
    for i in range(N):
        k=(i+1)%N
        f.extend([[i,k,k+N,i+N],[i+N,k+N,k+2*N,i+2*N],[i+2*N,k+2*N,3*N],[k,i,3*N+1]])
        c.extend([side,trim,col[i%len(col)] if type(col)==list else col,side])
    add(points,f,c,joint)

def ring(joint,angle,tilt):
    p=anchors[joint]
    rot=Euler((radians(tilt),radians(angle),0)).to_matrix()
    # Lathed chamfers and recessed luminous race. The topology closes at the inner lip.
    profile=[(7.7,-2,ink),(7.7,2,bronze),(8.5,2.9,amber),(9.2,2.9,slate),
             (12.8,2.9,ink),(13,2.7,'light'),(14,2.7,ink),(14.3,2.9,iron),
             (16.2,2.9,amber),(17,2,copper),(17,-2,bronze),(16.2,-2.9,iron),
             (14.3,-2.9,'light'),(13,-2.9,slate),(8.5,-2.9,bronze)]
    n=48; f=[];rows=[]
    for j,(r,z,c) in enumerate(profile):
        rows.append([p+rot@V((r*cos(i*2*pi/n),z,r*sin(i*2*pi/n))) for i in range(n)])
        for i in range(n):
            k=(i+1)%n; u=n*j; v=n*((j+1)%len(profile))
            f.append([u+i,u+k,v+k,v+i])
    add(sum(rows,[]),f,[cream if c=='light' else c for r,z,c in profile for _ in range(n)],joint)
    for j,(_,_,c) in enumerate(profile):
        if c=='light':
            for i in range(n): cols[len(cols)-len(f)+n*j+i]=(pearl,1)
for i in range(3): ring('Disc'+str(i),[28,0,-28][i],[-24,-61,-24][i])

# Mask: hollow-looking eye band between two differently folded metal shells.
def mask(z,w,front,back,peak):
    return [(0,front,z+peak),(.77*w,front*.62,z+peak*.22),(w,0,z),
            (.75*w,-back*.73,z),(0,-back,z),(-.75*w,-back*.73,z),(-w,0,z),(-.77*w,front*.62,z+peak*.22)]
loft([mask(175,1,11,0,-6),mask(183,11.5,15,10,-6),mask(190,13,15,11,-8),
      mask(195,11,12,10,-4),mask(200,4,5,4,0)],'Head',[slate,iron,ink,slate])
loft([mask(189,13,16,12,-8),mask(194,13.5,15,13,-9),mask(200,8,8,10,-4),mask(207,.3,1,.4,0)],
     'Head',[ink,iron,[iron,edge,iron,slate,iron,slate,iron,'686275']])
# Plated jaw and eye aperture
for s,h in sides:
    def plate(points,peak,d,b,c,t,side=slate):
        shell([(s*x,y,z) for x,y,z in points],(s*peak[0],peak[1],peak[2]),d,b,c,t,side)
    plate([(0,16,177),(10,10,183),(12,4,185),(10,4,177),(0,12,168)],(5,15.3,178),4,'Head',[iron,edge,slate,iron,'625869'],slate)
    plate([(0,17.6,185),(11.5,11.5,194),(14,2,198),(0,1,207)],(5,12.6,196),3,'Head',[slate,iron,'686377',iron],edge)
    for z,d,c,mi in [(0,0,ink,0),(0,1,pearl,1)]:
        a=2.6 if not mi else 1.05
        add([(0,16+d,179.5-a),(10.7*s,10.9+d,186.9-a*.28),
             (10.7*s,10.9+d,186.9+a*.32),(0,16+d,179.5+a)],[[0,1,2,3]],c,'Head',mi)
    for x,y,r,t,c in [(12,14,6.4,5.9,bronze),(14,15,5.9,5.4,amber),(15,15.6,4.6,4.6,copper),(15.6,16,2.6,2.6,slate)]:
        tube((s*x,0,187),(s*y,0,187),r,t,'Head',c,20)
    # Swept mantle and pauldron. Collar rises behind the jaw.
    plate([(2,10,157),(12,2,174),(31,-6,177),(24,-2,160),(11,9,153)],(16,7,166),7,'Spine', [copper,bronze,copper,'AD4325'],amber,bronze)
    plate([(0,14,157),(28,6,169),(48,1,165),(27,11,157),(0,14,145)],(20,17,158),15,'Spine',[copper,'F38240',copper,bronze,'C55025'],amber,bronze)
    plate([(25,8,157),(48,1,165),(39,3,145),(33,7,150)],(37,12,157),13,h+'Shoulder',[iron,slate,iron,ink],copper)
    plate([(3,14,153),(24,12,160),(0,14,149)],(7,16,153),3,'Spine',bronze,copper)
    # Two independent rib hooks, open in the middle.
    r=h+'Rib'
    plate([(8,6,146),(15,3,148),(26,1,137),(19,6,132),(15,6,137)],(19,10,140),11,r,[iron,edge,iron,slate,iron],edge)
    plate([(16,5,136),(26,1,137),(21,3,123),(9,6,112),(14,6,126)],(20,10,129),11,r,[slate,iron,'585568',slate,iron],ink)
    tube((15*s,5,138),(10*s,5,144),.58,.25,r,pearl,6,1)
    tube((15*s,5,125),(10*s,6,115),.53,.1,r,pearl,6,1)
    # Downward-pointing skirt tassets and floating greaves
    plate([(0,10,105),(18,1,111),(14,5,100),(0,11,93)],(7,14,102),14,'Spine02',iron,copper)
    thigh=h+'UpLeg'
    plate([(2,8,93),(18,3,101),(25,1,85),(12,8,68)],(15,14,87),15,thigh,[iron,'696274',iron,slate],copper)
    plate([(5,9,91),(14,13,86),(12,9,72)],(10,13,85),3,thigh,slate,iron)
    shin=h+'Leg'
    plate([(8,1,64),(17,6,58),(24,1,65),(23,1,48),(18,0,13),(11,2,47)],(17,10,45),10,shin,[slate,iron,edge,iron,slate,iron],ink)
    plate([(10,3,52),(17,10.7,46),(23,3,52),(21,4,45),(17,10,40),(12,4,45)],(17,12,44),5,shin,copper,amber,bronze)
    plate([(12,1,65),(17,2,69),(22,1,65),(17,5,60)],(17,7,65),9,shin,iron,edge)
    tube((17*s,6,60),(17*s,6,58),1.6,.4,shin,pearl,7,1)
    # Faceted suspended vambrace, gold seams and tapered rear spur.
    b=h+'ForeArm'
    plate([(47,4,134),(56,1,119),(53,1,101),(47,6,98),(41,1,101),(38,1,119)],(47,11,115),12,b,iron,bronze)
    plate([(38,2,119),(47,10,112),(56,2,119),(53,3,103),(47,7,99),(41,3,103)],(47,12,106),10,b,[cream,pearl,cream,'DEB98D',cream,cream],amber,cream)
    plate([(38,2,121),(47,8,128),(56,2,121),(55,5,115),(47,12,109),(39,5,115)],(47,13,118),11,b,[copper,amber,copper,bronze,copper,copper],amber,bronze)
    plate([(41,5,123),(47,2,134),(53,5,123),(47,13.4,114)],(47,12,122),8,b,iron,slate)
    # Enamel on the dorsal face reads when the palm lifts.
    plate([(39,-9,117),(47,-13,122),(55,-9,117),(52,-7,102),(47,-8,100),(42,-7,102)],(47,-17,111),-4,b,[cream,pearl,cream,'DEB98D',cream,cream],copper,cream)
    plate([(41,-12,118),(47,-16,124),(53,-12,118),(47,-18,111)],(47,-19,118),-3,b,copper,amber,bronze)
    tube((s*47,1,103),(s*47,1,98),6.7,6.2,b,copper,10)
    tube((s*47,1,98),(s*47,1,96),5.2,5,h+'Hand',slate,10)
    # Palm, opposed thumb, and four linked three-facet claws.
    hand=h+'Hand'
    plate([(41,2,96),(52,2,97),(54,3,89),(41,3,88)],(47,6,92),6,hand,iron,slate)
    def digit(pts,radii,name):
        q=[V((s*x,y,z)) for x,y,z in pts]
        for i,(a,e) in enumerate(zip(q,q[1:])):
            delta=e-a
            tube(a,e-delta*.09,radii[i],radii[i+1],name,iron if i<2 else edge,6)
            if i<2: tube(e-delta*.14,e+delta*.055,radii[i+1]*.8,radii[i+1]*.8,name,ink,6)
    digit([(42,2,94),(38,5,91),(37,10,90),(38,13,92)],[2.6,2.1,1.8,.16],hand)
    for i in range(4):
        x=42+i*3.45
        dz=[0,-1,.1,2][i]; a=(i-1.5)*.85
        digit([(x,1,90),(x+a,2,84+dz),(x+a*1.5,5,80+dz),(x+a,10,79+dz)],[1.85,1.63,1.36,.13],h+'Grip')

# Independently weighted procedural core.
center=anchors['Core']
lon=36; lat=22
verts=[center+V((0,0,-10.5))]
for j in range(1,lat):
    a=pi*(j/lat-.5)
    verts += [center+10.5*V((cos(a)*cos(i*2*pi/lon),cos(a)*sin(i*2*pi/lon),sin(a))) for i in range(lon)]
verts.append(center+V((0,0,10.5)))
polys=[]
for i in range(lon):
    a,b=i+1,(i+1)%lon+1
    polys.extend([[0,b,a],[len(verts)-1,a+(lat-2)*lon,b+(lat-2)*lon]])
    for j in range(lat-2):
        u=a+j*lon; v=b+j*lon
        polys.append([u,v,v+lon,u+lon])
add(verts,polys,pearl,'Core',2)

# Dual-weighted plasma filaments, so they follow both ends even in a stock glTF viewer.
for s,h in sides:
    for name,end,bend in [(h+'ForeArm',(s*47,2,122),-9),(h+'Rib',(s*19,4,131),4),
                          ('Spine',(s*27,4,159),11),('Spine02',(s*13,3,105),-5)]:
        for n in [-1,1]:
            rows=[]; w=[]
            for j in range(13):
                t=j/12
                p=center.lerp(V(end),t)+V((s*(bend*.42+n*2),n*3,bend+n*3))*sin(pi*t)
                rows.append([p+V((s*cos(a),sin(a),cos(a)*.76))*.44 for a in (0,2.095,4.19)])
                w.extend([{'Core':1-t,name:t}]*3)
            loft(rows,w,pearl,3)

# Short magnetic bridges across the separated neck and lower legs.
for s,h in sides:
    for b1,b2,start,end in [('Spine','Head',(s*4,1,157),(s*3,1,181)),
                            (h+'UpLeg',h+'Leg',(s*15,3,78),(s*17,3,60))]:
        rows=[]; w=[]
        for j in range(11):
            t=j/10
            p=V(start).lerp(V(end),t)+V((1.7*s,-.5,0))*sin(pi*t)
            rows.append([p+V((cos(a),sin(a),0))*.34 for a in (0,2.095,4.19)])
            w.extend([{b1:1-t,b2:t}]*3)
        loft(rows,w,pearl,3)
mesh=bpy.data.meshes.new('FerroShells')
mesh.from_pydata(vs,[],faces)
for m in mats: mesh.materials.append(m)
# Use temporary material indices to carry color across normal orientation.
palette=list(dict.fromkeys(cols))
for f,c in zip(mesh.polygons,cols): f.material_index=palette.index(c)
bm=bmesh.new()
bm.from_mesh(mesh)
bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces))
bm.to_mesh(mesh); bm.free()
color=mesh.color_attributes.new(name='Enamel',type='BYTE_COLOR',domain='CORNER')
for p in mesh.polygons:
    c,mi=palette[p.material_index]
    p.material_index=mi
    p.use_smooth=mi==2
    for i in p.loop_indices: color.data[i].color=linear(c if not mi else 'FFFFFF')
mesh.update()
body=obj('Orbit',mesh)
body.parent=rig
groups={n:body.vertex_groups.new(name=n) for n in anchors}
for i,w in enumerate(weights):
    for j,v in w.items():
        if v>0: groups[j].add([i],v,'REPLACE')
body.modifiers.new('Rigid shells','ARMATURE').object=rig
print('Triangles',sum(len(p.vertices)-2 for p in mesh.polygons))

# Motion is in place. The arena supplies displacement and projectile simulation.
def pulse(t,a,b,c,d):
    def smooth(x):
        x=max(0,min(1,x))
        return x*x*(3-2*x)
    return smooth((t-a)/(b-a))*(1-smooth((t-c)/(d-c)))
def pose(clip,t):
    # Bone pivots use common axes. Positive pitch lifts a hanging hand forward.
    def setbone(n,offset=(0,0,0),pitch=0,bank=0,yaw=0,size=1):
        b=rig.pose.bones[n]
        b.location=xyz(offset)
        b.rotation_quaternion=Euler(tuple(map(radians,(-pitch,bank,yaw))),'XYZ').to_quaternion()
        b.scale=(size,)*3
    loop=clip in ('idle','walk','run','suspend')
    w=t*2*pi
    cyc=1 if loop else 0
    wave=sin(w)*cyc; sway=cos(w)*cyc
    glide={'walk':.46,'run':1}.get(clip,0)
    wind=pulse(t,0,.34,.35,.56)
    fire=pulse(t,.32,.56,.59,1)
    shield=pulse(t,0,.19,.74,1) if clip=='plating' else 0
    split=pulse(t,0,.38,.47,1) if clip=='disassemble' else 0
    hit=pulse(t,0,.21,.25,1) if clip=='flinch' else 0
    nova=pulse(t,0,.36,.5,.69) if clip=='singularity' else 0
    crush=pulse(t,.49,.70,.75,1) if clip=='singularity' else 0
    deploy=pulse(t,.12,.48,.7,1) if clip=='deploy' else int(clip=='suspend')
    blast=fire if clip in ('attack','polarity','flux') else 0
    charge=wind if clip in ('attack','polarity','flux') else 0
    twist=(wind*28-fire*24) if clip=='attack' else 0
    setbone('Hips',(wave*1.7,-5*hit,3.3*wave+6*nova-6*crush-4*split),-glide*10,glide*wave*5,0)
    setbone('Spine02',(0,0,-split*9),0,0,split*65)
    setbone('Spine01',(0,0,split*12),0,0,-split*65)
    setbone('Spine',(0,3*blast,1.3*(sway-1)*cyc+split*11),-6*glide+11*hit+6*charge-8*blast+6*nova-9*crush,0,twist)
    setbone('Head',(0,0,split*17+wave*1.3),-3+8*glide-7*charge+3*blast+10*hit-9*deploy+6*nova,-5-3*wave, -twist*.84+5*wave+64*split)
    setbone('Core',(44*deploy,4+41*deploy+12*blast+11*crush,2*wave+18*deploy),0,0,0,1+.036*wave+.2*charge+.24*nova+.14*deploy-.32*split)
    for s,h in sides:
        setbone(h+'Shoulder',(s*(16*split+4*nova),-7*split,6*split),0,s*split*22)
        spread=5*deploy+17*split+5*nova-3*shield
        setbone(h+'Rib',(s*(spread+wave*.8),2*shield,0),0,s*(-13*deploy+15*split-6*nova),s*(8*shield+10*deploy))
        # An asymmetric glide, leg shards following the hips.
        setbone(h+'UpLeg',(s*(11*split+2*nova),-6*split,-3*split),s*(7+glide*(17+6*wave))-glide*12,-s*(4+12*nova),s*split*28)
        setbone(h+'Leg',(s*9*split,-8*split,-6*split),-7+s*wave*4-glide*19-17*split)
        x=0; y=0; z=0; pitch=0; roll=0; yaw=0; grip=0
        # Idle: dominant hand raised, other poised to follow.
        if s==-1:
            pitch=139+wave*6; x=9; z=11+wave*3; roll=14; yaw=-17
        else:
            pitch=43-wave*7; z=3-wave*3; roll=-11; yaw=16
        def reach(weight,px,py,pz,a,b,c,f):
            nonlocal x,y,z,pitch,roll,yaw,grip
            x,y,z,pitch,roll,yaw,grip=[u+(v-u)*weight for u,v in zip(
                (x,y,z,pitch,roll,yaw,grip),(px,py,pz,a,b,c,f))]
        reach(glide,6,-10,6,14+s*wave*11,-14*s,25*s,25)
        reach(hit,8,-7,5,75,-23*s,s*12,38)
        reach(split,24,-32*s,12*s,78*s,59*s,55*s,50)
        reach(shield,-12,29,0,164,35*s,0,55)
        reach(deploy,5,15 if s==1 else 0,1,84 if s==1 else 128,5*s,15*s,8)
        reach(nova,13,3,28,149,s*15,s*18,0)
        reach(crush,-21,19,3,93,0,s*25,62)
        if clip in ('polarity','attack'):
            strength=.23 if clip=='attack' and s==1 else 1
            reach(charge*strength,5,-11,16,145,-9*s,-28*s,46)
            reach(blast*strength,-20,29,19,88,0,22*s,3)
        if clip=='flux':
            reach(charge,-26,18,5,120,0,13*s,29)
            reach(blast,16,20,5,74,0,-42*s,2)
        setbone(h+'ForeArm',(s*x,y,z),pitch,roll,yaw)
        setbone(h+'Hand',(0,0,0),-13+8*wave*s-20*blast,0,12*s)
        setbone(h+'Grip',(0,0,0),grip+9+wave*6)
    for i in range(3):
        k=i-1
        selected=clip=='polarity' or (clip=='attack' and i==0)
        gather=charge if selected else 0
        launch=blast if selected else 0
        strike=launch+crush
        # Discs travel with the cast and slot back into the orbit.
        lift=2.3*(sin(w+i*2)-sin(i*2))*cyc
        # Swing out around the crown before gathering into a coaxial stack.
        arc=sin(strike*pi)
        setbone('Disc'+str(i),(k*((lift+arc*23+split*26+nova*22-8*gather)*(1-strike)-(40 if clip=="polarity" else 16)*strike),
                17*gather+(98+(6 if k==0 else 0))*strike+56*shield-19*split,
                lift+3*gather+arc*(27 if k==0 else 3)-(59 if k==0 else 38-8*k)*strike-(50 if k==0 else 64)*shield+nova*14+5),
                5*wave+24*split+(-29 if k==0 else -66)*strike+(61 if k==0 else 24)*shield,
                -k*(6*wave+30*split),k*(4*wave+12*nova),1-.18*shield+.22*strike)
        if strike>0:
            # Undo the rest tilt of each disc as its normal turns vertical.
            rest=Euler((radians([24,61,24][i]),radians([28,0,-28][i]),0)).to_quaternion()
            b=rig.pose.bones['Disc'+str(i)]
            aligned=Euler((pi/2,0,0)).to_quaternion() @ rest.inverted()
            b.rotation_quaternion=b.rotation_quaternion.slerp(aligned,strike)
clips={'idle':3.2,'walk':1.8,'run':1.1,'flinch':.47,'attack':.6,'polarity':1.25,'disassemble':.50,
       'plating':1.7,'flux':.9,'deploy':1.8,'suspend':3.2,'singularity':2.3}
rig.animation_data_create()
for name,length in clips.items():
    act=bpy.data.actions.new(name)
    act.use_fake_user=True
    rig.animation_data.action=act
    count=round(length*scene.render.fps)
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
bpy.ops.export_scene.gltf(filepath=str(dest/'ferro.glb'),export_format='GLB',use_selection=True,
    export_skins=True,export_animations=True,export_animation_mode='NLA_TRACKS',export_force_sampling=True,
    export_vertex_color='MATERIAL',export_all_vertex_colors=False)
for track in list(rig.animation_data.nla_tracks): rig.animation_data.nla_tracks.remove(track)
rig.animation_data.action=bpy.data.actions['idle']
scene.frame_start=0;scene.frame_end=95;scene.frame_set(0)

# Native procedural plasma for the editable Blender version, sampled in rest space.
tree=mats[2].node_tree
tree.nodes.clear()
def node(kind,x,y):
    m=tree.nodes.new('ShaderNode'+kind)
    m.location=(x,y)
    return m
coord=node('TexCoord',-890,0)
freq=node('VectorMath',-670,0);freq.operation='SCALE';freq.inputs['Scale'].default_value=2.5
noise=node('TexNoise',-430,0);noise.noise_dimensions='4D'
noise.inputs['W'].driver_add('default_value').driver.expression='frame/55'
noise.inputs['Scale'].default_value=7
noise.inputs['Detail'].default_value=3
noise.inputs['Distortion'].default_value=1.4
ramp=node('ValToRGB',-160,0)
stops=ramp.color_ramp.elements
stops[0].position=.24;stops[0].color=linear('004F79')
stops[1].position=.69;stops[1].color=linear('E1FFFF')
for v,c in [(.4,'009692'),(.465,'04FFFF'),(.49,'DDFFFF'),(.516,'00CDAF'),(.58,'00F8F8')]:
    stops.new(v).color=linear(c)
em=node('Emission',170,0);em.inputs[1].default_value=2.1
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
camera.data.type='ORTHO';camera.data.ortho_scale=2.67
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
        v.shading.color_type='VERTEX'
        v.region_3d.view_location=(0,0,1.2);v.region_3d.view_distance=3.5
        v.region_3d.view_rotation=camera.rotation_euler.to_quaternion()
bpy.ops.wm.save_as_mainfile(filepath=str(dest/'Ferro.blend'),compress=True)
