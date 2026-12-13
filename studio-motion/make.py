#!/usr/bin/env python3
"""Mapjesmaker motion-ad (7 s, 1080x1920, 60 fps). Gebruik: make.py <jjjj-mm-dd> <slot 0|1>"""
import sys,os,json,base64,wave,shutil,subprocess,datetime
HERE=os.path.dirname(os.path.abspath(__file__));ROOT=os.path.dirname(HERE)
try:
    from playwright.sync_api import sync_playwright
except ImportError:
    subprocess.check_call([sys.executable,'-m','pip','install','--break-system-packages','-q','playwright','pillow'])
    from playwright.sync_api import sync_playwright
CAPS=[
 ["Foto's door <b>elkaar?</b>","Even <b>ordenen.</b>","Elk in z'n <b>mapje.</b>","Alles <b>op z'n plek.</b>"],
 ["Camerarol <b>vol?</b>","Tijd om te <b>sorteren.</b>","Per <b>jaar.</b> Per <b>reis.</b>","Overzicht <b>terug.</b>"],
 ["Waar is die <b>ene foto?</b>","Eerst <b>ordenen.</b>","Per <b>persoon.</b>","Netjes <b>bij elkaar.</b>"],
 ["Je foto's, <b>jouw zaak.</b>","Alles in je <b>browser.</b>","Niets wordt <b>geüpload.</b>","Netjes in <b>mapjes.</b>"],
 ["Vakantiefoto's <b>overal?</b>","Even <b>sorteren.</b>","Per <b>reis</b> een mapje.","Netjes <b>bij elkaar.</b>"],
 ["Screenshots <b>ertussen?</b>","Even <b>opruimen.</b>","Per <b>onderwerp.</b>","Rust in je <b>galerij.</b>"],
 ["Jij blijft <b>de baas.</b>","Eerst <b>controleren.</b>","Dan pas <b>in mapjes.</b>","Netjes <b>geregeld.</b>"]]
date,slot=sys.argv[1],int(sys.argv[2])
n=(datetime.date.fromisoformat(date)-datetime.date(2026,12,14)).days*2+slot
out=os.path.join(ROOT,'work',f'motion-{date}-{slot}');os.makedirs(out,exist_ok=True)
cfgf=os.path.join(out,'config.json')
if not os.path.exists(cfgf):
    json.dump({'theme':['light','dark','blue'][n%3],'caps':CAPS[n%7],'seed':7+(n%997)*13,'mirror':(n//2)%2,'key':[0,2,-2,3,-3][n%5]},open(cfgf,'w'),ensure_ascii=False,indent=1)
cfg=json.load(open(cfgf));print(json.dumps(cfg,ensure_ascii=False))
rd=lambda p:open(os.path.join(HERE,p),encoding='utf-8').read()
html=rd('template.html')
for k,w in (('__F6__',600),('__F7__',700)):
    html=html.replace(k,base64.b64encode(open(f'{HERE}/vendor/instrument-sans-latin-{w}-normal.woff2','rb').read()).decode())
html=html.replace('__CFG__',json.dumps(cfg)).replace('__THREE__',rd('vendor/three.min.js')).replace('__GSAP__',rd('vendor/gsap.min.js'))
page_path=os.path.join(out,'ad.html');open(page_path,'w',encoding='utf-8').write(html)
os.chdir(out)
with sync_playwright() as p:
    args=['--use-gl=swiftshader','--enable-unsafe-swiftshader']
    try: b=p.chromium.launch(args=args)
    except Exception:
        subprocess.check_call([sys.executable,'-m','playwright','install','--with-deps','chromium']);b=p.chromium.launch(args=args)
    pg=b.new_page(viewport={'width':1080,'height':1920});errs=[]
    pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.goto('file://'+page_path)
    pg.evaluate('document.fonts.ready.then(()=>{document.getElementById("btn").style.display="none"})')
    w=wave.open('a.wav','wb');w.setnchannels(2);w.setsampwidth(2);w.setframerate(48000);w.writeframes(base64.b64decode(pg.evaluate(rd('audio.js'))));w.close()
    pg.reload();pg.evaluate('document.fonts.ready.then(()=>{document.getElementById("btn").style.display="none"})')
    ff=subprocess.Popen(['ffmpeg','-y','-loglevel','error','-f','image2pipe','-framerate','60','-i','-','-vf','scale=in_range=pc:out_range=tv:out_color_matrix=bt709,format=yuv420p','-c:v','libx264','-crf','18','-preset','veryfast','-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709','v.mp4'],stdin=subprocess.PIPE)
    for i in range(420):
        pg.evaluate(f'void seek({i/60})');ff.stdin.write(pg.screenshot(type='jpeg',quality=92))
        if i%60==0:print('frame',i,flush=True)
    ff.stdin.close();assert ff.wait()==0
    assert not errs,errs
mp4=f'Mapjesmaker-{date}-{slot}.mp4'
def run(*a):subprocess.check_call(['ffmpeg','-y','-loglevel','error',*a])
run('-i','v.mp4','-ss','0.08','-i','a.wav','-map','0:v','-map','1:a','-c:v','copy','-af','afade=t=out:st=6.6:d=0.4,loudnorm=I=-14:TP=-1.5,aresample=48000','-c:a','aac','-b:a','192k','-t','7','-movflags','+faststart',mp4)
run('-i',mp4,'-vf',"select='eq(n\\,30)+eq(n\\,110)+eq(n\\,160)+eq(n\\,220)+eq(n\\,300)+eq(n\\,345)+eq(n\\,380)+eq(n\\,419)',scale=360:640,tile=4x2",'-frames:v','1','contact.jpg')
print('klaar:',os.path.join(out,mp4))
