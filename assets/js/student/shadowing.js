/* ------------------------------------------------------------------
   student/shadowing.js · 跟读练习（界面）
   阶段一 模仿：带韵律标注逐句跟读；阶段二 朗读：不看文本、对照原音视频。
   录音状态机在 student/recorder.js，参考音频分析在 student/refaudio.js。
   ------------------------------------------------------------------ */

/* ================= 跟读模块：模仿 + 朗读两阶段 ================= */
let currentShadowing=null, mediaRecorder=null, recChunks=[];
let recordingBlob=null, recStopped=false, finished=false;
let shadowStage='imitate', shadowSents=[], shadowIdx=0, imiScores=[], activeStage=null, recGen=0;

function recCfg(stage){
  return stage==='imitate'
    ? {result:'imitateResult',pct:'imiPct',dims:'imiDims',heard:'imiHeard',playback:'imiPlayback',status:'imiRecStatus',start:'imiRecStart',stop:'imiRecStop'}
    : {result:'readResult',pct:'readPct',dims:'readDims',heard:'readHeard',eval:'readEval',playback:'readPlayback',status:'readRecStatus',start:'readRecStart',stop:'readRecStop'};
}
function setRecStatus(id,text,live){
  const el=document.getElementById(id);
  if(el) el.innerHTML=`<span class="dot ${live?'live':''}"></span>${escapeHtml(text)}`;
}
function getShadowSentences(item){
  if(!item) return [];
  if(Array.isArray(item.sentences)&&item.sentences.length) return item.sentences;
  return splitIntoSentences(item.content);
}
function resetResultView(stage){
  const cfg=recCfg(stage);
  const pb=document.getElementById(cfg.playback);
  if(pb){ if(pb.dataset.url) URL.revokeObjectURL(pb.dataset.url); pb.removeAttribute('src'); delete pb.dataset.url; }
  document.getElementById(cfg.result).classList.remove('show');
  document.getElementById(cfg.pct).textContent='';
  document.getElementById(cfg.pct).classList.remove('score-good','score-mid','score-bad','flat');
  if(cfg.dims) document.getElementById(cfg.dims).innerHTML='';
  document.getElementById(cfg.heard).textContent='';
  if(cfg.eval) document.getElementById(cfg.eval).textContent='';
  setRecStatus(cfg.status,'未开始',false);
}
function loadShadowing(){
  stopAll();
  const item=findItem(document.getElementById('sSelect').value);
  resetResultView('imitate'); resetResultView('read');
  if(!item){
    currentShadowing=null; shadowSents=[];
    document.getElementById('imitateScript').innerHTML='<div class="empty">请先让老师创建跟读练习。</div>';
    document.getElementById('sAudioBadge').className='audio-badge';
    document.getElementById('imiSummary').innerHTML='';
    renderPlayer(document.getElementById('sPlayer'),null,'audio');
    return;
  }
  currentShadowing=item;
  shadowSents=getShadowSentences(item);
  shadowIdx=0;
  imiScores=new Array(shadowSents.length).fill(null);
  /* 提前把老师原音量一遍，学生录完就能直接出分 */
  getRefAnalysis(item).catch(()=>{});
  /* 后台准备发音核对模型（首次约 29MB），没好之前只评节奏 */
  getPhoneRunner().catch(()=>{});
  renderModelHint();
  const isVideo=item.mediaBlob&&/video/.test(item.mediaBlob.type)
    ||(!item.mediaBlob&&item.mediaDataURL&&/^data:video/.test(item.mediaDataURL));
  renderPlayer(document.getElementById('sPlayer'),item,isVideo?'video':'audio');
  renderImitateBadge();
  renderImitateSentence();
  switchShadowStage(shadowStage,true);
}
function switchShadowStage(stage,silent){
  shadowStage=stage==='read'?'read':'imitate';
  if(!silent) stopAll();
  document.getElementById('stageImitate').classList.toggle('hidden',shadowStage!=='imitate');
  document.getElementById('stageRead').classList.toggle('hidden',shadowStage!=='read');
  document.getElementById('stageTabImitate').classList.toggle('active',shadowStage==='imitate');
  document.getElementById('stageTabRead').classList.toggle('active',shadowStage==='read');
}
function renderImitateBadge(){
  const el=document.getElementById('sAudioBadge');
  if(!currentShadowing){ el.className='audio-badge'; return; }
  const url=mediaURL(currentShadowing);
  const n=(currentShadowing.segments||[]).length;
  el.classList.add('show');
  if(url){
    el.className='audio-badge show '+(n?'ok':'warn');
    el.textContent=n?`🔊 老师上传的原音视频已拆分为 ${n} 句，逐句播放原声。`
                    :'🔊 播放老师上传的原音视频（未拆分，按句数均分）。';
  }else{
    el.className='audio-badge show warn';
    el.textContent='⚠️ 该练习没有原音视频，将用浏览器机器朗读（英文默认语音）。';
  }
}
function shadowEqualSegs(){
  if(!currentShadowing||!shadowSents.length) return [];
  const stored=currentShadowing.segments;
  if(Array.isArray(stored)&&stored.length===shadowSents.length) return stored;
  const el=document.querySelector('#sPlayer video,#sPlayer audio');
  if(el&&isFinite(el.duration)&&el.duration>0) return equalSegments(el.duration,shadowSents.length);
  return Array.isArray(stored)&&stored.length?stored:[];
}
function renderImitateSentence(){
  const el=document.getElementById('imitateScript');
  document.getElementById('sImitateProg').textContent=shadowSents.length?`第 ${shadowIdx+1} / ${shadowSents.length} 句`:'第 0 / 0 句';
  if(!shadowSents.length){ el.innerHTML='<div class="empty">这句练习还没有文本，请在老师端补充。</div>'; return; }
  el.innerHTML=`<div class="sentence-line"><span class="num">${shadowIdx+1}.</span>${renderAnnotated(shadowSents[shadowIdx])}</div>`;
  const sc=imiScores[shadowIdx];
  if(sc){
    const pctEl=document.getElementById('imiPct');
    pctEl.classList.remove('score-good','score-mid','score-bad','flat');
    pctEl.textContent=sc.pct+' 分';
    paintPct(pctEl,sc.pct);
    document.getElementById('imiHeard').textContent=describeStats(sc);
    setRecStatus('imiRecStatus',(sc.zero?'本次 0 分':'本句 '+sc.pct+' 分'),false);
    renderDims(recCfg('imitate'),sc);
    document.getElementById('imitateResult').classList.add('show');
    const pb=document.getElementById('imiPlayback');
    if(sc.blob){ if(pb.dataset.url) URL.revokeObjectURL(pb.dataset.url); const u=URL.createObjectURL(sc.blob); pb.src=u; pb.dataset.url=u; }
  }else resetResultView('imitate');
}
function gotoShadowSentence(delta){
  if(!shadowSents.length) return;
  stopAll();
  shadowIdx=Math.max(0,Math.min(shadowSents.length-1,shadowIdx+delta));
  renderImitateSentence(); renderImitateSummary();
}
function gotoShadowSentenceByIdx(i){
  if(!shadowSents.length||i<0||i>=shadowSents.length) return;
  stopAll(); shadowIdx=i; renderImitateSentence(); renderImitateSummary();
}
function playShadowSentence(){
  if(!shadowSents.length) return;
  const url=mediaURL(currentShadowing);
  const sg=shadowEqualSegs()[shadowIdx];
  if(url&&sg){
    const a=document.querySelector('#sPlayer video,#sPlayer audio');
    if(a) playRange(a,sg.start,sg.end);
    else speak(shadowSents[shadowIdx],0.9);
  }else speak(shadowSents[shadowIdx],0.9);
}
function renderImitateSummary(){
  const el=document.getElementById('imiSummary');
  const done=imiScores.filter(Boolean);
  if(!done.length){ el.innerHTML=''; return; }
  const avg=Math.round(done.reduce((a,s)=>a+s.pct,0)/done.length);
  el.innerHTML='<div class="bubbles">'+imiScores.map((s,i)=>{
    const cls=s?scoreTier(s.pct):'';
    const label=s?s.pct+'分':'未测';
    return `<button class="bubble ${cls} ${i===shadowIdx?'cur':''}" onclick="gotoShadowSentenceByIdx(${i})">${i+1}<small>${label}</small></button>`;
  }).join('')+`</div><div class="stage-note">已完成 ${done.length}/${imiScores.length} 句 · 平均 ${avg} 分。点序号可回看该句的评分和录音。</div>`;
}
function playScript(){
  if(!currentShadowing) return;
  const url=mediaURL(currentShadowing);
  if(url){ const el=document.querySelector('#sPlayer video,#sPlayer audio'); if(el){ el.currentTime=0; el.play(); } }
  else speak(currentShadowing.content,0.9);
}
