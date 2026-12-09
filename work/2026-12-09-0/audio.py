import sys; sys.path.insert(0,'../../tools')
from audiolib import *
DUR=22.0
def build(sfx_only):
    S=Song(DUR,seed=9)
    # intro: zacht ticken + scroll-geruis (camerarol-chaos)
    S.tone  # noqa
    S.add(S.fx,S.tone(midi(40),3.0,.4,2.5,(1,.4,.1)),0,.10)
    tt=.4;gap=.45
    while tt<8.1:
        S.add(S.fx,S.tone(1500,.03,.0003,.008,(1,.4)),tt,.18); tt+=gap; gap=max(.16,gap*.95)
    for k in range(9): S.swish(.3+k*.9,.6,1800,5000,.05)
    S.add(S.fx,S.tone(midi(55),.4,.002,.15,(1,.5))+S.noise(.2)[:int(.4*SR)].repeat(1)[:0].sum(),0,0)
    S.kick(0,.5)  # hook-klap
    S.add(S.fx,S.tone(midi(72),.4,.002,.15,(1,.3)),2.95,.10); S.add(S.fx,S.tone(midi(67),.4,.002,.15,(1,.3)),3.05,.08)
    # ringen / vraagtekens
    for i,t in enumerate([1.0,1.9,3.3,4.0]): S.add(S.fx,S.tone(midi(79+i%2*5),.25,.002,.08,(1,.3)),t,.07)
    # paneel + caption
    S.swish(4.7,.7,600,6000,.20,'ramp'); S.add(S.fx,S.tone(midi(48),.5,.002,.2,(1,.4)),5.3,.35)
    S.add(S.fx,S.tone(midi(76),.3,.002,.1,(1,.3)),5.75,.10)
    # tap
    S.click(7.35,.55); S.chirp(7.5,700,1500,.25,.16); S.swish(8.0,.6,6000,500,.14)
    # wipe
    S.swish(8.3,1.7,300,9000,.26,'ramp'); S.add(S.fx,S.tone(midi(36),1.4,.003,.5,(1,.4)),8.3,.22)
    S.add(S.fx,S.tone(midi(79),.4,.002,.15,(1,.3)),9.6,.12)
    # groove vanaf 8.9: frisse ochtend, 108 bpm
    BPM=108;beat=60/BPM;bar=beat*4
    prog=[(48,[60,64,67]),(43,[59,62,67]),(45,[57,60,64]),(41,[57,60,65])]
    tp=9.0;ci=0
    while tp<DUR-.01:
        r,ch=prog[ci%4];seg=min(bar,DUR-tp)
        for m in ch: S.add(S.music,S.tone(midi(m),seg+.4,.02,.6,(1,.25,.1)),tp,.05)
        for k in range(8):
            S.add(S.music,S.tone(midi(r),beat/2*.9,.004,.14,(1,.5,.2)),tp+k*beat/2,.14)
            if k%2==1: S.add(S.music,S.tone(midi(ch[(k//2)%3]+24),.2,.002,.07,(1,.4,.2)),tp+k*beat/2,.05)
        for k in range(4):
            S.kick(tp+k*beat,.22)
            S.add(S.music,S.noise(.05)*S.env(int(.05*SR),.0005,.012),tp+k*beat+beat/2,.05)
            if k in(1,3): S.add(S.music,S.noise(.12)*S.env(int(.12*SR),.001,.04)*.6,tp+k*beat,.09)
        tp+=bar;ci+=1
    # kaarten
    for k in range(6):
        t0=10.35+k*.27
        S.add(S.fx,S.noise(.06)*S.env(int(.06*SR),.001,.02),t0,.07)
        S.add(S.fx,S.tone(midi(72+k*2),.3,.002,.1,(1,.3)),t0+.75,.12)
    S.swish(9.9,.5,500,5000,.12,'ramp')
    S.swish(13.3,1.2,400,6000,.16)
    for k in range(6): S.click(13.5+k*.06,.18)
    S.add(S.fx,S.tone(midi(84),.5,.002,.2,(1,.3)),14.7,.12); S.add(S.fx,S.tone(midi(88),.6,.002,.25,(1,.3)),14.85,.10)
    # outro
    S.swish(16.4,.9,300,9000,.22,'ramp'); S.add(S.fx,S.tone(midi(36),1.4,.003,.5,(1,.4)),16.4,.2)
    S.add(S.fx,S.tone(midi(79),.4,.002,.12,(1,.3)),17.3,.12); S.add(S.fx,S.tone(midi(84),.5,.002,.15,(1,.3)),17.45,.12)
    for m in(60,64,67,72): S.add(S.fx,S.tone(midi(m),3.2,.004,1.4,(1,.35,.15)),17.2,.08)
    S.add(S.fx,S.tone(midi(48),.3,.002,.1,(1,.3)),18.4,.2); S.chirp(18.4,600,1400,.2,.12)
    S.write('/tmp/music.wav' if not sfx_only else '/tmp/sfx.wav',sfx_only=sfx_only)
build(False);build(True)
