import sys,os; sys.path.insert(0,os.path.join(os.path.dirname(os.path.abspath(__file__)),'../../tools'))
from audiolib import *
D=18.5; out=sys.argv[1] if len(sys.argv)>1 else '.'
def build(name,sfx):
    S=Song(D,seed=45)
    def pop(at,m,g=.25): S.chirp(at,midi(m),midi(m+12),.09,g)
    S.click(.02,.5); pop(.1,72); pop(.3,79,.2)
    # scroll-tikjes, versnellen en vertragen
    for k in range(1,34):
        x=k/34; y=(x/4)**(1/3) if x<.5 else 1-(2-2*x)**(1/3)/2
        S.click(.5+6.4*y,.2)
    for t in [2.6,6.7,9.9]: S.swish(t-.1,.3,800,5000,.18)
    for i in range(6): pop(6.9+i*.09,76+i,.18)
    for i in range(12):
        S.swish(7.8+i*.1,.25,600,4500,.12); pop(8.35+i*.1,67+[0,2,4,7,9,12][i%6]+i//6*2,.16)
    S.add(S.fx,S.tone(midi(84),.8,.003,.3,(1,.3)),9.6,.25)
    pop(10.15,69,.35); S.click(11.5,.9); pop(11.55,81,.3); pop(11.66,88,.25)
    S.swish(12.2,.7,300,7000,.4)
    for i,m in enumerate([72,76,79,84]): pop(12.9+i*.28,m,.3); S.click(12.9+i*.28,.35)
    pop(14.15,91,.18); S.swish(15.2,.65,400,8000,.38)
    S.add(S.fx,S.tone(75,.4,.002,.14,(1,.5)),15.65,.6)
    for k,m in enumerate([72,76,79,84]): S.add(S.fx,S.tone(midi(m),1.6,.004,.6,(1,.3,.1)),16.0+k*.11,.18)
    # rustige avond lo-fi, 84 bpm
    b=60/84; prog=[[53,57,60,64],[52,55,59,62],[50,53,57,60],[48,52,55,59]]
    t=0;i=0
    while t<D-.05:
        ch=prog[(i//4)%4]
        if i%4==0:
            for n in ch: S.add(S.music,S.tone(midi(n+12),b*4,.05,1.4,(1,.25,.05)),t,.07)
            S.add(S.music,S.tone(midi(ch[0]-12),b*3,.02,.9,(1,.3)),t,.18)
        if i%2==0: S.kick(t,.2)
        else: S.add(S.music,S.noise(.12)*S.env(int(.12*SR),.001,.035),t,.07)
        S.add(S.music,S.noise(.03)*S.env(int(.03*SR),.001,.008),t+b*.56,.04)
        S.add(S.music,S.tone(midi(ch[(i*3)%4]+24),.6,.004,.18,(1,.2)),t+b*.5,.05)
        t+=b;i+=1
    S.write(name,sfx_only=sfx)
build(out+'/music.wav',False); build(out+'/sfx.wav',True)
