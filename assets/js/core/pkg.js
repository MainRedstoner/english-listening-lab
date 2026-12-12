/* ------------------------------------------------------------------
   pkg.js · 练习包导入
   练习包 = 老师导出的 JSON（app:'english-listening-lab'），含文本、裁剪区间、
   音视频 dataURL。学生导入后写进本地存储，与老师端共用同一份数据。
   导出在 teacher/exporter.js。
   ------------------------------------------------------------------ */

async function importPackage(input){
  const file=input.files&&input.files[0]; input.value='';
  if(!file) return;
  try{
    const text=await file.text();
    const pkg=JSON.parse(text);
    if(!pkg||pkg.app!=='english-listening-lab'||!Array.isArray(pkg.items)) throw new Error('这不是本工具导出的练习包');
    const existing=new Set(window._saved.map(x=>x.id));
    let added=0, updated=0, withMedia=0;
    const ids=[];
    for(const raw of pkg.items){
      if(!raw||!raw.id||!raw.type) continue;
      const item={
        id:String(raw.id), type:raw.type==='dictation'?'dictation':'shadowing',
        title:String(raw.title||'未命名练习'), content:String(raw.content||''),
        segments:Array.isArray(raw.segments)?raw.segments:[], sentences:Array.isArray(raw.sentences)?raw.sentences:[],
        createdAt:raw.createdAt||Date.now(), mediaName:raw.mediaName||'', mediaType:raw.mediaType||'',
        mediaDataURL:raw.mediaDataURL||null, mediaBlob:null, sample:false
      };
      if(item.mediaDataURL) withMedia++;
      await putItem(item);
      ids.push(item.id);
      if(existing.has(item.id)) updated++; else added++;
    }
    if(!ids.length) throw new Error('练习包里没有可用的练习');
    await refresh();
    alert('导入完成：新增 '+added+' 项，更新 '+updated+' 项'+(withMedia?'（含 '+withMedia+' 项音视频）':'')+'。');
    /* 练习页会接住这个回调，直接把刚导入的练习选中 */
    if(typeof afterImport==='function') afterImport(ids);
  }catch(e){ alert('导入失败：'+e.message); }
}
