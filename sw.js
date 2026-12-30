/* Health Kick offline support. Always tries the network first, so updates show
   straight away. The saved copy is only used when there is no signal. */
var CACHE='hk-offline-v1';
self.addEventListener('install',function(e){
  e.waitUntil(caches.open(CACHE).then(function(c){return c.addAll(['index.html','blueprint.html','hk-train.js','hk-plan.js','hk-goals.js','progress.html','hk-nav.js','hk-design.css']);}).then(function(){return self.skipWaiting();}));
});
self.addEventListener('activate',function(e){e.waitUntil(self.clients.claim());});
self.addEventListener('fetch',function(e){
  var u=new URL(e.request.url);
  if(e.request.method!=='GET'||u.origin!==location.origin||u.pathname.indexOf('/trajectory/')>-1)return;
  e.respondWith(fetch(e.request).then(function(r){
    if(r.ok){var copy=r.clone();caches.open(CACHE).then(function(c){c.put(e.request,copy);});}
    return r;
  }).catch(function(){return caches.match(e.request,{ignoreSearch:true}).then(function(m){return m||Response.error();});}));
});
