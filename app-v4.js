'use strict';
/* Jalali Editor v4 — photo, video, voice. All on-device, no backend. */
function $(id){return document.getElementById(id);}
function clamp(v,a,b){return Math.max(a,Math.min(b,v));}
function fmt(s){if(!isFinite(s))s=0;return s.toFixed(1)+'s';}
var toastTimer=null;
function toast(msg){var t=$('toast');t.textContent=msg;t.classList.remove('hidden');clearTimeout(toastTimer);toastTimer=setTimeout(function(){t.classList.add('hidden');},3400);}
function downloadBlob(blob,name){var a=document.createElement('a');var url=URL.createObjectURL(blob);a.href=url;a.download=name;document.body.appendChild(a);a.click();setTimeout(function(){URL.revokeObjectURL(url);a.remove();},800);}
function remember(kind,name){
  try{
    var list=JSON.parse(localStorage.getItem('jalali-editor-recent')||'[]');
    list.unshift({kind:kind,name:name,when:new Date().toISOString()});
    localStorage.setItem('jalali-editor-recent',JSON.stringify(list.slice(0,8)));
    renderRecent();
  }catch(e){/* storage blocked: app still works */}
}
function renderRecent(){
  var list=[];try{list=JSON.parse(localStorage.getItem('jalali-editor-recent')||'[]');}catch(e){}
  var ul=$('recentList');ul.innerHTML='';
  $('recentNote').style.display=list.length?'none':'block';
  list.forEach(function(r){
    var li=document.createElement('li');
    var d=new Date(r.when);
    li.textContent=r.kind+': '+r.name+' — '+d.toLocaleDateString()+' '+d.toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'});
    ul.appendChild(li);
  });
}

/* ---------- navigation ---------- */
var currentScreen='home';
function showScreen(name){
  currentScreen=name;
  ['home','settings','photo','video','voice'].forEach(function(s){$('screen-'+s).classList.toggle('active',s===name);});
  $('backBtn').classList.toggle('hidden',name==='home');
  $('settingsBtn').classList.toggle('hidden',name!=='home');
  document.body.classList.toggle('editing',name!=='home'&&name!=='settings');
  var home=$('screen-home');if(home&&name==='home')home.scrollTop=0;
}
document.querySelectorAll('[data-open]').forEach(function(b){b.addEventListener('click',function(){showScreen(b.getAttribute('data-open'));});});
$('backBtn').addEventListener('click',function(){showScreen('home');});
$('settingsBtn').addEventListener('click',function(){renderRecent();showScreen('settings');});
$('clearRecentBtn').addEventListener('click',function(){try{localStorage.removeItem('jalali-editor-recent');}catch(e){}renderRecent();toast('Recent projects cleared 🗑️');});
document.querySelectorAll('.tabbar').forEach(function(nav){
  nav.querySelectorAll('.tab').forEach(function(tab){
    tab.addEventListener('click',function(){
      nav.querySelectorAll('.tab').forEach(function(t){t.classList.remove('active');});
      tab.classList.add('active');
      var scope=nav.parentElement;
      scope.querySelectorAll('.tab-panel').forEach(function(p){p.classList.toggle('active',p.id===tab.getAttribute('data-panel'));});
      if(tab.getAttribute('data-panel')!=='p-draw')setBrush(false);
    });
  });
});
function chipGroup(id,attr,cb){
  var box=$(id);if(!box)return;
  box.querySelectorAll('.chip').forEach(function(c){
    c.addEventListener('click',function(){
      box.querySelectorAll('.chip').forEach(function(x){x.classList.remove('active');});
      c.classList.add('active');cb(c.getAttribute(attr),c);
    });
  });
}

/* ---------- shared filters ---------- */
var FILTER_DEFS=[
  {key:'brightness',label:'Brightness',min:0,max:200,def:100,unit:'%'},
  {key:'contrast',label:'Contrast',min:0,max:200,def:100,unit:'%'},
  {key:'saturate',label:'Colour',min:0,max:250,def:100,unit:'%'},
  {key:'hue',label:'Hue',min:0,max:360,def:0,unit:'°'},
  {key:'blur',label:'Blur',min:0,max:12,def:0,unit:'px'},
  {key:'sepia',label:'Sepia',min:0,max:100,def:0,unit:'%'},
  {key:'grayscale',label:'B & W',min:0,max:100,def:0,unit:'%'}
];
var PRESETS=[
  {name:'Original',v:{}},
  {name:'Vivid',v:{saturate:160,contrast:115,brightness:105}},
  {name:'Warm',v:{sepia:35,saturate:130,brightness:106}},
  {name:'Cool',v:{hue:15,saturate:115,brightness:102,contrast:108}},
  {name:'Mono',v:{grayscale:100,contrast:120}},
  {name:'Vintage',v:{sepia:60,contrast:90,brightness:108,saturate:80}},
  {name:'Drama',v:{contrast:145,saturate:120,brightness:94}},
  {name:'Soft',v:{brightness:112,contrast:88,saturate:90,blur:1}}
];
function defaultFilters(){var o={};FILTER_DEFS.forEach(function(d){o[d.key]=d.def;});return o;}
function filterCSS(f){
  return 'brightness('+f.brightness+'%) contrast('+f.contrast+'%) saturate('+f.saturate+'%) hue-rotate('+f.hue+'deg) blur('+f.blur+'px) sepia('+f.sepia+'%) grayscale('+f.grayscale+'%)';
}
function buildFilterUI(slidersId,presetsId,state,onChange,onBeforeChange){
  var box=$(slidersId);var inputs={};
  FILTER_DEFS.forEach(function(d){
    var row=document.createElement('label');row.className='slider-row';
    row.innerHTML='<span>'+d.label+'</span>';
    var input=document.createElement('input');input.type='range';input.min=d.min;input.max=d.max;input.value=d.def;
    input.setAttribute('aria-label',d.label);
    var val=document.createElement('b');val.textContent=d.def+d.unit;
    if(onBeforeChange){input.addEventListener('pointerdown',onBeforeChange);input.addEventListener('focus',onBeforeChange);}
    input.addEventListener('input',function(){state[d.key]=Number(input.value);val.textContent=input.value+d.unit;onChange();});
    row.appendChild(input);row.appendChild(val);box.appendChild(row);
    inputs[d.key]={input:input,val:val,def:d};
  });
  var pbox=$(presetsId);
  PRESETS.forEach(function(p,i){
    var b=document.createElement('button');b.className='filter-thumb'+(i===0?' active':'');
    var freshThumb=defaultFilters();Object.keys(p.v).forEach(function(k){freshThumb[k]=p.v[k];});
    b.innerHTML='<span class="thumb-img" style="filter:'+filterCSS(freshThumb)+'"></span><span class="thumb-name">'+p.name+'</span>';
    b.addEventListener('click',function(){
      if(onBeforeChange)onBeforeChange();
      pbox.querySelectorAll('.filter-thumb').forEach(function(x){x.classList.remove('active');});
      b.classList.add('active');
      var fresh=defaultFilters();
      Object.keys(p.v).forEach(function(k){fresh[k]=p.v[k];});
      Object.keys(fresh).forEach(function(k){state[k]=fresh[k];});
      sync();onChange();
    });
    pbox.appendChild(b);
  });
  function sync(){
    FILTER_DEFS.forEach(function(d){
      inputs[d.key].input.value=state[d.key];
      inputs[d.key].val.textContent=state[d.key]+d.unit;
    });
  }
  return {sync:sync};
}

/* ================= PHOTO ================= */
var photo={
  img:null,name:'photo',filters:defaultFilters(),rotation:0,flip:false,
  crop:'free',frame:'none',frameSize:24,texts:[],stickers:[],strokes:[],
  brushOn:false,undoStack:[]
};
var photoCanvas=$('photoCanvas'),pctx=photoCanvas.getContext('2d');
var photoFilterUI=buildFilterUI('photoSliders','photoPresets',photo.filters,function(){drawPhoto();},function(){if(photo.img)pushUndo();});
function photoSnapshot(){
  return JSON.stringify({filters:photo.filters,rotation:photo.rotation,flip:photo.flip,crop:photo.crop,
    frame:photo.frame,frameSize:photo.frameSize,texts:photo.texts,stickers:photo.stickers,strokes:photo.strokes});
}
function pushUndo(){photo.undoStack.push(photoSnapshot());if(photo.undoStack.length>40)photo.undoStack.shift();}
function restorePhoto(json){
  var s=JSON.parse(json);
  photo.filters=s.filters;photo.rotation=s.rotation;photo.flip=s.flip;photo.crop=s.crop;
  photo.frame=s.frame;photo.frameSize=s.frameSize;photo.texts=s.texts;photo.stickers=s.stickers;photo.strokes=s.strokes;
  photoFilterUI.sync();syncPhotoChips();drawPhoto();
}
function syncPhotoChips(){
  document.querySelectorAll('#cropChips .chip').forEach(function(c){c.classList.toggle('active',c.getAttribute('data-crop')===photo.crop);});
  document.querySelectorAll('#frameChips .chip').forEach(function(c){c.classList.toggle('active',c.getAttribute('data-frame')===photo.frame);});
  $('frameSize').value=photo.frameSize;$('frameSizeVal').textContent=photo.frameSize;
}
function cropRect(w,h,ratio){
  if(ratio==='free')return{x:0,y:0,w:w,h:h};
  var parts=ratio.split(':');var target=Number(parts[0])/Number(parts[1]);
  var cw=w,ch=w/target;
  if(ch>h){ch=h;cw=h*target;}
  return{x:(w-cw)/2,y:(h-ch)/2,w:cw,h:ch};
}
function drawPhoto(){
  if(!photo.img){pctx.clearRect(0,0,photoCanvas.width,photoCanvas.height);return;}
  var iw=photo.img.naturalWidth||photo.img.width,ih=photo.img.naturalHeight||photo.img.height;
  var rotated=(photo.rotation%180!==0);
  var srcW=rotated?ih:iw,srcH=rotated?iw:ih;
  var cr=cropRect(srcW,srcH,photo.crop);
  var scale=Math.min(1,1600/Math.max(cr.w,cr.h));
  var W=Math.max(2,Math.round(cr.w*scale)),H=Math.max(2,Math.round(cr.h*scale));
  if(photoCanvas.width!==W||photoCanvas.height!==H){photoCanvas.width=W;photoCanvas.height=H;}
  pctx.save();
  pctx.clearRect(0,0,W,H);
  try{pctx.filter=filterCSS(photo.filters);}catch(e){}
  /* draw source through rotation/flip into crop window */
  var k=W/cr.w;
  pctx.translate(-cr.x*k,-cr.y*k);
  pctx.scale(k,k);
  pctx.translate(srcW/2,srcH/2);
  pctx.rotate(photo.rotation*Math.PI/180);
  pctx.scale(photo.flip?-1:1,1);
  pctx.drawImage(photo.img,-iw/2,-ih/2,iw,ih);
  pctx.restore();
  /* drawing strokes (normalised coords) */
  photo.strokes.forEach(function(st){
    if(st.points.length<2)return;
    pctx.save();pctx.strokeStyle=st.color;pctx.lineWidth=st.size*(W/720);pctx.lineCap='round';pctx.lineJoin='round';
    pctx.beginPath();
    st.points.forEach(function(p,i){var x=p[0]*W,y=p[1]*H;if(i===0)pctx.moveTo(x,y);else pctx.lineTo(x,y);});
    pctx.stroke();pctx.restore();
  });
  /* stickers */
  photo.stickers.forEach(function(st){
    pctx.save();pctx.font=(st.size*(W/720))+'px serif';pctx.textAlign='center';pctx.textBaseline='middle';
    pctx.fillText(st.emoji,st.x*W,st.y*H);pctx.restore();
  });
  /* texts */
  photo.texts.forEach(function(t){
    pctx.save();
    var size=t.size*(W/720);
    pctx.font='800 '+size+'px system-ui, sans-serif';pctx.textAlign='center';pctx.textBaseline='middle';
    pctx.lineWidth=Math.max(2,size/9);pctx.strokeStyle='rgba(0,0,0,.65)';
    pctx.strokeText(t.text,W/2,t.y*H);
    pctx.fillStyle=t.color;pctx.fillText(t.text,W/2,t.y*H);
    pctx.restore();
  });
  /* frame */
  if(photo.frame!=='none'&&photo.frameSize>0){
    var fs=photo.frameSize*(W/720);
    pctx.save();pctx.strokeStyle=photo.frame;pctx.lineWidth=fs;
    pctx.strokeRect(fs/2,fs/2,W-fs,H-fs);pctx.restore();
  }
  $('photoEmpty').style.display='none';
}
function loadPhotoFile(file,label){
  var url=URL.createObjectURL(file);
  var img=new Image();
  img.onload=function(){
    photo.img=img;photo.name=(file.name||'photo').replace(/\.[^.]+$/,'');
    photo.undoStack=[];drawPhoto();
    remember('Photo',file.name||label||'photo');
    toast('Photo ready. Tools are at the bottom 👇');
  };
  img.onerror=function(){toast('Sorry, this photo could not be opened.');};
  img.src=url;
}
$('photoInput').addEventListener('change',function(e){if(e.target.files[0])loadPhotoFile(e.target.files[0]);e.target.value='';});
$('photoUndo').addEventListener('click',function(){
  if(!photo.undoStack.length){toast('Nothing to undo.');return;}
  restorePhoto(photo.undoStack.pop());toast('Undone ↩');
});
$('photoReset').addEventListener('click',function(){
  if(!photo.img)return;pushUndo();
  photo.filters=defaultFilters();photo.rotation=0;photo.flip=false;photo.crop='free';
  photo.frame='none';photo.texts=[];photo.stickers=[];photo.strokes=[];
  photoFilterUI.sync();syncPhotoChips();drawPhoto();toast('Photo reset.');
});
function exportPhoto(type){
  if(!photo.img){toast('Open a photo first.');return;}
  drawPhoto();
  var finish=function(blob){
    if(!blob){toast('Export failed on this browser. Try PNG.');return;}
    downloadBlob(blob,'jalali-'+photo.name+'.'+(type==='image/png'?'png':'jpg'));
    toast('Saved ✅ Check your downloads.');
  };
  if(photoCanvas.toBlob)photoCanvas.toBlob(finish,type,0.92);
  else{var a=document.createElement('a');a.href=photoCanvas.toDataURL(type,0.92);a.download='jalali-photo.'+(type==='image/png'?'png':'jpg');a.click();}
}
$('photoExportPng').addEventListener('click',function(){exportPhoto('image/png');});
$('photoExportJpg').addEventListener('click',function(){exportPhoto('image/jpeg');});
chipGroup('cropChips','data-crop',function(v){if(photo.img)pushUndo();photo.crop=v;drawPhoto();});
chipGroup('frameChips','data-frame',function(v){if(photo.img)pushUndo();photo.frame=v;drawPhoto();});
$('frameSize').addEventListener('input',function(e){photo.frameSize=Number(e.target.value);$('frameSizeVal').textContent=e.target.value;drawPhoto();});
$('rotateLeft').addEventListener('click',function(){if(!photo.img)return;pushUndo();photo.rotation=(photo.rotation+270)%360;drawPhoto();});
$('rotateRight').addEventListener('click',function(){if(!photo.img)return;pushUndo();photo.rotation=(photo.rotation+90)%360;drawPhoto();});
$('flipH').addEventListener('click',function(){if(!photo.img)return;pushUndo();photo.flip=!photo.flip;drawPhoto();});
function bindRange(id,valId,suffix){
  $(id).addEventListener('input',function(e){$(valId).textContent=e.target.value+(suffix||'');});
}
bindRange('photoTextSize','photoTextSizeVal');bindRange('photoTextY','photoTextYVal','%');
bindRange('brushSize','brushSizeVal');bindRange('stickerSize','stickerSizeVal');
$('photoAddText').addEventListener('click',function(){
  var text=$('photoText').value.trim();
  if(!photo.img){toast('Open a photo first.');return;}
  if(!text){toast('Type some text first.');return;}
  pushUndo();
  photo.texts.push({text:text,size:Number($('photoTextSize').value),color:$('photoTextColor').value,y:Number($('photoTextY').value)/100});
  drawPhoto();toast('Text added ✅');
});
/* stickers */
var STICKERS=['❤️','⭐','🔥','😂','😍','👍','🎉','🌙','☀️','🌸','🚢','🌊','👑','💎','🎵','✈️','🏆','💯'];
STICKERS.forEach(function(e){
  var b=document.createElement('button');b.textContent=e;b.setAttribute('aria-label','Sticker '+e);
  b.addEventListener('click',function(){
    if(!photo.img){toast('Open a photo first.');return;}
    pushUndo();
    photo.stickers.push({emoji:e,x:0.5,y:0.5,size:Number($('stickerSize').value)});
    drawPhoto();toast('Sticker added. Tap photo to move it.');
  });
  $('stickerGrid').appendChild(b);
});
/* brush + tap-to-move sticker */
var drawing=null;
function setBrush(on){
  photo.brushOn=on;
  $('brushToggle').textContent=on?'✏️ Brush is ON — draw on photo (tap to turn off)':'✏️ Turn brush ON, then draw on photo';
  $('brushToggle').classList.toggle('on',on);
}
$('brushToggle').addEventListener('click',function(){
  if(!photo.img){toast('Open a photo first.');return;}
  setBrush(!photo.brushOn);
});
$('drawClear').addEventListener('click',function(){if(!photo.img)return;pushUndo();photo.strokes=[];drawPhoto();});
function canvasPos(e){
  var r=photoCanvas.getBoundingClientRect();
  var cx=(e.touches&&e.touches[0])?e.touches[0].clientX:e.clientX;
  var cy=(e.touches&&e.touches[0])?e.touches[0].clientY:e.clientY;
  return[clamp((cx-r.left)/r.width,0,1),clamp((cy-r.top)/r.height,0,1)];
}
photoCanvas.addEventListener('pointerdown',function(e){
  if(!photo.img)return;
  e.preventDefault();
  var p=canvasPos(e);
  if(photo.brushOn){
    pushUndo();
    drawing={color:$('brushColor').value,size:Number($('brushSize').value),points:[p]};
    photo.strokes.push(drawing);
  }else if(photo.stickers.length){
    pushUndo();
    var last=photo.stickers[photo.stickers.length-1];
    last.x=p[0];last.y=p[1];drawPhoto();
  }
});
photoCanvas.addEventListener('pointermove',function(e){
  if(!drawing)return;e.preventDefault();
  drawing.points.push(canvasPos(e));drawPhoto();
});
['pointerup','pointercancel','pointerleave'].forEach(function(ev){
  photoCanvas.addEventListener(ev,function(){drawing=null;});
});

/* ================= VIDEO ================= */
var video={filters:defaultFilters(),speed:1,aspect:'free',name:'video',exporting:false,url:null};
var videoEl=$('videoEl');
var videoFilterUI=buildFilterUI('videoSliders','videoPresets',video.filters,applyVideoStyle);
function applyVideoStyle(){
  videoEl.style.filter=filterCSS(video.filters);
  var ov=$('videoTextOverlay');
  ov.textContent=$('videoText').value;
  ov.style.fontSize=$('videoTextSize').value+'px';
  ov.style.color=$('videoTextColor').value;
}
function trimRange(){
  var d=videoEl.duration||0;
  var start=Number($('trimStart').value)/100*d;
  var end=Number($('trimEnd').value)/100*d;
  if(end<=start)end=Math.min(d,start+0.2);
  return{start:start,end:end,duration:d};
}
function syncTrimLabels(){
  var t=trimRange();
  $('trimStartVal').textContent=fmt(t.start);
  $('trimEndVal').textContent=fmt(t.end);
  $('videoTime').textContent=fmt(videoEl.currentTime||0)+' / '+fmt(t.duration)+'  •  Keep: '+fmt(Math.max(0,t.end-t.start));
}
$('videoInput').addEventListener('change',function(e){
  var f=e.target.files[0];e.target.value='';
  if(!f)return;
  if(video.url)URL.revokeObjectURL(video.url);
  video.url=URL.createObjectURL(f);
  video.name=f.name.replace(/\.[^.]+$/,'');
  videoEl.src=video.url;
  $('videoEmpty').style.display='none';
  remember('Video',f.name);
  toast('Video ready. Press Play ▶');
});
videoEl.addEventListener('loadedmetadata',function(){
  $('trimStart').value=0;$('trimEnd').value=100;syncTrimLabels();applyVideoStyle();
});
videoEl.addEventListener('timeupdate',function(){
  syncTrimLabels();
  if(video.exporting)return;
  var t=trimRange();
  if(t.duration&&videoEl.currentTime>=t.end){videoEl.pause();videoEl.currentTime=t.start;$('videoPlay').textContent='▶ Play';}
});
videoEl.addEventListener('ended',function(){$('videoPlay').textContent='▶ Play';});
$('videoPlay').addEventListener('click',function(){
  if(!videoEl.src){toast('Open a video first.');return;}
  if(videoEl.paused){
    var t=trimRange();
    if(videoEl.currentTime<t.start||videoEl.currentTime>=t.end)videoEl.currentTime=t.start;
    videoEl.playbackRate=video.speed;
    var p=videoEl.play();if(p&&p.catch)p.catch(function(){});
    $('videoPlay').textContent='⏸ Pause';
  }else{videoEl.pause();$('videoPlay').textContent='▶ Play';}
});
$('videoMute').addEventListener('click',function(){
  videoEl.muted=!videoEl.muted;
  $('videoMute').textContent=videoEl.muted?'🔇 Muted':'🔊 Sound';
});
$('trimStart').addEventListener('input',function(){
  if(Number($('trimStart').value)>=Number($('trimEnd').value))$('trimEnd').value=Math.min(100,Number($('trimStart').value)+1);
  syncTrimLabels();videoEl.currentTime=trimRange().start;
});
$('trimEnd').addEventListener('input',function(){
  if(Number($('trimEnd').value)<=Number($('trimStart').value))$('trimStart').value=Math.max(0,Number($('trimEnd').value)-1);
  syncTrimLabels();
});
chipGroup('speedChips','data-speed',function(v){video.speed=Number(v);videoEl.playbackRate=video.speed;});
$('videoVolume').addEventListener('input',function(e){
  videoEl.volume=Number(e.target.value)/100;
  $('videoVolumeVal').textContent=e.target.value+'%';
  if(videoEl.volume>0&&videoEl.muted){videoEl.muted=false;$('videoMute').textContent='🔊 Sound';}
});
chipGroup('videoAspect','data-aspect',function(v){
  video.aspect=v;
  var stage=$('videoStage');
  stage.className='preview video-stage'+(v==='free'?'':' ratio-'+v.replace(':','-'));
});
['videoText','videoTextSize','videoTextColor'].forEach(function(id){
  $(id).addEventListener('input',function(){
    $('videoTextSizeVal').textContent=$('videoTextSize').value;
    applyVideoStyle();
  });
});
function frameCanvas(){
  if(!videoEl.videoWidth)return null;
  var c=document.createElement('canvas');
  var dims=exportDims();
  c.width=dims.w;c.height=dims.h;
  drawVideoFrame(c.getContext('2d'),dims.w,dims.h);
  return c;
}
function exportDims(){
  var vw=videoEl.videoWidth||720,vh=videoEl.videoHeight||1280;
  if(video.aspect==='free'){
    var s=Math.min(1,1280/Math.max(vw,vh));
    return{w:Math.round(vw*s/2)*2,h:Math.round(vh*s/2)*2};
  }
  var parts=video.aspect.split(':');var target=Number(parts[0])/Number(parts[1]);
  var w=720,h=Math.round(720/target);
  if(h>1280){h=1280;w=Math.round(1280*target);}
  return{w:Math.round(w/2)*2,h:Math.round(h/2)*2};
}
function drawVideoFrame(ctx,W,H){
  var vw=videoEl.videoWidth,vh=videoEl.videoHeight;
  var scale=Math.max(W/vw,H/vh);
  var dw=vw*scale,dh=vh*scale;
  ctx.fillStyle='#000';ctx.fillRect(0,0,W,H);
  try{ctx.filter=filterCSS(video.filters);}catch(e){}
  ctx.drawImage(videoEl,(W-dw)/2,(H-dh)/2,dw,dh);
  try{ctx.filter='none';}catch(e){}
  var text=$('videoText').value.trim();
  if(text){
    var size=Number($('videoTextSize').value)*(W/420);
    ctx.font='800 '+size+'px system-ui, sans-serif';
    ctx.textAlign='center';ctx.textBaseline='middle';
    ctx.lineWidth=Math.max(2,size/9);ctx.strokeStyle='rgba(0,0,0,.65)';
    ctx.strokeText(text,W/2,H*0.88);
    ctx.fillStyle=$('videoTextColor').value;
    ctx.fillText(text,W/2,H*0.88);
  }
}
$('videoFramePhoto').addEventListener('click',function(){
  var c=frameCanvas();
  if(!c){toast('Open a video first.');return;}
  if(c.toBlob)c.toBlob(function(b){if(b){downloadBlob(b,'jalali-frame.png');toast('Frame saved as photo ✅');}},'image/png');
});
$('videoFrameEdit').addEventListener('click',function(){
  var c=frameCanvas();
  if(!c){toast('Open a video first.');return;}
  var img=new Image();
  img.onload=function(){
    photo.img=img;photo.name=video.name+'-frame';photo.undoStack=[];
    photo.filters=defaultFilters();photo.rotation=0;photo.flip=false;photo.crop='free';
    photo.frame='none';photo.texts=[];photo.stickers=[];photo.strokes=[];
    photoFilterUI.sync();syncPhotoChips();drawPhoto();
    showScreen('photo');toast('Frame opened in Photo editor 🖼️');
  };
  img.src=c.toDataURL('image/png');
});
function pickVideoMime(){
  if(typeof MediaRecorder==='undefined')return null;
  var types=['video/mp4;codecs=avc1,mp4a','video/mp4','video/webm;codecs=vp9,opus','video/webm;codecs=vp8,opus','video/webm'];
  for(var i=0;i<types.length;i++){
    try{if(MediaRecorder.isTypeSupported(types[i]))return types[i];}catch(e){}
  }
  return '';
}
$('videoExport').addEventListener('click',function(){
  if(video.exporting){toast('Export is already running…');return;}
  if(!videoEl.src||!videoEl.videoWidth){toast('Open a video first.');return;}
  var canvas=document.createElement('canvas');
  if(!canvas.captureStream||typeof MediaRecorder==='undefined'){
    $('videoStatus').textContent='⚠️ This phone browser cannot export video (no MediaRecorder). Try Chrome on Android. You can still trim, filter and save frames as photos.';
    toast('Video export not supported in this browser.');
    return;
  }
  var dims=exportDims();canvas.width=dims.w;canvas.height=dims.h;
  var ctx=canvas.getContext('2d');
  var stream=canvas.captureStream(30);
  /* add the video's own audio when the browser allows it */
  var audioNote='';
  try{
    var vs=videoEl.captureStream?videoEl.captureStream():(videoEl.mozCaptureStream?videoEl.mozCaptureStream():null);
    if(vs){vs.getAudioTracks().forEach(function(tr){stream.addTrack(tr);});}
    else audioNote=' (sound could not be captured on this browser)';
  }catch(e){audioNote=' (sound could not be captured on this browser)';}
  var mime=pickVideoMime();
  var rec;
  try{rec=new MediaRecorder(stream,mime?{mimeType:mime,videoBitsPerSecond:6000000}:undefined);}
  catch(e){$('videoStatus').textContent='⚠️ Export could not start on this browser. Try Chrome on Android.';return;}
  var chunks=[];
  rec.ondataavailable=function(e){if(e.data&&e.data.size)chunks.push(e.data);};
  var t=trimRange();
  var keepSeconds=Math.max(0.2,(t.end-t.start)/video.speed);
  video.exporting=true;
  $('videoProgressWrap').classList.remove('hidden');
  $('videoExport').textContent='⏳ Exporting…';
  $('videoStatus').textContent='Exporting in real time — keep this page open. About '+fmt(keepSeconds)+' to go'+audioNote+'.';
  var wasMuted=videoEl.muted;
  rec.onstop=function(){
    video.exporting=false;
    videoEl.pause();videoEl.muted=wasMuted;
    $('videoPlay').textContent='▶ Play';
    $('videoExport').textContent='⬇ Export video';
    $('videoProgress').style.width='100%';
    var type=(rec.mimeType||mime||'video/webm').split(';')[0];
    var ext=type.indexOf('mp4')>=0?'mp4':'webm';
    downloadBlob(new Blob(chunks,{type:type}),'jalali-'+video.name+'.'+ext);
    $('videoStatus').textContent='✅ Exported as '+ext.toUpperCase()+audioNote+'. Check your downloads. Note: '+ext.toUpperCase()+' plays on most phones; some apps prefer MP4.';
    toast('Video exported ✅');
    setTimeout(function(){$('videoProgressWrap').classList.add('hidden');$('videoProgress').style.width='0';},1500);
  };
  videoEl.pause();
  videoEl.currentTime=t.start;
  var started=false;
  function begin(){
    if(started)return;started=true;
    videoEl.playbackRate=video.speed;
    rec.start(250);
    var p=videoEl.play();if(p&&p.catch)p.catch(function(){});
    (function loop(){
      if(!video.exporting)return;
      drawVideoFrame(ctx,dims.w,dims.h);
      var done=clamp((videoEl.currentTime-t.start)/Math.max(0.01,(t.end-t.start))*100,0,100);
      $('videoProgress').style.width=done+'%';
      if(videoEl.currentTime>=t.end||videoEl.ended){try{rec.stop();}catch(e){}return;}
      requestAnimationFrame(loop);
    })();
  }
  if(Math.abs(videoEl.currentTime-t.start)<0.05&&videoEl.readyState>=2)begin();
  else{videoEl.addEventListener('seeked',function h(){videoEl.removeEventListener('seeked',h);begin();});}
});

/* ================= VOICE / AUDIO ================= */
var audio={buffer:null,name:'voice',effect:'normal',ctx:null,source:null,playing:false,recorder:null,recChunks:[],recording:false};
function audioCtx(){
  if(!audio.ctx){
    var AC=window.AudioContext||window.webkitAudioContext;
    if(!AC)return null;
    audio.ctx=new AC();
  }
  if(audio.ctx.state==='suspended')audio.ctx.resume();
  return audio.ctx;
}
function audioTrim(){
  var d=audio.buffer?audio.buffer.duration:0;
  var start=Number($('audioTrimStart').value)/100*d;
  var end=Number($('audioTrimEnd').value)/100*d;
  if(end<=start)end=Math.min(d,start+0.1);
  return{start:start,end:end,duration:d};
}
function syncAudioLabels(){
  var t=audioTrim();
  $('audioTrimStartVal').textContent=fmt(t.start);
  $('audioTrimEndVal').textContent=fmt(t.end);
  $('audioInfo').textContent=audio.buffer
    ?('Loaded: '+audio.name+' • '+fmt(t.duration)+' • Keep: '+fmt(Math.max(0,t.end-t.start))+' • Effect: '+audio.effect)
    :'No audio loaded.';
  drawWave();
}
function drawWave(){
  var c=$('waveCanvas'),ctx=c.getContext('2d');
  ctx.clearRect(0,0,c.width,c.height);
  ctx.fillStyle='#0b1220';ctx.fillRect(0,0,c.width,c.height);
  if(!audio.buffer)return;
  var data=audio.buffer.getChannelData(0);
  var t=audioTrim();
  var bars=110,step=Math.floor(data.length/bars)||1;
  var bw=c.width/bars;
  for(var i=0;i<bars;i++){
    var peak=0;
    for(var j=0;j<step;j+=Math.max(1,Math.floor(step/40))){
      var v=Math.abs(data[i*step+j]||0);if(v>peak)peak=v;
    }
    var x=i*bw,h=Math.max(3,peak*c.height*0.92);
    var frac=i/bars;
    var inTrim=audio.buffer.duration?(frac>=t.start/audio.buffer.duration&&frac<=t.end/audio.buffer.duration):true;
    ctx.fillStyle=inTrim?'#38bdf8':'#334155';
    ctx.fillRect(x+1,(c.height-h)/2,Math.max(2,bw-2),h);
  }
}
function loadAudioArrayBuffer(buf,name){
  var ctx=audioCtx();
  if(!ctx){toast('Audio is not supported in this browser.');return;}
  ctx.decodeAudioData(buf.slice(0),function(decoded){
    audio.buffer=decoded;audio.name=name.replace(/\.[^.]+$/,'');
    $('audioTrimStart').value=0;$('audioTrimEnd').value=100;
    $('voiceEmpty').style.display='none';
    syncAudioLabels();
    toast('Audio ready. Pick an effect, press Play ▶');
  },function(){toast('Sorry, this audio could not be opened.');});
}
$('audioInput').addEventListener('change',function(e){
  var f=e.target.files[0];e.target.value='';
  if(!f)return;
  remember('Voice',f.name);
  if(f.arrayBuffer){f.arrayBuffer().then(function(b){loadAudioArrayBuffer(b,f.name);});}
  else{
    var r=new FileReader();
    r.onload=function(){loadAudioArrayBuffer(r.result,f.name);};
    r.readAsArrayBuffer(f);
  }
});
$('recordBtn').addEventListener('click',function(){
  if(audio.recording){
    try{audio.recorder.stop();}catch(e){}
    return;
  }
  if(!navigator.mediaDevices||!navigator.mediaDevices.getUserMedia||typeof MediaRecorder==='undefined'){
    $('voiceStatus').textContent='⚠️ Recording is not supported in this browser. Try Chrome on Android, and allow microphone permission.';
    toast('Recording not supported here.');
    return;
  }
  navigator.mediaDevices.getUserMedia({audio:true}).then(function(stream){
    audio.recChunks=[];
    var rec;
    try{rec=new MediaRecorder(stream);}catch(e){toast('Recorder could not start.');return;}
    audio.recorder=rec;audio.recording=true;
    $('recordBtn').textContent='⏹ Stop recording';
    $('recordBtn').classList.add('on');
    $('voiceStatus').textContent='🔴 Recording… speak now. Tap Stop when finished.';
    rec.ondataavailable=function(e){if(e.data&&e.data.size)audio.recChunks.push(e.data);};
    rec.onstop=function(){
      audio.recording=false;
      $('recordBtn').textContent='⏺ Record voice';
      $('recordBtn').classList.remove('on');
      stream.getTracks().forEach(function(tr){tr.stop();});
      $('voiceStatus').textContent='Recording saved on this phone. Pick an effect and press Play.';
      var blob=new Blob(audio.recChunks,{type:rec.mimeType||'audio/webm'});
      remember('Voice','My recording');
      if(blob.arrayBuffer)blob.arrayBuffer().then(function(b){loadAudioArrayBuffer(b,'my-voice');});
      else{var r=new FileReader();r.onload=function(){loadAudioArrayBuffer(r.result,'my-voice');};r.readAsArrayBuffer(blob);}
    };
    rec.start();
  }).catch(function(){
    $('voiceStatus').textContent='⚠️ Microphone permission was blocked. Allow microphone for this site in browser settings, then try again.';
    toast('Microphone permission needed 🎙️');
  });
});
chipGroup('effectChips','data-effect',function(v){
  audio.effect=v;syncAudioLabels();
  if(audio.buffer)playVoice();
});
$('audioTrimStart').addEventListener('input',function(){
  if(Number($('audioTrimStart').value)>=Number($('audioTrimEnd').value))$('audioTrimEnd').value=Math.min(100,Number($('audioTrimStart').value)+1);
  syncAudioLabels();
});
$('audioTrimEnd').addEventListener('input',function(){
  if(Number($('audioTrimEnd').value)<=Number($('audioTrimStart').value))$('audioTrimStart').value=Math.max(0,Number($('audioTrimEnd').value)-1);
  syncAudioLabels();
});
/* effect graph — shared by live preview and offline WAV export */
function effectRate(effect){
  return{normal:1,chipmunk:1.7,deep:0.62,robot:1,echo:1,reverb:1,slow:0.65,fast:1.45}[effect]||1;
}
function buildEffectChain(ctx,source,effect,destination){
  var out=ctx.createGain();out.gain.value=0.95;out.connect(destination);
  if(effect==='deep'){
    var lp=ctx.createBiquadFilter();lp.type='lowpass';lp.frequency.value=900;
    var boost=ctx.createBiquadFilter();boost.type='lowshelf';boost.frequency.value=220;boost.gain.value=9;
    source.connect(lp);lp.connect(boost);boost.connect(out);
  }else if(effect==='chipmunk'){
    var hp=ctx.createBiquadFilter();hp.type='highpass';hp.frequency.value=500;
    source.connect(hp);hp.connect(out);
  }else if(effect==='robot'){
    /* ring modulation = classic robot voice */
    var ring=ctx.createGain();ring.gain.value=0;
    var osc=ctx.createOscillator();osc.type='sine';osc.frequency.value=55;
    var oscGain=ctx.createGain();oscGain.gain.value=1;
    osc.connect(oscGain);oscGain.connect(ring.gain);
    var bp=ctx.createBiquadFilter();bp.type='bandpass';bp.frequency.value=1200;bp.Q.value=0.6;
    source.connect(ring);ring.connect(bp);bp.connect(out);
    try{osc.start();}catch(e){}
    source._extraNodes=[osc];
  }else if(effect==='echo'){
    source.connect(out);
    var delay=ctx.createDelay(1);delay.delayTime.value=0.28;
    var fb=ctx.createGain();fb.gain.value=0.42;
    var wet=ctx.createGain();wet.gain.value=0.55;
    source.connect(delay);delay.connect(fb);fb.connect(delay);
    delay.connect(wet);wet.connect(out);
  }else if(effect==='reverb'){
    source.connect(out);
    var conv=ctx.createConvolver();
    conv.buffer=impulseResponse(ctx,2.2,2.6);
    var wet2=ctx.createGain();wet2.gain.value=0.65;
    source.connect(conv);conv.connect(wet2);wet2.connect(out);
  }else{
    source.connect(out);
  }
  return out;
}
function impulseResponse(ctx,seconds,decay){
  var rate=ctx.sampleRate,len=Math.floor(rate*seconds);
  var buf=ctx.createBuffer(2,len,rate);
  for(var ch=0;ch<2;ch++){
    var d=buf.getChannelData(ch);
    for(var i=0;i<len;i++)d[i]=(Math.random()*2-1)*Math.pow(1-i/len,decay);
  }
  return buf;
}
function stopVoice(){
  if(audio.source){
    try{audio.source.stop();}catch(e){}
    (audio.source._extraNodes||[]).forEach(function(n){try{n.stop();}catch(e){}});
    audio.source=null;
  }
  audio.playing=false;$('voicePlay').textContent='▶ Play';
}
function playVoice(){
  if(!audio.buffer){toast('Record or open audio first.');return;}
  var ctx=audioCtx();if(!ctx)return;
  stopVoice();
  var t=audioTrim();
  var src=ctx.createBufferSource();
  src.buffer=audio.buffer;
  src.playbackRate.value=effectRate(audio.effect);
  buildEffectChain(ctx,src,audio.effect,ctx.destination);
  src.onended=function(){if(audio.source===src)stopVoice();};
  audio.source=src;audio.playing=true;
  $('voicePlay').textContent='⏸ Stop';
  src.start(0,t.start,Math.max(0.05,t.end-t.start));
}
$('voicePlay').addEventListener('click',function(){
  if(audio.playing)stopVoice();else playVoice();
});
function bufferToWav(buffer){
  var ch=Math.min(2,buffer.numberOfChannels);
  var len=buffer.length*ch*2+44;
  var ab=new ArrayBuffer(len),v=new DataView(ab);
  function ws(off,s){for(var i=0;i<s.length;i++)v.setUint8(off+i,s.charCodeAt(i));}
  ws(0,'RIFF');v.setUint32(4,len-8,true);ws(8,'WAVE');ws(12,'fmt ');
  v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,ch,true);
  v.setUint32(24,buffer.sampleRate,true);
  v.setUint32(28,buffer.sampleRate*ch*2,true);
  v.setUint16(32,ch*2,true);v.setUint16(34,16,true);
  ws(36,'data');v.setUint32(40,len-44,true);
  var chans=[];for(var c=0;c<ch;c++)chans.push(buffer.getChannelData(c));
  var off=44;
  for(var i=0;i<buffer.length;i++){
    for(var c2=0;c2<ch;c2++){
      var s=clamp(chans[c2][i],-1,1);
      v.setInt16(off,s<0?s*0x8000:s*0x7FFF,true);off+=2;
    }
  }
  return new Blob([ab],{type:'audio/wav'});
}
$('voiceExport').addEventListener('click',function(){
  if(!audio.buffer){toast('Record or open audio first.');return;}
  var OC=window.OfflineAudioContext||window.webkitOfflineAudioContext;
  if(!OC){toast('Audio export not supported in this browser.');return;}
  var t=audioTrim();
  var rate=effectRate(audio.effect);
  var tail=(audio.effect==='echo'||audio.effect==='reverb')?2.5:0.1;
  var seconds=(t.end-t.start)/rate+tail;
  var sampleRate=44100;
  var off=new OC(2,Math.ceil(seconds*sampleRate),sampleRate);
  var src=off.createBufferSource();
  src.buffer=audio.buffer;src.playbackRate.value=rate;
  buildEffectChain(off,src,audio.effect,off.destination);
  src.start(0,t.start,Math.max(0.05,t.end-t.start));
  $('voiceStatus').textContent='Making your WAV file…';
  var done=function(rendered){
    downloadBlob(bufferToWav(rendered),'jalali-'+audio.name+'-'+audio.effect+'.wav');
    $('voiceStatus').textContent='✅ WAV saved with '+audio.effect+' effect. Check your downloads.';
    toast('Voice exported ✅');
  };
  var fail=function(){$('voiceStatus').textContent='⚠️ Export failed on this browser. Try a shorter trim.';};
  if(off.startRendering){
    var p=off.startRendering();
    if(p&&p.then)p.then(done).catch(fail);
    else off.oncomplete=function(e){done(e.renderedBuffer);};
  }
});

/* v4 home + export tab forwarding */
var npb=$('newProjectBtn');
if(npb)npb.addEventListener('click',function(){
  var cards=$('projectCards');if(cards){cards.classList.add('pulse');setTimeout(function(){cards.classList.remove('pulse');},900);cards.scrollIntoView({behavior:'smooth',block:'center'});}
  toast('Choose Photo, Video or Voice 👇');
});
var ve2=$('videoExport2');if(ve2)ve2.addEventListener('click',function(){$('videoExport').click();});
var pe2=$('photoExport2');if(pe2)pe2.addEventListener('click',function(){$('photoExportPng').click();});
var voe2=$('voiceExport2');if(voe2)voe2.addEventListener('click',function(){$('voiceExport').click();});
/* ---------- install + service worker ---------- */
var deferredInstall=null;
window.addEventListener('beforeinstallprompt',function(e){
  e.preventDefault();deferredInstall=e;$('installBtn').classList.remove('hidden');
});
$('installBtn').addEventListener('click',function(){
  if(!deferredInstall)return;
  deferredInstall.prompt();
  deferredInstall.userChoice.then(function(){deferredInstall=null;$('installBtn').classList.add('hidden');});
});
if('serviceWorker' in navigator){
  window.addEventListener('load',function(){
    navigator.serviceWorker.register('sw.js?v=4',{updateViaCache:'none'}).then(function(reg){
      if(reg.update)reg.update();
    }).catch(function(){/* offline install is a bonus, app works without it */});
  });
}
renderRecent();
applyVideoStyle();
syncAudioLabels();
