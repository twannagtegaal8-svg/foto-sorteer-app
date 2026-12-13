# Nieuw geluidsontwerp (v4): elektronische muziek + sfx, allemaal gesynthetiseerd en gesynchroniseerd met events4.json
import json, os, numpy as np, soundfile as sf
from scipy.signal import butter, sosfilt, fftconvolve
from pedalboard import LowShelfFilter, Pedalboard, Reverb, Delay, Chorus, Compressor, HighpassFilter, LowpassFilter, Gain, Distortion

SR=48000; D=json.load(open(os.environ['AD_EVENTS'])); EV=D['E']; DUR=D['D']; N=int(SR*DUR)
rng=np.random.default_rng(11)
B=.50625; BAR=4*B; T0=3.0; T1=15.15
def tt(d): return np.arange(int(d*SR))/SR
def mf(m): return 440*2**((m-69)/12)
def lp(x,f,o=2): return sosfilt(butter(o,f,'low',fs=SR,output='sos'),x)
def hp(x,f,o=2): return sosfilt(butter(o,f,'high',fs=SR,output='sos'),x)
def bp(x,a,b,o=2): return sosfilt(butter(o,[a,b],'band',fs=SR,output='sos'),x)
def place(buf,x,t,pan=0.,g=1.):
    i=int(t*SR)
    if i>=buf.shape[0] or i+len(x)<=0: return
    a=max(0,-i); x=x[a:]; i=max(0,i); n=min(len(x),buf.shape[0]-i)
    if x.ndim==2:
        buf[i:i+n]+=x[:n]*g; return
    th=(pan+1)*np.pi/4; buf[i:i+n,0]+=x[:n]*np.cos(th)*g; buf[i:i+n,1]+=x[:n]*np.sin(th)*g
def run(fx,x): return fx(x.T.astype(np.float32),SR).T
def noise(d): return rng.standard_normal(int(d*SR))

# ---------- stemmen ----------
def kick():
    t=tt(.55); f=52+110*np.exp(-t/.03); x=np.sin(2*np.pi*np.cumsum(f)/SR)*np.exp(-t/.17)
    x+=.35*np.sin(2*np.pi*np.cumsum(60+300*np.exp(-t/.008))/SR)*np.exp(-t/.02); return np.tanh(x*1.6)*.75
def clap():
    t=tt(.4); x=np.zeros_like(t)
    for k,d in enumerate((0,.011,.022)): 
        i=int(d*SR); n=noise(.02); x[i:i+len(n)]+=n*np.exp(-np.arange(len(n))/SR/.006)
    tail=noise(.4)*np.exp(-t/.09); x=bp(x+tail*.6,900,4200); return x*1.4
def hat(open_=False):
    d=.25 if open_ else .06; t=tt(d); return hp(noise(d),7000)*np.exp(-t/(.09 if open_ else .014))*.5
def bass(f,d):
    t=tt(d); saw=2*((f*t)%1)-1; sub=np.sin(2*np.pi*f*t); x=lp(.8*saw+.8*sub,900)
    return x*np.minimum(1,t/.006)*np.exp(-t/(d*.8))*np.minimum(1,(d-t)/.03)
def mallet(f,d=.7,bright=1.):
    t=tt(d); return (np.sin(2*np.pi*f*t)*np.exp(-t/.28)+.45*bright*np.sin(2*np.pi*4*f*t)*np.exp(-t/.05)+.15*np.sin(2*np.pi*2*f*t)*np.exp(-t/.12))*np.minimum(1,t/.002)
def bell(f,d=1.6):
    t=tt(d); I=2.5*np.exp(-t/.25); return (np.sin(2*np.pi*f*t+I*np.sin(2*np.pi*3.51*f*t))*np.exp(-t/.7)+.3*np.sin(2*np.pi*2.76*f*t)*np.exp(-t/.25))*np.minimum(1,t/.002)*.6
def pluck(f,d=.5):
    t=tt(d); I=3.2*np.exp(-t/.05); return np.sin(2*np.pi*f*t+I*np.sin(2*np.pi*f*t))*np.exp(-t/.16)*np.minimum(1,t/.002)
def pad(freqs,d,attack=.5,rel=.9):
    t=tt(d+rel); x=np.zeros((len(t),2))
    for j,f in enumerate(freqs):
        for k,(c,pan) in enumerate(((-9,-.7),(0,0),(9,.7))):
            ff=mf(f)*2**(c/1200); ph=rng.random(); s=2*((ff*t+ph)%1)-1; th=(pan+1)*np.pi/4
            x[:,0]+=s*np.cos(th); x[:,1]+=s*np.sin(th)
    x=lp(x.T,1500).T
    env=np.minimum(1,t/attack)*np.where(t>d,np.exp(-(t-d)/(rel*.35)),1.)
    return x*env[:,None]*.07/np.sqrt(len(freqs))
def whoosh(d,f0,f1,peak=.8,q=1.6,rev=False):
    t=tt(d); n=noise(d); fc=np.geomspace(f0,f1,len(t)); out=np.zeros_like(t); blk=480
    for i in range(0,len(t),blk):
        c=fc[i]; out[i:i+blk]=bp(n[max(0,i-blk):i+blk],c/q**.5,min(c*q**.5,SR/2-100))[min(i,blk):min(i,blk)+len(out[i:i+blk])]
    env=np.sin(np.pi*np.clip(t/d,0,1))**(1.2 if not rev else 2.5)
    if rev: env=(t/d)**2.2
    return out*env*peak
def riser(d,f0=200,f1=9000):
    t=tt(d); w=whoosh(d,f0,f1,1.0,1.1,rev=True); s=np.sin(2*np.pi*np.cumsum(np.geomspace(f0*.6,f1*.25,len(t)))/SR)*(t/d)**2.5*.15
    return w+s
def impact(d=2.2):
    t=tt(d); sub=np.sin(2*np.pi*np.cumsum(44+80*np.exp(-t/.22))/SR)*np.exp(-t/.9)
    body=lp(noise(d),900)*np.exp(-t/.12); metal=sum(np.sin(2*np.pi*f*t)*np.exp(-t/(.5/(1+i*.3))) for i,f in enumerate((233,643,1291,2107)))*.06
    crack=hp(noise(d),3000)*np.exp(-t/.05)*.5
    return np.tanh((sub*1.2+body*.8+metal+crack)*1.1)
def click(f=1800,d=.03):
    t=tt(d); return (hp(noise(d),2500)*np.exp(-t/.004)*.6+np.sin(2*np.pi*f*t)*np.exp(-t/.007)*.5)
def thump(f0=130,f1=60,d=.25):
    t=tt(d); return np.sin(2*np.pi*np.cumsum(f1+(f0-f1)*np.exp(-t/.03))/SR)*np.exp(-t/.07)
def paper(d=.05):
    t=tt(d); return bp(noise(d),1500,6500)*np.exp(-t/.012)*.8
def shimmer(d=1.4):
    t=tt(d); x=np.zeros_like(t)
    for k in range(9):
        f=mf(84+[0,2,4,7,9,12,14,16,19][k]); x+=np.sin(2*np.pi*f*t)*np.exp(-t/(.9-.05*k))*np.minimum(1,(t-.03*k).clip(0)/.01)*.08
    return x+hp(noise(d),6000)*np.exp(-t/.4)*.05


# ---------- echte CC0-effecten (SFX Kit by Wyzowl, via npm @fastmotion/sfx) ----------
import os
LIB=os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','sfx')+'/'
META={x['id']:x for x in json.load(open(LIB+'sounds.json'))['sounds']}
_cache={}
def lib(i):
    if i in _cache: return _cache[i]
    m=META[i]; x,sr=sf.read(LIB+m['file'],always_2d=True)
    if sr!=SR:
        from scipy.signal import resample_poly
        from math import gcd
        g=gcd(SR,sr); x=resample_poly(x,SR//g,sr//g,axis=0)
    x=x*10**((-20-m['level']['lufs'])/20)          # alles naar dezelfde referentie (-20 LUFS)
    _cache[i]=(x,m['sync']['at']); return _cache[i]
def S(buf,i,t,g=1.,pan=0.,rate=1.,fade=.0,tail_fade=0.):
    x,sy=lib(i)
    if rate!=1.:
        n=int(len(x)/rate); idx=np.linspace(0,len(x)-1,n); x=np.stack([np.interp(idx,np.arange(len(x)),x[:,c]) for c in range(x.shape[1])],1); sy=sy/rate
    if x.shape[1]==1: x=np.repeat(x,2,1)
    if pan!=0.: m=x.mean(1); th=(pan+1)*np.pi/4; x=np.stack([m*np.cos(th),m*np.sin(th)],1)*1.0
    st=t-sy
    if st<0:                                        # begin afgeknipt (bv. riser): zachte instap
        cut=int(-st*SR); x=x[cut:].copy(); st=0.
        nf=int(max(fade,.12)*SR); x[:nf]*=np.linspace(0,1,min(nf,len(x)))[:,None][:len(x[:nf])]
    elif fade>0:
        x=x.copy(); nf=int(fade*SR); x[:nf]*=np.linspace(0,1,min(nf,len(x)))[:,None][:len(x[:nf])]
    if tail_fade>0:
        x=x.copy(); nf=int(tail_fade*SR); x[-nf:]*=np.linspace(1,0,min(nf,len(x)))[:,None][-len(x[-nf:]):]
    place(buf,x,st,0,g)

