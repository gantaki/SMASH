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

# Always leave air between the upper arms and the high collar/coat.
low = arm((-.13,.52,-1),(.38,.24,-.93),(.38,.13,-.91),(.18,-1,0),18,7)
guide = arm((.19,.62,-.9),(.82,-.18,.49),(.85,-.15,.42),(.13,-.78,.5),16,10)
cup = arm((.25,.65,-.75),(.64,-.40,.65),(.56,-.36,.73),(.58,-.68,-.4),25,12)
draw = arm((-.46,.80,-.48),(.62,.11,.78),(.60,.20,.78),(.80,-.58,-.12),29,14)
send = arm((1,.26,-.21),(1,-.14,.22),(1,-.15,.16),(.08,-.80,.58),1,15,8)
hook = arm((.42,.84,-.46),(.68,-.36,.71),(.69,-.37,.63),(.60,-.73,-.09),31,9)
pull = arm((.42,.62,-.72),(.54,-.48,.74),(.52,-.42,.75),(.68,-.68,-.15),22,10)
fan = arm((.52,.90,-.26),(.8,.59,.12),(.8,.57,.13),(.30,.04,-1),2,13)
lift = arm((.20,.86,.36),(.36,.30,.91),(.36,.24,.89),(.81,-.46,-.15),6,12)
wide = arm((.10,1,-.12),(.12,1,-.15),(.15,.92,-.34),(.13,0,-1),3,14)
claw = arm((1,.38,-.12),(1,-.13,.04),(.93,-.12,.27),(.13,-.9,-.22),28,17,11)
ward = arm((.55,.64,-.54),(.84,-.38,.41),(.73,-.34,.56),(.8,-.56,-.09),5,15)
seal = arm((.62,.85,-.48),(.58,.77,-.48),(.47,.70,-.67),(.08,-.22,-1),0,16,8)
trail = arm((-.72,.61,-.42),(-.53,.72,-.46),(-.51,.7,-.49),(.25,-.8,-.4),7,9)

def pose(l=guide,r=low, drop=.045, lean=1, twist=-9, shift=.018, roll=0, gaze=0, feet=None):
    return {"feet":feet or {"L":{"F":.11},"R":{"F":-.11}}, "drop":drop,
            "shift":{"S":shift}, "hips":[("U", -5)],
            "lean":[("S",lean),("U",twist+5),("roll",roll)],
            "head":[("S",gaze-lean*.7),("U",-twist*.82),("roll",-roll*.6)], "L":l,"R":r}

idle=pose()
clips={}
def action(name,*keys):
    clips[name]={"base":"rest","keys":keys}

action("idle",(0,idle),(20,pose(cup,low,.035,-2,-13,.026,-1,-2)),
       (42,pose(guide,cup,.047,2,-6,.008,1,2)),(64,pose(guide,low,.05,1,-8,.016)),(84,idle))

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
            p[side]=arm((.50*swing-.12,.57-.07*swing,-1),
                        (.82+.15*swing,.10-.20*swing,.16+.65*swing if run else -.58+.28*swing),
                        (.84,.03,.11+.59*swing if run else -.61+.23*swing),(.08,-1,-.12),15,7)
        keys.append((frame,p))
    return keys
action("walk",*stride(False))
action("run",*stride(True))
action("hit",(0,idle),(3,pose(fan,trail,.10,-13,16,-.035,9,-7)),(7,pose(cup,guide,.08,6,-2,.015,-3)),(13,idle))

# Orb: a quick scoop with a small claw curl. The left hand keeps her balance.
action("orb",(0,idle),(4,pose(guide,draw,.072,-6,-24,-.03)),
       (8,pose(low,send,.056,11,17,.032,0,-3)),(11,pose(guide,fan,.043,5,9)),(18,idle))
# Vein: pinching fingers draw a thread, then reaching straight at the recipient.
action("vein",(0,idle),(3,pose(hook,cup,.06,-4,16,.025)),
       (7,pose(send,ward,.065,7,-12,-.022)),(10,pose(pull,guide,.053,2,4)),(18,idle))
# Wind-up contracts into a forward-thrown silhouette; body travel itself is state-driven.
fold=pose(cup,cup,.14,20,0,0,0,5)
dive=pose(claw,trail,.13,26,8,.0,-4,-8,{"L":{"F":.17,"U":.025},"R":{"F":-.32,"U":.10}})
action("possess",(0,idle),(3,pose(hook,hook,.075,-4,-7,0)),(7,fold),(10,fold))
action("lunge",(0,fold),(2,dive),(6,dive),(8,pose(guide,low,.09,12,0,0)))
action("emerge",(0,pose(cup,cup,.12,16,0,0)),(2,pose(fan,fan,.065,-8,0,0,0,-7)),
       (5,pose(guide,low,.07,8,-5)),(8,idle))
# Instant abilities begin on or immediately adjacent to their release silhouettes.
action("pact",(0,pose(ward,seal,.05,2,0,0)),(3,pose(ward,ward,.055,-3,0,0)),
       (8,pose(guide,low,.042,0,-7)),(14,idle))
# Wound: more force than the primary. Draw back and rake across the body.
action("wound",(0,idle),(4,pose(guide,draw,.06,-7,-25,-.035)),
       (7,pose(pull,hook,.09,3,-23,-.02)),(10,pose(fan,claw,.105,18,23,.045,0,-5)),
       (13,pose(guide,fan,.073,10,14)),(23,idle))
action("summon",(0,pose(low,lift,.03,-5,-10,.02,0,-9)),(4,pose(guide,send,.04,1,7)),
       (8,pose(guide,fan,.045,2,0)),(16,idle))
# Ritual: compress, raise the hands into a crown and stamp the sign down with both palms.
# Her recovery ends before the independent ground pulse. Never animate damage/heal here.
action("rite",(0,idle),(2,pose(cup,cup,.08,9,0,0,0,5)),
       (4,pose(lift,lift,.025,-12,0,0,0,-16)),
       (7,pose(seal,seal,.16,24,0,0,0,9)),
       (10,pose(wide,wide,.08,8,0,0)),(16,idle))

VARGA={"settle":True,"knees_forward":True,"absolute_fingers":True,"clips":clips}
