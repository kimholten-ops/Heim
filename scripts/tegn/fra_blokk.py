"""Tar motivet ut av en tegning der fabrikken har lagt det på en svart blokk.

    python3 scripts/tegn/fra_blokk.py inn.png ut.png 3

Beholder de svarte feltene som ligger inni den hvite streken. Tallet er hvor store hull i streken som tettes.
Se på resultatet: åpne streker gir hull i motivet.
"""
import sys

import cv2
import numpy as np

inn, ut, r = sys.argv[1], sys.argv[2], int(sys.argv[3])
g=cv2.imread(inn,0); g=cv2.resize(g,None,fx=2,fy=2,interpolation=cv2.INTER_CUBIC); g=cv2.GaussianBlur(g,(0,0),1.2)
hvit=(g>110).astype(np.uint8); tett=cv2.morphologyEx(hvit,cv2.MORPH_CLOSE,cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(2*r+1,2*r+1)))
n,m,st,_=cv2.connectedComponentsWithStats(1-tett,connectivity=4)
stor=max(range(1,n),key=lambda i:st[i,4]); inne=np.zeros_like(g)
k,mh,sh,_=cv2.connectedComponentsWithStats(hvit,connectivity=8); papir=mh[0,0]
for i in range(1,n):
    if i!=stor and st[i,4]>60: inne[m==i]=1
inne=cv2.dilate(inne,cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(2*r+5,2*r+5)))
inne[(mh==papir)]=0
res=np.where((inne==1)&(hvit==0)&(m!=stor),0,255).astype(np.uint8)
cv2.imwrite(ut,res); print(n,st[stor])
