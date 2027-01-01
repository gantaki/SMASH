"""Fit small upper-arm corrections to clear the axe from Grakk's body, helmet and shield.
Run Blender with -- input.glb output.json, then grakk_wrist_apply.py to patch only RightArm keys.
The wrist and fingers remain unchanged. Uses a bounded rotation lattice plus temporal optimization.
"""
import bpy,sys,json, math,numpy as np
from mathutils import Vector, Quaternion
from mathutils.bvhtree import BVHTree
src,dst=sys.argv[sys.argv.index('--')+1:]
bpy.ops.wm.read_factory_settings(use_empty=True);bpy.ops.import_scene.gltf(filepath=src)
arm=next(o for o in bpy.data.objects if o.type=='ARMATURE');body=max((o for o in bpy.data.objects if o.type=='MESH'),key=lambda o:len(o.data.vertices))
arm.animation_data_create()
for tr in list(arm.animation_data.nla_tracks):arm.animation_data.nla_tracks.remove(tr)
g={v.index:v.name for v in body.vertex_groups};pts=[{g[a.group]:a.weight for a in v.groups} for v in body.data.vertices]
body.data.calc_loop_triangles();faces=[tuple(t.vertices) for t in body.data.loop_triangles]
axe=[f for f in faces if all(pts[i].get('Axe',0)>.9 for i in f)]
targets=[f for f in faces if all(pts[i].get('Axe',0)+sum(v for k,v in pts[i].items() if k.startswith('RightHand') or k in ('RightForeArm','RightArm','RightShoulder'))<.5 for i in f)]
verts=sorted(set(i for f in axe for i in f)); remap={i:k for k,i in enumerate(verts)};axef=[tuple(remap[i] for i in f) for f in axe]
# bounded corrections around the pivot of the upper arm. Rotations are in current upper-arm local axes.
rotvec=[(0.,0.,0.)]
for a in (4,8,12,16,20):
 for az in np.arange(0,2*math.pi,math.pi/4):
  rotvec.append((a*math.cos(az),0,a*math.sin(az)))
for a in (5,10,15,-5,-10,-15):
 rotvec.append((0,a,0))
for a in (10,16):
 for az in np.arange(0,2*math.pi,math.pi/2):
  for y in (-7,7):rotvec.append((a*math.cos(az),y,a*math.sin(az)))
rv=np.array(rotvec)
qs=[Quaternion(Vector(v).normalized(),math.radians(np.linalg.norm(v))) if np.linalg.norm(v)>1e-5 else Quaternion() for v in rv]
rm=np.array([np.array(q.to_matrix()) for q in qs])
mag=np.linalg.norm(rv,axis=1);delta=np.linalg.norm(rv[:,None]-rv[None,:],axis=2)
s=bpy.context.scene;result={}
for a in bpy.data.actions:
 name=a.name.split('_Armature')[0]
 if name not in ('attack','cast'):continue
 arm.animation_data.action=a
 frames=np.arange(round(a.frame_range[0]),round(a.frame_range[1])+1)
 costs=[];raw=[]
 for f in frames:
  # Retest quarter-frame points around each key for the tiny interpolated contacts.
  focus=(7<=f<=11 if name=='attack' else 15<=f<=20)
  sample=np.clip(np.array([f-.5,f-.25,f,f+.25,f+.5]) if focus else np.array([f]),frames[0],frames[-1])
  hit=np.zeros(len(rm),dtype=int)
  for fsub in sample:
   s.frame_set(int(fsub),subframe=float(fsub-int(fsub)));bpy.context.view_layer.update();ev=body.evaluated_get(bpy.context.evaluated_depsgraph_get());m=ev.to_mesh()
   co=np.array([tuple(ev.matrix_world@v.co) for v in m.vertices]);A=arm.matrix_world@arm.pose.bones['RightArm'].matrix
   rr=np.array(A.to_3x3().normalized());p=np.array(A.translation)
   srcs=co[verts];q=(srcs-p)@rr
   static=BVHTree.FromPolygons(co.tolist(),targets,all_triangles=True)
   for k,M in enumerate(rm):
    vv=(q@M.T)@rr.T+p
    hit[k]+=len(BVHTree.FromPolygons(vv.tolist(),axef,all_triangles=True).overlap(static))
   ev.to_mesh_clear()
  raw.append(hit);hits=np.array(hit)
  # Zero contacts preferred over smallest correction. Smoothness discourages abrupt changes.
  costs.append(4*(mag/15)**2 + np.where(hits>0,140+2.0*hits,0))
  print(name,int(f),'baseline',hit[0],'best',int(min(hits)),flush=True)
 costs=np.array(costs);dp=np.full_like(costs,np.inf);back=np.zeros_like(costs,dtype=int)
 # Preserve shared carry on actions whose ends are collision-free.
 dp[0]=costs[0]
 if raw[0][0]==0 and name!='leap':dp[0,1:]=np.inf
 trans=1.25*(delta/7)**2;trans[delta>18]=np.inf
 for k in range(1,len(frames)):
  row=dp[k-1,:,None]+trans;back[k]=np.argmin(row,axis=0);dp[k]=costs[k]+np.min(row,axis=0)
 end=0 if raw[-1][0]==0 and name!='leap' and np.isfinite(dp[-1,0]) else int(np.argmin(dp[-1]))
 ids=[end]
 for k in range(len(frames)-1,0,-1):
  end=back[k,end];ids.append(end)
 ids=ids[::-1]
 result[name]=[{'frame':int(f),'quat_xyzw':[qs[k].x,qs[k].y,qs[k].z,qs[k].w]} for f,k in zip(frames,ids)]
 print('RESULT',name,'old collisions',sum(v[0]>0 for v in raw),'new',sum(v[k]>0 for v,k in zip(raw,ids)),'max correction',round(max(mag[ids]),1),'rotations',rv[ids].tolist(),flush=True)
 open(dst,'w').write(json.dumps(result,indent=2))
