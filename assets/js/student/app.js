/* ------------------------------------------------------------------
   student/app.js · 练习页入口
   1) 载入本机已保存的练习   2) 填充练习下拉   3) 支持 index.html?select=<id>
   这一页只负责「用」练习：听写、跟读、导入练习包。备课在 teacher.html。
   ------------------------------------------------------------------ */

/* 发音核对模型的状态提示（#sModelHint 只在本页存在） */
function renderModelHint(){
  const el=document.getElementById('sModelHint');
  if(!el) return;
  if(phoneModelState==='ready'){ el.textContent='✅ 发音核对已就绪（音素模型已缓存，离线可用）'; el.className='hint ok'; }
  else if(phoneModelState==='loading'){ el.textContent='⏳ 正在准备发音核对模型'+(phoneModelProgress?'：'+phoneModelProgress:'')+'（首次约 29MB，只需下载一次）'; el.className='hint'; }
  else if(phoneModelState==='error'){ el.textContent='⚠️ 发音核对模型加载失败，本页只评节奏'; el.className='hint err'; }
  else el.textContent='';
}

/* 练习下拉：内置示例 + 本机已保存（保持当前选择） */
function fillSelects(){
  const ds=SAMPLES.concat(window._saved).filter(x=>x.type==='dictation');
  const ss=SAMPLES.concat(window._saved).filter(x=>x.type==='shadowing');
  const dSel=document.getElementById('dSelect'), sSel=document.getElementById('sSelect');
  const dPrev=dSel.value, sPrev=sSel.value;
  dSel.innerHTML=ds.length?ds.map(x=>`<option value="${x.id}">${escapeHtml(x.title)}${x.sample?'（示例）':''}</option>`).join(''):'<option value="">暂无听写练习</option>';
  sSel.innerHTML=ss.length?ss.map(x=>`<option value="${x.id}">${escapeHtml(x.title)}${x.sample?'（示例）':''}</option>`).join('') :'<option value="">暂无跟读练习</option>';
  if(dPrev&&ds.some(x=>x.id===dPrev)) dSel.value=dPrev;
  if(sPrev&&ss.some(x=>x.id===sPrev)) sSel.value=sPrev;
}

/* 听写 / 跟读 面板切换。
   跟读面板第一次打开时才初始化：它会预先分析原音，还会下载约 29MB 音素模型，
   只练听写的同学不必为它付流量。 */
let shadowTabLoaded=false;
function switchTab(t){
  const d=t!=='s';
  document.getElementById('panelD').classList.toggle('hidden',!d);
  document.getElementById('panelS').classList.toggle('hidden',d);
  document.getElementById('tabD').classList.toggle('active',d);
  document.getElementById('tabS').classList.toggle('active',!d);
  if(!d&&!shadowTabLoaded){
    shadowTabLoaded=true;
    loadShadowing();
  }
}

/* 练习区顶部的提示条：
   - 一条练习都没有时显示导入引导
   - 导入成功后显示一条绿色的回执，几秒后自动收起 */
const EMPTY_TIP_HTML='👋 还没有练习？找老师要练习包（<code>.json</code>），点右上角「📥 导入练习包」导进来；也可以先选下面的「示例」练一下。';
let tipTimer=null;

function updateEmptyTip(){
  const el=document.getElementById('emptyTip');
  if(!el) return;
  if(tipTimer){ clearTimeout(tipTimer); tipTimer=null; }
  if(window._saved.length>0){ el.classList.add('hidden'); return; }
  el.classList.remove('hidden','ok');
  el.innerHTML=EMPTY_TIP_HTML;
}

function flashTip(msg){
  const el=document.getElementById('emptyTip');
  if(!el) return;
  if(tipTimer) clearTimeout(tipTimer);
  el.classList.remove('hidden');
  el.classList.add('ok');
  el.textContent=msg;
  tipTimer=setTimeout(()=>{
    tipTimer=null;
    if(window._saved.length>0) el.classList.add('hidden');
    else updateEmptyTip();
  },9000);
}

/* 导入练习包后自动选中刚导入的第一项（由 core/pkg.js 回调） */
function afterImport(ids){
  if(!ids||!ids.length) return;
  const first=findItem(ids[0]);
  if(!first) return;
  if(first.type==='dictation'){
    selectOption('dSelect',first.id);
    switchTab('d');
    loadDictation();
    flashTip('✅ 已导入 '+ids.length+' 项，已切到「听写」：'+first.title);
  }else{
    selectOption('sSelect',first.id);
    const already=shadowTabLoaded;
    switchTab('s');
    if(already) loadShadowing();
    flashTip('✅ 已导入 '+ids.length+' 项，已切到「跟读」：'+first.title);
  }
}

/* index.html?select=<id>：备课页列表里的「预览」按钮用的就是这个 */
function applyDeepLink(){
  let want=null;
  try{ want=new URLSearchParams(location.search).get('select'); }catch(e){ return false; }
  if(!want) return false;
  const item=findItem(want);
  if(!item) return false;
  if(item.type==='dictation'){
    if(!selectOption('dSelect',want)) return false;
    switchTab('d');
    loadDictation();
    return true;
  }
  if(!selectOption('sSelect',want)) return false;
  const already=shadowTabLoaded;
  switchTab('s');
  if(already) loadShadowing();
  return true;
}

/* 重新读本机练习（导入、删除后调用） */
async function refresh(){
  await loadSaved();
  applyStorageNote();
  fillSelects();
  updateEmptyTip();
}

async function initPractice(){
  await loadSaved();
  applyStorageNote();
  fillSelects();
  updateEmptyTip();
  if(!applyDeepLink()) loadDictation();
}
initPractice();
