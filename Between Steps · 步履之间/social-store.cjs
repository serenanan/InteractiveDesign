/* 小规模测试的好友存储。持久保存到本机文件，不是已部署的云数据库。 */
const fs=require('node:fs/promises'),path=require('node:path'),crypto=require('node:crypto');
const avatars=['🌿','🐚','🌙','🌼','🍊','🐳'];
const fail=(status,message)=>{throw Object.assign(new Error(message),{status});};
const hash=s=>crypto.createHash('sha256').update(s).digest('hex');
const random=()=>crypto.randomBytes(24).toString('hex');
const publicProfile=p=>({id:p.id,name:p.name,avatar:p.avatar});
function createSocialStore(file){
 let state=null,queue=Promise.resolve();
 async function load(){if(state)return;try{state=JSON.parse(await fs.readFile(file,'utf8'));}catch(e){if(e.code!=='ENOENT')throw e;state={people:{},invites:{},edges:[]};}}
 function transact(fn){const job=queue.then(async()=>{await load();const before=JSON.stringify(state);try{const value=fn();await fs.mkdir(path.dirname(file),{recursive:true});await fs.writeFile(file+'.tmp',JSON.stringify(state),{mode:0o600});await fs.rename(file+'.tmp',file);return value;}catch(e){state=JSON.parse(before);throw e;}});queue=job.catch(()=>{});return job;}
 function who(token){if(typeof token!=='string'||!token)fail(401,'먼저 내 프로필을 설정해 주세요');const p=Object.values(state.people).find(p=>p.hash===hash(token));if(!p)fail(401,'기기 접근 정보가 만료됐어요. 프로필을 다시 열어 주세요');return p;}
 function profile(p,b){const name=typeof b.name==='string'?b.name.trim().slice(0,20):'';if(!name)fail(400,'먼저 닉네임을 입력해 주세요');p.name=name;p.avatar=avatars.includes(b.avatar)?b.avatar:'🌿';}
 return {
  identify:token=>transact(()=>publicProfile(who(token))),
  register:b=>transact(()=>{if(Object.keys(state.people).length>=1000)fail(503,'참여 가능 인원이 가득 찼어요');const token=random(),p={id:crypto.randomUUID(),hash:hash(token)};profile(p,b);state.people[p.id]=p;return {token,profile:publicProfile(p)};}),
  update:(token,b)=>transact(()=>{const p=who(token);profile(p,b);return {profile:publicProfile(p)};}),
  list:token=>transact(()=>{const p=who(token);return {profile:publicProfile(p),friends:state.edges.filter(e=>e.includes(p.id)).map(e=>publicProfile(state.people[e.find(id=>id!==p.id)]))};}),
  invite:token=>transact(()=>{const p=who(token),now=Date.now();for(const [k,v]of Object.entries(state.invites))if(v.expiresAt<now)delete state.invites[k];if(Object.values(state.invites).filter(i=>i.owner===p.id&&!i.acceptedBy).length>=10)fail(429,'이미 만든 초대 링크를 먼저 사용해 주세요');const code=random();state.invites[hash(code)]={owner:p.id,expiresAt:now+7*86400000};return {code,expiresAt:state.invites[hash(code)].expiresAt};}),
  preview:code=>transact(()=>{const i=state.invites[hash(String(code))];if(!i||i.expiresAt<Date.now())fail(404,'초대가 없거나 만료됐어요. 친구에게 새 링크를 요청해 주세요');return {inviter:publicProfile(state.people[i.owner]),accepted:!!i.acceptedBy};}),
  accept:(token,code)=>transact(()=>{const p=who(token),i=state.invites[hash(String(code))];if(!i||i.expiresAt<Date.now())fail(404,'초대가 없거나 만료됐어요');if(i.owner===p.id)fail(409,'내가 만든 초대예요. 친구에게 보내 주세요');if(i.acceptedBy&&i.acceptedBy!==p.id)fail(409,'이미 사용한 초대예요. 친구에게 새 링크를 요청해 주세요');const key=[p.id,i.owner].sort();if(!state.edges.some(e=>e[0]===key[0]&&e[1]===key[1]))state.edges.push(key);i.acceptedBy=p.id;return {friend:publicProfile(state.people[i.owner])};})
 };
}
module.exports={createSocialStore};
