/* 声音烟花：从正在播放的音频读取音量与起音，不识别语义。
   花瓣状矢量笔触、多朵接力；不使用图片，不修改录音播放速度。 */
const SoundFireworks = (() => {
  let analyser=null,buffer=null,flowers=[],lastTime=0,nextAt=0,envelope=0,lastLevel=0,serial=0;
  let area={left:30,right:363,top:80,bottom:410},origin={x:195,y:240};
  const colors=['#fffef5','#f7dd81','#e6b9ce','#9dcfb5','#b7dce3'];
  const reduced=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  function start(node,layout){
    analyser=node;buffer=new Uint8Array(node.fftSize);area=layout.bounds;origin=layout.origin;
    flowers=[];nextAt=0;envelope=0;lastLevel=0;serial=0;
  }
  function stop(){analyser=null;buffer=null;}
  function clear(){stop();flowers=[];}
  const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
  function bloom(level,now){
    const radius=20+level*35;
    // 第一组围绕声音道具，后续扩散到整座岛；尽量避开已经绽放的烟花。
    let x,y;
    for(let attempt=0;attempt<18;attempt++){
      x=serial<2?origin.x+(Math.random()-.5)*95:area.left+Math.random()*(area.right-area.left);
      y=serial<2?origin.y-25+(Math.random()-.5)*75:area.top+Math.random()*(area.bottom-area.top);
      x=clamp(x,radius+8,393-radius-8);y=clamp(y,radius+12,460-radius-8);
      if(flowers.every(f=>Math.hypot(x-f.x,y-f.y)>Math.min(90,(radius+f.radius)*.75)))break;
    }
    flowers.push({x,y,radius,born:now,life:reduced?1.3:2.2+Math.random()*.6,
      petals:24+Math.floor(level*14),color:serial%colors.length,rotation:Math.random()*Math.PI});serial++;
    if(flowers.length>8)flowers.shift();
  }
  function draw(now){
    const canvas=document.getElementById('sound-fireworks');if(!canvas)return;
    const seconds=now/1000,dt=Math.min(.1,Math.max(0,seconds-lastTime));lastTime=seconds;
    const dpr=Math.min(window.devicePixelRatio||1,2),w=canvas.clientWidth,h=canvas.clientHeight;
    if(canvas.width!==Math.round(w*dpr)||canvas.height!==Math.round(h*dpr)){canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);}
    const c=canvas.getContext('2d');c.setTransform(dpr*w/393,0,0,dpr*h/460,0,0);c.clearRect(0,0,393,460);
    if(analyser){
      analyser.getByteTimeDomainData(buffer);let sum=0;
      for(const value of buffer)sum+=((value-128)/128)**2;
      const rms=Math.sqrt(sum/buffer.length),level=clamp(rms*9,0,1);
      envelope+=(level-envelope)*Math.min(1,dt*8);
      const onset=level-lastLevel>.085;lastLevel=level;
      // 停顿时不放；声音大或起音明显时，绽放更快、更大。
      if(level>.035&&seconds>=nextAt){
        bloom(Math.max(level,envelope),seconds);
        if((onset||level>.5)&&!reduced)bloom(level*.8,seconds+.13);
        nextAt=seconds+(reduced?1.3:.3+(1-level)*.62);
      }
    }
    flowers=flowers.filter(f=>seconds-f.born<f.life);
    for(const f of flowers){
      const age=seconds-f.born;if(age<0)continue;
      const t=age/f.life,expand=reduced?1:1-Math.pow(1-Math.min(1,t*2.6),3);
      const alpha=Math.min(1,t*14)*Math.pow(1-t,.7),radius=f.radius*expand;
      c.save();c.translate(f.x,f.y+(reduced?0:t*t*9));c.globalAlpha=alpha;
      for(let i=0;i<f.petals;i++){
        c.save();c.rotate(i*Math.PI*2/f.petals+f.rotation);
        const length=radius*(.8+.2*Math.sin(i*2.37+1)),tip=length,tail=length*(.16+t*.23),width=1.1+radius*.025;
        c.beginPath();c.moveTo(tail,0);
        c.bezierCurveTo(length*.60,-width*.5,tip-width,-width*2,tip,0);
        c.bezierCurveTo(tip-width,width*2,length*.60,width*.5,tail,0);
        c.fillStyle=i%6===0?colors[(f.color+2)%colors.length]:colors[f.color];c.fill();c.restore();
      }
      c.beginPath();c.arc(0,0,1.5,0,Math.PI*2);c.fillStyle='#fffdf0';c.fill();
      c.restore();
    }
  }
  return {start,stop,clear,draw};
})();
