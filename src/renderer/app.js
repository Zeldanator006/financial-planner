{
const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const CATS=['Housing','Utilities','Phone & internet','Insurance','Subscriptions','Debt payments','Groceries','Gas & transport','Dining out','Shopping','Health','Kids & pets','Fun','Savings','Income','Transfers','Other'];
const PF={weekly:52/12,biweekly:26/12,semimonthly:2,monthly:1};
const BF={monthly:1,weekly:52/12,yearly:1/12};
const MONTHS=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
const COL={bills:'#ffffff',everyday:'#c8e89a',goals:'#5fd0b5',free:'#ffd36e'};
const id=()=>Math.random().toString(36).slice(2,10);
const pad=n=>String(n).padStart(2,'0');
const ymd=d=>d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());
const pd=s=>{const [y,m,d]=String(s).split('-').map(Number);return new Date(y,(m||1)-1,d||1)};
const today=()=>{const d=new Date();return new Date(d.getFullYear(),d.getMonth(),d.getDate())};
const add=(d,n)=>new Date(d.getFullYear(),d.getMonth(),d.getDate()+n);
const dim=d=>new Date(d.getFullYear(),d.getMonth()+1,0).getDate();
const fd=d=>d.toLocaleDateString(undefined,{weekday:'short',month:'short',day:'numeric'});
const num=v=>{const n=parseFloat(v);return isFinite(n)?n:0};
let st, loaded=false, dirtyPlan=false, dirtyM=new Set(), timer=null, undoStack=[], view='plan', month=ymd(today()).slice(0,7);
const money=(n,dp)=>{try{return new Intl.NumberFormat(undefined,{style:'currency',currency:st?.currency||'USD',maximumFractionDigits:dp??0,minimumFractionDigits:dp??0}).format(n)}catch{return '$'+Math.round(n)}};

function sample(){
 const t=today(), nf=add(t,((5-t.getDay()+7)%7)||7);
 const s={v:1,currency:'USD',mode:'due',sample:true,
  income:[{id:id(),name:'Paycheck',amount:1850,freq:'biweekly',next:ymd(nf)}],
  bills:[['Rent',1400,1,'Housing','rent'],['Car payment',320,12,'Debt payments','toyota'],['Electric',110,18,'Utilities','city electric'],['Internet',60,8,'Phone & internet','comcast'],['Phone',65,22,'Phone & internet','verizon'],['Car insurance',140,25,'Insurance','geico'],['Streaming',23,15,'Subscriptions','netflix']].map(([name,amount,day,cat,match])=>({id:id(),name,amount,day,freq:'monthly',month:1,cat,match})),
  everyday:[['Groceries',450,'Groceries'],['Gas',160,'Gas & transport'],['Eating out',150,'Dining out'],['Fun money',100,'Fun']].map(([name,amount,cat])=>({id:id(),name,amount,cat})),
  goals:[{id:id(),name:'Emergency fund',amount:250},{id:id(),name:'Vacation',amount:100}],tx:[]};
 const y=t.getFullYear(),m=t.getMonth(),rows=[[1,'RENT PAYMENT ONLINE',-1400],[3,'KROGER #512',-86.4],[5,'SHELL OIL 5741',-41.2],[6,'STARBUCKS',-6.75],[8,'COMCAST INTERNET',-60],[9,'PAYROLL DIRECT DEP',1850],[10,'KROGER #512',-112.3],[11,'CHIPOTLE',-14.8],[12,'TOYOTA FINANCIAL',-320],[14,'AMAZON MKTPL',-38.99],[15,'NETFLIX.COM',-23],[16,'SHELL OIL 5741',-44.1],[17,'KROGER #512',-97.15],[18,'CITY ELECTRIC',-104.6],[19,'DOORDASH',-31.4],[23,'PAYROLL DIRECT DEP',1850]];
 for(const [d,desc,a] of rows){const dt=new Date(y,m,d);if(dt<=t)s.tx.push({id:id(),date:ymd(dt),desc,amount:a,cat:catFor(desc,a,s),sample:true})}
 return s;
}
function blank(){return {v:1,currency:st?.currency||'USD',mode:st?.mode||'due',income:[{id:id(),name:'Paycheck',amount:0,freq:'biweekly',next:ymd(today())}],bills:[],everyday:[],goals:[],tx:[]}}

const KW=[[/payroll|direct dep|salary|paycheck/i,'Income'],[/uber eats|doordash|grubhub|mcdonald|starbucks|chipotle|restaurant|cafe|coffee|pizza|taco|wendy|burger|subway|chick-fil|dunkin|domino/i,'Dining out'],[/kroger|walmart|aldi|safeway|whole foods|trader joe|costco|publix|grocery|h-e-b|meijer|food lion|wegmans|sprouts|tesco|sainsbury/i,'Groceries'],[/shell|exxon|chevron|\bbp\b|mobil|speedway|marathon|sunoco|wawa|circle k|uber|lyft|parking|toll|transit|fuel|gas/i,'Gas & transport'],[/netflix|spotify|hulu|disney|apple\.com|youtube|prime video|max\.com|patreon/i,'Subscriptions'],[/amazon|amzn|target|best buy|etsy|ebay|walgreens photo/i,'Shopping'],[/pharmacy|cvs|walgreens|doctor|dental|medical|clinic/i,'Health'],[/rent|mortgage|apartment/i,'Housing'],[/electric|water|power|energy|utility/i,'Utilities'],[/comcast|xfinity|verizon|at&t|t-mobile|spectrum|internet/i,'Phone & internet'],[/insurance|geico|progressive|state farm|allstate/i,'Insurance'],[/transfer|zelle|venmo|cash app|paypal/i,'Transfers']];
function billMatch(desc,b){const d=String(desc).toLowerCase(),m=String(b.match||'').toLowerCase().split(',').map(x=>x.trim()).filter(x=>x.length>=3);if(m.length)return m.some(x=>d.includes(x));const w=String(b.name||'').toLowerCase().split(/\s+/).filter(x=>x.length>=3);return w.length>0&&w.some(x=>d.includes(x))}
function catFor(desc,a,s=st){
 if(a<0)for(const b of s.bills)if(billMatch(desc,b))return b.cat||'Other';
 for(const [re,c] of KW)if(re.test(desc)){if(c==='Income'&&a<0)continue;return c}
 return a>0?'Income':'Other';
}

/* ---------- money math ---------- */
const monthlyOf=(list,f)=>list.reduce((s,x)=>s+num(x.amount)*(f?f[x.freq]??1:1),0);
const mInc=()=>monthlyOf(st.income,PF), mBills=()=>monthlyOf(st.bills,BF), mEvery=()=>monthlyOf(st.everyday), mGoals=()=>monthlyOf(st.goals);
function step(d,f,a,dir){
 const y=d.getFullYear(),m=d.getMonth(),day=d.getDate();
 if(f==='weekly')return add(d,7*dir);
 if(f==='biweekly')return add(d,14*dir);
 if(f==='monthly'){const n=new Date(y,m+dir,1);return new Date(n.getFullYear(),n.getMonth(),Math.min(a,dim(n)))}
 const last=dim(d);
 if(dir>0)return day<15?new Date(y,m,15):day<last?new Date(y,m,last):new Date(y,m+1,15);
 return day>15?new Date(y,m,15):new Date(y,m,0);
}
function events(from,to){
 const map=new Map();
 for(const s of st.income){
  if(!s.next||!(num(s.amount)>0))continue;
  let d=pd(s.next);const a=d.getDate();let g=0;
  while(d>from&&g++<500)d=step(d,s.freq,a,-1);
  while(d<from&&g++<1000)d=step(d,s.freq,a,1);
  while(d<=to&&g++<1500){const k=ymd(d),e=map.get(k)||{date:d,amount:0,names:[]};e.amount+=num(s.amount);e.names.push(s.name||'Income');map.set(k,e);d=step(d,s.freq,a,1)}
 }
 return [...map.values()].sort((a,b)=>a.date-b.date);
}
function dueDates(b,a,e){
 const out=[];
 for(let m=new Date(a.getFullYear(),a.getMonth(),1);m<e;m=new Date(m.getFullYear(),m.getMonth()+1,1)){
  if(b.freq==='yearly'&&m.getMonth()+1!==+(b.month||1))continue;
  const d=new Date(m.getFullYear(),m.getMonth(),Math.min(+b.day||1,dim(m)));
  if(d>=a&&d<e)out.push(d);
 }
 return out;
}
function paid(b,due){
 const a=add(due,-6),e=add(due,4),amt=num(b.amount);
 return st.tx.some(t=>t.amount<0&&billMatch(t.desc,b)&&Math.abs(-t.amount-amt)<=Math.max(5,amt*.15)&&pd(t.date)>=a&&pd(t.date)<=e);
}
function plan(){
 const t=today(),ev=events(add(t,-45),add(t,120)),mi=mInc();
 let i0=ev.findLastIndex(e=>e.date<=t);if(i0<0)i0=0;
 const out=[];
 for(let i=i0;i<ev.length-1&&out.length<12;i++){
  const e=ev[i],end=ev[i+1].date,share=mi?e.amount/mi:0,days=(end-e.date)/864e5;
  const bills=[];
  for(const b of st.bills){
   if(!(num(b.amount)>0))continue;
   if(st.mode==='even'||b.freq==='weekly'){const amt=b.freq==='weekly'?num(b.amount)*days/7:num(b.amount)*(BF[b.freq]??1)*share;bills.push({name:b.name,amt})}
   else for(const d of dueDates(b,e.date,end))bills.push({name:b.name,amt:num(b.amount),due:d,paid:paid(b,d)});
  }
  bills.sort((a,b)=>(a.due||0)-(b.due||0));
  const bt=bills.reduce((s,x)=>s+x.amt,0),et=mEvery()*share;
  out.push({...e,end,share,bills,bt,et,left:e.amount-bt-et,hold:0,now:e.date<=t});
 }
 for(let i=out.length-1;i>0;i--)if(out[i].left<0){out[i-1].left+=out[i].left;out[i-1].hold+=-out[i].left;out[i-1].holdFor=out[i].date;out[i].carried=-out[i].left;out[i].left=0}
 const gm=mGoals();
 for(const c of out){
  const want=gm*c.share;
  c.gt=c.left>0?Math.min(want,c.left):0;
  c.goals=st.goals.filter(g=>num(g.amount)>0).map(g=>({name:g.name,amt:want?c.gt*num(g.amount)*c.share/want:0}));
  c.free=c.left-c.gt;
 }
 return out.slice(0,6);
}

/* ---------- rendering ---------- */
function setStatus(t){$('#status').textContent=t}
function renderTop(){
 const P=plan(),mi=mInc(),mb=mBills(),me_=mEvery(),mg=mGoals(),free=mi-mb-me_-mg;
 const c=P.find(x=>!x.now)||P[0];
 const bar=$('#bar'),lede=$('#lede');
 if(!c){bar.innerHTML='';lede.innerHTML='Add your income in <b>Money in and out</b> to see how each paycheck should be split.';}
 else{
  const parts=[['Bills',c.bt+c.hold,'bills'],['Everyday',c.et,'everyday'],['Savings',c.gt,'goals'],['Free to spend',Math.max(0,c.free),'free']];
  const tot=Math.max(c.amount,parts.reduce((s,p)=>s+p[1],0))||1;
  bar.innerHTML=parts.filter(p=>p[1]>0.5).map(p=>`<div style="width:${p[1]/tot*100}%;background:${COL[p[2]]}" title="${p[0]}: ${esc(money(p[1]))}">${p[1]/tot>.12?esc(p[0]+' '+money(p[1])):''}</div>`).join('');
  lede.innerHTML=`Next payday is <b>${esc(fd(c.date))}</b>: <b>${esc(money(c.amount))}</b>. Put <b>${esc(money(c.bt+c.hold))}</b> toward bills, keep <b>${esc(money(c.et))}</b> for everyday spending${c.carried>0.5?` (with <b>${esc(money(c.carried))}</b> held back from your previous check to make it fit)`:''}, save <b>${esc(money(c.gt))}</b>, and <b>${esc(money(Math.max(0,c.free)))}</b> is yours to spend.`;
 }
 $('#figs').innerHTML=[['Monthly take-home',mi,'#e6f5c8'],['Bills',mb,COL.bills],['Everyday',me_,COL.everyday],['Savings',mg,COL.goals],['Left over',free,free<0?'#ff6f59':COL.free]].map(([l,v,col])=>`<div style="--c:${col}"><span>${l} per month</span><b>${esc(money(v))}</b></div>`).join('');
 const short=P.find(x=>x.left<-0.5);
 $('#topwarn').innerHTML=free<-0.5?`<div class="warn">Your plan spends ${esc(money(-free))} more than you bring in each month. Trim everyday spending or savings goals in Money in and out.</div>`:short?`<div class="warn">The paycheck on ${esc(fd(short.date))} can't cover the bills due before the next one. Try "Set aside the same amount every check".</div>`:'';
 return P;
}
function renderPlan(P){
 $$('[data-mode]').forEach(b=>b.classList.toggle('on',b.dataset.mode===st.mode));
 $('#modeHint').textContent=st.mode==='due'?'Each check pays the bills due before the next payday. If one check is short, the check before it holds money back to cover the gap.':'Every check moves the same share of your monthly bills into a bills account, and bills are paid from there on their due dates. Smoothest if your bills bunch up.';
 $('#checks').innerHTML=P.length?P.map(c=>{
  const bl=c.bills.map(b=>`<div class="row sub"><span>${esc(b.name)}${b.due?' · '+esc(MONTHS[b.due.getMonth()]+' '+b.due.getDate()):''}${b.paid?'<span class="pill">Paid</span>':''}</span><span>${esc(money(b.amt))}</span></div>`).join('');
  const gl=c.goals.filter(g=>g.amt>0.5).map(g=>`<div class="row sub"><span>${esc(g.name)}</span><span>${esc(money(g.amt))}</span></div>`).join('');
  return `<div class="check${c.now?' now':''}"><h3><span>${esc(fd(c.date))}</span><span>${esc(money(c.amount))}</span></h3><div class="src">${c.now?'Current pay period · ':''}${esc(c.names.join(' + '))}, until ${esc(fd(c.end))}</div>
  ${c.carried>0.5?`<div class="row"><span>Plus held from previous check</span><span>+${esc(money(c.carried))}</span></div>`:''}<div class="row"><span><i class="dot" style="--c:#8fa7a0"></i>Bills</span><span>${esc(money(c.bt))}</span></div>${bl||'<div class="row sub"><span>None due this period</span><span></span></div>'}
  ${c.hold>0.5?`<div class="row"><span><i class="dot" style="--c:#8fa7a0"></i>Hold for ${esc(fd(c.holdFor))} bills</span><span>${esc(money(c.hold))}</span></div>`:''}
  <div class="row"><span><i class="dot" style="--c:#9bcf63"></i>Everyday spending</span><span>${esc(money(c.et))}</span></div>
  <div class="row"><span><i class="dot" style="--c:#2fb596"></i>Savings</span><span>${esc(money(c.gt))}</span></div>${gl}
  ${c.free<-0.5?`<div class="row bad"><span>Short by</span><span>${esc(money(-c.free))}</span></div>`:`<div class="row free"><span>Free to spend</span><span>${esc(money(c.free))}</span></div>`}</div>`}).join(''):'<p class="hint">Add an income with an amount and next payday to see your paychecks.</p>';
 const m=ymd(today()).slice(0,7),t=today(),pct=t.getDate()/dim(t);
 $('#monthHint').textContent=`${Math.round(pct*100)}% of the month has passed. Bars show what you've spent against each monthly budget, from your Activity.`;
 $('#planCats').innerHTML=catBars(m)||'<p class="hint">No spending recorded yet this month. Add transactions in Activity.</p>';
}
function budgets(){
 const b={};
 for(const x of st.bills)b[x.cat||'Other']=(b[x.cat||'Other']||0)+num(x.amount)*(BF[x.freq]??1);
 for(const x of st.everyday)b[x.cat||'Other']=(b[x.cat||'Other']||0)+num(x.amount);
 return b;
}
function catBars(m){
 const b=budgets(),spent={};
 for(const t of st.tx)if(t.date.startsWith(m)&&t.amount<0&&!['Transfers','Savings'].includes(t.cat))spent[t.cat]=(spent[t.cat]||0)-t.amount;
 const cats=[...new Set([...Object.keys(b),...Object.keys(spent)])].filter(c=>(b[c]||0)>0.5||(spent[c]||0)>0.5).sort((x,y)=>(spent[y]||0)-(spent[x]||0)||(b[y]||0)-(b[x]||0));
 if(!Object.keys(spent).length&&!cats.length)return '';
 return cats.map(c=>{const s=spent[c]||0,bu=b[c]||0,over=s>bu+0.5,w=bu?Math.min(100,s/bu*100):(s?100:0);
  return `<div class="c"><span>${esc(c)}</span><div class="track" title="${esc(money(s))} of ${esc(money(bu))}"><i class="${over?'over':''}" style="width:${w}%"></i></div><small>${esc(money(s))}${bu?' of '+esc(money(bu)):' unplanned'}</small></div>`}).join('');
}
const FIELDS={
 income:[['name','Name','text'],['amount','Take-home amount','number'],['freq','How often',{weekly:'Weekly',biweekly:'Every 2 weeks',semimonthly:'Twice a month (15th and last day)',monthly:'Monthly'}],['next','Next payday','date']],
 bills:[['name','Bill','text'],['amount','Amount','number'],['freq','How often',{monthly:'Monthly',yearly:'Yearly',weekly:'Weekly'}],['day','Due day','number'],['month','Month (yearly)',Object.fromEntries(MONTHS.map((m,i)=>[i+1,m]))],['cat','Category',Object.fromEntries(CATS.map(c=>[c,c]))],['match','Shows on statement as','text']],
 everyday:[['name','Budget','text'],['amount','Per month','number'],['cat','Category',Object.fromEntries(CATS.map(c=>[c,c]))]],
 goals:[['name','Goal','text'],['amount','Per month','number']]
};
function renderTables(){
 for(const k in FIELDS){
  const f=FIELDS[k],rows=st[k];
  $('#t-'+k).innerHTML=rows.length?`<div class="scroll"><table class="stack"><thead><tr>${f.map(x=>`<th>${x[1]}</th>`).join('')}<th></th></tr></thead><tbody>${rows.map(r=>`<tr>${f.map(([n,l,t])=>{const iid=`${k}-${r.id}-${n}`;
   if(typeof t==='object')return `<td><select id="${iid}" data-l2="${k}" data-id="${r.id}" data-k="${n}" aria-label="${l}"${n==='month'&&r.freq!=='yearly'?' disabled':''}>${Object.entries(t).map(([v,lab])=>`<option value="${esc(v)}"${String(r[n])===String(v)?' selected':''}>${esc(lab)}</option>`).join('')}</select></td>`;
   return `<td><input id="${iid}" type="${t}" ${t==='number'?'step="0.01" min="0" inputmode="decimal"':''} data-l2="${k}" data-id="${r.id}" data-k="${n}" aria-label="${l}" value="${esc(r[n]??'')}"></td>`}).join('')}<td><button class="ghost" data-del="${k}" data-id="${r.id}" aria-label="Remove">Remove</button></td></tr>`).join('')}</tbody></table></div>`:'<p class="hint">Nothing here yet.</p>';
 }
 $('#currency').value=st.currency||'USD';
}
function renderActivity(){
 const months=[...new Set([ymd(today()).slice(0,7),...st.tx.map(t=>t.date.slice(0,7))])].sort().reverse();
 if(!months.includes(month))month=months[0];
 $('#month').innerHTML=months.map(m=>{const [y,mm]=m.split('-');return `<option value="${m}"${m===month?' selected':''}>${MONTHS[+mm-1]} ${y}</option>`}).join('');
 const tx=st.tx.filter(t=>t.date.startsWith(month));
 const inn=tx.filter(t=>t.amount>0&&t.cat!=='Transfers').reduce((s,t)=>s+t.amount,0),out=-tx.filter(t=>t.amount<0&&t.cat!=='Transfers').reduce((s,t)=>s+t.amount,0);
 $('#monthFigs').innerHTML=[['Money in',inn,'var(--acc)'],['Money out',out,'var(--coral)'],['Net',inn-out,inn-out<0?'var(--coral)':'var(--acc)']].map(([l,v,c])=>`<div style="--c:${c}"><span style="color:var(--mute)">${l}</span><b style="color:var(--ink)">${esc(money(v))}</b></div>`).join('');
 $('#actCats').innerHTML=catBars(month)||'<p class="hint">No spending this month yet.</p>';
 renderTx();
}
function renderTx(){
 const q=$('#search').value.trim().toLowerCase();
 const tx=st.tx.filter(t=>t.date.startsWith(month)&&(!q||t.desc.toLowerCase().includes(q)||t.cat.toLowerCase().includes(q))).sort((a,b)=>b.date.localeCompare(a.date));
 $('#txTable').innerHTML=tx.length?`<div class="scroll"><table class="stack"><thead><tr><th>Date</th><th>Description</th><th>Category</th><th class="num">Amount</th><th></th></tr></thead><tbody>${tx.slice(0,300).map(t=>`<tr><td>${esc(MONTHS[+t.date.slice(5,7)-1]+' '+(+t.date.slice(8)))}</td><td>${esc(t.desc)}</td><td><select id="cat-${t.id}" data-tx="${t.id}" aria-label="Category">${CATS.map(c=>`<option${c===t.cat?' selected':''}>${c}</option>`).join('')}</select></td><td class="num" style="color:${t.amount>0?'var(--acc)':'inherit'}">${esc(money(t.amount,2))}</td><td><button class="ghost" data-deltx="${t.id}" aria-label="Delete">Delete</button></td></tr>`).join('')}</tbody></table></div>${tx.length>300?`<p class="hint">Showing 300 of ${tx.length}. Search to narrow it down.</p>`:''}`:'<p class="hint">No transactions for this month.</p>';
}
function renderAll(){renderTables();renderComputed()}
function renderComputed(){
 const P=renderTop();
 if(view==='plan')renderPlan(P);
 if(view==='activity')renderActivity();
 $('#sampleBanner').hidden=!st.sample;
 $('#undo').disabled=!undoStack.length;
}
function route(){
 view=(location.hash.slice(1)||'plan');if(!['plan','setup','activity','bank'].includes(view))view='plan';
 for(const v of ['plan','setup','activity','bank'])$('#v-'+v).hidden=!loaded||v!==view;
 $$('nav a').forEach(a=>a.classList.toggle('on',a.dataset.r===view));
 if(loaded)renderComputed();
}

/* ---------- saving ---------- */
function snapshot(){undoStack.push(JSON.stringify(st));if(undoStack.length>30)undoStack.shift()}
function changed(planDirty,months=[]){
 if(planDirty)dirtyPlan=true;for(const m of months)dirtyM.add(m);
 clearTimeout(timer);timer=setTimeout(save,700);setStatus('Saving…');
}
async function save(){
 if(!loaded)return;
 try{await window.api.save(st);dirtyPlan=false;dirtyM.clear();setStatus('Saved on this computer')}
 catch(e){setStatus('Couldn\'t save just now. Retrying…');clearTimeout(timer);timer=setTimeout(save,5000)}
}
function fix(s){
 s.income??=[];s.bills??=[];s.everyday??=[];s.goals??=[];s.tx??=[];s.mode??='due';s.currency??='USD';
 for(const k of ['income','bills','everyday','goals','tx'])for(const r of s[k])r.id??=id();
 return s;
}
async function boot(){
 let s=null;
 try{s=await window.api.load()}catch{}
 st=fix(s||sample());loaded=true;$('#loading').hidden=true;
 setStatus(s?'Saved on this computer':'Showing sample numbers');
 renderAll();route();window.api.ready?.();refreshBank();
 if(s&&(await window.api.plaidStatus()).items.length)syncBank(true);
}

/* ---------- Plaid bank connection ---------- */
const PFC={INCOME:'Income',TRANSFER_IN:'Transfers',TRANSFER_OUT:'Transfers',LOAN_PAYMENTS:'Debt payments',BANK_FEES:'Other',ENTERTAINMENT:'Fun',GENERAL_MERCHANDISE:'Shopping',HOME_IMPROVEMENT:'Housing',MEDICAL:'Health',PERSONAL_CARE:'Health',TRANSPORTATION:'Gas & transport',TRAVEL:'Fun',GOVERNMENT_AND_NON_PROFIT:'Other'};
function plaidCat(t){
 const p=t.pfc?.primary||'',d=t.pfc?.detailed||'';
 if(t.amount<0)for(const b of st.bills)if(billMatch(t.desc,b))return b.cat||'Other';
 if(p==='FOOD_AND_DRINK')return /GROCER/.test(d)?'Groceries':'Dining out';
 if(p==='RENT_AND_UTILITIES')return /RENT/.test(d)?'Housing':/TELEPHONE|INTERNET|CABLE/.test(d)?'Phone & internet':'Utilities';
 if(p==='GENERAL_SERVICES')return /INSURANCE/.test(d)?'Insurance':/SUBSCRIPTION/.test(d)?'Subscriptions':'Other';
 return PFC[p]||catFor(t.desc,t.amount);
}
const pmsg=(t,err)=>{const m=$('#plaidMsg');m.className='msg'+(err?' err':'');m.textContent=t};
async function refreshBank(){
 const s=await window.api.plaidStatus();
 $('#pEnv').value=s.env||'sandbox';$('#pId').value=s.clientId||'';$('#pSecret').placeholder=s.hasSecret?'Saved, hidden':'Paste your secret';
 $('#plaidConnect').disabled=!s.configured;$('#plaidSync').disabled=!s.items.length;
 $('#items').innerHTML=s.items.length?s.items.map(i=>`<div class="row"><span><b>${esc(i.institution||'Bank')}</b> <span class="pill">${esc(i.env)}</span><br><small style="color:var(--mute)">${i.lastSync?'Last synced '+esc(new Date(i.lastSync).toLocaleString()):'Not synced yet'}</small></span><button class="ghost" data-unlink="${esc(i.itemId)}">Disconnect</button></div>`).join(''):`<p class="hint">${s.configured?'No banks connected yet.':'Add your Plaid keys below first.'}</p>`;
}
async function syncBank(quiet){
 if(!quiet)pmsg('Syncing…');
 try{
  const r=await window.api.plaidSync();
  if(!r.added.length&&!r.modified.length&&!r.removed.length){await window.api.plaidCommit(r.cursors);if(!quiet)pmsg('Up to date. A newly connected bank can take a minute or two to send its history, so try again shortly if nothing showed up.');refreshBank();return}
  snapshot();
  const byPid=new Map(st.tx.filter(t=>t.pid).map(t=>[t.pid,t])),months=new Set();
  for(const t of [...r.added,...r.modified]){
   const old=byPid.get(t.pid);
   const row={id:old?.id||id(),pid:t.pid,date:t.date,desc:t.desc,amount:t.amount,cat:old?.catSet?old.cat:plaidCat(t),catSet:old?.catSet,acct:t.acct};
   if(old){months.add(old.date.slice(0,7));Object.assign(old,row)}else{st.tx.push(row);byPid.set(t.pid,row)}
   months.add(t.date.slice(0,7));
  }
  const rm=new Set(r.removed);st.tx=st.tx.filter(t=>{if(t.pid&&rm.has(t.pid)){months.add(t.date.slice(0,7));return false}return true});
  if(st.tx.some(t=>t.sample)){st.tx=st.tx.filter(t=>!t.sample)}
  pmsg(`Synced: ${r.added.length} new, ${r.modified.length} updated, ${r.removed.length} removed.`);
  await window.api.save(st);await window.api.plaidCommit(r.cursors);
  changed(false,[...months]);renderComputed();refreshBank();
 }catch(e){pmsg(String(e.message||e).replace(/^Error invoking remote method '[^']+': (Error: )?/,''),true)}
}
$('#plaidKeys').onsubmit=async e=>{e.preventDefault();const m=$('#keysMsg');
 try{const r=await window.api.plaidSaveKeys({env:$('#pEnv').value,clientId:$('#pId').value.trim(),secret:$('#pSecret').value.trim()});$('#pSecret').value='';m.className='msg';m.textContent=r.encrypted?'Keys saved and encrypted on this computer.':'Keys saved on this computer. Your system has no keychain available, so they are stored unencrypted in the app\'s data folder.';refreshBank()}
 catch(err){m.className='msg err';m.textContent=String(err.message||err)}};
$('#plaidConnect').onclick=async()=>{
 if(!window.Plaid){pmsg("Plaid's connect screen didn't load. Check your internet connection and restart the app.",true);return}
 pmsg('Opening Plaid…');
 try{
  const token=await window.api.plaidLinkToken();
  const h=window.Plaid.create({token,
   onSuccess:async(pub,meta)=>{pmsg('Connecting…');try{await window.api.plaidExchange(pub,meta.institution?.name||'Bank');await refreshBank();syncBank()}catch(e){pmsg(String(e.message||e),true)}},
   onExit:(err)=>{pmsg(err?('Plaid closed: '+(err.display_message||err.error_message||err.error_code)):'',!!err)}});
  h.open();
 }catch(e){pmsg(String(e.message||e).replace(/^Error invoking remote method '[^']+': (Error: )?/,''),true)}
};
$('#plaidSync').onclick=()=>syncBank(false);
document.addEventListener('click',async e=>{const b=e.target.closest('[data-unlink]');if(!b)return;
 b.disabled=true;try{await window.api.plaidRemove(b.dataset.unlink);pmsg('Bank disconnected. Its past transactions stay in your Activity.')}catch(err){pmsg(String(err.message||err),true)}refreshBank()});

/* ---------- events ---------- */
document.addEventListener('input',e=>{
 const el=e.target,k=el.dataset.l2;
 if(!k||!loaded)return;
 const r=st[k].find(x=>x.id===el.dataset.id);if(!r)return;
 if(!el._snap){snapshot();el._snap=1}
 const f=el.dataset.k;r[f]=['amount','day'].includes(f)?num(el.value):(f==='month'?+el.value:el.value);
 if(f==='freq'&&k==='bills'){const ms=document.getElementById(`bills-${r.id}-month`);if(ms)ms.disabled=r.freq!=='yearly'}
 changed(true);renderComputed();
});
document.addEventListener('change',e=>{
 const el=e.target;el._snap=0;
 if(el.dataset.tx){const t=st.tx.find(x=>x.id===el.dataset.tx);if(t){snapshot();t.cat=el.value;t.catSet=true;delete t.sample;changed(false,[t.date.slice(0,7)]);renderTop();if(view==='activity'){$('#actCats').innerHTML=catBars(month)}}}
});
document.addEventListener('click',e=>{
 const b=e.target.closest('button');if(!b||!loaded)return;
 if(b.dataset.add){const k=b.dataset.add;snapshot();const r={id:id(),name:'',amount:0};
  if(k==='income')Object.assign(r,{freq:'biweekly',next:ymd(today())});
  if(k==='bills')Object.assign(r,{freq:'monthly',day:1,month:1,cat:'Other'});
  if(k==='everyday')r.cat='Other';
  st[k].push(r);changed(true);renderAll();document.getElementById(`${k}-${r.id}-name`)?.focus()}
 else if(b.dataset.del){const k=b.dataset.del;snapshot();st[k]=st[k].filter(x=>x.id!==b.dataset.id);changed(true);renderAll()}
 else if(b.dataset.deltx){const t=st.tx.find(x=>x.id===b.dataset.deltx);if(t){snapshot();st.tx=st.tx.filter(x=>x!==t);changed(false,[t.date.slice(0,7)]);renderComputed()}}
 else if(b.dataset.mode){snapshot();st.mode=b.dataset.mode;changed(true);renderComputed()}
});
$('#undo').onclick=()=>{if(!undoStack.length)return;const before=st.tx.map(t=>t.date.slice(0,7));st=fix(JSON.parse(undoStack.pop()));changed(true,[...before,...st.tx.map(t=>t.date.slice(0,7))]);renderAll()};
$('#startBlank').onclick=()=>{snapshot();const ms=st.tx.map(t=>t.date.slice(0,7));st=blank();changed(true,ms);renderAll();location.hash='#setup'};
$('#currency').onchange=e=>{snapshot();st.currency=e.target.value;changed(true);renderComputed()};
$('#month').onchange=e=>{month=e.target.value;renderActivity()};
$('#search').oninput=renderTx;
$('#txCat').innerHTML=CATS.map(c=>`<option>${c}</option>`).join('');
$('#txDate').value=ymd(today());
let catTouched=false;$('#txCat').onchange=()=>catTouched=true;
$('#txDesc').oninput=()=>{if(!catTouched&&st)$('#txCat').value=catFor($('#txDesc').value,num($('#txAmt').value)||-1)};
$('#addTx').onsubmit=e=>{e.preventDefault();if(!loaded)return;const t={id:id(),date:$('#txDate').value,desc:$('#txDesc').value.trim(),amount:num($('#txAmt').value),cat:$('#txCat').value};if(!t.date||!t.desc)return;snapshot();st.tx.push(t);month=t.date.slice(0,7);changed(false,[month]);$('#txDesc').value='';$('#txAmt').value='';catTouched=false;renderComputed();$('#txDesc').focus()};

/* ---------- CSV import ---------- */
function csvRows(text){const rows=[];let row=[],f='',q=false;
 for(let i=0;i<text.length;i++){const c=text[i];
  if(q){if(c==='"'){if(text[i+1]==='"'){f+='"';i++}else q=false}else f+=c}
  else if(c==='"')q=true;else if(c===','){row.push(f);f=''}
  else if(c==='\n'||c==='\r'){if(c==='\r'&&text[i+1]==='\n')i++;row.push(f);rows.push(row);row=[];f=''}else f+=c}
 if(f||row.length){row.push(f);rows.push(row)}
 return rows.filter(r=>r.some(x=>x.trim()))}
function pDate(s){s=String(s).trim();let m;
 if(m=s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/))return `${m[1]}-${pad(m[2])}-${pad(m[3])}`;
 if(m=s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})/)){let y=+m[3];if(y<100)y+=2000;let a=+m[1],b=+m[2];if(a>12){[a,b]=[b,a]}return `${y}-${pad(a)}-${pad(b)}`}
 const d=new Date(s);return isNaN(d)?null:ymd(d)}
function pAmt(s){s=String(s??'').trim();if(!s)return null;const neg=/^\(.*\)$/.test(s)||/^-/.test(s)||/-$/.test(s)||/\bDR\b/i.test(s);const n=parseFloat(s.replace(/[^0-9.]/g,''));return isFinite(n)?(neg?-n:n):null}
function importCsv(text){
 const rows=csvRows(text.replace(/^\uFEFF/,''));const msg=$('#impMsg');msg.className='msg';
 const hi=rows.slice(0,15).findIndex(r=>r.some(c=>/date/i.test(c)));
 if(hi<0){msg.className='msg err';msg.textContent="Couldn't find a Date column in that file. Check that it's a CSV export of transactions.";return}
 const h=rows[hi].map(c=>c.trim().toLowerCase()),fi=re=>h.findIndex(c=>re.test(c));
 const cD=fi(/post|trans.*date/)>=0?fi(/post|trans.*date/):fi(/date/),cS=fi(/desc|payee|merchant|name|memo|detail|narrative|reference/),cA=fi(/^amount|amount/),cW=fi(/debit|withdraw|money out|paid out/),cC=fi(/credit|deposit|money in|paid in/);
 if(cS<0||(cA<0&&cW<0&&cC<0)){msg.className='msg err';msg.textContent="Couldn't find description and amount columns in that file.";return}
 const flip=$('#flip').checked,seen=new Set(st.tx.filter(t=>!t.sample).map(t=>t.date+'|'+t.amount.toFixed(2)+'|'+t.desc.toLowerCase()));
 const neu=[];let dup=0,bad=0;
 for(const r of rows.slice(hi+1)){
  const date=pDate(r[cD]);let a=null;
  if(cA>=0&&String(r[cA]??'').trim())a=pAmt(r[cA]);
  else{const w=cW>=0?pAmt(r[cW]):null,c=cC>=0?pAmt(r[cC]):null;if(w!==null||c!==null)a=(c?Math.abs(c):0)-(w?Math.abs(w):0)}
  const desc=String(r[cS]??'').trim().replace(/\s+/g,' ');
  if(!date||a===null||!desc){bad++;continue}
  if(flip&&cA>=0)a=-a;
  a=Math.round(a*100)/100;
  const k=date+'|'+a.toFixed(2)+'|'+desc.toLowerCase();if(seen.has(k)){dup++;continue}seen.add(k);
  neu.push({id:id(),date,desc,amount:a,cat:catFor(desc,a)});
 }
 if(!neu.length){msg.textContent=`No new transactions found${dup?` (${dup} already here)`:''}.`;return}
 snapshot();
 const months=new Set(neu.map(t=>t.date.slice(0,7)));
 const hadSample=st.tx.some(t=>t.sample);if(hadSample){st.tx.forEach(t=>t.sample&&months.add(t.date.slice(0,7)));st.tx=st.tx.filter(t=>!t.sample)}
 st.tx.push(...neu);
 const outN=neu.filter(t=>t.amount<0).length;
 if(neu.every(t=>t.amount>0)||neu.every(t=>t.amount<0))msg.textContent=`Imported ${neu.length} transactions. They are all ${neu[0].amount>0?'positive':'negative'}; if spending shows as money in, tick the box above, press Undo and import again.`;
 else msg.textContent=`Imported ${neu.length} transactions (${outN} going out)${dup?`, skipped ${dup} already here`:''}${bad?`, ${bad} rows unreadable`:''}${hadSample?'. Sample activity removed':''}.`;
 month=[...months].sort().pop();changed(false,[...months]);renderComputed();
}
const readFile=f=>{if(!f)return;const r=new FileReader();r.onload=()=>loaded&&importCsv(String(r.result));r.readAsText(f)};
$('#file').onchange=e=>{readFile(e.target.files[0]);e.target.value=''};
const dz=$('#drop');
dz.addEventListener('dragover',e=>{e.preventDefault();dz.classList.add('over')});
dz.addEventListener('dragleave',()=>dz.classList.remove('over'));
dz.addEventListener('drop',e=>{e.preventDefault();dz.classList.remove('over');readFile(e.dataTransfer.files[0])});

addEventListener('hashchange',route);
route();
boot();
new MutationObserver(()=>{for(const c of document.querySelectorAll('.stack td:not([data-l])')){let i=0,p=c;while(p=p.previousElementSibling)i+=p.colSpan;c.dataset.l=c.closest('table').rows[0].cells[i]?.textContent||''}}).observe(document,{childList:true,subtree:true})
}
