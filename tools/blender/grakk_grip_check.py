import bpy,sys,numpy as np
from mathutils.bvhtree import BVHTree
bpy.ops.wm.read_factory_settings(use_empty=True);bpy.ops.import_scene.gltf(filepath=sys.argv[-1])
arm=next(o for o in bpy.data.objects if o.type=='ARMATURE');body=max((o for o in bpy.data.objects if o.type=='MESH'),key=lambda o:len(o.data.vertices));arm.animation_data_create()
for tr in list(arm.animation_data.nla_tracks):arm.animation_data.nla_tracks.remove(tr)
g={v.index:v.name for v in body.vertex_groups}
pts=[{g[a.group]:a.weight for a in v.groups} for v in body.data.vertices]
body.data.calc_loop_triangles()
# Shield plate face excludes new handle at its inner side using original positions (handle appended last).
# Using all vertices of rigid shield and hand-weighted tris, then classify collisions by local shield-plane.
left=arm.data.bones['LeftHand'];inv=(arm.matrix_world@left.matrix_local).inverted()
rest=[inv@body.matrix_world@v.co for v in body.data.vertices]
from mathutils import Vector
kn=[inv@arm.matrix_world@arm.data.bones['LeftHand'+f+'1'].head_local for f in ('Index','Middle','Ring','Pinky')]
mid=sum(kn,Vector())/4
pn=-(kn[0].cross(kn[3])).normalized()
faces=[tuple(t.vertices) for t in body.data.loop_triangles]
plate=[f for f in faces if all(pts[i].get('Shield',0)>.9 and (rest[i]-mid).dot(pn)<-5.5 for i in f)]
hand=[f for f in faces if all(sum(v for k,v in pts[i].items() if k.startswith('LeftHand'))>.25 for i in f)]
s=bpy.context.scene; worst=0;total=0
for a in bpy.data.actions:
 arm.animation_data.action=a
 for f in np.linspace(*a.frame_range,9):
  s.frame_set(int(f),subframe=float(f-int(f)));bpy.context.view_layer.update()
  ev=body.evaluated_get(bpy.context.evaluated_depsgraph_get());m=ev.to_mesh()
  coords=[ev.matrix_world@v.co for v in m.vertices]
  bt1=BVHTree.FromPolygons(coords,plate,all_triangles=True);bt2=BVHTree.FromPolygons(coords,hand,all_triangles=True)
  collisions=len(bt1.overlap(bt2));total+=1;worst=max(worst,collisions)
  if collisions: print('overlap',a.name,float(f),collisions,flush=True)
  ev.to_mesh_clear()
print('shield plate/hand',len(plate),len(hand),'triangles, pose samples',total,'max overlap pairs',worst)
