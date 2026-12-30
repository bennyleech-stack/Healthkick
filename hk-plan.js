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
      goals:{ phases:[], steps:{} }   // phases: [{name, from, gym, food, sprint, steps}], steps: {monday: average}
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
    var done={ gym:Object.keys(days(s.workouts,function(w){ return w.type==='strength'||w.bpSession; })).length, food:food, sprint:Object.keys(run).length, steps:plan.goals.steps[mon]||0 };
    // Mostly a break week: tick over with two gym sessions and one easy run, no food goal.
    var easy=hard<4, goal=ph?{ gym:easy?Math.min(2,ph.gym):ph.gym, food:easy?0:Math.max(1,Math.round(ph.food*hard/7)), sprint:ph.sprint, steps:ph.steps }:null;
    var out={from:mon, to:sun, phase:ph, easy:easy, goal:goal, done:done, hit:0, count:0};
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
  function ratePerDay(plan){
    var total=activeDays(plan, plan.startDate, plan.goalDate);
    if(!total || plan.startWeight==null || plan.goalWeight==null) return 0;
    return (plan.startWeight-plan.goalWeight)/total;   // kg lost per active day
  }
  function ratePerWeek(plan){ return ratePerDay(plan)*7; }
  function targetOn(plan, d){
    if(plan.startWeight==null) return null;
    if(d<=plan.startDate) return plan.startWeight;
    var end = d>plan.goalDate ? plan.goalDate : d;
    return plan.startWeight - ratePerDay(plan)*activeDays(plan, plan.startDate, end);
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

  // Writes the plan's targets into ft6.goals so existing apps use them.
  function applyTargets(s){
    var plan=getPlan(s); if(!plan||!plan.setupDone) return false;
    var t=targets(plan,s);
    s.goals=s.goals||{};
    var g=s.goals, changed=false;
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
    p.startWeight=+lt.trend.toFixed(1); p.startDate=today();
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
  var EXPORT_KEYS=['ft6','fuel1','fuelPlan','bp_weights','mobility_v1','hk_coach_notes', 'hk_train'];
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
    p.cycle.on=true; p.cycle.start=mon; p.training.blockStart=mon;
    if(o.winter){ var y=+mon.slice(0,4), first=mondayOnOrAfter(y+'-03-29'); if(mon>y+'-08-29') first=mondayOnOrAfter((y+1)+'-03-29'); p.season.from=first; p.season.to=first.slice(0,4)+'-08-29'; if(!p.season.gameDays.length) p.season.gameDays=[0]; }
    refresh(p); p.goals.phases=suggestPhases(p); s.plan=p; applyTargets(s); if(!saveState(s)) return false;
    if((p.training.floor||3)<=3){
      try{
        var t=loadJSON('hk_train')||{}; t.split='full'; t.minutes=t.minutes||60; t.rotation=['Full A','Full B','Full C']; localStorage.setItem('hk_train',JSON.stringify(t));
        var w=loadJSON('bp_weights')||{}; if(w._meta){ w._meta.rotationPosition=0; w._meta.swapToday=null; w._meta.skipAt=null; w._meta.todayOverride=null; localStorage.setItem('bp_weights',JSON.stringify(w)); }
      }catch(e){}
    }
    return true;
  }
  function quickCard(el, plan, s){
    if(plan.cycle.on || plan.goals.phases.length || plan.goals.skip || plan.goalDate<=addDays(mondayOnOrAfter(today()),28)) return;
    var t=targets(plan,s,today()), mon=mondayOnOrAfter(today());
    function f(id,l,v){ return '<div class="hk-field" style="flex:1;min-width:0"><label for="'+id+'">'+l+'</label><input id="'+id+'" inputmode="decimal" style="width:100%" value="'+(v==null?'':v)+'"></div>'; }
    el.insertAdjacentHTML('afterbegin','<div class="hkt" id="hkQuick"><div class="hkt-v">Set up your year</div><div class="hkt-s">Starts '+fmtDate(mon,{weekday:'long',day:'numeric',month:'long'})+'. Four hard weeks, then two off, with weekly goals and full body training. Your goal stays '+esc(plan.goalWeight)+' kg by '+fmtDate(plan.goalDate,{day:'numeric',month:'long',year:'numeric'})+'.</div>'
      +'<div style="display:flex;gap:8px;margin-top:12px;align-items:flex-end">'+f('hkqW','Weight (kg)',plan.startWeight)+f('hkqK','Calories',t.kcal)+f('hkqP','Protein (g)',t.protein)+'</div>'
      +'<label style="display:flex;gap:10px;align-items:center;font-size:13px;min-height:44px;margin-top:8px"><input id="hkqS" type="checkbox" checked style="width:22px;height:22px;flex-shrink:0;-webkit-appearance:auto;appearance:auto;accent-color:var(--hk-accent)">I play winter sport, April to August</label>'
      +'<div style="display:flex;gap:8px;margin-top:6px"><button type="button" class="hkt-b" id="hkqGo" style="min-height:44px;flex:1;font-size:14px">Set it up</button><button type="button" class="hkt-b g" id="hkqNo" style="min-height:44px">Not now</button></div></div>');
    function n(id){ var v=parseFloat(el.querySelector('#'+id).value); return isFinite(v)&&v>0?v:null; }
    el.querySelector('#hkqGo').onclick=function(){ if(quickSetup({weight:n('hkqW'),kcal:n('hkqK'),protein:n('hkqP'),winter:el.querySelector('#hkqS').checked})) location.reload(); };
    el.querySelector('#hkqNo').onclick=function(){ var s2=loadState(), p=getPlan(s2); p.goals.skip=true; s2.plan=p; saveState(s2); renderToday(el); };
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

  // ---------- Today card (Home) ----------
  function esc(x){ return String(x).replace(/[&<>"]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c];}); }
  function renderToday(el){
    if(!el) return;
    var s=loadState(), plan=getPlan(s);
    var css='<style>.hkt{background:var(--hk-surface);border:1px solid var(--hk-border);border-radius:var(--hk-r-md);padding:16px;margin:12px 16px 0;color:var(--hk-text)}'
      +'.hkt-row{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:12px 0;border-top:1px solid var(--hk-border)}.hkt-row:first-of-type{border-top:0;padding-top:4px}'
      +'.hkt-k{font-size:10px;letter-spacing:1.2px;text-transform:uppercase;color:var(--hk-text-3);font-weight:700;margin-bottom:3px}'
      +'.hkt-v{font-size:15px;font-weight:700}.hkt-s{font-size:12px;color:var(--hk-text-2);margin-top:2px;line-height:1.4}'
      +'.hkt-b{flex-shrink:0;text-decoration:none;font-size:12px;font-weight:700;color:var(--hk-accent-ink);background:var(--hk-accent);border-radius:var(--hk-r-pill);padding:8px 14px;border:0}'
      +'.hkt-b.g{background:transparent;color:var(--hk-text);border:1px solid var(--hk-border-2)}'
      +'.hkt-h{font-size:12px;color:var(--hk-text-2);margin-bottom:8px}.hkt-num{font-family:"JetBrains Mono",monospace}</style>';
    if(!plan||!plan.setupDone){
      el.innerHTML=css+'<div class="hkt"><div class="hkt-k">Plan</div><div class="hkt-v">Set your goal</div>'
        +'<div class="hkt-s">Start weight, goal weight and a date. Targets for food and training follow from it.</div>'
        +'<div style="margin-top:12px"><a class="hkt-b" href="plan.html">Set up plan</a></div></div>';
      return;
    }
    var d=today(), dt=dayType(plan,d), hold=inHold(plan,d);
    var gap=lastActivityGap(s);
    var head = (gap!=null && gap>=3) ? 'Welcome back. Here\u2019s today.' : DOW_LONG[parse(d).getDay()]+' \u00b7 '+(dt.type!=='away'&&dayLabel(plan,d)?dayLabel(plan,d)+' \u00b7 ':'')+dt.label;
    if(gap!=null && gap>=3) head += ' '+(dt.type!=='away'&&dayLabel(plan,d)||dt.label)+'.';
    // training
    var rot=rotationState(), sw=legsSwap(plan,d,rot.next);
    var fb=floorBonus(), done=sessionsThisWeek(s);
    var trainSub = done+' of '+fb.floor+' this week'+(done>=fb.floor?' \u00b7 floor done':'');
    var trainV = 'Next: '+esc(rot.next);
    if(dt.type==='game') { trainV='Game today'; trainSub='No gym. '+trainSub; }
    else if(sw) trainSub = 'Game '+(sw.game.inDays===1?'tomorrow':'in '+sw.game.inDays+' days')+', so '+esc(sw.instead)+' instead. '+trainSub;
    var trainBtn = dt.type==='game' ? '' : '<a class="hkt-b'+(dt.type==='train'||dt.type==='makeup'?'':' g')+'" href="blueprint.html">Train</a>';
    var away = dt.type==='away';
    if(away){ trainV='Floor paused'; trainSub='If there\u2019s a gym, '+esc(rot.next)+' is next. If not, 20 minutes of push-ups, split squats and a walk is plenty. Sessions still count.'; trainBtn='<a class="hkt-b g" href="blueprint.html">Train</a>'; }
    // food
    var t=targets(plan,s,d), e=eatenOn(s,d);
    var kLeft=t.kcal!=null?Math.round(t.kcal-e.kcal):null, pLeft=t.protein!=null?Math.round(t.protein-e.protein):null;
    var foodV = kLeft==null ? 'Targets need your details' : (kLeft>=0? kLeft+' kcal left':Math.abs(kLeft)+' kcal over');
    var foodS = pLeft==null ? '<a href="plan.html" style="color:var(--hk-accent)">Add age, height and sex</a>' : (pLeft>0? pLeft+' g protein to go':'Protein done')+' \u00b7 target '+t.kcal+' kcal / '+t.protein+' g'+(hold?' (maintenance)':'');
    if(away && t.kcal){ foodV='About '+t.kcal+' kcal'; foodS='Maintenance while away. Logging optional: a protein at each meal and go easy on drinks.'; }
    // weight
    var st=status(plan,s), weigh=parse(d).getDay()===plan.weighDay, wk=weekAverage(s,d);
    var weightV = st.state==='none' ? 'No weigh-ins yet' : st.trend.toFixed(1)+' kg trend';
    var weightS = st.state==='none' ? 'Log a weight to start the line.' : st.text+(st.staleDays>=10?' Last weigh-in '+st.staleDays+' days ago.':'');
    if(weigh) weightS = 'Weigh-in day. '+weightS;
    // yesterday, if it still needs a call
    var y=addDays(d,-1), yb=blockInfo(plan,y), ask='';
    if(yb && yb.type==='hard' && !away && dayVerdict(plan,s,y)==='unlogged')
      ask='<div class="hkt-row"><div><div class="hkt-k">Yesterday</div><div class="hkt-v">Was it a good day?</div><div class="hkt-s">No full day of food logged'+(plan.cycle.unloggedBad?', so it counts as bad unless you say otherwise.':'.')+'</div></div><div style="display:flex;gap:6px;flex-shrink:0"><button type="button" class="hkt-b" data-mark="good">Good</button><button type="button" class="hkt-b g" data-mark="bad">Bad</button></div></div>';
    var wg=week(plan,s), goals='';
    if(wg.goal){ var bi=blockInfo(plan,d); goals='<div class="hkt-row"><div><div class="hkt-k">This week</div><div class="hkt-v">'+wg.hit+' of '+wg.count+' goals hit</div><div class="hkt-s">'+(bi?(bi.type==='hard'?'Next break: '+bi.block.rest+' days from '+fmtDate(bi.block.restFrom)+'.':'Next hard block starts '+fmtDate(addDays(bi.block.restTo,1))+'.'):(plan.cycle.on&&plan.cycle.start>d?'First hard block starts '+fmtDate(plan.cycle.start)+'.':esc(wg.phase.name)))+'</div></div><a class="hkt-b g" href="progress.html">See</a></div>'; }
    else if(plan.cycle.on && plan.cycle.start>d) goals='<div class="hkt-row"><div><div class="hkt-k">Coming up</div><div class="hkt-v">First hard block starts '+fmtDate(plan.cycle.start,{weekday:'long',day:'numeric',month:'long'})+'</div><div class="hkt-s">Nothing counts until then.</div></div><a class="hkt-b g" href="progress.html">See</a></div>';
    el.innerHTML=css+'<div class="hkt"><div class="hkt-h">'+esc(head)+'</div>'+ask
      +'<div class="hkt-row"><div><div class="hkt-k">Train</div><div class="hkt-v">'+trainV+'</div><div class="hkt-s">'+trainSub+'</div></div>'+trainBtn+'</div>'
      +'<div class="hkt-row"><div><div class="hkt-k">Food</div><div class="hkt-v hkt-num">'+foodV+'</div><div class="hkt-s">'+foodS+'</div></div><a class="hkt-b g" href="aifood.html">Log</a></div>'
      +'<div class="hkt-row"><div style="min-width:0"><div class="hkt-k">Weight</div><div class="hkt-v hkt-num">'+weightV+'</div><div class="hkt-s">'+weightS+'</div></div>'
      +'<a href="progress.html" style="text-decoration:none;display:flex;align-items:center;gap:8px">'+sparkline(plan,s,90,30)+'<span class="hkt-b g">'+(weigh?'Weigh':'View')+'</span></a></div>'
      +goals
      +'<div class="hkt-row" style="padding-bottom:0"><div class="hkt-s">'+(away?'Away since '+fmtDate(awayHold(plan).from)+'. The line picks up again when you\u2019re back.':'Away from home? Training and food ease off until you\u2019re back.')+'</div>'
      +'<button class="hkt-b g" id="hktAway" type="button">'+(away?'I\u2019m back':'I\u2019m away')+'</button></div>'
      +'</div>';
    quickCard(el,plan,s);
    el.querySelectorAll('[data-mark]').forEach(function(b){ b.onclick=function(){ markDay(y,b.dataset.mark); renderToday(el); }; });
    var ab=el.querySelector('#hktAway'); if(ab) ab.onclick=function(){ setAway(!away); location.reload(); };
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
    quickSetup:quickSetup, restoreAuto:restoreAuto, autoBackupDate:autoBackupDate,
    exportAll:exportAll, importAll:importAll, sparkline:sparkline, renderToday:renderToday
  };
})();
