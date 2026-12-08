import numpy as np, wave, sys
SR=44100; DUR=18.0; N=int(SR*DUR)
SFXONLY=len(sys.argv)>1
rng=np.random.default_rng(31)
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
def tick(at,g=.3):
    add(fx,tone(1500,.03,.0003,.008,(1,.4)),at,g)
def chirp(at,f0,f1,dur,g):
    n=int(dur*SR); x=np.arange(n)/SR; ph=2*np.pi*np.cumsum(np.linspace(f0,f1,n))/SR
    add(fx,np.sin(ph)*env(n,.005,dur/2.5),at,g)
# ---- chaos 0-4.4: notification, ticking clock, rumble
add(fx,tone(880,.5,.002,.18,(1,.3))+tone(1175,.5,.002,.25,(1,.3))*.0,.2,.18)
add(fx,tone(1175,.6,.002,.25,(1,.3)),.34,.16)
n=int(4.2*SR); add(fx,lp(noise(4.2),200,6500)*np.linspace(.05,1,n)**2*.28,.2)
add(fx,tone(48,4.4,.5,3.5,(1,.5,.2)),0,.10)
tt=.7; gap=.25
while tt<4.3:
    tick(tt,.28); tt+=gap; gap=max(.07,gap*.94)
# scroll swishes
for k in range(10): swish(.3+k*.4,.35,2500,6000,.05)
# drop 4.45
add(fx,tone(52,1.4,.002,.5,(1,.5))+lp(noise(1.4),4500,180)*env(int(1.4*SR),.002,.3)*.6,4.4,.95)
swish(4.4,.9,600,9000,.28,'ramp')
# ---- groove from 4.45
BPM=116; beat=60/BPM
prog=[(45,[57,60,64]),(41,[57,60,65]),(48,[55,60,64]),(43,[55,59,62])]  # Am F C G
tp=4.4; ci=0
bar=beat*4
while tp<DUR-.01:
    root,ch=prog[ci%4]; seg=min(bar,DUR-tp)
    for m in ch: add(music,tone(midi(m),seg+.4,.02,.5,(1,.25,.1)),tp,.05)
    for k in range(8):
        add(music,tone(midi(root),beat/2*.9,.004,.14,(1,.5,.2)),tp+k*beat/2,.15)
        if k%2==1: add(music,tone(midi(ch[(k//2)%3]+12),.2,.002,.07,(1,.4,.2)),tp+k*beat/2,.06)
    for k in range(4):
        kk=np.sin(2*np.pi*(45+90*np.exp(-np.arange(int(.3*SR))/SR*40))*np.arange(int(.3*SR))/SR)*env(int(.3*SR),.001,.1)
        add(music,kk,tp+k*beat,.25)
        add(music,noise(.05)*env(int(.05*SR),.0005,.012),tp+k*beat+beat/2,.05)
        if k in (1,3): add(music,noise(.12)*env(int(.12*SR),.001,.04)*.6+tone(190,.12,.001,.05,(1,.5))*.5,tp+k*beat,.10)
    tp+=bar; ci+=1
# ---- UI/FX
SORT=[]
for j in range(18):
    fi=j%6;k=j//6;t0=4.45+fi*.12+k*.07;land=t0+.9
    add(fx,noise(.06)*env(int(.06*SR),.001,.02),t0,.06)
    add(fx,tone([784,880,988,1175,1319,1568][fi],.15,.001,.05,(1,.3)),land,.09)
for i in range(6): add(fx,tone(midi(84+i),.4,.002,.15,(1,.4)),4.75+i*.1+.2,.05)
swish(7.4,.5,6000,500,.14)
# hero folder + taps
add(fx,tone(midi(79),.5,.002,.2,(1,.3)),8.2,.07)
for T in (8.55,9.55): add(fx,tone(1900,.03,.0005,.012,(1,))*.6+noise(.03)*env(int(.03*SR),.0003,.006)*.4,T,.5); add(fx,tone(190,.12,.001,.04,(1,.4)),T,.4)
for i in range(6): add(fx,tone(midi(72+i*2),.2,.002,.07,(1,.3)),8.85+i*.07,.05)
swish(9.65,.6,500,6000,.18,'ramp')
chirp(10.0,700,1500,.25,.16)
add(fx,tone(midi(79),.4,.002,.12,(1,.3)),10.55,.1); add(fx,tone(midi(84),.5,.002,.15,(1,.3)),10.68,.1)
for m in (72,76,79,84): add(fx,tone(midi(m),1.4,.003,.5,(1,.3)),10.95,.06)
# wipes
swish(11.0,.8,300,8000,.2,'ramp'); swish(14.3,.8,300,8000,.2,'ramp')
add(fx,tone(midi(36),1.4,.003,.5,(1,.4)),11.0,.2)
# outro chord
for m in (57,60,64,69): add(fx,tone(midi(m),3.0,.004,1.3,(1,.35,.15)),15.0,.09)
add(fx,tone(midi(33),3.0,.004,.9,(1,.4)),15.0,.22)
add(fx,tone(1568,2.0,.002,.5,(1,.4)),16.2,.07); add(fx,tone(2093,1.4,.002,.35,(1,.3)),16.8,.04)
duck=np.ones(N); duck[(t>8.2)&(t<10.4)]=.55; duck[(t>11.7)&(t<14.3)]=.8
music*=duck; music*=np.clip((DUR-t)/1.2,0,1)
if SFXONLY: music*=0
irl=int(1.3*SR); ir=rng.standard_normal(irl)*np.exp(-np.arange(irl)/SR*3.4); ir[0]=0
def conv(x):
    n=len(x)+len(ir); F=1<<(n-1).bit_length(); return np.fft.irfft(np.fft.rfft(x,F)*np.fft.rfft(ir,F),F)[:len(x)]
dry=music+fx; wet=conv(music*.6+fx*.4)*.10
mix=dry+wet
L=mix+np.roll(wet,int(.012*SR))*.5; R=mix+np.roll(wet,int(.019*SR))*.5
st=np.stack([L,R],1); st/=np.max(np.abs(st))/.89
st*=np.clip(t*20,0,1)[:,None]; st*=np.clip((DUR-t)*8,0,1)[:,None]
name='sfx3.wav' if SFXONLY else 'music3.wav'
with wave.open(name,'wb') as w:
    w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes((st*32767).astype('<i2').tobytes())
print('ok',name)
