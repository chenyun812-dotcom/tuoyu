const $ = (id) => document.getElementById(id);
let bank = [], byId = new Map(), currentSet = null, currentIndex = 0, answers = {}, timerHandle = null, remaining = 0, submitted = false;
const STORAGE_SETS = "tuoyu_exam_sets_v1", STORAGE_COLLECTOR = "tuoyu_exam_collector_v1";
const TYPES = {single:"单项选择题",multiple:"多项选择题",judge:"判断题"};
const counts = {single:70,multiple:20,judge:10};
function show(id){["loading","home","admin","exam","result"].forEach(x=>$(x).classList.toggle("hidden",x!==id));}
function shuffle(arr){const a=arr.slice();for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]];}return a;}
function safe(s){return String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
function encodePayload(obj){const bytes=new TextEncoder().encode(JSON.stringify(obj));let bin="";bytes.forEach(b=>bin+=String.fromCharCode(b));return btoa(bin).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");}
function decodePayload(s){s=s.replace(/-/g,"+").replace(/_/g,"/");while(s.length%4)s+="=";const bin=atob(s);const bytes=Uint8Array.from(bin,c=>c.charCodeAt(0));return JSON.parse(new TextDecoder().decode(bytes));}
function getBaseUrl(){let u=$("siteUrl").value.trim();if(!u)u=location.href.split("#")[0];return u.replace(/#.*$/,"").replace(/\?[^/]*$/,"").replace(/\/?$/,"/");}
function getSets(){try{return JSON.parse(localStorage.getItem(STORAGE_SETS)||"[]");}catch{return [];}}
function saveSets(x){localStorage.setItem(STORAGE_SETS,JSON.stringify(x));}
function setLink(set,base){return base+"#exam="+encodePayload({v:1,name:set.name,ids:set.ids,duration:set.duration});}
function generateSets(){
  const n=Math.max(1,Math.min(100,Number($("groupCount").value)||1));
  const duration=Math.max(10,Math.min(240,Number($("duration").value)||90));
  const noRepeat=$("noRepeat").checked;
  if(noRepeat&&n>14){alert("不重复模式最多生成 14 组。若需要更多组，请取消“不重复抽题”。");return;}
  const pools={};for(const t of Object.keys(counts))pools[t]=shuffle(bank.filter(q=>q.type===t));
  const sets=[];
  for(let g=0;g<n;g++){
    const ids=[];
    for(const [type,count] of Object.entries(counts)){
      let chosen;
      if(noRepeat){chosen=pools[type].splice(0,count);}
      else chosen=shuffle(bank.filter(q=>q.type===type)).slice(0,count);
      ids.push(...chosen.map(q=>q.id));
    }
    sets.push({name:`第 ${g+1} 组`,ids:shuffle(ids),duration,createdAt:new Date().toISOString()});
  }
  saveSets(sets);renderSets();alert(`已生成 ${n} 套试卷，每套 100 题。`);
}
function renderSets(){
  const sets=getSets(),root=$("sets");
  if(!sets.length){root.className="sets-empty";root.textContent="尚未生成试卷。";return;}
  root.className="set-grid";root.innerHTML="";
  const base=getBaseUrl();
  sets.forEach((set,i)=>{
    const card=document.createElement("div");card.className="set-card";
    const info=document.createElement("div");
    info.innerHTML=`<h3>${safe(set.name)}</h3><p>100 道题 · ${set.duration} 分钟</p><p>单选 70 · 多选 20 · 判断 10</p><p>生成时间：${new Date(set.createdAt).toLocaleString()}</p><p class="link-text"></p>`;
    const qr=document.createElement("div");qr.className="qr";
    const canvas=document.createElement("div");canvas.id=`qr-${i}`;qr.appendChild(canvas);
    const small=document.createElement("small");small.textContent="扫码进入本组考试";qr.appendChild(small);
    card.append(info,qr);root.appendChild(card);
    const link=setLink(set,base);
    info.querySelector(".link-text").textContent=link.length>85?link.slice(0,82)+"…":link;
    if(window.QRCode){new QRCode(canvas,{text:link,width:108,height:108,colorDark:"#173b35",colorLight:"#ffffff",correctLevel:QRCode.CorrectLevel.M});}
    else{canvas.textContent="二维码库加载失败";canvas.style.fontSize="11px";}
  });
}
function startFromHash(){
  const m=location.hash.match(/(?:^#|&)exam=([^&]+)/);
  if(!m)return false;
  try{
    const payload=decodePayload(decodeURIComponent(m[1]));
    if(payload.v!==1||!Array.isArray(payload.ids)||payload.ids.length!==100)throw new Error("试卷链接无效");
    const qs=payload.ids.map(id=>byId.get(Number(id)));
    if(qs.some(q=>!q))throw new Error("试卷题目无法载入");
    currentSet={name:payload.name||"在线考试",ids:payload.ids,duration:payload.duration||90,questions:qs};
    answers={};currentIndex=0;submitted=false;remaining=currentSet.duration*60;
    $("examTitle").textContent=currentSet.name;$("examMeta").textContent="共 100 题：单选 70 题 · 多选 20 题 · 判断 10 题";
    $("candidateName").value="";$("candidateId").value="";
    show("exam");renderQuestion();renderAnswerGrid();startTimer();return true;
  }catch(e){alert(e.message||"考试链接无效");show("home");return false;}
}
function startTimer(){clearInterval(timerHandle);updateTimer();timerHandle=setInterval(()=>{remaining--;updateTimer();if(remaining<=0){clearInterval(timerHandle);submitExam(true);}},1000);}
function updateTimer(){const mm=Math.floor(remaining/60),ss=remaining%60;$("timer").textContent=`${String(mm).padStart(2,"0")}:${String(ss).padStart(2,"0")}`;$("timer").parentElement.classList.toggle("warning",remaining<=300);}
function renderQuestion(){
  const q=currentSet.questions[currentIndex],answer=answers[q.id];
  $("typeLabel").textContent=TYPES[q.type];$("questionCounter").textContent=`第 ${currentIndex+1} / 100 题`;
  $("questionStem").textContent=q.stem;$("options").innerHTML="";
  if(q.type==="judge"){
    ["对","错"].forEach(v=>addOption(v,v,answer===v,false));
  }else{
    Object.entries(q.options).forEach(([k,v])=>addOption(k,v,q.type==="multiple"?(answer||[]).includes(k):answer===k,q.type==="multiple"));
  }
  $("prevQuestion").disabled=currentIndex===0;$("nextQuestion").textContent=currentIndex===99?"查看未答题":"下一题";
  $("progressBar").style.width=`${Object.keys(answers).length}%`;
  document.querySelectorAll(".answer-no").forEach((el,i)=>{el.classList.toggle("active",i===currentIndex);el.classList.toggle("done",!!answers[currentSet.questions[i].id]);});
}
function addOption(key,text,selected,multi){
  const label=document.createElement("label");label.className="option"+(selected?" selected":"");
  const input=document.createElement("input");input.type=multi?"checkbox":"radio";input.name="answer";input.checked=selected;
  const keySpan=document.createElement("span");keySpan.className="option-key";keySpan.textContent=key;
  const textSpan=document.createElement("span");textSpan.textContent=text;
  input.addEventListener("change",()=>{
    const q=currentSet.questions[currentIndex];
    if(q.type==="multiple"){
      const chosen=[...$("options").querySelectorAll("input:checked")].map(x=>x.parentElement.querySelector(".option-key").textContent).sort();
      if(chosen.length)answers[q.id]=chosen;else delete answers[q.id];
    }else answers[q.id]=key;
    renderQuestion();renderAnswerGrid();
  });
  label.append(input,keySpan,textSpan);$("options").appendChild(label);
}
function renderAnswerGrid(){
  $("answerGrid").innerHTML="";
  currentSet.questions.forEach((q,i)=>{const b=document.createElement("button");b.className="answer-no"+(answers[q.id]?" done":"")+(i===currentIndex?" active":"");b.textContent=i+1;b.addEventListener("click",()=>{currentIndex=i;renderQuestion();renderAnswerGrid();});$("answerGrid").appendChild(b);});
}
function scoreExam(){
  let correct=0,byType={single:{total:0,correct:0},multiple:{total:0,correct:0},judge:{total:0,correct:0}};
  const details=currentSet.questions.map(q=>{
    const given=answers[q.id],expected=q.answer;
    const ok=q.type==="multiple"?Array.isArray(given)&&given.slice().sort().join("")===expected:String(given??"")===expected;
    byType[q.type].total++;if(ok){correct++;byType[q.type].correct++;}
    return {q,given,ok};
  });
  return {correct,score:correct,byType,details};
}
function submitExam(auto=false){
  if(submitted)return;
  const unanswered=currentSet.questions.filter(q=>!answers[q.id]).length;
  if(!auto&&unanswered&&!confirm(`还有 ${unanswered} 题未作答，确定交卷吗？`))return;
  if(!auto&&!$("candidateName").value.trim()){alert("请先填写考生姓名。");$("candidateName").focus();return;}
  submitted=true;clearInterval(timerHandle);
  const result=scoreExam(),name=$("candidateName").value.trim()||"未填写",candidateId=$("candidateId").value.trim();
  $("score").innerHTML=`${result.score}<span> / 100 分</span>`;
  $("resultSummary").textContent=`考生：${name}${candidateId?" · 编号："+candidateId:""} · ${auto?"考试时间结束，系统自动交卷":"已完成交卷"}`;
  $("resultBreakdown").innerHTML=Object.entries(result.byType).map(([t,v])=>`<div><b>${v.correct}/${v.total}</b><span>${TYPES[t]}</span></div>`).join("");
  $("reviewList").innerHTML=result.details.map((d,i)=>{
    const chosen=Array.isArray(d.given)?d.given.join(""):(d.given||"未作答");
    const correct=d.q.answer;
    return `<div class="review-item"><h4>${i+1}. ${safe(d.q.stem)}</h4><p class="${d.ok?"correct":"incorrect"}">${d.ok?"回答正确":"回答错误"} · 你的答案：${safe(chosen)} · 正确答案：${safe(correct)}</p>${d.q.explanation?`<p>${safe(d.q.explanation)}</p>`:""}</div>`;
  }).join("");
  show("result");
  const record={time:new Date().toISOString(),exam:currentSet.name,name,candidateId,score:result.score,correct:result.correct,unanswered,byType:result.byType,answers:currentSet.questions.map(q=>({questionId:q.id,answer:answers[q.id]??null}))};
  const url=localStorage.getItem(STORAGE_COLLECTOR);
  if(url){fetch(url,{method:"POST",mode:"no-cors",headers:{"Content-Type":"text/plain;charset=utf-8"},body:JSON.stringify(record)}).catch(()=>{});}
  try{const arr=JSON.parse(localStorage.getItem("tuoyu_exam_results_v1")||"[]");arr.push(record);localStorage.setItem("tuoyu_exam_results_v1",JSON.stringify(arr));}catch{}
}
function adminMode(){show("admin");$("siteUrl").value=location.href.split("#")[0];$("collectorUrl").value=localStorage.getItem(STORAGE_COLLECTOR)||"";renderSets();}
async function init(){
  try{const res=await fetch("./data/questions.json");if(!res.ok)throw new Error("题库文件读取失败");bank=await res.json();byId=new Map(bank.map(q=>[q.id,q]));$("loading").classList.add("hidden");if(!startFromHash())show("home");}
  catch(e){$("loading").textContent="题库载入失败："+e.message+"。请确认 data/questions.json 已上传到网站。";}
}
$("adminToggle").addEventListener("click",adminMode);
$("generateBtn").addEventListener("click",generateSets);
$("clearSets").addEventListener("click",()=>{if(confirm("确定清空此浏览器保存的所有试卷吗？")){saveSets([]);renderSets();}});
$("printBtn").addEventListener("click",()=>window.print());
$("saveCollector").addEventListener("click",()=>{const v=$("collectorUrl").value.trim();if(v&&!/^https:\/\/script\.google\.com\/macros\/s\/.+\/exec/.test(v)){alert("请填写正确的 Google Apps Script Web App /exec 地址。");return;}localStorage.setItem(STORAGE_COLLECTOR,v);alert("已保存成绩收集设置。");});
$("prevQuestion").addEventListener("click",()=>{if(currentIndex>0){currentIndex--;renderQuestion();renderAnswerGrid();}});
$("nextQuestion").addEventListener("click",()=>{if(currentIndex<99){currentIndex++;renderQuestion();renderAnswerGrid();}else{const first=currentSet.questions.findIndex(q=>!answers[q.id]);if(first>=0){currentIndex=first;renderQuestion();renderAnswerGrid();alert("已跳转到第一道未作答题。");}else if(confirm("所有题目均已作答，是否交卷？"))submitExam(false);}});
$("submitExam").addEventListener("click",()=>submitExam(false));
$("backHome").addEventListener("click",()=>{location.hash="";location.reload();});
init();
