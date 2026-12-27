import * as THREE from './vendor/three.module.min.js';
import {GLTFLoader} from './vendor/GLTFLoader.js';
import {stations, views, roleGroups} from './assembly-controls.js';
import {roles, firstWarning, holdWafer} from './models.js';

const ns = 'http://www.w3.org/2000/svg';
const vector = (values) => new THREE.Vector3(...values);
const clamp = THREE.MathUtils.clamp;
const release = new URL(import.meta.url).search;
// Label endpoints are in each component's own coordinates so they travel with it.
// Aim at a physical feature, such as a wheel hub, rather than empty space in a bounding box.
const pinDetails = {
  Inverter_Circuit_Carrier: {label:'Circuit board', point:[-.72,.453,.35]},
  Diecast_Inverter_Enclosure: {label:'Housing', point:[.88,.31,.8525]},
  Inverter_Gasketed_Lid: {label:'Finned cover', point:[.82,.64,.31]},
  Warehouse_Count_Bin: {label:'Count bin', point:[-.56,.44,.5795]},
  Warehouse_Stock_Bin: {label:'Fast-pick bin', point:[.56,.44,.5795]},
  Pick_Face_Shelf_and_Uprights: {label:'Shelf frame', point:[-1.18,.94,.671]},
  Reference_Pressure_Dial: {label:'Reference gauge', point:[.24,.93,.047]},
  Instrument_Under_Test: {label:'Field gauge', point:[.76,.93,.047]},
  Portable_Calibration_Test_Stand: {label:'Test manifold', point:[-.44,.47,.135]},
  Crawler_Eddy_Current_Probe: {label:'Eddy-current probe', point:[1.14,.4,.076]},
  Crawler_Optical_Carriage: {label:'Optical carriage', point:[.56,.972,.03]},
  Crawler_Magnetic_Drive_Chassis: {label:'Drive chassis', point:[-.78,.23,.782]},
  Banco_Alignment_Fixture: {label:'Guide pins', point:[.93,.75,.582]},
  Banco_Radiator_Core: {label:'Tubes and header', point:[-.48,.5985,.39]},
  Furnace_Brazing_Carrier: {label:'Furnace carrier', point:[.85,.14,.92]},
  Cl2_MFC_Valve: {point:[1.97,2.45,.1825]},
  RF_Match_Network: {point:[.15,3.49,.265]},
  Pendulum_Throttle_Valve: {point:[1.92646,.912,.7009]},
  ESC_Helium_Chuck: {point:[0,1.59,1.19]},
  Wafer_300mm: {point:[.51,1.681,.71]},
  RF_Power_Supply: {point:[-.37,3.32,.4675]},
  Showerhead_Electrode_Gap: {point:[0,2.393,1.142], attachment:'Deposition_Electrode_Insert'},
  Gas_Mixing_Manifold_SiH4_N2O: {point:[1.83,2.34,.24]},
  Heated_Platen_300mm: {point:[0,1.55,1.20]},
  Wafer_Film: {point:[0,1.704,1.114]},
};

export function inspectionTargets(root, station, role) {
  const parts = station === 'bridge' ? roles.find(item => item.id === role).subparts : stations[station].parts;
  return parts.flatMap(([id, title]) => {
    const group = root.getObjectByName(id);
    const {label = title, point, attachment} = pinDetails[id] ?? {};
    const node = attachment ? group?.getObjectByName(attachment) : group;
    if (!node || !(point ?? node.userData.pin)) return [];
    return [{id, label, title, group, node, anchor:vector(point ?? node.userData.pin)}];
  });
}

export function pickedPart(mesh, targets) {
  // Nested components (such as a supply on the chamber lid) own their own hits.
  for (let node = mesh; node; node = node.parent) {
    const part = targets.find(target => target.group === node);
    if (part) return part;
  }
  return null;
}

// Match SHOWERHEAD_RINGS in the geometry generator. Each marker starts at a
// real opening. Its path represents distribution, not a fluid dynamics solve.
export function distributorPorts() {
  return [[.20,8],[.43,16],[.65,24],[.85,32],[1.02,38]].flatMap(([r,n]) =>
    Array.from({length:n}, (_,i) => [r*Math.cos(2*Math.PI*i/n),-r*Math.sin(2*Math.PI*i/n)]));
}

// The drilled plate has long, thin triangles. The bundled renderer sometimes
// returns a null interpolated normal on an edge hit. Picking only needs the
// position. Share the original vertices, with no change to the displayed mesh.
export function preparePlatePicking(root) {
  root.getObjectByName('Perforated_Gas_Distributor_Face')?.traverse(mesh => {
    if (!mesh.isMesh) return;
    const source = mesh.geometry;
    const coordinates = new THREE.BufferGeometry();
    coordinates.setAttribute('position',source.getAttribute('position'));
    coordinates.setIndex(source.index);
    coordinates.groups = source.groups;
    const proxy = new THREE.Mesh(coordinates, mesh.material);
    mesh.raycast = (ray, hits) => {
      proxy.matrixWorld.copy(mesh.matrixWorld);
      const start = hits.length;
      proxy.raycast(ray,hits);
      for (let i=start; i<hits.length; i++) hits[i].object = mesh;
    };
  });
}

function makeGasPaths() {
  const ports = distributorPorts();
  const geometry = new THREE.BufferGeometry();
  const positions = new THREE.BufferAttribute(new Float32Array(ports.length * 6), 3)
    .setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('position', positions);
  const material = new THREE.LineBasicMaterial({transparent:true, opacity:.8, depthWrite:false,
    blending:THREE.AdditiveBlending, toneMapped:false});
  const lines = new THREE.LineSegments(geometry, material);
  lines.frustumCulled = false;
  lines.raycast = () => {};
  lines.visible = false;
  function position(phase, warning) {
    material.color.setHex(warning ? 0xff9f43 : 0x6de5fc);
    for (let i = 0; i < ports.length; i++) {
      const [x,z] = ports[i];
      const progress = (phase + i * .61803398875) % 1;
      const top = 2.442 - progress * .635;
      positions.setXYZ(i*2,x,top,z);
      positions.setXYZ(i*2+1,x,top-.087,z);
    }
    positions.needsUpdate = true;
  }
  return {lines, position};
}

function studio(renderer) {
  const width = 512, height = 256;
  const pixels = new Uint16Array(width * height * 4);
  const softboxes = [
    {x:.17,y:.23,width:.27,height:.20,strength:3.0,tint:[1,.96,.89]},
    {x:.61,y:.36,width:.09,height:.43,strength:2.2,tint:[.82,.92,1]},
    {x:.90,y:.25,width:.12,height:.28,strength:2.6,tint:[.92,.96,1]},
  ];
  const {smoothstep} = THREE.MathUtils;
  const {toHalfFloat} = THREE.DataUtils;
  const boxMask = (distance, size) => 1 - smoothstep(distance, size * .34, size * .54);
  for (let row = 0; row < height; row++) {
    const y = row / (height - 1);
    const ambient = .045 + .23 * (1 - smoothstep(y, .05, .65)) + .06 * smoothstep(y,.62,1);
    for (let column = 0; column < width; column++) {
      const x = column / width;
      let red = ambient * .86, green = ambient * .93, blue = ambient;
      for (const box of softboxes) {
        const distance = Math.abs(x - box.x);
        const light = box.strength * boxMask(Math.min(distance, 1 - distance), box.width) *
          boxMask(Math.abs(y - box.y), box.height);
        red += light * box.tint[0];
        green += light * box.tint[1];
        blue += light * box.tint[2];
      }
      // Data textures start at the bottom of the environment map.
      const offset = ((height - row - 1) * width + column) * 4;
      pixels[offset] = toHalfFloat(red);
      pixels[offset+1] = toHalfFloat(green);
      pixels[offset+2] = toHalfFloat(blue);
      pixels[offset+3] = toHalfFloat(1);
    }
  }
  const source = new THREE.DataTexture(pixels, width, height, THREE.RGBAFormat, THREE.HalfFloatType);
  source.mapping = THREE.EquirectangularReflectionMapping;
  source.colorSpace = THREE.LinearSRGBColorSpace;
  source.minFilter = source.magFilter = THREE.LinearFilter;
  source.needsUpdate = true;
  const pmrem = new THREE.PMREMGenerator(renderer);
  const target = pmrem.fromEquirectangular(source);
  pmrem.dispose();
  source.dispose();
  return target;
}

// Separate the outer hardware first, then the layers beneath it. Each group
// uses the inspection travel authored in the model, in its parent's coordinates.
const sequences = {
  etch: [
    ['Gas inlet and exhaust', 'Cl2_MFC_Valve', 'Pendulum_Throttle_Valve'],
    ['Lid and power matching network', 'Etch_Showerhead_Lid', 'RF_Match_Network'],
    ['Viewing ring and plasma', 'Plasma_Viewport_Ring', 'Etch_Discharge'],
    ['Silicon wafer', 'Wafer_300mm'],
    ['Helium-cooled chuck', 'ESC_Helium_Chuck'],
  ],
  deposition: [
    ['Gas mixing manifold', 'Gas_Mixing_Manifold_SiH4_N2O'],
    ['Showerhead and power supply', 'Showerhead_Electrode_Gap', 'RF_Power_Supply', 'Plasma_Glow'],
    ['Coated wafer', 'Wafer_Film'],
    ['Heated platen', 'Heated_Platen_300mm'],
  ],
  generac: [
    ['Finned cover', 'Inverter_Gasketed_Lid'],
    ['Circuit board', 'Inverter_Circuit_Carrier'],
  ],
  banco: [
    ['Guide pins', 'Banco_Alignment_Fixture'],
    ['Tubes and header', 'Banco_Radiator_Core'],
  ],
  larsen: [
    ['Eddy-current probe', 'Crawler_Eddy_Current_Probe'],
    ['Optical carriage', 'Crawler_Optical_Carriage'],
  ],
  vindeep: [
    ['Field gauge', 'Instrument_Under_Test'],
    ['Reference gauge', 'Reference_Pressure_Dial'],
  ],
  usc: [
    ['Upper shelf', 'Warehouse_Upper_Deck'],
    ['Fast-pick bin', 'Warehouse_Stock_Bin'],
    ['Count bin', 'Warehouse_Count_Bin'],
  ],
};

// Derive every offset from absolute progress so seeking and reversing retrace
// the same path, even when the browser skips frames.
export function sequencePose(id, fraction) {
  const groups = sequences[id];
  const progress = clamp(fraction,0,1);
  const phase = progress * groups.length;
  const label = progress === 0 ? 'rest' : progress === 1 ? 'apart' : groups[Math.floor(phase)][0];
  const travel = new Map();
  groups.forEach(([, ...parts], index) => {
    const amount = THREE.MathUtils.smoothstep(phase, index, index + 1);
    for (const part of parts) travel.set(part, amount);
  });
  return {progress, label, travel};
}

function collectModel(obj) {
  const moves = [];
  const meshes = [];
  obj.traverse(node => {
    if (node.userData.explode) {
      moves.push({
        node, rest:node.position.clone(), delta:vector(node.userData.explode),
        inspection:vector(node.userData.inspectionTravel ?? node.userData.explode),
      });
    }
    if (!node.isMesh) return;
    meshes.push(node);
    const materials = (Array.isArray(node.material) ? node.material : [node.material]).map(original => {
      const mat = original.clone();
      mat.userData.restOpacity = mat.opacity;
      mat.userData.restTransparent = mat.transparent;
      if (mat.transparent) mat.depthWrite = false;
      mat.userData.restDepthWrite = mat.depthWrite;
      mat.userData.restEmission = mat.emissive?.clone();
      mat.userData.restIntensity = mat.emissiveIntensity;
      return mat;
    });
    node.material = Array.isArray(node.material) ? materials : materials[0];
    node.userData.materialList = materials;
    node.castShadow = materials.every(m => !m.transparent);
    node.receiveShadow = node.castShadow;
    node.geometry.computeBoundingBox();
    if (materials.every(m => !m.transparent) && (node.geometry.attributes.position?.count ?? 0) < 12000) {
      const edgeMat = new THREE.LineBasicMaterial({color:0x94a3b8, transparent:true, opacity:.13, depthWrite:false});
      const edges = new THREE.LineSegments(new THREE.EdgesGeometry(node.geometry, 26), edgeMat);
      edges.raycast = () => {};
      node.add(edges);
      node.userData.cadEdgeMat = edgeMat;
    }
  });
  obj.updateWorldMatrix(true,true);
  for (const move of moves) {
    const {node} = move;
    move.anchor = node.userData.pin ? vector(node.userData.pin) :
      node.worldToLocal(new THREE.Box3().setFromObject(node).getCenter(new THREE.Vector3()));
  }
  preparePlatePicking(obj);
  return {obj, moves, meshes};
}

export function createScene(container, onPick, status) {
  const renderer = new THREE.WebGLRenderer({antialias:true, alpha:true, powerPreference:'high-performance'});
  renderer.setClearColor(0,0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.04;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const canvas = renderer.domElement;
  canvas.tabIndex = 0;
  canvas.setAttribute('aria-label','Hardware model. Drag or use the arrow keys to rotate. Use plus and minus to zoom.');
  container.append(canvas);
  const lines = document.createElementNS(ns,'svg');
  lines.setAttribute('class','leaders');
  lines.setAttribute('aria-hidden','true');
  container.append(lines);
  const scene = new THREE.Scene();
  const paths = makeGasPaths();
  scene.add(paths.lines);
  let gasPosition = null, animateGas = false;
  const environment = studio(renderer);
  scene.environment = environment.texture;
  scene.environmentIntensity = .93;
  scene.add(new THREE.HemisphereLight(0xe8edf8,0x444051,.74));
  const key = new THREE.DirectionalLight(0xfff4e8,1.85);
  key.position.set(4,8,6);
  key.castShadow = true;
  key.shadow.mapSize.set(1024,1024);
  Object.assign(key.shadow.camera,{left:-9,right:9,top:9,bottom:-9,near:.1,far:35});
  key.shadow.normalBias = .012;
  scene.add(key);
  const rim = new THREE.DirectionalLight(0xc8dfff,1.25);
  rim.position.set(-5,4,-4);
  scene.add(rim);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(100,100),new THREE.ShadowMaterial({opacity:.26,depthWrite:false}));
  floor.rotation.x = -Math.PI/2;
  floor.receiveShadow = true;
  scene.add(floor);
  const guideGeometry = new THREE.BufferGeometry();
  const guideMaterial = new THREE.LineDashedMaterial({
    color:0x8eb5d2, dashSize:.047, gapSize:.032, transparent:true,
    opacity:.58, depthWrite:false, toneMapped:false,
  });
  const guides = new THREE.LineSegments(guideGeometry,guideMaterial);
  guides.frustumCulled = false;
  guides.visible = false;
  scene.add(guides);
  const guideFrom = new THREE.Vector3(), guideTo = new THREE.Vector3();
  const camera = new THREE.OrthographicCamera(-5,5,5,-5,.01,250);
  const direction = vector(views.iso).normalize();
  const cache = new Map();
  const loader = new GLTFLoader();
  const ray = new THREE.Raycaster();
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  let stationId, model, visibleRoot, activePart, activeSubpart = null, role = 'generac', revision = 0;
  const driftParts = ['Cl2_MFC_Valve','Pendulum_Throttle_Valve'];
  let zoom = 1, spread = 0, targetSpread = 0, recipe, responses, excursion = false, excursionParts = driftParts;
  let sequence = null;
  const sequenceId = () => stationId === 'bridge' ? role : stationId;
  let closeUp = false;
  let graphicsLost = false;
  let storyState = null;
  let drawWidth = 0, drawHeight = 0, drawRatio = 0;
  let labels = true, pins = [], frame = 0, previous = 0, drag;

  function request() {
    if (!graphicsLost && !storyState && !frame) frame = requestAnimationFrame(draw);
  }
  function ancestors(node, use) {
    for (; node; node = node.parent) if (use(node)) return node;
    return null;
  }
  function paintMaterials() {
    if (!model) return;
    const bridge = stationId==='bridge';
    for (const mesh of model.meshes) {
      const part = pickedPart(mesh,pins);
      const alert = excursion && stationId==='etch' && excursionParts.includes(part?.id);
      const highlight = part && part.id === (bridge ? activeSubpart : activePart) &&
        (part.node === part.group || ancestors(mesh, n => n === part.node));
      mesh.castShadow = mesh.userData.materialList.every(mat => !mat.userData.restTransparent);
      for (const mat of mesh.userData.materialList) {
        mat.opacity = mat.userData.restOpacity ?? 1;
        mat.transparent = Boolean(mat.userData.restTransparent);
        mat.depthWrite = Boolean(mat.userData.restDepthWrite ?? !mat.transparent);
        if (!mat.emissive) continue;
        mat.emissive.copy(mat.userData.restEmission);
        mat.emissiveIntensity = mat.userData.restIntensity;
        if (alert) {
          mat.emissive.add(new THREE.Color(0xf97316));
          mat.emissiveIntensity = .44;
        } else if (highlight) {
          mat.emissive.add(new THREE.Color(0x38bdf8));
          mat.emissiveIntensity = stationId==='bridge' ? .045 : .14;
        }
      }
      if (mesh.userData.cadEdgeMat) {
        mesh.userData.cadEdgeMat.color.setHex(alert ? 0xf97316 : highlight ? 0x38bdf8 : 0x94a3b8);
        mesh.userData.cadEdgeMat.opacity = alert ? .48 : highlight ? (bridge ? .21 : .29) : .055;
      }
    }
  }
  function updateFilm() {
    if (!model || stationId!=='deposition' || !recipe || !responses) return;
    const film = model.obj.getObjectByName('Film_Surface');
    // Relief is deliberately exaggerated. The source predicts a spread, not a measured wafer map.
    const amplitude = clamp((responses.nu-1.15)/9,.008,.32);
    const unevenness = clamp((responses.nu-1.29)/1.52,0,1);
    const center = new THREE.Color(0x27c1e1).lerp(new THREE.Color(0xe0acfb),unevenness);
    const edge = new THREE.Color(0x29a8c2).lerp(new THREE.Color(0x344e9f),unevenness);
    film?.traverse(mesh => {
      if (!mesh.isMesh) return;
      const points = mesh.geometry.attributes.position;
      const rest = mesh.userData.filmRest ??= Float32Array.from(points.array);
      let colors = mesh.geometry.getAttribute('color');
      if (!colors) {
        colors = new THREE.BufferAttribute(new Float32Array(points.count*3),3);
        mesh.geometry.setAttribute('color',colors);
      }
      const shade = new THREE.Color();
      for (let i=0;i<points.count;i++) {
        const radius = Math.min(1,Math.hypot(rest[i*3],rest[i*3+2])/1.114);
        points.setY(i,amplitude*Math.max(0,1-radius*radius));
        shade.copy(center).lerp(edge,radius**1.5);
        colors.setXYZ(i,shade.r,shade.g,shade.b);
      }
      points.needsUpdate = true;
      colors.needsUpdate = true;
      mesh.geometry.computeVertexNormals();
      mesh.geometry.computeBoundingBox();
      for (const mat of mesh.userData.materialList) {
        mat.color.set(0xffffff);
        if (!mat.vertexColors) {
          mat.vertexColors = true;
          mat.needsUpdate = true;
        }
      }
    });
    const glow = model.obj.getObjectByName('Plasma_Emission');
    glow?.traverse(mesh => {
      if (!mesh.isMesh) return;
      for (const mat of mesh.userData.materialList) {
        mat.opacity = .052 + .13*clamp((recipe.power-800)/400,0,1);
        mat.color.set(0x38bdf8).lerp(new THREE.Color(0xc048c8),clamp((responses.nu-1.3)/2.7,0,1));
      }
    });
    canvas.dataset.filmRelief = amplitude.toFixed(5);
  }
  function arrange() {
    if (!model) return;
    for (const move of model.moves) {
      const {node,rest,delta,inspection} = move;
      move.amount = !storyState && sequence ? sequence.travel.get(node.name) ?? 0 : spread;
      node.position.copy(rest).addScaledVector(storyState ? delta : inspection,move.amount);
    }
    if (stationId==='deposition' && recipe) {
      const gapChange = ((recipe.spacing-425)/150)*.14;
      const insert = model.obj.getObjectByName('Deposition_Electrode_Insert');
      const glow = model.obj.getObjectByName('Plasma_Glow');
      // Both authored groups have their local origin at zero. Keep the external lid fixed.
      if (insert) insert.position.y = gapChange;
      if (glow) {
        const waferHeight = 1.73;
        glow.position.y -= waferHeight * gapChange / .50;
        glow.scale.y = 1 + gapChange / .50;
      }
    }
    model.obj.updateWorldMatrix(true,true);
    updateGuides();
  }
  function updateGuides() {
    guides.visible = !storyState && !closeUp && (sequence ? sequence.progress > 0 : spread > .07);
    if (!guides.visible) return;
    const capacity = model.moves.length * 2;
    let position = guideGeometry.getAttribute('position');
    let distance = guideGeometry.getAttribute('lineDistance');
    if (position?.count !== capacity) {
      guideGeometry.dispose();
      position = new THREE.BufferAttribute(new Float32Array(capacity * 3),3).setUsage(THREE.DynamicDrawUsage);
      distance = new THREE.BufferAttribute(new Float32Array(capacity),1).setUsage(THREE.DynamicDrawUsage);
      guideGeometry.setAttribute('position',position);
      guideGeometry.setAttribute('lineDistance',distance);
    }
    let vertex = 0;
    for (const {node,inspection,anchor,amount} of model.moves) {
      if (amount === 0) continue;
      if (!ancestors(node, parent => parent === visibleRoot)) continue;
      node.localToWorld(guideTo.copy(anchor));
      node.parent.worldToLocal(guideFrom.copy(guideTo)).addScaledVector(inspection,-amount);
      node.parent.localToWorld(guideFrom);
      position.setXYZ(vertex,guideFrom.x,guideFrom.y,guideFrom.z);
      distance.setX(vertex++,0);
      position.setXYZ(vertex,guideTo.x,guideTo.y,guideTo.z);
      distance.setX(vertex++,guideFrom.distanceTo(guideTo));
    }
    position.needsUpdate = true;
    distance.needsUpdate = true;
    guideGeometry.setDrawRange(0,vertex);
  }
  function rebuildPins() {
    pins.forEach(p => p.button.remove());
    lines.replaceChildren();
    pins = [];
    if (!model) return;
    for (const part of inspectionTargets(visibleRoot,stationId,role)) {
      const {id,label,title} = part;
      const shape = document.createElementNS(ns,'g');
      const path = document.createElementNS(ns,'path');
      const dot = document.createElementNS(ns,'circle');
      dot.setAttribute('r','3');
      shape.append(path,dot);
      lines.append(shape);
      const button = document.createElement('button');
      button.className = 'part-pin';
      button.hidden = true;
      button.textContent = label;
      button.title = title;
      button.dataset.part = id;
      button.addEventListener('click',() => onPick(id));
      container.append(button);
      pins.push({...part,shape,path,dot,button});
    }
  }
  function placePins(w,h) {
    const placed = [];
    const focus = stationId === 'bridge' ? activeSubpart : activePart;
    const maxLabels = closeUp && focus ? 1 : stationId === 'bridge' ? 3 : w<430 ? 2 : w<700 ? 3 : 5;
    const priority = [...pins].sort((a,b) => Number(b.id===focus)-Number(a.id===focus));
    for (const [index,pin] of priority.entries()) {
      const screen = pin.node.localToWorld(pin.anchor.clone()).project(camera);
      const x = (screen.x+1)*w/2, y = (1-screen.y)*h/2;
      const show = labels && index<maxLabels && x>=0 && x<=w && y>4 && y<h-4;
      pin.button.hidden = !show;
      pin.shape.style.display = show ? '' : 'none';
      if (!show) continue;
      pin.button.setAttribute('aria-pressed',String(pin.id===focus));
      const compact = {Cl2_MFC_Valve:'Chlorine valve',RF_Match_Network:'Power matching',
        ESC_Helium_Chuck:'Wafer support',Showerhead_Electrode_Gap:'Electrode',
        Gas_Mixing_Manifold_SiH4_N2O:'Gas mixer',RF_Power_Supply:'Power supply'};
      const label = w < 430 ? compact[pin.id] ?? pin.label : pin.label;
      if (pin.button.textContent !== label) pin.button.textContent = label;
      pin.shape.classList.toggle('chosen',pin.id===focus);
      placed.push({...pin,x,y,left:x<w*.5});
    }
    for (const left of [true,false]) {
      const side = placed.filter(p => p.left===left).sort((a,b)=>a.y-b.y);
      let previousY = 17;
      side.forEach((pin,i) => {
        const half = pin.button.offsetWidth/2;
        const posX = left ? 10+half : w-10-half;
        const posY = clamp(pin.y-14,Math.max(48,previousY+24),h-33-24*(side.length-1-i));
        previousY = posY;
        pin.button.style.left = posX+'px';
        pin.button.style.top = posY+'px';
        const edge = left ? posX+half : posX-half;
        const elbow = edge+(left?9:-9);
        pin.path.setAttribute('d',`M ${pin.x} ${pin.y} L ${elbow} ${posY} L ${edge} ${posY}`);
        pin.dot.setAttribute('cx',pin.x);
        pin.dot.setAttribute('cy',pin.y);
      });
    }
  }
  function frameModel(w,h) {
    const focus = stationId==='bridge' ? activeSubpart : activePart;
    const target = closeUp && focus
      ? pins.find(pin => pin.id === focus)?.node ?? visibleRoot.getObjectByName(focus) ?? visibleRoot
      : visibleRoot;
    const bounds = new THREE.Box3().setFromObject(target);
    const center = bounds.getCenter(new THREE.Vector3());
    camera.position.copy(center).addScaledVector(direction,30);
    camera.lookAt(center);
    camera.updateMatrixWorld();
    const cameraBounds = new THREE.Box3();
    const transform = new THREE.Matrix4();
    target.traverse(mesh => {
      if (!mesh.isMesh) return;
      transform.multiplyMatrices(camera.matrixWorldInverse,mesh.matrixWorld);
      cameraBounds.union(mesh.geometry.boundingBox.clone().applyMatrix4(transform));
    });
    const size = cameraBounds.getSize(new THREE.Vector3());
    const midpoint = cameraBounds.getCenter(new THREE.Vector3());
    const aspect = w/h;
    const usage = storyState ? .79 : sequence ? .79 + .07 * THREE.MathUtils.smoothstep(sequence.progress,0,.16)
      : spread > .07 ? .86 : .79;
    const half = Math.max(size.y/usage,size.x/(aspect*.86))*.5/zoom;
    Object.assign(camera,{left:midpoint.x-half*aspect,right:midpoint.x+half*aspect,
      top:midpoint.y+half,bottom:midpoint.y-half});
    camera.updateProjectionMatrix();
    floor.position.y = (target === visibleRoot ? bounds : new THREE.Box3().setFromObject(visibleRoot)).min.y-.012;
  }
  function setDrawSize(width, height, ratio) {
    if (width === drawWidth && height === drawHeight && ratio === drawRatio) return;
    if (ratio !== drawRatio) renderer.setPixelRatio(ratio);
    renderer.setSize(width, height, false);
    drawWidth = width;
    drawHeight = height;
    drawRatio = ratio;
  }
  function draw(now) {
    frame = 0;
    const w = container.clientWidth, h = container.clientHeight;
    if (!w || !h || !visibleRoot) return;
    const dt = Math.min(.05,(now-previous)/1000);
    previous = now;
    const remainder = targetSpread-spread;
    spread = sequence || motion.matches || Math.abs(remainder)<.001 ? targetSpread : spread+remainder*(1-Math.exp(-14*dt));
    arrange();
    frameModel(w,h);
    const flowing = !sequence?.progress && stationId === 'etch' && gasPosition !== null && gasPosition < holdWafer &&
      spread < .001 && targetSpread === 0 && !closeUp;
    const animate = flowing && animateGas && !motion.matches && !document.hidden;
    paths.lines.visible = flowing;
    if (flowing) paths.position(animate ? now / 1150 : gasPosition / 11, gasPosition >= firstWarning);
    canvas.dataset.gas = flowing ? (animate ? 'moving' : 'still') : 'off';
    // Apply the same antialiasing budget to every assembly, including the two chambers.
    const ratio = sequence ? Math.min(1.5,devicePixelRatio,1000/w,760/h)
      : Math.min(Math.max(devicePixelRatio, 1.5), 2.5, 3840 / w, 2160 / h);
    setDrawSize(w,h,ratio);
    renderer.render(scene,camera);
    placePins(w,h);
    canvas.dataset.explode = (sequence?.progress ?? spread).toFixed(3);
    canvas.dataset.sequence = sequence?.label ?? 'rest';
    if (spread!==targetSpread || animate) request();
  }
  document.addEventListener('visibilitychange',request);
  motion.addEventListener('change',request);
  function beginStory() {
    if (!visibleRoot || graphicsLost || storyState) return false;
    paths.lines.visible = false;
    storyState = {station:stationId, direction:direction.clone(), spread, targetSpread, zoom, closeUp,
      activePart, activeSubpart, excursion, excursionParts, recipe, responses};
    cancelAnimationFrame(frame);
    frame = 0;
    return true;
  }
  function restoreStoryMovement() {
    for (const {node,rotation,position} of storyState?.movement ?? []) {
      node.rotation.copy(rotation);
      node.position.copy(position);
    }
    if (storyState) storyState.movement = [];
  }
  function endStory() {
    if (!storyState) return;
    const saved = storyState;
    restoreStoryMovement();
    storyState = null;
    if (saved.station !== stationId) { request(); return; }
    direction.copy(saved.direction);
    ({spread, targetSpread, zoom, closeUp, activePart, activeSubpart, excursion, excursionParts, recipe, responses} = saved);
    paintMaterials();
    updateFilm();
    request();
  }
  function paintStory(shot, progress, width, height) {
    if (!storyState || graphicsLost || !visibleRoot) return null;
    setDrawSize(width,height,1);
    const context = renderer.getContext();
    if (context.drawingBufferWidth !== width || context.drawingBufferHeight !== height) return null;
    const ease = progress * progress * (3 - 2 * progress);
    zoom = shot.fixedView ? 1 : shot.film === 'detail' ? .84 + ease * .10 : 1 + ease * .13;
    closeUp = shot.film === 'detail';
    direction.set(.62 + shot.yaw + (shot.fixedView ? 0 : ease * .19),
      .47 + (shot.fixedView ? 0 : ease * .13),1).normalize();
    spread = shot.spread * (shot.fixedView ? 1 : .74 + .26 * ease);
    if (stationId === 'bridge') activeSubpart = shot.film === 'wide' ? null : shot.part;
    else {
      activePart = shot.film === 'wide' ? null : shot.part;
      activeSubpart = shot.part;
    }
    if (stationId === 'etch') {
      excursion = shot.value > 0;
      excursionParts = driftParts;
    }
    const key = shot.part + ':' + excursion + ':' + (shot.film ?? '');
    if (storyState.shot !== key) {
      storyState.shot = key;
      paintMaterials();
    }
    if (stationId === 'deposition' && shot.coating) {
      ({recipe, responses} = shot.coating);
      updateFilm();
    }
    restoreStoryMovement();
    arrange();
    const savedNodes = new Set();
    for (const motion of [].concat(shot.movement ?? [])) {
      const moved = visibleRoot.getObjectByName(motion.pivot ?? motion.part);
      if (!moved) continue;
      if (!savedNodes.has(moved)) {
        savedNodes.add(moved);
        storyState.movement.push({node:moved, rotation:moved.rotation.clone(), position:moved.position.clone()});
      }
      const [start,end] = motion.timing ?? [0,1];
      const time = clamp((progress-start)/(end-start),0,1);
      const eased = time*time*(3-2*time);
      if (motion.tilt) moved.rotation.z += THREE.MathUtils.lerp(...motion.tilt,eased);
      if (motion.spin) moved.rotation.y += THREE.MathUtils.lerp(...motion.spin,eased);
      if (motion.travel) moved.position.z += THREE.MathUtils.lerp(...motion.travel,eased);
      if (motion.slideX) moved.position.x += THREE.MathUtils.lerp(...motion.slideX,eased);
      if (motion.slideY) moved.position.y += THREE.MathUtils.lerp(...motion.slideY,eased);
      moved.updateWorldMatrix(true,true);
    }
    const joint = shot.frameTarget && visibleRoot.getObjectByName(shot.frameTarget);
    if (shot.fixedView && storyState.comparisonCamera) camera.copy(storyState.comparisonCamera);
    else {
      if (joint) {
        const center = joint.getWorldPosition(new THREE.Vector3());
        camera.position.copy(center).addScaledVector(vector(shot.view ?? [-.70,.84,1]).normalize(),30);
        camera.lookAt(center);
        const halfWidth = shot.frameSpan/2;
        const halfHeight = halfWidth*height/width;
        Object.assign(camera,{left:-halfWidth,right:halfWidth,top:halfHeight,bottom:-halfHeight});
        camera.updateProjectionMatrix();
        camera.updateMatrixWorld();
      } else frameModel(width,height);
      if (shot.fixedView) storyState.comparisonCamera = camera.clone();
    }
    renderer.render(scene,camera);
    const node = visibleRoot.getObjectByName(shot.marker ?? shot.part);
    let point = null;
    if (node) {
      const anchor = node.userData.pin
        ? node.localToWorld(vector(node.userData.pin))
        : new THREE.Box3().setFromObject(node).getCenter(new THREE.Vector3());
      anchor.project(camera);
      point = [clamp((anchor.x + 1)/2, .07, .93), clamp((1-anchor.y)/2, .08, .92)];
    }
    return {canvas, point};
  }
  function captureFrame(width, height) {
    if (!visibleRoot || graphicsLost || storyState) {
      return Promise.reject(new Error('The live model is unavailable.'));
    }
    const originalClear = renderer.getClearColor(new THREE.Color());
    const originalAlpha = renderer.getClearAlpha();
    try {
      arrange();
      frameModel(width, height);
      // Render large stills in tiles to keep the multisampled drawing buffer below 4K.
      const tileWidth = Math.min(width, width >= height ? 3840 : 2160);
      const tileHeight = Math.min(height, width >= height ? 2160 : 3840);
      const tiled = width > tileWidth || height > tileHeight;
      const output = tiled ? document.createElement('canvas') : canvas;
      if (tiled) {
        output.width = width;
        output.height = height;
      }
      const composite = tiled ? output.getContext('2d', {alpha:false, willReadFrequently:true}) : null;
      if (tiled && !composite) throw new Error('The browser could not assemble the full-size frame.');
      renderer.setClearColor(0x17212c, 1);
      const context = renderer.getContext();
      for (let y = 0; y < height; y += tileHeight) {
        for (let x = 0; x < width; x += tileWidth) {
          const w = Math.min(tileWidth, width - x);
          const h = Math.min(tileHeight, height - y);
          setDrawSize(w, h, 1);
          if (context.drawingBufferWidth !== w || context.drawingBufferHeight !== h) {
            throw new Error('The graphics device could not allocate the export buffer.');
          }
          if (tiled) camera.setViewOffset(width, height, x, y, w, h);
          renderer.render(scene, camera);
          if (tiled) composite.drawImage(canvas, x, y);
        }
      }
      return new Promise((resolve, reject) => {
        output.toBlob(blob => blob ? resolve(blob) : reject(new Error('The frame could not be saved.')));
      });
    } catch (error) {
      return Promise.reject(error);
    } finally {
      camera.clearViewOffset();
      renderer.setClearColor(originalClear, originalAlpha);
      request();
    }
  }
  function useRole(next) {
    if (!roleGroups[next]) return;
    if (role !== next) sequence = null;
    role = next;
    activeSubpart = null;
    applyRole();
  }
  function applyRole() {
    if (stationId!=='bridge' || !model) return;
    for (const groupId of Object.values(roleGroups)) {
      const group = model.obj.getObjectByName(groupId);
      if (group) group.visible = groupId===roleGroups[role];
    }
    visibleRoot = model.obj.getObjectByName(roleGroups[role]) ?? model.obj;
    activePart = roleGroups[role];
    canvas.dataset.role = role;
    rebuildPins();
    paintMaterials();
    request();
  }
  async function show(id) {
    const ticket = ++revision;
    sequence = null;
    canvas.dataset.sequence = 'rest';
    gasPosition = null;
    animateGas = false;
    paths.lines.visible = false;
    if (graphicsLost) {
      status('Studio still',true,true);
      return;
    }
    if (model) scene.remove(model.obj);
    model = visibleRoot = null;
    rebuildPins();
    renderer.clear();
    stationId = id;
    activePart = stations[id].defaultPart;
    spread = targetSpread = 0;
    zoom = 1;
    closeUp = false;
    excursion = false;
    direction.copy(vector(views.iso).normalize());
    canvas.dataset.loaded = '';
    status('Loading assembly');
    const deadline = setTimeout(() => {
      if (ticket===revision && !graphicsLost) status('Studio still while model loads',true);
    }, 7000);
    try {
      if (!cache.has(id)) cache.set(id,loader.loadAsync('./media/'+stations[id].asset+'.glb'+release).then(g=>collectModel(g.scene)));
      const loaded = await cache.get(id);
      if (ticket!==revision || graphicsLost) return;
      model = loaded;
      visibleRoot = model.obj;
      scene.add(model.obj);
      if (stationId==='bridge') applyRole();
      else rebuildPins();
      paintMaterials();
      updateFilm();
      canvas.dataset.loaded = id;
      status('Model ready');
      request();
    } catch(error) {
      cache.delete(id);
      if (ticket===revision) status('Studio still',error);
    } finally {
      clearTimeout(deadline);
    }
  }
  function rotate(dx,dy) {
    const s = new THREE.Spherical().setFromVector3(direction);
    s.theta -= dx*.009;
    s.phi = clamp(s.phi-dy*.008,.04,Math.PI*.87);
    direction.setFromSpherical(s).normalize();
    canvas.dispatchEvent(new Event('orbit'));
    request();
  }
  function setZoom(factor) {
    zoom = clamp(zoom*factor,.55,2.5);
    request();
  }
  canvas.addEventListener('webglcontextlost',() => {
    graphicsLost = true;
    revision++;
    cancelAnimationFrame(frame);
    frame = 0;
    status('Studio still',true,true);
  });
  canvas.addEventListener('pointerdown',event => {
    if (event.button!==0) return;
    drag = {x:event.clientX,y:event.clientY,initialX:event.clientX,initialY:event.clientY,moved:false};
    canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener('pointermove',event => {
    if (!drag) return;
    drag.moved ||= Math.hypot(event.clientX-drag.initialX,event.clientY-drag.initialY)>3;
    if (drag.moved) rotate(event.clientX-drag.x,event.clientY-drag.y);
    drag.x = event.clientX; drag.y = event.clientY;
  });
  canvas.addEventListener('pointerup',event => {
    if (drag && !drag.moved && model) {
      const rect = canvas.getBoundingClientRect();
      ray.setFromCamera({x:(event.clientX-rect.left)*2/rect.width-1,y:1-(event.clientY-rect.top)*2/rect.height},camera);
      const hits = ray.intersectObject(visibleRoot,true);
      const selected = hits.map(hit => pickedPart(hit.object,pins)).find(Boolean);
      if (selected) onPick(selected.id);
    }
    drag = null;
  });
  canvas.addEventListener('pointercancel',() => {drag=null;});
  canvas.addEventListener('wheel',e => {e.preventDefault();setZoom(Math.exp(-.001*e.deltaY));},{passive:false});
  canvas.addEventListener('keydown',event => {
    const arrows = {ArrowLeft:[16,0],ArrowRight:[-16,0],ArrowUp:[0,14],ArrowDown:[0,-14]};
    if (arrows[event.key]) {event.preventDefault();rotate(...arrows[event.key]);}
    if (event.key==='+' || event.key==='=') setZoom(1.1);
    if (event.key==='-') setZoom(1/1.1);
  });
  new ResizeObserver(request).observe(container);
  return {
    show, captureFrame, beginStory, paintStory, endStory, setRole:useRole,
    focusPart(id){activePart=id;paintMaterials();request();},
    focusSubpart(name){
      activeSubpart=name;
      if (!name && closeUp) { closeUp=false; zoom=1; }
      paintMaterials();
      request();
    },
    setCloseUp(value){closeUp=value;zoom=1;request();},
    setRecipe(next,values){recipe=next;responses=values;updateFilm();request();},
    setGas(position, animate){gasPosition=position;animateGas=animate;request();},
    setExcursion(active, parts){excursion=active;excursionParts=parts?.length?parts:driftParts;paintMaterials();request();},
    setPins(show){labels=show;request();},
    setView(view){direction.copy(vector(views[view]).normalize());zoom=1;request();},
    sequenceLabels(){return sequences[sequenceId()].map(([label])=>label);},
    setSequence(fraction){
      sequence = fraction === null ? null : sequencePose(sequenceId(),fraction);
      request();
      return sequence?.label ?? 'rest';
    },
    setExplosion(fraction){sequence=null;targetSpread=clamp(fraction,0,1);request();},
  };
}
