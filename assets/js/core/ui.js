/* ------------------------------------------------------------------
   ui.js · 通用界面小工具
   HTML 转义、状态提示、播放器渲染、媒体区间播放、分数着色。
   ------------------------------------------------------------------ */

function escapeHtml(s){ return String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }

function setAuto(which,msg,err){
  const el=document.getElementById(which+'AutoStatus');
  if(el){ el.textContent=msg; el.classList.toggle('err',!!err); }
  /* renderModelHint 只存在于练习页；备课页用 typeof 判断，别在这里报 ReferenceError */
  if(which==='s'&&typeof renderModelHint==='function') renderModelHint();
}

/* 浏览器禁用本地存储时的提示条（两个页面共用同一个 id） */
function applyStorageNote(){
  const note=document.getElementById('storageNote');
  if(note) note.classList.toggle('hidden',!useMemory);
}

/* 把某个下拉框切到指定练习（存在才切，避免页面间深链接失效时报错） */
function selectOption(selId,value){
  const sel=document.getElementById(selId);
  if(!sel||!value) return false;
  const has=[].some.call(sel.options,o=>o.value===value);
  if(has) sel.value=value;
  return has;
}

function playRange(el,s,e){
  if(el._rangeHandler){ el.removeEventListener('timeupdate',el._rangeHandler); el._rangeHandler=null; }
  const h=()=>{ if(el.currentTime>=e-0.03||el.ended){ el.pause(); el.removeEventListener('timeupdate',h); el._rangeHandler=null; } };
  el._rangeHandler=h; el.addEventListener('timeupdate',h);
  try{ el.currentTime=s; el.play(); }catch(err){}
}

function speak(text,rate){
  if(!('speechSynthesis' in window)){ alert('当前浏览器不支持朗读，请上传音频文件。'); return; }
  window.speechSynthesis.cancel();
  const u=new SpeechSynthesisUtterance(text); u.lang='en-US'; u.rate=rate||0.9; u.pitch=1;
  window.speechSynthesis.speak(u);
}
/* 渲染播放器；label 可选，会在播放条前面加一句小字说明 */
function renderPlayer(container,item,mediaTag,label){
  container.innerHTML='';
  const url=mediaURL(item);
  if(url){
    container.classList.remove('hidden');
    if(label){
      const cap=document.createElement('div');
      cap.className='player-label';
      cap.textContent=label;
      container.appendChild(cap);
    }
    const el=document.createElement(mediaTag==='video'?'video':'audio');
    el.src=url; el.controls=true; container.appendChild(el);
  }else container.classList.add('hidden');
}

function fmtSentTime(sec){ sec=Math.max(0,Math.floor(sec||0)); return Math.floor(sec/60)+':'+String(sec%60).padStart(2,'0'); }

function scoreTier(pct){ return pct>=85?'good':pct>=70?'mid':'bad'; }
function paintPct(pctEl,pct){
  if(!pctEl) return;
  pctEl.classList.remove('score-good','score-mid','score-bad');
  pctEl.classList.add('score-'+scoreTier(pct));
}
