"""Build the three illustrative process-control assemblies in Blender 5.2.

Geometry is in display units. The 300 millimeter wafer sets the relative scale of
each chamber. Cutaway walls deliberately expose the processing space. The binary
assets contain all materials, part names, leader anchors and exploded travel.
Run with blender --background --python-exit-code 1 --python generate_pcs_assets.py.
"""

import math
from pathlib import Path

import bpy
from mathutils import Vector


ROOT = Path(__file__).resolve().parents[1]
TAU = math.tau
Z = (0, 0, 1)
X = (1, 0, 0)
Y = (0, 1, 0)


def three(value):
    x, y, z = value
    return [float(x), float(z), float(-y)]


def group(name, parent=None, offset=(0, 0, 0), pin=None, travel=None, inspection=None):
    obj = bpy.data.objects.new(name, None)
    bpy.context.collection.objects.link(obj)
    obj.parent = parent
    obj.location = offset
    if pin is not None:
        obj["pin"] = three(pin)
    if travel is not None:
        obj["explode"] = three(travel)
    if inspection is not None:
        obj["inspectionTravel"] = three(inspection)
    return obj


def material(name, color, metallic=0, roughness=.4, glow=0, alpha=1):
    mat = bpy.data.materials.new(name)
    mat.diffuse_color = (*color, alpha)
    mat.use_nodes = True
    shader = mat.node_tree.nodes.get("Principled BSDF")
    shader.inputs["Base Color"].default_value = (*color, 1)
    shader.inputs["Metallic"].default_value = metallic
    shader.inputs["Roughness"].default_value = roughness
    shader.inputs["Alpha"].default_value = alpha
    if glow:
        shader.inputs["Emission Color"].default_value = (*color, 1)
        shader.inputs["Emission Strength"].default_value = glow
    if alpha < 1:
        mat.surface_render_method = "BLENDED"
    return mat


def palette():
    return {
        "shell": material("Machined 6061 aluminum", (.56, .60, .64), .90, .21),
        "turned": material("Precision 316L stainless", (.76, .79, .82), .96, .145),
        "dark": material("Bead-blasted graphite titanium", (.085, .098, .120), .78, .28),
        "black": material("Carbon Viton elastomer", (.018, .022, .028), .06, .58),
        "base": material("Anodized slate chassis", (.055, .072, .096), .45, .42),
        "ceramic": material("Alumina technical ceramic", (.84, .81, .74), .05, .36),
        "gold": material("Instrumentation brass ENIG", (.74, .56, .20), .88, .24),
        "copper": material("Burnished copper conductor", (.74, .36, .16), .90, .22),
        "teal": material("Slate cobalt anodized alloy", (.065, .175, .255), .64, .26),
        "pcb": material("FR4 emerald soldermask", (.032, .145, .115), .12, .48),
        "die": material("Oxidized silicon die", (.068, .13, .22), .76, .20),
        "street": material("Wafer saw streets", (.225, .31, .38), .68, .34),
        "glass": material("Borosilicate viewport optic", (.22, .56, .72), .12, .12, .04, .24),
        "plasma": material("Violet-blue plasma emission", (.24, .16, .96), .06, .38, .55, .075),
        "ion": material("Plasma glow perimeter", (.33, .31, .95), .23, .35, .32, .35),
        "film": material("Silicon dioxide film illustration", (.26, .58, .64), .42, .24, .045, .78),
        "white": material("Calibrated instrument enamel", (.84, .87, .89), .08, .34),
        "red": material("Anodized ruby indicator", (.58, .09, .08), .36, .30),
        "card": material("Industrial ESD tray slate", (.28, .33, .39), .18, .44),
    }


class Mesh:
    """Batch machined surfaces into one mesh per selectable component."""

    def __init__(self, name, parent, offset=(0, 0, 0)):
        self.name, self.parent, self.offset = name, parent, offset
        self.vertices, self.faces, self.materials, self.smooth = [], [], [], []

    def points(self, values):
        start = len(self.vertices)
        self.vertices.extend(tuple(v) for v in values)
        return list(range(start, len(self.vertices)))

    def face(self, indices, mat, smooth=False):
        self.faces.append(indices)
        self.materials.append(mat)
        self.smooth.append(smooth)

    def finish(self):
        data = bpy.data.meshes.new(self.name)
        data.from_pydata(self.vertices, [], self.faces)
        data.update()
        names = list(dict.fromkeys(self.materials))
        indices = {name: i for i, name in enumerate(names)}
        for key in names:
            data.materials.append(M[key])
        data.polygons.foreach_set("material_index", [indices[key] for key in self.materials])
        data.polygons.foreach_set("use_smooth", self.smooth)
        obj = bpy.data.objects.new(self.name, data)
        bpy.context.collection.objects.link(obj)
        obj.parent = self.parent
        obj.location = self.offset
        return obj

    def box(self, center, size, mat, bevel=.035):
        x, y, z = center
        a, b, h = (s / 2 for s in size)
        cut = min(bevel, a * .4, b * .4, h * .7)
        steps = 4 if cut >= .024 else 2 if cut >= .009 else 1
        rim = cut * .58
        corners = [
            (sx * (a - cut), sy * (b - cut), math.cos(angle), math.sin(angle))
            for quadrant, (sx, sy) in enumerate(((1,1),(-1,1),(-1,-1),(1,-1)))
            for step in range(steps + 1)
            for angle in ((quadrant + step / steps) * math.pi / 2,)
        ]
        roll = [(rim * (1 - math.sin(t)), rim * (1 - math.cos(t)))
                for t in (i * math.pi / (2 * steps) for i in range(steps + 1))]
        profiles = [(cut-inset, z-h+lift) for inset, lift in roll]
        profiles += [(cut-inset, z+h-lift) for inset, lift in reversed(roll)]
        levels = [self.points((x+dx+c*radius, y+dy+s*radius, height) for dx,dy,c,s in corners)
                  for radius, height in profiles]
        self.face(list(reversed(levels[0])), mat)
        for lower, upper in zip(levels, levels[1:]):
            for i in range(len(corners)):
                j = (i + 1) % len(corners)
                self.face((lower[i], lower[j], upper[j], upper[i]), mat)
        self.face(levels[-1], mat)

    def turn(self, center, profile, mat, axis=Z, n=64, arc=None):
        """Lathe a radial section. An open sector receives solid end faces."""
        w = Vector(axis).normalized()
        tangent = Vector(X if abs(w.x) < .9 else Y)
        u = (tangent - w * w.dot(tangent)).normalized()
        v = w.cross(u)
        origin = Vector(center)
        start, end = arc or (0, 360)
        full = end-start >= 359.999
        # Keep tiny hardware light and give the large machined silhouettes finer tessellation.
        radius = max(r for r, _ in profile)
        if n >= 32 and radius >= .12:
            n = max(n, min(192, 8 * math.ceil(16 * math.sqrt(radius))))
        steps = max(3, round(n * (end-start)/360))
        radians = [math.radians(start+(end-start)*i/steps) for i in range(steps + (0 if full else 1))]
        radial = [u * math.cos(t) + v * math.sin(t) for t in radians]
        sections = []
        for r, h in profile:
            if r == 0:
                sections.append(self.points([origin + w*h]) * len(radial))
            else:
                sections.append(self.points(origin + w*h + vec*r for vec in radial))
        for k, (r1, h1) in enumerate(profile):
            k2 = (k + 1) % len(profile)
            r2, h2 = profile[k2]
            low, high = sections[k], sections[k2]
            if r1 == r2 == 0:
                continue
            for i in range(steps):
                j = (i+1) % len(radial)
                face = list(dict.fromkeys((low[i], low[j], high[j], high[i])))
                if len(face) >= 3:
                    self.face(face, mat, smooth=abs(h2-h1) > .00001 and n > 8)
        if not full:
            self.face([s[0] for s in sections][::-1], mat)
            self.face([s[-1] for s in sections], mat)

    def drum(self, center, radius, depth, mat, axis=Z, n=64, rim=.012, bore=0, arc=None):
        h = depth / 2
        e = min(rim, h*.5, (radius-bore)*.25)
        self.turn(center, [(radius-e,-h),(radius,-h+e),(radius,h-e),(radius-e,h),
                           (bore,h),(bore,-h)], mat, axis, n, arc)

    def tube(self, points, radius, mat, sides=12, rounded=True):
        values = [Vector(p) for p in points]
        if sides >= 12 and radius >= .026:
            sides = max(sides, 24)
        if rounded and len(values) > 2:
            path = [values[0]]
            for i in range(1, len(values)-1):
                before, pivot, after = values[i-1:i+2]
                d = min((before-pivot).length*.32, (after-pivot).length*.32, .22)
                a, b = pivot+(before-pivot).normalized()*d, pivot+(after-pivot).normalized()*d
                for t in (step / 8 for step in range(9)):
                    path.append(a*((1-t)**2) + pivot*(2*t*(1-t)) + b*(t*t))
            path.append(values[-1])
        else:
            path = values
        levels = []
        previous_u = None
        for i, p in enumerate(path):
            tangent = (path[min(i+1,len(path)-1)]-path[max(0,i-1)]).normalized()
            u = previous_u if previous_u is not None else Vector(Z if abs(tangent.z)<.9 else X)
            u = (u-tangent*u.dot(tangent)).normalized()
            v = tangent.cross(u)
            previous_u = u
            levels.append(self.points(p + radius*(u*math.cos(k*TAU/sides)+v*math.sin(k*TAU/sides)) for k in range(sides)))
        self.face(levels[0][::-1], mat)
        for lower, upper in zip(levels, levels[1:]):
            for i in range(sides):
                j = (i+1) % sides
                self.face((lower[i],lower[j],upper[j],upper[i]),mat,True)
        self.face(levels[-1], mat)


def bolts(mesh, center, radius, count, mat="turned", axis=Z, size=.048, phase=0, keep=lambda a: True):
    c, w = Vector(center), Vector(axis).normalized()
    u = Vector(X if abs(w.x) < .9 else Y)
    u = (u-w*u.dot(w)).normalized()
    v = w.cross(u)
    for i in range(count):
        t = i*TAU/count + phase
        if not keep(math.degrees(t) % 360):
            continue
        p = c + radius*(u*math.cos(t)+v*math.sin(t))
        mesh.drum(p,size,.042,mat,w,n=12,rim=.007)
        mesh.drum(p+w*.022,size*.48,.004,"black",w,n=6,rim=.0005)


def fitting(mesh, point, axis, size=.13):
    p, w = Vector(point), Vector(axis).normalized()
    mesh.drum(p,size,size*.85,"turned",w,n=6,rim=.013)
    mesh.drum(p+w*size*.53,size*.73,size*.30,"shell",w,n=24)


def footplate(mesh):
    mesh.box((0,0,.27),(3.62,3.00,.32),"base",.16)
    mesh.box((0,0,.43),(3.50,2.88,.055),"shell",.08)
    for x in (-1.52,1.52):
        for y in (-1.23,1.23):
            mesh.drum((x,y,.07),.17,.14,"black")
            mesh.drum((x,y,.15),.14,.06,"turned")
            mesh.drum((x,y,.47),.08,.03,"turned",n=6)
    for x in (-.93, -.63, -.33, -.03, .27, .57, .87):
        mesh.box((x,-1.503,.28),(.19,.012,.054),"black",.01)
    mesh.box((-1.4,-1.508,.28),(.36,.018,.095),"teal",.012)
    mesh.box((-1.53,-1.522,.28),(.040,.012,.064),"gold",.004)


CUT = (333, 559)


def chamber_shell(mesh, deposition):
    footplate(mesh)
    mesh.drum((0,0,.57),1.44,.23,"dark")
    mesh.drum((0,0,.74),1.56,.14,"shell",bore=.93)
    bolts(mesh,(0,0,.82),1.43,24)
    mesh.turn((0,0,0),[(1.34,.80),(1.45,.86),(1.47,1.06),(1.39,1.17),(1.32,1.29),
                         (1.26,1.29),(1.24,.83)],"shell",n=96)
    for z in (.91,.96,1.01):
        mesh.drum((0,0,z),1.478,.016,"dark",bore=1.46)
    mesh.drum((0,0,1.30),1.50,.10,"turned",bore=1.21)
    mesh.drum((0,0,1.36),1.42,.035,"black",bore=1.21)
    if deposition:
        mesh.drum((0,0,1.86),1.42,1.03,"shell",n=96,bore=1.23,arc=CUT)
        for z in (1.48,1.53,2.20,2.26):
            mesh.drum((0,0,z),1.44,.025,"dark",bore=1.39,arc=CUT)
        mesh.drum((0,0,2.41),1.52,.10,"turned",bore=1.23,arc=CUT)
        bolts(mesh,(0,0,2.47),1.41,24,keep=lambda a:a<199 or a>333)
    else:
        mesh.drum((0,0,1.49),1.41,.23,"shell",bore=1.22,arc=CUT)
    # Feedthroughs and cable strain reliefs on the lower shell.
    for y in (.24,.59):
        mesh.drum((-1.41,y,.92),.16,.24,"dark",X,n=32)
        fitting(mesh,(-1.57,y,.92),X,.12)
        mesh.tube([(-1.63,y,.92),(-1.86,y,.92),(-1.86,y,.51),(-1.45,y,.50)],.049,"black")


def viewport(mesh, angle, height):
    t = math.radians(angle)
    w = Vector((math.cos(t),math.sin(t),0))
    def pos(distance):
        return w*distance+Vector((0,0,height))
    mesh.drum(pos(1.39),.34,.28,"dark",w,bore=.22)
    mesh.drum(pos(1.55),.385,.09,"turned",w,bore=.244)
    mesh.drum(pos(1.61),.266,.025,"black",w,bore=.229)
    mesh.drum(pos(1.597),.229,.014,"glass",w)
    bolts(mesh,pos(1.605),.318,8,axis=w,size=.028)


def showerhead(mesh, z):
    mesh.turn((0,0,z),[(1.33,-.22),(1.49,-.18),(1.53,-.15),(1.53,-.04),(1.44,.00),
                        (1.33,.07),(1.29,.16),(.96,.22),(.54,.235),(0,.235),(0,-.105),
                        (1.15,-.105),(1.15,-.22)],"shell",n=96)
    mesh.drum((0,0,z-.075),1.535,.024,"black",bore=1.515)
    bolts(mesh,(0,0,z-.011),1.416,24,size=.050)
    mesh.drum((0,0,z+.26),.53,.09,"dark")
    mesh.drum((0,0,z+.33),.38,.07,"ceramic")


SHOWERHEAD_RINGS = ((.20,8),(.43,16),(.65,24),(.85,32),(1.02,38))


def perforated_face(parent, z):
    """Cut real gas passages through the face above the wafer."""
    plate = Mesh("Perforated_Gas_Distributor_Face", parent)
    plate.drum((0,0,z),1.13,.042,"ceramic",n=128)
    face = plate.finish()
    cutters = Mesh("Temporary_Distributor_Bore_Cutters", parent)
    for radius, count in SHOWERHEAD_RINGS:
        for i in range(count):
            angle = TAU*i/count
            cutters.turn((radius*math.cos(angle),radius*math.sin(angle),z),
                         [(.029,-.06),(.029,.06),(0,.06),(0,-.06)],"ceramic",n=12)
    target = cutters.finish()
    bpy.context.view_layer.objects.active = face
    bore = face.modifiers.new("Through gas passages", "BOOLEAN")
    bore.operation = "DIFFERENCE"
    bore.object = target
    bpy.ops.object.modifier_apply(modifier=bore.name)
    bpy.data.objects.remove(target,do_unlink=True)


def lid_feedthrough(parent, name, y, z, outer_x, inner_x):
    mount = Mesh(name, parent)
    mount.drum(((outer_x+inner_x)/2,y,z),.105,outer_x-inner_x,"turned",X,bore=.057)
    mount.drum((outer_x-.018,y,z),.146,.036,"shell",X,bore=.057)
    bolts(mount,(outer_x,y,z),.116,4,axis=X,size=.013)
    mount.finish()


def wafer(parent, z, deposition=False):
    mesh = Mesh("Silicon_Substrate",parent,(0,0,z))
    # Single-crystal disk with a polished bevel and an orientation notch at the front.
    levels = []
    for radius, h in [(1.117,-.025),(1.135,-.014),(1.135,.008),(1.12,.017)]:
        verts = []
        for i in range(192):
            a = i*TAU/192
            delta = abs((a+math.pi/2+math.pi)%TAU-math.pi)
            r = radius-.052*max(0,1-delta/.055)
            verts.append((r*math.cos(a),r*math.sin(a),h))
        levels.append(mesh.points(verts))
    mesh.face(levels[0][::-1],"die")
    for low, high in zip(levels,levels[1:]):
        for i in range(192):
            j=(i+1)%192
            mesh.face((low[i],low[j],high[j],high[i]),"turned",True)
    mesh.face(levels[-1],"die")
    for i in range(-7,8):
        at = i*.144
        half = math.sqrt(1.093**2-at*at)
        mesh.box((at,0,.019),(.004,2*half,.002),"street",.0005)
        mesh.box((0,at,.019),(2*half,.004,.002),"street",.0005)
    mesh.finish()
    if deposition:
        film = Mesh("Film_Surface",parent,(0,0,z+.021))
        previous = film.points([(0,0,.021)])*96
        for ring in range(1,21):
            rho = ring/20
            level = film.points((1.114*rho*math.cos(i*TAU/96),1.114*rho*math.sin(i*TAU/96),
                                 .021*(1-rho*rho)) for i in range(96))
            for i in range(96):
                j=(i+1)%96
                film.face(list(dict.fromkeys((previous[i],level[i],level[j],previous[j]))),"film",True)
            previous=level
        film.finish()


def plasma(parent, base, height):
    mesh=Mesh("Plasma_Emission",parent)
    # A faint transparent discharge volume leaves the wafer surface readable.
    mesh.turn((0,0,base),[(.97,0),(1.03,.055),(1.02,height-.04),(.95,height),(0,height),(0,0)],"plasma",n=80)
    mesh.finish()
    glow=Mesh("Discharge_Sheaths",parent)
    for level, radius in ((.06,1.015),(height-.05,1.015)):
        glow.drum((0,0,base+level),radius,.012,"ion",bore=radius-.014)
    glow.finish()


def etch():
    frame=group("Etch_Vessel",pin=(-.72,-1.21,.80))
    body=Mesh("Etcher_Anodized_Frame",frame)
    chamber_shell(body,False)
    body.finish()
    ring=group("Plasma_Viewport_Ring",pin=(-1.05,-.74,2.04),travel=(0,0,.78),inspection=(0,0,1.60))
    wall=Mesh("Sectioned_Viewport_Casting",ring)
    wall.drum((0,0,2.035),1.42,.88,"shell",n=96,bore=1.24,arc=CUT)
    for z in (1.65,1.70,2.29,2.34):
        wall.drum((0,0,z),1.438,.018,"dark",bore=1.406,arc=CUT)
    wall.drum((0,0,2.48),1.53,.09,"turned",bore=1.22,arc=CUT)
    bolts(wall,(0,0,2.54),1.41,24,keep=lambda a:a<199 or a>333)
    viewport(wall,193,2.07)
    viewport(wall,339,2.07)
    wall.finish()
    chuck=group("ESC_Helium_Chuck",pin=(.55,-.97,1.62),travel=(0,0,.16),inspection=(0,0,.52))
    c=Mesh("Ceramic_Chuck_Cooling_Stack",chuck)
    c.drum((0,0,1.22),.82,.21,"dark")
    c.drum((0,0,1.40),1.06,.17,"copper")
    c.drum((0,0,1.51),1.16,.08,"dark")
    c.drum((0,0,1.59),1.19,.09,"ceramic")
    c.drum((0,0,1.646),1.222,.028,"dark",bore=1.14)
    for x in (-.41,.41):
        c.tube([(x,-.55,1.38),(x,-1.05,1.38),(x,-1.05,1.17),(x,-1.36,1.17)],.048,"copper")
        fitting(c,(x,-1.36,1.17),Y,.083)
    c.tube([(.62,-.86,1.50),(.70,-1.12,1.47),(.82,-1.25,1.17)],.024,"black")
    c.finish()
    w=group("Wafer_300mm",pin=(.51,-.71,1.665),travel=(0,0,.50),inspection=(0,0,1.02))
    wafer(w,1.664)
    discharge=group("Etch_Discharge",travel=(0,0,.60),inspection=(0,0,1.34))
    plasma(discharge,1.71,.67)
    lid=group("Etch_Showerhead_Lid",pin=(.68,-1.01,2.68),travel=(0,0,1.62),inspection=(0,0,2.73))
    top=Mesh("Machined_Lid_and_Gas_Distributor",lid)
    showerhead(top,2.70)
    top.finish()
    perforated_face(lid,2.463)
    lid_feedthrough(lid,"Chlorine_Lid_Feedthrough",.60,2.72,1.44,1.23)
    rf=group("RF_Match_Network",lid,pin=(.09,-.08,3.49),travel=(0,0,.25),inspection=(0,0,.65))
    m=Mesh("Radio_Frequency_Tuning_Hardware",rf)
    m.drum((0,0,3.09),.20,.18,"turned")
    m.box((0,.03,3.21),(1.63,1.01,.15),"dark",.09)
    m.box((0,.46,3.53),(1.62,.08,.57),"teal",.045)
    m.box((0,.03,3.83),(1.66,1.00,.075),"shell",.045)
    for x in (-.76,.76):
        m.box((x,-.41,3.53),(.07,.07,.57),"shell",.012)
    # Cutaway matching network shows a helical inductor and variable capacitor.
    winding=[(-.61+.64*i/192,-.07+.15*math.cos(i/192*TAU*5),3.50+.15*math.sin(i/192*TAU*5)) for i in range(193)]
    m.tube(winding,.036,"copper",10,False)
    for i in range(10):
        m.box((.15+i*.048,-.05,3.49),(.017,.43,.32),"turned",.008)
    m.drum((.36,-.05,3.49),.055,.59,"copper",X,n=24)
    m.drum((.86,.20,3.54),.104,.18,"ceramic",X)
    m.tube([(.96,.20,3.54),(1.13,.20,3.54),(1.13,.20,3.06),(.63,.20,3.06),(.63,.20,2.88)],.045,"copper")
    for x in (-.70,-.47,-.24,0,.24,.47,.70):
        m.box((x,.00,3.872),(.12,.47,.009),"dark",.003)
    m.finish()
    flow=group("Cl2_MFC_Valve",pin=(1.97,-.14,2.45),travel=(.34,0,.32),inspection=(.88,0,.12))
    m=Mesh("Chlorine_Metering_Branch",flow)
    m.box((1.60,.14,1.96),(.68,.33,.10),"shell")
    m.box((1.90,.14,2.10),(.15,.33,.33),"dark")
    m.box((1.98,.02,2.22),(.72,.45,.22),"turned",.07)
    m.box((1.99,.02,2.51),(.53,.38,.41),"teal",.055)
    m.box((1.99,-.174,2.53),(.36,.017,.20),"black",.016)
    m.box((1.96,-.185,2.54),(.20,.008,.042),"gold",.003)
    for x in (1.83,2.15):
        for z in (2.39,2.65):
            m.drum((x,-.179,z),.021,.012,"turned",Y,n=12)
    m.drum((1.99,.02,2.79),.106,.18,"black")
    m.drum((1.99,.02,2.85),.113,.065,"turned",n=8)
    for x in (1.52,2.43):
        fitting(m,(x,.02,2.20),X,.11)
    m.tube([(1.53,.02,2.20),(1.36,.02,2.20),(1.36,.60,2.20),(1.53,.60,2.20),
            (1.53,.60,2.72),(1.44,.60,2.72)],.057,"turned")
    m.tube([(2.42,.02,2.20),(2.58,.02,2.20),(2.58,.78,2.20),(2.58,.78,.50)],.054,"turned")
    m.box((2.24,.78,.48),(.83,.28,.10),"base")
    fitting(m,(2.58,.78,.56),Z,.11)
    m.drum((2.58,.45,2.36),.09,.35,"turned")
    m.drum((2.58,.45,2.58),.13,.14,"dark")
    m.finish()
    exhaust=group("Pendulum_Throttle_Valve",pin=(1.74,-.58,.78),travel=(.60,-.14,-.22),inspection=(.97,-.24,0))
    m=Mesh("Foreline_Pendulum_Assembly",exhaust)
    a=Vector((.94,-.342,0)).normalized()
    def pipe(d,z=.82): return a*d+Vector((0,0,z))
    m.drum(pipe(1.51),.23,.48,"dark",a,bore=.15)
    m.drum(pipe(1.64),.34,.095,"turned",a,bore=.19)
    m.drum(pipe(1.88),.30,.38,"shell",a,bore=.20)
    m.drum(pipe(2.13),.35,.095,"turned",a,bore=.205)
    bolts(m,pipe(2.193),.285,8,axis=a,size=.033)
    m.box((1.73,-.44,1.09),(.39,.32,.27),"teal")
    m.drum((1.73,-.44,1.28),.14,.16,"black")
    m.finish()
    blade = group("Etch_Throttle_Pivot", exhaust, offset=pipe(2.03), pin=(0,0,0))
    m = Mesh("Copper_Exhaust_Throttle_Blade", blade)
    m.drum((0,0,0),.187,.04,"copper",a,n=64)
    m.drum((0,0,0),.031,.42,"turned",Z,n=24)
    m.finish()
    group("Etch_Control_View", offset=(1.51,-.36,1.63), pin=(0,0,0))


def deposition():
    shell=group("Chamber_Vacuum_Body",pin=(-.88,-.90,1.28))
    b=Mesh("Deposition_Vessel_Cutaway",shell)
    chamber_shell(b,True)
    viewport(b,340,1.86)
    viewport(b,195,1.86)
    b.finish()
    platen=group("Heated_Platen_300mm",pin=(.47,-1.02,1.56),travel=(0,0,.21),inspection=(0,0,1.12))
    b=Mesh("Resistive_Platen_Stack",platen)
    b.drum((0,0,1.18),.88,.24,"dark")
    b.drum((0,0,1.36),1.12,.12,"copper")
    b.drum((0,0,1.46),1.20,.08,"dark")
    b.drum((0,0,1.55),1.20,.11,"ceramic")
    b.drum((0,0,1.63),1.17,.05,"turned")
    for x in [-.55,-.32,.32,.55]:
        b.tube([(x,-.93,1.42),(x,-1.29,1.42),(x,-1.29,1.16)],.030,"copper")
        fitting(b,(x,-1.29,1.16),Z,.073)
    b.finish()
    film=group("Wafer_Film",pin=(.20,-.82,1.71),travel=(0,0,.61),inspection=(0,0,1.63))
    wafer(film,1.683,True)
    group("Coating_View", film, offset=(0,-.29,1.82), pin=(0,0,0))
    glow=group("Plasma_Glow",pin=(0,-1.02,1.93),travel=(0,0,.83),inspection=(0,0,1.93))
    plasma(glow,1.73,.50)
    lid=group("Showerhead_Electrode_Gap",pin=(-.11,-1.24,2.52),travel=(0,0,1.39),inspection=(0,0,2.83))
    b=Mesh("Gas_Distribution_Electrode",lid)
    showerhead(b,2.60)
    b.drum((0,0,2.96),.30,.13,"ceramic")
    b.finish()
    insert=group("Deposition_Electrode_Insert",lid)
    perforated_face(insert,2.342)
    seat=Mesh("Deposition_Electrode_Guide_Sleeve",insert)
    seat.drum((0,0,2.393),1.142,.064,"dark",bore=1.105)
    seat.finish()
    lid_feedthrough(lid,"Deposition_Shared_Lid_Feedthrough",.18,2.72,1.47,1.27)
    power=group("RF_Power_Supply",lid,pin=(-.37,-.42,3.32),travel=(0,0,.37),inspection=(0,0,.72))
    b=Mesh("Dual_Frequency_Generator",power)
    b.box((-.09,.10,3.23),(1.74,1.08,.48),"dark",.09)
    b.box((-.09,.10,3.49),(1.78,1.11,.075),"shell",.05)
    b.box((-.09,-.45,3.24),(1.57,.035,.33),"teal",.016)
    for x in (-.64,-.30):
        b.box((x,-.476,3.25),(.23,.023,.14),"black",.014)
        b.box((x,-.491,3.26),(.15,.008,.028),"gold",.002)
    for x in (.21,.41,.61):
        b.drum((x,-.49,3.24),.047,.052,"turned",Y,n=20)
    for x in (-.70,-.54,-.38,-.22,-.06,.10,.26,.42,.58):
        b.box((x,.14,3.534),(.07,.58,.012),"black",.005)
    for y in (.05,.36):
        fitting(b,(.82,y,3.20),X)
        b.tube([(.90,y,3.20),(1.04,y,3.20),(1.04,y,2.92),(.63,y,2.92),(.63,y,2.77)],.047,"copper")
    b.finish()
    gas=group("Gas_Mixing_Manifold_SiH4_N2O",pin=(1.76,.18,2.35),travel=(.50,0,.22),inspection=(.96,0,.34))
    b=Mesh("Paired_Gas_Sticks_and_Common_Inlet",gas)
    for i,(y,color) in enumerate([(-.09,"teal"),(.46,"gold")]):
        b.box((1.81,y,1.88),(.75,.27,.10),"base")
        b.box((1.83,y,2.09),(.55,.29,.30),"turned",.044)
        b.drum((1.83,y,2.34),.15,.22,color)
        b.drum((1.83,y,2.51),.096,.12,"dark")
        for x in (1.43,2.18):
            fitting(b,(x,y,2.09),X,.09)
        b.tube([(2.12,y,2.09),(2.42+i*.19,y,2.09),(2.42+i*.19,y,.72),(2.27,y,.72)],.053,"turned")
        b.tube([(1.56,y,2.09),(1.46,y,2.09),(1.46,y,2.48),(1.66,y,2.48),
                (1.66,y,2.72),(1.78,y,2.72)],.046,"turned")
        b.box((1.72,y,1.79),(.17,.21,.15),"shell")
    b.box((1.60,.18,1.69),(.68,1.05,.10),"shell")
    b.box((2.16,.18,.59),(.73,1.00,.14),"dark")
    b.box((1.62,.18,.54),(.72,.45,.08),"base")
    b.finish()
    junction=Mesh("Two_Inlets_One_Deposition_Header",gas)
    junction.drum((1.81,.18,2.72),.086,.64,"turned",Y,bore=.043)
    junction.box((1.81,.18,2.72),(.19,.19,.17),"dark",.013)
    for y in (-.09,.46):
        fitting(junction,(1.81,y,2.72),X,.085)
    junction.tube([(1.75,.18,2.72),(1.47,.18,2.72)],.057,"turned")
    fitting(junction,(1.52,.18,2.72),X,.090)
    junction.finish()


def microinverter(parent):
    # Illustrative die-cast housing with machined mounting ears and connector glands.
    case = Mesh("Diecast_Inverter_Enclosure", parent)
    case.box((0, 0, .11), (2.72, 1.72, .16), "shell", .024)
    for i in range(18):
        x = -1.16 + i * .136
        case.box((x, 0, .012), (.038, 1.54, .05), "dark", .004)
    for x in (-1.31, 1.31):
        case.box((x, 0, .310), (.085, 1.68, .32), "shell", .015)
        for y in (-.58, .58):
            case.box((x * 1.075, y, .11), (.31, .28, .085), "turned", .015)
            case.drum((x * 1.12, y, .16), .048, .012, "black", n=20)
            case.drum((x * 1.12, y, .162), .028, .014, "turned", n=16)
    for y in (-.81, .81):
        case.box((0, y, .310), (2.62, .085, .32), "shell", .015)
    for y in (-.54, -.18, .18, .54):
        case.drum((-1.44, y, .265), .076, .28, "black", X, n=24)
        case.drum((-1.36, y, .265), .092, .055, "dark", X, n=6)
        for i in range(3):
            case.drum((-1.42 - .055 * i, y, .265), .088, .018, "dark", X, n=20)
        case.drum((-1.59, y, .265), .028, .025, "gold", X, n=20)
    for y in (-.38, .38):
        fitting(case, (1.40, y, .265), X, .095)
        case.tube([(1.40, y, .265), (1.64, y, .265), (1.76, y - .12, .12), (1.90, y - .12, .12)], .054, "black", 16)
    case.finish()

    # FR-4 internal power stage with copper toroidal chokes, SiC MOSFET busbars, film caps & DSP.
    g = group("Inverter_Circuit_Carrier", parent, travel=(0, 0, .42), inspection=(0, 0, .68))
    b = Mesh("Inverter_Power_Stage", g)
    b.box((0, 0, .265), (2.44, 1.46, .048), "pcb", .008)
    for i in range(-6, 7):
        for y in (-.66, .66):
            b.box((i * .165, y, .294), (.068, .045, .010), "gold", .002)
    # Copper traces, plated vias and standoffs stay visible during circuit-board isolation.
    for x in (-1.12, 1.12):
        for y in (-.62, .62):
            b.drum((x, y, .31), .052, .025, "turned", n=40, bore=.022)
    for row in range(9):
        y = -.56 + row * .132
        for side in (-1, 1):
            b.tube([(side * 1.18, y, .293), (side * 1.03, y, .293),
                    (side * .93, y + .045, .293), (side * .36, y + .045, .293)],
                   .0045, "gold", 8, False)
            for x in (.37, .98, 1.14):
                b.drum((side*x, y + .045, .296), .011, .005, "gold", n=12, bore=.004)
    for x in (-.72, .72):
        b.drum((x, .24, .375), .235, .145, "dark", n=64, bore=.105)
        points = []
        for j in range(529):
            a = j / 528 * TAU
            r = .170 + .078 * math.cos(a * 22)
            points.append((x + r * math.cos(a), .24 + r * math.sin(a), .375 + .080 * math.sin(a * 22)))
        b.tube(points, .015, "copper", 14, False)
        b.box((x, -.35, .365), (.44, .32, .15), "teal", .015)
        b.box((x, -.35, .445), (.38, .26, .016), "turned", .004)
        for k in range(5):
            b.box((x - .16 + k * .08, -.55, .31), (.030, .12, .022), "turned", .003)
    for y in (-.34, .18):
        b.box((0, y, .36), (.40, .34, .13), "black", .012)
        b.box((0, y, .43), (.26, .20, .012), "turned", .003)
    for x in (-1.06, 1.06):
        for j in range(6):
            b.box((x, -.44 + j * .17, .315), (.085, .052, .035), "dark", .005)
            b.box((x + (.048 if x < 0 else -.048), -.44 + j * .17, .30), (.02, .038, .012), "copper", .002)
    b.box((.05,.56,.306),(.26,.14,.018),"ceramic",.008)
    for i, width in enumerate((.16,.11,.18)):
        b.box((.043,.522+i*.036,.317),(width,.008,.004),"dark",.001)
    b.finish()
    group("Inverter_Board_View", parent, offset=(.05,-.06,.43), pin=(0,0,0))

    # Gasketed cover with two banks of 19 cooling ribs and six fasteners.
    g = group("Inverter_Gasketed_Lid", parent, offset=(0,0,.06),
              travel=(0, 0, .98), inspection=(0, 0, 1.49))
    b = Mesh("Weathersealed_Finned_Cover", g)
    b.box((0, 0, .485), (2.72, 1.72, .095), "shell", .022)
    gasket = Mesh("Inverter_Perimeter_Gasket",g)
    for y in (-.79, .79):
        gasket.box((0, y, .422), (2.52, .042, .028), "black", .006)
    for x in (-1.27, 1.27):
        gasket.box((x, 0, .422), (.042, 1.54, .028), "black", .006)
    gasket.finish()
    for j in range(19):
        y = -.70 + j * .078
        for sign in (-1, 1):
            b.box((sign * .82, y, .585), (.80, .028, .11), "shell", .006)
    b.box((0, 0, .542), (.66, .64, .020), "dark", .006)
    for j, width in enumerate((.44, .34, .22)):
        b.box((0, .11 - j * .085, .555), (width, .018, .006), "turned", .002)
    for x in (-1.18, 0.0, 1.18):
        for y in (-.72, .72):
            b.drum((x, y, .542), .046, .014, "turned", n=6)
            b.drum((x, y, .552), .020, .006, "dark", n=6)
    b.finish()


def flat_tube(mesh, x0, x1, y, z, width, height, mat, wall=.011):
    """Extrude a hollow rounded rectangle along the flow axis."""
    def loop(x, w, h):
        r = min(w, h) * .31
        corners = [(1, 1), (-1, 1), (-1, -1), (1, -1)]
        return mesh.points(
            (x, y + sy * (w / 2 - r) + r * math.cos(angle),
             z + sz * (h / 2 - r) + r * math.sin(angle))
            for index, (sy, sz) in enumerate(corners)
            for angle in (index * TAU / 4 + step * TAU / 32 for step in range(9))
        )

    outer = [loop(x, width, height) for x in (x0, x1)]
    inner = [loop(x, width - wall * 2, height - wall * 2) for x in (x0, x1)]
    for i in range(len(outer[0])):
        j = (i + 1) % len(outer[0])
        mesh.face((outer[0][i], outer[0][j], outer[1][j], outer[1][i]), mat)
        mesh.face((inner[0][j], inner[0][i], inner[1][i], inner[1][j]), mat)
        mesh.face((outer[0][j], outer[0][i], inner[0][i], inner[0][j]), mat)
        mesh.face((outer[1][i], outer[1][j], inner[1][j], inner[1][i]), mat)


def brazing(parent):
    # Display geometry. The inspection opening, tube motion and clearances are illustrative.
    M["banco_carrier"] = material("Banco graphite heat-resistant carrier", (.075, .108, .141), .62, .34)
    M["banco_header"] = material("Banco satin aluminum header", (.43, .53, .61), .70, .30)
    M["banco_fin"] = material("Banco rolled aluminum fins", (.44, .52, .57), .48, .37)
    M["banco_tube"] = material("Banco inspection tube blue witness tint", (.046, .34, .62), .57, .28)
    M["banco_witness"] = material("Banco warm joint witness tint", (.75, .31, .082), .58, .36)
    M["banco_steel"] = material("Banco ground stainless guide pins", (.69, .75, .80), .82, .22)
    M["banco_shield"] = material("Banco heat shield ceramic", (.55, .46, .34), .09, .54)

    base = group("Furnace_Brazing_Carrier", parent, pin=(1.22, -.77, .17))
    b = Mesh("Banco_Vented_Carrier_and_Shields", base)
    for y in (-.84, .84):
        b.box((0, y, .137), (3.16, .16, .205), "banco_carrier", .026)
        b.box((0, y, .244), (3.02, .072, .019), "banco_header", .006)
    for x in (-1.47, 1.47):
        b.box((x, 0, .133), (.16, 1.64, .19), "banco_carrier", .024)
        for y in (-.77, .77):
            b.box((x, y, .075), (.28, .28, .15), "dark", .028)
            b.drum((x, y, .254), .052, .032, "banco_steel", n=6)
    for i in range(-8, 9):
        b.box((i * .165, 0, .125), (.088, 1.55, .092), "banco_carrier", .008)
    for y in (-.685, .685):
        for x in (-.91, -.31, .31, .91):
            b.box((x, y, .324), (.52, .105, .155), "banco_shield", .026)
        for x in (-1.17, 1.17):
            b.box((x, y, .324), (.15, .16, .16), "banco_header", .018)
    b.finish()

    core = group("Banco_Radiator_Core", parent, pin=(.91, -.42, .57), travel=(0, 0, .36), inspection=(0, 0, .61))
    b = Mesh("Banco_Stamped_Headers_and_Folded_Fins", core)
    row_y = -.39
    for x in (-1.20, 1.20):
        if x < 0:
            b.box((x, 0, .55), (.30, 1.32, .29), "banco_header", .049)
        else:
            b.box((x, .225, .55), (.30, .88, .29), "banco_header", .039)
            b.box((x, -.575, .55), (.30, .15, .29), "banco_header", .028)
            b.box((x, row_y, .446), (.30, .23, .082), "banco_header", .017)
            b.box((x, row_y, .671), (.30, .23, .067), "banco_header", .017)
        b.box((x, .619, .591), (.35, .055, .124), "banco_steel", .015)
        flat_tube(b, x-.037, x+.037, .43, .731, .19, .12, "banco_header", .020)
        b.drum((x, .43, .737), .073, .131, "banco_header", n=64, bore=.045)
        b.drum((x, .43, .810), .088, .029, "banco_steel", n=64, bore=.046)
    for i in range(9):
        y = -.52 + .13 * i
        if i != 1:
            flat_tube(b, -1.11, 1.09, y, .553, .079, .118, "banco_header")
        if i in (0, 1, 8):
            continue
        folds = [(-1.055 + j * .048, y + .064 + (.024 if j % 2 else -.024)) for j in range(45)]
        for (xa, ya), (xb, yb) in zip(folds, folds[1:]):
            vertices = b.points([(xa, ya, .51), (xb, yb, .51), (xb, yb, .594), (xa, ya, .594),
                                 (xa, ya+.004, .51), (xb, yb+.004, .51), (xb, yb+.004, .594), (xa, ya+.004, .594)])
            for face in ((0,1,2,3), (7,6,5,4), (3,2,6,7), (4,5,1,0)):
                b.face([vertices[index] for index in face], "banco_fin")
    flat_tube(b, 1.025, 1.37, row_y, .553, .177, .167, "banco_header", .028)
    flat_tube(b, 1.012, 1.034, row_y, .553, .181, .171, "banco_witness", .028)
    b.finish()

    pivot = group("Banco_Tube_Pivot", core, offset=(-1.05, row_y, .553), pin=(2.05, 0, 0))
    b = Mesh("Banco_Moving_Flat_Tube", pivot)
    flat_tube(b, -.035, 2.17, 0, 0, .101, .091, "banco_tube", .012)
    flat_tube(b, 2.10, 2.163, 0, 0, .103, .094, "banco_steel", .013)
    b.finish()
    group("Banco_Joint_View", core, offset=(1.01, row_y, .57), pin=(0, 0, 0))

    guide = group("Banco_Alignment_Fixture", parent, pin=(.93, -.39, .75), travel=(0, 0, .86), inspection=(0, 0, 1.37))
    b = Mesh("Banco_Clamping_Bridge_and_Guide_Pins", guide)
    b.box((.93, -.19, .875), (.225, 1.17, .102), "banco_carrier", .021)
    b.box((.93, -.19, .931), (.178, 1.13, .020), "banco_steel", .008)
    for x, y in ((.93, -.53), (.93, -.25)):
        b.turn((x, y, .695), [(.036,-.116), (.052,-.092), (.052,.077), (.072,.079),
                             (.072,.12), (.044,.13), (.044,.23), (.035,.24), (0,.24), (0,-.116)],
               "banco_steel", n=64)
        b.drum((x,y,.846), .083, .048, "banco_witness", n=64, bore=.047)
        b.drum((x,y,.956), .068, .036, "banco_carrier", n=6)
    for y in (-.737,.354):
        b.box((.93, y, .714), (.17,.15,.30), "banco_header", .021)
        b.drum((.93,y,.954), .052,.032,"banco_steel",n=6)
    b.finish()


def crawler(parent):
    track = Mesh("Illustrative_Weld_Test_Coupon", parent)
    for side in (-1,1):
        track.box((.20,side*.42,-.065),(3.10,.80,.13),"teal",.020)
    track.tube([(-1.29,0,.005),(1.70,0,.005)],.048,"shell",16)
    for i in range(43):
        track.drum((-1.23+i*.067,0,.032),.044,.016,"turned",n=16,rim=.008)
    track.finish()
    # Heavy-duty anodized T-slot NDT magnetic crawler chassis + shielded DAQ telemetry pod.
    b = Mesh("Crawler_Magnetic_Drive_Chassis", parent)
    b.box((0, 0, .36), (2.06, 1.08, .12), "dark", .015)
    b.box((0, 0, .43), (1.84, .88, .035), "shell", .008)
    for y in (-.57, .57):
        b.box((0, y, .36), (2.02, .075, .11), "shell", .010)
        side = 1 if y > 0 else -1
        for x in (-.78, 0.0, .78):
            b.drum((x, y + side * .09, .23), .225, .17, "black", Y, n=48, rim=.035)
            for i in range(24):
                angle = i * TAU / 24
                b.drum((x + .218 * math.cos(angle), y + side * .09,
                        .23 + .218 * math.sin(angle)), .012, .137, "base", Y, n=10)
            b.drum((x, y + side * .185, .23), .142, .024, "turned", Y, n=64)
            b.drum((x, y + side * .202, .23), .068, .020, "dark", Y, n=6)
            for i in range(8):
                ang = i * TAU / 8
                b.drum((x + .10 * math.cos(ang), y + side * .198, .23 + .10 * math.sin(ang)), .016, .012, "turned", Y, n=6)
    b.box((-.46, 0, .53), (.76, .72, .16), "dark", .014)
    for i in range(6):
        b.box((-.46, -.25 + i * .10, .615), (.62, .028, .018), "shell", .003)
    b.finish()

    # Dual-rail precision linear optical bridge (+/-0.05 mm laser triangulation profiler).
    g = group("Crawler_Optical_Carriage", parent, travel=(0, 0, .58), inspection=(0, 0, .87))
    b = Mesh("Two_Axis_Optical_Probe_Bridge", g)
    for y in (-.42, .42):
        b.box((.56, y, .63), (.11, .095, .40), "turned", .010)
    for x in (.45, .67):
        b.drum((x, 0, .82), .028, 1.00, "turned", Y, n=24)
    b.drum((.56, 0, .82), .022, .96, "turned", Y, n=40)
    lead_screw = []
    for i in range(440):
        fraction = i / 439
        angle = 24 * TAU * fraction
        lead_screw.append((.56 + .026 * math.cos(angle), -.46 + .92 * fraction,
                           .82 + .026 * math.sin(angle)))
    b.tube(lead_screw, .004, "copper", 8, False)
    b.finish()
    head = group("Optical_Head_Slide",g,pin=(.75,-.03,.60))
    b = Mesh("Crawler_Optical_Sensor_and_Lens", head)
    b.box((.56, -.03, .89), (.31, .34, .14), "dark", .014)
    b.box((.56, -.03, .965), (.24, .26, .014), "gold", .004)
    b.box((.75, -.03, .75), (.21, .20, .24), "dark", .010)
    b.drum((.75, -.03, .59), .068, .062, "turned", n=24)
    b.drum((.75, -.03, .55), .046, .018, "glass", n=24)
    b.tube([(.41, .00, .94), (.22, .00, 1.09), (-.06, .20, 1.05), (-.28, .18, .63)], .026, "black", 14)
    b.finish()

    # Differential eddy-current weld probe head & wear shoe.
    g = group("Crawler_Eddy_Current_Probe", parent, travel=(.44, 0, .24), inspection=(.70, 0, .40))
    b = Mesh("Inductive_Inspection_Head", g)
    b.box((.98, 0, .49), (.36, .20, .095), "shell", .010)
    b.drum((1.14, 0, .40), .076, .20, "dark", n=24)
    b.drum((1.14, 0, .28), .054, .068, "copper", n=24)
    b.drum((1.14, 0, .235), .060, .018, "ceramic", n=24)
    b.finish()
    group("Weld_Scan_View",parent,offset=(.79,-.04,.46),pin=(0,0,0))


def calibration(parent):
    # Precision hydrostatic pressure comparator manifold & steel test bench.
    b = Mesh("Portable_Calibration_Test_Stand", parent)
    b.box((0, 0, .10), (2.48, 1.38, .15), "dark", .016)
    b.box((0, 0, .205), (2.34, 1.24, .048), "shell", .010)
    b.drum((-.44, .04, .47), .175, .94, "turned", X, n=32)
    for x in (-.84, -.06):
        b.drum((x, .04, .47), .198, .052, "dark", X, n=32)
    for x in (-.72, -.16):
        b.box((x, .04, .29), (.10, .28, .10), "base", .008)
    b.box((.46, .06, .41), (.58, .44, .26), "turned", .014)
    b.tube([(.04, .04, .47), (.36, .04, .47), (.42, .20, .47), (.70, .20, .47)], .036, "copper", 16)
    b.tube([(-.82, .05, .49), (-1.02, .05, .49), (-1.02, .05, .82), (-.54, .05, .82)], .036, "turned", 16)
    b.drum((-.46, .05, .82), .050, .28, "black", X, n=20)
    b.tube([(.53,.07,.44),(.53,-.22,.44),(.76,-.22,.44),(.76,.05,.51)],.026,"copper",16)
    for x in (.24,.76):
        b.box((x,-.38,.23),(.29,.13,.012),"ceramic",.006)
        b.box((x,-.38,.238),(.17,.016,.004),"teal",.002)
    b.finish()
    group("Pressure_Dial_View",parent,offset=(.50,.02,.93),pin=(0,0,0))

    # Master reference pressure comparator vs. field gauge under calibration test.
    for i, (x, hub_mat) in enumerate([(.24, "copper"), (.76, "teal")]):
        g = group(("Reference_Pressure_Dial", "Instrument_Under_Test")[i], parent,
                  pin=(x, -.05, .93), travel=(0, 0, .44 + i * .26), inspection=((-1 if i == 0 else 1) * .42, 0, .73 + i * .32))
        b = Mesh(("Reference_Gauge", "Calibration_Gauge")[i], g)
        b.drum((x, .10, .64), .048, .28, "copper", n=24)
        fitting(b, (x, .10, .54), Z, .092)
        center = (x, .09, .93)
        b.drum(center, .258, .145, "dark", Y, n=72)
        b.drum((x, -.002, .93), .246, .034, "turned", Y, n=72, bore=.198)
        b.drum((x, -.010, .93), .198, .014, "white", Y, n=36)
        b.drum((x, -.018, .93), .210, .008, "glass", Y, n=32)
        for k in range(41):
            ang = math.radians(225 - k * 6.75)
            top = .174
            bot = .15 if k % 5 else .126
            b.tube([(x + bot * math.cos(ang), -.026, .93 + bot * math.sin(ang)),
                    (x + top * math.cos(ang), -.026, .93 + top * math.sin(ang))], .006, "dark", 6)
        b.drum((x, -.042, .93), .022, .010, hub_mat, Y, n=16)
        b.finish()
        pivot = group(("Reference_Needle_Pivot", "Field_Needle_Pivot")[i],
                      g, offset=(x, -.037, .93))
        needle = Mesh(("Reference_Needle", "Field_Needle")[i], pivot)
        needle.tube([(-.042, 0, -.03), (.076, 0, .142)], .009, "teal" if i == 0 else "red", 10)
        needle.finish()


def warehouse(parent):
    M["warehouse_blue"] = material("Warehouse navy impact-resistant plastic", (.026,.118,.193), .02, .39)
    M["warehouse_amber"] = material("Warehouse amber impact-resistant plastic", (.59,.31,.075), .02, .45)
    # Industrial structural steel slotted rack frame with galvanized decks & rail placards.
    b = Mesh("Pick_Face_Shelf_and_Uprights", parent)
    b.box((0, 0, .08), (2.56, 1.48, .11), "dark", .015)
    for x in (-1.18, 1.18):
        for y in (-.63, .63):
            b.box((x, y, .67), (.082, .082, 1.22), "base", .008)
            for j in range(6):
                b.box((x, y - .046, .34 + j * .155), (.024, .008, .040), "turned", .002)
    b.box((0, 0, .268), (2.42, 1.38, .052), "shell", .008)
    b.box((0, -.685, .225), (2.44, .062, .095), "dark", .008)
    b.box((0, -.718, .225), (1.88, .008, .035), "turned", .002)
    for x in (-.68,.68):
        b.box((x,-.725,.222),(.28,.013,.069),"ceramic",.006)
        b.box((x,-.735,.222),(.17,.005,.018),"gold" if x>0 else "teal",.002)
    b.finish()
    deck = group("Warehouse_Upper_Deck", parent, travel=(0,0,0), inspection=(0,0,.74))
    b = Mesh("Galvanized_Upper_Deck_and_Clips", deck)
    b.box((0,0,1.22), (2.42,1.38,.052), "shell", .008)
    b.box((0,-.685,1.195), (2.44,.062,.095), "dark", .008)
    b.box((0,-.718,1.195), (1.88,.008,.035), "turned", .002)
    for x in (-1.15,1.15):
        for y in (-.60,.60):
            b.box((x,y,1.172), (.11,.10,.047), "turned", .005)
    b.finish()
    group("Warehouse_Count_View",parent,offset=(0,-.34,.53),pin=(0,0,0))

    # Heavy-duty ribbed industrial ESD/HDPE totes with barcode SKU labels & internal dividers.
    for i, x in enumerate([-.56, .56]):
        g = group(("Warehouse_Count_Bin", "Warehouse_Stock_Bin")[i], parent, travel=(0, -.40 - i * .15, .28 + i * .22),
                  inspection=((-.24 if i == 0 else .24), -.98 - i * .31, .10 + i * .40))
        b = Mesh(("First_Picking_Tote", "Second_Picking_Tote")[i], g)
        tote_mat = "warehouse_blue" if i == 0 else "warehouse_amber"
        b.box((x, -.02, .33), (.92, 1.10, .072), tote_mat, .008)
        for s in (-1, 1):
            b.box((x + s * .432, 0, .50), (.054, 1.04, .34), tote_mat, .008)
        b.box((x, .49, .50), (.91, .054, .34), tote_mat, .008)
        b.box((x, -.54, .42), (.91, .048, .18), tote_mat, .008)
        for side in (-1, 1):
            for rib in range(8):
                b.box((x + side * .469, -.44 + rib * .124, .49),
                      (.024, .037, .245), tote_mat, .004)
            b.box((x + side * .434, -.015, .684), (.077, 1.085, .035), tote_mat, .007)
        b.box((x, .504, .684), (.92, .075, .035), tote_mat, .007)
        b.box((x, -.568, .44), (.44, .012, .105), "white", .002)
        for k in range(12):
            width = .008 if k % 3 == 0 else .013
            b.box((x - .155 + k * .026, -.577, .44), (width, .005, .068), "black", .001)
        b.finish()
        cartons = [(-.20,.18,.30,.29),(.19,.18,.31,.22),(-.02,-.24,.44,.25)] if i == 0 else [
            (0,-.22,.66,.37),(0,.20,.66,.31)]
        for j, (dx,y,width,height) in enumerate(cartons,1):
            carton=Mesh(f"Warehouse_{'Count' if i == 0 else 'Stock'}_Carton_{j}",g)
            carton.box((x+dx,y,.366+height/2),(width,.32,height),"card",.010)
            carton.box((x+dx,y,.366+height),(.075,.30,.008),"turned",.002)
            carton.finish()


def bridge():
    # Each local role may be viewed alone. The overview shows all five in two rows.
    arrangements = [
        ("Generac_PM820",microinverter,(-3.72,1.3,0),(0,-.32,.61)),
        ("Banco_Brazing_Fixture",brazing,(0,1.3,0),(.76,-.49,.73)),
        ("LT_Weld_Crawler",crawler,(3.42,1.3,0),(.60,-.05,.95)),
        ("Vindeep_Calibration_Bench",calibration,(-1.94,-1.47,0),(.73,-.02,.99)),
        ("USC_Picking_Bin",warehouse,(1.58,-1.47,0),(.50,-.54,.47)),
    ]
    for name,build,location,anchor in arrangements:
        build(group(name,offset=location,pin=anchor))


def export(name, build):
    global M
    bpy.ops.wm.read_factory_settings(use_empty=True)
    M = palette()
    build()
    folder = ROOT / "media"
    folder.mkdir(exist_ok=True)
    bpy.ops.export_scene.gltf(filepath=str(folder / (name + ".glb")), export_format="GLB",
                              export_apply=True, export_animations=False, export_extras=True,
                              export_materials="EXPORT", export_yup=True)


if __name__ == "__main__":
    import sys
    selected = sys.argv[sys.argv.index("--")+1:] if "--" in sys.argv else []
    builds = {"etch-chamber-fdc": etch, "pecvd-chamber-doe": deposition, "bridge-hardware": bridge}
    for name in selected or builds:
        export(name, builds[name])
