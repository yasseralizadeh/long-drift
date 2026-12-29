from lab import *
import sys
L=206; TAIL=6
E='VSCO 1 Percussion/drums/other/ethnic/giant/hand/EthnicLargeHand_hit_'; EM='VSCO 1 Percussion/drums/other/ethnic/giant/mallet/EthnicLargeMallet_hit_'; GO='VSCO 1 Percussion/varMetal/Gong/gong_'; NB='Miscellania Raw/Misc 2/NepaleseBells/'; VR='VSCO 1 Percussion/varMetal/various/'
nz=lambda x:x/np.abs(x).max()
flute=lambda:Inst([(f'Woodwinds/Flute/expvib/LDFlute_expvib_{n}_v1_1',n) for n in ('C4','E4','A4','C5','E3','A3','C3')],fix=12)
fluteN=lambda:Inst([(f'Woodwinds/Flute/susNV/LDFlute_susNV_{n}_v1_1',n) for n in ('C3','E3','A3','C4','E4','A4')],fix=12)
cello=lambda:Inst([(f'Strings/Cello Section/susvib/susvib_{n}_v1_1',n) for n in ('C1','E1','G1','B1','D2','F2','A2','C3','E3','G3','B3','D4')],fix=12)
viola=lambda:Inst([(f'Strings/Viola Section/susvib/ViolaEns_susvib_{n}_v1_1',n) for n in ('C2','E2','G2','B2','D3','F3','A3','C4','E4')],fix=12)
violin=lambda:Inst([(f'Strings/Violin Section/susVib/VlnEns_susVib_{n}_v1',n) for n in ('G2','B2','D3','A3','C4','E4','G4','B4')],fix=12)
harp=lambda:Inst([(f'Strings/Harp/KSHarp_{n}_mf',n) for n in ('D2','F2','A2','C3','E3','G3','B3','D4','F4','A4','C5','E5','G5')],fix=0)
piano=lambda:Inst([(S+f'{n}.mp3',n) for n in ('A1','C2','Ds2','Fs2','A2','C3','Ds3','Fs3','A3','C4','Ds4','Fs4','A4','C5','Ds5','Fs5','A5','C6')],octfix=False)

def meditative(): # one breath every eleven seconds; bowls, a drone, a distant flute
    m=Mix(L); tp=tanpura(38,L-6,1.75,.055); m.dry+=tp.dry[:,:m.n]; m.wet+=tp.wet[:,:m.n]
    B=11.; ch=[(38,45,50,57,64),(38,45,54,57,62),(36,43,52,55,62),(38,45,50,57,66)]; k=0; t=0
    while t<L-4:
        for j,p in enumerate(ch[(k//2)%4]): m.add(pad(p,B*1.25,6,5,.05,a=4.6,r=7.4,seed=k),t,.26 if j<2 else .13,0,.7)
        t+=B; k+=1
    for i,(t,p) in enumerate([(2,50),(14,57),(24,62),(35.5,45),(46,64),(57,57),(68,50),(80,69),(90,62),(101,45),(112,57),(123,64),(134,50),(146,62),(157,57),(168,45),(179,69),(190,57)]): m.add(bowl(p,24),t,.17 if p<60 else .085,rng.uniform(-.5,.5),.8)
    g=nz(vs(GO+'hit_pp')); [m.add(pitch(g,.62),t,.16,0,.8) for t in (0.5,66.5,132.5)]
    nb=[nz(vs(NB+f'fx1_short_r{i:02d}_main')) for i in (1,4,8)]; [m.add(pitch(nb[i%3],.8),t,.028,rng.uniform(-.8,.8),1.4) for i,t in enumerate((29,62,95,118,151,184))]
    f=flute(); scale=[62,64,66,69,71,74]
    for t,ns in ((40,(3,4,3)),(74,(1,2,0)),(106,(4,3,2)),(140,(3,5,4)),(172,(2,1,0))):
        for j,q in enumerate(ns): m.add(filt(f.note(scale[q],4.6+j*.8,a=.5,r=1.6,loop=True),2600),t+j*4.4,.075,(-.25,.2,0)[j],1.6)
    return m.out(8.5,3500)

def shamanic(): # journey drumming near four and a half beats a second, rattle, didgeridoo, overtone voice
    m=Mix(L); d=[nz(vs(E+x)) for x in ('mp_1','mp_2','mp_3','mp_4','p_1')]; a=[nz(vs(E+x)) for x in ('f_1','f_2')]; low=nz(vs(EM+'mf_1')); sh=[nz(vs(f"VSCO 1 Percussion/varWood/Camo's Shaker/shake{i}")) for i in (1,2,3,4)]
    B=60/250; n=int((L-1)/B)
    for i in range(n):
        t=i*B+rng.normal(0,.004); w=.62+.38*np.sin(2*np.pi*t/52-1.2); b=i%8; acc={0:1.,3:.72,6:.62}.get(b,.42)
        m.add(filt(pitch((a if b==0 else d)[i%(2 if b==0 else 5)],.82+.012*(i%3)),2300),t,.3*acc*w,rng.uniform(-.12,.12),.35)
        if i%16==0: m.add(pitch(low,.7),t,.42*w,0,.5)
        if t>18 and i%2==0: m.add(sh[(i//2)%4],t,.045*(1 if b==0 else .6)*(.4+.6*np.sin(2*np.pi*t/73)**2),.45,.3)
    ld=[nz(vs(f'VSCO 1 Percussion/varWood/log_drum/slitdrum{i}_mp_1')) for i in range(4)]
    for i in range(int((L-70)/B)):
        t=60+i*B; 
        if (i//64)%2==0 and i%16 in (0,3,6,10,13): m.add(ld[(i%16*7)%4],t,.12,-.4,.5)
    # didgeridoo: buzzing lips through a moving mouth shape
    N=m.n; t=np.arange(N)/SR; f=hz(26)*(1+.004*np.sin(2*np.pi*.23*t)); ph=np.cumsum(f)/SR; src=sum(np.sin(2*np.pi*ph*h)*h**-.75 for h in range(1,34)); brk=.75+.25*np.sin(2*np.pi*t/(B*16)); o=np.zeros(N); blk=2048; w=np.hanning(blk*2); F=np.fft.rfftfreq(blk*2,1/SR)
    for i in range(0,N-2*blk,blk):
        T=i/SR; v1=330+190*np.sin(2*np.pi*T/(B*8))+90*np.sin(T*.7); v2=1150+520*np.sin(2*np.pi*T/(B*32)+1); H=1/(1+(F/170)**2)+.5*np.exp(-((F-v1)/80)**2)+.26*np.exp(-((F-v2)/120)**2); o[i:i+2*blk]+=np.fft.irfft(np.fft.rfft(src[i:i+2*blk]*w)*H)
    o*=brk; m.add(nz(o),0,.2,-.1,.25)
    # throat singing: a held note whose single overtone whistles a melody
    for t0,mel in ((44,(8,9,10,12,10,9,8)),(112,(12,10,9,10,8,6,8)),(168,(9,10,12,9,8))):
        d_=len(mel)*2.3; n_=int(d_*SR); tt=np.arange(n_)/SR; fp=np.cumsum(hz(50)*(1+.003*np.sin(2*np.pi*5*tt)))/SR; hm=np.repeat(mel,int(2.3*SR)+1)[:n_].astype(float); hm=filt(hm-hm[0],3)+hm[0]; y=np.zeros(n_)
        for h in range(1,22): y+=np.sin(2*np.pi*fp*h)*(h**-1.1*.35+1.1*np.exp(-((h-hm)/.42)**2)*(h>4))
        m.add(nz(y)*env(n_,1.5,2),t0,.085,.15,1.1)
    f=fluteN()
    for t0,ns in ((30,(69,72,69,67)),(88,(74,72,69,67,62)),(150,(69,74,72,69))):
        u=t0
        for q in ns: 
            du=rng.choice((.9,1.4,2.2)); x=f.note(q-5,du,a=.09,r=.5,loop=True); m.add(x,u,.075,-.35,1.5); u+=du*.95
    m.add(nz(vs(GO+'hit_p')),.2,.2,0,.8); m.add(nz(vs(VR+'windchimes_slowDesc1')),52,.03,.5,1.2)
    return m.out(4.5,4000)

def cosmic(): # vast and slow: sub drone, opening fifths, starlight
    m=Mix(L); N=m.n; t=np.arange(N)/SR
    for r,a,s in ((26,.34,.021),(26.05,.3,.027),(38,.13,.033),(45,.07,.041)): m.add(np.sin(2*np.pi*hz(r)*t)*lfo(N,s,.35,1,r),0,a,0,.15)
    ch=[(38,45,52,57,64,69),(34,46,53,57,62,69),(41,48,55,60,64,72),(36,43,50,59,62,67),(38,50,57,62,65,72),(31,43,50,58,62,65)]; k=0; u=0
    while u<L-6:
        for j,p in enumerate(ch[k%6]): m.add(pad(p,26,9,9,.07,a=10,r=14,seed=k*7),u+j*.9,.2 if j<2 else .12,0,1.)
        u+=17; k+=1
    v=violin(); vi=viola()
    for i,(t0,p) in enumerate(((24,81),(41,77),(58,84),(75,79),(92,81),(109,74),(126,81),(143,77),(160,84),(177,79))): m.add(filt((v if p>76 else vi).note(p-12 if i%3==1 else p-5,9,a=4,r=5,loop=True),2800),t0,.045,(-.6,.6)[i%2],1.8)
    gl=[nz(vs(f'Percussion/Glock/glock_medium_{n}')) for n in ('C6','G5','C7')]
    for i in range(130): 
        x=pitch(gl[i%3],2**(rng.choice([-14,-12,-9,-7,-5,-2,0,3])/12)*.75); x=x[:,:int(3*SR)]*env(min(x.shape[1],3*SR),.001,1.5); x=x[:,::-1] if i%2 else x; m.add(x,rng.uniform(4,L-8),.011*rng.uniform(.3,1.2),rng.uniform(-1,1),2.6)
    g=nz(vs(GO+'roll_long_f')); m.add(pitch(g,.42),8,.12,0,.9); m.add(pitch(nz(vs(GO+'hit_mf')),.4)[:,::-1],96,.12,0,.9); m.add(pitch(nz(vs(GO+'hit_mp')),.38),109,.2,0,.9)
    for t0 in (33,71,118,155,186): # falling whistlers, like radio from a magnetosphere
        n_=int(5*SR); tt=np.arange(n_)/SR; fq=700+3200/(1+tt*1.9); m.add(np.sin(2*np.pi*np.cumsum(fq)/SR)*env(n_,.4,3),t0,.0055,rng.uniform(-.8,.8),3)
    return m.out(11,5200,.05,1.1)

def psychedelic(): # an endless climb, phasing overtones, echoes that turn backwards
    m=Mix(L); N=m.n; t=np.arange(N)/SR
    sh=np.zeros((2,N)) # Shepard tone: always rising, never arriving
    for v in range(8):
        p=(v/8+t/64)%1; f=55*2**(p*8*.75); a=np.exp(-((p-.42)/.17)**2); ph=np.cumsum(f)/SR*2*np.pi; y=np.sin(ph+1.4*np.sin(ph*.5+2*np.pi*.05*t))*a; q=np.sin(2*np.pi*(t*.06+v/8)); sh+=y*np.vstack([1-q*.8,1+q*.8])*.5
    m.add(sh,0,.055,0,.8)
    dr=np.zeros((2,N)); 
    for h in range(1,26):
        a=h**-.8*(.5+.5*np.sin(2*np.pi*t*(.013+.0041*h)+h*1.7))**3
        for c in (0,1): dr[c]+=np.sin(2*np.pi*hz(33)*h*t*(1+(.0007 if c else -.0007))+h)*a
    m.add(dr,0,.075,0,.45)
    pu=.5+.5*np.sin(2*np.pi*4.5*t); bz=np.vstack([np.sin(2*np.pi*110*t),np.sin(2*np.pi*114.5*t)])*lfo(N,.017,.1,1); m.add(bz,0,.045,0,0) # 4.5 Hz between the ears
    mr=Inst([(f'Percussion/Marimba/Marimba_hit_Outrigger_{n}_loud_01',n) for n in ('C2','G2','B2','F3','C4','G4','B4')],fix=12); B=60/96/2; sc=[45,52,55,57,60,62,64,67,69]; pat=[0,3,5,2,4,7,5,3,1,4,6,2]
    e=Mix(L); 
    for i in range(int((L-14)/B)):
        u=6+i*B; w=.5+.5*np.sin(2*np.pi*u/47-1.4)
        if w<.12: continue
        q=pat[(i*(1+(i//96)%2*2)+i//24)%12]; e.add(mr.note(sc[q%9]+(12 if (i//48)%3==2 else 0),1.6,r=.3),u,.095*w*(1 if i%3==0 else .6),np.sin(i*.37)*.8,.25)
    dl=np.zeros((2,N)); src=e.dry.copy()
    for k in range(1,8): D=int(B*3*k*SR); g=.64**k; x=src if k%2 else src[::-1]; dl[:,D:]+=filt(x[:,:N-D],4200/k**.6)*g
    m.dry+=e.dry+dl*.8; m.wet+=dl*.7
    hp=harp()
    for i in range(16): u=10+i*12+rng.uniform(-2,2); x=np.concatenate([hp.note(p,3.2)[:,:int(3*SR)] for p in rng.choice([57,64,67,72,76],1)],1)[:,::-1]*1.; m.add(x,u,.08,rng.uniform(-.8,.8),1.5)
    pd=[(45,52,60,67),(41,52,57,64),(43,50,59,66),(40,52,59,62)]
    for k in range(11):
        for p in pd[k%4]: x=pad(p,24,6,11,.13,a=9,r=11,seed=k+40); f=lfo(x.shape[1],.13+.01*k,0,1); m.add(x*(.35+.65*np.vstack([f,1-f])),k*18.5,.13,0,.8)
    b=[nz(vs(E+'pp_1')),nz(vs(E+'p_1'))]
    for i in range(int((L-60)/(B*4))): m.add(pitch(b[i%2],.62),50+i*B*4,.17*(1 if i%4==0 else .55),0,.5)
    return m.out(7,6000)

def eastern(): # oud and ney in the mode of Shur on D, a slow frame drum in six
    m=Mix(L); tp=tanpura(38,L-6,1.5,.04); m.dry+=tp.dry[:,:m.n]; m.wet+=tp.wet[:,:m.n]
    D=[38,45,50,51.5,53,55,57,58,60,62,63.5,65,67]; B=.5; k=0
    bass=nz(vs('VSCO 1 Percussion/drums/other/ethnic/congo/open/ethnicLowOpen_hit_mp_1')); tek=nz(vs('VSCO 1 Percussion/drums/other/ethnic/congo/open/ethnicHighOpen_hit_f_1')); fr=nz(vs(E+'mp_2'))
    for i in range(int((L-34)/B)):
        u=26+i*B+rng.normal(0,.006); b=i%6; w=min(1,i/40)
        if b==0: m.add(pitch(fr,.9),u,.26*w,0,.45)
        elif b==3: m.add(bass,u,.12*w,.1,.4)
        elif b in (2,5) or (b==4 and rng.random()<.35): m.add(filt(tek,5000),u,.05*w,.2,.4)
        elif rng.random()<.25: m.add(filt(tek,3500),u+.25,.025*w,.25,.4)
    phr=[(6,7,6,5,4,5),(5,6,7,8,7,6,5),(2,5,4,3,2),(9,8,7,6,7,6,5),(5,4,3,4,3,2),(6,8,9,10,9,8,9),(9,10,11,10,9,8,7,6),(7,6,5,4,3,2)]; u=4.; j=0
    while u<L-12: # oud
        p=phr[(j*3)%8]
        for q,s in enumerate(p):
            last=q==len(p)-1; du=B*rng.choice([1,1,1,2,.5]) if not last else B*4; g=.17*rng.uniform(.75,1.1); x=pluck(D[s],3.4,.36,.9972,seed=int(s*7+q)); m.add(filt(x,3800),u,g,-.25,.45)
            if rng.random()<.3: m.add(filt(pluck(D[s]-12 if s>4 else D[s],3,.3,.997,seed=q+90),2500),u+.012,g*.5,-.2,.4)
            if last: [m.add(filt(pluck(D[s],1.6,.33,.996,seed=r+5),3500),u+du*.35+r*.105,g*.42*np.sin((r+1)/9*np.pi),-.25,.5) for r in range(8)]
            u+=du
        u+=B*rng.choice([4,6,8]); j+=1
    f=fluteN(); u=44; j=0 # ney: breath first, then the note bends into place
    while u<L-22:
        for q,s in enumerate(phr[(j*5+3)%8][:rng.integers(3,6)]):
            du=rng.choice([1.1,1.6,2.4]) if q<3 else 3.2; x=f.note(D[s]+12-5+5,du,a=.13,r=.6,loop=True); n=x.shape[1]; tt=np.arange(n)/SR; bend=-.55*np.exp(-tt/.09)+.16*np.sin(2*np.pi*5.1*tt)*np.minimum(1,tt/1.2); pos=np.cumsum(2**(bend/12)); pos=np.minimum(pos,n-2); i=pos.astype(int); fr_=pos-i; x=x[:,i]*(1-fr_)+x[:,i+1]*fr_
            br=filt(rng.standard_normal(n),[1500,5200],'band')*env(n,.03,.3)*.05*(1+3*np.exp(-tt/.12)); m.add(filt(x,3600)+br,u,.105,.3,1.3); u+=du*.93
        u+=rng.uniform(9,14); j+=1
    for i,t0 in enumerate((14,60,104,150,182)): m.add(pitch(nz(vs(VR+'Fing_Cymb')),.9),t0,.03,.5,1.4)
    return m.out(5,4200)

def ly(s,rel):
    base={'c':0,'d':2,'e':4,'f':5,'g':7,'a':9,'b':11}; prev=rel; o=[]; dur=1.
    for tok in re.findall(r'<[^>]+>\d*\.?|[a-gr](?:is|es)*[\',]*\d*\.?~?',s):
        def one(n,p):
            q=re.match(r"([a-g])((?:is|es)*)([',]*)",n); c=base[q[1]]; deg='cdefgab'.index(q[1]); pd,po=p; oc=po; diff=deg-pd
            if diff>3: oc-=1
            if diff<-3: oc+=1
            oc+=q[3].count("'")-q[3].count(','); return (deg,oc),12*(oc+1)+c+q[2].count('is')-q[2].count('es')
        d=re.search(r'(\d+)(\.?)~?$',tok)
        if d: dur=4/int(d[1])*(1.5 if d[2] else 1)
        if tok[0]=='r': o.append((None,dur)); continue
        if tok[0]=='<':
            L_=[];p=prev
            for i,n in enumerate(tok[1:tok.index('>')].split()): p,mm=one(n,p); L_.append(mm); prev=p if i==0 else prev
            o.append((L_,dur))
        else: prev,mm=one(tok,prev); o.append(([mm],dur,'~' in tok))
    return o
def classical(): # Satie, Gymnopedie No. 1 (1888), complete, with quiet strings underneath
    A="r2. r2. r2. r2. r4 fis a g fis cis b cis d a2. fis2.~ fis2.~ fis2.~ fis2. r4 fis' a g fis cis b cis d a2. cis2. fis2. e,2.~ e2.~ e2. a4 b c e d b d c b d2.~ d2 d4 e f g a c, d e d b d2.~ d2 d4 "
    T=A+"g2. fis2. b,4 a b cis d e cis d e fis,2. <c' a e c>2. <d a fis d>2."; U=A+"g2. f2. b,4 c f e d c e d c f,2. <c' a e c>2. <d a f d>2."
    c1=[55,59,62,66]; mid_=lambda s:[int(x) for x in s.split()]
    G,D_=(43,(59,62,66)),(38,(57,61,66)); body=[G,D_]*8+[(42,(57,61,66)),(35,(59,62,66)),(40,(55,59)),(40,(59,62,67)),(38,(57,62,65)),(33,(57,60,64)),(38,(55,59,64)),(38,(50,55,59,64)),(38,(52,57,60,62)),(38,(54,57,60,62)),(38,(57,60,65)),(38,(57,60,64)),(38,(50,55,59,64)),(38,(52,57,60,62)),(38,(54,57,60,62))]
    e1=[(40,(59,64,67)),(42,(57,61,66)),(35,(59,62,66)),(40,(61,64,69)),(40,(57,61,66,69)),(40,(57,62)),(33,(52,55)),(38,(45,50))]; e2=[(40,(59,64,67)),(40,(57,62,65,69)),(40,(57,60,65)),(40,(60,64,69)),(40,(57,60,65,69)),(40,(57,62)),(33,(52,55)),(38,(45,50))]
    q=60/67; P=piano(); ce=cello(); vl=viola(); m=Mix(L+12); t0=.6; 
    for tune,ends in ((T,e1),(U,e2)):
        t=t0; hold=None
        for ev in ly(tune,(0,5)):
            n,d=ev[0],ev[1]
            if n:
                if hold and hold[0]==n: hold=(n,hold[1],hold[2]+d) 
                else: hold=(n,t,d)
                if not(len(ev)>2 and ev[2]):
                    for i,p in enumerate(hold[0]): m.add(P.note(p,hold[2]*q*1.12,r=.5),hold[1]+rng.normal(0,.008)+(i*.018 if len(n)>1 else 0),.2*rng.uniform(.85,1.05),.12,.4)
                    hold=None
            t+=d*q
        for b,(lo,ch) in enumerate(body+ends):
            u=t0+b*3*q; m.add(P.note(lo,3*q*1.1,r=.5),u+rng.normal(0,.006),.15,-.2,.35)
            for i,p in enumerate(ch): m.add(P.note(p,2*q*1.1,r=.45),u+q+i*.011+rng.normal(0,.005),.082,-.05,.4)
            if b>=8: 
                m.add(filt(ce.note(lo+12 if lo<38 else lo,3*q*1.05,a=.9,r=1.2,loop=True),1500),u,.05,-.35,.9)
                if b%2==0 or b>=16: m.add(filt(vl.note(ch[-1]-12 if ch[-1]>64 else ch[-1],3*q*1.05,a=1.1,r=1.3,loop=True),1700),u,.03,.35,1.)
        t0+=39*3*q
    return m.out(3.4,5200)[:,:int((t0+3.5)*SR)]

def lullaby(): # Bach, Prelude in C (1722), on harp, slowly, with long string tones
    B=[(60,64,67,72,76),(60,62,69,74,77),(59,62,67,74,77),(60,64,67,72,76),(60,64,69,76,81),(60,62,66,69,74),(59,62,67,74,79),(59,60,64,67,72),(57,60,64,67,72),(50,57,62,66,72),(55,59,62,67,71),(55,58,64,67,73),(53,57,62,69,74),(53,56,62,65,71),(52,55,60,67,72),(52,53,57,60,65),(50,53,57,60,65),(43,50,55,59,65),(48,52,55,60,64),(48,55,58,60,64),(41,53,57,60,64),(42,48,57,60,63),(44,53,59,60,62),(43,53,55,59,62),(43,52,55,60,64),(43,50,55,60,65),(43,50,55,59,65),(43,51,57,60,66),(43,52,55,60,67),(43,50,55,60,65),(43,50,55,59,65),(36,48,55,58,64)]
    H=harp(); ce=cello(); vl=viola(); vn=violin(); s=.34; m=Mix(L+8); t=.5; pat=(0,1,2,3,4,2,3,4)
    for b,ch in enumerate(B):
        sl=s*(1+.0*b) if b<30 else s*1.12
        for i in range(16): p=ch[pat[i%8]]; m.add(H.note(p,3.2 if i%8<2 else 1.9,r=.6),t+i*sl+rng.normal(0,.006),(.2 if i%8==0 else .12)*(.9+.1*np.sin(b*.5)),(-.35+.17*pat[i%8]),.6)
        if b>=4: m.add(filt(ce.note(ch[0] if ch[0]<56 else ch[0]-12,16*sl,a=1.6,r=1.6,loop=True),1400),t,.055,-.3,1.); m.add(filt(vl.note(ch[2],16*sl,a=1.8,r=1.8,loop=True),1900),t,.032,.3,1.1)
        if b>=16: m.add(filt(vn.note(ch[4],16*sl,a=2.2,r=2,loop=True),2300),t,.026,.1,1.3)
        t+=16*sl
    for i,p in enumerate((36,48,53,57,60,65,60,57,60,57,53,57,53,50,53,50)): m.add(H.note(p,3),t+i*s*1.2,.13,0,.6)
    t+=16*s*1.2
    for i,p in enumerate((36,47,67,71,74,77,74,71,74,71,67,71,62,65,64,62)): m.add(H.note(p,3),t+i*s*1.3,.12,0,.6)
    t+=16*s*1.3+.4
    for i,p in enumerate((36,48,64,67,72)): m.add(H.note(p,6,r=2),t+i*.09,.16,0,.8)
    m.add(ce.note(48,5,a=1.2,r=3,loop=True),t,.05,-.2,1)
    return m.out(4.5,5000)[:,:int((t+8)*SR)]

if __name__=='__main__':
    O='/home/claude/fly/v3/audio'; os.makedirs(O,exist_ok=True)
    for nm in sys.argv[1:]:
        x=globals()[nm](); x=np.vstack([filt(c,28,'high') for c in x]); x/=np.abs(x).max()*1.05; f=f'/tmp/{nm}.wav'; wavfile.write(f,SR,x.T.astype(np.float32)); D=x.shape[1]/SR
        I=float(re.findall(r'I:\s+(-?[\d.]+) LUFS',subprocess.run(['ffmpeg','-hide_banner','-i',f,'-af','ebur128','-f','null','-'],capture_output=True,text=True).stderr)[-1]); g=-20-I
        subprocess.run(['ffmpeg','-y','-loglevel','error','-i',f,'-af',f'volume={g:.2f}dB,alimiter=limit=0.85:attack=8:release=120:level=false,afade=t=in:d=6:curve=qsin,afade=t=out:st={D-6:.2f}:d=6:curve=qsin','-c:a','libmp3lame','-b:a','112k',f'{O}/{nm}.mp3'],check=True)
        print(f'{nm:12s} {D:5.0f}s gain {g:5.1f}dB {os.path.getsize(f"{O}/{nm}.mp3")>>10}KB',flush=True)
