/* ------------------------------------------------------------------
   voicescan.js · 录音声学特征
   纯本地：VAD、停顿、语速、语调、轻重、音节峰计数。不联网、不上传。
   ------------------------------------------------------------------ */

/* 录音质量提示：任何情况都会出分，质量差只是压低上限 */
const AUDIO_NOTE={
  no_audio:'没有录到音频',
  no_text:'这句练习还没有文本，请让老师补充',
  decode_failed:'录音解码失败，只能记 0 分',
  too_short:'录音太短，几乎没有可分析的内容',
  no_voiced:'没有检测到人声',
  clipped:'音量过载（爆音），分数上限被压低，请离麦克风远一点',
  low_snr:'背景噪音太大或声音过于平稳，分数上限被压低',
  quiet:'录音偏轻，建议靠近麦克风'
};
function paPct(a,p){
  if(!a||!a.length) return 0;
  const s=a.slice().sort((x,y)=>x-y);
  return s[Math.min(s.length-1,Math.max(0,Math.floor(s.length*p)))]||0;
}
/* 从学生录音中提取声学特征：停顿、轻重变化、语速、语调起伏。纯本地，不联网。
   只有"完全没法分析"才返回 ok:false，其余带 quality 标记继续算分。 */
function analyzeVoiceFeatures(audioBuf){
  if(!audioBuf||!audioBuf.length) return {ok:false,reason:'no_audio'};
  let data=null, sr=0;
  try{
    sr=audioBuf.sampleRate||0;
    const ch=audioBuf.numberOfChannels||1;
    data=new Float32Array(audioBuf.length);
    for(let c=0;c<ch;c++){ const d=audioBuf.getChannelData(c); for(let i=0;i<d.length;i++) data[i]+=d[i]/ch; }
  }catch(e){ return {ok:false,reason:'decode_failed'}; }
  if(!sr||!data||data.length<sr*0.3) return {ok:false,reason:'too_short'};
  let peakSample=0, clipped=0;
  for(let i=0;i<data.length;i++){ const v=Math.abs(data[i]); if(v>peakSample) peakSample=v; if(v>=0.99) clipped++; }
  const win=Math.max(1,Math.round(sr*0.025)), hop=Math.max(1,Math.round(sr*0.010));
  const rms=[];
  for(let i=0;i+win<=data.length;i+=hop){ let s=0; for(let j=0;j<win;j++){ const v=data[i+j]; s+=v*v; } rms.push(Math.sqrt(s/win)); }
  if(rms.length<12) return {ok:false,reason:'too_short'};
  const frameSec=hop/sr;
  const peak=Math.max.apply(null,rms);
  if(!(peak>0)) return {ok:false,reason:'no_voiced'};
  const s95=paPct(rms,0.95), noise=paPct(rms,0.1);
  const snr=peak/Math.max(noise,1e-6);
  /* 语音电平取 p95 而不是峰值：一个喷麦/咳嗽/敲桌的尖峰会把阈值整体抬高，
     把整句的弱读都当静音切掉，语速就会被算得飞快。绝对下限放到 0.002，
     否则录音偏轻时阈值由常量主导，同样会吃掉弱读。 */
  const thr=Math.max(s95*0.08,noise*2,0.002);
  const voiced=rms.map(v=>v>=thr);
  let first=-1,last=-1;
  for(let i=0;i<voiced.length;i++) if(voiced[i]){ if(first<0)first=i; last=i; }
  if(first<0) return {ok:false,reason:'no_voiced'};
  const spanDur=(last-first+1)*frameSec;
  const gaps=[]; let gs=-1;
  for(let i=first;i<=last;i++){
    if(!voiced[i]){ if(gs<0) gs=i; }
    else if(gs>=0){ gaps.push((i-gs)*frameSec); gs=-1; }
  }
  const ve=[]; for(let i=first;i<=last;i++) if(voiced[i]) ve.push(rms[i]);
  const sw=Math.max(1,Math.round(0.25/frameSec));
  const env=[];
  for(let i=first;i<=last;i++){ let s=0,n=0; for(let k=Math.max(first,i-sw);k<=Math.min(last,i+sw);k++){ s+=rms[k]; n++; } env.push(s/n); }
  /* 质量只影响分数上限，不影响"出不出分" */
  let quality='ok';
  if(spanDur<0.6) quality='short';
  else if(snr<1.8) quality='low_snr';
  else if(clipped/data.length>0.01) quality='clipped';
  else if(peakSample<0.02) quality='quiet';
  return {
    ok:true, reason:null, quality, frameSec, peakRms:peak, noiseRms:noise, snr,
    voicedDur:ve.length*frameSec, spanDur,
    gapCount:gaps.length, pauseCount:gaps.filter(d=>d>=0.25).length,
    cv:paAvg(ve)>0?paStd(ve)/paAvg(ve):0,
    envCv:paAvg(env)>0?paStd(env)/paAvg(env):0,
    profileSrc:{rms,voiced,first,last}
  };
}
/* 估算每个词的响度：按音节数把发声帧等分切片（没有强制对齐，只能当趋势看）。
   纯符号 token 不参与功能词/实词统计，返回 null 表示该词没有分到有效帧。 */
function wordEnergyProfile(feat,anno){
  if(!feat||!feat.ok||!anno||!anno.length) return null;
  const syl=anno.map(t=>syllableCount(t.raw));
  const S=syl.reduce((a,b)=>a+b,0);
  if(!S) return null;
  const {rms,voiced,first,last}=feat.profileSrc;
  const idx=[];
  for(let i=first;i<=last;i++) if(voiced[i]) idx.push(i);
  if(idx.length<S*1.5) return null;
  const seg=[]; let p=0;
  const per=Math.max(1,Math.round(idx.length/S));
  for(let s=0;s<S;s++){ let sum=0,n=0; for(let k=0;k<per&&p<idx.length;k++,p++){ sum+=rms[idx[p]]; n++; } seg.push(n?sum/n:0); }
  let q=0;
  return anno.map((t,i)=>{
    if(syl[i]<=0) return null;
    let s=0,n=0;
    for(let k=0;k<syl[i]&&q<seg.length;k++,q++){ s+=seg[q]; n++; }
    return n?s/n:null;
  });
}
/* 数音量包络上的音节峰（音节核近似），用来估覆盖度。没有强制对齐，只能当近似。
   参数用练习包里的真实朗读标过：30ms 平滑 / ±80ms 取局部最大 / 峰间 80ms / 35% 分位门限，
   对 8.7s 和 5.8s 两段实测音节数误差在 ±15% 内。 */
function countSyllablePeaks(feat){
  if(!feat||!feat.ok||!feat.profileSrc) return 0;
  const {rms,voiced,first,last}=feat.profileSrc;
  const fs=feat.frameSec;
  if(!fs) return 0;
  const w=Math.max(1,Math.round(0.03/fs));
  const env=[];
  for(let i=first;i<=last;i++){
    let s=0,n=0;
    for(let k=Math.max(first,i-w);k<=Math.min(last,i+w);k++){ s+=rms[k]; n++; }
    env.push(s/n);
  }
  if(env.length<3) return 0;
  const sorted=env.slice().sort((a,b)=>a-b);
  const mid=sorted[Math.floor(sorted.length*0.35)]||0;
  const span=Math.max(1,Math.round(0.08/fs));
  const minGap=Math.max(1,Math.round(0.08/fs));
  const peaks=[];
  for(let i=1;i<env.length-1;i++){
    if(!voiced[first+i]||env[i]<mid) continue;
    let isMax=true;
    for(let k=Math.max(0,i-span);k<=Math.min(env.length-1,i+span);k++) if(env[k]>env[i]){ isMax=false; break; }
    if(!isMax) continue;
    if(peaks.length&&i-peaks[peaks.length-1]<minGap){
      if(env[i]>env[peaks[peaks.length-1]]) peaks[peaks.length-1]=i;
      continue;
    }
    peaks.push(i);
  }
  return peaks.length;
}
