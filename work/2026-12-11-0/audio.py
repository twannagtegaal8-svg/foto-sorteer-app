import sys,os; sys.path.insert(0,os.path.join(os.path.dirname(os.path.abspath(__file__)),'../../tools'))
from audiolib import *
D=21.8; out=sys.argv[1] if len(sys.argv)>1 else '.'
T=[0,1.9,4.5,7.1,9.7,12.3,15.2,18.6]
def build(name,sfx):
    S=Song(D,seed=61)
    def pop(at,m,g=.25): S.chirp(at,midi(m),midi(m+12),.09,g)
    def thud(at,g=.5): S.add(S.fx,S.tone(110,.25,.001,.07,(1,.5)),at,g); S.click(at,.2)
    S.click(.02,.6); thud(0,.6)
    for i,m in enumerate([72,76,79]): pop(.2+i*.14,m,.25)
    pop(.95,84,.2)
    for t in T[1:]: S.swish(t-.2,.4,500,6000,.3)
    for j,t in enumerate(T[1:6]):
        S.add(S.fx,S.tone(midi(72+j*2),.7,.003,.22,(1,.4,.15)),t+.08,.3)
        pop(t+(1.7 if j==4 else 1.25),79+j*2,.28)
    for k in range(14): S.click(T[1]+.1+k*.065,.28)
    for k in range(5): S.click(T[2]+.4+k*.16,.35); pop(T[2]+.45+k*.16,67+k*2,.1)
    for i in range(3): thud(T[3]+.3+i*.3,.55)
    S.swish(T[4]+.1,.7,200,1400,.35); S.click(T[4]+.55,.9); S.click(T[4]+.66,.6); S.swish(T[4]+.8,.9,150,900,.2)
    for k in range(24): S.click(T[5]+.15+k*.035,.2)
    for i,m in enumerate([76,81,74,79]): S.swish(T[5]+.8+i*.52,.4,600,2500,.14); pop(T[5]+1.05+i*.52,m,.08)
    for i in range(4):
        thud(T[6]+.3+i*.09,.25)
        for k in range(3): pop(T[6]+1.3+i*.16+k*.2,[72,76,79][k]+i*2,.14)
    pop(T[6]+2.35,86,.3)
    thud(T[7]+.35,.7)
    for k,m in enumerate([72,76,79,84]): S.add(S.fx,S.tone(midi(m),1.8,.004,.7,(1,.3,.1)),T[7]+.45+k*.09,.2)
    pop(T[7]+.8,91,.2); S.click(T[7]+1.9,.4); S.click(T[7]+2.6,.4)
    # frisse ochtendgroove, 112 bpm, marimba
    b=60/112; prog=[[48,52,55,59],[53,57,60,64],[45,48,52,55],[43,47,50,55]]
    mel=[0,2,1,3,2,0,3,1]
    t=0;i=0
    while t<D-.05:
        ch=prog[(i//4)%4]
        S.kick(t,.2 if i%2==0 else .13)
        if i%2: S.add(S.music,S.noise(.09)*S.env(int(.09*SR),.001,.025),t,.09)
        S.add(S.music,S.noise(.03)*S.env(int(.03*SR),.001,.007),t+b/2,.07)
        S.add(S.music,S.tone(midi(ch[0]-12),.4,.005,.16,(1,.35)),t+(b/2 if i%2 else 0),.18)
        for h in (0,1):
            S.add(S.music,S.tone(midi(ch[mel[(i*2+h)%8]]+24),.5,.002,.11,(1,0,.25)),t+h*b/2,.09)
        t+=b;i+=1
    S.write(name,sfx_only=sfx)
build(out+'/music.wav',False); build(out+'/sfx.wav',True)
