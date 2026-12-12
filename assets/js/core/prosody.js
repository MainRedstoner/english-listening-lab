/* ------------------------------------------------------------------
   prosody.js · 韵律标注
   按拼写猜重读/弱读、连读 ⌣、不完全爆破 ┐，并把句子渲染成带标注的 HTML。
   注意：这是给学生看的朗读提示，不是对学生朗读的检测。
   ------------------------------------------------------------------ */

function cleanWord(w){ return String(w).toLowerCase().replace(/[^a-z]/g,''); }
/* 音节数近似：词按元音组并去掉默音 e；数字按位数（50→fifty 2、2026→twenty twenty-six 4）；纯符号记 0 */
function syllableCount(token){
  const bare=String(token||'').replace(/[^A-Za-z0-9]/g,'');
  if(!bare) return 0;
  if(/^\d+$/.test(bare)) return Math.max(1,Math.min(6,bare.length));
  let w=bare.toLowerCase();
  if(w.length>2&&w.endsWith('e')&&!w.endsWith('ee')&&!w.endsWith('le')) w=w.slice(0,-1);
  return Math.max(1,(w.match(/[aeiouy]+/g)||[]).length);
}
function isVowelStart(w){ const c=(cleanWord(w)||'')[0]; return !!c&&'aeiou'.includes(c); }
function endsCons(w){ const c=(cleanWord(w)||'').slice(-1); return !!c&&'bcdfghjklmnpqrstvwxyz'.includes(c); }
function endsPlosive(w){ const c=(cleanWord(w)||'').slice(-1); return !!c&&'pbtdkg'.includes(c); }
function annotateProsody(text){
  const tokens=text.match(/\S+/g)||[];
  return tokens.map((raw,i)=>{
    const w=cleanWord(raw), next=tokens[i+1]?cleanWord(tokens[i+1]):'';
    let link=null;
    if(next){
      if((endsCons(w)&&isVowelStart(next))||(isVowelStart(w)&&isVowelStart(next))) link='liaison';
      else if(endsPlosive(w)&&!isVowelStart(next)) link='plosive';
    }
    return {raw,w,type:FUNC_WORDS.has(w)?'weak':'stress',link,final:endsCons(w)};
  });
}
function renderAnnotated(text){
  const arr=annotateProsody(text);
  return arr.map(t=>{
    const title=(t.type==='stress'?'重读':'弱读')+(t.final?' · 注意尾音':'');
    const word=`<span class="word ${t.type}" data-w="${escapeHtml(t.w)}" title="${title}">${escapeHtml(t.raw)}</span>`;
    let link='';
    if(t.link==='liaison') link='<span class="link liaison" title="连读：前一个词的尾音与后一个词的元音连起来读">⌣</span>';
    if(t.link==='plosive') link='<span class="link plosive" title="不完全爆破：尾音只做口型不爆破">┐</span>';
    return word+link+' ';
  }).join('');
}
