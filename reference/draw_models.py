# 画地图标志的立体小插画（SVG，透明底）。用法：python -I pipeline/draw_art.py [输出目录]
import math,os,random,sys
OUT=sys.argv[1] if len(sys.argv)>1 else 'art'; C=.866; INK='#1b1f27'
def shade(c,f):
    r=[int(c[i:i+2],16) for i in (1,3,5)]
    r=[min(255,max(0,round(v*f if f<1 else v+(255-v)*(f-1)))) for v in r]; return '#%02x%02x%02x'%tuple(r)
class A:
    def __init__(s,base=150,cx=128): s.o=[];s.b=base;s.cx=cx
    def p(s,x,y,z=0): return (round(s.cx+(x-y)*C,1),round(s.b+(x+y)*.5-z,1))
    def poly(s,pts,fill,st=INK,w=1.2,extra=''): s.o.append(f'<path d="M{" L".join("%s %s"%q for q in pts)}Z" fill="{fill}" stroke="{st}" stroke-width="{w}" {extra}/>')
    def raw(s,t): s.o.append(t)
    def quad(s,f,fill,st='none',w=0): s.poly([s.p(*q) for q in f],fill,st,w)
    # 左面 y=Y（u 沿 x），右面 x=X（u 沿 y）
    def L(s,Y,x0,x1,z0,z1,fill,**k): s.quad([(x0,Y,z0),(x1,Y,z0),(x1,Y,z1),(x0,Y,z1)],fill,**k)
    def R(s,X,y0,y1,z0,z1,fill,**k): s.quad([(X,y0,z0),(X,y1,z0),(X,y1,z1),(X,y0,z1)],fill,**k)
    def T(s,x0,x1,y0,y1,z,fill,**k): s.quad([(x0,y0,z),(x1,y0,z),(x1,y1,z),(x0,y1,z)],fill,**k)
    def fr(s,cx,cy,z0,z1,a0,b0,a1,b1,c,top=None,w=1.2):
        s.quad([(cx-a0,cy+b0,z0),(cx+a0,cy+b0,z0),(cx+a1,cy+b1,z1),(cx-a1,cy+b1,z1)],c,INK,w)
        s.quad([(cx+a0,cy-b0,z0),(cx+a0,cy+b0,z0),(cx+a1,cy+b1,z1),(cx+a1,cy-b1,z1)],shade(c,.68),INK,w)
        s.quad([(cx-a1,cy-b1,z1),(cx+a1,cy-b1,z1),(cx+a1,cy+b1,z1),(cx-a1,cy+b1,z1)],top or shade(c,1.35),INK,w)
    def box(s,x0,x1,y0,y1,z0,z1,c,top=None,w=1.2): s.fr((x0+x1)/2,(y0+y1)/2,z0,z1,(x1-x0)/2,(y1-y0)/2,(x1-x0)/2,(y1-y0)/2,c,top,w)
    def shadow(s,x0,x1,y0,y1): s.quad([(x0+14,y0-10,0),(x1+22,y0-10,0),(x1+22,y1,0),(x0+14,y1,0)],'#0006')
    def tree(s,x,y,r=7,c='#4c9a45'):
        X,Y=s.p(x,y); s.raw(f'<rect x="{X-1.3}" y="{Y-r}" width="2.6" height="{r}" fill="#6b4a2f"/><circle cx="{X}" cy="{Y-r*1.7}" r="{r}" fill="{c}" stroke="{INK}" stroke-width="1"/><circle cx="{X-r*.3}" cy="{Y-r*2}" r="{r*.5}" fill="{shade(c,1.3)}"/>')
    def save(s,n,k=1,dy=0): open(f'{OUT}/{n}.svg','w').write('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" width="256" height="256" stroke-linejoin="round" stroke-linecap="round">'+f'<g transform="translate({128-128*k:.1f} {128-128*k+dy:.1f}) scale({k})">'+''.join(s.o)+'</g></svg>')

os.makedirs(OUT,exist_ok=True)
# ===== 19 世纪事件模型（测试版 4 种）=====
# ---- 街垒（rev 革命）----
a=A(170); a.shadow(-50,50,-36,36)
a.quad([(-60,-40,0),(60,-40,0),(60,44,0),(-60,44,0)],'#c9b48f',INK,1.2)
a.box(-46,-10,-20,20,0,22,'#8a6a45'); a.box(-8,30,-24,14,0,16,'#a07a4c'); a.box(-30,6,-10,26,22,36,'#7a5b3a')
for x in(-40,-20,0,20): a.box(x,x+10,22,30,0,10,'#5b4a3a')
a.quad([(36,-6,0),(40,-6,0),(40,-6,96),(36,-6,96)],'#3d2f22',INK,1)
a.quad([(40,-6,96),(40,30,88),(40,30,66),(40,-6,74)],'#c0392b',INK,1.2)
a.save('rev',1.05,10)
# ---- 议会（law 制度）----
a=A(160); a.shadow(-56,56,-40,40)
a.quad([(-66,-46,0),(66,-46,0),(66,50,0),(-66,50,0)],'#9fbf86',INK,1.2)
a.box(-52,52,-32,32,0,8,'#d9d2c3')
a.box(-46,46,-26,26,8,44,'#efe7d6','#c9bfa8')
for u in(-36,-18,0,18,36): a.L(26,u-3,u+3,8,44,'#bfb59c',st=INK,w=.8)
a.quad([(-50,28,44),(50,28,44),(50,28,52),(-50,28,52)],'#e7dcc4',INK,1)
a.poly([a.p(-50,28,52),a.p(50,28,52),a.p(0,28,70)],'#e7dcc4')
a.poly([a.p(50,28,52),a.p(50,-28,52),a.p(0,-28,70),a.p(0,28,70)],'#b9ab8f')
a.box(-8,8,-8,8,52,74,'#cfc3a6'); a.poly([a.p(-10,10,74),a.p(10,10,74),a.p(10,-10,74),a.p(-10,-10,74)],'#7f9fb0')
a.save('law',1.0,6)
# ---- 工厂（soc 工业与社会）----
a=A(170); a.shadow(-56,56,-40,40)
a.quad([(-66,-46,0),(66,-46,0),(66,48,0),(-66,48,0)],'#a8a08e',INK,1.2)
a.box(-50,30,-28,28,0,30,'#a7553f','#8c8c8c')
for i in range(4):
    x0=-50+i*20; a.poly([a.p(x0,28,30),a.p(x0+20,28,30),a.p(x0+20,28,42)],'#8c8c8c')
    a.poly([a.p(x0+20,28,30),a.p(x0+20,-28,30),a.p(x0+20,-28,42),a.p(x0+20,28,42)],'#6e6e6e')
for u in(-40,-20,0,20): a.L(28,u,u+8,8,20,'#f0d58a',st=INK,w=.8)
a.box(34,46,-10,2,0,86,'#8a3f2f')
for dx,dz,r in [(0,98,9),(8,110,11),(18,124,13)]:
    X,Y=a.p(40+dx,-4-dx,dz); a.raw(f'<circle cx="{X}" cy="{Y}" r="{r}" fill="#d9d9d4" stroke="{INK}" stroke-width="1" opacity=".92"/>')
a.save('soc',1.0,18)
# ---- 书（idea 思想与著作）----
a=A(160); a.shadow(-46,46,-34,34)
a.box(-42,42,-30,30,0,8,'#7b5a3a')
z=8
for i,c in enumerate(['#8c2f39','#2f5c8c','#3f7a4a','#b5873a']):
    a.box(-34+i*3,34-i*2,-24+i*2,24-i,z,z+9,c,'#f3eadb'); z+=9
a.quad([(-30,-20,z),(0,-20,z+4),(0,20,z+4),(-30,20,z)],'#fbf6ea',INK,1.2); a.quad([(0,-20,z+4),(30,-20,z),(30,20,z),(0,20,z+4)],'#efe6d2',INK,1.2)
for k in range(4):
    p1=a.p(-26,-14+k*8,z+1); p2=a.p(-4,-14+k*8,z+4)
    a.raw(f'<path d="M{p1[0]} {p1[1]} L{p2[0]} {p2[1]}" stroke="#9a8f7a" stroke-width="1"/>')
a.save('idea',1.0,4)
