import sys; sys.path.insert(0,'/tmp/studio/tools')
from audiolib import *
D=20.2
def build(name,sfx_only):
    S=Song(D,seed=5)
    def hit(at,g=.6):
        S.add(S.fx,S.tone(60,.4,.002,.18,(1,.5))+S.lp(S.noise(.4),5000,300)*S.env(int(.4*SR),.001,.12)*.5,at,g)
    def pop(at,f=520,g=.35): S.chirp(at,f,f*2,.09,g)
    # scene entrances
    starts=[0,2.4,4.6,7.2,11.4,14.4,16.9]
    for s in starts: hit(s+.01,.8); S.swish(max(0,s-.18),.2,800,6000,.2,'ramp')
    for t in [.12,.3, 2.62,2.8, 4.72,4.9,5.0, 7.5,7.8,9.55, 11.65,11.9, 14.65,14.9]: pop(t+.04,600+int(t*7)%5*80)
    for t in [.3,3.0,5.3,6.5,9.4,9.5,9.6,13.55,15.5,17.2,17.55,17.85]: pop(t,900,.3)
    for i in range(14): S.click(5.5+i*.9/14,.15)       # typing
    S.swish(3.1,.8,300,5000,.25,'ramp'); S.click(3.95,.7)  # progress + done
    for i in range(3): S.swish(8.0+i*.25,.25,3000,500,.3)  # cards in
    for i in range(3): S.swish(9.7+i*.22,.4,2500,400,.25); S.click(10.2+i*.22,.5)
    for i in range(3): S.click(12.4+i*.4+.35,.6); pop(12.4+i*.4+.35,1200,.3)
    S.chirp(15.95,900,200,.25,.35)
    for t in (16.9,): S.chirp(t+.3,400,1600,.5,.3)
    # music: 120 bpm groove, bass + chords + hat
    prog=[(45,[57,60,64]),(41,[53,57,60]),(48,[55,60,64]),(43,[55,59,62])]
    t=0;i=0
    while t<D-.01:
        r,ch=prog[i%4]
        for k in range(4):
            S.kick(t+k*.5,.22)
            S.add(S.music,S.tone(midi(r+(12 if k%2 else 0)),.4,.005,.18,(1,.5,.2)),t+k*.5,.14)
            S.add(S.music,S.noise(.05)*S.env(int(.05*SR),.0005,.012),t+k*.5+.25,.07)
        for m in ch: S.add(S.music,S.tone(midi(m+12),.45,.003,.14,(1,.3,.1)),t+.25,.05); S.add(S.music,S.tone(midi(m+12),.45,.003,.14,(1,.3,.1)),t+1.25,.05)
        t+=2; i+=1
    S.write(name,sfx_only=sfx_only)
build('/tmp/music.wav',False); build('/tmp/sfx.wav',True)
