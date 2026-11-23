/* 个人资料仅保存在当前浏览器；不等于注册账号。头像用内置图案，无需上传照片。 */
const Profile=(()=>{
  const avatars=['🌿','🐚','🌙','🌼','🍊','🐳'];let value=null;
  try{const p=JSON.parse(localStorage.getItem('between-steps-profile'));if(p&&typeof p.id==='string'&&typeof p.name==='string'&&p.name.trim())value={id:p.id,name:p.name.slice(0,20),avatar:avatars.includes(p.avatar)?p.avatar:avatars[0]};}catch{}
  function save(name,avatar){name=String(name).trim().slice(0,20);if(!name)throw new Error('닉네임을 입력해 주세요');const next={id:value?.id||crypto.randomUUID(),name,avatar:avatars.includes(avatar)?avatar:avatars[0]};try{localStorage.setItem('between-steps-profile',JSON.stringify(next));}catch{throw new Error('프로필을 저장할 수 없어요. 브라우저의 로컬 저장을 허용한 뒤 다시 시도해 주세요');}value=next;return next;}
  return {avatars,get:()=>value,save};
})();
