/* ------------------------------------------------------------------
   student/dictation.js · 听写练习
   逐句显示挖空、逐句播放（含句内拖动 / 循环）、检查与显示答案。
   ------------------------------------------------------------------ */

let currentDictation=null, dictLines=[], dictIdx=0, dictAnswers=[], dictResults=[];

function loadDictation(){
  const item=findItem(document.getElementById('dSelect').value);
  document.getElementById('dScore').className='score';
  toggleJumpList(false);
  if(!item){
    currentDictation=null; dictLines=[]; dictIdx=0;
    document.getElementById('dArea').innerHTML='<div class="empty">请先让老师创建听写练习。</div>';
    document.getElementById('dProgress').textContent='第 0 / 0 句';
    renderPlayer(document.getElementById('dPlayer'),null,'audio');
    document.getElementById('dSentPlayer').classList.add('hidden'); return;
  }
  currentDictation=item;
  dictLines=item.content.split('\n').map(s=>s.trim()).filter(Boolean);
  dictIdx=0;
  dictAnswers=dictLines.map(()=>[]); dictResults=dictLines.map(()=>null);
  renderPlayer(document.getElementById('dPlayer'),item,'audio','完整音频');
  renderAudioBadge();
  renderDictSentence();
  setupSentPlayer();
}
function renderDictSentence(){
  if(!dictLines.length){ document.getElementById('dArea').innerHTML='<div class="empty">暂无句子</div>'; return; }
  const parts=parseLine(dictLines[dictIdx]);
  /* 每个空格外面包一层 .blank-wrap，显示答案时答案标签挂在它下面，不挤在句子里 */
  document.getElementById('dArea').innerHTML='<div class="sentences"><div class="sentence"><span class="num">'+(dictIdx+1)+'.</span>'+
    parts.map((p,k)=>p.t==='text'?escapeHtml(p.v):`<span class="blank-wrap"><input class="blank" data-k="${k}" data-answer="${escapeHtml(p.v)}" value="${escapeHtml(dictAnswers[dictIdx][k]||'')}" oninput="saveBlankInput(this)" autocomplete="off" spellcheck="false" placeholder="输入"></span>`).join('')+
    '</div></div>';
  document.getElementById('dProgress').textContent='第 '+(dictIdx+1)+' / '+dictLines.length+' 句';
  if(isJumpListOpen()) renderJumpList();
}
function saveBlankInput(el){ dictAnswers[dictIdx][+el.dataset.k]=el.value; }

/* 清空本句：只清当前这一句的填空和检查结果，其它句不动 */
function clearSentence(){
  if(!dictLines.length) return;
  const blanks=[...document.querySelectorAll('#dArea .blank')];
  if(!blanks.length) return;
  const touched=blanks.some(b=>String(b.value||'').trim())||!!dictResults[dictIdx];
  if(!touched) return;
  blanks.forEach(b=>{ b.value=''; b.classList.remove('correct','wrong'); });
  dictAnswers[dictIdx]=[];
  dictResults[dictIdx]=null;
  const sc=document.getElementById('dScore'); sc.className='score'; sc.textContent='';
  clearBlankDiff();
  if(isJumpListOpen()) renderJumpList();
}

/* 重做 = 从头再来，会清空这一篇已填的答案和检查结果，先警告一句 */
function redoDictation(){
  if(!currentDictation||!dictLines.length) return;
  const filled=dictAnswers.some(a=>a&&a.some(v=>v&&String(v).trim()))||dictResults.some(Boolean);
  const tip=filled
    ? '重做会清空这一篇已经填的答案和检查结果，全部从头开始。\n\n确定要重做吗？'
    : '重做会把这一篇从头开始（当前还没填答案）。\n\n确定吗？';
  if(!confirm(tip)) return;
  loadDictation();
}
function gotoSentence(delta){
  const n=dictIdx+delta;
  if(n<0||n>=dictLines.length) return;
  const a=document.getElementById('dSentAudio'); if(a){ try{a.pause();}catch(e){} }
  dictIdx=n; document.getElementById('dScore').className='score'; renderDictSentence();
  refreshSentPlayer(true);
}

/* ---- 句子跳转列表：点「第 1 / 14 句 ▾」展开，点一条直接跳过去 ---- */
function isJumpListOpen(){
  const el=document.getElementById('dJumpList');
  return !!el&&!el.classList.contains('hidden');
}
function renderJumpList(){
  const list=document.getElementById('dJumpList');
  if(!list) return;
  if(!dictLines.length){ list.innerHTML=''; return; }
  /* 每条给一点句子内容方便认，但挖空的词用 ____ 遮住，不把答案漏给学生 */
  list.innerHTML=dictLines.map((line,i)=>{
    const r=dictResults[i];
    const state=r?('✓ '+r.ok+'/'+r.total):'未检查';
    return `<button class="jump-item${i===dictIdx?' cur':''}" onclick="gotoSentenceIdx(${i})">
      <span class="jump-no">第 ${i+1} 句</span>
      <span class="jump-text">${escapeHtml(jumpPreview(line))}</span>
      <span class="jump-state${r?' done':''}">${state}</span>
    </button>`;
  }).join('');
}
function jumpPreview(line){
  return String(line||'').replace(/\{\{[^}]+\}\}/g,'____').replace(/\s+/g,' ').trim();
}
function toggleJumpList(force){
  const list=document.getElementById('dJumpList'), btn=document.getElementById('dJumpBtn');
  if(!list) return;
  const open=force===undefined?!isJumpListOpen():!!force;
  if(open) renderJumpList();
  list.classList.toggle('hidden',!open);
  if(btn) btn.setAttribute('aria-expanded',open?'true':'false');
}
function gotoSentenceIdx(i){
  if(i<0||i>=dictLines.length) return;
  const a=document.getElementById('dSentAudio'); if(a){ try{a.pause();}catch(e){} }
  dictIdx=i;
  document.getElementById('dScore').className='score';
  renderDictSentence();
  refreshSentPlayer(true);
  toggleJumpList(false);
}
/* 点到别处就收起列表 */
document.addEventListener('click',e=>{
  if(!isJumpListOpen()) return;
  if(e.target.closest&&(e.target.closest('#dJumpList')||e.target.closest('#dJumpBtn'))) return;
  toggleJumpList(false);
});
/* 有原音就不提示（拆了几句、均分不均分，学生不需要知道）；
   只在没原音、会改用机器朗读时提醒一句 */
function renderAudioBadge(){
  const badge=document.getElementById('dAudioBadge');
  if(!badge) return;
  if(currentDictation&&dictLines.length&&!mediaURL(currentDictation)){
    badge.className='audio-badge show warn';
    badge.textContent='⚠️ 该练习没有原音频（未上传或存储已失效），当前为浏览器机器朗读，非真人原声。';
    return;
  }
  badge.className='audio-badge';
  badge.textContent='';
}
function fmtSentTime(sec){ sec=Math.max(0,Math.floor(sec||0)); return Math.floor(sec/60)+':'+String(sec%60).padStart(2,'0'); }
/* 当前句的区间：优先用老师裁剪的 segments，否则按句数均分整段音频 */
function sentBounds(){
  if(!currentDictation||!dictLines.length) return null;
  const segs=currentDictation.segments||[];
  const sg=segs[dictIdx];
  if(sg&&isFinite(sg.start)&&isFinite(sg.end)&&sg.end>sg.start) return {start:sg.start,end:sg.end};
  const a=document.getElementById('dSentAudio');
  const dur=a&&isFinite(a.duration)&&a.duration>0?a.duration:0;
  if(dur>0){ const one=dur/dictLines.length; return {start:dictIdx*one,end:(dictIdx+1)*one}; }
  return null;
}
let sentAudioBound=false;
function setupSentPlayer(){
  const box=document.getElementById('dSentPlayer');
  const a=document.getElementById('dSentAudio');
  const url=mediaURL(currentDictation);
  if(!box||!a) return;
  if(!url||!dictLines.length){ box.classList.add('hidden'); try{a.pause();}catch(e){} return; }
  box.classList.remove('hidden');
  if(a.dataset.srcUrl!==url){ try{a.src=url;}catch(e){} a.dataset.srcUrl=url; }
  if(!sentAudioBound){
    sentAudioBound=true;
    a.addEventListener('loadedmetadata',()=>refreshSentPlayer(true));
    a.addEventListener('timeupdate',onSentTimeUpdate);
    a.addEventListener('pause',updateSentPlayBtn);
    a.addEventListener('play',updateSentPlayBtn);
    a.addEventListener('ended',()=>{ const cb=document.getElementById('dSentLoop'); if(cb&&cb.checked){ const b=sentBounds(); if(b){ try{a.currentTime=b.start; a.play();}catch(e){} } } });
  }
  refreshSentPlayer(true);
}
function refreshSentPlayer(reset){
  const a=document.getElementById('dSentAudio');
  const r=document.getElementById('dSentRange');
  const t=document.getElementById('dSentTime');
  if(!a||!r||!t) return;
  const b=sentBounds();
  if(!b){ r.value=0; t.textContent='0:00 / 0:00'; return; }
  if(reset){ try{ a.currentTime=b.start; }catch(e){} }
  r.value=0; updateSentTimeLabel(b);
}
function updateSentTimeLabel(b){
  const a=document.getElementById('dSentAudio'), t=document.getElementById('dSentTime');
  if(!a||!t||!b) return;
  const cur=Math.max(0,Math.min(b.end-b.start,(a.currentTime||0)-b.start));
  t.textContent=fmtSentTime(cur)+' / '+fmtSentTime(b.end-b.start);
}
function onSentTimeUpdate(){
  const a=document.getElementById('dSentAudio');
  const b=sentBounds();
  if(!a||!b) return;
  const r=document.getElementById('dSentRange');
  const span=Math.max(0.001,b.end-b.start);
  let cur=a.currentTime||0;
  if(cur>=b.end-0.02){
    const cb=document.getElementById('dSentLoop');
    if(cb&&cb.checked){ try{a.currentTime=b.start;}catch(e){} cur=b.start; }
    else { try{a.pause();}catch(e){} try{a.currentTime=b.end;}catch(e){} cur=b.end; }
  }else if(cur<b.start-0.02){ try{a.currentTime=b.start;}catch(e){} cur=b.start; }
  if(r) r.value=Math.round((cur-b.start)/span*1000);
  updateSentTimeLabel(b);
}
function onSentSeek(v){
  const a=document.getElementById('dSentAudio');
  const b=sentBounds();
  if(!a||!b) return;
  const full=document.querySelector('#dPlayer audio'); if(full&&!full.paused){ try{full.pause();}catch(e){} }
  try{ a.currentTime=b.start+(+v/1000)*(b.end-b.start); }catch(e){}
  updateSentTimeLabel(b);
}
function toggleSentPlay(){
  const a=document.getElementById('dSentAudio');
  if(!a) return;
  if(a.paused){
    const full=document.querySelector('#dPlayer audio'); if(full&&!full.paused){ try{full.pause();}catch(e){} }
    const b=sentBounds();
    if(b&&((a.currentTime||0)>=b.end-0.02||(a.currentTime||0)<b.start-0.02)){ try{a.currentTime=b.start;}catch(e){} }
    a.play().catch(()=>{});
  }else a.pause();
}
function updateSentPlayBtn(){
  const a=document.getElementById('dSentAudio'), btn=document.getElementById('dSentPlayBtn');
  if(btn) btn.textContent=a.paused?'▶':'⏸';
}
function playCurrentSentence(){
  if(!currentDictation||!dictLines.length) return;
  const url=mediaURL(currentDictation);
  if(url){
    setupSentPlayer();
    const a=document.getElementById('dSentAudio');
    if(!a) return;
    const b=sentBounds();
    if(b&&((a.currentTime||0)>=b.end-0.02||(a.currentTime||0)<b.start-0.02)){ try{a.currentTime=b.start;}catch(e){} }
    const full=document.querySelector('#dPlayer audio'); if(full&&!full.paused){ try{full.pause();}catch(e){} }
    a.play().catch(()=>{});
    return;
  }
  // 确实没有原音频，才朗读，并已在徽章中明确标注
  speak(dictLines[dictIdx].replace(/\{\{|\}\}/g,''),0.9);
}
function norm(s){ return String(s).toLowerCase().replace(/[^a-z0-9']/g,''); }
function checkDictation(){
  const blanks=[...document.querySelectorAll('#dArea .blank')];
  if(!blanks.length) return;
  clearBlankDiff();
  let ok=0;
  blanks.forEach(b=>{ const good=norm(b.value)===norm(b.dataset.answer); b.classList.toggle('correct',good); b.classList.toggle('wrong',!good); if(good)ok++; });
  dictResults[dictIdx]={ok,total:blanks.length};
  const done=dictResults.filter(Boolean);
  const totOK=done.reduce((s,r)=>s+r.ok,0), tot=done.reduce((s,r)=>s+r.total,0);
  const sc=document.getElementById('dScore');
  sc.className='score show '+(ok===blanks.length?'good':'bad');
  sc.textContent=`本句 ${ok}/${blanks.length}　·　累计 ${totOK}/${tot}（已完成 ${done.length}/${dictLines.length} 句）`+(dictIdx===dictLines.length-1?'　🎉 已完成全篇！':'');
  if(isJumpListOpen()) renderJumpList();
}

/* ---- 显示本句答案：答案不塞进输入框，而是每个空下面挂一个 diff 小标签 ---- */
function clearBlankDiff(){
  document.querySelectorAll('#dArea .blank-diff').forEach(e=>e.remove());
  document.querySelectorAll('#dArea .sentence.revealed').forEach(s=>{ s.classList.remove('revealed'); s.style.paddingBottom=''; });
}

/* 逐字符对齐（LCS）：返回正确答案里多出来的字符（ins）和学生多写的字符（del）。
   比较前先把空白压一遍，免得「earn 」和「earn」这种只差空格也算错。 */
function squeeze(s){ return String(s==null?'':s).replace(/\s+/g,' ').trim(); }
function charDiff(mine,answer){
  const a=squeeze(mine), b=squeeze(answer);
  const n=a.length, m=b.length;
  const ch=c=>escapeHtml(c).replace(/ /g,'&nbsp;');
  if(a===b) return {same:true, okHtml:ch(b), mineHtml:''};
  const dp=Array.from({length:n+1},()=>new Uint16Array(m+1));
  for(let i=n-1;i>=0;i--) for(let j=m-1;j>=0;j--)
    dp[i][j]=a[i]===b[j]?dp[i+1][j+1]+1:Math.max(dp[i+1][j],dp[i][j+1]);
  let i=0, j=0, okHtml='', mineHtml='';
  while(i<n&&j<m){
    if(a[i]===b[j]){ okHtml+=ch(b[j]); mineHtml+=ch(a[i]); i++; j++; }
    else if(dp[i+1][j]>=dp[i][j+1]){ mineHtml+='<del>'+ch(a[i])+'</del>'; i++; }
    else { okHtml+='<ins>'+ch(b[j])+'</ins>'; j++; }
  }
  while(i<n){ mineHtml+='<del>'+ch(a[i])+'</del>'; i++; }
  while(j<m){ okHtml+='<ins>'+ch(b[j])+'</ins>'; j++; }
  return {same:false, okHtml, mineHtml};
}
function revealDictation(){
  const sentence=document.querySelector('#dArea .sentence');
  const blanks=[...document.querySelectorAll('#dArea .blank')];
  if(!sentence||!blanks.length) return;
  sentence.classList.add('revealed');   /* 行距拉开，给下面的标签腾地方 */
  blanks.forEach(b=>{
    const answer=b.dataset.answer||'';
    const mine=b.value||'';
    const wrap=b.parentElement;
    const correct=!!norm(answer)&&norm(mine)===norm(answer);
    const d=charDiff(mine,answer);
    let chip=wrap.querySelector('.blank-diff');
    if(!chip){ chip=document.createElement('span'); wrap.appendChild(chip); }
    chip.className='blank-diff '+(correct?'good':(squeeze(mine)?'bad':'miss'));
    const ok='<span class="df-ok">'+d.okHtml+'</span>';
    if(correct) chip.innerHTML='<span class="df-label">✓</span><span class="df-ok">'+escapeHtml(squeeze(answer)).replace(/ /g,'&nbsp;')+'</span>';
    /* 没写字就没有 diff 可言，答案原样显示 */
    else if(!squeeze(mine)) chip.innerHTML='<span class="df-label">答案</span><span class="df-ok">'+escapeHtml(squeeze(answer))+'</span>';
    else chip.innerHTML='<span class="df-label">正确</span>'+ok+'<span class="df-mine">你写 '+d.mineHtml+'</span>';
    chip.title='正确答案：'+squeeze(answer)+(squeeze(mine)?'　你写的是：'+squeeze(mine):'');
  });
  layoutDiffChips();
}
/* 标签都挂在各自空格的下面；同一行里挨太近的往下错开一层，顺便给句子补足底部空间 */
function layoutDiffChips(){
  const sentence=document.querySelector('#dArea .sentence');
  if(!sentence) return;
  const chips=[...sentence.querySelectorAll('.blank-diff')];
  if(!chips.length) return;
  chips.forEach(c=>{ c.style.top=''; });
  const hit=(a,b)=>!(a.right<=b.left+6||a.left>=b.right-6)&&!(a.bottom<=b.top+2||a.top>=b.bottom-2);
  const placed=[];
  chips.forEach(ch=>{
    const base=ch.getBoundingClientRect();
    let row=0, rect=base;
    while(placed.some(p=>hit(rect,p))){
      row++;
      rect={left:base.left,right:base.right,top:base.top+row*30,bottom:base.bottom+row*30};
    }
    if(row>0) ch.style.top='calc(100% + '+(3+row*30)+'px)';
    placed.push(rect);
  });
  const sr=sentence.getBoundingClientRect();
  const bottom=Math.max.apply(null,placed.map(p=>p.bottom));
  sentence.style.paddingBottom=(16+Math.max(0,Math.ceil(bottom-sr.bottom))+6)+'px';
}
