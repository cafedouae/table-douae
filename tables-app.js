/* ================================================================
   ÉTAT GLOBAL
================================================================ */
let currentUser = null;
let pinBuffer = "";
let tables = [];
let openOrders = {};      // { table_id: order }
let categories = [];
let products = [];
let activeSection = "cafe";
let currentTableId = null;
let orderCart = [];       // items en cours d'ajout sur la table ouverte
let orderSection = "all";
let orderCat = "all";

const ROLES = { admin:"Admin", gerant:"Gérant", serveur:"Serveur" };
const MGR = ["admin","gerant"];
const TERRASSE_CATS = ["tacos","crêpes","crepes","glaces","desserts","boissons fresh","matcha club","matcha","terrasse"];

function stripA(s){ return (s||"").normalize("NFD").replace(/[\u0300-\u036f]/g,""); }
function isTerrasseCat(name){ const n=stripA(name||"").toLowerCase(); return TERRASSE_CATS.some(t=>n.includes(stripA(t))); }
function catSection(cid){ const c=categories.find(x=>x.id===cid); return c&&isTerrasseCat(c.name)?"terrasse":"cafe"; }

/* ── HELPERS ── */
function dh(n){ return (Number(n)||0).toFixed(2).replace(".",",")+" DH"; }
function pad(n){ return String(n).padStart(2,"0"); }
function todayStr(d=new Date()){ return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`; }
function fmtTime(iso){ const d=new Date(iso); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; }
function elapsedMin(iso){ return Math.floor((Date.now()-new Date(iso).getTime())/60000); }
function isSoir(iso){ const h=new Date(iso).getHours(); return h>=14||h<4; }
function isMatin(iso){ const h=new Date(iso).getHours(); return h>=8&&h<14; }
function businessDate(iso){ const d=new Date(iso); if(d.getHours()<4) d.setDate(d.getDate()-1); return todayStr(d); }

function toast(msg,type=""){
  const t=document.getElementById("toast");
  t.textContent=msg; t.className="toast"+(type?` ${type}`:"");
  clearTimeout(t._t); t._t=setTimeout(()=>t.classList.add("hidden"),2800);
}
function openModal(html){
  document.getElementById("modal-inner").innerHTML=html;
  document.getElementById("modal-bg").classList.add("active");
}
function closeModal(){ document.getElementById("modal-bg").classList.remove("active"); }
document.getElementById("modal-bg").addEventListener("click",e=>{ if(e.target.id==="modal-bg") closeModal(); });

function tickClock(){
  const d=new Date();
  const el=document.getElementById("clock");
  if(el) el.textContent=`${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
setInterval(tickClock,1000); tickClock();

/* ================================================================
   ICONS
================================================================ */
const ICON_MAP=[
  [["cappuccino","macchiato","latte","café au lait"],"🥛"],
  [["express","espresso","americano","ristretto","café","cafe"],"☕"],
  [["thé","the","infusion","tisane","matcha"],"🍵"],
  [["smoothie","milkshake"],"🧋"],
  [["jus"],"🧃"],
  [["soda","coca","cola","sprite","limonade","boisson","peach","broad","broud"],"🥤"],
  [["eau"],"💧"],
  [["croissant"],"🥐"],
  [["sandwich","panini","club"],"🥪"],
  [["tacos"],"🌮"],
  [["crepe","crêpe"],"🥞"],
  [["beignet","donut"],"🍩"],
  [["gateau","gâteau","cake","cheesecake"],"🍰"],
  [["muffin","cupcake"],"🧁"],
  [["cookie","biscuit","brownie"],"🍪"],
  [["glace","sorbet","boule"],"🍨"],
  [["pizza"],"🍕"],
];
function getIcon(p){
  if(p.icon) return p.icon;
  const n=stripA(p.name||"").toLowerCase();
  for(const [kws,ic] of ICON_MAP){ if(kws.some(k=>n.includes(stripA(k)))) return ic; }
  const cn=stripA(categories.find(c=>c.id===p.category_id)?.name||"").toLowerCase();
  if(cn.includes("cafe")) return "☕";
  if(cn.includes("fresh")||cn.includes("boisson")) return "🥤";
  if(cn.includes("the")||cn.includes("matcha")) return "🍵";
  if(cn.includes("tacos")) return "🌮";
  if(cn.includes("crepe")) return "🥞";
  if(cn.includes("glace")) return "🍨";
  if(cn.includes("dessert")) return "🍰";
  return "🍽️";
}

/* ================================================================
   PIN LOGIN
================================================================ */
function buildPinPad(){
  const keys=["1","2","3","4","5","6","7","8","9","⌫","0","✓"];
  const wrap=document.getElementById("pin-keys"); wrap.innerHTML="";
  keys.forEach(k=>{
    const b=document.createElement("button");
    b.className="pin-key"; b.textContent=k;
    b.onclick=()=>handlePin(k);
    wrap.appendChild(b);
  });
}
function updateDots(){
  document.querySelectorAll(".pin-dot").forEach((d,i)=>d.classList.toggle("filled",i<pinBuffer.length));
}
function handlePin(k){
  if(k==="⌫"){ pinBuffer=pinBuffer.slice(0,-1); updateDots(); return; }
  if(k==="✓"){ tryLogin(); return; }
  if(pinBuffer.length<4){ pinBuffer+=k; updateDots(); }
  if(pinBuffer.length===4) setTimeout(tryLogin,100);
}
async function tryLogin(){
  const {data}=await sb.from("employees").select("*").eq("pin",pinBuffer).eq("active",true).maybeSingle();
  if(!data){ document.getElementById("pin-err").textContent="Code incorrect"; pinBuffer=""; updateDots(); return; }
  currentUser={id:data.id,name:data.name,role:data.role};
  document.getElementById("login-screen").classList.add("hidden");
  document.getElementById("app").classList.add("active");
  document.getElementById("who-label").textContent="👤 "+currentUser.name;
  if(MGR.includes(currentUser.role)){
    document.querySelectorAll(".admin-only").forEach(el=>el.style.display="");
  }
  await Promise.all([loadCategories(), loadProducts(), loadTables()]);
  initRealtime();
  setSection("cafe");
}
document.getElementById("btn-logout").onclick=()=>{
  currentUser=null; pinBuffer="";
  document.getElementById("login-screen").classList.remove("hidden");
  document.getElementById("app").classList.remove("active");
  updateDots();
  document.getElementById("pin-err").textContent="";
};

/* ================================================================
   SECTIONS / NAV
================================================================ */
document.querySelectorAll(".sec-tab[data-sec]").forEach(btn=>{
  btn.addEventListener("click",()=>setSection(btn.dataset.sec));
});
function setSection(sec){
  activeSection=sec;
  document.querySelectorAll("#section-nav .sec-tab").forEach(b=>b.classList.toggle("active",b.dataset.sec===sec));
  document.getElementById("table-grid-wrap").style.display=(sec==="cafe"||sec==="terrasse")?"":"none";
  document.getElementById("legend").style.display=(sec==="cafe"||sec==="terrasse")?"":"none";
  document.getElementById("view-rapport").classList.toggle("active",sec==="rapport");
  document.getElementById("view-admin").classList.toggle("active",sec==="admin");
  if(sec==="cafe"||sec==="terrasse") renderTables();
  if(sec==="rapport") loadRapport();
  if(sec==="admin") loadAdminTables();
}

/* ================================================================
   LOAD DATA
================================================================ */
async function loadCategories(){
  const {data}=await sb.from("categories").select("*").order("sort_order");
  categories=data||[];
}
async function loadProducts(){
  const {data}=await sb.from("products").select("*").eq("active",true).order("name");
  products=data||[];
}
async function loadTables(){
  const {data:tbls}=await sb.from("restaurant_tables").select("*").eq("active",true).order("number");
  tables=tbls||[];
  // Charger toutes les commandes ouvertes
  const {data:orders}=await sb.from("table_orders").select("*,employees(name),table_order_items(*)").eq("status","open");
  openOrders={};
  (orders||[]).forEach(o=>{ openOrders[o.table_id]=o; });
  renderTables();
  updateSummary();
}

/* ================================================================
   TABLE GRID
================================================================ */
function renderTables(){
  const grid=document.getElementById("table-grid");
  const filtered=tables.filter(t=>t.section===activeSection);
  if(!filtered.length){ grid.innerHTML=`<div style="color:var(--ink3);text-align:center;padding:40px;grid-column:1/-1;font-size:13.5px;">Aucune table dans cette section.<br>Ajoute des tables depuis l\'admin.</div>`; return; }
  grid.innerHTML="";
  filtered.forEach(t=>{
    const order=openOrders[t.id];
    const occupied=!!order;
    const card=document.createElement("div");
    card.className=`table-card ${occupied?"occupied":"free"}`;
    let inner=``;
    if(!occupied) inner+=`<div class="free-dot"></div>`;
    else inner+=`<div class="occ-dot"></div>`;
    inner+=`<div class="tc-label">${t.label}</div>`;
    if(!occupied){
      inner+=`<div class="tc-status">Libre</div>`;
    } else {
      const items=order.table_order_items||[];
      const total=items.reduce((s,i)=>s+Number(i.subtotal),0);
      const min=elapsedMin(order.opened_at);
      inner+=`<div class="tc-server">${order.employees?.name||"—"}</div>`;
      inner+=`<div class="tc-total">${dh(total)}</div>`;
      inner+=`<div class="tc-time">${min<60?min+"min":`${Math.floor(min/60)}h${pad(min%60)}`}</div>`;
    }
    card.innerHTML=inner;
    card.onclick=()=>openTable(t);
    grid.appendChild(card);
  });
}
function updateSummary(){
  const total=tables.length;
  const occupied=Object.keys(openOrders).length;
  const el=document.getElementById("table-summary");
  if(el) el.textContent=`${occupied}/${total} occupées`;
}

/* ================================================================
   OUVRIR UNE TABLE
================================================================ */
async function openTable(table){
  const order=openOrders[table.id];
  currentTableId=table.id;
  orderCart=[];

  if(!order){
    // Table libre → nouvelle commande
    const {data:newOrder,error}=await sb.from("table_orders").insert({
      table_id:table.id, employee_id:currentUser.id, status:"open"
    }).select("*,employees(name),table_order_items(*)").single();
    if(error){ toast("Erreur ouverture table",true); return; }
    openOrders[table.id]=newOrder;
    renderTables();
    showOrderModal(table,newOrder);
  } else {
    // Table occupée → continuer la commande
    showOrderModal(table,order);
  }
}
function showOrderModal(table,order){
  const items=order.table_order_items||[];
  const total=items.reduce((s,i)=>s+Number(i.subtotal),0);
  const min=elapsedMin(order.opened_at);
  document.getElementById("om-title").textContent=`Table ${table.label}`;
  document.getElementById("om-sub").textContent=`${order.employees?.name||currentUser.name} · Ouverte depuis ${min<60?min+"min":`${Math.floor(min/60)}h${pad(min%60)}`}`;
  document.getElementById("ot-meta").textContent=`${order.employees?.name||currentUser.name} · ${fmtTime(order.opened_at)}`;
  document.getElementById("om-discount").value="";
  orderSection="all";
  orderCat="all";
  renderOrderCatTabs();
  renderOrderProducts();
  renderOrderTicket();
  document.getElementById("order-modal").classList.add("active");
  document.getElementById("btn-pay").onclick=()=>payTable(table,order);
}
function closeOrderModal(){
  document.getElementById("order-modal").classList.remove("active");
  currentTableId=null;
  orderCart=[];
}
function focusProducts(){
  const grid=document.querySelector(".om-grid");
  if(grid) grid.scrollIntoView({behavior:"smooth"});
}

/* ── SECTION FILTER INSIDE ORDER ── */
function setOrderSection(sec){
  orderSection=sec; orderCat="all";
  document.querySelectorAll("[data-osec]").forEach(b=>b.classList.toggle("active",b.dataset.osec===sec));
  renderOrderCatTabs();
  renderOrderProducts();
}

/* ── CATEGORIES INSIDE ORDER ── */
function renderOrderCatTabs(){
  const wrap=document.getElementById("om-cat-tabs"); wrap.innerHTML="";
  let cats=categories;
  if(orderSection==="cafe") cats=cats.filter(c=>!isTerrasseCat(c.name));
  if(orderSection==="terrasse") cats=cats.filter(c=>isTerrasseCat(c.name));
  const all=document.createElement("button");
  all.className="om-cat-tab"+(orderCat==="all"?" active":"");
  all.textContent="Tout"; all.onclick=()=>{ orderCat="all"; renderOrderCatTabs(); renderOrderProducts(); };
  wrap.appendChild(all);
  cats.forEach(c=>{
    const b=document.createElement("button");
    b.className="om-cat-tab"+(orderCat===c.id?" active":"");
    b.textContent=c.name;
    b.onclick=()=>{ orderCat=c.id; renderOrderCatTabs(); renderOrderProducts(); };
    wrap.appendChild(b);
  });
}

/* ── PRODUCTS INSIDE ORDER ── */
function renderOrderProducts(){
  const grid=document.getElementById("om-product-grid");
  let list=products;
  if(orderSection==="cafe") list=list.filter(p=>catSection(p.category_id)==="cafe");
  if(orderSection==="terrasse") list=list.filter(p=>catSection(p.category_id)==="terrasse");
  if(orderCat!=="all") list=list.filter(p=>p.category_id===orderCat);
  if(!list.length){ grid.innerHTML=`<div style="color:var(--ink3);font-size:12px;padding:16px;grid-column:1/-1;text-align:center;">Aucun produit</div>`; return; }
  grid.innerHTML="";
  list.forEach(p=>{
    const card=document.createElement("button");
    card.className="om-prod-card";
    card.innerHTML=`<div class="op-ico">${getIcon(p)}</div><div class="op-nm">${p.name}</div><div class="op-pr">${dh(p.price)}</div>`;
    card.onclick=()=>addToOrderCart(p);
    grid.appendChild(card);
  });
}

/* ── CART ── */
function addToOrderCart(p){
  const ex=orderCart.find(c=>c.pid===p.id);
  if(ex) ex.qty++;
  else orderCart.push({pid:p.id,name:p.name,price:p.price,qty:1,icon:getIcon(p)});
  renderOrderTicket();
}
function changeOrderQty(pid,d){
  const item=orderCart.find(c=>c.pid===pid);
  if(!item) return;
  const nq=item.qty+d;
  if(nq<=0) orderCart=orderCart.filter(c=>c.pid!==pid);
  else item.qty=nq;
  renderOrderTicket();
}
function renderOrderTicket(){
  // Combine existing order items + new cart items
  const orderId=currentTableId?openOrders[currentTableId]?.id:null;
  const existingItems=orderId?(openOrders[currentTableId]?.table_order_items||[]):[];

  const wrap=document.getElementById("om-items");
  const allItems=[
    ...existingItems.map(i=>({pid:i.product_id,name:i.product_name,price:Number(i.unit_price),qty:i.qty,icon:"🍽️",saved:true,eid:i.id})),
    ...orderCart.map(c=>({...c,saved:false}))
  ];

  if(!allItems.length){
    wrap.innerHTML=`<div style="color:var(--ink3);text-align:center;padding:20px;font-size:12.5px;">Ticket vide</div>`;
  } else {
    wrap.innerHTML=allItems.map(c=>`
      <div class="om-line">
        <span style="font-size:14px;margin-right:3px;">${c.icon||"🍽️"}</span>
        <span class="ol-name" style="${c.saved?"color:var(--ink)":"color:var(--orange);font-style:italic;"}">${c.name}${c.saved?"":" *"}</span>
        ${!c.saved?`<span class="ol-qty">
          <button class="ql-btn" onclick="changeOrderQty(${c.pid},-1)">−</button>
          <span style="min-width:16px;text-align:center;font-size:12px;">${c.qty}</span>
          <button class="ql-btn" onclick="changeOrderQty(${c.pid},1)">+</button>
        </span>`:`<span style="font-size:11px;color:var(--ink2);">×${c.qty}</span>`}
        <span class="om-price">${dh(c.price*c.qty)}</span>
        ${!c.saved?`<button class="om-rm" onclick="changeOrderQty(${c.pid},-${c.qty})">✕</button>`:""}
      </div>`).join("");
  }

  const savedTotal=existingItems.reduce((s,i)=>s+Number(i.subtotal),0);
  const cartTotal=orderCart.reduce((s,c)=>s+c.price*c.qty,0);
  const sub=savedTotal+cartTotal;
  const disc=Math.min(Number(document.getElementById("om-discount").value)||0,sub);
  document.getElementById("ot-sub").textContent=dh(sub);
  document.getElementById("ot-disc").textContent="−"+dh(disc);
  document.getElementById("ot-tot").textContent=dh(sub-disc);

  // Show save button if there are unsaved items
  const saveBtn=document.getElementById("btn-add-more");
  if(orderCart.length>0){
    saveBtn.textContent=`💾 Enregistrer ${orderCart.length} article${orderCart.length>1?"s":""}`;
    saveBtn.onclick=saveOrderCartItems;
    saveBtn.style.background="var(--violet)";
  } else {
    saveBtn.textContent="+ Ajouter des produits";
    saveBtn.onclick=focusProducts;
    saveBtn.style.background="var(--orange)";
  }
}

/* ── SAVE ITEMS TO DB ── */
async function saveOrderCartItems(){
  if(!orderCart.length) return;
  const order=openOrders[currentTableId];
  if(!order) return;
  const items=orderCart.map(c=>({
    order_id:order.id, product_id:c.pid, product_name:c.name,
    unit_price:c.price, qty:c.qty, subtotal:c.price*c.qty
  }));
  const {error}=await sb.from("table_order_items").insert(items);
  if(error){ toast("Erreur enregistrement",true); return; }
  // Reload order from DB
  const {data:updated}=await sb.from("table_orders").select("*,employees(name),table_order_items(*)").eq("id",order.id).single();
  openOrders[currentTableId]=updated;
  orderCart=[];
  renderOrderTicket();
  renderTables();
  toast(`${items.length} article${items.length>1?"s":""} ajouté${items.length>1?"s":""}  ✓`,"success");
}

/* ── PAY ── */
async function payTable(table,order){
  if(orderCart.length>0){
    await saveOrderCartItems();
    await new Promise(r=>setTimeout(r,300));
  }
  const currentOrder=openOrders[table.id];
  const items=currentOrder?.table_order_items||[];
  if(!items.length){ toast("Aucun article sur cette table",true); return; }

  const btn=document.getElementById("btn-pay");
  btn.disabled=true;

  try{
    const sub=items.reduce((s,i)=>s+Number(i.subtotal),0);
    const disc=Math.min(Number(document.getElementById("om-discount").value)||0,sub);
    const total=sub-disc;
    const pay=document.getElementById("om-payment").value;

    // Générer numéro de ticket
    const ds=todayStr().replace(/-/g,"");
    const start=new Date(); start.setHours(4,0,0,0);
    const {count}=await sb.from("table_tickets").select("*",{count:"exact",head:true}).gte("created_at",start.toISOString());
    const tnum=`TBL${ds}-${pad((count||0)+1)}`;

    // Insérer le ticket
    const {data:tk,error:e1}=await sb.from("table_tickets").insert({
      ticket_number:tnum, table_id:table.id, order_id:currentOrder.id,
      employee_id:currentUser.id, subtotal:sub, discount:disc, total, payment_method:pay
    }).select().single();
    if(e1) throw e1;

    // Copier les lignes dans table_ticket_items
    await sb.from("table_ticket_items").insert(items.map(i=>({
      ticket_id:tk.id, product_id:i.product_id, product_name:i.product_name,
      unit_price:i.unit_price, qty:i.qty, subtotal:i.subtotal
    })));

    // Fermer la commande
    await sb.from("table_orders").update({status:"paid",closed_at:new Date().toISOString()}).eq("id",currentOrder.id);

    // Imprimer
    printTableTicket(tk,items,sub,disc,total,pay,table.label,currentUser.name);

    // Libérer la table
    delete openOrders[table.id];
    closeOrderModal();
    renderTables();
    updateSummary();
    toast(`Table ${table.label} — ${dh(total)} encaissé ✓`,"success");
  } catch(err){
    console.error(err); toast("Erreur encaissement",true);
  } finally{ btn.disabled=false; }
}

/* ── CANCEL ORDER ── */
async function confirmCancelOrder(){
  if(!confirm("Annuler toute la commande de cette table ?")) return;
  const order=openOrders[currentTableId];
  if(!order) return;
  await sb.from("table_orders").update({status:"cancelled",closed_at:new Date().toISOString()}).eq("id",order.id);
  delete openOrders[currentTableId];
  closeOrderModal();
  renderTables();
  updateSummary();
  toast("Commande annulée");
}

/* ── PRINT ── */
function printTableTicket(tk,items,sub,disc,total,pay,tableLabel,serverName){
  const d=new Date(tk.created_at||Date.now());
  document.getElementById("print-area").innerHTML=`
    <div style="text-align:center;margin-bottom:8px;">
      <div style="font-size:18px;font-weight:700;">${SHOP}</div>
      <div>${tk.ticket_number}</div>
      <div>Table : ${tableLabel}</div>
      <div>Servi par : ${serverName}</div>
      <div>${pad(d.getDate())}/${pad(d.getMonth()+1)}/${d.getFullYear()} — ${pad(d.getHours())}:${pad(d.getMinutes())}</div>
    </div><hr>
    ${items.map(i=>`<div style="display:flex;justify-content:space-between;padding:3px 0;"><span>${i.qty}x ${i.product_name}</span><span>${dh(i.subtotal)}</span></div>`).join("")}
    <hr>
    ${disc>0?`<div style="display:flex;justify-content:space-between;"><span>Remise</span><span>−${dh(disc)}</span></div>`:""}
    <div style="display:flex;justify-content:space-between;font-weight:700;font-size:14px;"><span>Total</span><span>${dh(total)}</span></div>
    <div style="margin-top:5px;">Paiement : ${pay}</div>
    <hr><div style="text-align:center;">📶 Wifi : ${WIFI}</div>
    <div style="text-align:center;margin-top:5px;">Merci de votre visite !</div>`;
  window.print();
}

/* ================================================================
   REALTIME — mise à jour des tables en temps réel
================================================================ */
function initRealtime(){
  sb.channel("tables-live-"+Date.now())
    .on("postgres_changes",{event:"INSERT",schema:"public",table:"table_orders"},async(payload)=>{
      const o=payload.new;
      if(o.status!=="open") return;
      const {data:full}=await sb.from("table_orders").select("*,employees(name),table_order_items(*)").eq("id",o.id).single();
      openOrders[o.table_id]=full;
      renderTables(); updateSummary();
    })
    .on("postgres_changes",{event:"UPDATE",schema:"public",table:"table_orders"},async(payload)=>{
      const o=payload.new;
      if(o.status!=="open"){ delete openOrders[o.table_id]; }
      else {
        const {data:full}=await sb.from("table_orders").select("*,employees(name),table_order_items(*)").eq("id",o.id).single();
        openOrders[o.table_id]=full;
      }
      renderTables(); updateSummary();
    })
    .on("postgres_changes",{event:"INSERT",schema:"public",table:"table_order_items"},async(payload)=>{
      const item=payload.new;
      // Update the local cache of this order's items
      const order=Object.values(openOrders).find(o=>o.id===item.order_id);
      if(order){
        if(!order.table_order_items) order.table_order_items=[];
        if(!order.table_order_items.find(i=>i.id===item.id)) order.table_order_items.push(item);
        renderTables();
      }
    })
    .subscribe();
}

/* ================================================================
   ADMIN — GESTION DES TABLES
================================================================ */
async function loadAdminTables(){
  const {data}=await sb.from("restaurant_tables").select("*").order("section").order("number");
  const tbody=document.querySelector("#admin-table tbody");
  tbody.innerHTML=(data||[]).map(t=>`
    <tr>
      <td style="font-weight:800;font-size:16px;">${t.label}</td>
      <td>${t.section==="cafe"?"☕ Café":"🏖️ Terrasse"}</td>
      <td>${t.capacity} pers.</td>
      <td><span class="tag ${t.active?"tag-ok":"tag-warn"}">${t.active?"Active":"Inactive"}</span></td>
      <td style="display:flex;gap:6px;flex-wrap:wrap;">
        <button class="btn btn-ghost btn-sm" onclick="editTable(${t.id})">Modifier</button>
        <button class="btn btn-danger btn-sm" onclick="toggleTable(${t.id},${t.active})">${t.active?"Désactiver":"Activer"}</button>
      </td>
    </tr>`).join("");
}
document.getElementById("btn-add-table").onclick=()=>openTableForm(null);
document.getElementById("btn-add-table-quick").onclick=()=>openTableForm(null);

function openTableForm(t){
  openModal(`
    <h3>${t?"Modifier":"Ajouter"} une table</h3>
    <div class="field"><label>Section</label>
      <select id="tf-sec">
        <option value="cafe" ${t?.section==="cafe"?"selected":""}>☕ Café</option>
        <option value="terrasse" ${t?.section==="terrasse"?"selected":""}>🏖️ Terrasse</option>
      </select>
    </div>
    <div class="field" style="margin-top:10px;"><label>Numéro</label>
      <input type="number" id="tf-num" min="1" value="${t?.number||""}" placeholder="ex: 26"></div>
    <div class="field" style="margin-top:10px;"><label>Capacité (personnes)</label>
      <input type="number" id="tf-cap" min="1" value="${t?.capacity||4}"></div>
    <div class="row" style="margin-top:16px;">
      <button class="btn btn-primary" onclick="saveTable(${t?.id||"null"})">Enregistrer</button>
      <button class="btn btn-ghost" onclick="closeModal()">Annuler</button>
    </div>`);
}
async function saveTable(id){
  const sec=document.getElementById("tf-sec").value;
  const num=Number(document.getElementById("tf-num").value);
  const cap=Number(document.getElementById("tf-cap").value)||4;
  if(!num){ toast("Numéro requis",true); return; }
  const prefix=sec==="cafe"?"C":"T";
  const label=`${prefix}${num}`;
  const payload={section:sec,number:num,label,capacity:cap,active:true};
  const {error}=id!=="null"&&id?await sb.from("restaurant_tables").update(payload).eq("id",id):await sb.from("restaurant_tables").insert(payload);
  if(error){ toast("Erreur: label déjà existant ?",true); return; }
  toast("Table enregistrée ✓","success");
  closeModal();
  await loadTables();
  loadAdminTables();
}
async function editTable(id){
  const {data}=await sb.from("restaurant_tables").select("*").eq("id",id).single();
  openTableForm(data);
}
async function toggleTable(id,active){
  if(active&&openOrders[id]){ toast("Impossible : table occupée",true); return; }
  await sb.from("restaurant_tables").update({active:!active}).eq("id",id);
  toast(active?"Table désactivée":"Table activée");
  await loadTables(); loadAdminTables();
}

/* ================================================================
   RAPPORT
================================================================ */
function toggleRapportMode(){
  const m=document.getElementById("rp-mode").value;
  document.getElementById("rp-day-wrap").style.display=m==="jour"?"":"none";
  document.getElementById("rp-month-wrap").style.display=m==="mois"?"":"none";
}
function setRapportToday(){ document.getElementById("rp-date").value=todayStr(); loadRapport(); }

async function loadRapport(){
  const mode=document.getElementById("rp-mode").value;
  let from,to,label;
  if(mode==="jour"){
    const day=document.getElementById("rp-date").value;
    if(!day){ toast("Sélectionne un jour",true); return; }
    from=day+"T04:00:00";
    const nd=new Date(day); nd.setDate(nd.getDate()+1);
    to=todayStr(nd)+"T03:59:59";
    label=new Date(day+"T12:00:00").toLocaleDateString("fr-FR",{weekday:"long",day:"numeric",month:"long",year:"numeric"});
  } else {
    const mv=document.getElementById("rp-month").value;
    if(!mv){ toast("Sélectionne un mois",true); return; }
    const [yr,mo]=mv.split("-").map(Number);
    from=`${yr}-${pad(mo)}-01T04:00:00`;
    const lastDay=new Date(yr,mo,0).getDate();
    const nd=new Date(yr,mo-1,lastDay); nd.setDate(nd.getDate()+1);
    to=todayStr(nd)+"T03:59:59";
    label=new Date(yr,mo-1,1).toLocaleDateString("fr-FR",{month:"long",year:"numeric"});
  }
  document.getElementById("rp-label").textContent=label.charAt(0).toUpperCase()+label.slice(1);

  const {data:tks}=await sb.from("table_tickets").select("*,restaurant_tables(label,section),employees(name)").eq("status","payé")
    .gte("created_at",from).lte("created_at",to).order("created_at",{ascending:false});

  if(!tks||!tks.length){
    document.getElementById("kpi-total").textContent="0 DH";
    document.getElementById("kpi-tickets").textContent="0";
    document.getElementById("kpi-avg").textContent="0 DH";
    document.getElementById("kpi-cafe").textContent="0 DH";
    document.getElementById("kpi-ter").textContent="0 DH";
    document.getElementById("rp-servers").innerHTML=`<div style="color:var(--ink3);font-size:13px;padding:20px;text-align:center;">Aucune vente sur cette période.</div>`;
    document.getElementById("rp-tables").innerHTML="";
    return;
  }

  const ids=tks.map(t=>t.id);
  const {data:allItems}=await sb.from("table_ticket_items").select("*").in("ticket_id",ids);
  const data=tks.map(t=>({...t,items:(allItems||[]).filter(i=>i.ticket_id===t.id)}));

  const totalCA=data.reduce((s,t)=>s+Number(t.total),0);
  const cafeCA=data.filter(t=>t.restaurant_tables?.section==="cafe").reduce((s,t)=>s+Number(t.total),0);
  const terCA=data.filter(t=>t.restaurant_tables?.section==="terrasse").reduce((s,t)=>s+Number(t.total),0);

  document.getElementById("kpi-total").textContent=dh(totalCA);
  document.getElementById("kpi-tickets").textContent=data.length;
  document.getElementById("kpi-avg").textContent=dh(totalCA/data.length);
  document.getElementById("kpi-cafe").textContent=dh(cafeCA);
  document.getElementById("kpi-ter").textContent=dh(terCA);

  // Par serveur
  const srvMap={};
  data.forEach(t=>{
    const s=t.employees?.name||"—";
    if(!srvMap[s]) srvMap[s]={total:0,tickets:0};
    srvMap[s].total+=Number(t.total);
    srvMap[s].tickets++;
  });
  document.getElementById("rp-servers").innerHTML=Object.entries(srvMap).sort((a,b)=>b[1].total-a[1].total).map(([name,v])=>`
    <div style="display:flex;justify-content:space-between;align-items:center;padding:11px 14px;background:var(--bg);border-radius:12px;margin-bottom:8px;">
      <div><div style="font-weight:700;">👤 ${name}</div><div style="font-size:11px;color:var(--ink3);margin-top:2px;">${v.tickets} table${v.tickets>1?"s":""} servie${v.tickets>1?"s":""}</div></div>
      <div class="mono" style="font-weight:800;font-size:16px;">${dh(v.total)}</div>
    </div>`).join("");

  // Par table
  const tblMap={};
  data.forEach(t=>{
    const lbl=t.restaurant_tables?.label||"—";
    if(!tblMap[lbl]) tblMap[lbl]={total:0,tickets:0,section:t.restaurant_tables?.section};
    tblMap[lbl].total+=Number(t.total);
    tblMap[lbl].tickets++;
  });
  document.getElementById("rp-tables").innerHTML=Object.entries(tblMap).sort((a,b)=>b[1].total-a[1].total).map(([lbl,v])=>`
    <div style="display:flex;justify-content:space-between;align-items:center;padding:10px 14px;background:var(--bg);border-radius:10px;margin-bottom:7px;">
      <div style="display:flex;align-items:center;gap:8px;">
        <div style="font-family:Outfit,sans-serif;font-size:17px;font-weight:800;">${lbl}</div>
        <span style="font-size:10px;color:var(--ink3);">${v.tickets}× encaissée${v.tickets>1?"s":""}</span>
      </div>
      <span class="mono" style="font-weight:800;">${dh(v.total)}</span>
    </div>`).join("");
}

/* ================================================================
   INIT
================================================================ */
(function init(){
  buildPinPad();
  document.getElementById("rp-date").value=todayStr();
  const mo=new Date(); document.getElementById("rp-month").value=`${mo.getFullYear()}-${pad(mo.getMonth()+1)}`;
})();
