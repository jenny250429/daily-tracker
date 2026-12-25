(() => {
"use strict";
const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
const DB_NAME="daily-tracker-db", DB_VERSION=1;
const STORES=["habits","habitEvents","moods","timeEntries","settings"];
let db, habits=[], habitEvents=[], moods=[], timeEntries=[], settings={selectedHabitIds:[]};
const habitActionLocks=new Set();
let currentPage="today", viewMonth=new Date(new Date().getFullYear(),new Date().getMonth(),1), selectedDate=localDateKey(new Date()), selectedMood="平静", editingHabitId=null;
const MOODS={"平静":"😊","开心":"😄","兴奋":"🥰","一般":"😐","难过":"😔","焦虑":"😣"};
function isPhoneView(){return window.matchMedia("(max-width: 650px)").matches}
function applyDeviceMode(){
 const phone=isPhoneView();
 document.body.classList.toggle("desktop-view",!phone);
 const el=$("#device-mode");
 if(el)el.textContent=phone?"手机记录模式":"电脑查看模式";
}
function localDateKey(d){return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`}
function parseLocalDate(s){return new Date(`${s}T12:00:00`)}
function isoNow(){return new Date().toISOString()}
function newId(){return (globalThis.crypto&&crypto.randomUUID)?crypto.randomUUID():`id-${Date.now()}-${Math.random().toString(16).slice(2)}`}
function localDateTime(d){const p=n=>String(n).padStart(2,"0");return `${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`}
function fmtTime(v){if(!v)return "时间未记录";const d=new Date(v);return Number.isNaN(d.getTime())?"时间未记录":d.toLocaleTimeString("zh-CN",{hour:"2-digit",minute:"2-digit",hour12:false})}
function fmtDate(v){return parseLocalDate(v).toLocaleDateString("zh-CN",{year:"numeric",month:"long",day:"numeric"})}
function esc(v){return String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}
function toast(msg){const el=$("#toast");el.textContent=msg;el.classList.add("show");setTimeout(()=>el.classList.remove("show"),2200)}
function openDB(){return new Promise((resolve,reject)=>{const req=indexedDB.open(DB_NAME,DB_VERSION);req.onupgradeneeded=()=>{const d=req.result;
  if(!d.objectStoreNames.contains("habits")){const s=d.createObjectStore("habits",{keyPath:"id"});s.createIndex("active","archived")}
  if(!d.objectStoreNames.contains("habitEvents")){const s=d.createObjectStore("habitEvents",{keyPath:"id"});s.createIndex("habitDate",["habitId","date"]);s.createIndex("date","date")}
  if(!d.objectStoreNames.contains("moods")){const s=d.createObjectStore("moods",{keyPath:"id"});s.createIndex("date","date")}
  if(!d.objectStoreNames.contains("timeEntries")){const s=d.createObjectStore("timeEntries",{keyPath:"id"});s.createIndex("startAt","startAt")}
  if(!d.objectStoreNames.contains("settings"))d.createObjectStore("settings",{keyPath:"key"});
};req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error)})}
function txStore(store,mode="readonly"){return db.transaction(store,mode).objectStore(store)}
function reqPromise(req){return new Promise((resolve,reject)=>{req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error)})}
async function all(store){return reqPromise(txStore(store).getAll())}
function writeTx(store,operation){
 return new Promise((resolve,reject)=>{
  const tx=db.transaction(store,"readwrite");
  let result;
  tx.oncomplete=()=>resolve(result);
  tx.onerror=()=>reject(tx.error||new Error("IndexedDB transaction failed"));
  tx.onabort=()=>reject(tx.error||new Error("IndexedDB transaction aborted"));
  try{result=operation(tx.objectStore(store))}catch(err){try{tx.abort()}catch{};reject(err)}
 });
}
async function put(store,value){return writeTx(store,s=>s.put(value))}
async function del(store,id){return writeTx(store,s=>s.delete(id))}
async function clearStore(store){return writeTx(store,s=>s.clear())}
async function refresh(){[habits,habitEvents,moods,timeEntries]=await Promise.all(STORES.slice(0,4).map(all));const s=await reqPromise(txStore("settings").get("app"));settings=s?.value||{selectedHabitIds:[],initialized:false};if(!Array.isArray(settings.selectedHabitIds))settings.selectedHabitIds=[]}
function activeHabits(){return habits.filter(h=>!h.archived).sort((a,b)=>a.order-b.order)}
function eventsFor(habitId,date){return habitEvents.filter(e=>e.habitId===habitId&&e.date===date&&!e.undone).sort((a,b)=>a.createdAt.localeCompare(b.createdAt))}
function habitCount(habitId,date){return eventsFor(habitId,date).filter(e=>e.kind==="checkin").length}
function habitDone(h,date){return habitCount(h.id,date)>0}
function habitStatus(h,date){const count=habitCount(h.id,date);if(!count)return "empty";if(h.type==="target")return count>=h.target?"complete":"partial";return "complete"}
function monthHabitStats(h,year,month){const totalDays=new Date(year,month+1,0).getDate();let completed=0,partial=0,recorded=0;for(let day=1;day<=totalDays;day++){const d=localDateKey(new Date(year,month,day)),s=habitStatus(h,d);if(s==="complete")completed++;if(s==="partial")partial++;if(s!=="empty")recorded++}return {completed,partial,recorded,totalDays,rate:Math.round(completed/totalDays*100)}}
async function recordHabit(h){
 const date=localDateKey(new Date()),lockKey=`${h.id}:${date}`;
 if(!h||habitActionLocks.has(lockKey))return;
 habitActionLocks.add(lockKey);
 try{
  // Read fresh persisted events before creating a once-per-day check-in.
  const persisted=await all("habitEvents");
  const active=persisted.filter(e=>e.habitId===h.id&&e.date===date&&e.kind==="checkin"&&!e.undone);
  if(h.type==="once"&&active.length){
   toast("今天已经打卡；请点击撤销按钮取消");
   await refresh();renderAll();return;
  }
  await put("habitEvents",{id:newId(),habitId:h.id,date,kind:"checkin",createdAt:isoNow(),undone:false});
  await refresh();renderAll();toast(h.type==="once"?"打卡成功":"已记录一次");
 }catch(err){console.error("recordHabit failed",err);toast("打卡保存失败，请检查浏览器存储空间")}
 finally{habitActionLocks.delete(lockKey)}
}
async function cancelOnceHabit(h){
 const date=localDateKey(new Date()),lockKey=`${h.id}:${date}`;
 if(!h||habitActionLocks.has(lockKey))return;
 habitActionLocks.add(lockKey);
 try{
  // Always read IndexedDB afresh; cancel all active duplicates for this day.
  const persisted=await all("habitEvents");
  const active=persisted.filter(e=>e.habitId===h.id&&e.date===date&&e.kind==="checkin"&&!e.undone);
  if(!active.length){await refresh();renderAll();toast("今天没有有效打卡记录");return}
  await writeTx("habitEvents",store=>{
   for(const ev of active){ev.undone=true;ev.undoneAt=isoNow();store.put(ev)}
  });
  await refresh();renderAll();toast("已取消今日打卡");
 }catch(err){console.error("cancelOnceHabit failed",err);toast("取消失败，请重试")}
 finally{habitActionLocks.delete(lockKey)}
}
async function undoHabit(h){
 const lockKey=`${h.id}:${localDateKey(new Date())}`;
 if(habitActionLocks.has(lockKey))return;
 habitActionLocks.add(lockKey);
 try{
  const date=localDateKey(new Date()),persisted=await all("habitEvents");
  const ev=persisted.filter(e=>e.habitId===h.id&&e.date===date&&e.kind==="checkin"&&!e.undone).sort((a,b)=>a.createdAt.localeCompare(b.createdAt)).at(-1);
  if(!ev){toast("今天没有可撤销的记录");return}
  ev.undone=true;ev.undoneAt=isoNow();await put("habitEvents",ev);await refresh();renderAll();toast("已撤销最近一次记录");
 }catch(err){console.error("undoHabit failed",err);toast("撤销失败，请重试")}
 finally{habitActionLocks.delete(lockKey)}
}
function completedCountToday(){return activeHabits().filter(h=>habitStatus(h,localDateKey(new Date()))==="complete").length}
function renderToday(){const list=activeHabits(),date=localDateKey(new Date()),done=completedCountToday(),pct=list.length?Math.round(done/list.length*100):0;$("#today-progress").textContent=`${done} / ${list.length}`;$("#today-percent").textContent=pct+"%";
 $("#today-habits").innerHTML=list.length?list.map(h=>{const count=habitCount(h.id,date),status=habitStatus(h,date),desc=h.type==="once"?"每日一次":h.type==="target"?`每日目标 ${h.target} 次`:"每日多次 · 仅记录";return `<div class="habit-row"><div class="habit-icon">${esc(h.emoji||"✨")}</div><div class="habit-main"><b>${esc(h.name)}</b><small>${desc}</small>${h.type==="target"?`<div class="progress"><i style="width:${Math.min(100,count/h.target*100)}%"></i></div>`:""}</div>${h.type==="once"?`<span class="status ${status==="complete"?"yes":"no"}">${status==="complete"?"已完成":"待完成"}</span>`:`<span class="count">${count}<small>${h.type==="target"?" / "+h.target:" 次"}</small></span>`}<div class="habit-actions">${isPhoneView()?`${h.type!=="once"?`<button class="round minus" data-undo="${h.id}" title="撤销最近一次">−</button>`:""}${h.type==="once"?(status==="complete"?`<button class="round done" data-cancel-once="${h.id}" title="取消今日打卡">↶</button>`:`<button class="round" data-record="${h.id}" title="今日打卡">○</button>`):`<button class="round" data-record="${h.id}" title="记录一次">＋</button>`}`:""}</div></div>`}).join(""):`<div class="empty">还没有打卡项目。点击右上角「添加项目」创建第一个习惯。</div>`;
 $$("[data-record]").forEach(b=>b.onclick=()=>recordHabit(activeHabits().find(h=>h.id===b.dataset.record)));$$("[data-cancel-once]").forEach(b=>b.onclick=()=>cancelOnceHabit(activeHabits().find(h=>h.id===b.dataset.cancelOnce)));$$("[data-undo]").forEach(b=>b.onclick=()=>undoHabit(activeHabits().find(h=>h.id===b.dataset.undo)));
 const todays=moods.filter(m=>m.date===date).sort((a,b)=>b.createdAt.localeCompare(a.createdAt));$("#today-moods").innerHTML=todays.map(m=>`<div class="mood-entry"><span class="mood-emoji">${MOODS[m.mood]||"🙂"}</span><div><b>${esc(m.mood)}</b><small>${fmtTime(m.createdAt)} · ${esc(m.note||"未添加文字")}</small></div></div>`).join("")||`<div class="hint">今天还没有心情记录。</div>`;
 const running=timeEntries.filter(t=>t.status==="running");$("#today-running").innerHTML=running.slice(0,3).map(t=>`<div class="timer-row"><i class="pulse"></i><div class="timer-main"><b>${esc(t.title)}</b><small>正在计时</small></div><span class="timer-time">${fmtDuration(elapsed(t))}</span></div>`).join("")||`<div class="empty">目前没有正在运行的计时。</div>`;
}
async function saveMood(){const note=$("#mood-note").value.trim();await put("moods",{id:newId(),date:localDateKey(new Date()),mood:selectedMood,note,createdAt:isoNow()});$("#mood-note").value="";await refresh();renderToday();renderCalendarOverview();toast("心情已保存")}
function renderMoodOptions(){$$("#mood-options [data-mood]").forEach(b=>b.classList.toggle("selected",b.dataset.mood===selectedMood))}
function selectedHabits(){const active=activeHabits(),ids=settings.selectedHabitIds;const valid=ids.filter(id=>active.some(h=>h.id===id));return valid.map(id=>active.find(h=>h.id===id))}
async function saveSettings(){await put("settings",{key:"app",value:settings})}
function renderPicker(){const selected=selectedHabits();$("#selected-count").textContent=selected.length+" 已选择";$("#calendar-picker").innerHTML=activeHabits().map(h=>{const i=settings.selectedHabitIds.indexOf(h.id),checked=i>=0;return `<div class="picker-row"><label><input type="checkbox" data-select-habit="${h.id}" ${checked?"checked":""}><span class="picker-name">${esc(h.emoji||"✨")} ${esc(h.name)}</span></label>${checked?`<span class="order"><button data-move="${h.id}" data-dir="-1" ${i===0?"disabled":""}>↑</button><button data-move="${h.id}" data-dir="1" ${i===selected.length-1?"disabled":""}>↓</button></span>`:""}</div>`}).join("");
 $$("[data-select-habit]").forEach(b=>b.onchange=async()=>{if(b.checked){if(!settings.selectedHabitIds.includes(b.dataset.selectHabit))settings.selectedHabitIds.push(b.dataset.selectHabit)}else settings.selectedHabitIds=settings.selectedHabitIds.filter(x=>x!==b.dataset.selectHabit);await saveSettings();renderCalendar()});
 $$("[data-move]").forEach(b=>b.onclick=async()=>{let a=settings.selectedHabitIds,i=a.indexOf(b.dataset.move),j=i+Number(b.dataset.dir);if(j<0||j>=a.length)return;[a[i],a[j]]=[a[j],a[i]];await saveSettings();renderCalendar()});
}
function renderMatrix(){renderPicker();const year=viewMonth.getFullYear(),month=viewMonth.getMonth(),days=new Date(year,month+1,0).getDate(),selected=selectedHabits();const header=Array.from({length:days},(_,i)=>{const d=new Date(year,month,i+1),s=d.getDay()===0?" week-end":"";return `<div class="matrix-day-head${s}">${i+1}<small>${["日","一","二","三","四","五","六"][d.getDay()]}</small></div>`}).join("");
 let rows=selected.map(h=>{const cells=Array.from({length:days},(_,i)=>{const d=new Date(year,month,i+1),date=localDateKey(d),status=habitStatus(h,date),week=d.getDay()===0?" week-end":"";return `<button class="cell ${status}${week}" data-cell-habit="${h.id}" data-cell-date="${date}" title="${esc(h.name)} · ${date} · ${habitCount(h.id,date)} 次"></button>`}).join("");return `<div class="matrix-row" style="--days:${days}"><div class="matrix-habit"><b>${esc(h.emoji||"✨")} ${esc(h.name)}</b><small>${h.type==="once"?"每日一次":h.type==="target"?`目标 ${h.target} 次`:"无目标计数"}</small></div><div class="matrix-cells">${cells}</div></div>`}).join("");
 $("#habit-matrix").innerHTML=`<div class="matrix-header" style="--days:${days}"><div class="matrix-label">习惯 / 日期</div><div class="matrix-days">${header}</div></div>${rows||`<div class="empty">请先在左侧选择至少一个习惯。</div>`}`;
 $$("[data-cell-date]").forEach(b=>b.onclick=()=>showCellDetail(b.dataset.cellHabit,b.dataset.cellDate));
}
function showCellDetail(habitId,date){const h=habits.find(x=>x.id===habitId);if(!h)return;const count=habitCount(habitId,date),status=habitStatus(h,date),ev=eventsFor(habitId,date);const text=status==="complete"?"已完成":status==="partial"?"有记录，未达目标":"无记录";$("#matrix-detail").innerHTML=`<div class="detail-head"><b>${esc(h.emoji||"✨")} ${esc(h.name)}</b><span>${fmtDate(date)}</span><strong>${text}${h.type==="target"?` · ${count}/${h.target} 次`:h.type==="count"?` · ${count} 次`:""}</strong></div>${ev.length?`<div class="event-list">${ev.map((e,i)=>`<span class="event-pill">${i+1}. ${fmtTime(e.createdAt)}</span>`).join("")}</div>`:`<p class="hint" style="margin-top:9px">当天没有有效打卡记录。</p>`}`}
function renderCalendarOverview(){const y=viewMonth.getFullYear(),m=viewMonth.getMonth(),offset=(new Date(y,m,1).getDay()+6)%7,total=new Date(y,m+1,0).getDate();$("#month-label").textContent=`${y}年${m+1}月`;let html=["一","二","三","四","五","六","日"].map(x=>`<div class="weekday">${x}</div>`).join("");for(let i=0;i<42;i++){let day=i-offset+1,d=new Date(y,m,day),date=localDateKey(d),inside=day>0&&day<=total,hasHabit=habitEvents.some(e=>e.date===date&&!e.undone),hasMood=moods.some(x=>x.date===date),hasTime=timeEntries.some(x=>localDateKey(new Date(x.startAt))===date);html+=`<button class="daybox ${inside?"":"dim"} ${date===localDateKey(new Date())?"today":""}" data-overview-date="${date}">${d.getDate()}<div class="dots">${hasHabit?'<i class="dot blue"></i>':""}${hasMood?'<i class="dot yellow"></i>':""}${hasTime?'<i class="dot purple"></i>':""}</div></button>`}$("#month-calendar").innerHTML=html;$$("[data-overview-date]").forEach(b=>b.onclick=()=>{const date=b.dataset.overviewDate;selectedDate=date;const d=fmtDate(date),ms=moods.filter(x=>x.date===date),hs=activeHabits().map(h=>`${esc(h.name)}：${habitCount(h.id,date)} 次`).join("<br>"),ts=timeEntries.filter(t=>localDateKey(new Date(t.startAt))===date);$("#matrix-detail").innerHTML=`<b>${d}</b><p>${hs||"无习惯记录"}</p><p>${ms.length} 条心情记录</p><p>${ts.length} 条时间记录</p>`})}
function renderCalendar(){renderMatrix();renderCalendarOverview()}
function elapsed(t){return (t.accumulatedMs||0)+(t.status==="running"&&t.runningSince?Date.now()-new Date(t.runningSince).getTime():0)}
function fmtDuration(ms){let n=Math.max(0,Math.floor(ms/1000)),h=Math.floor(n/3600),m=Math.floor(n%3600/60),s=n%60;return [h,m,s].map(x=>String(x).padStart(2,"0")).join(":")}
async function startTimer(title){if(!title.trim()){toast("请先填写活动名称");return}await put("timeEntries",{id:newId(),title:title.trim(),status:"running",startAt:isoNow(),runningSince:isoNow(),accumulatedMs:0,note:"",source:"timer"});$("#timer-name").value="";await refresh();renderTime();renderToday();toast("计时已开始")}
async function timerAction(id,action){const t=timeEntries.find(x=>x.id===id);if(!t)return;if(action==="pause"){t.accumulatedMs=elapsed(t);t.status="paused";t.runningSince=null;t.pausedAt=isoNow()}else if(action==="resume"){t.status="running";t.runningSince=isoNow();t.pausedAt=null}else if(action==="stop"){t.accumulatedMs=elapsed(t);t.status="completed";t.runningSince=null;t.endAt=isoNow()}await put("timeEntries",t);await refresh();renderTime();renderToday();toast(action==="stop"?"计时已结束":action==="pause"?"已暂停":"继续计时")}
function renderTime(){const running=timeEntries.filter(t=>t.status==="running"||t.status==="paused");$("#running-timers").innerHTML=running.map(t=>`<div class="timer-row"><i class="pulse"></i><div class="timer-main"><b>${esc(t.title)}</b><small>${t.status==="running"?"正在计时":"已暂停"}</small></div><span class="timer-time">${fmtDuration(elapsed(t))}</span>${t.status==="running"?`<button class="btn small" data-timer-action="pause" data-id="${t.id}">暂停</button>`:`<button class="btn small" data-timer-action="resume" data-id="${t.id}">继续</button>`}<button class="btn small" data-timer-action="stop" data-id="${t.id}">结束</button></div>`).join("")||`<div class="empty">目前没有运行中的计时器。</div>`;
 const history=timeEntries.filter(t=>t.status==="completed"||t.source==="manual").sort((a,b)=>b.startAt.localeCompare(a.startAt));$("#time-history").innerHTML=history.length?`<table class="table"><thead><tr><th>活动</th><th>日期</th><th>开始</th><th>结束</th><th>时长</th><th>来源</th></tr></thead><tbody>${history.map(t=>`<tr><td>${esc(t.title)}</td><td>${localDateKey(new Date(t.startAt))}</td><td>${fmtTime(t.startAt)}</td><td>${t.endAt?fmtTime(t.endAt):"—"}</td><td>${fmtDuration(t.accumulatedMs||0)}</td><td>${t.source==="manual"?"手动补录":"计时器"}</td></tr>`).join("")}</tbody></table>`:`<div class="empty">还没有已完成的时间记录。</div>`;
 $$("[data-timer-action]").forEach(b=>b.onclick=()=>timerAction(b.dataset.id,b.dataset.timerAction))}
async function manualTime(e){
 e.preventDefault();
 const form=e.currentTarget;
 try{
  const title=String(form.elements.namedItem("title")?.value||"").trim();
  const startValue=String(form.elements.namedItem("start")?.value||"").trim();
  const endValue=String(form.elements.namedItem("end")?.value||"").trim();
  const note=String(form.elements.namedItem("note")?.value||"");
  if(!title||!startValue||!endValue){toast("请填写活动名称、开始时间和结束时间");return}
  // datetime-local values are local wall-clock time; Date parses them in the browser's local timezone.
  const start=new Date(startValue),end=new Date(endValue);
  if(Number.isNaN(start.getTime())||Number.isNaN(end.getTime())){toast("时间格式无法识别，请重新选择日期和时间");return}
  if(end.getTime()<=start.getTime()){toast("结束时间必须晚于开始时间");return}
  const entry={id:newId(),title,status:"completed",startAt:start.toISOString(),endAt:end.toISOString(),accumulatedMs:end.getTime()-start.getTime(),note,source:"manual"};
  await put("timeEntries",entry);
  await refresh();
  form.reset();
  renderAll();
  toast("时间记录已保存");
 }catch(err){console.error("manualTime failed",err);toast(`保存失败：${err?.message||"请检查浏览器存储权限"}`)}
}
function renderHabitsManagement(){$("#habit-management").innerHTML=activeHabits().length?activeHabits().map(h=>`<div class="habit-row"><div class="habit-icon">${esc(h.emoji||"✨")}</div><div class="habit-main"><b>${esc(h.name)}</b><small>${h.type==="once"?"每日一次":h.type==="target"?`每日目标 ${h.target} 次`:"每日多次 · 无目标"}</small></div><button class="btn small" data-edit="${h.id}">编辑</button><button class="btn small danger" data-archive="${h.id}">归档</button></div>`).join(""):`<div class="empty">还没有项目，创建第一个打卡习惯吧。</div>`;$$("[data-edit]").forEach(b=>b.onclick=()=>openHabitModal(b.dataset.edit));$$("[data-archive]").forEach(b=>b.onclick=async()=>{const h=habits.find(x=>x.id===b.dataset.archive);if(!confirm(`归档「${h.name}」？历史记录会保留。`))return;h.archived=true;await put("habits",h);await refresh();renderAll();toast("项目已归档")})}
function openHabitModal(id=null){editingHabitId=id;const form=$("#habit-form");form.reset();$("#habit-modal-title").textContent=id?"编辑打卡项目":"新建打卡项目";if(id){const h=habits.find(x=>x.id===id);form.elements.name.value=h.name;form.elements.emoji.value=h.emoji||"✨";form.elements.type.value=h.type;form.elements.target.value=h.target||8}$("#target-field").style.display=form.elements.type.value==="target"?"grid":"none";$("#habit-modal").classList.add("open")}
async function saveHabit(e){e.preventDefault();const f=e.currentTarget,name=f.elements.name.value.trim(),type=f.elements.type.value,target=Number(f.elements.target.value)||1;if(!name){toast("请填写项目名称");return}if(type==="target"&&target<1){toast("目标次数至少为 1");return}if(editingHabitId){const h=habits.find(x=>x.id===editingHabitId);h.name=name;h.emoji=f.elements.emoji.value.trim()||"✨";h.type=type;h.target=type==="target"?target:null;await put("habits",h)}else{const h={id:newId(),name,emoji:f.elements.emoji.value.trim()||"✨",type,target:type==="target"?target:null,archived:false,createdAt:isoNow(),order:habits.length?Math.max(...habits.map(x=>x.order||0))+1:0};await put("habits",h);if(!settings.selectedHabitIds.includes(h.id))settings.selectedHabitIds.push(h.id);await saveSettings()}$("#habit-modal").classList.remove("open");await refresh();renderAll();toast("项目已保存")}
function renderStats(){const active=activeHabits(),today=localDateKey(new Date()),month=new Date(),year=month.getFullYear(),m=month.getMonth(),monthEvents=habitEvents.filter(e=>!e.undone&&e.date.startsWith(`${year}-${String(m+1).padStart(2,"0")}`)),monthMoods=moods.filter(x=>x.date.startsWith(`${year}-${String(m+1).padStart(2,"0")}`)),done=completedCountToday(),pct=active.length?Math.round(done/active.length*100):0,totalTime=timeEntries.reduce((sum,t)=>sum+(t.accumulatedMs||0)+(t.status==="running"?elapsed(t)-(t.accumulatedMs||0):0),0);
 $("#stats-cards").innerHTML=`<div class="card"><div class="stat-label">今日习惯完成率</div><div class="stat-number">${pct}%</div><p class="hint">${done}/${active.length} 个习惯完成</p></div><div class="card"><div class="stat-label">本月打卡次数</div><div class="stat-number">${monthEvents.length}</div><p class="hint">已撤销记录不计入</p></div><div class="card"><div class="stat-label">本月心情记录</div><div class="stat-number">${monthMoods.length}</div><p class="hint">多次记录均计入</p></div><div class="card"><div class="stat-label">累计时间</div><div class="stat-number">${(totalTime/3600000).toFixed(1)}h</div><p class="hint">包含当前计时任务</p></div>`;
 $("#stats-habits").innerHTML=active.length?`<table class="table"><thead><tr><th>习惯</th><th>完成天数</th><th>有记录天数</th><th>本月完成率</th></tr></thead><tbody>${active.map(h=>{const s=monthHabitStats(h,year,m);return `<tr><td>${esc(h.emoji||"✨")} ${esc(h.name)}</td><td>${s.completed}</td><td>${s.recorded}</td><td>${s.rate}%</td></tr>`}).join("")}</tbody></table>`:`<div class="empty">创建习惯后，这里会显示真实统计。</div>`;
 const moodCounts=Object.keys(MOODS).map(mood=>({mood,count:monthMoods.filter(x=>x.mood===mood).length}));$("#stats-moods").innerHTML=moodCounts.map(x=>`<div class="stat-row" style="display:flex;justify-content:space-between;padding:8px 0;border-bottom:1px solid var(--line);font-size:10px"><span>${MOODS[x.mood]} ${x.mood}</span><b>${x.count}</b></div>`).join("")}
function renderDataInfo(){$("#data-info").innerHTML=`<p>数据库：IndexedDB</p><p>当前项目：${habits.length} 个（含已归档）</p><p>打卡事件：${habitEvents.length} 条（含撤销历史）</p><p>心情记录：${moods.length} 条</p><p>时间记录：${timeEntries.length} 条</p><p>设备同步：暂未启用</p>`}
function renderAll(){applyDeviceMode();renderToday();renderCalendar();renderStats();renderTime();renderHabitsManagement();renderDataInfo()}
function navigate(page){currentPage=page;$$(".page").forEach(p=>p.classList.toggle("active",p.id===`page-${page}`));$$("[data-page]").forEach(b=>b.classList.toggle("active",b.dataset.page===page));const titles={today:"今天，过得怎么样？",calendar:"习惯日历",stats:"统计概览",time:"时间追踪",habits:"项目管理",data:"数据管理"};$("#page-title").textContent=titles[page]||"Daily Tracker";if(page==="stats")renderStats();if(page==="calendar")renderCalendar()}
function exportPayload(){return {app:"Daily Tracker",schemaVersion:1,exportedAt:isoNow(),data:{habits,habitEvents,moods,timeEntries,settings}}}
function downloadJSON(obj,name){const blob=new Blob([JSON.stringify(obj,null,2)],{type:"application/json"}),url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1500)}
async function exportData(){downloadJSON(exportPayload(),`daily-tracker-backup-${localDateKey(new Date())}.json`);toast("备份文件已导出")}
function validateImport(x){if(!x||x.app!=="Daily Tracker"||x.schemaVersion!==1||!x.data)throw new Error("不支持的备份版本");const d=x.data;if(typeof d.settings.initialized!=="boolean")d.settings.initialized=true;if(!["habits","habitEvents","moods","timeEntries"].every(k=>Array.isArray(d[k]))||!d.settings||!Array.isArray(d.settings.selectedHabitIds))throw new Error("备份数据结构不完整");const ids=new Set(d.habits.map(h=>h.id));if(d.habitEvents.some(e=>!ids.has(e.habitId)||!e.date||!e.createdAt))throw new Error("打卡事件引用了不存在的项目");if(d.moods.some(m=>!m.id||!m.date||!m.createdAt||!m.mood))throw new Error("心情记录字段不完整");if(d.timeEntries.some(t=>!t.id||!t.startAt||!t.title))throw new Error("时间记录字段不完整");return d}
async function importData(file){const x=JSON.parse(await file.text()),d=validateImport(x);if(!confirm("导入将替换当前设备的全部 Daily Tracker 数据。建议先导出当前备份。确定继续吗？"))return;for(const s of STORES)await clearStore(s);for(const v of d.habits)await put("habits",v);for(const v of d.habitEvents)await put("habitEvents",v);for(const v of d.moods)await put("moods",v);for(const v of d.timeEntries)await put("timeEntries",v);await put("settings",{key:"app",value:d.settings});await refresh();renderAll();toast("数据导入成功")}
async function clearData(){if(!confirm("确定清空当前浏览器中的全部 Daily Tracker 数据？此操作不可撤销。"))return;for(const s of STORES)await clearStore(s);habits=[];habitEvents=[];moods=[];timeEntries=[];settings={selectedHabitIds:[],initialized:true};await saveSettings();renderAll();toast("本地数据已清空")}
function bind(){ $$("[data-page]").forEach(b=>b.onclick=()=>navigate(b.dataset.page));$$("[data-go]").forEach(b=>b.onclick=()=>navigate(b.dataset.go));$("#today-add-habit").onclick=$("#create-habit").onclick=()=>openHabitModal();$("#habit-cancel").onclick=()=>$("#habit-modal").classList.remove("open");$("#habit-form").onsubmit=saveHabit;$("#habit-form").elements.type.onchange=()=>$("#target-field").style.display=$("#habit-form").elements.type.value==="target"?"grid":"none";
 $("#mood-options").onclick=e=>{const b=e.target.closest("[data-mood]");if(!b)return;selectedMood=b.dataset.mood;renderMoodOptions()};$("#save-mood").onclick=saveMood;
 $("#month-prev").onclick=()=>{viewMonth.setMonth(viewMonth.getMonth()-1);renderCalendar()};$("#month-next").onclick=()=>{viewMonth.setMonth(viewMonth.getMonth()+1);renderCalendar()};
 $("#timer-start").onclick=()=>startTimer($("#timer-name").value);$("#manual-time-form").onsubmit=manualTime;
 $("#export-data").onclick=exportData;$("#import-trigger").onclick=()=>$("#import-file").click();$("#import-file").onchange=async e=>{const f=e.target.files?.[0];if(!f)return;try{await importData(f)}catch(err){alert("导入失败："+err.message)}e.target.value=""};$("#clear-data").onclick=clearData;
}
async function boot(){bind();applyDeviceMode();window.addEventListener("resize",applyDeviceMode);$("#today-label").textContent=new Date().toLocaleDateString("zh-CN",{year:"numeric",month:"long",day:"numeric"});try{db=await openDB();await refresh();if(!settings.initialized){if(!settings.selectedHabitIds.length)settings.selectedHabitIds=activeHabits().map(h=>h.id);settings.initialized=true;await saveSettings()}$("#db-status").textContent="IndexedDB · 本地模式";renderAll();if("serviceWorker" in navigator&&location.protocol!=="file:"){
  const isLocal=location.hostname==="127.0.0.1"||location.hostname==="localhost";
  if(isLocal){
   // Local development should always load the current files directly.
   // Remove stale service workers left by previous builds; preserve IndexedDB.
   const regs=await navigator.serviceWorker.getRegistrations();
   if(regs.length){await Promise.all(regs.map(r=>r.unregister()));if(navigator.serviceWorker.controller&&!sessionStorage.getItem("dt_sw_cleanup_reload")){sessionStorage.setItem("dt_sw_cleanup_reload","1");location.reload();return}}
  }else{
   navigator.serviceWorker.register("./sw.js?v=1.1.0").catch(err=>console.warn("Service worker registration failed",err));
  }
 }}catch(e){$("#db-status").textContent="数据库不可用";console.error(e);alert("无法初始化本地数据库。请使用 localhost 或 HTTPS 打开应用。")}}
bindClock();function bindClock(){setInterval(()=>{if(db){if(currentPage==="today")renderToday();if(currentPage==="time")renderTime()}},1000)}
document.addEventListener("DOMContentLoaded",boot);
})();