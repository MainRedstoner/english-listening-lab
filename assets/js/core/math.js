/* ------------------------------------------------------------------
   math.js · 评分用的数学小工具
   ------------------------------------------------------------------ */

function paAvg(a){ return a.length?a.reduce((x,y)=>x+y,0)/a.length:0; }
function paStd(a){ if(a.length<2) return 0; const m=paAvg(a); return Math.sqrt(paAvg(a.map(v=>(v-m)*(v-m)))); }
function paClamp(v,a,b){ return Math.max(a,Math.min(b,v)); }
