import sys; sys.path.insert(0,'tools')
from audiolib import *
D=17.0; S=Song(D,seed=12); R0,RD=2.1,2.15
def bell(at,m,g,buf=None): S.add(S.fx if buf is None else buf,S.tone(midi(m),1.2,.002,.35,(1,0,.25,0,.1)),at,g)
# hook
bell(0,84,.16); bell(.18,88,.13); bell(.36,91,.11)
for k in range(8): S.click(.25+k*.19,.10)
S.swish(1.65,.55,400,6000,.22)
# sorteren
pent=[72,76,79,81,84,88]
for i in range(4):
    a=R0+i*RD
    for j in range(3):
        t=a+.08+j*.26
        S.swish(t,.36,700,4500,.10)
        S.click(t+.42,.55); bell(t+.42,pent[(i+j)%6],.09)
    S.swish(a+1.15,.45,200,2600,.28,'ramp')
    S.click(a+1.6,.9); S.chirp(a+1.6,190,70,.22,.45); bell(a+1.66,pent[i]+12,.07)
E=R0+4*RD
for k,m in enumerate((72,76,79,84)): bell(E+.15+k*.11,m,.14)
S.swish(13.25,.7,300,8000,.26,'ramp')
S.click(13.62,.6)
for m in (60,64,67,72): S.add(S.fx,S.tone(midi(m),2.8,.006,1.2,(1,.3,.1)),13.9,.07)
S.click(14.42,.5); bell(14.45,91,.10); bell(15.2,96,.07)
# muziek: frisse winterse bel-groove
prog=[(48,[60,64,67]),(45,[57,60,64]),(41,[57,60,65]),(43,[55,59,62])]
beat=RD/4
n=0; t=0.0
while t<D-.05:
    root,ch=prog[(n//4)%4]
    if n%4==0:
        for m in ch: S.add(S.music,S.tone(midi(m),RD+.4,.2,1.4,(1,.15)),t,.035)
        S.add(S.music,S.tone(midi(root-12),RD,.01,.7,(1,.35)),t,.11)
    S.add(S.music,S.tone(midi(ch[[0,2,1,2][n%4]]+12),.4,.003,.11,(1,.4,.15)),t,.05)
    S.add(S.music,S.noise(.04)*S.env(int(.04*SR),.0005,.01),t+beat/2,.04)
    if t>=R0-.05 and t<13.0 and n%2==0: S.kick(t,.20)
    n+=1; t=R0%beat+n*beat
S.write('work/2026-12-12-0/music.wav'); S.write('work/2026-12-12-0/sfx.wav',sfx_only=True)
