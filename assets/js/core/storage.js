/* ------------------------------------------------------------------
   storage.js · 本地存储层
   优先 IndexedDB；浏览器禁用时退回 localStorage / 纯内存（useMemory）。
   媒体文件以 Blob 形式存进 IndexedDB，播放时用 objectURL 缓存复用。
   ------------------------------------------------------------------ */

const DB_NAME='listeningLab', STORE='items';
let db=null, useMemory=false;
const urlCache=new Map();
const memoryStore=[];
try{
  const raw=localStorage.getItem('listeningLab_mem');
  if(raw) memoryStore.push(...JSON.parse(raw));
}catch(e){}
function openDB(){
  return new Promise((resolve,reject)=>{
    if(useMemory) return reject(new Error('memory mode'));
    if(db) return resolve(db);
    try{
      const req=indexedDB.open(DB_NAME,1);
      req.onupgradeneeded=()=>{ req.result.createObjectStore(STORE,{keyPath:'id'}); };
      req.onsuccess=()=>{ db=req.result; resolve(db); };
      req.onerror=()=>reject(req.error||new Error('db error'));
    }catch(e){ reject(e); }
  });
}
function saveMemory(){ try{ localStorage.setItem('listeningLab_mem',JSON.stringify(memoryStore.map(x=>({...x,mediaBlob:null})))); }catch(e){} }
function memPut(item){ const i=memoryStore.findIndex(x=>x.id===item.id); if(i>=0)memoryStore[i]=item; else memoryStore.push(item); saveMemory(); }
function memDel(id){ const i=memoryStore.findIndex(x=>x.id===id); if(i>=0)memoryStore.splice(i,1); saveMemory(); }
/* 会话级音频缓存：IndexedDB/localStorage 不可用时，保证本次会话仍能播放原音频 */
const liveMedia=new Map();
function blobToDataURL(blob){ return new Promise((res,rej)=>{ const r=new FileReader(); r.onload=()=>res(r.result); r.onerror=rej; r.readAsDataURL(blob); }); }
async function putItem(item){
  if(item.mediaBlob){
    liveMedia.set(item.id,item.mediaBlob);
    try{ item.mediaDataURL=await blobToDataURL(item.mediaBlob); }catch(e){}
  }else if(!item.mediaDataURL&&liveMedia.has(item.id)){
    try{ item.mediaDataURL=await blobToDataURL(liveMedia.get(item.id)); }catch(e){}
  }
  if(useMemory){ memPut(item); return; }
  try{ const d=await openDB(); await new Promise((res,rej)=>{ const tx=d.transaction(STORE,'readwrite'); tx.objectStore(STORE).put(item); tx.oncomplete=()=>res(); tx.onerror=()=>rej(tx.error); }); }
  catch(e){ useMemory=true; memPut(item); }
}
async function deleteItem(id){
  if(useMemory){ memDel(id); return; }
  try{ const d=await openDB(); await new Promise((res,rej)=>{ const tx=d.transaction(STORE,'readwrite'); tx.objectStore(STORE).delete(id); tx.oncomplete=()=>res(); tx.onerror=()=>rej(tx.error); }); }
  catch(e){ useMemory=true; memDel(id); }
}
async function allItems(){
  if(useMemory) return [...memoryStore];
  try{ const d=await openDB(); return await new Promise((res,rej)=>{ const tx=d.transaction(STORE,'readonly'); const req=tx.objectStore(STORE).getAll(); req.onsuccess=()=>res(req.result||[]); req.onerror=()=>rej(req.error); }); }
  catch(e){ useMemory=true; return [...memoryStore]; }
}
function mediaURL(item){
  if(!item||item.sample) return null;
  if(item.mediaBlob){
    if(!urlCache.has(item.id)) urlCache.set(item.id,URL.createObjectURL(item.mediaBlob));
    return urlCache.get(item.id);
  }
  if(liveMedia.has(item.id)){
    if(!urlCache.has(item.id)) urlCache.set(item.id,URL.createObjectURL(liveMedia.get(item.id)));
    return urlCache.get(item.id);
  }
  if(item.mediaDataURL) return item.mediaDataURL;
  return null;
}

/* 内存里的“已保存练习”列表（window._saved），两个页面都从这里取数据 */
window._saved=[];
async function loadSaved(){
  window._saved=await allItems();
  return window._saved;
}
