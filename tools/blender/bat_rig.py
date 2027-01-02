"""SMASH vampire bat: independent articulated wings based on actual Tripo mesh.
Run: blender -b --factory-startup --python tools/blender/bat_rig.py -- raw.glb output_dir
"""
import bpy, bmesh, sys, math, json
import numpy as np
from mathutils import Vector,Quaternion
from pathlib import Path
src,out=sys.argv[sys.argv.index('--')+1:][:2]; out=Path(out);out.mkdir(parents=True,exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
scene=bpy.context.scene
obj=next(o for o in scene.objects if o.type=='MESH');obj.name='VampireBat'
def select(o):
    bpy.ops.object.select_all(action='DESELECT');o.select_set(True);bpy.context.view_layer.objects.active=o
select(obj);bpy.ops.object.transform_apply(location=True,rotation=True,scale=True)
P=np.array([v.co[:] for v in obj.data.vertices]);mn=P.min(0);mx=P.max(0);height=mx[2]-mn[2]
cx=(mn[0]+mx[0])/2;cy=(mn[1]+mx[1])/2
# Weld only duplicated UV-seam positions to keep deformation continuous. Face topology unchanged.
bm=bmesh.new();bm.from_mesh(obj.data);bmesh.ops.remove_doubles(bm,verts=bm.verts,dist=height*1e-6);bm.to_mesh(obj.data);bm.free();obj.data.update()
for v in obj.data.vertices:v.co=(v.co-Vector((cx,cy,mn[2])))/height
P=np.array([v.co[:] for v in obj.data.vertices]);N=len(P)
# Mesh height normalized to 1. All these landmarks are measured against the model, not the concept.
B={
 'Root':((0,0,0),(0,0,.19),None),
 'Body':((0,0,.32),(0,.01,.52),'Root'),
 'Head':((0,.015,.53),(0,-.03,.78),'Body'),
}
for suffix,s in [('L',1),('R',-1)]:
 def p(x,y,z):return (s*x,y,z)
 B['Ear'+suffix]=(p(.14,.07,.64),p(.315,.115,.98),'Head')
 B['Foot'+suffix]=(p(.064,.02,.15),p(.088,-.035,.015),'Body')
 B['Wing'+suffix]=(p(.195,.078,.395),p(.33,.078,.555),'Body')
 B['WingFore'+suffix]=(p(.33,.078,.555),p(.49,.078,.77),'Wing'+suffix)
 B['WingTip'+suffix]=(p(.49,.078,.77),p(1.165,.078,.50),'WingFore'+suffix)
 B['WingDigitMid'+suffix]=(p(.49,.078,.77),p(.84,.078,.245),'WingFore'+suffix)
 B['WingDigitInner'+suffix]=(p(.49,.078,.77),p(.44,.078,.145),'WingFore'+suffix)
rigdata=bpy.data.armatures.new('BatFlightRig');rig=bpy.data.objects.new('BatRig',rigdata);scene.collection.objects.link(rig)
select(rig);bpy.ops.object.mode_set(mode='EDIT')
for n,(head,tail,par) in B.items():
 b=rigdata.edit_bones.new(n);b.head=head;b.tail=tail;b.align_roll(Vector((0,-1,0)))
 if par:b.parent=rigdata.edit_bones[par]
bpy.ops.object.mode_set(mode='OBJECT')
def smooth(a,b,x):
 t=np.clip((x-a)/(b-a),0,1);return float(t*t*(3-2*t))
def blend(a,b,t):
 r={k:v*(1-t) for k,v in a.items()}
 for k,v in b.items(): r[k]=r.get(k,0)+v*t
 return r
def dseg(q,n):
 a,b,_=B[n];a=np.array(a);b=np.array(b);v=b-a;t=np.clip(np.dot(q-a,v)/np.dot(v,v),0,1);return np.linalg.norm(q-a-v*t)
W=[]
for q in P:
 x,y,z=q;ax=abs(x);s='L' if x>=0 else 'R'
 # Rigid head and body, blended only at neck; preserve facial features.
 w=blend({'Body':1.},{'Head':1.},smooth(.48,.62,z))
 if z<.19:
  w=blend(w,{'Foot'+s:1.},(1-smooth(.12,.20,z))*smooth(.012,.055,ax))
 # The ears are separate in the silhouette and should never be attracted by wings.
 ear=smooth(.68,.81,z)*smooth(.11,.20,ax)*(1-smooth(.35,.41,ax))
 w=blend(w,{'Ear'+s:1.},ear)
 # Claim inner membranes with x and z masks: no neighboring ear/cheek should follow wing.
 wing=smooth(.195,.305,ax)*(1-smooth(.58,.72,z))
 wing=max(wing,smooth(.345,.405,ax))
 # Confine overlap around shoulder to the wing plane, excluding muzzle/front ruff.
 if ax<.365:
  wing*=smooth(-.045,.055,y)
 wing*=1-ear
 # Three major span segments and two membrane digits, weighted with continuous envelopes.
 upper={'Wing'+s:1.}
 fore={'WingFore'+s:1.}
 fw=smooth(.27,.44,ax)
 inner=blend(upper,fore,fw)
 digits=['WingTip'+s,'WingDigitMid'+s,'WingDigitInner'+s]
 scores=np.array([1/(.05+dseg(q,n))**3 for n in digits]);scores/=scores.sum()
 outer={n:float(v) for n,v in zip(digits,scores)}
 # Lower scallop adjacent to the wrist follows the inner digit, tapering into body membrane.
 ow=max(smooth(.44,.66,ax),smooth(.34,.49,ax)*(1-smooth(.38,.63,z))*.84)
 wingw=blend(inner,outer,ow)
 w=blend(w,wingw,wing)
 best=sorted(w.items(),key=lambda kv:kv[1],reverse=True)[:4]
 vals={k:v for k,v in best if v>.001};total=sum(vals.values());W.append({k:v/total for k,v in vals.items()})
# Smooth only transition vertices on welded geometry.
nbr=[[] for _ in P]
for edge in obj.data.edges:
 a,b=edge.vertices;nbr[a].append(b);nbr[b].append(a)
for _ in range(2):
 new=[]
 for i,w in enumerate(W):
  if not nbr[i] or max(w.values())>.975:new.append(w);continue
  avg={}
  for j in nbr[i]:
   for k,v in W[j].items():avg[k]=avg.get(k,0)+v/len(nbr[i])
  top=sorted(blend(w,avg,.22).items(),key=lambda kv:kv[1],reverse=True)[:4];t=sum(v for k,v in top)
  new.append({k:v/t for k,v in top if v>0})
 W=new
for n in B:obj.vertex_groups.new(name=n)
for i,w in enumerate(W):
 for n,v in w.items():obj.vertex_groups[n].add([i],v,'REPLACE')
obj.parent=rig;mod=obj.modifiers.new('BatFlightSkin','ARMATURE');mod.object=rig
for p in obj.data.polygons:p.use_smooth=True
# Original raw file has 4K PBR. Runtime version preserves color separately at 1024 and skips unused PBR maps.
for mat in obj.data.materials:
 nt=mat.node_tree;bsdf=next(n for n in nt.nodes if n.type=='BSDF_PRINCIPLED');srcnode=bsdf.inputs['Base Color'].links[0].from_node
 if srcnode.type!='TEX_IMAGE':raise ValueError('Unexpected base color node')
 img=srcnode.image;img.scale(1024,1024);img.pack();nt.nodes.active=srcnode
 for key in ['Normal','Metallic','Roughness']:
  for link in list(bsdf.inputs[key].links):nt.links.remove(link)
 bsdf.inputs['Metallic'].default_value=0;bsdf.inputs['Roughness'].default_value=.9
 # Remove disconnected texture nodes (no extra images in GLB).
 for n in list(nt.nodes):
  if n.type=='TEX_IMAGE' and n!=srcnode:nt.nodes.remove(n)
rigdata.display_type='STICK';rig.show_in_front=True
# Animate local quaternions from rest-coordinate pitch and flap axes. Wing pitch opens the membrane for top-down readability.
def transform(name,xyz):
 pb=rig.pose.bones[name];R=rigdata.bones[name].matrix_local.to_quaternion()
 q=Quaternion((0,1,0),math.radians(xyz[1]))@Quaternion((1,0,0),math.radians(xyz[0]))@Quaternion((0,0,1),math.radians(xyz[2]))
 pb.rotation_mode='QUATERNION';pb.rotation_quaternion=R.inverted()@q@R
def pose_at(frame,phase,mode):
 t=phase*2*math.pi
 # Anticipatory fast downstroke and slower recovery, with delayed forewing and membrane fingers.
 if mode=='glide': f=.16*math.sin(t); body=.011*math.sin(t)
 else:f=math.cos(t)+.17*math.sin(2*t);body=.027*math.sin(t-.6)
 # The bite starts on the impact silhouette (the simulation reports the bite after contact).
 # Recoil is separate, so the hit does not masquerade as a bite.
 snap=(1-phase)**2 if mode=='bite' else 0
 stagger=math.sin(math.pi*phase) if mode=='hit' else 0
 transform('Body',(-8 if mode=='fly' else -2-22*snap+18*stagger,0,9*stagger))
 rig.pose.bones['Body'].location=(0,body,.075*snap-.035*stagger)
 transform('Head',(3.5*math.sin(t+.5)-24*snap+15*stagger,0,0))
 for s,k in [('L',1),('R',-1)]:
  amp=42 if mode=='fly' else (7 if mode=='glide' else 32)
  # Positive X pitch brings both trailing membranes toward the back; root Y swings mirrored.
  d=.22 if mode=='glide' else 1.
  transform('Wing'+s,(49+9*d*math.sin(t+.4),k*(-amp*f),k*(5+5*d*math.sin(t))))
  transform('WingFore'+s,(5+7*d*math.sin(t-.58),k*(-12*d*math.cos(t-.55)),k*3*d*math.sin(t-.6)))
  transform('WingTip'+s,(3+10*d*math.sin(t-.82),k*(-9*d*math.cos(t-.8)),k*4*d*math.sin(t-.9)))
  transform('WingDigitMid'+s,(4+8*d*math.sin(t-.8),k*(-5*d*math.cos(t-.75)),0))
  transform('WingDigitInner'+s,(2+4*d*math.sin(t-.7),k*(-3*d*math.cos(t-.6)),0))
  transform('Ear'+s,(3*math.sin(t-.8),k*2.4*math.sin(t-.5),0))
  transform('Foot'+s,(-5+6*math.sin(t-.9),0,0))
 for pb in rig.pose.bones:
  pb.keyframe_insert(data_path='rotation_quaternion',frame=frame,group=pb.name)
 rig.pose.bones['Body'].keyframe_insert(data_path='location',frame=frame,group='Body')
scene.render.fps=30;rig.animation_data_create()
actions={}
for name,n,mode in [('idle',19,'hover'),('walk',31,'glide'),('run',14,'fly'),('bite',8,'bite'),('hit',12,'hit')]:
 act=bpy.data.actions.new(name);rig.animation_data.action=act
 for frame in range(n):pose_at(frame,frame/(n-1),mode)
 for fc in act.fcurves:
  for key in fc.keyframe_points:key.interpolation='BEZIER';key.handle_left_type='AUTO_CLAMPED';key.handle_right_type='AUTO_CLAMPED'
 act.use_fake_user=True;actions[name]=act
rig.animation_data.action=None
for pb in rig.pose.bones:pb.rotation_mode='QUATERNION';pb.rotation_quaternion=Quaternion();pb.location=(0,0,0)
# Preserve animations in editable source and export named glTF action clips.
scene.frame_start=0;scene.frame_end=18
select(rig);obj.select_set(True)
bpy.context.preferences.filepaths.save_version=0;bpy.ops.wm.save_as_mainfile(filepath=str(out/'bat.blend'))
bpy.ops.export_scene.gltf(filepath=str(out/'bat.glb'),export_format='GLB',use_selection=True,export_animations=True,export_animation_mode='ACTIONS',export_yup=True,export_force_sampling=True,export_image_format='JPEG',export_jpeg_quality=90)
# Pose checks: evaluate actual skinned surface against rest edge lengths and sample visible phases.
edges=np.array([list(e.vertices) for e in obj.data.edges]);rest=np.linalg.norm(P[edges[:,0]]-P[edges[:,1]],axis=1);good=rest>1e-4
report={'vertices':N,'triangles':len(obj.data.polygons),'joints':len(B),'clip_names':list(actions),'dominant_groups':{n:sum(max(w,key=w.get)==n for w in W) for n in B},'worst_p99_edge_ratio':0,'worst_max_edge_ratio':0}
for name,act in actions.items():
 rig.animation_data.action=act
 for fr in range(int(act.frame_range[0]),int(act.frame_range[1])+1):
  scene.frame_set(fr);bpy.context.view_layer.update();ev=obj.evaluated_get(bpy.context.evaluated_depsgraph_get());mesh=ev.to_mesh();Q=np.array([v.co[:] for v in mesh.vertices]);ev.to_mesh_clear()
  rr=np.linalg.norm(Q[edges[:,0]]-Q[edges[:,1]],axis=1)[good]/rest[good]
  report['worst_p99_edge_ratio']=max(report['worst_p99_edge_ratio'],float(np.quantile(rr,.99)));report['worst_max_edge_ratio']=max(report['worst_max_edge_ratio'],float(rr.max()))
(out/'report.json').write_text(json.dumps(report,indent=2));print(report)
