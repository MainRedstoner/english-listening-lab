/* ------------------------------------------------------------------
   student/recorder.js · 录音与出分
   MediaRecorder 只负责录音；解码、声学分析、发音核对、出分都在本地完成。
   ------------------------------------------------------------------ */

/* ---- 录音与评分（两阶段共用）：只录音，评分全在本地声学分析 ---- */

/* 录音圆圈的三态：idle 待录音 / rec 录音中 / busy 处理中 */
function setRecUI(stage,mode){
  const cfg=recCfg(stage), btn=document.getElementById(cfg.toggle);
  if(!btn) return;
  btn.dataset.rec=(mode==='rec')?'1':'0';
  btn.className='rec-circle '+mode;
  btn.disabled=(mode==='busy');
  const ico=btn.querySelector('.rec-ico'), lab=btn.querySelector('.rec-label');
  if(ico) ico.textContent=(mode==='rec')?'■':'●';
  if(lab) lab.textContent=(mode==='rec')?'停止':(mode==='busy')?'分析':'跟读';
}
/* 一个圆圈管开始和停止：正在录音就停，否则开始 */
function toggleShadowRecord(stage){
  stage=stage||shadowStage;
  const btn=document.getElementById(recCfg(stage).toggle);
  if(btn&&btn.dataset.rec==='1') stopShadow();
  else startShadow(stage);
}

async function startShadow(stage){
  stage=stage||shadowStage;
  if(!currentShadowing){ alert('请先选择跟读练习'); return; }
  if(!shadowSents.length){ alert('这句练习还没有文本，请让老师补充'); return; }
  stopAll(); const gen=recGen; activeStage=stage;
  recordingBlob=null; recChunks=[]; recStopped=false; finished=false;
  const player=document.querySelector('#sPlayer video,#sPlayer audio'); if(player) player.pause();
  const cfg=recCfg(stage);
  document.getElementById(cfg.result).classList.remove('show');
  setRecUI(stage,'busy');   /* 等麦克风授权时先锁住 */
  setRecStatus(cfg.status,'录音中…请大声跟读',true);
  try{
    const stream=await navigator.mediaDevices.getUserMedia({audio:true});
    if(gen!==recGen){ stream.getTracks().forEach(t=>t.stop()); return; }
    mediaRecorder=new MediaRecorder(stream);
    mediaRecorder.ondataavailable=e=>{ if(gen===recGen&&e.data.size) recChunks.push(e.data); };
    mediaRecorder.onstop=()=>{ stream.getTracks().forEach(t=>t.stop()); if(gen!==recGen) return; recordingBlob=new Blob(recChunks,{type:mediaRecorder.mimeType||'audio/webm'}); recStopped=true; finishOnce(gen); };
    mediaRecorder.start();
    setRecUI(stage,'rec');
  }catch(e){
    if(gen!==recGen) return;
    /* 麦克风不可用：没有录音可评，给出明确提示而不是 0 分 */
    setRecUI(stage,'idle');
    setRecStatus(cfg.status,'无法使用麦克风：'+e.message,false);
    alert('无法使用麦克风：'+e.message+'\n跟读评分需要录音，请允许麦克风权限后重试。');
  }
}
function stopShadow(){
  const stage=activeStage||shadowStage;
  const cfg=recCfg(stage), gen=recGen;
  if(mediaRecorder&&mediaRecorder.state!=='inactive'){ mediaRecorder.stop(); setRecStatus(cfg.status,'处理中…',false); }
  else recStopped=true;
  setRecUI(stage,'busy');
  /* 个别浏览器 onstop 不触发时的兜底 */
  setTimeout(()=>{ finishOnce(gen); },1500);
}
function finishOnce(gen){
  if(gen!==recGen||finished||!recStopped) return;
  finished=true; doFinish(activeStage||shadowStage);
}
function stopAll(){
  recGen++;
  if(mediaRecorder&&mediaRecorder.state!=='inactive'){ try{ mediaRecorder.stop(); }catch(e){} }
  if(window.speechSynthesis) window.speechSynthesis.cancel();
  mediaRecorder=null; activeStage=null;
  ['imitate','read'].forEach(s=>setRecUI(s,'idle'));
}

function attachPlayback(cfg){
  if(!recordingBlob) return;
  const pb=document.getElementById(cfg.playback);
  if(pb){
    if(pb.dataset.url) URL.revokeObjectURL(pb.dataset.url);
    const u=URL.createObjectURL(recordingBlob); pb.src=u; pb.dataset.url=u;
  }
}

async function finishScore(stage,cfg){
  const targetText=stage==='imitate'?(shadowSents[shadowIdx]||''):(currentShadowing?currentShadowing.content:'');
  setRecStatus(cfg.status,'正在分析语音…',true);
  let audioBuf=null,refVoiced=0,refPeaks=0,refPauses=null,refFcr=null,refEstimated=true,decodeFailed=false;
  try{
    if(recordingBlob) audioBuf=await decodeAudioFile(recordingBlob);
  }catch(e){ decodeFailed=true; }
  const ra=await getRefAnalysis(currentShadowing);
  if(ra){
    const stored=(currentShadowing&&Array.isArray(currentShadowing.segments))?currentShadowing.segments:[];
    if(stage==='imitate'){
      /* 段数与句数一致时才按句取参考 */
      if(stored.length===shadowSents.length){
        const v=ra.segDur[shadowIdx];
        if(isFinite(v)&&v>0.3){
          refVoiced=v; refPeaks=ra.segPeaks[shadowIdx]||0;
          refPauses=ra.segPauses?ra.segPauses[shadowIdx]:null;
          refFcr=ra.segFcr?ra.segFcr[shadowIdx]:null;
          refEstimated=false;
        }
      }
    }else if(ra.total>0.3){
      refVoiced=ra.total; refPeaks=ra.totalPeaks||0;
      refPauses=ra.totalPauses;
      const fcrs=(ra.segFcr||[]).filter(x=>x!=null&&x>0);
      refFcr=fcrs.length?fcrs.reduce((a,b)=>a+b,0)/fcrs.length:null;
      refEstimated=false;
    }
  }
  /* 内容与发音：音素模型就绪时做强制对齐 + GOP 核对 */
  let content=null;
  if(audioBuf&&phoneModelState==='ready'){
    try{
      setRecStatus(cfg.status,'正在核对发音…',true);
      content=await scorePron(audioBuf,targetText);
    }catch(e){ content=null; }
  }
  const stats=decodeFailed?zeroScore('decode_failed',0):scoreShadow(targetText,audioBuf,refVoiced,refPeaks,refEstimated,refPauses,refFcr,content);
  const pctEl=document.getElementById(cfg.pct);
  pctEl.classList.remove('score-good','score-mid','score-bad','flat');
  const heard=document.getElementById(cfg.heard);
  pctEl.textContent=stats.pct+' 分';
  paintPct(pctEl,stats.pct);
  renderDims(cfg,stats);
  heard.textContent=describeStats(stats);
  setRecStatus(cfg.status,(stats.zero?'本次 0 分':'完成 · '+stats.pct+' 分'),false);
  if(cfg.eval){
    const words=stats.zero?'这次基本没有可用的声音，先确认麦克风和音量，再读一遍。'
      :stats.pct>=85?'节奏、语速、语调都很到位。'
      :stats.pct>=70?'整体不错，按下方提示改一下停顿和轻重。'
      :stats.pct>=50?'有几处需要加强，重点看下方诊断。'
      :'建议回到模仿阶段逐句跟读，先把意群节奏练顺。';
    document.getElementById(cfg.eval).textContent='评价：'+words+'（本工具不判断发音对错，请对照范读回听。）';
  }
  if(stage==='imitate'){
    imiScores[shadowIdx]={...stats,blob:recordingBlob};
    renderImitateSummary();
  }
}
async function doFinish(stage){
  stage=stage||shadowStage;
  const cfg=recCfg(stage);
  setRecUI(stage,'busy');
  const result=document.getElementById(cfg.result); result.classList.add('show');
  attachPlayback(cfg);
  await finishScore(stage,cfg);
  setRecUI(stage,'idle');
}
