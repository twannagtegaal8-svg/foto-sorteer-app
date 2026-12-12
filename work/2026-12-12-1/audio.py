import sys,os; sys.path.insert(0,os.path.join(os.path.dirname(os.path.abspath(__file__)),'../../tools'))
from audiolib import *
D=21.8; out=sys.argv[1] if len(sys.argv)>1 else '.'
T=[0,3.0,5.9,8.5,11.1,14.2]
def build(name,sfx):
    S=Song(D,seed=129)
    def pop(at,m,g=.22): S.chirp(at,midi(m),midi(m+12),.09,g)
    def thud(at,g=.5): S.add(S.fx,S.tone(100,.28,.001,.08,(1,.5)),at,g); S.click(at,.2)
    thud(0,.7); S.click(.02,.5); pop(.25,76)
    pop(1.15,81,.3)
    for t in T[1:]: S.swish(t,.42,400,5200,.32); thud(t+.4,.22)
    pop(3.35,74)
    for k in range(30): S.click(3.45+2.2*(k/30)**.9,.2)
    pop(3.6,86,.2); pop(4.2,88,.2)
    thud(6.15,.8); S.add(S.fx,S.tone(midi(55),.5,.005,.18,(1,.7,.5)),6.2,.3); S.chirp(6.5,midi(72),midi(64),.35,.15)
    pop(8.75,79,.3); S.add(S.fx,S.tone(midi(91),1.0,.002,.3,(1,0,.3)),9.02,.2); thud(9.0,.4); pop(9.6,76)
    pop(11.3,72)
    for i in range(4):
        thud(11.25+i*.1,.2)
        for j in range(3):
            a=11.75+i*.2+j*.28; S.swish(a,.3,800,2800,.08); pop(a+.35,[72,76,79,84][i]+j*2,.1); S.click(a+.4,.22)
    pop(14.3,84,.25)
    for k,m in enumerate([72,76,79,84]): S.add(S.fx,S.tone(midi(m),1.2,.003,.4,(1,.3,.1)),14.45+k*.08,.17)
    S.click(15.0,.5); S.click(15.55,.5); pop(15.55,79)
    S.swish(17.0,.7,3000,300,.35); pop(17.55,81)
    S.swish(18.4,.5,200,4000,.35,'up'); thud(18.85,.7)
    for k,m in enumerate([60,67,72,76,79]): S.add(S.fx,S.tone(midi(m),2.2,.005,.9,(1,.3,.1)),18.9+k*.07,.16)
    pop(19.35,88); S.click(19.6,.3)
    # rustige avond-lofi, 86 bpm, warme akkoorden
    b=60/86; prog=[[50,53,57,60],[43,47,50,53],[48,52,55,59],[45,49,52,55]]
    mel=[76,0,74,72,0,69,72,0]
    t=0;i=0
    while t<D-.05:
        ch=prog[(i//4)%4]
        if i%4==0:
            for m in ch: S.add(S.music,S.tone(midi(m+12),b*4,.03,1.2,(1,.25,.08)),t,.07)
        if i%2==0: S.kick(t,.2); S.kick(t+b*.75,.09)
        else: S.add(S.music,S.noise(.14)*S.env(int(.14*SR),.002,.04),t,.08)
        for h in (0,.62): S.add(S.music,S.noise(.03)*S.env(int(.03*SR),.001,.006),t+b*h,.05)
        S.add(S.music,S.tone(midi(ch[0]-12),.6,.01,.3,(1,.3)),t,.16)
        if mel[i%8]: S.add(S.music,S.tone(midi(mel[i%8]),.6,.004,.2,(1,.15)),t+b*.5,.07)
        t+=b;i+=1
    S.write(name,sfx_only=sfx)
build(out+'/music.wav',False); build(out+'/sfx.wav',True)
