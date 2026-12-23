"""Scores soundtrack candidates and prints a per-bar energy curve. usage: analyse.py file..."""
import subprocess, sys, numpy as np
SR=22050
def load(p):
    raw=subprocess.run(["ffmpeg","-v","error","-i",p,"-ac","1","-ar",str(SR),"-f","f32le","-"],capture_output=True).stdout
    return np.frombuffer(raw,np.float32)
def onset(x,hop=256,n=1024):
    w=np.hanning(n); fr=np.lib.stride_tricks.sliding_window_view(x,n)[::hop]*w
    S=np.log1p(30*np.abs(np.fft.rfft(fr,axis=1))); d=np.maximum(0,np.diff(S,axis=0))
    return d.sum(1),d[:,:8].sum(1),SR/hop
def grid(o,fps):
    """Best tempo and phase of a beat comb over the onset curve."""
    best=(0,0,0); t=np.arange(len(o))/fps; o=(o-o.mean())/o.std()
    for bpm in np.arange(110,142,0.1):
        P=60/bpm
        for ph in np.arange(0,P,0.0125):
            i=np.round((np.arange(ph,t[-1],P))*fps).astype(int); i=i[i<len(o)-1]
            s=np.maximum(o[i],np.maximum(o[i-1],o[i+1])).mean()
            if s>best[0]: best=(s,bpm,ph)
    return best
if __name__=="__main__":
    for p in sys.argv[1:]:
        x=load(p); o,lo,fps=onset(x); s,bpm,ph=grid(o,fps)
        rms=[20*np.log10(np.sqrt(np.mean(x[int(i*2*SR):int((i+1)*2*SR)]**2))+1e-6) for i in range(int(len(x)/SR/2))]
        print(p.split('/')[-1][-14:],f"dur {len(x)/SR:.1f} bpm {bpm:.1f} phase {ph:.3f} beat-strength {s:.2f} peak {np.abs(x).max():.2f}"); print("  first strong onset %.3f"%(np.argmax(np.abs(x)>0.25)/SR)," dB/2s:"," ".join(f"{r:.0f}" for r in rms))
