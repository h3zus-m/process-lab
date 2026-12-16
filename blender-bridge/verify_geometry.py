"""Independently check the shipped meshes after importing them back into Blender."""

import math
from pathlib import Path

import bpy
from mathutils import Vector


ROOT = Path(__file__).resolve().parents[1]


def load(name):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(ROOT / "media" / (name + ".glb")))
    bpy.context.view_layer.update()
    return bpy.data.objects


def extent(obj, axis, frame=None):
    matrix = obj.matrix_world if frame is None else frame.matrix_world.inverted() @ obj.matrix_world
    values = [(matrix @ vertex.co)[axis] for vertex in obj.data.vertices]
    assert values and all(math.isfinite(v) for v in values), obj.name
    return min(values), max(values)


def hits_plate(obj, x, y, bottom):
    to_local = obj.matrix_world.inverted()
    point = to_local @ Vector((x, y, bottom - .01))
    direction = to_local.to_3x3() @ Vector((0, 0, 1))
    return obj.ray_cast(point, direction, distance=.08)[0]


def check_distributor(asset):
    objs = load(asset)
    face = objs["Perforated_Gas_Distributor_Face"]
    bottom, top = extent(face, 2)
    assert .038 < top-bottom < .044
    count = 0
    for radius, ring_count in ((.20,8),(.43,16),(.65,24),(.85,32),(1.02,38)):
        for i in range(ring_count):
            theta = math.tau*i/ring_count
            assert not hits_plate(face, radius*math.cos(theta), radius*math.sin(theta), bottom), (
                asset, "Blocked gas passage", radius, i)
            count += 1
    assert hits_plate(face, 0, 0, bottom)
    assert hits_plate(face, 1.09, 0, bottom)
    if asset == "pecvd-chamber-doe":
        assert face.parent == objs["Deposition_Electrode_Insert"]
        assert face.parent.parent == objs["Showerhead_Electrode_Gap"]
        feed = objs["Deposition_Shared_Lid_Feedthrough"]
        header = objs["Two_Inlets_One_Deposition_Header"]
        assert feed.parent != header.parent
        # Fastener heads protrude past the mating plane into the union envelope.
        flange_end = extent(feed, 0)[1]
        union_start = extent(header, 0)[0]
        assert 0 <= flange_end - union_start < .05, (flange_end, union_start)
        for movement in (-.07,0,.07):
            illustrated_plasma_top = 2.23 + movement
            assert 1.73 < illustrated_plasma_top < bottom + movement
    else:
        assert objs["Chlorine_Lid_Feedthrough"].parent == objs["Etch_Showerhead_Lid"]
        assert objs["Copper_Exhaust_Throttle_Blade"].parent == objs["Etch_Throttle_Pivot"]
    print(f"{asset}: {count} open gas passages, solid webs, and assembly interfaces checked.")


def check_bridge():
    objs = load("bridge-hardware")
    inverter = objs["Generac_PM820"]
    _, board_top = extent(objs["Inverter_Power_Stage"], 2, inverter)
    lid_underside, _ = extent(objs["Weathersealed_Finned_Cover"], 2, inverter)
    gasket_bottom, gasket_top = extent(objs["Inverter_Perimeter_Gasket"], 2, inverter)
    assert lid_underside - board_top > .02, (lid_underside, board_top)
    _, sidewall_top = extent(objs["Diecast_Inverter_Enclosure"], 2, inverter)
    assert 0 < sidewall_top - gasket_bottom < .004
    assert abs(lid_underside - gasket_top) < .003
    bin_group = objs["Warehouse_Count_Bin"]
    cartons = sorted((obj for obj in bin_group.children if obj.name.startswith("Warehouse_Count_Carton_")),
                     key=lambda obj: obj.name)
    assert len(cartons) == 3
    for carton in cartons:
        assert math.isclose(extent(carton, 2, bin_group)[0], .366, abs_tol=.0001)
    assert extent(cartons[0], 0, bin_group)[1] < extent(cartons[1], 0, bin_group)[0]
    assert extent(cartons[2], 1, bin_group)[1] < extent(cartons[0], 1, bin_group)[0]
    reference = objs["Reference_Needle"].data.materials[0]
    field = objs["Field_Needle"].data.materials[0]
    assert reference.name != field.name
    assert objs["Reference_Needle"].parent == objs["Reference_Needle_Pivot"]
    assert objs["Field_Needle"].parent == objs["Field_Needle_Pivot"]
    crawler = objs["LT_Weld_Crawler"]
    tread_bottom, _ = extent(objs["Crawler_Magnetic_Drive_Chassis"], 2, crawler)
    assert abs(tread_bottom) < .003, "Crawler treads do not meet the coupon plane"
    assert objs["Banco_Tube_Pivot"].parent == objs["Banco_Radiator_Core"]
    print("bridge-hardware: inverter cover clearance, three floor-supported cartons, distinct gauges and Banco pivot checked.")


if __name__ == "__main__":
    check_distributor("etch-chamber-fdc")
    check_distributor("pecvd-chamber-doe")
    check_bridge()
