/* ------------------------------------------------------------------
   student/refaudio.js · 参考音频分析
   用同一套 VAD 把老师原音量一遍，得到每句的真实发声时长、音节峰数、
   停顿次数、功能词/实词响度比，作为学生评分的基准。
   ------------------------------------------------------------------ */

/* ============ 参考音频分析：用同一套 VAD 把老师原音量一遍 ============
   以前用"片段时长 × 0.73"估参考发声时长，但不同素材差别很大
   （BBC 音频约 0.73，高考 A 卷这种带停顿的教学视频只有 0.50~0.82），
   估高了就会把所有学生判成"读太快"。这里直接测。 */
const refCache=new Map();
async function getRefAnalysis(item){
  if(!item||item.sample) return null;
  if(refCache.has(item.id)) return refCache.get(item.id);
  let out=null;
  try{
    const url=mediaURL(item);
    if(url){
      const ab=await (await fetch(url)).arrayBuffer();
      /* 太大的媒体文件不解码，避免低配机器卡住（此时语速按中性计） */
      if(ab.byteLength<=80*1048576){
        const AC=window.AudioContext||window.webkitAudioContext;
        if(AC){
          const ctx=new AC();
          let buf=null;
          try{ buf=await ctx.decodeAudioData(ab); }finally{ try{ ctx.close(); }catch(e){} }
          const feat=buf?analyzeVoiceFeatures(buf):null;
          buf=null;
          if(feat&&feat.ok){
            const {rms,voiced,first,last}=feat.profileSrc, fs=feat.frameSec;
            const stored=Array.isArray(item.segments)?item.segments:[];
            const segDur=[], segPeaks=[], segPauses=[], segFcr=[];
            const refSents=(item.sentences&&item.sentences.length)?item.sentences
              :String(item.content||'').split('\n').map(x=>x.trim()).filter(Boolean);
            stored.forEach((s,si)=>{
              const i0=Math.max(0,Math.floor(s.start/fs)), i1=Math.min(rms.length,Math.ceil(s.end/fs));
              if(i1<=i0){ segDur.push(0); segPeaks.push(0); segPauses.push(0); segFcr.push(null); return; }
              /* 切片后重新定阈值：跟学生单独录这一句时的口径完全一致，
                 否则整段文件的 p95 会把参考发声时长和峰数都算偏。 */
              const seg=rms.slice(i0,i1);
              const thr=Math.max(paPct(seg,0.95)*0.08,paPct(seg,0.10)*2,0.002);
              const mask=seg.map(v=>v>=thr);
              segDur.push(mask.filter(Boolean).length*fs);
              let f0=-1,f1=-1;
              for(let k=0;k<mask.length;k++) if(mask[k]){ if(f0<0) f0=k; f1=k; }
              segPeaks.push(f0<0?0:countSyllablePeaks({ok:true,frameSec:fs,profileSrc:{rms:seg,voiced:mask,first:f0,last:f1}}));
              /* 范读自己的停顿次数，用来当"该停几次"的基准 */
              let pauses=0, gs=-1;
              for(let k=Math.max(0,f0);f0>=0&&k<=f1;k++){
                if(!mask[k]){ if(gs<0) gs=k; }
                else if(gs>=0){ if((k-gs)*fs>=0.25) pauses++; gs=-1; }
              }
              segPauses.push(pauses);
              /* 范读自己的"功能词/实词"响度比，用来当轻重对比的基准 */
              let fcr=null;
              if(f0>=0&&refSents[si]){
                const anno=annotateProsody(refSents[si]);
                const prof=wordEnergyProfile({ok:true,profileSrc:{rms:seg,voiced:mask,first:f0,last:f1}},anno);
                if(prof){
                  const fi=[],ci=[];
                  anno.forEach((t,ii)=>{ if(prof[ii]==null) return; (t.type==='weak'?fi:ci).push(prof[ii]); });
                  const fe=paAvg(fi),ce=paAvg(ci);
                  if(ce>0) fcr=fe/ce;
                }
              }
              segFcr.push(fcr);
            });
            const whole=voiced.slice(first,last+1).filter(Boolean).length*fs;
            const total=stored.length?segDur.reduce((a,b)=>a+b,0):whole;
            const totalPeaks=stored.length?segPeaks.reduce((a,b)=>a+b,0):countSyllablePeaks(feat);
            const totalPauses=stored.length?segPauses.reduce((a,b)=>a+b,0):feat.pauseCount;
            out={frameSec:fs, segDur, segPeaks, segPauses, segFcr, total:+total.toFixed(2), totalPeaks, totalPauses};
          }
        }
      }
    }
  }catch(e){ out=null; }
  refCache.set(item.id,out);
  return out;
}
