export const FILM_WIDTH = 2160;
export const FILM_HEIGHT = 3840;
const scene = {x:0,y:730,w:FILM_WIDTH,h:1980};
const left = 118;
const ink = '#11101a';
const muted = '#554c62';
const violet = '#552bb8';
const light = '#fffaff';

const rect = (ctx,color,x,y,w,h) => {
  ctx.fillStyle=color;
  ctx.fillRect(x,y,w,h);
};

function text(ctx,value,x,y,size,color,weight=600) {
  ctx.fillStyle=color;
  ctx.font=weight+' '+size+'px Inter, system-ui, sans-serif';
  ctx.fillText(value,x,y);
}

function paragraph(ctx,value,x,y,width,size,leading,color,weight=600) {
  ctx.font=weight+' '+size+'px Inter, system-ui, sans-serif';
  let line='';
  for (const word of value.split(/\s+/)) {
    const next=line ? line+' '+word : word;
    if (line && ctx.measureText(next).width>width) {
      text(ctx,line,x,y,size,color,weight);
      y+=leading;
      line=word;
    } else line=next;
  }
  if (line) text(ctx,line,x,y,size,color,weight);
  return y+leading;
}

const labels=['Before','What to check','In progress','After','Keep it working'];

export function paintFilm(ctx,{story,index,progress,model,still,actionCue},scale) {
  const frame=story.frames[index];
  const film=story.film;
  const color=index<2?'#ffbf91':'#d0b7ff';
  ctx.setTransform(scale,0,0,scale,0,0);
  rect(ctx,'#f8f6fb',0,0,FILM_WIDTH,FILM_HEIGHT);
  const ribbon=ctx.createLinearGradient(left,0,FILM_WIDTH-left,0);
  ribbon.addColorStop(0,'#6738db');
  ribbon.addColorStop(.58,'#ae49cb');
  ribbon.addColorStop(1,'#f3814e');
  rect(ctx,ribbon,left,107,310,15);
  text(ctx,story.context,left,238,54,muted,650);
  paragraph(ctx,index===0?film.hook:frame.title,left,383,FILM_WIDTH-left*2,106,112,ink,760);
  const gradient=ctx.createRadialGradient(1080,1560,10,1080,1560,1400);
  gradient.addColorStop(0,'#372c52');
  gradient.addColorStop(.65,'#1d182c');
  gradient.addColorStop(1,'#0d0c15');
  rect(ctx,gradient,scene.x,scene.y,scene.w,scene.h);
  if (model) {
    ctx.drawImage(model.canvas,scene.x,scene.y,scene.w,scene.h);
  } else if (still) {
    const ratio=Math.min(scene.w/still.width,scene.h/still.height);
    const w=still.width*ratio,h=still.height*ratio;
    ctx.drawImage(still,(scene.w-w)/2,scene.y+(scene.h-h)/2,w,h);
  }
  text(ctx,labels[index].toUpperCase(),left,scene.y+135,58,color,760);
  const labelY=scene.y+scene.h-165;
  if (model?.point) {
    const [x,y]=[model.point[0]*scene.w,scene.y+model.point[1]*scene.h];
    ctx.beginPath();
    ctx.moveTo(x,y);
    ctx.lineTo(Math.min(Math.max(x,590),scene.w-145),labelY-98);
    ctx.lineTo(left,labelY-98);
    ctx.lineJoin='round';
    ctx.strokeStyle=color;
    ctx.lineWidth=6;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x,y,24,0,Math.PI*2);
    ctx.fillStyle='#15101e';
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x,y,9,0,Math.PI*2);
    ctx.fillStyle=color;
    ctx.fill();
    if (index===2) {
      ctx.beginPath();
      ctx.arc(x,y,35+27*progress,0,Math.PI*2);
      ctx.globalAlpha=.55-.28*progress;
      ctx.stroke();
      ctx.globalAlpha=1;
    }
  }
  const focus = model ? frame.point : 'Studio still | '+frame.point;
  ctx.font='650 63px Inter, system-ui, sans-serif';
  rect(ctx,'#15101e',left,labelY-60,Math.min(ctx.measureText(focus).width+90,scene.w-left*2),100);
  text(ctx,focus,left+42,labelY+10,63,light,650);
  if (index===3) {
    const next=paragraph(ctx,film.result,left,2925,FILM_WIDTH-left*2,123,127,violet,800);
    paragraph(ctx,film.outcome,left,next+42,FILM_WIDTH-left*2,64,79,muted,570);
  } else if (index===4) {
    story.checks.forEach((check,i)=>{
      const y=2842+i*235;
      const [when,what]=check.split(' | ');
      rect(ctx,'#eee7f6',left,y,FILM_WIDTH-2*left,197);
      text(ctx,when ?? '',left+39,y+63,56,violet,750);
      paragraph(ctx,what ?? check,left+39,y+135,FILM_WIDTH-2*left-78,56,63,ink);
    });
  } else {
    const caption = index===2?film.action:frame.text;
    paragraph(ctx,caption,left,2930,FILM_WIDTH-left*2,index===2?82:73,index===2?98:87,ink,570);
    if (index===2 && actionCue) {
      rect(ctx,'#eae0f7',left,3422,FILM_WIDTH-left*2,115);
      text(ctx,actionCue,left+36,3494,55,violet,690);
    }
  }
  const width=(FILM_WIDTH-2*left)/labels.length;
  labels.forEach((label,i) => {
    const x=left+i*width;
    rect(ctx,'#ded8eb',x,3653,width-20,12);
    if (i<=index) rect(ctx,violet,x,3653,(width-20)*(i===index?progress:1),12);
    text(ctx,label,x,3736,43,i===index?violet:muted,i===index?750:570);
  });
}

export const filmScene = scene;
