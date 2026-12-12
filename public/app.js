const socket = io();
const $ = id => document.getElementById(id);
let room = null, playerId = null, selected = null, latestState = null;
const options = [
  ["property","Gayrimenkul","5.000 ₺ maliyet · 6.000 ₺ varlık + 1.000 ₺ kira"],
  ["stocks","Borsa","5.000 ₺ yatırım · piyasa değişkenliği"],
  ["startup","Girişimcilik","7.000 ₺ maliyet · yüksek risk, yüksek getiri"],
  ["gold","Altın","4.000 ₺ yatırım · değer değişimi"],
  ["bank","Banka","Nakit bakiyene tur başına %5 faiz"]
];
function showError(message){$("entryError").textContent=message||""}
function enter(result){
  if(!result.ok){showError(result.error);return}
  room=result.code;playerId=result.playerId;
  $("entry").classList.add("hidden");$("game").classList.remove("hidden");$("code").textContent=room;
  socket.emit("reconnectRoom",{code:room,playerId},()=>{});
}
$("create").onclick=()=>socket.emit("createRoom",{name:$("name").value},enter);
$("join").onclick=()=>socket.emit("joinRoom",{name:$("name").value,code:$("roomCode").value},enter);
$("copy").onclick=async()=>{try{await navigator.clipboard.writeText(room);$("copy").textContent="Kopyalandı"}catch{$("copy").textContent=room}};
$("start").onclick=()=>socket.emit("startGame",{code:room},r=>{if(!r.ok)alert(r.error)});
$("submit").onclick=()=>{if(!selected)return; $("submit").disabled=true;socket.emit("submitChoice",{code:room,playerId,choice:selected},r=>{if(!r.ok){$("choiceStatus").textContent=r.error;$("submit").disabled=false}else{$("choiceStatus").textContent="Kararın kilitlendi. Diğer oyuncular bekleniyor."}})};
function renderChoices(){
  $("choices").innerHTML="";
  options.forEach(([id,title,desc])=>{
    const el=document.createElement("label");el.className="choice"+(selected===id?" selected":"");
    el.innerHTML=`<input type="radio" name="choice"><strong>${title}</strong><span>${desc}</span>`;
    el.onclick=()=>{selected=id;renderChoices();$("submit").disabled=false};
    $("choices").append(el);
  });
}
function render(state){
  latestState=state;$("code").textContent=state.code;$("round").textContent=state.status==="lobby"?"Lobi":state.status==="finished"?"Tamamlandı":`${state.round}/10`;
  $("playerCount").textContent=`${state.players.length}/4`;
  $("players").innerHTML=state.players.map(p=>`<div class="player"><strong>${escapeHtml(p.name)} ${p.ready?"· ✓":""}</strong><span>Nakit: ${p.cash.toLocaleString("tr-TR")} ₺</span><b>Servet ${p.netWorth.toLocaleString("tr-TR")} ₺</b></div>`).join("");
  $("start").classList.toggle("hidden",!state.canStart);
  $("lobbyHint").textContent=state.status==="lobby"?"Oda kodunu arkadaşlarınla paylaş. Dört oyuncu katılınca oyunu başlat.":state.status==="finished"?"Oyun tamamlandı! Nihai servetler yukarıda.":"Tüm oyuncuların kararları gizlidir.";
  $("market").classList.toggle("hidden",state.status==="lobby"||state.status==="finished");
  $("event").textContent=`Ekonomik gelişme: ${state.event||"Kararlar bekleniyor."}`;
  const me=state.players.find(p=>p.id===playerId);
  if(me?.ready){$("submit").disabled=true;$("choiceStatus").textContent="Kararın kilitlendi. Diğer oyuncular bekleniyor."}
  else if(state.status==="playing"){$("submit").disabled=!selected;$("choiceStatus").textContent="Bu tur için bir yatırım seç."}
  if(state.lastResults?.length){
    $("results").classList.remove("hidden");
    $("resultList").innerHTML=state.lastResults.map(r=>`<div class="result"><strong>${escapeHtml(r.playerName)} — ${escapeHtml(r.choice)}</strong><p class="sub">${escapeHtml(r.message)}</p></div>`).join("");
  }
  if(state.status==="playing"&&state.lastResults?.length){selected=null;renderChoices()}
}
function escapeHtml(s){return String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}
socket.on("state",render);
socket.on("roundResults",data=>{selected=null;$("results").classList.remove("hidden");$("resultList").innerHTML=data.results.map(r=>`<div class="result"><strong>${escapeHtml(r.playerName)} — ${escapeHtml(r.choice)}</strong><p class="sub">${escapeHtml(r.message)}</p></div>`).join("");});
renderChoices();
