/* ------------------------------------------------------------------
   teacher/asr.js · 从音视频生成文本（自动转写）
   只在备课时用：本地 Whisper（transformers.js，Xenova/whisper-tiny.en），
   首次联网下载并缓存在浏览器，之后可离线。学生端不调用识别服务。
   ------------------------------------------------------------------ */

/* ================= 自动转写 ================= */
let transcriber=null, transcriberPromise=null, transcriberState='idle', transcriberProgress='';
const TRANSFORMERS_CDNS=['https://cdn.jsdelivr.net/npm/@xenova/transformers@2.17.2','https://unpkg.com/@xenova/transformers@2.17.2'];

async function getTranscriber(which,report){
  if(transcriber) return transcriber;
  if(transcriberPromise) return transcriberPromise;
  const say=(msg,err)=>{ if(typeof report==='function') report(msg,err); else if(which) setAuto(which,msg,err); };
  transcriberState='loading';
  transcriberPromise=(async()=>{
    say('正在加载本地识别组件…');
    let mod=null,lastErr=null;
    for(const url of TRANSFORMERS_CDNS){ try{ mod=await import(/* @vite-ignore */ url); break; }catch(e){ lastErr=e; } }
    if(!mod) throw lastErr||new Error('无法加载本地识别组件');
    mod.env.allowLocalModels=false; mod.env.useBrowserCache=true;
    const options={progress_callback:p=>{
      if(p.status==='progress'&&typeof p.progress==='number') say('模型下载 '+Math.round(p.progress)+'%');
      else if(p.status==='done') say('模型就绪，正在识别…');
    }};
    say('正在下载语音模型（首次约需几十秒）…');
    let pipe=null;
    try{ mod.env.remoteHost='https://hf-mirror.com'; pipe=await mod.pipeline('automatic-speech-recognition','Xenova/whisper-tiny.en',options); }
    catch(e){ mod.env.remoteHost='https://huggingface.co'; pipe=await mod.pipeline('automatic-speech-recognition','Xenova/whisper-tiny.en',options); }
    transcriber=pipe; transcriberState='ready'; return pipe;
  })().catch(e=>{ transcriberState='error'; throw e; });
  return transcriberPromise;
}

async function transcribeAudioBuffer(audioBuf,report){
  const mono=audioToMono16k(audioBuf);
  const pipe=await getTranscriber(null,report);
  if(typeof report==='function') report('正在识别，请稍候…');
  const out=await pipe(mono,{chunk_length_s:30,stride_length_s:5});
  const text=(typeof out==='string'?out:(out.text||'')).trim();
  if(!text) throw new Error('没有识别到语音，请靠近麦克风、清晰朗读后再试');
  return text;
}
async function transcribeAudio(file,which,onText){
  const audioBuf=await decodeAudioFile(file);
  const text=await transcribeAudioBuffer(audioBuf,(msg,err)=>setAuto(which,msg,err));
  onText(text);
  setAuto(which,'✅ 文本已生成，请检查并修改后保存。');
}
async function autoTranscribe(which){
  const file=document.getElementById(which+'File').files[0];
  if(!file){ setAuto(which,'请先选择音频或视频文件',true); return; }
  const btn=document.getElementById(which+'AutoBtn'); btn.disabled=true;
  try{ await transcribeAudio(file,which,text=>{ document.getElementById(which+'Text').value=text; if(which==='s') updateProsodyPreview(); }); }
  catch(e){
    const isVideo=file.type.startsWith('video/');
    setAuto(which,'生成失败：'+(isVideo?'视频文件无法直接解码，请导出同内容的音频（mp3/wav）后重试；或手动粘贴文本。':e.message+'（自动转写需要联网加载模型，也可直接手动输入文本）'),true);
  }
  finally{ btn.disabled=false; }
}
