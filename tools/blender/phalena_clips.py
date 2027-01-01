"""Hand-keyed legless Phalena hovering/flight and every active ability (flight v2: sustained wing-powered flight).
blender -b --factory-startup --python phalena_clips.py -- rig.glb animated.glb
Animation keeps horizontal position fixed; gameplay owns translation. Hips bob is in lower animation layer, upper body
retains the existing spell names. Wings keyed for standalone reviewers and reduced motion; client overrides them with
mothMotion, retaining independent gust beating. Separate lamp ring follows right hand, lamp hangs vertically.
"""
import math,sys
import bpy
from mathutils import Matrix,Quaternion,Vector
FPS=30
F=Vector((0,-1,0));U=Vector((0,0,1));L=Vector((1,0,0))
src,out=sys.argv[sys.argv.index('--')+1:][:2]
bpy.ops.wm.read_factory_settings(use_empty=True);bpy.ops.import_scene.gltf(filepath=src);scene=bpy.context.scene;scene.render.fps=FPS
rig=next(o for o in scene.objects if o.type=='ARMATURE');body=max((o for o in scene.objects if o.type=='MESH' and o.parent==rig),key=lambda o:len(o.data.vertices))
bpy.ops.object.select_all(action='DESELECT');rig.select_set(True);bpy.context.view_layer.objects.active=rig;bpy.context.view_layer.update();A=rig.matrix_world.copy();Ai=A.inverted()
for b in rig.pose.bones:b.rotation_mode='QUATERNION'

def update():bpy.context.view_layer.update()
def head(n):return A@rig.pose.bones[n].head
def turn(n,axis,deg):
    if abs(deg)<1e-6:return
    update();pb=rig.pose.bones[n];h=head(n);R=Matrix.Translation(h)@Quaternion(axis,math.radians(deg)).to_matrix().to_4x4()@Matrix.Translation(-h);pb.matrix=Ai@R@A@pb.matrix
    update()
def rotate(n,q):
    update();pb=rig.pose.bones[n];h=head(n);pb.matrix=Ai@Matrix.Translation(h)@q.to_matrix().to_4x4()@Matrix.Translation(-h)@A@pb.matrix;update()
def move(n,d):
    update();pb=rig.pose.bones[n];pb.matrix=Ai@Matrix.Translation(d)@A@pb.matrix;update()
def upright(n,tilt=0,swing=0,blend=1.):
    update();pb=rig.pose.bones[n];loc=pb.matrix.translation.copy();q=pb.bone.matrix_local.to_quaternion();q=Quaternion(L,math.radians(tilt))@Quaternion(F,math.radians(swing))@q;
    if blend<1:q=pb.matrix.to_quaternion().slerp(q,blend)
    m=q.to_matrix().to_4x4();m.translation=loc;pb.matrix=m;update()
def reset():
    for pb in rig.pose.bones:pb.location=(0,0,0);pb.rotation_quaternion=(1,0,0,0);pb.scale=(1,1,1)
    update()
reset()
# Total arm lengths measured from actual mesh. The wrist IK targets are normalized as a share of arm length;
# lateral target always remains just outside fat chest unless offered forward, to avoid wings and ruff.
ARM={}
# A stable bend plane and explicit bone frames avoid shortest-arc 180° flips when the wrist passes the shoulder.
# Outward reach has a nonzero horizontal projection in every gesture; this yields a continuous elbow plane.
def bend_dir(u,sign):
    perp=Vector((-u.y,u.x,0))*sign
    perp.normalize()
    down=Vector((0,0,-1))-u*(-u.z)
    if down.length>1e-5:down.normalize()
    return (perp*.7+down*.55).normalized()
def frame(direction,normal):
    y=direction.normalized();x=(normal-y*normal.dot(y)).normalized();z=x.cross(y).normalized();return Matrix((x,y,z)).transposed().to_quaternion()
def orient(n,q):
    pb=rig.pose.bones[n];update();loc=pb.matrix.translation.copy();m=(A.to_quaternion().inverted()@q).to_matrix().to_4x4();m.translation=loc;pb.matrix=m;update()
for side,s in (('Left',1),('Right',-1)):
    S,E,H=[head(side+n) for n in ('Arm','ForeArm','Hand')];lengths=((E-S).length,(H-E).length)
    rest_u=(H-S).normalized();n=rest_u.cross(bend_dir(rest_u,s)).normalized()
    rolls=[]
    for name,direction in ((side+'Arm',E-S),(side+'ForeArm',H-E)):
        rest_q=(A@rig.pose.bones[name].bone.matrix_local).to_quaternion();rolls.append(frame(direction,n).inverted()@rest_q)
    ARM[side]=(*lengths,*rolls)

def ik(side,off,pole=None):
    s=1 if side=='Left' else -1
    arm,fore,hand=(side+'Arm',side+'ForeArm',side+'Hand')
    a,b,ra,rb=ARM[side];lng=a+b;S,E,H=[head(n) for n in (arm,fore,hand)]
    target=Vector((s*off[0],-off[1],off[2]))*lng;d=max(abs(a-b)+.002,min(lng-.006,target.length));u=target.normalized() if target.length>.0001 else Vector((s,0,0));T=S+u*d
    bend=bend_dir(u,s);normal=u.cross(bend).normalized();v=(a*a+d*d-b*b)/(2*d);wantE=S+u*v+bend*math.sqrt(max(0,a*a-v*v))
    orient(arm,frame(wantE-S,normal)@ra);E,H=head(fore),head(hand)
    orient(fore,frame(T-E,normal)@rb);return (head(hand)-T).length

# Readable silhouettes. Parameters: hand targets (out, forward, up) in total arm lengths;
# body rotations in degrees; bob meters. Each key describes a complete pose, others remain default.
BASE={'left':(.68,.10,-.61),'right':(.67,.16,-.62),'pitch':0.,'bank':0.,'yaw':0.,'thorax':0.,'head':0.,'head_yaw':0.,'abd':0.,'tail':0.,'ant':0.,'bob':0.,'lamp':0.,'lamp_sway':0.,'wing':0.}

def posekey(**kwargs):return {**BASE,**kwargs}
def ease(x):return x*x*(3-2*x)
def interp(keys,t):
    if t<=keys[0][0]:return posekey(**keys[0][1])
    if t>=keys[-1][0]:return posekey(**keys[-1][1])
    for (t0,k0),(t1,k1) in zip(keys,keys[1:]):
        if t0<=t<=t1:
            a,b=posekey(**k0),posekey(**k1);u=ease((t-t0)/(t1-t0));p={}
            for n in a:
                if isinstance(a[n],tuple):p[n]=tuple(x+(y-x)*u for x,y in zip(a[n],b[n]))
                else:p[n]=a[n]+(b[n]-a[n])*u
            return p
    raise AssertionError(t)

# Keyed anticipation, release/sweep, overshoot and easy recover. Strike fractions exactly match characters.ts.
ACTION={
' hit'.strip():[(0,{}),(.13,{'pitch':-12,'bank':-8,'thorax':-7,'head':-16,'left':(.82,-.16,-.16),'right':(.82,-.24,-.19),'abd':12,'tail':14,'ant':-24,'bob':-.07,'lamp':-20,'wing':-12}),(.4,{'pitch':-5,'bank':8,'head':8,'abd':-10,'tail':-13,'bob':.08,'ant':13,'lamp':12,'wing':7}), (1,{})],
'dust':[(0,{}),(.20,{'right':(.67,-.42,.18),'left':(.71,.2,-.5),'yaw':-14,'thorax':-10,'head_yaw':10,'abd':-7,'tail':9,'lamp':-18,'wing':-6}),(.36,{'right':(.33,.88,.24),'left':(.8,-.15,-.34),'pitch':8,'thorax':12,'yaw':12,'head_yaw':-8,'abd':14,'tail':8,'lamp':18,'ant':-12,'bob':.04,'wing':7}),(.58,{'right':(.42,.77,-.02),'left':(.75,.1,-.45),'pitch':4,'yaw':4,'lamp':-5,'abd':-3,'wing':3}),(1,{})],
'lull':[(0,{}),(.14,{'right':(.60,.22,.40),'left':(.74,.17,-.24),'thorax':-8,'head':-6,'bob':.04,'lamp':-8}),(.27,{'right':(.40,.78,.32),'left':(.57,.68,.19),'pitch':3,'thorax':5,'head':7,'lamp':11,'abd':6,'wing':-9}),(.63,{'right':(.43,.68,.26),'left':(.49,.69,.11),'pitch':2,'head':10,'lamp':4,'ant':8,'wing':-6}),(1,{})],
'pollen':[(0,{}),(.18,{'right':(.82,-.30,.28),'left':(.70,.35,.35),'yaw':-20,'head_yaw':6,'thorax':-9,'lamp_sway':-15,'wing':-8}),(.45,{'right':(.20,.89,.26),'left':(.83,.23,.22),'yaw':19,'pitch':5,'thorax':12,'head_yaw':-8,'lamp_sway':17,'bob':.06,'abd':12,'wing':8}),(.68,{'right':(.52,.64,.06),'left':(.74,.48,-.18),'head':5,'bank':-7,'lamp_sway':-8,'abd':-6,'wing':-3}),(1,{})],
'flit':[(0,{}),(.17,{'left':(.64,-.12,-.26),'right':(.67,-.09,-.37),'pitch':-6,'thorax':-7,'bob':-.04,'abd':-13,'tail':-11,'ant':-8,'wing':-24}),(.34,{'left':(.57,-.66,-.18),'right':(.65,-.58,-.27),'pitch':22,'thorax':9,'head':-11,'bob':.12,'abd':20,'tail':18,'ant':23,'lamp':-15,'wing':-26}),(.53,{'left':(.87,.1,.22),'right':(.78,.16,.17),'pitch':-7,'head':5,'bob':.19,'abd':-8,'tail':-14,'ant':-9,'lamp':13,'wing':24}),(.78,{'pitch':-2,'bob':.03,'abd':4,'ant':5,'wing':-8}),(1,{})],
'beat':[(0,{}),(.23,{'left':(.46,.64,.26),'right':(.49,.63,.28),'yaw':-5,'pitch':-9,'thorax':-8,'bob':.03,'abd':-12,'ant':-13,'wing':-32}),(.46,{'left':(.94,.18,.03),'right':(.85,.32,.14),'pitch':15,'thorax':10,'head':-6,'bob':.13,'abd':20,'tail':18,'ant':20,'wing':34,'lamp_sway':12}),(.70,{'left':(.81,.25,-.12),'right':(.76,.32,-.11),'pitch':-5,'head':7,'bob':.02,'abd':-9,'wing':-14,'lamp_sway':-10}), (1,{})],
'moth':[(0,{}),(.18,{'right':(.74,.33,.51),'left':(.49,.64,.30),'pitch':-7,'head':-10,'bob':.06,'lamp':-12,'wing':-9}),(.42,{'right':(.39,.62,.67),'left':(.85,.42,.12),'pitch':7,'head':-7,'thorax':8,'bob':.1,'abd':13,'tail':10,'lamp':13,'wing':7}),(.72,{'right':(.78,.22,.23),'left':(.65,.29,-.16),'yaw':10,'pitch':3,'bob':.03,'abd':-5,'lamp':-8}),(1,{})],
'vigil':[(0,{}),(.24,{'right':(.69,.42,.53),'left':(.80,.22,.38),'pitch':-5,'thorax':-7,'head':-13,'bob':.07,'lamp_sway':-5,'abd':-4,'wing':6}),(.50,{'right':(.47,.47,.73),'left':(.63,.49,.51),'pitch':-3,'head':-7,'bob':.09,'abd':6,'tail':8,'lamp':-8,'wing':11}),(.76,{'right':(.46,.51,.70),'left':(.78,.39,.46),'pitch':2,'head':-5,'bob':.11,'abd':10,'tail':4,'lamp':3,'wing':8}),(1,{'right':(.47,.47,.73),'left':(.86,.32,.28),'pitch':-2,'thorax':5,'head':-7,'bob':.08,'abd':5,'tail':5,'lamp':-4,'wing':12})]
}

def flight(t,mode):
    # The moth is suspended, not an upright biped jogging: even the fastest locomotion floats at nearly constant height.
    # Thrust is produced by the wings; arms stay in a compact carried-lantern posture, never pump in opposition.
    # Continuous aerodynamic pitch + a trailing abdomen forms a diagonal body silhouette from the game camera.
    a=2*math.pi*t
    if mode=='idle':
        beat=3*a;return posekey(bob=.014*math.sin(a),pitch=3.,bank=.35*math.sin(a),head_yaw=.8*math.sin(a),
            abd=3.+1.6*math.sin(a-.45),tail=3.+1.3*math.sin(a-.8),ant=-3.+3.*math.sin(beat-.6),
            lamp_sway=.8*math.sin(a),left=(.65,.14,-.55),right=(.65,.17,-.57),
            wing=10.+22.*math.sin(beat),wing_roll=-10.+12.*math.sin(beat+1.15))
    if mode=='walk':
        beat=3*a;return posekey(bob=.085+.012*math.sin(a),pitch=22.+.75*math.sin(a),thorax=-3.,head=-9.,
            abd=7.+1.8*math.sin(a-.5),tail=4.+1.4*math.sin(a-.8),ant=-8.+3.5*math.sin(beat-.6),
            lamp_sway=.7*math.sin(a),left=(.59,.23,-.43),right=(.62,.24,-.45),
            wing=11.+29.*math.sin(beat),wing_roll=-17.+20.*math.sin(beat+1.15))
    beat=4*a;return posekey(bob=.17+.009*math.sin(a),pitch=39.+.55*math.sin(a),thorax=-4.,head=-16.,
        abd=8.+1.4*math.sin(a-.5),tail=5.+1.6*math.sin(a-.8),ant=-13.+4.*math.sin(beat-.62),
        lamp_sway=.55*math.sin(a),left=(.52,.42,-.26),right=(.57,.38,-.30),
        wing=12.+35.*math.sin(beat),wing_roll=-20.+26.*math.sin(beat+1.15))

# Heading remains the champion's aim; sideways flight lean by TravelPose happens in the client. No planted-foot tracks.
def apply_pose(p):
    reset();move('Hips',U*p['bob']);turn('Hips',L,p['pitch']);turn('Hips',F,p['bank']);turn('Hips',U,p['yaw']*.45)
    turn('Spine',U,p['yaw']*.55);turn('Spine',L,p['thorax']);turn('Head',L,p['head']);turn('Head',U,p['head_yaw'])
    turn('Abdomen',L,p['abd']);turn('AbdomenTip',L,p['tail'])
    for side,s in [('Left',1),('Right',-1)]:
        suffix='L' if s>0 else 'R';turn('Antenna'+suffix,L,p['ant']*.55);turn('AntennaTip'+suffix,L,p['ant']*.8)
        turn('Antenna'+suffix,F,p['bank']*.6*s)
        # Local axes of both measured wing hinges: +Y up, +Z forward. Elliptical yaw + vertical stroke.
        # Existing ability clips do not include wing_roll; keep their standalone poses byte-equivalent.
        if 'wing_roll' in p:
            wp=rig.pose.bones['Wing'+suffix];wp.rotation_quaternion=Quaternion((0,1,0),math.radians(-p['wing']*s)) @ Quaternion((0,0,1),math.radians(p['wing_roll']*s));update()
        else:turn('Wing'+suffix,U,-p['wing']*s)
    err=[]
    for side in ('Left','Right'):
        err.append(ik(side,p['left' if side=='Left' else 'right']))
    # Lantern grip in original claw orientation. Remain upright relative to world, small hand tilt as cast accent.
    # Blend toward the hanging grip rather than independently locking wrist orientation; the lamp counterturn owns gravity.
    upright('RightHand',p['lamp']*.42,p['lamp_sway']*.35,.58)
    upright('LanternPivot',p['lamp'],p['lamp_sway'])
    return max(err)

CLIPS={'idle':(1.20,True),'walk':(.80,True),'run':(.80,True),'hit':(.43,False),'dust':(.70,False),'lull':(.85,False),'pollen':(.85,False),'flit':(.53,False),'beat':(.53,False),'moth':(.70,False),'vigil':(.85,False)}
rig.animation_data_create()
for name,(duration,loop) in CLIPS.items():
    act=bpy.data.actions.new(name);act.use_fake_user=True;rig.animation_data.action=act;n=max(2,round(duration*FPS));last={};jump=0.;jump_bone=('',0);error=0
    for f in range(n+1):
        t=(f%n)/n if loop else f/n
        p=flight(t,name) if loop else interp(ACTION[name],t)
        if not loop:
            # Flight never stops completely during a cast. Standalone wings keep fluttering; runtime can override with
            # its own gust timer, avoiding parent/child rig conflict.
            p['wing']+=12*math.sin(4*math.pi*t)*math.sin(math.pi*t)
            p['ant']+=3*math.sin(4*math.pi*t)*math.sin(math.pi*t)
        error=max(error,apply_pose(p))
        for pb in rig.pose.bones:
            q=pb.rotation_quaternion.copy()
            if f:
                if q.dot(last[pb.name])<0:q.negate()
                step=math.degrees(q.rotation_difference(last[pb.name]).angle)
                if step>jump:jump=step;jump_bone=(pb.name,f)
            last[pb.name]=q.copy();pb.rotation_quaternion=q
            pb.keyframe_insert('rotation_quaternion',frame=f)
            if pb.name=='Hips':pb.keyframe_insert('location',frame=f)
    print('[phalena clips]',name,n,'frames, max wrist IK miss',round(error,4),'max quaternion step',round(jump,2),jump_bone,flush=True)
for tr in list(rig.animation_data.nla_tracks):rig.animation_data.nla_tracks.remove(tr)
for act in list(bpy.data.actions):
    if act.name not in CLIPS:continue
    tr=rig.animation_data.nla_tracks.new();tr.name=act.name;strip=tr.strips.new(act.name,0,act)
    if hasattr(strip,'action_slot') and act.slots:strip.action_slot=act.slots[0]
rig.animation_data.action=None;reset();bpy.ops.object.select_all(action='DESELECT');rig.select_set(True);body.select_set(True);bpy.context.view_layer.objects.active=rig
bpy.ops.export_scene.gltf(filepath=out,export_format='GLB',use_selection=True,export_yup=True,export_skins=True,export_animations=True,export_animation_mode='NLA_TRACKS',export_force_sampling=True,export_image_format='JPEG')
print('[phalena clips] wrote',out,flush=True)
