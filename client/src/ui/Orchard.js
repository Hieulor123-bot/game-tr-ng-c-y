import {apiClient} from '../services/ApiClient.js';
const safe=v=>String(v).replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
function english(){try{return localStorage.bloomLang==='en'}catch{return false}}
const t=(vi,en)=>english()?en:vi;
const seasonNames=()=>t(['Xuân','Hạ','Thu','Đông'],['Spring','Summer','Autumn','Winter']);
const textOnly=s=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
export function bindInventory(el){
 const query=el.querySelector('#findCrop'),type=el.querySelector('#bagKind');
 const filter=()=>{
  let matches=0;
  const key=textOnly(query.value.trim());
  for(const slot of el.querySelectorAll('.inventorySlot')){
    const hide=(!textOnly(slot.title).includes(key)||type.value&&!slot.classList.contains(type.value));
    if(!hide)matches++;
    if(slot.hidden===Boolean(hide))continue;
    slot.hidden=Boolean(hide);
    slot.style.setProperty('display',hide?'none':'',hide?'important':'');
  }
  el.querySelector(".filterEmpty").hidden=matches>0;
 };
 query.oninput=type.onchange=filter;
}
export function performanceLine(){
 const r=window.game.renderer,s=window.game.gameLoop.stats;
 return (r.softwareRenderer?'GPU phần mềm · ':'')+'Boot '+Math.round(window.game.startupMs)+' ms · '+r.instance.domElement.width+' × '+r.instance.domElement.height+' · '+(s.fps!==undefined?
  s.fps+' FPS · '+s.ms+' ms · p95 '+s.p95+' ms · '+s.calls+' calls'+(s.heap?' · JS '+s.heap+' MiB':''):t('Đang đo 90 khung hình','Sampling 90 frames'));
}
export async function orchard(pm,signal,decor=false){
 const d=await apiClient.request('/api/orchard',{signal});
 if(signal.aborted)return '';
 const g=window.game;
 g.applyFarmData(d);g.applyServerData(d);g.seasons.apply(d.orchard);
 pm.offer=d;
 const deadlines=[d.orchard.nextEgg,d.orchard.box?.ready,...d.garden.filter(p=>['growing','fruit_cooldown'].includes(p.status)).map(p=>p.growMs+p.plantedAt)].filter(at=>at>d.serverTime);
 if(!decor&&deadlines.length){
  const timer=setTimeout(()=>{if(!signal.aborted&&!pm.busyOrchard&&pm.activePanelType==='orchard')pm.openPanel('orchard')},Math.min(2147483647,Math.min(...deadlines)-d.serverTime+200));
  signal.addEventListener('abort',()=>clearTimeout(timer),{once:true});
 }
 const o=d.orchard,names=seasonNames(),now=d.serverTime;
 const crops=d.garden.filter(p=>p.seedType);
 const free=d.garden.find(p=>p.status==='empty');

 const ready=crops.filter(p=>p.status==='fruit_ready').length;
 const dry=crops.filter(p=>p.status==='growing'&&!p.wateredAt).length;
 const btn=(op,label,on=true,style='')=>'<button type="button" data-work="'+op+'" data-style="'+style+'" '+(on?'':'disabled')+'>'+safe(label)+'</button>';
 const wait=stamp=>Math.max(0,Math.ceil((stamp-now)/1000))+'s';
 const name=id=>english()?id:g.getCropMeta(id).name;
 const row=(title,desc,actions)=>'<section><div><b>'+safe(title)+'</b><small>'+safe(desc)+'</small></div><aside>'+actions+'</aside></section>';
 const seedButtons=Object.entries(d.inventory.seeds).filter(([,n])=>n>0).map(([id,n])=>btn('plant',name(id)+' × '+n,!!free,id)).join('');
 if(decor){
  const colors=['#ffa9c9','#ffcc48','#e97b36','#8fd4ff'];
  const choices=[['plain',t('Gỗ tự nhiên','Natural wood'),'#9b6231'],['mint',t('Bạc hà','Mint'),'#43b797'],...names.map((name,i)=>[String(i),name,colors[i]])];
  return pm.panelHeading('decor',t('Viền luống','Bed trims'),t('Trang trí','Decor'),'<div class="walletChips"><span>'+safe(d.earnedCoins)+t(' xu',' coins')+'</span></div>')+
  '<div class="trimGrid">'+choices.map(([id,label,color])=>{
   const locked=id!=='plain'&&id!=='mint'&&!o.badges.map(String).includes(id);
   const price=id==='mint'&&!o.mint,active=o.style===id;
   return '<article><div class="sampleBed" style="--trim:'+color+'"></div><h3>'+safe(label)+'</h3>'+
    (locked?'<small>'+t('Giao 3 hộp vào mùa này','Deliver 3 boxes this season')+'</small>':btn('style',active?t('Đang dùng','Equipped'):price?t('Mua · 80 xu','Buy · 80 coins'):t('Áp dụng','Apply'),!active&&(!price||d.earnedCoins>=80),id))+'</article>'
  }).join('')+'</div>';
 }
 const season=names[d.season];
 const box=o.box,first=d.first;
 const recipe=first?'1 '+t('trứng','egg')+' + '+name(first.seedType)+' ('+first.valueCoins+' 🪙) · 60s':t('Cần 1 trứng và 1 nông sản','Needs an egg and one crop');
 return '<div class="orchard"><header><small>BLOOM GARDEN  /  '+season.toUpperCase()+'</small><h2>'+t('Sổ nông trại','Farm journal')+'</h2><strong>🪙 '+d.earnedCoins+'　·　'+crops.length+'/64 '+t('ô','plots')+'</strong><aside>'+btn('lang',t('English','Tiếng Việt'))+btn('refresh','↻ '+t('Cập nhật','Refresh'))+'</aside></header>'+
 row(t('Gieo nhanh','Sow seed'),free?t('Ô trống đầu tiên ','First open bed ')+free.id:t('Đã kín vườn','Field full'),seedButtons+btn('shop',t('Mua hạt','Seed shop')))+
 row(t('Đồng ruộng','Field'),ready+t(' ô chín',' ripe')+' · '+dry+t(' ô cần tưới',' dry'),btn('water',t('Tưới −10%','Water −10%'),dry>0)+btn('reap',t('Hái nhanh','Harvest'),ready>0))+
 row(t('Đất','Soil')+' '+o.soil+'/3',t('Giảm 4% thời gian mỗi cấp cho lứa sau','4% faster per level for new crops'),o.soil<3?btn('soil',t('Nâng','Upgrade')+' · '+d.soilCost+' 🪙',d.earnedCoins>=d.soilCost):'MAX')+
 row(t('Nhà kính','Greenhouse'),t('Tự tưới ô 1–8 khi gieo · Cấp 3','Auto-water beds 1–8 when sowing · Level 3'),o.greenhouse?'✓':btn('greenhouse',t('Xây','Build')+' · 450 🪙',d.earnedCoins>=450&&d.xp.level>=3))+
 row(t('Chuồng gà','Henhouse'),o.eggs+'/6 🥚 · '+(o.coop?wait(o.nextEgg):t('1 trứng mỗi 5 phút','1 egg per 5 minutes')),o.coop?btn('collect',t('Nhặt trứng','Collect'),now>=o.nextEgg&&o.eggs<6):btn('coop',t('Xây','Build')+' · 120 🪙',d.earnedCoins>=120))+
 row(t('Bếp nhà vườn','Farm kitchen'),box?t('Hộp ăn · ','Lunch box · ')+wait(box.ready):recipe,box?btn('deliver',t('Giao','Deliver')+' · '+(box.value+d.price)+' 🪙',now>=box.ready):btn('cook',t('Nấu','Cook'),!!first&&o.eggs>0))+
 row(season+' · '+Math.min(o.delivered,3)+'/3',t('Giao 3 hộp trong tuần để mở màu luống. Thưởng hôm nay +','Deliver 3 boxes this week to unlock a trim. Daily bonus +')+d.price+' 🪙',o.badges.includes(d.season)?'✓':'')+
 row(t('Viền luống','Bed trim'),t('Đổi màu cho nông trại','Change bed colours'),btn('decor',t('Trang trí','Decor')))+
 '<div class="fieldList">'+crops.map(p=>'<span>#'+safe(p.id.split('_').pop())+' · '+safe(name(p.seedType))+'　'+(['growing','fruit_cooldown'].includes(p.status)?'<progress max="1" value="'+Math.max(0,Math.min(1,(now-p.plantedAt)/Math.max(1,p.growMs)))+'"></progress> ':'')+(p.status==='fruit_ready'?'✓':p.status==='withered'?'×':wait(p.plantedAt+p.growMs))+'</span>').join('')+'</div></div>';
}
export async function work(pm,button){
 const op=button.dataset.work,signal=pm.requestController.signal,d=pm.offer;
 if(pm.busyOrchard)return;
 if(op==='decor')return pm.openPanel('decor');
 if(op==='shop')return pm.openPanel('shop');
 if(op==='lang'){try{localStorage.bloomLang=english()?'vi':'en'}catch{}}
 if(["refresh","lang"].includes(op))return pm.openPanel(pm.activePanelType==="decor"?"decor":"orchard");
 pm.busyOrchard=true;button.disabled=true;
 try{
  const result=op==='plant'?await apiClient.plantSeed(d.garden.find(p=>p.status==='empty').id,button.dataset.style,signal):await apiClient.request('/api/orchard',{method:'POST',signal,body:JSON.stringify({
   op,action_id:apiClient.createActionId('farm'),fruitId:d.first?.id,style:button.dataset.style,price:d.price
  })});
  if(signal.aborted)return;
  window.game.seasons.celebrate(op);
  window.game.feedback?.diff(op,d.garden,result.garden);
  window.dispatchEvent(new CustomEvent('bloom-toast',{detail:{type:'success',message:button.textContent+' ✓ '+(result.count||'')}}));
  await pm.openPanel(pm.activePanelType==='decor'?'decor':'orchard');
 }catch(e){
  if(!signal.aborted){
   button.disabled=false;
   button.textContent=t('Kiểm tra lại','Check again')+' · '+e.code;
   button.dataset.work='refresh';
  }
 }finally{pm.busyOrchard=false}
}
