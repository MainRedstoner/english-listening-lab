/* ------------------------------------------------------------------
   teacher/cropper.js · 逐句裁剪工作台
   播放 -> 标记起点/终点 -> 试听 -> 添加。结果暂存在 window._draftSegments
   （听写）/ window._sDraftSegments（跟读），保存练习时一起写入。
   ------------------------------------------------------------------ */

window._sDraftSegments=[];

/* ================= 手动裁剪工作台（老师端） ================= */
const CROP={
  d:{file:null,url:null,ownUrl:false,media:null,segs:[],start:null,end:null,editIdx:-1,duration:0},
  s:{file:null,url:null,ownUrl:false,media:null,segs:[],start:null,end:null,editIdx:-1,duration:0}
};
function cropTexts(w){ return w==='d'?draftLines():splitIntoSentences(document.getElementById('sText').value); }
function getDraft(w){ return w==='d'?window._draftSegments:window._sDraftSegments; }
function setDraft(w,segs){ if(w==='d') window._draftSegments=segs; else window._sDraftSegments=segs; }
function cropHtml(w){
  return `<h3>✂️ 逐句裁剪工作台 <span style="font-size:12px;color:var(--muted);font-weight:400">播放 → 标记起点/终点 → 试听 → 添加这一句</span></h3>
  <div class="crop-time" id="${w}CropTime">当前 0.00s / 0.00s</div>
  <div class="media-wrap" id="${w}CropMedia"></div>
  <div class="crop-inputs">
    <button class="btn btn-ghost btn-sm" onclick="cropMark('${w}','start')">［ 设为起点</button>
    <button class="btn btn-ghost btn-sm" onclick="cropMark('${w}','end')">］ 设为终点</button>
    <label>起点 <input type="number" id="${w}CropStart" step="0.05" min="0" oninput="cropInput('${w}')"> 秒</label>
    <label>终点 <input type="number" id="${w}CropEnd" step="0.05" min="0" oninput="cropInput('${w}')"> 秒</label>
    <button class="btn btn-primary btn-sm" id="${w}CropAddBtn" onclick="cropAdd('${w}')">＋ 添加这一句</button>
    <button class="btn btn-blue btn-sm" onclick="cropPreview('${w}')">▶ 试听这段</button>
    <button class="btn btn-ghost btn-sm" onclick="cropClearCur('${w}')">清除当前</button>
  </div>
  <div class="hint">可直接输入秒数（精确到小数点后两位）；也可在播放器暂停到合适位置时点「设为起点 / 设为终点」取当前时间。</div>
  <div class="crop-rows" id="${w}CropRows"></div>
  <div class="row" style="margin-top:10px">
    <button class="btn btn-accent btn-sm" onclick="cropApply('${w}')">✅ 应用裁剪到练习</button>
    <button class="btn btn-ghost btn-sm" onclick="cropClose('${w}')">收起工作台</button>
  </div>`;
}
function cropInit(){ ['d','s'].forEach(w=>{ const el=document.getElementById(w+'Cropper'); if(el) el.innerHTML=cropHtml(w); renderCropSummary(w); }); }
function onFileChange(w){
  setDraft(w,[]);
  const st=CROP[w]; st.segs=[]; st.start=null; st.end=null; st.editIdx=-1; st.media=null;
  if(st.url&&st.ownUrl) URL.revokeObjectURL(st.url);
  st.url=null; st.ownUrl=false;
  document.getElementById(w+'Cropper').classList.add('hidden');
  renderCropSummary(w);
  if(document.getElementById(w+'File').files[0]) setAuto(w,'已选择新文件。请打开裁剪工作台，逐句标记起点和终点。');
}
function openCropper(w){
  const st=CROP[w];
  const file=document.getElementById(w+'File').files[0];
  let src=null, tag='audio', fromOld=false;
  if(file){ src=URL.createObjectURL(file); tag=file.type.startsWith('video/')?'video':'audio'; }
  else if(editingId&&(w==='d'?editingType==='dictation':editingType==='shadowing')){
    const item=findItem(editingId);
    if(item){
      src=mediaURL(item);
      const tp=(item.mediaBlob&&item.mediaBlob.type)||(typeof item.mediaDataURL==='string'?item.mediaDataURL.slice(0,24):'');
      tag=/video/.test(tp)?'video':'audio'; fromOld=true;
    }
  }
  if(!src){ setAuto(w,'请先选择音频或视频文件',true); return; }
  if(st.url&&st.ownUrl) URL.revokeObjectURL(st.url);
  st.url=src; st.ownUrl=!!file; st.file=file; st.duration=0;
  st.segs=JSON.parse(JSON.stringify(getDraft(w)||[]));
  st.start=null; st.end=null; st.editIdx=-1;
  const holder=document.getElementById(w+'CropMedia'); holder.innerHTML='';
  const el=document.createElement(tag);
  el.src=st.url; el.controls=true;
  el.addEventListener('loadedmetadata',()=>{ st.duration=el.duration||0; cropRender(w); });
  el.addEventListener('timeupdate',()=>cropRenderTime(w));
  holder.appendChild(el); st.media=el;
  document.getElementById(w+'Cropper').classList.remove('hidden');
  cropRender(w);
  setAuto(w,fromOld?'已载入当前练习的原音视频，可调整裁剪区间。':'工作台已打开：播放 → 标记起点/终点 → 试听 → 添加这一句。');
  document.getElementById(w+'Cropper').scrollIntoView({behavior:'smooth',block:'nearest'});
}
function cropRenderTime(w){
  const st=CROP[w], el=document.getElementById(w+'CropTime');
  if(el&&st.media) el.textContent=`当前 ${st.media.currentTime.toFixed(2)}s / ${(st.duration||st.media.duration||0).toFixed(2)}s`;
}
function cropRender(w){
  const st=CROP[w]; cropRenderTime(w);
  const a=document.getElementById(w+'CropStart'), b=document.getElementById(w+'CropEnd');
  if(a) a.value=st.start===null?'':st.start;
  if(b) b.value=st.end===null?'':st.end;
  const add=document.getElementById(w+'CropAddBtn');
  if(add) add.textContent=st.editIdx>=0?'更新这一句':'＋ 添加这一句';
  const rows=document.getElementById(w+'CropRows'); if(!rows) return;
  if(!st.segs.length){ rows.innerHTML='<div class="hint">还没有裁剪的句子，按上面的步骤逐句添加。</div>'; return; }
  const texts=cropTexts(w);
  rows.innerHTML=st.segs.map((sg,i)=>`<div class="crop-row ${i===st.editIdx?'edit':''}">
    <span class="idx">${i+1}</span>
    <span class="time">${sg.start.toFixed(2)}–${sg.end.toFixed(2)}s</span>
    <span class="txt">${escapeHtml(texts[i]||'（暂无对应文本）')}</span>
    <button class="btn btn-ghost btn-sm" onclick="cropPlaySeg('${w}',${i})">▶</button>
    <button class="btn btn-blue btn-sm" onclick="cropEditSeg('${w}',${i})">✎</button>
    <button class="btn btn-ghost btn-sm" onclick="cropMove('${w}',${i},-1)" ${i===0?'disabled':''}>↑</button>
    <button class="btn btn-ghost btn-sm" onclick="cropMove('${w}',${i},1)" ${i===st.segs.length-1?'disabled':''}>↓</button>
    <button class="btn btn-danger" onclick="cropRemove('${w}',${i})">删除</button>
  </div>`).join('');
}
function cropInput(w){
  const st=CROP[w];
  const a=document.getElementById(w+'CropStart').value, b=document.getElementById(w+'CropEnd').value;
  st.start=a===''?null:+a; st.end=b===''?null:+b;
  const add=document.getElementById(w+'CropAddBtn');
  if(add) add.textContent=st.editIdx>=0?'更新这一句':'＋ 添加这一句';
}
function cropMark(w,kind){
  const st=CROP[w]; if(!st.media) return;
  const t=+st.media.currentTime.toFixed(2); st[kind]=t;
  if(st.start!==null&&st.end!==null&&st.start>=st.end){
    if(kind==='start') st.end=+Math.min(st.duration||Infinity,t+0.1).toFixed(2);
    else st.start=+Math.max(0,t-0.1).toFixed(2);
  }
  cropRender(w);
}
function cropClearCur(w){ const st=CROP[w]; st.start=null; st.end=null; st.editIdx=-1; cropRender(w); }
function cropPreview(w){
  const st=CROP[w];
  if(st.start===null||st.end===null||st.end<=st.start){ setAuto(w,'请先设置有效的起点和终点（终点须大于起点）',true); return; }
  playRange(st.media,st.start,st.end);
}
function cropAdd(w){
  const st=CROP[w];
  if(st.start===null||st.end===null||st.end<=st.start){ setAuto(w,'起点/终点无效：请确认终点大于起点',true); return; }
  const seg={start:+st.start.toFixed(2),end:+st.end.toFixed(2)};
  if(st.editIdx>=0) st.segs[st.editIdx]=seg; else st.segs.push(seg);
  st.segs.sort((a,b)=>a.start-b.start);
  st.editIdx=-1; st.start=null; st.end=null;
  cropRender(w);
  setAuto(w,'✅ 已记录第 '+st.segs.length+' 句区间，可继续标记下一句。');
}
function cropRemove(w,i){ const st=CROP[w]; st.segs.splice(i,1); if(st.editIdx===i) st.editIdx=-1; cropRender(w); }
function cropEditSeg(w,i){
  const st=CROP[w]; st.start=st.segs[i].start; st.end=st.segs[i].end; st.editIdx=i; cropRender(w);
  setAuto(w,'第 '+(i+1)+' 句已载入，修改后点「更新这一句」。');
}
function cropPlaySeg(w,i){ const st=CROP[w]; playRange(st.media,st.segs[i].start,st.segs[i].end); }
function cropMove(w,i,d){
  const st=CROP[w], s=st.segs, j=i+d;
  if(j<0||j>=s.length) return;
  [s[i],s[j]]=[s[j],s[i]];
  if(st.editIdx===i) st.editIdx=j; else if(st.editIdx===j) st.editIdx=i;
  cropRender(w);
}
function cropApply(w){
  const st=CROP[w];
  setDraft(w,JSON.parse(JSON.stringify(st.segs)));
  renderCropSummary(w);
  document.getElementById(w+'Cropper').classList.add('hidden');
  const n=cropTexts(w).length;
  setAuto(w,'✅ 已应用 '+st.segs.length+' 句裁剪区间'+(n&&st.segs.length!==n?'（文本有 '+n+' 句，数量不一致时可继续补充）':'，与文本句数一致。'));
}
function cropClose(w){ document.getElementById(w+'Cropper').classList.add('hidden'); }
function renderCropSummary(w){
  const el=document.getElementById(w+'CropSummary'); if(!el) return;
  const segs=getDraft(w)||[];
  if(!segs.length){ el.classList.add('hidden'); el.innerHTML=''; return; }
  el.classList.remove('hidden');
  el.innerHTML='<b>已裁剪 '+segs.length+' 句：</b>'+segs.map((s,i)=>`${i+1}) ${s.start.toFixed(2)}–${s.end.toFixed(2)}s`).join('　')+
    `　<button class="btn btn-ghost btn-sm" onclick="openCropper('${w}')">重新裁剪</button>`+
    `　<button class="btn btn-ghost btn-sm" onclick="cropClear('${w}')">清除</button>`;
}
function cropClear(w){
  setDraft(w,[]); const st=CROP[w]; st.segs=[]; st.editIdx=-1; st.start=null; st.end=null;
  renderCropSummary(w); setAuto(w,'已清除裁剪区间，学生端将按句数均分音视频。');
}
