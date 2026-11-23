/* 手机步伐估算：不读取定位，不上传传感器数据。
   包含重力滤除、平滑、峰值检测、双步确认、步间隔限制。
   这不是系统健康App的计步器；握持方式、晃动和设备都会影响结果。 */
class StepDetector {
  constructor(){this.reset();}
  reset(){this.count=0;this.times=[];this.pending=null;this.lastStep=-Infinity;this.resetSignal();}
  resetSignal(){this.gravity=null;this.previousTime=null;this.smooth=0;this.previous=0;this.older=0;this.armed=true;this.pending=null;}
  sample(raw,time,linear=null){
    if(!raw||![raw.x,raw.y,raw.z,time].every(Number.isFinite))return null;
    const magnitude=Math.hypot(raw.x,raw.y,raw.z);
    if(magnitude<2||magnitude>35)return null;
    if(!this.gravity){this.gravity={...raw};this.previousTime=time;return null;}
    const dt=(time-this.previousTime)/1000;this.previousTime=time;
    if(dt<=0)return null;
    if(dt>.5){this.resetSignal();this.gravity={...raw};this.previousTime=time;return null;}
    const alpha=1-Math.exp(-dt/.65);
    for(const axis of ['x','y','z'])this.gravity[axis]+=alpha*(raw[axis]-this.gravity[axis]);
    const g=Math.hypot(this.gravity.x,this.gravity.y,this.gravity.z)||9.81;
    const dynamic=linear&&['x','y','z'].every(k=>Number.isFinite(linear[k]))?linear:{x:raw.x-this.gravity.x,y:raw.y-this.gravity.y,z:raw.z-this.gravity.z};
    const vertical=(dynamic.x*this.gravity.x+dynamic.y*this.gravity.y+dynamic.z*this.gravity.z)/g;
    if(Math.abs(vertical)>18)return null; // 猛烈甩动不当作正常步行。
    this.smooth+=(vertical-this.smooth)*(1-Math.exp(-dt/.045));
    if(this.smooth<.15)this.armed=true;
    const peak=this.previous>.85&&this.previous>=this.older&&this.previous>this.smooth;
    let result=null;
    if(peak&&this.armed&&time-this.lastStep>=300){
      this.armed=false;
      const gap=time-this.lastStep;
      if(gap<1800){this.count++;this.times.push(time);this.lastStep=time;result={delta:1,time};}
      else if(this.pending!==null&&time-this.pending>=300&&time-this.pending<=1800){
        this.count+=2;this.times.push(this.pending,time);this.lastStep=time;this.pending=null;result={delta:2,time};
      }else this.pending=time;
      this.times=this.times.slice(-9);
    }
    this.older=this.previous;this.previous=this.smooth;
    return result;
  }
  cadence(now){
    if(now-this.lastStep>2200||this.times.length<2)return 0;
    const intervals=this.times.slice(1).map((t,i)=>t-this.times[i]).filter(t=>t>=300&&t<=1800).slice(-5).sort((a,b)=>a-b);
    if(!intervals.length)return 0;
    return Math.min(200,60000/intervals[Math.floor(intervals.length/2)]);
  }
}
const MotionSensor = (()=>{
  const detector=new StepDetector();let active=false,listening=false,status='idle',lastSample=0,hasData=false,timer=null;
  let callback=()=>{};
  function emit(){callback({status,hasData,count:detector.count,cadence:detector.cadence(performance.now())});}
  function onMotion(event){
    const raw=event.accelerationIncludingGravity;
    if(!raw||!['x','y','z'].every(k=>Number.isFinite(raw[k])))return;
    lastSample=performance.now();hasData=true;
    if(status!=='ready'){status='ready';clearTimeout(timer);emit();}
    if(active&&!document.hidden){const step=detector.sample(raw,lastSample,event.acceleration);if(step)emit();}
  }
  function attach(){if(!listening){window.addEventListener('devicemotion',onMotion);listening=true;}}
  async function enable(){
    if(!window.isSecureContext){status='insecure';emit();return false;}
    if(!window.DeviceMotionEvent){status='unsupported';emit();return false;}
    try{
      if(typeof DeviceMotionEvent.requestPermission==='function'){
        const permission=await DeviceMotionEvent.requestPermission();
        if(permission!=='granted'){status='denied';emit();return false;}
      }
      status='waiting';hasData=false;attach();clearTimeout(timer);
      timer=setTimeout(()=>{if(!hasData){status='no-data';emit();}},3500);emit();return true;
    }catch(error){status='denied';emit();return false;}
  }
  function start(){detector.reset();active=true;attach();emit();}
  function pause(){active=false;detector.resetSignal();}
  function resume(){detector.resetSignal();active=true;attach();}
  function stop(){pause();clearTimeout(timer);if(listening){window.removeEventListener('devicemotion',onMotion);listening=false;}}
  function snapshot(){const stale=performance.now()-lastSample>3000;return {status,hasData,count:detector.count,cadence:active&&!stale?detector.cadence(performance.now()):0,stale};}
  document.addEventListener('visibilitychange',()=>{if(document.hidden&&active){pause();status='interrupted';emit();}});
  window.addEventListener('pagehide',stop);
  return {enable,start,pause,resume,stop,monitor:()=>{active=false;attach();},snapshot,onChange:fn=>{callback=fn;}};
})();
