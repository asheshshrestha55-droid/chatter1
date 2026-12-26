"""Original stylized tactical character. Run with Blender 4.x:
blender -b -t 2 -P scripts/build_frontline_character.py -- public/games/frontline-character.js
"""
import bpy, math, json, sys, os, random, struct, base64
from mathutils import Vector
from math import pi
bpy.ops.object.select_all(action='SELECT'); bpy.ops.object.delete(use_global=False)
palette={
 'cloth':0x68765c,'clothDark':0x434d42,'clothLight':0x879278,'seam':0x35433a,
 'armor':0x474c45,'armorEdge':0x303c39,'webbing':0x9a8965,'pouch':0x64654b,
 'helmet':0x4d5c53,'helmetRim':0x333f3b,'skin':0xc29678,'skinShadow':0x987058,
 'eyes':0x292e2d,'eyeWhite':0xe0d4bd,'boot':0x303837,'sole':0x252d2c,
 'metal':0x596462,'badge':0xc0a773,'glove':0x414a41,'highlight':0x9fa58d}
mats={}
def linear(x): return x/12.92 if x<=.04045 else ((x+.055)/1.055)**2.4
for name,hexv in palette.items():
 m=bpy.data.materials.new(name);m.diffuse_color=tuple(linear(((hexv>>shift)&255)/255) for shift in (16,8,0))+(1,);m.use_nodes=True
 shader=m.node_tree.nodes.get('Principled BSDF');shader.inputs['Base Color'].default_value=m.diffuse_color;shader.inputs['Roughness'].default_value=.78 if name!='metal' else .38;shader.inputs['Metallic'].default_value=.55 if name=='metal' else .02;mats[name]=m
parts={}
def register(obj,g,m):
 obj.name=g+'_'+m; obj.data.materials.append(mats[m]);parts.setdefault(g,[]).append((obj,m))
 for poly in obj.data.polygons: poly.use_smooth=True
 return obj
def ell(g,m,loc,scale,rotation=(0,0,0),segments=16,rings=10):
 bpy.ops.mesh.primitive_uv_sphere_add(segments=segments,ring_count=rings,location=loc,rotation=rotation);o=bpy.context.object;o.scale=scale;return register(o,g,m)
def bevel(g,m,loc,size,rad=.025,rotation=(0,0,0)):
 bpy.ops.mesh.primitive_cube_add(size=1,location=loc,rotation=rotation);o=bpy.context.object;o.scale=size;bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
 b=o.modifiers.new('Rounded tailored edges','BEVEL');b.width=rad;b.segments=2
 n=o.modifiers.new('Weighted normals','WEIGHTED_NORMAL');n.keep_sharp=True
 return register(o,g,m)
def taper(g,m,a,b,r0,r1,squash=1,segments=12):
 a,b=Vector(a),Vector(b);d=b-a;bpy.ops.mesh.primitive_cone_add(vertices=segments,radius1=r0,radius2=r1,depth=d.length,location=(a+b)*.5);o=bpy.context.object;o.rotation_euler=d.to_track_quat('Z','Y').to_euler();o.scale.y=squash
 return register(o,g,m)
def strap(g,m,a,b,width=.035,depth=.012):
 a,b=Vector(a),Vector(b);d=b-a;return bevel(g,m,(a+b)*.5,(width,depth,d.length),.006,d.to_track_quat('Z','Y').to_euler())
# Coordinate convention: X across, +Y forward, Z upward. Groups below use local pivot origins.
# Pelvis and torso, layered fabric, fitted plate carrier and utility harness.
ell('torso','cloth',(0,0,1.05),(.20,.125,.23))
ell('torso','cloth',(0,-.003,1.33),(.245,.145,.27))
ell('torso','clothDark',(0,-.012,.91),(.185,.125,.13))
bevel('torso','webbing',(0,.005,.97),(.39,.265,.075),.035)
bevel('torso','metal',(0,.146,.97),(.085,.035,.065),.012)
bevel('torso','armor',(0,.112,1.34),(.38,.13,.39),.065)
bevel('torso','armorEdge',(0,.178,1.36),(.33,.035,.32),.035)
bevel('torso','armor',(0,-.125,1.34),(.37,.12,.37),.055)
for x in [-.165,.165]:
 strap('torso','webbing',(x,.17,1.18),(x*.76,.10,1.57),.045,.024)
 strap('torso','webbing',(x,-.17,1.19),(x*.76,-.09,1.57),.045,.024)
 bevel('torso','armorEdge',(x,.155,1.54),(.07,.06,.09),.012)
 bevel('torso','pouch',(x,.176,1.19),(.103,.11,.16),.025)
 bevel('torso','webbing',(x,.239,1.23),(.088,.022,.032),.008)
 bevel('torso','pouch',(x,.085,1.00),(.10,.14,.105),.02)
for x in [-.09,0,.09]:
 bevel('torso','pouch',(x,.206,1.28),(.077,.103,.14),.016)
 bevel('torso','clothLight',(x,.263,1.32),(.063,.018,.033),.005)
for z in [1.37,1.405,1.44]: bevel('torso','webbing',(0,.199,z),(.24,.016,.012),.004)
bevel('torso','badge',(0,.210,1.475),(.095,.014,.035),.007)
# Backpack, rolled fabric and hydration hose.
bevel('torso','armorEdge',(0,-.208,1.35),(.30,.19,.37),.072)
bevel('torso','clothDark',(0,-.309,1.34),(.25,.045,.29),.05)
for x in [-.095,.095]: strap('torso','webbing',(x,-.335,1.23),(x,-.335,1.44),.025,.012)
ell('torso','clothLight',(0,-.215,1.56),(.155,.085,.062))
# Neck and face with helmet, nose, ears, jaw and brow.
headOrigin=(0,0,1.61)
ell('head','skinShadow',(0,0,.025),(.075,.073,.09))
ell('head','skin',(0,.017,.158),(.116,.095,.153),segments=24,rings=16)
ell('head','skin',(0,.022,.086),(.093,.085,.084),segments=18,rings=12)
ell('head','skin',(0,.115,.141),(.024,.038,.043))
ell('head','skinShadow',(0,.102,.074),(.045,.013,.011))
for s in [-1,1]:
 ell('head','skinShadow',(s*.118,.012,.14),(.022,.031,.044))
 ell('head','skin',(s*.118,.028,.14),(.014,.021,.032))
 ell('head','eyeWhite',(s*.042,.098,.174),(.022,.012,.010),segments=12,rings=8)
 ell('head','eyes',(s*.042,.109,.174),(.009,.008,.009),segments=12,rings=8)
 bevel('head','skinShadow',(s*.043,.103,.192),(.045,.009,.008),.003,rotation=(0,s*.12,0))
# Helmet shell and visor band; front face remains visible.
ell('head','helmet',(0,-.012,.237),(.142,.127,.103),segments=24,rings=16)
ell('head','helmetRim',(0,.002,.200),(.150,.133,.037),segments=24,rings=10)
bevel('head','armorEdge',(0,.127,.224),(.084,.046,.057),.012)
bevel('head','metal',(0,.151,.226),(.043,.013,.034),.006)
for s in [-1,1]:
 bevel('head','helmetRim',(s*.132,-.007,.186),(.031,.075,.072),.012)
 ell('head','armorEdge',(s*.137,.004,.148),(.021,.052,.061))
 strap('head','clothDark',(s*.113,.047,.15),(s*.056,.085,.070),.019,.012)
ell('head','clothDark',(0,.084,.055),(.057,.022,.013))
# Legs with individual knees and articulated boots. Local joint position at hip and knee.
for s,side in [(-1,'L'),(1,'R')]:
 thigh='thigh'+side;shin='shin'+side
 ell(thigh,'cloth',(0,0,-.09),(.112,.108,.18))
 taper(thigh,'cloth',(0,0,-.02),(0,.008,-.38),.112,.079,.94)
 ell(thigh,'clothDark',(0,.005,-.37),(.084,.084,.069))
 bevel(thigh,'pouch',(s*.095,.01,-.145),(.05,.145,.17),.025)
 for z in [-.11,-.185,-.245]: bevel(thigh,'seam',(s*.12,.019,z),(.012,.096,.012),.005)
 bevel(thigh,'webbing',(0,.10,-.26),(.151,.022,.04),.008)
 ell(shin,'armor',(0,.055,-.06),(.09,.045,.099))
 ell(shin,'armorEdge',(0,.091,-.061),(.068,.022,.072))
 taper(shin,'cloth',(0,.006,-.07),(0,-.01,-.35),.084,.063)
 ell(shin,'cloth',(0,-.012,-.16),(.081,.086,.15))
 bevel(shin,'boot',(0,.005,-.343),(.147,.157,.18),.035)
 ell(shin,'boot',(0,.065,-.419),(.087,.157,.075))
 bevel(shin,'sole',(0,.064,-.458),(.174,.287,.029),.009)
 for z in [-.32,-.345,-.37]: bevel(shin,'clothLight',(0,.092,z),(.088,.015,.011),.004)
# Arms held with bent elbows and modeled fingers around compact fictional prop.
for s,side in [(-1,'L'),(1,'R')]:
 upper='upper'+side;fore='fore'+side
 ell(upper,'cloth',(0,0,-.04),(.092,.091,.13))
 ell(upper,'clothLight',(s*.005,0,-.06),(.095,.087,.11))
 taper(upper,'cloth',(0,0,-.06),(s*.006,.015,-.26),.085,.060)
 bevel(upper,'armorEdge',(s*.068,0,-.10),(.043,.11,.14),.028)
 bevel(upper,'badge',(s*.093,.005,-.075),(.01,.046,.045),.004)
 ell(upper,'clothDark',(s*.006,.014,-.255),(.065,.061,.063))
 taper(fore,'cloth',(0,0,0),(0,.005,-.205),.066,.047)
 ell(fore,'cloth',(0,.006,-.09),(.062,.06,.11))
 bevel(fore,'glove',(0,.006,-.194),(.108,.101,.075),.026)
 ell(fore,'glove',(0,.017,-.255),(.050,.047,.067))
 for finger in range(4):
  ell(fore,'glove',((finger-1.5)*.023,.034,-.302),(.012,.016,.035),segments=10,rings=7)
 ell(fore,'glove',(s*.049,.026,-.248),(.019,.023,.04),rotation=(0,s*.4,0))
# A fictional compact equipment prop, placed at chest (no real model or manufacturer).
bevel('equipment','metal',(.17,.33,1.30),(.105,.42,.12),.020)
bevel('equipment','armorEdge',(.17,.18,1.29),(.115,.17,.105),.016)
taper('equipment','metal',(.17,.51,1.30),(.17,.70,1.30),.027,.027)
bevel('equipment','armorEdge',(.17,.34,1.22),(.085,.11,.17),.014)
bevel('equipment','helmetRim',(.17,.32,1.385),(.047,.10,.048),.012)

# Bake each group into a compact, indexed geometry with a per-vertex material ID.
# Convert Blender Z-up to Three Y-up with front +Z (reflection requires reversed winding).
bpy.context.view_layer.update(); deps=bpy.context.evaluated_depsgraph_get()
keys=list(palette)
def packed(fmt,items):
 return base64.b64encode(struct.pack('<'+str(len(items))+fmt,*items)).decode('ascii')
def export_meshes(low=False):
 output={}
 for name,objects in parts.items():
  pos=[];norm=[];colors=[];indices=[];offset=0
  for obj,material in objects:
   dec=None
   if low:
    dec=obj.modifiers.new('Runtime LOD','DECIMATE');dec.ratio=.32
   bpy.context.view_layer.update();deps=bpy.context.evaluated_depsgraph_get()
   ev=obj.evaluated_get(deps);mesh=ev.to_mesh();mesh.calc_loop_triangles();matrix=obj.matrix_world;normal_mat=matrix.to_3x3().inverted().transposed()
   for v in mesh.vertices:
    p=matrix@v.co; n=(normal_mat@v.normal).normalized()
    pos.extend([round(p.x*10000),round(p.z*10000),round(p.y*10000)])
    norm.extend([round(n.x*127),round(n.z*127),round(n.y*127)])
    colors.append(keys.index(material))
   for tri in mesh.loop_triangles:
    a,b,c=tri.vertices;indices.extend([offset+a,offset+c,offset+b])
   offset+=len(mesh.vertices);ev.to_mesh_clear()
   if dec: obj.modifiers.remove(dec)
  output[name]={'p':packed('h',pos),'n':packed('b',norm),'c':packed('B',colors),'i':packed('H',indices),'vertices':len(colors),'triangles':len(indices)//3}
 return output
output=export_meshes();low=export_meshes(True)
data={'palette':palette,'names':keys,'parts':output,'low':low}
out=sys.argv[sys.argv.index('--')+1] if '--' in sys.argv else 'frontline-character.js'
with open(out,'w') as f:f.write('/* Original character geometry generated in Blender; see scripts/build_frontline_character.py. */\nwindow.FRONTLINE_CHARACTER='+json.dumps(data,separators=(',',':'))+';\n')
print('CHARACTER EXPORT',out,os.stat(out).st_size,'high/low triangles',sum(x['triangles'] for x in output.values()),sum(x['triangles'] for x in low.values()))
# Optional visual review: place joint groups in a standing pose in a separate Blender scene.
if '--preview' in sys.argv:
 from mathutils import Matrix
 poses={'head':((0,0,1.61),(0,0,0)), 'thighL':((-.115,0,.91),(0,0,0)), 'thighR':((.115,0,.91),(0,0,0)), 'shinL':((-.115,0,.49),(0,0,0)), 'shinR':((.115,0,.49),(0,0,0)), 'upperL':((-.245,0,1.51),(.85,-.22,0)), 'upperR':((.245,0,1.51),(.75,.15,0)), 'foreL':((-.25,.20,1.34),(1.5,0,0)), 'foreR':((.25,.18,1.34),(1.5,0,0))}
 from mathutils import Euler
 for name,(loc,rot) in poses.items():
  tr=Matrix.Translation(Vector(loc))@Euler(rot).to_matrix().to_4x4()
  for obj,_ in parts[name]:obj.matrix_world=tr@obj.matrix_world
 bpy.ops.mesh.primitive_plane_add(size=200,location=(0,0,-.015));bpy.context.object.data.materials.append(mats['clothDark'])
 bpy.ops.object.camera_add(location=(3.15,4.8,2.5));camera=bpy.context.object;camera.rotation_euler=(Vector((0,0,1.04))-camera.location).to_track_quat('-Z','Y').to_euler();camera.data.type='ORTHO';camera.data.ortho_scale=2.35;bpy.context.scene.camera=camera
 for loc,power,size in [((2.5,3.1,4),650,4),((-3,1.8,2.5),400,3),((0,-3,3),450,3)]:
  bpy.ops.object.light_add(type='AREA',location=loc);light=bpy.context.object;light.data.energy=power;light.data.shape='DISK';light.data.size=size;light.rotation_euler=(Vector((0,0,1))-light.location).to_track_quat('-Z','Y').to_euler()
 scene=bpy.context.scene;scene.render.engine='CYCLES';scene.cycles.samples=12;scene.cycles.use_denoising=False;scene.view_layers[0].cycles.use_denoising=False;scene.render.resolution_x=640;scene.render.resolution_y=640;scene.render.resolution_percentage=100;scene.render.image_settings.file_format='PNG';scene.render.filepath=os.path.join(os.path.dirname(out),'character-preview.png');bpy.ops.wm.save_as_mainfile(filepath=os.path.join(os.path.dirname(out),'frontline-character.blend'));bpy.ops.render.render(write_still=True)
