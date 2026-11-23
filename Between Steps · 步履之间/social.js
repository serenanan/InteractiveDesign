/* 好友资料使用独立的本机凭证；链接只承载邀请，不包含登录凭证。 */
const Social=(()=>{
 let credential=null,registering=null;try{credential=JSON.parse(localStorage.getItem('between-steps-social')||'null');}catch{}
 async function call(path,method='GET',data){const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),10000);try{const response=await fetch('/api/social/'+path,{method,headers:{'Content-Type':'application/json',...(credential?{Authorization:'Bearer '+credential.token}:{})},body:data===undefined?undefined:JSON.stringify(data),signal:controller.signal,cache:'no-store'});const result=await response.json();if(!response.ok)throw Object.assign(new Error(result.error||'친구 서비스에 연결할 수 없어요'),{status:response.status});return result;}finally{clearTimeout(timer);}}
 async function ensure(){if(credential)return credential;if(registering)return registering;const p=Profile.get();if(!p)throw new Error('먼저 닉네임과 프로필 이미지를 설정해 주세요');registering=(async()=>{const value=await call('register','POST',p);localStorage.setItem('between-steps-social',JSON.stringify(value));credential=value;return value;})();try{return await registering;}finally{registering=null;}}
 async function sync(){await ensure();return call('profile','POST',Profile.get());}
 return {ensure,sync,id:()=>credential?.profile?.id,list:async()=>{await ensure();return call('friends');},invite:async()=>{await sync();return call('invites','POST',{});},preview:code=>call('invites/'+encodeURIComponent(code)),accept:async code=>{await sync();return call('invites/'+encodeURIComponent(code)+'/accept','POST',{});}};
})();
