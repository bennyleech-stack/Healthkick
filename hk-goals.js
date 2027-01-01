/* ============================================================
   Health Kick goals: hk-goals.js
   Weekly goals, the hard block calendar and monthly goals on
   progress.html. All the maths lives in hk-plan.js.
   ============================================================ */
(function(){
'use strict';
var H=window.HKPlan, NAMES={gym:'Gym sessions',food:'Food days',sprint:'Sprints or games',steps:'Steps'};
function $(id){return document.getElementById(id);}
function esc(x){return String(x==null?'':x).replace(/[&<>"]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c];});}
function num(n){return Number(n).toLocaleString('en-AU');}
function css(){
  if($('hkg-css'))return;
  document.head.insertAdjacentHTML('beforeend','<style id="hkg-css">.hkg-r{padding:11px 0;border-top:1px solid var(--hk-border);font-size:14px}.hkg-r:first-child{border-top:0;padding-top:0}.hkg-t{display:flex;justify-content:space-between;align-items:center;gap:10px}.hkg-t b{font-weight:700}.hkg-t .ok{color:var(--hk-good)}.hkg-b{height:6px;border-radius:4px;background:var(--hk-surface-2);overflow:hidden;margin-top:8px}.hkg-b i{display:block;height:6px;background:var(--hk-accent);border-radius:4px}'+
  '.hkg-g{display:grid;grid-template-columns:repeat(7,1fr);gap:6px;margin-top:14px}.hkg-d{border:1px solid var(--hk-border-2);background:none;color:var(--hk-text-2);border-radius:var(--hk-r-sm);min-height:44px;font:600 13px var(--hk-font-body);padding:0}button.hkg-d{cursor:pointer}.hkg-d.good{background:var(--hk-good-d);border-color:transparent;color:var(--hk-good)}.hkg-d.bad{background:var(--hk-danger-d);border-color:transparent;color:var(--hk-danger)}.hkg-d.unlogged{border-style:dashed;border-color:var(--hk-warning);color:var(--hk-warning)}.hkg-d.away{background:var(--hk-surface-2)}.hkg-d.today{outline:2px solid var(--hk-text);outline-offset:1px}'+
  '.hkg-w{display:flex;justify-content:space-between;color:var(--hk-text-2);font-size:12px;margin-top:14px}.hkg-in{width:104px;min-height:44px;text-align:right;font:500 16px var(--hk-font-body);color:var(--hk-text);background:var(--hk-surface-2);border:1px solid var(--hk-border-2);border-radius:var(--hk-r-sm);padding:8px 10px}</style>');
}
function isAvg(P){var x=P.goals.steps[H.mondayOf(H.today())];return x?!!x.avg:!!P.goals.stepAvg;}
var treadOpen=false, PACE={slow:['Easy walk',100],brisk:['Brisk walk',115],jog:['Jog',155],run:['Run',165]};
function treadRow(P,w,total){
  var l=P.goals.tread[w.from]||[], ok=total>=w.goal.steps, h='<div class="hkg-t" style="margin-top:9px"><span class="note">'+(w.tread?num(w.phone)+' phone + '+num(w.tread)+' treadmill':'Total this week')+'</span><b class="'+(ok?'ok':'')+'">'+num(total)+' of '+num(w.goal.steps)+(ok?' ✓':'')+'</b></div>';
  h+=l.map(function(x){return '<div class="hkg-t note"><span>Treadmill, '+H.fmtDate(x.date,{weekday:'short'})+': '+num(x.steps)+' steps</span><button type="button" class="x" data-tx="'+x.id+'" aria-label="Remove">×</button></div>';}).join('');
  if(!treadOpen)return h+'<button type="button" data-t="open" style="background:none;border:0;color:var(--hk-accent);font:600 13px var(--hk-font-body);min-height:44px;padding:0;cursor:pointer">+ Add treadmill</button><button type="button" data-t="unit" style="background:none;border:0;color:var(--hk-text-2);text-decoration:underline;font:500 12.5px var(--hk-font-body);min-height:44px;padding:0;margin-left:18px;cursor:pointer">'+(isAvg(P)?'Enter a weekly total instead':'Enter a daily average instead')+'</button>';
  return h+'<p class="note" style="margin-top:10px">Only add this if your phone wasn’t in your pocket, or the steps get counted twice.</p><div style="display:grid;grid-template-columns:1fr 1.4fr;gap:10px;margin-top:8px"><div class="hk-field"><label for="trM">Minutes</label><input id="trM" inputmode="numeric" placeholder="30"></div><div class="hk-field"><label for="trP">Pace</label><select id="trP">'+Object.keys(PACE).map(function(k){return '<option value="'+k+'"'+(k==='brisk'?' selected':'')+'>'+PACE[k][0]+'</option>';}).join('')+'</select></div></div><div class="hk-field" style="margin-top:10px"><label for="trS">Or steps, if the treadmill shows them</label><input id="trS" inputmode="numeric" placeholder="optional"></div><div class="row"><button type="button" class="hk-btn hk-primary" data-t="save">Add</button><button type="button" class="hk-btn hk-secondary" data-t="close">Cancel</button></div>';
}
function weekCard(P,s){
  var w=H.week(P,s);
  if(!w.phase){
    var nx=(P.goals.phases||[]).filter(function(p){return p.from>w.to;}).sort(function(a,b){return a.from.localeCompare(b.from);})[0];
    return '<div class="sec">Weekly goals</div><div class="hk-card"><p class="note">'+(nx?esc(nx.name)+' starts '+H.fmtDate(nx.from,{weekday:'long',day:'numeric',month:'long'})+': '+nx.gym+' gym sessions, '+nx.food+' food days, '+nx.sprint+' sprint session and '+num(nx.steps)+' steps a day.':'No weekly goals yet. <a href="plan.html" style="color:var(--hk-accent)">Set them in Plan</a>.')+'</p></div>';
  }
  return '<div class="sec">This week · '+esc(w.easy?'Break':w.phase.name)+' · '+w.hit+' of '+w.count+' hit</div><div class="hk-card">'+['gym','food','sprint','steps'].filter(function(k){return w.goal[k]>0;}).map(function(k){
    var d=w.done[k],g=w.goal[k],ok=d>=g;
    return '<div class="hkg-r"><div class="hkg-t"><span>'+NAMES[k]+'</span>'+(k==='steps'?'<span style="display:flex;align-items:center;gap:8px"><input class="hkg-in" id="hkgSteps" inputmode="numeric" aria-label="'+(isAvg(P)?'Average steps a day':'Total steps this week')+' from your phone" placeholder="0" value="'+((P.goals.steps[w.from]||{}).n||'')+'"><b>'+(isAvg(P)?'a day':'this week')+'</b></span>':'<b class="'+(ok?'ok':'')+'">'+d+' of '+g+(ok?' ✓':'')+'</b>')+'</div><div class="hkg-b"><i style="width:'+Math.min(100,d/g*100)+'%"></i></div>'+(k==='steps'?treadRow(P,w,d):'')+'</div>';
  }).join('')+'<p class="note" style="margin-top:6px">'+(w.easy?'Break week: two sessions and an easy run keep your strength and legs ticking over.':'Three of four is a good week. Copy your steps from your phone and treadmill is added on top.')+'</p></div>';
}
function blockCard(P,s){
  if(!P.cycle.on)return '';
  var all=H.blocks(P), t=H.today(), i=H.blockInfo(P), b=i?i.block:all.filter(function(x){return x.from>t;})[0]; if(!b)return '';
  var h='<div class="sec">'+(!i?'First hard block':i.type==='hard'?'Hard block '+b.n+' · day '+i.day+' of '+i.of:'Break · day '+i.day+' of '+i.of)+'</div><div class="hk-card">';
  if(!i)return h+'<p class="note">Starts '+H.fmtDate(b.from,{weekday:'long',day:'numeric',month:'long'})+'. '+b.hard+' hard days, then '+b.rest+' off.</p></div>';
  if(i.type==='break')return h+'<p class="note">'+(b.bad?b.bad+' bad day'+(b.bad===1?'':'s')+' last block, so this break is '+b.rest+' days. ':'No bad days last block, so you kept the full '+b.rest+' days. ')+'Eat around maintenance, train twice, enjoy it. The next hard block starts '+H.fmtDate(H.addDays(b.restTo,1),{weekday:'long',day:'numeric',month:'long'})+'.</p></div>';
  var lost=P.cycle.rest-b.rest, floor=b.bad>lost;
  h+='<div class="big">'+b.rest+'<small>day break earned</small></div><div class="sub">'+(b.bad?b.bad+' bad day'+(b.bad===1?'':'s')+' so far. ':'No bad days so far. ')+'Break starts '+H.fmtDate(b.restFrom)+'.'+(floor?' You’re at the shortest break, so it can’t get any smaller.':'')+'</div><div class="hkg-g">';
  for(var n=0;n<b.hard;n++){
    var d=H.addDays(b.from,n), v=H.dayVerdict(P,s,d), day=+d.slice(8), lab={good:'good',bad:'bad',unlogged:'not logged',away:'away, not counted',open:d===t?'today':'to come'}[v];
    h+=d>t?'<span class="hkg-d" style="display:grid;place-items:center;opacity:.45">'+day+'</span>':'<button type="button" class="hkg-d '+v+(d===t?' today':'')+'" data-day="'+d+'" aria-label="'+H.fmtDate(d)+', '+lab+'">'+day+'</button>';
  }
  return h+'</div><div id="hkgDay"></div><p class="note" style="margin-top:12px">Green is good, red is bad, dashed has no full day of food logged'+(P.cycle.unloggedBad?' and counts as bad':'')+'. Tap a day to change it.</p></div>';
}
function monthsCard(P,s){
  var t=H.today();
  return '<div class="sec">Monthly goals</div><div class="hk-card">'+H.months(P,s).map(function(m){
    var past=m.from<=t, ok=m.actual!=null&&m.actual<=m.kg+0.3&&m.to<t;
    return '<div class="hkg-r"><div class="hkg-t"><b>'+H.fmtDate(m.from,{month:'long',year:'numeric'})+(m.from<=t&&m.to>=t?' (now)':'')+'</b><b class="'+(ok?'ok':'')+'">'+m.kg.toFixed(1)+' kg'+(ok?' ✓':'')+'</b></div>'+(m.gymGoal?'<div class="note">'+(past?m.gym+' of ':'')+m.gymGoal+' gym sessions, '+(past?m.food+' of ':'')+m.foodGoal+' food days'+(past&&m.actual!=null?'. Weight '+m.actual.toFixed(1)+' kg':'')+(m.waist?', waist '+m.waist+' cm':'')+'</div>':'')+'</div>';
  }).join('')+'<p class="note" style="margin-top:8px">Measure your waist once a month in <a href="index.html#body" style="color:var(--hk-accent)">Body</a>. Weeks count towards the month they end in.</p></div>';
}
/* ---------- the year in fifths ---------- */
var TYPES={weeks:'Good weeks',gym:'Gym sessions',lifts:'Main lifts up 5%',waist:'Waist down (cm)',weight:'Hit the weight target',own:'My own goal'};
var FIELDS=[['waist','Waist (cm)'],['chest','Chest (cm)'],['hips','Hips (cm)'],['larm','Left arm (cm)'],['rarm','Right arm (cm)'],['thigh','Thigh (cm)']];
var editing=null, showCheck=false, saved=null;
function field(id,l,v,ph){return '<div class="hk-field"><label for="'+id+'">'+l+'</label><input id="'+id+'" inputmode="decimal" placeholder="'+(ph==null?'':ph)+'" value="'+(v==null?'':v)+'"></div>';}
function delta(a,b,u){if(a==null||b==null)return '';var d=+(b-a).toFixed(1);return d===0?'no change':(d>0?'up ':'down ')+Math.abs(d)+u;}
function checkCard(P,s){
  var due=H.checkDue(P); if(saved!==null)return resultCard(P,s,saved); if(due===null)return '';
  var C=P.fifths.checks, k=Object.keys(C).sort().pop(), prev=k!=null?C[k]:null, lt=H.latestTrend(s), y=H.yearInfo(P), name=due?H.partName(P)+' '+due+' check-in':'Starting measurements';
  var h='<div class="sec" id="check">'+name+'</div><div class="hk-card">';
  if(!showCheck)return h+'<p class="note">'+(due?'Measure everything again, see what changed, and reset your targets for the next '+(y.parts[due]?y.parts[due].weeks+' weeks':'stretch')+'.':'These are what every later check-in is compared with.')+'</p><div class="row"><button type="button" class="hk-btn hk-primary" data-f="open">Start</button></div></div>';
  h+='<p class="note">Measure first thing, before eating, tape relaxed and level. Only weight and waist are needed.</p><div class="grid2" style="display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-top:12px">'+field('ck_weight','Weight (kg)',window.HKBody&&HKBody.recent(s)?HKBody.recent(s).weight.toFixed(1):'',lt?lt.trend.toFixed(1):'')+FIELDS.map(function(f){return field('ck_'+f[0],f[1],'',prev&&prev[f[0]]?'was '+prev[f[0]]:'');}).join('')+'</div>'+
    '<label style="display:flex;gap:10px;align-items:center;font-size:14px;min-height:48px;margin-top:8px"><input id="ck_photo" type="checkbox" style="width:22px;height:22px;flex-shrink:0;-webkit-appearance:auto;appearance:auto;accent-color:var(--hk-accent)">I’ve taken a front, side and back photo</label><p class="note">Add them under <a href="#bPhotos" style="color:var(--hk-accent)">Progress photos</a>, further down this page.</p>'+
    '<div class="row"><button type="button" class="hk-btn hk-primary" data-f="save" data-n="'+due+'">Save check-in</button></div></div>';
  return h;
}
function resultCard(P,s,n){
  var C=P.fifths.checks, c=C[n], ks=Object.keys(C).map(Number).filter(function(k){return k<n;}).sort(function(a,b){return a-b;}), prev=ks.length?C[ks[ks.length-1]]:null, base=C[0]&&n?C[0]:null, y=H.yearInfo(P), name=n?H.partName(P)+' '+n+' results':'You’re set';
  var h='<div class="sec" id="check">'+name+'</div><div class="hk-card">';
  if(!n)return h+'<p class="note">Starting measurements saved: '+c.weight+' kg'+(c.waist?', waist '+c.waist+' cm':'')+'. The next check-in is '+H.fmtDate(y.parts[0].to,{weekday:'long',day:'numeric',month:'long'})+'.</p><div class="row"><button type="button" class="hk-btn hk-secondary" data-f="done">Done</button></div></div>';
  [['weight','Weight',' kg']].concat(FIELDS.map(function(f){return [f[0],f[1].replace(' (cm)',''),' cm'];})).forEach(function(f){
    if(!c[f[0]])return; var a=prev&&delta(prev[f[0]],c[f[0]],f[2]), b=base&&base!==prev&&delta(base[f[0]],c[f[0]],f[2]);
    h+='<div class="hkg-r"><div class="hkg-t"><span>'+f[1]+'</span><b>'+c[f[0]]+f[2]+'</b></div>'+(a||b?'<div class="note">'+(a?a+' since last time':'')+(b?(a?', ':'')+b+' since the start':'')+'</div>':'')+'</div>';
  });
  var L=H.liftsUp(s,y,y.parts[n-1]).slice(0,5); if(L.length)h+='<div class="hkg-r"><b>Lifts against the '+(n>1?H.partName(P).toLowerCase()+' before':'90 days before you started')+'</b>'+L.map(function(l){return '<div class="hkg-t note"><span>'+esc(l.name)+'</span><span>'+(l.pct>=0?'+':'')+l.pct.toFixed(0)+'%</span></div>';}).join('')+'</div>';
  var g=H.majorGoal(P,s,y.parts[n-1]); h+='<div class="hkg-r"><div class="hkg-t"><span>'+esc(g.text)+'</span><b class="'+(g.done?'ok':'')+'">'+(g.done?'Done ✓':g.now+' of '+g.target+g.unit)+'</b></div></div></div>';
  if(n>=y.parts.length)return h+'<div class="hk-card" style="margin-top:12px"><p class="note">That’s the year. Set a new goal in <a href="plan.html" style="color:var(--hk-accent)">Plan</a> when you’re ready.</p><div class="row"><button type="button" class="hk-btn hk-secondary" data-f="done">Done</button></div></div>';
  var r=H.recalc(P,s); h+='<div class="sec">New targets</div><div class="hk-card">';
  if(!r)return h+'<p class="note">Add your age, height and sex in Plan to work these out.</p><div class="row"><button type="button" class="hk-btn hk-secondary" data-f="done">Done</button></div></div>';
  var why=r.measured?'Based on what you logged and how your weight moved, you burn about '+num(r.tdee)+' kcal a day.'+(r.low?' That’s low for your size, which usually means some food or drink isn’t being logged. Fixing that will help more than eating less.':''):'There isn’t enough logging to measure what you burn, so this uses an estimate of '+num(r.tdee)+' kcal a day.';
  h+='<div class="big">'+num(r.kcal)+'<small>kcal in hard weeks</small></div><p class="note" style="margin-top:6px">'+(r.before&&r.before!==r.kcal?'Now '+num(r.before)+'. ':'')+why+'</p><p class="note" style="margin-top:8px">'+(r.arrived?'You’ve reached your goal, so this holds you there.':r.fast?'Getting to '+P.goalWeight+' kg by '+H.fmtDate(P.goalDate)+' would now mean a cut that’s too deep, and you’d lose muscle with it. This sets your goal to '+r.goal+' kg by then instead. You can keep going after that.':'That’s '+r.perWeek.toFixed(2)+' kg a week in hard weeks to reach '+P.goalWeight+' kg by '+H.fmtDate(P.goalDate)+', starting from your '+r.trend.toFixed(1)+' kg trend.')+'</p><div class="row"><button type="button" class="hk-btn hk-primary" data-f="apply">Use new targets</button><button type="button" class="hk-btn hk-secondary" data-f="done">Keep current</button></div></div>';
  return h;
}
function yearCard(P,s){
  var y=H.yearInfo(P), t=H.today(); if(!y)return ''; var nm=H.partName(P);
  return '<div class="sec">'+(y.over?'Your year':y.week?'Week '+y.week+' of '+y.total:y.startsIn+' day'+(y.startsIn===1?'':'s')+' to go')+'</div><div class="hk-card">'+'<div style="margin:-16px -16px 14px;border-radius:var(--hk-r-md) var(--hk-r-md) 0 0;overflow:hidden">'+(y.over?'':H.pitch(y,t))+'</div>'+y.parts.map(function(p){
    var g=H.majorGoal(P,s,p), started=p.from<=t, cur=y.cur&&y.cur.n===p.n, c=P.fifths.checks[p.n], h='<div class="hkg-r"><div class="hkg-t"><b>'+nm+' '+p.n+(cur?' (now)':'')+'</b><span class="note">'+H.fmtDate(p.from)+' to '+H.fmtDate(p.to)+'</span></div>';
    h+='<div class="hkg-t" style="margin-top:6px"><span>'+esc(g.text)+'</span><b class="'+(g.done?'ok':'')+'" style="white-space:nowrap">'+(g.done?'✓':started&&g.type!=='own'?g.now+' of '+g.target+g.unit:'')+'</b></div>'+(cur?'<div class="hkg-b"><i style="width:'+g.pct+'%"></i></div>':'');
    h+='<div class="hkg-t note" style="margin-top:4px"><span>'+(c?'Checked in at '+c.weight+' kg':'Weight target '+(H.targetOn(P,p.to)).toFixed(1)+' kg')+'</span>'+(p.to>=t?'<button type="button" data-f="edit" data-n="'+p.n+'" style="background:none;border:0;color:var(--hk-accent);font:600 13px var(--hk-font-body);min-height:44px;padding:0 0 0 14px;cursor:pointer">Change goal</button>':'')+'</div>';
    if(g.type==='own'&&started&&!g.done)h+='<div class="row" style="margin-top:0"><button type="button" class="hk-btn hk-secondary" data-f="own" data-n="'+p.n+'">Mark as done</button></div>';
    if(editing===p.n){var e=P.fifths.goals[p.n-1]||{type:'weeks'};h+='<div class="hk-field" style="margin-top:8px"><label for="mgT">Major goal</label><select id="mgT">'+Object.keys(TYPES).map(function(k){return '<option value="'+k+'"'+(k===e.type?' selected':'')+'>'+TYPES[k]+'</option>';}).join('')+'</select></div><div class="hk-field" id="mgNb" style="margin-top:10px"><label for="mgN">How many</label><input id="mgN" inputmode="decimal" value="'+(e.target||'')+'"></div><div class="hk-field" id="mgXb" style="margin-top:10px"><label for="mgX">Your goal</label><input id="mgX" maxlength="80" value="'+esc(e.text||'')+'"></div><div class="row"><button type="button" class="hk-btn hk-primary" data-f="keep" data-n="'+p.n+'">Save</button><button type="button" class="hk-btn hk-secondary" data-f="cancel">Cancel</button></div>';}
    return h+'</div>';
  }).join('')+'</div>';
}
function bindFifths(P,s,again){
  function show(){var t=$('mgT');if(!t)return;$('mgNb').style.display=/weeks|gym|lifts|waist/.test(t.value)?'block':'none';$('mgXb').style.display=t.value==='own'?'block':'none';} show(); if($('mgT'))$('mgT').onchange=show;
  function act(e){
    var b=e.target.closest('[data-f]'); if(!b)return; var f=b.dataset.f,n=+b.dataset.n,s2=H.loadState(),p=H.getPlan(s2),v;
    if(f==='open'){showCheck=true;again();$('check').scrollIntoView();return;}
    if(f==='edit'){editing=editing===n?null:n;again();return;} if(f==='cancel'){editing=null;again();return;}
    if(f==='done'){saved=null;again();return;}
    if(f==='apply'){H.applyRecalc();saved=null;again();document.getElementById('scroll').scrollTop=0;return;}
    if(f==='own'){p.fifths.goals[n-1].done=true;H.savePlan(p);again();return;}
    if(f==='keep'){
      v=$('mgT').value; var g={type:v}, q=parseFloat($('mgN').value); if(/weeks|gym|lifts|waist/.test(v)){if(!(q>0)){$('mgN').focus();return;}g.target=v==='waist'?q:Math.round(q);} if(v==='own'){g.text=$('mgX').value.trim();if(!g.text){$('mgX').focus();return;}}
      while(p.fifths.goals.length<n-1)p.fifths.goals.push({type:'weeks',target:7}); p.fifths.goals[n-1]=g;editing=null;H.savePlan(p);again();return;
    }
    if(f==='save'){
      function val(k){var x=parseFloat(String($('ck_'+k).value).replace(',','.'));return isFinite(x)&&x>0?+x.toFixed(1):null;}
      var w=val('weight'), c={date:H.today(),photo:$('ck_photo').checked}, m={date:H.today()};
      if(!w||w<25||w>350){$('ck_weight').focus();return;} if(!val('waist')){$('ck_waist').focus();return;}
      c.weight=w; FIELDS.forEach(function(x){var z=val(x[0]);if(z){c[x[0]]=z;m[x[0]]=z;}});
      s2.bodyweight=(s2.bodyweight||[]);s2.bodyweight.unshift({id:Date.now(),weight:w,date:H.today(),notes:'Check-in'});
      s2.measurements=(s2.measurements||[]).filter(function(x){return x.date!==m.date;}).concat([Object.assign({},(s2.measurements||[]).filter(function(x){return x.date===m.date;})[0]||{},m)]);
      p.fifths.checks[n]=c; if(n===0&&H.today()<=H.addDays(p.fifths.start,6)&&!p.rebases.length)p.startWeight=w;   // the real starting weight
      H.refresh(p);s2.plan=p;H.applyTargets(s2);H.saveState(s2);saved=n;showCheck=false;again();$('check').scrollIntoView();
    }
  }
  $('gCheck').onclick=act;$('gYear').onclick=act;
}
function render(P,s,again){
  css(); if(window.HKFx)HKFx.check(); if(window.HKNotify)HKNotify.sync(); $('gCheck').innerHTML=checkCard(P,s); $('gYear').innerHTML=yearCard(P,s); bindFifths(P,s,again);
  $('gWeek').innerHTML=weekCard(P,s); $('gBlock').innerHTML=blockCard(P,s); $('gMonths').innerHTML=monthsCard(P,s);
  var st=$('hkgSteps'); if(st)st.onchange=function(){
    var s2=H.loadState(),p=H.getPlan(s2),n=parseInt(String(st.value).replace(/\D/g,''),10), mon=H.mondayOf(H.today()); if(n>0)p.goals.steps[mon]={n:Math.min(n,isAvg(p)?100000:700000),avg:isAvg(p),days:Math.min(7,H.daysBetween(mon,H.today())+1)};else delete p.goals.steps[mon]; H.savePlan(p); again();
  };
  $('gWeek').onclick=function(e){
    var b=e.target.closest('[data-t],[data-tx]'); if(!b)return; var t=b.dataset.t;
    if(t==='open'||t==='close'){treadOpen=t==='open';again();if(treadOpen)$('trM').focus();return;}
    var s2=H.loadState(),p=H.getPlan(s2),mon=H.mondayOf(H.today()),l=p.goals.tread[mon]=p.goals.tread[mon]||[];
    if(t==='unit'){p.goals.stepAvg=!isAvg(p);delete p.goals.steps[mon];H.savePlan(p);again();$('hkgSteps').focus();return;}
    if(b.dataset.tx)p.goals.tread[mon]=l.filter(function(x){return String(x.id)!==b.dataset.tx;});
    else{var int=function(id){return parseInt(String($(id).value).replace(/[^\d.]/g,''),10)||0;},n=int('trS')||Math.round(Math.min(300,int('trM'))*PACE[$('trP').value][1]/10)*10;if(!(n>0)){$('trM').focus();return;}l.push({id:Date.now(),date:H.today(),steps:Math.min(n,60000)});treadOpen=false;}
    H.savePlan(p);again();
  };
  $('gBlock').onclick=function(e){
    var b=e.target.closest('[data-day]'), m=e.target.closest('[data-set]');
    if(m){H.markDay(m.dataset.date,m.dataset.set||null);again();return;}
    if(!b)return; var d=b.dataset.day, ate=H.eatenOn(s,d);
    $('hkgDay').innerHTML='<div class="hkg-w" style="align-items:center"><span>'+H.fmtDate(d,{weekday:'short',day:'numeric',month:'short'})+(ate.n?', '+num(Math.round(ate.kcal))+' kcal logged':', nothing logged')+'</span></div><div class="row" style="margin-top:8px"><button type="button" class="hk-btn hk-secondary" data-set="good" data-date="'+d+'">Good</button><button type="button" class="hk-btn hk-secondary" data-set="bad" data-date="'+d+'">Bad</button>'+(P.cycle.marks[d]?'<button type="button" class="hk-btn hk-secondary" data-set="" data-date="'+d+'">Use food log</button>':'')+'</div>';
  };
}
window.HKGoals={render:render};
})();
