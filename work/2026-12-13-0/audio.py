import sys; sys.path.insert(0,'../../tools')
from audiolib import *
S=Song(17,seed=13)
# warme, rustige studio-bed met belletjes (ochtend, winter)
prog=[(50,[62,66,69]),(47,[59,62,66]),(43,[59,62,67]),(45,[61,64,69])]
t=0;i=0
while t<16.9:
    r,ch=prog[i%4]
    for m in ch: S.add(S.music,S.tone(midi(m),2.6,.3,1.6,(1,.2,.06)),t,.045)
    S.add(S.music,S.tone(midi(r-12),2.0,.02,.7,(1,.35)),t,.12)
    for k in range(8): S.add(S.music,S.tone(midi(ch[[0,1,2,1,2,0,1,2][k]]+24),.6,.002,.16,(1,.25,.1)),t+k*.25,.028)
    t+=2;i+=1
b=3.5
while b<14: S.kick(b,.17); S.add(S.music,S.noise(.05)*S.env(int(.05*SR),.0005,.011),b+.25,.05); b+=.5
S.click(0.02,.35)
for k in range(9): S.click(k*.09+.08,.12)
S.swish(3.2,.8,400,6000,.2)
for n,i in enumerate(range(12)):
    s=5.6+i*.21
    S.swish(s,.45,900,7000,.08); S.click(s+.56,.3); S.chirp(s+.56,midi(74+i),midi(74+i),.25,.05)
S.swish(8.6,1.4,300,7000,.25)
for k,m in enumerate((74,78,81)): S.add(S.fx,S.tone(midi(m),.9,.002,.3,(1,.35)),9.6+k*.22,.12); S.click(9.55+k*.22,.3)
S.swish(11.35,.45,5000,500,.15)
S.swish(11.85,.7,500,8000,.16,'ramp')
for m in (86,90): S.add(S.fx,S.tone(midi(m),1.4,.002,.5,(1,.3)),12.55,.08)
S.swish(14.0,.8,6000,300,.22)
for m in (62,66,69,74): S.add(S.fx,S.tone(midi(m),2.6,.004,1.3,(1,.35,.15)),14.5,.09)
S.add(S.fx,S.tone(midi(38),2.4,.004,.8,(1,.4)),14.5,.2)
S.click(15.2,.35); S.add(S.fx,S.tone(midi(93),1.0,.002,.3,(1,.3)),16.2,.06)
S.write('music.wav'); S.write('sfx.wav',sfx_only=True)
