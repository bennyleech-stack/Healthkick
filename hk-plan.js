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
      season:{ mode:'off', gameDays:[], noTrainDays:[], noTrainLabel:'No training' },
      weighDay:0,
      household:{ adult1:'Adult 1', adult2:'Adult 2' },
      reviews:[]                      // [{weekOf, avg, note}]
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
  function getPlan(s){ s=s||loadState(); if(!s.plan) return null; return merge(defaults(), s.plan); }
  function savePlan(plan){
    var s=loadState();
    s.plan=plan;
    applyTargets(s);
    return saveState(s);
  }

  // ---------- holds and the line ----------
  // An open hold (Away mode switched on) runs from its start up to today.
  function holdTo(h){ return h.open ? (h.to && h.to>today() ? h.to : today()) : h.to; }
  function inHold(plan, d){
    return (plan.holds||[]).some(function(h){ var to=holdTo(h); return h.from && to && d>=h.from && d<=to; });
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
  function rotationState(){
    var w=loadJSON('bp_weights')||{}, m=w._meta||{};
    var pos=(m.rotationPosition||0)%ROTATION.length;
    var swap = m.swapToday && m.swapToday.date===today() ? m.swapToday.session : null;
    return {pos:pos, next:swap||ROTATION[pos], swapped:!!swap, order:ROTATION};
  }
  // In season, no Legs within 2 days of a game. Returns the upper session to do instead.
  function legsSwap(plan, d, sessionName){
    if(!/^Legs/.test(sessionName||'')) return null;
    var g=gameWithin(plan, d||today(), 2); if(!g) return null;
    var i=ROTATION.indexOf(sessionName);
    return {instead:ROTATION[(i+1)%ROTATION.length], game:g};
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
  function floorBonus(){ var p=getPlan(); return p ? {floor:p.training.floor||3, bonus:p.training.bonus||4} : {floor:3, bonus:4}; }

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
  var EXPORT_KEYS=['ft6','fuel1','fuelPlan','bp_weights','mobility_v1','hk_coach_notes'];
  function exportAll(){
    var out={app:'healthkick', exported:new Date().toISOString(), data:{}};
    EXPORT_KEYS.forEach(function(k){ var v=localStorage.getItem(k); if(v!=null) out.data[k]=v; });
    return JSON.stringify(out);
  }
  function importAll(json){
    var o=JSON.parse(json); if(!o||o.app!=='healthkick'||!o.data) throw new Error('Not a Health Kick export');
    Object.keys(o.data).forEach(function(k){ if(EXPORT_KEYS.indexOf(k)>-1) localStorage.setItem(k, o.data[k]); });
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
    var head = (gap!=null && gap>=3) ? 'Welcome back. Here\u2019s today.' : DOW_LONG[parse(d).getDay()]+' \u00b7 '+(hold && dt.type!=='away'?'Hold week':dt.label);
    if(gap!=null && gap>=3) head += ' '+(hold && dt.type!=='away'?'Hold week':dt.label)+'.';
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
    el.innerHTML=css+'<div class="hkt"><div class="hkt-h">'+esc(head)+'</div>'
      +'<div class="hkt-row"><div><div class="hkt-k">Train</div><div class="hkt-v">'+trainV+'</div><div class="hkt-s">'+trainSub+'</div></div>'+trainBtn+'</div>'
      +'<div class="hkt-row"><div><div class="hkt-k">Food</div><div class="hkt-v hkt-num">'+foodV+'</div><div class="hkt-s">'+foodS+'</div></div><a class="hkt-b g" href="aifood.html">Log</a></div>'
      +'<div class="hkt-row"><div style="min-width:0"><div class="hkt-k">Weight</div><div class="hkt-v hkt-num">'+weightV+'</div><div class="hkt-s">'+weightS+'</div></div>'
      +'<a href="progress.html" style="text-decoration:none;display:flex;align-items:center;gap:8px">'+sparkline(plan,s,90,30)+'<span class="hkt-b g">'+(weigh?'Weigh':'View')+'</span></a></div>'
      +'<div class="hkt-row" style="padding-bottom:0"><div class="hkt-s">'+(away?'Away since '+fmtDate(awayHold(plan).from)+'. The line picks up again when you\u2019re back.':'Away from home? Training and food ease off until you\u2019re back.')+'</div>'
      +'<button class="hkt-b g" id="hktAway" type="button">'+(away?'I\u2019m back':'I\u2019m away')+'</button></div>'
      +'</div>';
    var ab=el.querySelector('#hktAway'); if(ab) ab.onclick=function(){ setAway(!away); location.reload(); };
  }

  // Keep ft6.goals in step with the plan on every page load.
  try{ var s0=loadState(); if(s0.plan && applyTargets(s0)) saveState(s0); }catch(e){}

  window.HKPlan={
    today:today, addDays:addDays, daysBetween:daysBetween, mondayOf:mondayOf, mondayOnOrAfter:mondayOnOrAfter, fmtDate:fmtDate, parse:parse,
    DOW:DOW, DOW_LONG:DOW_LONG, ROTATION:ROTATION,
    loadState:loadState, saveState:saveState, defaults:defaults, getPlan:getPlan, savePlan:savePlan, merge:merge,
    inHold:inHold, holdTo:holdTo, isAway:isAway, setAway:setAway, awayHold:awayHold, ratePerWeek:ratePerWeek, targetOn:targetOn, linePoints:linePoints, checkpoints:checkpoints,
    dailyWeights:dailyWeights, trend:trend, latestTrend:latestTrend, trendAt:trendAt, weekAverage:weekAverage,
    mifflin:mifflin, tdee:tdee, targets:targets, impliedRate:impliedRate, applyTargets:applyTargets, adaptive:adaptive,
    status:status, recalcPreview:recalcPreview,
    dayType:dayType, gameWithin:gameWithin, rotationState:rotationState, legsSwap:legsSwap, sessionsThisWeek:sessionsThisWeek,
    blockStart:blockStart, floorBonus:floorBonus, eatenOn:eatenOn, lastActivityGap:lastActivityGap,
    exportAll:exportAll, importAll:importAll, sparkline:sparkline, renderToday:renderToday
  };
})();
