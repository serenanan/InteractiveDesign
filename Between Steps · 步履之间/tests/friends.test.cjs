const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');
const {createSocialStore}=require('../social-store.cjs');
test('초대 링크, 서로의 친구 목록, 중복 수락, 만료와 재시작 후 보존',async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'bs-friends-')),file=path.join(dir,'friends.json');
 try{
  const s=createSocialStore(file),a=await s.register({name:'小月',avatar:'🌙'}),b=await s.register({name:'샤오린',avatar:'🌿'}),c=await s.register({name:'第三人',avatar:'🐳'});
  const invitation=await s.invite(a.token),preview=await s.preview(invitation.code);assert.equal(preview.inviter.name,'小月');assert(!JSON.stringify(preview).includes(a.token));
  await assert.rejects(s.accept(a.token,invitation.code),e=>e.status===409);
  await assert.rejects(s.list('fake-token'),e=>e.status===401);
  await s.accept(b.token,invitation.code);await s.accept(b.token,invitation.code);
  assert.deepEqual((await s.list(a.token)).friends.map(p=>p.id),[b.profile.id]);assert.deepEqual((await s.list(b.token)).friends.map(p=>p.id),[a.profile.id]);
  await assert.rejects(s.accept(c.token,invitation.code),e=>e.status===409);
  await assert.rejects(s.accept(b.token,'nonexistent'),e=>e.status===404);
  await s.update(a.token,{name:'月月',avatar:'🐚'});assert.equal((await s.list(b.token)).friends[0].name,'月月');
  const restarted=createSocialStore(file);assert.equal((await restarted.list(a.token)).friends[0].name,'샤오린');
  const raw=await fs.readFile(file,'utf8');assert(!raw.includes(a.token));assert(!raw.includes(invitation.code));
  const persisted=JSON.parse(raw);Object.values(persisted.invites)[0].expiresAt=0;await fs.writeFile(file,JSON.stringify(persisted));
  await assert.rejects(createSocialStore(file).preview(invitation.code),e=>e.status===404);
 }finally{await fs.rm(dir,{recursive:true,force:true});}
});
