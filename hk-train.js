/* ============================================================
   Health Kick training engine: hk-train.js
   Loaded at the end of blueprint.html. Adds, on top of the existing page:
   splits (PPL, full body, upper/lower, freshest muscles, your own routine),
   gym profiles and equipment, session length, movements to avoid,
   rep-by-rep progression with a reason, warm-up sets, plate maths,
   supersets, tick-to-finish sets, crash-safe sessions, muscle recovery,
   strength levels, lift history, custom exercises and routine import.

   Data: localStorage `hk_train` (settings) and `hk_train_draft` (session in
   progress). Workouts still save to ft6 in the same shape as before.
   ============================================================ */
(function(){
'use strict';
var CFG_KEY='hk_train', DRAFT_KEY='hk_train_draft';
var PPL=['Push A','Pull A','Legs A','Push B','Pull B','Legs B'];
var COMPOUND={flat_press:1,incline_press:1,vertical_press:1,vertical_pull:1,row_heavy:1,row_support:1,squat_pattern:1,quad_press:1,lunge_pattern:1,hinge_pattern:1,hip_extension:1};
var LEG_GROUPS={'Quads':1,'Hams & glutes':1,'Calves':1};
var GROUPS=['Chest','Back','Shoulders','Triceps','Biceps','Quads','Hams & glutes','Calves','Core'];
var EQUIP={barbell:'Barbell + rack',dumbbell:'Dumbbells',cable:'Cables',machine:'Pin machines',plate:'Hammer Strength',smith:'Smith machine',band:'Bands',body:'Bodyweight'};
var SPLITS={ppl:['Push, pull, legs','6 sessions, in rotation'],full:['Full body','3 sessions. Best fit for 3 days a week'],ul:['Upper / lower','4 sessions'],smart:['Freshest muscles','Picks each session from what has recovered'],mine:['My routine','One you pasted in']};
var GOALS={muscle:['Build muscle','Rep ranges as programmed'],strength:['Get stronger','Big lifts at 4 to 6 reps, longer rests'],lean:['Keep muscle, lose fat','3 sets at most, 2 reps left in the tank']};
var AVOID={
  bench:['Barbell bench',function(s,n){return /barbell bench|smith bench/i.test(n);}],
  overhead:['Pressing overhead',function(s){return s==='vertical_press';}],
  elbow:['Overhead triceps, skull crushers',function(s){return s==='triceps_overhead';}],
  curl:['Straight-bar curls',function(s,n){return /ez-bar curl|barbell curl/i.test(n);}],
  squat:['Deep squats and lunges',function(s){return s==='squat_pattern'||s==='lunge_pattern';}],
  hinge:['Deadlifts and heavy hinges',function(s,n){return s==='hinge_pattern'||/barbell row|t-bar/i.test(n);}],
  pullup:['Hanging and pull-ups',function(s,n){return /pull-up|hanging/i.test(n);}]
};
var TEMPLATES={
  full:{
    'Full A':[['squat_pattern',3],['flat_press',3],['vertical_pull',3],['lateral_delt',2],['triceps_pushdown',2]],
    'Full B':[['hinge_pattern',3],['vertical_press',3],['row_support',3],['knee_flexion',2],['biceps_neutral',2]],
    'Full C':[['lunge_pattern',3],['incline_press',3],['row_heavy',3],['lateral_delt',2],['calf',3]]},
  ul:{
    'Upper A':[['flat_press',3],['row_heavy',3],['vertical_press',3],['vertical_pull',3],['triceps_pushdown',2],['biceps_neutral',2]],
    'Lower A':[['squat_pattern',4],['hinge_pattern',3],['quad_press',3],['knee_flexion',3],['calf',3]],
    'Upper B':[['incline_press',3],['vertical_pull',3],['chest_fly',2],['row_support',3],['lateral_delt',3],['triceps_overhead',2],['biceps_lengthened',2]],
    'Lower B':[['hinge_pattern',3],['lunge_pattern',3],['hip_extension',3],['knee_extension',2],['calf',3]]}
};
/* How a logged load compares with a barbell for the same movement. Dumbbell
   loads are per hand. Rough on purpose: used for first-time suggestions
   (then cut by 15%) and for strength levels, never for ongoing progression. */
var FACTOR={barbell:1,smith:1.05,plate:0.95,machine:0.95,cable:0.9,dumbbell:0.42,band:1,body:1};
/* One-rep max as a multiple of bodyweight: beginner, novice, intermediate, advanced, elite (men). */
var STANDARDS={
  Chest:{slots:['flat_press'],r:[.5,.75,1.25,1.75,2]},
  Back:{slots:['row_heavy'],r:[.5,.75,1,1.5,1.75]},
  Shoulders:{slots:['vertical_press'],r:[.35,.55,.8,1.05,1.35]},
  Quads:{slots:['squat_pattern'],r:[.75,1.25,1.5,2.25,2.75],only:/^(back|front) squat/i},
  'Hams & glutes':{slots:['hinge_pattern'],r:[1,1.5,2,2.5,3],only:/deadlift/i}
};
var LEVELS=['Starting','Beginner','Novice','Intermediate','Advanced','Elite'];

function read(k){try{return JSON.parse(localStorage.getItem(k)||'null');}catch(e){return null;}}
function write(k,v){try{localStorage.setItem(k,JSON.stringify(v));return true;}catch(e){toast('Phone storage is full. Not saved.');return false;}}
function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});}
function cleanName(s){return String(s||'').replace(/[<>"'`\\&]/g,'').replace(/\s+/g,' ').trim().slice(0,60);}
function $(id){return document.getElementById(id);}
function clone(o){return JSON.parse(JSON.stringify(o));}
function round1(n){return Math.round(n*100)/100;}

function newGym(name){return {name:name,equip:Object.keys(EQUIP),bar:20,plates:[25,20,15,10,5,2.5,1.25],dbStep:2.5};}
var cfg=Object.assign({v:1,split:'ppl',goal:'muscle',minutes:60,gym:0,gyms:[newGym('My gym')],avoid:{},pairs:{},autoPair:false,abs:true,custom:[],routine:[],smart:null},read(CFG_KEY)||{});
if(!cfg.gyms||!cfg.gyms.length)cfg.gyms=[newGym('My gym')];
function gym(){return cfg.gyms[cfg.gym]||cfg.gyms[0];}
if(!cfg.stackSeed){cfg.stackSeed=1;gym().stacks=Object.assign({'machine shoulder press':{w:[39,46,53],add:[2.5,2.5]}},gym().stacks);}
function saveCfg(){cfg.rotation=ROTATION_ORDER.slice();write(CFG_KEY,cfg);}

/* ---------- library ---------- */
[['flat_press','Push-Up',8,20],['vertical_press','Pike Push-Up',6,15],['row_support','Inverted Row',6,15],['row_heavy','Band Row',12,20],
 ['squat_pattern','Bodyweight Squat',15,30],['lunge_pattern','Bodyweight Split Squat',8,20],['hinge_pattern','DB Romanian Deadlift',8,12,2.5],
 ['hinge_pattern','Single-Leg Hip Hinge',10,15],['hip_extension','Single-Leg Glute Bridge',10,20],['knee_flexion','Sliding Leg Curl',6,15],
 ['calf','Single-Leg Calf Raise',10,25],['triceps_pushdown','Diamond Push-Up',6,15],['core','Plank Shoulder Tap',10,20],['core','Reverse Crunch',12,20],
 ['lateral_delt','Band Lateral Raise',12,25],['biceps_neutral','Band Curl',12,25],['vertical_pull','Band Pulldown',12,20]
].forEach(function(a){addToLibrary(a[0],{name:a[1],repLow:a[2],repHigh:a[3],inc:a[4]||0});});
function addToLibrary(slot,o){
  if(!EXERCISE_LIBRARY[slot]||EXERCISE_LIBRARY[slot].some(function(x){return x.name===o.name;}))return;
  EXERCISE_LIBRARY[slot].push(o); if(!SLOT_BY_NAME[o.name])SLOT_BY_NAME[o.name]=slot;
}
cfg.custom.forEach(function(c){addToLibrary(c.slot,c);});
function customOf(name){return cfg.custom.find(function(c){return c.name===name;});}
function equipOf(name){
  var c=customOf(name); if(c)return c.equip;
  if(/^band |band pull/i.test(name))return 'band';
  if(/hammer strength/i.test(name))return 'plate';
  if(/smith/i.test(name))return 'smith';
  if(/push-up|^pull-up|bodyweight|single-leg|inverted row|sliding|plank|hanging|reverse crunch|tibialis|eccentrics/i.test(name))return 'body';
  if(/\bdb\b|dumbbell|goblet|arnold|hammer curl|split squat|lunge|step-up/i.test(name))return 'dumbbell';
  if(/barbell|back squat|front squat|deadlift|good morning|hip thrust|\bt-bar|ez-bar|skull/i.test(name))return 'barbell';
  if(/cable|pulldown|face pull|pushdown|rope/i.test(name))return 'cable';
  return 'machine';
}
function avoided(slot,name){return Object.keys(cfg.avoid).some(function(k){return AVOID[k]&&AVOID[k][1](slot,name);});}
function allowed(slot,name){var e=equipOf(name);return (e==='body'||gym().equip.indexOf(e)>-1)&&!avoided(slot,name);}
function lastUsed(slot){
  var ws=workouts(); for(var i=0;i<ws.length;i++){var e=(ws[i].exercises||[]).find(function(x){return x.slot===slot&&EXERCISE_LIBRARY[slot].some(function(o){return o.name===x.name;})&&allowed(slot,x.name);}); if(e)return e.name;} return null;
}
function choose(slot,used,preferLast){
  var pool=(EXERCISE_LIBRARY[slot]||[]).filter(function(o){return allowed(slot,o.name)&&used.indexOf(o.name)<0;});
  if(!pool.length)return null;
  var last=preferLast&&lastUsed(slot); return pool.find(function(o){return o.name===last;})||pool[0];
}
function build(slot,sets,o){
  var c=!!COMPOUND[slot], heavy=slot==='squat_pattern'||slot==='hinge_pattern';
  return {name:o.name,sets:sets,repLow:o.repLow,repHigh:o.repHigh,rir:c?2:1,rest:heavy?'3 min':c?'2 min':'60 s',inc:o.inc,note:o.note||'',prehab:false,slot:slot};
}

/* ---------- splits ---------- */
function warmFor(name){return /lower|legs/i.test(name)?SESSIONS['Legs A'].warmup:/pull/i.test(name)?SESSIONS['Pull A'].warmup:['3 min bike or row','Band pull-aparts × 15','Bodyweight squats × 10'];}
function define(name,exs,bias){
  SESSIONS[name]={day:'',bias:bias,color:/lower/i.test(name)?'legs-a':/upper/i.test(name)?'push-a':'pull-a',warmup:warmFor(name),exercises:exs};
  SESSION_SLOTS[name]=exs.map(function(e){return [e.name,e.slot];});
}
function applySplit(reset){
  var names=PPL;
  if(TEMPLATES[cfg.split]){
    var t=TEMPLATES[cfg.split]; names=Object.keys(t);
    names.forEach(function(n){define(n,t[n].map(function(x){return build(x[0],x[1],EXERCISE_LIBRARY[x[0]][0]);}),cfg.split==='full'?'Full body':'Upper / lower');});
  }else if(cfg.split==='mine'&&cfg.routine.length){
    names=cfg.routine.map(function(r){define(r.name,clone(r.exercises),'Your routine');return r.name;});
  }else if(cfg.split==='smart'){
    names=['Freshest muscles']; define(names[0],smartPick(),'Based on recovery');
  }else cfg.split='ppl';
  ROTATION_ORDER.splice.apply(ROTATION_ORDER,[0,ROTATION_ORDER.length].concat(names));
  if(reset){var m=getMeta();m.rotationPosition=0;m.swapToday=null;m.skipAt=null;m.todayOverride=null;saveMeta(m);}
  saveCfg();
}
function gameSoon(){
  if(!window.HKPlan||!HKPlan.gameWithin)return null;
  var P=HKPlan.getPlan(); return P&&P.setupDone?HKPlan.gameWithin(P,td(),2):null;
}
function smartPick(){
  var n=workouts().length;
  if(cfg.smart&&cfg.smart.date===td()&&cfg.smart.n===n&&cfg.smart.ex.length)return clone(cfg.smart.ex);
  var rec=recovery(), since={}, ws=workouts();
  Object.keys(SLOT_META).forEach(function(s){
    var w=ws.find(function(w){return (w.exercises||[]).some(function(e){return e.slot===s;});});
    since[s]=w?Math.min(21,daysBetween(w.date,td())):14;
  });
  function best(slots){return slots.slice().sort(function(a,b){return (rec[SLOT_META[b].group].pct+since[b]*3)-(rec[SLOT_META[a].group].pct+since[a]*3);})[0];}
  var picks=[], legs=!gameSoon();
  if(legs)picks.push([best(['squat_pattern','hinge_pattern','lunge_pattern']),3]);
  picks.push([best(['flat_press','incline_press','vertical_press']),3],[best(['vertical_pull','row_heavy','row_support']),3]);
  var small=['lateral_delt','rear_delt','triceps_pushdown','biceps_neutral','chest_fly'].concat(legs?['knee_flexion','calf','knee_extension']:[]);
  for(var i=0;i<3;i++){var b=best(small);picks.push([b,2]);small=small.filter(function(s){return SLOT_META[s].group!==SLOT_META[b].group;});}
  var used=[],ex=[];
  picks.forEach(function(p){var o=choose(p[0],used,true);if(o){used.push(o.name);ex.push(build(p[0],p[1],o));}});
  cfg.smart={date:td(),n:n,ex:ex}; return clone(ex);
}

/* ---------- abs, only when they're due ----------
   Due means none in the last two days and fewer than three times in the last seven.
   Skipping them leaves them due, so they come back next session. */
var CORE=/crunch|knee raise|leg raise|plank|sit-?up|ab wheel|rollout|dead bug|pallof/i;
function isCore(e){return (e.slot||slotOfName(e.name))==='core'||CORE.test(e.name||'');}
function absInfo(){
  var days=[],name=null;
  workouts().forEach(function(w){var e=w.exercises.find(function(x){return isCore(x)&&(x.sets||[]).some(function(y){return y.reps>0;});});if(e){name=name||e.name;if(days.indexOf(w.date)<0)days.push(w.date);}});
  var gap=days.length?daysBetween(days[0],td()):null;
  return {last:days[0]||null,name:name,due:gap===null||gap>=2&&days.filter(function(d){return daysBetween(d,td())<7;}).length<3};
}
function absPick(last){return choose('core',last?[last]:[])||choose('core',[]);}
var _apply=applyOverridesToExercises;
applyOverridesToExercises=function(slot,base){
  var a=cfg.abs&&!base.some(isCore)?absInfo():null, o=a&&a.due?absPick(a.name):null;
  if(o)base=base.concat([Object.assign(build('core',3,o),{abs:true,note:a.last?'Abs are due. Last done '+fd(a.last)+'.':'Abs are due. None logged yet.'})]);
  return _apply(slot,base);
};

/* ---------- shaping a session to goal, gym, time ---------- */
function restSec(ex){return parseRestSeconds(ex.rest)||20;}
function minutesFor(list){
  var s=5*60, ramped={};
  list.forEach(function(ex){
    s+=60+ex.effectiveSets*(40+(ex.ss?restSec(ex)*0.55:restSec(ex)));
    var g=(SLOT_META[ex.slot]||{}).group; if(COMPOUND[ex.slot]&&!ramped[g]){ramped[g]=1;s+=120;}
  });
  return Math.round(s/60);
}
function pairUp(list,name){
  var manual=cfg.pairs[name]||{};
  for(var i=0;i<list.length-1;i++){
    var a=list[i],b=list[i+1]; if(a.ss)continue;
    var auto=cfg.autoPair&&!COMPOUND[a.slot]&&!COMPOUND[b.slot]&&!a.prehab&&!b.prehab&&(SLOT_META[a.slot]||{}).group!==(SLOT_META[b.slot]||{}).group;
    var on=manual[a.name]===undefined?auto:manual[a.name];
    if(on){a.ss='A';b.ss='B';}
  }
}
function trim(list,limit){
  var guard=60;
  function lastWhere(f){for(var i=list.length-1;i>=0;i--)if(f(list[i]))return i;return -1;}
  while(minutesFor(list)>limit+4&&guard--){
    var small=function(e){return !COMPOUND[e.slot]&&!e.prehab&&!e.added&&!e.abs;}, i;
    if((i=lastWhere(function(e){return small(e)&&e.effectiveSets>2;}))>-1)list[i].effectiveSets--;
    else if((i=lastWhere(function(e){return e.abs&&e.effectiveSets>2;}))>-1)list[i].effectiveSets--;   // abs give way before a big lift does
    else if((i=lastWhere(function(e){return COMPOUND[e.slot]&&!e.added&&e.effectiveSets>3;}))>-1)list[i].effectiveSets--;
    else if((i=lastWhere(function(e){return e!==list[0]&&COMPOUND[e.slot]&&!e.added&&e.effectiveSets>2;}))>-1)list[i].effectiveSets--;
    else if(list.length>3&&(i=lastWhere(small))>-1)list.splice(i,1);
    else if(list.length>3&&(i=lastWhere(function(e){return !e.added&&!e.prehab&&!e.abs;}))>-1)list.splice(i,1);
    else break;
  }
}
var _getSets=getSetsForSession;
getSetsForSession=function(name,week){
  if(cfg.split==='smart')define('Freshest muscles',smartPick(),'Based on recovery');
  if(!SESSIONS[name])name=ROTATION_ORDER[0];
  var base=_getSets(name,week), used=base.exercises.map(function(e){return e.name;}), notes=[], game=gameSoon();
  var list=[];
  base.exercises.forEach(function(ex){
    var slot=slotOf(ex), chosen=ex.added||(ex.originalName&&ex.originalName!==ex.name);
    ex=Object.assign({},ex,{slot:slot});
    if(game&&(cfg.split==='full'||cfg.split==='mine')&&!ex.added&&slot&&LEG_GROUPS[SLOT_META[slot].group]){if(notes.indexOf('game')<0)notes.push('game');return;}
    if(!chosen&&!ex.prehab&&slot&&!allowed(slot,ex.name)){
      var why=avoided(slot,ex.name)?'avoid':'gym', o=choose(slot,used,true);
      if(notes.indexOf(why)<0)notes.push(why);
      if(!o)return;
      used.push(o.name); ex=Object.assign(ex,{originalName:ex.name,name:o.name,repLow:o.repLow,repHigh:o.repHigh,inc:o.inc,note:o.note||''});
    }
    if(!ex.prehab&&slot){
      if(cfg.goal==='strength'&&COMPOUND[slot]&&ex.inc>0&&slot!=='lunge_pattern'){ex.repLow=4;ex.repHigh=6;ex.rest='3 min';}
      if(cfg.goal==='lean'){ex.effectiveSets=Math.min(3,ex.effectiveSets);ex.rir=Math.max(2,ex.rir);}
    }
    list.push(ex);
  });
  pairUp(list,name); trim(list,cfg.minutes); list.forEach(function(e){delete e.ss;}); pairUp(list,name);
  if(list.some(function(e){return e.abs;}))notes.push('abs');
  return Object.assign({},base,{exercises:list,isShort:false,notes:notes,minutes:minutesFor(list)});
};
isShortToday=function(){return false;};
expectedSlots=function(name){
  var l=_activeSession&&_activeSessionName===name?_activeSession.exercises:getSetsForSession(name,getWeekNum()).exercises;
  return l.map(slotOf).filter(function(s,i,a){return s&&a.indexOf(s)===i;});
};

/* ---------- progression ---------- */
function workouts(){return (load().workouts||[]).filter(function(w){return w.exercises&&w.date;}).sort(function(a,b){return b.date.localeCompare(a.date)||(b.id||0)-(a.id||0);});}
function e1(w,r){return w*(1+Math.min(r,15)/30*(r>1?1:0));}
function loaded(name){var e=equipOf(name);return e!=='body'&&e!=='band';}
function lastSets(name){
  var k=name.toLowerCase(), ws=workouts();
  for(var i=0;i<ws.length;i++){
    if(ws[i].bpReturn||ws[i].bpDeload)continue;
    var e=ws[i].exercises.find(function(x){return x.name.toLowerCase()===k;}), s=e&&(e.sets||[]).filter(function(x){return x.reps>0&&(x.weight>0||!loaded(name));});
    if(s&&s.length)return {sets:s,date:ws[i].date};
  }
  return null;
}
function stepFor(ex){
  var e=equipOf(ex.name),g=gym();
  if(e==='barbell'||e==='smith'||e==='plate')return Math.max(ex.inc||0,2*Math.min.apply(null,g.plates.length?g.plates:[1.25]));
  if(e==='dumbbell')return g.dbStep||2.5;
  return ex.inc||0;
}
/* Weights a machine can really make: its stack, plus any mix of add-on plates. Saved per gym.
   A short list is carried on in both directions using the same gaps. */
function stackOf(name){var t=gym().stacks;return t&&t[String(name).toLowerCase()]||null;}
function choices(k){
  if(!k)return null; var w=k.w.slice(), sums=[0];
  if(w.length>1&&w.length<6){var a=w[1]-w[0],b=w[w.length-1]-w[w.length-2],x;for(x=w[0]-a;x>0.5;x-=a)w.unshift(round1(x));for(x=0;x<8;x++)w.push(round1(w[w.length-1]+b));}
  (k.add||[]).forEach(function(p){sums=sums.concat(sums.map(function(y){return y+p;}));});
  var o={}; w.forEach(function(x){sums.forEach(function(y){o[round1(x+y)]=1;});});
  return Object.keys(o).map(Number).sort(function(x,y){return x-y;});
}
function atMost(c,w){var r=c[0];c.forEach(function(x){if(x<=w+0.01)r=x;});return r;}
function above(c,w){return c.filter(function(x){return x>w+0.01;})[0]||w;}
function below(c,w){var l=c.filter(function(x){return x<w-0.01;});return l.length?l[l.length-1]:w;}
/* The next weight up you can load. */
function stepUp(ex,w){
  var c=choices(stackOf(ex.name)); if(c)return above(c,w);
  var j=w+stepFor(ex); if(equipOf(ex.name)==='barbell'){var on=snap(j,2*Math.min.apply(null,gym().plates),ex.name);if(on>w)j=on;} return round1(j);
}
function snap(w,step,name){
  var c=choices(stackOf(name)); if(c)return atMost(c,w);
  if(!step)return Math.round(w*2)/2;
  var base=equipOf(name)==='barbell'?gym().bar:0;
  return round1(Math.max(base,base+Math.floor((w-base)/step+0.001)*step));
}
function fill(n,v){var a=[];for(var i=0;i<n;i++)a.push(v);return a;}
/* Next prescription for one exercise: {weight, reps[], reason, why} */
function next(ex,week){
  var n=ex.effectiveSets||ex.sets||3, lo=ex.repLow, hi=ex.repHigh, step=stepFor(ex), L=lastSets(ex.name), C=choices(stackOf(ex.name));
  var easing=_progress(ex.name,ex,week);
  if(easing&&(easing.reason==='return'||easing.reason==='deload'))
    return {weight:C&&easing.weight?atMost(C,easing.weight):easing.weight,reps:fill(n,lo),reason:easing.reason,lastWeight:easing.lastWeight,why:easing.reason==='return'?'You have had a break, so this eases you back in at a lighter weight.':'Deload week: about 80% of your last weight and half the sets.'};
  if(!L){
    var h=(loadWeights()[ex.name.toLowerCase()]||[]).filter(function(x){return !x.carriedFrom&&!x.rtn;}).pop();
    if(h&&h.weight)L={sets:[{weight:h.weight,reps:h.reps||lo}],date:h.date};
  }
  if(!L)return firstTime(ex,n,lo,hi,step);
  var W=Math.max.apply(null,L.sets.map(function(s){return s.weight||0;})), work=L.sets.filter(function(s){return (s.weight||0)===W;});
  var reps=work.map(function(s){return s.reps;}), low=Math.min.apply(null,reps), did=(W?W+'kg':'Bodyweight')+' for '+reps.join(', ')+' on '+fd(L.date);
  var easy=work.every(function(s){return s.rating==='easy';}), missed=reps.filter(function(r){return r<lo-1;}).length;   // one rep under is part of settling in at a new weight
  var out={lastWeight:W,weight:W};
  if(C&&W)step=round1(stepUp(ex,W)-W);
  if(!W||!step){
    out.reps=fill(n,low).map(function(r,i){return Math.max(lo,Math.min(40,(reps[i]||r)+1));});
    out.reason='ladder'; out.why='Last time: '+did+'. Add one rep to each set.'; return out;
  }
  if(missed>reps.length/2){
    var fit=snap(e1(W,low)/(1+(lo+1)/30),step,ex.name), dn=C?below(C,W):W-step, nw=lo-low>=3?Math.min(dn,fit):dn;
    out.weight=round1(Math.max(equipOf(ex.name)==='barbell'?gym().bar:0,nw)); out.reps=fill(n,lo);
    out.reason='drop'; out.why='Last time: '+did+'. Most sets were two or more reps short of '+lo+', so the weight comes down a step.'; return out;
  }
  var big=step/W>0.1, top=hi+(big?2:0);
  if(low>=top||(easy&&low>=lo&&(!big||low>=hi))){
    var est=e1(W,low), jump=stepUp(ex,W);
    if(low>hi+2||easy){var want=snap(Math.min(W*1.1,est/(1+hi/30)),step,ex.name);if(want>jump)jump=want;}
    out.weight=round1(jump); var pr=Math.max(lo,Math.min(hi,Math.floor(30*(est/jump-1)))); out.reps=fill(n,pr);
    out.reason='progress'; out.why='Last time: '+did+'. '+(low>=top?'Every set reached '+top:'You marked it too light')+', so the weight goes up and the reps start lower again.'; return out;
  }
  var t=[];for(var i=0;i<n;i++)t.push(Math.max(lo,Math.min(top,reps[i]===undefined?low:reps[i])));
  var adds=low<lo?0:2; while(adds--){var m=Math.min.apply(null,t); if(m<top)t[t.indexOf(m)]++;}
  out.reps=t; out.reason='ladder'; if(C&&atMost(C,W)!==W)out.weight=atMost(C,W);   // logged at a weight this machine can't make
  out.why='Last time: '+did+'. '+(out.weight===W?'Same weight':'Your machine makes '+out.weight+'kg, so use that')+(low<lo?'. Stay here until you get '+lo+' on every set. ':', two more reps in total. ')+'The weight goes up once every set reaches '+top+(big?' (a bit past the range, because the next weight up is a big jump)':'')+'.';
  return out;
}
function firstTime(ex,n,lo,hi,step){
  var out={weight:'',reps:fill(n,lo),reason:'new',why:'First time doing this. Pick a weight you could lift for about '+(lo+3)+' reps, and the app takes over from there.'}, slot=slotOf(ex);
  if(!step||!slot)return out;
  /* small single-joint lifts are logged per hand either way, so barely convert them */
  var conv=function(n){return COMPOUND[slot]?FACTOR[equipOf(n)]:equipOf(n)==='dumbbell'?.8:1;}, f=conv(ex.name), found=null;
  workouts().some(function(w){
    if(daysBetween(w.date,td())>150)return true;
    var e=w.exercises.find(function(x){return x.slot===slot&&x.name!==ex.name&&FACTOR[equipOf(x.name)]&&(x.sets||[]).some(function(s){return s.weight>0&&s.reps>0;});});
    if(!e)return false;
    found={name:e.name,one:Math.max.apply(null,e.sets.map(function(s){return s.weight?e1(s.weight,s.reps):0;}))/conv(e.name)}; return true;
  });
  if(!found)return out;
  var w=snap(found.one*f*0.85/(1+(lo+2)/30),step,ex.name); if(!(w>0))return out;
  out.weight=w; out.reason='estimate'; out.why='First time doing this. The starting weight is a cautious guess from your '+found.name+(equipOf(ex.name)==='dumbbell'?', per dumbbell':'')+'. Change it if it feels wrong.'; return out;
}
var _progress=getProgressionWeight;
getProgressionWeight=function(name,ex,week){var p=next(Object.assign({},ex,{name:name}),week);return p.reason==='new'?null:p;};
seedSwapWeight=function(){};
var TAGS={progress:['prog','Up'],ladder:['prog','More reps'],hold:['new','Match it'],drop:['toohard','Lighter'],deload:['new','Deload'],return:['new','Easing back'],estimate:['new','Estimate, test it first'],new:['new','First time']};
function tag(ex,i){
  var p=next(ex,getWeekNum()), t=TAGS[p.reason], w=p.weight===''?'':p.weight?p.weight+'kg × ':'';
  return '<button type="button" class="ex-weight-tag hkx-tag '+t[0]+'" onclick="event.stopPropagation();HKTrain.why('+i+')">'+w+(p.weight===''?'':p.reps.join(', '))+' <span class="ex-weight-sub">'+t[1]+' · why?</span></button>';
}
/* What it takes to earn the next weight. */
function goalLine(ex,p){
  if(!p.weight||p.reason==='deload'||p.reason==='return')return ''; var up=stepUp(ex,p.weight); if(!(up>p.weight))return '';
  return 'Hit '+(ex.repHigh+((up-p.weight)/p.weight>0.1?2:0))+' on every set and you go up to '+up+'kg';
}
weightTagHtml=function(last,prog,ex,i){return tag(ex,i);};
function warmups(ex,list,idx){
  if(!COMPOUND[ex.slot])return [];
  var p=next(ex,getWeekNum()), e=equipOf(ex.name), w=p.weight; if(!w||e==='body'||e==='band')return [];
  var g=SLOT_META[ex.slot].group, first=!list.slice(0,idx).some(function(x){return COMPOUND[x.slot]&&SLOT_META[x.slot].group===g;});
  var step=stepFor(ex), out=[];
  (first?[[.4,8],[.6,5],[.8,3]]:[[.6,6]]).forEach(function(s){var x=snap(w*s[0],step,ex.name);if(x>0&&x<w&&!out.some(function(o){return o[0]===x;}))out.push([x,s[1]]);});
  return out;
}
function plates(w,name){
  var e=equipOf(name), base=e==='barbell'?gym().bar:0; if(e!=='barbell'&&e!=='plate'&&e!=='smith')return '';
  var side=(w-base)/2; if(!(w>0))return ''; if(side<0)return 'Lighter than the '+base+'kg bar'; if(side===0)return 'Empty bar';
  var out=[]; gym().plates.slice().sort(function(a,b){return b-a;}).forEach(function(p){while(side>=p-1e-6){out.push(p);side=round1(side-p);}});
  return 'Each side: '+out.join(' + ')+(side>0.01?' ('+side+'kg short)':'');
}

/* ---------- recovery ---------- */
var SECONDARY={flat_press:['Triceps','Shoulders'],incline_press:['Triceps','Shoulders'],vertical_press:['Triceps'],vertical_pull:['Biceps'],row_heavy:['Biceps'],row_support:['Biceps'],squat_pattern:['Hams & glutes'],lunge_pattern:['Hams & glutes'],hinge_pattern:['Back']};
function recovery(){
  var now=Date.now(), s=load(), r={}; GROUPS.forEach(function(g){r[g]={tired:0,last:null};});
  function hit(g,sets,t,date){
    if(!r[g])return; var h=(now-t)/36e5, full=48+(sets>8?24:0);
    r[g].tired+=Math.min(95,sets*10)*Math.max(0,1-Math.max(0,h)/full); if(!r[g].last||date>r[g].last)r[g].last=date;
  }
  function at(o){var noon=new Date(o.date+'T18:00:00').getTime();return o.id>1e12&&Math.abs(o.id-noon)<30*36e5?o.id:noon;}
  (s.workouts||[]).forEach(function(w){
    if(!w.date||daysBetween(w.date,td())>4)return; var sum={}, t=at(w);
    (w.exercises||[]).forEach(function(e){
      var sl=e.slot||slotOfName(e.name); if(!sl||!SLOT_META[sl])return;
      var n=(e.sets||[]).reduce(function(a,x){return a+(x.rating==='hard'?1.2:x.rating==='easy'?.8:1);},0), g=SLOT_META[sl].group;
      sum[g]=(sum[g]||0)+n; (SECONDARY[sl]||[]).forEach(function(x){sum[x]=(sum[x]||0)+n*.4;});
    });
    Object.keys(sum).forEach(function(g){hit(g,sum[g],t,w.date);});
  });
  var LOAD={Easy:4,Moderate:6,Hard:8,'Max Effort':10};
  (s.sports||[]).forEach(function(x){if(x.date&&daysBetween(x.date,td())<=4&&/football|soccer|five-a-side|futsal/i.test(x.sport||''))['Quads','Hams & glutes','Calves'].forEach(function(g){hit(g,LOAD[x.intensity]||6,at(x),x.date);});});
  (s.cardio||[]).forEach(function(x){if(x.date&&daysBetween(x.date,td())<=4&&/run|hiit|jump/i.test(x.type||''))['Quads','Hams & glutes','Calves'].forEach(function(g){hit(g,Math.min(8,(x.duration||20)/(/hiit/i.test(x.type)?4:9)),at(x),x.date);});});
  GROUPS.forEach(function(g){r[g].pct=Math.round(100-Math.min(100,r[g].tired));});
  return r;
}

/* ---------- strength levels, history, XP ---------- */
function strength(){
  var s=load(), bw=(s.bodyweight||[]).slice().sort(function(a,b){return b.date.localeCompare(a.date);})[0]; if(!bw||!bw.weight)return {need:'bodyweight',rows:[]};
  var P=window.HKPlan&&HKPlan.getPlan(), k=P&&P.sex==='f'?.68:1, rows=[];
  Object.keys(STANDARDS).forEach(function(g){
    var S=STANDARDS[g], best=null;
    workouts().forEach(function(w){if(daysBetween(w.date,td())>90)return;w.exercises.forEach(function(e){
      if(S.slots.indexOf(e.slot||slotOfName(e.name))<0||(S.only&&(!S.only.test(e.name))))return;
      var q=equipOf(e.name); if(q==='body'||q==='band')return;
      (e.sets||[]).forEach(function(x){if(!x.weight||!x.reps)return;var v=e1(x.weight,x.reps)/FACTOR[q];if(!best||v>best.v)best={v:v,name:e.name,est:q!=='barbell',one:Math.round(e1(x.weight,x.reps))};});
    });});
    if(!best)return;
    var ratio=best.v/bw.weight/k, pts=[0].concat(S.r), i=1; while(i<pts.length&&ratio>=pts[i])i++;
    var score=i>=pts.length?100:Math.round(20*(i-1+(ratio-pts[i-1])/(pts[i]-pts[i-1])));
    rows.push({group:g,score:score,level:LEVELS[Math.min(5,i-1)],name:best.name,one:best.one,est:best.est});
  });
  return {rows:rows,score:rows.length?Math.round(rows.reduce(function(a,r){return a+r.score;},0)/rows.length):null};
}
/* The recap compares this before and after saving. Best of 90 days, so a machine swap can't read as lost strength. */
bpStrengthScore=function(){var r=strength();return r.score==null?null:r.score;};
function lifts(){
  var m={}; workouts().slice().reverse().forEach(function(w){w.exercises.forEach(function(e){
    var b=null;(e.sets||[]).forEach(function(s){if(s.weight&&s.reps){var v=e1(s.weight,s.reps);if(!b||v>b.v)b={v:v,w:s.weight,r:s.reps};}});
    if(b)(m[e.name]=m[e.name]||[]).push(Object.assign(b,{date:w.date}));
  });}); return m;
}
function xp(L){
  var x=workouts().filter(function(w){return w.type==='strength'||w.bpSession;}).length*100, prs=0;
  Object.keys(L).forEach(function(n){var top=0;L[n].forEach(function(p,i){if(p.v>top+.01){if(i)prs++;top=p.v;}});});
  x+=prs*25; return {xp:x,level:Math.floor(x/500)+1,into:x%500,prs:prs};
}
function chart(pts){
  pts=pts.slice(-16); if(pts.length<2)return '<div class="hkx-s">One more session and you will see a trend here.</div>';
  var W=320,H=96,lo=Math.min.apply(null,pts.map(function(p){return p.v;})),hi=Math.max.apply(null,pts.map(function(p){return p.v;})),pad=(hi-lo)*.15||2;lo-=pad;hi+=pad;
  var X=function(i){return 6+i*(W-12)/(pts.length-1);},Y=function(v){return 6+(hi-v)/(hi-lo)*(H-12);};
  return '<svg viewBox="0 0 '+W+' '+H+'" width="100%" role="img" aria-label="Estimated one-rep max over time"><path d="'+pts.map(function(p,i){return (i?'L':'M')+X(i).toFixed(1)+','+Y(p.v).toFixed(1);}).join('')+'" fill="none" stroke="var(--accent)" stroke-width="2.5" stroke-linejoin="round"/><circle cx="'+X(pts.length-1)+'" cy="'+Y(pts[pts.length-1].v)+'" r="4" fill="var(--accent)"/></svg><div class="hkx-row hkx-s"><span>'+fd(pts[0].date)+'</span><span>'+fd(pts[pts.length-1].date)+'</span></div>';
}
var _lift=null;
function progressHtml(){
  var rec=recovery(), S=strength(), L=lifts(), X=xp(L), names=Object.keys(L).sort(function(a,b){return L[b].length-L[a].length;});
  if(!_lift||!L[_lift])_lift=names[0];
  var h='<div class="sec">Muscle recovery</div><div class="hkx-card">'+GROUPS.map(function(g){var p=rec[g].pct;return '<div class="hkx-bar"><span>'+g+'</span><i><b style="width:'+p+'%;background:'+(p>=80?'var(--accent)':p>=50?'var(--orange)':'var(--hk-danger)')+'"></b></i><em>'+(p>=100?'Ready':p+'%')+'</em></div>';}).join('')+'<div class="hkx-s">An estimate from sets, effort and days since, including football and runs.</div></div>';
  h+='<div class="sec">Strength level</div><div class="hkx-card">'+(S.need?'<div class="hkx-s">Log your bodyweight to see this.</div>':!S.rows.length?'<div class="hkx-s">Log a bench or chest press, row, shoulder press, squat or deadlift to see this.</div>':
    '<div class="hkx-big">'+S.score+'<small>/100</small></div>'+S.rows.map(function(r){return '<div class="hkx-row hkx-line"><span>'+r.group+'<br><small>'+esc(r.name)+', about '+r.one+'kg for 1'+(r.est?' · converted':'')+'</small></span><b>'+r.level+' · '+r.score+'</b></div>';}).join('')+'<div class="hkx-s">Against typical one-rep maxes for your bodyweight, last 90 days. Machine and dumbbell lifts are converted, so treat those as rough.</div>')+'</div>';
  if(_lift){var b=L[_lift].reduce(function(a,p){return p.v>a.v?p:a;});
    h+='<div class="sec">Lift history</div><div class="hkx-card"><select class="hkx-in" aria-label="Exercise" onchange="HKTrain.lift(this.value)">'+names.map(function(n){return '<option'+(n===_lift?' selected':'')+'>'+esc(n)+'</option>';}).join('')+'</select><div class="hkx-row" style="margin:10px 0"><span class="hkx-s">Best: '+b.w+'kg × '+b.r+', '+fd(b.date)+'</span><b>'+Math.round(b.v)+'kg est. max</b></div>'+chart(L[_lift])+'</div>';}
  h+='<div class="sec">Level '+X.level+'</div><div class="hkx-card"><div class="hkx-bar" style="padding:0"><i style="margin:0"><b style="width:'+X.into/5+'%;background:var(--accent)"></b></i></div><div class="hkx-s">'+(500-X.into)+' points to level '+(X.level+1)+'. Sessions earn 100, records earn 25. Records so far: '+X.prs+'.</div></div>';
  return h;
}

/* ---------- hard blocks: the first week of a break is the deload ---------- */
function plan(){var P=window.HKPlan&&HKPlan.getPlan();return P&&P.setupDone?P:null;}
function info(){var P=plan();return P&&HKPlan.blockInfo?HKPlan.blockInfo(P):null;}
var _deload=isDeloadWeek;
isDeloadWeek=function(w){var P=plan();if(P&&P.cycle&&P.cycle.on){var i=info();return !!(i&&i.type==='break'&&i.day<=7);}return w%7===0||_deload(w);};

/* ---------- sprints ----------
   One session a week. Moves on only when a session is done, repeats after a Hard
   one, and steps back after a gap, because hamstrings are what goes first. */
var SPRINTS=[
  ['8 × 40m at about 70%',['8 × 40m, relaxed and tall','Walk back, then rest 1 minute']],
  ['6 × 20m at 80%, 4 × 40m at 70%',['6 × 20m building to 80%','4 × 40m at 70%','Walk back, then rest 90 seconds']],
  ['8 × 20m at 85%',['8 × 20m from a standing start','Rest 90 seconds']],
  ['6 × 30m at 90%',['6 × 30m from a rolling start','Rest 2 minutes']],
  ['6 × 20m at 95%, 4 × 40m at 85%',['6 × 20m hard from a standing start','4 × 40m at 85%','Rest 2 minutes']],
  ['8 shuttles, 4 × 30m at 90%',['8 × 10m out and 10m back, sharp turns, both feet','4 × 30m at 90%','Rest 90 seconds']],
  ['2 sets of 5 × 30m at 90%',['5 × 30m with 20 seconds between','Rest 3 minutes, then do it again']],
  ['3 sets of 5 × 30m at 90%',['5 × 30m with 20 seconds between','Three sets, 3 minutes between them']]
];
var EASY=['Easy strides: 6 × 40m at 65%',['6 × 40m, relaxed','Walk back between each']], SEASON=['6 × 20m at 90%',['6 × 20m from a standing start','Rest 2 minutes. Short and sharp, then stop']];
function sprintNow(){
  var log=(load().cardio||[]).filter(function(c){return c.sprintStep;}).sort(function(a,b){return b.date.localeCompare(a.date)||b.id-a.id;}), l=log[0], step=l?Math.min(SPRINTS.length,l.sprintStep+(l.feel==='hard'?0:1)):1;
  /* breaks still have easy strides in them, so only a real gap steps back */
  var any=(load().cardio||[]).filter(function(c){return c.sprintStep||c.sprintEasy;}).map(function(c){return c.date;}).sort().pop(), gap=any?daysBetween(any,td()):0, back=l&&gap>14; if(back)step=Math.max(1,step-(gap>28?3:2));
  var P=plan(), i=info(), kind=i&&i.type==='break'?'easy':P&&P.season.mode==='in'?'season':'build', s=kind==='easy'?EASY:kind==='season'?SEASON:SPRINTS[step-1];
  return {kind:kind,step:step,title:s[0],lines:s[1],back:back,wk:P?HKPlan.week(P,load()):null};
}
function sprintCard(){
  var n=sprintNow(), g=n.wk&&n.wk.goal?n.wk.goal.sprint:1, d=n.wk?n.wk.done.sprint:0; if(!g)return '';
  return '<button type="button" class="hkx-setup" onclick="HKTrain.sprints()"><span>Sprints: '+(d>=g?'done this week':esc(n.title))+(n.kind==='build'&&d<g?'<br><small style="font-weight:400;color:var(--text2)">Session '+n.step+' of '+SPRINTS.length+'</small>':'')+'</span><b>Open</b></button>';
}
function sprintSheet(){
  var n=sprintNow(), rec=recovery(), warn=gameSoon()?'You have a game within two days, so leave this until after it.':Math.min(rec['Hams & glutes'].pct,rec.Quads.pct)<60?'Your legs are still recovering. Tomorrow or later would be better.':'';
  sheet('Sprints',(warn?'<p style="color:var(--orange)">'+warn+'</p>':'')+'<p><b>'+esc(n.title)+'</b>'+(n.back?'<br>It’s been over two weeks, so this steps back a little.':'')+'</p><h4>Warm up, 10 minutes</h4><p>5 minutes easy jog. Leg swings, high knees and skips. Then 3 × 40m at 50%, 60% and 70%.</p><h4>Session</h4><p>'+n.lines.map(esc).join('<br>')+'</p><p class="hkx-s">Use grass and football boots or runners. Stop straight away if a hamstring or calf grabs. Percentages are how fast it feels, not a measured speed.</p><h4>Log it</h4><label class="hkx-lab">Minutes, including warm-up<input class="hkx-in" id="sp-m" inputmode="numeric" value="25"></label><p class="hkx-s">How did it feel?</p><div class="hkx-3">'+[['easy','Easy'],['right','Right'],['hard','Hard']].map(function(f){return '<button type="button" class="hkx-btn" onclick="HKTrain.logSprint(\''+f[0]+'\')">'+f[1]+'</button>';}).join('')+'</div>');
}

/* ---------- treadmill: one form, from a session, the summary or the Train page ----------
   Saves to the cardio log, and adds the steps to this week's total unless the phone counted them. */
var PACE={slow:['Easy walk',100,3],brisk:['Brisk walk',115,4.3],jog:['Jog',155,7],run:['Run',165,9.5]};
$('cardio-overlay').style.zIndex=205;
$('cardio-dur').parentNode.insertAdjacentHTML('afterend','<div id="tm-extra"><label class="hkx-lab">Pace<select class="hkx-in" id="tm-p">'+Object.keys(PACE).map(function(k){return '<option value="'+k+'"'+(k==='brisk'?' selected':'')+'>'+PACE[k][0]+'</option>';}).join('')+'</select></label><label class="hkx-lab">Steps, if the treadmill shows them<input class="hkx-in" id="tm-s" inputmode="numeric" placeholder="optional"></label><label style="display:flex;gap:10px;align-items:center;font-size:13px;min-height:48px;color:var(--text)"><input id="tm-k" type="checkbox" style="width:22px;height:22px;flex-shrink:0;accent-color:var(--accent)">My phone was in my pocket, so it already counted these</label><p class="hkx-s" id="tm-n" style="margin-bottom:14px"></p></div>');
function tmSteps(){return Math.min(60000,parseInt(String($('tm-s').value).replace(/[^\d]/g,''),10)||Math.round(Math.min(300,parseInt($('cardio-dur').value,10)||0)*PACE[$('tm-p').value][1]/10)*10);}
function tmNote(){var n=tmSteps();$('tm-extra').style.display=_cardioType==='Treadmill'?'block':'none';$('tm-n').textContent=!n?'':$('tm-k').checked?'No steps added.':'Adds about '+n.toLocaleString()+' steps to this week.';}
['cardio-dur','tm-p','tm-s','tm-k'].forEach(function(id){$(id).addEventListener('input',tmNote);$(id).addEventListener('change',tmNote);});
var _open=openCardioModal, _pick=selectCardioType, _saveC=saveCardioExtra;
openCardioModal=function(){_open();$('tm-s').value='';$('tm-k').checked=false;tmNote();};
selectCardioType=function(t){_pick(t);tmNote();};
saveCardioExtra=function(){
  if(_cardioType!=='Treadmill'){_saveC();return;}
  var n=tmSteps(), pc=PACE[$('tm-p').value], m=Math.min(300,parseInt($('cardio-dur').value,10)||0); if(!m&&n)m=Math.round(n/pc[1]); if(!m){toast('Enter the minutes');return;}
  var s=load(), bw=(s.bodyweight||[]).slice().sort(function(a,b){return b.date.localeCompare(a.date);})[0], id=Date.now(), add=!$('tm-k').checked&&s.plan;
  s.cardio=s.cardio||[]; s.cardio.unshift({id:id,type:pc[1]>120?'Running':'Walking',zone:'z2',date:td(),duration:m,distance:0,hr:0,calories:Math.round(pc[2]*((bw&&bw.weight)||75)*m/60),notes:'Treadmill, '+pc[0].toLowerCase()});
  if(add){var g=s.plan.goals=s.plan.goals||{},w=window.HKPlan.mondayOf(td());g.tread=g.tread||{};(g.tread[w]=g.tread[w]||[]).push({id:id,date:td(),steps:n});}
  save(s); closeCardioModal(); toast(add?n.toLocaleString()+' steps added':'Treadmill logged'); if(window.HKFx)HKFx.check(); if($('view-log').style.display!=='flex')renderToday();
};
$('sum-progressions').insertAdjacentHTML('afterend','<button type="button" class="cardio-ex-btn" style="width:100%;margin:0 0 12px;min-height:46px" onclick="openCardioModal()">+ Add treadmill</button>');
function stepCard(){
  var P=plan(), w=P&&HKPlan.week(P,load()); return '<button type="button" class="hkx-setup" onclick="openCardioModal()"><span>Treadmill'+(w&&w.goal&&w.goal.steps?'<br><small style="font-weight:400;color:var(--text2)">'+w.done.steps.toLocaleString()+' of '+w.goal.steps.toLocaleString()+' steps this week</small>':'')+'</span><b>Add</b></button>';
}

/* ---------- the live session ---------- */
var live=null, lock=null;
function saveDraft(){if(live)write(DRAFT_KEY,live);}
function draft(){var d=read(DRAFT_KEY);if(d&&d.date!==td()){localStorage.removeItem(DRAFT_KEY);return null;}return d;}
function dropDraft(){live=null;localStorage.removeItem(DRAFT_KEY);}
function stateFor(ex){
  var st=live.ex[ex.name]; if(st)return st;
  var p=next(ex,_activeWeek); st={sets:[],skip:false,prescribed:p.weight};
  for(var i=0;i<ex.effectiveSets;i++)st.sets.push({w:p.weight===''?'':p.weight,r:p.reps[i]||p.reps[p.reps.length-1],rate:'',done:false});
  return live.ex[ex.name]=st;
}
function doneCount(){return !live?0:Object.keys(live.ex).reduce(function(a,k){return a+live.ex[k].sets.filter(function(s){return s.done;}).length;},0);}
function keepAwake(on){
  try{if(on&&navigator.wakeLock)navigator.wakeLock.request('screen').then(function(l){lock=l;},function(){});else if(!on&&lock){lock.release();lock=null;}}catch(e){}
}
document.addEventListener('visibilitychange',function(){if(!document.hidden&&live&&$('view-log').style.display==='flex')keepAwake(true);});
var _start=startLogging;
startLogging=function(name,week){
  var d=draft();
  if(d&&d.name!==name&&countDone(d)&&!confirm('Discard your unfinished '+d.name+' session?'))return;
  live=d&&d.name===name?d:{date:td(),name:name,start:Date.now(),ex:{}};
  _start(name,week); _sessionStart=live.start; saveDraft(); keepAwake(true); $('log-scroll').scrollTop=0;
};
function countDone(d){return Object.keys(d.ex||{}).reduce(function(a,k){return a+d.ex[k].sets.filter(function(s){return s.done;}).length;},0);}
renderSessionExerciseList=function(){
  var list=_activeSession.exercises, box=$('log-exercises'); if(!live)live={date:td(),name:_activeSessionName,start:Date.now(),ex:{}};
  _currentRating={};
  box.innerHTML=list.map(function(ex,ei){
    var st=stateFor(ex), wu=warmups(ex,list,ei); ex.effectiveSets=st.sets.length;
    var link=(customOf(ex.name)||{}).link||'https://www.youtube.com/results?search_query='+encodeURIComponent('how to '+ex.name+' form');
    var rows=st.sets.map(function(s,i){
      _currentRating[ei+'-'+i]=s.rate==='easy'?'easy':'right';
      return '<div class="hkx-set'+(s.done?' done':'')+'" id="set-'+ei+'-'+i+'"><span class="set-num-cell">'+(i+1)+'</span>'+
        '<input class="set-inp" type="number" step="0.25" min="0" inputmode="decimal" aria-label="Set '+(i+1)+' weight in kg" placeholder="kg" id="w-'+ei+'-'+i+'" value="'+s.w+'" oninput="HKTrain.edit('+ei+','+i+')">'+
        '<input class="set-inp" type="number" min="0" inputmode="numeric" aria-label="Set '+(i+1)+' reps" placeholder="reps" id="r-'+ei+'-'+i+'" value="'+s.r+'" oninput="HKTrain.edit('+ei+','+i+')">'+
        '<button type="button" class="hkx-tick" aria-pressed="'+s.done+'" aria-label="Set '+(i+1)+' done" onclick="HKTrain.tick('+ei+','+i+')">✓</button>'+
        '</div>';
    }).join('');
    var pl=plates(parseFloat(st.sets[0]&&st.sets[0].w)||0,ex.name);
    return '<div class="log-ex'+(ex.ss?' hkx-ss'+ex.ss:'')+'" id="logex-'+ei+'"'+(st.skip?' data-skipped="true"':'')+'>'+
      (ex.ss==='A'?'<div class="hkx-sslabel">Superset with '+esc(list[ei+1]?list[ei+1].name:'')+'. No rest between.</div>':'')+
      '<div class="log-ex-hdr"><div style="min-width:0"><div class="hkx-slot">'+esc(slotLabel(ex))+(ex.prehab?' · rehab':'')+'</div><div class="log-ex-name">'+esc(ex.name)+'</div>'+
      '<div class="log-ex-target">'+ex.repLow+(ex.repLow!==ex.repHigh?'–'+ex.repHigh:'')+' reps, '+ex.rir+' left in the tank</div>'+
      (ex.note?'<div class="ex-note">'+esc(ex.note)+'</div>':'')+'<div style="margin-top:6px">'+tag(ex,ei)+'</div>'+(st.skip?'':'<div class="hkx-goal">'+goalLine(ex,next(ex,_activeWeek))+'</div>')+'</div></div>'+
      (st.skip?'<button type="button" class="hkx-link" onclick="HKTrain.unskip('+ei+')">Skipped. Bring it back</button>':
      (wu.length?'<div class="hkx-warm">Warm up: '+wu.map(function(x){return x[0]+'kg × '+x[1];}).join(', ')+'</div>':'')+
      '<div class="hkx-warm" id="pl-'+ei+'">'+pl+'</div>'+rows+
      '<div class="hkx-acts"><button type="button" onclick="HKTrain.addSet('+ei+',1)">+ Set</button><button type="button" onclick="HKTrain.addSet('+ei+',-1)">− Set</button><button type="button" onclick="openSwapModal('+ei+',true)">Swap</button>'+
      (ei<list.length-1&&ex.ss!=='B'?'<button type="button" onclick="HKTrain.pair('+ei+')">'+(ex.ss==='A'?'Unpair':'Superset')+'</button>':'')+
      (loaded(ex.name)?'<button type="button" onclick="HKTrain.light('+ei+')">Too light</button>':'')+(/machine|cable/.test(equipOf(ex.name))?'<button type="button" onclick="HKTrain.stack('+ei+')">Machine weights</button>':'')+
      '<button type="button" onclick="skipExercise('+ei+')">Skip</button><a href="'+esc(link)+'" target="_blank" rel="noopener">How to</a></div>')+'</div>';
  }).join('')+'<button class="extra-ex-btn" onclick="openExtraModal()">+ Extra</button><button class="cardio-ex-btn" onclick="openCardioModal()">+ Cardio finisher</button>'+(list.some(isCore)?'':'<button class="cardio-ex-btn" onclick="HKTrain.abs()">+ Abs finisher</button>')+'<button class="add-ex-btn" onclick="openAddModal(true)">+ Add an exercise</button>';
  count(); saveDraft();
};
function count(){
  var all=0,d=0; _activeSession.exercises.forEach(function(ex){var s=live.ex[ex.name];if(s&&!s.skip){all+=s.sets.length;d+=s.sets.filter(function(x){return x.done;}).length;}});
  $('log-subtitle').textContent=d+' of '+all+' sets done';
}
snapshotSessionInputs=function(){return {};};
restoreSessionInputs=function(){};
function setOf(ei,i){return live.ex[_activeSession.exercises[ei].name].sets[i];}
setRating=function(){};
function mark(ei,i,on){
  var ex=_activeSession.exercises[ei], s=setOf(ei,i), row=$('set-'+ei+'-'+i);
  if(on&&!(parseInt(s.r,10)>0)){toast('Add your reps first');return;}
  if(on&&loaded(ex.name)&&!(parseFloat(s.w)>0)){toast('Add the weight first');var wi=$('w-'+ei+'-'+i);if(wi)wi.focus();return;}
  s.done=on; if(row){row.classList.toggle('done',on);row.querySelector('.hkx-tick').setAttribute('aria-pressed',on);}
  if(on){
    /* carry an edited weight down to the sets still to do */
    live.ex[ex.name].sets.forEach(function(n,j){if(j>i&&!n.done&&s.w!==''){n.w=s.w;var el=$('w-'+ei+'-'+j);if(el)el.value=s.w;}});
    if(ex.ss==='A'){stopRestTimer();toast('Now '+_activeSession.exercises[ei+1].name);}
    else startRestTimer(parseRestSeconds(ex.rest),ex.name);
  }else stopRestTimer();
  count(); saveDraft();
}
skipExercise=function(ei){live.ex[_activeSession.exercises[ei].name].skip=true;renderSessionExerciseList();};
showRatingRule=function(){sheet('How progression works','<p><b>Hit the top of the rep range on every set</b> and the weight goes up next time.</p><p><b>Reps drop at the new weight?</b> That’s expected. Stay there and add reps until you hit the top again.</p><p><b>Most sets two or more reps under the range?</b> The weight comes down one step.</p><p><b>Too light</b> moves you up straight away, without waiting. On squats, bench and other big lifts, stop with about one good rep left.</p>');};
var _swap=confirmSwap;
confirmSwap=function(){
  var i=_swapExIndex, inLog=_swapInSession, n=$('swap-freetext').value.trim(); _swap(); if(i===null||!n)return;
  var l=inLog?_activeSession.exercises:_todayExercises, ex=(l||[]).find(function(e){return e.name===n;}); if(!ex)return;
  var p=next(ex,getWeekNum()), L=lastSets(n);
  toast(!p.weight?'Swapped. Pick a weight you could lift for about '+(ex.repLow+3)+' reps':p.reason==='estimate'?'Swapped. '+p.weight+'kg is an estimate, so test it first':'Swapped. '+p.weight+'kg is based on your '+(L?fd(L.date):'last')+' session');
};
var _save=saveSession;
saveSession=function(){
  if(!_activeSession||!live)return;
  if(!doneCount()){
    if(!confirm('No sets are ticked. Save every set as done?'))return;
    _activeSession.exercises.forEach(function(ex){var s=live.ex[ex.name];if(!s.skip)s.sets.forEach(function(x){if(parseInt(x.r,10)>0&&(parseFloat(x.w)>0||!loaded(ex.name)))x.done=true;});});
    if(!doneCount()){toast('Nothing to save yet');return;}
  }
  _save(); var bi=info(); $('sum-sub').textContent=bi?(bi.type==='hard'?'Hard day '+bi.day+' of '+bi.of:'Break week session'):fd(td()); dropDraft(); keepAwake(false); if(window.HKFx)HKFx.check(); if(window.HKNotify)HKNotify.sync();
};
var _cancel=cancelLog;
cancelLog=function(){_cancel();keepAwake(false);if(live){if(doneCount())saveDraft();else dropDraft();renderToday();}};

/* ---------- Today and Progress panes ---------- */
var _today=renderToday;
renderToday=function(){
  _today();
  var yi=plan()&&HKPlan.yearInfo(plan()); if(yi&&yi.week&&!yi.over)$('hdr-sub').textContent='Week '+yi.week+' of '+yi.total+' · '+fd(td());
  var bi=info(); $('week-num').textContent=bi?(bi.type==='hard'?'Hard day '+bi.day:'Break'):'Week '+getWeekNum(); $('week-lbl').textContent=bi?(bi.type==='hard'?'of '+bi.of:'day '+bi.day+' of '+bi.of):isDeloadWeek(getWeekNum())?'deload':'of this block';
  $('deload-notice').innerHTML=bi?'<strong>First week of your break.</strong> Half the sets at about 80% of your usual weights. Two sessions is plenty.':'<strong>Deload week.</strong> Half the sets at about 80% of your usual weights, so you recover before the next push.';
  var name=getTodaySession(), data=getSetsForSession(name,getWeekNum()), d=draft(), h='';
  if(d&&countDone(d))h+='<div class="hkx-card hkx-row"><span>'+esc(d.name)+' in progress<br><small>'+countDone(d)+' sets done</small></span><span style="flex-shrink:0"><button type="button" class="hkx-link" onclick="HKTrain.discard()">Discard</button> <button type="button" class="hkx-btn" onclick="HKTrain.resume()">Resume</button></span></div>';
  if(cfg.avoid&&Object.keys(cfg.avoid).length&&daysBetween(cfg.avoidAsked||td(),td())>=14)h+='<div class="hkx-card">Still avoiding '+Object.keys(cfg.avoid).map(function(k){return AVOID[k][0].toLowerCase();}).join(', ')+'?<div style="margin-top:8px"><button type="button" class="hkx-btn" onclick="HKTrain.stillAvoid()">Yes, keep it</button> <button type="button" class="hkx-link" onclick="HKTrain.setup()">Change</button></div></div>';
  h+='<div class="hkx-times" role="group" aria-label="Session length">'+[30,45,60,75].map(function(m){return '<button type="button" aria-pressed="'+(m===cfg.minutes)+'" onclick="HKTrain.set(\'minutes\','+m+')">'+m+' min</button>';}).join('')+'</div>'+
     '<button type="button" class="hkx-setup" onclick="HKTrain.setup()"><span>'+SPLITS[cfg.split][0]+' · '+esc(gym().name)+'</span><b>Change</b></button>';
  var N={gym:'Some exercises were changed to suit '+esc(gym().name)+'.',avoid:'Adjusted for the movements you’re avoiding.',game:'Leg work left out because you have a game within two days.',abs:'Abs are due, so they’re at the end today.'};
  h+=data.notes.map(function(k){return '<div class="hkx-note">'+N[k]+'</div>';}).join('');
  if(cfg.split==='smart'){var r=recovery();if(Math.max.apply(null,GROUPS.slice(0,7).map(function(g){return r[g].pct;}))<50)h+='<div class="hkx-note">Most muscles are still recovering. A rest day would do more for you today.</div>';}
  h+=sprintCard()+stepCard();
  var c=$('today-content'), old=c.querySelector('[data-hkx-mode]'); if(old)old.outerHTML=h; else c.insertAdjacentHTML('afterbegin',h);
  var meta=c.querySelector('.session-meta'); if(meta)meta.textContent=(ROTATION_ORDER.length>1?'Session '+(ROTATION_ORDER.indexOf(name)+1)+' of '+ROTATION_ORDER.length+' · ':'')+'about '+data.minutes+' min'+(data.isDeload?' · deload':'');
  var j=c.querySelector('.rot-jump'); if(j&&ROTATION_ORDER.length<2)j.style.display='none';
};
var _prog=renderProgress;
renderProgress=function(){
  _prog(); var bi=info(), p=$('hkx-progress'); if(!p){p=document.createElement('div');p.id='hkx-progress';$('pane-progress').insertBefore(p,$('pane-progress').firstChild);}
  p.innerHTML=progressHtml();
  if(bi&&(bi.type==='break'||bi.day<14)){var a=$('adj-card');a.className='adj-card';a.style.cssText='margin:0 16px 12px;background:var(--card);border:1px solid var(--border)';a.innerHTML='<div style="font-size:12px;color:var(--text2)">'+(bi.type==='break'?'You’re on a break, so your weight should hold steady. A small jump is mostly water and food.':'Weight jumps around in the first two weeks of a hard block. This check starts on day 14.')+'</div>';}
};
renderHistory=function(){
  var ws=workouts().filter(function(w){return w.type==='strength'||w.bpSession;}).slice(0,40);
  $('history-list').innerHTML=ws.length?ws.map(function(w){
    var n=0,v=0;w.exercises.forEach(function(e){(e.sets||[]).forEach(function(s){n++;v+=(s.weight||0)*(s.reps||0);});});
    return '<details class="hkx-card"><summary><b>'+esc(w.name)+'</b><br><small>'+fd(w.date)+' · '+n+' sets · '+Math.round(v).toLocaleString()+'kg lifted</small></summary>'+w.exercises.map(function(e){return '<div class="hkx-line"><b>'+esc(e.name)+'</b><br><small>'+(e.sets||[]).map(function(s){return (s.weight?s.weight+'kg × ':'')+s.reps;}).join(', ')+'</small></div>';}).join('')+'</details>';
  }).join(''):'<div class="em">No sessions logged yet.</div>';
};

/* ---------- sheets ---------- */
document.body.insertAdjacentHTML('beforeend','<div class="overlay" id="hkx-overlay" style="z-index:210"><div class="sheet" role="dialog" aria-modal="true" aria-labelledby="hkx-title"><div class="sh-handle"></div><div class="hkx-row"><div class="sh-title" id="hkx-title"></div><button type="button" class="hkx-link" onclick="HKTrain.close()">Close</button></div><div id="hkx-body"></div></div></div>');
$('hkx-overlay').addEventListener('click',function(e){if(e.target===this)close();});
function sheet(t,h){$('hkx-title').textContent=t;$('hkx-body').innerHTML=h;$('hkx-overlay').classList.add('show');}
function close(){$('hkx-overlay').classList.remove('show');}
function opts(map,cur,fn){return Object.keys(map).map(function(k){return '<button type="button" class="hkx-opt" aria-pressed="'+(k===cur)+'" onclick="HKTrain.'+fn+'(\''+k+'\')"><b>'+map[k][0]+'</b><small>'+map[k][1]+'</small></button>';}).join('');}
function chips(map,on,fn){return '<div class="hkx-chips">'+Object.keys(map).map(function(k){return '<button type="button" aria-pressed="'+!!on(k)+'" onclick="HKTrain.'+fn+'(\''+k+'\')">'+(Array.isArray(map[k])?map[k][0]:map[k])+'</button>';}).join('')+'</div>';}
function setup(){
  var g=gym(), top=$('hkx-overlay').classList.contains('show')?document.querySelector('#hkx-overlay .sheet').scrollTop:0;
  sheet('Training setup',
    '<h4>Split</h4>'+opts(SPLITS,cfg.split,'split')+
    '<h4>Goal</h4>'+opts(GOALS,cfg.goal,'goal')+
    '<h4>Movements to avoid</h4><p class="hkx-s">Sessions work around these. If something hurts or keeps coming back, see a physio.</p>'+chips(AVOID,function(k){return cfg.avoid[k];},'avoid')+
    '<h4>Gym</h4><div class="hkx-chips">'+cfg.gyms.map(function(x,i){return '<button type="button" aria-pressed="'+(i===cfg.gym)+'" onclick="HKTrain.gym('+i+')">'+esc(x.name)+'</button>';}).join('')+'<button type="button" onclick="HKTrain.addGym()">+ Gym</button></div>'+
    '<label class="hkx-lab">Name<input class="hkx-in" value="'+esc(g.name)+'" onchange="HKTrain.gymField(\'name\',this.value)"></label>'+chips(EQUIP,function(k){return g.equip.indexOf(k)>-1;},'equip')+
    '<div class="hkx-3"><label class="hkx-lab">Bar (kg)<input class="hkx-in" inputmode="decimal" value="'+g.bar+'" onchange="HKTrain.gymField(\'bar\',this.value)"></label><label class="hkx-lab">Dumbbell steps<input class="hkx-in" inputmode="decimal" value="'+g.dbStep+'" onchange="HKTrain.gymField(\'dbStep\',this.value)"></label></div>'+
    '<label class="hkx-lab">Plates (kg)<input class="hkx-in" value="'+g.plates.join(', ')+'" onchange="HKTrain.gymField(\'plates\',this.value)"></label>'+
    (cfg.gyms.length>1?'<button type="button" class="hkx-link" onclick="HKTrain.dropGym()">Remove this gym</button>':'')+
    '<h4>Abs</h4><p class="hkx-s">Goes on the end of a session two or three times a week, never two days in a row.</p><div class="hkx-chips"><button type="button" aria-pressed="'+!!cfg.abs+'" onclick="HKTrain.set(\'abs\','+!cfg.abs+')">Add abs when they’re due</button></div>'+
    '<h4>Supersets</h4><div class="hkx-chips"><button type="button" aria-pressed="'+cfg.autoPair+'" onclick="HKTrain.set(\'autoPair\','+!cfg.autoPair+')">Pair small exercises to save time</button></div>'+
    '<h4>Your own</h4><button type="button" class="hkx-opt" onclick="HKTrain.importer()"><b>Paste a routine</b><small>From a reel, a coach or your notes</small></button><button type="button" class="hkx-opt" onclick="HKTrain.custom()"><b>Add an exercise</b><small>'+(cfg.custom.length?cfg.custom.length+' added so far':'With your own video link if you like')+'</small></button>');
  document.querySelector('#hkx-overlay .sheet').scrollTop=top;
}
function refresh(reset){applySplit(reset);renderToday();if($('hkx-title').textContent==='Training setup'&&$('hkx-overlay').classList.contains('show'))setup();}

/* ---------- routine import ---------- */
var ALIAS=[[/incline.*(press|bench)/,'Incline DB Press'],[/(db|dumbbell).*(bench|chest press)/,'DB Bench Press'],[/bench/,'Barbell Bench Press'],[/chest press/,'Pin Machine Chest Press'],[/fly|pec deck/,'Pec Deck'],[/(shoulder|overhead|military) press|\bohp\b/,'Seated DB Shoulder Press'],[/lateral|side raise/,'DB Lateral Raise'],[/face pull/,'Face Pull'],[/rear delt|reverse fly/,'Reverse Pec Deck'],[/pull ?down/,'Lat Pulldown (wide grip)'],[/pull ?-?ups?|chin ?-?ups?/,'Pull-Up'],[/barbell row|bent.*row/,'Barbell Row'],[/row/,'Seated Cable Row'],[/skull/,'Skull Crushers'],[/overhead.*(tri|ext)/,'Overhead Rope Extension'],[/tri.*(ext|push)|push ?down/,'Cable Rope Pushdown'],[/split squat|lunge/,'Bulgarian Split Squat'],[/hack/,'Hack Squat'],[/goblet/,'Goblet Squat'],[/squat/,'Back Squat'],[/leg press/,'Leg Press'],[/leg ext/,'Leg Extension'],[/(leg|ham\w*) curl/,'Seated Leg Curl'],[/romanian|\brdl\b|hinge/,'Romanian Deadlift'],[/deadlift/,'Conventional Deadlift'],[/hip thrust|glute/,'Hip Thrust'],[/calf|calves/,'Standing Calf Raise'],[/hammer curl/,'Hammer Curl'],[/curl/,'Cable Curl'],[/crunch|\babs?\b|core/,'Cable Crunch'],[/push ?-?ups?/,'Push-Up']];
function match(t){
  var k=t.toLowerCase().trim(), hit=null;
  Object.keys(EXERCISE_LIBRARY).some(function(s){return EXERCISE_LIBRARY[s].some(function(o){if(o.name.toLowerCase()===k){hit={slot:s,o:o};return true;}});});
  if(hit)return hit;
  var a=ALIAS.find(function(x){return x[0].test(k);}); if(!a)return null;
  var s=slotOfName(a[1]); return {slot:s,o:EXERCISE_LIBRARY[s].find(function(o){return o.name===a[1];})};
}
function parseRoutine(text){
  var days=[],cur=null,def=3,skipped=[], ws=text.match(/(\d)\s*(working|work)\s*sets?/i); if(ws)def=+ws[1];
  text.split(/\n/).forEach(function(raw){
    var l=raw.replace(/^[\s•*\-–]+/,'').replace(/^\d+[.)]\s+/,'').trim(); if(!l||/^\d\s*x\s*(full|upper|push)|working set|minutes max|rest day|^rest\b|warm-?up/i.test(l))return;
    var sr=l.match(/(\d+)\s*(?:x|×|sets?(?:\s*of)?)\s*(\d+)?(?:\s*(?:-|–|to)\s*(\d+))?(?:\s*reps?)?/i);
    var name=(sr?l.replace(sr[0],' '):l).replace(/[:|,]\s*$/,'').replace(/^[:|,\-–\s]+/,'').trim(), m=match(name);
    if(!sr&&/^(day|mon|tue|wed|thu|fri|sat|sun|push|pull|legs?|upper|lower|full|workout|session|week)\w*\b/i.test(l)&&!/press|curl|raise|ext|squat|row|down|up\b/i.test(l)){cur={name:cleanName(l.replace(/:$/,''))||'Day '+(days.length+1),exercises:[]};days.push(cur);return;}
    if(!m){skipped.push(cleanName(l));return;}
    if(!cur){cur={name:'Day 1',exercises:[]};days.push(cur);}
    if(cur.exercises.some(function(e){return e.name===m.o.name;}))return;
    var ex=build(m.slot,sr?Math.max(1,Math.min(8,+sr[1])):def,m.o); if(sr&&sr[2]){ex.repLow=Math.max(1,+sr[2]);ex.repHigh=Math.max(ex.repLow,+(sr[3]||sr[2]));} ex.note=''; cur.exercises.push(ex);
  });
  var seen={}; days=days.filter(function(d){return d.exercises.length;}).slice(0,7);
  days.forEach(function(d){var b=PPL.indexOf(d.name)>-1||TEMPLATES.full[d.name]||TEMPLATES.ul[d.name]?'My '+d.name:d.name;seen[b]=(seen[b]||0)+1;d.name=seen[b]>1?b+' '+seen[b]:b;});
  return {days:days,skipped:skipped};
}
var pending=null;

var HKTrain=window.HKTrain={
  version:1,
  setDone:function(ei,i){if(!live)return true;var ex=_activeSession.exercises[ei],s=live.ex[ex.name];return !!(s&&!s.skip&&s.sets[i]&&s.sets[i].done);},
  upNext:function(exs){
    var wk=getWeekNum(); return _activeSession.exercises.filter(function(e){return exs.some(function(x){return x.name===e.name;});}).map(function(e){
      var did=exs.find(function(x){return x.name===e.name;}), w=Math.max.apply(null,did.sets.map(function(s){return s.weight||0;})), p=next(e,wk); return {name:e.name,from:w,to:p.weight,reason:p.reason};
    }).filter(function(p){return p.reason==='progress'&&p.to>p.from;});
  },
  set:function(k,v){cfg[k]=v;refresh();},
  split:function(k){if(k==='mine'&&!cfg.routine.length){HKTrain.importer();return;}if(k!==cfg.split){cfg.split=k;refresh(true);}},
  goal:function(k){cfg.goal=k;refresh();},
  avoid:function(k){if(cfg.avoid[k])delete cfg.avoid[k];else cfg.avoid[k]=td();cfg.avoidAsked=td();cfg.smart=null;refresh();},
  stillAvoid:function(){cfg.avoidAsked=td();refresh();},
  gym:function(i){cfg.gym=i;cfg.smart=null;refresh();},
  addGym:function(){cfg.gyms.push(newGym('Gym '+(cfg.gyms.length+1)));cfg.gym=cfg.gyms.length-1;refresh();},
  dropGym:function(){if(cfg.gyms.length>1&&confirm('Remove '+gym().name+'?')){cfg.gyms.splice(cfg.gym,1);cfg.gym=0;cfg.smart=null;refresh();}},
  equip:function(k){var e=gym().equip,i=e.indexOf(k);if(i>-1)e.splice(i,1);else e.push(k);cfg.smart=null;refresh();},
  gymField:function(k,v){
    var g=gym();
    if(k==='name')g.name=cleanName(v)||g.name;
    else if(k==='plates'){var p=v.split(/[,\s]+/).map(Number).filter(function(x){return x>0;});if(p.length)g.plates=p;}
    else{var n=parseFloat(v);if(n>=(k==='bar'?0:.5))g[k]=n;}
    refresh();
  },
  setup:setup, close:close,
  why:function(i){
    var inLog=$('view-log').style.display==='flex', ex=(inLog?_activeSession.exercises:_todayExercises)[i], p=next(ex,getWeekNum()), pl=plates(p.weight||0,ex.name);
    sheet(ex.name,'<p>'+esc(p.why)+'</p>'+(p.weight?'<p><b>Today:</b> '+p.weight+'kg for '+p.reps.join(', ')+'.'+(pl?'<br>'+pl+'.':'')+'</p>':'')+'<button type="button" class="hkx-link" onclick="showRatingRule()">How progression works</button>');
  },
  edit:function(ei,i){var s=setOf(ei,i);s.w=$('w-'+ei+'-'+i).value;s.r=$('r-'+ei+'-'+i).value;$('pl-'+ei).textContent=plates(parseFloat(s.w)||0,_activeSession.exercises[ei].name);saveDraft();},
  abs:function(){var o=absPick(absInfo().name);if(!o){toast('No ab exercise suits this gym');return;}addExerciseToday(_activeSessionName,o,'core');rerenderSessionExercises();toast(o.name+' added for today');},
  light:function(ei){
    var ex=_activeSession.exercises[ei], a=live.ex[ex.name].sets, todo=a.filter(function(x){return !x.done;}), from=parseFloat((todo[0]||a[a.length-1]).w)||0;
    if(!from){toast('Add the weight first');return;} var up=stepUp(ex,from);
    if(todo.length){todo.forEach(function(x){x.w=up;if(parseInt(x.r,10)>ex.repHigh)x.r=ex.repHigh;});toast('Up to '+up+'kg for the sets you have left');}
    else{a.forEach(function(x){x.rate='easy';});toast('Noted. You’ll go up next time');}
    renderSessionExerciseList();
  },
  stack:function(ei){
    var ex=_activeSession.exercises[ei], k=stackOf(ex.name)||{w:[],add:[]};
    sheet('Machine weights','<p>'+esc(ex.name)+', '+esc(gym().name)+'</p><label class="hkx-lab">Weights on the stack (kg)<input class="hkx-in" id="st-w" inputmode="text" placeholder="39, 46, 53" value="'+k.w.join(', ')+'" oninput="HKTrain.stackShow()"></label><p class="hkx-s">Three in a row is enough. The rest is filled in with the same gaps.</p><label class="hkx-lab">Add-on plates (kg), if it has any<input class="hkx-in" id="st-a" inputmode="text" placeholder="2.5, 2.5" value="'+(k.add||[]).join(', ')+'" oninput="HKTrain.stackShow()"></label><p class="hkx-s" id="st-p" role="status"></p><button type="button" class="hkx-btn hkx-wide" onclick="HKTrain.stackSave('+ei+')">Save weights</button>'+(stackOf(ex.name)?'<button type="button" class="hkx-link" onclick="HKTrain.stackSave('+ei+',true)">Remove these weights</button>':''));
    HKTrain.stackShow();
  },
  stackRead:function(){
    function n(id){return $(id).value.split(/[,;\s]+/).map(Number).filter(function(x){return x>0&&x<=500;});}
    return {w:n('st-w').sort(function(a,b){return a-b;}).filter(function(x,i,a){return !i||x!==a[i-1];}),add:n('st-a').slice(0,4)};
  },
  stackShow:function(){var k=HKTrain.stackRead();$('st-p').textContent=k.w.length<2?'':'You can make: '+choices(k).filter(function(x){return x>=k.w[0]-0.01&&x<=k.w[k.w.length-1]+0.01;}).slice(0,16).join(', ')+'kg';},
  stackSave:function(ei,drop){
    var ex=_activeSession.exercises[ei], g=gym(), k=drop?null:HKTrain.stackRead(), st=live.ex[ex.name]; if(k&&k.w.length<2){toast('Add at least two weights');return;}
    g.stacks=g.stacks||{}; if(k)g.stacks[ex.name.toLowerCase()]=k;else delete g.stacks[ex.name.toLowerCase()]; saveCfg();
    if(st&&!st.sets.some(function(x){return x.done;}))delete live.ex[ex.name];   // nothing lifted yet, so suggest again
    else if(st&&k)st.sets.forEach(function(x){if(!x.done&&parseFloat(x.w)>0)x.w=atMost(choices(k),parseFloat(x.w));});
    close(); renderSessionExerciseList(); toast(k?'Machine weights saved':'Removed');
  },
  tick:function(ei,i){mark(ei,i,!setOf(ei,i).done);},
  addSet:function(ei,d){var a=live.ex[_activeSession.exercises[ei].name].sets,l=a[a.length-1];if(d>0)a.push({w:l.w,r:l.r,rate:'',done:false});else if(a.length>1&&!l.done)a.pop();else{toast(l.done?'Untick the last set first':'One set is the minimum');return;}renderSessionExerciseList();},
  unskip:function(ei){live.ex[_activeSession.exercises[ei].name].skip=false;renderSessionExerciseList();},
  pair:function(ei){
    var l=_activeSession.exercises,n=_activeSessionName,p=cfg.pairs[n]=cfg.pairs[n]||{}; p[l[ei].name]=l[ei].ss!=='A';
    l.forEach(function(e){delete e.ss;}); pairUp(l,n); saveCfg(); renderSessionExerciseList();
  },
  sprints:sprintSheet,
  logSprint:function(f){
    var n=sprintNow(), s=load(), m=Math.max(5,Math.min(120,parseInt($('sp-m').value,10)||25)), bw=(s.bodyweight||[]).slice().sort(function(a,b){return b.date.localeCompare(a.date);})[0];
    var e={id:Date.now(),type:'HIIT',zone:'interval',date:td(),duration:m,distance:0,hr:0,calories:Math.round(8*((bw&&bw.weight)||75)*m/60),notes:'Sprints: '+n.title,feel:f};
    if(n.kind==='build')e.sprintStep=n.step;else e.sprintEasy=true;
    s.cardio=s.cardio||[];s.cardio.unshift(e);save(s);close();renderToday();toast('Sprints logged');if(window.HKFx)HKFx.check();
  },
  resume:function(){var d=draft();if(d)startLogging(d.name,getWeekNum());},
  discard:function(){if(confirm('Discard this unfinished session?')){dropDraft();renderToday();}},
  lift:function(n){_lift=n;$('hkx-progress').innerHTML=progressHtml();},
  custom:function(){
    sheet('Add an exercise','<label class="hkx-lab">Name<input class="hkx-in" id="cx-n" maxlength="60"></label><label class="hkx-lab">Movement<select class="hkx-in" id="cx-s">'+Object.keys(EXERCISE_LIBRARY).map(function(s){return '<option value="'+s+'">'+SLOT_META[s].group+' · '+SLOT_META[s].label+'</option>';}).join('')+'</select></label><label class="hkx-lab">Equipment<select class="hkx-in" id="cx-e">'+Object.keys(EQUIP).map(function(k){return '<option value="'+k+'">'+EQUIP[k]+'</option>';}).join('')+'</select></label><div class="hkx-3"><label class="hkx-lab">Reps from<input class="hkx-in" id="cx-l" inputmode="numeric" value="8"></label><label class="hkx-lab">Reps to<input class="hkx-in" id="cx-h" inputmode="numeric" value="12"></label><label class="hkx-lab">Weight step (kg)<input class="hkx-in" id="cx-i" inputmode="decimal" value="2.5"></label></div><label class="hkx-lab">Video link (optional)<input class="hkx-in" id="cx-u" type="url" placeholder="https://"></label><button type="button" class="hkx-btn hkx-wide" onclick="HKTrain.saveCustom()">Add exercise</button>'+
      cfg.custom.map(function(c,i){return '<div class="hkx-row hkx-line"><span>'+esc(c.name)+'<br><small>'+SLOT_META[c.slot].label+'</small></span><button type="button" class="hkx-link" onclick="HKTrain.dropCustom('+i+')">Remove</button></div>';}).join(''));
  },
  saveCustom:function(){
    var n=cleanName($('cx-n').value), l=parseInt($('cx-l').value,10)||8, u=$('cx-u').value.trim(); if(!n){toast('Give it a name');return;}
    if(slotOfName(n)){toast('That one is already in the list');return;}
    if(u&&!/^https:\/\//i.test(u)){toast('The link needs to start with https://');return;}
    var c={name:n,slot:$('cx-s').value,equip:$('cx-e').value,repLow:l,repHigh:Math.max(l,parseInt($('cx-h').value,10)||l),inc:Math.max(0,parseFloat($('cx-i').value)||0),link:u};
    if(c.equip==='body')c.inc=0;
    cfg.custom.push(c);addToLibrary(c.slot,c);saveCfg();toast(n+' added. Use Swap to pick it.');HKTrain.custom();
  },
  dropCustom:function(i){var c=cfg.custom.splice(i,1)[0];EXERCISE_LIBRARY[c.slot]=EXERCISE_LIBRARY[c.slot].filter(function(o){return o.name!==c.name;});delete SLOT_BY_NAME[c.name];saveCfg();HKTrain.custom();},
  importer:function(){sheet('Paste a routine','<p class="hkx-s">One exercise per line, with a heading for each day. Sets and reps are optional.</p><textarea class="hkx-in" id="im-t" rows="10" placeholder="Day 1&#10;Squat 3x8-10&#10;Chest press 3x8-12&#10;&#10;Day 2&#10;Hip hinge 3x8"></textarea><button type="button" class="hkx-btn hkx-wide" onclick="HKTrain.preview()">Check it</button><div id="im-p"></div>');},
  preview:function(){
    var r=parseRoutine($('im-t').value); pending=r.days;
    $('im-p').innerHTML=r.days.length?r.days.map(function(d){return '<h4>'+esc(d.name)+'</h4>'+d.exercises.map(function(e){return '<div class="hkx-row hkx-line"><span>'+esc(e.name)+'</span><small>'+e.sets+' × '+e.repLow+(e.repHigh!==e.repLow?'–'+e.repHigh:'')+'</small></div>';}).join('');}).join('')+(r.skipped.length?'<p class="hkx-s">Not recognised, so left out: '+r.skipped.map(esc).join(', ')+'. You can add them as your own exercises.</p>':'')+'<button type="button" class="hkx-btn hkx-wide" onclick="HKTrain.useRoutine()">Use this routine</button>':'<p class="hkx-s">No exercises recognised. Put one on each line.</p>';
  },
  useRoutine:function(){if(!pending||!pending.length)return;cfg.routine=pending;cfg.split='mine';close();refresh(true);toast('Routine ready');},
  _test:{next:next,plates:plates,recovery:recovery,parse:parseRoutine,strength:strength,choices:choices,goal:goalLine,cfg:cfg,warmups:warmups}
};

document.head.insertAdjacentHTML('beforeend','<style>'+
'.hkx-card{margin:0 16px 10px;padding:13px 14px;background:var(--card);border:1px solid var(--border);border-radius:var(--r);font-size:13px;color:var(--text);line-height:1.5}.hkx-card small,.hkx-line small,.hkx-row small{color:var(--text2);font-size:11.5px;font-weight:400}'+
'.hkx-row{display:flex;justify-content:space-between;align-items:center;gap:12px}.hkx-line{border-top:1px solid var(--border);padding:9px 0;font-size:13px;color:var(--text)}.hkx-s{font-size:12px;color:var(--text2);line-height:1.5;margin-top:6px}'+
'.hkx-btn{background:var(--accent);color:var(--hk-accent-ink);border:0;border-radius:999px;padding:11px 16px;min-height:44px;font:700 13px var(--hk-font-body);cursor:pointer}.hkx-wide{width:100%;margin:14px 0}'+
'.hkx-link{background:none;border:0;color:var(--text2);text-decoration:underline;font:600 12.5px var(--hk-font-body);padding:10px 6px;min-height:44px;cursor:pointer}'+
'.hkx-times{display:flex;gap:6px;margin:0 16px 8px}.hkx-times button,.hkx-chips button{border:1px solid var(--border2);background:var(--card);color:var(--text2);border-radius:999px;min-height:42px;padding:8px 13px;font:600 12.5px var(--hk-font-body);cursor:pointer}.hkx-times button{flex:1;padding:8px 2px}.hkx-times [aria-pressed=true],.hkx-chips [aria-pressed=true]{background:var(--accent-d);border-color:var(--accent);color:var(--accent)}'+
'.hkx-chips{display:flex;flex-wrap:wrap;gap:7px;margin:8px 0}.hkx-setup{display:flex;justify-content:space-between;align-items:center;gap:10px;width:calc(100% - 32px);margin:0 16px 10px;min-height:46px;padding:10px 14px;background:var(--card);border:1px solid var(--border);border-radius:var(--rs);color:var(--text);font:600 13px var(--hk-font-body);text-align:left;cursor:pointer}.hkx-setup b{color:var(--accent)}'+
'.hkx-note{margin:0 16px 10px;font-size:12px;color:var(--text2);line-height:1.5}'+
'.hkx-tag{background:none;text-align:left;cursor:pointer;min-height:32px}'+
'.hkx-set{display:grid;grid-template-columns:20px 1fr 1fr 52px;gap:7px;align-items:center;padding:6px 0;border-top:1px solid var(--border)}.hkx-set .set-inp{min-height:44px;font-size:16px}'+
'.hkx-tick{height:44px;border-radius:var(--rs);border:1px solid var(--border2);background:var(--card);color:var(--text3);font-size:18px;font-weight:800;cursor:pointer}.hkx-set.done .hkx-tick{background:var(--accent);border-color:var(--accent);color:var(--hk-accent-ink)}'+
'.hkx-slot{font-size:11px;color:var(--text2);margin-bottom:2px}.log-ex .log-ex-name{font-size:15px}.log-ex .log-ex-target{font-size:12px;color:var(--text2);margin-top:2px}.log-ex .ex-note{font-size:11px}'+
'.hkx-goal{font-size:12.5px;color:var(--text);margin-top:4px}.hkx-goal:empty{display:none}.hkx-warm{font-size:12px;color:var(--text2);padding:2px 0 5px}.hkx-warm:empty{display:none}.hkx-sslabel{font-size:12px;font-weight:700;color:var(--accent);margin-bottom:8px}.log-ex.hkx-ssA{border-color:var(--accent);border-bottom-left-radius:0;border-bottom-right-radius:0;margin-bottom:0}.log-ex.hkx-ssB{border-color:var(--accent);border-top:0;border-top-left-radius:0;border-top-right-radius:0}'+
'.hkx-acts{display:flex;flex-wrap:wrap;gap:4px 14px;margin-top:6px}.hkx-acts button,.hkx-acts a{background:none;border:0;color:var(--text2);text-decoration:none;font:600 12.5px var(--hk-font-body);padding:12px 0;cursor:pointer}'+
'.hkx-bar{display:flex;align-items:center;gap:10px;padding:5px 0;font-size:12.5px;color:var(--text)}.hkx-bar span{width:96px}.hkx-bar i{flex:1;height:7px;border-radius:4px;background:var(--bg3);overflow:hidden}.hkx-bar i b{display:block;height:7px;border-radius:4px}.hkx-bar em{width:46px;text-align:right;font-style:normal;color:var(--text2)}'+
'.hkx-big{font:800 34px var(--hk-font-display);margin-bottom:6px}.hkx-big small{font-size:14px}'+
'.hkx-in{display:block;width:100%;margin-top:5px;min-height:46px;padding:10px 12px;font:500 16px var(--hk-font-body);color:var(--text);background:var(--bg3);border:1px solid var(--border2);border-radius:var(--rs)}.hkx-lab{display:block;font-size:12.5px;color:var(--text2);margin:10px 0}.hkx-3{display:flex;gap:10px;align-items:flex-end}.hkx-3>*{flex:1;min-width:0}'+
'.hkx-opt{display:block;width:100%;text-align:left;padding:11px 13px;margin-bottom:7px;background:var(--bg3);border:1px solid var(--border);border-radius:var(--rs);color:var(--text);font:600 13.5px var(--hk-font-body);cursor:pointer}.hkx-opt small{display:block;font-weight:400;font-size:12px;color:var(--text2);margin-top:2px}.hkx-opt[aria-pressed=true]{border-color:var(--accent);background:var(--accent-d)}'+
'#hkx-body h4{font-size:14px;color:var(--text);margin:20px 0 9px}#hkx-body p{font-size:13.5px;color:var(--text);line-height:1.55;margin-bottom:12px}#hkx-body p.hkx-s{font-size:12px;color:var(--text2)}details.hkx-card summary{cursor:pointer;list-style:none}'+
'#view-log #log-scroll{padding-bottom:40px}#hkx-overlay button:focus-visible,.hkx-tick:focus-visible{outline:2px solid var(--accent);outline-offset:2px}</style>');

applySplit(false);
renderToday();
if(location.hash==='#setup')setup();
})();
