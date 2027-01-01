"""Check decoded packed rigid R props in Blender.
Decode assets with tools/characters/unpack.mjs into one directory, then
blender -b --python tools/blender/r_props_check.py -- <decoded directory>.
"""
import bpy,sys,json
from pathlib import Path
from mathutils import Vector
from mathutils.bvhtree import BVHTree
root=Path(sys.argv[-1])
results={}
for f in root.glob('*.glb'):
 bpy.ops.wm.read_factory_settings(use_empty=True);bpy.ops.import_scene.gltf(filepath=str(f));bpy.context.view_layer.update()
 vs=[];fs=[]
 for obj in [o for o in bpy.data.objects if o.type=='MESH']:
  mesh=obj.data;off=len(vs);vs.extend(obj.matrix_world@v.co for v in mesh.vertices);mesh.calc_loop_triangles();fs.extend(tuple(off+i for i in t.vertices) for t in mesh.loop_triangles)
 bvh=BVHTree.FromPolygons(vs,fs,all_triangles=True)
 lo=[min(v[i] for v in vs) for i in range(3)];hi=[max(v[i] for v in vs) for i in range(3)]
 zmin=-.45 if f.stem=='kimchiJar' else 0
 assert abs(lo[2]-zmin)<.003,(f.stem,lo)
 info={'triangles':len(fs),'min':lo,'max':hi}
 if f.stem in ['anchor','shuttle']:
  y=1.54 if f.stem=='anchor' else 1.96
  # The thread/chain is exactly the center of a hole, not a point embedded in the mesh.
  assert bvh.ray_cast(Vector((0,-4,y)),Vector((0,1,0)),8)[0] is None, f.stem
  assert bvh.ray_cast(Vector((0,4,y)),Vector((0,-1,0)),8)[0] is None, f.stem
  info['eye_clear_at']=y
 if f.stem=='stake':
  checks=[]
  for x,y in [(0,0),(.2,0),(-.2,0),(0,.2),(0,-.2)]:
   hit=bvh.ray_cast(Vector((x,y,3)),Vector((0,0,-1)),4)[0]
   assert hit is not None and abs(hit.z-1.95)<.035,(x,y,hit)
   checks.append(hit.z)
  info['perch_top']=checks
 results[f.stem]=info
print('RESULTS',json.dumps(results))
