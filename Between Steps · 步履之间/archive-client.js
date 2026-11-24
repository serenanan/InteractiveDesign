/* 저장한 산책은 현재 브라우저의 프로필 인증으로 다시 불러옵니다. */
const ArchiveClient=(()=>{
 async function request(path='',method='GET',body){await Social.ensure();const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),20000);try{const response=await fetch('/api/archives'+path,{method,headers:{Authorization:'Bearer '+Social.token(),'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body),signal:controller.signal,cache:'no-store'});if(!(response.headers.get('content-type')||'').includes('application/json'))throw new Error('저장 서버에 연결되지 않았어요. 전체 서비스 주소로 열어 주세요');const value=await response.json();if(!response.ok)throw new Error(value.error||'기록을 불러오지 못했어요');return value;}finally{clearTimeout(timer);}}
 async function audio(id,memoryId){await Social.ensure();const response=await fetch(`/api/archives/${id}/audio/${memoryId}`,{headers:{Authorization:'Bearer '+Social.token()}});if(!response.ok)throw new Error('저장된 녹음을 불러오지 못했어요');return response.blob();}
 return {list:()=>request(),get:id=>request('/'+id),rename:(id,memoryId,name)=>request(`/${id}/rename/${memoryId}`,'POST',{name}),audio};
})();
