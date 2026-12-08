import numpy as np, wave
SR=44100; DUR=25.5; N=int(SR*DUR)
rng=np.random.default_rng(11)
t=np.arange(N)/SR
fx=np.zeros(N); music=np.zeros(N)
def add(buf,sig,at,gain=1.0):
    i=int(at*SR)
    if i>=N or i<0: return
    e=min(N,i+len(sig)); buf[i:e]+=sig[:e-i]*gain
def env(n,a,d):
    x=np.arange(n)/SR; return np.minimum(1,x/max(a,1e-4))*np.exp(-x/d)
def tone(f,dur,a=0.005,d=0.3,harm=(1,.35,.15)):
    n=int(dur*SR); x=np.arange(n)/SR; return sum(h*np.sin(2*np.pi*f*(k+1)*x) for k,h in enumerate(harm))*env(n,a,d)
def noise(dur): return rng.standard_normal(int(dur*SR))
def lp(x,f0,f1):
    y=np.zeros_like(x); a=0; n=len(x)
    c=1-np.exp(-2*np.pi*np.linspace(f0,f1,n)/SR)
    for i in range(n): a+=c[i]*(x[i]-a); y[i]=a
    return y
def midi(m): return 440*2**((m-69)/12)
def swish(at,dur,f0,f1,g,shape='hump'):
    n=int(dur*SR); w=np.sin(np.linspace(0,np.pi,n)) if shape=='hump' else np.linspace(0,1,n)**2
    add(fx,lp(noise(dur),f0,f1)*w,at,g)
def click(at,g=.5):
    add(fx,tone(1900,.03,.0005,.012,(1,))*.6+noise(.03)*env(int(.03*SR),.0003,.006)*.5,at,g)
    add(fx,tone(190,.12,.001,.04,(1,.4)),at,g*.8)
# ---- hook: drone, riser, shutters
add(fx,tone(55,3.2,.8,2.5,(1,.5,.2)),0,.10)
n=int(2.9*SR); add(fx,lp(noise(2.9),250,7500)*np.linspace(0,1,n)**2*.30,.1)
tt=.15; gap=.20
while tt<2.85:
    add(fx,noise(.025)*env(int(.025*SR),.0002,.005)*.5+tone(2600,.025,.0003,.006,(1,))*.2,tt,.5)
    add(fx,noise(.03)*env(int(.03*SR),.0002,.007)*.35,tt+.045,.5)
    tt+=gap; gap=max(.06,gap*.93)
imp=tone(52,1.3,.002,.5,(1,.5))+lp(noise(1.3),4500,180)*env(int(1.3*SR),.002,.28)*.6
add(fx,imp,3.0,.95)
swish(3.0,1.0,500,9000,.30,'ramp')
# ---- music from 3.0
prog=[(48,[60,64,67]),(55,[59,62,67]),(57,[60,64,69]),(53,[60,65,69])]
tp=3.0; ci=0
while tp<DUR-.01:
    root,ch=prog[ci%4]; seg=min(2.0,DUR-tp)
    for m in ch: add(music,tone(midi(m),seg+.6,.25,1.6,(1,.2,.08)),tp,.045)
    add(music,tone(midi(root-12),seg,.01,.6,(1,.4)),tp,.13)
    if tp>=5.0:
        add(music,tone(midi(root-12),.45,.01,.2,(1,.3)),tp+1.0,.10)
        for k in range(4):
            add(music,tone(midi(ch[[0,1,2,1][k%4]]+12),.35,.003,.12,(1,.5,.2)),tp+k*.5+.25,.05)
            add(music,tone(midi(ch[(k+1)%3]+24),.3,.003,.1,(1,.4)),tp+k*.5,.035)
    tp+=2.0; ci+=1
bt=7.0
while bt<22.0:
    kk=np.sin(2*np.pi*(45+90*np.exp(-np.arange(int(.3*SR))/SR*40))*np.arange(int(.3*SR))/SR)*env(int(.3*SR),.001,.1)
    add(music,kk,bt,.22); add(music,noise(.05)*env(int(.05*SR),.0005,.012),bt+.25,.05); bt+=.5
# ---- UI sounds
for T in (6.35,10.4,13.75): click(T,.55)
for T in (6.75,8.85,10.9): swish(T,.3,1500,8000,.12)
swish(12.0,.5,400,5000,.12,'ramp')
swish(14.3,.9,6000,300,.28)
add(fx,tone(midi(84),.9,.002,.35,(1,.3)),12.55,.04)
# ---- cards
for i in range(6):
    for k in range(3):
        t0=14.95+i*.3+k*.09; land=t0+.82
        add(fx,noise(.08)*env(int(.08*SR),.001,.02)*.5,t0,.10)
        f=[784,880,988,1175,1319,1568][i]
        add(fx,tone(f,.16,.001,.05,(1,.3)),land,.10)
    ll=14.95+i*.3+.18+.82
    add(fx,tone(midi(88-(5-i)),.5,.002,.18,(1,.4,.15)),ll+.08,.05)
# ---- privacy
duck=np.ones(N); duck[(t>19.1)&(t<22.0)]=.5
add(fx,tone(70,1.2,.002,.4,(1,.5)),19.5,.5)
add(fx,tone(1319,2.0,.002,.7,(1,.5,.25,.1))+tone(1976,2.0,.002,.4,(1,.3))*.4,19.7,.14)
# ---- outro
n=int(.9*SR); add(fx,lp(noise(.9),500,9000)*np.linspace(0,1,n)**2*.25,21.2)
swish(22.0,.8,300,8000,.2,'ramp')
for m in (60,64,67,72): add(fx,tone(midi(m),3.2,.004,1.5,(1,.35,.15)),22.7,.09)
add(fx,tone(midi(36),3.2,.004,.9,(1,.4)),22.7,.22)
add(fx,tone(1568,2.0,.002,.5,(1,.4)),24.0,.07)
add(fx,tone(2093,1.4,.002,.35,(1,.3)),24.5,.04)
music*=duck
music*=np.clip((DUR-t)/1.4,0,1)
irl=int(1.4*SR); ir=rng.standard_normal(irl)*np.exp(-np.arange(irl)/SR*3.2); ir[0]=0
def conv(x):
    n=len(x)+len(ir); F=1<<(n-1).bit_length(); return np.fft.irfft(np.fft.rfft(x,F)*np.fft.rfft(ir,F),F)[:len(x)]
dry=music+fx; wet=conv(music*.7+fx*.4)*.10
mix=dry+wet
L=mix+np.roll(wet,int(.012*SR))*.5; R=mix+np.roll(wet,int(.019*SR))*.5
st=np.stack([L,R],1); st/=np.max(np.abs(st))/.89
st*=np.clip(t*20,0,1)[:,None]; st*=np.clip((DUR-t)*8,0,1)[:,None]
with wave.open('music2.wav','wb') as w:
    w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes((st*32767).astype('<i2').tobytes())
print('ok',np.sqrt((st**2).mean()))
