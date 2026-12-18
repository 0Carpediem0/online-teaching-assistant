import { mkdir, writeFile } from 'node:fs/promises';
import { groups, screens } from './screens.mjs';

const output=new URL('../',import.meta.url);
const svgDir=new URL('svg/',output);
await mkdir(svgDir,{recursive:true});
const esc=value=>String(value).replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[char]);
const serialize=value=>JSON.stringify(value).replaceAll('<','\\u003c');
const ordered=[...screens].sort((a,b)=>a.group-b.group);

function switchOutline({x,y,w,h,r,edge}){
  const right=x+w;
  const bottom=y+h;
  return edge==='top'
    ? `M ${x} ${bottom} V ${y+r} A ${r} ${r} 0 0 1 ${x+r} ${y} H ${right-r} A ${r} ${r} 0 0 1 ${right} ${y+r} V ${bottom} Z`
    : `M ${x} ${y} H ${right} V ${bottom-r} A ${r} ${r} 0 0 1 ${right-r} ${bottom} H ${x+r} A ${r} ${r} 0 0 1 ${x} ${bottom-r} Z`;
}

function render(screen,interactive=false){
  const body=screen.items.map(node=>{
    if(node.kind==='rect') return `<rect x="${node.x}" y="${node.y}" width="${node.w}" height="${node.h}" rx="${node.r}" fill="${node.fill}"${node.stroke?` stroke="${node.stroke}"`:''}${interactive&&node.binding?` data-switch-part="${node.binding}"`:''}/>`;
    if(node.kind==='text') return `<text x="${node.x}" y="${node.y+node.size}" font-family="Inter, Segoe UI, sans-serif" font-size="${node.size}" font-weight="${node.weight}" fill="${node.color}">${esc(node.value)}</text>`;
    if(!interactive) return '';
    if(node.kind==='switch') return `<path class="control-surface" role="switch" tabindex="0" aria-label="${esc(node.label)}" aria-checked="${node.checked}" data-switch="${node.key}" data-on="${node.on}" data-off="${node.off}" data-on-x="${node.onX}" data-off-x="${node.offX}" d="${switchOutline(node)}"/>`;
    return `<a href="#${node.to}" aria-label="${esc(node.name)}"><rect class="control-surface" x="${node.x}" y="${node.y}" width="${node.w}" height="${node.h}" rx="${node.r}"><title>${esc(node.name)}</title></rect></a>`;
  }).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${screen.w}" height="${screen.h}" viewBox="0 0 ${screen.w} ${screen.h}" aria-label="${esc(screen.label)}">${body}</svg>`;
}

for(const screen of ordered) await writeFile(new URL(screen.id+'.svg',svgDir), render(screen));

const list=groups.map((group,index)=>`<section class="nav-group"><h2>${esc(group)}</h2>${ordered.filter(s=>s.group===index).map(s=>`<a data-screen="${s.id}" href="#${s.id}">${esc(s.label)}${s.future?' <span class="dot" title="Будущая функция"></span>':''}</a>`).join('')}</section>`).join('');
const viewData=Object.fromEntries(ordered.map(s=>[s.id,{label:s.label,group:groups[s.group],future:!!s.future,svg:render(s,true)}]));
const html=`<!doctype html>
<html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Ассистент преподавателя · 0.2.0</title>
<style>
:root{font:15px/1.5 "Segoe UI",sans-serif;color:#20342d;background:#f4f6f1}*{box-sizing:border-box}body{margin:0}.layout{display:grid;grid-template-columns:296px minmax(0,1fr);height:100vh}
aside{overflow:auto;background:#fff;border-right:1px solid #dce5dc;padding:28px 20px}.brand{margin:0 6px 21px;color:#246a51;font-size:12px;font-weight:700;letter-spacing:.04em}
.nav-group{border-top:1px solid #e8eee8;margin-top:12px;padding-top:10px}.nav-group h2{color:#4f6458;font-size:12px;margin:0 7px 5px}
.nav-group a{display:block;color:#20342d;text-decoration:none;padding:6px 8px;border-radius:8px;font-size:13px}.nav-group a:hover,.nav-group a[aria-current]{background:#e4f0e7;color:#195640}.nav-group a[aria-current]{font-weight:700}.dot{display:inline-block;width:7px;height:7px;background:#a06213;border-radius:50%;margin-left:5px}
main{min-width:0;overflow:auto;padding:43px clamp(18px,4vw,55px)}header{display:flex;justify-content:space-between;align-items:flex-start;gap:14px;flex-wrap:wrap;margin-bottom:24px}
h1{font-size:clamp(25px,3vw,39px);line-height:1.13;margin:6px 0 0;letter-spacing:-.03em}.category{font-size:13px;color:#4f6458;margin:0}.external,.download{font-size:13px;color:#195640;font-weight:650}.tools{display:flex;gap:14px;align-items:center}
.board{padding:clamp(10px,2.1vw,28px);min-height:320px;display:grid;place-items:center;background:radial-gradient(#bacabf 0.75px,transparent 0.75px) #e8efe7;background-size:16px 16px;border:1px solid #d5e3d9;border-radius:24px}
.board svg{display:block;max-width:100%;height:auto;filter:drop-shadow(0 11px 22px #26362a20)}
.board svg :is(a,[data-switch]):focus{outline:none}
.board .control-surface{fill:#20342d;fill-opacity:0;cursor:pointer}
.board a:hover .control-surface,.board [data-switch]:hover{fill-opacity:.08}
.board a:active .control-surface,.board [data-switch]:active{fill-opacity:.14}
.board a:focus-visible .control-surface,.board [data-switch]:focus-visible{stroke:#3e745b;stroke-width:2}
.note{font-size:13px;color:#4f6458;margin-top:17px}
.tag{display:inline-block;border-radius:12px;background:#fff1d8;color:#784812;font-size:12px;padding:4px 9px;margin:9px 0 0;font-weight:650} [hidden]{display:none}
:focus-visible{outline:2px solid #246a51;outline-offset:3px}
@media(max-width:770px){.layout{display:flex;flex-direction:column;height:auto}aside{max-height:215px;border-right:0;border-bottom:1px solid #dce5dc}.brand{margin-bottom:10px}main{overflow:visible;padding:22px 14px}.board{min-height:180px}}
</style></head>
<body><div class="layout"><aside><p class="brand">Ассистент преподавателя · 0.2.0</p><nav aria-label="Экраны">${list}</nav></aside>
<main><header><div><p class="category" id="category"></p><h1 id="title"></h1><p id="tag" class="tag" hidden>Будущая функция</p></div><div class="tools"><a class="external" href="handoff.html">Описание UX</a><a class="download" id="download" download>Скачать SVG</a></div></header>
<div class="board" id="board"></div><p class="note">Некоторые кнопки в макете открывают следующий экран. Все состояния доступны в меню. Данные в примерах вымышлены.</p>
</main></div>
<script>
const views=${serialize(viewData)};
const board=document.querySelector('#board');
const settings=new Map();
function setSwitch(node,checked){
  const {switch:key,on,off,onX,offX}=node.dataset;
  node.setAttribute('aria-checked',String(checked));
  board.querySelector('[data-switch-part="'+key+'-track"]').setAttribute('fill',checked?on:off);
  board.querySelector('[data-switch-part="'+key+'-knob"]').setAttribute('x',checked?onX:offX);
}
function flipSwitch(node){
  const checked=node.getAttribute('aria-checked')!=='true';
  settings.set(node.dataset.switch,checked);
  setSwitch(node,checked);
}
board.addEventListener('click',event=>{
  if(event.target.matches('[data-switch]')) flipSwitch(event.target);
});
board.addEventListener('keydown',event=>{
  if(event.target.matches('[data-switch]')&&(event.key===' '||event.key==='Enter')){
    event.preventDefault();
    flipSwitch(event.target);
  }
});
function render(){
  const id=Object.hasOwn(views,location.hash.slice(1))?location.hash.slice(1):'panel-before';
  const view=views[id];
  document.querySelector('#category').textContent=view.group;
  document.querySelector('#title').textContent=view.label;
  document.querySelector('#tag').hidden=!view.future;
  document.querySelector('#download').href='svg/'+id+'.svg';
  board.innerHTML=view.svg;
  for(const node of board.querySelectorAll('[data-switch]')){
    if(settings.has(node.dataset.switch)) setSwitch(node,settings.get(node.dataset.switch));
  }
  for(const item of document.querySelectorAll('nav a')) {
    if(item.dataset.screen===id) item.setAttribute('aria-current','page');
    else item.removeAttribute('aria-current');
  }
}
window.addEventListener('hashchange',render);
render();
</script></body></html>`;
await writeFile(new URL('index.html',output),html);

const plugin=`// Ассистент преподавателя 0.2.0. Добавляет макеты на отдельную страницу.
const groups = ${serialize(groups)};
const data = ${serialize(ordered)};
const fonts = {400:{family:'Inter',style:'Regular'},650:{family:'Inter',style:'Semi Bold'},700:{family:'Inter',style:'Bold'}};
function paint(hex){
  return {type:'SOLID',color:{r:parseInt(hex.slice(1,3),16)/255,g:parseInt(hex.slice(3,5),16)/255,b:parseInt(hex.slice(5,7),16)/255}};
}
function textNode(parent,x,y,value,size,color,weight,name){
  const node=figma.createText();
  parent.appendChild(node);
  node.name=name||value;
  node.fontName=fonts[weight];
  node.fontSize=size;
  node.lineHeight={unit:'PIXELS',value:size*1.22};
  node.fills=[paint(color)];
  node.characters=value;
  node.x=x;
  node.y=y+size*0.06;
  return node;
}
async function build(){
  await Promise.all(Object.values(fonts).map(font=>figma.loadFontAsync(font)));
  const page=figma.createPage();
  page.name='0.2.0 · UX расширения';
  await figma.setCurrentPageAsync(page);
  let boardY=0;
  const headings=[];
  for(const group of groups){
    const heading=textNode(page,0,boardY,group,38,'#20342D',700);
    headings.push(heading);
    let x=0, y=boardY+72, rowHeight=0;
    for(const screen of data.filter(item=>groups[item.group]===group)){
      if(x+screen.w>2340){ x=0; y+=rowHeight+76; rowHeight=0; }
      textNode(page,x,y,screen.label+(screen.future?' · будущая функция':''),18,screen.future?'#784812':'#20342D',650);
      const frame=figma.createFrame();
      frame.name=screen.label;
      frame.resize(screen.w,screen.h);
      frame.fills=[];
      page.appendChild(frame);
      frame.x=x; frame.y=y+30;
      for(const node of screen.items){
        if(node.kind==='text'){
          textNode(frame,node.x,node.y,node.value,node.size,node.color,node.weight,node.name);
        }
        if(node.kind==='rect'){
          const layer=figma.createRectangle();
          layer.name=node.name;
          frame.appendChild(layer);
          layer.resize(node.w,node.h);
          layer.x=node.x; layer.y=node.y;
          layer.cornerRadius=node.r;
          layer.fills=[paint(node.fill)];
          if(node.stroke) layer.strokes=[paint(node.stroke)];
        }
      }
      x+=screen.w+44;
      rowHeight=Math.max(rowHeight,screen.h);
    }
    boardY=y+rowHeight+136;
  }
  figma.viewport.scrollAndZoomIntoView(page.children.slice(0,7));
}
build().then(()=>figma.closePlugin('Макеты добавлены на отдельную страницу.')).catch(error=>figma.closePlugin(String(error)));
`;
await writeFile(new URL('figma-code.js',output),plugin);
console.log(`${ordered.length} screens and ${ordered.flatMap(s=>s.items).filter(n=>n.kind==='hit').length} transitions`);
