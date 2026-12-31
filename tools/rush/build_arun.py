# Run in a fresh Blender background process only. Replaces scene and writes Arun.blend and runner.b64 to the working directory.
import bpy,math,struct,base64,random
from math import sin,cos,pi
if not bpy.app.background: raise RuntimeError('Use a fresh background session')
bpy.ops.wm.read_factory_settings(use_empty=True)
random.seed(3)
skin=0xa95e3a; lip=0x833c32; dark=0x20161b; hair=0x19141c; red=0xd42136; scarlet=0xf43839; navy=0x192239; blue=0x293754; ice=0xfff4dc; gold=0xffaa29
meshes={}
def joint(name,x,y,z=0):
 global key,origin
 key=name;origin=(x,y,z);meshes[key]=([],[],[])
def rings(c,rows,n=12):
 v,f,col=meshes[key];b=len(v)
 for i,(y,w,d,*rest) in enumerate(rows):
  x,z=rest or (0,0)
  for j in range(n):
   t=j*2*pi/n
   v.append((x+w*sin(t),y,z+d*cos(t)));col.append(c)
   if i:
    k=b+i*n+j;l=b+i*n+(j+1)%n
    f.extend([(k-n,l-n,k),(k,l-n,l)])
 for j in range(1,n-1):
  a=b+(len(rows)-1)*n
  f.extend([(b,b+j+1,b+j),(a,a+j,a+j+1)])
def oval(c,x,y,z,w,h,d,n=8):
 rings(c,[(y+h*sin(t),w*cos(t),d*cos(t),x,z) for t in [-1.48,-.8,0,.8,1.48]],n)
joint('body',0,0)
rings(navy,[(.825,.138,.10),(.89,.215,.149),(.97,.212,.146),(1.08,.178,.112)])
joint('spine',0,.99)
rings(skin,[(1.49,.119,.096),(1.62,.083,.088),(1.76,.085,.085)])
rings(red,[(.956,.214,.152),(1.025,.23,.16),(1.06,.21,.148),(1.11,.208,.15),(1.25,.217,.154),(1.39,.253,.174),(1.51,.276,.147),(1.56,.243,.122),(1.615,.11,.105)],20)
rings(navy,[(.944,.223,.162),(1.006,.235,.168)])
rings(navy,[(1.418,.261,.177),(1.51,.28,.154),(1.566,.246,.129),(1.61,.123,.118)],20)
rings(gold,[(1.409,.259,.177),(1.428,.266,.178)],20)
rings(red,[(1.56,.141,.136),(1.643,.131,.129),(1.645,.096,.099)])
rings(ice,[(1,.008,.006,0,-.16),(1.25,.008,.005,0,-.156),(1.405,.008,.005,0,-.179),(1.6,.008,.005,0,-.126)])
# Folded hood and back chevrons
oval(scarlet,0,1.516,.13,.191,.128,.089,14)
oval(0x82132a,0,1.575,.171,.14,.058,.049,12)
for a in [-1,1]:
 for y,c in [(1.24,ice),(1.17,gold)]:
  rings(c,[(y,.008,.006,0,.155),(y+.03,.038,.009,a*.035,.155),(y+.102,.015,.007,a*.143,.132)],8)
# padded canvas backpack and contoured straps
teal=0x116e72;black=0x111b25; tan=0xd49046
def tube(c,pts,r):
 rings(c,[(y,r,r,x,z) for x,y,z in pts],8)
rings(black,[(.998,.168,.085,0,.227),(1.044,.232,.137,0,.237),(1.38,.227,.139,0,.222),(1.525,.186,.11,0,.202),(1.557,.125,.085,0,.18)],24)
rings(teal,[(1.008,.151,.067,0,.29),(1.06,.213,.129,0,.26),(1.39,.219,.122,0,.254),(1.495,.178,.1,0,.249),(1.54,.12,.072,0,.219)],24)
for a in [-1,1]:
 rings(black,[(y,w,.023,a*x,z) for y,w,x,z in [(1.02,.02,.21,-.043),(1.21,.032,.176,-.11),(1.38,.039,.152,-.148),(1.48,.039,.16,-.127),(1.566,.037,.162,-.092),(1.61,.032,.151,.004),(1.611,.028,.148,.11)]])
 rings(teal,[(1.256,.032,.012,a*.168,-.139),(1.396,.035,.012,a*.156,-.168)])
 rings(tan,[(1.28,.033,.013,a*.167,-.147),(1.302,.036,.013,a*.165,-.151)])
 oval(black,a*.202,1.144,.246,.049,.117,.093)
 oval(teal,a*.21,1.129,.25,.046,.088,.1)
# curved maple deck, paint and hardware tilted as a unit
vtx=meshes[key][0];start=len(vtx)
for c,z in [(tan,.397),(0x073743,.405),(0x19bca8,.411)]:
 rings(c,[(1.276+y,w,.012,0,z+max(0,abs(y)-.31)*.34) for y,w in [(-.455,.021),(-.445,.064),(-.414,.096),(-.37,.108),(-.28,.105),(.28,.105),(.37,.108),(.414,.096),(.445,.064),(.455,.021)]],20)
for y in [1.132,1.416]:
 rings(black,[(y-.022,.141,.014,0,.423),(y+.022,.141,.014,0,.423)])
 oval(tan,.089,y,.434,.023,.02,.009)
for y in [.986,1.566]:
 oval(black,0,y,.433,.049,.053,.023)
 oval(0xa4b2bc,0,y,.466,.107,.018,.02)
 for a in [-1,1]:
  k=len(vtx)
  rings(ice,[(-.022,.03,.03),(-.016,.035,.035),(.016,.035,.035),(.022,.03,.03)],14)
  for j in range(k,len(vtx)):
   X,Y,Z=vtx[j];vtx[j]=(Y+a*.091,y-X,.466+Z)
  oval(black,a*.114,y,.466,.005,.014,.014)
for i,c in enumerate([ice,0xff6228,black]):
 y=1.316-.051*i
 rings(c,[(y-.044,.004,.005,0,.426),(y,.071,.006,0,.426),(y+.02,.068,.006,0,.426)],12)
for j in range(start,len(vtx)):
 x,y,z=vtx[j];vtx[j]=(x*cos(.32)+(y-1.276)*sin(.32),1.276-x*sin(.32)+(y-1.276)*cos(.32),z)
joint('head',0,1.92)
rings(skin,[(1.678,.039,.049,0,-.072),(1.704,.072,.096,0,-.028),(1.738,.096,.106,0,-.014),(1.791,.111,.116,0,-.011),(1.827,.117,.128),(1.85,.114,.125),(1.89,.115,.13),(1.96,.105,.108),(2,.066,.08)],20)
rings(skin,[(1.789,.024,.018,0,-.129),(1.808,.019,.026,0,-.133),(1.869,.012,.01,0,-.122)],8)
oval(lip,0,1.759,-.121,.039,.008,.007)
oval(0x442126,0,1.762,-.127,.033,.002,.003)
for a in [-1,1]:
 oval(skin,a*.114,1.812,0,.023,.039,.022)
 oval(lip,a*.127,1.814,-.01,.01,.023,.012)
 oval(ice,a*.048,1.841,-.115,.023,.008,.008)
 oval(dark,a*.048,1.841,-.122,.009,.008,.005)
 oval(ice,a*.045,1.845,-.127,.003,.003,.002,6)
 tube(hair,[(a*.022,1.86,-.128),(a*.055,1.87,-.118),(a*.083,1.868,-.094)],.005)
 oval(0x582f23,a*.014,1.795,-.147,.006,.003,.004)
 oval(0x552e26,a*.048,1.85,-.124,.026,.002,.004)
 oval(hair,a*.108,1.884,.006,.016,.065,.082)
oval(hair,0,1.89,.042,.122,.101,.116,14)
oval(hair,0,1.928,-.015,.126,.067,.121,14)
# six-panel cap
rings(0x13253b,[(1.899,.133,.153,0,.009),(1.936,.139,.158,0,.009),(1.993,.125,.14,0,.012),(2.034,.086,.096,0,.012),(2.053,.028,.034,0,.012)],28)
rings(0x0d1525,[(1.896,.135,.155,0,.009),(1.915,.139,.16,0,.009)],28)
oval(0x13253b,0,1.902,-.149,.128,.012,.105,24)
oval(gold,0,1.896,-.159,.126,.006,.099,24)
oval(0x233652,0,2.052,.012,.02,.01,.02)
for a in [-1,1]:
 tube(0x394863,[(a*.086,1.919,-.116),(a*.083,1.979,-.108),(a*.058,2.029,-.069),(0,2.055,.012)],.0027)
 tube(ice,[(a*.032,1.935,-.146),(0,1.978,-.144)],.006)
oval(gold,0,1.948,-.15,.012,.01,.005)
oval(black,0,1.919,.164,.065,.022,.007)
oval(tan,0,1.906,.167,.062,.007,.008)
for a in [-1,1]:
 joint('hip'+str(a),a*.118,.91)
 x=a*.118
 rings(navy,[(.461,.068,.072,x,0),(.53,.079,.08,x,0),(.57,.077,.081,x,0),(.7,.095,.101,x,-.008),(.86,.109,.118,x,0),(.947,.094,.11,x,0)])
 rings(blue,[(.614,.018,.052,x+a*.085,0),(.766,.021,.069,x+a*.098,0)])
 rings(gold,[(.736,.019,.069,x+a*.106,0),(.749,.019,.069,x+a*.106,0)])
 joint('knee'+str(a),x,.495)
 rings(navy,[(.121,.052,.056,x,0),(.2,.055,.059,x,0),(.335,.074,.086,x,.014),(.403,.068,.075,x,.012),(.5,.071,.076,x,0),(.542,.05,.051,x,0)])
 rings(ice,[(.101,.049,.051,x,0),(.166,.058,.062,x,0)])
 rings(red,[(.143,.056,.06,x,0),(.154,.058,.061,x,0)])
 joint('ankle'+str(a),x,.105)
 rings(ice,[(.004,.07,.146,x,-.059),(.041,.081,.16,x,-.059),(.057,.08,.151,x,-.056)])
 rings(scarlet,[(.05,.081,.15,x,-.058),(.082,.079,.14,x,-.051),(.138,.064,.084,x,.005)])
 oval(navy,x,.089,.065,.064,.047,.038)
 for j in range(3):oval(ice,x,.097+j*.011,-.126+j*.022,.049,.006,.009,6)
 joint('arm'+str(a),a*.272,1.513)
 x=a*.272
 rings(red,[(1.11,.066,.07,x,0),(1.18,.084,.082,x,0),(1.21,.076,.081,x,0),(1.364,.091,.096,x,0),(1.481,.098,.105,x,0),(1.555,.078,.085,x,0),(1.58,.041,.048,x,0)])
 rings(navy,[(1.406,.104,.111,x,0),(1.492,.102,.112,x,0),(1.565,.081,.09,x,0),(1.588,.041,.047,x,0)])
 rings(gold,[(1.389,.099,.108,x,0),(1.412,.103,.111,x,0)])
 joint('elbow'+str(a),x,1.143)
 rings(scarlet,[(.85,.049,.056,x,0),(.94,.061,.066,x,0),(1.06,.081,.086,x,0),(1.133,.073,.078,x,0),(1.185,.053,.058,x,0)])
 rings(navy,[(.809,.051,.053,x,0),(.875,.056,.061,x,0)])
 oval(skin,x,.762,0,.051,.08,.058)
 for j in range(4):oval(skin,x-a*.015,.72+j*.003,-.042+j*.026,.04,.034,.017,6)
 oval(skin,x-a*.04,.771,-.035,.027,.047,.026)
# Export Blender triangles in game axes, quantized to millimetres.
out=bytearray()
for name,(v,f,col) in meshes.items():
 m=bpy.data.meshes.new(name);m.from_pydata([(x,-z,y) for x,y,z in v],[],f);m.update()
 ob=bpy.data.objects.new(name,m);bpy.context.collection.objects.link(ob)
 layer=m.color_attributes.new(name='Color',type='BYTE_COLOR',domain='POINT')
 for p,c in zip(layer.data,col):p.color_srgb=(*(i/255 for i in c.to_bytes(3,'big')),1)
 for p in m.polygons:p.use_smooth=True
 out.extend(name.encode()+b'\0'+struct.pack('<HH',len(v),len(f)))
 for p,c in zip(m.vertices,col):
  x,z,y=p.co;out.extend(struct.pack('<hhh',round(x*1000),round(y*1000),round(-z*1000))+c.to_bytes(3,'big'))
 for p in m.polygons:out.extend(struct.pack('<HHH',*p.vertices))
open('runner.b64','wb').write(base64.b64encode(out))
bpy.ops.wm.save_as_mainfile(filepath=bpy.path.abspath('Arun-Street.blend'))
