"""Audit every imported action at quarter-frame samples, actual skinned surface, no render.
blender -b -P audit.py -- path.glb output_dir
"""
import bpy, sys, json, numpy as np, re
from pathlib import Path
src,out=sys.argv[sys.argv.index('--')+1:];out=Path(out);out.mkdir(parents=True,exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
sc=bpy.context.scene
sc.render.fps=24
arm=next(o for o in bpy.data.objects if o.type=='ARMATURE')
mesh=max((o for o in bpy.data.objects if o.type=='MESH'),key=lambda o:len(o.data.vertices))
arm.animation_data_create()
for tr in list(arm.animation_data.nla_tracks):arm.animation_data.nla_tracks.remove(tr)
arm.animation_data.action=None
for pb in arm.pose.bones:pb.matrix_basis.identity()
bpy.context.view_layer.update()
# Use vertex data in world space, preserve UV seam mapping, all actual indexed edges.
def coords(m):
 a=np.empty(len(m.vertices)*3,np.float32);m.vertices.foreach_get('co',a);a=a.reshape(-1,3)
 M=np.array(mesh.matrix_world);return a@M[:3,:3].T+M[:3,3]
P=coords(mesh.data);E=np.empty(len(mesh.data.edges)*2,np.int32);mesh.data.edges.foreach_get('vertices',E);E=E.reshape(-1,2)
base=np.linalg.norm(P[E[:,0]]-P[E[:,1]],axis=1)
good=base>0.0015
weights=[]
names={g.index:g.name for g in mesh.vertex_groups}
for v in mesh.data.vertices: weights.append({names[g.group]:round(g.weight,4) for g in v.groups if g.weight>.001})
mesh.data.calc_loop_triangles();F=np.empty(len(mesh.data.loop_triangles)*3,np.int32);mesh.data.loop_triangles.foreach_get('vertices',F);F=F.reshape(-1,3)
A=np.linalg.norm(np.cross(P[F[:,1]]-P[F[:,0]],P[F[:,2]]-P[F[:,0]]),axis=1)*.5
actlist=list(bpy.data.actions)
maxr=np.ones(len(E));minr=np.ones(len(E));maxa=np.ones(len(F));min_a=np.ones(len(F));max_time=np.zeros(len(E));max_clip=np.full(len(E),-1,int)
report=[];poses=[]
for ai,act in enumerate(actlist):
 arm.animation_data.action=act
 start,end=act.frame_range
 worst=1.;p99=1.;per=[];max_s=np.ones(len(E));min_s=np.ones(len(E));max_area=np.ones(len(F));min_area=np.ones(len(F))
 ts=np.linspace(start,end,max(1,round((end-start)*4))+1)
 for t in ts:
  f=int(t);sc.frame_set(f,subframe=float(t-f));bpy.context.view_layer.update()
  evaluated=mesh.evaluated_get(bpy.context.evaluated_depsgraph_get());ev=evaluated.to_mesh();Q=coords(ev);evaluated.to_mesh_clear()
  if not np.isfinite(Q).all():raise ValueError('nonfinite vertex')
  dist=np.linalg.norm(Q[E[:,0]]-Q[E[:,1]],axis=1)
  ratio=np.divide(dist,base,out=np.ones_like(dist),where=good)
  area=np.linalg.norm(np.cross(Q[F[:,1]]-Q[F[:,0]],Q[F[:,2]]-Q[F[:,0]]),axis=1)*.5
  ar=np.divide(area,A,out=np.ones_like(area),where=A>2e-6)
  mask=ratio>maxr;max_time[mask]=t;max_clip[mask]=ai
  maxr=np.maximum(maxr,ratio);minr=np.minimum(minr,ratio);max_s=np.maximum(max_s,ratio);min_s=np.minimum(min_s,ratio)
  max_area=np.maximum(max_area,ar);min_area=np.minimum(min_area,ar);maxa=np.maximum(maxa,ar);min_a=np.minimum(min_a,ar)
  score=float(np.quantile(ratio[good],.999));per.append((float(t),score,float(ratio.max()),int((ratio>2).sum()),float(np.quantile(ar,.999))))
 # Summaries count unique edges across whole clip, not merely one pose.
 hot=np.argsort(max_s)[-12:][::-1]
 entry={'clip':act.name,'samples':len(ts),'p99_max':float(np.quantile(max_s[good],.99)),'p999_max':float(np.quantile(max_s[good],.999)),'worst':float(max_s.max()),'edges_gt_2':int((max_s>2).sum()),'edges_gt_3':int((max_s>3).sum()),'edges_lt_025':int((min_s<.25).sum()),'faces_area_gt_4':int((max_area>4).sum()),'faces_area_lt_01':int((min_area<.1).sum()),'worst_frame':max(per,key=lambda x:x[1]),'hot_edges':[{'eid':int(e),'ratio':float(max_s[e]),'len':float(base[e]),'center':P[E[e]].mean(0).round(4).tolist(),'v':E[e].tolist(),'w':[weights[v] for v in E[e]]} for e in hot]}
 report.append(entry)
 print('AUDIT',act.name,'samples',len(ts),'p99',round(entry['p99_max'],3),'max',round(entry['worst'],3),'gt2',entry['edges_gt_2'],'gt3',entry['edges_gt_3'],'collapse',entry['edges_lt_025'],flush=True)
np.savez_compressed(out/'audit.npz',P=P,E=E,F=F,base=base,maxr=maxr,minr=minr,maxa=maxa,min_a=min_a,max_time=max_time,max_clip=max_clip)
(out/'report.json').write_text(json.dumps({'file':src,'vertices':len(P),'edges':len(E),'faces':len(F),'clips':report,'edge_len_cutoff':.0015,'weights':weights},indent=1))
print('TOTAL samples',sum(e['samples'] for e in report),'p99',float(np.quantile(maxr[good],.99)),'gt2',int((maxr>2).sum()),'worst',float(maxr.max()))
