/* ------------------------------------------------------------------
   teacher/autoblank.js · 自动挖空 + 跟读文本按句换行
   避开人名和重复词，以实词为主，少量连读词组。
   ------------------------------------------------------------------ */

function breakShadowLines(){
  const ta=document.getElementById('sText');
  const sents=splitIntoSentences(ta.value);
  if(!sents.length){ setAuto('s','请先输入跟读文本',true); return; }
  ta.value=sents.join('\n'); updateProsodyPreview();
  setAuto('s','✅ 已按句换成 '+sents.length+' 行，可手动调整每句内容。');
}

/* ================= 听写：改进的自动挖空 ================= */

const NAME_DICT=new Set(('lily tom john mary bob alice mike sarah david emma jack lucy anna peter sam amy betty cathy daniel eve frank grace helen ivy jane kevin laura monica nancy oscar paul rose steven tina uma victor wendy zach jenny jerry jimmy joe kate larry leo louis maggie maria martin nathan olivia patrick rachel rebecca richard robert scott sean simon stephanie susan thomas tony tyler william china beijing shanghai guangzhou shenzhen london paris america britain japan korea france germany canada australia').split(' '));
const LINK_PHRASES=('get up|look at|listen to|talk to|wait for|look for|a lot of|lots of|kind of|sort of|out of|because of|instead of|go to|come to|want to|have to|need to|used to|next to|give up|turn on|turn off|put on|take off|find out|figure out|look after|laugh at|good at|tired of|afraid of|full of|think of|speak to|belong to|a piece of|a cup of|make sure|take care|at least|as well|for example|of course|in front of').split('|');
function splitToken(t){
  const m=t.match(/^([^A-Za-z]*)([A-Za-z']+)([^A-Za-z]*)$/);
  return m?{pre:m[1],word:m[2],suf:m[3],w:m[2].toLowerCase().replace(/[^a-z]/g,'')}:null;
}
function isProperToken(sp,index,tokens){
  if(!/^[A-Z]/.test(sp.word)) return false;
  if(index>0) return true;
  if(NAME_DICT.has(sp.w)) return true;
  if(tokens[1]&&/^[A-Z]/.test(tokens[1].replace(/[^A-Za-z]/g,''))) return true;
  return false;
}
function contentScore(w){
  let s=w.length;
  if(/(ing|ed|ly|tion|ment|ness|ity|er|or|able|ful|ous|ive|est)$/.test(w)) s+=2;
  if(w.length>=7) s+=2;
  return s;
}
function autoBlank(){
  const ta=document.getElementById('dText');
  const lines=ta.value.split('\n').filter(l=>l.trim());
  if(!lines.length){ setAuto('d','请先生成或输入文本',true); return; }
  const used=new Set();
  const allWords=lines.join(' ').match(/[A-Za-z]+/g)||[];
  const phraseBudget=Math.max(1,Math.round(allWords.length/20));
  let phraseUsed=0;
  ta.value=lines.map(line=>{
    const tokens=line.match(/\S+/g)||[];
    const parsed=tokens.map(splitToken);
    const cand=[];
    parsed.forEach((sp,i)=>{
      if(!sp||sp.w.length<3||FUNC_WORDS.has(sp.w)||used.has(sp.w)) return;
      if(isProperToken(sp,i,tokens)) return;
      cand.push({i,sp,score:contentScore(sp.w)});
    });
    const chosen=new Set();
    const maxN=Math.min(3,Math.max(1,Math.ceil(cand.length*0.4)));
    [...cand].sort((a,b)=>b.score-a.score).forEach(c=>{
      if(chosen.size>=maxN) return;
      if([c.i-1,c.i+1].filter(n=>chosen.has(n)).length>=2) return;
      chosen.add(c.i);
    });
    let phrase=null;
    if(phraseUsed<phraseBudget){
      const lower=parsed.map(p=>p?p.w:'');
      outer: for(const ph of LINK_PHRASES){
        const pw=ph.split(' ');
        if(pw.length<2) continue;
        for(let i=0;i<=tokens.length-pw.length;i++){
          let ok=true;
          for(let j=0;j<pw.length;j++){
            if(lower[i+j]!==pw[j]||used.has(pw[j])){ ok=false; break; }
            for(const c of chosen) if(c>=i&&c<i+pw.length){ ok=false; break; }
            if(!ok) break;
          }
          if(ok){ phrase={start:i,len:pw.length}; break outer; }
        }
      }
      if(phrase){ phraseUsed++; phrase.words=lower.slice(phrase.start,phrase.start+phrase.len); phrase.words.forEach(w=>used.add(w)); }
    }
    chosen.forEach(i=>used.add(parsed[i].w));
    const repl={};
    chosen.forEach(i=>{ const sp=parsed[i]; repl[i]=sp.pre+'{{'+sp.word+'}}'+sp.suf; });
    if(phrase){
      const startSp=parsed[phrase.start], endSp=parsed[phrase.start+phrase.len-1];
      repl[phrase.start]=startSp.pre+'{{'+phrase.words.map((w,j)=>parsed[phrase.start+j].word).join(' ')+'}}';
      for(let j=1;j<phrase.len;j++) repl[phrase.start+j]='';
      repl[phrase.start+phrase.len-1]=endSp.suf;
    }
    return tokens.map((t,i)=>i in repl?repl[i]:t).filter(Boolean).join(' ');
  }).join('\n');
  setAuto('d','✅ 已优化挖空：避开人名和重复词，以实词为主，少量连读词组。');
}
