import sys,os; sys.path.insert(0,os.path.join(os.path.dirname(os.path.abspath(__file__)),'../../tools'))
from audiolib import *
D=19.2; out=sys.argv[1] if len(sys.argv)>1 else '.'
T=[0,3.0,7.0,11.0,14.6,19.2]
def build(name,sfx):
    S=Song(D,seed=71)
    def pop(at,m,g=.25): S.chirp(at,midi(m),midi(m+12),.09,g)
    def thud(at,g=.5): S.add(S.fx,S.tone(110,.25,.001,.07,(1,.5)),at,g); S.click(at,.2)
    thud(0,.6); S.click(.02,.5)
    for i,m in enumerate([72,76,79]): pop(-.0+.05+i*.15,m,.25)
    for t in T[1:5]: S.swish(t-.25,.45,500,5000,.3)
    for i in range(8): S.click(T[1]+.1+i*.06,.25)
    for i in range(8): S.click(T[1]+1.2+i*.1,.3); pop(T[1]+1.25+i*.1,67+i,.1)
    thud(T[1]+2.0,.4); thud(T[1]+2.2,.4)
    pop(T[2]+.4,76,.2); thud(T[2]+1.4,.7); S.swish(T[2]+1.3,.3,3000,300,.3,'ramp'); pop(T[2]+2.4,84,.2)
    pop(T[3]+.7,79,.25); pop(T[3]+.85,86,.25); pop(T[3]+1.8,81,.2)
    thud(T[4]+.15,.6)
    for k,m in enumerate([72,76,79,84]): S.add(S.fx,S.tone(midi(m),1.8,.004,.7,(1,.3,.1)),T[4]+.3+k*.09,.2)
    S.click(T[4]+1.5,.5); pop(T[4]+1.6,91,.2)
    # rustige kerst-speeldoos-groove, 96 bpm
    b=60/96; prog=[[48,52,55,60],[45,48,52,57],[53,57,60,65],[43,47,50,55]]
    t=0;i=0
    while t<D-.05:
        ch=prog[(i//4)%4]
        S.kick(t,.16 if i%2==0 else .1)
        S.add(S.music,S.noise(.03)*S.env(int(.03*SR),.001,.007),t+b/2,.06)
        S.add(S.music,S.tone(midi(ch[0]-12),.5,.005,.2,(1,.3)),t,.16)
        for h,k in enumerate([0,2,1,3]):
            S.add(S.music,S.tone(midi(ch[k]+24),.6,.002,.2,(1,0,.2)),t+h*b/4,.07)
        t+=b;i+=1
    S.write(name,sfx_only=sfx)
build(out+'/music.wav',False); build(out+'/sfx.wav',True)
