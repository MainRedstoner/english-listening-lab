/* ------------------------------------------------------------------
   teacher/exporter.js · 导出练习包
   把全部练习（含音视频 dataURL）打成一个 JSON 文件，交给学生导入。
   导入在 core/pkg.js。
   ------------------------------------------------------------------ */

/* ================= 练习包导出 / 导入 ================= */
async function exportPackage(){
  const items=window._saved.filter(x=>!x.sample);
  if(!items.length){ alert('还没有可导出的练习，请先创建并保存至少一项。'); return; }
  const out=[];
  for(const it of items){
    let dataURL=it.mediaDataURL||null;
    if(!dataURL&&it.mediaBlob){ try{ dataURL=await blobToDataURL(it.mediaBlob); }catch(e){} }
    if(!dataURL&&!it.mediaBlob&&liveMedia.has(it.id)){ try{ dataURL=await blobToDataURL(liveMedia.get(it.id)); }catch(e){} }
    out.push({
      id:it.id, type:it.type, title:it.title, content:it.content,
      segments:it.segments||[], sentences:it.sentences||[], createdAt:it.createdAt||Date.now(),
      mediaName:it.mediaName||'', mediaType:it.mediaType||'', mediaDataURL:dataURL
    });
  }
  const pkg={app:'english-listening-lab',version:1,exportedAt:new Date().toISOString(),items:out};
  const url=URL.createObjectURL(new Blob([JSON.stringify(pkg)],{type:'application/json'}));
  const a=document.createElement('a');
  a.href=url; a.download='英语听说练习包_'+new Date().toISOString().slice(0,10).replace(/-/g,'')+'.json';
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),3000);
  const withMedia=out.filter(x=>x.mediaDataURL).length;
  alert('已导出 '+out.length+' 项练习'+(withMedia?'（其中 '+withMedia+' 项含音视频）':'（未包含音视频）')+'。把文件复制到另一台电脑，点「导入练习包」选择它即可。');
}
