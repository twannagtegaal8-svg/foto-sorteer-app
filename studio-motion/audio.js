async()=>{
 window.AudioContext=function(){const c=new OfflineAudioContext(2,48000*7.2,48000);c.resume=()=>{};c.close=()=>{};return c};
 audio();const t0=.08,m=ac.createGain();m.gain.value=.8;m.connect(out);
 const osc=(at,f,a,d,v,type,f2,lp)=>{const t=t0+at,o=ac.createOscillator(),g=ac.createGain();o.type=type;o.frequency.setValueAtTime(f,t);f2&&o.frequency.exponentialRampToValueAtTime(f2,t+.12);
  g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(v,t+a);g.gain.exponentialRampToValueAtTime(.0001,t+a+d);
  let n=o;if(lp){const q=ac.createBiquadFilter();q.type='lowpass';q.frequency.value=lp;o.connect(q);n=q}n.connect(g).connect(m);o.start(t);o.stop(t+a+d+.05)};
 const hz=n=>440*2**((n+CFG.key-69)/12),CH=[[57,60,64],[53,57,60],[60,64,67],[55,59,62]];
 CH.forEach((c,i)=>{const at=i*1.46;c.forEach(n=>osc(at,hz(n),.15,1.45,.05,'sawtooth',0,900));osc(at,hz(c[0]-24),.02,1.3,.2,'sine');
  for(let k=0;k<6;k++)osc(at+k*.25,hz(c[k%3]+12),.005,.2,.05,'triangle')});
 for(let t=1.4;t<5.6;t+=.5){osc(t,140,.004,.22,.45,'sine',48);osc(t+.25,7000,.002,.035,.02,'square')}
 osc(5.85,150,.004,.4,.5,'sine',45);[60,64,67,72].forEach(n=>osc(5.9,hz(n),.1,1.1,.06,'sawtooth',0,1400));
 const buf=await ac.startRendering(),L=buf.getChannelData(0),R=buf.getChannelData(1),o=new Int16Array(L.length*2);
 for(let i=0;i<L.length;i++){o[2*i]=Math.max(-1,Math.min(1,L[i]))*32767;o[2*i+1]=Math.max(-1,Math.min(1,R[i]))*32767}
 let s='';const u=new Uint8Array(o.buffer);for(let i=0;i<u.length;i+=32768)s+=String.fromCharCode(...u.subarray(i,i+32768));return btoa(s)}