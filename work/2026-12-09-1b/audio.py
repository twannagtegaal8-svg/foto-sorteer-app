import sys,json; sys.path.insert(0,'/tmp/studio/tools')
from audiolib import *
D=20.2; L=json.load(open('/tmp/land.json'))
def build(name,sfx):
    S=Song(D,seed=9)
    for i,l in enumerate(L):
        for t in l:
            S.click(t,.55); S.chirp(t,500+i*220,900+i*220,.08,.22)
    for t in [.0,3.0,4.2,5.4,7.4,7.7,11.6,11.85]: S.add(S.fx,S.tone(70,.35,.002,.15,(1,.5)),t+.02,.6); S.swish(max(0,t-.1),.2,900,6000,.18,'ramp')
    S.swish(14.7,.5,400,7000,.35,'hump'); S.add(S.fx,S.tone(60,.5,.002,.2,(1,.5)),15.0,.8)
    for t in [15.3,15.65,15.95]: S.chirp(t,500,1500,.1,.3)
    prog=[(45,[57,60,64]),(41,[53,57,60]),(48,[55,60,64]),(43,[55,59,62])]
    t=0;i=0
    while t<D-.01:
        r,ch=prog[i%4]
        for k in range(4):
            S.kick(t+k*.5,.2); S.add(S.music,S.tone(midi(r+(12 if k%2 else 0)),.4,.005,.18,(1,.5,.2)),t+k*.5,.13)
            S.add(S.music,S.noise(.05)*S.env(int(.05*SR),.0005,.012),t+k*.5+.25,.06)
        for m in ch:
            for o in (.25,1.25): S.add(S.music,S.tone(midi(m+12),.45,.003,.14,(1,.3,.1)),t+o,.05)
        t+=2;i+=1
    S.write(name,sfx_only=sfx)
build('/tmp/musicb.wav',False);build('/tmp/sfxb.wav',True)
