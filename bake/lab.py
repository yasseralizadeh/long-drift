# Small studio: sampled instruments, a few physical/additive voices, reverb. Everything offline.
import numpy as np, os, subprocess, urllib.parse, re
from scipy.signal import fftconvolve, butter, sosfilt, resample_poly
from scipy.io import wavfile
SR=44100; C=os.path.join(os.path.dirname(os.path.abspath(__file__)),'cache'); os.makedirs(C,exist_ok=True)
rng=np.random.default_rng(11)
V='https://raw.githubusercontent.com/sgossner/VSCO-2-CE/master/'; S='https://raw.githubusercontent.com/Tonejs/audio/master/salamander/'
def grab(url):
    f=os.path.join(C,re.sub(r'\W+','_',url[34:])+'.wav')
    if not os.path.exists(f):
        r=f+'.src'; subprocess.run(['curl','-sf','-m','90','--retry','3','-o',r,url],check=True)
        subprocess.run(['ffmpeg','-y','-loglevel','error','-i',r,'-ac','2','-ar',str(SR),'-c:a','pcm_f32le',f],check=True); os.remove(r)
    return wavfile.read(f)[1].T.astype(np.float64)
def vs(path): return grab(V+urllib.parse.quote(path+'.wav'))
def trim(x,th=.004):
    m=np.abs(x).max(0); i=np.argmax(m>th*m.max()*4); return x[:,max(0,i-60):]
NN={'C':0,'D':2,'E':4,'F':5,'G':7,'A':9,'B':11}
def mid(n): m=re.match(r'([A-G])(#|s)?(-?\d)',n); return 12*(int(m[3])+1)+NN[m[1]]+(1 if m[2] else 0)
hz=lambda m:440*2**((np.asarray(m,float)-69)/12)
def f0(x,m,octs=(-12,0,12,24)):
    # find the true octave of a sample whose label may be an octave off
    y=x.mean(0)[int(.25*SR):int(.25*SR)+65536]; y=y*np.hanning(len(y)); F=np.abs(np.fft.rfft(y,1<<18)); fr=SR/(1<<18); best=None
    for o in octs:
        for c in np.arange(-60,61,5):
            f=hz(m+o+c/100); s=sum(np.log(1e-6+F[int(round(f*h/fr))]) for h in range(1,7))-1.*np.log(1e-6+F[int(round(f*.5/fr))])*.8-np.log(1e-6+F[int(round(f*1.5/fr))])*.8
            if best is None or s>best[0]: best=(s,m+o+c/100)
    return best[1]
class Inst:
    def __init__(s,names,octfix=True,fix=None):
        s.z=[]
        for url,label in names:
            x=trim(grab(url) if url.startswith('http') else vs(url)); m=mid(label); s.z.append((m if not octfix else f0(x,m,(fix,)) if fix is not None else f0(x,m),x/np.abs(x).max()))
        s.z.sort(key=lambda a:a[0])
    def note(s,m,dur,a=.005,r=.3,loop=False):
        b=min(s.z,key=lambda z:abs(z[0]-m)); x=pitch(b[1],2**((m-b[0])/12)); n=int((dur+r)*SR)
        if loop and x.shape[1]<n: x=sustain(x,n)
        x=x[:,:n].copy(); n=x.shape[1]; e=np.ones(n); k=max(1,int(a*SR)); e[:k]*=np.linspace(0,1,k)[:n]**1.5 if k<=n else 1; d=int(dur*SR)
        if d<n: e[d:]*=np.cos(np.linspace(0,np.pi/2,n-d))**2
        return x*e
def pitch(x,k):
    if abs(k-1)<1e-4: return x
    n=int(x.shape[1]/k); p=np.arange(n)*k; i=np.minimum(p.astype(int),x.shape[1]-2); f=p-i; return x[:,i]*(1-f)+x[:,i+1]*f
def sustain(x,n):
    L=x.shape[1]; a,b=int(L*.3),int(L*.78); xf=int((b-a)*.45); o=np.zeros((2,n+L)); seg=x[:,a:b].copy(); w=np.sin(np.linspace(0,np.pi/2,xf)); o[:,:b]=x[:,:b]; o[:,b-xf:b]*=w[::-1]; p=b-xf; seg[:,:xf]*=w; seg[:,-xf:]*=w[::-1]
    while p<n: o[:,p:p+b-a]+=seg; p+=b-a-xf
    return o[:,:n]
class Mix:
    def __init__(s,secs): s.n=int(secs*SR); s.dry=np.zeros((2,s.n)); s.wet=np.zeros((2,s.n))
    def add(s,x,t,g=1,pan=0,send=.4):
        if x.ndim==1: x=np.vstack([x,x])
        i=int(t*SR); 
        if i<0: x=x[:,-i:]; i=0
        n=min(x.shape[1],s.n-i)
        if n<=0: return
        l,r=np.cos((pan+1)*np.pi/4)*1.414,np.sin((pan+1)*np.pi/4)*1.414; y=x[:,:n]*g*np.array([[l],[r]]); s.dry[:,i:i+n]+=y; s.wet[:,i:i+n]+=y*send
    def out(s,rt=6,bright=5000,pre=.02,wet=1.): return s.dry+wet*np.vstack([fftconvolve(s.wet[c],ir(rt,bright,pre,c))[:s.n] for c in (0,1)])
_ir={}
def ir(rt,bright,pre,c):
    k=(rt,bright,pre,c)
    if k not in _ir:
        n=int(rt*1.25*SR); t=np.arange(n)/SR; g=np.random.default_rng(100+c); o=np.zeros(n); edges=[60,250,700,1800,4500,11000]
        for j in range(5):
            z=sosfilt(butter(2,[edges[j],edges[j+1]],'band',fs=SR,output='sos'),g.standard_normal(n)); d=rt*[1.05,1.,.85,.6,.35][j]*(1 if edges[j]<bright else .5); o+=z*10**(-3*t/d)*[.9,1,.8,.5,.3][j]
        o*=np.minimum(1,t/.012); o/=np.sqrt((o**2).sum()); _ir[k]=np.concatenate([np.zeros(int(pre*SR)),o])*.9
    return _ir[k]
def filt(x,f,kind='low',o=2): return sosfilt(butter(o,f,kind,fs=SR,output='sos'),x)
def env(n,a,r,p=2.):
    e=np.ones(n); A,R=min(n,int(a*SR)),min(n,int(r*SR)); e[:A]*=np.sin(np.linspace(0,np.pi/2,A))**p; e[n-R:]*=np.cos(np.linspace(0,np.pi/2,R))**p; return e
def pad(m,dur,voices=7,bright=8,det=.09,a=None,r=None,seed=0):
    # choir of slightly detuned additive voices whose overtones open and close
    g=np.random.default_rng(int(m*100)+seed); n=int(dur*SR); t=np.arange(n)/SR; o=np.zeros((2,n))
    for v in range(voices):
        f=hz(m+g.normal(0,det)); ph=np.cumsum(f*(1+.0012*np.sin(2*np.pi*g.uniform(.05,.2)*t+g.uniform(0,6))))/SR*2*np.pi; y=np.zeros(n)
        for h in range(1,bright+1):
            if f*h>9000: break
            y+=np.sin(ph*h+g.uniform(0,6))*h**-1.55*(.55+.45*np.sin(2*np.pi*g.uniform(.02,.09)*t+g.uniform(0,6)))**(1 if h>1 else .3)
        p=g.uniform(-.9,.9); o+=y*np.array([[np.cos((p+1)*np.pi/4)],[np.sin((p+1)*np.pi/4)]])
    return o*env(n,a or dur*.4,r or dur*.45)/voices
def bowl(m,dur=22,g=None):
    g=g or rng; n=int(dur*SR); t=np.arange(n)/SR; f=hz(m); o=np.zeros((2,n))
    for r,a,d in ((1,1,1),(2.71,.55,.62),(5.09,.3,.36),(8.1,.14,.2),(11.6,.06,.12)):
        b=g.uniform(.25,.9)*r**.3
        for s,sg in ((-.5,1),(.5,1)):
            y=np.sin(2*np.pi*(f*r+s*b)*t+g.uniform(0,6))*a*np.exp(-t*6.9/(dur*d)); p=g.uniform(-.6,.6); o+=y*np.array([[1-p],[1+p]])*.5
    return o*np.minimum(1,t/.02)
def pluck(m,dur=4,bright=.5,damp=.996,seed=0,buzz=0):
    # Karplus-Strong string with fractional tuning; m may be microtonal
    g=np.random.default_rng(seed); f=hz(m); P=SR/f; N=int(P-.5); fr=P-.5-N; n=int(dur*SR); x=g.uniform(-1,1,N+2); x=filt(np.tile(x,3),500+9000*bright)[N+2:2*(N+2)]; pp=max(1,int(N*.13)); x=x-np.roll(x,pp)
    y=np.zeros(n+N+2); y[:N+2]=x[:N+2]; b=damp**(1+0*f)
    # block-wise recursion, one period at a time
    i=N+2
    while i<n+N+2:
        e=min(i+N-1,n+N+2); k=np.arange(i,e); a0=y[k-N]; a1=y[k-N-1]; a2=y[k-N-2] if i>N+2 else y[k-N-1]; h0=a0*(1-fr)+a1*fr; h1=a1*(1-fr)+a2*fr; y[k]=b*(.5*h0+.5*h1); i=e
    y=y[:n]
    if buzz: y=y+buzz*filt(np.tanh(6*y)*np.abs(y),900,'high')
    return y/np.abs(y).max()*env(n,.0005,.3)
def lfo(n,f,lo,hi,ph=0): return lo+(hi-lo)*(.5+.5*np.sin(2*np.pi*f*np.arange(n)/SR+ph))
def tanpura(root,secs,step=1.15,g=.2):
    m=Mix(secs+8); seq=[root+7,root+12,root+12.02,root]; t=0;i=0
    while t<secs: m.add(pluck(seq[i%4],7.5,.28,.9994,seed=i%4+3,buzz=.55),t,g*(1 if i%4<3 else 1.2),[-.4,.3,-.1,.1][i%4],.5); t+=step*(1 if i%4<3 else 1.45); i+=1
    return m
