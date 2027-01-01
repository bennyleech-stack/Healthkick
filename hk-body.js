/* Health Kick: body scans (read from a Renpho report) and progress photos.
   Scans are saved with everything else in ft6. Photos live only in this browser's
   own database (hk-photos) and are never uploaded or added to a backup. */
(function(){
'use strict';
var H=window.HKPlan, root=null, busy='', form=null, draft=null, shown=false, photos=[], urls={}, cmp=null, msg='', all=false;
function esc(x){return String(x==null?'':x).replace(/[&<>"']/g,function(c){return '&#'+c.charCodeAt(0)+';';});}
function q(s){return root.querySelector(s);}
function day(d){return H.fmtDate(d,{day:'numeric',month:'short',year:'numeric'});}

/* ---------- scans ---------- */
// key, label, unit, lowest and highest believable value
var F=[['weight','Weight','kg',25,350],['fatPct','Body fat','%',3,70],['fatKg','Fat mass','kg',1,200],['ffm','Fat-free mass','kg',20,150],['muscleKg','Muscle mass','kg',15,140],['visceral','Visceral fat','',1,60],
  ['bmi','BMI','',10,80],['subPct','Subcutaneous fat','%',2,65],['musclePct','Muscle','%',20,95],['skelPct','Skeletal muscle','%',15,70],['skelKg','Skeletal muscle','kg',10,100],['bonePct','Bone','%',1,10],['boneKg','Bone mass','kg',1,8],['bmr','BMR','kcal',700,4000],['metAge','Metabolic age','',10,100],['waterPct','Body water','%',25,80],['waterKg','Body water','kg',15,150],['protPct','Protein','%',5,30],['protKg','Protein','kg',3,50]];
var BY={}; F.forEach(function(f){BY[f[0]]=f;});
var MAIN=6, LINES=[[/skeletal muscle mass/,'skelKg'],[/skeletal muscle/,'skelPct'],[/body fat mass/,'fatKg'],[/body fat percent/,'fatPct'],[/subcutaneous/,'subPct'],[/visceral/,'visceral'],[/muscle percent/,'musclePct'],[/muscle mass/,'muscleKg'],[/bone percent/,'bonePct'],[/bone mass/,'boneKg'],[/fat.?free/,'ffm'],[/metabolic/,'metAge'],[/\bbmr\b/,'bmr'],[/\bbmi\b/,'bmi'],[/water percent/,'waterPct'],[/water mass/,'waterKg'],[/protein percent/,'protPct'],[/protein mass/,'protKg'],[/\bweight\b/,'weight']];
var MON={jan:1,feb:2,mar:3,apr:4,may:5,jun:6,jul:7,aug:8,sep:9,oct:10,nov:11,dec:12};
function p2(n){return (n<10?'0':'')+n;}
// Turns the report's text into numbers. A label can sit on the line above its value.
function parse(text){
  var o={}, cur=null, m=/(\d{1,2})\s*([a-z]{3})[a-z]*\.?,?\s*(20\d\d)(?:\D{1,3}(\d{1,2}):(\d\d)(?::\d\d)?\s*([ap]m)?)?/i.exec(text);
  if(m&&MON[m[2].toLowerCase()]){o.date=m[3]+'-'+p2(MON[m[2].toLowerCase()])+'-'+p2(+m[1]); if(m[4]){var h=+m[4]; if(m[6])h=h%12+(/p/i.test(m[6])?12:0); o.time=p2(h)+':'+m[5];}}
  var ls=text.split('\n');
  for(var i=0;i<ls.length;i++){
    var l=ls[i].toLowerCase(); if(/data (from|source)|^note/.test(l)&&/renpho|note/.test(l))break;
    for(var j=0;j<LINES.length;j++)if(LINES[j][0].test(l)){cur=LINES[j][1];break;}
    if(!cur)continue;
    var v=/(\d{1,4}(?:[.,]\d{1,2})?)\s*(kg|kcal|%)?\s*$/.exec(l); if(!v)continue;
    var f=BY[cur], u=v[2]||'', x=parseFloat(v[1].replace(',','.')); if(f[2]!==u)continue;
    if(x>f[4]&&!/[.,]/.test(v[1])){if(f[2]==='kg')x/=100;else if(f[2]==='%'||cur==='bmi')x/=10;}   // a lost decimal point
    if(x>=f[3]&&x<=f[4]&&o[cur]==null)o[cur]=+x.toFixed(2); cur=null;
  }
  return o;
}
// Do the numbers agree with each other?
function doubt(o){
  if(!o.weight)return 'The weight didn\u2019t come through. Add it from your report.';
  if(o.fatKg&&o.fatPct&&Math.abs(o.fatKg/o.weight*100-o.fatPct)>0.6)return 'Weight and body fat don\u2019t match each other. Check them against your report.';
  if(o.fatKg&&o.ffm&&Math.abs(o.fatKg+o.ffm-o.weight)>0.6)return 'Weight and fat-free mass don\u2019t match each other. Check them against your report.';
  return '';
}
function here(p){return new URL('ocr/'+p,location.href).href;}
function script(src){return new Promise(function(ok,no){if(window.Tesseract)return ok();var s=document.createElement('script');s.src=src;s.onload=ok;s.onerror=function(){no(new Error('load'));};document.head.appendChild(s);});}
function image(file){return new Promise(function(ok,no){var u=URL.createObjectURL(file),i=new Image();i.onload=function(){ok(i);setTimeout(function(){URL.revokeObjectURL(u);},5000);};i.onerror=function(){URL.revokeObjectURL(u);no(new Error('image'));};i.src=u;});}
function toCanvas(img,w){var k=w/img.naturalWidth,c=document.createElement('canvas');c.width=w;c.height=Math.round(img.naturalHeight*k);var x=c.getContext('2d');x.imageSmoothingQuality='high';x.drawImage(img,0,0,c.width,c.height);return c;}
function readScan(file){
  var w; busy='Reading your report\u2026'; msg=''; draw();
  return image(file).then(function(img){
    if(img.naturalHeight/img.naturalWidth>12)throw new Error('image');
    var c=toCanvas(img,1108), x=c.getContext('2d'), d=x.getImageData(0,0,c.width,c.height), a=d.data; for(var i=0;i<a.length;i+=4)a[i]=a[i+1]=a[i+2]=a[i]*.299+a[i+1]*.587+a[i+2]*.114; x.putImageData(d,0,0);
    return script(here('tesseract.min.js')).then(function(){return Tesseract.createWorker('eng',1,{workerPath:here('worker.min.js'),workerBlobURL:false,corePath:here('tesseract-core-simd-lstm.wasm.js'),langPath:here('').replace(/\/$/,''),errorHandler:function(){}});}).then(function(k){w=k;return w.setParameters({tessedit_pageseg_mode:'6'});}).then(function(){return w.recognize(c);});
  }).then(function(r){
    var o=parse(r.data.text), n=F.filter(function(f){return o[f[0]]!=null;}).length;
    if(n<3)throw new Error('empty'); form=o; form.n=n;
  }).catch(function(e){msg=e.message==='empty'?'That doesn\u2019t look like a Renpho report. Share the full report from the Renpho app as a picture, or type the numbers in.':e.message==='image'?'That picture couldn\u2019t be opened. Try a screenshot of the report.':'The reader couldn\u2019t load. Check your connection and try again, or type the numbers in.';
  }).then(function(){if(w)w.terminate();busy='';draw();var t=q('#bScan');if(t)t.scrollIntoView();});
}
function scans(s){return (s.scans||[]).slice().sort(function(a,b){return (a.date+(a.time||'')).localeCompare(b.date+(b.time||''));});}
function saveScan(){
  var o={id:Date.now()}, bad=null; F.forEach(function(f){var e=q('#bf_'+f[0]),x=parseFloat(String(e.value).replace(',','.')); if(!e.value.trim())return; if(!isFinite(x)||x<f[3]||x>f[4]){bad=bad||e;return;} o[f[0]]=x;});
  o.date=q('#bf_date').value; if(form.time&&form.date===o.date)o.time=form.time;
  if(!o.weight)bad=q('#bf_weight'); if(!o.date||o.date>H.today())bad=q('#bf_date');
  if(bad){var dt=bad.closest('details');if(dt)dt.open=true;bad.focus();q('#bErr').textContent=bad.id==='bf_date'?'Pick the day of the scan.':'Check '+bad.previousElementSibling.textContent.toLowerCase()+'.';return;}
  var s=H.loadState(); s.scans=(s.scans||[]).filter(function(x){return !(x.date===o.date&&(x.time||'')===(o.time||''));}).concat([o]);
  s.bodyweight=s.bodyweight||[]; if(!s.bodyweight.some(function(b){return b.date===o.date&&Math.abs(b.weight-o.weight)<0.06;}))s.bodyweight.unshift({id:o.id,weight:+o.weight.toFixed(1),date:o.date,notes:'Renpho'});
  s.bodyweight.sort(function(a,b){return (b.date||'').localeCompare(a.date||'');});
  H.applyTargets(s); if(!H.saveState(s)){q('#bErr').textContent='Couldn\u2019t save. Storage may be full.';return;}
  form=null; msg='Scan saved.'; if(window.HKBody.onchange)window.HKBody.onchange(); draw(); q('#bScan').scrollIntoView();
}
function diff(a,b,f){if(a==null||b==null)return '';var d=+(b-a).toFixed(1);return d?(d>0?'up ':'down ')+Math.abs(d)+(f[2]==='%'?' points':f[2]?' '+f[2]:''):'no change';}
function scanHTML(){
  var s=H.loadState(), L=scans(s), last=L[L.length-1], first=L[0], h='<div class="sec" id="bScan">Body scan</div><div class="hk-card">';
  if(form){
    var w=form.n?doubt(form):'';
    h+='<p class="note">'+(form.n?'Read '+form.n+' numbers from your report. Check them, then save.':'Only weight is needed.')+'</p>'+(w?'<p class="note" style="color:var(--hk-danger);margin-top:6px">'+w+'</p>':'');
    function fld(f){return '<div class="hk-field" style="min-width:0"><label for="bf_'+f[0]+'">'+f[1]+(f[2]?' ('+f[2]+')':'')+'</label><input id="bf_'+f[0]+'" inputmode="decimal" autocomplete="off" style="width:100%" value="'+(form[f[0]]==null?'':form[f[0]])+'"></div>';}
    h+='<div class="hkb-g"><div class="hk-field" style="grid-column:1/-1"><label for="bf_date">Day of scan</label><input id="bf_date" type="date" max="'+H.today()+'" value="'+(form.date||H.today())+'"></div>'+F.slice(0,MAIN).map(fld).join('')+'</div><details class="hkb-d"><summary>Everything else</summary><div class="hkb-g">'+F.slice(MAIN).map(fld).join('')+'</div></details>';
    return h+'<p class="note" id="bErr" role="alert" style="color:var(--hk-danger);margin-top:8px"></p><div class="row"><button type="button" class="hk-btn hk-primary" data-b="saveScan">Save scan</button><button type="button" class="hk-btn hk-secondary" data-b="cancelScan">Cancel</button></div></div>';
  }
  if(last){
    h+='<p class="note">'+day(last.date)+(L.length>1?', compared with '+day(first.date):'')+'</p><div class="hkb-s">'+F.slice(0,MAIN).filter(function(f){return last[f[0]]!=null;}).map(function(f){return '<div><b>'+last[f[0]]+(f[2]?'<small>'+f[2]+'</small>':'')+'</b><span>'+f[1]+'</span>'+(L.length>1?'<i>'+diff(first[f[0]],last[f[0]],f)+'</i>':'')+'</div>';}).join('')+'</div>';
    var rest=F.slice(MAIN).filter(function(f){return last[f[0]]!=null;});
    h+='<details class="hkb-d"><summary>All numbers and past scans</summary>'+rest.map(function(f){return '<div class="ent" style="min-height:40px"><span>'+f[1]+'</span><span>'+last[f[0]]+(f[2]?' '+f[2]:'')+'</span></div>';}).join('')
      +L.slice().reverse().map(function(x){return '<div class="ent"><span>'+day(x.date)+': '+x.weight+' kg'+(x.fatPct?', '+x.fatPct+'% fat':'')+'</span><button type="button" class="x" data-b="delScan" data-id="'+x.id+'" aria-label="Delete scan from '+day(x.date)+'">\u00d7</button></div>';}).join('')+'</details>';
  } else h+='<p class="note">In the Renpho app, open your measurement and share it as a picture. Then add that picture here. It\u2019s read on your phone and not sent anywhere.</p>';
  h+='<p class="note" role="status" style="margin-top:10px;color:var(--hk-text)">'+esc(busy||msg)+'</p>';
  return h+'<div class="row"><button type="button" class="hk-btn hk-primary" data-b="pickScan"'+(busy?' disabled':'')+'>'+(busy?'Reading\u2026':'Add report')+'</button><button type="button" class="hk-btn hk-secondary" data-b="typeScan"'+(busy?' disabled':'')+'>Type it in</button></div></div>';
}

/* ---------- photos ---------- */
var POSE={front:'Front',side:'Side',back:'Back'}, dbp=null;
function db(){return dbp||(dbp=new Promise(function(ok,no){var r=indexedDB.open('hk-photos',1);r.onupgradeneeded=function(){r.result.createObjectStore('photos',{keyPath:'id'});};r.onsuccess=function(){ok(r.result);};r.onerror=function(){dbp=null;no(r.error);};}));}
function tx(mode,fn){return db().then(function(d){return new Promise(function(ok,no){var t=d.transaction('photos',mode),r=fn(t.objectStore('photos'));t.oncomplete=function(){ok(r.result);};t.onerror=t.onabort=function(){no(t.error);};});});}
function load(){return tx('readonly',function(o){return o.getAll();}).then(function(a){photos=a.sort(function(x,y){return x.date.localeCompare(y.date)||x.id-y.id;});},function(){photos=[];});}
function url(p){return urls[p.id]||(urls[p.id]=URL.createObjectURL(p.blob));}
function pickPhoto(file){
  msg=''; image(file).then(function(img){
    var k=Math.min(1,1800/Math.max(img.naturalWidth,img.naturalHeight)), c=toCanvas(img,Math.round(img.naturalWidth*k));   // redrawing also drops the photo's location
    return new Promise(function(ok,no){c.toBlob(function(b){b?ok(b):no(new Error('image'));},'image/jpeg',0.88);});
  }).then(function(b){
    var d=new Date(file.lastModified||Date.now()), ds=d.getFullYear()+'-'+p2(d.getMonth()+1)+'-'+p2(d.getDate()), t=H.today(), have=photos.filter(function(p){return p.date===ds;}).map(function(p){return p.pose;});
    if(draft)URL.revokeObjectURL(draft.url); draft={blob:b,url:URL.createObjectURL(b),date:ds>t?t:ds,pose:Object.keys(POSE).filter(function(k){return have.indexOf(k)<0;})[0]||'front'}; shown=true; draw(); q('#bPhotos').scrollIntoView();
  }).catch(function(){draft=null;shown=true;draw();q('#bpErr').textContent='That photo couldn\u2019t be opened. Try another one.';});
}
function savePhoto(){
  var d=q('#bp_date').value, e=q('#bpErr'); if(!d||d>H.today()){e.textContent='Pick the day it was taken.';return;}
  var rec={id:Date.now(),date:d,pose:q('#bp_pose').value,blob:draft.blob};
  if(navigator.storage&&navigator.storage.persist)navigator.storage.persist().catch(function(){});
  tx('readwrite',function(o){return o.put(rec);}).then(load).then(function(){URL.revokeObjectURL(draft.url);draft=null;cmp=null;draw();},function(){e.textContent='Couldn\u2019t save the photo. Your phone may be low on space.';});
}
function compare(){
  var poses=Object.keys(POSE).filter(function(k){return photos.filter(function(p){return p.pose===k;}).length>1;}); if(!poses.length)return '';
  if(!cmp||poses.indexOf(cmp.pose)<0){cmp={pose:poses[0]};}
  var L=photos.filter(function(p){return p.pose===cmp.pose;}), get=function(id){return L.filter(function(p){return p.id===id;})[0];}, a=get(cmp.a)||L[0], b=get(cmp.b)||L[L.length-1]; cmp.a=a.id; cmp.b=b.id;
  function sel(id,v,l){return '<div class="hk-field" style="min-width:0"><label for="'+id+'">'+l+'</label><select id="'+id+'" data-c="'+id+'" style="width:100%">'+L.map(function(p){return '<option value="'+p.id+'"'+(p.id===v?' selected':'')+'>'+day(p.date)+'</option>';}).join('')+'</select></div>';}
  return '<div class="hkb-c" style="--x:50%"><img src="'+url(a)+'" alt="'+POSE[cmp.pose]+', '+day(a.date)+'"><img class="t" src="'+url(b)+'" alt="'+POSE[cmp.pose]+', '+day(b.date)+'"><u></u><input type="range" min="0" max="100" value="50" aria-label="Slide between before and after"></div>'
    +'<div class="hkb-g">'+sel('a',a.id,'Before (left)')+sel('b',b.id,'After (right)')+(poses.length>1?'<div class="hk-field" style="grid-column:1/-1"><label for="pose">Angle</label><select id="pose" data-c="pose">'+poses.map(function(k){return '<option value="'+k+'"'+(k===cmp.pose?' selected':'')+'>'+POSE[k]+'</option>';}).join('')+'</select></div>':'')+'</div>';
}
function photoHTML(){
  var h='<div class="sec" id="bPhotos">Progress photos</div><div class="hk-card">';
  if(draft)return h+'<img class="hkb-p" src="'+draft.url+'" alt="Photo to save"><div class="hkb-g"><div class="hk-field"><label for="bp_pose">Angle</label><select id="bp_pose">'+Object.keys(POSE).map(function(k){return '<option value="'+k+'"'+(k===draft.pose?' selected':'')+'>'+POSE[k]+'</option>';}).join('')+'</select></div><div class="hk-field" style="min-width:0"><label for="bp_date">Taken on</label><input id="bp_date" type="date" style="width:100%" max="'+H.today()+'" value="'+draft.date+'"></div></div><p class="note" id="bpErr" role="alert" style="color:var(--hk-danger);margin-top:8px"></p><div class="row"><button type="button" class="hk-btn hk-primary" data-b="savePhoto">Save photo</button><button type="button" class="hk-btn hk-secondary" data-b="cancelPhoto">Cancel</button></div></div>';
  if(photos.length&&!shown)h+='<p class="note">'+photos.length+' photo'+(photos.length>1?'s':'')+', hidden until you open them.</p><div class="row"><button type="button" class="hk-btn hk-secondary" data-b="show">Show photos</button></div>';
  else if(photos.length){
    h+=compare(); var days=[]; photos.forEach(function(p){if(days.indexOf(p.date)<0)days.push(p.date);});
    h+=days.reverse().map(function(d){return '<div class="hkb-h">'+day(d)+'</div><div class="hkb-t">'+photos.filter(function(p){return p.date===d;}).map(function(p){return '<button type="button" data-b="open" data-id="'+p.id+'"><img src="'+url(p)+'" alt="'+POSE[p.pose]+', '+day(d)+'"><span>'+POSE[p.pose]+'</span></button>';}).join('')+'</div>';}).join('')+'<div class="row"><button type="button" class="hk-btn hk-secondary" data-b="hide">Hide photos</button></div>';
  }
  h+='<p class="note" id="bpErr" role="alert" style="color:var(--hk-danger)"></p><div class="row"><button type="button" class="hk-btn hk-primary" data-b="pickPhoto">Choose photo</button><button type="button" class="hk-btn hk-secondary" data-b="takePhoto">Take photo</button></div>';
  return h+'<p class="note" style="margin-top:12px">Photos stay in this app on this phone. They aren\u2019t uploaded or included in backups, and removing the app or clearing its data deletes them, so keep the originals too.</p></div>';
}
function openPhoto(id){
  var p=photos.filter(function(x){return x.id===id;})[0], d=document.createElement('dialog'); if(!p)return; d.className='hkb-v'; d.setAttribute('aria-label',POSE[p.pose]+' photo');
  d.innerHTML='<img src="'+url(p)+'" alt="'+POSE[p.pose]+', '+day(p.date)+'"><div class="hkb-vt">'+POSE[p.pose]+', '+day(p.date)+'</div><div class="row"><button type="button" class="hk-btn hk-secondary" data-v="close">Close</button><a class="hk-btn hk-secondary" style="text-decoration:none" download="progress-'+p.date+'-'+p.pose+'.jpg" href="'+url(p)+'">Save a copy</a><button type="button" class="hk-btn hk-danger" data-v="del">Delete</button></div>';
  d.onclick=function(e){var b=e.target.closest('[data-v]'); if(!b)return; if(b.dataset.v==='close'){d.close();return;}
    if(!confirm('Delete this photo? It can\u2019t be undone.'))return; tx('readwrite',function(o){return o.delete(id);}).then(load).then(function(){URL.revokeObjectURL(urls[id]);delete urls[id];cmp=null;d.close();draw();});};
  d.onclose=function(){d.remove();}; document.body.appendChild(d); d.showModal();
}

/* ---------- wiring ---------- */
var CSS='.hkb-g{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-top:12px}.hkb-d{margin-top:12px}.hkb-d summary{min-height:44px;display:flex;align-items:center;font-size:13.5px;font-weight:600;color:var(--hk-accent);cursor:pointer}'
  +'.hkb-s{display:grid;grid-template-columns:repeat(3,1fr);gap:16px 10px;margin-top:12px}.hkb-s b{display:block;font:800 25px/1 var(--hk-font-display)}.hkb-s small{font:600 12px var(--hk-font-body);margin-left:3px;color:var(--hk-text-2)}.hkb-s span,.hkb-s i{display:block;font-size:12px;font-style:normal;color:var(--hk-text-2);margin-top:4px}.hkb-s i{color:var(--hk-text);margin-top:1px}'
  +'.hkb-p{display:block;width:100%;max-height:56vh;object-fit:contain;border-radius:var(--hk-r-sm);background:#000}.hkb-h{font-size:13px;font-weight:600;margin:16px 0 8px}.hkb-t{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}.hkb-t button{padding:0;border:0;background:none;color:var(--hk-text-2);font:500 12px var(--hk-font-body);cursor:pointer}.hkb-t img{display:block;width:100%;aspect-ratio:3/4;object-fit:cover;border-radius:var(--hk-r-sm);margin-bottom:5px}'
  +'.hkb-c{position:relative;aspect-ratio:3/4;border-radius:var(--hk-r-sm);overflow:hidden;background:#000}.hkb-c img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}.hkb-c .t{clip-path:inset(0 0 0 var(--x))}.hkb-c u{position:absolute;top:0;bottom:0;left:var(--x);width:3px;margin-left:-1.5px;background:var(--hk-accent)}.hkb-c input{position:absolute;inset:0;width:100%;height:100%;margin:0;opacity:0;cursor:ew-resize;touch-action:pan-y}.hkb-c:focus-within{outline:2px solid var(--hk-accent);outline-offset:2px}'
  +'.hkb-v{width:100%;max-width:520px;max-height:100dvh;margin:auto;border:0;padding:12px;background:var(--hk-bg);color:var(--hk-text);border-radius:var(--hk-r-md)}.hkb-v::backdrop{background:rgba(0,0,0,.85)}.hkb-v img{display:block;width:100%;max-height:72dvh;object-fit:contain}.hkb-vt{font-size:14px;font-weight:600;margin-top:10px}.hkb-v .row{display:flex;gap:8px;margin-top:12px}.hkb-v .hk-btn{flex:1;padding:12px 8px}';
function draw(){if(root)q('#hkbIn').innerHTML=scanHTML()+photoHTML();}
function file(id){var e=q('#'+id);e.value='';e.click();}
function init(){
  root=document.createElement('div'); root.innerHTML='<style>'+CSS+'</style><input type="file" id="hkbS" accept="image/*" hidden><input type="file" id="hkbP" accept="image/*" hidden><input type="file" id="hkbT" accept="image/*" capture="environment" hidden><div id="hkbIn"></div>';
  q('#hkbS').onchange=function(){var f=this.files[0];this.value='';if(f)readScan(f);}; q('#hkbP').onchange=q('#hkbT').onchange=function(){var f=this.files[0];this.value='';if(f)pickPhoto(f);};
  root.addEventListener('input',function(e){if(e.target.type==='range')e.target.parentNode.style.setProperty('--x',e.target.value+'%');});
  root.addEventListener('change',function(e){var c=e.target.dataset.c; if(!c)return; if(c==='pose')cmp={pose:e.target.value}; else cmp[c]=+e.target.value; draw();});
  root.addEventListener('click',function(e){var b=e.target.closest('[data-b]'); if(!b)return; var a=b.dataset.b;
    if(a==='pickScan')file('hkbS'); if(a==='pickPhoto')file('hkbP'); if(a==='takePhoto')file('hkbT'); if(a==='typeScan'){form={};msg='';draw();q('#bf_weight').focus();} if(a==='cancelScan'){form=null;draw();} if(a==='saveScan')saveScan();
    if(a==='delScan'&&confirm('Delete this scan? Its weigh-in stays.')){var s=H.loadState();s.scans=(s.scans||[]).filter(function(x){return String(x.id)!==b.dataset.id;});H.saveState(s);msg='';draw();}
    if(a==='savePhoto')savePhoto(); if(a==='cancelPhoto'){URL.revokeObjectURL(draft.url);draft=null;draw();} if(a==='show'||a==='hide'){shown=a==='show';draw();} if(a==='open')openPhoto(+b.dataset.id);});
  draw(); load().then(draw);
}
window.HKBody={mount:function(el){if(!root)init(); el.appendChild(root);}, parse:parse,
  // a weight to start a check-in with, if there's a recent scan
  recent:function(s){var L=scans(s||H.loadState()),x=L[L.length-1];return x&&H.daysBetween(x.date,H.today())<=3?x:null;}};
})();
