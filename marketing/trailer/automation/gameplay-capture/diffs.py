import subprocess, sys, numpy as np
W,H=640,360
raw=subprocess.run(["ffmpeg","-v","error","-i",sys.argv[1],"-vf",f"scale={W}:{H}:flags=area,format=gray","-f","rawvideo","-"],capture_output=True).stdout
f=np.frombuffer(raw,np.uint8).reshape(-1,H,W).astype(np.int16)
d=np.array([np.abs(f[i]-f[i-1]).mean() for i in range(1,len(f))])
print(len(f)); print(np.round(d[25:110],2).tolist())
print("sorted gaps", np.round(np.percentile(d,[5,25,50,60,65,70,75,90]),3))
for t in (.05,.1,.2,.4,.8): print(t,(d>t).sum())
