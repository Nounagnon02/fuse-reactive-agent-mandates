# Synthesized music bed for the BLACKOUT demo video. Usage: python3 music.py <seconds>  -> music_raw.wav Royalty-free: soft Am-F-C-G pad + quiet clock tick each second.
import numpy as np, wave, sys
SR=48000; T=float(sys.argv[1]); n=int(SR*T); t=np.arange(n)/SR
def hz(m): return 440*2**((m-69)/12)
chords=[[45,57,60,64,69],[41,53,57,60,65],[48,55,60,64,67],[43,55,59,62,67]]  # Am F C G (MIDI)
L=np.zeros(n); R=np.zeros(n); CH=8.0; XF=2.5
k=0; start=0.0
while start<T:
    s=int(start*SR); e=min(n,int((start+CH+XF)*SR)); tt=np.arange(e-s)/SR
    env=np.minimum(1,tt/XF)*np.minimum(1,(CH+XF-tt)/XF)
    for i,m in enumerate(chords[k%4]):
        f=hz(m); a=(0.5 if i==0 else 0.22)
        for d,pan in((-0.12,0.3),(0.12,0.7)):  # detuned pair, panned
            w=np.sin(2*np.pi*(f+d)*tt+i)*a*env*(1+0.15*np.sin(2*np.pi*0.13*tt+i))
            L[s:e]+=w*(1-pan); R[s:e]+=w*pan
    k+=1; start+=CH
# clock tick: short band-limited click each second, tock slightly lower every other second
for sec in range(int(T)):
    s=int(sec*SR); m=int(0.03*SR)
    if s+m>n: break
    tt=np.arange(m)/SR; f=2400 if sec%2==0 else 1900
    c=np.sin(2*np.pi*f*tt)*np.exp(-tt*180)*0.35
    L[s:s+m]+=c; R[s:s+m]+=c
# global fade in/out, normalize
fade=np.minimum(1,t/3)*np.minimum(1,(T-t)/4)
L*=fade; R*=fade; pk=max(abs(L).max(),abs(R).max()); L/=pk; R/=pk
x=(np.stack([L,R],1)*0.8*32767).astype('<i2')
with wave.open('music_raw.wav','wb') as f: f.setnchannels(2); f.setsampwidth(2); f.setframerate(SR); f.writeframes(x.tobytes())
