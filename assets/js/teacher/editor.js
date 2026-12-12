/* ------------------------------------------------------------------
   teacher/editor.js · 备课表单
   保存 / 编辑 / 取消 / 删除练习，渲染已保存列表，跟读文本的韵律标注预览。
   裁剪区间由 teacher/cropper.js 提供（window._draftSegments / _sDraftSegments）。
   ------------------------------------------------------------------ */

let editingId=null, editingType=null;

function draftLines(){ return document.getElementById('dText').value.split('\n').map(s=>s.trim()).filter(Boolean); }

/* ================= 老师：保存 / 编辑 / 删除 ================= */
async function saveDictation(){
  const title=document.getElementById('dTitle').value.trim();
  const content=document.getElementById('dText').value.trim();
  const file=document.getElementById('dFile').files[0];
  if(!title||!content){ alert('请填写标题和句子文本'); return; }
  const segments=window._draftSegments||[];
  let savedId;
  if(editingId&&editingType==='dictation'){
    const old=window._saved.find(x=>x.id===editingId);
    savedId=editingId;
    if(old){ await putItem({...old,title,content,segments,mediaBlob:file||old.mediaBlob}); if(file) urlCache.delete(old.id); }
    cancelEdit('d',true);
  }else{
    savedId='d'+Date.now();
    await putItem({id:savedId,type:'dictation',title,content,segments,mediaBlob:file||null,createdAt:Date.now()});
    document.getElementById('dTitle').value=''; document.getElementById('dText').value=''; document.getElementById('dFile').value='';
  }
  window._draftSegments=[]; document.getElementById('dCropper').classList.add('hidden'); renderCropSummary('d');
  await refresh();
  flashItem(savedId);
  const msg=file?('听写练习已保存，原音频已随练习保存'+(segments.length?'，含 '+segments.length+' 句裁剪区间':'（未裁剪，学生端将按句数均分播放）')):'听写练习已保存（未上传音频，学生端将用机器朗读）';
  alert(msg);
}
async function saveShadowing(){
  const title=document.getElementById('sTitle').value.trim();
  const content=document.getElementById('sText').value.trim();
  const file=document.getElementById('sFile').files[0];
  if(!title||!content){ alert('请填写标题和跟读文本'); return; }
  const sentences=splitIntoSentences(content);
  const segments=window._sDraftSegments||[];
  let savedId;
  if(editingId&&editingType==='shadowing'){
    const old=window._saved.find(x=>x.id===editingId);
    savedId=editingId;
    if(old){ await putItem({...old,title,content,sentences,segments,mediaBlob:file||old.mediaBlob}); if(file) urlCache.delete(old.id); }
    cancelEdit('s',true);
  }else{
    savedId='s'+Date.now();
    await putItem({id:savedId,type:'shadowing',title,content,sentences,segments,mediaBlob:file||null,createdAt:Date.now()});
    document.getElementById('sTitle').value=''; document.getElementById('sText').value=''; document.getElementById('sFile').value='';
    document.getElementById('sPreview').innerHTML='<span style="color:var(--muted);font-size:13px">韵律标注预览会显示在这里</span>';
  }
  window._sDraftSegments=[]; document.getElementById('sCropper').classList.add('hidden'); renderCropSummary('s');
  await refresh();
  flashItem(savedId);
  alert('跟读练习已保存（'+sentences.length+' 句'+(segments.length?'，含 '+segments.length+' 句裁剪区间':'，未裁剪则按句数均分播放')+'）');
}
function editItem(id){
  const it=allContent().find(x=>x.id===id);
  if(!it||it.sample) return;
  cancelEdit(it.type==='dictation'?'s':'d',true);
  editingId=id; editingType=it.type;
  if(it.type==='dictation'){
    document.getElementById('dTitle').value=it.title;
    document.getElementById('dText').value=it.content;
    document.getElementById('dFile').value='';
    window._draftSegments=JSON.parse(JSON.stringify(it.segments||[]));
    renderCropSummary('d');
    document.getElementById('dSaveBtn').textContent='保存修改';
    document.getElementById('dCancelBtn').classList.remove('hidden');
    document.getElementById('dTitle').scrollIntoView({behavior:'smooth',block:'center'});
  }else{
    document.getElementById('sTitle').value=it.title;
    document.getElementById('sText').value=it.content;
    document.getElementById('sFile').value='';
    window._sDraftSegments=JSON.parse(JSON.stringify(it.segments||[]));
    renderCropSummary('s');
    document.getElementById('sSaveBtn').textContent='保存修改';
    document.getElementById('sCancelBtn').classList.remove('hidden');
    updateProsodyPreview();
    document.getElementById('sTitle').scrollIntoView({behavior:'smooth',block:'center'});
  }
}
function cancelEdit(type,silent){
  if(!silent&&editingId&&!confirm('放弃当前修改？')) return;
  editingId=null; editingType=null;
  if(!type||type==='d'){
    document.getElementById('dTitle').value=''; document.getElementById('dText').value=''; document.getElementById('dFile').value='';
    document.getElementById('dSaveBtn').textContent='保存听写练习'; document.getElementById('dCancelBtn').classList.add('hidden');
    window._draftSegments=[]; document.getElementById('dCropper').classList.add('hidden'); renderCropSummary('d');
  }
  if(!type||type==='s'){
    document.getElementById('sTitle').value=''; document.getElementById('sText').value=''; document.getElementById('sFile').value='';
    document.getElementById('sSaveBtn').textContent='保存跟读练习'; document.getElementById('sCancelBtn').classList.add('hidden');
    window._sDraftSegments=[]; document.getElementById('sCropper').classList.add('hidden'); renderCropSummary('s');
  }
}
async function removeItem(id){ if(confirm('确定删除这项练习吗？')){ await deleteItem(id); urlCache.delete(id); await refresh(); } }

function renderTeacherList(){
  const list=document.getElementById('teacherList');
  const items=[...SAMPLES,...window._saved].sort((a,b)=>(b.createdAt||0)-(a.createdAt||0));
  document.getElementById('itemCount').textContent='（共 '+items.length+' 项）';
  if(!items.length){ list.innerHTML='<div class="empty">还没有练习，先在上方创建吧。</div>'; return; }
  list.innerHTML=items.map(it=>{
    const isD=it.type==='dictation';
    const extra=it.segments&&it.segments.length?`<span class="pill" style="color:#0f766e;background:#ccfbf1">${it.segments.length} 句音视频</span>`:'';
    const preview=`<a class="btn btn-ghost btn-sm" href="index.html?select=${encodeURIComponent(it.id)}">预览</a>`;
    return `<div class="item" data-id="${escapeHtml(it.id)}">
      <div class="meta">
        <div class="t"><span class="tag ${isD?'tag-d':'tag-s'}">${isD?'听写':'跟读'}</span>${escapeHtml(it.title)}${it.sample?'<span class="pill">示例</span>':''}${extra}</div>
        <div class="p">${escapeHtml(it.content.replace(/\{\{|\}\}/g,'').replace(/\n/g,' / '))}</div>
      </div>
      <div class="acts">
        ${preview}${it.sample?'':`<button class="btn btn-blue btn-sm" onclick="editItem('${it.id}')">编辑</button><button class="btn btn-danger" onclick="removeItem('${it.id}')">删除</button>`}
      </div>
    </div>`;
  }).join('');
}
/* 保存后在列表里把刚存的那一项闪一下，省得老师自己找 */
function flashItem(id){
  const el=document.querySelector('#teacherList .item[data-id="'+String(id).replace(/"/g,'\\"')+'"]');
  if(!el) return;
  el.classList.add('flash');
  el.scrollIntoView({behavior:'smooth',block:'center'});
  setTimeout(()=>el.classList.remove('flash'),1800);
}

function updateProsodyPreview(){
  const el=document.getElementById('sPreview');
  const v=document.getElementById('sText').value.trim();
  el.innerHTML=v?renderAnnotated(v):'<span style="color:var(--muted);font-size:13px">韵律标注预览会显示在这里</span>';
}
