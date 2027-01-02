"""Varga's own hand-keyed spell language: gather, thread, thrust and ritual.
The X release is sign placement, not the later damage pulse or healing arrival.
The possession lunge and exit have separately timed state-owned clips.
All key times are 24 fps; the runtime aligns strike poses to cast completion.
"""
from math import sin, cos, pi

def d(f, o, u):
    return {"F": f, "O": o, "U": u}

def arm(a, b, f, p, curl=8, spread=8, clav=0):
    return {"arm": d(*a), "forearm": d(*b), "hand": (d(*f), d(*p)),
            "curl": curl, "spread": spread, "clav": clav}

# Game-camera silhouettes are designed in the ground plane first. A hand straight
# forward/up becomes almost invisible behind the head from this camera. Each release
# uses a different line of action; keep the elbows out of the collar and give each
# gesture an exposed opposite arm, with a modest wrist bend and palm facing the spell.
# F, O, U: forward, outward, up. Forearm and fingers stay approximately aligned.
low = arm((-.13,.46,-1),(.26,.26,-.95),(.19,.28,-.96),(.66,-.81,-.05),16,7)
guide = arm((.17,.54,-.90),(.72,.50,-.46),(.73,.48,-.44),(.10,-.58,.81),17,9)
cup = arm((.25,.73,-.60),(.70,-.34,.59),(.68,-.32,.62),(.53,.82,-.12),22,12)
# Wind-up low and outside the right hip: the blood gathers in a visible negative space.
draw = arm((-.62,.85,-.42),(.24,.87,.40),(.26,.85,.39),(.35,-.18,.92),25,11)
send = arm((1,.53,-.14),(1,.18,.13),(.96,.24,.14),(.09,-.65,.76),3,18,8)
hook = arm((.40,.88,-.35),(.78,-.31,.45),(.74,-.35,.51),(.43,.73,-.28),24,13)
pull = arm((.32,.75,-.51),(.85,-.45,.17),(.84,-.43,.2),(.46,.79,-.08),25,9)
fan = arm((.25,1,-.16),(.51,.91,.12),(.54,.84,.12),(.40,-.12,-.91),4,15)
# The summon throws one hand diagonally above the shoulder; not straight up.
lift = arm((.10,.97,.32),(.19,.65,.76),(.21,.62,.75),(.88,-.34,-.03),8,13)
wide = arm((.01,1,-.10),(.09,1,-.19),(.12,.95,-.29),(.26,.05,-1),4,15)
claw = arm((.92,.74,-.26),(1,.56,-.01),(.94,.54,.04),(.13,-.32,-.96),21,17,8)
# Q: palm forward, arm held broad / shoulder high so the shield is not just another shot.
ward = arm((.41,1,.04),(.79,.12,.66),(.76,.11,.69),(.50,-.35,-.37),5,16)
seal = arm((.67,.88,-.43),(.79,.45,-.55),(.78,.45,-.53),(.02,-.40,-1),2,17,5)
trail = arm((-.70,.61,-.43),(-.57,.79,-.30),(-.55,.80,-.28),(.02,-.65,-.76),10,10)
# Reach at an almost right angle to the body for the thread's wide cast silhouette.
thread = arm((.86,.94,-.23),(1,.24,.05),(.98,.22,.07),(.28,-.76,.66),2,15,7)
# Contact of the heavy rake: elbow turned in, other limb counterbalances far outside.
rake = arm((.86,.67,.06),(1,.16,-.19),(.97,.17,-.22),(.40,-.33,-.77),21,16,5)
foldlow = arm((.36,.62,-.80),(.66,-.25,-.53),(.64,-.21,-.57),(.49,.72,-.10),24,8)
# Both hands stamp the floor outward; a sharp low V silhouette at ritual release.
stamp = arm((.55,1,-.61),(.74,.67,-.38),(.72,.65,-.42),(.17,.11,-1),2,17,6)

def pose(l=guide,r=low, drop=.045, lean=1, twist=-9, shift=.018, roll=0, gaze=0, feet=None, drift=0):
    return {"feet":feet or {"L":{"F":.11},"R":{"F":-.11}}, "drop":drop,
            "shift":{"S":shift,"F":drift}, "hips":[("U", -5)],
            "lean":[("S",lean),("U",twist+5),("roll",roll)],
            "head":[("S",gaze-lean*.7),("U",-twist*.82),("roll",-roll*.6)], "L":l,"R":r}

idle=pose()
clips={}
def action(name,*keys):
    clips[name]={"base":"rest","keys":keys}

action("idle",(0,idle),(20,pose(guide,low,.035,-2,-13,.026,-1,-2)),
       (42,pose(cup,low,.052,3,-7,.006,2,2)),(64,pose(guide,low,.05,1,-8,.016)),(84,idle))

def stride(run):
    # Two supporting phases, constant backward foot travel while in contact.
    n,contact,travel=(16,6,.96) if run else (24,14,.78)
    keys=[]
    for frame in range(n+1):
        f=frame%n;t=2*pi*(f-contact/2)/n
        p={"drop":.14 if run else .074,"feet":{},
           "shift":{"U":(-.025 if run else .019)*cos(2*t)},
           "hips":[("U",sin(t)*9),("roll",cos(t)*2.7)],
           "lean":[("U",-sin(t)*16),("S",14 if run else 3),("roll",-cos(t)*3)],
           "head":[("U",sin(t)*7),("S",-10 if run else -2)]}
        for side,off in (("L",0),("R",n//2)):
            q=(f+off)%n
            if q<=contact: foot={"F":travel*(.5-q/contact)}
            else:
                a=(q-contact)/(n-contact); h=sin(pi*a)**(1.3 if run else 1.07)
                foot={"F":travel*(a*a*(3-2*a)-.5)-(.10 if run else .05)*sin(2*pi*a),
                      "U":(.31 if run else .115)*h*(1.12-.5*a),
                      "pitch":(43 if run else 17)*h*(1.25-a)}
            p["feet"][side]=foot
            swing=sin(t-.15)*(1 if side=="L" else -1)
            p[side]=arm((.64*swing-.10,.54-.07*swing,-1),
                        (.53+.62*swing,.24-.08*swing,-.68+.54*swing if run else -.82+.28*swing),
                        (.52+.59*swing,.22,-.69+.51*swing if run else -.85+.27*swing),(.35,-.91,-.12),18,7)
        keys.append((frame,p))
    return keys
action("walk",*stride(False))
action("run",*stride(True))
# Hit: a fast directional recoil; one hand guards, the other opens outside the coat.
action("hit",(0,idle),(3,pose(fan,trail,.105,-17,18,-.050,11,-7,drift=-.055)),
       (7,pose(cup,guide,.079,7,-4,.026,-4,drift=.024)),(13,idle))

# Primary: low outside scoop, then a short decisive unilateral snap. The opposite
# hand stays below the shoulder; two earlier hand shapes assist the arc, not a held pose.
action("orb",(0,idle),(2,pose(low,guide,.056,-3,-14,-.018,3,drift=-.018)),
       (4,pose(low,draw,.085,-9,-28,-.048,6,drift=-.05)),
       (6,pose(guide,hook,.07,4,-12,-.025,4)),
       (8,pose(trail,send,.048,13,16,.041,-5,-4,drift=.09)),
       (9,pose(low,send,.057,10,19,.046,-4,drift=.075)),
       (12,pose(guide,fan,.064,5,9,.028,2)),(18,idle))
# Vein: distinct left-arm thread; the right hand pinches near the ribs before
# the left pushes out. Two different hand heights preserve the silhouette.
action("vein",(0,idle),(3,pose(draw,hook,.064,-7,20,.042,-4,-1,drift=-.04)),
       (5,pose(cup,pull,.074,2,8,.021,-2)),
       (7,pose(thread,foldlow,.062,9,-15,-.042,5,-3,drift=.065)),
       (8,pose(thread,low,.070,7,-11,-.030,4,drift=.05)),
       (11,pose(guide,pull,.058,3,0,-.015,2)),(18,idle))

# Possession: wide gathering to a pronounced, low contraction. The spell's
# travel is state-driven, so keep the following dive compact and both feet above
# the lead edge rather than a suspended running cycle.
fold=pose(foldlow,foldlow,.155,28,-1,0,0,12,drift=.065)
dive=pose(foldlow,trail,.12,35,13,-.025,-8,-8,{"L":{"F":.17,"U":.025},"R":{"F":-.32,"U":.10}},drift=.12)
action("possess",(0,idle),(2,pose(fan,fan,.05,-7,-7,0,0,-8)),
       (4,pose(hook,cup,.11,10,-8,.015,3,4,drift=.035)),(7,fold),(10,fold))
action("lunge",(0,fold),(2,dive),(4,pose(trail,trail,.12,34,2,0,-2,-8,{"L":{"F":.20,"U":.065},"R":{"F":-.28,"U":.11}},drift=.10)),
       (6,dive),(8,pose(foldlow,low,.105,18,0,0)))
action("emerge",(0,fold),(2,pose(fan,wide,.06,-13,4,.02,-3,-10,drift=-.045)),
       (4,pose(wide,lift,.035,-5,-6,-.015,3,-8)),(6,pose(guide,low,.075,10,-5)),(8,idle))

# Q and R are simulation-owned instantaneous casts. Frame zero itself is the
# unmistakable shape; following poses are the exaggerated follow-through.
action("pact",(0,pose(ward,foldlow,.069,2,-13,-.030,6,drift=.025)),
       (2,pose(ward,fan,.046,-7,-8,-.028,2,drift=.035)),
       (5,pose(fan,guide,.063,4,-1,.012,-3)),(9,idle),(14,idle))

# Heavy: larger arc than orb, a side chamber and coil, then the rake; the step
# and counter-arm are held past contact. Same 10/23 release fraction.
action("wound",(0,idle),(3,pose(guide,draw,.068,-9,-25,-.042,5,drift=-.055)),
       (5,pose(pull,wide,.070,-10,-34,-.052,8,drift=-.075)),
       (7,pose(foldlow,hook,.12,8,-27,-.038,6,drift=-.02)),
       (10,pose(trail,rake,.119,22,25,.052,-9,-6,drift=.15)),
       (12,pose(trail,claw,.124,20,20,.034,-7,-4,drift=.11)),
       (15,pose(low,fan,.081,8,10,.020,-3,drift=.04)),(23,idle))
action("summon",(0,pose(foldlow,lift,.028,-8,-13,.04,-6,-11,drift=-.01)),
       (3,pose(low,lift,.040,-5,-8,.030,-4,-9)),
       (6,pose(guide,fan,.050,2,8,.015,2,drift=.032)),(10,pose(guide,low,.045,2,-5)),(16,idle))

# Rite: the grand gesture is the only symmetric overhead-to-downward stamp.
# Its contact is the actual sign placement (f7), never the later damage pulse.
action("rite",(0,idle),(2,pose(foldlow,foldlow,.095,13,0,0,0,7,drift=.015)),
       (4,pose(lift,lift,.028,-15,0,0,0,-18,drift=-.035)),
       (5,pose(wide,wide,.035,-6,0,0,0,-5)),
       (7,pose(stamp,stamp,.177,28,0,0,0,12,drift=.065)),
       (9,pose(stamp,stamp,.176,22,0,0,0,8,drift=.052)),
       (11,pose(fan,fan,.075,8,0,0,0,-3)),(16,idle))

VARGA={"settle":True,"knees_forward":True,"absolute_fingers":True,"clips":clips}
