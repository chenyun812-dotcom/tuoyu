const $ = (id) => document.getElementById(id);
let bank = [], byId = new Map(), currentSet = null, currentIndex = 0, answers = {}, graded = {}, timerHandle = null, remaining = 0, submitted = false;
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
function setLink(set,base){return base+"#exam="+encodePayload({v:2,name:set.name,duration:set.duration,random:true});}
function generateSets(){
  const n=Math.max(1,Math.min(100,Number($("groupCount").value)||1));
  const duration=Math.max(10,Math.min(240,Number($("duration").value)||90));
  const sets=Array.from({length:n},(_,i)=>({name:`第 ${i+1} 考场`,duration,createdAt:new Date().toISOString()}));
  saveSets(sets);renderSets();alert(`已生成 ${n} 个考场二维码。考生每次扫码都会现场重新随机抽取 100 道题。`);
}
function renderSets(){
  const sets=getSets(),root=$("sets");
  if(!sets.length){root.className="sets-empty";root.textContent="尚未生成试卷。";return;}
  root.className="set-grid";root.innerHTML="";
  const base=getBaseUrl();
  sets.forEach((set,i)=>{
    const card=document.createElement("div");card.className="set-card";
    const info=document.createElement("div");
    info.innerHTML=`<h3>${safe(set.name)}</h3><p>每次扫码现场随机抽题</p><p>单选 70 · 多选 20 · 判断 10</p><p>考试时长：${set.duration} 分钟</p><p class="link-text"></p>`;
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
    if(![1,2].includes(payload.v))throw new Error("考试链接版本无效");
    let qs;
    if(payload.v===1&&Array.isArray(payload.ids)&&payload.ids.length===100){qs=payload.ids.map(id=>byId.get(Number(id)));}
    else if(payload.v===2&&payload.random){
      qs=[];
      for(const [type,count] of Object.entries(counts))qs.push(...shuffle(bank.filter(q=>q.type===type)).slice(0,count));
      qs=shuffle(qs);
    } else throw new Error("试卷链接无效");
    if(qs.length!==100||qs.some(q=>!q))throw new Error("题库题目无法载入");
    currentSet={name:payload.name||"在线考试",duration:payload.duration||90,questions:qs};
    answers={};graded={};currentIndex=0;submitted=false;remaining=currentSet.duration*60;
    $("examTitle").textContent=currentSet.name;$("examMeta").textContent="本次扫码已随机组卷：单选 70 题 · 多选 20 题 · 判断 10 题";
    $("candidateName").value="";$("candidateId").value="";
    show("exam");renderQuestion();renderAnswerGrid();startTimer();return true;
  }catch(e){alert(e.message||"考试链接无效");show("home");return false;}
}
function startTimer(){clearInterval(timerHandle);updateTimer();timerHandle=setInterval(()=>{remaining--;updateTimer();if(remaining<=0){clearInterval(timerHandle);submitExam(true);}},1000);}
function updateTimer(){const mm=Math.floor(remaining/60),ss=remaining%60;$("timer").textContent=`${String(mm).padStart(2,"0")}:${String(ss).padStart(2,"0")}`;$("timer").parentElement.classList.toggle("warning",remaining<=300);}
function renderQuestion(){
  const q=currentSet.questions[currentIndex],answer=answers[q.id],isGraded=!!graded[q.id];
  $("typeLabel").textContent=TYPES[q.type];$("questionCounter").textContent=`第 ${currentIndex+1} / 100 题`;
  $("questionStem").textContent=q.stem;$("options").innerHTML="";
  if(q.type==="judge") ["对","错"].forEach(v=>addOption(v,v,answer===v,false,isGraded));
  else Object.entries(q.options).forEach(([k,v])=>addOption(k,v,q.type==="multiple"?(answer||[]).includes(k):answer===k,q.type==="multiple",isGraded));
  $("confirmAnswer").classList.toggle("hidden",q.type!=="multiple"||isGraded);
  $("confirmAnswer").disabled=!(Array.isArray(answer)&&answer.length);
  $("feedback").classList.toggle("hidden",!isGraded);
  if(isGraded) renderFeedback(q,answer);
  $("prevQuestion").disabled=currentIndex===0;
  $("nextQuestion").textContent=currentIndex===99?"查看成绩":"下一题";
  $("nextQuestion").disabled=!isGraded;
  $("progressBar").style.width=`${Object.keys(graded).length}%`;
  document.querySelectorAll(".answer-no").forEach((el,i)=>{el.classList.toggle("active",i===currentIndex);el.classList.toggle("done",!!graded[currentSet.questions[i].id]);});
}
function addOption(key,text,selected,multi,isGraded){
  const label=document.createElement("label");label.className="option"+(selected?" selected":"")+(isGraded?" locked":"");
  const input=document.createElement("input");input.type=multi?"checkbox":"radio";input.name="answer";input.checked=selected;input.disabled=isGraded;
  const keySpan=document.createElement("span");keySpan.className="option-key";keySpan.textContent=key;
  const textSpan=document.createElement("span");textSpan.textContent=text;
  input.addEventListener("change",()=>{
    const q=currentSet.questions[currentIndex];
    if(q.type==="multiple"){
      const chosen=[...$("options").querySelectorAll("input:checked")].map(x=>x.parentElement.querySelector(".option-key").textContent).sort();
      if(chosen.length)answers[q.id]=chosen;else delete answers[q.id];
      $("confirmAnswer").disabled=!chosen.length;
    }else{
      answers[q.id]=key;graded[q.id]=checkAnswer(q,key);renderQuestion();renderAnswerGrid();
    }
    if(q.type==="multiple")renderQuestion();
  });
  label.append(input,keySpan,textSpan);$("options").appendChild(label);
}
function checkAnswer(q,given){return q.type==="multiple"?Array.isArray(given)&&given.slice().sort().join("")===String(q.answer).split("").sort().join(""):String(given??"")===q.answer;}
function answerLabel(q,value){
  if(!value)return "未作答";
  if(q.type==="judge")return value;
  const keys=Array.isArray(value)?value:String(value).split("");
  return keys.join("、")+(q.options?"（"+keys.map(k=>q.options[k]||"").join("；")+"）":"");
}
function renderFeedback(q,given){
  const ok=graded[q.id];
  $("feedback").className="feedback "+(ok?"feedback-correct":"feedback-wrong");
  $("feedbackTitle").textContent=ok?"回答正确！":"回答错误";
  $("feedbackYour").textContent="你的答案："+answerLabel(q,given);
  $("feedbackCorrect").textContent="正确答案："+answerLabel(q,q.answer);
  $("feedbackExplanation").textContent=q.explanation||"本题暂无解析。";
}
function confirmCurrentAnswer(){
  const q=currentSet.questions[currentIndex],given=answers[q.id];
  if(q.type!=="multiple"||!Array.isArray(given)||!given.length)return;
  graded[q.id]=checkAnswer(q,given);renderQuestion();renderAnswerGrid();
}
function renderAnswerGrid(){
  $("answerGrid").innerHTML="";
  currentSet.questions.forEach((q,i)=>{const b=document.createElement("button");b.className="answer-no"+(graded[q.id]?" done":"")+(i===currentIndex?" active":"");b.textContent=i+1;b.addEventListener("click",()=>{currentIndex=i;renderQuestion();renderAnswerGrid();});$("answerGrid").appendChild(b);});
}
function scoreExam(){
  let correct=0,byType={single:{total:0,correct:0},multiple:{total:0,correct:0},judge:{total:0,correct:0}};
  const details=currentSet.questions.map(q=>{
    const given=answers[q.id],expected=q.answer;
    const ok=!!graded[q.id]&&checkAnswer(q,given);
    byType[q.type].total++;if(ok){correct++;byType[q.type].correct++;}
    return {q,given:graded[q.id]?given:null,ok};
  });
  return {correct,score:correct,byType,details};
}
function submitExam(auto=false){
  if(submitted)return;
  const unanswered=currentSet.questions.filter(q=>!graded[q.id]).length;
  if(!auto&&unanswered&&!confirm(`还有 ${unanswered} 题未作答，确定交卷吗？`))return;
  if(!auto&&!$("candidateName").value.trim()){alert("请先填写考生姓名。");$("candidateName").focus();return;}
  submitted=true;clearInterval(timerHandle);
  const result=scoreExam(),name=$("candidateName").value.trim()||"未填写",candidateId=$("candidateId").value.trim();
  $("score").innerHTML=`${result.score}<span> / 100 分</span>`;
  $("resultSummary").textContent=`考生：${name}${candidateId?" · 编号："+candidateId:""} · ${auto?"考试时间结束，系统自动交卷":"已完成交卷"}`;
  $("resultBreakdown").innerHTML=Object.entries(result.byType).map(([t,v])=>`<div><b>${v.correct}/${v.total}</b><span>${TYPES[t]}</span></div>`).join("");
  $("reviewList").innerHTML=result.details.map((d,i)=>{
    const chosen=answerLabel(d.q,d.given);
    const correct=answerLabel(d.q,d.q.answer);
    return `<div class="review-item"><h4>${i+1}. ${safe(d.q.stem)}</h4><p class="${d.ok?"correct":"incorrect"}">${d.ok?"回答正确":"回答错误"} · 你的答案：${safe(chosen)} · 正确答案：${safe(correct)}</p>${d.q.explanation?`<p>${safe(d.q.explanation)}</p>`:""}</div>`;
  }).join("");
  show("result");
  const record={time:new Date().toISOString(),exam:currentSet.name,name,candidateId,score:result.score,correct:result.correct,unanswered,byType:result.byType,answers:currentSet.questions.map(q=>({questionId:q.id,answer:graded[q.id]?answers[q.id]:null}))};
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
$("nextQuestion").addEventListener("click",()=>{if(currentIndex<99){currentIndex++;renderQuestion();renderAnswerGrid();}else{const first=currentSet.questions.findIndex(q=>!graded[q.id]);if(first>=0){currentIndex=first;renderQuestion();renderAnswerGrid();alert("已跳转到第一道未作答题。");}else if(confirm("所有题目均已作答，是否交卷？"))submitExam(false);}});
$("submitExam").addEventListener("click",()=>submitExam(false));
$("confirmAnswer").addEventListener("click",confirmCurrentAnswer);
$("backHome").addEventListener("click",()=>{location.hash="";location.reload();});
init();
