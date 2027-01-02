"""Render matched poses for before/after using the Varga model's in-game camera."""
import bpy,sys,math
from mathutils import Vector
from pathlib import Path
src,out=sys.argv[sys.argv.index('--')+1:];out=Path(out);out.mkdir(parents=True,exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True);bpy.ops.import_scene.gltf(filepath=src)
arm=next(o for o in bpy.data.objects if o.type=='ARMATURE')
arm.animation_data_create()
for t in list(arm.animation_data.nla_tracks):arm.animation_data.nla_tracks.remove(t)
sc=bpy.context.scene
sc.render.fps=24;sc.render.engine='BLENDER_WORKBENCH';sc.display.shading.light='FLAT';sc.display.shading.color_type='TEXTURE'
sc.display.shading.background_type='WORLD';sc.world=bpy.data.worlds.new('World');sc.world.color=(.13,.14,.16);sc.view_settings.view_transform='Standard'
sc.render.resolution_x=280;sc.render.resolution_y=280;sc.render.resolution_percentage=100
for mat in bpy.data.materials:
 for n in mat.node_tree.nodes if mat.use_nodes else []:
  if n.type=='BSDF_PRINCIPLED' and n.inputs['Base Color'].links:mat.node_tree.nodes.active=n.inputs['Base Color'].links[0].from_node
camd=bpy.data.cameras.new('cam');camd.type='ORTHO';camd.ortho_scale=2.95
cam=bpy.data.objects.new('cam',camd);sc.collection.objects.link(cam);sc.camera=cam
pitch=math.atan2(26,12.5);ht=1.10
poses={'idle':[0,42],'run':[0,4,8,12],'walk':[0,6,12,18],'hit':[3,7],
'orb':[4,8,12],'vein':[3,7,11],'possess':[2,4,7],'lunge':[2,4,6],'emerge':[2,4,6],
'pact':[0,2,5],'wound':[5,10,12],'summon':[0,3,6],'rite':[4,7,11]}
for clip,frames in poses.items():
 act=next((a for a in bpy.data.actions if a.name.split('_')[0]==clip),None)
 if act is None: raise ValueError(clip)
 arm.animation_data.action=act
 for fr in frames:
  sc.frame_set(fr);bpy.context.view_layer.update()
  for name,location in [('game',(0,6*math.cos(pitch),ht+6*math.sin(pitch))),('front',(0,-6,ht))]:
   cam.location=location;cam.rotation_euler=(Vector((0,0,ht))-cam.location).to_track_quat('-Z','Y').to_euler()
   sc.render.filepath=str(out/f'{clip}-{fr:02d}-{name}.png');bpy.ops.render.render(write_still=True)
