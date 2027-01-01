"""Hand-keyed four-armed crab motions for SMASH, using the normalized rig from gochu_rig.py.

blender -b --factory-startup --python gochu_clips.py -- gochu_rig.glb gochu_animated.glb
The planted hocks, feet and toe tips are solved as a two-bone limb + two rigid shell segments.
Attack's alternate is the small claw, heavy is both pinching; toss actually hurls overhead backward.
Every pose moves the little arms independently of the pincer arms. The upper hands carry separate jaw bones.
The game still drives ability timings and VFX. Only the presentation clips change.
"""
import math, sys, statistics, pathlib, json
import bpy
from mathutils import Vector, Quaternion, Matrix

FPS=30; VIEW=1.22
F=Vector((0,-1,0)); U=Vector((0,0,1)); X=Vector((1,0,0))
args=sys.argv[sys.argv.index('--')+1:];src,out=args[:2]
measure=pathlib.Path(args[args.index('--joints')+1]) if '--joints' in args else pathlib.Path(__file__).with_name('gochu_joints.json')
J=json.loads(measure.read_text())
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
scene=bpy.context.scene;scene.render.fps=FPS
rig=next(o for o in bpy.context.scene.objects if o.type=='ARMATURE')
mesh=max((o for o in bpy.context.scene.objects if o.type=='MESH'),key=lambda o:len(o.data.vertices))
bpy.context.view_layer.update(); A=rig.matrix_world.copy(); Ai=A.inverted()
for p in rig.pose.bones:p.rotation_mode='QUATERNION'
# glTF records joint transforms but not Blender's edit-bone lengths. On reimport terminal tails may
# be much longer than the original measured claw/hand tip. Use the measured points, not those guesses.
TIPS={}; REST_AIM={}
for ab,side in [('L','Left'),('R','Right')]:
    for typ,names in [('upper',(side+'Shoulder',side+'Arm',side+'ForeArm',side+'Hand')),('lower',('Lower'+side+'Arm','Lower'+side+'ForeArm','Lower'+side+'Hand')),('leg',(side+'UpLeg',side+'Leg',side+'Foot',side+'ToeBase'))]:
        for name,tip in zip(names,J[typ+'_'+ab][1:]):
            b=rig.pose.bones[name].bone
            TIPS[name]=(A@b.matrix_local).inverted()@(Vector(tip)*2.24)
    n='ClawJaw'+ab;b=rig.pose.bones[n].bone
    TIPS[n]=(A@b.matrix_local).inverted()@(Vector(J['jaw_'+ab][1])*2.24)
def reset():
    for p in rig.pose.bones:p.matrix_basis=Matrix()
    bpy.context.view_layer.update()
def head(n):
    return A @ rig.pose.bones[n].head
def tail(n):
    pb=rig.pose.bones[n]
    return A@pb.matrix@TIPS[n] if n in TIPS else A@pb.tail
def turnq(n,q):
    if abs(q.angle)<1e-5:return
    pb=rig.pose.bones[n];h=head(n)
    pb.matrix=Ai @ Matrix.Translation(h) @ q.to_matrix().to_4x4() @ Matrix.Translation(-h) @ A @ pb.matrix
    bpy.context.view_layer.update()
def turn(n,axis,d):
    if abs(d)>.00001:turnq(n,Quaternion(axis,math.radians(d)))
def move(n,v):
    rig.pose.bones[n].matrix=Ai @ Matrix.Translation(v) @ A @ rig.pose.bones[n].matrix
    bpy.context.view_layer.update()
AIM_PREV={}
PHASE=0.
IS_LOOP=False
def aim(n,d):
    if d.length<1e-6:return
    v=tail(n)-head(n)
    if v.length<1e-6:return
    if any(s in n for s in ('Arm','Hand')):
        pb=rig.pose.bones[n]
        if n not in REST_AIM:
            b=pb.bone;rest=A@b.matrix_local
            d0=((rest@TIPS[n])-rest.translation).normalized()
            REST_AIM[n]=(rest.to_quaternion(),d0)
        restq,d0=REST_AIM[n]
        dn=d.normalized()
        target=d0.rotation_difference(dn)@restq
        # Parallel transport the wrist and forearm twist along the actual motion; a shortest rotation
        # from a fixed rest can jump when a claw's palm points backwards. Keep a small rest-roll bias,
        # then restore the exact standard guard as every one-shot settles. Loops' directions remain
        # close to rest and use the same absolute roll at both endpoints.
        if n not in AIM_PREV or IS_LOOP:
            q=target
        else:
            prevq,prevdir=AIM_PREV[n];q=prevdir.rotation_difference(dn)@prevq
            if target.dot(q)<0:target=-target
            if PHASE>=.999:
                q=target
            else:
                strength=.10 if dn.dot(d0)>-.5 else .02
                if PHASE>.72:strength=max(strength,smooth((PHASE-.72)/.28))
                q=q.slerp(target,strength)
        AIM_PREV[n]=(q.copy(),dn.copy())
        m=q.to_matrix().to_4x4();m.translation=head(n)
        for i in range(3):
            for k in range(3):m[i][k]*=A.to_scale()[0]
        pb.matrix=Ai@m;bpy.context.view_layer.update()
    else:turnq(n,v.rotation_difference(d))
def hold(n):
    pb=rig.pose.bones[n];loc=pb.matrix.translation.copy()
    m=pb.bone.matrix_local.copy();m.translation=loc;pb.matrix=m
    bpy.context.view_layer.update()
def smooth(t):
    t=max(0.,min(1.,t));return t*t*(3-2*t)
def arr(o,f,z):return (o,f,z)
def vector(d,s=1):
    o,f,z=d;return X*(o*s)+F*f+U*z
def ik(arm,fore,hand,target,pole):
    # Invariant hip->knee and knee->hock lengths, analytic two-bone geometry, elbow/knee toward pole.
    s=head(arm);e=head(fore);h=head(hand)
    a=(e-s).length;b=(h-e).length
    to=target-s
    if to.length<1e-5:return
    direction=to.normalized()
    d=max(abs(a-b)+.001,min(a+b-.001,to.length))
    off=(a*a+d*d-b*b)/(2*d)
    bend=math.sqrt(max(0.,a*a-off*off))
    p=pole-pole.dot(direction)*direction
    if p.length<1e-5:p=X-X.dot(direction)*direction
    p.normalize()
    elbow=s+direction*off+p*bend
    wrist=s+direction*d
    aim(arm,elbow-s)
    aim(fore,wrist-head(fore))
def jaw(ab,close):
    if close<.0001:return
    n='ClawJaw'+ab;hand=('Left' if ab=='L' else 'Right')+'Hand'
    j=head(n);v=tail(n)-j;w=tail(hand)-j
    if w.length<.001 or v.length<.001:return
    q=v.rotation_difference(w);deg=min(math.degrees(q.angle),70)*close
    if deg>0:turn(n,q.axis,deg)
reset()
SIDES={'L':('Left',1),'R':('Right',-1)}
REST_HOCK={k:head(side+'Foot') for k,(side,_) in SIDES.items()}
REST_TOE={k:head(side+'ToeBase') for k,(side,_) in SIDES.items()}
# Store the neutral sole points, then compare them with deformed points during QA.
SOLE={}
for ab,(s,sgn) in SIDES.items():
    cand=[v for v in mesh.data.vertices if any(mesh.vertex_groups[g.group].name in (s+'ToeBase',s+'Foot') and g.weight>.4 for g in v.groups)]
    v=min(cand,key=lambda x:(mesh.matrix_world@x.co).z) if cand else None
    if v:
        sole=mesh.matrix_world@v.co
        n=max(v.groups,key=lambda g:g.weight)
        bn=mesh.vertex_groups[n.group].name
        if bn not in rig.pose.bones:bn=s+'ToeBase'
        local=(A@rig.pose.bones[bn].bone.matrix_local).inverted()@sole
        SOLE[ab]=(bn,local)
def sole(ab):
    n,p=SOLE[ab]
    return A@rig.pose.bones[n].matrix@p

# Limb directions (outward, forward, up) independent of sides. The little arms hang near the ribs and counterbalance
# the weapon arms; the upper pinchers in neutral point into the gameplay direction and above the silhouette.
guard=[(.72,.12,-.68),(.40,.67,.58),(.18,.80,.60),.13]
little=[(.50,-.12,-.86),(.55,.61,-.57),(.25,.22,-.91)]
BASE=dict(drop=.087,shift=(0.,0.),lean=2.,roll=0.,twist=0.,head=0.,
          L=guard,R=guard,l=little,r=little,
          footL=(0.,0.,0.),footR=(0.,0.,0.))
def preset(**kw):
    return {**BASE,**kw}
def pose(p):
    reset()
    x,fw=p['shift']
    move('Hips',X*x+F*fw-U*p['drop'])
    # The pelvis mostly faces aim, upper shell twists against it. Every articulation of the four arms follows the
    # same body, but the smaller arms keep their own counterweight direction and recoil.
    turn('Hips',X,p['lean']*.22)
    turn('Hips',F,p['roll']*.3)
    turn('Hips',U,p['twist']*.16)
    for b,k in [('Spine02',.23),('Spine01',.32),('Spine',.45)]:
        turn(b,X,p['lean']*k)
        turn(b,F,p['roll']*k)
        turn(b,U,p['twist']*k)
    turn('Head',X,p['head']-.35*p['lean'])
    turn('Head',U,-.65*p['twist'])
    for ab,(s,side) in SIDES.items():
        o,f,z=p['foot'+ab]
        target=REST_HOCK[ab]+X*o+F*f+U*z
        ik(s+'UpLeg',s+'Leg',s+'Foot',target,F+X*side*.04)
        hold(s+'Foot');hold(s+'ToeBase')
        # Arm directions: local end-to-end positions calculated each frame. A little clavicle turn freely follows
        # the claw, so the pauldron doesn't pop in or drag the second arm's root.
        a,b,c,j=p[ab]
        vd=vector(a,side)
        turn(s+'Shoulder',F,side*max(-8,min(12,vd.z*14)))
        turn(s+'Shoulder',U,side*-vd.dot(F)*12)
        aim(s+'Arm',vd);aim(s+'ForeArm',vector(b,side));aim(s+'Hand',vector(c,side));jaw(ab,j)
        a,b,c=p[ab.lower()]
        aim('Lower'+s+'Arm',vector(a,side));aim('Lower'+s+'ForeArm',vector(b,side));aim('Lower'+s+'Hand',vector(c,side))
def interp(a,b,t):
    if isinstance(a,(tuple,list)):
        return [interp(x,y,t) for x,y in zip(a,b)]
    return a+(b-a)*t
def blend(a,b,t):return {k:interp(a[k],b[k],t) for k in BASE}
def keyed(keys,t):
    for (t0,p0),(t1,p1) in zip(keys,keys[1:]):
        if t0<=t<=t1:return blend(p0,p1,smooth((t-t0)/max(1e-6,t1-t0)))
    return keys[-1][1]
def upper(a,b,c,j):return [a,b,c,j]
def lower(a,b,c):return [a,b,c]
def flips(p):
    # Mirror a pose between the two sets of arms. The big claw remains on the original right; same gesture,
    # proportionately different silhouette. Also counterrotate the upper torso.
    o={**p,'L':p['R'],'R':p['L'],'l':p['r'],'r':p['l'],'footL':p['footR'],'footR':p['footL']}
    for k in ('roll','twist'):o[k]*=-1
    o['shift']=(-o['shift'][0],o['shift'][1])
    o['footL']=(-o['footL'][0],*o['footL'][1:]);o['footR']=(-o['footR'][0],*o['footR'][1:])
    return o
S=math.sin; C=math.cos; TAU=math.tau
def idle(t):
    w=TAU*t
    return preset(drop=.087+.012*S(w),roll=2*S(w),twist=2.5*S(w+.6),
                  R=upper((.72,.10,-.68),(.39,.62,.60+.06*S(w)),(.17,.80,.6),.12+.06*S(w)),
                  L=upper((.68,.16,-.68),(.45,.65,.53+.07*S(w+1.6)),(.19,.80,.6),.11+.04*S(w+2.)),
                  r=lower((.4,-.15,-.9),(.4,.56+.07*S(w+1),-.67),(.3,.22,-.85)),
                  l=lower((.45,-.15,-.9),(.45,.52+.07*S(w-1),-.62),(.3,.22,-.85)))
def stride(p, amplitude, lift, contact):
    if p<contact:
        u=p/contact
        f=amplitude*(1-2*u); z=0
    else:
        u=(p-contact)/(1-contact)
        f=amplitude*(-1+2*smooth(u));z=lift*S(math.pi*u)**1.4
    return f,z
def locomote(t,run=False):
    amp=.46 if run else .36;lift=.14 if run else .08;contact=.52 if run else .60
    fL,zL=stride(t%1,amp,lift,contact);fR,zR=stride((t+.5)%1,amp,lift,contact)
    ph=TAU*t;v=S(ph);w=C(ph)
    return preset(drop=(.185 if run else .125)+(.02 if run else .012)*C(2*ph),
                  lean=10 if run else 5,roll=3*v,twist=(7 if run else 4)*v,
                  shift=(.026*v,.01*w),
                  footL=(0,fL,zL),footR=(0,fR,zR),
                  R=upper((.85,.26+.15*v,-.55),(.58,.50+.13*v,.56),(.17,.75,.66),.18),
                  L=upper((.77,.26-.15*v,-.62),(.54,.52-.13*v,.51),(.18,.73,.66),.16),
                  r=lower((.42,-.35-.35*v,-.82),(.28,.56-.3*v,-.64),(.23,.26,-.92)),
                  l=lower((.42,-.35+.35*v,-.82),(.28,.56+.3*v,-.64),(.23,.26,-.92)))
def sidestep(t):
    ph=TAU*t;fL,zL=stride(t%1,.09,.13,.56);fR,zR=stride((t+.5)%1,.09,.13,.56)
    return preset(drop=.201+.025*C(2*ph),lean=8,roll=10*S(ph),twist=8*S(ph),
                  footL=(.08+.15*S(ph),fL,zL),footR=(-.08-.15*S(ph),fR,zR),
                  shift=(.045*S(ph),0),
                  L=upper((.9,.05,-.35),(.70,.35,.63),(.30,.7,.55),.3),
                  R=upper((.9,.05,-.35),(.70,.35,.63),(.30,.7,.55),.37),
                  l=lower((.8,-.2,-.45),(.4,.25,-.8),(.3,.1,-.85)),
                  r=lower((.8,-.2,-.45),(.4,.25,-.8),(.3,.1,-.85)))
# Quick right/left pinch: pull the pincer aside, slash in front of body and close jaws precisely on strike.
atk_draw=preset(drop=.13,roll=-9,twist=24,lean=-5,
 R=upper((.95,-.22,-.08),(.85,-.35,.36),(.64,-.30,.63),0),
 L=upper((.63,.35,-.68),(.48,.70,.45),(.10,.84,.57),.22),
 r=lower((.65,-.22,-.74),(.38,-.3,-.8),(.32,.12,-.88)),
 l=lower((.42,.3,-.75),(.38,.62,-.6),(.3,.55,-.60)))
atk_hit=preset(drop=.17,lean=18,roll=4,twist=-26,shift=(.025,.09),
 R=upper((.16,.98,-.10),(-.32,.94,.06),(-.16,.98,.15),.95),
 L=upper((.9,-.15,-.38),(.63,.33,.71),(.35,.68,.52),.2),
 r=lower((.5,-.46,-.64),(.28,-.28,-.90),(.3,.12,-.9)),
 l=lower((.6,.2,-.70),(.38,.45,-.78),(.2,.4,-.88)))
atk_follow=preset(drop=.14,lean=13,twist=-35,
 R=upper((-.10,.94,-.25),(-.40,.83,.14),(-.24,.90,.32),.7),
 L=guard,r=little,l=little)
ATTACK=[(0,BASE),(.32,atk_draw),(.48,atk_hit),(.65,atk_follow),(1,BASE)]
# Deliberate third hit: open both jaws wide to telegraph the double blow, then fly together.
heavy_draw=preset(drop=.20,lean=-13,roll=1,
 R=upper((1,-.25,.2),(.65,-.35,.68),(.75,.02,.65),0),
 L=upper((1,-.25,.2),(.65,-.35,.68),(.75,.02,.65),0),
 l=lower((.9,-.24,-.4),(.8,.15,-.5),(.6,.3,-.5)),
 r=lower((.9,-.24,-.4),(.8,.15,-.5),(.6,.3,-.5)))
heavy_hit=preset(drop=.23,lean=24,shift=(0,.09),
 R=upper((.12,.97,-.06),(-.33,.92,.08),(-.20,.95,.15),1),
 L=upper((.22,.95,-.21),(-.14,.95,.14),(-.08,.95,.31),1),
 l=lower((.48,.15,-.78),(.26,.75,-.3),(.15,.65,-.65)),
 r=lower((.48,.15,-.78),(.26,.75,-.3),(.15,.65,-.65)))
heavy_follow=preset(drop=.20,lean=18,
 R=upper((.35,.9,-.22),(.02,.98,-.05),(.02,.95,.27),.8),
 L=upper((.35,.9,-.22),(.02,.98,-.05),(.02,.95,.27),.8))
HEAVY=[(0,BASE),(.24,heavy_draw),(.4,heavy_draw),(.50,heavy_hit),(.68,heavy_follow),(1,BASE)]
# Throw from lower (bandaged) hand while the large claw frames the action and the other lower hand helps gather.
throw_load=preset(drop=.15,lean=-9,roll=-5,twist=28,
 R=upper((.8,-.3,-.5),(.65,.15,.72),(.45,.55,.60),.15),
 L=upper((.8,.2,-.5),(.43,.62,.58),(.25,.75,.6),.18),
 r=lower((.65,-.45,.2),(.4,-.2,.9),(.3,.2,.85)),
 l=lower((.42,.32,-.81),(.26,.74,.3),(.2,.75,.54)))
throw_out=preset(drop=.19,lean=20,twist=-32,shift=(.04,.085),
 R=upper((.95,-.22,-.3),(.65,.25,.71),(.35,.7,.48),.14),
 L=upper((.82,-.18,-.50),(.54,.45,.60),(.25,.8,.5),.18),
 r=lower((.12,.99,.0),(.07,.98,.1),(.08,.98,-.12)),
 l=lower((.55,-.18,-.82),(.45,.24,-.82),(.3,.5,-.75)))
THROW=[(0,BASE),(.18,throw_load),(.43,throw_load),(.50,throw_out),(.69,throw_out),(1,BASE)]
# Toss: both claws gather low at the front, scoop up around the head, then release behind.
toss_grab=preset(drop=.26,lean=26,
 R=upper((.26,.87,-.31),(-.06,.76,-.59),(.0,.82,.57),.92),
 L=upper((.26,.87,-.31),(-.06,.76,-.59),(.0,.82,.57),.92),
 l=lower((.52,.36,-.72),(.4,.7,.4),(.3,.8,.4)),r=lower((.52,.36,-.72),(.4,.7,.4),(.3,.8,.4)))
toss_raise=preset(drop=.06,lean=-14,
 R=upper((.4,.42,.75),(.18,-.12,.97),(.1,-.35,.87),.97),
 L=upper((.40,.42,.75),(.18,-.12,.97),(.1,-.35,.87),.97),
 l=lower((.55,.2,-.72),(.30,.55,.70),(.1,.45,.9)),r=lower((.55,.2,-.72),(.30,.55,.70),(.1,.45,.9)))
toss_release=preset(drop=.035,lean=-22,head=-9,
 R=upper((.46,-.4,.78),(.33,-.82,.30),(.24,-.93,.15),0),
 L=upper((.46,-.4,.78),(.33,-.82,.30),(.24,-.93,.15),0),
 l=lower((.68,.35,-.62),(.5,.25,.80),(.45,.28,.85)),r=lower((.68,.35,-.62),(.5,.25,.80),(.45,.28,.85)))
TOSS=[(0,BASE),(.18,toss_grab),(.32,toss_raise),(.45,toss_release),(.65,toss_release),(1,BASE)]
# Steam crouch: drop below own claws and then pop back into the guarded stalk.
duck_fold=preset(drop=.28,lean=28,head=14,
 R=upper((.67,.43,-.51),(.40,.92,.15),(.13,.66,.75),.75),
 L=upper((.67,.43,-.51),(.40,.92,.15),(.13,.66,.75),.75),
 l=lower((.25,.5,-.84),(.30,.9,.40),(.1,.72,.50)),r=lower((.25,.5,-.84),(.30,.9,.40),(.1,.72,.50)))
DUCK=[(0,BASE),(.18,duck_fold),(.65,duck_fold),(1,BASE)]
# Jar throw: two little hands scoop the invisible prop, upper claws sweep outward for a broad silhouette.
pot_gather=preset(drop=.2,lean=12,
 R=upper((.91,.12,-.38),(.7,.24,.60),(.55,.60,.58),.15),
 L=upper((.91,.12,-.38),(.7,.24,.60),(.55,.60,.58),.15),
 r=lower((.42,.55,-.70),(-.10,.9,.43),(-.14,.82,.53)),
 l=lower((.42,.55,-.70),(-.10,.9,.43),(-.14,.82,.53)))
pot_send=preset(drop=.12,lean=18,shift=(0,.08),
 R=upper((.92,-.12,-.35),(.55,-.08,.83),(.3,.52,.8),.1),
 L=upper((.92,-.12,-.35),(.55,-.08,.83),(.3,.52,.8),.1),
 r=lower((.22,.97,.02),(.10,.98,.14),(.10,.96,.15)),
 l=lower((.22,.97,.02),(.10,.98,.14),(.10,.96,.15)))
POT=[(0,BASE),(.17,pot_gather),(.4,pot_gather),(.5,pot_send),(.67,pot_send),(1,BASE)]
# Ramen: raised four limbs and distinct overhead silhouette, double slam straight forward at impact.
cast_up=preset(drop=.045,lean=-9,head=-19,
 R=upper((.60,.12,.78),(.36,.0,.92),(.25,.18,.93),.15),
 L=upper((.60,.12,.78),(.36,.0,.92),(.25,.18,.93),.15),
 r=lower((.80,.10,.58),(.65,.3,.6),(.28,.65,.7)),l=lower((.80,.10,.58),(.65,.3,.6),(.28,.65,.7)))
cast_hit=preset(drop=.26,lean=28,shift=(0,.085),
 R=upper((.55,.78,-.31),(.12,.79,-.60),(.08,.92,-.31),.93),
 L=upper((.55,.78,-.31),(.12,.79,-.60),(.08,.92,-.31),.93),
 r=lower((.55,.58,-.65),(.3,.70,-.5),(.22,.50,-.78)),l=lower((.55,.58,-.65),(.3,.70,-.5),(.22,.50,-.78)))
CAST=[(0,BASE),(.26,cast_up),(.46,cast_up),(.57,cast_hit),(.76,cast_hit),(1,BASE)]
# Hit: three quick beats, the upper pincers recoil and lower arms flail independently.
hit_back=preset(drop=.12,lean=-22,roll=12,twist=18,head=-17,shift=(.02,-.075),
 R=upper((.86,-.38,.26),(.55,-.15,.79),(.46,.32,.81),.0),
 L=upper((.80,.15,-.58),(.61,.32,.64),(.38,.7,.52),.52),
 r=lower((.7,-.45,-.48),(.62,-.35,-.65),(.4,.15,-.79)),
 l=lower((.72,.55,-.34),(.30,.75,.34),(.3,.55,.68)))
HIT=[(0,BASE),(.21,hit_back),(.48,duck_fold),(1,BASE)]
CLIPS={
 'idle':(idle,2.4,True),'walk':(lambda t:locomote(t,False),.62,True),'run':(lambda t:locomote(t,True),.32,True),
 'sidestep':(sidestep,.33,True),'hit':(lambda t:keyed(HIT,t),.42,False),
 'attack':(lambda t:keyed(ATTACK,t),.50,False),'attack_left':(lambda t:flips(keyed(ATTACK,t)),.50,False),
 'heavy':(lambda t:keyed(HEAVY,t),.82,False),'throw':(lambda t:keyed(THROW,t),1.0,False),
 'toss':(lambda t:keyed(TOSS,t),.8,False),'duck':(lambda t:keyed(DUCK,t),.56,False),
 'pot':(lambda t:keyed(POT,t),.83,False),'cast':(lambda t:keyed(CAST,t),1.,False)
}
# Export every clip as a named NLA track, every bone keyed every frame to prevent runtime clip blending from
# inheriting a previous jaw, lower-arm or pose transform, quaternion hemisphere stable for glTF interpolation.
rig.animation_data_create()
speeds={}
for name,(fn,length,loop) in CLIPS.items():
    AIM_PREV.clear(); IS_LOOP=loop
    act=bpy.data.actions.new(name);act.use_fake_user=True;rig.animation_data.action=act
    n=max(2,round(length*FPS));last={};track=[];maxturn=0.;maxbone=None
    for f in range(n+1):
        t=(f%n)/n if loop else f/n
        PHASE=t
        pose(fn(t))
        track.append(tuple(sole(k) if k in SOLE else head(s+'ToeBase') for k,(s,_) in SIDES.items()))
        for pb in rig.pose.bones:
            q=pb.rotation_quaternion
            if pb.name in last:
                if q.dot(last[pb.name])<0:
                    pb.rotation_quaternion=-q;q=pb.rotation_quaternion
                delta=math.degrees(q.rotation_difference(last[pb.name]).angle)
                if delta>maxturn:maxturn=delta;maxbone=(pb.name,f)
            last[pb.name]=q.copy()
            pb.keyframe_insert(data_path='rotation_quaternion',frame=f)
            pb.keyframe_insert(data_path='location',frame=f)
    floor=min(x.z for pair in track for x in pair)
    if name in ('walk','run'):
        vals=[]
        for i in range(n):
            for s in range(2):
                a,b=track[i][s],track[i+1][s]
                if abs(a.z-floor)<.032 and abs(b.z-floor)<.032 and b.y>a.y:vals.append((b.y-a.y)*FPS*VIEW)
        speeds[name]=statistics.median(vals) if vals else 0.
    print(f'[gochu] {name}: frames {n}, floor {floor:+.3f} m, max interframe rotation {maxturn:.1f}° {maxbone}',flush=True)
rig.animation_data.action=None
for t in list(rig.animation_data.nla_tracks):rig.animation_data.nla_tracks.remove(t)
for act in [a for a in bpy.data.actions if a.name in CLIPS]:
    t=rig.animation_data.nla_tracks.new();t.name=act.name
    st=t.strips.new(act.name,0,act)
    if hasattr(st,'action_slot') and act.slots:st.action_slot=act.slots[0]
reset()
print('[gochu] measured gait (drawn):',speeds)
bpy.ops.object.select_all(action='DESELECT')
rig.select_set(True);mesh.select_set(True);bpy.context.view_layer.objects.active=rig
bpy.ops.export_scene.gltf(filepath=out,export_format='GLB',use_selection=True,export_yup=True,export_skins=True,export_animations=True,export_animation_mode='NLA_TRACKS',export_force_sampling=True,export_image_format='JPEG')
print('[gochu] wrote',out,flush=True)
