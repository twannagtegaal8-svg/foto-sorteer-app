import sys; sys.path.insert(0,'../../tools')
from audiolib import *
S=Song(18.4,seed=7)
beat=60/92
# warme avondgroove: zachte kick, brush, pluck-akkoorden (eigen compositie)
chords=[[53,57,60,64],[52,55,59,62],[50,53,57,60],[48,52,55,59]]
for b in range(int(18.4/beat)+1):
    at=b*beat; c=chords[(b//4)%4]
    if b%2==0: S.kick(at,.2); S.add(S.music,S.tone(midi(c[0]-12),beat*1.8,.02,.6,(1,.2)),at,.16)
    else:
        n=int(.14*SR); S.add(S.music,(S.noise(.14)-S.lp(S.noise(.14),3000,3000))*S.env(n,.02,.04),at,.04)
    if b%4==0:
        for i,m in enumerate(c): S.add(S.music,S.tone(midi(m),beat*3.8,.03,1.4,(1,.18,.05)),at+i*.03,.07)
    S.add(S.music,S.tone(midi(c[[2,3,1,2][b%4]]+12),.5,.004,.17,(1,.3,.1)),at+beat*.5,.07)
def slap(at,g=.35): S.click(at,g); S.swish(at-.03,.09,5000,1500,g*.5)
def rustle(at): S.swish(at,.42,700,6000,.5); S.click(at+.32,.5)
for i,x in enumerate([.05,.17,.29,.41,.63,.85,1.07,1.29,1.51,1.73]): slap(.0+x,.25)
slap(.7,.4)
for a in (2.5,4.7,6.9,9.1,11.3,14.6): rustle(a)
for t0 in (2.58,4.78,6.98,9.18,11.38): slap(t0+.05,.5); slap(t0+.17,.5)
for i in range(3):
    slap(2.67+i*.3,.4)
    for j in range(3): slap(3.0+i*.3+j*.1,.22)
for j in range(5): slap(5.15+j*.18,.35)
for i in range(4): S.chirp(7.2+i*.18,400+i*90,700+i*120,.09,.2)
slap(7.95,.4); S.chirp(8.45,660,990,.2,.3)
for i in range(3):
    slap(9.45+i*.3,.4)
    for j in range(3): slap(9.65+i*.3+j*.1,.2)
slap(11.75,.5); S.chirp(12.3,700,1050,.15,.2)
for i in range(3): slap(12.85+i*.1,.45)
for i in range(4): slap(15.0+i*.12,.25)
for t0,m in ((15.1,72),(15.4,76),(15.75,79)): S.add(S.fx,S.tone(midi(m),1.6,.003,.5),t0,.22); slap(t0,.3)
S.write('music.wav'); S.write('sfx.wav',sfx_only=True)
