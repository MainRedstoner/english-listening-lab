/* ------------------------------------------------------------------
   samples.js · 内置示例练习
   示例练习没有音视频，播放时会走浏览器机器朗读。
   ------------------------------------------------------------------ */

const SAMPLES=[
  {id:'sample-d',type:'dictation',sample:true,createdAt:1,title:'示例：点咖啡',mediaBlob:null,segments:[],
   content:'I would like to order a coffee.\nCould you please give me the menu?'},
  {id:'sample-s',type:'shadowing',sample:true,createdAt:2,title:'示例：自我介绍',mediaBlob:null,segments:[],sentences:[],
   content:'Hello, my name is Lily.\nI am a high school student.\nI love reading and playing basketball.\nNice to meet you all.'}
];
function allContent(){ return [...SAMPLES,...window._saved.filter(x=>!x.sample)]; }

function findItem(id){ return SAMPLES.concat(window._saved).find(x=>x.id===id)||null; }
