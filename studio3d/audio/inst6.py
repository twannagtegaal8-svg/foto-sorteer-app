import sys, os; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from a5lib import *
from scipy.signal import lfilter

def midis(ms): return [mf(m) for m in ms]

# ---------- Karplus-Strong: getokkelde snaar (ukelele / bas) ----------
def ks(f,d=1.0,a=.994,c=.25,pick=1.0):
    L=int(SR/f-.5); fa=SR/(L+.5)
    n=int(d*SR*fa/f)+L+4
    nn=np.arange(L); K=min(40,L//2-1); pp=.14+.05*rng.random(); e=np.zeros(L)
    for k in range(1,K+1):
        e+=np.sin(2*np.pi*k*nn/L+.6*rng.standard_normal())*abs(np.sin(np.pi*k*pp))/k**(.55+c)
    e+=.12*np.abs(e).max()*rng.standard_normal(L)
    e-=e.mean(); e=e/(np.abs(e).max()+1e-9)*pick
    x=np.zeros(n); x[:L]=e
    den=np.zeros(L+2); den[0]=1.; den[L]-=a/2; den[L+1]-=a/2
    y=lfilter([1.],den,x)
    idx=np.arange(0,len(y)-2,f/fa); y=np.interp(idx,np.arange(len(y)),y)
    y=y[:int(d*SR)]; pk=np.abs(y).max()+1e-9
    env=np.minimum(1,np.arange(len(y))/(.002*SR))*np.minimum(1,(len(y)-np.arange(len(y)))/(.03*SR))
    return y/pk*env

def strum(buf,t,notes,down=True,vel=1.,g=.2,pan=0.,spread=.013,d=.9,a=.993,c=.3):
    order=list(notes) if down else list(notes)[::-1]
    for i,m in enumerate(order):
        x=ks(mf(m),d,a,c)*vel*(.85+.15*rng.random())
        place(buf,x,t+i*spread*(1 if down else .8),pan+(i-1.5)*.09,g*(1. if down else .82))

def chuck(buf,t,notes,g=.12,pan=0.):
    for i,m in enumerate(notes):
        x=ks(mf(m),.07,.9,.5)*(.8+.2*rng.random()); place(buf,x,t+i*.008,pan,g)
    place(buf,bp(noise(.04),900,3500)*np.exp(-tt(.04)/.012),t,pan,g*.7)

# ---------- piano (additief, met hamerklik) ----------
def piano(f,d=2.6,vel=.7):
    t=tt(d); x=np.zeros_like(t)
    tau0=float(np.interp(f,[65,260,1046,2093],[5.0,3.4,1.7,.8]))
    for n in range(1,15):
        fn=n*f*np.sqrt(1+.0004*n*n)
        if fn>SR/2.3: break
        amp=(vel**(.4+.1*n))/n**1.05; tau=tau0/(1+.5*(n-1))
        x+=amp*np.sin(2*np.pi*fn*t+rng.random()*6.283)*np.exp(-t/tau)
    x+=.3*np.sin(2*np.pi*f*1.0006*t)*np.exp(-t/(tau0*.9))
    ham=bp(noise(.03),1200,5200)*np.exp(-tt(.03)/.006)*.5*vel; x[:len(ham)]+=ham
    x*=np.minimum(1,t/.0025)*np.minimum(1,(d-t).clip(0)/.12)
    return x/(np.abs(x).max()+1e-9)*vel

# ---------- strijkers (ensemble van gedetuneerde zaagtanden) ----------
def strings(ms,d,att=.5,rel=.7,vib=.003,bright=2600,g=1.):
    t=tt(d+rel); out=np.zeros((len(t),2))
    for m in ms:
        f=mf(m)
        for c,pan in ((-10,-.7),(-3,-.25),(4,.25),(11,.7)):
            ph0=rng.random()*6.283
            fr=f*2**(c/1200)*(1+vib*np.sin(2*np.pi*5.3*t+ph0))
            ph=np.cumsum(fr)/SR+rng.random(); s=2*(ph%1)-1
            th=(pan+1)*np.pi/4; out[:,0]+=s*np.cos(th); out[:,1]+=s*np.sin(th)
    out=lp(out.T,bright).T
    env=np.minimum(1,t/att)**1.5*np.where(t>d,np.exp(-(t-d)/(rel*.4)),1.)
    return out*env[:,None]*(.05*g/np.sqrt(len(ms)))

# ---------- elektrische piano (FM) ----------
def rhodes(f,d=1.4,vel=.8):
    t=tt(d); I=(1.1+1.7*vel)*np.exp(-t/.2)+.22
    car=np.sin(2*np.pi*f*t+I*np.sin(2*np.pi*f*t))
    tine=.16*vel*np.sin(2*np.pi*f*14*t)*np.exp(-t/.045)
    x=(car*np.exp(-t/(.55+d*.35))+tine)*np.minimum(1,t/.003)*np.minimum(1,(d-t).clip(0)/.05)
    return x*vel

def autopan(x,rate=4.3,depth=.25,ph=0.):
    t=np.arange(len(x))/SR; m=np.sin(2*np.pi*rate*t+ph)*depth
    y=x.copy(); y[:,0]*=1+m; y[:,1]*=1-m; return y

def snare(d=.22,tone=190):
    t=tt(d); return (bp(noise(d),1800,7500)*np.exp(-t/.07)*.9+np.sin(2*np.pi*(tone+60*np.exp(-t/.02))*t)*np.exp(-t/.06)*.6)

def sidechain(times,depth=.6,rel=.14,hold=.30):
    sc=np.ones(N)
    for t in times:
        i=int(t*SR); n=int(hold*SR)
        if i>=N: continue
        k=np.arange(min(n,N-i))/SR; env=1-depth*np.exp(-k/rel)*(1-np.exp(-k/.004))
        sc[i:i+len(k)]=np.minimum(sc[i:i+len(k)],env)
    return np.convolve(sc,np.ones(96)/96,mode='same')

def duck_from(sfx,amount=.3):
    env=np.abs(sfx).max(1); env=np.convolve(env,np.ones(int(.06*SR))/int(.06*SR),mode='same')
    env=np.convolve(env,np.hanning(int(.25*SR))/np.hanning(int(.25*SR)).sum(),mode='same')
    env=np.clip(env/(np.percentile(env,99.5)+1e-9),0,1)
    return 1-amount*env

BARS=[T0+i*BAR for i in range(7)]
def inhero(t): return 8.1<=t<11.1
LANDS=[e for e in EV if e['type']=='land']
WORDS=[e for e in EV if e['type']=='word']
def scalenote(i,n,sc): return sc[min(len(sc)-1,round(i*(len(sc)-1)/max(1,n-1)))]

def selftest():
    # toonhoogte-controle van KS en piano
    for m in (36,48,60,72,84):
        y=ks(mf(m),.8); F=np.fft.rfftfreq(len(y),1/SR); P=np.abs(np.fft.rfft(y*np.hanning(len(y))))
        print('ks',m,'doel %.1f'%mf(m),'gemeten %.1f'%F[P.argmax()])
if __name__=='__main__': selftest()
