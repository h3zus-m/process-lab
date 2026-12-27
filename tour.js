import {firstWarning, holdWafer, containmentAt, affectedCount, benchmarkCounts, roles, trialCount} from './models.js';
import {stations} from './assembly-controls.js';

const number = value => value.toLocaleString('en-US');
const cases = {
  generac: [2,'Generac','Check the drawing first',
    'I compared quotes with part drawings. A cover that fits an old design can still be wrong for the next order.',
    'Annual opportunity','Qualification pending. Check the approved revision before releasing a recipe, too.'],
  usc: [0,'University bookstore','Count before looking',
    'I counted items before checking the screen. This kept the recorded quantity from influencing my count.',
    'Inventory accuracy','Before moving wafers, match the physical carrier to its record.'],
  vindeep: [1,'Vindeep Expo','Can we trust the gauge?',
    'I linked gauge checks to the inspection schedule. Inspectors signed off after checking the equipment.',
    'Milestones completed','Check the sensor against a trusted reference before relying on its readings.'],
  larsen: [0,'Larsen & Toubro','Look for hidden flaws',
    'I helped combine a laser and an electrical probe on a weld scanner. Each senses a different kind of flaw.',
    'Known flaws found early','Test a new alarm on known faults before using it to stop a process.'],
  banco: [0,'Banco Products','Prevent a tilted tube',
    'I specified guide pins to keep tubes upright and leave room for molten metal to seal the joint.',
    'Share rejected','Check alignment before heating. On a wafer line, verify placement before starting the chamber.'],
};

const plan = [
  ['etch','baseline',7,'Follow the gas',
    'A silicon disk is called a wafer. Chlorine removes material from it. The valve meters the gas like a tap.'],
  ['etch','drift',6,'Watch small changes add up',
    'The valve lets in extra gas. I add up small increases, like checking a bill for repeated overcharges.'],
  ['etch','warning',6,'A warning is not a stop',
    'The running total trips first. Like a dashboard light, it calls for attention while the chamber is still running.'],
  ['etch','hold',7,'Keep the next wafer out',
    'The average now crosses its limit. I give recent readings more weight so a sustained shift stands out.'],
  ['etch','pooled',7,'Test a separate alarm',
    'I flagged scores of 0.45 or higher on public factory records. Mixing dates can let later examples inform earlier decisions.'],
  ['etch','later',8,'Would I automate the stop?',
    'No. I trained on earlier records and tested on the next 489. The same cutoff missed every failure.'],
  ['deposition','recipe',7,'Start with the same test',
    'The chamber coats a wafer like glaze on a plate. I replay the same small setting changes for each recipe.'],
  ['deposition','golden',8,'Compare the improved recipe',
    'I adjusted five settings together. More simulated wafers now pass all four coating checks on the first try.'],
  ['deposition','mix',7,'Change only the gas mix',
    'All four predictions still pass. Small variations now push many wafers outside the limit for how light travels through the film.'],
  ['deposition','restore',7,'Restore and verify',
    'Restoring the gas mix brings the result back. I would confirm it on physical wafers before release.'],
  ...roles.map(({id}) => ['bridge',id,10,cases[id][2],cases[id][3]]),
];

export function playlist(scope) {
  return plan.filter(([key])=> !scope || key===scope).map(([key,cue,seconds,heading,text])=>({
    key,cue,seconds,heading,text,teardown:key==='bridge'||cue==='baseline'||cue==='recipe',
  }));
}
export function waferAt(cue,fraction) {
  if (cue==='baseline') return 0;
  if (cue==='drift') return Math.min(firstWarning-1,1+Math.floor(fraction*(firstWarning-1)));
  if (cue==='warning') return firstWarning;
  if (cue==='hold') return holdWafer;
  return null;
}
export function opening(fraction) {
  return Math.max(0,Math.min(1,(fraction-.06)/.32,(.90-fraction)/.32));
}

function evidence(step,panel) {
  const {key,cue} = step;
  if (key==='bridge') {
    const role = roles.find(r=>r.id===cue);
    const [index,company,,,metric,note] = cases[cue];
    return [company+' · Case study',[[role.kpis[0][0].replace(' -> ',' → '),metric]],note,role.subparts[index][1]];
  }
  if (key==='deposition') {
    const t = panel.trials;
    const label = {recipe:'Baseline',golden:'Golden recipe',mix:'Gas mix test',restore:'Golden restored'}[cue];
    const item = cue==='mix' ? 'Gas mixing manifold' : cue==='golden' ? 'Plasma power supply' : 'Insulating film';
    if (!t) return ['Recipe simulation', [['Unavailable','Trial counts']], 'The settings still work. Retry to load the trial comparison.',item];
    const pair = [[number(t.passed),label]];
    if (cue!=='recipe') pair.unshift([number(t.reference),'Baseline']);
    const note = cue==='mix' ? number(t.misses[3])+' failed the light check. Only the gas proportions changed.' :
      t.outside ? number(t.outside)+' trials strayed outside the tested power or temperature range.' :
      number(t.failed)+' failed at least one check. Uneven coating was the main cause.';
    return ['Simulated passes out of '+number(trialCount),pair,note,item];
  }
  if (cue==='pooled'||cue==='later') {
    const t = benchmarkCounts(cue,'0.45');
    return ['Public records · '+(cue==='later'?'Later dates':'Mixed dates'),
      [[t.caught+' of '+t.failures,'Failures caught'],[t.falseHolds+' of '+number(t.passes),'Good records flagged']],
      cue==='later' ? t.missed+' missed failures. Keep automatic holds off and retest on fresh records.' :
        'These flags are proposed checks. No machine was stopped.', 'Alarm evaluation · Chamber shown for context'];
  }
  const stopped = containmentAt(holdWafer);
  const values = {
    baseline: [[String(affectedCount),'Wafers at risk'],['Ready','Gas supply']],
    drift: [['1','Affected wafer'],['Flowing','Gas supply']],
    warning: [[String(firstWarning),'Affected wafer'],['Flowing','Gas supply']],
    hold: [[String(holdWafer),'Wafers exposed'],[String(stopped.protectedCount),'Wafers protected']],
  };
  const notes = {
    baseline:'The lines illustrate the gas path to the wafer.',
    drift:'The first affected wafer starts the count. Watch for the warning.',
    warning:'The average is still below its limit. Check the next wafer.',
    hold:'Gas off. The remaining '+stopped.protectedCount+' of '+affectedCount+' wafers stay out.',
  };
  return ['Chamber simulation',values[cue],notes[cue],'Chlorine flow controller'];
}

const $ = id => document.getElementById(id);
const stamp = t => Math.floor(t/60)+':'+String(Math.floor(t%60)).padStart(2,'0');

export function mountTour(lab) {
  const dialog = $('tour-dialog'), toggle = $('tour-toggle'), speed = $('tour-speed');
  const voice = $('voice'), stage = $('stage'), home = stage.parentElement;
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const copy = dialog.querySelector('.show-copy');
  const announcement = dialog.querySelector('.tour-announcement');
  const synth = window.speechSynthesis;
  voice.disabled = !(synth && window.SpeechSynthesisUtterance);
  let steps, step, index, seconds, total, previous, animation, generation = 0;
  let running = false, pending = false, done = false, trigger, utterance;
  let wafer, part, position, source, stillFrame, lostGraphics, hasIssue;
  let voiceTimeout, voiceFailed = false;

  function silence() {
    clearTimeout(voiceTimeout);
    if (!utterance) return;
    utterance = null;
    try { synth.cancel(); } catch {}
  }
  function speak() {
    silence();
    if (!voice.checked || !running || pending) return;
    const failed = () => {
      silence();
      voice.checked = false;
      voiceFailed = true;
      announcement.textContent = 'Voice unavailable. Playback continues with text.';
      controls();
    };
    try {
      const message = new SpeechSynthesisUtterance($('tour-description').textContent);
      message.rate = Math.min(1.8,Number(speed.value)*1.15);
      message.onerror = () => { if (message===utterance) failed(); };
      message.onend = () => {
        if (message!==utterance) return;
        clearTimeout(voiceTimeout);
        utterance = null;
      };
      utterance = message;
      // The browser may accept speech without reporting completion or failure.
      voiceTimeout = setTimeout(() => { if (message===utterance) failed(); }, 30000);
      synth.speak(message);
    } catch { failed(); }
  }
  function progress() {
    const elapsed = steps.slice(0,index).reduce((sum,x)=>sum+x.seconds,0) + seconds;
    const time = stamp(elapsed)+' / '+stamp(total);
    if ($('tour-clock').textContent!==time) $('tour-clock').textContent=time;
    $('tour-time').children[index].style.setProperty('--done',100*seconds/step.seconds+'%');
  }
  function controls() {
    toggle.textContent = done ? 'Replay' : running ? 'Pause' : 'Resume';
    dialog.dataset.state = done ? 'complete' : running ? (pending?'loading':'playing') : 'paused';
    $('tour-step').textContent = (done?'Complete · ':'')+(index+1)+' / '+steps.length+
      (voiceFailed?' · Voice unavailable':'');
    for (const [button,disabled] of [[$('tour-prev'),index===0],[$('tour-next'),index===steps.length-1]]) {
      if (disabled && document.activeElement===button) toggle.focus();
      button.disabled = disabled;
    }
    progress();
  }
  function showEvidence() {
    let facts,note;
    [source,facts,note,part] = evidence(step,lab.panel());
    $('tour-source').textContent = source;
    $('tour-note').textContent = note;
    $('tour-result').replaceChildren(...facts.map(([value,label])=>{
      const group = document.createElement('div'), num = document.createElement('strong');
      num.textContent = value;
      group.append(num,document.createTextNode(label));
      return group;
    }));
    hasIssue = step.key==='deposition' && !lab.panel().trials;
    $('tour-retry').hidden = !hasIssue && (!lab.still() || lab.graphicsInterrupted());
    $('tour-retry').textContent = hasIssue ? 'Retry trial data' : 'Retry live model';
  }
  function pose() {
    const fraction = seconds / step.seconds;
    const next = waferAt(step.cue,fraction);
    if (next!==null && next!==wafer) {
      wafer = next;
      lab.panel().showWafer(wafer);
      if (step.cue==='drift') $('tour-result').querySelector('strong').textContent=wafer;
    }
    const amount = step.teardown && !motion.matches ? opening(fraction) : 0;
    const interrupted = lab.graphicsInterrupted();
    if (amount===position && stillFrame===lab.still() && lostGraphics===interrupted && (!stillFrame ||
      $('still').hidden===$('tour-part').textContent.startsWith('Text view'))) return;
    $('tour-retry').hidden = !hasIssue && (!lab.still() || lab.graphicsInterrupted());
    position=amount;
    stillFrame=lab.still();
    lostGraphics=interrupted;
    const label = lab.pose(amount);
    const caption = stillFrame ? ($('still').hidden?'Text view':'Studio still') :
      !amount ? '' : amount===1 ? 'Separated' : (fraction<.5?'Opening':'Returning');
    const detail = label && !['rest','apart'].includes(label) && !stillFrame ? label : part;
    const recovery = interrupted ? 'Reload for live graphics' : detail;
    $('tour-part').textContent = [caption,recovery].filter(Boolean).join(' · ');
  }
  function tick(now) {
    if (!running || pending || !dialog.open) return;
    seconds = Math.min(step.seconds,seconds+Math.min(450,Math.max(0,now-previous))*Number(speed.value)/1000);
    previous=now;
    pose();
    progress();
    if (seconds>=step.seconds && !utterance) {
      if (index+1<steps.length) enter(index+1);
      else { done=true; pause(); }
    } else animation=requestAnimationFrame(tick);
  }
  function startClock() {
    controls();
    if (pending || !running) return;
    lab.flow(wafer!==null && wafer<holdWafer && !motion.matches);
    speak();
    previous=performance.now();
    animation=requestAnimationFrame(tick);
  }
  function pause() {
    running=false;
    cancelAnimationFrame(animation);
    silence();
    lab.flow(false);
    controls();
  }
  async function enter(at,reload=false) {
    const ticket = ++generation;
    cancelAnimationFrame(animation);
    silence();
    lab.flow(false);
    pending=true;
    done=false;
    index=at;
    step=steps[at];
    seconds=0;
    wafer=position=stillFrame=lostGraphics=null;
    const {key,cue,heading,text} = step;
    $('tour-title').textContent=stations[key].nav;
    copy.scrollTop = 0;
    $('tour-retry').hidden=true;
    $('tour-time').replaceChildren(...steps.map((s,i)=>{
      const bar = document.createElement('i');
      bar.style.flexGrow=s.seconds;
      bar.style.setProperty('--done',i<at?'100%':'0%');
      return bar;
    }));
    controls();
    const ready = lab.activate(key,reload);
    const panel = lab.panel();
    if (key==='bridge') panel.selectRole(cue,cases[cue][0]);
    else if (key==='deposition') {
      if (cue==='recipe') panel.baseline();
      else if (cue==='mix') panel.testMix();
      else panel.applyGolden();
      lab.inspect(cue==='mix'?'Gas_Mixing_Manifold_SiH4_N2O':cue==='golden'?'RF_Power_Supply':'Wafer_Film');
    } else if (cue==='pooled'||cue==='later') panel.selectBenchmark(cue);
    else panel.showWafer(waferAt(cue,0));
    dialog.dataset.cue=cue;
    $('tour-heading').textContent=heading;
    $('tour-description').textContent='';
    $('tour-source').textContent='Loading study';
    $('tour-result').replaceChildren();
    $('tour-note').textContent='';
    $('tour-part').textContent=stations[key].title;
    announcement.textContent = stations[key].nav + '. Loading study.';
    await Promise.allSettled([ready,panel.ready]);
    if (generation!==ticket || !dialog.open) return;
    pending=false;
    showEvidence();
    $('tour-description').textContent = hasIssue ? 'Trial data is missing. The four individual predictions still work. Retry here to compare simulated wafers.' : text;
    pose();
    announcement.textContent = [
      stations[key].nav,heading,$('tour-description').textContent,
      ...[...$('tour-result').children].map(group=>group.lastChild.textContent+' '+group.firstChild.textContent),
      $('tour-note').textContent,
    ].join('. ');
    startClock();
  }
  function launch(scope,opener) {
    trigger=opener;
    steps=playlist(scope);
    total=steps.reduce((sum,x)=>sum+x.seconds,0);
    lab.panel().pauseReplay?.();
    stage.inert=true;
    $('tour-stage').append(stage);
    dialog.showModal();
    running=true;
    enter(0,true);
  }
  function leave() {
    if (!trigger) return;
    generation++;
    pause();
    announcement.textContent='';
    lab.release();
    home.insertBefore(stage,$('process-readout'));
    stage.inert=false;
    trigger.focus({preventScroll:true});
    trigger=null;
  }
  $('tour-open').onclick = event=>launch(null,event.currentTarget);
  $('station-play').onclick = event=>launch(lab.current(),event.currentTarget);
  toggle.onclick = ()=>{
    if (running) return pause();
    running=true;
    if (done) enter(0,true);
    else startClock();
  };
  $('tour-retry').onclick = ()=>{pause();toggle.focus();enter(index,true);};
  $('tour-reset').onclick = ()=>{pause();enter(0,true);};
  $('tour-next').onclick = ()=>{pause();enter(index+1);};
  $('tour-prev').onclick = ()=>{pause();enter(index-1);};
  voice.onchange = () => {
    voiceFailed = false;
    controls();
    speak();
  };
  speed.onchange = speak;
  dialog.addEventListener('keydown',event=>{
    if (event.target.matches('select,input') || event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.target===copy) {
      const pos = {Home:0, End:copy.scrollHeight,
        PageUp:copy.scrollTop-copy.clientHeight, PageDown:copy.scrollTop+copy.clientHeight}[event.key];
      if (pos!==undefined) {
        event.preventDefault();
        copy.scrollTop=pos;
        return;
      }
    }
    const key = {ArrowLeft:'tour-prev',ArrowRight:'tour-next'}[event.key];
    if (key) {event.preventDefault();$(key).click();}
  });
  function close() {
    if (dialog.open) dialog.close();
    leave();
  }
  // A native close event is queued. Return the shared stage synchronously so
  // an immediate second launch cannot strand it in a closed dialog.
  dialog.querySelector('.dialog-close').onclick=close;
  dialog.addEventListener('keydown',event=>{if(event.key==='Escape') close();});
  dialog.addEventListener('close',()=>{if(!dialog.open) leave();});
  document.addEventListener('visibilitychange',()=>{if(document.hidden && dialog.open) pause();});
  stage.addEventListener('visualchange',()=>{if(dialog.open && !pending) pose();});
  motion.addEventListener('change',()=>{if(dialog.open && !pending){pause();pose();}});
  return close;
}
