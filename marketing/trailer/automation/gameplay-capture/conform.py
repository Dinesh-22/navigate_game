"""Turns slow-running OBS recordings into exact 60 fps clips. Keeps one copy of every frame the game rendered; never blends or duplicates.
usage: conform.py [--ui name,name] name...   UI shots may hold still, so they are sampled evenly instead of by motion."""
import json, subprocess, sys, pathlib, numpy as np
root=pathlib.Path(__file__).resolve().parents[2]; RAW=root/'source-footage/raw'; OUT=root/'source-footage/selected'; UI={'map','mapSlow','start'}
def conform(name):
    meta=json.loads((RAW/f'{name}.json').read_text()); N=meta['frames']; src=str(RAW/f'{name}.mkv'); W,H=480,270
    raw=subprocess.run(['nice','ffmpeg','-v','error','-threads','4','-i',src,'-vf',f'scale={W}:{H}:flags=area,format=gray','-f','rawvideo','-'],capture_output=True).stdout
    f=np.frombuffer(raw,np.uint8).reshape(-1,H,W).astype(np.int16); d=np.array([0]+[np.abs(f[i]-f[i-1]).mean() for i in range(1,len(f))]); del f
    order=np.sort(d)[::-1]; new=np.sort(np.argsort(d)[::-1][:N]); gap=order[N-1]/max(order[N],1e-6) if len(order)>N else 0
    clean=gap>1.6; mode='exact'
    seen=int((d>0.4).sum())
    if not clean and name not in UI and N-2<=seen<N:
        # A load hitch swallowed a frame or two. Keep what was shown and say where, so the edit can cut around it.
        N=seen; new=np.flatnonzero(d>0.4); lag=np.diff(new); k=int(np.argmax(lag)); clean=True; mode='hitch'
        print(f'{name:13} {meta["frames"]-N} frame(s) never shown; longest hold after frame {k} ({lag[k]} recorder frames)')
    if name in UI: a,b=np.flatnonzero(d>0.15)[[0,-1]]; keep=np.round(np.linspace(a,b,N)).astype(int); mode='ui-even'
    elif not clean: print(f'{name:13} REJECT {N} steps, separation {gap:.2f}, changed {(d>0.4).sum()}'); return False
    else: keep=np.append(new[1:]-1,min(new[-1]+2,len(d)-1))  # last, cleanest repeat of each frame
    want=set(keep.tolist()); reps=np.bincount(keep); size=1920*1080*3//2
    dec=subprocess.Popen(['nice','ffmpeg','-v','error','-threads','4','-i',src,'-f','rawvideo','-pix_fmt','yuv420p','-'],stdout=subprocess.PIPE,bufsize=size)
    enc=subprocess.Popen(['nice','ffmpeg','-v','error','-y','-f','rawvideo','-pix_fmt','yuv420p','-s','1920x1080','-r','60','-i','-','-c:v','libx264','-preset','veryfast','-crf','11','-g','15','-threads','6','-pix_fmt','yuv420p','-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709','-color_range','tv',str(OUT/f'{name}.mp4')],stdin=subprocess.PIPE)
    n=0; i=0
    while (buf:=dec.stdout.read(size)) and len(buf)==size:
        if i in want:
            for _ in range(reps[i]): enc.stdin.write(buf); n+=1
        i+=1
    enc.stdin.close(); enc.wait(); log=np.array(meta.get('log') or [[0,0]]*N)[:N]
    hits=np.diff(log[:,1],prepend=log[0,1])>0; runs=[]; s=0
    for k in range(len(hits)+1):
        if k==len(hits) or hits[k]:
            if k-s>=60: runs.append(f'{s/60:.1f}-{k/60:.1f}s@{log[s:k,0].min():.0f}-{log[s:k,0].max():.0f}')
            s=k+1
    print(f'{name:13} {mode:8} frames {n}/{N} separation {gap:.1f} clean: {" ".join(runs)}'); return n==N
if __name__=='__main__':
    names=sys.argv[1:] or sorted(p.stem for p in RAW.glob('*.json')); bad=[n for n in names if not conform(n)]
    print('rejected:',bad or 'none')
