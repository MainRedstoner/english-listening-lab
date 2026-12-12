/* ------------------------------------------------------------------
   score.js · 跟读评分
   节奏 40%（停顿 30 / 语速 25 / 语调 20 / 轻重 25）+ 发音与内容 60%，
   再乘完整度门 c(2-c) 与停顿门。任何录音都会出分，质量差只压低上限。
   ------------------------------------------------------------------ */

const SHADOW_CAP={ok:100,quiet:100,clipped:60,low_snr:35,short:30,none:0};
function zeroScore(reason,totalSyl){
  return {
    pct:0, gate:0, coverage:0, peaks:0, totalSyl:Math.max(0,totalSyl||0), peakBase:Math.max(0,totalSyl||0),
    quality:'none', capped:true, zero:true, refEstimated:true, content:null,
    dims:{pauses:0,speed:0,intonation:0,stress:0}, fluency:0,
    info:{pauseCount:0,rateRatio:0,voicedDur:0,cov:null},
    notes:[(AUDIO_NOTE[reason]||'这次录音不可用')+'，本次只能记 0 分。']
  };
}
function scoreShadow(targetText,audioBuf,refVoiced,refPeaks,refEstimated,refPauses,refFcr,content){
  const anno=annotateProsody(targetText);
  const totalSyl=anno.reduce((a,t)=>a+syllableCount(t.raw),0);
  if(!totalSyl) return zeroScore('no_text',0);
  const feat=audioBuf?analyzeVoiceFeatures(audioBuf):{ok:false,reason:'no_audio'};
  if(!feat.ok) return zeroScore(feat.reason,totalSyl);
  /* refVoiced / refPeaks 都是老师原音里实测的（同一套 VAD 和音节峰算法），
     所以"和原音同速、同样读满"就是 1.0，不用猜素材特性。 */
  const rateRatio=refEstimated?1:feat.voicedDur/Math.max(0.3,refVoiced);

  /* 停顿与意群 30：允许次数取三者最大——至少 2 次（学生要换气）、
     每 10 个音节 1 次（正常意群节奏）、范读次数 +1。范读一口气读完不代表学生不能停。
     超出后线性扣到 0，另外还会触发下面的停顿门。 */
  const pauseBase=(!refEstimated&&refPauses!=null)?refPauses:Math.ceil(totalSyl/10);
  const expectPause=Math.max(2,Math.ceil(totalSyl/10),pauseBase);
  const pauseOver=Math.max(0,feat.pauseCount-expectPause);
  const pauses=pauseOver<=0?30:30*paClamp(1-pauseOver/Math.max(1,expectPause),0,1);

  /* 语速 25：只比发声时长，停顿交给上一项，避免同一个毛病扣两次。
     没有可信的参考时长时按中性计（60%），别把估算误差当成"读太快/太慢"。 */
  const speed=refEstimated?15
    :25*(0.4+0.6*paClamp(1-Math.abs(Math.log(paClamp(rateRatio,0.25,4)))/1.0,0,1));

  /* 语调 20 */
  const intonation=20*(0.4+0.6*paClamp((feat.envCv-0.06)/0.4,0,1));

  /* 轻重对比 25：句子重音看整体强弱变化；功能词相对响度只能当弱约束
     （等分切片没有强制对齐，实测范读的 fe/ce 落在 0.84~1.18，区分度有限） */
  const dyn=paClamp((feat.cv-0.12)/0.45,0,1);
  const profile=wordEnergyProfile(feat,anno);
  let funcContRatio=null;
  if(profile){
    const fi=[],ci=[];
    anno.forEach((t,i)=>{ if(profile[i]==null) return; (t.type==='weak'?fi:ci).push(profile[i]); });
    const fe=paAvg(fi),ce=paAvg(ci);
    funcContRatio=ce>0?fe/ce:null;
  }
  let stress=25*(0.55+0.45*dyn);
  /* 功能词"太响"的判定也相对范读：范读自己就偏响的素材不该扣学生的分 */
  const fcrLimit=(refFcr!=null&&refFcr>0)?Math.max(1.12,refFcr*1.05):1.25;
  if(funcContRatio!=null&&funcContRatio>fcrLimit) stress*=paClamp(1-(funcContRatio-fcrLimit)*1.2,0.6,1);

  /* 完整度门：c = 音节峰数 / 参考的峰数（没有参考时才退回文本音节数），
     门 = c(2−c)；c>1 说明多读/重复，只轻罚 */
  const peaks=countSyllablePeaks(feat);
  const peakBase=(!refEstimated&&refPeaks>0)?refPeaks:Math.max(1,totalSyl);
  const coverage=paClamp(peaks/peakBase,0,2);
  let cEff=coverage;
  /* 说了足够久、只是峰数不够：多半是快读并峰，不按漏读处理（要有可信参考才算） */
  if(!refEstimated&&coverage>=0.4&&coverage<0.9&&rateRatio>=0.95) cEff=Math.max(coverage,0.85);
  /* c>1 只轻罚，并留 15% 死区吸收音节峰计数的误差（实测 ±15%） */
  const gate=cEff<=1?paClamp(cEff*(2-cEff),0,1):paClamp(2.15-cEff,0.85,1);

  const fluency=paClamp(pauses+speed+intonation+stress,0,100);
  /* 有内容分：0.6 内容 + 0.4 节奏；识别模型没就绪时只能看节奏 */
  const base=(content!=null)?(0.6*content.score+0.4*fluency):fluency;
  /* 停顿门：允许次数 1.5 倍以内不额外罚，超过后按比例压，最低 0.7。
     这样"多停一两次"只影响停顿那一项的 30 分，"一卡一卡"才会明显掉档。 */
  const pauseRatio=feat.pauseCount/Math.max(1,expectPause);
  const pauseGate=pauseRatio<=1.5?1:paClamp(1.5/pauseRatio,0.7,1);
  const raw=Math.round(paClamp(base*gate*pauseGate,0,100));
  const cap=SHADOW_CAP[feat.quality]||100;
  const pct=Math.min(raw,cap);

  const notes=[];
  if(AUDIO_NOTE[feat.quality]) notes.push(AUDIO_NOTE[feat.quality]);
  if(refEstimated) notes.push('没有可用的原音参考，语速项按中性计，仅供参考。');
  if(feat.pauseCount>expectPause){
    notes.push((feat.pauseCount>expectPause*2?'停顿太多':'停顿略多')+'（'+feat.pauseCount+' 处，参考 '+pauseBase+' 处），注意意群的连贯。');
  }
  if(!refEstimated&&coverage>=0.75){
    if(rateRatio>1.7) notes.push('语速明显慢于参考，试着跟上节奏。');
    else if(rateRatio<0.6) notes.push('语速明显快于参考，放慢并读清楚每个音。');
  }
  if(intonation<12) notes.push('语调偏平，注意句子的升降起伏。');
  if(funcContRatio!=null&&funcContRatio>fcrLimit) notes.push('功能词（冠词/介词/助动词）读得太重，要轻而短。');
  if(coverage<0.75) notes.push('音节峰只有参考的 '+Math.round(coverage*100)+'%（'+peaks+'/'+peakBase+'），可能是漏读，也可能是连读吞音或麦克风没收到轻声。');
  if(content!=null){
    const ok=content.okWords, tot=content.words;
    if(content.frac<0.5) notes.push('实词只读对 '+ok+'/'+tot+' 个，可能有整句读错、读漏，或者读成了别的内容。');
    else if(content.frac<0.9) notes.push('实词读对 '+ok+'/'+tot+' 个，问题主要在：'+content.weakWords.slice(0,3).join(' / ')+'。');
    else if(content.weakWords.length) notes.push('个别词没读准：'+content.weakWords.slice(0,3).join(' / ')+'（'+content.worst.slice(0,2).join('，')+'）。');
  }else if(phoneModelState!=='ready'){
    notes.push('发音核对模型还没准备好，本句只评节奏。');
  }
  if(pct<raw) notes.push('本次分数受录音质量限制（上限 '+cap+' 分），改善录音后重测会更准。');
  if(!notes.length) notes.push('内容、停顿、语速、语调、轻重都跟得上范读，保持这个状态。');

  return {
    pct, gate, coverage, peaks, totalSyl, peakBase,
    quality:feat.quality, capped:pct<raw, zero:false, refEstimated,
    content:content==null?null:content.score,
    dims:{pauses:Math.round(pauses),speed:Math.round(speed),intonation:Math.round(intonation),stress:Math.round(stress)},
    fluency:Math.round(fluency),
    info:{pauseCount:feat.pauseCount,rateRatio:+rateRatio.toFixed(2),voicedDur:+feat.voicedDur.toFixed(1),cov:content==null?null:+content.frac.toFixed(2)},
    notes
  };
}
function describeStats(stats){
  if(!stats) return '';
  if(stats.zero) return '本次 0 分 · '+(stats.notes[0]||'没有可分析的内容');
  return (stats.content!=null?'实词读对 '+Math.round(stats.info.cov*100)+'% · 节奏 '+stats.fluency:'节奏 '+stats.fluency+'（发音未核对）')
    +'　｜　音节峰 '+stats.peaks+'/'+stats.peakBase
    +' · 停顿 '+stats.info.pauseCount+' 处 · 语速'+(stats.refEstimated?' 无参考':'为参考的 '+Math.round(stats.info.rateRatio*100)+'%')
    +' · 完整度门 ×'+stats.gate.toFixed(2)
    +(stats.capped?' · 受录音质量限制':'');
}
function renderDims(cfg,stats){
  const el=cfg.dims?document.getElementById(cfg.dims):null;
  if(!el) return;
  if(!stats){ el.innerHTML=''; return; }
  const rows=[
    ['停顿与意群',stats.dims.pauses,30,'var(--primary)'],
    ['语速',stats.dims.speed,25,'#0d9488'],
    ['语调',stats.dims.intonation,20,'#7c3aed'],
    ['轻重对比',stats.dims.stress,25,'#d97706']
  ];
  el.innerHTML=(stats.content!=null
      ?`<div class="dim-row"><b>发音准确</b><div class="dim-track"><div class="dim-fill" style="width:${paClamp(stats.info.cov*100,0,100)}%;background:#e11d48"></div></div><span class="dim-val">${Math.round(stats.info.cov*100)}%</span></div>`
      :'')
    +rows.map(([n,v,m,c])=>`<div class="dim-row"><b>${n}</b><div class="dim-track"><div class="dim-fill" style="width:${paClamp(v/m*100,0,100)}%;background:${c}"></div></div><span class="dim-val">${v}/${m}</span></div>`).join('')
    +`<div class="dim-row"><b>完整度</b><div class="dim-track"><div class="dim-fill" style="width:${paClamp(stats.gate*100,0,100)}%;background:#64748b"></div></div><span class="dim-val">×${stats.gate.toFixed(2)}</span></div>`
    +`<div class="dim-notes ${stats.pct>=85?'ok':''}">${stats.notes.map(n=>'· '+escapeHtml(n)).join('<br>')}</div>`;
}
