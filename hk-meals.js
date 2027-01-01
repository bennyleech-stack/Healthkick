/* Health Kick: My meals on the Food page. Meals live in ft6.savedMeals, next to older favourites.
   slots: which meal tabs a meal shows under. No slots means it shows under all of them. */
(function(){
'use strict';
// Each is one serve: kcal, protein, carbs, fat, fibre. Estimates from typical label values.
var PACK=[
  ['Oats and WPI',['Breakfast','Pre-Workout'],300,33,31,4,5,'50g oats made with water, 30g WPI, black coffee.'],
  ['Boiled egg',['Breakfast','Snack','Post-Workout'],70,6,0.5,5,0,'1 large egg. Pick 2 serves for two eggs.'],
  ['Honey BBQ chicken, potatoes and veg',['Lunch'],645,59,60,17,10,'A fifth of the batch: 200g raw chicken, 200g raw potato and the creamy parmesan sauce, plus 200g green veg. No oil on the potatoes.'],
  ['Gochujang popcorn chicken, rice and veg',['Lunch'],595,56,72,8,8,'200g raw chicken, 50g dry rice and a share of the glaze, plus 200g veg. For five serves, cook 1kg chicken and 250g rice.'],
  ['Tuna noodle cup',['Lunch'],475,54,28,13,3,'Backup lunch. 1 Qetoe cup, 1 sweet chilli tuna tin and 1 springwater tin (95g each).'],
  ['Tuna noodle cup, 2 sweet chilli tins',['Lunch'],545,53,39,16,4,'Backup lunch. 1 Qetoe cup and 2 sweet chilli tuna tins (95g each).'],
  ['Sticky beef, rice and veg',['Dinner'],630,54,65,16,9,'200g raw lean mince (5% fat), 50g dry rice, a third of the original sauce and 250g green veg. No sriracha mayo.'],
  ['Pesto salmon, potato and veg',['Dinner'],630,40,42,31,13,'150g salmon, 1 tbsp pesto (20g), 200g raw potato and 250g veg. No added oil.'],
  ['Teriyaki salmon, rice and veg',['Dinner'],610,40,60,22,9,'150g salmon, 1 tbsp soy, 2 tsp honey, garlic, ginger, 50g dry rice and 250g veg.'],
  ['Lasagna and salad',['Dinner'],630,47,60,20,7,'A quarter of the tray, made with 500g lean mince and no ricotta, plus a big salad.'],
  ['Sesame popcorn chicken, potatoes and veg',['Dinner'],630,56,74,10,10,'A quarter of the batch: 200g raw chicken, 225g raw potato and a share of the glaze, plus 200g veg.'],
  ['Greek yoghurt, WPI and fruit',['Snack'],305,48,25,2,4,'Dessert. 200g low-fat Greek yoghurt, 30g WPI and 150g berries or fruit.'],
  ['Japanese chicken curry, rice and veg',['Lunch','Dinner'],590,55,61,13,9,'A fifth of the batch: 200g raw chicken, 40g dry rice and a share of the curry, plus 150g green veg. Batch: 1kg chicken breast, 4 curry roux blocks (110g), 300g cauliflower, 1 potato, 2 carrots, 1 onion, half an apple, 2 garlic cloves, 1 tsp each ginger and oil, 4 cups water. Cook 200g dry rice.',2]
];
var PACK_V=2;   // raise this, and put the number last on each new meal, to send meals to phones that already have the earlier ones
var TABS=['Breakfast','Lunch','Dinner','Snack','Pre-Workout','Post-Workout'], all=false, cur=null, serves=1, editing=false, el=null;
function $(i){return document.getElementById(i);}
function esc(x){return String(x==null?'':x).replace(/[&<>"']/g,function(c){return '&#'+c.charCodeAt(0)+';';});}
function r1(x){return Math.round(x*10)/10;}
function seed(){
  var s=load(), had=s.mealPack||0; if(had>=PACK_V)return; s.savedMeals=s.savedMeals||[]; var t=Date.now();
  PACK.forEach(function(p,i){if((p[8]||1)>had&&!s.savedMeals.some(function(m){return m.name===p[0];}))s.savedMeals.push({id:t+i,name:p[0],description:p[0],slots:p[1],calories:p[2],protein:p[3],carbs:p[4],fat:p[5],fibre:p[6],what:p[7]});});
  s.mealPack=PACK_V; save(s);
}
function find(id){return (load().savedMeals||[]).filter(function(m){return m.id===id;})[0];}
function draw(){
  var box=$('saved-list'); if(!box)return;
  var L=load().savedMeals||[], on=function(m){return !m.slots||!m.slots.length||m.slots.indexOf(_tab)>-1;}, show=all?L:L.filter(on);
  show=show.slice().sort(function(a,b){return (b.slots?1:0)-(a.slots?1:0);});
  box.innerHTML=(show.length?show.map(function(m){return '<div class="mm"><button type="button" class="mm-o" data-m="open" data-id="'+m.id+'"><b>'+esc(m.name)+'</b><span>'+Math.round(m.calories)+' kcal, '+Math.round(m.protein||0)+'g protein</span></button><button type="button" class="mm-l" data-m="log" data-id="'+m.id+'" aria-label="Log '+esc(m.name)+'">Log</button></div>';}).join(''):'<div class="empty-msg" style="padding:10px 0">No '+_tab.toLowerCase()+' meals saved yet.</div>')
    +'<div class="mm-f"><button type="button" data-m="new">Add a meal</button>'+(L.length>L.filter(on).length||all?'<button type="button" data-m="all">'+(all?'Show '+_tab.toLowerCase()+' only':'Show all '+L.length)+'</button>':'')+'</div>';
}
function log(m,n){
  var now=new Date(), d=vd(), s=load(); s.meals=s.meals||{}; (s.meals[d]=s.meals[d]||[]).push({id:Date.now(),type:_tab,time:('0'+now.getHours()).slice(-2)+':'+('0'+now.getMinutes()).slice(-2),description:m.name+(n===1?'':' ('+(n===0.5?'half':n)+' serve'+(n>1?'s':'')+')'),calories:Math.round(m.calories*n),protein:r1((m.protein||0)*n),carbs:r1((m.carbs||0)*n),fat:r1((m.fat||0)*n),fibre:r1((m.fibre||0)*n)});
  save(s); render(); toast('Logged as '+_tab+(isToday()?'':', '+fds(d)));
}
function close(){el.classList.remove('show');cur=null;}
function sheet(){
  var m=cur, h='<div class="sheet"><div class="sheet-handle"></div>';
  if(editing){
    var F=[['calories','Calories'],['protein','Protein (g)'],['carbs','Carbs (g)'],['fat','Fat (g)'],['fibre','Fibre (g)']];
    h+='<div class="sheet-name">'+(m.id?'Edit meal':'New meal')+'</div><div class="hk-field"><label for="mm_name">Name</label><input id="mm_name" maxlength="80" value="'+esc(m.name)+'"></div><div class="hk-field" style="margin-top:10px"><label for="mm_what">What\u2019s in it</label><textarea id="mm_what">'+esc(m.what)+'</textarea></div><div class="mm-g">'
      +F.map(function(f){return '<div class="hk-field" style="min-width:0"><label for="mm_'+f[0]+'">'+f[1]+'</label><input id="mm_'+f[0]+'" inputmode="decimal" style="width:100%" value="'+(m[f[0]]==null?'':m[f[0]])+'"></div>';}).join('')+'</div><fieldset class="mm-s"><legend>Show under</legend>'+TABS.map(function(t){return '<label><input type="checkbox" value="'+t+'"'+((m.slots||[]).indexOf(t)>-1?' checked':'')+'>'+t+'</label>';}).join('')+'</fieldset><p id="mm_err" role="alert"></p>'
      +'<button type="button" class="conf-btn" data-m="save">Save meal</button><button type="button" class="cancel-btn" data-m="close">Cancel</button>'+(m.id?'<button type="button" class="mm-d" data-m="del">Delete meal</button>':'');
  } else {
    var n=serves, c=function(v,l){return '<div class="smc"><div class="smc-v">'+v+'</div><div class="smc-l">'+l+'</div></div>';};
    h+='<div class="sheet-name">'+esc(m.name)+'</div>'+(m.what?'<p class="mm-w">'+esc(m.what)+'</p>':'')+'<div class="sheet-macs">'+c(Math.round(m.calories*n),'kcal')+c(Math.round((m.protein||0)*n)+'g','protein')+c(Math.round((m.carbs||0)*n)+'g','carbs')+c(Math.round((m.fat||0)*n)+'g','fat')+'</div>'
      +'<div class="mm-n" role="group" aria-label="Serves">'+[0.5,1,1.5,2].map(function(x){return '<button type="button" data-m="n" data-n="'+x+'" aria-pressed="'+(x===n)+'">'+(x===0.5?'Half':x)+(x===1?' serve':x>1?' serves':'')+'</button>';}).join('')+'</div>'
      +'<button type="button" class="conf-btn" data-m="logn">Log as '+_tab+'</button><button type="button" class="cancel-btn" data-m="edit">Edit this meal</button><button type="button" class="cancel-btn" data-m="close">Close</button>';
  }
  el.innerHTML=h+'</div>'; el.classList.add('show');
}
function keep(){
  function n(k){var v=String($('mm_'+k).value).replace(',','.').trim(),x=v===''?0:parseFloat(v);return isFinite(x)&&x>=0?x:NaN;}
  var o={name:$('mm_name').value.trim(),what:$('mm_what').value.trim(),calories:Math.round(n('calories')),protein:n('protein'),carbs:n('carbs'),fat:n('fat'),fibre:n('fibre'),slots:[].map.call(el.querySelectorAll('.mm-s input:checked'),function(x){return x.value;})}, e='';
  if(!o.name)e='Give the meal a name.'; else if(!(o.calories>0&&o.calories<=5000))e='Add the calories for one serve.'; else if([o.protein,o.carbs,o.fat,o.fibre].some(function(x){return !(x<=500);}))e='Check the protein, carbs, fat and fibre.';
  if(e){$('mm_err').textContent=e;return;}
  o.description=o.name; var s=load(), L=s.savedMeals=s.savedMeals||[], i=-1; L.forEach(function(m,k){if(m.id===cur.id)i=k;});
  if(i>-1)L[i]=Object.assign({},L[i],o); else L.push(Object.assign({id:Date.now()},o));
  save(s); close(); draw(); toast('Meal saved');
}
function act(e){
  if(e.target===el){close();return;} var b=e.target.closest('[data-m]'); if(!b)return; var a=b.dataset.m, id=+b.dataset.id;
  if(a==='log'){var m=find(id);if(m)log(m,1);} if(a==='open'){cur=find(id);serves=1;editing=false;if(cur)sheet();} if(a==='new'){cur={slots:[_tab]};editing=true;sheet();} if(a==='all'){all=!all;draw();}
  if(a==='n'){serves=+b.dataset.n;sheet();} if(a==='logn'){var c=cur;close();log(c,serves);} if(a==='edit'){editing=true;sheet();} if(a==='save')keep(); if(a==='close')close();
  if(a==='del'&&confirm('Delete '+cur.name+'? Days you\u2019ve logged it stay as they are.')){var s=load();s.savedMeals=(s.savedMeals||[]).filter(function(m){return m.id!==cur.id;});save(s);close();draw();toast('Meal deleted');}
}
window.HKMeals={draw:draw,init:function(){
  var st=document.createElement('style'); st.textContent='.mm{display:flex;align-items:center;gap:10px;border-bottom:1px solid var(--hk-border)}.mm-o{flex:1;min-width:0;text-align:left;background:none;border:0;color:var(--hk-text);padding:11px 0;min-height:56px;cursor:pointer;font-family:var(--hk-font-body)}.mm-o b{display:block;font-size:14px;font-weight:600;line-height:1.3}.mm-o span{display:block;font-size:12.5px;color:var(--hk-text-2);margin-top:2px}.mm-l{flex-shrink:0;min-height:44px;padding:0 18px;border:0;border-radius:var(--hk-r-pill);background:var(--hk-accent);color:var(--hk-accent-ink);font:700 13px var(--hk-font-body);cursor:pointer}'
    +'.mm-f{display:flex;gap:18px}.mm-f button{background:none;border:0;padding:0;min-height:44px;color:var(--hk-accent);font:600 13px var(--hk-font-body);cursor:pointer}.mm-w{font-size:13.5px;line-height:1.5;color:var(--hk-text-2);margin:6px 0 14px}.mm-n{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin:14px 0}.mm-n button{min-height:44px;padding:0 4px;border:1px solid var(--hk-border);border-radius:var(--hk-r-sm);background:var(--hk-surface-2);color:var(--hk-text);font:600 12.5px var(--hk-font-body);cursor:pointer}.mm-n [aria-pressed=true]{background:var(--hk-accent);color:var(--hk-accent-ink);border-color:var(--hk-accent)}'
    +'#mm-sheet .cancel-btn+.cancel-btn{margin-top:9px}#mm-sheet .sheet{max-height:92dvh;overflow-y:auto}.mm-g{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:10px}.mm-s{border:0;padding:0;margin:14px 0 0;display:grid;grid-template-columns:1fr 1fr}.mm-s legend{font-size:12px;font-weight:700;color:var(--hk-text-2)}.mm-s label{display:flex;align-items:center;gap:10px;min-height:44px;font-size:13.5px}.mm-s input{width:20px;height:20px;-webkit-appearance:auto;appearance:auto;accent-color:var(--hk-accent)}#mm_err{color:var(--hk-danger);font-size:13px;margin:6px 0;min-height:1em}.mm-d{width:100%;min-height:44px;margin-top:6px;background:none;border:0;color:var(--hk-danger);font:600 13px var(--hk-font-body);cursor:pointer}';
  document.head.appendChild(st); el=document.createElement('div'); el.className='overlay'; el.id='mm-sheet'; document.body.appendChild(el); el.addEventListener('click',act); $('saved-list').addEventListener('click',act); seed();
}};
})();
