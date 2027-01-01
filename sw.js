/* Health Kick service worker: offline support and reminders.
   Network first, so updates show straight away. The saved copy is only used
   when there is no signal. Reminders are written by hk-notify.js. */
var CACHE='hk-offline-v2', KEEP=[CACHE,'hk-reminders'];
var CORE=['index.html','blueprint.html','progress.html','plan.html','aifood.html','hk-train.js','hk-plan.js','hk-goals.js','hk-body.js','hk-meals.js','hk-nav.js','hk-fx.js','hk-notify.js','hk-design.css','font-saira-600.woff2','font-saira-800.woff2','font-jakarta.woff2','icon-192.png','badge-96.png'];
self.addEventListener('install',function(e){
  e.waitUntil(caches.open(CACHE).then(function(c){return c.addAll(CORE);}).then(function(){return self.skipWaiting();}));
});
self.addEventListener('activate',function(e){
  e.waitUntil(caches.keys().then(function(k){return Promise.all(k.filter(function(n){return /^hk-/.test(n)&&KEEP.indexOf(n)<0;}).map(function(n){return caches.delete(n);}));}).then(function(){return self.clients.claim();}));
});
self.addEventListener('fetch',function(e){
  var u=new URL(e.request.url);
  if(e.request.method!=='GET'||u.origin!==location.origin||u.pathname.indexOf('/trajectory/')>-1)return;
  e.respondWith(fetch(e.request).then(function(r){
    if(r.ok){var copy=r.clone();caches.open(CACHE).then(function(c){c.put(e.request,copy);});}
    return r;
  }).catch(function(){return caches.open(CACHE).then(function(c){return c.match(e.request,{ignoreSearch:true});}).then(function(m){return m||Response.error();});}));
});

function readJSON(c,k,f){return c.match(k).then(function(r){return r?r.json():f;}).catch(function(){return f;});}
var busy=Promise.resolve();
function due(){busy=busy.then(run,run);return busy;}
function run(){
  var now=Date.now(), h=new Date().getHours();
  if(h<6||h>=22)return;
  return caches.open('hk-reminders').then(function(c){
    return Promise.all([readJSON(c,'schedule',[]),readJSON(c,'shown',{})]).then(function(a){
      var shown=a[1], day=new Date(); day.setHours(0,0,0,0);
      Object.keys(shown).forEach(function(k){if(shown[k]<now-14*864e5)delete shown[k];});
      var today=Object.keys(shown).filter(function(k){return shown[k]>=day.getTime();});
      if(today.length>=3)return;
      var list=a[0].filter(function(n){return n.at<=now&&now<n.until&&!shown[n.id];}).sort(function(x,y){return x.p-y.p;});
      // The plain daily one is only for a day that has had nothing else.
      if(list.length>1||today.length)list=list.filter(function(n){return n.p<9;});
      list=list.slice(0,Math.min(2,3-today.length));
      if(!list.length)return;
      list.forEach(function(n){shown[n.id]=now;});
      return c.put('shown',new Response(JSON.stringify(shown))).then(function(){
        return Promise.all(list.map(function(n){return self.registration.showNotification(n.title,{body:n.body,tag:n.id,icon:'icon-192.png',badge:'badge-96.png',data:{url:n.url}});}));
      });
    });
  });
}
self.addEventListener('periodicsync',function(e){if(e.tag==='hk-reminders')e.waitUntil(due());});
self.addEventListener('message',function(e){if(e.data==='hk-due')e.waitUntil(due());});
self.addEventListener('notificationclick',function(e){
  e.notification.close();
  var url=new URL((e.notification.data&&e.notification.data.url)||'index.html',self.registration.scope).href;
  e.waitUntil(self.clients.matchAll({type:'window',includeUncontrolled:true}).then(function(w){
    var o=w.filter(function(x){return x.url.indexOf(self.registration.scope)===0;})[0];
    return o?o.focus().then(function(x){return x.navigate?x.navigate(url):x;}):self.clients.openWindow(url);
  }));
});
