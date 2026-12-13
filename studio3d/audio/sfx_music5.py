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

# ---------- muziek ----------
CH={ # akkoorden (midi) per maat vanaf T0: pad, bas-grondtoon, arp-toonset
 0:([60,64,67,71,74],36),1:([57,60,64,67,71],33),2:([53,57,60,64,67],41),3:([55,59,62,64,69],31),4:([53,57,60,64,67],41),5:([55,59,62,64,69],31),6:([60,64,67,71,74],36)}
music=np.zeros((N,2)); drums=np.zeros((N,2)); synth=np.zeros((N,2)); kicks=[]
K=kick(); C=clap(); HC=hat(); HO=hat(True)
def inhero(t): return 8.1<=t<11.1
# intro 0-3: ademende pad + omgekeerde cymbaal + 'tikken'
place(synth,pad([48,55,59,64],3.0,attack=1.6,rel=.3),0.0,0,1.0)
place(synth,pad([60,64,67,71],T0-.1,attack=1.8,rel=.4),0.0,0,.7)
pass
for i,t in enumerate(np.arange(.6,2.95,B/2)):
    place(drums,click(2600,.02),t,(-.4 if i%2 else .4),.07*(.4+.6*t/3))
# bars
for bar in range(0,7):
    bt=T0+bar*BAR; pad_n,root=CH[bar]
    if bt>=DUR: break
    d=BAR+.2 if bar<6 else DUR-bt
    place(synth,pad([m for m in pad_n],d,attack=.35,rel=1.2 if bar==6 else .5),bt,0,1.0)
    if bar==6: place(synth,pad([m+12 for m in pad_n[:3]],d,attack=.2,rel=1.5),bt,0,.6)
    # bas: syncopeerd patroon
    if not(bar==2 and False):
        for k,(st,ln) in enumerate(((0,.9),(1.5,.45),(2.5,.45),(3.25,.6))):
            t=bt+st*B
            if bar<6 and not (inhero(t) and t>8.4): place(synth,bass(mf(root+12)*(2 if k==3 else 1),ln*B),t,0,.5)
    # drums
    for beat in range(4):
        t=bt+beat*B
        if inhero(t) and t>8.2: 
            if beat%2==0: place(drums,K*.4,t,0,.5); kicks.append(t)   # zachte puls in de breakdown
            continue
        if bar<6 or True:
            place(drums,K,t,0,.95); kicks.append(t)
            if beat in (1,3): place(drums,C,t,0,.42)
        place(drums,HO,t+B/2,.2,.22)
        for s in (0,.5,.75,.25):
            if s==0 or True: pass
        for sx in (0.25,0.75):
            place(drums,HC,t+sx*B,-.2,.16)
    # arp
    if not inhero(bt+BAR/2) or bar in (2,):
        pat=[0,2,4,2,3,1,4,3,0,2,4,3,1,2,4,5]
        for s in range(16):
            t=bt+s*B/4
            if inhero(t) and t>8.3: continue
            if bar==6: break
            note=pad_n[pat[s]%len(pad_n)]+12+(12 if (s%8>=4) else 0)
            place(synth,pluck(mf(note),.45),t,(-.5 if s%2 else .5),.11+.04*(s%4==0))

# landingen: stijgende glas-melodie in C-pentatoon + papieren plof
PENT=[72,74,76,79,81,84,86,88,91]
lands=[e for e in EV if e['type']=='land']
sfx=np.zeros((N,2)); bells=np.zeros((N,2))
for i,e in enumerate(lands):
    n=PENT[min(8,round(i*8/(len(lands)-1)))]; f=e['folder']; pan=(-.45 if f%2==0 else .45)*(.5+.5*((i*37)%10)/10)
    place(bells,bell(mf(n),1.3),e['t']+.01,pan,.16+.06*i/len(lands))
    place(sfx,thump(150+8*f,70,.2),e['t']+.01,pan*.5,.12); S(sfx,('foley-card-touch','foley-paper-touch','foley-card-touch')[i%3],e['t'],.34+.1*rng.random(),pan,.92+.22*rng.random())
# woorden: gemarimba-de noten
MOT={'t1':[67,69,72,74,76],'t2':[72,76,79,81],'t3':[79,76,74,72],'t4':[69,72,76],'name':[84]}
cnt={}
for e in EV:
    if e['type']!='word': continue
    k=cnt.get(e['id'],0); cnt[e['id']]=k+1; n=MOT[e['id']][min(k,len(MOT[e['id']])-1)]
    place(bells,mallet(mf(n),.8),e['t'],0,.2); place(sfx,thump(180,95,.18),e['t']-.01,0,.12); S(sfx,'impact-light-firm' if k%2==0 else 'impact-light-soft',e['t']-.008,.55,(k%3-1)*.2,.95+.1*(k%3)); S(sfx,'click-button-firm',e['t']-.004,.18,.15,1.0+.06*k)

# ---------- sfx op de hoofdgebeurtenissen (echte samples) ----------
S(sfx,'riser-4s-strong',T0,.62)                                                       # opbouw naar de val
S(sfx,'cinematic-slam-big',T0,1.0); S(sfx,'boom-drop-strong',T0,.55); S(sfx,'cinematic-metal-big',T0+.02,.3)   # de val
S(sfx,'whoosh-medium-hard',T0+.05,.4,0,.9)                                            # mappen komen omhoog
for i in range(6):
    S(sfx,'pop-medium-in',3.85+i*.1,.34,(i%2-.5)*.6,.9+.07*i); S(sfx,'foley-card-touch',3.84+i*.1,.2,(i%2-.5)*.5,.8)
S(sfx,'whoosh-fast-medium',3.55,.32,0,1.0)                                            # tekstwissel
S(sfx,'reverse-whoosh-medium-strong',7.55,.36); S(sfx,'shimmer-medium-bright',7.57,.55); S(sfx,'appear-poof',7.55,.22)   # alles gesorteerd
S(sfx,'whoosh-slow-medium',8.1,.5,0,1.0)                                              # camera naar de held
S(sfx,'impact-deep-hard',8.45,.55); place(sfx,thump(120,48,.5),8.45,0,.25); S(sfx,'mechanical-latch-light',8.44,.4); S(sfx,'appear-burst',8.47,.22)
for j,ft in enumerate([8.70,8.78,8.86,8.94,9.02]):
    S(sfx,'foley-card-slide',ft,.32,(j-2)*.3,.95+.06*j); place(bells,mallet(mf(76+2*j+(j>2)),.35,.6),ft+.005,(j-2)*.25,.12)
S(sfx,'whoosh-medium-medium',11.2,.45,0,1.0); S(sfx,'mechanical-latch-heavy',11.3,.6); S(sfx,'impact-medium-firm',11.3,.4)   # map dicht
S(sfx,'reverse-whoosh-long-strong',12.93,.5); S(sfx,'whoosh-slow-medium',12.15,.45,0,1.2)    # tablet vliegt in
S(sfx,'impact-deep-hard',12.93,.7); S(sfx,'mechanical-latch-heavy',12.95,.45); S(sfx,'shimmer-short-bright',12.97,.3); place(sfx,thump(150,40,.6),12.93,0,.3)   # dock
S(sfx,'click-button-soft',13.65,.3,.2)
S(sfx,'whoosh-medium-hard',14.3,.45,0,.95)                                            # muur zakt weg
S(sfx,'riser-1s-strong',T1,.6)                                                        # opbouw naar logo
for k,t in enumerate(np.arange(13.6,15.1,.1)): place(drums,C*(.3+.6*(t-13.6)/1.5),t,0,.3+.12*(t-13.6)/1.5)  # caps
for k,t in enumerate((14.85,14.94,15.03,15.12)): S(sfx,'mechanical-latch-light',t,.3,-.3+.2*k,1.0+.12*k)   # lagen klikken in elkaar
S(sfx,'cinematic-metal-big',T1,.85); S(sfx,'cinematic-drum-big',T1,.55); S(sfx,'boom-hit-medium',T1,.4); S(sfx,'shimmer-long-sparkle',T1+.04,.6)   # logo-hit
for k,m in enumerate([84,88,91,95,91,88,96]): place(bells,bell(mf(m),1.8),T1+.12+k*.085,(k%2-.5),.12)
S(sfx,'click-button-firm',15.95,.5); S(sfx,'pop-medium-in',15.96,.35)                 # knop
S(sfx,'shimmer-short-bright',15.72,.3)                                               # naam

# ---------- verwerking ----------
sidechain=np.ones(N)
for t in kicks:
    i=int(t*SR); n=int(.32*SR); env=1-.62*np.exp(-np.arange(n)/SR/.11)*(1-np.exp(-np.arange(n)/SR/.004)*0.0); sidechain[i:i+n]=np.minimum(sidechain[i:i+n],env[:max(0,min(n,N-i))] if i+n<=N else env[:N-i])
sidechain=np.convolve(sidechain,np.ones(96)/96,mode='same')
synth_bus=run(Pedalboard([HighpassFilter(60),Chorus(rate_hz=.35,depth=.25,mix=.25),Reverb(room_size=.55,damping=.55,wet_level=.22,dry_level=.85),Compressor(-22,2,10,160)]),synth*sidechain[:,None])
# lowpass-breakdown op ritme/arp tijdens de held
m=np.zeros(N); a=int(8.1*SR); b=int(11.1*SR); m[a:b]=1; m=np.convolve(m,np.hanning(int(.5*SR))/np.hanning(int(.5*SR)).sum(),mode='same')[:N]
drums_lp=lp(drums.T,500).T; drums=drums*(1-.85*m[:,None])+drums_lp*(.85*m[:,None])
drum_bus=run(Pedalboard([HighpassFilter(35),Compressor(-16,3,5,90),Reverb(room_size=.25,wet_level=.08,dry_level=.95)]),drums)
bell_bus=run(Pedalboard([HighpassFilter(250),Delay(delay_seconds=B*.75,feedback=.32,mix=.22),Reverb(room_size=.6,damping=.5,wet_level=.3,dry_level=.8)]),bells*sidechain[:,None]**.5)
sfx_bus=run(Pedalboard([HighpassFilter(30),Reverb(room_size=.45,damping=.5,wet_level=.2,dry_level=.9),Compressor(-18,2.2,4,100)]),sfx)

mix=synth_bus*.72+drum_bus*.52+bell_bus*.55+sfx_bus*1.2
fade=np.ones(N); n=int(.9*SR); fade[-n:]=np.linspace(1,0,n); fade[:int(.01*SR)]=np.linspace(0,1,int(.01*SR)); mix*=fade[:,None]
mix=run(Pedalboard([HighpassFilter(38),LowShelfFilter(cutoff_frequency_hz=110,gain_db=-4.5),Compressor(-14,1.6,20,180)]),mix)
OUT=os.environ['AD_OUT']; os.makedirs(OUT,exist_ok=True)
def save(x,name): sf.write(os.path.join(OUT,name),x[:int(SR*DUR)].astype(np.float32),SR,subtype='FLOAT')
save(synth_bus,'b_synth.wav'); save(drum_bus,'b_drums.wav'); save(bell_bus,'b_bells.wav'); save(mix,'mix.wav'); save(sfx_bus,'sfx_only.wav'); save(synth_bus*.72+drum_bus*.52+bell_bus*.55,'music_only.wav')
for nm,x in (('mix',mix),):
    print(nm,'peak %.1f dBFS rms %.1f dBFS'%(20*np.log10(np.abs(x).max()),20*np.log10(np.sqrt((x**2).mean()))))
