import sys; sys.path.insert(0,'../../tools')
from audiolib import *
import numpy as np
S=Song(14.5,seed=8); T=S.tone
pent=[0,2,4,7,9]
# hook bed: paper rustle + soft pad swell
rng=np.random.default_rng(3)
for k in range(9):
    at=.1+k*.24+rng.random()*.1
    S.add(S.fx,S.lp(S.noise(.12),1500,5000)*S.env(int(.12*SR),.003,.03),at,.07)
S.add(S.music,T(midi(53),3.2,.8,2.4,(1,.3,.1)),0,.05); S.add(S.music,T(midi(60),3.2,.8,2.4,(1,.3,.1)),0,.04)
S.swish(2.15,.8,800,7000,.18)
for i in range(6):
    S.add(S.fx,T(110,.2,.002,.07,(1,.5)),2.3+i*.1+.3,.20); S.add(S.fx,S.noise(.05)*S.env(int(.05*SR),.001,.01),2.3+i*.1+.3,.08)
# lo-fi bed from 2.5
chords=[[53,57,60,64],[52,55,59,62],[50,53,57,60],[43,47,50,55]]
bar=2.667;tp=2.5;ci=0
while tp<14.3:
    ch=chords[ci%4]
    for m in ch: S.add(S.music,T(midi(m),bar+.5,.15,1.4,(1,.25,.08)),tp,.035)
    S.add(S.music,T(midi(ch[0]-12),bar*.5,.01,.5,(1,.4)),tp,.10)
    for k in range(4): S.add(S.music,S.noise(.03)*S.env(int(.03*SR),.0005,.01),tp+k*.667,.025)
    tp+=bar; ci+=1
# card landings: pentatonic run
for j in range(18):
    at=2.9+j*.13+.30
    note=60+pent[j%5]+12*((j//5)%3)
    S.add(S.fx,T(midi(note),.35,.001,.12,(1,.4,.1)),at,.12)
    S.add(S.fx,T(2200,.02,.0003,.006,(1,))*.5+S.noise(.02)*S.env(int(.02*SR),.0002,.005)*.5,at,.30)
    S.add(S.fx,T(220,.08,.001,.025,(1,.4)),at,.22)
# absorb + close
for r in range(6):
    for c in range(3): S.swish(6.0+r*.28+c*.07,.28,3000,900,.05)
    tc=6.0+r*.28+.75
    S.add(S.fx,T(300,.18,.001,.05,(1,.6)),tc,.28); S.add(S.fx,S.noise(.04)*S.env(int(.04*SR),.0005,.012),tc,.14)
    S.add(S.fx,T(midi(84+[0,2,4,5,7,9][r]),.3,.002,.1,(1,.3)),tc+.06,.10)
    g0=6.0+r*.32+.95
    S.swish(g0,.5,500,4500,.08); S.add(S.fx,T(120,.2,.002,.07,(1,.5)),g0+.6,.20)
# caption chime + outro
for m in (72,76,79): S.add(S.fx,T(midi(m),1.0,.003,.4,(1,.3)),9.5,.06)
S.swish(10.5,.9,600,8000,.16,'ramp')
for m in (60,64,67,71,72): S.add(S.fx,T(midi(m),2.8,.004,1.2,(1,.35,.12)),11.0,.07)
S.add(S.fx,T(midi(36),2.8,.004,.9,(1,.4)),11.0,.2)
S.add(S.fx,T(1568,1.8,.002,.5,(1,.4)),12.4,.07); S.add(S.fx,T(2093,1.4,.002,.35,(1,.3)),12.9,.04)
S.write('music.wav'); S.write('sfx.wav',sfx_only=True); print('ok')
