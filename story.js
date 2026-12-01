import {baselineRecipe, goldenRecipe, predictRecipe, trace, leadIn} from './models.js';
import {caseStory, projectFigures, stageNames} from './story-content.js';
import {FILM_WIDTH, FILM_HEIGHT, filmScene, paintFilm} from './film.js';
import {buildBridgeSvg} from './station-panels.js';

const WIDTH = 3840;
const HEIGHT = 2160;
const PREVIEW_SCALE = .5;
const EXPORT_SCALE = 2;
const STEP_COUNT = stageNames.length;
const PREVIEW_RATE = 30;
// A small timing margin lets a 60 Hz display render every other refresh.
const PREVIEW_INTERVAL = 1000 / PREVIEW_RATE - 2;
const EXPORT_RATE = 24;
const STEP_MS = 8500;
const FILM_STEP_MS = [4500,4400,6400,5500,4500];
const MODEL = {x:96, y:514, w:2112, h:984};
const CHART = {x:2254, y:514, w:1490, h:984};

const fill = (ctx, color, x, y, w, h) => { ctx.fillStyle=color; ctx.fillRect(x,y,w,h); };

function type(ctx, value, x, y, size, color='#171320', weight=500) {
  ctx.font = `${weight} ${size}px Inter, system-ui, sans-serif`;
  ctx.fillStyle = color;
  ctx.fillText(value,x,y);
}

function wrap(ctx, text, x, y, width, size, leading, color, weight=500) {
  ctx.font = `${weight} ${size}px Inter, system-ui, sans-serif`;
  let line='';
  for (const word of text.split(/\s+/)) {
    const next = line ? line+' '+word : word;
    if (line && ctx.measureText(next).width > width) {
      type(ctx,line,x,y,size,color,weight);
      y+=leading;
      line=word;
    } else line=next;
  }
  if (line) type(ctx,line,x,y,size,color,weight);
  return y+leading;
}

function contain(ctx, image, x, y, width, height) {
  const ratio = Math.min(width/image.width,height/image.height);
  const w = image.width*ratio, h = image.height*ratio;
  ctx.drawImage(image,x+(width-w)/2,y+(height-h)/2,w,h);
}

function drawPointer(ctx, point, label) {
  const [px,py] = [MODEL.x + MODEL.w*point[0], MODEL.y + MODEL.h*point[1]];
  const left = point[0] > .5;
  const labelY = MODEL.y + (point[1] < .40 ? 762 : 145);
  ctx.font = '650 46px Inter, system-ui, sans-serif';
  const labelWidth = ctx.measureText(label).width+94;
  const labelX = left ? MODEL.x+72 : MODEL.x+MODEL.w-labelWidth-72;
  const near = left ? labelX+labelWidth : labelX;
  ctx.beginPath();
  ctx.moveTo(px,py);
  ctx.lineTo(left ? near+120 : near-120,labelY);
  ctx.lineTo(near,labelY);
  ctx.strokeStyle='#d0b7ff';
  ctx.lineWidth=5;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(px,py,19,0,Math.PI*2);
  ctx.fillStyle='#d0b7ff';
  ctx.fill();
  ctx.strokeStyle='#221b34';
  ctx.lineWidth=5;
  ctx.stroke();
  fill(ctx,'#251b38',labelX,labelY-55,labelWidth,110);
  type(ctx,label,labelX+46,labelY+15,46,'#effff9',650);
}

function drawBarEvidence(ctx, chart) {
  const left = CHART.x+62, track = CHART.w-124;
  let y = CHART.y+290;
  for (const bar of chart.bars) {
    type(ctx,bar.label,left,y,39,'#233637',600);
    type(ctx,bar.val,left,y+51,43,'#4b2a93',750);
    const top = y+74;
    fill(ctx,'#eae3f3',left,top,track,17);
    fill(ctx,'#6a3dd0',left,top,track*bar.pct/100,17);
    if (typeof bar.basePct === 'number') {
      fill(ctx,'#784a20',left+track*bar.basePct/100-3,top-7,6,31);
    }
    y+=143;
  }
  wrap(ctx,chart.caption,left,CHART.y+892,track,31,40,'#5b516b');
}

function drawControlSequence(ctx, items) {
  const x=CHART.x+62, w=CHART.w-124;
  items.forEach((item,i) => {
    const y=CHART.y+268+i*200;
    fill(ctx,'#f0eaf8',x,y,w,144);
    fill(ctx,'#552bb8',x,y,86,144);
    type(ctx,String(i+1),x+28,y+92,46,'#fff',700);
    wrap(ctx,item,x+118,y+87,w-150,45,50,'#171320',650);
    if (i<items.length-1) fill(ctx,'#552bb8',x+40,y+144,6,56);
  });
}

const loadImage = src => new Promise(resolve => {
  if (!src) { resolve(null); return; }
  const image = new Image();
  const finish = result => {
    clearTimeout(deadline);
    image.onload = image.onerror = null;
    resolve(result);
  };
  const deadline = setTimeout(() => finish(null), 5000);
  image.onload = () => finish(image);
  image.onerror = () => finish(null);
  image.src = src;
});

function measureRecipe(amount) {
  const recipe=Object.fromEntries(Object.entries(baselineRecipe).map(([key,start]) =>
    [key,start+(goldenRecipe[key]-start)*amount]));
  return {recipe,responses:predictRecipe(recipe)};
}

function compose(ctx, story, index, progress, model, still, plot, station, scale) {
  const shot=story.frames[index];
  ctx.setTransform(scale,0,0,scale,0,0);
  fill(ctx,'#f8f6fb',0,0,WIDTH,HEIGHT);
  fill(ctx,'#552bb8',96,89,154,9);
  type(ctx,story.context,96,168,45,'#5b516b',650);
  type(ctx,story.title,96,298,92,'#171320',750);
  const title=stageNames[index].toUpperCase();
  type(ctx,title,96,450,47,'#552bb8',750);
  const headlineStart = Math.max(462,96+ctx.measureText(title).width+58);
  type(ctx,shot.title,headlineStart,450,55,'#171320',700);
  fill(ctx,'#181426',MODEL.x,MODEL.y,MODEL.w,MODEL.h);
  if (model) {
    ctx.drawImage(model.canvas,MODEL.x,MODEL.y,MODEL.w,MODEL.h);
    if (model.point) drawPointer(ctx,model.point,shot.point);
  } else if (still) {
    contain(ctx,still,MODEL.x,MODEL.y,MODEL.w,MODEL.h);
    fill(ctx,'#122c34',MODEL.x,MODEL.y+MODEL.h-101,MODEL.w,101);
    type(ctx,'Still view | Inspect: '+shot.point,MODEL.x+40,MODEL.y+MODEL.h-34,42,'#effff9',650);
  } else {
    type(ctx,'Inspect: '+shot.point,MODEL.x+90,MODEL.y+245,60,'#effff9',700);
  }
  const figure=index===STEP_COUNT-1 ? null : story.figures?.[shot.chart];
  const sequence=index===STEP_COUNT-1 ? story.checks : story.controls?.[index];
  fill(ctx,'#ffffff',CHART.x,CHART.y,CHART.w,CHART.h);
  type(ctx,figure ? 'PROJECT REPOSITORY FIGURE' : index===STEP_COUNT-1 ? 'PROPOSED FOLLOW-UP' : sequence ? 'CONTROL SEQUENCE' : 'CASE COMPARISON',CHART.x+62,CHART.y+95,37,'#552bb8',750);
  wrap(ctx,figure?.title ?? (sequence ? ['How the problem develops','What to check','What I did','','How to keep the gain'][index] : story.chart.title),CHART.x+62,CHART.y+160,CHART.w-124,49,57,'#192e2e',700);
  if (figure) {
    if (plot) contain(ctx,plot,CHART.x+40,CHART.y+240,CHART.w-80,480);
    else type(ctx,'Figure available in the project source.',CHART.x+63,CHART.y+425,44,'#233637');
    wrap(ctx,figure.explanation,CHART.x+62,CHART.y+793,CHART.w-124,36,45,'#5b516b');
  } else if (sequence) {
    drawControlSequence(ctx,sequence);
  } else {
    drawBarEvidence(ctx,story.chart);
  }
  const left=96, bottom=1615;
  const explanationY=wrap(ctx,shot.text,left,bottom,3580,58,79,'#171320',550);
  if (station === 'etch' && index === 2) {
    const wafer = 1+Math.floor(progress*7);
    const flow = trace[leadIn+wafer-1].flow.toFixed(2);
    type(ctx,`Affected wafer ${wafer} of 8 shown | Simulated flow: ${flow} standard cubic centimeters per minute`,left,Math.max(explanationY+8,1965),40,'#552bb8',650);
  }
  if (station === 'deposition' && index === 2) {
    const coating = measureRecipe(progress);
    type(ctx,`Modeled coating unevenness at this intermediate setting: ${coating.responses.nu.toFixed(2)}%`,left,Math.max(explanationY+8,1965),40,'#552bb8',650);
  }
  if (index >= 3) {
    [story.before,story.after].forEach((value,i) => {
      const x=left+i*1840;
      fill(ctx,i ? '#efe8fb' : '#ffffff',x,1840,1780,165);
      type(ctx,i ? 'AFTER' : 'BEFORE',x+36,1895,32,'#552bb8',750);
      wrap(ctx,value,x+36,1951,1690,39,45,'#171320',600);
    });
  }
  const span=(WIDTH-left*2)/STEP_COUNT;
  stageNames.forEach((name,i) => {
    const x=left+i*span;
    fill(ctx,i<=index?'#6a3dd0':'#dcd3e9',x,2050,span-24,9);
    type(ctx,name,x,2114,38,i===index?'#552bb8':'#554c62',i===index?750:550);
  });
}

const PHASE = {x:96, y:430, w:1188, h:792, gap:42};
const COMPARE_MS = 6400;
const waitForFonts = () => Promise.race([
  document.fonts.ready,
  new Promise(resolve=>setTimeout(resolve,1500)),
]);

function phaseModel(state, phase, progress, cacheKey) {
  if (!state.live) return null;
  if (cacheKey !== null && state.phaseViews[cacheKey]) return state.phaseViews[cacheKey];
  const shot = state.station === 'deposition'
    ? {...phase, coating:measureRecipe(cacheKey === null ? progress : phase.value)}
    : phase;
  const model = state.live.paintStory(shot,progress,PHASE.w*state.scale,PHASE.h*state.scale);
  if (!model || cacheKey === null) return model;
  const canvas=document.createElement('canvas');
  canvas.width=model.canvas.width;
  canvas.height=model.canvas.height;
  canvas.getContext('2d').drawImage(model.canvas,0,0);
  return state.phaseViews[cacheKey]={canvas,point:model.point};
}

function drawPhase(ctx, state, phase, index, progress) {
  const x=PHASE.x+index*(PHASE.w+PHASE.gap), {y,w,h}=PHASE;
  const work=index===1;
  type(ctx,phase.label.toUpperCase(),x,y-39,50,'#552bb8',750);
  fill(ctx,work?'#231c35':'#171325',x,y,w,h);
  const model=phaseModel(state,phase,work ? progress : 1,work ? null : index);
  if (model) {
    ctx.drawImage(model.canvas,x,y,w,h);
    if (model.point) {
      const [mx,my]=model.point;
      const px=x+w*mx, py=y+h*my;
      const lx=x+46, ly=y+54;
      ctx.beginPath(); ctx.moveTo(px,py); ctx.lineTo(lx+26,ly+39);
      ctx.strokeStyle='#d0b7ff';ctx.lineWidth=5;ctx.stroke();
      ctx.beginPath();ctx.arc(px,py,18,0,Math.PI*2);
      ctx.fillStyle='#d0b7ff';ctx.fill();ctx.strokeStyle='#12263b';ctx.stroke();
      ctx.font='650 38px Inter, system-ui, sans-serif';
      fill(ctx,'#251b38',lx,ly,ctx.measureText(phase.point).width+56,72);
      type(ctx,phase.point,lx+28,ly+48,38,'#ecfff8',650);
    }
  } else if (state.still) {
    contain(ctx,state.still,x,y,w,h);
    fill(ctx,'#251b38',x+35,y+42,w-70,70);
    type(ctx,'Studio reference: '+phase.point,x+58,y+90,35,'#ecfff8',650);
  }
  if (work) {
    const steps=state.story.controls?.[2];
    if (steps) {
      const step=steps[Math.min(steps.length-1,Math.floor(progress*steps.length))];
      fill(ctx,'#251b38',x,y+h-83,w,70);
      type(ctx,step,x+35,y+h-34,32,'#f0fff9',650);
    }
    fill(ctx,'#382957',x,y+h-13,w,13);
    fill(ctx,'#d0b7ff',x,y+h-13,w*progress,13);
  }
  fill(ctx,'#fff',x,y+h,w,378);
  let line=wrap(ctx,phase.title,x+40,y+h+75,w-80,52,59,'#171320',750);
  line=wrap(ctx,phase.text,x+40,line+12,w-80,45,54,'#554c62',500);
  if (state.station==='deposition') {
    const value=measureRecipe(work?progress:phase.value).responses.nu.toFixed(2);
    type(ctx,value+'% modeled thickness unevenness',x+40,Math.max(line+9,y+h+332),37,'#552bb8',700);
  } else if (state.station==='etch' && work) {
    const wafer=1+Math.floor(progress*7);
    type(ctx,'Simulated trace | Affected wafer '+wafer+' of 8 shown',x+40,Math.max(line+9,y+h+332),37,'#552bb8',700);
  }
  return Boolean(model);
}

function composeComparison(ctx,state,progress) {
  ctx.setTransform(state.scale,0,0,state.scale,0,0);
  fill(ctx,'#f8f6fb',0,0,WIDTH,HEIGHT);
  fill(ctx,'#552bb8',96,78,154,9);
  type(ctx,state.story.context,96,152,45,'#5b516b',650);
  type(ctx,state.story.title,96,265,88,'#171320',750);
  const drawn=state.story.comparison.phases.map((phase,index)=>drawPhase(ctx,state,phase,index,progress));
  fill(ctx,'#ede7f6',96,1640,3648,430);
  type(ctx,'KEEP IT WORKING',136,1712,37,'#552bb8',750);
  state.story.checks.forEach((check,i) => {
    const x=136+i*1216;
    wrap(ctx,check,x,1794,1100,44,54,'#171320',600);
  });
  wrap(ctx,state.story.comparison.detail,136,2007,3500,34,43,'#554c62',500);
  return drawn.every(Boolean);
}

function resultEvidence(story) {
  const figure=story.figures?.[story.frames[3].chart];
  if (figure) return `<p><a href="${figure.src}" target="_blank" rel="noopener">Open the result chart</a>. ${figure.explanation}</p>`;
  return buildBridgeSvg(story.chart);
}

export function addProjectFigures(station, host) {
  const figures=projectFigures[station];
  if (!figures) return;
  const library=document.createElement('section');
  library.className='project-figures';
  library.setAttribute('aria-label','Project charts');
  library.innerHTML=`<h2>Project charts</h2>${figures.map((figure,i) =>
    `<details ${i===0?'open':''}><summary>${figure.title}</summary>
      <figure><a href="${figure.src}" target="_blank" rel="noopener" aria-label="Open full-size figure: ${figure.title}"><img loading="lazy" src="${figure.src}" alt="${figure.title}"></a>
      <figcaption>${figure.explanation} <a href="${figure.source}" target="_blank" rel="noopener">Original GitHub figure</a></figcaption></figure></details>`
  ).join('')}`;
  host.append(library);
}

function saveBlob(blob,name) {
  const url=URL.createObjectURL(blob);
  const link=document.createElement('a');
  link.href=url;
  link.download=name;
  link.click();
  setTimeout(()=>URL.revokeObjectURL(url),60_000);
}

function clipHasDimensions(blob,width,height) {
  return new Promise(resolve => {
    const video=document.createElement('video');
    const url=URL.createObjectURL(blob);
    const finish = valid => {
      clearTimeout(timeout);
      video.onloadedmetadata=null;
      video.onerror=null;
      video.removeAttribute('src');
      video.load();
      URL.revokeObjectURL(url);
      resolve(valid);
    };
    const timeout=setTimeout(()=>finish(false),10_000);
    video.preload='metadata';
    video.onloadedmetadata=()=>finish(video.videoWidth===width && video.videoHeight===height);
    video.onerror=()=>finish(false);
    video.src=url;
  });
}

export function mountStories({engine,current,onOpen}) {
  const find = id => document.getElementById(id);
  const dialog=find('story-dialog'), canvas=find('story-canvas'), ctx=canvas.getContext('2d',{alpha:false});
  canvas.hidden=!ctx;
  dialog.classList.toggle('text-only',!ctx);
  const play=find('story-play'), save=find('story-save'), status=find('story-status');
  const record=find('story-record'), record4k=find('story-record-4k');
  const compare=find('story-compare'), scrub=find('story-scrub'), progressControl=find('story-progress');
  const filmButton=find('story-film'), evidence=find('story-evidence');
  const buttons=dialog.querySelector('.story-stages');
  const prefersStill=matchMedia('(prefers-reduced-motion: reduce)');
  const supported = type => globalThis.MediaRecorder && canvas.captureStream && MediaRecorder.isTypeSupported(type);
  const type4k = ['video/webm;codecs=vp8','video/webm'].find(supported);
  const canEncode = typeof VideoEncoder==='function';
  record.hidden=!canEncode;
  record4k.hidden=!canEncode && !type4k;
  let state=null;
  let animation=0;
  let recording=null;
  let exporting=null;
  buttons.innerHTML=stageNames.map((name,i)=>
    `<button type="button" data-story-index="${i}" aria-pressed="false">${name}</button>`).join('');

  function paint(progress=1) {
    state.frameProgress=progress;
    if (!ctx) return;
    const {story,station,index,live,still,plots,scale}=state;
    const shot=story.frames[index];
    const motion=prefersStill.matches ? 1 : progress;
    const pose={...shot};
    if (station==='deposition') pose.coating=measureRecipe(index===2?motion:shot.value);
    if (state.film) {
      pose.film=index===1 || (index===2 && station==='bridge' && state.role==='vindeep')
        ? 'detail' : index===2 ? 'cutaway' : 'wide';
      if (pose.film==='wide') pose.spread=index===3 ? .12 : .04;
    }
    const size=state.film ? filmScene : MODEL;
    const model=live?.paintStory(pose,motion,size.w*scale,size.h*scale);
    state.renderedLive=Boolean(model);
    if (state.film) {
      let actionCue;
      if (index===2) {
        if (station==='etch') actionCue='Simulated replay | affected wafer '+(1+Math.floor(motion*7))+' of 8';
        else if (station==='deposition') actionCue=pose.coating.responses.nu.toFixed(2)+'% modeled thickness unevenness';
        else {
          const steps=story.controls[2];
          actionCue=steps[Math.min(steps.length-1,Math.floor(motion*steps.length))];
        }
      }
      paintFilm(ctx,{story,index,progress,model,still,actionCue},scale);
    }
    else compose(ctx,story,index,progress,model,still,plots[shot.chart],station,scale);
    if (recording?.resize) recording.resize();
  }

  function setFormat(portrait) {
    state.film=portrait;
    dialog.classList.toggle('portrait',portrait);
    filmButton.setAttribute('aria-pressed',String(portrait));
    const w=(portrait?FILM_WIDTH:WIDTH)*state.scale, h=(portrait?FILM_HEIGHT:HEIGHT)*state.scale;
    if (canvas.width!==w || canvas.height!==h) {
      canvas.width=w;
      canvas.height=h;
    }
  }

  function clearPhaseViews(selection) {
    for (const view of selection.phaseViews) {
      if (view) view.canvas.width=view.canvas.height=0;
    }
    selection.phaseViews=[];
  }

  function renderAt(scale) {
    if (state.scale===scale) return;
    clearPhaseViews(state);
    state.scale=scale;
    setFormat(state.film);
    if (state.compare) paintComparison(state.progress);
    else paint(state.frameProgress);
  }

  function updateAvailability() {
    status.textContent=!ctx ? 'Follow the written explanation and evidence links.'
      : state.renderedLive
      ? 'Live model preview. Full-resolution exports are available below.'
      : state.still ? 'Studio still and written explanation. Live motion requires browser graphics.'
        : 'The studio image is unavailable. Follow the written explanation and evidence links.';
    locked(false);
  }

  function comparisonView(progress) {
    setFormat(false);
    state.compare=true;
    compare.setAttribute('aria-pressed','true');
    progressControl.hidden=false;
    for (const button of buttons.children) button.setAttribute('aria-pressed','false');
    find('story-transcript').innerHTML=`<h3>Compare the three phases</h3>
      <dl class="story-phase-transcript">${state.story.comparison.phases.map(phase =>
        `<div><dt>${phase.label}</dt><dd><strong>${phase.title}.</strong> ${phase.text}</dd></div>`).join('')}</dl>
      <p>${state.story.comparison.detail}</p>
      ${resultEvidence(state.story)}
      <h3>Keep it working</h3><ul>${state.story.checks.map(check=>`<li>${check}</li>`).join('')}</ul>`;
    play.textContent='Replay action';
    paintComparison(progress);
  }

  function frameAt(elapsed, timings, startAt=0) {
    let index=startAt;
    while (index<STEP_COUNT-1 && elapsed>=timings[index]) {
      elapsed-=timings[index];
      index++;
    }
    const progress=Math.min(1,elapsed/timings[index]);
    return {index, progress, done:index===STEP_COUNT-1 && progress===1};
  }

  function paintComparison(progress) {
    state.progress=progress;
    scrub.value=Math.round(progress*100);
    scrub.setAttribute('aria-valuetext',scrub.value+'% of the illustrated action');
    state.renderedLive=Boolean(ctx && composeComparison(ctx,state,progress));
    if (recording?.resize) recording.resize();
  }

  function go(index, progress=1) {
    state.compare=false;
    compare.setAttribute('aria-pressed','false');
    progressControl.hidden=true;
    state.index=index;
    for (const button of buttons.children) button.setAttribute('aria-pressed',String(Number(button.dataset.storyIndex)===index));
    const shot=state.story.frames[index];
    const fig=index===STEP_COUNT-1 ? null : state.story.figures?.[shot.chart];
    const sequence=index===STEP_COUNT-1 ? state.story.checks : state.story.controls?.[index];
    const description=find('story-transcript');
    const filmResult=state.film && index===3;
    const context=filmResult ? '' : fig ? ` ${fig.explanation} <a href="${fig.src}" target="_blank" rel="noopener">Read the full-size figure</a>.`
      : ` ${sequence ? sequence.join(". ")+".":state.story.chart.caption}`;
    description.innerHTML=`<h3>${stageNames[index]} | ${shot.title}</h3><p>${shot.text}</p>
      <p><strong>Focus:</strong> ${shot.point}.${context}</p>`;
    if (index>=3) {
      description.insertAdjacentHTML('beforeend',`<p><strong>Before:</strong> ${state.story.before} <strong>After:</strong> ${state.story.after}</p>`);
    }
    if (filmResult) {
      description.insertAdjacentHTML('beforeend',`<p><strong>${state.story.film.result}.</strong> ${state.story.film.outcome}</p>${resultEvidence(state.story)}`);
    }
    paint(progress);
  }

  function stopPlayback() {
    cancelAnimationFrame(animation);
    animation=0;
    play.textContent=state?.compare ? 'Replay action' : state?.film ? 'Play film' : 'Play sequence';
  }

  function locked(value) {
    play.disabled=value;
    compare.disabled=value;
    filmButton.disabled=value;
    scrub.disabled=value;
    save.disabled=value || !ctx;
    record.disabled=value || !state?.renderedLive;
    record4k.disabled=record.disabled;
    for (const button of buttons.children) button.disabled=value;
    for (const button of evidence.querySelectorAll('button')) button.disabled=value;
  }

  function endRecording(complete) {
    if (!recording) return;
    recording.complete=complete;
    if (recording.recorder.state!=='inactive') recording.recorder.stop();
  }

  function animate(startAt) {
    stopPlayback();
    const timings=state.film ? FILM_STEP_MS : stageNames.map(()=>STEP_MS);
    let start=0,last=0;
    go(startAt,0);
    play.textContent=state.film?'Pause film':'Pause sequence';
    function tick(now) {
      if (!state) return;
      start ||= now;
      const {index,progress,done}=frameAt(now-start,timings,startAt);
      if (now-last>=PREVIEW_INTERVAL || index!==state.index || done) {
        last=now;
        if (index!==state.index) go(index,progress); else paint(progress);
      }
      if (done) {
        stopPlayback();
        endRecording(true);
        return;
      }
      animation=requestAnimationFrame(tick);
    }
    animation=requestAnimationFrame(tick);
  }

  function replayComparison() {
    stopPlayback();
    paintComparison(0);
    play.textContent='Pause action';
    let start=0, last=0;
    function tick(now) {
      if (!state) return;
      start ||= now;
      const progress=Math.min(1,(now-start)/COMPARE_MS);
      if (now-last>=PREVIEW_INTERVAL || progress===1) {
        last=now;
        paintComparison(progress);
      }
      if (progress===1) {
        stopPlayback();
        endRecording(true);
        return;
      }
      animation=requestAnimationFrame(tick);
    }
    animation=requestAnimationFrame(tick);
  }

  async function openStory(comparisonFirst = false) {
    onOpen();
    const selection=current();
    const story=caseStory(selection.station,selection.role);
    const previewScale=innerWidth>=1600 ? 1 : innerWidth>=961 ? .75 : PREVIEW_SCALE;
    const showing={...selection,story,index:0,live:null,still:null,plots:[],phaseViews:[],scale:previewScale,previewScale};
    state=showing;
    const live=engine();
    if (ctx && live?.beginStory()) showing.live=live;
    find('story-title').textContent=story.title;
    evidence.open=false;
    evidence.querySelector('ol').innerHTML=story.film.evidence.map(([index,detail])=>
      `<li>${detail} <button type="button" data-evidence-stage="${index}">Show ${stageNames[index].toLowerCase()}</button></li>`).join('');
    status.textContent='Preparing the figures and model…';
    locked(true);
    dialog.showModal();
    setFormat(true);
    go(0);
    const prepared=ctx ? await Promise.all([
      loadImage(selection.still()),
      ...(story.figures ?? []).map(fig=>loadImage(fig.src)),
      waitForFonts(),
    ]) : [];
    if (state!==showing) return;
    showing.still=prepared[0];
    showing.plots=prepared.slice(1,-1);
    if (ctx && !showing.live && live?.beginStory()) showing.live=live;
    if (comparisonFirst) {
      comparisonView(0.5);
    } else {
      go(0,0);
      play.textContent='Play film';
    }
    updateAvailability();
  }
  find('story-open').onclick=() => openStory(false);
  const compareOpen=find('compare-open');
  if (compareOpen) compareOpen.onclick=() => openStory(true);
  dialog.addEventListener('close',() => {
    stopPlayback();
    endRecording(false);
    exporting?.abort();
    state?.live?.endStory();
    if (state) clearPhaseViews(state);
    state=null;
  });
  buttons.addEventListener('click',event => {
    const button=event.target.closest('[data-story-index]');
    if (!button || !state) return;
    stopPlayback();
    go(Number(button.dataset.storyIndex));
    play.textContent=state.film?'Play film':'Play sequence';
  });
  evidence.onclick=event=>{
    const button=event.target.closest('[data-evidence-stage]');
    if (state && button) {
      stopPlayback();
      setFormat(true);
      go(Number(button.dataset.evidenceStage));
      updateAvailability();
      buttons.querySelector('[aria-pressed=true]').focus();
    }
  };
  filmButton.onclick=()=>{
    if (!state) return;
    stopPlayback();
    setFormat(true);
    go(0,0);
    play.textContent='Play film';
    updateAvailability();
  };
  compare.onclick=() => {
    if (!state) return;
    stopPlayback();
    comparisonView(state.progress ?? .5);
    updateAvailability();
  };
  scrub.oninput=() => {
    if (!state?.compare) return;
    stopPlayback();
    paintComparison(Number(scrub.value)/100);
  };
  play.onclick=() => {
    if (!state) return;
    if (animation) stopPlayback();
    else if (state.compare) replayComparison();
    else animate(state.index===STEP_COUNT-1 ? 0 : state.index);
  };
  save.onclick=() => {
    if (!state) return;
    stopPlayback();
    const selection=state;
    const name=selection.station==='bridge' ? selection.role : selection.station;
    const stage=selection.compare ? 'before-in-progress-after' : stageNames[selection.index].toLowerCase().replaceAll(' ','-');
    locked(true);
    status.textContent='Preparing the full-resolution frame…';
    function finish(blob) {
      if (blob) saveBlob(blob,filename);
      if (state===selection) {
        locked(false);
        status.textContent=blob ? '8K frame saved.' : 'This browser could not save the full-size frame.';
      }
    }
    let filename;
    try {
      renderAt(EXPORT_SCALE);
      filename=`${name}-${stage}-${canvas.width}x${canvas.height}.png`;
      canvas.toBlob(finish);
    } catch {
      finish(null);
    } finally {
      renderAt(selection.previewScale);
    }
  };
  function clipName(selection,width,height) {
    const name=selection.station==='bridge' ? selection.role : selection.station;
    return name+(selection.compare ? '-comparison-' : selection.film ? '-process-film-' : '-')+width+'x'+height+'.webm';
  }

  function recordClip() {
    if (!state?.renderedLive || !type4k || recording || exporting) return;
    const target=document.createElement('canvas');
    target.width=state.film ? FILM_WIDTH : WIDTH;
    target.height=state.film ? FILM_HEIGHT : HEIGHT;
    const chunks=[];
    let recorder, stream;
    try {
      renderAt(1);
      stream=target.captureStream(PREVIEW_RATE);
      recorder=new MediaRecorder(stream,{mimeType:type4k,videoBitsPerSecond:18_000_000});
      recorder.start();
    } catch {
      stream?.getTracks().forEach(track=>track.stop());
      renderAt(state.previewScale);
      status.textContent='This browser could not start the recording. The 8K still is still available.';
      return;
    }
    const selection=state;
    const filename=clipName(selection,target.width,target.height);
    const rescaleContext=target.getContext('2d',{alpha:false});
    const session={recorder,complete:false,failed:false,
      resize: rescaleContext ? () => rescaleContext.drawImage(canvas,0,0,target.width,target.height) : null};
    recording=session;
    locked(true);
    recorder.ondataavailable=event=>{if(event.data.size)chunks.push(event.data);};
    recorder.onstop=async () => {
      stream.getTracks().forEach(track=>track.stop());
      const blob=session.complete && chunks.length ? new Blob(chunks,{type:'video/webm'}) : null;
      const correctSize=blob && await clipHasDimensions(blob,target.width,target.height);
      const saved=correctSize && state===selection;
      if (saved) saveBlob(blob,filename);
      recording=null;
      if (state===selection) {
        renderAt(selection.previewScale);
        locked(false);
        status.textContent=saved ? '4K clip saved.'
          : (session.failed || blob) ? 'This browser could not encode the recording. The 8K still is available.' : 'No clip was saved.';
      }
    };
    recorder.onerror=() => {session.failed=true;stopPlayback();endRecording(false);};
    status.textContent='Recording a silent 4K clip.';
    if (selection.compare) replayComparison(); else animate(0);
  }
  async function exportClip(scale) {
    if (!state?.renderedLive || recording || exporting) return;
    stopPlayback();
    const selection=state;
    const is8K=scale===EXPORT_SCALE;
    const format=is8K ? '8K' : '4K';
    const signalController=new AbortController();
    exporting=signalController;
    locked(true);
    status.textContent=`Preparing the ${format} video encoder…`;
    let output;
    try {
      const {Output, BufferTarget, WebMOutputFormat, CanvasSource}=await import('./vendor/mediabunny.min.mjs');
      signalController.signal.throwIfAborted();
      renderAt(scale);
      const {width,height}=canvas;
      output=new Output({format:new WebMOutputFormat(),target:new BufferTarget()});
      const source=new CanvasSource(canvas,{codec:'vp9',bitrate:is8K ? 56_000_000 : 18_000_000,latencyMode:'quality',keyFrameInterval:2});
      output.addVideoTrack(source,{frameRate:EXPORT_RATE});
      await output.start();
      const timings=selection.film ? FILM_STEP_MS : stageNames.map(()=>STEP_MS);
      const duration=selection.compare ? COMPARE_MS : timings.reduce((sum,value)=>sum+value,0);
      const frames=Math.ceil(duration*EXPORT_RATE/1000);
      for (let i=0;i<frames;i++) {
        signalController.signal.throwIfAborted();
        const time=i/EXPORT_RATE;
        if (selection.compare) paintComparison(i/(frames-1));
        else {
          const {index,progress}=frameAt(time*1000,timings);
          if (index!==state.index) go(index,progress); else paint(progress);
        }
        if (!state.renderedLive) throw new Error('Live model lost');
        await source.add(time,1/EXPORT_RATE);
        if (i%12===0) {
          status.textContent=`Rendering ${format} at ${EXPORT_RATE} frames per second · ${Math.round(i/frames*100)}%`;
          await new Promise(resolve=>setTimeout(resolve,0));
        }
      }
      source.close();
      await output.finalize();
      signalController.signal.throwIfAborted();
      const blob=new Blob([output.target.buffer],{type:'video/webm'});
      if (!await clipHasDimensions(blob,width,height)) throw new Error('Unexpected dimensions');
      if (state===selection) {
        saveBlob(blob,clipName(selection,width,height));
        status.textContent=is8K ? `8K clip saved at ${EXPORT_RATE} frames per second.` : '4K clip saved.';
      }
    } catch {
      if (output && output.state!=='finalized' && output.state!=='canceled') await output.cancel().catch(()=>{});
      if (state===selection) status.textContent=is8K
        ? 'This browser could not encode 8K video. Try a 4K recording or save an 8K still.'
        : 'This browser could not encode the recording. The 8K still is available.';
    } finally {
      exporting=null;
      if (state===selection) {
        renderAt(selection.previewScale);
        locked(false);
      }
    }
  }
  record.onclick=()=>exportClip(EXPORT_SCALE);
  record4k.onclick=()=>canEncode ? exportClip(1) : recordClip();
}
