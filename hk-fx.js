/* ============================================================
   Health Kick kits and goal moments: hk-fx.js
   Loaded on every page by hk-nav.js. A goal moment plays once
   when a weekly goal is scored, and never blocks anything.
   ============================================================ */
(function(){
'use strict';
var KITS={away:['Away','Navy and yellow','#18214A','#FFD23F'],home:['Home','Claret, red and white','#C8102E','#FFFFFF'],classic:['Classic','Black and green','#17191F','#3DDC84']};
var root=document.documentElement;
function kit(){try{return KITS[localStorage.getItem('hk_kit')]?localStorage.getItem('hk_kit'):'away';}catch(e){return 'away';}}
function wear(k){if(k&&KITS[k]){try{localStorage.setItem('hk_kit',k);}catch(e){}}root.dataset.kit=kit();var m=document.querySelector('meta[name=theme-color]');if(m)m.content=getComputedStyle(root).getPropertyValue('--hk-bg').trim();}
function shirt(k){var c=KITS[k];return '<svg viewBox="0 0 64 60" width="58" height="54" aria-hidden="true"><path d="M20 4 4 13l6 15 8-4v32h28V24l8 4 6-15L44 4c-2 5-6 7-12 7S22 9 20 4z" fill="'+c[2]+'" stroke="'+c[3]+'" stroke-width="2.5" stroke-linejoin="round"/><path d="M4 13l6 15 8-4-3-16zM60 13l-6 15-8-4 3-16z" fill="'+c[3]+'"/><text x="32" y="43" text-anchor="middle" font-family="HK Shirt" font-weight="800" font-size="24" fill="'+c[3]+'">9</text></svg>';}
function picker(el){
  el.innerHTML='<div role="group" aria-label="Kit" style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px">'+Object.keys(KITS).map(function(k){return '<button type="button" data-kit-pick="'+k+'" aria-pressed="'+(k===kit())+'" style="background:var(--hk-surface-2);border:2px solid '+(k===kit()?'var(--hk-accent)':'transparent')+';border-radius:var(--hk-r-md);padding:14px 4px 12px;color:var(--hk-text);font:600 14px var(--hk-font-body);cursor:pointer">'+shirt(k)+'<br>'+KITS[k][0]+'</button>';}).join('')+'</div>';
  el.onclick=function(e){var b=e.target.closest('[data-kit-pick]');if(b){wear(b.dataset.kitPick);picker(el);}};
}
var open=null;
function goal(title,sub){
  if(open)return; var net='';for(var i=-2;i<14;i++)net+='M'+i*36+' -20L'+(i*36+210)+' 900M'+i*36+' -20L'+(i*36-210)+' 900';
  open=document.createElement('button');open.type='button';open.className='hkf';open.setAttribute('aria-label','Goal. '+title+'. Tap to close');
  open.innerHTML='<svg viewBox="0 0 430 860" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><path d="'+net+'" stroke="currentColor" stroke-width="3" fill="none"/></svg><div style="position:relative"><b>Goal!</b><span></span><small></small></div>';
  open.querySelector('span').textContent=title;open.querySelector('small').textContent=sub||'';
  function shut(){if(open){open.remove();open=null;}} open.onclick=shut;document.body.appendChild(open);open.focus({preventScroll:true});setTimeout(shut,3200);
  try{if(navigator.vibrate)navigator.vibrate([60,50,60,50,180]);}catch(e){}
}
var SAY={gym:'Gym sessions done for the week',food:'Food days done for the week',sprint:'Sprints done for the week',steps:'Steps done for the week'};
/* Plays for goals scored since last time. The first look at a week only takes note. */
function check(){
  var H=window.HKPlan;if(!H||!H.week)return;var s=H.loadState(),P=H.getPlan(s);if(!P||!P.setupDone)return;var w=H.week(P,s);if(!w.goal)return;
  var hit=['gym','food','sprint','steps'].filter(function(k){return w.goal[k]>0&&w.done[k]>=w.goal[k];}),seen=null;try{seen=JSON.parse(localStorage.getItem('hk_scored')||'null');}catch(e){}
  var fresh=seen&&seen.week===w.from?hit.filter(function(k){return seen.hit.indexOf(k)<0;}):[];
  try{localStorage.setItem('hk_scored',JSON.stringify({week:w.from,hit:hit}));}catch(e){}
  if(fresh.length)goal(fresh.length>1?fresh.length+' weekly goals at once':SAY[fresh[0]],hit.length===w.count?'All '+w.count+' scored. Perfect week.':hit.length>=w.count-1?hit.length+' of '+w.count+' scored. That’s a good week.':hit.length+' of '+w.count+' scored this week.');
}
wear();
window.HKFx={goal:goal,check:check,picker:picker,wear:wear,kit:kit,KITS:KITS};
setTimeout(check,350);
})();
