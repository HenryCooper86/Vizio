"""Original Vizio product assets, authored and rendered with Blender 5.
Run: /Applications/Blender.app/Contents/MacOS/Blender -b --python scripts/build-assets.py
Optional arguments after --: car suv motorcyclehelmet bicyclehelmet rdkx5
Coordinates in authoring helpers are Three.js (X right, Y up, front -Z).
No downloaded geometry or textures. Product board is illustrative, not fit-certified CAD.
"""
import bpy, math, os, sys, json
from mathutils import Vector, Matrix
from math import sin, cos, pi, sqrt
ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT=os.path.join(ROOT,'src/assets/generated'); os.makedirs(OUT,exist_ok=True)
M={}
def p(v): return (v[0],-v[2],v[1])
def mat(name, color, metal=0, rough=.35):
 m=bpy.data.materials.new(name); m.diffuse_color=(*color,1); m.use_nodes=True
 bs=m.node_tree.nodes.get('Principled BSDF'); bs.inputs['Base Color'].default_value=(*color,1); bs.inputs['Metallic'].default_value=metal; bs.inputs['Roughness'].default_value=rough
 if name=='paint': bs.inputs['Coat Weight'].default_value=.4; bs.inputs['Coat Roughness'].default_value=.2
 M[name]=m; return m
def init():
 bpy.ops.object.select_all(action='SELECT'); bpy.ops.object.delete(use_global=False)
 for m in list(bpy.data.materials): bpy.data.materials.remove(m)
 M.clear()
 mat('paint',(.72,.75,.78),.4,.26); mat('glass',(.027,.064,.085),.65,.17)
 mat('dark',(.018,.023,.029),.05,.38); mat('rubber',(.023,.025,.028),0,.8)
 mat('metal',(.52,.57,.62),.85,.25); mat('lamp',(.81,.94,1),.3,.18)
 mat('tail-lamp',(.48,.018,.024),.25,.22); mat('pcb',(.025,.23,.16),.1,.4)
 mat('gold',(.67,.43,.13),.8,.28); mat('label',(.75,.82,.77),0,.6)
def finish(o,name,material,smooth=True):
 o.name=name; o.data.materials.append(M[material])
 if smooth and o.type=='MESH':
  for f in o.data.polygons:f.use_smooth=True
 return o
def mesh(name,verts,faces,material='paint',smooth=True):
 me=bpy.data.meshes.new(name); me.from_pydata([p(v) for v in verts],[],faces); me.update(); o=bpy.data.objects.new(name,me); bpy.context.collection.objects.link(o)
 return finish(o,name,material,smooth)
def bevel(o,amount,segments=3):
 mod=o.modifiers.new('Manufactured edge radii','BEVEL'); mod.width=amount; mod.segments=segments
 return o
def cube(name,loc,size,material='paint',radius=0):
 bpy.ops.mesh.primitive_cube_add(size=1,location=p(loc)); o=bpy.context.object; o.scale=(size[0],size[2],size[1]); bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
 finish(o,name,material,False)
 if radius: bevel(o,radius)
 return o
def sphere(name,loc,size,material='paint',segments=32,rings=16):
 bpy.ops.mesh.primitive_uv_sphere_add(segments=segments,ring_count=rings,location=p(loc)); o=bpy.context.object; o.scale=(size[0],size[2],size[1]); bpy.ops.object.transform_apply(location=False,rotation=False,scale=True); return finish(o,name,material)
def cyl(name,loc,radius,depth,material='metal',axis='y',vertices=32):
 bpy.ops.mesh.primitive_cylinder_add(vertices=vertices,radius=radius,depth=depth,location=p(loc)); o=bpy.context.object
 if axis=='x':o.rotation_euler[1]=pi/2
 if axis=='z':o.rotation_euler[0]=pi/2
 return finish(o,name,material)
def curve(name,pts,radius,material='dark',resolution=2):
 cu=bpy.data.curves.new(name,'CURVE'); cu.dimensions='3D'; cu.resolution_u=2; cu.bevel_depth=radius; cu.bevel_resolution=resolution
 sp=cu.splines.new('POLY'); sp.points.add(len(pts)-1)
 for q,v in zip(sp.points,pts):q.co=(*p(v),1)
 ob=bpy.data.objects.new(name,cu); bpy.context.collection.objects.link(ob); cu.materials.append(M[material]); return ob
def beam(name,a,b,r,material='metal'):
 return curve(name,[a,b],r,material)
def grid(name,fn,nu,nv,material='paint'):
 vs=[fn(i/nu,j/nv) for j in range(nv+1) for i in range(nu+1)]; fs=[]
 for j in range(nv):
  for i in range(nu):
   k=j*(nu+1)+i; fs.append((k,k+1,k+nu+2,k+nu+1))
 return mesh(name,vs,fs,material)
def patch(name,corners,bulge=(0,0,0),material='glass',nu=10,nv=8):
 def fn(u,v):return tuple((1-v)*((1-u)*corners[0][k]+u*corners[1][k])+v*((1-u)*corners[3][k]+u*corners[2][k])+sin(pi*u)*sin(pi*v)*bulge[k] for k in range(3))
 return grid(name,fn,nu,nv,material)
def apply(o):
 bpy.context.view_layer.objects.active=o; o.select_set(True)
 for mod in list(o.modifiers):
  try:bpy.ops.object.modifier_apply(modifier=mod.name)
  except RuntimeError:pass
 o.select_set(False)
def boolean(o,cut):
 mod=o.modifiers.new('Machined opening','BOOLEAN'); mod.operation='DIFFERENCE'; mod.object=cut; apply(o); bpy.data.objects.remove(cut,do_unlink=True)
def wheel(x,z,suv):
 r=.37 if not suv else .40; y=r; side=1 if x>0 else -1
 # Revolved tire profile, including rounded sidewalls and a shallow tread crown.
 profile=[(-.13,.255),(-.135,.30),(-.119,r-.02),(-.08,r),(0,r+.003),(.08,r),(.12,r-.02),(.14,.30),(.135,.255)]
 vs=[]; fs=[]
 for ax,rr in profile:
  for j in range(48):
   a=j*2*pi/48;vs.append((x+ax,y+rr*sin(a),z+rr*cos(a)))
 for k in range(len(profile)-1):
  for j in range(48):a=k*48+j;b=k*48+(j+1)%48;fs.append((a,b,b+48,a+48))
 mesh('Sculpted tire',vs,fs,'rubber')
 cyl('Ventilated brake disc',(x+side*.06,y,z),.25,.012,'metal','x',48)
 cyl('Rim barrel',(x+side*.10,y,z),.267,.044,'dark','x',48)
 for rr,tube in [(.252,.018),(.085,.014)]:
  curve('Polished rim lip',[(x+side*.144,y+rr*sin(j*2*pi/48),z+rr*cos(j*2*pi/48)) for j in range(49)],tube,'metal')
 for j in range(5):
  a=j*2*pi/5+.15
  for branch in [-.08,.08]:
   b=a+branch
   beam('Split alloy spoke',(x+side*.15,y+.08*sin(a),z+.08*cos(a)),(x+side*.15,y+.24*sin(b),z+.24*cos(b)),.016,'metal')
 cyl('Hub center',(x+side*.161,y,z),.065,.02,'metal','x',24)
 for j in range(5):
  a=j*2*pi/5;cyl('Wheel bolt',(x+side*.174,y+.039*sin(a),z+.039*cos(a)),.009,.006,'dark','x',8)
def vehicle(suv=False):
 w=2.0 if suv else 1.9; l=4.5 if suv else 4.3; r=.40 if suv else .37; belt=1.12 if suv else 1.0; roof=1.75 if suv else 1.47; axles=[-l*.30,l*.30]
 # Smooth longitudinal loft. Front and rear taper, shoulders and sill form one continuous surface.
 sections=64; ring=20; vs=[];fs=[]
 for i in range(sections+1):
  z=-l/2+l*i/sections;t=abs(z)/(l/2);width=w/2*(1-.23*t**4);top=belt-.23*t**3
  for j in range(ring):
   a=2*pi*j/ring
   # Rounded superellipse cross section with a low sill and generous shoulder.
   x=width*math.copysign(abs(cos(a))**.38,cos(a)); y=.34+(top-.34)*(.5+.5*math.copysign(abs(sin(a))**.35,sin(a)))
   endcurve=math.copysign(.10*t**9*((abs(x)/width)**3+.6*(y-.34)/(top-.34)),z)
   vs.append((x,y,z-endcurve))
 for i in range(sections):
  for j in range(ring):a=i*ring+j;b=i*ring+(j+1)%ring;fs.append((a,b,b+ring,a+ring))
 fs += [tuple(reversed(range(ring))),tuple(sections*ring+j for j in range(ring))]
 body=mesh('Continuous sculpted coachwork',vs,fs)
 # True wheel-arch openings: tires remain visible through the body rather than overlaid on it.
 for z in axles:
  cut=cyl('Wheel arch cutter',(0,r,z),r+.065,w+1,'dark','x',64);boolean(body,cut)
 bevel(body,.012,2)
 for s in [-1,1]:
  for z in axles:
   wheel(s*(w/2-.025),z,suv)
   curve('Wheel arch lip',[(s*(w/2-.01),r+(r+.074)*sin(j*pi/32),z+(r+.074)*cos(j*pi/32)) for j in range(33)],.018,'dark' if suv else 'paint')
  cube('Rocker sill',(s*w*.47,.33,.03),(.075,.085,l*.55),'dark' if suv else 'paint',.025)
 # Greenhouse: compound roof curvature and separately surfaced glass.
 a=-.62 if suv else -.42; b=1.00 if suv else .61; front=-1.24; rear=1.68 if suv else 1.40; bw=w*.436;tw=w*.355
 patch('Crowned roof',[(-tw,roof-.055,a),(tw,roof-.055,a),(tw*.96,roof-.055,b),(-tw*.96,roof-.055,b)],(0,.085,0),'paint',16,16)
 patch('Windshield',[(-bw,belt+.008,front),(bw,belt+.008,front),(tw,roof-.06,a),(-tw,roof-.06,a)],(0,.025,-.055),'glass',16,12)
 patch('Rear windshield',[(bw,belt+.012,rear),(-bw,belt+.012,rear),(-tw*.96,roof-.06,b),(tw*.96,roof-.06,b)],(0,.03,.045),'glass',16,12)
 for s in [-1,1]:
  patch('Front side glazing',[(s*bw,belt+.02,front+.1),(s*bw,belt+.02,.1),(s*tw,roof-.09,.1),(s*tw,roof-.09,a+.06)],(s*.012,0,0),'glass')
  patch('Rear side glazing',[(s*bw,belt+.02,.17),(s*bw,belt+.02,rear-.15),(s*tw*.96,roof-.09,b-.06),(s*tw,roof-.09,.17)],(s*.012,0,0),'glass')
  for z0,z1 in [(front,a),(rear,b)]:
   patch('Integrated body pillar',[(s*(bw-.018),belt+.006,z0-.045),(s*(bw+.016),belt+.006,z0+.045),(s*(tw+.012),roof-.035,z1+.045),(s*(tw-.012),roof-.035,z1-.045)],(s*.014,.006,0),'paint',4,12)
  beam('B pillar',(s*bw,belt,.135),(s*tw,roof-.065,.135),.028,'dark')
  curve('Roof rail edge',[(s*bw,belt,front),(s*tw,roof-.04,a),(s*tw*.96,roof-.04,b),(s*bw,belt,rear)],.007,'dark')
  beam('Window waist chrome',(s*bw,belt+.012,front),(s*bw,belt+.012,rear),.011,'metal')
  for z in [-.35,.86]:cube('Flush door handle',(s*w*.501,belt-.16,z),(.019,.034,.19),'metal',.013)
  curve('Door shutline',[(s*w*.499,belt-.1,.16),(s*w*.505,.66,.16),(s*w*.492,.43,.07)],.005,'dark')
  beam('Mirror stem',(s*bw,belt+.08,-.95),(s*(w/2+.035),belt+.09,-1.02),.028,'dark')
  sphere('Aerodynamic mirror',(s*(w/2+.09),belt+.12,-1.0),(.15,.065,.105),'paint',24,12)
  if suv:curve('Raised roof rail',[(s*.59,roof+.015,a+.05),(s*.59,roof+.075,a+.18),(s*.59,roof+.075,b-.08),(s*.59,roof+.005,b)],.019,'metal')
 # Front fascia follows tapered nose. Recessed grille, individual LED light blades.
 nose=-l/2
 patch('Sculpted lower intake',[(-w*.28,.395,nose+.028),(w*.28,.395,nose+.028),(w*.32,.565,nose+.023),(-w*.32,.565,nose+.023)],(0,0,-.022),'dark',24,6)
 for n in range(-5,6):cube('Grille fin',(n*.086,.48,nose+.002),(.012,.12,.014),'metal',.003)
 for s in [-1,1]:
  patch('Swept headlamp housing',[(s*w*.19,belt-.305,nose+.014),(s*w*.385,belt-.285,nose+.08),(s*w*.38,belt-.205,nose+.10),(s*w*.21,belt-.225,nose+.025)],(0,0,-.009),'glass',12,4)
  curve('Daytime running light',[(s*w*.215,belt-.24,nose+.01),(s*w*.365,belt-.219,nose+.072),(s*w*.385,belt-.27,nose+.066)],.01,'lamp')
  cube('Tail light',(s*w*.27,belt-.275,l/2-.085),(.33,.078,.026),'tail-lamp',.035)
  # Hood shoulder is carried by the continuous loft without floating seam geometry.
 cube('Rear license plate',(0,.53,l/2-.023),(.38,.12,.015),'label',.008)
 cube('Lower rear valance',(0,.34,l/2-.035),(w*.71,.10,.10),'dark',.035)

def helmet():
 # Continuous rotational shell with an actual aperture in the face. A separate curved shield nests in it.
 n=64;m=32;vs=[];fs=[]
 def shell(th,ph,expand=0):
  rr=sin(ph); x=(.135+expand)*rr*sin(th);z=-(.164+expand)*rr*cos(th);y=.15*cos(ph)
  if ph>pi*.56 and cos(th)>0:z-=.028*cos(th)*(ph-pi*.56)/.7
  return (x,y,z)
 lo=.035;hi=2.32
 for j in range(m+1):
  ph=lo+(hi-lo)*j/m
  for i in range(n):vs.append(shell(-pi+2*pi*i/n,ph))
 for j in range(m):
  ph=lo+(hi-lo)*(j+.5)/m
  for i in range(n):
   th=-pi+2*pi*(i+.5)/n
   if abs(th)<1.20 and 1.12<ph<1.77:continue
   a=j*n+i;b=j*n+(i+1)%n;fs.append((a,b,b+n,a+n))
 o=mesh('Full-face continuous shell',vs,fs);mod=o.modifiers.new('Shell wall thickness','SOLIDIFY');mod.thickness=.007;bevel(o,.002,2)
 grid('Compound-curved smoked visor',lambda u,v:shell(-1.23+2.46*u,1.09+.69*v,.003),40,10,'glass')
 for ph in [1.09,1.80]:curve('Shield gasket',[shell(-1.25+2.5*i/50,ph,.004) for i in range(51)],.003,'dark')
 curve('Neck aperture rim',[shell(-pi+2*pi*i/64,hi,.001) for i in range(65)],.005,'dark')
 # Recessed sculpted chin intake and central exhaust slots.
 patch('Chin air intake',[(-.05,-.080,-.16),(.05,-.080,-.16),(.041,-.060,-.174),(-.041,-.060,-.174)],(0,0,-.009),'dark',12,6)
 for x in [-.025,0,.025]:beam('Chin vent rib',(x,-.078,-.167),(x,-.062,-.179),.0022,'metal')
 for s in [-1,1]:
  c=cyl('Visor pivot',(s*.13,.002,-.045),.014,.009,'metal','x',24);bevel(c,.002,2)
  cyl('Pivot center',(s*.136,.002,-.045),.006,.010,'dark','x',16)
  curve('Crown vent',[shell(s*.35,ph,.003) for ph in [.35,.45,.55,.65]],.006,'dark')
  curve('Shell shoulder accent',[shell(s*(1.6+.8*i/15),1.55,.003) for i in range(16)],.003,'dark')

def cyclehelmet():
 # One continuous foam-lined shell with nine through-vents, not an arrangement of separate rods.
 def cap(rx,ry,rz,name,material):
  n=64;m=24;vs=[];fs=[]
  for inset in [0,.010]:
   for j in range(m+1):
    ph=.002+(1.57-.002)*j/m
    for i in range(n):
     th=2*pi*i/n;vs.append(((rx-inset)*sin(ph)*sin(th),(ry-inset)*cos(ph),-(rz-inset)*sin(ph)*cos(th)))
  count=(m+1)*n
  for side in [0,1]:
   for j in range(m):
    for i in range(n):
     a=side*count+j*n+i;b=side*count+j*n+(i+1)%n
     fs.append((a,b,b+n,a+n) if side==0 else (a+n,b+n,b,a))
  fs.append(tuple(reversed(range(n))));fs.append(tuple(count+i for i in range(n)))
  for i in range(n):a=m*n+i;b=m*n+(i+1)%n;fs.append((a,a+count,b+count,b))
  o=mesh(name,vs,fs,material)
  import bmesh
  bm=bmesh.new();bm.from_mesh(o.data);bmesh.ops.recalc_face_normals(bm,faces=bm.faces);bm.to_mesh(o.data);bm.free()
  return o
 inner=cap(.112,.085,.143,'Energy absorbing liner','dark');outer=cap(.116,.091,.15,'Vented continuous outer shell','paint')
 # Cut rounded elongated air channels, with the booleans shared by shell and EPS liner.
 for x in [-.067,0,.067]:
  for z in [-.092,-.005,.08]:
   cut=cube('Vent cutter',(x,.07,z),(.023,.19,.057),'dark',.011);apply(cut);boolean(outer,cut)
   cut=cube('Liner vent cutter',(x,.07,z),(.020,.19,.052),'dark',.009);apply(cut);boolean(inner,cut)
 bevel(outer,.002,2)
 for s in [-1,1]:
  curve('Webbing front strap',[(s*.102,.005,-.075),(s*.07,-.072,.002),(s*.087,.004,.095)],.006,'dark')
  curve('Webbing chin strap',[(s*.07,-.072,.002),(s*.043,-.091,.025)],.005,'dark')
  cube('Strap splitter',(s*.07,-.070,.005),(.017,.019,.01),'metal',.004)
 cyl('Retention dial',(0,-.019,.145),.021,.014,'dark','z',24)
 cube('Chin buckle',(0,-.091,.025),(.069,.015,.013),'dark',.005)

def text_obj(body,loc,size,material='label',rotation=(0,0,0)):
 cu=bpy.data.curves.new('Silkscreen '+body,'FONT');cu.body=body;cu.size=size;cu.extrude=0;cu.align_x='LEFT';ob=bpy.data.objects.new('Silkscreen '+body,cu);bpy.context.collection.objects.link(ob);ob.location=p(loc);ob.rotation_euler=rotation;cu.materials.append(M[material]);return ob

def board():
 # Illustrative X5 form: layered PCB, plated mounting holes, chip packages, shielded I/O, GPIO and FFC interfaces.
 pcb=cube('Four-layer PCB',(0,0,0),(.10,.0018,.08),'pcb',.0025);apply(pcb)
 for x in [-.044,.044]:
  for z in [-.034,.034]:
   cut=cyl('Mounting drill',(x,0,z),.0017,.015,'dark');boolean(pcb,cut)
   curve('Plated mounting annulus',[(x+.0026*cos(i*2*pi/32),.001,z+.0026*sin(i*2*pi/32)) for i in range(33)],.00045,'gold',1)
 # Main processor and discrete memory.
 cube('BGA processor',(0,.0028,-.004),(.023,.0037,.023),'dark',.001)
 cube('Processor heat spreader',(0,.0048,-.004),(.019,.0005,.019),'metal',.0007)
 for x,z in [(-.025,-.008),(.025,-.009)]:cube('Memory package',(x,.0026,z),(.011,.0028,.019),'dark',.0004)
 # Ports at rear edge, with hollow colored insert cavities and contact tongues.
 for x in [-.032,-.008]:
  cube('Dual USB shield',(x,.009,.033),(.018,.017,.02),'metal',.0008)
  for y in [.0055,.013]:
   cube('USB dark mouth',(x,y,.0431),(.014,.0049,.0006),'dark',.0004)
   cube('USB blue tongue',(x,y-.0006,.0436),(.011,.0011,.0005),'glass',.0002)
   for n in range(4):cube('USB contact',(x-.004+n*.0026,y+.0002,.044),(.00065,.0005,.0004),'gold')
 cube('Ethernet shield',(.029,.0089,.031),(.023,.017,.024),'metal',.0009)
 cube('Ethernet socket',(.029,.0078,.0434),(.017,.012,.0006),'dark',.0006)
 for n in range(8):cube('Ethernet contact',(.023+n*.0017,.012,.044),(.0005,.003,.0005),'gold')
 for x in [.021,.037]:cube('Ethernet LED',(x,.015,.0438),(.002,.0016,.0005),'lamp',.0003)
 # Side HDMI / USB-C micro connectors.
 for z,width in [(-.027,.012),(-.008,.016)]:
  cube('Side connector shield',(-.046,.004,z),(.011,.006,width),'metal',.0007)
  cube('Side connector socket',(-.0518,.004,z),(.0005,.003,width*.8),'dark',.0004)
 # 40-pin header exactly arranged in two parallel rows.
 cube('GPIO header housing',(.014,.003,-.034),(.052,.004,.006),'dark',.0006)
 for i in range(20):
  for row in [-1,1]:cube('GPIO plated pin',(-.010+i*.00254,.007,-.034+row*.00127),(.00065,.007,.00065),'gold',.0001)
 for x,z in [(.038,-.014),(-.019,.016)]:
  cube('FFC connector',(x,.0024,z),(.006,.003,.02),'label',.0003)
  cube('FFC latch',(x+.0025,.0041,z),(.0015,.001,.02),'dark',.0002)
  for k in range(12):cube('FFC contact',(x-.0033,.0016,z-.008+k*.0014),(.0015,.0005,.0005),'gold')
 # Passives populate both power rails; each capacitor has termination pads.
 for i in range(22):
  x=-.035+(i%8)*.009;z=.014+(i//8)*.004
  if x>.012:continue
  cube('Surface mount resistor',(x,.0016,z),(.0026,.0011,.0013),'dark',.0002)
  for s in [-1,1]:cube('Solder termination',(x+s*.0012,.00165,z),(.00055,.0011,.0014),'metal',.0001)
 for x,z in [(-.038,-.023),(.035,.013),(.037,-.027)]:
  cyl('Power inductor',(x,.0035,z),.0029,.005,'dark',vertices=16)
 # Subtle copper traces and legible board identification.
 for i in range(7):
  x=-.02+i*.006;curve('PCB signal trace',[(x,.00098,-.023),(x,.00098,-.02),(x+.005,.00098,-.016)],.00012,'gold',0)
 text_obj('RDK X5',(-.016,.0051,-.007),.0035,'dark')
 text_obj('VIZIO / CONCEPT',(-.033,.0011,.025),.0021)

def normalize(target=None,ground=False):
 objs=[o for o in bpy.context.scene.objects if o.type in {'MESH','CURVE','FONT'}]
 # Convert curves/text and bake bevels before calculating exact external envelope.
 for o in objs:
  bpy.ops.object.select_all(action='DESELECT');o.select_set(True);bpy.context.view_layer.objects.active=o
  bpy.ops.object.convert(target='MESH')
 bpy.context.view_layer.update();objs=[o for o in bpy.context.scene.objects if o.type=='MESH']
 coords=[o.matrix_world@Vector(v) for o in objs for v in o.bound_box];mn=Vector([min(v[i] for v in coords) for i in range(3)]);mx=Vector([max(v[i] for v in coords) for i in range(3)])
 ctr=(mn+mx)/2
 if ground:ctr.z=mn.z
 scale=Vector((1,1,1))
 if target:scale=Vector((target[0]/(mx.x-mn.x),target[2]/(mx.y-mn.y),target[1]/(mx.z-mn.z)))
 for o in objs:
  bpy.context.view_layer.objects.active=o;o.select_set(True);bpy.ops.object.transform_apply(location=False,rotation=True,scale=True);o.select_set(False)
  for v in o.data.vertices:v.co=Vector(((v.co.x+o.location.x-ctr.x)*scale.x,(v.co.y+o.location.y-ctr.y)*scale.y,(v.co.z+o.location.z-ctr.z)*scale.z))
  o.location=(0,0,0)
 return objs

def optimize(objs):
 # Join by material for small glTF draw-call counts; preserve semantic material names.
 for material in list(M.values()):
  group=[o for o in bpy.context.scene.objects if o.type=='MESH' and o.data.materials and o.data.materials[0]==material]
  if not group:continue
  bpy.ops.object.select_all(action='DESELECT')
  for o in group:o.select_set(True)
  bpy.context.view_layer.objects.active=group[0];bpy.ops.object.join();group[0].name=material.name
  if len(group[0].data.polygons)>1000:
   dec=group[0].modifiers.new('Export topology optimization','DECIMATE');dec.ratio=.65;apply(group[0])

def lighting():
 sc=bpy.context.scene;sc.render.engine='CYCLES';sc.cycles.samples=32;sc.cycles.use_denoising=True
 sc.render.film_transparent=True;sc.world.color=(.24,.24,.24)
 sc.view_settings.view_transform='AgX';sc.render.image_settings.file_format='PNG';sc.render.image_settings.color_mode='RGBA';sc.render.image_settings.color_depth='8';sc.render.image_settings.compression=100;sc.render.resolution_percentage=100
 for loc,power,size in [((4,7,-4),1400,5),((-4,3,-1),850,4),((0,5,5),1800,4)]:
  bpy.ops.object.light_add(type='AREA',location=p(loc));o=bpy.context.object;o.data.energy=power;o.data.shape='DISK';o.data.size=size;o.rotation_euler=(Vector((0,0,0))-o.location).to_track_quat('-Z','Y').to_euler()
 return sc

def render(id,kind,dim):
 sc=bpy.context.scene;meshes=[o for o in sc.objects if o.type=='MESH'];pts=[o.matrix_world@Vector(v) for o in meshes for v in o.bound_box];center=sum(pts,Vector())/len(pts)
 # Bounds midpoint, not object-count-weighted centroid.
 mn=Vector([min(v[i] for v in pts) for i in range(3)]);mx=Vector([max(v[i] for v in pts) for i in range(3)]);center=(mn+mx)/2
 bpy.ops.object.camera_add();cam=bpy.context.object;sc.camera=cam;cam.data.type='ORTHO'
 if kind=='top':
  cam.location=center+Vector((0,0,10));cam.rotation_euler=(0,0,0);cam.data.ortho_scale=dim[2]*1.065;sc.render.resolution_x=393 if id=='car' else 410;sc.render.resolution_y=768;cam.data.ortho_scale=max(dim[2],dim[0]*768/sc.render.resolution_x)*1.065
 elif kind=='side':
  cam.location=center+Vector((10,0,0));cam.rotation_euler=(center-cam.location).to_track_quat('-Z','Y').to_euler();cam.data.ortho_scale=dim[2]*1.065;sc.render.resolution_x=768;sc.render.resolution_y=393 if id=='car' else 410
 else:
  cam.location=center+Vector(p((max(dim)*1.9,max(dim)*2.3,-max(dim)*2.9)));cam.rotation_euler=(center-cam.location).to_track_quat('-Z','Y').to_euler();cam.data.ortho_scale=max(dim)*1.32;sc.render.resolution_x=512;sc.render.resolution_y=512
 stem=id+('-'+kind if kind else '')
 destination=os.path.join(ROOT,'docs/screenshots') if kind=='preview' else OUT;os.makedirs(destination,exist_ok=True)
 sc.render.filepath=os.path.join(destination,stem+'.png');bpy.ops.render.render(write_still=True)
 if kind=='preview':
  bpy.data.objects.remove(cam,do_unlink=True);return
 # Exact-visibility paint mask uses the same geometry, camera, and antialiasing.
 saved=[]
 for material in M.values():
  if not material.use_nodes:continue
  nodes=material.node_tree.nodes;out=nodes.get('Material Output');link=out.inputs['Surface'].links[0];source=link.from_socket
  em=nodes.new('ShaderNodeEmission');em.inputs['Color'].default_value=(1,1,1,1) if material.name=='paint' else (0,0,0,1)
  material.node_tree.links.new(em.outputs[0],out.inputs['Surface']);saved.append((material,source,em))
 oldview=sc.view_settings.view_transform;sc.view_settings.view_transform='Standard';oldsample=sc.cycles.samples;sc.cycles.samples=8
 sc.render.filepath=os.path.join(OUT,stem+'-mask.png');bpy.ops.render.render(write_still=True);compact_mask(sc.render.filepath)
 for material,source,em in saved:
  material.node_tree.links.new(source,material.node_tree.nodes.get('Material Output').inputs['Surface']);material.node_tree.nodes.remove(em)
 sc.view_settings.view_transform=oldview;sc.cycles.samples=oldsample
 bpy.data.objects.remove(cam,do_unlink=True)

def compact_mask(path):
 import struct,zlib
 raw=open(path,'rb').read();pos=8;data=b'';header=None
 while pos<len(raw):
  n=struct.unpack('>I',raw[pos:pos+4])[0];kind=raw[pos+4:pos+8];body=raw[pos+8:pos+8+n];pos+=n+12
  if kind==b'IHDR':header=body
  if kind==b'IDAT':data+=body
 w,h,depth,color,compression,flt,interlace=struct.unpack('>IIBBBBB',header)
 if depth!=8 or color!=6 or interlace:return
 rows=zlib.decompress(data);stride=w*4;prev=bytearray(stride);out=bytearray();offset=0
 def paeth(a,b,c):
  p=a+b-c;pa=abs(p-a);pb=abs(p-b);pc=abs(p-c)
  return a if pa<=pb and pa<=pc else b if pb<=pc else c
 for y in range(h):
  filt=rows[offset];offset+=1;line=bytearray(rows[offset:offset+stride]);offset+=stride
  for x in range(stride):
   a=line[x-4] if x>=4 else 0;b=prev[x];c=prev[x-4] if x>=4 else 0
   pred=0 if filt==0 else a if filt==1 else b if filt==2 else (a+b)//2 if filt==3 else paeth(a,b,c)
   line[x]=(line[x]+pred)&255
  gray=bytearray()
  for x in range(w):gray.extend((line[x*4],line[x*4+3]))
  out.append(1)
  out.extend((gray[x]-(gray[x-2] if x>=2 else 0))&255 for x in range(len(gray)))
  prev=line
 def chunk(kind,body):return struct.pack('>I',len(body))+kind+body+struct.pack('>I',zlib.crc32(kind+body)&0xffffffff)
 newhead=struct.pack('>IIBBBBB',w,h,8,4,0,0,0)
 open(path,'wb').write(b'\x89PNG\r\n\x1a\n'+chunk(b'IHDR',newhead)+chunk(b'IDAT',zlib.compress(out,9))+chunk(b'IEND',b''))

def main():
 ids=sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else ['car','suv','motorcyclehelmet','bicyclehelmet','rdkx5'];manifest={}
 manifest_path=os.path.join(OUT,'manifest.json')
 if os.path.exists(manifest_path):manifest=json.load(open(manifest_path))
 for id in ids:
  init()
  target={'motorcyclehelmet':(.27,.29,.35),'bicyclehelmet':(.23,.17,.29),'rdkx5':(.1,.027,.08)}.get(id)
  if id in ['car','suv']:vehicle(id=='suv')
  elif id=='motorcyclehelmet':helmet()
  elif id=='bicyclehelmet':cyclehelmet()
  elif id=='rdkx5':
   board()
   for ob in bpy.context.scene.objects:
    if ob.type in {'MESH','CURVE','FONT'}:ob.matrix_world=Matrix.Rotation(pi,4,'Z')@ob.matrix_world
  objs=normalize(target,id in ['car','suv']);optimize(objs);normalize(target,id in ['car','suv'])
  bpy.ops.object.select_all(action='DESELECT')
  for o in bpy.context.scene.objects:
   if o.type=='MESH':o.select_set(True)
  bpy.ops.export_scene.gltf(filepath=os.path.join(OUT,id+'.glb'),export_format='GLB',use_selection=True,export_yup=True,export_normals=True,export_texcoords=False,export_cameras=False,export_lights=False,export_extras=False)
  pts=[o.matrix_world@Vector(v) for o in bpy.context.scene.objects if o.type=='MESH' for v in o.bound_box];dims=[max(v[i] for v in pts)-min(v[i] for v in pts) for i in range(3)];dim=[dims[0],dims[2],dims[1]]
  lighting()
  # Scale studio lights down for centimeter-scale objects, maintaining identical apparent lighting.
  if target:
   for o in bpy.context.scene.objects:
    if o.type=='LIGHT':o.location*=.1;o.data.energy*=.01;o.data.size*=.1
  kinds=['top','side','preview'] if id in ['car','suv'] else ['']
  for kind in kinds:render(id,kind,dim)
  manifest[id]={'generator':'Blender 5.1.1','license':'Original Vizio geometry','modelSize':[round(v,6) for v in dim],'up':'+Y','forward':'-Z','origin':'ground' if id in ['car','suv'] else 'center','materials':[m.name for m in bpy.data.materials if m.users],'glbBytes':os.path.getsize(os.path.join(OUT,id+'.glb')),'views':kinds}
  json.dump(manifest,open(manifest_path,'w'),indent=2)
  print('VIZIO_ASSET_COMPLETE',id,dim,flush=True)
main()
