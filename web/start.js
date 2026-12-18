import {paintCity} from './city.js'

// Compact 8-bit lettering. Keep the button's accessible name as normal text.
const glyph={
  H:[51,51,51,63,63,51,51,51],A:[30,51,51,51,63,51,51,51],
  C:[31,51,48,48,48,48,51,31],K:[51,51,54,60,60,54,51,51],
  U:[51,51,51,51,51,51,51,30],N:[51,59,59,63,55,55,51,51],
  T:[63,63,12,12,12,12,12,12],S:[31,51,48,30,3,3,51,62],
  R:[62,51,51,62,60,54,51,51]
}
export function lettering(word){
  const paths=[...word].map((letter,index)=>{
    let d=''
    glyph[letter].forEach((mask,y)=>{
      for(let x=0;x<6;x++)if(mask&(32>>x))d+='M'+(index*7+x)+' '+y+'h1v1h-1z'
    })
    return '<path fill="'+(index<4?'currentColor':'#61ffe2')+'" d="'+d+'"/>'
  })
  return '<svg aria-hidden="true" viewBox="0 0 '+(word.length*7-1)+' 8" shape-rendering="crispEdges">'+paths.join('')+'</svg>'
}

export function startScreen(paused){
  const screen=document.getElementById('enter')
  const canvas=screen.querySelector('canvas')
  const contents=document.getElementById('app')
  screen.querySelector('.pixel-name').innerHTML=lettering('HACKHUNT')
  if(['#gujarat','#government','#events'].includes(location.hash.toLowerCase())){
    screen.hidden=true
    return
  }
  contents.inert=true
  document.body.classList.add('at-start')
  screen.focus({preventScroll:true})
  let frame,last=-1000
  const context=window.CanvasRenderingContext2D && canvas.getContext('2d',{alpha:false})
  function resize(){
    if(!context)return
    const ratio=window.innerWidth/window.innerHeight
    canvas.height=Math.round(Math.max(240,Math.min(440,428/ratio)))
    canvas.width=Math.round(Math.max(196,Math.min(640,canvas.height*ratio)))
    paintCity(context,canvas.width,canvas.height,0)
  }
  function tick(now){
    if(now-last>82){
      paintCity(context,canvas.width,canvas.height,now/1000)
      last=now
    }
    frame=requestAnimationFrame(tick)
  }
  resize()
  window.addEventListener('resize',resize)
  if(context&&!paused)frame=requestAnimationFrame(tick)
  screen.addEventListener('click',()=>{
    if(frame)cancelAnimationFrame(frame)
    window.removeEventListener('resize',resize)
    document.body.classList.remove('at-start')
    contents.inert=false
    const finish=()=>{
      screen.hidden=true
      contents.focus({preventScroll:true})
    }
    if(paused||!screen.animate){finish();return}
    screen.disabled=true
    const animation=screen.animate([
      {transform:'scale(1)',opacity:1},
      {transform:'scale(1.06)',opacity:1,offset:.28},
      {transform:'scale(1.23)',opacity:0}
    ],{duration:390,easing:'steps(10,end)'})
    animation.finished.then(finish,finish)
  },{once:true})
}
