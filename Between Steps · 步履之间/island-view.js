/* Island interaction math and GPS labels, independent of map tiles. */
(function(root){
 const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
 function zoom(camera,next,point,center){next=clamp(next,.65,5);const ratio=next/camera.scale;camera.x=point.x-center.x-ratio*(point.x-center.x-camera.x);camera.y=point.y-center.y-ratio*(point.y-center.y-camera.y);camera.scale=next;return camera;}
 function origin(w){return w?.track?.find(p=>Number.isFinite(p.lat)&&Number.isFinite(p.lon))||(Number.isFinite(w?.startLocation?.lat)&&Number.isFinite(w?.startLocation?.lon)?w.startLocation:null);}
 function label(w){const p=origin(w);return p?`GPS ${p.lat.toFixed(4)}°, ${p.lon.toFixed(4)}°`:w?.gpsMode==='real'?'GPS 위치 기록 없음':w?.place||'함께 걸은 길';}
 function locations(walks){const gps=walks.map(origin),valid=gps.filter(Boolean);const minLat=Math.min(...valid.map(p=>p.lat)),maxLat=Math.max(...valid.map(p=>p.lat)),minLon=Math.min(...valid.map(p=>p.lon)),maxLon=Math.max(...valid.map(p=>p.lon));const used=[];return walks.map((w,i)=>{const p=gps[i];let x,y;if(p){x=maxLon-minLon>1e-7?120+(p.lon-minLon)/(maxLon-minLon)*680:450;y=maxLat-minLat>1e-7?180+(maxLat-p.lat)/(maxLat-minLat)*680:320;}else{({x,y}=[{x:198,y:197},{x:18,y:327},{x:227,y:418}][i]||{x:480+(i%3)*220,y:180+Math.floor(i/3)*230});}let attempts=0;while(p&&used.some(q=>Math.hypot(x-q.x,y-q.y)<150)&&attempts<30){const a=attempts*2.4,d=90+attempts*18;x=clamp((maxLon-minLon>1e-7?120+(p.lon-minLon)/(maxLon-minLon)*680:450)+Math.cos(a)*d,10,1020);y=Math.max(130,(maxLat-minLat>1e-7?180+(maxLat-p.lat)/(maxLat-minLat)*680:320)+Math.sin(a)*d);attempts++;}used.push({x,y});return {x,y,w:190,h:185};});}
 const api={zoom,origin,label,locations};if(typeof module!=='undefined')module.exports=api;else root.IslandView=api;
})(globalThis);
