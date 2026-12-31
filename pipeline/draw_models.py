# 画 19 世纪事件模型（等轴测 SVG，256×256，透明底）。用法：python3 -I pipeline/draw_models.py 输出目录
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
# ---- 大炮（war 战争）：两门炮隔着一团硝烟对射 ----
def cannon(a,x,y,d):
    # d = +1 炮口朝 +x，-1 朝 -x；炮架 + 粗炮管 + 两个大轮子
    a.box(x-20,x+20,y-12,y+12,8,20,'#6b4a2f')
    bx0,bx1=(x-10,x+46) if d>0 else (x-46,x+10)
    a.box(bx0,bx1,y-7,y+7,20,34,'#2f3339','#565c66',1.4)
    mx=bx1 if d>0 else bx0
    X,Y=a.p(mx,y,27); a.raw(f'<ellipse cx="{X}" cy="{Y}" rx="5" ry="6.5" fill="#0d0f12"/>')
    for wy in (y+14,y-14):
        X,Y=a.p(x-6*d,wy,13); a.raw(f'<ellipse cx="{X}" cy="{Y}" rx="12" ry="14" fill="#8a6a45" stroke="{INK}" stroke-width="1.4"/><circle cx="{X}" cy="{Y}" r="3.2" fill="{INK}"/>')
a=A(150); a.shadow(-62,62,-40,40)
a.quad([(-70,-46,0),(70,-46,0),(70,48,0),(-70,48,0)],'#b7a77f',INK,1.2)
cannon(a,-42,-18,1); cannon(a,42,18,-1)
for dx,dy,dz,r in [(0,0,34,14),(-10,4,50,12),(10,-4,48,12),(0,0,64,9)]:
    X,Y=a.p(dx,dy,dz); a.raw(f'<circle cx="{X}" cy="{Y}" r="{r}" fill="#e4e1d8" stroke="{INK}" stroke-width="1" opacity=".93"/>')
a.save('war',1.08,6)
# ---- 圆桌 + 卷轴（dip 会议与条约）----
def disc(a,r,z,fill,n=28):
    a.poly([a.p(r*math.cos(2*math.pi*i/n),r*math.sin(2*math.pi*i/n),z) for i in range(n)],fill)
a=A(150); a.shadow(-54,54,-40,40)
a.quad([(-62,-48,0),(62,-48,0),(62,50,0),(-62,50,0)],'#a99a7e',INK,1.2)
a.box(-6,6,-6,6,0,26,'#5e4027')
# 桌面侧边：下圆 + 上圆
disc(a,46,26,'#6e4b2c'); disc(a,46,32,'#9a6b3f')
for ang in (30,150,270):   # 三把椅子
    cx,cy=58*math.cos(math.radians(ang)),58*math.sin(math.radians(ang))
    a.box(cx-7,cx+7,cy-7,cy+7,0,14,'#7f2f3a','#a5464f')
# 卷轴：摊开的纸 + 两头的卷
a.quad([(-22,-12,33),(22,-12,33),(22,12,33),(-22,12,33)],'#f4ead2',INK,1)
for k in range(3):
    p1=a.p(-14,-6+k*6,33); p2=a.p(14,-6+k*6,33)
    a.raw(f'<path d="M{p1[0]} {p1[1]} L{p2[0]} {p2[1]}" stroke="#9a8f7a" stroke-width="1"/>')
for x in (-24,24): a.box(x-3,x+3,-14,14,33,39,'#e6d6b0','#f4ead2',1)
X,Y=a.p(16,8,33.5); a.raw(f'<circle cx="{X}" cy="{Y}" r="3.5" fill="#8c2f39" stroke="{INK}" stroke-width=".8"/>')
a.save('dip',1.0,14)
# ---- 石碑（通用占位：还没有正式图的类别）----
a=A(170); a.shadow(-34,34,-24,24)
a.quad([(-40,-30,0),(40,-30,0),(40,32,0),(-40,32,0)],'#b3ab98',INK,1.2)
a.box(-28,28,-16,16,0,10,'#9c968a')
a.box(-18,18,-8,8,10,92,'#c7c2b6','#dcd8cd')
for z in (70,58,46): 
    p1=a.p(-12,8,z); p2=a.p(12,8,z); a.raw(f'<path d="M{p1[0]} {p1[1]} L{p2[0]} {p2[1]}" stroke="#8b867b" stroke-width="1.6"/>')
a.save('stele',1.0,14)
