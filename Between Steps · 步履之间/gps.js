/* 只在用户点击定位按钮后开启。일시 정지/离开页面时停止监听。 */
const GPS = (()=>{
  let watcher=null,status='idle',fix=null,callback=()=>{};
  function emit(){callback(snapshot());}
  function start(){
    if(!window.isSecureContext){status='insecure';emit();return;}
    if(!navigator.geolocation){status='unsupported';emit();return;}
    stop();status='waiting';emit();
    watcher=navigator.geolocation.watchPosition(position=>{
      const c=position.coords;
      const p={lat:c.latitude,lon:c.longitude,accuracy:c.accuracy,time:position.timestamp};
      fix=p;status=Geo.valid(p)?'ready':'weak';emit();
    },error=>{status=error.code===1?'denied':error.code===3?'timeout':'unavailable';fix=null;emit();},{enableHighAccuracy:true,maximumAge:0,timeout:15000});
  }
  function stop(){if(watcher!==null)navigator.geolocation.clearWatch(watcher);watcher=null;}
  function snapshot(){return {status,fix,usable:status==='ready'&&fix&&Date.now()-fix.time<15000};}
  document.addEventListener('visibilitychange',()=>{if(document.hidden){stop();status='background';fix=null;emit();}});
  window.addEventListener('pagehide',stop);
  return {start,ensure:()=>{if(watcher===null)start();},stop,snapshot,onChange:fn=>callback=fn};
})();
