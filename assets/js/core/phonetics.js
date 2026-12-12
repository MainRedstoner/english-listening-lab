/* ------------------------------------------------------------------
   phonetics.js · 音素级发音核对（GOP）
   范读文本 --(CMU 词典)--> 音素序列；学生录音 --(本地音素模型)--> 逐帧后验；
   CTC 强制对齐后逐音素算 GOP。模型与词典都在本地缓存，录音不出设备。
   依赖：data/cmudict.js（词典 blob）、core/audio.js（16k 单声道）
   ------------------------------------------------------------------ */

/* ================= 音素级发音核对（GOP） =================
   模型：lexide-pronunciation-small（多语种 IPA 音素 CTC，int8 约 29MB）。
   做法：把范读文本经 CMU 词典转成音素序列 → 对学生录音的逐帧音素后验做 CTC 强制对齐
        → 每个音素取"落在它上面的那些帧的平均 log 概率"，就是 GOP。
   和老师录像的音质无关（不跟参考音轨比），但能发现"只错了一个音"。
*/
const ORT_ESM='https://cdn.jsdelivr.net/npm/onnxruntime-web@1.18.0/dist/esm/ort.min.js';
const ORT_WASM='https://cdn.jsdelivr.net/npm/onnxruntime-web@1.18.0/dist/';
const PHONE_MODEL_URLS=[
  'https://hf-mirror.com/anchpop/lexide-pronunciation-small/resolve/main/onnx/model.int8.onnx',
  'https://huggingface.co/anchpop/lexide-pronunciation-small/resolve/main/onnx/model.int8.onnx'
];
/* 模型自带的音素表（246 个），顺序必须和输出维度一致 */
const PHONE_LABELS=('<pad> <unk> a aɪ aʊ aː aː̃ b bʱ bʲ bː c d dz dzː dʑ dʑː dʒ dʒʱ dʒʲ dʒː dʲ dʲː dː dˤ dˤː d̪ d̪ʱ d̪ː e eɪ eː eː̃ f fʲ fː h hː i iə iː iː̃ i̥ j jː k kʰ kʲ kʲː kː k͈ l lː l̩ m mʲ mː n nʲ nː n̩ o oʊ oː oː̃ p pf pʰ pʲ pʲː pː p͈ q qː r rʲ rː r̝ r̝̊ r̩ s sʲ sʲː sː s̪ s̪ː s͈ t ts tsʰ tsː tɕ tɕʰ tɕː tɕ͈ tʃ tʃʰ tʃʲ tʃʲː tʃː tʰ tʲ tʲː tː t̪ t̪ʰ t̪ː t͈ u uə uː uː̃ v vʲ vː w wː x xː y yː z zː æ ç ð ðː õ õɪ̃ ø øː ħ ħː ĩ ŋ ŋː œ œː œ̃ ũ ũɪ̃ ɐ ɐ̃ ɐ̃j ɐ̃ʊ̃ ɐ̯ ɑ ɑː ɑːɹ ɑ̃ ɒ ɔ ɔø ɔɪ ɔː ɔːɹ ɔː̃ ɔ̃ ɕ ɕː ɖ ɖʱ ɖː ə əʊ əː ə̃ ɚ ɛ ɛɹ ɛː ɛː̃ ɛ̃ ɜ ɜː ɟ ɡ ɡʱ ɡʲ ɡː ɣ ɣː ɤ ɥ ɦ ɨ ɪ ɪɹ ɪ̃ ɫ ɫʲ ɫː ɯ ɯə ɯː ɯ̥ᵝ ɯᵝ ɲ ɲː ɴ ɵ ɸ ɸː ɹ ɹ̩ ɻ ɻ̩ ɽ ɽʱ ɾ ɾʲ ɾː ʁ ʁː ʂ ʃ ʃː ʈ ʈʂ ʈʂʰ ʈʰ ʈː ʉ ʊ ʊɹ ʊ̃ ʋ ʋː ʌ ʌː ʎ ʏ ʑ ʒ ʒː ʔ ʔː ʕ ʕː ʝ β θ θː χ χː ẽ').split(' ');
const PHONE_IDX=new Map(); PHONE_LABELS.forEach((p,i)=>{ if(!PHONE_IDX.has(p)) PHONE_IDX.set(p,i); });
/* CMU 音素 -> 本模型的 IPA；同一音素允许的近似读法也列在这里（GOP 取最大值） */
const ARP2IPA={AA:'ɑː',AE:'æ',AH0:'ə',AH1:'ʌ',AH2:'ʌ',AO:'ɔː',AW:'aʊ',AY:'aɪ',B:'b',CH:'tʃ',D:'d',DH:'ð',
  EH:'ɛ',ER0:'ɚ',ER1:'ɜː',ER2:'ɜː',EY:'eɪ',F:'f',G:'ɡ',HH:'h',IH:'ɪ',IY:'iː',JH:'dʒ',K:'k',L:'l',M:'m',
  N:'n',NG:'ŋ',OW:'oʊ',OY:'ɔɪ',P:'p',R:'ɹ',S:'s',SH:'ʃ',T:'t',TH:'θ',UH:'ʊ',UW:'uː',V:'v',W:'w',Y:'j',Z:'z',ZH:'ʒ'};
const PHONE_ALT={T:['t','ɾ','ʔ'],D:['d','ɾ'],R:['ɹ','r','ɻ'],AA:['ɑː','ɑ'],AO:['ɔː','ɔ'],IY:['iː','i'],
  UW:['uː','u'],AH1:['ʌ','ə'],AH0:['ə','ʌ'],ER0:['ɚ','ɜː'],ER1:['ɜː','ɚ'],G:['ɡ','g'],L:['l','ɫ']};
/* 元音 + R 合成 r 化元音（are -> ɑːɹ），否则对齐会把一个音拆成两半，两边 GOP 都很低 */
const R_COLORED={AA:'ɑːɹ',AO:'ɔːɹ',IH:'ɪɹ',EH:'ɛɹ',UH:'ʊɹ'};
/* 功能词的弱读本来就不清楚，不计入发音分，只判实词 */
const PRON_FUNC_SET=new Set(('a an the and or but nor so yet for of to in on at by with from as than then that this these those it its they them their theirs we us our ours you your yours he him his she her hers i me my mine who whom whose which what when where why how is are was were am be been being do does did done have has had having will would shall should can could may might must not no yes just very too also only even still such all any both each few more most other some own same there here').split(' '));
let g2pTable=null, g2pPromise=null, phoneRunner=null, phoneRunnerPromise=null, phoneModelState='idle', phoneModelProgress='';
function gunzipText(b64){
  const bin=atob(b64), bytes=new Uint8Array(bin.length);
  for(let i=0;i<bin.length;i++) bytes[i]=bin.charCodeAt(i);
  if(typeof DecompressionStream!=='function') return Promise.reject(new Error('浏览器不支持解压'));
  return new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
}
/* 发音词典有 245KB，只在真的要用时才加载：只练听写的学生不必付这份流量。
   词典文件是普通脚本（不是模块），插入 <script> 后它自己往全局挂 G2P_BLOB。 */
let g2pDataPromise=null;
function loadG2PData(){
  if(g2pDataPromise) return g2pDataPromise;
  g2pDataPromise=new Promise((resolve,reject)=>{
    if(typeof G2P_BLOB!=='undefined') return resolve();
    const s=document.createElement('script');
    s.src='assets/js/data/cmudict.js';
    s.onload=()=>resolve();
    s.onerror=()=>{ g2pDataPromise=null; reject(new Error('发音词典加载失败')); };
    document.head.appendChild(s);
  });
  return g2pDataPromise;
}
async function getG2P(){
  if(g2pTable) return g2pTable;
  if(g2pPromise) return g2pPromise;
  g2pPromise=(async()=>{
    await loadG2PData();
    const txt=await gunzipText(G2P_BLOB);
    const m=new Map();
    txt.split('\n').forEach(line=>{ const i=line.indexOf('|'); if(i<0) return; m.set(line.slice(0,i),line.slice(i+1).split(' ')); });
    g2pTable=m; return m;
  })();
  /* 失败（词典没下载下来等）就允许下次重试；此时评分会退化成只评节奏 */
  g2pPromise.catch(()=>{ g2pPromise=null; });
  return g2pPromise;
}
/* 文本 -> 音素序列；词典里没有的词跳过（不影响其它词） */
function textToPhones(text,table){
  const rawWords=(String(text||'').toLowerCase().match(/[a-z']+/g)||[]);
  const seq=[], unknown=[];
  for(const w of rawWords){
    const ph=table.get(w)||table.get(w.replace(/'/g,''))||table.get(w.replace(/'s$/,''))||table.get(w.replace(/s$/,''));
    if(!ph){ unknown.push(w); continue; }
    const isFunc=PRON_FUNC_SET.has(w);
    const list=ph.map(p=>String(p));
    for(let k=0;k<list.length;k++){
      const p=list[k], base=p.replace(/[0-9]$/,'');
      if(R_COLORED[base]&&k+1<list.length&&list[k+1].replace(/[0-9]$/,'')==='R'&&PHONE_IDX.has(R_COLORED[base])){
        seq.push({ipa:R_COLORED[base],ids:[PHONE_IDX.get(R_COLORED[base])],word:w,func:isFunc});
        k++; continue;
      }
      const ipa=ARP2IPA[p]||ARP2IPA[base]; if(!ipa) continue;
      const alts=(PHONE_ALT[base]||PHONE_ALT[p]||[ipa]).filter(a=>PHONE_IDX.has(a));
      if(!alts.length) alts.push(ipa);
      seq.push({ipa,ids:alts.map(a=>PHONE_IDX.get(a)),word:w,func:isFunc});
    }
  }
  return {seq, unknown};
}
async function fetchCachedBytes(url,key){
  try{
    const c=await caches.open('dsh-models-v1');
    const hit=await c.match(key);
    if(hit) return await hit.arrayBuffer();
    const r=await fetch(url); if(!r.ok) throw new Error('HTTP '+r.status);
    await c.put(key,r.clone());
    return await r.arrayBuffer();
  }catch(e){ const r=await fetch(url); return await r.arrayBuffer(); }
}
function setPhoneModelState(state,msg){
  phoneModelState=state; phoneModelProgress=msg||'';
  /* renderModelHint 定义在练习页（student/app.js），备课页不存在 */
  if(typeof renderModelHint==='function') renderModelHint();
}
async function getPhoneRunner(){
  if(phoneRunner) return phoneRunner;
  if(phoneRunnerPromise) return phoneRunnerPromise;
  setPhoneModelState('loading','正在加载…');
  phoneRunnerPromise=(async()=>{
    const ort=await import(/* @vite-ignore */ ORT_ESM);
    ort.env.wasm.wasmPaths=ORT_WASM; ort.env.wasm.numThreads=1;
    setPhoneModelState('loading','正在下载音素模型（约 29MB）…');
    let buf=null,lastErr=null;
    for(const u of PHONE_MODEL_URLS){
      try{ buf=await fetchCachedBytes(u,'lexide-phone-int8'); break; }catch(e){ lastErr=e; }
    }
    if(!buf) throw lastErr||new Error('音素模型下载失败');
    setPhoneModelState('loading','正在初始化…');
    const session=await ort.InferenceSession.create(buf);
    phoneRunner={ort,session}; setPhoneModelState('ready'); return phoneRunner;
  })().catch(e=>{ setPhoneModelState('error',e&&e.message); throw e; });
  return phoneRunnerPromise;
}
/* 对 16k 单声道音频跑音素模型，返回逐帧 log 概率 */
async function phonePosteriors(runner,audio16k){
  const {ort,session}=runner;
  const res=await session.run({
    waveform:new ort.Tensor('float32',audio16k,[1,audio16k.length]),
    lengths:new ort.Tensor('int64',BigInt64Array.from([BigInt(audio16k.length)]),[1])
  });
  const ph=res.phone, T=ph.dims[1], V=ph.dims[2];
  const lp=new Float32Array(T*V);
  for(let t=0;t<T;t++){
    let mx=-1e9;
    for(let v=0;v<V;v++){ const x=ph.data[t*V+v]; if(x>mx) mx=x; }
    let sum=0;
    for(let v=0;v<V;v++){ const e=Math.exp(ph.data[t*V+v]-mx); lp[t*V+v]=e; sum+=e; }
    for(let v=0;v<V;v++) lp[t*V+v]=Math.log(lp[t*V+v]/sum);
  }
  return {lp,T,V};
}
/* CTC 强制对齐 + 逐音素 GOP（取该音素各近似读法里的最大 log 概率） */
function gopAlign(lp,T,V,seq){
  const BLANK=0, Ls=seq.length*2+1, NEG=-1e30;
  const S=new Int32Array(Ls); S[0]=BLANK;
  for(let i=0;i<seq.length;i++){ S[2*i+1]=seq[i].ids[0]; S[2*i+2]=BLANK; }
  const emit=(t,s)=>{
    if(s%2===0) return lp[t*V+BLANK];
    const ids=seq[(s-1)/2].ids; let best=NEG;
    for(const id of ids){ const x=lp[t*V+id]; if(x>best) best=x; }
    return best;
  };
  let prev=new Float32Array(Ls).fill(NEG);
  prev[0]=emit(0,0); if(Ls>1) prev[1]=emit(0,1);
  const back=[];
  for(let t=1;t<T;t++){
    const cur=new Float32Array(Ls).fill(NEG), bp=new Uint8Array(Ls);
    for(let s=0;s<Ls;s++){
      let best=prev[s], arg=0;
      if(s>0&&prev[s-1]>best){ best=prev[s-1]; arg=1; }
      if(s>1&&S[s]!==BLANK&&S[s]!==S[s-2]&&prev[s-2]>best){ best=prev[s-2]; arg=2; }
      cur[s]=best+emit(t,s); bp[s]=arg;
    }
    back.push(bp); prev=cur;
  }
  let s=Ls-1; if(prev[Ls-2]>prev[Ls-1]) s=Ls-2;
  const acc=new Float64Array(Ls), cnt=new Float64Array(Ls);
  for(let t=T-1;t>=0;t--){
    acc[s]+=emit(t,s); cnt[s]++;
    const bp=back[t-1]; if(bp) s-=bp[s];
  }
  const per=[], frames=[];
  for(let i=0;i<seq.length;i++){
    const k=2*i+1;
    frames.push(cnt[k]);
    per.push(cnt[k]?acc[k]/cnt[k]:-10);
  }
  return {gop:per, frames};
}
async function phonemeCheck16k(audio16k,targetText){
  const runner=await getPhoneRunner();
  const table=await getG2P();
  const {seq,unknown}=textToPhones(targetText,table);
  if(seq.length<4) return null;
  const {lp,T,V}=await phonePosteriors(runner,audio16k);
  const {gop,frames}=gopAlign(lp,T,V,seq);
  return {seq,gop,frames,unknown,T};
}
/* 把 GOP 折算成"内容与发音"分。
   以实词为单位：一个实词里只要有一个音素明显不对，这个词就算没读对。
   排除 schwa：最不稳定，正常朗读里经常被吞掉，不能算错音。 */
const GOP_OK=-6;
const GOP_IGNORE=new Set(['ə','əʊ','ɐ']);
async function scorePron(audioBuf,targetText){
  const midi=audioToMono16k(audioBuf);
  const r=await phonemeCheck16k(midi,targetText);
  if(!r) return null;
  const items=r.seq.map((x,i)=>({...x,g:r.gop[i],n:r.frames[i]})).filter(x=>!x.func);
  const judged=items.filter(x=>x.n>=1&&!GOP_IGNORE.has(x.ipa));
  if(judged.length<3) return null;
  const byWord=new Map();
  judged.forEach(x=>{ const e=byWord.get(x.word)||{n:0,weak:0}; e.n++; if(x.g<GOP_OK) e.weak++; byWord.set(x.word,e); });
  const wordList=[...byWord.keys()];
  const badWords=wordList.filter(w=>byWord.get(w).weak>0);
  const okWords=wordList.length-badWords.length;
  const weakPhones=judged.filter(x=>x.g<GOP_OK).length;
  const phoneFrac=(judged.length-weakPhones)/judged.length;
  const wordFrac=wordList.length?okWords/wordList.length:0;
  const score=Math.round(paClamp(100*wordFrac*(0.85+0.15*phoneFrac),0,100));
  const mean=judged.reduce((a,x)=>a+x.g,0)/judged.length;
  const worst=judged.slice().sort((a,b)=>a.g-b.g).slice(0,4).map(x=>x.word+' '+x.ipa+'('+x.g.toFixed(1)+')');
  return {score,frac:wordFrac,phoneFrac,okWords,words:wordList.length,weakWords:badWords.slice(0,5),weakCount:weakPhones,total:judged.length,mean:+mean.toFixed(2),worst,unknown:r.unknown};
}
