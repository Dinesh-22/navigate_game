"""Original trailer sound effects, synthesised from scratch. No samples."""
import numpy as np, wave, pathlib
SR=48000; out=pathlib.Path(__file__).parent; rng=np.random.default_rng(73)
def t(s): return np.arange(int(s*SR))/SR
def band(n,lo,hi):
    X=np.fft.rfft(rng.standard_normal(n)); f=np.fft.rfftfreq(n,1/SR); X*=1/(1+(lo/np.maximum(f,1))**4)/(1+(f/hi)**4); x=np.fft.irfft(X,n); return x/np.abs(x).max()
def save(name,l,r=None,peak=.9):
    r=l if r is None else r; x=np.stack([l,r],1); x=x/np.abs(x).max()*peak; k=int(.004*SR); x[-k:]*=np.linspace(1,0,k)[:,None]
    with wave.open(str(out/name),'wb') as w: w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes((x*32767).astype('<i2').tobytes())
def impact(s,depth,air):
    x=t(s); ph=2*np.pi*np.cumsum(38+depth*np.exp(-x*22))/SR
    body=np.sin(ph)*np.exp(-x*2.1); crack=band(len(x),900,7000)*np.exp(-x*38)*.5
    return lambda: np.tanh(1.7*body)+crack+band(len(x),120,2600)*np.exp(-x*3.2)*air
a=impact(3.2,120,.16); save('impact.wav',a(),a())
b=impact(5.0,150,.28); save('impact-final.wav',b(),b())
def whoosh(s,peak):
    x=t(s)/s; env=np.where(x<peak,(x/peak)**2.6,np.exp(-(x-peak)*9)); n=len(x)
    low,high=band(n,200,900),band(n,900,6500); mix=np.clip(x/peak,0,1)
    w=(low*(1-mix)+high*mix)*env; p=x; return w*np.sqrt(1-p*.7),w*np.sqrt(.3+p*.7)
save('whoosh.wav',*whoosh(.62,.55),peak=.7); save('riser.wav',*whoosh(2.0,.96),peak=.75)
x=t(.09); save('tick.wav',(np.sin(2*np.pi*1900*x)*.4+band(len(x),2500,9000)*.6)*np.exp(-x*70),peak=.5)
# Coastal ambience: slow surf swells with a light breeze.
x=t(12); s=.45+.35*np.sin(2*np.pi*x/5.3)+.2*np.sin(2*np.pi*x/3.1+1)
save('surf.wav',band(len(x),150,1600)*s,band(len(x),150,1600)*np.roll(s,SR//3),peak=.5)
