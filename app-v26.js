'use strict';
/* Jalali Editor v17 — photo, video and voice editing on this phone. */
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
  ['home','settings','photo','video','voice','tools'].forEach(function(s){var el=$('screen-'+s);if(el)el.classList.toggle('active',s===name);});
  $('backBtn').classList.toggle('hidden',name==='home');
  $('settingsBtn').classList.toggle('hidden',name!=='home');
  document.body.classList.toggle('editing',name!=='home'&&name!=='settings');document.body.classList.toggle('ve-dark',name==='video');
  var home=$('screen-home');if(home&&name==='home')home.scrollTop=0;
}
document.querySelectorAll('[data-open]').forEach(function(b){b.addEventListener('click',function(){showScreen(b.getAttribute('data-open'));});});
$('backBtn').addEventListener('click',function(){showScreen('home');});
$('settingsBtn').addEventListener('click',function(){renderRecent();showScreen('settings');});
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


/* ===== v26 Background Remover (manual chroma key, client-side) ===== */
function hexRGB(hex){var n=parseInt(String(hex).replace('#',''),16);return[(n>>16)&255,(n>>8)&255,n&255];}
function keyPixels(ctx,W,H,keyHex,tol,feather,spill){
  var img;try{img=ctx.getImageData(0,0,W,H);}catch(e){return;}
  var d=img.data,k=hexRGB(keyHex),kr=k[0],kg=k[1],kb=k[2];
  var t0=tol*2.2,t1=t0+Math.max(1,feather*2.2),sp=spill/100;
  var dom=kg>=kr&&kg>=kb?1:(kr>=kb?0:2);
  for(var i=0;i<d.length;i+=4){
    var dr=d[i]-kr,dg=d[i+1]-kg,db=d[i+2]-kb;
    var dist=Math.sqrt(dr*dr+dg*dg+db*db);
    var a=dist<=t0?0:dist>=t1?1:(dist-t0)/(t1-t0);
    a=a*a*(3-2*a);
    d[i+3]=Math.round(d[i+3]*a);
    if(sp>0&&a>0&&a<1||sp>0&&dist<t1*1.6){
      var others=dom===1?Math.max(d[i],d[i+2]):dom===0?Math.max(d[i+1],d[i+2]):Math.max(d[i],d[i+1]);
      var idx=i+dom;if(d[idx]>others)d[idx]=Math.round(d[idx]-(d[idx]-others)*sp);
    }
  }
  ctx.putImageData(img,0,0);
}
function drawCover(ctx,src,W,H){
  var sw=src.naturalWidth||src.videoWidth||src.width,sh=src.naturalHeight||src.videoHeight||src.height;
  if(!sw||!sh)return;var s=Math.max(W/sw,H/sh),dw=sw*s,dh=sh*s;
  ctx.drawImage(src,(W-dw)/2,(H-dh)/2,dw,dh);
}
var pBg={on:false,key:'#00b140',tol:38,feather:18,spill:50,replace:'transparent',color:'#87ceeb',img:null,picking:false};
var vBg={on:false,key:'#00b140',tol:38,feather:18,spill:50,replace:'transparent',color:'#87ceeb',img:null,vid:null,picking:false,raf:0};
function applyPhotoBg(W,H){
  if(!pBg.on)return;
  keyPixels(pctx,W,H,pBg.key,pBg.tol,pBg.feather,pBg.spill);
  if(pBg.replace==='transparent')return;
  var fg=document.createElement('canvas');fg.width=W;fg.height=H;
  fg.getContext('2d').drawImage(photoCanvas,0,0);
  pctx.save();pctx.clearRect(0,0,W,H);
  if(pBg.replace==='image'&&pBg.img)drawCover(pctx,pBg.img,W,H);
  else{pctx.fillStyle=pBg.color;pctx.fillRect(0,0,W,H);}
  pctx.drawImage(fg,0,0);pctx.restore();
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
  applyPhotoBg(W,H);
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
    videoEl.style.transform='none';var pz=document.getElementById('previewZoom');if(pz){pz.value=100;var pzv=document.getElementById('previewZoomVal');if(pzv)pzv.textContent='100%';}videoEl.src=c.url;$('videoEmpty').style.display='none';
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
    else{videoEl.pause();pauseExtraAudio();$('videoPlay').textContent='▶';}
  }
});
videoEl.addEventListener('ended',function(){if(!video.exporting&&video.clipIndex<video.clips.length-1){loadClip(video.clipIndex+1,true);}else $('videoPlay').textContent='▶';});
$('videoPlay').addEventListener('click',function(){
  if(!videoEl.src){toast('Open a video first.');return;}
  if(videoEl.paused){
    var t=trimRange();
    if(videoEl.currentTime<t.start||videoEl.currentTime>=t.end){
      if(video.clipIndex>=video.clips.length-1&&videoEl.currentTime>=t.end){loadClip(0,true);syncVoicePreview();syncMusicPreview();return;}
      videoEl.currentTime=t.start;
    }
    videoEl.playbackRate=video.speed;syncVoicePreview();syncMusicPreview();
    var p=videoEl.play();if(p&&p.catch)p.catch(function(){});
    $('videoPlay').textContent='⏸';
  }else{videoEl.pause();pauseExtraAudio();$('videoPlay').textContent='▶';}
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
function setMusicFile(file,label){video.musicFile=file;if(video.musicEl){try{video.musicEl.pause();}catch(e){}video.musicEl=null;}
  if(file){video.musicEl=new Audio(URL.createObjectURL(file));video.musicEl.loop=true;video.musicEl.volume=clamp(Number($('videoMusicVolume').value)/100,0,1);video.musicEl.preload='auto';}
  $('videoMusicInfo').textContent=file?('🎵 '+(label||file.name)+' — press Play on video to hear it, mixed in export at '+$('videoMusicVolume').value+'%.'):'No background music.';
  $('videoMusicClear').classList.toggle('hidden',!file);var lane=document.getElementById('audioLane');if(lane&&file)lane.textContent='🎵 '+(label||file.name);
  if(file)toast('Sound added 🎵 Press Play to hear');}
function syncMusicPreview(){if(!video.musicEl)return;video.musicEl.volume=clamp(Number($('videoMusicVolume').value)/100,0,1);try{if(video.musicEl.duration&&isFinite(video.musicEl.duration))video.musicEl.currentTime=globalTime()%video.musicEl.duration;}catch(e){}var p=video.musicEl.play();if(p&&p.catch)p.catch(function(){toast('Tap Play again to hear sound 🎵');});}
function pauseExtraAudio(){pauseExtraAudio();if(video.musicEl)video.musicEl.pause();}
$('videoMusicInput').addEventListener('change',function(e){if(e.target.files[0])setMusicFile(e.target.files[0]);e.target.value='';});
$('videoMusicVolume').addEventListener('input',function(e){
  $('videoMusicVolumeVal').textContent=e.target.value+'%';
  if(video.musicEl)video.musicEl.volume=clamp(Number(e.target.value)/100,0,1);if(video.musicFile)$('videoMusicInfo').textContent='🎵 '+video.musicFile.name+' — playing in preview, mixed in export at '+e.target.value+'%.';
});
$('videoMusicClear').addEventListener('click',function(){setMusicFile(null);});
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
$('videoVoiceClear').addEventListener('click',function(){video.voiceFile=null;pauseExtraAudio();video.voiceEl=null;$('videoVoiceInfo').textContent='No voiceover. Record or upload — mixed with video sound in export.';$('videoVoiceClear').classList.add('hidden');});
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
    var qv=document.getElementById('veQuality')?document.getElementById('veQuality').value:'1080';var qcap=qv==='720'?1280:qv==='1440'?2560:qv==='2160'?3840:1920;var s=Math.min(1,qcap/Math.max(vw,vh));
    return{w:Math.round(vw*s/2)*2,h:Math.round(vh*s/2)*2};
  }
  var parts=video.aspect.split(':');var target=Number(parts[0])/Number(parts[1]);
  var qv2=document.getElementById('veQuality')?document.getElementById('veQuality').value:'1080';var base=qv2==='original'?1080:Number(qv2);var cap=Math.round(base*16/9);var w=base,h=Math.round(base/target);
  if(h>cap){h=cap;w=Math.round(cap*target);}
  return{w:Math.round(w/2)*2,h:Math.round(h/2)*2};
}
function drawVideoFrame(ctx,W,H,progOverride){
  var vw=videoEl.videoWidth,vh=videoEl.videoHeight;
  var scale=Math.min(W/vw,H/vh); /* v23 contain: whole video, no crop */
  var dw=vw*scale,dh=vh*scale;
  if(typeof vBg!=='undefined'&&vBg.on){drawKeyedVideo(ctx,W,H,true);}
  else{ctx.fillStyle='#000';ctx.fillRect(0,0,W,H);
  try{ctx.filter=filterCSS(video.filters);}catch(e){}
  ctx.drawImage(videoEl,(W-dw)/2,(H-dh)/2,dw,dh);
  try{ctx.filter='none';}catch(e){}}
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
  var ctx=canvas.getContext('2d');var stream=canvas.captureStream(Number((document.getElementById('exportFps')||{}).value||30));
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
        mgain.gain.value=Number($('videoMusicVolume').value)/100*(video.voiceFile?(1-Number((document.getElementById('audioDuck')||{}).value||0)/100):1);msrc.connect(mgain);mgain.connect(dest);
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
  try{rec=new MediaRecorder(stream,Object.assign(mime?{mimeType:mime}:{}, {videoBitsPerSecond:Number((document.getElementById('exportBitrate')||{}).value||8000000)}));}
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
    navigator.serviceWorker.register('sw.js?v=25',{updateViaCache:'none'}).then(function(reg){
      if(reg.update)reg.update();
    }).catch(function(){/* offline install is a bonus, app works without it */});
  });
}
try{localStorage.removeItem('jalali-editor-backend');localStorage.removeItem('jalali-editor-pexels-key');}catch(e){}
renderRecent();
applyVideoStyle();
syncAudioLabels();

/* ---- home search + quick sizes ---- */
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
    if(kind==='reel'){showScreen('video');clickChip('videoAspect','data-aspect','9:16');toast('Reel size 📱 Open a video — shape 9:16 ready.');}
    if(kind==='story'){showScreen('photo');clickChip('cropChips','data-crop','9:16');toast('Story size 🌈 Open a photo — crop 9:16 ready.');}
    if(kind==='youtube'){showScreen('video');clickChip('videoAspect','data-aspect','16:9');toast('YouTube size ▶️ Open a video — shape 16:9 ready.');}
    if(kind==='square'){showScreen('photo');clickChip('cropChips','data-crop','1:1');toast('Square size ⬜ Open a photo — crop 1:1 ready.');}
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
  var kinds={photo:'🖼 Photo',video:'🎬 Video',voice:'🎙 Voice'};
  function renderHomeRecents(){
    var row=document.getElementById('homeRecentRow');if(!row)return;
    var list=[];try{list=JSON.parse(localStorage.getItem('jalali-editor-recent')||'[]');}catch(e){}
    row.innerHTML='';
    list=list.filter(function(r){return kinds[r.kind];});var items=list.length?list.slice(0,8):Object.keys(kinds).map(function(k){return{kind:k,name:kinds[k]};});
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
      else if(k==='templates'||k==='manual'){var hb=document.querySelector('[data-home-tab="'+k+'"]');if(hb)hb.click();}
      else if(k==='voice')showScreen('voice');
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
  var clip=$('veTrimClip');if(clip)clip.addEventListener('click',function(){tab('v-trim','Edit');toast('Trim clip: set Start / End on the timeline ✂');});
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

/* ===== v17 studios, tools, contextual timeline ===== */
(function(){
function esc(s){return String(s||'').replace(/[&<>"]/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c];});}

/* home tabs + drafts */
function homeTab(k){document.querySelectorAll('[data-home-tab]').forEach(function(b){b.classList.toggle('active',b.getAttribute('data-home-tab')===k);});
 document.querySelectorAll('.v23-pane').forEach(function(p){p.classList.toggle('active',p.id==='pane-'+k);});}
document.querySelectorAll('[data-home-tab]').forEach(function(b){b.addEventListener('click',function(){homeTab(b.getAttribute('data-home-tab'));});});
function renderDrafts(){var box=$('draftList');if(!box)return;var list=[];try{list=JSON.parse(localStorage.getItem('jalali-editor-recent')||'[]');}catch(e){}
 box.innerHTML=list.length?'':'<p class="muted">No drafts yet — open a video/photo and it appears here (name/time only).</p>';
 list.forEach(function(r){var b=document.createElement('button');b.className='draft';b.innerHTML='<span>'+(r.kind==='video'?'🎬':r.kind==='photo'?'🖼':'🎙')+'</span><span><strong>'+esc(r.name)+'</strong><small>'+esc(r.kind)+' • '+new Date(r.when).toLocaleString()+'</small></span>';
  b.addEventListener('click',function(){if(['video','photo','voice'].indexOf(r.kind)>=0)showScreen(r.kind);});box.appendChild(b);});}
renderDrafts();var bb=$('backBtn');if(bb)bb.addEventListener('click',function(){setTimeout(renderDrafts,80);});
/* tools screen */
function openTool(kind){showScreen('tools');var t=$('toolTitle'),b=$('toolBody');
 if(kind==='captions'){t.textContent='▤ Manual Captions';b.innerHTML='<p>Type your caption lines in Video → Captions.</p><button class="btn primary wide" id="toolGoCap">Open video captions</button>';
  $('toolGoCap').onclick=function(){showScreen('video');document.querySelector('[data-panel="v-captions"]').click();};}
 else if(kind==='chroma'){t.textContent='◐ Chroma Key (manual)';b.innerHTML='<p>Simple colour-key: open photo, then green/blue background becomes transparent in PNG export preview here.</p><label class="btn wide">📂 Open photo<input type="file" id="bgInput" accept="image/*" hidden></label><label class="slider-row"><span>Strength</span><input type="range" id="bgStr" min="20" max="160" value="80"></label><canvas id="bgCanvas" width="720" height="720" class="studio-canvas"></canvas><button class="btn gold wide" id="bgExport">⬇ Export transparent PNG</button><p class="hint">Best on plain green/blue background. Manual colour key only — no AI cutout.</p>';
  var img=null;function drawBg(){if(!img)return;var c=$('bgCanvas'),x=c.getContext('2d');c.width=img.width;c.height=img.height;x.drawImage(img,0,0);var d=x.getImageData(0,0,c.width,c.height),s=Number($('bgStr').value);
   for(var i=0;i<d.data.length;i+=4){var r=d.data[i],g=d.data[i+1],bl=d.data[i+2];if((g>r+s*.4&&g>bl+s*.4)||(bl>r+s*.4&&bl>g+s*.2))d.data[i+3]=0;}x.putImageData(d,0,0);}
  $('bgInput').onchange=function(e){var f=e.target.files[0];if(!f)return;img=new Image();img.onload=drawBg;img.src=URL.createObjectURL(f);};
  $('bgStr').oninput=drawBg;$('bgExport').onclick=function(){$('bgCanvas').toBlob(function(bl){downloadBlob(bl,'jalali-remove-bg.png');},'image/png');};}
 else if(kind==='beat'){t.textContent='♪ Beat Markers (manual)';b.innerHTML='<p>Open music/audio — beat markers from loud peaks, saved to timeline lane.</p><label class="btn wide">📂 Open audio<input type="file" id="beatInput" accept="audio/*" hidden></label><p id="beatOut" class="muted">No audio yet.</p><button class="btn primary wide" id="beatGoVideo">Open video timeline</button>';
  $('beatGoVideo').onclick=function(){showScreen('video');};
  $('beatInput').onchange=function(e){var f=e.target.files[0];if(!f)return;f.arrayBuffer().then(function(buf){return new (window.AudioContext||window.webkitAudioContext)().decodeAudioData(buf);}).then(function(ab){
   var ch=ab.getChannelData(0),win=Math.floor(ab.sampleRate*0.25),peaks=[];
   for(var i=0;i<ch.length;i+=win){var m=0;for(var j=i;j<Math.min(i+win,ch.length);j+=200)m=Math.max(m,Math.abs(ch[j]));peaks.push(m);}
   var avg=peaks.reduce(function(a,x){return a+x;},0)/peaks.length,beats=[];peaks.forEach(function(m,i){if(m>avg*1.35)beats.push(+(i*0.25).toFixed(2));});
   window.jalaliBeats=beats;$('beatOut').textContent=beats.length+' beats: '+beats.slice(0,30).join(', ')+'s';drawBeats();toast(beats.length+' beat markers added 🎵');}).catch(function(){toast('Could not read audio.');});};}
}
document.querySelectorAll('[data-tool]').forEach(function(b){b.addEventListener('click',function(){openTool(b.getAttribute('data-tool'));});});
function drawBeats(){var m=$('beatMarks');if(!m||!window.jalaliBeats)return;var total=totalTimeline()||30;m.innerHTML=window.jalaliBeats.map(function(t){return '<span class="beat" style="left:'+clamp(t/total*100,0,100)+'%"></span>';}).join('');}
/* captions */
var capLines=[],capTimer=null;
function applyCaptions(){capLines=($('captionText').value||'').split(/\n+/).filter(Boolean);
 $('captionLane').textContent=capLines.length?capLines.join(' • '):'No captions yet';
 if(capLines.length){$('videoText').value=capLines[0];$('videoText').dispatchEvent(new Event('input',{bubbles:true}));}
 clearInterval(capTimer);var start=Date.now();
 capTimer=setInterval(function(){if(!capLines.length)return;var idx=Math.floor((Date.now()-start)/2200)%capLines.length;
  var words=capLines[idx].split(/\s+/),wi=Math.floor(((Date.now()-start)%2200)/2200*words.length);
  $('captionOverlay').innerHTML=words.map(function(w,i){return i===wi?'<b>'+esc(w)+'</b>':esc(w);}).join(' ');},200);
 toast(capLines.length+' caption lines applied ▤');}
if($('captionApply'))$('captionApply').onclick=applyCaptions;
/* stickers / adjust */
var sg=$('videoStickerGrid');if(sg){['❤️','⭐','🔥','😂','👑','💎','🎵','🌊','🚢','💯'].forEach(function(s){var b=document.createElement('button');b.className='sticker';b.textContent=s;
 b.onclick=function(){$('videoText').value=s;$('videoText').dispatchEvent(new Event('input',{bubbles:true}));$('fxLane').textContent=s+' sticker • ◆';};sg.appendChild(b);});}
if($('clipOpacity'))$('clipOpacity').oninput=function(e){$('clipOpacityVal').textContent=e.target.value+'%';videoEl.style.opacity=e.target.value/100;};
if($('previewZoom'))$('previewZoom').oninput=function(e){$('previewZoomVal').textContent=e.target.value+'%';videoEl.style.transform='scale('+(e.target.value/100)+')';};
document.querySelectorAll('#maskChips .chip').forEach(function(c){c.onclick=function(){document.querySelectorAll('#maskChips .chip').forEach(function(x){x.classList.remove('active');});c.classList.add('active');
 var m=c.getAttribute('data-mask');videoEl.style.borderRadius=m==='circle'?'50%':m==='rounded'?'28px':'0';
 videoEl.style.filter=(videoEl.style.filter||'').replace(/hue-rotate\([^)]*\)/,'')+(m==='chroma'?' hue-rotate(40deg) saturate(1.4)':'');
 toast(m==='chroma'?'Green-key preview on (simple colour key)':'Mask: '+m);};});
/* contextual toolbar + split/delete */
var ctx=$('veContext');
document.addEventListener('click',function(e){var seg=e.target.closest&&e.target.closest('.ve-clip-seg');if(seg){document.querySelectorAll('.ve-clip-seg').forEach(function(x){x.classList.remove('selected');});seg.classList.add('selected');if(ctx)ctx.classList.remove('hidden');}});
if(ctx)ctx.querySelectorAll('[data-ctx]').forEach(function(b){b.onclick=function(){var k=b.getAttribute('data-ctx');
 if(k==='done')ctx.classList.add('hidden');
 else if(k==='speed')document.querySelector('[data-panel="v-speed"]').click();
 else if(k==='anim'||k==='voice')document.querySelector('[data-panel="'+(k==='anim'?'v-text':'v-sound')+'"]').click();
 else if(k==='mask'||k==='opacity')document.querySelector('[data-panel="v-adjust"]').click();
 else if(k==='delete'){if(video.clips.length>1){video.clips.splice(video.clipIndex,1);video.clipIndex=0;loadClip(0,false);renderClipThumbs();toast('Clip deleted');}else toast('Only one clip — open another first.');}
 else if(k==='split'){var c=video.clips[video.clipIndex];if(!c){toast('Open a video first.');return;}
   var t=clipTrim(c),at=videoEl.currentTime;if(at<=t.start+0.2||at>=t.end-0.2){toast('Move playhead inside clip to split.');return;}
   var frac=at/(c.duration||at);var a=Object.assign({},c,{endFrac:frac}),b2=Object.assign({},c,{startFrac:frac});
   video.clips.splice(video.clipIndex,1,a,b2);saveClipTrim();renderClipThumbs();syncTrimLabels();toast('Split into 2 clips ✂');}
};});
/* manual tools */
})();

/* v23: tool panels as visible bottom sheet */
(function(){
 var scr=document.getElementById('screen-video');if(!scr)return;
 var title=document.getElementById('veSheetTitle');
 function openPanel(label){scr.classList.add('ve-panel-open');if(title&&label)title.textContent=label;var p=document.getElementById('vePanels');if(p)p.scrollTop=0;}
 function closePanel(){scr.classList.remove('ve-panel-open');}
 scr.querySelectorAll('.ve-tabbar .tab').forEach(function(t){
   t.addEventListener('click',function(){
     if(t.classList.contains('ve-was-active')&&scr.classList.contains('ve-panel-open')){closePanel();}
     else openPanel(t.textContent.replace(/^[^\w]+/,'').trim());
     scr.querySelectorAll('.ve-tabbar .tab').forEach(function(x){x.classList.remove('ve-was-active')});
     t.classList.add('ve-was-active');
   });
 });
 ['veAddAudio','veAddText','veTrimClip','veCoverBtn'].forEach(function(id){var b=document.getElementById(id);if(b)b.addEventListener('click',function(){openPanel(id==='veAddAudio'?'Audio':id==='veAddText'?'Text':id==='veCoverBtn'?'Export':'Edit')});});
 var c=document.getElementById('veSheetClose');if(c)c.addEventListener('click',closePanel);
 if(window.visualViewport){window.visualViewport.addEventListener('resize',function(){scr.style.height=window.visualViewport.height+'px';});}
})();

/* ===== v23 manual offline additions ===== */
(function(){
var V=window.video||video;
function el(id){return document.getElementById(id);}
function on(id,ev,fn){var e=el(id);if(e)e.addEventListener(ev,fn);}
/* IndexedDB drafts mirror */
function idbDrafts(list){try{var r=indexedDB.open('jalali-edit',1);r.onupgradeneeded=function(){r.result.createObjectStore('drafts',{keyPath:'id'});};r.onsuccess=function(){var db=r.result,tx=db.transaction('drafts','readwrite'),st=tx.objectStore('drafts');st.clear();list.forEach(function(x,i){st.put(Object.assign({id:i},x));});};}catch(e){}}
var oldRender=window.renderDrafts;
window.renderDrafts=function(){var box=el('draftList');if(!box)return;var list=[];try{list=JSON.parse(localStorage.getItem('jalali-editor-recent')||'[]');}catch(e){}idbDrafts(list);
 if(!list.length){box.innerHTML='<p class="hint">No drafts yet. Tap + New Project.</p>';return;}
 box.innerHTML='';list.forEach(function(r,i){var d=document.createElement('div');d.className='draft v23-draft';
  d.innerHTML='<span class="draft-thumb">'+(r.kind==='photo'?'▣':r.kind==='voice'?'🎙':'🎬')+'</span><span class="draft-meta"><strong></strong><small>'+esc(r.kind||'video')+' • '+(r.ratio||'9:16')+' • '+new Date(r.at||Date.now()).toLocaleString()+'</small></span><span class="draft-actions"><button data-a="open">Open</button><button data-a="rename">Rename</button><button data-a="dup">Duplicate</button><button data-a="del" class="danger">Delete</button></span>';
  d.querySelector('strong').textContent=r.name||'Untitled';
  d.addEventListener('click',function(e){var a=e.target.getAttribute&&e.target.getAttribute('data-a');if(!a)return;
   if(a==='open'&&['video','photo','voice'].indexOf(r.kind)>=0)showScreen(r.kind);
   if(a==='rename'){var n=prompt('Draft name',r.name||'');if(n){list[i].name=n;save();}}
   if(a==='dup'){list.splice(i,0,Object.assign({},r,{name:(r.name||'Draft')+' copy',at:Date.now()}));save();}
   if(a==='del'){list.splice(i,1);save();}
   function save(){try{localStorage.setItem('jalali-editor-recent',JSON.stringify(list));}catch(e){}window.renderDrafts();}
  });box.appendChild(d);});};
renderDrafts();
/* New Project picker routing */
on('newProjectInput','change',function(e){var f=e.target.files[0];e.target.value='';if(!f)return;
 if(f.type.indexOf('image')===0){showScreen('photo');loadPhotoFile(f);}
 else if(f.type.indexOf('audio')===0){showScreen('voice');f.arrayBuffer().then(function(b){loadAudioArrayBuffer(b,f.name);});}
 else{showScreen('video');var inp=el('videoInput');var dt=new DataTransfer();dt.items.add(f);inp.files=dt.files;inp.dispatchEvent(new Event('change'));}
 remember(f.type.indexOf('image')===0?'photo':f.type.indexOf('audio')===0?'voice':'video',f.name);});
on('veSaveDraft','click',function(){remember('video',el('projectTitle').value||'My Project');renderDrafts();toast('Draft saved on this phone 💾');});
/* frame step + timecode */
function tc(s){s=Math.max(0,s||0);var f=Math.floor((s%1)*100);function p(n){return('0'+n).slice(-2);}return p(Math.floor(s/3600))+':'+p(Math.floor(s/60)%60)+':'+p(Math.floor(s)%60)+'.'+p(f);}
setInterval(function(){var t=el('veTimecode');if(t)t.textContent=tc(globalTime());applyKeyframes();},120);
on('frameBack','click',function(){videoEl.pause();videoEl.currentTime=Math.max(0,videoEl.currentTime-1/30);});
on('frameFwd','click',function(){videoEl.pause();videoEl.currentTime=Math.min(videoEl.duration||0,videoEl.currentTime+1/30);});
on('timelineZoom','input',function(e){el('timelineZoomVal').textContent=e.target.value+'%';var th=el('veThumbs');if(th)th.style.width=e.target.value+'%';});
/* clip tools */
function curClip(){return video.clips[video.clipIndex];}
on('clipSplit','click',function(){var c=curClip();if(!c||!videoEl.duration){toast('Open a video first.');return;}saveClipTrim();
 var frac=videoEl.currentTime/videoEl.duration;if(frac<=c.startFrac+0.01||frac>=c.endFrac-0.01){toast('Move playhead inside clip to split.');return;}
 var right=Object.assign({},c,{startFrac:frac});c.endFrac=frac;video.clips.splice(video.clipIndex+1,0,right);
 el('trimEnd').value=frac*100;syncTrimLabels();if(window.renderClipThumbs)renderClipThumbs();toast('Clip split ✂ '+video.clips.length+' clips');});
on('clipDuplicate','click',function(){var c=curClip();if(!c)return;video.clips.splice(video.clipIndex+1,0,Object.assign({},c));if(window.renderClipThumbs)renderClipThumbs();toast('Clip duplicated');});
on('clipFreeze','click',function(){var c=frameCanvas();if(!c){toast('Open a video first.');return;}var img=el('freezeOverlay');img.src=c.toDataURL('image/png');img.classList.remove('hidden');videoEl.pause();el('overlayLane').textContent='Freeze frame overlay';toast('Freeze frame shown ❄ Tap Freeze again in Edit to hide');img.onclick=function(){img.classList.add('hidden');};});
var revTimer=null;
on('clipReverse','click',function(){if(revTimer){clearInterval(revTimer);revTimer=null;toast('Reverse preview stopped');return;}videoEl.pause();revTimer=setInterval(function(){videoEl.currentTime=Math.max(trimRange().start,videoEl.currentTime-0.08);if(videoEl.currentTime<=trimRange().start+0.01){clearInterval(revTimer);revTimer=null;}},50);toast('Reverse preview ▶◀ (export limit noted)');});
video.rotation=0;video.flip=false;video.blend='normal';video.transition='none';video.clipAnim='none';video.curve='none';video.keyframes=[];
function applyTransform(){videoEl.style.transform='rotate('+video.rotation+'deg) scaleX('+(video.flip?-1:1)+')';videoEl.style.mixBlendMode=video.blend;}
on('clipRotate','click',function(){video.rotation=(video.rotation+90)%360;applyTransform();toast('Rotated '+video.rotation+'°');});
on('clipFlip','click',function(){video.flip=!video.flip;applyTransform();toast(video.flip?'Mirrored':'Mirror off');});
chipGroup('transitionChips','data-trans',function(v){video.transition=v;toast('Transition: '+v);});
chipGroup('clipAnimChips','data-canim',function(v){video.clipAnim=v;toast('Clip animation: '+v);});
chipGroup('blendChips','data-blend',function(v){video.blend=v;applyTransform();});
chipGroup('maskChips2','data-mask2',function(v){var m={split:'inset(0 50% 0 0)',filmstrip:'inset(8% 0 8% 0)',heart:'circle(42% at 50% 45%)',star:'polygon(50% 0,62% 35%,98% 35%,68% 57%,79% 91%,50% 70%,21% 91%,32% 57%,2% 35%,38% 35%)',rectangle:'inset(10% 10% 10% 10%)'};videoEl.style.clipPath=m[v]||'none';toast('Mask: '+v);});
on('transitionDur','input',function(e){el('transitionDurVal').textContent=Number(e.target.value).toFixed(1)+'s';});
/* speed */
on('speedSlider','input',function(e){var v=Number(e.target.value);el('speedSliderVal').textContent=v.toFixed(1)+'×'+(v>4?' (cap 4×)':'');video.speed=Math.min(4,Math.max(0.1,v));videoEl.playbackRate=video.speed;videoEl.preservesPitch=el('pitchPreserve').checked;});
chipGroup('curveChips','data-curve',function(v){video.curve=v;toast('Curve: '+v);});
videoEl.addEventListener('timeupdate',function(){if(video.curve==='none'||videoEl.paused)return;var t=trimRange(),p=clamp((videoEl.currentTime-t.start)/Math.max(.01,t.end-t.start),0,1),r=1;
 if(video.curve==='montage')r=p<.5?2:0.6; if(video.curve==='hero')r=p<.3?1.8:(p<.7?0.4:1.5); if(video.curve==='bullet')r=(p>.4&&p<.6)?0.2:1.6;
 if(video.curve==='jumpcut')r=(Math.floor(p*6)%2)?2.5:0.8; if(video.curve==='flash')r=(p<.15||p>.85)?2.5:0.7;
 videoEl.playbackRate=clamp(r,0.1,4);});
/* rich text */
function richText(){var ov=el('videoTextOverlay');ov.style.fontFamily=el('textFont').value;ov.style.textAlign=el('textAlign').value;
 ov.style.letterSpacing=el('textSpacing').value+'px';ov.style.webkitTextStroke=el('textStroke').value+'px rgba(0,0,0,.8)';
 ov.style.textShadow='0 2px '+el('textGlow').value+'px rgba(0,0,0,.9),0 0 '+el('textGlow').value+'px '+el('videoTextColor').value;
 ov.style.background=el('textBgOn').checked?el('textBg').value:'transparent';ov.style.padding=el('textBgOn').checked?'6px 14px':'0';ov.style.borderRadius='999px';
 el('textStrokeVal').textContent=el('textStroke').value;el('textGlowVal').textContent=el('textGlow').value;el('textSpacingVal').textContent=el('textSpacing').value;}
['textFont','textAlign','textStroke','textGlow','textSpacing','textBg','textBgOn'].forEach(function(id){on(id,'input',richText);on(id,'change',richText);});
/* audio extras */
[['audioFadeIn','audioFadeInVal'],['audioFadeOut','audioFadeOutVal']].forEach(function(r){on(r[0],'input',function(e){el(r[1]).textContent=Number(e.target.value).toFixed(1)+'s';});});
on('audioDuck','input',function(e){el('audioDuckVal').textContent=e.target.value+'%';});
on('voiceCountdown','click',function(){var n=3;var b=el('voiceCountdown');b.textContent='🎙 '+n+'…';var iv=setInterval(function(){n--;if(n<=0){clearInterval(iv);b.textContent='🎙 Voiceover 3-2-1';el('videoVoiceRecord').click();}else b.textContent='🎙 '+n+'…';},800);});
on('addBeatMarker','click',function(){window.jalaliBeats=window.jalaliBeats||[];window.jalaliBeats.push(+globalTime().toFixed(2));drawBeats();toast('Beat marker 🚩 '+globalTime().toFixed(1)+'s');});
/* chroma + hsl */
function chroma(){var c=el('chromaColor').value;el('chromaIntensityVal').textContent=el('chromaIntensity').value+'%';el('chromaShadowVal').textContent=el('chromaShadow').value+'%';
 videoEl.style.outline='2px solid '+c;toast('Chroma colour set — use Chroma Key tool for transparent PNG; video key is preview outline in browser.');}
['chromaColor','chromaIntensity','chromaShadow'].forEach(function(id){on(id,'input',chroma);});
document.querySelectorAll('.hsl-slider').forEach(function(s){s.addEventListener('input',function(){s.nextElementSibling.textContent=s.value;var sum=0;document.querySelectorAll('.hsl-slider').forEach(function(x){sum+=Number(x.value);});video.filters.hue=sum/3;applyVideoStyle();});});
/* keyframes */
function applyKeyframes(){if(!video.keyframes||video.keyframes.length<2)return;var g=globalTime(),ks=video.keyframes.slice().sort(function(a,b){return a.t-b.t;});
 for(var i=0;i<ks.length-1;i++){if(g>=ks[i].t&&g<=ks[i+1].t&&ks[i].type===ks[i+1].type){var p=(g-ks[i].t)/Math.max(.01,ks[i+1].t-ks[i].t);p=p*p*(3-2*p);
  var v=ks[i].v+(ks[i+1].v-ks[i].v)*p;
  if(ks[i].type==='opacity')videoEl.style.opacity=v;
  if(ks[i].type==='scale')videoEl.style.transform='rotate('+video.rotation+'deg) scale('+(video.flip?-v:v)+','+v+')';
  if(ks[i].type==='position'){video.textPos.x=v;applyVideoStyle();}
 }}}
document.querySelectorAll('[data-keyframe]').forEach(function(b){b.addEventListener('click',function(){var type=b.getAttribute('data-keyframe');
 var v=type==='opacity'?Number(el('clipOpacity').value)/100:type==='scale'?Number(el('previewZoom').value)/100:video.textPos.x;
 video.keyframes.push({type:type,t:+globalTime().toFixed(2),v:v});
 el('keyframeList').textContent=video.keyframes.map(function(k){return '◇ '+k.type+' @'+k.t+'s';}).join('  ');
 el('fxLane').textContent=el('keyframeList').textContent;toast('Keyframe ◇ '+type+' @'+globalTime().toFixed(1)+'s');});});
on('keyframeClear','click',function(){video.keyframes=[];el('keyframeList').textContent='No keyframes.';});
/* context extra */
document.addEventListener('click',function(e){var a=e.target.getAttribute&&e.target.getAttribute('data-ctx');if(!a)return;
 if(a==='freeze')el('clipFreeze').click(); if(a==='reverse')el('clipReverse').click();
 if(a==='rotate')el('clipRotate').click(); if(a==='flip')el('clipFlip').click();});
})();

/* v23 Sound Library: SHARED via Supabase project "Jalali Tech".
   Publish = upload file to public bucket 'jalali-sounds' + insert row in jalali_sounds.
   Browse/play/use = read rows + public file URL. Local IndexedDB copy kept for own
   sounds (offline + delete-own-local). Publishable key is a public client key; RLS
   policies allow read/insert only (no shared delete), so delete removes local copy
   and hides the shared item on this phone. */
(function(){
 var SB='https://khzqerdrhzdrkhdxfaxn.supabase.co';
 var KEY='sb_publishable_0LIpUqxt0wjVxlmjOswCkQ_EHk3ZmDq';
 var DB='jalali-sounds-db',STORE='sounds',pendingFile=null,sharedCache=[],localCache=[];
 function ownerKey(){try{var k=localStorage.getItem('jalaliSoundOwner');if(!k){k='o'+Date.now().toString(36)+Math.random().toString(16).slice(2,10);localStorage.setItem('jalaliSoundOwner',k);}return k;}catch(e){return 'anon';}}
 function hidden(){try{return JSON.parse(localStorage.getItem('jalaliSoundHidden')||'[]');}catch(e){return[];}}
 function hide(id){try{var h=hidden();if(h.indexOf(id)<0)h.push(id);localStorage.setItem('jalaliSoundHidden',JSON.stringify(h));}catch(e){}}
 function headers(extra){var h={'apikey':KEY,'Authorization':'Bearer '+KEY};if(extra)for(var k in extra)h[k]=extra[k];return h;}
 function openDb(){return new Promise(function(res,rej){var r=indexedDB.open(DB,1);r.onupgradeneeded=function(){r.result.createObjectStore(STORE,{keyPath:'id'});};r.onsuccess=function(){res(r.result);};r.onerror=function(){rej(r.error);};});}
 function tx(mode,fn){return openDb().then(function(db){return new Promise(function(res,rej){var t=db.transaction(STORE,mode),s=t.objectStore(STORE),q=fn(s);t.oncomplete=function(){res(q&&q.result);};t.onerror=function(){rej(t.error);};});});}
 function allLocal(){return tx('readonly',function(s){return s.getAll();}).catch(function(){return[];});}
 function esc(x){return String(x||'').replace(/[&<>"]/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c];});}
 function publicUrl(path){return SB+'/storage/v1/object/public/jalali-sounds/'+path.split('/').map(encodeURIComponent).join('/');}
 function fetchShared(){
  return fetch(SB+'/rest/v1/jalali_sounds?select=id,title,author,storage_path,owner_key,created_at&order=created_at.desc&limit=100',{headers:headers()})
   .then(function(r){if(!r.ok)throw new Error('HTTP '+r.status);return r.json();})
   .then(function(rows){sharedCache=rows.map(function(r){return{id:r.id,title:r.title,author:r.author,created:Date.parse(r.created_at)||0,storage_path:r.storage_path,owner_key:r.owner_key,shared:true,url:publicUrl(r.storage_path)};});return sharedCache;});
 }
 function merged(){
  var h=hidden(),seen={},out=[];
  sharedCache.forEach(function(it){seen[it.id]=1;if(h.indexOf(it.id)<0)out.push(it);});
  localCache.forEach(function(it){if(it.sharedId&&seen[it.sharedId])return;if(h.indexOf(it.id)>=0)return;out.push(it);});
  out.sort(function(a,b){return b.created-a.created;});return out;
 }
 function render(){
  var box=document.getElementById('soundLibraryList');if(!box)return;
  var list=merged();
  if(!list.length){box.innerHTML='<p class="muted">No published sounds yet. Publish yours above — everyone can reuse it 🎵</p>';return;}
  box.innerHTML='';
  list.forEach(function(it){
   var mine=it.owner_key===ownerKey()||!!it.blob;
   var row=document.createElement('div');row.className='sound-item';
   row.innerHTML='<div style="flex:1;min-width:0"><strong>'+esc(it.title)+'</strong><small>by '+esc(it.author||'Unknown')+' • '+new Date(it.created).toLocaleDateString()+(it.shared?' • 🌍 shared':' • 📱 this phone')+'</small></div>';
   var play=document.createElement('button');play.className='btn';play.textContent='▶';var au=null;
   play.onclick=function(){if(au&&!au.paused){au.pause();play.textContent='▶';return;}au=new Audio(it.url||URL.createObjectURL(it.blob));au.play().catch(function(){toast('Could not play sound');});play.textContent='⏸';au.onended=function(){play.textContent='▶';};};
   var use=document.createElement('button');use.className='btn primary';use.textContent='Use in video';
   use.onclick=function(){
    function apply(blob){var ext=(it.storage_path&&it.storage_path.split('.').pop())||'mp3';var f=new File([blob],it.title.replace(/[^\w\- ]+/g,'')+'.'+ext,{type:blob.type||'audio/mpeg'});if(typeof setMusicFile==='function')setMusicFile(f,it.title);toast('Sound added to video 🎵 Press Play');}
    if(it.blob){apply(it.blob);return;}
    use.textContent='Loading…';
    fetch(it.url).then(function(r){if(!r.ok)throw 0;return r.blob();}).then(function(b){use.textContent='Use in video';apply(b);})
     .catch(function(){use.textContent='Use in video';toast('Could not download sound — check internet');});
   };
   var rep=document.createElement('button');rep.className='btn';rep.textContent='Report';
   rep.onclick=function(){hide(it.id);toast('Reported and hidden on this phone.');render();};
   row.appendChild(play);row.appendChild(use);row.appendChild(rep);
   if(mine){var del=document.createElement('button');del.className='btn';del.textContent='🗑';
    del.onclick=function(){if(!confirm('Delete your sound "'+it.title+'" from this phone?'))return;
     hide(it.id);if(it.sharedId)hide(it.sharedId);
     var localId=it.blob?it.id:null;
     var done=function(){toast('Deleted from this phone.');refresh();};
     if(localId)tx('readwrite',function(s){return s.delete(localId);}).then(done).catch(done);
     else allLocal().then(function(ls){var m=ls.filter(function(x){return x.sharedId===it.id;})[0];if(m)return tx('readwrite',function(s){return s.delete(m.id);});}).then(done).catch(done);};
    row.appendChild(del);}
   box.appendChild(row);});
 }
 function refresh(){
  var box=document.getElementById('soundLibraryList');if(box&&!sharedCache.length&&!localCache.length)box.innerHTML='<p class="muted">Loading shared sounds…</p>';
  return Promise.all([fetchShared().catch(function(){return null;}),allLocal()])
   .then(function(r){localCache=r[1]||[];render();
    if(r[0]===null&&box){var n=document.createElement('p');n.className='muted';n.textContent='⚠️ Shared library offline — showing this phone only.';box.appendChild(n);}});
 }
 var inp=document.getElementById('soundPublishInput');
 if(inp)inp.addEventListener('change',function(e){pendingFile=e.target.files[0]||null;var st=document.getElementById('soundPublishStatus');if(st&&pendingFile)st.textContent='Selected: '+pendingFile.name+' — write title, tick rights, tap Publish for everyone 🌍';var t=document.getElementById('soundPublishTitle');if(t&&pendingFile&&!t.value)t.value=pendingFile.name.replace(/\.[^.]+$/,'');e.target.value='';});
 var btn=document.getElementById('soundPublishBtn');
 if(btn)btn.addEventListener('click',function(){
  var title=(document.getElementById('soundPublishTitle').value||'').trim().slice(0,120);
  var author=(document.getElementById('soundPublishAuthor').value||'').trim();
  var rights=document.getElementById('soundRights').checked,st=document.getElementById('soundPublishStatus');
  if(!pendingFile){st.textContent='First choose a sound file.';return;}
  if(!title){st.textContent='Write a title.';return;}
  if(!rights){st.textContent='Tick the rights box: only publish your own sound or one you have rights to share.';return;}
  if(pendingFile.size>25*1024*1024){st.textContent='Sound too big (max 25 MB).';return;}
  var file=pendingFile,ok=ownerKey();
  var ext=(file.name.split('.').pop()||'mp3').toLowerCase().replace(/[^a-z0-9]/g,'')||'mp3';
  var safe=title.replace(/[^\w\- ]+/g,'').trim().replace(/\s+/g,'-').slice(0,60)||'sound';
  var path=ok+'/'+Date.now()+'-'+safe+'.'+ext;
  btn.disabled=true;st.textContent='⬆️ Publishing for everyone… uploading sound';
  fetch(SB+'/storage/v1/object/jalali-sounds/'+path.split('/').map(encodeURIComponent).join('/'),
    {method:'POST',headers:headers({'Content-Type':file.type||'audio/mpeg','x-upsert':'false'}),body:file})
   .then(function(r){if(!r.ok)return r.text().then(function(x){throw new Error('upload HTTP '+r.status+' '+x.slice(0,120));});})
   .then(function(){st.textContent='⬆️ Uploaded. Saving to library…';
    return fetch(SB+'/rest/v1/jalali_sounds',{method:'POST',
     headers:headers({'Content-Type':'application/json','Prefer':'return=representation'}),
     body:JSON.stringify({title:title,author:author||null,storage_path:path,owner_key:ok})});})
   .then(function(r){if(!r.ok)return r.text().then(function(x){throw new Error('save HTTP '+r.status+' '+x.slice(0,120));});return r.json();})
   .then(function(rows){
    var row=rows&&rows[0];
    var item={id:'s'+Date.now()+Math.random().toString(16).slice(2),sharedId:row?row.id:null,title:title,author:author,created:Date.now(),blob:file,owner_key:ok};
    return tx('readwrite',function(s){return s.put(item);}).catch(function(){}).then(function(){
     st.textContent='✅ Published for everyone 🌍: '+title+' — others can now play and reuse it.';
     pendingFile=null;btn.disabled=false;refresh();});})
   .catch(function(e){
    /* keep a local copy so the sound is not lost */
    var item={id:'s'+Date.now()+Math.random().toString(16).slice(2),title:title,author:author,created:Date.now(),blob:file,owner_key:ok};
    tx('readwrite',function(s){return s.put(item);}).catch(function(){}).then(function(){
     st.textContent='⚠️ Online publish failed ('+e.message+'). Saved on this phone only — check internet and publish again.';
     btn.disabled=false;refresh();});});
 });
 var rf=document.getElementById('soundLibRefresh');if(rf)rf.addEventListener('click',refresh);
 document.querySelectorAll('[data-tool="sounds"]').forEach(function(b){b.addEventListener('click',function(){showScreen('video');setTimeout(function(){var t=document.querySelector('[data-tabs="video"] .tab[data-panel="v-sound"]');if(t)t.click();refresh();},50);});});
 refresh();
})();

/* v25 audit fixes */
(function(){
 function fill(i){var p=(i.value-i.min)/(i.max-i.min)*100;i.style.setProperty('--fill',p+'%');}
 function fills(){document.querySelectorAll('#screen-video input[type=range]').forEach(fill);}
 document.addEventListener('input',function(e){if(e.target.type==='range')fill(e.target);});fills();setInterval(fills,1500);
 var map={adjBrightness:'brightness',adjContrast:'contrast',adjSaturate:'saturate'};
 Object.keys(map).forEach(function(id){var i=document.getElementById(id);if(!i)return;i.addEventListener('input',function(){video.filters[map[id]]=Number(i.value);document.getElementById(id+'Val').textContent=i.value+'%';if(window.videoFilterUI)videoFilterUI.sync();applyVideoStyle();});});
 var rs=document.getElementById('adjReset');if(rs)rs.onclick=function(){Object.keys(map).forEach(function(id){var i=document.getElementById(id);i.value=100;video.filters[map[id]]=100;document.getElementById(id+'Val').textContent='100%';fill(i);});if(window.videoFilterUI)videoFilterUI.sync();applyVideoStyle();toast('Adjust reset');};
 function syncAdj(){Object.keys(map).forEach(function(id){var i=document.getElementById(id);if(i&&document.activeElement!==i){i.value=video.filters[map[id]];document.getElementById(id+'Val').textContent=i.value+'%';fill(i);}});}
 setInterval(syncAdj,1200);
 var clipIds=['clipSplit','clipFreeze','clipReverse','clipRotate','clipFlip','clipDuplicate','videoMute','veTrimClip'];
 function gate(){var empty=!video.clips.length;clipIds.forEach(function(id){var b=document.getElementById(id);if(b){b.disabled=empty;b.title=empty?'Open a video first':'';}});
  document.querySelectorAll('#veContext button').forEach(function(b){b.disabled=empty;});
  var r=document.getElementById('veRuler');if(r&&!video.clips.length)r.innerHTML='<span>00:00</span><span>00:05</span><span>00:10</span><span>00:15</span><span>00:20</span>';
  else if(r&&r.textContent.indexOf(' ')>=0&&!r.querySelector('span'))r.innerHTML=r.textContent.trim().split(/\s+/).map(function(x){return '<span>'+x+'</span>';}).join('');}
 setInterval(gate,800);gate();
 /* Sound Library status + retry */
 var st=document.getElementById('soundLibStatus'),list=document.getElementById('soundLibraryList');
 function soundState(){if(!st||!list)return;var t=list.textContent||'';
  if(t.indexOf('offline')>=0){st.innerHTML='⚠️ Could not load shared sounds. Check internet. <button class="btn" id="soundRetry" type="button">Retry</button>';st.classList.add('sound-error');
   var b=document.getElementById('soundRetry');if(b)b.onclick=function(){st.textContent='Loading shared sounds…';var rf=document.getElementById('soundLibRefresh');if(rf)rf.click();};}
  else if(list.children.length){st.textContent='Shared sounds loaded ✓';st.classList.remove('sound-error');}}
 if(list)new MutationObserver(soundState).observe(list,{childList:true,subtree:true});setTimeout(soundState,2500);
 /* Sample clip: generated on phone, no download/AI */
 var sb=document.getElementById('veSampleClip');
 if(sb)sb.onclick=function(){sb.disabled=true;sb.textContent='Making sample…';
  try{var cv=document.createElement('canvas');cv.width=720;cv.height=1280;var x=cv.getContext('2d');var stream=cv.captureStream(30);var rec=new MediaRecorder(stream);var chunks=[];
   rec.ondataavailable=function(e){chunks.push(e.data);};
   rec.onstop=function(){var blob=new Blob(chunks,{type:rec.mimeType||'video/webm'});var f=new File([blob],'jalali-sample.webm',{type:blob.type});
    var inp=document.getElementById('videoInput');var dt=new DataTransfer();dt.items.add(f);inp.files=dt.files;inp.dispatchEvent(new Event('change',{bubbles:true}));
    sb.disabled=false;sb.textContent='▶ Try sample clip';toast('Sample clip ready — try Split, Text, Adjust 🎬');};
   rec.start();var t0=Date.now();
   (function draw(){var t=(Date.now()-t0)/1000;var g=x.createLinearGradient(0,0,0,1280);g.addColorStop(0,'#073b4c');g.addColorStop(1,'#00a8a8');x.fillStyle=g;x.fillRect(0,0,720,1280);
    x.fillStyle='#ffd166';x.beginPath();x.arc(360+Math.sin(t*2)*160,520+Math.cos(t*3)*90,95,0,7);x.fill();
    x.fillStyle='#fff';x.font='bold 64px system-ui';x.textAlign='center';x.fillText('Jalali Edit',360,220);x.font='42px system-ui';x.fillText('Sample clip '+t.toFixed(1)+'s',360,1050);
    if(t<3)requestAnimationFrame(draw);else rec.stop();})();}
  catch(e){sb.disabled=false;sb.textContent='▶ Try sample clip';toast('Sample not supported in this browser — open a video.');}};
})();

/* v26 BG controls */
function bgBind(prefix,state,onChange){
  var on=$(prefix+'BgOn');if(!on)return;
  on.addEventListener('change',function(){state.on=on.checked;onChange();toast(state.on?'Background remover ON 🪄':'Background remover OFF');});
  $(prefix+'BgKey').addEventListener('input',function(e){state.key=e.target.value;onChange();});
  [['Tol','tol'],['Feather','feather'],['Spill','spill']].forEach(function(r){
    $(prefix+'Bg'+r[0]).addEventListener('input',function(e){state[r[1]]=Number(e.target.value);$(prefix+'Bg'+r[0]+'Val').textContent=e.target.value+(r[0]==='Spill'?'%':'');onChange();});
  });
  $(prefix+'BgColor').addEventListener('input',function(e){state.color=e.target.value;onChange();});
  document.querySelectorAll('#'+prefix+'BgPresets .chip').forEach(function(c){c.addEventListener('click',function(){state.key=c.getAttribute('data-'+prefix+'bgkey');$(prefix+'BgKey').value=state.key;onChange();});});
  document.querySelectorAll('#'+prefix+'BgReplace .chip').forEach(function(c){c.addEventListener('click',function(){
    document.querySelectorAll('#'+prefix+'BgReplace .chip').forEach(function(x){x.classList.remove('active');});
    c.classList.add('active');state.replace=c.getAttribute('data-'+prefix+'bgrep');onChange();});});
  $(prefix+'BgImage').addEventListener('change',function(e){var f=e.target.files[0];if(!f)return;var im=new Image();im.onload=function(){state.img=im;state.replace='image';onChange();toast('Background photo set 🖼️');};im.src=URL.createObjectURL(f);e.target.value='';});
  $(prefix+'BgPick').addEventListener('click',function(){state.picking=true;toast('Now tap the background colour 👆');});
}
bgBind('p',pBg,function(){drawPhoto();});
$('pBgExport').addEventListener('click',function(){if(!photo.img){toast('Open a photo first.');return;}if(!pBg.on){pBg.on=true;$('pBgOn').checked=true;}exportPhoto('image/png');});
photoCanvas.addEventListener('pointerdown',function(e){
  if(!pBg.picking||!photo.img)return;pBg.picking=false;
  var r=photoCanvas.getBoundingClientRect();
  var x=Math.round((e.clientX-r.left)/r.width*photoCanvas.width),y=Math.round((e.clientY-r.top)/r.height*photoCanvas.height);
  try{var px=pctx.getImageData(Math.max(0,Math.min(photoCanvas.width-1,x)),Math.max(0,Math.min(photoCanvas.height-1,y)),1,1).data;
  pBg.key='#'+[px[0],px[1],px[2]].map(function(v){return ('0'+v.toString(16)).slice(-2);}).join('');
  $('pBgKey').value=pBg.key;pBg.on=true;$('pBgOn').checked=true;drawPhoto();toast('Colour picked 🎯 '+pBg.key);}catch(err){toast('Could not pick colour.');}
},true);

/* video BG preview loop */
var vBgCanvas=$('videoBgCanvas'),vBgCtx=vBgCanvas?vBgCanvas.getContext('2d'):null;
var vKeyCanvas=document.createElement('canvas');
function drawKeyedVideo(ctx,W,H,forExport){
  var vw=videoEl.videoWidth,vh=videoEl.videoHeight;if(!vw)return;
  ctx.save();ctx.clearRect(0,0,W,H);
  if(vBg.replace==='color'){ctx.fillStyle=vBg.color;ctx.fillRect(0,0,W,H);}
  else if(vBg.replace==='image'&&vBg.img)drawCover(ctx,vBg.img,W,H);
  else if(vBg.replace==='video'&&vBg.vid&&vBg.vid.readyState>=2)drawCover(ctx,vBg.vid,W,H);
  else if(forExport){ctx.fillStyle='#000';ctx.fillRect(0,0,W,H);}
  var scale=Math.min(W/vw,H/vh),dw=vw*scale,dh=vh*scale;
  var kw=Math.min(960,Math.round(dw)),kh=Math.max(2,Math.round(dh*kw/dw));
  if(vKeyCanvas.width!==kw||vKeyCanvas.height!==kh){vKeyCanvas.width=kw;vKeyCanvas.height=kh;}
  var kx=vKeyCanvas.getContext('2d');kx.clearRect(0,0,kw,kh);
  try{kx.filter=filterCSS(video.filters);}catch(e){}
  kx.drawImage(videoEl,0,0,kw,kh);try{kx.filter='none';}catch(e){}
  keyPixels(kx,kw,kh,vBg.key,vBg.tol,vBg.feather,vBg.spill);
  ctx.drawImage(vKeyCanvas,(W-dw)/2,(H-dh)/2,dw,dh);
  ctx.restore();
}
function vBgLoop(){
  if(!vBg.on){return;}
  var stage=$('videoStage'),r=stage.getBoundingClientRect();
  var W=Math.max(2,Math.round(r.width)),H=Math.max(2,Math.round(r.height));
  if(vBgCanvas.width!==W||vBgCanvas.height!==H){vBgCanvas.width=W;vBgCanvas.height=H;}
  if(videoEl.videoWidth)drawKeyedVideo(vBgCtx,W,H,false);
  vBg.raf=requestAnimationFrame(vBgLoop);
}
function vBgSync(){
  if(vBgCanvas)vBgCanvas.classList.toggle('hidden',!vBg.on);
  videoEl.style.opacity=vBg.on?'0':'';
  if(vBg.vid){if(vBg.on&&vBg.replace==='video'){var p=vBg.vid.play();if(p&&p.catch)p.catch(function(){});}else vBg.vid.pause();}
  cancelAnimationFrame(vBg.raf);if(vBg.on)vBgLoop();
}
bgBind('v',vBg,vBgSync);
$('vBgVideo').addEventListener('change',function(e){var f=e.target.files[0];if(!f)return;
  if(vBg.vid){try{URL.revokeObjectURL(vBg.vid.src);}catch(err){}}
  vBg.vid=document.createElement('video');vBg.vid.muted=true;vBg.vid.loop=true;vBg.vid.playsInline=true;
  vBg.vid.src=URL.createObjectURL(f);vBg.replace='video';vBgSync();toast('Background video set 🎬');e.target.value='';});
if(vBgCanvas)vBgCanvas.addEventListener('pointerdown',function(e){
  if(!vBg.picking||!videoEl.videoWidth)return;vBg.picking=false;
  var r=vBgCanvas.getBoundingClientRect();
  var tmp=document.createElement('canvas');tmp.width=videoEl.videoWidth;tmp.height=videoEl.videoHeight;
  tmp.getContext('2d').drawImage(videoEl,0,0);
  var scale=Math.min(r.width/tmp.width,r.height/tmp.height),dw=tmp.width*scale,dh=tmp.height*scale;
  var x=Math.round((e.clientX-r.left-(r.width-dw)/2)/scale),y=Math.round((e.clientY-r.top-(r.height-dh)/2)/scale);
  x=Math.max(0,Math.min(tmp.width-1,x));y=Math.max(0,Math.min(tmp.height-1,y));
  try{var px=tmp.getContext('2d').getImageData(x,y,1,1).data;
  vBg.key='#'+[px[0],px[1],px[2]].map(function(v){return ('0'+v.toString(16)).slice(-2);}).join('');
  $('vBgKey').value=vBg.key;vBg.on=true;$('vBgOn').checked=true;vBgSync();toast('Colour picked 🎯 '+vBg.key);}catch(err){toast('Could not pick colour.');}
});

