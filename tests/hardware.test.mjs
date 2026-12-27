import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import test from 'node:test';
import {Triangle, Vector3, Raycaster} from '../vendor/three.module.min.js';
import {GLTFLoader} from '../vendor/GLTFLoader.js';
import {roleGroups, stations} from '../assembly-controls.js';
import {roles} from '../models.js';
import {inspectionTargets, pickedPart, distributorPorts, preparePlatePicking} from '../scene-3d.js';

test('All illustrative etch streams start at drilled passages above the wafer', async () => {
  const scene = await loadModel('etch');
  preparePlatePicking(scene);
  const face = scene.getObjectByName('Perforated_Gas_Distributor_Face');
  const wafer = scene.getObjectByName('Wafer_300mm');
  const ports = distributorPorts();
  assert.equal(new Set(ports.map(point => point.join(','))).size,118);
  for (const [x,z] of ports) {
    const ray = new Raycaster(new Vector3(x,2.55,z),new Vector3(0,-1,0),0,1);
    assert.equal(ray.intersectObject(face,true).length,0, 'Blocked opening');
    assert.ok(ray.intersectObject(wafer,true).length, 'Missed wafer');
    ray.ray.origin.x += .043;
    const wall = ray.intersectObject(face,true);
    assert.ok(wall.length, 'Missing surrounding plate');
    assert.ok(face.getObjectById(wall[0].object.id), 'Picking must return the real mesh');
  }
});

async function loadModel(station) {
  const bytes = await readFile(new URL('../media/' + stations[station].asset + '.glb',import.meta.url));
  const buffer = bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength);
  const {scene} = await new GLTFLoader().parseAsync(buffer,'');
  scene.updateMatrixWorld(true);
  return scene;
}

// A box can contain empty space. Check the label endpoint against the triangles
// actually displayed, within one thousandth of a model coordinate unit.
function touchesSurface({node, anchor}) {
  const pin = node.localToWorld(anchor.clone());
  const triangle = new Triangle(), nearest = new Vector3();
  let found = false;
  node.traverse(mesh => {
    if (found || !mesh.isMesh) return;
    const {index,attributes:{position}} = mesh.geometry;
    const vertex = i => index ? index.getX(i) : i;
    const local = mesh.worldToLocal(pin.clone());
    for (let i=0; i<(index?.count ?? position.count); i+=3) {
      triangle.setFromAttributeAndIndices(position,vertex(i),vertex(i+1),vertex(i+2));
      if (triangle.closestPointToPoint(local,nearest).distanceTo(local) <= .001) {
        found = true;
        break;
      }
    }
  });
  return found;
}

test('Every work-case pin selects the matching component, never the whole case', async () => {
  const scene = await loadModel('bridge');
  for (const {id, subparts} of roles) {
    const root = scene.getObjectByName(roleGroups[id]);
    const targets = inspectionTargets(root,'bridge',id);
    assert.deepEqual(targets.map(part=>part.id),subparts.map(([key])=>key));
    assert.equal(pickedPart(root,targets),null);
    for (const part of targets) {
      assert.ok(touchesSurface(part),part.id + ' misses its component');
      part.node.traverse(mesh => {
        if (mesh.isMesh) assert.equal(pickedPart(mesh,targets),part,mesh.name);
      });
    }
  }
});

test('Chamber labels touch the selected hardware and track the moving electrode', async () => {
  for (const station of ['etch','deposition']) {
    const root = await loadModel(station);
    const targets = inspectionTargets(root,station);
    assert.deepEqual(targets.map(part=>part.id),stations[station].parts.map(([key])=>key));
    for (const part of targets) {
      assert.ok(touchesSurface(part),part.id + ' misses its component');
      assert.equal(pickedPart(part.node,targets),part);
    }
    if (station !== 'deposition') continue;
    const electrode = targets.find(part=>part.id==='Showerhead_Electrode_Gap');
    const insert = root.getObjectByName('Deposition_Electrode_Insert');
    const endpoint = () => electrode.node.localToWorld(electrode.anchor.clone()).y;
    const start = endpoint();
    for (const offset of [-.07,.07,0]) {
      insert.position.y = offset;
      assert.ok(Math.abs(endpoint()-start-offset)<1e-8);
      assert.ok(touchesSurface(electrode));
    }
    const supply = root.getObjectByName('RF_Power_Supply');
    assert.equal(pickedPart(supply,targets).id,'RF_Power_Supply');
  }
});
