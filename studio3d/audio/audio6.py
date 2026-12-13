import sys
from inst6 import *
import soundfile as sf
OUT=os.environ['AD_OUT']; os.makedirs(OUT,exist_ok=True)
SFX,_=sf.read(os.path.join(OUT,'sfx_only.wav')); SFX=SFX.astype(float)
TARGET=0.1048   # vaste muziek-RMS (-19.6 dBFS), gelijk aan de goedgekeurde advertentie
EIGHTH=B/2; SIX=B/4
def z(): return np.zeros((N,2))
def at(bar,e8=0,s16=0): return BARS[bar]+e8*EIGHTH+s16*SIX

# =====================================================================
# A: warme akoestische feelgood (ukelele, marimba, handklap, shaker)
# =====================================================================
def musicA():
    uke,perc,bass,mal,kk=z(),z(),z(),z(),[]
    CHA=[([60,64,67,72],36),([55,59,62,67],43),([57,60,64,69],45),([53,57,60,65],41),([60,64,67,72],36),([53,57,60,65],41),([60,64,67,72],36)]
    GCH=([55,59,62,67],43)
    mot={0:[(0,76),(1,79),(2,84),(4,83),(6,79)],1:[(0,74),(1,79),(2,83),(4,81),(6,79)],2:[(0,76),(1,81),(2,84),(4,83),(5,81),(6,79)],3:[(0,77),(1,81),(2,84),(4,81),(6,77)],
         4:[(0,76),(1,79),(2,84),(3,86),(4,84),(6,79)],5:[(0,77),(1,81),(2,84),(4,83),(5,86),(6,83),(7,79)]}
    # intro: getokkeld arpeggio + shaker-opbouw
    seq=[60,64,67,72,67,64]
    for i,t in enumerate(np.arange(.45,2.95,EIGHTH)):
        g=.05+.13*(t/3.0)**1.4; place(uke,ks(mf(seq[i%6]),.6,.992,.3),t,(-.3 if i%2 else .3),g)
    for i,t in enumerate(np.arange(1.2,3.0,EIGHTH)):
        place(perc,hp(noise(.05),6500)*np.exp(-tt(.05)/.02),t,.2,.05+.12*(t-1.2)/1.8)
    for i,t in enumerate(np.arange(2.5,3.0,SIX)): place(perc,clap()*(.15+.5*(t-2.5)/.5),t,0,.5)
    for i,n in enumerate([84,88,91]): place(mal,mallet(mf(n),.6,.8),2.35+i*.2,.3*(i-1),.14)
    for bar in range(7):
        bt=BARS[bar]; ch,root=CHA[bar]; hero=bar in (2,3); full=bar in (0,1,4,5)
        for e in range(8):
            t=bt+e*EIGHTH; vch=ch if not(bar==5 and e>=4) else GCH[0]; r=root if not(bar==5 and e>=4) else GCH[1]
            if bar==6:
                if e==0: strum(uke,t,vch,True,1.25,.34,spread=.016,d=1.8,a=.996)
                elif e==4: strum(uke,t,vch,False,.5,.12,d=1.0)
                continue
            act='DACUXUCU'[e] if False else ['D','-','C','U','-','U','C','U'][e]
            if hero: act={'D':'D','U':'-','C':'-','-':'-'}[act] if e in (0,) else ('U' if e==5 else '-')
            if act=='D': strum(uke,t,vch,True,(1.0 if e==0 else .8)*(.55 if hero else 1),.2*(1.0 if full else .8),d=.85)
            elif act=='U': strum(uke,t,vch[1:],False,(.6)*(.5 if hero else 1),.16,d=.6)
            elif act=='C': chuck(uke,t,vch,.13)
        # bas
        if bar<6:
            for e,ln,off in ((0,1.4,0),(3,.5,12),(4,1.0,0),(6,.5,7)):
                if hero and e not in (0,4): continue
                r=root if not(bar==5 and e>=4) else GCH[1]
                f=mf(r+off); d_=ln*B
                x=ks(f,d_*1.2,.997,.55)*.8+np.sin(2*np.pi*f*tt(d_*1.2))*np.exp(-tt(d_*1.2)/(d_*.7))*.5
                place(bass,x,bt+e*EIGHTH,0,.5*(.7 if hero else 1))
        else:
            place(bass,ks(mf(36),2.0,.998,.55)*.8,bt,0,.55)
        # percussie
        if bar<6:
            for e in range(8):
                t=bt+e*EIGHTH; g_=(.6 if hero else 1.)
                place(perc,hp(noise(.05),6500)*np.exp(-tt(.05)/.02),t,.25,(.11 if e%2==0 else .17)*g_)
                if e in (0,4) and not hero: place(perc,kick()*.55,t,0,.6); kk.append(t)
                if e in (2,6): place(perc,clap(),t,0,.38*g_); place(perc,bp(noise(.03),2200,5200)*np.exp(-tt(.03)/.008),t,-.2,.3*g_)
            if bar==5:
                for t in np.arange(at(5,4),at(6),SIX): place(perc,clap()*(.2+.7*(t-at(5,4))/(at(6)-at(5,4))),t,0,.45)
            if hero and bar==2:
                pass
        # marimba-motief (niet tijdens de landingen)
        if bar in mot and bar not in (0,1):
            for e,n in mot[bar]: place(mal,mallet(mf(n),.7,.9),bt+e*EIGHTH,.15*((n%3)-1),.22*(.75 if hero else 1))
    # akkoordaccent bij logo: marimba-arpeggio + bel
    place(perc,kick()*1.0,T1,0,.9); kk.append(T1)
    for k,m in enumerate([72,76,79,84,88,91,96]): place(mal,mallet(mf(m),1.0,.9),T1+.06+k*.07,(k%2-.5)*.8,.2)
    for k,m in enumerate([96,91,88,84]): place(mal,mallet(mf(m),.8,.8),17.2+k*.25,(k%2-.5)*.6,.13)
    place(uke,ks(mf(48),2.0,.997,.3)*.5,T1,0,.0)
    # accenten: landingen en woorden
    PE=[72,74,76,79,81,84,86,88,91]
    for i,e in enumerate(LANDS):
        n=scalenote(i,len(LANDS),PE); place(mal,mallet(mf(n),.6,.9),e['t']+.01,(-.4 if e['folder']%2==0 else .4),.17+.06*i/len(LANDS))
    MOT={'t1':[67,69,72,74,76],'t2':[72,76,79,81],'t3':[79,76,74,72],'t4':[69,72,76],'name':[84]}; cnt={}
    for e in WORDS:
        k=cnt.get(e['id'],0); cnt[e['id']]=k+1; place(mal,mallet(mf(MOT[e['id']][min(k,len(MOT[e['id']])-1)]),.7,.9),e['t'],0,.2)
    for j,ft in enumerate([8.70,8.78,8.86,8.94,9.02]): place(mal,mallet(mf([76,79,81,84,86][j]),.4,.7),ft+.005,(j-2)*.25,.13)
    sc=sidechain(kk,.22,.12)
    ub=run(Pedalboard([HighpassFilter(150),Chorus(rate_hz=.4,depth=.15,mix=.18),Reverb(room_size=.28,damping=.6,wet_level=.14,dry_level=.9),Compressor(-20,2,8,120)]),uke)
    mb=run(Pedalboard([HighpassFilter(300),Delay(delay_seconds=B*.75,feedback=.25,mix=.15),Reverb(room_size=.35,damping=.5,wet_level=.2,dry_level=.85)]),mal)
    pb=run(Pedalboard([HighpassFilter(40),Compressor(-18,2.5,5,90),Reverb(room_size=.18,wet_level=.06,dry_level=.95)]),perc)
    bb=run(Pedalboard([HighpassFilter(35),LowpassFilter(900),Compressor(-18,2.5,10,120)]),bass*sc[:,None])
    return ub*1.0+mb*.85+pb*.9+bb*.8

# =====================================================================
# B: cinematisch (piano, strijkers, grote trommels)
# =====================================================================
def taiko(d=1.1):
    t=tt(d); f=52+95*np.exp(-t/.035)
    return np.tanh(1.3*(np.sin(2*np.pi*np.cumsum(f)/SR)*np.exp(-t/.28)+.35*bp(noise(d),120,700)*np.exp(-t/.06)))*.9

def musicB():
    pno,strs,bass,drm,sp,acc=z(),z(),z(),z(),z(),z()
    # (piano-arpeggio-noten, strijkersakkoord, bas-grondtoon)
    AM=([45,52,57,60,64,69],[57,60,64,69],33); FM=([41,48,53,57,60,65],[53,57,60,65],29)
    CM=([48,55,60,64,67,72],[55,60,64,67],36); GM=([43,50,55,59,62,67],[50,55,59,62],31)
    CH=[AM,FM,CM,GM,AM,FM,CM]
    pat=[0,2,3,4,5,4,3,2]
    # intro
    for i,t in enumerate(np.arange(.5,2.95,EIGHTH)):
        place(pno,piano(mf(AM[0][pat[i%8]]+(0 if i%8<6 else 0)),1.6,.35+.25*t/3),t,(-.2 if i%2 else .2),.2*(.5+.5*t/3))
    place(strs,strings(AM[1],2.4,att=1.6,rel=.5,g=1.0),.7,0,.0); strs[:]+=0
    s_=strings(AM[1],2.3,att=1.7,rel=.4); i0=int(.7*SR); strs[i0:i0+len(s_)]+=s_*.9
    for i,t in enumerate(np.arange(1.5,2.95,B*.5)): place(drm,taiko()*(.25+.35*(t-1.5)/1.45),t,0,.5)
    for t in np.arange(2.5,3.0,SIX): place(sp,snare(.12)*(.15+.7*(t-2.5)/.5),t,0,.5)
    for bar in range(7):
        bt=BARS[bar]; arp,sch,root=CH[bar]; hero=bar in (2,3)
        if bar==5: sch2=GM[1]
        d=BAR+.15 if bar<6 else 3.4
        s_=strings(sch,d,att=.55 if not hero else .8,rel=.8 if bar<6 else 1.6,g=(.75 if hero else (1.15 if bar==6 else 1.0)))
        i0=int(bt*SR); n=min(len(s_),N-i0); strs[i0:i0+n]+=s_[:n]*(1.0 if bar!=5 else 1.0)
        if bar==5:
            s2=strings(GM[1],BAR/2+.1,att=.1,rel=.5,g=1.2); i1=int((bt+2*B)*SR); n=min(len(s2),N-i1); strs[i1:i1+n]+=s2[:n]
        # piano
        if bar<6:
            for e in range(8):
                t=bt+e*EIGHTH; a_=arp if not(bar==5 and e>=4) else GM[0]
                m=a_[pat[e]]+(0 if not hero else 12*(e%4==3))
                place(pno,piano(mf(m),2.0,.58 if not hero else .42),t,(-.25 if e%2 else .25),.24*(1.0 if not hero else .9))
        else:
            for k,m in enumerate([60,64,67,72,76,79,84]): place(pno,piano(mf(m),3.0,.6),bt+k*.06,(k%2-.5)*.6,.22)
        # spiccato-ostinato
        if bar in (0,1,4,5):
            for e in range(8):
                t=bt+e*EIGHTH; a_=sch if not(bar==5 and e>=4) else GM[1]
                m=a_[(e%3)+1]+12; g=.55+(.35 if bar>=4 else 0)+(.25*(t-at(4))/(at(6)-at(4)) if bar>=4 else 0)
                x=strings([m],.11,att=.006,rel=.06,bright=3500,g=1.0); place(sp,x*1.3*g,t,0,.5)
        # bas
        if bar<6:
            f=mf(root); d_=BAR+.1; t=tt(d_)
            x=(np.sin(2*np.pi*f*t)+.35*np.sin(2*np.pi*2*f*t))*np.minimum(1,t/.08)*np.exp(-t/(d_*1.3))
            place(bass,x,bt,0,.5*(.6 if hero else 1.))
        # trommels
        if bar in (0,1,4,5) and bar<6:
            place(drm,taiko()*(.8 if bar!=0 else 0.0),bt,0,.55 if bar in (0,) else .65)
            if bar!=0: pass
            place(drm,taiko()*.55,bt+2*B,0,.5)
            if bar>=4: place(drm,taiko()*.45,bt+B,0,.4); place(drm,taiko()*.45,bt+3*B,0,.4)
    for t in np.arange(at(5,4),T1-.001,SIX): place(sp,snare(.12)*(.2+.8*(t-at(5,4))/(T1-at(5,4))),t,0,.55)
    place(drm,taiko(2.0),T1,0,.9); place(drm,taiko(2.0),T1+B*2,0,.35)
    for k,m in enumerate([84,88,91,95,91,88,96]): place(acc,bell(mf(m),1.8),T1+.12+k*.085,(k%2-.5),.1)
    for k,m in enumerate([84,79,76,72]): place(pno,piano(mf(m),2.6,.5),17.0+k*.28,(k%2-.5)*.4,.2)
    # accenten
    PE=[69,72,74,76,79,81,84,86,88]
    for i,e in enumerate(LANDS): place(acc,piano(mf(scalenote(i,len(LANDS),PE)),1.0,.55),e['t']+.01,(-.4 if e['folder']%2==0 else .4),.2+.05*i/len(LANDS))
    MOT={'t1':[69,72,74,76,79],'t2':[72,76,79,81],'t3':[79,76,74,72],'t4':[69,72,76],'name':[84]}; cnt={}
    for e in WORDS:
        k=cnt.get(e['id'],0); cnt[e['id']]=k+1; place(acc,piano(mf(MOT[e['id']][min(k,len(MOT[e['id']])-1)]+12*0),1.0,.6),e['t'],0,.22)
    for j,ft in enumerate([8.70,8.78,8.86,8.94,9.02]): place(acc,bell(mf([76,79,81,84,86][j]),.8),ft+.005,(j-2)*.25,.09)
    pb=run(Pedalboard([HighpassFilter(70),Reverb(room_size=.7,damping=.45,wet_level=.3,dry_level=.8),Compressor(-22,2,15,200)]),pno+acc)
    sb=run(Pedalboard([HighpassFilter(90),Chorus(rate_hz=.3,depth=.2,mix=.25),Reverb(room_size=.75,damping=.5,wet_level=.28,dry_level=.8)]),strs)
    spb=run(Pedalboard([HighpassFilter(300),Reverb(room_size=.4,wet_level=.15,dry_level=.9),Compressor(-20,2,5,90)]),sp)
    db=run(Pedalboard([HighpassFilter(30),Reverb(room_size=.5,wet_level=.18,dry_level=.9),Compressor(-16,3,5,150)]),drm)
    bb=run(Pedalboard([HighpassFilter(30),LowpassFilter(500)]),bass)
    return pb*1.0+sb*1.0+spb*.8+db*.85+bb*.7

# =====================================================================
# C: deep house met elektrische piano
# =====================================================================
def musicC():
    rh,pd,bass,dr,acc,kk=z(),z(),z(),z(),z(),[]
    DM=([50,53,57,60,64],38); BB=([46,53,57,62,65],34); FM=([53,57,60,64,67],41); CM=([48,55,59,62,64],36)
    CH=[DM,BB,FM,CM,DM,BB,FM]
    C16=[0,3,6,10,13]
    K=kick(); Ko=K[:int(.28*SR)]*np.linspace(1,.0,int(.28*SR))**.5
    # intro: filter-opening Rhodes + opkomende kick/hats
    x=np.zeros((int(2.9*SR),2))
    for m in DM[0]:
        r=rhodes(mf(m),2.8,.7); x[:len(r),0]+=r; x[:len(r),1]+=r
    x*=.22; lo=lp(x.T,350).T; mi=lp(x.T,1400).T
    tt_=np.arange(len(x))/SR; w1=np.clip(1-tt_/1.6,0,1); w2=np.clip(tt_/1.5,0,1)*np.clip(1-(tt_-1.5)/1.4,0,1); w3=np.clip((tt_-1.4)/1.5,0,1)
    xs=lo*w1[:,None]+mi*w2[:,None]+x*w3[:,None]; i0=int(.1*SR); rh[i0:i0+len(xs)]+=xs
    for t in np.arange(1.5,2.95,B): place(dr,lp(K[None,:].T[:,0],140*(1+(t-1.5)))*(.25+.5*(t-1.5)/1.5),t,0,.6); kk.append(t)
    for i,t in enumerate(np.arange(1.9,3.0,SIX)): place(dr,hat()*(.2+.5*(t-1.9)/1.1),t,.2,.3)
    for t in np.arange(2.55,3.0,SIX): place(dr,clap()*(.15+.6*(t-2.55)/.45),t,0,.45)
    for bar in range(7):
        bt=BARS[bar]; stab,root=CH[bar]; hero=bar in (2,3); full=bar in (0,1,4,5)
        # pad
        d=BAR+.3 if bar<6 else 3.2
        pdx=pad([m+12 for m in stab[:4]],d,attack=.6,rel=.9)*(.5 if hero else .9); i0=int(bt*SR); n=min(len(pdx),N-i0); pd[i0:i0+n]+=pdx[:n]
        # stabs
        if bar<6:
            for k_,s in enumerate(C16):
                t=bt+s*SIX; v=.9 if k_ in (0,2) else .65
                a_=stab if not(bar==5 and s>=8) else CM[0]
                for m in a_[1:]:
                    r=rhodes(mf(m),.3 if not hero else .55,v*(.8 if hero else 1.)); place(rh,r,t,.18*((m%3)-1),.1)
        else:
            for m in stab: r=rhodes(mf(m),2.6,.85); place(rh,r,bt,.3*((m%3)-1),.12)
            for k,m in enumerate([72,76,79,84,88,91,96]): place(acc,bell(mf(m),1.6),bt+.1+k*.085,(k%2-.5),.1)
        # bas op de off-beats
        if bar<6 and not hero:
            for s in (2,6,10,14):
                r_=root if not(bar==5 and s>=8) else CM[1]; f=mf(r_+(12 if s==14 else 0)); d_=.3; t=tt(d_)
                x=(np.sin(2*np.pi*f*t)+.3*np.sin(2*np.pi*2*f*t))*np.exp(-t/.2)*np.minimum(1,t/.004)*np.minimum(1,(d_-t)/.03)
                place(bass,x,bt+s*SIX,0,.55)
        # drums
        if bar<6:
            for b_ in range(4):
                t=bt+b_*B
                if not hero: place(dr,K,t,0,.95); kk.append(t)
                if b_ in (1,3): place(dr,clap(),t,0,.38 if not hero else .22)
                place(dr,hat(True),t+B/2,.2,.2 if not hero else .1)
            for s in range(16):
                t=bt+s*SIX+(.018 if s%2 else 0); place(dr,hat()*(.5 if s%4==0 else .35),t,-.2,.15 if not hero else .09)
            for s in (7,):
                place(dr,hp(noise(.03),3500)*np.exp(-tt(.03)/.01),bt+s*SIX,.3,.25)
            if bar==5:
                for t in np.arange(at(5,4),T1,SIX): place(dr,clap()*(.2+.7*(t-at(5,4))/(T1-at(5,4))),t,0,.45)
        else:
            place(dr,K,bt,0,1.0); kk.append(bt)
    # accenten
    PE=[72,74,77,79,81,84,86,89,91]
    for i,e in enumerate(LANDS): place(acc,rhodes(mf(scalenote(i,len(LANDS),PE)),.6,.7),e['t']+.01,(-.4 if e['folder']%2==0 else .4),.17+.05*i/len(LANDS))
    MOT={'t1':[72,74,77,79,81],'t2':[77,81,84,86],'t3':[84,81,79,77],'t4':[74,77,81],'name':[89]}; cnt={}
    for e in WORDS:
        k=cnt.get(e['id'],0); cnt[e['id']]=k+1; place(acc,rhodes(mf(MOT[e['id']][min(k,len(MOT[e['id']])-1)]),.5,.75),e['t'],0,.19)
    for j,ft in enumerate([8.70,8.78,8.86,8.94,9.02]): place(acc,bell(mf([77,79,81,84,86][j]),.8),ft+.005,(j-2)*.25,.09)
    sc=sidechain(kk,.62,.14)
    rb=run(Pedalboard([HighpassFilter(120),Chorus(rate_hz=.5,depth=.3,mix=.3),Delay(delay_seconds=B*.75,feedback=.3,mix=.18),Reverb(room_size=.45,damping=.5,wet_level=.2,dry_level=.85),Compressor(-20,2,8,120)]),autopan(rh*sc[:,None]))
    pdb=run(Pedalboard([HighpassFilter(120),Reverb(room_size=.6,wet_level=.25,dry_level=.8)]),pd*sc[:,None])
    ab=run(Pedalboard([HighpassFilter(250),Delay(delay_seconds=B*.75,feedback=.3,mix=.2),Reverb(room_size=.5,wet_level=.22,dry_level=.85)]),acc*(.5+.5*sc[:,None]))
    db=run(Pedalboard([HighpassFilter(35),Compressor(-16,3,5,90),Reverb(room_size=.2,wet_level=.07,dry_level=.95)]),dr)
    # hero: ritme/hats laagdoorlaat
    m=np.zeros(N); a=int(8.1*SR); b=int(11.1*SR); m[a:b]=1; m=np.convolve(m,np.hanning(int(.4*SR))/np.hanning(int(.4*SR)).sum(),mode='same')[:N]
    dl=lp(db.T,700).T; db=db*(1-.6*m[:,None])+dl*(.6*m[:,None])
    bb=run(Pedalboard([HighpassFilter(30),LowpassFilter(400)]),bass*sc[:,None])
    return rb*1.0+pdb*.8+ab*.85+db*.8+bb*.9


# =====================================================================
# AB: akoestische groove (A) met de cinematische laag (B) eroverheen, op de akkoorden van A
# =====================================================================
def musicAB():
    a=musicA()
    pno,strs,drm,sp,acc=z(),z(),z(),z(),z()
    STR=[[55,60,64,67],[55,59,62,67],[57,60,64,69],[53,57,60,65],[55,60,64,67],[53,57,60,65],[55,60,64,67,72]]
    G2=[55,59,62,67]
    ARP=[[48,55,60,64,67,72],[43,50,55,59,62,67],[45,52,57,60,64,69],[41,48,53,57,60,65]]
    pat=[0,2,3,4,5,4,3,2]
    s_=strings(STR[0],2.3,att=1.7,rel=.4,g=.8); i0=int(.7*SR); strs[i0:i0+len(s_)]+=s_
    for bar in range(7):
        bt=BARS[bar]; hero=bar in (2,3); d=BAR+.15 if bar<6 else 3.4
        s_=strings(STR[bar],d,att=.55 if not hero else .9,rel=.8 if bar<6 else 1.6,g=(.6 if hero else (1.1 if bar==6 else .8)))
        i0=int(bt*SR); n=min(len(s_),N-i0); strs[i0:i0+n]+=s_[:n]
        if bar==5:
            s2=strings(G2,BAR/2+.1,att=.1,rel=.5,g=1.0); i1=int((bt+2*B)*SR); n=min(len(s2),N-i1); strs[i1:i1+n]+=s2[:n]
        if hero:
            arp=ARP[{2:2,3:3}[bar]]
            for e in range(8): place(pno,piano(mf(arp[pat[e]]),1.8,.4),bt+e*EIGHTH,(-.25 if e%2 else .25),.2)
        if bar in (4,5):
            for e in range(8):
                t=bt+e*EIGHTH; ch=STR[bar] if not(bar==5 and e>=4) else G2
                g=.45+.5*(t-at(4))/(at(6)-at(4)); place(sp,strings([ch[(e%3)+1]+12],.11,att=.006,rel=.06,bright=3500,g=1.0)*1.2*g,t,0,.5)
            place(drm,taiko()*.7,bt,0,.55); place(drm,taiko()*.5,bt+2*B,0,.45)
            if bar==5: place(drm,taiko()*.55,bt+B,0,.45); place(drm,taiko()*.6,bt+3*B,0,.5)
    place(drm,taiko(2.0),T1,0,.8)
    for k,m in enumerate([84,88,91,95,91,88,96]): place(acc,bell(mf(m),1.8),T1+.12+k*.085,(k%2-.5),.08)
    for k,m in enumerate([84,79,76,72]): place(pno,piano(mf(m),2.6,.5),17.0+k*.28,(k%2-.5)*.4,.18)
    pb=run(Pedalboard([HighpassFilter(70),Reverb(room_size=.65,damping=.45,wet_level=.28,dry_level=.8),Compressor(-22,2,15,200)]),pno+acc)
    sb=run(Pedalboard([HighpassFilter(90),Chorus(rate_hz=.3,depth=.2,mix=.25),Reverb(room_size=.75,damping=.5,wet_level=.26,dry_level=.8)]),strs)
    spb=run(Pedalboard([HighpassFilter(300),Reverb(room_size=.4,wet_level=.15,dry_level=.9),Compressor(-20,2,5,90)]),sp)
    db=run(Pedalboard([HighpassFilter(30),Reverb(room_size=.5,wet_level=.18,dry_level=.9),Compressor(-16,3,5,150)]),drm)
    return a*1.0+pb*.9+sb*.75+spb*.6+db*.7

# =====================================================================
def finish(name,music):
    music=music*duck_from(SFX,.28)[:,None]
    music=music[:N]; rms=np.sqrt((music**2).mean()); music=music*(TARGET/rms)
    mix=music+SFX*1.2
    fade=np.ones(N); n=int(.9*SR); fade[-n:]=np.linspace(1,0,n); fade[:int(.01*SR)]=np.linspace(0,1,int(.01*SR)); mix=mix*fade[:,None]
    mix=run(Pedalboard([HighpassFilter(38),LowShelfFilter(cutoff_frequency_hz=110,gain_db=-4.5),Compressor(-14,1.6,20,180)]),mix)
    sf.write(os.path.join(OUT,f'mix_{name}.wav'),mix.astype(np.float32),SR,subtype='FLOAT')
    sf.write(os.path.join(OUT,f'music_{name}.wav'),(music*fade[:,None]).astype(np.float32),SR,subtype='FLOAT')
    print(name,'mix peak %.1f dBFS rms %.1f dBFS'%(20*np.log10(np.abs(mix).max()),20*np.log10(np.sqrt((mix**2).mean()))))

if __name__=='__main__':
    for nm,fn in (('A',musicA),('B',musicB),('C',musicC),('D',musicAB)):
        if len(sys.argv)>1 and nm not in sys.argv[1]: continue
        finish(nm,fn())
