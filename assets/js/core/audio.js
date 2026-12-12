/* ------------------------------------------------------------------
   audio.js · 音频解码
   文件 / Blob -> AudioBuffer，多声道下混为 16k 单声道（给音素模型用）。
   ------------------------------------------------------------------ */

function decodeAudioFile(file){
  return file.arrayBuffer().then(ab=>{
    const AC=window.AudioContext||window.webkitAudioContext;
    if(!AC) throw new Error('浏览器不支持音频解码');
    const ctx=new AC();
    return ctx.decodeAudioData(ab.slice(0)).then(b=>{ctx.close();return b;},e=>{ctx.close();throw e;});
  });
}
function audioToMono16k(audioBuf){
  let data;
  if(audioBuf.numberOfChannels>1){
    data=new Float32Array(audioBuf.length);
    for(let c=0;c<audioBuf.numberOfChannels;c++){ const d=audioBuf.getChannelData(c); for(let i=0;i<d.length;i++) data[i]+=d[i]/audioBuf.numberOfChannels; }
  }else data=audioBuf.getChannelData(0);
  const target=16000, ratio=audioBuf.sampleRate/target;
  const mono=new Float32Array(Math.max(1,Math.floor(data.length/ratio)));
  for(let i=0;i<mono.length;i++){
    const a=Math.floor(i*ratio), b=Math.min(data.length,Math.floor((i+1)*ratio));
    let s=0,c=0; for(let j=a;j<b;j++){ s+=data[j]; c++; }
    mono[i]=c?s/c:0;
  }
  return mono;
}
