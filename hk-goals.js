/* ============================================================
   Health Kick goals: hk-goals.js
   Weekly goals, the hard block calendar and monthly goals on
   progress.html. All the maths lives in hk-plan.js.
   ============================================================ */
(function(){
'use strict';
var H=window.HKPlan, NAMES={gym:'Gym sessions',food:'Food days',sprint:'Sprints or games',steps:'Average steps'};
function $(id){return document.getElementById(id);}
function esc(x){return String(x==null?'':x).replace(/[&<>"]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c];});}
function num(n){return Number(n).toLocaleString('en-AU');}
function css(){
  if($('hkg-css'))return;
  document.head.insertAdjacentHTML('beforeend','<style id="hkg-css">.hkg-r{padding:11px 0;border-top:1px solid var(--hk-border);font-size:14px}.hkg-r:first-child{border-top:0;padding-top:0}.hkg-t{display:flex;justify-content:space-between;align-items:center;gap:10px}.hkg-t b{font-weight:700}.hkg-t .ok{color:var(--hk-accent)}.hkg-b{height:6px;border-radius:4px;background:var(--hk-surface-2);overflow:hidden;margin-top:8px}.hkg-b i{display:block;height:6px;background:var(--hk-accent);border-radius:4px}'+
  '.hkg-g{display:grid;grid-template-columns:repeat(7,1fr);gap:6px;margin-top:14px}.hkg-d{border:1px solid var(--hk-border-2);background:none;color:var(--hk-text-2);border-radius:var(--hk-r-sm);min-height:44px;font:600 13px "Plus Jakarta Sans",sans-serif;padding:0}button.hkg-d{cursor:pointer}.hkg-d.good{background:var(--hk-accent-d);border-color:var(--hk-accent);color:var(--hk-accent)}.hkg-d.bad{background:var(--hk-danger-d);border-color:var(--hk-danger);color:var(--hk-danger)}.hkg-d.unlogged{border-style:dashed;border-color:var(--hk-warning);color:var(--hk-warning)}.hkg-d.away{background:var(--hk-surface-2)}.hkg-d.today{outline:2px solid var(--hk-text);outline-offset:1px}'+
  '.hkg-w{display:flex;justify-content:space-between;color:var(--hk-text-2);font-size:12px;margin-top:14px}.hkg-in{width:104px;min-height:44px;text-align:right;font:500 16px "Plus Jakarta Sans",sans-serif;color:var(--hk-text);background:var(--hk-surface-2);border:1px solid var(--hk-border-2);border-radius:var(--hk-r-sm);padding:8px 10px}</style>');
}
function weekCard(P,s){
  var w=H.week(P,s);
  if(!w.phase){
    var nx=(P.goals.phases||[]).filter(function(p){return p.from>w.to;}).sort(function(a,b){return a.from.localeCompare(b.from);})[0];
    return '<div class="sec">Weekly goals</div><div class="hk-card"><p class="note">'+(nx?esc(nx.name)+' starts '+H.fmtDate(nx.from,{weekday:'long',day:'numeric',month:'long'})+': '+nx.gym+' gym sessions, '+nx.food+' food days, '+nx.sprint+' sprint session and '+num(nx.steps)+' steps a day.':'No weekly goals yet. <a href="plan.html" style="color:var(--hk-accent)">Set them in Plan</a>.')+'</p></div>';
  }
  return '<div class="sec">This week · '+esc(w.easy?'Break':w.phase.name)+' · '+w.hit+' of '+w.count+' hit</div><div class="hk-card">'+['gym','food','sprint','steps'].filter(function(k){return w.goal[k]>0;}).map(function(k){
    var d=w.done[k],g=w.goal[k],ok=d>=g;
    return '<div class="hkg-r"><div class="hkg-t"><span>'+NAMES[k]+'</span>'+(k==='steps'?'<span style="display:flex;align-items:center;gap:8px"><input class="hkg-in" id="hkgSteps" inputmode="numeric" aria-label="Average steps a day this week" placeholder="0" value="'+(d||'')+'"><b class="'+(ok?'ok':'')+'">of '+num(g)+'</b></span>':'<b class="'+(ok?'ok':'')+'">'+d+' of '+g+(ok?' ✓':'')+'</b>')+'</div><div class="hkg-b"><i style="width:'+Math.min(100,d/g*100)+'%"></i></div></div>';
  }).join('')+'<p class="note" style="margin-top:6px">'+(w.easy?'Break week: two sessions and an easy run keep your strength and legs ticking over.':'Three of four is a good week. Steps can be a rough average from your phone.')+'</p></div>';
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
function render(P,s,again){
  css();
  $('gWeek').innerHTML=weekCard(P,s); $('gBlock').innerHTML=blockCard(P,s); $('gMonths').innerHTML=monthsCard(P,s);
  var st=$('hkgSteps'); if(st)st.onchange=function(){
    var s2=H.loadState(),p=H.getPlan(s2),n=parseInt(String(st.value).replace(/\D/g,''),10); p.goals.steps[H.mondayOf(H.today())]=n>0?Math.min(n,100000):0; H.savePlan(p); again();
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
