# Renders every soundscape once, offline, into small mp3 files. Run: python3 bake.py
import threading,http.server,base64,subprocess,os,re,sys
from concurrent.futures import ThreadPoolExecutor
from playwright.sync_api import sync_playwright
HERE=os.path.dirname(os.path.abspath(__file__)); OUT=os.path.join(HERE,'..','audio')
class Q(http.server.SimpleHTTPRequestHandler):
    def __init__(s,*a,**k): super().__init__(*a,directory=HERE,**k)
    def log_message(s,*a): pass
    def do_POST(s):
        d=s.rfile.read(int(s.headers['Content-Length'])); open('/tmp/bake_'+s.path.strip('/')+'.f32','wb').write(d); s.send_response(200); s.end_headers()
srv=http.server.ThreadingHTTPServer(('127.0.0.1',0),Q); port=srv.server_address[1]; threading.Thread(target=srv.serve_forever,daemon=True).start()
JS="""async([id,nature,secs])=>{const m=await import('/synth.js');const s=new m.Sound();s.scape=nature?'none':id;s.place=nature?id:'silent';s.places.silent=()=>{};s.musicVol=.75;s.natureVol=.75;
const off=new OfflineAudioContext(2,44100*secs,44100);const ctx=new Proxy(off,{get(t,k){if(k==='resume')return()=>{};const v=t[k];return typeof v==='function'?v.bind(t):v}});
const A=window.AudioContext,si=window.setInterval,st=window.setTimeout;window.AudioContext=function(){return ctx};window.setInterval=()=>0;s.start();window.setInterval=si;window.AudioContext=A;s.tick();
for(let k=1;k*.25<secs-.5;k++)off.suspend(k*.25).then(()=>{s.tick();off.resume()});
const b=await off.startRendering(),n=b.length,o=new Float32Array(n*2),l=b.getChannelData(0),r=b.getChannelData(1);for(let i=0;i<n;i++){o[2*i]=l[i];o[2*i+1]=r[i]}await fetch('/'+id,{method:'POST',body:o});return n}"""
MUSIC=['pads','handpan','santur','pulse','strings','flute','piano','bowls','choir']; NAT=['gorge','grass','coast','water','deep','micro','air','orbit','space']
CUT,XF=9,6
def enc(id,secs,target,br):
    src=['-f','f32le','-ar','44100','-ac','2','-i',f'/tmp/bake_{id}.f32']; trim=f'atrim=start={CUT},asetpts=PTS-STARTPTS'
    e=subprocess.run(['ffmpeg','-hide_banner',*src,'-af',f'{trim},ebur128=peak=true','-f','null','-'],capture_output=True,text=True).stderr
    I=float(re.findall(r'I:\s+(-?[\d.]+) LUFS',e)[-1]); L=secs-CUT; g=target-I
    subprocess.run(['ffmpeg','-y','-loglevel','error',*src,'-af',f'{trim},volume={g:.2f}dB,alimiter=limit=0.8:level=false,afade=t=in:d={XF}:curve=qsin,afade=t=out:st={L-XF}:d={XF}:curve=qsin','-c:a','libmp3lame','-b:a',br,f'{OUT}/{id}.mp3'],check=True)
    os.remove(f'/tmp/bake_{id}.f32'); print(f'{id:8s} {I:6.1f} LUFS -> {target}  {os.path.getsize(f"{OUT}/{id}.mp3")>>10} KB',flush=True)
with sync_playwright() as p:
    b=p.chromium.launch(); pg=b.new_page(); pg.goto(f'http://127.0.0.1:{port}/bake.py')
    only=sys.argv[1:]
    MUSIC=[m for m in MUSIC if m in only]; NAT=[m for m in NAT if m in only]
    for id in MUSIC: pg.evaluate(JS,[id,False,189]); enc(id,189,-21,'112k')
    for id in NAT: pg.evaluate(JS,[id,True,75]); enc(id,75,-27,'80k')
    b.close()
