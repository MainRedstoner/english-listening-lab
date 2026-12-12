/* ------------------------------------------------------------------
   teacher/app.js · 备课页入口
   打开就恢复本机已保存的练习列表；裁剪工作台与备课表单在这里初始化。
   ------------------------------------------------------------------ */

/* 重新读本机练习并刷新列表（保存、删除之后调用） */
async function refresh(){
  await loadSaved();
  applyStorageNote();
  renderTeacherList();
}

function initTeacher(){
  /* 裁剪结果先存在内存里，保存练习时才写库 */
  if(!Array.isArray(window._draftSegments)) window._draftSegments=[];
  if(!Array.isArray(window._sDraftSegments)) window._sDraftSegments=[];
  cropInit();
  updateProsodyPreview();
  refresh();
}
initTeacher();
