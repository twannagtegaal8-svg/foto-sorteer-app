import sys,os; sys.path.insert(0,os.path.join(os.path.dirname(os.path.abspath(__file__)),'../../tools'))
from audiolib import *
D=19.0; out=sys.argv[1] if len(sys.argv)>1 else '.'
def build(name,sfx):
    S=Song(D,seed=21)
    def printer(at,dur,g=.3):
        for k in range(int(dur/.035)):
            S.add(S.fx,S.tone(1250 if k%2 else 980,.022,.001,.012,(1,.5,.3)),at+k*.035,g*.55)
            S.add(S.fx,S.noise(.015)*S.env(int(.015*SR),.0005,.004),at+k*.035,g*.4)
    def thud(at,g=.8): S.add(S.fx,S.tone(75,.4,.002,.14,(1,.5)),at,g); S.click(at,g*.5)
    def pop(at,m,g=.3): S.chirp(at,midi(m),midi(m+12),.09,g)
    printer(.02,.25,.25)
    for t in [.35,1.45,2.55]:
        S.swish(t-.28,.3,700,5000,.2); printer(t,.42); pop(t+.42,76,.18)
    printer(3.9,.25)
    for t in [2.97,4.9,6.9,9.25]: S.swish(t-.12,.28,900,5500,.14)
    thud(5.08,.95); S.swish(4.85,.25,500,6000,.3,'ramp')
    S.click(7.7,.6)
    for k in range(13): S.click(7.8+k/13.0,.22)
    pop(8.95,81,.3)
    for i in range(6): pop(9.25+i*.07,72+[0,2,4,7,9,12][i],.2)
    printer(9.35,.5); S.click(10.6,.8); pop(10.68,79,.3); pop(10.8,84,.3)
    S.swish(11.0,.6,400,7000,.38); S.swish(11.3,.45,200,3000,.3)
    for i in range(4):
        pop(11.65+i*.13,67+i*3,.25)
        for j in range(3): S.click(12.15+j*.42+i*.1+.4,.28)
    S.swish(15.15,.55,500,8000,.38); thud(15.55,.6)
    for k,m in enumerate([72,76,79,84]): S.add(S.fx,S.tone(midi(m),1.2,.004,.45,(1,.3,.1)),16.25+k*.09,.2)
    # ochtendgroove: marimba in majeur, 108 bpm
    b=60/108; prog=[(48,[60,64,67,72]),(45,[57,60,64,69]),(41,[57,60,65,69]),(43,[59,62,67,71])]
    t=0;i=0
    while t<D-.05:
        r,ch=prog[(i//4)%4]
        S.kick(t,.2 if i%2==0 else .12)
        S.add(S.music,S.tone(midi(r),.5,.006,.2,(1,.4)),t,.16)
        for k,idx in enumerate([i%4,(i+2)%4]):
            S.add(S.music,S.tone(midi(ch[idx]+12),.4,.002,.1,(1,0,0,.3)),t+k*b/2,.085)
        S.add(S.music,S.noise(.05)*S.env(int(.05*SR),.001,.012),t+b/2,.05)
        t+=b;i+=1
    S.write(name,sfx_only=sfx)
build(out+'/music.wav',False); build(out+'/sfx.wav',True)
