import sys,os; sys.path.insert(0,os.path.join(os.path.dirname(os.path.abspath(__file__)),'../../tools'))
from audiolib import *
S=Song(19.8,seed=8)
# synthwave-avondbed, 112 bpm
b=60/112; chords=[[57,60,64],[53,57,60],[48,52,55],[55,59,62]]
for i in range(int(19.8/b*2)):
    t=i*b/2; ch=chords[int(t/(b*4))%4]
    S.add(S.music,S.tone(midi(ch[i%3]+12),.22,.003,.09,(1,0,.33,0,.2)),t,.07 if t>3.4 else .04)
    S.add(S.music,S.tone(midi(ch[0]-12),.25,.005,.15,(1,.5,.2)),t,.13 if t>5.2 else .05)
for i in range(int(19.8/(b*4))+1):
    for n in chords[i%4]: S.add(S.music,S.tone(midi(n),b*4,.25,1.6,(1,.3)),i*b*4,.045)
t=5.2
while t<16.4:
    S.kick(t,.3); S.add(S.music,S.noise(.05)*S.env(int(.05*SR),.001,.012),t+b/2,.05); t+=b
# effecten
for i in range(7): S.click(.2+i*.35,.15)
for i,t in enumerate([.8,1.55,2.3]):   # foutmelding
    S.add(S.fx,S.tone(midi(64-i),.2,.002,.1,(1,.5,.3)),t,.35); S.add(S.fx,S.tone(midi(59-i),.3,.002,.14,(1,.5,.3)),t+.1,.35)
S.swish(3.25,.35,400,5000,.4)
for t in [4.4,4.65]: S.click(t,.6)
S.swish(4.8,.45,300,6000,.5,'rise')
for i in range(4):
    T=5.2+i*2
    S.click(T+.1,.55); S.swish(T+.1,.3,800,3500,.25)
    for j in range(4): S.chirp(T+.55+j*.14,500+j*110+i*40,900+j*150,.09,.2); S.click(T+.62+j*.14,.18)
S.swish(13.05,.35,3000,400,.4); S.add(S.fx,S.tone(midi(76),.5,.003,.2),13.5,.2)
S.click(15.5,.7)
for k,n in enumerate([72,76,79,84]): S.add(S.fx,S.tone(midi(n),1.2,.004,.45),15.6+k*.08,.18)
S.swish(16.15,.4,300,4000,.45); S.kick(16.4,.4)
for k,n in enumerate([69,76,81]): S.add(S.fx,S.tone(midi(n),1.6,.005,.6),17.1+k*.1,.16)
S.chirp(17.15,300,900,.15,.2)
for t in [17.9,18.55,19.2]: S.click(t,.12)
d=os.path.dirname(os.path.abspath(__file__))
S.write(d+'/music.wav'); S.write(d+'/sfx.wav',sfx_only=True)
