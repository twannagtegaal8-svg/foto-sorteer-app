"""Kleine synth-bibliotheek (numpy) voor muziek + geluidseffecten. Zie reference/audio_*.py voor gebruik.
    from audiolib import *;  S=Song(duur_sec);  S.tone/S.swish/S.click/S.chirp -> fx of muziek;  S.write('music.wav'); S.write('sfx.wav', sfx_only=True)"""
import numpy as np, wave
SR = 44100
def midi(m): return 440*2**((m-69)/12)
class Song:
    def __init__(self, dur, seed=1):
        self.dur=dur; self.N=int(SR*dur); self.t=np.arange(self.N)/SR
        self.fx=np.zeros(self.N); self.music=np.zeros(self.N); self.rng=np.random.default_rng(seed)
    def add(self, buf, sig, at, gain=1.0):
        i=int(at*SR)
        if i<0 or i>=self.N: return
        e=min(self.N,i+len(sig)); buf[i:e]+=sig[:e-i]*gain
    @staticmethod
    def env(n,a,d):
        x=np.arange(n)/SR; return np.minimum(1,x/max(a,1e-4))*np.exp(-x/d)
    def tone(self,f,dur,a=.005,d=.3,harm=(1,.35,.15)):
        n=int(dur*SR); x=np.arange(n)/SR; return sum(h*np.sin(2*np.pi*f*(k+1)*x) for k,h in enumerate(harm))*self.env(n,a,d)
    def noise(self,dur): return self.rng.standard_normal(int(dur*SR))
    @staticmethod
    def lp(x,f0,f1):
        y=np.zeros_like(x); a=0; n=len(x); c=1-np.exp(-2*np.pi*np.linspace(f0,f1,n)/SR)
        for i in range(n): a+=c[i]*(x[i]-a); y[i]=a
        return y
    def swish(self,at,dur,f0,f1,g,shape='hump'):
        n=int(dur*SR); w=np.sin(np.linspace(0,np.pi,n)) if shape=='hump' else np.linspace(0,1,n)**2
        self.add(self.fx,self.lp(self.noise(dur),f0,f1)*w,at,g)
    def click(self,at,g=.5):
        self.add(self.fx,self.tone(1900,.03,.0005,.012,(1,))*.6+self.noise(.03)*self.env(int(.03*SR),.0003,.006)*.5,at,g)
        self.add(self.fx,self.tone(190,.12,.001,.04,(1,.4)),at,g*.8)
    def chirp(self,at,f0,f1,dur,g):
        n=int(dur*SR); ph=2*np.pi*np.cumsum(np.linspace(f0,f1,n))/SR
        self.add(self.fx,np.sin(ph)*self.env(n,.005,dur/2.5),at,g)
    def kick(self,at,g=.25):
        n=int(.3*SR); x=np.arange(n)/SR
        self.add(self.music,np.sin(2*np.pi*(45+90*np.exp(-x*40))*x)*self.env(n,.001,.1),at,g)
    def write(self,name,sfx_only=False,reverb=.10):
        music=self.music*0 if sfx_only else self.music*np.clip((self.dur-self.t)/1.2,0,1)
        irl=int(1.3*SR); ir=self.rng.standard_normal(irl)*np.exp(-np.arange(irl)/SR*3.4); ir[0]=0
        def conv(x):
            n=len(x)+len(ir); F=1<<(n-1).bit_length(); return np.fft.irfft(np.fft.rfft(x,F)*np.fft.rfft(ir,F),F)[:len(x)]
        dry=music+self.fx; wet=conv(music*.6+self.fx*.4)*reverb; mix=dry+wet
        L=mix+np.roll(wet,int(.012*SR))*.5; R=mix+np.roll(wet,int(.019*SR))*.5
        st=np.stack([L,R],1); st/=np.max(np.abs(st))/.89
        st*=np.clip(self.t*20,0,1)[:,None]; st*=np.clip((self.dur-self.t)*8,0,1)[:,None]
        with wave.open(name,'wb') as w:
            w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes((st*32767).astype('<i2').tobytes())
