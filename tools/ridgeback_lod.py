"""Create the original Chatter RC body and export lightweight browser geometry.
Run: blender -b -t 2 -P ridgeback_blender.py -- output.json output.blend
Coordinates in this script use the game's X (right), Y (up), Z (forward).
"""
import bpy, math, json, sys
from mathutils import Vector
from pathlib import Path

bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.delete(use_global=False)
colors={
    "paint":(0.025,0.31,0.68), "dark":(0.055,0.075,0.065), 
    "glass":(0.055,0.18,0.22), "light":(0.98,0.88,0.62),
    "tail":(0.95,0.11,0.04), "steel":(0.42,0.48,0.48),
    "white":(0.92,0.94,0.79), "rubber":(0.035,0.04,0.038)
}
mats={}
for name,c in colors.items():
    m=bpy.data.materials.new(name);m.diffuse_color=(*c,1);mats[name]=m
def to_b(v):return (v[0],-v[2],v[1])
def finish(obj,name,mat,bevel=.04):
    obj.name=name;obj.data.materials.append(mats[mat])
    if bevel:
        b=obj.modifiers.new('Rounded injection-moulded edges','BEVEL');b.width=bevel;b.segments=2
        b.affect='EDGES'
        n=obj.modifiers.new('Weighted normals','WEIGHTED_NORMAL')
    return obj
def cube(name,mat,x,y,z,w,h,d,bevel=.035):
    bpy.ops.mesh.primitive_cube_add(size=1,location=to_b((x,y,z)))
    o=bpy.context.object;o.dimensions=(w,d,h);bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
    return finish(o,name,mat,bevel)
def section_shell(name,mat,rings,bevel=.045):
    # Each ring has position/sizes: z, width, bottom height, top height.
    verts=[];faces=[]
    for z,w,b,t in rings:
        verts.extend([to_b((-w/2,b,z)),to_b((w/2,b,z)),to_b((w*.43,t,z)),to_b((-w*.43,t,z))])
    faces.append((3,2,1,0))
    for i in range(len(rings)-1):
        a=i*4
        for j in range(4):faces.append((a+j,a+(j+1)%4,a+4+(j+1)%4,a+4+j))
    a=4*(len(rings)-1);faces.append((a,a+1,a+2,a+3))
    mesh=bpy.data.meshes.new(name);mesh.from_pydata(verts,[],faces);mesh.update()
    obj=bpy.data.objects.new(name,mesh);bpy.context.collection.objects.link(obj)
    bpy.context.view_layer.objects.active=obj;obj.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT');bpy.ops.mesh.select_all(action='SELECT');bpy.ops.mesh.normals_make_consistent(inside=False);bpy.ops.object.mode_set(mode='OBJECT');obj.select_set(False)
    return finish(obj,name,mat,bevel)
def rod(name,mat,a,b,r):
    a,b=Vector(to_b(a)),Vector(to_b(b));d=b-a
    bpy.ops.mesh.primitive_cylinder_add(vertices=10,radius=r,depth=d.length,location=(a+b)/2)
    obj=bpy.context.object;obj.rotation_euler=d.to_track_quat('Z','Y').to_euler()
    return finish(obj,name,mat,.012)

# Original Chatter Ridgeback: a compact expedition 4x4 with distinctive horizontal fascia.
cube('Ladder frame','dark',0,.51,0,1.34,.17,2.45,.05)
section_shell('Ridgeback body','paint',[(-1.23,1.31,.68,.98),(-1.06,1.46,.66,1.11),(.24,1.49,.66,1.12),(.95,1.38,.69,1.02),(1.22,1.22,.73,.97)],.045)
# Tall squared cabin with split glass and chunky body pillars.
section_shell('Cabin glass block','glass',[(-1.03,1.19,1.04,1.57),(-.8,1.25,1.04,1.66),(.23,1.24,1.04,1.68),(.56,1.12,1.05,1.21)],.025)
cube('Cabin roof','paint',0,1.695,-.37,1.29,.10,1.35,.04)
cube('Front window brow','dark',0,1.635,.24,1.26,.085,.18,.02)
for side in [-1,1]:
    for z in [-.94,-.28,.37]:
        cube('Window pillar','paint',side*.60,1.36,z,.095,.62,.09,.02)
    cube('Door belt panel','paint',side*.716,1.04,-.28,.07,.23,1.12,.018)
    cube('Door handle','dark',side*.761,1.12,-.47,.055,.055,.22,.012)
    cube('Rock slider','dark',side*.76,.685,-.05,.17,.13,1.15,.04)
    cube('Side mirror','dark',side*.79,1.36,.40,.20,.14,.15,.035)
    # High fenders: intentionally distinct squared arches.
    for z in [-.83,.84]:
        cube('Fender upper','dark',side*.73,.92,z,.48,.13,.84,.035)
        for dz in [-.37,.37]:
            cube('Arch flare','dark',side*.81,.76,z+dz,.30,.22,.13,.024)
        rod('Exposed suspension','steel',(side*.56,.80,z),(side*.92,.47,z),.058)
    cube('Headlight cluster','light',side*.49,.935,1.24,.36,.165,.065,.032)
    cube('Headlight dividing trim','dark',side*.49,.935,1.28,.043,.18,.025,.008)
    cube('Lower fog light','white',side*.49,.70,1.36,.19,.095,.05,.018)
    cube('Rear tail light','tail',side*.55,.96,-1.23,.145,.26,.05,.025)
    cube('Roof rails','dark',side*.48,1.83,-.37,.08,.13,1.18,.025)
# Distinct split rectangular grille, hood guard, and reinforced bumpers.
cube('Front grille panel','dark',0,.915,1.257,.54,.22,.07,.025)
for y in [.865,.965]:
    cube('Horizontal grille slat','steel',0,y,1.298,.46,.033,.018,.006)
cube('Front bumper','dark',0,.65,1.32,1.63,.25,.28,.05)
cube('Skid plate','steel',0,.53,1.15,.85,.10,.45,.035)
cube('Rear bumper','dark',0,.65,-1.28,1.55,.23,.25,.045)
cube('Hood inset','dark',0,1.055,.86,.46,.095,.43,.028)
cube('Hood accent','white',0,1.11,.86,.125,.015,.36,.005)
# Utility rack and recovery gear.
for z in [-.88,-.57,-.26,.05]:
    cube('Rack crossbar','dark',0,1.88,z,1.03,.065,.08,.016)
cube('Rack cargo case','dark',-.23,1.99,-.55,.51,.20,.56,.045)
cube('Rack cargo strap','white',-.23,2.10,-.55,.51,.025,.07,.005)
cube('Rear utility can','tail',.47,1.09,-1.29,.26,.45,.17,.036)
# Spare tire mount (wheel faces the rear).
rod('Rear spare tire','rubber',(0,1.1,-1.26),(0,1.1,-1.54),.40)
rod('Spare alloy hub','steel',(0,1.1,-1.54),(0,1.1,-1.58),.19)
for k in range(16):
    a=k*math.tau/16
    cube('Spare tread','dark',.405*math.cos(a),1.1+.405*math.sin(a),-1.40,.095,.095,.23,.012)
# Front and rear tow loops.
for side in [-1,1]:
    for z in [1.48,-1.42]:
        cube('Recovery hook','tail',side*.46,.60,z,.13,.10,.16,.025)
# Apply evaluated modifiers, triangulate, and pack positions/normals by material.
groups={n:{"p":[],"n":[]} for n in colors}
dg=bpy.context.evaluated_depsgraph_get()
def game(v):return (v.x,v.z,-v.y)
for obj in bpy.context.scene.objects:
    if obj.type!='MESH':continue
    mod=obj.modifiers.new('Software renderer LOD','DECIMATE');mod.ratio=.14;mod.use_collapse_triangulate=True;dg.update();ev=obj.evaluated_get(dg);me=ev.to_mesh();me.calc_loop_triangles()
    normal_matrix=obj.matrix_world.to_3x3().inverted().transposed()
    for tri in me.loop_triangles:
        name=me.materials[tri.material_index].name
        for vi,li in zip(tri.vertices,tri.loops):
            p=obj.matrix_world@me.vertices[vi].co
            n=(normal_matrix@me.corner_normals[li].vector).normalized()
            groups[name]["p"].extend(round(v,4) for v in game(p))
            groups[name]["n"].extend(round(v,4) for v in game(n))
    ev.to_mesh_clear()
paths=sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else ['ridgeback.json','ridgeback.blend']
Path(paths[0]).write_text(json.dumps(groups,separators=(',',':')))
if len(paths)>1:
    for side in [-1,1]:
        for z in [-.84,.84]:
            x=side*.91
            rod('Road wheel','rubber',(x-.19,.48,z),(x+.19,.48,z),.48)
            rod('Wheel rim','steel',(x-.215,.48,z),(x+.215,.48,z),.235)
    bpy.ops.wm.save_as_mainfile(filepath=str(Path(paths[1]).resolve()),compress=True)
print('Exported',sum(len(v['p'])//9 for v in groups.values()),'triangles')
