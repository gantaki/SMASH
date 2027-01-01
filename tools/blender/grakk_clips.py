"""Grakk's planted combat stance, separate axe and shield silhouettes and readable strikes."""
def arm(a, b, mode, d, face):
    return {"arm": a, "forearm": b, "curl": 65, "spread": 1, mode: {"dir": d, "face": face}}
def axe(a=None,b=None,d=None,face=None):
    return arm(a or {"O":.7,"U":-.75,"F":.1}, b or {"F":.85,"U":.37,"O":.12},
               "prop",d or {"U":.7,"F":.7,"O":.18},face or {"O":1})
def shield(a=None,b=None,d=None,face=None):
    return arm(a or {"O":.65,"U":-.75,"F":.12},b or {"F":.65,"U":.55,"O":-.22},
               "shield",d or {"U":1,"O":.1},face or {"F":1})
CARRY={"R":axe(),"L":shield()}
POSES={
    "carry":CARRY,
    "chop_cock":{"square":1,"drop":.045,"lean":[("U",30),("S",-12)],
        "R":axe({"O":.45,"U":.88,"F":-.1},{"U":.8,"F":-.4},{"U":1,"F":-.5},{"O":1}),
        "L":shield({"O":.7,"U":-.55},{"F":.8,"U":.4})},
    "chop_cut":{"square":1,"drop":.15,"shift":{"F":.09},"lean":[("U",-18),("S",19)],
        "R":axe({"F":1,"U":-.2,"O":.1},{"F":.85,"U":-.5},{"F":.6,"U":-.8},{"O":1}),
        "L":shield({"O":.9,"U":-.4},{"F":.5,"U":.7})},
    "chop_hold":{"square":1,"drop":.1,"lean":[("U",-15),("S",14)],
        "R":axe({"F":.8,"U":-.4,"O":.1},{"F":.7,"U":-.6},{"F":.65,"U":-.76},{"O":1}),
        "L":shield()},
    "throw_load":{"square":1,"drop":.085,"shift":{"F":-.055},"lean":[("U",43),("S",-10)],
        "R":axe({"O":.75,"U":.6,"F":-.2},{"U":.8,"F":-.5},{"U":.7,"F":-.7},{"O":1}),
        "L":shield({"O":.5,"U":-.4,"F":.65},{"F":.7,"U":.5})},
    "throw_release":{"square":1,"drop":.075,"shift":{"F":.08},"lean":[("U",-33),("S",17)],
        "R":axe({"F":.95,"U":.2,"O":.05},{"F":1,"U":.04},{"F":1,"U":.15},{"O":1}),
        "L":shield({"O":.85,"U":-.5},{"F":.7,"U":.5})},
    "throw_follow":{"square":1,"drop":.105,"lean":[("U",-26),("S",23)],
        "R":axe({"F":.8,"U":-.5},{"F":.7,"U":-.7},{"F":1,"U":-.4},{"O":1}),"L":shield()},
    "guard":{"square":1,"drop":.12,"lean":[("S",9)],"head":[("S",-8)],
        "R":axe({"O":.75,"U":-.6},{"F":.6,"U":.45},{"U":.7,"F":.45},{"O":1}),
        "L":shield({"F":.65,"O":.65,"U":-.35},{"F":.6,"U":.6,"O":-.3},{"U":1},{"F":1})},
    "shove_wind":{"square":1,"drop":.12,"shift":{"F":-.045},"lean":[("U",-22),("S",2)],
        "R":axe(),"L":shield({"O":.7,"U":-.5,"F":-.3},{"F":.5,"U":.7,"O":-.15})},
    "shove_hit":{"square":1,"drop":.08,"shift":{"F":.13},"lean":[("U",22),("S",15)],
        "R":axe({"O":.75,"U":-.55,"F":-.2},{"F":.4,"U":.65}),"L":shield({"F":1,"O":.18,"U":.1},{"F":1,"U":.1},{"U":1},{"F":1})},
    "shove_hold":{"square":1,"drop":.10,"shift":{"F":.07},"lean":[("S",9)],
        "R":axe(),"L":shield({"F":.9,"O":.25,"U":-.25},{"F":.8,"U":.45})},
    "rally":{"square":1,"drop":-.035,"lean":[("S",-12)],"head":[("S",-8)],
        "R":axe({"O":.45,"U":.85,"F":.15},{"U":1,"F":.15},{"U":1},{"O":1}),
        "L":shield({"O":.75,"U":-.6},{"F":.65,"U":.25})},
    "plant":{"square":1,"drop":.12,"lean":[("S",19)],"shift":{"F":.06},
        "R":axe({"F":.8,"U":-.4,"O":.3},{"F":.75,"U":-.25},{"U":1},{"O":1}),
        "L":shield({"O":.8,"U":-.45},{"F":.6,"U":.4})},
    "jump_crouch":{"square":1,"drop":.17,"lean":[("S",19)],"R":axe({"O":.9,"U":-.45,"F":-.1},{"F":.85,"U":.4}),"L":shield()},
    "jump_up":{"square":1,"lean":[("S",-12)],"thigh":{"F":.5,"U":-.85},"shin":{"F":-.45,"U":-.9},
        "R":axe({"O":.7,"U":.7},{"U":.8,"F":.35},{"U":1},{"O":1}),
        "L":shield({"O":.8,"U":.1,"F":.4},{"F":.7,"U":.5})},
    "jump_land":{"square":1,"drop":.19,"lean":[("S",20)],"R":axe({"F":.9,"U":-.4},{"F":.85,"U":-.5},{"F":.9,"U":-.5},{"O":1}),"L":shield()},
    "spin":{"square":1,"drop":.12,"lean":[("roll",-10),("S",7)],
        "R":axe({"O":1,"U":-.05},{"O":1,"F":.1},{"O":1,"U":.1},{"U":1}),
        "L":shield({"O":.22,"U":-.8,"F":.5},{"F":.4,"U":.8,"O":-.45},{"U":1},{"F":1})},
}
GRAKK={
    "prop":{"bone":"Axe","head_from":.55,"top":True},
    "shield":"Shield","settle":True,"absolute_fingers":True,
    "carry":{"bone":"Axe","clips":["idle","walk","run","hit"],"pose":"carry"},
    "drop":["bash"],
    "poses":POSES,"clips":{
        "attack":{"base":"idle","keys":[(0,"base"),(6,"chop_cock"),(12,"chop_cut"),(15,"chop_hold"),(21,"base")]},
        "cast":{"base":"idle","keys":[(0,"base"),(7,"throw_load"),(12,"throw_load"),(13,"throw_release"),(17,"throw_follow"),(25,"base")]},
        "guard":{"base":"idle","keys":[(0,"base"),(3,"guard"),(24,"guard")]},
        "shove":{"base":"idle","keys":[(0,"base"),(4,"shove_wind"),(8,"shove_hit"),(10,"shove_hold"),(16,"base")]},
        "plant":{"base":"idle","keys":[(0,"base"),(5,"rally"),(10,"plant"),(14,"plant"),(20,"base")]},
        "leap":{"base":"idle","keys":[(0,"jump_crouch"),(3,"jump_up"),(8,"jump_up"),(12,"jump_land"),(15,"jump_land")]},
        "spin":{"base":"idle","keys":[(0,"spin"),(12,"spin"),(24,"spin")]},
    }
}
