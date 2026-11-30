/* Island interaction math and GPS labels, independent of map tiles. */
(function(root){
 const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
 function zoom(camera,next,point,center){next=clamp(next,.65,5);const ratio=next/camera.scale;camera.x=point.x-center.x-ratio*(point.x-center.x-camera.x);camera.y=point.y-center.y-ratio*(point.y-center.y-camera.y);camera.scale=next;return camera;}
 function origin(w){return w?.track?.find(p=>Number.isFinite(p.lat)&&Number.isFinite(p.lon))||(Number.isFinite(w?.startLocation?.lat)&&Number.isFinite(w?.startLocation?.lon)?w.startLocation:null);}
 function label(w){return (w?.placeKind==='area-ko-v3'?w.placeName:null)||(w?.gpsMode==='real'?(!origin(w)?'GPS 위치 기록 없음':({permission:'지역명 확인 필요',loading:'지역 이름 확인 중…',error:'지역 조회 오류'+(w.placeErrorCode?' ('+w.placeErrorCode+')':''),busy:'지역 조회 대기 중','not-found':'지도에 지역 정보가 없어요'}[w.placeStatus]||'지역명 확인 필요')):w?.place||'함께 걸은 곳');}
 function groupLabel(walks,group){const records=group.indices.map(i=>walks[i]),place=records.find(w=>w.placeKind==='area-ko-v3'&&w.placeName)||records.find(w=>w.placeStatus==='loading')||records.find(w=>['error','busy','not-found'].includes(w.placeStatus))||walks[group.base];return label(place)+' · 산책 '+records.length+'회';}
 function locations(walks){return walks.map((w,i)=>({x:24+(i%2)*184,y:180+Math.floor(i/2)*205,w:160,h:170}));}

 const api={zoom,origin,label,groupLabel,locations};if(typeof module!=='undefined')module.exports=api;else root.IslandView=api;
})(globalThis);
