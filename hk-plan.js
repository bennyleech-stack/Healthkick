/* ============================================================
   Health Kick plan engine: hk-plan.js
   One configurable body-recomposition plan (start weight to goal
   weight by a goal date). Single source of truth for daily targets.

   Load it in <head>, before an app's own script. On load it writes
   the plan's current targets into ft6.goals, so every app that
   already reads ft6.goals picks them up without changes.

   Nothing personal lives in this file. Every value comes from
   ft6.plan, which the user fills in on plan.html.

   Weights are stored in kg.
   ============================================================ */
(function(){
  try{ document.documentElement.dataset.kit=localStorage.getItem('hk_kit')||'away'; }catch(e){}   // before first paint
  var KEY = 'ft6';
  var KCAL_PER_KG = 7700;
  var DAY = 86400000;
  // Mirrors ROTATION_ORDER in blueprint.html (read-only here).
  var ROTATION = ['Push A','Pull A','Legs A','Push B','Pull B','Legs B'];
  var DOW = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
  var DOW_LONG = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];

  // ---------- dates ----------
  function ymd(d){ return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0'); }
  function parse(s){ return new Date(s+'T12:00:00'); }
  function today(){ return ymd(new Date()); }
  function addDays(s,n){ var d=parse(s); d.setDate(d.getDate()+n); return ymd(d); }
  function daysBetween(a,b){ return Math.round((parse(b)-parse(a))/DAY); }
  function mondayOf(s){ var d=parse(s); var w=(d.getDay()+6)%7; d.setDate(d.getDate()-w); return ymd(d); }
  function mondayOnOrAfter(s){ var d=parse(s); var add=(8-d.getDay())%7; d.setDate(d.getDate()+add); return ymd(d); }
  function fmtDate(s,opt){ return parse(s).toLocaleDateString('en-AU', opt||{day:'numeric',month:'short'}); }

  // ---------- storage ----------
  function loadState(){ try{ var d=localStorage.getItem(KEY); return d?JSON.parse(d):{}; }catch(e){ return {}; } }
  function saveState(s){ try{ localStorage.setItem(KEY, JSON.stringify(s)); return true; }catch(e){ return false; } }
  function loadJSON(k){ try{ var d=localStorage.getItem(k); return d?JSON.parse(d):null; }catch(e){ return null; } }

  function defaults(){
    return {
      v:1, setupDone:false,
      startWeight:null, startDate:today(), goalWeight:null, goalDate:addDays(today(),364),
      sex:'', age:null, height:null, activity:1.55,
      proteinPerKg:2.0, kcalOverride:null, proteinOverride:null, tdeeOverride:null,
      holds:[],                       // [{from,to,label}]
      training:{ days:[1,3,5], makeUp:6, floor:3, bonus:4, blockStart:null },
      season:{ mode:'off', from:null, to:null, gameDays:[], noTrainDays:[], noTrainLabel:'No training' },
      weighDay:0,
      household:{ adult1:'Adult 1', adult2:'Adult 2' },
      reviews:[],                     // [{weekOf, avg, note}]
      // Hard blocks and breaks. A bad day in a hard block takes a day off the next break.
      cycle:{ on:false, start:null, hard:28, rest:14, minRest:7, unloggedBad:true, marks:{}, limits:{} },
      // The year in parts. checks: {0: baseline, 1..n: end of each part}, goals: one major goal per part.
      fifths:{ on:false, start:null, parts:5, goals:[], checks:{} },
      rebases:[],                     // [{date, kg, goal}] line restarted from here, history kept
      goals:{ phases:[], steps:{}, tread:{} }   // steps: {monday: {n, avg, days}} from the phone, a week's total or a daily average over that many days. tread: {monday: [{id, date, steps}]} walked without the phone
    };
  }
  function merge(base, over){
    if(!over) return base;
    Object.keys(over).forEach(function(k){
      var v=over[k];
      if(v && typeof v==='object' && !Array.isArray(v) && base[k] && typeof base[k]==='object' && !Array.isArray(base[k])) base[k]=merge(base[k], v);
      else base[k]=v;
    });
    return base;
  }
  function getPlan(s){
    s=s||loadState(); if(!s.plan) return null;
    var p=merge(defaults(), s.plan), se=p.season;
    if(se.from && se.to) se.mode = today()>=se.from && today()<=se.to ? 'in' : 'off';   // season dates switch it by themselves
    return p;
  }
  function savePlan(plan){
    var s=loadState();
    s.plan=plan;
    applyTargets(s);
    return saveState(s);
  }

  // ---------- holds and the line ----------
  // An open hold (Away mode switched on) runs from its start up to today.
  function holdTo(h){ return h.open ? (h.to && h.to>today() ? h.to : today()) : h.to; }
  function inHold(plan, d){ return manualHold(plan,d) || inBreak(plan,d); }
  function manualHold(plan, d){
    return (plan.holds||[]).some(function(h){ var to=holdTo(h); return h.from && to && d>=h.from && d<=to; });
  }

  // ---------- hard blocks and breaks ----------
  // How one day of a hard block went: good, bad, unlogged, away or open (not over yet).
  // Marks set by hand win. The calorie limit is the one that applied on the day.
  function dayVerdict(plan, s, d){
    var c=plan.cycle;
    if(c.marks[d]) return c.marks[d];
    if(manualHold(plan,d)) return 'away';
    if(d>=today()) return 'open';
    var limit=c.limits[d] || plan.kcalOverride || (s.goals&&s.goals.calories) || null, e=eatenOn(s,d);
    if(limit && e.kcal>limit*1.1) return 'bad';
    if(e.n && (!limit || e.kcal>=limit*0.5)) return 'good';   // half a day of logging doesn't count as a day
    return 'unlogged';
  }
  function costsADay(plan, v){ return v==='bad' || (v==='unlogged' && plan.cycle.unloggedBad); }
  var blockCache=new WeakMap();
  function refresh(plan){ blockCache.delete(plan); }
  function blocks(plan){
    var c=plan.cycle; if(!c||!c.on||!c.start) return [];
    if(blockCache.has(plan)) return blockCache.get(plan);
    var s=loadState(), out=[], h=c.start, hard=Math.max(7,c.hard||28), rest=Math.max(1,c.rest||14), min=Math.min(rest,Math.max(0,c.minRest==null?7:c.minRest)), guard=0;
    while(h<=plan.goalDate && guard++<60){
      var end=addDays(h,hard-1), bad=0;
      for(var d=h; d<=end && d<=today(); d=addDays(d,1)) if(costsADay(plan,dayVerdict(plan,s,d))) bad++;
      var len=Math.max(min, rest-bad);
      out.push({n:out.length+1, from:h, to:end, hard:hard, bad:bad, rest:len, restFrom:addDays(end,1), restTo:addDays(end,len)});
      h=addDays(end,len+1);
    }
    blockCache.set(plan,out); return out;
  }
  function inBreak(plan, d){ return blocks(plan).some(function(b){ return d>=b.restFrom && d<=b.restTo; }); }
  function blockInfo(plan, d){
    d=d||today(); var b=blocks(plan).filter(function(x){ return d>=x.from && d<=x.restTo; })[0]; if(!b) return null;
    var hard=d<=b.to; return {type:hard?'hard':'break', day:daysBetween(hard?b.from:b.restFrom,d)+1, of:hard?b.hard:b.rest, block:b};
  }
  function markDay(d, v){
    var s=loadState(), plan=getPlan(s); if(!plan) return false;
    if(v) plan.cycle.marks[d]=v; else delete plan.cycle.marks[d];
    s.plan=plan; applyTargets(s); return saveState(s);
  }
  function dayLabel(plan, d){
    var i=blockInfo(plan,d);
    if(manualHold(plan,d)) return 'Hold week';
    if(i) return i.type==='hard' ? 'Hard day '+i.day+' of '+i.of : 'Break, day '+i.day+' of '+i.of;
    return '';
  }

  // ---------- weekly and monthly goals ----------
  function phaseOn(plan, d){
    var a=(plan.goals.phases||[]).filter(function(p){ return p.from && p.from<=d; }).sort(function(x,y){ return x.from.localeCompare(y.from); });
    return a[a.length-1]||null;
  }
  function week(plan, s, d){
    var mon=mondayOf(d||today()), sun=addDays(mon,6), ph=phaseOn(plan,addDays(mon,3)), hard=0, i, x;
    for(i=0;i<7;i++) if(!inHold(plan,addDays(mon,i))) hard++;
    function days(list, ok){ var o={}; (list||[]).forEach(function(w){ if(w.date>=mon && w.date<=sun && ok(w)) o[w.date]=1; }); return o; }
    var run=days(s.cardio, function(w){ return w.zone==='interval' || /sprint/i.test(w.notes||''); }), game=days(s.sports, function(w){ return /football|soccer|futsal|five-a-side/i.test(w.sport||''); });
    Object.keys(game).forEach(function(k){ run[k]=1; });
    var food=0, t=targets(plan,s,d);
    for(i=0;i<7;i++){ x=addDays(mon,i); var e=eatenOn(s,x), lim=plan.cycle.limits[x]||t.kcal; if(x<=today() && e.n && lim && e.protein>=t.protein*0.97 && e.kcal<=lim*1.03 && e.kcal>=lim*0.5) food++; }
    // Steps are weekly totals: what the phone counted plus treadmill steps it missed.
    var tread=(plan.goals.tread[mon]||[]).reduce(function(a,x){ return a+x.steps; },0), st=plan.goals.steps[mon]||{n:0}, phone=st.avg?Math.round(st.n*st.days):st.n;
    var done={ gym:Object.keys(days(s.workouts,function(w){ return w.type==='strength'||w.bpSession; })).length, food:food, sprint:Object.keys(run).length, steps:phone+tread };
    // Mostly a break week: tick over with two gym sessions and one easy run, no food goal.
    var easy=hard<4, goal=ph?{ gym:easy?Math.min(2,ph.gym):ph.gym, food:easy?0:Math.max(1,Math.round(ph.food*hard/7)), sprint:ph.sprint, steps:ph.steps*7 }:null;
    var out={from:mon, to:sun, phase:ph, easy:easy, goal:goal, done:done, phone:phone, tread:tread, hit:0, count:0};
    if(goal) ['gym','food','sprint','steps'].forEach(function(k){ if(goal[k]>0){ out.count++; if(done[k]>=goal[k]) out.hit++; } });
    return out;
  }
  function months(plan, s){
    var out=[], d=plan.startDate.slice(0,7)+'-01', series=trend(s), guard=0;
    if(plan.cycle.on && plan.cycle.start && plan.cycle.start.slice(0,7)>d.slice(0,7)) d=plan.cycle.start.slice(0,7)+'-01';
    while(d<=plan.goalDate && guard++<36){
      var n=parse(d); n.setMonth(n.getMonth()+1); var next=ymd(n), end=addDays(next,-1); if(end>plan.goalDate) end=plan.goalDate;
      var m={from:d, to:end, kg:targetOn(plan,end), gym:0, gymGoal:0, food:0, foodGoal:0, actual:null, waist:null};
      for(var w=mondayOf(d); w<=end; w=addDays(w,7)){                 // a week belongs to the month its Sunday is in
        var su=addDays(w,6); if(su<d||su>=next) continue; if(plan.cycle.on && su<plan.cycle.start) continue;
        var k=week(plan,s,w); if(k.goal){ m.gymGoal+=k.goal.gym; m.foodGoal+=k.goal.food; m.gym+=k.done.gym; m.food+=k.done.food; }
      }
      var last=series.filter(function(p){ return p.date>=m.from && p.date<=m.to; }).pop(); if(last) m.actual=last.trend;
      var ws=(s.measurements||[]).filter(function(x){ return x.waist>0 && x.date>=m.from && x.date<=m.to; }).sort(function(a,b){ return a.date.localeCompare(b.date); }).pop(); if(ws) m.waist=ws.waist;
      out.push(m); d=next;
    }
    return out;
  }
  // ---------- the year in fifths ----------
  function yearInfo(plan, d){
    var f=plan.fifths; if(!f||!f.on||!f.start) return null; d=d||today();
    var total=Math.ceil((daysBetween(f.start,plan.goalDate)+1)/7), n=Math.max(1,Math.min(f.parts||5,total)), list=[];
    for(var k=1;k<=n;k++){ var a=Math.round(total*(k-1)/n), b=Math.round(total*k/n), to=addDays(f.start,b*7-1); list.push({n:k, firstWeek:a+1, weeks:b-a, from:addDays(f.start,a*7), to:to>plan.goalDate?plan.goalDate:to}); }
    var wk=d<f.start?0:Math.min(total,Math.floor(daysBetween(f.start,d)/7)+1), cur=list.filter(function(p){ return d>=p.from && d<=p.to; })[0]||null;
    return {week:wk, total:total, parts:list, cur:cur, startsIn:Math.max(0,daysBetween(d,f.start)), over:d>plan.goalDate};
  }
  var PART=['','Half','Third','Quarter','Fifth','Sixth'];
  function partName(plan){ return PART[(plan.fifths.parts||5)-1]||'Part'; }
  // Which check-in is waiting: 0 is the baseline, then one at the end of each part.
  function checkDue(plan, d){
    var y=yearInfo(plan,d), c=plan.fifths.checks; if(!y) return null; d=d||today();
    var ended=y.parts.filter(function(p){ return d>=addDays(p.to,-1); }).pop();
    if(ended) return c[ended.n]?null:ended.n;
    return !c[0] && d>=addDays(plan.fifths.start,-2) ? 0 : null;
  }
  function est1(w,r){ return r===1?w:w*(1+Math.min(r,15)/30); }
  var MAIN={squat_pattern:1,hinge_pattern:1,flat_press:1,incline_press:1,vertical_press:1,row_heavy:1,row_support:1,vertical_pull:1,quad_press:1,lunge_pattern:1};
  function bestLifts(s, from, to){
    var o={}; (s.workouts||[]).forEach(function(w){ if(w.date<from||w.date>to) return; (w.exercises||[]).forEach(function(e){ if(!MAIN[e.slot]) return; (e.sets||[]).forEach(function(x){ if(x.weight>0&&x.reps>0){ var v=est1(x.weight,x.reps); if(!o[e.name]||v>o[e.name].v) o[e.name]={v:v, w:x.weight, r:x.reps}; } }); }); });
    return o;
  }
  function liftsUp(s, y, p){          // same exercise, this part against the one before (or the 90 days before the year began)
    var prev=y.parts[p.n-2], a=prev?bestLifts(s,prev.from,prev.to):bestLifts(s,addDays(p.from,-90),addDays(p.from,-1)), b=bestLifts(s,p.from,p.to);
    return Object.keys(b).filter(function(k){ return a[k]; }).map(function(k){ return {name:k, from:a[k].v, to:b[k].v, pct:(b[k].v/a[k].v-1)*100}; }).sort(function(m,n){ return n.pct-m.pct; });
  }
  function waistAt(plan, s, from, to){ var m=(s.measurements||[]).filter(function(x){ return x.waist>0 && x.date>=from && x.date<=to; }).sort(function(a,b){ return a.date.localeCompare(b.date); }).pop(); return m?m.waist:null; }
  function majorGoal(plan, s, p){
    var y=yearInfo(plan), g=plan.fifths.goals[p.n-1]||{type:'weeks',target:Math.ceil(p.weeks*0.7)}, now=0, t=+g.target||1, txt='', unit='', i;
    if(g.type==='weeks'){ for(i=0;i<p.weeks;i++){ var m=addDays(p.from,i*7); if(m>today()) break; var w=week(plan,s,m); if(w.count && w.hit>=w.count-(w.count>1?1:0)) now++; } txt=t+' good weeks out of '+p.weeks; }
    else if(g.type==='gym'){ var ds={}; (s.workouts||[]).forEach(function(w){ if(w.date>=p.from&&w.date<=p.to&&(w.type==='strength'||w.bpSession)) ds[w.date]=1; }); now=Object.keys(ds).length; txt=t+' gym sessions'; }
    else if(g.type==='lifts'){ now=liftsUp(s,y,p).filter(function(l){ return l.pct>=5; }).length; txt=t+' main lifts up 5%'; }
    else if(g.type==='waist'){ var c0=plan.fifths.checks[0], a=(c0&&c0.waist)||null, b=waistAt(plan,s,p.from,addDays(p.to,14)); now=a&&b?Math.max(0,+(a-b).toFixed(1)):0; unit=' cm'; txt='Waist down '+t+' cm since the start'; }
    else if(g.type==='weight'){ var st=anchor(plan,plan.fifths.start), z=trend(s).filter(function(x){ return x.date>=p.from && x.date<=p.to; }).pop(); t=+(st.kg-targetOn(plan,p.to)).toFixed(1); now=z?Math.max(0,+(st.kg-z.trend).toFixed(1)):0; unit=' kg'; txt='Reach '+targetOn(plan,p.to).toFixed(1)+' kg'; }
    else { now=g.done?1:0; t=1; txt=g.text||'Your own goal'; }
    return {type:g.type, text:txt, now:now, target:t, unit:unit, done:now>=t, pct:Math.max(0,Math.min(100,t?now/t*100:0))};
  }
  function suggestMajor(plan){
    var y=yearInfo(plan); if(!y) return []; var loss=Math.max(0,plan.startWeight-plan.goalWeight);
    return y.parts.map(function(p,i){
      var last=i===y.parts.length-1, k=i/Math.max(1,y.parts.length-1);
      if(last) return {type:'weight'}; if(i===0) return {type:'weeks',target:Math.max(1,Math.round(p.weeks*0.7))};
      if(k<=0.34) return {type:'lifts',target:3};
      if(k<=0.6){ var n=0; for(var j=0;j<p.weeks;j++){ var w=week(plan,{},addDays(p.from,j*7)); n+=w.goal?w.goal.gym:2; } return {type:'gym',target:Math.max(1,Math.round(n*0.9))}; }
      return {type:'waist',target:Math.max(2,Math.round(loss*(i+1)/y.parts.length*0.8))};
    });
  }
  // New targets from where things really stand. Suggests, never applies.
  function recalc(plan, s){
    var lt=latestTrend(s); if(!lt) return null;
    var rc=recalcPreview(plan,s), p=rc.plan, r1=rc.perWeek, ad=adaptive(p,s), T=ad?ad.tdee:(plan.tdeeOverride?null:mifflin(plan,lt.trend))||plan.tdeeOverride; if(!T) return null;
    var out={plan:p, trend:lt.trend, tdee:r(T,50), measured:!!ad, perWeek:r1, goal:plan.goalWeight, before:plan.kcalOverride||targetKcal(plan,s), fast:false, arrived:r1<=0};
    var cap=lt.trend*0.0075, floor=plan.sex==='f'?1200:1500, keep=Math.max(floor, r(T*0.78,50), out.before?out.before-250:0), room=(T-keep)*7/KCAL_PER_KG, most=Math.min(cap,Math.max(0,room));
    if(r1>most+0.005){ out.fast=true; out.perWeek=most; out.goal=+(Math.max(plan.goalWeight, lt.trend-most*activeDays(plan,today(),plan.goalDate)/7)).toFixed(1); }
    // Never more than a 22% deficit, or more than 250 kcal below what they eat now.
    var guess=mifflin(plan,lt.trend); out.low=!!(ad&&guess&&T<guess*0.85);
    out.kcal=out.arrived?r(T,50):Math.max(keep, r(T-out.perWeek*KCAL_PER_KG/7,50));
    return out;
  }
  function targetKcal(plan, s){ var T=tdee(plan,s); return T?Math.max(plan.sex==='f'?1200:1500, r(T-ratePerWeek(plan)*KCAL_PER_KG/7,50)):null; }
  function applyRecalc(){
    var s=loadState(), plan=getPlan(s), n=recalc(plan,s); if(!n) return false; var old=plan.goalWeight;
    plan.rebases=n.plan.rebases;
    if(n.goal!==old){ if(!plan.startGoal) plan.startGoal=old; plan.rebases.forEach(function(x){ if(x.date<today()&&!x.goal) x.goal=old; }); plan.goalWeight=n.goal; }
    plan.kcalOverride=n.kcal; if(n.measured) plan.tdeeOverride=n.tdee;
    var y=yearInfo(plan), c=plan.fifths.checks, k=Object.keys(c).sort().pop(); if(y&&k!=null){ c[k].kcal=n.kcal; c[k].goal=n.goal; }
    s.plan=plan; applyTargets(s); return saveState(s);
  }

  // Starting set of phases from the plan's start and season dates. Everything is editable after.
  function suggestPhases(plan){
    var st=(plan.cycle.on&&plan.cycle.start)||plan.startDate, a=[{name:'Build the habit', from:st, gym:3, food:4, sprint:1, steps:7000}], se=plan.season, nx=addDays(st,28);
    var has=se.from && se.to && se.to>st;
    a.push({name:has&&se.from>nx?'Pre-season':'Keep it going', from:nx, gym:3, food:5, sprint:1, steps:7500});
    if(has){ if(se.from>st) a.push({name:'In season', from:mondayOf(se.from), gym:2, food:5, sprint:1, steps:7500}); if(se.to<plan.goalDate) a.push({name:'Off-season', from:mondayOnOrAfter(addDays(se.to,1)), gym:3, food:5, sprint:1, steps:8000}); }
    return a.filter(function(p){ return p.from<=plan.goalDate; }).sort(function(x,y){ return x.from.localeCompare(y.from); });
  }

  function awayHold(plan){ return (plan.holds||[]).filter(function(h){ return h.open; })[0] || null; }
  function isAway(plan){ plan=plan||getPlan(); return !!(plan && awayHold(plan)); }
  // Away from home: maintenance calories, training floor paused, logging optional.
  // Stored as an open hold week so the line spreads the loss over the days at home.
  function setAway(on){
    var s=loadState(), plan=getPlan(s); if(!plan) return false;
    var h=awayHold(plan), d=today();
    if(on && !h) plan.holds.push({from:d, to:null, label:'Away', open:true});
    if(!on && h){
      if(h.from>=d) plan.holds.splice(plan.holds.indexOf(h),1);   // switched off the same day: drop it
      else { h.to=addDays(d,-1); h.open=false; }
    }
    s.plan=plan; applyTargets(s); return saveState(s);
  }
  function activeDays(plan, a, b){            // days in [a,b) that aren't hold days
    if(b<=a) return 0;
    var n=0, d=a, guard=0;
    while(d<b && guard<2000){ if(!inHold(plan,d)) n++; d=addDays(d,1); guard++; }
    return n;
  }
  // Where the line starts from on a given day: the plan's start, or the latest restart before it.
  function anchor(plan, d){
    var a={date:plan.startDate, kg:plan.startWeight, goal:plan.startGoal||plan.goalWeight};
    (plan.rebases||[]).forEach(function(x){ if(x.date>=a.date && x.date<=d) a={date:x.date, kg:x.kg, goal:x.goal||plan.goalWeight}; });
    return a;
  }
  function rateFrom(plan, a){ var n=activeDays(plan, a.date, plan.goalDate); return !n||a.kg==null||a.goal==null ? 0 : (a.kg-a.goal)/n; }
  function ratePerDay(plan){ return rateFrom(plan, anchor(plan, today())); }   // kg lost per active day
  function ratePerWeek(plan){ return ratePerDay(plan)*7; }
  function targetOn(plan, d){
    if(plan.startWeight==null) return null;
    if(d<=plan.startDate) return plan.startWeight;
    var end = d>plan.goalDate ? plan.goalDate : d;
    var a=anchor(plan, end);
    return a.kg - rateFrom(plan,a)*activeDays(plan, a.date, end);
  }
  function linePoints(plan){
    var pts=[], d=plan.startDate, guard=0;
    while(d<=plan.goalDate && guard<400){ pts.push({date:d, kg:targetOn(plan,d)}); d=addDays(d,7); guard++; }
    if(pts.length && pts[pts.length-1].date!==plan.goalDate) pts.push({date:plan.goalDate, kg:plan.goalWeight});
    return pts;
  }
  function checkpoints(plan){
    var total=daysBetween(plan.startDate, plan.goalDate), out=[];
    if(total<=0) return out;
    for(var q=1;q<=4;q++){ var d=addDays(plan.startDate, Math.round(total*q/4)); out.push({date:d, kg:targetOn(plan,d)}); }
    return out;
  }

  // ---------- weight data ----------
  function dailyWeights(s){
    var by={};
    (s.bodyweight||[]).forEach(function(e){
      var w=parseFloat(e.weight); if(!e.date||!isFinite(w)||w<=0) return;
      (by[e.date]=by[e.date]||[]).push(w);
    });
    return Object.keys(by).sort().map(function(d){ var a=by[d]; return {date:d, kg:a.reduce(function(x,y){return x+y;},0)/a.length}; });
  }
  // Time-aware exponential average: smooths day-to-day water swings.
  function trend(s){
    var pts=dailyWeights(s), out=[], t=null, last=null;
    pts.forEach(function(p){
      if(t===null) t=p.kg;
      else { var gap=Math.max(1, daysBetween(last,p.date)); var a=1-Math.pow(0.9, gap); t=t+a*(p.kg-t); }
      last=p.date; out.push({date:p.date, kg:p.kg, trend:t});
    });
    return out;
  }
  function latestTrend(s){ var t=trend(s); return t.length?t[t.length-1]:null; }
  function trendAt(series, d){ var v=null; for(var i=0;i<series.length;i++){ if(series[i].date<=d) v=series[i].trend; else break; } return v; }
  function weekAverage(s, endDate){
    endDate=endDate||today(); var from=addDays(endDate,-6);
    var pts=dailyWeights(s).filter(function(p){ return p.date>=from && p.date<=endDate; });
    if(!pts.length) return null;
    return pts.reduce(function(a,p){return a+p.kg;},0)/pts.length;
  }

  // ---------- energy and targets ----------
  function mifflin(plan, kg){
    if(!plan.age||!plan.height||!kg||!plan.sex) return null;
    var b=10*kg+6.25*plan.height-5*plan.age+(plan.sex==='f'?-161:5);
    return b*(plan.activity||1.55);
  }
  function tdee(plan, s){
    if(plan.tdeeOverride) return plan.tdeeOverride;
    var lt=latestTrend(s||loadState());
    return mifflin(plan, lt?lt.trend:plan.startWeight);
  }
  function r(n,step){ return Math.round(n/step)*step; }
  function targets(plan, s, d){
    s=s||loadState(); d=d||today();
    var hold=inHold(plan,d);
    var T=tdee(plan,s);
    var kcal;
    if(plan.kcalOverride && !hold) kcal=plan.kcalOverride;
    else if(T){ kcal = hold ? T : T - ratePerWeek(plan)*KCAL_PER_KG/7; }
    else kcal = plan.kcalOverride || null;
    var floor = plan.sex==='f' ? 1200 : 1500;
    if(kcal) kcal=Math.max(floor, r(kcal,50));
    var gw=plan.goalWeight||plan.startWeight;
    var protein = plan.proteinOverride || (gw ? r((plan.proteinPerKg||2)*gw,5) : null);
    var out={kcal:kcal, protein:protein, hold:hold, tdee:T?r(T,50):null};
    if(kcal && protein){
      var fat=Math.max(r(kcal*0.25/9,5), gw?r(0.6*gw,5):0);
      out.fat=fat;
      out.carbs=Math.max(0, r((kcal-protein*4-fat*9)/4,5));
      out.fibre=Math.max(25, Math.round(kcal/1000*14));
    }
    return out;
  }
  // What this intake implies, for the setup preview.
  function impliedRate(plan, s, kcal){
    var T=tdee(plan,s); if(!T||!kcal) return null;
    return (T-kcal)*7/KCAL_PER_KG;   // kg per week
  }

  // Days the app wasn't opened take the limit that was in force, so a later change never re-judges them.
  function fillLimits(s, plan, old){
    var c=s.plan.cycle; if(!c||!c.on||!c.start) return false; var L=c.limits=c.limits||{}, t=today(), last=Object.keys(L).filter(function(k){ return k<t; }).sort().pop(), v=last?L[last]:old, n=false;
    for(var d=last?addDays(last,1):c.start; v && d<t; d=addDays(d,1)) if(!L[d]){ L[d]=v; n=true; }
    return n;
  }
  // Writes the plan's targets into ft6.goals so existing apps use them.
  function applyTargets(s){
    var plan=getPlan(s); if(!plan||!plan.setupDone) return false;
    var t=targets(plan,s);
    s.goals=s.goals||{};
    var g=s.goals, changed=fillLimits(s, plan, g.calories);
    function set(k,v){ if(v!=null && g[k]!==v){ g[k]=v; changed=true; } }
    set('calories',t.kcal); set('protein',t.protein); set('carbs',t.carbs); set('fat',t.fat); set('fibre',t.fibre);
    set('bodyweight',plan.goalWeight);
    var bi=blockInfo(plan), d=today();   // remember the limit that applied today, so later changes don't rewrite past days
    if(bi && bi.type==='hard' && t.kcal && s.plan.cycle && plan.cycle.limits[d]!==t.kcal){ (s.plan.cycle.limits=s.plan.cycle.limits||{})[d]=t.kcal; changed=true; }
    return changed;
  }

  // Estimates real energy use from logged intake vs trend change.
  function adaptive(plan, s){
    s=s||loadState();
    var series=trend(s); if(series.length<4) return null;
    var end=series[series.length-1].date, start=addDays(end,-27);
    var inWin=series.filter(function(p){return p.date>=start;});
    if(inWin.length<4) return null;
    var span=daysBetween(inWin[0].date, end); if(span<14) return null;
    var meals=s.meals||{}, kcals=[];
    for(var d=inWin[0].date; d<=end; d=addDays(d,1)){
      var m=meals[d]; if(m&&m.length){ var k=m.reduce(function(a,x){return a+(+x.calories||0);},0); if(k>400) kcals.push(k); }
    }
    if(kcals.length<10) return null;
    var avg=kcals.reduce(function(a,b){return a+b;},0)/kcals.length;
    var dKg=inWin[inWin.length-1].trend-inWin[0].trend;
    var est=avg - dKg*KCAL_PER_KG/span;
    var suggest=Math.max(plan.sex==='f'?1200:1500, r(est - ratePerWeek(plan)*KCAL_PER_KG/7, 50));
    var current=targets(plan,s).kcal;
    return {tdee:r(est,50), avgIntake:r(avg,10), loggedDays:kcals.length, span:span, kgPerWeek:-dKg/span*7, suggest:suggest, current:current, differs: current ? Math.abs(suggest-current)>=100 : true};
  }

  // ---------- status ----------
  function status(plan, s){
    s=s||loadState();
    var lt=latestTrend(s);
    if(!lt) return {state:'none', text:'No weigh-ins yet.'};
    var tgt=targetOn(plan, lt.date), diff=lt.trend-tgt;
    var age=daysBetween(lt.date, today());
    var st = Math.abs(diff)<=0.5 ? 'on' : (diff<0 ? 'ahead' : 'behind');
    var text = st==='on' ? 'On the line.' : (st==='ahead' ? 'Ahead by '+Math.abs(diff).toFixed(1)+' kg.' : 'Behind by '+diff.toFixed(1)+' kg.');
    // Behind by more than 1 kg for 14+ days: offer a recalculated line.
    var series=trend(s), driftDays=0;
    for(var i=series.length-1;i>=0;i--){ if(series[i].trend-targetOn(plan,series[i].date)>1) driftDays=daysBetween(series[i].date, lt.date); else break; }
    return {state:st, text:text, trend:lt.trend, target:tgt, diff:diff, date:lt.date, staleDays:age, drift: diff>1 && driftDays>=14};
  }
  // Re-bases the line on today's trend, keeping the goal.
  function recalcPreview(plan, s){
    var lt=latestTrend(s||loadState()); if(!lt) return null;
    var p=merge(defaults(), JSON.parse(JSON.stringify(plan)));
    p.rebases=(p.rebases||[]).filter(function(x){ return x.date<today(); }).concat([{date:today(), kg:+lt.trend.toFixed(1)}]);
    return {plan:p, perWeek:ratePerWeek(p), pctBw: ratePerWeek(p)/lt.trend*100};
  }

  // ---------- days, training, season ----------
  function dayType(plan, d){
    d=d||today(); var dow=parse(d).getDay(), se=plan.season||{};
    if(d===today() && isAway(plan)) return {type:'away', label:'Away from home'};
    if(se.mode==='in' && (se.gameDays||[]).indexOf(dow)>-1) return {type:'game', label:'Game day'};
    if(se.mode==='in' && (se.noTrainDays||[]).indexOf(dow)>-1) return {type:'off', label:se.noTrainLabel||'No training'};
    if((plan.training.days||[]).indexOf(dow)>-1) return {type:'train', label:'Training day'};
    if(plan.training.makeUp===dow) return {type:'makeup', label:'Make-up day'};
    return {type:'rest', label:'Rest day'};
  }
  function gameWithin(plan, d, n){
    var se=plan.season||{}; if(se.mode!=='in'||!(se.gameDays||[]).length) return null;
    for(var i=0;i<=n;i++){ var x=addDays(d,i); if(se.gameDays.indexOf(parse(x).getDay())>-1) return {date:x, inDays:i}; }
    return null;
  }
  // The training page saves its current split's session names in hk_train.
  function rotationOrder(){ var t=loadJSON('hk_train'); return t && t.rotation && t.rotation.length ? t.rotation : ROTATION; }
  function rotationState(){
    var w=loadJSON('bp_weights')||{}, m=w._meta||{}, order=rotationOrder();
    var pos=(m.rotationPosition||0)%order.length;
    var swap = m.swapToday && m.swapToday.date===today() ? m.swapToday.session : null;
    return {pos:pos, next:swap||order[pos], swapped:!!swap, order:order};
  }
  // In season, no Legs within 2 days of a game. Returns the upper session to do instead.
  function legsSwap(plan, d, sessionName){
    if(!/^(Legs|Lower)/.test(sessionName||'')) return null;
    var g=gameWithin(plan, d||today(), 2); if(!g) return null;
    var order=rotationOrder(), i=order.indexOf(sessionName); if(i<0||order.length<2) return null;
    return {instead:order[(i+1)%order.length], game:g};
  }
  function weekBounds(d){ var m=mondayOf(d||today()); return {from:m, to:addDays(m,6)}; }
  function sessionsThisWeek(s){
    var b=weekBounds(), ws=(s||loadState()).workouts||[];
    var days={}; ws.forEach(function(w){ if(w.date>=b.from && w.date<=b.to && (w.type==='strength'||w.bpSession)) days[w.date+'|'+(w.bpSession||w.name)]=1; });
    return Object.keys(days).length;
  }
  // Training block start: plan setting, else derived from logged sessions, else next Monday.
  function blockStart(){
    var plan=getPlan(); if(plan && plan.training && plan.training.blockStart) return plan.training.blockStart;
    var ws=(loadState().workouts||[]).filter(function(w){return w.bpSession && w.bpWeek;}).sort(function(a,b){return a.date.localeCompare(b.date);});
    if(ws.length){ var w=ws[0]; return mondayOf(addDays(w.date, -7*(w.bpWeek-1))); }
    return mondayOnOrAfter(today());
  }
  function floorBonus(){
    var p=getPlan(), w=p&&p.setupDone&&p.goals.phases.length?week(p,loadState()):null;
    if(w&&w.goal&&w.goal.gym) return {floor:w.goal.gym, bonus:w.goal.gym+1};
    return p ? {floor:p.training.floor||3, bonus:p.training.bonus||4} : {floor:3, bonus:4};
  }

  // ---------- food today ----------
  function eatenOn(s, d){
    var m=(s.meals||{})[d]||[];
    return m.reduce(function(a,x){ a.kcal+=(+x.calories||0); a.protein+=(+x.protein||0); return a; }, {kcal:0, protein:0, n:m.length});
  }
  function lastActivityGap(s){
    var dates=[];
    Object.keys(s.meals||{}).forEach(function(d){ if((s.meals[d]||[]).length) dates.push(d); });
    (s.workouts||[]).forEach(function(w){ dates.push(w.date); });
    (s.bodyweight||[]).forEach(function(w){ dates.push(w.date); });
    dates=dates.filter(function(d){return d<today();}).sort();
    if(!dates.length) return null;
    return daysBetween(dates[dates.length-1], today());
  }

  // ---------- export / import ----------
  var EXPORT_KEYS=['ft6','fuel1','fuelPlan','bp_weights','mobility_v1','hk_coach_notes','hk_train','hk_kit','hk_notify'];
  function exportAll(){
    var out={app:'healthkick', exported:new Date().toISOString(), data:{}};
    EXPORT_KEYS.forEach(function(k){ var v=localStorage.getItem(k); if(v!=null) out.data[k]=v; });
    return JSON.stringify(out);
  }
  function importAll(json){
    var o=JSON.parse(json); if(!o||o.app!=='healthkick'||!o.data) throw new Error('Not a Health Kick export');
    Object.keys(o.data).forEach(function(k){ if(EXPORT_KEYS.indexOf(k)>-1) localStorage.setItem(k, o.data[k]); });
  }

  // One automatic copy of everything, taken before this version first changes anything.
  var SAFE='hk_backup_auto';
  function autoBackup(){ try{ if(localStorage.getItem(KEY) && !localStorage.getItem(SAFE)) localStorage.setItem(SAFE, exportAll()); }catch(e){ try{ localStorage.removeItem(SAFE); }catch(x){} } }
  function restoreAuto(){ var j=localStorage.getItem(SAFE); if(!j) return false; localStorage.removeItem('hk_train'); localStorage.removeItem('hk_train_draft'); importAll(j); return true; }
  function autoBackupDate(){ var o=loadJSON(SAFE); return o&&o.exported?ymd(new Date(o.exported)):null; }

  // Quick setup: blocks, weekly goals and a training split in one go, from next Monday.
  function quickSetup(o){
    var s=loadState(), p=getPlan(s); if(!p) return false;
    var mon=mondayOnOrAfter(today());
    p.startWeight=o.weight||p.startWeight; p.startDate=mon; p.kcalOverride=o.kcal||null; p.proteinOverride=o.protein||null;
    p.cycle.on=true; p.cycle.start=mon; p.training.blockStart=mon; p.rebases=[]; p.startGoal=null;
    p.fifths.on=true; p.fifths.start=mon; p.fifths.checks={};
    if(o.winter){ var y=+mon.slice(0,4), first=mondayOnOrAfter(y+'-03-29'); if(mon>y+'-08-29') first=mondayOnOrAfter((y+1)+'-03-29'); p.season.from=first; p.season.to=first.slice(0,4)+'-08-29'; if(!p.season.gameDays.length) p.season.gameDays=[0]; }
    refresh(p); p.goals.phases=suggestPhases(p); p.fifths.goals=suggestMajor(p); s.plan=p; applyTargets(s); if(!saveState(s)) return false;
    if((p.training.floor||3)<=3){
      try{
        var t=loadJSON('hk_train')||{}; t.split='full'; t.minutes=t.minutes||60; t.rotation=['Full A','Full B','Full C']; localStorage.setItem('hk_train',JSON.stringify(t));
        var w=loadJSON('bp_weights')||{}; if(w._meta){ w._meta.rotationPosition=0; w._meta.swapToday=null; w._meta.skipAt=null; w._meta.todayOverride=null; localStorage.setItem('bp_weights',JSON.stringify(w)); }
      }catch(e){}
    }
    return true;
  }
  // ---------- targets form: the one place to change goal, calories, protein and water ----------
  var START={goal:80, date:'2027-12-19', kcal:2000, protein:200, water:3000}, START_UNTIL='2027-03-01';
  function startSeen(){ try{ return !!localStorage.getItem('hk_start27'); }catch(e){ return true; } }
  function setSeen(){ try{ localStorage.setItem('hk_start27','1'); }catch(e){} }
  // Values worth offering: this year's starting targets, until they're used or turned down.
  function offer(plan, s){
    if(startSeen() || today()>=START_UNTIL) return null;
    var same=plan&&plan.setupDone&&plan.cycle.on&&plan.goalWeight===START.goal&&plan.goalDate===START.date&&plan.kcalOverride===START.kcal&&plan.proteinOverride===START.protein&&(s.goals||{}).water===START.water;
    return same?null:START;
  }
  function withTargets(plan, o){
    var p=merge(defaults(), JSON.parse(JSON.stringify(plan||{}))), was=JSON.stringify(suggestMajor(p))===JSON.stringify(p.fifths.goals);
    if(o.weight && o.weight!==p.startWeight){ p.startWeight=o.weight; p.rebases=[]; p.startGoal=null; }
    if(o.goal!==p.goalWeight){
      if(p.rebases.length){ if(!p.startGoal) p.startGoal=p.goalWeight; p.rebases.forEach(function(x){ if(x.date<today()&&!x.goal) x.goal=p.goalWeight; }); }
      p.goalWeight=o.goal;
    }
    p.goalDate=o.date; p.kcalOverride=o.kcal; p.proteinOverride=o.protein;
    ['age','height','sex'].forEach(function(k){ if(o[k]) p[k]=o[k]; });
    p.setupDone=true; refresh(p);
    if(p.fifths.on && p.fifths.goals.length && was) p.fifths.goals=suggestMajor(p);
    return p;
  }
  function saveTargets(o){
    var s=loadState(), first=!(s.plan&&s.plan.setupDone);
    if(first){ try{ var raw=localStorage.getItem('ft6'); if(raw) localStorage.setItem('hk_backup_pre_plan',raw); }catch(e){} }
    s.plan=withTargets(s.plan,o); s.goals=s.goals||{}; s.goals.water=o.water; applyTargets(s);
    if(!saveState(s)) return false;
    if(o.year && !quickSetup({weight:o.weight,kcal:o.kcal,protein:o.protein,winter:o.winter})) return false;
    setSeen(); return true;
  }
  // opts: preset (values to fill in), year (also start the blocks and fifths), save (button text)
  function targetForm(box, opts){
    opts=opts||{}; box.innerHTML='<div></div>'; box=box.firstChild; var U=opts.preset||opts.year?'a':'b', s=loadState(), plan=merge(defaults(), s.plan||{}), v=opts.preset||{}, g=s.goals||{}, set=s.plan&&plan.setupDone, t=set?targets(plan,s):{}, lt=latestTrend(s), mon=mondayOnOrAfter(today());
    var early=opts.year || !set || (plan.cycle.start && today()<=plan.cycle.start);
    function f(id,l,val,mode){ return '<div class="hk-field" style="min-width:0;margin:0"><label for="'+id+U+'">'+l+'</label><input id="'+id+U+'" '+(mode||'inputmode="decimal" type="text"')+' autocomplete="off" style="width:100%;box-sizing:border-box" value="'+esc(val==null?'':val)+'"></div>'; }
    var h='<div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-top:14px">'
      +(early?f('tfW','Weight now (kg)',plan.startWeight||(lt?+lt.trend.toFixed(1):null)):'')
      +f('tfG','Goal weight (kg)',v.goal||plan.goalWeight||g.bodyweight)+f('tfD','Goal date',v.date||plan.goalDate,'type="date"')
      +f('tfK','Calories',v.kcal||plan.kcalOverride||t.kcal||g.calories)+f('tfP','Protein (g)',v.protein||t.protein||g.protein)+f('tfL','Water (ml)',v.water||g.water||3000)
      +(plan.age?'':f('tfA','Age',null))+(plan.height?'':f('tfH','Height (cm)',null))
      +(plan.sex?'':'<div class="hk-field" style="min-width:0;margin:0"><label for="tfS'+U+'">Sex</label><select id="tfS'+U+'" style="width:100%"><option value="">Choose</option><option value="m">Male</option><option value="f">Female</option></select></div>')+'</div>'
      +(opts.year?'<label style="display:flex;gap:10px;align-items:center;font-size:13px;min-height:44px;margin-top:10px"><input id="tfY'+U+'" type="checkbox" checked style="width:22px;height:22px;flex-shrink:0;-webkit-appearance:auto;appearance:auto;accent-color:var(--hk-accent)">I play winter sport, April to August</label>':'')
      +'<div id="tfN'+U+'" role="status" style="font-size:13px;line-height:1.5;color:var(--hk-text-2);margin:12px 0"></div>'
      +'<div style="display:flex;gap:8px"><button type="button" class="hkt-b" id="tfGo'+U+'" style="min-height:46px;flex:1;font:700 14px var(--hk-font-body);color:var(--hk-accent-ink);background:var(--hk-accent);border:0;border-radius:var(--hk-r-pill)">'+(opts.save||'Save targets')+'</button><button type="button" class="hkt-b g" id="tfNo'+U+'" style="min-height:46px;padding:0 18px;font:700 14px var(--hk-font-body);color:var(--hk-text);background:var(--hk-surface-2);border:0;border-radius:var(--hk-r-pill)">'+(opts.no||'Cancel')+'</button></div>';
    box.innerHTML=h;
    function q(id){ return box.querySelector('#'+id+U); }
    function n(id){ var e=q(id); if(!e) return null; var x=parseFloat(e.value.replace(/[,\s]/g,'')); return isFinite(x)&&x>0?x:null; }
    function read(){ return {weight:n('tfW'),goal:n('tfG'),date:q('tfD').value,kcal:n('tfK'),protein:n('tfP'),water:n('tfL'),age:n('tfA'),height:n('tfH'),sex:q('tfS')?q('tfS').value:null,year:!!opts.year,winter:!!(q('tfY')&&q('tfY').checked)}; }
    function problem(o){
      function out(x,a,b){ return !x||x<a||x>b; }
      if(early&&out(o.weight,35,300)) return 'Add your weight now, in kg.';
      if(out(o.goal,35,300)) return 'Add a goal weight in kg.';
      if(!o.date||o.date<=addDays(opts.year?mon:today(),28)) return 'Pick a goal date at least a month away.';
      if(out(o.kcal,(o.sex||plan.sex)==='f'?1200:1500,5000)) return 'Calories need to be between '+((o.sex||plan.sex)==='f'?'1,200':'1,500')+' and 5,000.';
      if(out(o.protein,40,400)) return 'Protein needs to be between 40 and 400g.';
      if(o.protein*4+(o.goal*0.6)*9>o.kcal) return 'That much protein won\u2019t fit in those calories.';
      if(out(o.water,500,8000)) return 'Water is in ml, so 3 litres is 3000.';
      if(o.age&&out(o.age,16,100)) return 'Check your age.';
      if(o.height&&out(o.height,120,230)) return 'Height is in cm.';
      return '';
    }
    function show(){
      var o=read(), bad=problem(o), note=q('tfN'); note.style.color='';
      if(bad){ note.textContent=bad; return bad; }
      var p=withTargets(s.plan,o); if(opts.year){ p.startDate=mon; p.cycle.on=true; p.cycle.start=mon; refresh(p); }
      var fat=Math.max(r(o.kcal*0.25/9,5),r(0.6*o.goal,5)), carbs=Math.max(0,r((o.kcal-o.protein*4-fat*9)/4,5)), rw=ratePerWeek(p), wk=Math.abs(rw);
      note.innerHTML='The rest works itself out: <b style="color:var(--hk-text)">'+carbs+'g carbs, '+fat+'g fat, '+Math.max(25,Math.round(o.kcal/1000*14))+'g fibre</b>.'
        +(isFinite(wk)&&wk>0.005?' Your goal needs about '+wk.toFixed(2)+' kg a week'+(p.cycle.on?' in hard weeks':'')+'.':'')+(rw/(o.weight||p.startWeight)>0.01?' <b style="color:var(--hk-danger,#ff6b5e)">That\u2019s too fast to hold. Pick a later date.</b>':'');
      return '';
    }
    box.addEventListener('input',show); box.addEventListener('change',show); show();
    q('tfGo').onclick=function(){ var bad=show(); if(bad){ q('tfN').style.color='var(--hk-danger,#ff6b5e)'; return; } if(saveTargets(read())) location.reload(); else q('tfN').textContent='Couldn\u2019t save. Storage may be full.'; };
    q('tfNo').onclick=function(){ if(opts.cancel) opts.cancel(); };
  }
  function quickCard(el, plan, s){
    var o=offer(plan,s), year=!plan||!plan.setupDone||!plan.cycle.on&&!plan.goals.phases.length;
    if(!o && (!year || !plan || plan.goals.skip || plan.goalDate<=addDays(mondayOnOrAfter(today()),28))) return false;
    var mon=mondayOnOrAfter(today());
    el.insertAdjacentHTML('afterbegin','<div class="hkt" id="hkQuick"><div class="hkt-v">'+(o?'Set your targets':'Set up your year')+'</div><div class="hkt-s">'+(o?'Check these and save. ':'')+(year?'Starts '+fmtDate(mon,{weekday:'long',day:'numeric',month:'long'})+'. Four hard weeks, then two off, with weekly goals and a check-in every fifth of the year.':'Everything you\u2019ve logged stays as it is.')+'</div><div id="hkqF"></div></div>');
    targetForm(el.querySelector('#hkqF'),{preset:o,year:year,save:year?'Save and set up my year':'Save targets',no:'Not now',cancel:function(){
      setSeen(); var s2=loadState(), p=getPlan(s2); if(p&&year){ p.goals.skip=true; s2.plan=p; saveState(s2); } renderToday(el); }});
    return true;
  }

  // ---------- small SVG sparkline ----------
  function sparkline(plan, s, w, h){
    w=w||120; h=h||34;
    var series=trend(s).filter(function(p){return p.date>=addDays(today(),-56);});
    if(series.length<2) return '';
    var from=series[0].date, to=today(), span=Math.max(1,daysBetween(from,to));
    var vals=series.map(function(p){return p.trend;}).concat([targetOn(plan,from), targetOn(plan,to)]);
    var lo=Math.min.apply(null,vals), hi=Math.max.apply(null,vals), pad=(hi-lo)*0.15||0.5; lo-=pad; hi+=pad;
    function X(d){ return (daysBetween(from,d)/span*(w-4)+2).toFixed(1); }
    function Y(v){ return ((hi-v)/(hi-lo)*(h-4)+2).toFixed(1); }
    var tl='M'+X(from)+','+Y(targetOn(plan,from))+' L'+X(to)+','+Y(targetOn(plan,to));
    var pl=series.map(function(p,i){return (i?'L':'M')+X(p.date)+','+Y(p.trend);}).join(' ');
    return '<svg width="'+w+'" height="'+h+'" viewBox="0 0 '+w+' '+h+'" aria-hidden="true"><path d="'+tl+'" stroke="var(--hk-text-3,#5B616C)" stroke-dasharray="3 3" fill="none" stroke-width="1.2"/><path d="'+pl+'" stroke="var(--hk-accent,#3DDC84)" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  }

  function yearBar(y, d){
    return '<div style="display:flex;gap:4px;margin-top:9px" role="img" aria-label="Week '+y.week+' of '+y.total+'">'+y.parts.map(function(p){ var f=d<p.from?0:d>p.to?100:(daysBetween(p.from,d)+1)/(p.weeks*7)*100; return '<span style="flex:'+p.weeks+';height:7px;border-radius:4px;background:var(--hk-surface-2);overflow:hidden"><span style="display:block;height:7px;width:'+f.toFixed(0)+'%;background:var(--hk-accent)"></span></span>'; }).join('')+'</div>';
  }
  // ---------- Today card (Home) ----------
  function esc(x){ return String(x).replace(/[&<>"]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c];}); }
  // The year as a pitch: your goal line to theirs, one mown stripe per part, the ball at this week.
  function pitch(y, d){
    var W=390,Hh=132,n=y.parts.length, tot=y.total*7, f=Math.max(0,Math.min(1,y.week?(daysBetween(y.parts[0].from,d)+1)/tot:0)), x0=24, x1=W-24, bx=x0+(x1-x0)*f, g='', acc=0;
    y.parts.forEach(function(p,i){ var w=(x1-x0)*p.weeks/y.total, X=x0+acc; acc+=w; g+='<rect x="'+(i?X:0).toFixed(1)+'" width="'+((i?w:w+x0)+(i===n-1?x0:0)).toFixed(1)+'" height="'+Hh+'" fill="'+(i%2?'#2F9152':'#267F46')+'"/>'; });
    g+='<rect x="'+bx.toFixed(1)+'" width="'+(W-bx).toFixed(1)+'" height="'+Hh+'" fill="#071B2E" opacity=".34"/>';
    var L='fill="none" stroke="#fff" stroke-opacity=".6" stroke-width="1.6"';
    g+='<g '+L+'><path d="M'+x0+' 10H'+x1+'V122H'+x0+'zM'+W/2+' 10V122M'+x0+' 34H'+(x0+46)+'V98H'+x0+'M'+x0+' 50H'+(x0+17)+'V82H'+x0+'M'+x1+' 34H'+(x1-46)+'V98H'+x1+'M'+x1+' 50H'+(x1-17)+'V82H'+x1+'"/><circle cx="'+W/2+'" cy="66" r="24"/></g>';
    g+='<path d="M'+x1+' 54h14v24h-14M'+(x1+5)+' 54v24M'+(x1+9.5)+' 54v24M'+x1+' 60h14M'+x1+' 66h14M'+x1+' 72h14" fill="none" stroke="#fff" stroke-width="1.3"/>';
    if(f>0) g+='<path d="M'+x0+' 66L'+bx.toFixed(1)+' 66" stroke="var(--hk-pitch-ball,#FFD23F)" stroke-width="4" stroke-linecap="round"/>';
    g+='<path d="M'+(bx+13).toFixed(1)+' 66L'+(x1+6)+' 66" stroke="#fff" stroke-opacity=".75" stroke-width="2" stroke-dasharray="1 7" stroke-linecap="round"/>';
    g+='<g transform="translate('+bx.toFixed(1)+' 66)"><circle r="11.5" fill="#fff" stroke="#0B1C2C" stroke-width="1.6"/><path d="M0-4.6 4.4-1.4 2.7 3.7H-2.7L-4.4-1.4zM0-11V-4.6M10.4-3.4 4.4-1.4M6.5 8.9 2.7 3.7M-6.5 8.9-2.7 3.7M-10.4-3.4-4.4-1.4" fill="#0B1C2C" stroke="#0B1C2C" stroke-width="1.4"/></g>';
    return '<svg viewBox="0 0 '+W+' '+Hh+'" width="100%" style="display:block" role="img" aria-label="'+(y.week?'Week '+y.week+' of '+y.total:'Season not started')+', shown as a ball moving up a pitch">'+g+'</svg>';
  }
  // Good days in a row in the current hard block, up to yesterday.
  function goodRun(plan, s){
    var i=blockInfo(plan), n=0; if(!i||i.type!=='hard') return 0;
    for(var d=addDays(today(),-1); d>=i.block.from; d=addDays(d,-1)){ var v=dayVerdict(plan,s,d); if(v==='good') n++; else if(v!=='away') break; }
    return n;
  }
  function renderToday(el){
    if(!el) return;
    var s=loadState(), plan=getPlan(s), head0=document.getElementById('hk-home-head');
    var css='<style>.hkt{background:var(--hk-surface);border-radius:var(--hk-r-md);padding:16px;margin:12px 16px 0;color:var(--hk-text)}'
      +'.hkt-row{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:14px 0;border-top:1px solid var(--hk-border)}.hkt-row:first-of-type{border-top:0;padding-top:2px}.hkt-row:last-child{padding-bottom:2px}'
      +'.hkt-k{font-size:13px;color:var(--hk-text-2);margin-bottom:2px}.hkt-v{font-size:17px;font-weight:700;line-height:1.3}.hkt-s{font-size:13px;color:var(--hk-text-2);margin-top:3px;line-height:1.45}'
      +'.hkt-b{flex-shrink:0;text-decoration:none;font:700 13px var(--hk-font-body);color:var(--hk-accent-ink);background:var(--hk-accent);border-radius:var(--hk-r-pill);padding:0 17px;min-height:42px;display:inline-flex;align-items:center;justify-content:center;border:0;cursor:pointer}.hkt-b.g{background:var(--hk-surface-2);color:var(--hk-text)}'
      +'.hkt-hero{padding:18px 0 0}.hkt-top{display:flex;align-items:center;gap:16px;padding:0 20px 14px}.hkt-no{font:800 116px/.78 var(--hk-font-display);color:var(--hk-accent);letter-spacing:-.02em;padding:6px 0 4px}.hkt-of{font:800 27px/1.05 var(--hk-font-display)}.hkt-top p{font-size:13.5px;line-height:1.5;color:var(--hk-text-2);margin-top:6px}'
      +'.hkt-dates{display:flex;font-size:11.5px;color:var(--hk-text-2);padding:7px 24px 0}.hkt-dates span{text-align:right}'
      +'.hkt-next{display:flex;align-items:center;justify-content:space-between;gap:14px;margin:16px 16px 0;padding:18px 18px 18px 20px;border-radius:var(--hk-r-lg);background:var(--hk-accent);color:var(--hk-accent-ink);text-decoration:none}.hkt-next b{display:block;font:800 31px/1 var(--hk-font-display)}.hkt-next span{display:block;font-size:14px;font-weight:600;margin-top:6px;line-height:1.4}.hkt-next svg{flex-shrink:0}.hkt-next:active{transform:scale(.985)}'
      +'.hkt-num{font:800 28px/1 var(--hk-font-display)}.hkt-m{height:9px;border-radius:5px;background:var(--hk-surface-2);overflow:hidden;margin-top:9px}.hkt-m i{display:block;height:9px;border-radius:5px;background:var(--hk-accent)}'
      +'.hkt-goals{display:grid;gap:8px;margin-top:14px}.hkt-g{background:var(--hk-surface-2);border-radius:var(--hk-r-sm);padding:12px 4px 10px;text-align:center;font-size:12.5px;color:var(--hk-text-2);position:relative;overflow:hidden}.hkt-g b{display:block;font:800 25px/1 var(--hk-font-display);color:var(--hk-text);margin-bottom:5px}.hkt-g i{position:absolute;left:0;bottom:0;height:4px;background:var(--hk-accent)}.hkt-g.in{background:var(--hk-good);color:#06291A}.hkt-g.in b{color:#06291A}.hkt-g.in i{display:none}</style>';
    if(!plan||!plan.setupDone){
      el.innerHTML=css+'<div class="hkt"><div class="hkt-v">Set your goal</div>'
        +'<div class="hkt-s">Start weight, goal weight and a date. Targets for food and training follow from it.</div>'
        +'<div style="margin-top:14px"><a class="hkt-b" href="plan.html">Set up plan</a></div></div>';
      if(offer(plan,s)){ el.innerHTML=css; quickCard(el,plan,s); }
      return;
    }
    if(head0) head0.style.display='none';
    var d=today(), dt=dayType(plan,d), hold=inHold(plan,d), hr=new Date().getHours(), gap=lastActivityGap(s), away=dt.type==='away';
    var hello=gap!=null&&gap>=3?'Welcome back.':hr<12?'Good morning.':hr<17?'Good afternoon.':'Good evening.';
    // hero
    var yi=yearInfo(plan,d), bi=blockInfo(plan,d), run=goodRun(plan,s), line=bi&&!away?(bi.type==='hard'?'Hard day '+bi.day+' of '+bi.of+'. '+(run>1?run+' good days in a row.':bi.block.rest+' day break in the bank.'):'Break, day '+bi.day+' of '+bi.of+'. Enjoy it.'):away?'You\u2019re away, so everything eases off.':(dt.type==='game'?'Game day.':'')+(plan.cycle.on&&plan.cycle.start>d?' First hard block starts '+fmtDate(plan.cycle.start,{weekday:'long',day:'numeric',month:'long'})+'.':'');
    var hero='<div class="hkt-hero"><div class="hkt-top">'+(yi&&!yi.over?'<div class="hkt-no"'+(yi.week?' aria-label="Week '+yi.week+'"':'')+'>'+(yi.week||yi.startsIn)+'</div>':'')+'<div><div class="hkt-of">'+(yi&&!yi.over?(yi.week?'of '+yi.total+' weeks':yi.startsIn===1?'day to kick-off':'days to kick-off'):esc(DOW_LONG[parse(d).getDay()]))+'</div><p>'+hello+' '+line+'</p></div></div>';
    if(yi&&!yi.over) hero+=pitch(yi,d)+'<div class="hkt-dates" aria-hidden="true">'+yi.parts.map(function(p){ return '<span style="flex:'+p.weeks+'">'+fmtDate(p.to)+'</span>'; }).join('')+'</div>';
    hero+='</div>';
    // what to do next
    var rot=rotationState(), sw=legsSwap(plan,d,rot.next), t=targets(plan,s,d), e=eatenOn(s,d), wg=week(plan,s), due=checkDue(plan,d);
    var kLeft=t.kcal!=null?Math.round(t.kcal-e.kcal):null, pLeft=t.protein!=null?Math.round(t.protein-e.protein):null;
    var trained=(s.workouts||[]).some(function(w){ return w.date===d&&(w.type==='strength'||w.bpSession); }), gymNeed=wg.goal?wg.goal.gym-wg.done.gym:floorBonus().floor-sessionsThisWeek(s), sess=sw?sw.instead:rot.next, n;
    if(due!==null&&!away) n=[due?partName(plan)+' '+due+' check-in':'Take your measurements',due?'Measure up and reset your targets':'Weight, waist and a photo. Five minutes','progress.html#check'];
    else if(dt.type==='game') n=['Game day','No gym today. Log the match afterwards','index.html#sport'];
    else if(!trained&&!away&&gymNeed>0&&(dt.type==='train'||dt.type==='makeup')) n=['Train: '+sess,(sw?'Swapped, because there\u2019s a game coming. ':'')+(gymNeed===1?'This one scores your gym goal':gymNeed+' sessions to go this week'),'blueprint.html'];
    else if(hr>=11&&kLeft!=null&&kLeft>250) n=[hr>=16?'Log dinner':'Log lunch',pLeft>20?'Aim for '+Math.min(pLeft,hr>=16?pLeft:60)+'g of protein':'Protein\u2019s done. '+kLeft+' kcal left','aifood.html'];
    else if(!trained&&!away&&gymNeed>0) n=['Next up: '+sess,'Whenever you\u2019re ready','blueprint.html'];
    else if(!e.n) n=['Log breakfast','Start the day with protein','aifood.html'];
    else n=['Good day\u2019s work',trained?'Session done and food logged':'Food\u2019s on track. A walk would top it off','progress.html'];
    var next='<a class="hkt-next" href="'+n[2]+'"'+(n[2]==='index.html#sport'?' onclick="if(window.openM){openM(\'m-sport\');return false}"':'')+'><div><b>'+esc(n[0])+'</b><span>'+esc(n[1])+'</span></div><svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg></a>';
    // yesterday, if it still needs a call
    var y=addDays(d,-1), yb=blockInfo(plan,y), ask='';
    if(yb && yb.type==='hard' && !away && dayVerdict(plan,s,y)==='unlogged')
      ask='<div class="hkt"><div class="hkt-v">Was yesterday a good day?</div><div class="hkt-s">There\u2019s no full day of food logged'+(plan.cycle.unloggedBad?', so it counts as bad unless you say otherwise.':'.')+'</div><div style="display:flex;gap:8px;margin-top:13px"><button type="button" class="hkt-b" style="flex:1" data-mark="good">Good day</button><button type="button" class="hkt-b g" style="flex:1" data-mark="bad">Bad day</button></div></div>';
    // the week as a scoreline
    var goals='', NM={gym:'Gym',food:'Food',sprint:'Sprints',steps:'Steps'};
    if(wg.goal){ var ks=['gym','food','sprint','steps'].filter(function(k){ return wg.goal[k]>0; });
      goals='<a class="hkt" href="progress.html" style="display:block;text-decoration:none"><div style="display:flex;justify-content:space-between;align-items:baseline"><span class="hkt-v">'+(wg.hit===wg.count?'Perfect week':wg.hit>=wg.count-1?'Good week':'This week')+'</span><span style="font-size:14px;color:var(--hk-text-2)">'+wg.hit+' of '+wg.count+' scored</span></div><div class="hkt-goals" style="grid-template-columns:repeat('+ks.length+',1fr)">'
        +ks.map(function(k){ var a=wg.done[k], b=wg.goal[k], f=function(v){ return k==='steps'?Math.floor(v/1000)+'k':v; }; return '<div class="hkt-g'+(a>=b?' in':'')+'"><b>'+f(a)+'<span style="opacity:.6;font-size:17px">/'+f(b)+'</span></b>'+NM[k]+'<i style="width:'+Math.min(100,a/b*100)+'%"></i></div>'; }).join('')+'</div></a>'; }
    // food and weight
    var over=kLeft!=null&&kLeft<0;
    var food=kLeft==null?'<div class="hkt-v">Food targets need your details</div><div class="hkt-s"><a href="plan.html" style="color:var(--hk-accent)">Add age, height and sex</a></div>'
      :'<div style="display:grid;grid-template-columns:1fr 1fr;gap:18px"><div><span class="hkt-num">'+Math.abs(kLeft).toLocaleString()+'</span><div class="hkt-s">kcal '+(over?'over':'left')+' of '+t.kcal.toLocaleString()+'</div><div class="hkt-m"><i style="width:'+Math.min(100,e.kcal/t.kcal*100)+'%;'+(over?'background:var(--hk-danger)':'')+'"></i></div></div><div><span class="hkt-num">'+Math.max(0,pLeft)+'g</span><div class="hkt-s">protein to go of '+t.protein+'g</div><div class="hkt-m"><i style="width:'+Math.min(100,e.protein/t.protein*100)+'%;background:var(--hk-good)"></i></div></div></div>'+(hold?'<div class="hkt-s" style="margin-top:12px">'+(away?'Maintenance while you\u2019re away. Logging is optional.':'Break calories: about maintenance.')+'</div>':'');
    var st=status(plan,s), weigh=parse(d).getDay()===plan.weighDay;
    var weightV = st.state==='none' ? 'No weigh-ins yet' : '<span class="hkt-num">'+st.trend.toFixed(1)+'</span> kg trend', weightS = (weigh?'Weigh-in day. ':'')+(st.state==='none' ? 'Log a weight to start the line.' : st.text+(st.staleDays>=10?' Last weigh-in '+st.staleDays+' days ago.':''));
    el.innerHTML=css+hero+next+ask+goals+'<a class="hkt" href="aifood.html" style="display:block;text-decoration:none">'+food+'</a>'
      +'<div class="hkt"><div class="hkt-row"><div style="min-width:0"><div class="hkt-v">'+weightV+'</div><div class="hkt-s">'+weightS+'</div></div><a href="progress.html" style="text-decoration:none;display:flex;align-items:center;gap:10px">'+sparkline(plan,s,84,32)+'<span class="hkt-b g">'+(weigh?'Weigh in':'View')+'</span></a></div>'
      +'<div class="hkt-row"><div class="hkt-s" style="margin:0">'+(away?'Away since '+fmtDate(awayHold(plan).from)+'. The line picks up again when you\u2019re back.':'Going away? Training and food ease off until you\u2019re back.')+'</div><button class="hkt-b g" id="hktAway" type="button">'+(away?'I\u2019m back':'I\u2019m away')+'</button></div></div>'
      +(t.kcal?'<div class="hkt"><div class="hkt-row"><div style="min-width:0"><div class="hkt-v">Your targets</div><div class="hkt-s">'+t.kcal.toLocaleString()+' kcal, '+t.protein+'g protein, '+plan.goalWeight+' kg by '+fmtDate(plan.goalDate,{day:'numeric',month:'short',year:'numeric'})+'</div></div><button class="hkt-b g" id="hktEdit" type="button">Change</button></div></div>':'')
      +'<div id="hktRem"></div>';
    quickCard(el,plan,s);
    el.querySelectorAll('[data-mark]').forEach(function(b){ b.onclick=function(){ markDay(y,b.dataset.mark); renderToday(el); }; });
    var eb=el.querySelector('#hktEdit'); if(eb) eb.onclick=function(){ if(window.openM) openM('m-goals'); else location.href='plan.html'; };
    var ab=el.querySelector('#hktAway'); if(ab) ab.onclick=function(){ setAway(!away); location.reload(); };
    setTimeout(function(){ var N=window.HKNotify, r=el.querySelector('#hktRem'); if(!N||!r||N.isOn()||plan.goals.noRem||!('Notification' in window)) return;
      r.innerHTML='<div class="hkt"><div class="hkt-v">Want a nudge?</div><div class="hkt-s">The gym the night before, food at dinner, and your Sunday score.</div><div style="display:flex;gap:8px;margin-top:13px"><a class="hkt-b" style="flex:1" href="plan.html#reminders">Set up reminders</a><button type="button" class="hkt-b g" id="hktNoRem">No thanks</button></div></div>';
      r.querySelector('#hktNoRem').onclick=function(){ var s2=loadState(), p2=getPlan(s2); p2.goals.noRem=true; s2.plan=p2; saveState(s2); r.innerHTML=''; }; },400);
  }

  // Keep ft6.goals in step with the plan on every page load.
  autoBackup();
  try{ var s0=loadState(); if(s0.plan && applyTargets(s0)) saveState(s0); }catch(e){}

  window.HKPlan={
    today:today, addDays:addDays, daysBetween:daysBetween, mondayOf:mondayOf, mondayOnOrAfter:mondayOnOrAfter, fmtDate:fmtDate, parse:parse,
    DOW:DOW, DOW_LONG:DOW_LONG, ROTATION:ROTATION,
    loadState:loadState, saveState:saveState, defaults:defaults, getPlan:getPlan, savePlan:savePlan, merge:merge,
    inHold:inHold, manualHold:manualHold, blocks:blocks, blockInfo:blockInfo, dayVerdict:dayVerdict, costsADay:costsADay, markDay:markDay, dayLabel:dayLabel, refresh:refresh,
    phaseOn:phaseOn, week:week, months:months, suggestPhases:suggestPhases, holdTo:holdTo, isAway:isAway, setAway:setAway, awayHold:awayHold, ratePerWeek:ratePerWeek, targetOn:targetOn, linePoints:linePoints, checkpoints:checkpoints,
    dailyWeights:dailyWeights, trend:trend, latestTrend:latestTrend, trendAt:trendAt, weekAverage:weekAverage,
    mifflin:mifflin, tdee:tdee, targets:targets, impliedRate:impliedRate, applyTargets:applyTargets, adaptive:adaptive,
    status:status, recalcPreview:recalcPreview,
    dayType:dayType, gameWithin:gameWithin, rotationState:rotationState, legsSwap:legsSwap, sessionsThisWeek:sessionsThisWeek,
    blockStart:blockStart, floorBonus:floorBonus, eatenOn:eatenOn, lastActivityGap:lastActivityGap,
    yearInfo:yearInfo, yearBar:yearBar, pitch:pitch, goodRun:goodRun, partName:partName, checkDue:checkDue, majorGoal:majorGoal, suggestMajor:suggestMajor, liftsUp:liftsUp, recalc:recalc, applyRecalc:applyRecalc,
    quickSetup:quickSetup, targetForm:targetForm, restoreAuto:restoreAuto, autoBackupDate:autoBackupDate,
    exportAll:exportAll, importAll:importAll, sparkline:sparkline, renderToday:renderToday
  };
})();
