'use strict';
/* Jalali Editor v10 — photo, video, voice, text-to-video, photo-to-video. All on-device, no backend. */
function $(id){return document.getElementById(id);}
function clamp(v,a,b){return Math.max(a,Math.min(b,v));}
function fmt(s){if(!isFinite(s))s=0;return s.toFixed(1)+'s';}
var toastTimer=null;
function toast(msg){var t=$('toast');t.textContent=msg;t.classList.remove('hidden');clearTimeout(toastTimer);toastTimer=setTimeout(function(){t.classList.add('hidden');},3400);}
function setBusy(on,msg){var o=$('busyOverlay');if(!o)return;$('busyText').textContent=msg||'Working…';o.classList.toggle('hidden',!on);}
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
  ['home','settings','photo','video','voice','textvideo','photovideo'].forEach(function(s){$('screen-'+s).classList.toggle('active',s===name);});
  $('backBtn').classList.toggle('hidden',name==='home');
  $('settingsBtn').classList.toggle('hidden',name!=='home');
  document.body.classList.toggle('editing',name!=='home'&&name!=='settings');document.body.classList.toggle('ve-dark',name==='video');
  var home=$('screen-home');if(home&&name==='home')home.scrollTop=0;
  if(typeof stopGenPreviews==='function')stopGenPreviews();
}
document.querySelectorAll('[data-open]').forEach(function(b){b.addEventListener('click',function(){showScreen(b.getAttribute('data-open'));});});
$('backBtn').addEventListener('click',function(){showScreen('home');});
$('settingsBtn').addEventListener('click',function(){renderRecent();showScreen('settings');if(window.checkBackendConnection)checkBackendConnection(false);});
$('clearRecentBtn').addEventListener('click',function(){try{localStorage.removeItem('jalali-editor-recent');}catch(e){}renderRecent();toast('Recent projects cleared 🗑️');});
document.querySelectorAll('.tabbar').forEach(function(nav){
  nav.setAttribute('role','tablist');
  nav.querySelectorAll('.tab').forEach(function(tab){
    tab.setAttribute('role','tab');
    tab.setAttribute('aria-selected',tab.classList.contains('active')?'true':'false');
    tab.setAttribute('aria-label',tab.textContent.trim());
    tab.addEventListener('click',function(){
      nav.querySelectorAll('.tab').forEach(function(t){t.classList.remove('active');});
      tab.classList.add('active');
      nav.querySelectorAll('.tab').forEach(function(t){t.setAttribute('aria-selected',t===tab?'true':'false');});
      var scope=nav.parentElement;
      scope.querySelectorAll('.tab-panel').forEach(function(p){p.classList.toggle('active',p.id===tab.getAttribute('data-panel'));});
      if(tab.getAttribute('data-panel')!=='p-draw')setBrush(false);
    });
  });
});
function chipGroup(id,attr,cb){
  var box=$(id);if(!box)return;
  box.querySelectorAll('.chip').forEach(function(c){
    c.setAttribute('aria-pressed',c.classList.contains('active')?'true':'false');
    c.addEventListener('click',function(){
      box.querySelectorAll('.chip').forEach(function(x){x.classList.remove('active');x.setAttribute('aria-pressed','false');});
      c.classList.add('active');c.setAttribute('aria-pressed','true');cb(c.getAttribute(attr),c);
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
  {name:'Soft',v:{brightness:112,contrast:88,saturate:90,blur:1}},
  {name:'Golden',v:{sepia:28,saturate:145,brightness:108,contrast:106}},
  {name:'Sky Pop',v:{hue:8,saturate:165,brightness:108,contrast:112}},
  {name:'Food',v:{saturate:155,contrast:118,brightness:104,sepia:12}},
  {name:'Night',v:{brightness:88,contrast:132,saturate:125,hue:12}},
  {name:'B&W Film',v:{grayscale:100,contrast:138,brightness:102}},
  {name:'Peach',v:{sepia:18,saturate:118,brightness:114,contrast:94}}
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
  crop:'free',cropBox:null,frame:'none',frameSize:24,texts:[],stickers:[],strokes:[],
  brushOn:false,undoStack:[],beauty:0,vignette:0,sharpen:0
};
var photoCanvas=$('photoCanvas'),pctx=photoCanvas.getContext('2d');
var photoFilterUI=buildFilterUI('photoSliders','photoPresets',photo.filters,function(){drawPhoto();},function(){if(photo.img)pushUndo();});
function photoSnapshot(){
  return JSON.stringify({filters:photo.filters,rotation:photo.rotation,flip:photo.flip,crop:photo.crop,cropBox:photo.cropBox,
    frame:photo.frame,frameSize:photo.frameSize,texts:photo.texts,stickers:photo.stickers,strokes:photo.strokes,beauty:photo.beauty,vignette:photo.vignette,sharpen:photo.sharpen});
}
function pushUndo(){photo.undoStack.push(photoSnapshot());if(photo.undoStack.length>40)photo.undoStack.shift();}
function restorePhoto(json){
  var s=JSON.parse(json);
  photo.filters=s.filters;photo.rotation=s.rotation;photo.flip=s.flip;photo.crop=s.crop;photo.cropBox=s.cropBox||null;
  photo.frame=s.frame;photo.frameSize=s.frameSize;photo.texts=s.texts;photo.stickers=s.stickers;photo.strokes=s.strokes;photo.beauty=s.beauty||0;photo.vignette=s.vignette||0;photo.sharpen=s.sharpen||0;
  photoFilterUI.sync();syncPhotoChips();drawPhoto();
}
function syncPhotoChips(){
  document.querySelectorAll('#cropChips .chip').forEach(function(c){c.classList.toggle('active',c.getAttribute('data-crop')===photo.crop);});
  document.querySelectorAll('#frameChips .chip').forEach(function(c){c.classList.toggle('active',c.getAttribute('data-frame')===photo.frame);});
  $('frameSize').value=photo.frameSize;$('frameSizeVal').textContent=photo.frameSize;
  [['photoBeauty',photo.beauty],['photoVignette',photo.vignette],['photoSharpen',photo.sharpen]].forEach(function(r){var el=$(r[0]);if(el){el.value=r[1];$(r[0]+'Val').textContent=r[1]+'%';}});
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
  var cr=photo.cropBox?{x:photo.cropBox.x*srcW,y:photo.cropBox.y*srcH,w:photo.cropBox.w*srcW,h:photo.cropBox.h*srcH}:cropRect(srcW,srcH,photo.crop);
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
  if(photo.beauty>0||photo.sharpen>0){
    var copy=document.createElement('canvas');copy.width=W;copy.height=H;
    copy.getContext('2d').drawImage(photoCanvas,0,0);
    if(photo.beauty>0){pctx.save();try{pctx.filter='blur('+Math.max(1,photo.beauty/14)+'px) brightness(103%)';}catch(e){}pctx.globalAlpha=photo.beauty/100*0.55;pctx.drawImage(copy,0,0);pctx.restore();}
    if(photo.sharpen>0){pctx.save();try{pctx.filter='contrast(165%) saturate(108%)';}catch(e){}pctx.globalCompositeOperation='overlay';pctx.globalAlpha=photo.sharpen/100*0.5;pctx.drawImage(copy,0,0);pctx.restore();}
  }
  if(photo.vignette>0){
    var vg=pctx.createRadialGradient(W/2,H/2,Math.min(W,H)*0.34,W/2,H/2,Math.max(W,H)*0.72);
    vg.addColorStop(0,'rgba(0,0,0,0)');vg.addColorStop(1,'rgba(0,0,0,'+(photo.vignette/100*0.72)+')');
    pctx.save();pctx.fillStyle=vg;pctx.fillRect(0,0,W,H);pctx.restore();
  }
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
    var tx=(t.x==null?0.5:t.x)*W,ty=t.y*H;
    pctx.translate(tx,ty);pctx.rotate((t.rotate||0)*Math.PI/180);
    if(t.pill){
      var tw=pctx.measureText(t.text).width,px=size*0.55,py=size*0.34,r=size*0.48;
      pctx.fillStyle='rgba(2,32,54,.72)';pctx.beginPath();
      if(pctx.roundRect)pctx.roundRect(-tw/2-px,-size/2-py,tw+px*2,size+py*2,r);
      else pctx.rect(-tw/2-px,-size/2-py,tw+px*2,size+py*2);
      pctx.fill();
    }
    pctx.lineWidth=Math.max(2,size/9);pctx.strokeStyle='rgba(0,0,0,.65)';
    pctx.strokeText(t.text,0,0);
    pctx.fillStyle=t.color;pctx.fillText(t.text,0,0);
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
  setBusy(true,'Opening photo…');
  var url=URL.createObjectURL(file);
  var img=new Image();
  img.onload=function(){
    photo.img=img;photo.name=(file.name||'photo').replace(/\.[^.]+$/,'');
    photo.undoStack=[];drawPhoto();
    remember('Photo',file.name||label||'photo');
    setBusy(false);toast('Photo ready. Tools are at the bottom 👇');
  };
  img.onerror=function(){setBusy(false);toast('Sorry, this photo could not be opened.');};
  img.src=url;
}
$('photoInput').addEventListener('change',function(e){if(e.target.files[0])loadPhotoFile(e.target.files[0]);e.target.value='';});
$('photoUndo').addEventListener('click',function(){
  if(!photo.undoStack.length){toast('Nothing to undo.');return;}
  restorePhoto(photo.undoStack.pop());toast('Undone ↩');
});
$('photoReset').addEventListener('click',function(){
  if(!photo.img)return;pushUndo();
  photo.filters=defaultFilters();photo.rotation=0;photo.flip=false;photo.crop='free';photo.cropBox=null;
  photo.frame='none';photo.texts=[];photo.stickers=[];photo.strokes=[];photo.beauty=0;photo.vignette=0;photo.sharpen=0;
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
chipGroup('cropChips','data-crop',function(v){photo.cropRatio=v;if(photo.img)startCrop(v);});
chipGroup('frameChips','data-frame',function(v){if(photo.img)pushUndo();photo.frame=v;drawPhoto();});
$('frameSize').addEventListener('input',function(e){photo.frameSize=Number(e.target.value);$('frameSizeVal').textContent=e.target.value;drawPhoto();});
[['photoBeauty','beauty'],['photoVignette','vignette'],['photoSharpen','sharpen']].forEach(function(r){
  var el=$(r[0]);if(!el)return;
  el.addEventListener('pointerdown',function(){if(photo.img)pushUndo();});
  el.addEventListener('input',function(){photo[r[1]]=Number(el.value);$(r[0]+'Val').textContent=el.value+'%';drawPhoto();});
});
$('rotateLeft').addEventListener('click',function(){if(!photo.img)return;pushUndo();photo.rotation=(photo.rotation+270)%360;drawPhoto();});
$('rotateRight').addEventListener('click',function(){if(!photo.img)return;pushUndo();photo.rotation=(photo.rotation+90)%360;drawPhoto();});
$('flipH').addEventListener('click',function(){if(!photo.img)return;pushUndo();photo.flip=!photo.flip;drawPhoto();});
function bindRange(id,valId,suffix){
  $(id).addEventListener('input',function(e){$(valId).textContent=e.target.value+(suffix||'');});
}
bindRange('photoTextSize','photoTextSizeVal');bindRange('photoTextY','photoTextYVal','%');bindRange('photoTextRotate','photoTextRotateVal','°');
['photoTextSize','photoTextRotate'].forEach(function(id){$(id).addEventListener('input',function(){var t=photo.texts[photo.selectedText!=null?photo.selectedText:photo.texts.length-1];if(t){if(id==='photoTextSize')t.size=Number($(id).value);else t.rotate=Number($(id).value);drawPhoto();}});});
bindRange('brushSize','brushSizeVal');bindRange('stickerSize','stickerSizeVal');
$('photoAddText').addEventListener('click',function(){
  var text=$('photoText').value.trim();
  if(!photo.img){toast('Open a photo first.');return;}
  if(!text){toast('Type some text first.');return;}
  pushUndo();
  photo.texts.push({text:text,size:Number($('photoTextSize').value),color:$('photoTextColor').value,x:0.5,y:Number($('photoTextY').value)/100,rotate:Number($('photoTextRotate').value),pill:!!($('photoTextPill')&&$('photoTextPill').checked)});photo.selectedText=photo.texts.length-1;
  drawPhoto();toast('Text added ✅ Drag it on photo to move.');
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
var dragItem=null;
photoCanvas.addEventListener('pointerdown',function(e){
  if(!photo.img||photo.cropping)return;
  e.preventDefault();try{photoCanvas.setPointerCapture(e.pointerId);}catch(err){}
  var p=canvasPos(e);
  if(photo.brushOn){pushUndo();drawing={color:$('brushColor').value,size:Number($('brushSize').value),points:[p]};photo.strokes.push(drawing);return;}
  for(var i=photo.texts.length-1;i>=0;i--){var t=photo.texts[i];var hw=Math.max(.12,t.text.length*t.size/720*.32),hh=Math.max(.05,t.size/720*.8);
    if(Math.abs(p[0]-(t.x==null?.5:t.x))<hw&&Math.abs(p[1]-t.y)<hh){pushUndo();photo.selectedText=i;dragItem={obj:t,dx:p[0]-(t.x==null?.5:t.x),dy:p[1]-t.y};$('photoTextSize').value=t.size;$('photoTextSizeVal').textContent=t.size;$('photoTextRotate').value=t.rotate||0;$('photoTextRotateVal').textContent=(t.rotate||0)+'°';return;}}
  for(var j=photo.stickers.length-1;j>=0;j--){var st=photo.stickers[j];if(Math.abs(p[0]-st.x)<.12&&Math.abs(p[1]-st.y)<.12){pushUndo();dragItem={obj:st,dx:p[0]-st.x,dy:p[1]-st.y};return;}}
});
photoCanvas.addEventListener('pointermove',function(e){
  if(drawing){e.preventDefault();drawing.points.push(canvasPos(e));drawPhoto();return;}
  if(dragItem){e.preventDefault();var p=canvasPos(e);dragItem.obj.x=clamp(p[0]-dragItem.dx,0,1);dragItem.obj.y=clamp(p[1]-dragItem.dy,0,1);drawPhoto();}
});
['pointerup','pointercancel'].forEach(function(ev){photoCanvas.addEventListener(ev,function(){drawing=null;dragItem=null;});});
/* ---- v15 crop mode ---- */
photo.cropRatio='free';
function cropBoxForRatio(ratio){
  var W=photoCanvas.width,H=photoCanvas.height;
  if(!ratio||ratio==='free')return{x:.06,y:.06,w:.88,h:.88};
  var a=ratio.split(':'),target=Number(a[0])/Number(a[1]),w=.9,h=w*W/(target*H);
  if(h>.9){h=.9;w=h*target*H/W;}
  return{x:(1-w)/2,y:(1-h)/2,w:w,h:h};
}
function layoutCropOverlay(){
  var ov=$('cropOverlay'),box=$('cropBox');if(!ov||ov.classList.contains('hidden'))return;
  var stage=$('photoStage'),cr=photoCanvas.getBoundingClientRect(),sr=stage.getBoundingClientRect();
  ov.style.left=(cr.left-sr.left)+'px';ov.style.top=(cr.top-sr.top)+'px';ov.style.width=cr.width+'px';ov.style.height=cr.height+'px';
  var b=photo.cropDraft;box.style.left=b.x*100+'%';box.style.top=b.y*100+'%';box.style.width=b.w*100+'%';box.style.height=b.h*100+'%';
}
function startCrop(ratio){
  if(!photo.img){toast('Open a photo first.');return;}
  if(!photo.cropping){photo.cropPrev={crop:photo.crop,cropBox:photo.cropBox};}
  photo.cropping=true;photo.crop='free';photo.cropBox=null;drawPhoto();
  photo.cropDraft=cropBoxForRatio(ratio||photo.cropRatio||'free');
  $('cropOverlay').classList.remove('hidden');$('cropApply').classList.remove('hidden');$('cropCancel').classList.remove('hidden');$('cropStart').classList.add('hidden');
  requestAnimationFrame(layoutCropOverlay);toast('Drag crop box / corners, then Apply ✂️');
}
function endCropUI(){$('cropOverlay').classList.add('hidden');$('cropApply').classList.add('hidden');$('cropCancel').classList.add('hidden');$('cropStart').classList.remove('hidden');photo.cropping=false;}
$('cropStart').addEventListener('click',function(){startCrop(photo.cropRatio);});
$('cropCancel').addEventListener('click',function(){if(photo.cropPrev){photo.crop=photo.cropPrev.crop;photo.cropBox=photo.cropPrev.cropBox;}endCropUI();drawPhoto();});
$('cropApply').addEventListener('click',function(){pushUndo();photo.cropBox=JSON.parse(JSON.stringify(photo.cropDraft));photo.crop='custom';endCropUI();drawPhoto();toast('Crop applied ✅');});
window.addEventListener('resize',layoutCropOverlay);
(function(){
  var drag=null;
  $('cropBox').addEventListener('pointerdown',function(e){
    e.preventDefault();e.stopPropagation();try{$('cropBox').setPointerCapture(e.pointerId);}catch(err){}
    var r=$('cropOverlay').getBoundingClientRect();
    drag={h:e.target.getAttribute&&e.target.getAttribute('data-h'),x:e.clientX,y:e.clientY,b:JSON.parse(JSON.stringify(photo.cropDraft)),rw:r.width,rh:r.height};
  });
  $('cropBox').addEventListener('pointermove',function(e){
    if(!drag)return;e.preventDefault();
    var dx=(e.clientX-drag.x)/drag.rw,dy=(e.clientY-drag.y)/drag.rh,b=JSON.parse(JSON.stringify(drag.b)),ratio=photo.cropRatio;
    if(!drag.h){b.x=clamp(b.x+dx,0,1-b.w);b.y=clamp(b.y+dy,0,1-b.h);}
    else{
      if(drag.h.indexOf('e')>=0)b.w=clamp(b.w+dx,.08,1-b.x);
      if(drag.h.indexOf('s')>=0)b.h=clamp(b.h+dy,.08,1-b.y);
      if(drag.h.indexOf('w')>=0){var nw=clamp(b.w-dx,.08,b.x+b.w);b.x+=b.w-nw;b.w=nw;}
      if(drag.h.indexOf('n')>=0){var nh=clamp(b.h-dy,.08,b.y+b.h);b.y+=b.h-nh;b.h=nh;}
      if(ratio&&ratio!=='free'){var a=ratio.split(':'),target=Number(a[0])/Number(a[1]),W=photoCanvas.width,H=photoCanvas.height;
        b.h=b.w*W/(target*H);if(b.y+b.h>1){b.h=1-b.y;b.w=b.h*target*H/W;}}
    }
    photo.cropDraft=b;layoutCropOverlay();
  });
  ['pointerup','pointercancel'].forEach(function(ev){$('cropBox').addEventListener(ev,function(){drag=null;});});
})();

/* ================= VIDEO ================= */
var video={filters:defaultFilters(),speed:1,aspect:'free',name:'video',exporting:false,url:null,fadeIn:0,fadeOut:0,textAnim:'none',musicFile:null,musicEl:null,clips:[],clipIndex:0,textPos:{x:.5,y:.88},voiceFile:null,voiceEl:null,voiceRecorder:null,voiceChunks:[]};
var videoEl=$('videoEl');
function clipTrim(c){var dur=c.duration||0;return{start:(c.startFrac||0)*dur,end:(c.endFrac==null?1:c.endFrac)*dur,duration:dur};}
function saveClipTrim(){var c=video.clips[video.clipIndex];if(c){c.startFrac=Number($('trimStart').value)/100;c.endFrac=Number($('trimEnd').value)/100;}}
function totalTimeline(){return video.clips.reduce(function(a,c){var t=clipTrim(c);return a+Math.max(0,t.end-t.start);},0);}
function globalTime(){var g=0;for(var i=0;i<video.clipIndex;i++){var t=clipTrim(video.clips[i]);g+=Math.max(0,t.end-t.start);}var cur=video.clips[video.clipIndex];if(cur){var ct=clipTrim(cur);g+=clamp((videoEl.currentTime||ct.start)-ct.start,0,Math.max(0,ct.end-ct.start));}return g;}
function textVisibleAt(g){var st=Number($('videoTextStart')?$('videoTextStart').value:0)||0;var ev=$('videoTextEnd')?$('videoTextEnd').value:'';var en=ev===''?Infinity:Number(ev);return g>=st&&g<=en;}
function loadClip(i,autoplay){
  var c=video.clips[i];if(!c)return Promise.resolve();
  saveClipTrim();video.clipIndex=i;video.url=c.url;video.name=c.name;
  return new Promise(function(resolve){
    var done=false;function fin(){if(done)return;done=true;
      if(c.duration&&isFinite(c.duration)){/* keep */}
      $('trimStart').value=(c.startFrac||0)*100;$('trimEnd').value=(c.endFrac==null?1:c.endFrac)*100;
      var t=trimRange();try{videoEl.currentTime=t.start;}catch(e){}
      syncTrimLabels();applyVideoStyle();if(window.renderClipThumbs)renderClipThumbs();
      if(autoplay){videoEl.playbackRate=video.speed;var pr=videoEl.play();if(pr&&pr.catch)pr.catch(function(){});$('videoPlay').textContent='⏸';}
      resolve();
    }
    videoEl.addEventListener('loadedmetadata',function h(){videoEl.removeEventListener('loadedmetadata',h);c.duration=videoEl.duration;fin();});
    videoEl.src=c.url;$('videoEmpty').style.display='none';
    setTimeout(fin,2500);
  });
}
function probeClip(file){
  return new Promise(function(resolve){
    var url=URL.createObjectURL(file);var v=document.createElement('video');v.muted=true;v.playsInline=true;v.preload='metadata';
    var c={file:file,url:url,name:(file.name||'video').replace(/\.[^.]+$/,''),duration:0,startFrac:0,endFrac:1,thumb:null};
    v.addEventListener('loadedmetadata',function(){c.duration=v.duration||0;
      var seekTo=Math.min(0.5,(c.duration||1)/2);
      var onSeek=function(){try{var cv=document.createElement('canvas');cv.width=160;cv.height=100;cv.getContext('2d').drawImage(v,0,0,160,100);c.thumb=cv.toDataURL('image/jpeg',0.6);}catch(e){}resolve(c);};
      v.addEventListener('seeked',onSeek,{once:true});try{v.currentTime=seekTo;}catch(e){resolve(c);}
      setTimeout(function(){resolve(c);},1800);
    });
    v.addEventListener('error',function(){resolve(c);});v.src=url;setTimeout(function(){resolve(c);},3000);
  });
}
var videoFilterUI=buildFilterUI('videoSliders','videoPresets',video.filters,applyVideoStyle);
function videoFadeAlpha(t,start,end){
  var a=1;
  if(video.fadeIn>0)a=Math.min(a,clamp((t-start)/video.fadeIn,0,1));
  if(video.fadeOut>0)a=Math.min(a,clamp((end-t)/video.fadeOut,0,1));
  return clamp(a,0,1);
}
function applyVideoStyle(){
  videoEl.style.filter=filterCSS(video.filters);
  var ov=$('videoTextOverlay');
  ov.textContent=$('videoText').value;
  ov.style.fontSize=$('videoTextSize').value+'px';
  ov.style.color=$('videoTextColor').value;
  ov.style.left=(video.textPos.x*100)+'%';ov.style.top=(video.textPos.y*100)+'%';ov.style.bottom='auto';
  if(!textVisibleAt(globalTime()))ov.style.opacity=0;
  var tr=trimRange(),t=videoEl.currentTime||tr.start;
  var span=Math.max(0.01,tr.end-tr.start),prog=clamp((t-tr.start)/span,0,1);
  var alpha=1,transform='translateY(0) scale(1)';
  if(video.textAnim==='fade')alpha=clamp(Math.min(prog*5,(1-prog)*5),0,1);
  if(video.textAnim==='slide'){var sp=clamp(prog*4,0,1);alpha=sp;transform='translateY('+((1-sp)*36)+'px)';}
  if(video.textAnim==='zoom'){var zp=clamp(prog*3.5,0,1);alpha=zp;transform='scale('+(0.7+0.3*zp)+')';}
  if(video.textAnim==='pulse')transform='scale('+(1+Math.sin(t*6)*0.06)+')';
  ov.style.opacity=textVisibleAt(globalTime())?alpha:0;ov.style.transform='translate(-50%,-50%) rotate('+(Number($('videoTextRotate')?$('videoTextRotate').value:0)||0)+'deg) '+transform;
  videoEl.style.opacity=videoEl.src?videoFadeAlpha(t,tr.start,tr.end):1;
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
  $('videoTime').textContent=fmt(globalTime())+' / '+fmt(totalTimeline()||t.duration)+'  •  Clip '+(video.clipIndex+1)+'/'+Math.max(1,video.clips.length)+' Keep: '+fmt(Math.max(0,t.end-t.start));
}
$('videoInput').addEventListener('change',function(e){
  var files=Array.prototype.slice.call(e.target.files||[]);e.target.value='';
  if(!files.length)return;
  Promise.all(files.map(probeClip)).then(function(clips){
    video.clips=clips;video.clipIndex=0;remember('Video',files[0].name);
    loadClip(0,false).then(function(){toast(clips.length>1?clips.length+' clips added in order 🎬 Press Play ▶':'Video ready. Press Play ▶');});
  });
});
videoEl.addEventListener('loadedmetadata',function(){
  var c=video.clips[video.clipIndex];if(c)c.duration=videoEl.duration;
  syncTrimLabels();applyVideoStyle();
});
videoEl.addEventListener('timeupdate',function(){
  syncTrimLabels();applyVideoStyle();
  if(video.exporting||video.advancing)return;
  var t=trimRange();
  if(t.duration&&videoEl.currentTime>=t.end-0.03){
    if(video.clipIndex<video.clips.length-1){video.advancing=true;loadClip(video.clipIndex+1,true).then(function(){video.advancing=false;});}
    else{videoEl.pause();if(video.voiceEl)video.voiceEl.pause();$('videoPlay').textContent='▶';}
  }
});
videoEl.addEventListener('ended',function(){if(!video.exporting&&video.clipIndex<video.clips.length-1){loadClip(video.clipIndex+1,true);}else $('videoPlay').textContent='▶';});
$('videoPlay').addEventListener('click',function(){
  if(!videoEl.src){toast('Open a video first.');return;}
  if(videoEl.paused){
    var t=trimRange();
    if(videoEl.currentTime<t.start||videoEl.currentTime>=t.end){
      if(video.clipIndex>=video.clips.length-1&&videoEl.currentTime>=t.end){loadClip(0,true);syncVoicePreview();return;}
      videoEl.currentTime=t.start;
    }
    videoEl.playbackRate=video.speed;syncVoicePreview();
    var p=videoEl.play();if(p&&p.catch)p.catch(function(){});
    $('videoPlay').textContent='⏸';
  }else{videoEl.pause();if(video.voiceEl)video.voiceEl.pause();$('videoPlay').textContent='▶';}
});
$('videoMute').addEventListener('click',function(){
  videoEl.muted=!videoEl.muted;
  $('videoMute').innerHTML=videoEl.muted?'<span>🔇</span>Muted':'<span>🔊</span>Mute clip';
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
  if(videoEl.volume>0&&videoEl.muted){videoEl.muted=false;$('videoMute').innerHTML='<span>🔊</span>Mute clip';}
});
chipGroup('videoAspect','data-aspect',function(v){
  video.aspect=v;
  var stage=$('videoStage');
  stage.className='preview video-stage'+(v==='free'?'':' ratio-'+v.replace(':','-'));
});
[['videoFadeIn','fadeIn'],['videoFadeOut','fadeOut']].forEach(function(r){
  var el=$(r[0]);if(el)el.addEventListener('input',function(){video[r[1]]=Number(el.value);$(r[0]+'Val').textContent=Number(el.value).toFixed(1)+'s';applyVideoStyle();});
});
chipGroup('videoTextAnim','data-vanim',function(v){video.textAnim=v;applyVideoStyle();});
$('videoMusicInput').addEventListener('change',function(e){
  if(e.target.files[0]){video.musicFile=e.target.files[0];
    $('videoMusicInfo').textContent='🎵 '+video.musicFile.name+' — mixed in export at '+$('videoMusicVolume').value+'%.';
    $('videoMusicClear').classList.remove('hidden');toast('Background music added 🎵');}
  e.target.value='';
});
$('videoMusicVolume').addEventListener('input',function(e){
  $('videoMusicVolumeVal').textContent=e.target.value+'%';
  if(video.musicFile)$('videoMusicInfo').textContent='🎵 '+video.musicFile.name+' — mixed in export at '+e.target.value+'%.';
});
$('videoMusicClear').addEventListener('click',function(){
  video.musicFile=null;$('videoMusicInfo').textContent='No background music. Music is mixed under video sound in export.';
  $('videoMusicClear').classList.add('hidden');
});
function syncVoicePreview(){
  if(!video.voiceFile)return;
  if(!video.voiceEl){video.voiceEl=new Audio(URL.createObjectURL(video.voiceFile));}
  video.voiceEl.volume=clamp(Number($('videoVoiceVolume').value)/100,0,1);
  try{video.voiceEl.currentTime=globalTime();}catch(e){}
  var p=video.voiceEl.play();if(p&&p.catch)p.catch(function(){});
}
function setVoiceFile(file,label){
  video.voiceFile=file;if(video.voiceEl){try{video.voiceEl.pause();}catch(e){}video.voiceEl=null;}
  $('videoVoiceInfo').textContent='🎙️ '+label+' — mixed with video sound in export at '+$('videoVoiceVolume').value+'%.';
  $('videoVoiceClear').classList.remove('hidden');toast('Voiceover added 🎙️');
}
$('videoVoiceInput').addEventListener('change',function(e){if(e.target.files[0])setVoiceFile(e.target.files[0],e.target.files[0].name);e.target.value='';});
$('videoVoiceVolume').addEventListener('input',function(e){$('videoVoiceVolumeVal').textContent=e.target.value+'%';if(video.voiceEl)video.voiceEl.volume=clamp(Number(e.target.value)/100,0,1);});
$('videoVoiceClear').addEventListener('click',function(){video.voiceFile=null;if(video.voiceEl)video.voiceEl.pause();video.voiceEl=null;$('videoVoiceInfo').textContent='No voiceover. Record or upload — mixed with video sound in export.';$('videoVoiceClear').classList.add('hidden');});
$('videoVoiceRecord').addEventListener('click',function(){
  if(video.voiceRecorder&&video.voiceRecorder.state==='recording'){video.voiceRecorder.stop();return;}
  if(!navigator.mediaDevices||!navigator.mediaDevices.getUserMedia||typeof MediaRecorder==='undefined'){toast('Recording not supported here. Upload audio instead.');return;}
  navigator.mediaDevices.getUserMedia({audio:true}).then(function(stream){
    video.voiceChunks=[];var rec=new MediaRecorder(stream);video.voiceRecorder=rec;
    rec.ondataavailable=function(e){if(e.data&&e.data.size)video.voiceChunks.push(e.data);};
    rec.onstop=function(){stream.getTracks().forEach(function(t){t.stop();});$('videoVoiceRecord').textContent='⏺ Record voiceover';
      var blob=new Blob(video.voiceChunks,{type:rec.mimeType||'audio/webm'});blob.name='voiceover.webm';setVoiceFile(blob,'My recorded voiceover');};
    rec.start();$('videoVoiceRecord').textContent='⏹ Stop recording';toast('Recording voiceover… tap Stop when done 🎙️');
  }).catch(function(){toast('Microphone permission needed 🎙️');});
});
/* drag video text overlay */
(function(){
  var ov=$('videoTextOverlay'),drag=null;
  ov.addEventListener('pointerdown',function(e){if(!ov.textContent)return;e.preventDefault();try{ov.setPointerCapture(e.pointerId);}catch(err){}drag=true;});
  ov.addEventListener('pointermove',function(e){if(!drag)return;e.preventDefault();var r=$('videoStage').getBoundingClientRect();video.textPos.x=clamp((e.clientX-r.left)/r.width,.05,.95);video.textPos.y=clamp((e.clientY-r.top)/r.height,.05,.95);applyVideoStyle();});
  ['pointerup','pointercancel'].forEach(function(ev){ov.addEventListener(ev,function(){drag=null;});});
})();
['videoText','videoTextSize','videoTextColor','videoTextRotate','videoTextStart','videoTextEnd'].forEach(function(id){
  $(id).addEventListener('input',function(){
    $('videoTextSizeVal').textContent=$('videoTextSize').value;if($('videoTextRotateVal'))$('videoTextRotateVal').textContent=$('videoTextRotate').value+'°';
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
    var qcap=(document.getElementById('veQuality')&&document.getElementById('veQuality').value==='720')?1280:1920;var s=Math.min(1,qcap/Math.max(vw,vh));
    return{w:Math.round(vw*s/2)*2,h:Math.round(vh*s/2)*2};
  }
  var parts=video.aspect.split(':');var target=Number(parts[0])/Number(parts[1]);
  var base=(document.getElementById('veQuality')&&document.getElementById('veQuality').value==='720')?720:1080;var cap=base===720?1280:1920;var w=base,h=Math.round(base/target);
  if(h>cap){h=cap;w=Math.round(cap*target);}
  return{w:Math.round(w/2)*2,h:Math.round(h/2)*2};
}
function drawVideoFrame(ctx,W,H,progOverride){
  var vw=videoEl.videoWidth,vh=videoEl.videoHeight;
  var scale=Math.max(W/vw,H/vh);
  var dw=vw*scale,dh=vh*scale;
  ctx.fillStyle='#000';ctx.fillRect(0,0,W,H);
  try{ctx.filter=filterCSS(video.filters);}catch(e){}
  ctx.drawImage(videoEl,(W-dw)/2,(H-dh)/2,dw,dh);
  try{ctx.filter='none';}catch(e){}
  var tr=trimRange(),ct=videoEl.currentTime||tr.start;
  var fadeA=videoFadeAlpha(ct,tr.start,tr.end);
  if(fadeA<1){ctx.save();ctx.globalAlpha=1-fadeA;ctx.fillStyle='#000';ctx.fillRect(0,0,W,H);ctx.restore();}
  var text=$('videoText').value.trim();
  if(text&&textVisibleAt(globalTime())){
    var size=Number($('videoTextSize').value)*(W/420);
    var span=Math.max(0.01,tr.end-tr.start);
    var prog=(typeof progOverride==='number')?progOverride:clamp((ct-tr.start)/span,0,1);
    var tAlpha=1,tDy=0,tScale=1;
    if(video.textAnim==='fade')tAlpha=clamp(Math.min(prog*5,(1-prog)*5),0,1);
    if(video.textAnim==='slide'){var sp2=clamp(prog*4,0,1);tAlpha=sp2;tDy=(1-sp2)*H*0.06;}
    if(video.textAnim==='zoom'){var zp2=clamp(prog*3.5,0,1);tAlpha=zp2;tScale=0.7+0.3*zp2;}
    if(video.textAnim==='pulse')tScale=1+Math.sin(ct*6)*0.06;
    ctx.save();ctx.globalAlpha=tAlpha;
    var txp=video.textPos.x*W,typ=video.textPos.y*H+tDy;
    ctx.translate(txp,typ);ctx.rotate((Number($('videoTextRotate')?$('videoTextRotate').value:0)||0)*Math.PI/180);ctx.scale(tScale,tScale);ctx.translate(-txp,-typ);
    ctx.font='800 '+size+'px system-ui, sans-serif';
    ctx.textAlign='center';ctx.textBaseline='middle';
    ctx.lineWidth=Math.max(2,size/9);ctx.strokeStyle='rgba(0,0,0,.65)';
    ctx.strokeText(text,txp,typ);
    ctx.fillStyle=$('videoTextColor').value;
    ctx.fillText(text,txp,typ);
    ctx.restore();
  }
}
$('videoFramePhoto').addEventListener('click',function(){
  var c=frameCanvas();
  if(!c){toast('Open a video first.');return;}
  if(c.toBlob)c.toBlob(function(b){if(b){downloadBlob(b,'jalali-frame.png');toast('Frame saved as photo ✅');}},'image/png');
});
$('videoCoverFrame').addEventListener('click',function(){
  var c=frameCanvas();
  if(!c){toast('Open a video first.');return;}
  setBusy(true,'Saving cover frame…');
  var done=function(b){setBusy(false);if(b){downloadBlob(b,'jalali-'+video.name+'-cover.png');toast('Cover frame saved 🖼️');}};
  if(c.toBlob)c.toBlob(done,'image/png');else{setBusy(false);toast('Cover export not supported here.');}
});
$('videoFrameEdit').addEventListener('click',function(){
  var c=frameCanvas();
  if(!c){toast('Open a video first.');return;}
  var img=new Image();
  img.onload=function(){
    photo.img=img;photo.name=video.name+'-frame';photo.undoStack=[];
    photo.filters=defaultFilters();photo.rotation=0;photo.flip=false;photo.crop='free';photo.cropBox=null;
    photo.frame='none';photo.texts=[];photo.stickers=[];photo.strokes=[];photo.beauty=0;photo.vignette=0;photo.sharpen=0;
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
  if(!video.clips.length||!videoEl.src){toast('Open a video first.');return;}
  var canvas=document.createElement('canvas');
  if(!canvas.captureStream||typeof MediaRecorder==='undefined'){
    $('videoStatus').textContent='⚠️ This phone browser cannot export video (no MediaRecorder). Try Chrome on Android.';
    toast('Video export not supported in this browser.');return;
  }
  saveClipTrim();
  var dims=exportDims();canvas.width=dims.w;canvas.height=dims.h;
  var ctx=canvas.getContext('2d');var stream=canvas.captureStream(30);
  var audioNote='',musicEl=null,voiceEl=null,mixCtx=null,extraEls=[];
  try{
    var vs=videoEl.captureStream?videoEl.captureStream():(videoEl.mozCaptureStream?videoEl.mozCaptureStream():null);
    if(video.musicFile||video.voiceFile){
      var AC=window.AudioContext||window.webkitAudioContext;mixCtx=new AC();
      var dest=mixCtx.createMediaStreamDestination();
      if(vs&&vs.getAudioTracks().length){
        var vsrc=mixCtx.createMediaStreamSource(new MediaStream(vs.getAudioTracks()));
        var vgain=mixCtx.createGain();vgain.gain.value=videoEl.muted?0:videoEl.volume;
        vsrc.connect(vgain);vgain.connect(dest);
      }
      if(video.musicFile){
        musicEl=new Audio(URL.createObjectURL(video.musicFile));musicEl.loop=true;extraEls.push(musicEl);
        var msrc=mixCtx.createMediaElementSource(musicEl);var mgain=mixCtx.createGain();
        mgain.gain.value=Number($('videoMusicVolume').value)/100;msrc.connect(mgain);mgain.connect(dest);
        audioNote+=' + music '+$('videoMusicVolume').value+'%';
      }
      if(video.voiceFile){
        voiceEl=new Audio(URL.createObjectURL(video.voiceFile));extraEls.push(voiceEl);
        var osrc=mixCtx.createMediaElementSource(voiceEl);var ogain=mixCtx.createGain();
        ogain.gain.value=Number($('videoVoiceVolume').value)/100;osrc.connect(ogain);ogain.connect(dest);
        audioNote+=' + voiceover '+$('videoVoiceVolume').value+'%';
      }
      dest.stream.getAudioTracks().forEach(function(tr){stream.addTrack(tr);});
    }else if(vs){vs.getAudioTracks().forEach(function(tr){stream.addTrack(tr);});}
    else audioNote=' (sound could not be captured on this browser)';
  }catch(e){audioNote=' (extra audio could not be mixed on this browser)';extraEls=[];}
  var mime=pickVideoMime(),rec;
  try{rec=new MediaRecorder(stream,mime?{mimeType:mime,videoBitsPerSecond:6000000}:undefined);}
  catch(e){$('videoStatus').textContent='⚠️ Export could not start on this browser. Try Chrome on Android.';return;}
  var chunks=[];rec.ondataavailable=function(e){if(e.data&&e.data.size)chunks.push(e.data);};
  var total=Math.max(0.2,totalTimeline()/video.speed);
  video.exporting=true;
  $('videoProgressWrap').classList.remove('hidden');$('videoExport').textContent='⏳ Exporting…';
  $('videoStatus').textContent='Exporting '+video.clips.length+' clip(s) joined in real time — keep page open. About '+fmt(total)+audioNote+'.';
  var wasMuted=videoEl.muted,elapsedBefore=0;
  rec.onstop=function(){
    extraEls.forEach(function(el){try{el.pause();}catch(e){}});
    if(mixCtx){try{mixCtx.close();}catch(e){}}
    video.exporting=false;videoEl.pause();videoEl.muted=wasMuted;$('videoPlay').textContent='▶';
    $('videoExport').textContent='Export';$('videoProgress').style.width='100%';
    var type=(rec.mimeType||mime||'video/webm').split(';')[0];var ext=type.indexOf('mp4')>=0?'mp4':'webm';
    downloadBlob(new Blob(chunks,{type:type}),'jalali-'+video.clips[0].name+(video.clips.length>1?'-joined':'')+'.'+ext);
    $('videoStatus').textContent='✅ Exported '+video.clips.length+' clip(s) joined as '+ext.toUpperCase()+audioNote+'. Check downloads.';
    toast('Video exported ✅');
    setTimeout(function(){$('videoProgressWrap').classList.add('hidden');$('videoProgress').style.width='0';},1500);
  };
  function playClip(i){
    if(i>=video.clips.length){try{rec.stop();}catch(e){}return;}
    loadClip(i,false).then(function(){
      var t=trimRange();videoEl.pause();
      function begin(){
        videoEl.playbackRate=video.speed;
        if(i===0){rec.start(250);extraEls.forEach(function(el){var pr=el.play();if(pr&&pr.catch)pr.catch(function(){});});}
        var pr=videoEl.play();if(pr&&pr.catch)pr.catch(function(){});
        (function loop(){
          if(!video.exporting)return;
          drawVideoFrame(ctx,dims.w,dims.h);
          var done=clamp((elapsedBefore+Math.max(0,videoEl.currentTime-t.start)/video.speed)/total*100,0,100);
          $('videoProgress').style.width=done+'%';
          if(videoEl.currentTime>=t.end-0.02||videoEl.ended){
            elapsedBefore+=Math.max(0,t.end-t.start)/video.speed;videoEl.pause();playClip(i+1);return;
          }
          requestAnimationFrame(loop);
        })();
      }
      if(Math.abs(videoEl.currentTime-t.start)<0.08&&videoEl.readyState>=2)begin();
      else{var h=function(){videoEl.removeEventListener('seeked',h);begin();};videoEl.addEventListener('seeked',h);try{videoEl.currentTime=t.start;}catch(e){begin();}setTimeout(function(){},0);}
    });
  }
  playClip(0);
});

/* ================= VOICE / AUDIO ================= */
var audio={buffer:null,name:'voice',effect:'normal',ctx:null,source:null,playing:false,recorder:null,recChunks:[],recording:false,musicBuffer:null,musicName:'',musicSource:null,musicGain:null};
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
$('voiceMusicVolume').addEventListener('input',function(e){
  $('voiceMusicVolumeVal').textContent=e.target.value+'%';
  if(audio.musicGain)audio.musicGain.gain.value=Number(e.target.value)/100;
});
$('voiceMusicInput').addEventListener('change',function(e){
  var f=e.target.files[0];e.target.value='';if(!f)return;
  var ctx=audioCtx();if(!ctx){toast('Audio not supported here.');return;}
  setBusy(true,'Loading background music…');
  var read=f.arrayBuffer?f.arrayBuffer():new Promise(function(res,rej){var r=new FileReader();r.onload=function(){res(r.result);};r.onerror=rej;r.readAsArrayBuffer(f);});
  read.then(function(buf){return new Promise(function(res,rej){ctx.decodeAudioData(buf.slice(0),res,rej);});})
  .then(function(decoded){
    audio.musicBuffer=decoded;audio.musicName=f.name;
    $('voiceMusicInfo').textContent='🎵 '+f.name+' — loops under voice at '+$('voiceMusicVolume').value+'%.';
    $('voiceMusicClear').classList.remove('hidden');setBusy(false);toast('Background music ready 🎵');
  }).catch(function(){setBusy(false);toast('Sorry, this music file could not be opened.');});
});
$('voiceMusicClear').addEventListener('click',function(){
  stopVoiceMusic();audio.musicBuffer=null;audio.musicName='';
  $('voiceMusicInfo').textContent='No background music. It loops quietly under your voice in preview + WAV export.';
  $('voiceMusicClear').classList.add('hidden');
});
function stopVoiceMusic(){
  if(audio.musicSource){try{audio.musicSource.stop();}catch(e){}audio.musicSource=null;}
  audio.musicGain=null;
}
/* effect graph — shared by live preview and offline WAV export */
function effectRate(effect){
  return{normal:1,chipmunk:1.7,deep:0.62,robot:1,echo:1,reverb:1,slow:0.65,fast:1.45,child:1.35,oldman:0.78,telephone:1,underwater:0.92}[effect]||1;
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
  }else if(effect==='child'){
    var chp=ctx.createBiquadFilter();chp.type='highpass';chp.frequency.value=350;
    var cpeak=ctx.createBiquadFilter();cpeak.type='peaking';cpeak.frequency.value=2200;cpeak.gain.value=5;
    source.connect(chp);chp.connect(cpeak);cpeak.connect(out);
  }else if(effect==='oldman'){
    var olp=ctx.createBiquadFilter();olp.type='lowpass';olp.frequency.value=1600;
    var oboost=ctx.createBiquadFilter();oboost.type='lowshelf';oboost.frequency.value=300;oboost.gain.value=6;
    source.connect(olp);olp.connect(oboost);oboost.connect(out);
  }else if(effect==='telephone'){
    var tbp=ctx.createBiquadFilter();tbp.type='bandpass';tbp.frequency.value=1500;tbp.Q.value=0.55;
    var thp=ctx.createBiquadFilter();thp.type='highpass';thp.frequency.value=400;
    var tlp=ctx.createBiquadFilter();tlp.type='lowpass';tlp.frequency.value=3200;
    source.connect(thp);thp.connect(tbp);tbp.connect(tlp);tlp.connect(out);
  }else if(effect==='underwater'){
    var ulp=ctx.createBiquadFilter();ulp.type='lowpass';ulp.frequency.value=520;ulp.Q.value=2;
    var ugain=ctx.createGain();ugain.gain.value=0.82;
    var lfo=ctx.createOscillator();lfo.type='sine';lfo.frequency.value=0.7;
    var lfoGain=ctx.createGain();lfoGain.gain.value=170;
    lfo.connect(lfoGain);lfoGain.connect(ulp.frequency);
    source.connect(ulp);ulp.connect(ugain);ugain.connect(out);
    try{lfo.start();}catch(e){}
    source._extraNodes=(source._extraNodes||[]).concat([lfo]);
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
  stopVoiceMusic();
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
  if(audio.musicBuffer){
    var msrc=ctx.createBufferSource();msrc.buffer=audio.musicBuffer;msrc.loop=true;
    var mgain=ctx.createGain();mgain.gain.value=Number($('voiceMusicVolume').value)/100;
    msrc.connect(mgain);mgain.connect(ctx.destination);
    audio.musicSource=msrc;audio.musicGain=mgain;
    try{msrc.start();}catch(e){}
  }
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
  var tail=(audio.effect==='echo'||audio.effect==='reverb'||audio.effect==='underwater')?2.5:0.1;
  var seconds=(t.end-t.start)/rate+tail;
  var sampleRate=44100;
  var off=new OC(2,Math.ceil(seconds*sampleRate),sampleRate);
  var src=off.createBufferSource();
  src.buffer=audio.buffer;src.playbackRate.value=rate;
  buildEffectChain(off,src,audio.effect,off.destination);
  if(audio.musicBuffer){
    var omsrc=off.createBufferSource();omsrc.buffer=audio.musicBuffer;omsrc.loop=true;
    var omgain=off.createGain();omgain.gain.value=Number($('voiceMusicVolume').value)/100;
    omsrc.connect(omgain);omgain.connect(off.destination);
    omsrc.start(0);omsrc.stop(seconds);
  }
  src.start(0,t.start,Math.max(0.05,t.end-t.start));
  setBusy(true,'Making your WAV file…');$('voiceStatus').textContent='Making your WAV file…';
  var done=function(rendered){
    setBusy(false);downloadBlob(bufferToWav(rendered),'jalali-'+audio.name+'-'+audio.effect+'.wav');
    $('voiceStatus').textContent='✅ WAV saved with '+audio.effect+' effect'+(audio.musicBuffer?' + background music':'')+'. Check your downloads.';
    toast('Voice exported ✅');
  };
  var fail=function(){setBusy(false);$('voiceStatus').textContent='⚠️ Export failed on this browser. Try a shorter trim.';};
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
  toast('Choose Photo, Video, Voice, Text to Video or Photo to Video 👇');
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
    navigator.serviceWorker.register('sw.js?v=10',{updateViaCache:'none'}).then(function(reg){
      if(reg.update)reg.update();
    }).catch(function(){/* offline install is a bonus, app works without it */});
  });
}
renderRecent();
applyVideoStyle();
syncAudioLabels();

/* ================= TEXT TO VIDEO + PHOTO TO VIDEO (v5) =================
   Original browser-only implementation, idea inspired by ShortGPT concept.
   No API keys, no upload: canvas animation + MediaRecorder export. */
function splitScenes(text){
  text=(text||'').trim();if(!text)return[];
  var lines=text.split(/\n+/).map(function(s){return s.trim();}).filter(Boolean);
  if(lines.length>1)return lines;
  var parts=text.match(/[^.!?؟۔]+[.!?؟۔]*/g)||[text];
  return parts.map(function(s){return s.trim();}).filter(Boolean);
}
function sceneDuration(scene,mode,manualSeconds){
  if(mode==='manual')return clamp(Number(manualSeconds)||3,1,15);
  var words=(scene||'').split(/\s+/).filter(Boolean).length;
  return clamp(1.2+words*0.42,2,7);
}
function wrapLines(ctx,text,maxWidth){
  var words=String(text).split(/\s+/),lines=[],line='';
  words.forEach(function(w){
    var test=line?line+' '+w:w;
    if(ctx.measureText(test).width>maxWidth&&line){lines.push(line);line=w;}
    else line=test;
  });
  if(line)lines.push(line);
  return lines;
}
function drawWrapped(ctx,text,cx,cy,maxWidth,lineHeight){
  var lines=wrapLines(ctx,text,maxWidth);
  var y=cy-(lines.length-1)*lineHeight/2;
  lines.forEach(function(l,i){ctx.fillText(l,cx,y+i*lineHeight);});
  return lines.length;
}
var genPlay={raf:null,kind:null};
function stopGenPreviews(){
  if(genPlay.raf)cancelAnimationFrame(genPlay.raf);
  genPlay.raf=null;genPlay.kind=null;
  var a=$('tvPlay'),b=$('pvPlay');
  if(a)a.textContent='▶ Play preview';
  if(b)b.textContent='▶ Play preview';
  try{if(window.speechSynthesis)speechSynthesis.cancel();}catch(e){}
}
/* generic canvas-video export with optional audio-file mux */
function exportCanvasVideo(o){
  if(!o.canvas.captureStream||typeof MediaRecorder==='undefined'){
    o.status.textContent='⚠️ This phone browser cannot export video (no MediaRecorder). Try Chrome on Android.';
    toast('Video export not supported in this browser.');return;
  }
  stopGenPreviews();
  var stream=o.canvas.captureStream(30);
  var audioEl=null,actx=null,audioNote=o.audioFile?' with your audio file':' (silent — no audio file added)';
  if(o.audioFile){
    try{
      var AC=window.AudioContext||window.webkitAudioContext;
      actx=new AC();
      audioEl=new Audio(URL.createObjectURL(o.audioFile));
      var src=actx.createMediaElementSource(audioEl);
      var dest=actx.createMediaStreamDestination();
      src.connect(dest);src.connect(actx.destination);
      dest.stream.getAudioTracks().forEach(function(tr){stream.addTrack(tr);});
    }catch(e){audioNote=' (audio file could not be mixed on this browser)';audioEl=null;}
  }
  var mime=pickVideoMime(),rec;
  try{rec=new MediaRecorder(stream,mime?{mimeType:mime,videoBitsPerSecond:6000000}:undefined);}
  catch(e){o.status.textContent='⚠️ Export could not start on this browser. Try Chrome on Android.';return;}
  var chunks=[];
  rec.ondataavailable=function(e){if(e.data&&e.data.size)chunks.push(e.data);};
  o.progressWrap.classList.remove('hidden');o.progress.style.width='0';
  o.status.textContent='Exporting in real time ('+fmt(o.total)+') — keep this page open'+audioNote+'.';
  var start=performance.now();
  rec.onstop=function(){
    if(audioEl){try{audioEl.pause();}catch(e){}}
    if(actx){try{actx.close();}catch(e){}}
    o.progress.style.width='100%';
    var type=(rec.mimeType||mime||'video/webm').split(';')[0];
    var ext=type.indexOf('mp4')>=0?'mp4':'webm';
    downloadBlob(new Blob(chunks,{type:type}),o.filename+'.'+ext);
    o.status.textContent='✅ Exported '+ext.toUpperCase()+audioNote+'. Check your downloads.';
    toast('Video exported ✅');
    setTimeout(function(){o.progressWrap.classList.add('hidden');o.progress.style.width='0';},1600);
    if(o.onDone)o.onDone();
  };
  rec.start(250);
  if(audioEl){var p=audioEl.play();if(p&&p.catch)p.catch(function(){});}
  (function loop(){
    var t=(performance.now()-start)/1000;
    o.draw(Math.min(t,o.total));
    o.progress.style.width=clamp(t/o.total*100,0,100)+'%';
    if(t>=o.total){try{rec.stop();}catch(e){}return;}
    requestAnimationFrame(loop);
  })();
}
function playGenPreview(kind,total,draw,infoEl,btn,speakFn){
  if(genPlay.kind===kind){stopGenPreviews();draw(0);return;}
  stopGenPreviews();
  genPlay.kind=kind;btn.textContent='⏸ Stop';
  if(speakFn)speakFn();
  var start=performance.now();
  (function loop(){
    if(genPlay.kind!==kind)return;
    var t=(performance.now()-start)/1000;
    if(t>=total){stopGenPreviews();draw(0);return;}
    draw(t);
    genPlay.raf=requestAnimationFrame(loop);
  })();
}

/* ---- Text to Video ---- */
var tv={mode:'auto',bg:'sky',pos:'middle',anim:'fade',audioFile:null,capStyle:'bold'};
var tvCanvas=$('tvCanvas'),tvCtx=tvCanvas.getContext('2d');
var TV_BG={
  sky:['#7dd3fc','#0284c7','#075985'],sunset:['#fda4af','#f97316','#7c2d12'],
  ocean:['#67e8f9','#0891b2','#164e63'],night:['#1e293b','#0f172a','#020617'],
  white:['#ffffff','#f0f9ff','#e0f2fe'],black:['#27272a','#09090b','#000000']
};
function tvScenes(){return splitScenes($('tvScript').value);}
function tvDurations(scenes){
  return scenes.map(function(s){return sceneDuration(s,tv.mode,Number($('tvSeconds').value));});
}
function tvTotal(){var d=tvDurations(tvScenes());return d.reduce(function(a,b){return a+b;},0);}
function drawTV(t){
  var W=tvCanvas.width,H=tvCanvas.height,ctx=tvCtx;
  var cols=TV_BG[tv.bg]||TV_BG.sky;
  var g=ctx.createLinearGradient(0,0,0,H);
  g.addColorStop(0,cols[0]);g.addColorStop(0.55,cols[1]);g.addColorStop(1,cols[2]);
  ctx.fillStyle=g;ctx.fillRect(0,0,W,H);
  /* soft decorative circles, slow drift */
  ctx.save();ctx.globalAlpha=0.16;ctx.fillStyle='#ffffff';
  for(var i=0;i<5;i++){
    var cx=(i*137+((t*14*(i+1))%(W+180))-90),cy=110+i*185;
    ctx.beginPath();ctx.arc(cx,cy,52+i*13,0,Math.PI*2);ctx.fill();
  }
  ctx.restore();
  var scenes=tvScenes();
  var title=$('tvTitle').value.trim();
  var light=(tv.bg==='white');
  ctx.textAlign='center';ctx.textBaseline='middle';
  if(title){
    ctx.font='800 34px system-ui,sans-serif';
    ctx.fillStyle=light?'#075985':'rgba(255,255,255,.92)';
    ctx.shadowColor='rgba(0,0,0,.35)';ctx.shadowBlur=8;
    drawWrapped(ctx,title,W/2,86,W-70,42);
    ctx.shadowBlur=0;
  }
  if(!scenes.length){
    ctx.font='800 46px system-ui,sans-serif';
    ctx.fillStyle=light?'#0369a1':'#ffffff';
    drawWrapped(ctx,'✍️ Write your script below',W/2,H/2,W-80,58);
    $('tvInfo').textContent='Write script below 👇';
    $('tvSceneInfo').textContent='';
    return;
  }
  var durs=tvDurations(scenes),total=durs.reduce(function(a,b){return a+b;},0);
  var acc=0,idx=scenes.length-1,local=durs[idx];
  for(var j=0;j<scenes.length;j++){
    if(t<acc+durs[j]){idx=j;local=t-acc;break;}
    acc+=durs[j];
  }
  var prog=clamp(local/durs[idx],0,1);
  var size=Number($('tvCaptionSize').value);
  var cy=tv.pos==='top'?H*0.24:(tv.pos==='bottom'?H*0.78:H*0.5);
  var alpha=1,dy=0,scale=1;
  if(tv.anim==='fade')alpha=clamp(Math.min(prog*4,(1-prog)*4),0,1);
  if(tv.anim==='slide'){var sp=clamp(prog*3.2,0,1);dy=(1-sp)*90;alpha=sp;}
  if(tv.anim==='zoom'){var zp=clamp(prog*3,0,1);scale=0.72+0.28*zp;alpha=zp;}
  ctx.save();
  ctx.globalAlpha=alpha;
  ctx.translate(W/2,cy+dy);ctx.scale(scale,scale);ctx.translate(-W/2,-cy);
  ctx.font='900 '+size+'px system-ui,sans-serif';
  ctx.lineWidth=Math.max(4,size/9);ctx.strokeStyle='rgba(0,0,0,.55)';
  ctx.fillStyle=$('tvCaptionColor').value;
  var lines=wrapLines(ctx,scenes[idx],W-72);
  var lh=size*1.22,y0=cy-(lines.length-1)*lh/2;
  if(tv.capStyle==='sky'||tv.capStyle==='news'){
    var maxTw=0;lines.forEach(function(l){maxTw=Math.max(maxTw,ctx.measureText(l).width);});
    ctx.save();ctx.globalAlpha=alpha;
    ctx.fillStyle=tv.capStyle==='news'?'rgba(185,28,28,.92)':'rgba(2,90,140,.78)';
    var bx=tv.capStyle==='news'?0:W/2-maxTw/2-26,bw=tv.capStyle==='news'?W:maxTw+52;
    var by=y0-lh/2-14,bh=lines.length*lh+28;
    ctx.beginPath();
    if(tv.capStyle!=='news'&&ctx.roundRect)ctx.roundRect(bx,by,bw,bh,26);else ctx.rect(bx,by,bw,bh);
    ctx.fill();ctx.restore();
  }
  lines.forEach(function(l,k){ctx.strokeText(l,W/2,y0+k*lh);ctx.fillText(l,W/2,y0+k*lh);});
  ctx.restore();
  /* progress + scene dots */
  ctx.fillStyle='rgba(255,255,255,.35)';ctx.fillRect(28,H-42,W-56,7);
  ctx.fillStyle=light?'#0284c7':'#ffffff';
  ctx.fillRect(28,H-42,(W-56)*clamp(t/Math.max(0.01,total),0,1),7);
  $('tvInfo').textContent='Scene '+(idx+1)+' / '+scenes.length+' • '+fmt(total)+' total';
  $('tvSceneInfo').textContent=scenes.length+' scene(s) • about '+fmt(total)+' video';
}
function tvSpeak(){
  if(!window.speechSynthesis){toast('Voice not supported in this browser.');return;}
  speechSynthesis.cancel();
  var scenes=tvScenes();
  if(!scenes.length){toast('Write script first.');return;}
  var sel=$('tvVoice'),voices=speechSynthesis.getVoices();
  scenes.forEach(function(s){
    var u=new SpeechSynthesisUtterance(s);
    var v=voices[Number(sel.value)];
    if(v)u.voice=v;
    u.rate=Number($('tvRate').value)/100;
    u.pitch=Number($('tvPitch').value)/100;
    speechSynthesis.speak(u);
  });
}
function populateVoices(){
  if(!window.speechSynthesis)return;
  var sel=$('tvVoice'),voices=speechSynthesis.getVoices();
  var keep=sel.value;sel.innerHTML='';
  if(!voices.length){var o=document.createElement('option');o.textContent='Default voice';o.value='';sel.appendChild(o);return;}
  voices.forEach(function(v,i){
    var o=document.createElement('option');o.value=i;
    o.textContent=v.name+' ('+v.lang+')';sel.appendChild(o);
  });
  if(keep)sel.value=keep;
}
if(window.speechSynthesis){populateVoices();speechSynthesis.onvoiceschanged=populateVoices;}
chipGroup('tvDurationMode','data-mode',function(v){tv.mode=v;drawTV(0);});
chipGroup('tvBg','data-bg',function(v){tv.bg=v;drawTV(0);});
chipGroup('tvCaptionPos','data-pos',function(v){tv.pos=v;drawTV(0);});
chipGroup('tvAnim','data-anim',function(v){tv.anim=v;drawTV(0.6);});
['tvTitle','tvScript'].forEach(function(id){$(id).addEventListener('input',function(){drawTV(0);});});
[['tvSeconds','tvSecondsVal','s'],['tvCaptionSize','tvCaptionSizeVal',''],['tvRate','tvRateVal','%'],['tvPitch','tvPitchVal','%']]
.forEach(function(r){
  $(r[0]).addEventListener('input',function(e){$(r[1]).textContent=e.target.value+r[2];drawTV(0);});
});
$('tvCaptionColor').addEventListener('input',function(){drawTV(0);});
$('tvSample').addEventListener('click',function(){
  $('tvTitle').value='Never Give Up';
  $('tvScript').value='A small turtle wanted to climb the big mountain.\nEveryone laughed and said, you are too slow.\nBut the turtle walked one step every day.\nSlowly, slowly, he reached the top.\nNever give up. Small steps win big dreams.';
  drawTV(0);toast('Sample script ready ✨ Press Play');
});
$('tvSpeak').addEventListener('click',function(){
  if(!tvScenes().length){toast('Write script first.');return;}
  playGenPreview('tv',Math.max(1,tvTotal()),drawTV,$('tvInfo'),$('tvPlay'),tvSpeak);
});
$('tvPlay').addEventListener('click',function(){
  if(!tvScenes().length){toast('Write script first.');return;}
  playGenPreview('tv',Math.max(1,tvTotal()),drawTV,$('tvInfo'),$('tvPlay'),null);
});
$('tvAudioInput').addEventListener('change',function(e){
  if(e.target.files[0]){
    tv.audioFile=e.target.files[0];
    $('tvAudioInfo').textContent='🎵 '+tv.audioFile.name+' — will be inside export.';
    $('tvAudioClear').classList.remove('hidden');
  }
  e.target.value='';
});
$('tvAudioClear').addEventListener('click',function(){
  tv.audioFile=null;$('tvAudioInfo').textContent='No audio file added.';
  $('tvAudioClear').classList.add('hidden');
});
function tvExport(){
  if(!tvScenes().length){toast('Write script first.');return;}
  remember('Text to Video',$('tvTitle').value.trim()||'script video');
  exportCanvasVideo({canvas:tvCanvas,total:Math.max(0.5,tvTotal()),draw:drawTV,
    audioFile:tv.audioFile,status:$('tvStatus'),progressWrap:$('tvProgressWrap'),
    progress:$('tvProgress'),filename:'jalali-text-video'});
}
$('tvExport').addEventListener('click',tvExport);
$('tvExportTop').addEventListener('click',tvExport);

/* ---- Photo to Video ---- */
var pv={photos:[],motion:'zoomin',transition:'fade',aspect:'9:16',filter:'Original',audioFile:null,capStyle:'bold',capColor:'#ffffff',capScale:1};
var pvCanvas=$('pvCanvas'),pvCtx=pvCanvas.getContext('2d');
function pvTotal(){return pv.photos.length*Number($('pvSeconds').value);}
function pvPresetFilters(){
  var p=PRESETS.filter(function(x){return x.name===pv.filter;})[0];
  var f=defaultFilters();
  if(p)Object.keys(p.v).forEach(function(k){f[k]=p.v[k];});
  return f;
}
function drawPVPhoto(ctx,img,W,H,prog,alpha,slideX){
  var base=Math.max(W/img.naturalWidth,H/img.naturalHeight);
  var scale=base,ox=0,oy=0;
  if(pv.motion==='zoomin')scale=base*(1.02+0.16*prog);
  if(pv.motion==='zoomout')scale=base*(1.18-0.16*prog);
  if(pv.motion==='panleft'){scale=base*1.14;ox=(0.5-prog)*W*0.09;}
  if(pv.motion==='panright'){scale=base*1.14;ox=(prog-0.5)*W*0.09;}
  var w=img.naturalWidth*scale,h=img.naturalHeight*scale;
  ctx.save();ctx.globalAlpha=alpha;
  try{ctx.filter=filterCSS(pvPresetFilters());}catch(e){}
  ctx.drawImage(img,(W-w)/2+ox+(slideX||0),(H-h)/2+oy,w,h);
  ctx.restore();
}
function drawPV(t){
  var W=pvCanvas.width,H=pvCanvas.height,ctx=pvCtx;
  ctx.fillStyle='#0b1220';ctx.fillRect(0,0,W,H);
  $('pvEmpty').style.display=pv.photos.length?'none':'grid';
  if(!pv.photos.length){$('pvInfo').textContent='No photos yet';return;}
  var per=Number($('pvSeconds').value),total=pvTotal();
  var idx=clamp(Math.floor(t/per),0,pv.photos.length-1);
  var local=t-idx*per,prog=clamp(local/per,0,1);
  drawPVPhoto(ctx,pv.photos[idx].img,W,H,prog,1,0);
  var transDur=Math.min(0.6,per*0.3);
  if(pv.transition!=='none'&&idx<pv.photos.length-1&&local>per-transDur){
    var tp=clamp((local-(per-transDur))/transDur,0,1);
    if(pv.transition==='fade')drawPVPhoto(ctx,pv.photos[idx+1].img,W,H,0,tp,0);
    if(pv.transition==='slide')drawPVPhoto(ctx,pv.photos[idx+1].img,W,H,0,1,(1-tp)*W);
  }
  var cap=$('pvCaption').value.trim();
  if(cap){
    ctx.save();ctx.textAlign='center';ctx.textBaseline='middle';
    ctx.font='900 '+Math.round(W*0.072*pv.capScale)+'px system-ui,sans-serif';
    ctx.lineWidth=7;ctx.strokeStyle='rgba(0,0,0,.6)';ctx.fillStyle=pv.capColor;
    var lines=wrapLines(ctx,cap,W-64),lh=W*0.09*pv.capScale,y0=H*0.86-(lines.length-1)*lh/2;
    if(pv.capStyle==='sky'||pv.capStyle==='news'){
      var maxTw=0;lines.forEach(function(l){maxTw=Math.max(maxTw,ctx.measureText(l).width);});
      ctx.fillStyle=pv.capStyle==='news'?'rgba(185,28,28,.92)':'rgba(2,90,140,.78)';
      var bx=pv.capStyle==='news'?0:W/2-maxTw/2-24,bw=pv.capStyle==='news'?W:maxTw+48;
      ctx.beginPath();
      if(pv.capStyle!=='news'&&ctx.roundRect)ctx.roundRect(bx,y0-lh/2-12,bw,lines.length*lh+24,24);
      else ctx.rect(bx,y0-lh/2-12,bw,lines.length*lh+24);
      ctx.fill();ctx.fillStyle=pv.capColor;
    }
    lines.forEach(function(l,k){ctx.strokeText(l,W/2,y0+k*lh);ctx.fillText(l,W/2,y0+k*lh);});
    ctx.restore();
  }
  ctx.fillStyle='rgba(255,255,255,.35)';ctx.fillRect(24,H-34,W-48,6);
  ctx.fillStyle='#38bdf8';ctx.fillRect(24,H-34,(W-48)*clamp(t/Math.max(0.01,total),0,1),6);
  $('pvInfo').textContent='Photo '+(idx+1)+' / '+pv.photos.length+' • '+fmt(total)+' total';
}
function renderPVList(){
  var box=$('pvList');box.innerHTML='';
  pv.photos.forEach(function(p,i){
    var row=document.createElement('div');row.className='pv-item';
    var im=document.createElement('img');im.src=p.url;im.alt='';
    var nm=document.createElement('span');nm.className='pv-name';
    nm.textContent=(i+1)+'. '+p.name;
    row.appendChild(im);row.appendChild(nm);
    [['↑',function(){if(i>0){var x=pv.photos[i-1];pv.photos[i-1]=pv.photos[i];pv.photos[i]=x;renderPVList();drawPV(0);}}],
     ['↓',function(){if(i<pv.photos.length-1){var x=pv.photos[i+1];pv.photos[i+1]=pv.photos[i];pv.photos[i]=x;renderPVList();drawPV(0);}}],
     ['✕',function(){try{URL.revokeObjectURL(p.url);}catch(e){}pv.photos.splice(i,1);renderPVList();drawPV(0);}]
    ].forEach(function(bd){
      var b=document.createElement('button');b.textContent=bd[0];
      b.setAttribute('aria-label',bd[0]);b.addEventListener('click',bd[1]);row.appendChild(b);
    });
    box.appendChild(row);
  });
  drawPV(0);
}
function addPVFiles(files){
  var list=Array.prototype.slice.call(files||[]);
  if(!list.length)return;
  var loaded=0;
  list.forEach(function(file){
    var url=URL.createObjectURL(file),img=new Image();
    img.onload=function(){
      pv.photos.push({img:img,name:file.name,url:url,file:file});
      loaded++;
      if(loaded===list.length){renderPVList();remember('Photo to Video',pv.photos.length+' photos');toast(pv.photos.length+' photo(s) ready 🖼️🎬');}
    };
    img.onerror=function(){loaded++;toast('One photo could not open.');if(loaded===list.length)renderPVList();};
    img.src=url;
  });
}
$('pvInput').addEventListener('change',function(e){addPVFiles(e.target.files);e.target.value='';});
$('pvInput2').addEventListener('change',function(e){addPVFiles(e.target.files);e.target.value='';});
chipGroup('pvMotion','data-motion',function(v){pv.motion=v;drawPV(0.8);});
chipGroup('pvTransition','data-transition',function(v){pv.transition=v;drawPV(0);});
chipGroup('pvAspect','data-aspect',function(v){
  pv.aspect=v;
  if(v==='9:16'){pvCanvas.width=540;pvCanvas.height=960;}
  if(v==='1:1'){pvCanvas.width=720;pvCanvas.height=720;}
  if(v==='16:9'){pvCanvas.width=960;pvCanvas.height=540;}
  drawPV(0);
});
(function(){
  var box=$('pvFilter');
  PRESETS.forEach(function(p,i){
    var b=document.createElement('button');
    b.className='chip'+(i===0?' active':'');b.textContent=p.name;
    b.addEventListener('click',function(){
      box.querySelectorAll('.chip').forEach(function(x){x.classList.remove('active');});
      b.classList.add('active');pv.filter=p.name;drawPV(0.8);
    });
    box.appendChild(b);
  });
})();
$('pvSeconds').addEventListener('input',function(e){$('pvSecondsVal').textContent=e.target.value+'s';drawPV(0);});
$('pvCaption').addEventListener('input',function(){drawPV(0);});
$('pvAudioInput').addEventListener('change',function(e){
  if(e.target.files[0]){
    pv.audioFile=e.target.files[0];
    $('pvAudioInfo').textContent='🎵 '+pv.audioFile.name+' — will be inside export.';
    $('pvAudioClear').classList.remove('hidden');
  }
  e.target.value='';
});
$('pvAudioClear').addEventListener('click',function(){
  pv.audioFile=null;$('pvAudioInfo').textContent='No audio file. Export will be silent.';
  $('pvAudioClear').classList.add('hidden');
});
$('pvPlay').addEventListener('click',function(){
  if(!pv.photos.length){toast('Add photos first.');return;}
  playGenPreview('pv',Math.max(0.5,pvTotal()),drawPV,$('pvInfo'),$('pvPlay'),null);
});
function pvExport(){
  if(!pv.photos.length){toast('Add photos first.');return;}
  remember('Photo to Video',pv.photos.length+' photos');
  exportCanvasVideo({canvas:pvCanvas,total:Math.max(0.5,pvTotal()),draw:drawPV,
    audioFile:pv.audioFile,status:$('pvStatus'),progressWrap:$('pvProgressWrap'),
    progress:$('pvProgress'),filename:'jalali-photo-video'});
}
$('pvExport').addEventListener('click',pvExport);
$('pvExportTop').addEventListener('click',pvExport);
drawTV(0);drawPV(0);

/* ---- v8 home search/templates + generator templates ---- */
function clickChip(groupId,attr,value){
  var box=$(groupId);if(!box)return;
  box.querySelectorAll('.chip').forEach(function(c){if(c.getAttribute(attr)===value)c.click();});
}
function setRange(id,value){
  var el=$(id);if(!el)return;el.value=value;
  el.dispatchEvent(new Event('input',{bubbles:true}));
}
(function initHomeSearch(){
  var input=$('homeSearch');if(!input)return;
  input.addEventListener('input',function(){
    var q=input.value.trim().toLowerCase(),shown=0;
    document.querySelectorAll('[data-open]').forEach(function(card){
      var hay=((card.getAttribute('data-search')||'')+' '+card.textContent).toLowerCase();
      var ok=!q||hay.indexOf(q)>=0;
      card.classList.toggle('hidden',!ok);if(ok)shown++;
    });
    $('homeSearchEmpty').classList.toggle('hidden',shown>0);
  });
})();
document.querySelectorAll('[data-template]').forEach(function(b){
  b.addEventListener('click',function(){
    var kind=b.getAttribute('data-template');
    if(kind==='reel'){showScreen('video');clickChip('videoAspect','data-aspect','9:16');toast('Reel template 📱 Open a video — shape 9:16 ready.');}
    if(kind==='story'){showScreen('photo');clickChip('cropChips','data-crop','9:16');toast('Story template 🌈 Open a photo — crop 9:16 ready.');}
    if(kind==='youtube'){showScreen('video');clickChip('videoAspect','data-aspect','16:9');toast('YouTube template ▶️ Open a video — shape 16:9 ready.');}
    if(kind==='square'){showScreen('photo');clickChip('cropChips','data-crop','1:1');toast('Square template ⬜ Open a photo — crop 1:1 ready.');}
  });
});
function applyTvCaptionStyle(style){
  tv.capStyle=style;
  var conf={bold:{color:'#ffffff',size:52},yellow:{color:'#fde047',size:56},sky:{color:'#ffffff',size:50},kids:{color:'#fef08a',size:66},news:{color:'#ffffff',size:44}}[style]||{color:'#ffffff',size:52};
  $('tvCaptionColor').value=conf.color;setRange('tvCaptionSize',conf.size);
  clickChip('tvCaptionPos','data-pos',style==='news'?'bottom':(style==='kids'?'middle':'middle'));
  drawTV(0.6);
}
chipGroup('tvCaptionStyle','data-capstyle',applyTvCaptionStyle);
chipGroup('tvTemplates','data-tvtemplate',function(kind){
  if(kind==='kids'){
    clickChip('tvBg','data-bg','sky');clickChip('tvAnim','data-anim','zoom');
    clickChip('tvCaptionStyle','data-capstyle','kids');
    if(!$('tvScript').value.trim()){$('tvTitle').value='Funny Animals';$('tvScript').value='Milo the monkey said, banana-rama!\nCoco the parrot laughed, tummy drum-drum!\nBruno the elephant shared bananas with everyone.\nSharing makes every heart happy!';}
    toast('Kids cartoon template 🧒');
  }
  if(kind==='ship'){
    clickChip('tvBg','data-bg','ocean');clickChip('tvAnim','data-anim','slide');
    clickChip('tvCaptionStyle','data-capstyle','sky');
    if(!$('tvScript').value.trim()){$('tvTitle').value='Ship Life';$('tvScript').value='Giant waves hit the ship.\nCrew held strong inside the bridge.\nThe ocean is powerful, respect nature.';}
    toast('Ship template 🚢');
  }
  if(kind==='funny'){
    clickChip('tvBg','data-bg','sunset');clickChip('tvAnim','data-anim','zoom');
    clickChip('tvCaptionStyle','data-capstyle','yellow');
    if(!$('tvScript').value.trim()){$('tvTitle').value='Funny Moment';$('tvScript').value='Wait for it…\nBoing! That was not the plan!\nEveryone laughed together.';}
    toast('Funny template 😂');
  }
  if(kind==='news'){
    clickChip('tvBg','data-bg','night');clickChip('tvAnim','data-anim','fade');
    clickChip('tvCaptionStyle','data-capstyle','news');
    if(!$('tvScript').value.trim()){$('tvTitle').value='Breaking News';$('tvScript').value='Breaking news today.\nHere is what happened.\nStay tuned for more updates.';}
    toast('News template 📰');
  }
  drawTV(0.6);
});
function applyPvCaptionStyle(style){
  pv.capStyle=style;
  var conf={bold:{color:'#ffffff',scale:1},yellow:{color:'#fde047',scale:1.05},sky:{color:'#ffffff',scale:0.95},kids:{color:'#fef08a',scale:1.25},news:{color:'#ffffff',scale:0.9}}[style]||{color:'#ffffff',scale:1};
  pv.capColor=conf.color;pv.capScale=conf.scale;drawPV(0.8);
}
chipGroup('pvCaptionStyle','data-pvcap',applyPvCaptionStyle);
function clickPvFilter(name){
  var box=$('pvFilter');if(!box)return;
  box.querySelectorAll('.chip').forEach(function(c){if(c.textContent===name)c.click();});
}
chipGroup('pvTemplates','data-pvtemplate',function(kind){
  if(kind==='kids'){
    clickChip('pvAspect','data-aspect','9:16');clickChip('pvMotion','data-motion','zoomin');
    clickChip('pvTransition','data-transition','fade');clickPvFilter('Sky Pop');
    clickChip('pvCaptionStyle','data-pvcap','kids');setRange('pvSeconds',2.5);
    if(!$('pvCaption').value.trim())$('pvCaption').value='Funny Animals 🐵🦜🐘';
    toast('Kids cartoon template 🧒 Add photos!');
  }
  if(kind==='ship'){
    clickChip('pvAspect','data-aspect','9:16');clickChip('pvMotion','data-motion','panright');
    clickChip('pvTransition','data-transition','fade');clickPvFilter('Cool');
    clickChip('pvCaptionStyle','data-pvcap','sky');setRange('pvSeconds',3.5);
    if(!$('pvCaption').value.trim())$('pvCaption').value='Ship Life 🚢🌊';
    toast('Ship template 🚢 Add photos!');
  }
  if(kind==='funny'){
    clickChip('pvAspect','data-aspect','9:16');clickChip('pvMotion','data-motion','zoomout');
    clickChip('pvTransition','data-transition','slide');clickPvFilter('Vivid');
    clickChip('pvCaptionStyle','data-pvcap','yellow');setRange('pvSeconds',2);
    if(!$('pvCaption').value.trim())$('pvCaption').value='Wait for it 😂';
    toast('Funny template 😂 Add photos!');
  }
  if(kind==='news'){
    clickChip('pvAspect','data-aspect','16:9');clickChip('pvMotion','data-motion','none');
    clickChip('pvTransition','data-transition','fade');clickPvFilter('Original');
    clickChip('pvCaptionStyle','data-pvcap','news');setRange('pvSeconds',4);
    if(!$('pvCaption').value.trim())$('pvCaption').value='Breaking News';
    toast('News template 📰 Add photos!');
  }
  drawPV(0.8);
});

/* ---- Backend server (v10, Render pre-connected; Pixabay/Pexels footage) ---- */
var DEFAULT_BACKEND_URL='https://jalali-edit.onrender.com';
function backendUrl(){
  var v=null;
  try{v=localStorage.getItem('jalali-editor-backend');}catch(e){}
  if(v===null)v=DEFAULT_BACKEND_URL; /* nothing saved yet -> pre-connected Render */
  return String(v||'').replace(/\/+$/,'');
}
function saveBackendUrl(v){
  try{localStorage.setItem('jalali-editor-backend',v);}catch(e){}
}
function setBackendStatus(msg){var el=$('backendStatus');if(el)el.textContent=msg;}
function pexelsKey(){
  var v='';
  try{v=localStorage.getItem('jalali-editor-pexels-key')||'';}catch(e){}
  return v;
}
(function initPexelsKey(){
  var input=$('pexelsKey');if(!input)return;
  var status=$('pexelsKeyStatus');
  function show(){
    if(status)status.textContent=input.value.trim()
      ?'✅ Pexels key saved on this phone. Real footage ready with backend (Pixabay in Render is fallback).'
      :'No Pexels key saved on this phone — real footage can still work if PIXABAY_API_KEY is set in Render Environment; otherwise colour background.';
  }
  input.value=pexelsKey();show();
  input.addEventListener('change',function(){
    var v=input.value.trim();
    try{
      if(v)localStorage.setItem('jalali-editor-pexels-key',v);
      else localStorage.removeItem('jalali-editor-pexels-key');
    }catch(e){}
    show();
  });
})();
(function initBackend(){
  var input=$('backendUrl');if(!input)return;
  input.value=backendUrl();
  if(input.value===DEFAULT_BACKEND_URL)
    setBackendStatus('✅ Pre-connected: '+input.value+' — open Settings or tap Test connection to check it.');
  else if(input.value)
    setBackendStatus('Saved backend: '+input.value+' — tap Test connection to check it.');
  else
    setBackendStatus('No backend connected. Paste a server address, or clear-and-reopen to restore the Render default.');
  input.addEventListener('change',function(){
    var v=input.value.trim().replace(/\/+$/,'');
    saveBackendUrl(v); /* empty string is saved on purpose: user cleared it */
    setBackendStatus(v?('Saved backend: '+v+' — tap Test connection to check it.'):'No backend connected yet.');
  });
})();
function backendFetch(path,opts){
  var base=backendUrl();
  if(!base)return Promise.reject(new Error('NO_BACKEND'));
  opts=opts||{};
  if(window.AbortController&&!opts.signal){
    var ctl=new AbortController();opts.signal=ctl.signal;
    setTimeout(function(){ctl.abort();},300000);
  }
  return fetch(base+path,opts).then(function(res){
    return res.json().catch(function(){return {};}).then(function(data){
      if(!res.ok)throw new Error((data&&data.detail)||('Server error '+res.status));
      return data;
    });
  });
}
function backendErrorText(err){
  if(err&&err.message==='NO_BACKEND')
    return 'Backend URL is empty. Go Settings ⚙️ → Backend URL and paste '+DEFAULT_BACKEND_URL+' (your Render server), then Test connection. Browser Export above still works without backend.';
  return 'Backend failed: '+((err&&err.message)||err)+'. Check server is running and Backend URL in Settings ⚙️ is correct.';
}
function checkBackendConnection(showBusy){
  var input=$('backendUrl');
  var v=input?input.value.trim().replace(/\/+$/,''):backendUrl();
  saveBackendUrl(v);
  if(!v){setBackendStatus('Paste your backend address first, e.g. '+DEFAULT_BACKEND_URL);return Promise.resolve(false);}
  if(showBusy)setBusy(true,'Testing backend connection…');
  setBackendStatus('⏳ Checking connection to '+v+' … (free Render may take up to a minute to wake)');
  return backendFetch('/health').then(function(d){
    if(showBusy)setBusy(false);
    var keys=d.keys_present||{};
    var footageReady=!!(keys.pexels||keys.pixabay||pexelsKey());
    setBackendStatus('✅ Connected! '+(d.service||'backend')+' v'+(d.version||'?')+
      ' • ffmpeg '+(d.ffmpeg?'ready':'MISSING')+
      ' • voice '+(d.edge_tts_installed?'ready':'not installed')+
      ' • Real footage '+(footageReady?'ready 🎞️':'no key — colour background (add PIXABAY_API_KEY in Render Environment)'));
    if(showBusy)toast('Backend connected ✅');
    return true;
  }).catch(function(err){
    if(showBusy)setBusy(false);
    setBackendStatus('❌ Not connected yet. '+backendErrorText(err));
    return false;
  });
}
window.checkBackendConnection=checkBackendConnection;
$('backendTestBtn').addEventListener('click',function(){checkBackendConnection(true);});
function backendDownload(data,statusEl,progressWrap,progressEl){
  var base=backendUrl();
  statusEl.textContent='Downloading finished video…';
  return fetch(base+data.download_url).then(function(res){
    if(!res.ok)throw new Error('Download failed ('+res.status+')');
    return res.blob();
  }).then(function(blob){
    downloadBlob(blob,data.file||'jalali-backend-video.mp4');
    if(progressEl)progressEl.style.width='100%';
    var extra=(data.voice_status||data.audio_status||'');
    if(data.footage_status){
      extra+=' 🎞️ Footage: '+data.footage_status+'.';
      if(data.footage_sources&&data.footage_sources.length){
        var names=data.footage_sources.map(function(s){return s.creator;})
          .filter(function(n,i,a){return n&&a.indexOf(n)===i;});
        var srcNames=data.footage_sources.map(function(s){return s.source;})
          .filter(function(n,i,a){return n&&a.indexOf(n)===i;});
        if(names.length)extra+=' Clips by '+names.join(', ')+
          (srcNames.length?' via '+srcNames.join(' + '):'')+'.';
      }
    }
    statusEl.textContent='✅ Backend video downloaded ('+(data.duration_seconds||'?')+'s). '+extra;
    toast('Backend video ready ✅');
  }).finally(function(){
    setBusy(false);
    setTimeout(function(){if(progressWrap)progressWrap.classList.add('hidden');},1200);
  });
}
$('tvBackendBtn').addEventListener('click',function(){
  if(!tvScenes().length){toast('Write script first.');return;}
  var status=$('tvStatus'),wrap=$('tvProgressWrap'),bar=$('tvProgress');
  wrap.classList.remove('hidden');bar.style.width='15%';
  var useFootage=!$('tvFootage')||$('tvFootage').checked;
  setBusy(true,'Backend is making your video…');
  status.textContent=useFootage
    ?'🖥️ Sending script to backend… finding real footage + voice. Keep page open.'
    :'🖥️ Sending script to backend… rendering real MP4 with voice. Keep page open.';
  remember('Text to Video (backend)',$('tvTitle').value.trim()||'script video');
  backendFetch('/text-to-video',{
    method:'POST',
    headers:{'Content-Type':'application/json'},
    body:JSON.stringify({
      title:$('tvTitle').value.trim(),
      script:$('tvScript').value,
      background:tv.bg,
      seconds_per_scene:tv.mode==='manual'?Number($('tvSeconds').value):null,
      footage:useFootage,
      mode:useFootage?'footage':'background',
      pexels_api_key:useFootage?pexelsKey():''
    })
  }).then(function(data){
    bar.style.width='85%';
    return backendDownload(data,status,wrap,bar);
  }).catch(function(err){
    setBusy(false);wrap.classList.add('hidden');
    status.textContent=backendErrorText(err);
    toast('Backend not ready — see message');
  });
});
$('pvBackendBtn').addEventListener('click',function(){
  if(!pv.photos.length){toast('Add photos first.');return;}
  var status=$('pvStatus'),wrap=$('pvProgressWrap'),bar=$('pvProgress');
  wrap.classList.remove('hidden');bar.style.width='15%';
  setBusy(true,'Backend is making your video…');
  status.textContent='🖥️ Uploading photos to backend… rendering real MP4. Keep page open.';
  remember('Photo to Video (backend)',pv.photos.length+' photos');
  var fd=new FormData();
  pv.photos.forEach(function(p){
    if(p.file)fd.append('photos',p.file,p.name);
  });
  fd.append('duration',String(Number($('pvSeconds').value)));
  fd.append('motion',pv.motion);
  fd.append('caption',$('pvCaption').value.trim());
  fd.append('transition',pv.transition);
  fd.append('aspect',pv.aspect);
  if(pv.audioFile)fd.append('audio',pv.audioFile,pv.audioFile.name);
  backendFetch('/photo-to-video',{method:'POST',body:fd}).then(function(data){
    bar.style.width='85%';
    return backendDownload(data,status,wrap,bar);
  }).catch(function(err){
    setBusy(false);wrap.classList.add('hidden');
    status.textContent=backendErrorText(err);
    toast('Backend not ready — see message');
  });
});

/* v11 Bento home tiles — Recent/Settings open the existing Settings screen */
(function(){
  function openSettings(){var b=document.getElementById('settingsBtn');if(b)b.click();}
  var r=document.getElementById('homeRecentBtn');if(r)r.addEventListener('click',openSettings);
  var s=document.getElementById('homeSettingsBtn');if(s)s.addEventListener('click',openSettings);
})();

/* v12 home — recents row + bottom tab bar mapped to existing screens */
(function(){
  var kinds={photo:'🖼 Photo',video:'🎬 Video',voice:'🎙 Voice',textvideo:'✍️ Text to Video',photovideo:'🖼 Photo to Video'};
  function renderHomeRecents(){
    var row=document.getElementById('homeRecentRow');if(!row)return;
    var list=[];try{list=JSON.parse(localStorage.getItem('jalali-editor-recent')||'[]');}catch(e){}
    row.innerHTML='';
    var items=list.length?list.slice(0,8):Object.keys(kinds).map(function(k){return{kind:k,name:kinds[k]};});
    items.forEach(function(r){
      var b=document.createElement('button');b.className='cc-recent';b.type='button';
      var s=document.createElement('span');s.textContent=(list.length?'✂ ':'')+(r.name||kinds[r.kind]||r.kind);b.appendChild(s);
      b.addEventListener('click',function(){if(kinds[r.kind])showScreen(r.kind);});
      row.appendChild(b);
    });
  }
  renderHomeRecents();
  var back=document.getElementById('backBtn');if(back)back.addEventListener('click',function(){setTimeout(renderHomeRecents,60);});
  function goTemplates(){var t=document.getElementById('ccTemplates');if(t)t.scrollIntoView({behavior:'smooth',block:'center'});}
  var tt=document.getElementById('ccTemplatesTool');if(tt)tt.addEventListener('click',goTemplates);
  document.querySelectorAll('[data-cc-tab]').forEach(function(tab){
    tab.addEventListener('click',function(){
      document.querySelectorAll('[data-cc-tab]').forEach(function(t){t.classList.toggle('active',t===tab);});
      var k=tab.getAttribute('data-cc-tab');
      if(k==='edit'){renderHomeRecents();var h=document.getElementById('screen-home');if(h)h.scrollTop=0;}
      else if(k==='templates')goTemplates();
      else if(k==='ailab')showScreen('textvideo');
      else{var b=document.getElementById('settingsBtn');if(b)b.click();}
    });
  });
})();

/* v14 timeline UI wiring */
(function(){
  function tab(panel,label){
    var nav=document.querySelector('[data-tabs="video"]');if(!nav)return;
    nav.querySelectorAll('.tab').forEach(function(t){
      var on=t.getAttribute('data-panel')===panel&&(!label||t.textContent.indexOf(label)>=0);
      t.classList.toggle('active',on);t.setAttribute('aria-selected',on?'true':'false');
    });
    document.querySelectorAll('#screen-video .tab-panel').forEach(function(p){p.classList.toggle('active',p.id===panel);});
  }
  var close=$('veClose');if(close)close.addEventListener('click',function(){showScreen('home');});
  var fs=$('veFullscreen');if(fs)fs.addEventListener('click',function(){
    var st=$('videoStage');
    if(document.fullscreenElement)document.exitFullscreen();
    else if(st.requestFullscreen)st.requestFullscreen().catch(function(){toast('Fullscreen not available here.');});
  });
  var clip=$('veClipper');if(clip)clip.addEventListener('click',function(){tab('v-trim','Edit');toast('AI clipper: set Start / End on the timeline ✂');});
  var cover=$('veCoverBtn');if(cover)cover.addEventListener('click',function(){tab('v-export','Export');});
  var aa=$('veAddAudio');if(aa)aa.addEventListener('click',function(){tab('v-sound','Audio');});
  var at=$('veAddText');if(at)at.addEventListener('click',function(){tab('v-text','Text');var i=$('videoText');if(i)i.focus();});
  var add=$('veAddInput');if(add)add.addEventListener('change',function(){
    var files=Array.prototype.slice.call(add.files||[]);add.value='';
    if(!files.length)return;
    Promise.all(files.map(probeClip)).then(function(clips){
      var wasEmpty=!video.clips.length;
      video.clips=video.clips.concat(clips);saveClipTrim();
      if(wasEmpty)loadClip(0,false);else renderClipThumbs();
      syncTrimLabels();toast(clips.length+' video(s) added after clip '+video.clips.length+' 🎬 Timeline order = export order.');
    });
  });
  var sb=$('veSearchBtn'),bar=$('veSearchBar'),si=$('veSearch');
  if(sb)sb.addEventListener('click',function(){bar.classList.toggle('hidden');if(!bar.classList.contains('hidden'))si.focus();});
  if(si)si.addEventListener('input',function(){
    var q=si.value.trim().toLowerCase();if(!q)return;
    var map=[['trim','v-trim','Edit'],['edit','v-trim','Edit'],['speed','v-speed','Speed'],['audio','v-sound','Audio'],['sound','v-sound','Audio'],['music','v-sound','Audio'],['text','v-text','Text'],['caption','v-text','Captions'],['overlay','v-text','Overlay'],['effect','v-filters','Effects'],['filter','v-filters','Effects'],['export','v-export','Export'],['cover','v-export','Export']];
    for(var i=0;i<map.length;i++){if(map[i][0].indexOf(q)>=0||q.indexOf(map[i][0])>=0){tab(map[i][1],map[i][2]);break;}}
  });
  /* playhead, ruler, trim window, seek */
  function fmtClock(s){s=Math.max(0,Math.floor(s||0));return ('0'+Math.floor(s/60)).slice(-2)+':'+('0'+(s%60)).slice(-2);}
  function syncTimeline(){
    var d=totalTimeline()||videoEl.duration||0;if(!d)return;
    var pct=clamp(globalTime()/d*100,0,100);
    var ph=$('vePlayhead');if(ph)ph.style.left=pct+'%';
    var tw=$('veTrimWindow');
    if(tw){tw.style.display=video.clips.length>1?'none':'block';var a=Number($('trimStart').value),b=Number($('trimEnd').value);tw.style.left=a+'%';tw.style.width=Math.max(1,b-a)+'%';}
    var r=$('veRuler');if(r){var marks=[];for(var i=0;i<=4;i++)marks.push(fmtClock(d*i/4));r.textContent=marks.join(' ');}
  }
  videoEl.addEventListener('timeupdate',syncTimeline);
  videoEl.addEventListener('loadedmetadata',syncTimeline);
  ['trimStart','trimEnd'].forEach(function(id){$(id).addEventListener('input',syncTimeline);});
  var track=$('veVideoTrack');
  if(track)track.addEventListener('click',function(e){
    if(e.target.closest('.ve-add-clip'))return;
    var total=totalTimeline();if(!total){toast('Open a video first.');return;}
    var rect=track.getBoundingClientRect();
    var target=clamp((e.clientX-rect.left)/rect.width,0,1)*total,acc=0;
    for(var i=0;i<video.clips.length;i++){var t=clipTrim(video.clips[i]),len=Math.max(0,t.end-t.start);
      if(target<=acc+len||i===video.clips.length-1){
        var off=clamp(target-acc,0,len);
        if(i===video.clipIndex){videoEl.currentTime=t.start+off;syncTimeline();}
        else loadClip(i,false).then(function(){var tt=trimRange();videoEl.currentTime=tt.start+off;syncTimeline();});
        break;
      }acc+=len;}
  });
  /* v15 clip segments with thumbnails */
  window.renderClipThumbs=function(){
    var box=$('veThumbs');if(!box)return;
    if(!video.clips.length){box.innerHTML='<span class="ve-thumb-empty">Open video — frames appear here</span>';return;}
    var total=totalTimeline()||video.clips.reduce(function(a,c){return a+(c.duration||1);},0);
    box.innerHTML='';
    video.clips.forEach(function(c,i){
      var t=clipTrim(c),len=Math.max(0.2,t.end-t.start);
      var seg=document.createElement('div');seg.className='ve-clip-seg'+(i===video.clipIndex?' active':'');
      seg.style.width=(len/total*100)+'%';seg.title=c.name;
      if(c.thumb){var im=document.createElement('img');im.src=c.thumb;im.alt='';seg.appendChild(im);}
      var lab=document.createElement('span');lab.textContent=(i+1)+' • '+fmt(len);seg.appendChild(lab);
      box.appendChild(seg);
    });
    syncTimeline();
  };
  function makeThumbs(){renderClipThumbs();}
  $('videoInput').addEventListener('change',function(){setTimeout(makeThumbs,600);});
  ['trimStart','trimEnd'].forEach(function(id){$(id).addEventListener('input',function(){saveClipTrim();renderClipThumbs();});});
  /* undo/redo for trim + text */
  var undoStack=[],redoStack=[],lastSnap=null,snapTimer=null;
  function snap(){return{start:$('trimStart').value,end:$('trimEnd').value,text:$('videoText').value};}
  function applySnap(s){$('trimStart').value=s.start;$('trimEnd').value=s.end;$('videoText').value=s.text;syncTrimLabels();applyVideoStyle();syncTimeline();}
  function queueSnap(){
    if(!lastSnap)lastSnap=snap();
    clearTimeout(snapTimer);
    snapTimer=setTimeout(function(){var cur=snap();if(JSON.stringify(cur)!==JSON.stringify(lastSnap)){undoStack.push(lastSnap);if(undoStack.length>30)undoStack.shift();redoStack=[];}lastSnap=cur;},600);
  }
  ['trimStart','trimEnd','videoText'].forEach(function(id){$(id).addEventListener('input',queueSnap);});
  var un=$('veUndo'),re=$('veRedo');
  if(un)un.addEventListener('click',function(){if(!undoStack.length){toast('Nothing to undo.');return;}redoStack.push(snap());var s=undoStack.pop();applySnap(s);lastSnap=s;});
  if(re)re.addEventListener('click',function(){if(!redoStack.length){toast('Nothing to redo.');return;}undoStack.push(snap());var s=redoStack.pop();applySnap(s);lastSnap=s;});
})();

var vmp=$('videoMutePanel');if(vmp)vmp.addEventListener('click',function(){$('videoMute').click();});
