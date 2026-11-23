/* 坐标处理同时用于手机和同步服务。米为单位，地图向北为上。 */
const Geo = (()=>{
  const R=6371000,rad=n=>n*Math.PI/180;
  function distance(a,b){const lat=rad(b.lat-a.lat),lon=rad(b.lon-a.lon);const h=Math.sin(lat/2)**2+Math.cos(rad(a.lat))*Math.cos(rad(b.lat))*Math.sin(lon/2)**2;return 2*R*Math.asin(Math.sqrt(Math.min(1,h)));}
  function valid(p){return p&&['lat','lon','accuracy','time'].every(k=>Number.isFinite(p[k]))&&Math.abs(p.lat)<=90&&Math.abs(p.lon)<=180&&p.accuracy>=0&&p.accuracy<=40;}
  function accept(last,p){
    if(!valid(p))return false;if(!last)return true;
    const dt=(p.time-last.time)/1000,d=distance(last,p);
    return dt>0&&d>=Math.max(4,Math.min(12,(last.accuracy+p.accuracy)*.3))&&d/dt<=5;
  }
  function project(p,origin){return {x:196.5+R*rad(p.lon-origin.lon)*Math.cos(rad(origin.lat))/2,y:150-R*rad(p.lat-origin.lat)/2};}
  // 点按录音时保存的是真实坐标；屏幕自动缩放不会改变它。
  function route(points){
    if(!points?.length)return [{x:196.5,y:150}];
    const result=[];
    for(const p of points){const q={...project(p,points[0]),time:p.elapsed??0,breakBefore:p.breakBefore};const last=result.at(-1);
      if(last&&!q.breakBefore){const count=Math.min(100,Math.ceil(Math.hypot(q.x-last.x,q.y-last.y)/3));for(let j=1;j<count;j++)result.push({x:last.x+(q.x-last.x)*j/count,y:last.y+(q.y-last.y)*j/count,time:last.time+(q.time-last.time)*j/count});}
      result.push(q);
    }return result;
  }
  return {distance,valid,accept,project,route};
})();
if(typeof module!=='undefined')module.exports=Geo;
