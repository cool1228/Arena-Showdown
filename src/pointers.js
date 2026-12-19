// Each finger owns one control until release, even outside its hit area.
const active=new Map();
function release(id){
  const hold=active.get(id);
  if(!hold)return;
  active.delete(id);
  if(hold.el.hasPointerCapture(id))hold.el.releasePointerCapture(id);
  hold.el.classList.remove('press');
  hold.end?.();
}
export function resetPointers(root=document){
  for(const [id,{el}] of active)if(root.contains(el))release(id);
}
for(const type of ['pointerup','pointercancel'])addEventListener(type,e=>release(e.pointerId),true);
addEventListener('pointermove',e=>{
  if(e.pointerType==='mouse' && !e.buttons)release(e.pointerId);
  else active.get(e.pointerId)?.move?.(e);
},true);
for(const type of ['blur','pagehide'])addEventListener(type,()=>resetPointers());
document.addEventListener('visibilitychange',()=>resetPointers());

export function bindPress(el,start,end,move){
  el.addEventListener('contextmenu',e=>e.preventDefault());
  el.addEventListener('lostpointercapture',e=>{
    if(e.target===el && active.get(e.pointerId)?.el===el)release(e.pointerId);
  });
  el.addEventListener('pointerdown',e=>{
    if(e.button!==0 || el.disabled)return;
    e.preventDefault();
    release(e.pointerId);
    if(el.classList.contains('press'))return;
    active.set(e.pointerId,{el,end,move});
    el.classList.add('press');
    // Window listeners still track this finger if capture is unavailable.
    try{el.setPointerCapture(e.pointerId);}catch{}
    start(e);
  });
  if(el.tagName==='BUTTON')el.addEventListener('click',e=>{
    if(e.detail===0){start(e);end?.();}
  });
}
