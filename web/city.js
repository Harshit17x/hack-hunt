// Paint at game resolution and scale by nearest neighbour. Coordinates stay in
// device-independent pixels so a tall phone gets its own skyline composition.
const rgb=(hex)=>[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16))
function blend(a,b,f){
  const end=rgb(b)
  return '#'+rgb(a).map((x,i)=>Math.round(x+(end[i]-x)*f).toString(16).padStart(2,'0')).join('')
}
const ink='#090e2b',lit='#81fff3'
const sky=['#0a1035','#172864','#3849a6','#7a64d1','#ed83b2','#ffb899','#ffde9a']

export function paintCity(ctx,w,h,t){
  let seed=455
  const rand=n=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return Math.floor(seed/4294967296*n)}
  const box=(x,y,width,height,color)=>{
    ctx.fillStyle=color
    ctx.fillRect(Math.floor(x),Math.floor(y),Math.floor(width),Math.floor(height))
  }
  const pixel=(x,y,c)=>box(x,y,1,1,c)
  function disc(x,y,r,c){
    for(let j=-r;j<=r;j++){
      const d=Math.floor(Math.sqrt(r*r-j*j))
      box(x-d,y+j,2*d+1,1,c)
    }
  }
  const mid=Math.floor(w/2), narrow=w<h
  const horizon=Math.floor(h*.73)
  for(let y=0;y<horizon;y+=2){
    const z=(y/horizon)*6,k=Math.floor(z)
    box(0,y,w,2,blend(sky[k],sky[k+1],z-k))
  }
  box(0,horizon,w,h-horizon,sky[6])
  for(let i=0;i<w*.57;i++){
    const x=rand(w),y=rand(h*.46),twinkle=(Math.floor(t*2)+rand(17))%17
    pixel(x,y,twinkle<4?'#edffff':'#7796dc')
    if(twinkle<2&&i%4===0){box(x-1,y,3,1,'#87d7ff');box(x,y-1,1,3,'#efffff')}
  }
  for(let i=0;i<2;i++){
    const age=(t+i*4.7)%9
    if(age>1.8)continue
    const x=w*(i?.54:.33)-age*62, y=age*33-h*.05
    for(let j=0;j<24;j++)pixel(x+j,y-j*.54,j===0?'#fffefa':j<10?'#aaf7ff':'#6989e5')
  }
  const mx=Math.floor(w*.81),my=Math.floor(h*.157),r=Math.floor(Math.min(w*.084,h*.07))
  for(let ring=5;ring>0;ring--)disc(mx,my,r+ring*2,['','#4956aa','#404fa2','#394b99','#33448f','#2d4087'][ring])
  disc(mx,my,r,'#d5fffc')
  disc(mx+Math.floor(r*.38),my-Math.floor(r*.28),r-1,'#35488d')
  for(let i=0;i<28;i++){
    const y=Math.floor(h*(.14+rand(50)/100))
    const x=(rand(w+120)+Math.floor(t*(i%3+1)*.32))%(w+120)-60
    const length=rand(34)+16
    const top=y<h*.33?'#36498e':y<h*.5?'#645eb8':'#aa6fc4'
    for(let j=0;j<4;j++){
      const xx=x+rand(length),yy=y+rand(5)
      box(xx,yy,rand(19)+7,2,top)
      box(xx+3,yy-2,rand(9)+4,2,top)
    }
    box(x,y+5,length+12,1,y>h*.51?'#ffb6bc':'#7e7dd0')
  }
  // Distant hills, water towers, antennae and staggered apartment windows.
  for(let x=0;x<w;x+=2){
    const y=horizon-6-Math.sin(x*.04)*3-Math.sin(x*.08)*2-rand(3)
    box(x,y,2,20,'#ad71ac')
  }
  const layers=[['#8262aa','#6e56a1','#f4a2ae'],['#474486','#353878','#fc98ae'],['#182654','#101c47','#7177cb']]
  for(let layer=0;layer<3;layer++){
    const [wall,shade,trim]=layers[layer]
    for(let x=-3;x<w;){
      const width=rand(9+layer*3)+5+layer*4
      const edge=Math.abs(mid-x)/mid
      const y=horizon+layer*14-rand(14)-Math.floor(edge**3*h*.17)-rand(8)
      box(x,y,width,h-y,wall)
      box(x,y,width,1,trim)
      box(x+width*.66,y+1,Math.ceil(width*.34),h-y,shade)
      if(rand(3)===0){
        box(x+2,y-4,4,4,shade);box(x+1,y-5,6,1,wall)
        box(x+width-3,y-9,1,9,shade)
        pixel(x+width-3,y-10,Math.floor(t+x%3)%3?'#ff7e9b':'#ffecc1')
      }
      for(let j=y+3;j<h;j+=4)for(let col=x+2;col<x+width-2;col+=4){
        const n=rand(7)
        box(col,j,layer?2:1,2,n>=4?shade:n===3?'#ffcf99':n===2&&layer?'#72e3ee':trim)
      }
      x+=width+rand(2)
    }
  }
  // Elevated electric train with jointed carriages.
  const rail=Math.floor(h*.84)
  box(0,rail,w,5,ink);box(0,rail+1,w,1,'#424b8e')
  for(let x=12;x<w;x+=46){box(x,rail+4,7,h,ink);box(x-3,rail+4,13,4,ink)}
  const train=Math.floor((t*17+w*.67)%(w+164))-160
  for(let car=0;car<4;car++){
    const x=train+car*39
    box(x,rail-9,38,8,'#7b85ce');box(x+1,rail-10,36,1,'#bcc8ff')
    box(x,rail-3,38,1,'#e889b9')
    box(x,rail-8,38,4,'#313664')
    for(let j=0;j<7;j++)box(x+2+j*5,rail-7,3,2,j%3?'#ffd699':lit)
    if(car===3)box(x+36,rail-4,2,2,'#fff9c6')
  }
  function mast(x,y){
    box(x,y,3,h,ink)
    for(let i=0;i<3;i++){
      box(x-5,y+4+i*6,13,1,ink)
      box(x-3,y+2+i*6,1,2,ink);box(x+5,y+2+i*6,1,2,ink)
    }
    box(x+1,y,1,h,'#353461')
  }
  const pole=Math.floor(w*.072),py=Math.floor(h*.47)
  mast(pole,py)
  for(let x=0;x<w*.38;x++){
    const f=(x-pole)/(w*.38-pole)
    for(const offset of [4,10,16])pixel(x,py+offset+f*h*(.45-f*.18),ink)
  }
  const roof=Math.floor(h*.913)
  box(0,roof,w,h,ink);box(0,roof,w,2,'#40528e');box(0,roof,w,1,'#9ab3fa')
  for(let x=0;x<w;x+=18)box(x,roof+2,1,5,'#283865')
  const right=Math.floor(w*(narrow?.73:.78))
  for(let x=right+26;x<w;x+=13)box(x,roof-17,2,17,ink)
  box(right+26,roof-17,w,2,ink);box(right+26,roof-12,w,1,ink)
  // Rooftop coder, turned toward a laptop. Tufts of hair, hood and headphones.
  const s=Math.max(1,Math.floor(Math.min(h/117,w/98)))
  const x=right-17*s,y=roof-46*s
  const patch=(a,b,c,d,color)=>box(x+a*s,y+b*s,c*s,d*s,color)
  const colors={o:'#070e25',b:'#192950',m:'#354787',a:'#637ac4',s:'#faac8b',r:'#b05b75',h:'#ffce9a',t:'#53ded7',l:'#b6fff0',p:'#d465a3'}
  const sprite=(a,b,rows)=>rows.forEach((row,j)=>[...row].forEach((c,i)=>{if(colors[c])patch(a+i,b+j,1,1,colors[c])}))
  sprite(7,0,[
    '          o    o        ',
    '        oooboooo        ',
    '     ooooobbooooboo    ',
    '    oobbbbbbbbbbbbooo  ',
    ' oooobmbbbooooobbbbbo  ',
    '  oobmbooobbbbbboobbooo',
    '   oobooobbbooobbobboo ',
    '  oooooboobbbbbboobboo ',
    ' oooosooobbooooooobbooo',
    '    oshoobootttoobbooo ',
    '    osoosootllltooooo  ',
    '    ohsosootbbbtobbooo ',
    '   ohhsssootbtbtobboo  ',
    '   ohhsssrootttobboo   ',
    '    ossssrroooobooo    ',
    '    osssrrrrroobbo     ',
    '     ooorrroooooo      ',
    '       ooobmmmmmbooo   ',
    '    oommmbbbaaaammboo  ',
    '   omaabbbboobbbbmmbo  ',
    '    obbbbbboooooobbbbo ',
    '   ommmooooooobbbooooo ',
    '  omabbmbooobbbbbbbboo ',
    '  ombbbbbmooooobbbbooo ',
    ' omaabbbbooooooooooooo ',
    ' ombbbbbboobbbboooooobo',
    ' ombbbbboobbbbboooooobo',
    'omabbbbboobbbbbbooooobo',
    'ombbbbbooobbbbbbooooobo',
    'obbbbbboooobbbbbooooobo',
    'obbbbbooboobbbbbboooooo',
    'obbbbbooboobbbbbbooooob',
    'oobbboobboobbbbbbooooob',
    'ooooboobboobbbbbbboooob',
    'oooobbbbooobbbbbbbooooo',
    'oooobbbbooobbbbbbbooooo',
    'oooobbbboobbbbbbbbooooo',
    'ooooobbooobbbbbbbbboooo',
    ' oooooooooobbbbbbbooooo',
    ' ooooooooooooooooooooo ',
    ' ooooooooooooooooooooo '
  ])
  patch(1,37,26,8,ink);patch(-5,35,15,9,ink);patch(-7,38,4,7,ink)
  patch(-9,43,8,3,ink);patch(-9,44,7,1,'#445695')
  patch(-5,34,15,2,'#25366a');patch(3,33,9,2,'#3d5583')
  patch(15,40,11,4,ink);patch(21,41,6,2,'#1e2c55')
  for(let j=0;j<10;j++){
    const dx=Math.floor(j/3)
    patch(-10+dx,24+j,14,1,'#0a1632')
    patch(-9+dx,24+j,12,1,j===0?'#90fcf6':'#4458a1')
    patch(3+dx,24+j,1,1,'#50dfdd')
  }
  patch(-3,28,2,2,lit);patch(-4,29,4,1,lit)
  patch(-7,34,19,1,'#a0bcde')
  for(let k=0;k<16;k++){
    const q=2+rand(w-4),v=(t*(2+k%3)+rand(h))%(h*.43)
    pixel(q,roof-v,k%3?'#a7f6e3':'#f5bb76')
  }
}
