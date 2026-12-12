/* ------------------------------------------------------------------
   text.js · 文本工具
   分句、听写挖空行解析、答案归一化比较、按时长均分区间。
   ------------------------------------------------------------------ */

function splitIntoSentences(text){
  const src=String(text||'').trim();
  if(!src) return [];
  const lines=src.split('\n').map(s=>s.trim()).filter(Boolean);
  if(lines.length>1) return lines;
  const parts=src.match(/[^.!?]+[.!?]+["')\]]?|[^.!?]+$/g)||[];
  return parts.map(s=>s.trim()).filter(Boolean);
}

function equalSegments(duration,count){
  if(!isFinite(duration)||duration<=0||count<1) return [];
  const step=duration/count;
  return Array.from({length:count},(_,i)=>({start:+(i*step).toFixed(2),end:+((i+1)*step).toFixed(2)}));
}

function parseLine(line){
  const parts=[]; const re=/\{\{([^}]+)\}\}/g; let m,last=0;
  while((m=re.exec(line))!==null){
    if(m.index>last) parts.push({t:'text',v:line.slice(last,m.index)});
    parts.push({t:'blank',v:m[1].trim()}); last=m.index+m[0].length;
  }
  if(last<line.length) parts.push({t:'text',v:line.slice(last)});
  return parts;
}

function norm(s){ return String(s).toLowerCase().replace(/[^a-z0-9']/g,''); }
