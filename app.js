import {createScene} from './scene-3d.js';
import {stations, roleGroups} from './assembly-controls.js';
import {mountTour} from './tour.js';
import {renderStationPanel} from './station-panels.js';
import {mountAdvisor} from './advisor.js';
import {mountStories, addProjectFigures} from './story.js';
import {firstWarning, holdWafer} from './models.js';

const $ = id => document.getElementById(id);
const setPressed = (element,state) => element.setAttribute('aria-pressed',String(state));
const icon = name => `<svg class="icon" aria-hidden="true"><use href="#i-${name}"/></svg>`;
const release = new URL(import.meta.url).search;
let id = 'etch', panel, engine, usingStill = false, pins = true;
let stillStatus = 'Studio still', graphicsInterrupted = false;
let bridgeRole = 'generac', activeCapture = false, bridgePart = null;
let ready, resolveScene;
let gasPosition = null, gasPlaying = false, gasRequested = false;
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
function updateProcessView() {
  const readout = $('process-readout');
  const control = $('flow-motion');
  const closed = Number($('explode').value) === 0;
  const whole = $('bridge-closeup').getAttribute('aria-pressed') !== 'true';
  const live = !usingStill && $('scene').querySelector('canvas')?.dataset.loaded === id;
  const etching = id === 'etch' && gasPosition !== null;
  const held = etching && gasPosition >= holdWafer;
  const visible = live && closed && whole && etching && !held;
  control.hidden = !visible || reduceMotion.matches || gasPlaying;
  setPressed(control, gasRequested);
  control.textContent = gasRequested ? 'Pause gas' : 'Animate gas';
  engine?.setGas(etching ? gasPosition : null, gasRequested || gasPlaying);
  readout.hidden = !etching && id !== 'deposition';
  if (etching) {
    const state = held ? 'Gas off · Chamber held after wafer ' + holdWafer :
      gasPosition === firstWarning ? 'Warning · Gas still flowing' : 'Simulated chlorine feed';
    readout.textContent = state + (visible ? ' · Lines illustrate gas paths through 118 openings.' :
      held ? ' · The next wafer stays out.' : ' · Inspect the assembled view for the gas paths.');
  }
}
$('flow-motion').onclick = () => { gasRequested = !gasRequested; updateProcessView(); };
reduceMotion.addEventListener('change', updateProcessView);

function updateStillLinks() {
  const apart = Number($('explode').value) >= 50;
  const pose = apart ? 'exploded' : 'assembled';
  const study = id === 'bridge' ? bridgeRole : id;
  const still = id === 'bridge' ? 'bridge-' + study + (apart ? '-exploded.jpg' : '-studio.jpg')
    : stations[id].asset + (apart ? '-exploded.png' : '-closed.png');
  $('bridge-studio').href = './artifacts-qa/' + still + release;
  $('studio-full').href = './studio/' + study + '-' + pose + '-8k.jpg' + release;
  $('studio-full').textContent = 'Full-size ' + pose + ' image';
}

function refreshStill() {
  const state = Number($('explode').value)>=50 ? 'exploded' : 'closed';
  $('view-status').textContent = stillStatus;
  $('still-note').hidden = true;
  $('still').hidden = false;
  if (id === 'bridge') {
    const view = state === 'exploded' ? 'exploded' : 'studio';
    $('still').src = './artifacts-qa/bridge-'+bridgeRole+'-'+view+'.jpg'+release;
    $('still').alt = $('assembly-title').textContent+' in the '+state+' studio view';
  } else {
    $('still').src = './artifacts-qa/'+stations[id].asset+'-'+state+'.png'+release;
    $('still').alt = stations[id].title+' in the '+state+' studio view';
  }
}
function displayMode(message, error, contextLost = false) {
  graphicsInterrupted = contextLost;
  usingStill = Boolean(error);
  if (error || message==='Model ready') resolveScene?.();
  if (usingStill) stillStatus = message;
  $('view-status').textContent = message;
  $('viewer-card').classList.toggle('uses-still',usingStill);
  $('still').hidden = !usingStill;
  $('still-note').hidden = true;
  $('scene').hidden = usingStill;
  document.querySelector('.orbit-tip').hidden = usingStill;
  $('pins').disabled = usingStill;
  const explode = $('explode');
  const fraction = Number(explode.value);
  explode.step = usingStill ? '100' : '1';
  if (usingStill) {
    explode.value = fraction >= 50 ? '100' : '0';
    $('explode-value').value = explode.value+'%';
    engine?.setExplosion(Number(explode.value)/100);
  }
  updateProcessView();
  updateStillLinks();
  updateCaptureButton();
  document.querySelectorAll('[data-view]').forEach(b => {b.disabled=usingStill;});
  if (usingStill) refreshStill();
  $('stage').dispatchEvent(new Event('visualchange'));
}
$('still').addEventListener('error', () => {
  if (!usingStill) return;
  $('still').hidden = true;
  $('still-note').hidden = false;
  $('view-status').textContent = 'Assembly image unavailable';
  $('stage').dispatchEvent(new Event('visualchange'));
});
function inspect(partId) {
  const item = stations[id].parts.find(([key]) => key===partId);
  if (!item) return;
  $('part').value = partId;
  $('part-description').textContent = item[2];
  engine?.focusPart(partId);
}
function choosePart(partId) {
  if (id==='bridge') {
    const role = Object.keys(roleGroups).find(key=>roleGroups[key]===partId);
    if (role && role!==bridgeRole) panel?.selectRole(role);
    const part = Array.from($('bridge-part-picker').querySelectorAll('[data-subpart]'))
      .find(button => button.dataset.subpart === partId);
    if (part?.getAttribute('aria-pressed') === 'false') part.click();
  } else inspect(partId);
}
try {
  engine = createScene($('scene'),choosePart,displayMode);
  $('scene').querySelector('canvas').addEventListener('orbit',() => {
    document.querySelectorAll('[data-view]').forEach(b=>setPressed(b,false));
  });
} catch {
  displayMode('Studio still',true);
}

for (const [key,station] of Object.entries(stations)) {
  const button = document.createElement('button');
  button.dataset.station = key;
  button.className = 'station-link';
  button.innerHTML = icon(station.icon)+'<span>'+station.nav+'</span>';
  button.addEventListener('click',() => {
    closeTour();
    if (id!==key) {
      history.pushState(null,'',stationAddress(key));
      openStation(key);
      window.scrollTo(0,0);
      $('station-title').focus({preventScroll:true});
    }
  });
  $('stations').append(button);
}
function resetView() {
  $('explode').value = '0';
  $('explode-value').value = '0%';
  setPressed($('bridge-closeup'),false);
  document.querySelectorAll('[data-view]').forEach(b=>setPressed(b,b.dataset.view==='iso'));
}
function stationAddress(station, role) {
  const url = new URL(location.href);
  url.hash = station;
  url.searchParams.delete('case');
  if (station === 'bridge' && role) url.searchParams.set('case', role);
  return url;
}
document.querySelector('.station-map').addEventListener('click', event => {
  const jump = event.target.closest('[data-jump]')?.dataset.jump;
  if (!jump) return;
  const targets = {
    hardware: '.viewer-head h2',
    experiment: id === 'bridge' ? '#bridge-role-heading' : '#station-panel .ep-header h3',
    evidence: id === 'bridge' ? '[data-dossier-tab="ownership"]' : '.project-figures h2',
  };
  const target = document.querySelector(targets[jump]);
  if (!target) return;
  if (jump === 'evidence' && id === 'bridge') target.click();
  if (!target.matches('button')) target.tabIndex = -1;
  target.focus({preventScroll:true});
  target.scrollIntoView({block:'start'});
});
function openStation(next,writeHash=false) {
  if ($('story-dialog').open) $('story-dialog').close();
  panel?.destroy?.();
  id = next;
  gasPosition = null;
  gasPlaying = gasRequested = false;
  const initialRole = new URLSearchParams(location.search).get('case');
  const item = stations[id];
  $('workspace').dataset.station = id;
  const rolePicker = $('bridge-role-picker');
  const partPicker = $('bridge-part-picker');
  $('bridge-save-status').textContent = '';
  for (const picker of [rolePicker, partPicker]) {
    picker.hidden = id !== 'bridge';
    picker.replaceChildren();
  }
  $('assembly-title').textContent = 'Assembly view';
  $('station-panel').setAttribute('aria-label', id === 'bridge' ? 'Engineering case study' : 'Station experiments');
  if (writeHash) history.replaceState(null,'',stationAddress(next));
  $('station-title').textContent = item.title;
  $('station-description').textContent = item.description;
  for (const [key, [heading, description]] of Object.entries(item.map)) {
    $('map-'+key).textContent = heading;
    $('map-'+key+'-detail').textContent = description;
  }
  $('map-experiment-icon').setAttribute('href','#i-'+item.icon);
  $('station-number').textContent = 'Station 0'+(Object.keys(stations).indexOf(id)+1);
  $('station-study').textContent = item.study;
  $('stations').querySelectorAll('button').forEach(b => {
    if (b.dataset.station===id) b.setAttribute('aria-current','page');
    else b.removeAttribute('aria-current');
  });
  $('part').replaceChildren(...item.parts.map(([partId,name])=>new Option(name,partId)));
  $('source').hidden = !item.source;
  if (item.source) $('source').href = item.source;
  $('metrics').replaceChildren(...item.metrics.map(([value,label]) => {
    const group = document.createElement('div');
    const dt = document.createElement('dt'), dd = document.createElement('dd');
    dt.textContent = label; dd.textContent = value;
    group.append(dt,dd);
    return group;
  }));
  resetView();
  updateStillLinks();
  ready = new Promise(resolve=>{ resolveScene=resolve; });
  if (engine) engine.show(id);
  else displayMode('Studio still',true);
  inspect(item.defaultPart);
  $('station-panel').replaceChildren();
  panel = renderStationPanel(id,$('station-panel'),{
    rolePicker, partPicker, initialRole,
    focusPart:inspect,
    focusSubpart(name){
      bridgePart = name;
      if (!name) setPressed($('bridge-closeup'),false);
      engine?.focusSubpart(name);
      updateCaptureButton();
    },
    setRole(role, label){
      const spread = 0;
      $('explode').value = String(spread*100);
      $('explode-value').value = $('explode').value+'%';
      engine?.setExplosion(spread);
      bridgeRole = role;
      updateStillLinks();
      history.replaceState(null,'',stationAddress('bridge',role));
      $('bridge-save-status').textContent = '';
      engine?.setRole(role);
      inspect(roleGroups[role]);
      $('assembly-title').textContent = label;
      if (usingStill) refreshStill();
    },
    setRecipe(recipe,responses){
      engine?.setRecipe(recipe,responses);
      $('process-readout').textContent = 'Predicted unevenness · ' + responses.nu.toFixed(2) +
        '% across one wafer. Color and surface height exaggerate the difference.';
    },
    setTrace(wafer,playing) {
      gasPosition = wafer;
      gasPlaying = playing;
      if (wafer === null || wafer >= holdWafer) gasRequested = false;
      updateProcessView();
    },
    setExcursion(active, parts, primaryPart){
      engine?.setExcursion(active, parts);
      if (active) inspect(primaryPart || 'Cl2_MFC_Valve');
    },
  });
  updateProcessView();
  addProjectFigures(id,$('station-panel'));
}
function updateCaptureButton() {
  const disabled = activeCapture || usingStill ||
    $('scene').querySelector('canvas')?.dataset.loaded !== id;
  $('bridge-closeup').disabled = disabled || (id==='bridge' && !bridgePart);
  $('bridge-format').disabled = disabled;
  $('bridge-save').disabled = disabled;
}
$('bridge-closeup').addEventListener('click', () => {
  const enabled = $('bridge-closeup').getAttribute('aria-pressed') !== 'true';
  setPressed($('bridge-closeup'),enabled);
  engine?.setCloseUp(enabled);
  updateProcessView();
});
$('bridge-save').addEventListener('click', async () => {
  const station = id;
  const name = id==='bridge' ? bridgeRole : id;
  const selectionStillOpen = () => id===station && (id!=='bridge' || name===bridgeRole);
  const [width, height] = $('bridge-format').value.split('x').map(Number);
  activeCapture = true;
  updateCaptureButton();
  $('bridge-save-status').textContent = 'Rendering your frame…';
  try {
    const frame = await engine.captureFrame(width, height);
    const url = URL.createObjectURL(frame);
    const download = document.createElement('a');
    download.href = url;
    download.download = `${name}-hardware-${width}x${height}.png`;
    download.click();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
    if (selectionStillOpen()) $('bridge-save-status').textContent = 'Full-size frame saved.';
  } catch (error) {
    if (selectionStillOpen()) $('bridge-save-status').textContent = error.message + ' Try 4K or open the prepared studio still.';
  } finally {
    activeCapture = false;
    updateCaptureButton();
  }
});
$('part').addEventListener('change',e => choosePart(e.target.value));
$('explode').addEventListener('input',e => {
  $('explode-value').value = e.target.value+'%';
  engine?.setExplosion(Number(e.target.value)/100);
  updateStillLinks();
  updateProcessView();
  if (usingStill) refreshStill();
});
document.querySelectorAll('[data-view]').forEach(button => button.addEventListener('click',() => {
  document.querySelectorAll('[data-view]').forEach(b=>setPressed(b,b===button));
  engine?.setView(button.dataset.view);
}));
$('pins').onclick = () => {
  pins = !pins;
  setPressed($('pins'),pins);
  engine?.setPins(pins);
};
function enlarge(active) {
  $('viewer-card').classList.toggle('enlarged',active);
  setPressed($('expand'),active);
  $('expand').setAttribute('aria-label',active?'Restore assembly view':'Enlarge assembly view');
  $('expand').title = $('expand').getAttribute('aria-label');
}
$('expand').onclick = () => enlarge(!$('viewer-card').classList.contains('enlarged'));
document.addEventListener('keydown',event => {
  if (event.key==='Escape' && !event.defaultPrevented && $('viewer-card').classList.contains('enlarged')) {
    enlarge(false);
    $('expand').focus();
  }
});
mountAdvisor($('advisor-body'));
$('advisor-open').onclick = () => {
  closeTour();
  $('advisor-dialog').showModal();
  $('advisor-body').querySelector('input')?.focus();
};
document.querySelectorAll('.dialog-close').forEach(b=>b.onclick=()=>b.closest('dialog').close());
document.querySelectorAll('dialog').forEach(dialog => {
  dialog.addEventListener('keydown',event => {
    if (event.key==='Escape') {
      event.preventDefault();
      dialog.close();
    }
  });
});
$('advisor-dialog').addEventListener('click',e=>{if(e.target===$('advisor-dialog')) {
  const rect = e.target.getBoundingClientRect();
  if (e.clientX<rect.left || e.clientX>rect.right || e.clientY<rect.top || e.clientY>rect.bottom) e.target.close();
}});

const closeTour = mountTour({
  current:()=>id, panel:()=>panel, still:()=>usingStill, inspect,
  graphicsInterrupted:()=>graphicsInterrupted,
  activate(key,reload) {
    if (key!==id || reload) openStation(key,true);
    engine?.setPins(true);
    return ready;
  },
  pose(fraction) {
    if (usingStill) {
      const value = fraction>=.5?'100':'0';
      if ($('explode').value!==value) {
        $('explode').value=value;
        refreshStill();
      }
      return;
    }
    return engine?.setSequence(fraction);
  },
  flow(active) {
    gasRequested=active;
    updateProcessView();
  },
  release() {
    engine?.setSequence(null);
    engine?.setPins(pins);
    $('explode').value='0';
    $('explode-value').value='0%';
    engine?.setExplosion(0);
    if (usingStill) refreshStill();
    updateProcessView();
    updateStillLinks();
  },
});
function route() {
  closeTour();
  const key = location.hash.slice(1);
  const station = Object.hasOwn(stations,key)?key:'etch';
  const selectedRole = new URLSearchParams(location.search).get('case');
  if (panel && station===id && (station!=='bridge' || selectedRole===bridgeRole)) return;
  openStation(station);
}
document.querySelector('.skip').addEventListener('click',event => {
  event.preventDefault();
  $('station-title').focus();
});
mountStories({
  engine: () => engine,
  current: () => ({
    station:id, role:bridgeRole,
    still:() => $('bridge-studio').href,
  }),
  onOpen() { closeTour(); panel?.pauseReplay?.(); },
});
window.addEventListener('popstate',route);
window.addEventListener('hashchange',route);
route();
