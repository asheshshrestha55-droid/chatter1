"""Create the original Chatter RC body and export lightweight browser geometry.
Run: blender -b -t 2 -P rc_truck_blender.py -- output.json output.blend
Coordinates in this script use the game's X (right), Y (up), Z (forward).
"""
import bpy, math, json, sys
from mathutils import Vector
from pathlib import Path

bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.delete(use_global=False)
colors={
    "paint":(0.88,0.12,0.055), "dark":(0.055,0.075,0.065), 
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

# Sculpted compact racing buggy, with short overhangs and injection-moulded panels.
cube('Composite chassis','dark',0,.54,0,1.24,.16,2.05,.07)
section_shell('Main body','paint',[(-1.03,1.05,.65,.89),(-.77,1.28,.64,1.01),(.25,1.36,.63,1.04),(.84,1.14,.68,.94),(1.04,.83,.7,.81)],.055)
section_shell('Canopy','glass',[(-.73,.81,.97,1.13),(-.50,.9,.97,1.33),(-.02,.89,.98,1.34),(.45,.84,.98,1.05)],.045)
cube('Roof shell','paint',0,1.365,-.24,.94,.10,.66,.07)
cube('Roof trim','white',0,1.42,-.24,.12,.019,.54,.008)
# Graphic stripes and central hood ridge.
cube('Hood raised scoop','dark',0,1.017,.59,.42,.105,.42,.045)
cube('Hood center stripe','white',0,1.084,.6,.10,.02,.37,.008)
for sign in [-1,1]:
    x=sign*.55
    cube('Side rocker','dark',sign*.62,.68,0,.16,.18,.98,.05)
    cube('Side white stripe','white',sign*.65,.88,.03,.035,.15,.64,.014)
    cube('Front fender','paint',sign*.65,.96,.71,.47,.14,.73,.06)
    cube('Rear fender','paint',sign*.65,.98,-.71,.47,.15,.73,.065)
    cube('Front headlight','light',sign*.44,.865,1.055,.28,.16,.065,.025)
    cube('Rear brake lamp','tail',sign*.43,.85,-1.06,.24,.12,.05,.02)
    # Exposed suspension and cage struts.
    for z in [-.73,.73]:
        rod('Control arm','steel',(sign*.34,.53,z),(sign*.79,.44,z),.055)
        rod('Shock absorber','steel',(sign*.52,.93,z),(sign*.77,.47,z),.06)
        rod('Shock dark sleeve','dark',(sign*.55,.85,z),(sign*.69,.58,z),.073)
    rod('Cage pillar','dark',(x,1.02,-.64),(sign*.42,1.39,-.45),.037)
    rod('Cage pillar front','dark',(x,1.01,.42),(sign*.42,1.39,.01),.037)
    cube('Wing riser','dark',sign*.47,1.18,-.95,.11,.27,.12,.025)
    cube('Wing end plate','paint',sign*.72,1.385,-.98,.10,.21,.43,.025)
cube('Rear wing','dark',0,1.36,-.98,1.46,.10,.39,.04)
cube('Rear wing stripe','white',0,1.421,-.98,.135,.02,.32,.01)
cube('Front skid bumper','dark',0,.58,1.12,1.52,.18,.24,.065)
cube('Rear skid bumper','dark',0,.58,-1.12,1.44,.18,.22,.06)
rod('Antenna','dark',(.34,1.26,-.67),(.25,1.83,-.75),.015)
bpy.ops.mesh.primitive_uv_sphere_add(segments=10,ring_count=6,radius=.044,location=to_b((.25,1.83,-.75)));finish(bpy.context.object,'Antenna cap','tail',0)
# Apply evaluated modifiers, triangulate, and pack positions/normals by material.
groups={n:{"p":[],"n":[]} for n in colors}
dg=bpy.context.evaluated_depsgraph_get()
def game(v):return (v.x,v.z,-v.y)
for obj in bpy.context.scene.objects:
    if obj.type!='MESH':continue
    ev=obj.evaluated_get(dg);me=ev.to_mesh();me.calc_loop_triangles()
    normal_matrix=obj.matrix_world.to_3x3().inverted().transposed()
    for tri in me.loop_triangles:
        name=me.materials[tri.material_index].name
        for vi,li in zip(tri.vertices,tri.loops):
            p=obj.matrix_world@me.vertices[vi].co
            n=(normal_matrix@me.corner_normals[li].vector).normalized()
            groups[name]["p"].extend(round(v,4) for v in game(p))
            groups[name]["n"].extend(round(v,4) for v in game(n))
    ev.to_mesh_clear()
paths=sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else ['rc_body.json','rc_truck.blend']
Path(paths[0]).write_text(json.dumps(groups,separators=(',',':')))
if len(paths)>1:bpy.ops.wm.save_as_mainfile(filepath=str(Path(paths[1]).resolve()),compress=True)
print('Exported',sum(len(v['p'])//9 for v in groups.values()),'triangles')
