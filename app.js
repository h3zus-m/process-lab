import {createScene} from './scene-3d.js';
import {stations, roleGroups, tourSteps} from './assembly-controls.js';
import {renderStationPanel} from './station-panels.js';
import {mountAdvisor} from './advisor.js';
import {mountStories, addProjectFigures} from './story.js';

const $ = id => document.getElementById(id);
const setPressed = (element,state) => element.setAttribute('aria-pressed',String(state));
const icon = name => `<svg class="icon" aria-hidden="true"><use href="#i-${name}"/></svg>`;
const release = new URL(import.meta.url).search;
let id = 'etch', panel, engine, usingStill = false, pins = true;
let stillStatus = 'Studio still';
let bridgeRole = 'generac', activeCapture = false, bridgePart = null;
let tourIndex = -1, elapsed = 0, timer = 0, startedAt = 0;
const voice = $('voice');
const speechAvailable = Boolean(window.speechSynthesis && window.SpeechSynthesisUtterance);
voice.disabled = !speechAvailable;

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
function displayMode(message, error) {
  usingStill = Boolean(error);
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
  }
  updateCaptureButton();
  document.querySelectorAll('[data-view]').forEach(b => {b.disabled=usingStill;});
  if (usingStill) refreshStill();
}
$('still').addEventListener('error', () => {
  if (!usingStill) return;
  $('still').hidden = true;
  $('still-note').hidden = false;
  $('view-status').textContent = 'Assembly image unavailable';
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
    if (role) panel?.selectRole(role);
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
    pauseTour();
    if (id!==key) {
      history.pushState(null,'','#'+key);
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
  const item = stations[id];
  $('workspace').dataset.station = id;
  const rolePicker = $('bridge-role-picker');
  const partPicker = $('bridge-part-picker');
  $('bridge-save-status').textContent = '';
  if (id!=='bridge') {
    $('bridge-studio').href = './artifacts-qa/'+item.asset+'-closed.png'+release;
    $('studio-full').href = './studio/'+id+'-assembled-8k.jpg'+release;
  }
  for (const picker of [rolePicker, partPicker]) {
    picker.hidden = id !== 'bridge';
    picker.replaceChildren();
  }
  $('assembly-title').textContent = 'Assembly view';
  $('station-panel').setAttribute('aria-label', id === 'bridge' ? 'Engineering case study' : 'Station experiments');
  if (writeHash) history.replaceState(null,'','#'+next);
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
  if (engine) engine.show(id);
  else displayMode('Studio still',true);
  inspect(item.defaultPart);
  $('station-panel').replaceChildren();
  panel = renderStationPanel(id,$('station-panel'),{
    rolePicker, partPicker,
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
      $('bridge-studio').href = './artifacts-qa/bridge-'+role+'-studio.jpg'+release;
      $('studio-full').href = './studio/'+role+'-assembled-8k.jpg'+release;
      $('bridge-save-status').textContent = '';
      engine?.setRole(role);
      inspect(roleGroups[role]);
      $('assembly-title').textContent = label;
      if (usingStill) refreshStill();
    },
    setRecipe(recipe,responses){engine?.setRecipe(recipe,responses);},
    setExcursion(active, parts, primaryPart){
      engine?.setExcursion(active, parts);
      if (active) inspect(primaryPart || 'Cl2_MFC_Valve');
    },
  });
  if (id==='bridge') {
    const role=new URLSearchParams(location.search).get('case');
    if (Object.hasOwn(roleGroups,role)) panel.selectRole(role);
  }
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
  pauseTour();
  $('tour-dialog').close();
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

function narrate(text) {
  if (!speechAvailable) return;
  speechSynthesis.cancel();
  if (voice.checked && text) speechSynthesis.speak(new SpeechSynthesisUtterance(text));
}
function paintClock() {
  $('tour-time').value = elapsed;
  $('tour-clock').value = Math.floor(elapsed)+' / 90 seconds';
  $('tour-toggle').textContent = timer ? 'Pause' : elapsed>=90 ? 'Replay tour' : elapsed<=0 ? 'Start tour' : 'Resume';
  $('tour-next').disabled = tourIndex>=tourSteps.length-1;
}
function pauseTour() {
  if (timer) {
    elapsed = Math.min(90,(performance.now()-startedAt)/1000);
    clearInterval(timer);
    timer = 0;
  }
  narrate('');
  paintClock();
}
function enterStep(index) {
  tourIndex = index;
  const [key,heading,text,action] = tourSteps[index];
  if (key!==id || index===0) openStation(key,true);
  if (action==='banco') panel.selectRole('banco');
  else if (action) panel[action]();
  $('tour-step').textContent = 'Step '+(index+1)+' of '+tourSteps.length;
  $('tour-heading').textContent = heading;
  $('tour-description').textContent = text;
  narrate(text);
  paintClock();
}
function tick() {
  elapsed = Math.min(90,(performance.now()-startedAt)/1000);
  const index = Math.min(tourSteps.length-1,Math.floor(elapsed/18));
  if (index!==tourIndex) enterStep(index);
  if (elapsed>=90) {
    pauseTour();
    $('tour-step').textContent = 'Tour complete';
  }
  paintClock();
}
$('tour-open').onclick = () => {
  const dialog = $('tour-dialog');
  if (dialog.open) dialog.close(); else dialog.show();
};
$('tour-toggle').onclick = () => {
  if (timer) {pauseTour();return;}
  if (elapsed>=90) {elapsed=0;tourIndex=-1;}
  startedAt = performance.now()-elapsed*1000;
  timer = window.setInterval(tick,200);
  tick();
};
$('tour-next').onclick = () => {
  pauseTour();
  const index = Math.min(tourIndex+1,tourSteps.length-1);
  elapsed = index*18;
  enterStep(index);
};
$('tour-reset').onclick = () => {
  pauseTour();
  elapsed = 0;
  tourIndex = -1;
  $('tour-step').textContent='90-second walkthrough';
  $('tour-heading').textContent='Explore the three stations';
  $('tour-description').textContent='Start the timed tour or step through at your own pace.';
  voice.checked=false;
  openStation('etch',true);
  paintClock();
};
$('tour-dialog').addEventListener('close',pauseTour);
voice.addEventListener('change',()=>narrate(tourIndex<0?'':tourSteps[tourIndex][2]));
function route() {
  const key = location.hash.slice(1);
  openStation(Object.hasOwn(stations,key)?key:'etch');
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
  onOpen() { pauseTour(); $('tour-dialog').close(); },
});
window.addEventListener('hashchange',route);
route();
