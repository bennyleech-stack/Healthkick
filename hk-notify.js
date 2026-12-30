/* ============================================================
   Health Kick reminders: hk-notify.js  (with sw.js)
   Each time the app is used it writes out the next ten days of
   reminders, from the plan and what's logged so far. The service
   worker shows whichever one is current when Android wakes it.
   Nothing leaves the phone. Android picks the wake times, so
   exact times come from the calendar file.
   ============================================================ */
(function(){
'use strict';
var KEY='hk_notify',H=window.HKPlan;
var KINDS={gym:['Night before the gym','20:00'],food:['Finish the food day','19:30'],weigh:['Weigh-in day','07:00'],week:['Sunday score','18:00'],mile:['Blocks, breaks and check-ins','08:00'],back:['When you’ve been away','12:30']};
function cfg(){var c={};try{c=JSON.parse(localStorage.getItem(KEY)||'{}')||{};}catch(e){}c.at=c.at||{};c.off=c.off||{};return c;}
function save(c){try{localStorage.setItem(KEY,JSON.stringify(c));}catch(e){}return sync();}
function at(k){return cfg().at[k]||KINDS[k][1];}
function ts(d,hm){return new Date(d+'T'+hm+':00').getTime();}
function list(){
  var c=cfg();if(!c.on||!H)return [];var s=H.loadState(),P=H.getPlan(s);if(!P||!P.setupDone)return [];
  var t=H.today(),out=[],rot=H.rotationState(),wk=H.week(P,s),i,d;
  function add(k,p,d,from,until,title,body,url){if(!c.off[k])out.push({id:k+d,p:p,at:ts(d,from),until:ts(d,until),title:title,body:body,url:url});}
  function gymLeft(d){var w=H.week(P,s,d);return w.goal?w.goal.gym-w.done.gym:1;}
  for(i=0;i<10;i++){
    d=H.addDays(t,i);var nx=H.addDays(d,1),b=H.blockInfo(P,d),nt=H.dayType(P,nx).type,dt=H.dayType(P,d).type,T=H.targets(P,s,d),hold=H.inHold(P,d);
    if(nt==='train'&&gymLeft(nx)>0)add('gym',3,d,at('gym'),'22:00','Tomorrow: '+rot.next,'Pack the bag and lay your clothes out tonight. '+(i===0&&wk.goal&&H.mondayOf(nx)===wk.from?'It would be session '+(wk.done.gym+1)+' of '+wk.goal.gym+' this week.':'The morning gets easier.'),'blueprint.html');
    if(!hold&&T.kcal){var e=i?{kcal:0,protein:0}:H.eatenOn(s,d);
      if(e.kcal<T.kcal*.5)add('food',2,d,at('food'),'22:00','Log today’s food',(b&&b.type==='hard'&&P.cycle.unloggedBad?'A day with nothing logged costs a day of your break. ':'')+'A rough guess is fine.','aifood.html');
      else if(T.protein-e.protein>20)add('food',2,d,at('food'),'22:00',Math.round(T.protein-e.protein)+'g of protein to go','You have '+Math.max(0,Math.round(T.kcal-e.kcal))+' kcal left. Finish strong and today counts as a food day.','aifood.html');}
    if(H.parse(d).getDay()===P.weighDay)add('weigh',4,d,at('weigh'),'11:00','Weigh-in day','Before breakfast. One number, ten seconds.','progress.html');
    if(H.parse(d).getDay()===0&&H.week(P,s,d).goal){var w=H.week(P,s,d),same=w.from===wk.from,miss=['gym','food','sprint','steps'].filter(function(k){return w.goal[k]>0&&w.done[k]<w.goal[k];});
      add('week',1,d,at('week'),'21:30',same&&!miss.length?'Perfect week':same?w.hit+' of '+w.count+' scored this week':'How did the week go?',same&&!miss.length?'Every goal scored. Take a look.':miss.indexOf('steps')>-1?'Copy in your steps from your phone to see your final score.':'See your score, and pick one thing for next week.','progress.html');}
    if(b){if(b.day===1&&b.type==='hard')add('mile',0,d,at('mile'),'20:00','Hard block '+b.block.n+' starts today',b.of+' days. A full '+P.cycle.rest+' day break is up for grabs.','index.html');
      if(b.day===1&&b.type==='break')add('mile',0,d,at('mile'),'20:00','Your '+b.of+' day break starts today','You earned it. Eat at maintenance and train twice this week.','index.html');}
    var y=H.yearInfo(P,d);if(y)y.parts.forEach(function(p){if(p.to===d)add('mile',0,d,'09:00','20:00',H.partName(P)+' '+p.n+' check-in','Measure up, see what’s changed and reset your targets.','progress.html#check');});
    if(i)add('today',9,d,'06:30','17:00',dt==='game'?'Game day':dt==='train'&&gymLeft(d)>0?'Gym today: '+rot.next:hold?'Easy day':'Today’s target',dt==='game'?'Go well. Log it after and your legs get the credit.':T.kcal?T.kcal.toLocaleString()+' kcal and '+T.protein+'g protein.':'See what’s on.','index.html');
    if(i===3)add('back',1,d,at('back'),'20:00','Three days without a log','Log one thing today and you’re back in it.','index.html');
  }
  return out.sort(function(a,b){return a.at-b.at;});
}
function sync(){
  if(!('serviceWorker' in navigator)||!window.caches)return Promise.resolve();
  return caches.open('hk-reminders').then(function(c){return c.put('schedule',new Response(JSON.stringify(list()),{headers:{'Content-Type':'application/json'}}));}).catch(function(){});
}
function ready(){return navigator.serviceWorker.register('sw.js').then(function(){return navigator.serviceWorker.ready;});}
function turnOn(){
  if(!('Notification' in window)||!('serviceWorker' in navigator))return Promise.resolve('unsupported');
  return Notification.requestPermission().then(function(p){
    if(p!=='granted')return 'blocked';var c=cfg();c.on=true;
    return save(c).then(ready).then(function(r){
      if(!r.periodicSync)return 'basic';
      return r.periodicSync.register('hk-reminders',{minInterval:4*36e5}).then(function(){return 'on';},function(){return 'install';});
    });
  });
}
function turnOff(){var c=cfg();c.on=false;return save(c).then(ready).then(function(r){return r.periodicSync&&r.periodicSync.unregister('hk-reminders');}).catch(function(){});}
function test(){return ready().then(function(r){return r.showNotification('Reminders are working',{body:'This is what they’ll look like. Tap to open the app.',icon:'icon-192.png',badge:'badge-96.png',tag:'hk-test',data:{url:'index.html'}});});}
/* A calendar file: the phone's calendar rings these at the exact minute. */
function calendar(){
  var P=H&&H.getPlan();if(!P)return '';var c=cfg(),DAY=['SU','MO','TU','WE','TH','FR','SA'],ev=[],st=H.today().replace(/-/g,'');
  function pad(k){return at(k).replace(':','')+'00';}
  function add(k,title,rule,url,date){if(c.off[k])return;ev.push('BEGIN:VEVENT','UID:hk-'+k+(date||'')+'@healthkick','DTSTAMP:'+st+'T000000Z','DTSTART:'+(date||st)+'T'+pad(k),'DURATION:PT10M');if(rule)ev.push('RRULE:'+rule+';UNTIL='+P.goalDate.replace(/-/g,'')+'T235959');ev.push('SUMMARY:'+title,'DESCRIPTION:'+location.href.replace(/[^/]*$/,'')+url,'TRANSP:TRANSPARENT','BEGIN:VALARM','ACTION:DISPLAY','DESCRIPTION:'+title,'TRIGGER:PT0M','END:VALARM','END:VEVENT');}
  function first(days){var d=H.today(),n=0;while(days.indexOf(H.parse(d).getDay())<0&&n++<7)d=H.addDays(d,1);return d.replace(/-/g,'');}
  var eve=(P.training.days||[]).map(function(x){return (x+6)%7;});
  if(eve.length)add('gym','Pack the gym bag','FREQ=WEEKLY;BYDAY='+eve.map(function(x){return DAY[x];}).join(','),'blueprint.html',first(eve));
  add('food','Finish today’s food log','FREQ=DAILY','aifood.html');
  add('weigh','Weigh-in','FREQ=WEEKLY;BYDAY='+DAY[P.weighDay],'progress.html',first([P.weighDay]));
  add('week','Weekly score: copy in your steps','FREQ=WEEKLY;BYDAY=SU','progress.html',first([0]));
  var y=H.yearInfo(P);if(y)y.parts.forEach(function(p){if(p.to>=H.today())add('mile',H.partName(P)+' '+p.n+' check-in','','progress.html#check',p.to.replace(/-/g,''));});
  return ['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Health Kick//Reminders//EN','CALSCALE:GREGORIAN'].concat(ev,'END:VCALENDAR').join('\r\n');
}
function panel(el){
  var c=cfg(),on=c.on&&('Notification' in window)&&Notification.permission==='granted';
  el.innerHTML='<button type="button" class="hk-btn '+(on?'hk-secondary':'hk-primary')+'" data-n="toggle" style="width:100%">'+(on?'Turn reminders off':'Turn on reminders')+'</button><p class="note" data-n-msg role="status"></p>'+
    (on?Object.keys(KINDS).map(function(k){return '<div style="display:flex;align-items:center;gap:12px;min-height:54px;border-top:1px solid var(--hk-border)"><input type="checkbox" id="nk-'+k+'" data-k="'+k+'" '+(c.off[k]?'':'checked')+' style="width:22px;height:22px;flex-shrink:0;-webkit-appearance:auto;appearance:auto;accent-color:var(--hk-accent)"><label for="nk-'+k+'" style="flex:1;font-size:14px">'+KINDS[k][0]+'</label><input type="time" data-t="'+k+'" aria-label="'+KINDS[k][0]+' time" value="'+at(k)+'" style="min-height:42px;width:112px;background:var(--hk-surface-2);color:var(--hk-text);border:1px solid var(--hk-border-2);border-radius:var(--hk-r-sm);padding:0 8px;font:500 15px var(--hk-font-body)"></div>';}).join('')+
      '<div class="row"><button type="button" class="hk-btn hk-secondary" data-n="test">Send a test</button><button type="button" class="hk-btn hk-secondary" data-n="cal">Add to calendar</button></div><p class="hint">Android decides when to wake the app, usually once or twice a day, so these can arrive late. Add to calendar gives you the same reminders at the exact time.</p>':
      '<p class="hint">The gym the night before, food at dinner time, your Sunday score, and when blocks and breaks start. Three a day at most, and never overnight.</p>');
  function say(t){var m=el.querySelector('[data-n-msg]');if(m){m.textContent=t;m.style.marginTop=t?'10px':'0';}}
  var MSG={on:'Reminders are on.',basic:'Reminders are on while the app is open. For the rest, use Add to calendar.',install:'Notifications are allowed, but Android only wakes installed apps. In Chrome’s menu choose Add to Home screen, then Install, and turn this on again from there.',blocked:'Notifications are blocked for this app. Hold the app icon, tap App info, then Notifications, and allow them.',unsupported:'This browser can’t show notifications. Open the app in Chrome.'};
  el.onclick=function(e){
    var b=e.target.closest('[data-n]');if(!b)return;var n=b.dataset.n;
    if(n==='toggle'){if(on)turnOff().then(function(){panel(el);});else turnOn().then(function(r){panel(el);el.querySelector('[data-n-msg]').textContent=MSG[r]||'';});}
    if(n==='test')test().catch(function(){say('That didn’t send. Check notifications are allowed for this app.');});
    if(n==='cal'){var a=document.createElement('a');a.href=URL.createObjectURL(new Blob([calendar()],{type:'text/calendar'}));a.download='health-kick-reminders.ics';document.body.appendChild(a);a.click();a.remove();say('Open the downloaded file to add them to your calendar.');}
  };
  el.onchange=function(e){var t=e.target,c2=cfg();if(t.dataset.k){if(t.checked)delete c2.off[t.dataset.k];else c2.off[t.dataset.k]=1;}else if(t.dataset.t&&t.value)c2.at[t.dataset.t]=t.value;else return;save(c2);};
}
window.HKNotify={list:list,sync:sync,panel:panel,turnOn:turnOn,test:test,calendar:calendar,isOn:function(){return !!cfg().on;},cfg:cfg};
if('serviceWorker' in navigator&&(location.protocol==='https:'||location.hostname==='localhost'))navigator.serviceWorker.register('sw.js').catch(function(){});
sync();document.addEventListener('visibilitychange',function(){if(document.hidden)sync();});
/* While the app is still open in the background, it can be on time. */
setInterval(function(){if(document.hidden&&cfg().on&&navigator.serviceWorker&&navigator.serviceWorker.controller)navigator.serviceWorker.controller.postMessage('hk-due');},60000);
})();
