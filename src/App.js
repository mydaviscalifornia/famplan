import { useState, useEffect, useCallback } from "react";

const MONTH_NAMES = ["January","February","March","April","May","June","July","August","September","October","November","December"];
const DAY_NAMES_SHORT = ["Sun","Mon","Tue","Wed","Thu","Fri","Sat"];
const DAY_NAMES_FULL = ["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"];
const TODAY = new Date();

// ── storage (localStorage — device-private, no server needed) ─────────────────
const store = {
  get(key) {
    try { const v = localStorage.getItem(key); return v ? JSON.parse(v) : null; } catch(e) { return null; }
  },
  set(key, val) {
    try { localStorage.setItem(key, JSON.stringify(val)); return true; } catch(e) { return false; }
  },
};

// ── helpers ───────────────────────────────────────────────────────────────────
function fmtKey(d) {
  return `famplan:${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
}
function sameDay(a,b) { return a.getFullYear()===b.getFullYear()&&a.getMonth()===b.getMonth()&&a.getDate()===b.getDate(); }
function isWeekend(d) { return d.getDay()===0||d.getDay()===6; }
function isToday(d) { return sameDay(d,TODAY); }
function addDays(d,n) { const r=new Date(d); r.setDate(r.getDate()+n); return r; }
function startOfWeek(d) { const r=new Date(d); r.setDate(r.getDate()-r.getDay()); return r; }

function getMonthWeeks(year,month) {
  const first=new Date(year,month,1);
  const last=new Date(year,month+1,0);
  const start=new Date(first); start.setDate(1-first.getDay());
  const days=[]; let curr=new Date(start);
  while(curr<=last||days.length%7!==0){ days.push(new Date(curr)); curr.setDate(curr.getDate()+1); if(days.length>42)break; }
  const weeks=[]; for(let i=0;i<days.length;i+=7) weeks.push(days.slice(i,i+7));
  return weeks;
}

function dayDefault() { return {dropoff:null,pickup:null,custody:null,wildcard:false,notes:""}; }

function getDayOwner(day,date) {
  if(isWeekend(date)) return day.custody;
  const counts={};
  if(day.dropoff) counts[day.dropoff]=(counts[day.dropoff]||0)+1;
  if(day.pickup)  counts[day.pickup]=(counts[day.pickup]||0)+1;
  const entries=Object.entries(counts);
  if(!entries.length) return null;
  if(entries.length===1) return entries[0][0];
  if(entries.some(([k])=>k==="together")) return "together";
  const sorted=entries.sort((a,b)=>b[1]-a[1]);
  if(sorted[0][1]>sorted[1][1]) return sorted[0][0];
  return "split";
}

// ── design tokens ─────────────────────────────────────────────────────────────
const C = {
  father:    {dot:"#2E8B3A",light:"#D4EDDA",text:"#155724",btn:"#2E8B3A",pill:"#EAF3DE",pillText:"#173404"},
  mother:    {dot:"#C2185B",light:"#FADADD",text:"#7B0032",btn:"#C2185B",pill:"#FBEAF0",pillText:"#4B1528"},
  alternate: {dot:"#0F6E56",light:"#E1F5EE",text:"#085041",btn:"#0F6E56",pill:"#E1F5EE",pillText:"#04342C"},
  together:  {dot:"#6A3DBB",light:"#EDE7F6",text:"#311B92",btn:"#6A3DBB",pill:"#EDE7F6",pillText:"#26215C"},
  split:     {dot:"#6A3DBB",light:"#EDE7F6",text:"#311B92"},
  wildcard:  {dot:"#3B6D11",btn:"#3B6D11"},
};

// ── small components ──────────────────────────────────────────────────────────
function SelBtn({label,type,current,onClick}) {
  const active=current===type; const c=C[type];
  return (
    <button onClick={()=>onClick(active?null:type)} style={{
      fontSize:10,fontWeight:500,padding:"3px 8px",borderRadius:4,
      border:`1px solid ${active?c.btn:"#ddd"}`,
      background:active?c.btn:"transparent",
      color:active?"#fff":"#888",cursor:"pointer",transition:"all 0.1s",whiteSpace:"nowrap",
    }}>{label}</button>
  );
}

function NavBtn({onClick,children}) {
  return (
    <button onClick={onClick} style={{
      background:"none",border:"0.5px solid #ddd",borderRadius:6,
      width:30,height:30,cursor:"pointer",fontSize:16,color:"#555",
      display:"flex",alignItems:"center",justifyContent:"center",
    }}>{children}</button>
  );
}

function ViewToggle({view,setView}) {
  return (
    <div style={{display:"flex",background:"#f1f1f1",borderRadius:8,padding:2,gap:1}}>
      {[["daily","Day"],["weekly","Week"],["monthly","Month"]].map(([v,label])=>(
        <button key={v} onClick={()=>setView(v)} style={{
          fontSize:12,fontWeight:500,padding:"5px 14px",borderRadius:6,
          border:"none",cursor:"pointer",transition:"all 0.15s",
          background:view===v?"#fff":"transparent",
          color:view===v?"#1a1a1a":"#888",
          boxShadow:view===v?"0 1px 3px rgba(0,0,0,0.1)":"none",
        }}>{label}</button>
      ))}
    </div>
  );
}

function StatPills({stats}) {
  return (
    <div style={{display:"flex",gap:5,flexWrap:"wrap"}}>
      {[["father","Dad"],["mother","Mom"],["alternate","Sitter"],["together","Together"]].map(([k,label])=>(
        <span key={k} style={{fontSize:10,fontWeight:500,padding:"3px 8px",borderRadius:20,
          background:C[k].pill,color:C[k].pillText}}>{label} {stats[k]}</span>
      ))}
      <span style={{fontSize:10,fontWeight:500,padding:"3px 8px",borderRadius:20,
        background:"#EAF3DE",color:"#173404"}}>★ {stats.wildcard}</span>
    </div>
  );
}

// ── DAILY VIEW ────────────────────────────────────────────────────────────────
function DailyBlock({title,children}) {
  return (
    <div style={{background:"#fff",border:"0.5px solid #e4e4e4",borderRadius:10,padding:"14px 16px",marginBottom:10}}>
      <div style={{fontSize:9,fontWeight:600,color:"#bbb",letterSpacing:"0.08em",textTransform:"uppercase",marginBottom:12}}>{title}</div>
      {children}
    </div>
  );
}

function DailyRow({label,field,day,date,onUpdate}) {
  return (
    <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",padding:"7px 0",borderBottom:"0.5px solid #f2f2f2"}}>
      <span style={{fontSize:13,color:"#555",minWidth:80}}>{label}</span>
      <div style={{display:"flex",gap:4}}>
        <SelBtn label="Dad"      type="father"    current={day[field]} onClick={v=>onUpdate(date,{[field]:v})} />
        <SelBtn label="Mom"      type="mother"    current={day[field]} onClick={v=>onUpdate(date,{[field]:v})} />
        <SelBtn label="Sitter"   type="alternate" current={day[field]} onClick={v=>onUpdate(date,{[field]:v})} />
        <SelBtn label="Together" type="together"  current={day[field]} onClick={v=>onUpdate(date,{[field]:v})} />
      </div>
    </div>
  );
}

function DailyView({date,setDate,data,onUpdate,wildcardLabel}) {
  const key=fmtKey(date);
  const day=data[key]||dayDefault();
  const weekend=isWeekend(date);

  return (
    <div>
      <div style={{display:"flex",alignItems:"center",gap:10,marginBottom:16}}>
        <NavBtn onClick={()=>setDate(addDays(date,-1))}>‹</NavBtn>
        <div style={{flex:1,textAlign:"center"}}>
          <div style={{fontSize:24,fontWeight:500,color:"#1a1a1a"}}>{DAY_NAMES_FULL[date.getDay()]}</div>
          <div style={{fontSize:13,color:"#aaa",marginTop:2}}>
            {MONTH_NAMES[date.getMonth()]} {date.getDate()}, {date.getFullYear()}
            {isToday(date)&&<span style={{marginLeft:6,fontSize:9,fontWeight:600,color:"#185FA5",background:"#E6F1FB",padding:"2px 7px",borderRadius:10}}>TODAY</span>}
          </div>
        </div>
        <NavBtn onClick={()=>setDate(addDays(date,1))}>›</NavBtn>
      </div>

      <DailyBlock title={weekend?"Weekend — custody":"School day — transport"}>
        {weekend
          ? <DailyRow label="With" field="custody" day={day} date={date} onUpdate={onUpdate} />
          : <><DailyRow label="Drop-off" field="dropoff" day={day} date={date} onUpdate={onUpdate} /><DailyRow label="Pick-up" field="pickup" day={day} date={date} onUpdate={onUpdate} /></>
        }
        <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",paddingTop:10}}>
          <span style={{fontSize:13,color:"#555"}}>{wildcardLabel||"Flag"}</span>
          <button onClick={()=>onUpdate(date,{wildcard:!day.wildcard})} style={{
            fontSize:11,fontWeight:500,padding:"4px 14px",borderRadius:6,
            border:`1px solid ${day.wildcard?C.wildcard.btn:"#ddd"}`,
            background:day.wildcard?C.wildcard.btn:"transparent",
            color:day.wildcard?"#fff":"#888",cursor:"pointer",
          }}>★ {day.wildcard?"Flagged":"Flag this day"}</button>
        </div>
      </DailyBlock>

      <DailyBlock title="Notes">
        <textarea rows={5} value={day.notes||""} onChange={e=>onUpdate(date,{notes:e.target.value})}
          placeholder="What actually happened today? Log incidents, late pickups, no-shows, or any observations…"
          style={{
            width:"100%",fontSize:13,fontFamily:"inherit",
            border:"0.5px solid #e0e0e0",borderRadius:8,background:"#fafafa",
            color:"#222",outline:"none",resize:"vertical",lineHeight:1.6,
            padding:"10px 12px",boxSizing:"border-box",
          }}
        />
        <div style={{display:"flex",justifyContent:"space-between",marginTop:5}}>
          <span style={{fontSize:10,color:"#ccc"}}>{(day.notes||"").length} chars · saves automatically</span>
          {(day.notes||"").length>0&&(
            <button onClick={()=>onUpdate(date,{notes:""})} style={{fontSize:10,color:"#cc4444",background:"none",border:"none",cursor:"pointer"}}>clear</button>
          )}
        </div>
      </DailyBlock>
    </div>
  );
}

// ── WEEKLY VIEW ───────────────────────────────────────────────────────────────
function WeeklyView({weekStart,setWeekStart,data,onUpdate,wildcardLabel}) {
  const days=Array.from({length:7},(_,i)=>addDays(weekStart,i));
  const weekEnd=days[6];
  const cb={padding:"5px 8px",display:"flex",alignItems:"center",gap:4,flexWrap:"wrap",borderRight:"0.5px solid #ebebeb"};

  return (
    <div>
      <div style={{display:"flex",alignItems:"center",gap:10,marginBottom:14}}>
        <NavBtn onClick={()=>setWeekStart(addDays(weekStart,-7))}>‹</NavBtn>
        <div style={{flex:1,textAlign:"center",fontSize:15,fontWeight:500,color:"#1a1a1a"}}>
          {MONTH_NAMES[weekStart.getMonth()].slice(0,3)} {weekStart.getDate()} – {MONTH_NAMES[weekEnd.getMonth()].slice(0,3)} {weekEnd.getDate()}, {weekEnd.getFullYear()}
        </div>
        <NavBtn onClick={()=>setWeekStart(addDays(weekStart,7))}>›</NavBtn>
      </div>

      <div style={{display:"grid",gridTemplateColumns:"60px 1fr 1fr 32px 32px",fontSize:9,color:"#ccc",
        letterSpacing:"0.07em",textTransform:"uppercase",padding:"3px 0 6px",borderBottom:"0.5px solid #ebebeb",marginBottom:6}}>
        <div style={{paddingLeft:8}}>Date</div>
        <div style={{paddingLeft:8}}>Drop-off</div>
        <div style={{paddingLeft:8}}>Pick-up</div>
        <div style={{textAlign:"center"}}>★</div>
        <div style={{textAlign:"center"}}>✎</div>
      </div>

      <div style={{border:"0.5px solid #ebebeb",borderRadius:10,overflow:"hidden"}}>
        {days.map((date,i)=>{
          const key=fmtKey(date);
          const day=data[key]||dayDefault();
          const weekend=isWeekend(date);
          const today=isToday(date);
          const owner=getDayOwner(day,date);

          return (
            <div key={i} style={{
              borderBottom:i<6?"0.5px solid #ebebeb":"none",
              borderLeft:today?"3px solid #185FA5":"3px solid transparent",
              background:today?"rgba(24,95,165,0.02)":"transparent",
            }}>
              <div style={{display:"grid",gridTemplateColumns:weekend?"60px 1fr 32px 32px":"60px 1fr 1fr 32px 32px",minHeight:48}}>
                <div style={{...cb,flexDirection:"column",alignItems:"flex-start",justifyContent:"center",gap:1,background:"#f9f9f9",minWidth:60}}>
                  {owner&&<div style={{width:6,height:6,borderRadius:"50%",background:C[owner]?.dot||"#ddd",marginBottom:1}}/>}
                  <span style={{fontSize:9,fontWeight:600,color:"#bbb",letterSpacing:"0.05em",textTransform:"uppercase"}}>{DAY_NAMES_SHORT[date.getDay()]}</span>
                  <span style={{fontSize:12,fontWeight:500,color:"#333",fontFamily:"monospace"}}>
                    {String(date.getMonth()+1).padStart(2,"0")}/{String(date.getDate()).padStart(2,"0")}
                  </span>
                </div>

                {weekend?(
                  <div style={{...cb,flexDirection:"column",alignItems:"flex-start",padding:"5px 8px"}}>
                    <span style={{fontSize:9,color:"#ccc",letterSpacing:"0.05em",textTransform:"uppercase",marginBottom:3}}>with</span>
                    <div style={{display:"flex",gap:3}}>
                      <SelBtn label="Dad"      type="father"    current={day.custody} onClick={v=>onUpdate(date,{custody:v})} />
                      <SelBtn label="Mom"      type="mother"    current={day.custody} onClick={v=>onUpdate(date,{custody:v})} />
                      <SelBtn label="Sitter"   type="alternate" current={day.custody} onClick={v=>onUpdate(date,{custody:v})} />
                      <SelBtn label="Together" type="together"  current={day.custody} onClick={v=>onUpdate(date,{custody:v})} />
                    </div>
                  </div>
                ):(
                  <>
                    <div style={{...cb,flexDirection:"column",alignItems:"flex-start",padding:"5px 8px"}}>
                      <span style={{fontSize:9,color:"#ccc",letterSpacing:"0.05em",textTransform:"uppercase",marginBottom:3}}>drop-off</span>
                      <div style={{display:"flex",gap:3}}>
                        <SelBtn label="Dad"      type="father"    current={day.dropoff} onClick={v=>onUpdate(date,{dropoff:v})} />
                        <SelBtn label="Mom"      type="mother"    current={day.dropoff} onClick={v=>onUpdate(date,{dropoff:v})} />
                        <SelBtn label="Sitter"   type="alternate" current={day.dropoff} onClick={v=>onUpdate(date,{dropoff:v})} />
                        <SelBtn label="Together" type="together"  current={day.dropoff} onClick={v=>onUpdate(date,{dropoff:v})} />
                      </div>
                    </div>
                    <div style={{...cb,flexDirection:"column",alignItems:"flex-start",padding:"5px 8px"}}>
                      <span style={{fontSize:9,color:"#ccc",letterSpacing:"0.05em",textTransform:"uppercase",marginBottom:3}}>pick-up</span>
                      <div style={{display:"flex",gap:3}}>
                        <SelBtn label="Dad"      type="father"    current={day.pickup} onClick={v=>onUpdate(date,{pickup:v})} />
                        <SelBtn label="Mom"      type="mother"    current={day.pickup} onClick={v=>onUpdate(date,{pickup:v})} />
                        <SelBtn label="Sitter"   type="alternate" current={day.pickup} onClick={v=>onUpdate(date,{pickup:v})} />
                        <SelBtn label="Together" type="together"  current={day.pickup} onClick={v=>onUpdate(date,{pickup:v})} />
                      </div>
                    </div>
                  </>
                )}

                <div style={{display:"flex",alignItems:"center",justifyContent:"center",borderLeft:"0.5px solid #ebebeb",borderRight:"0.5px solid #ebebeb"}}>
                  <button onClick={()=>onUpdate(date,{wildcard:!day.wildcard})} title={wildcardLabel} style={{
                    width:24,height:24,borderRadius:5,
                    border:`1px solid ${day.wildcard?C.wildcard.btn:"#e0e0e0"}`,
                    background:day.wildcard?C.wildcard.btn:"transparent",
                    color:day.wildcard?"#fff":"#d0d0d0",
                    cursor:"pointer",fontSize:11,display:"flex",alignItems:"center",justifyContent:"center",
                  }}>★</button>
                </div>

                <div style={{display:"flex",alignItems:"center",justifyContent:"center"}}>
                  {(day.notes||"").length>0
                    ?<span title={day.notes} style={{fontSize:9,fontWeight:600,color:"#185FA5",background:"#E6F1FB",borderRadius:4,padding:"2px 5px",cursor:"default"}}>✎</span>
                    :<span style={{fontSize:11,color:"#e8e8e8"}}>—</span>
                  }
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ── MONTHLY VIEW ──────────────────────────────────────────────────────────────
function MonthlyView({year,month,setYear,setMonth,data,onDayClick}) {
  const weeks=getMonthWeeks(year,month);

  return (
    <div>
      <div style={{display:"flex",alignItems:"center",gap:10,marginBottom:14}}>
        <NavBtn onClick={()=>{if(month===0){setMonth(11);setYear(y=>y-1);}else{setMonth(m=>m-1);}}}>‹</NavBtn>
        <div style={{flex:1,textAlign:"center",fontSize:18,fontWeight:500,color:"#1a1a1a"}}>{MONTH_NAMES[month]} {year}</div>
        <NavBtn onClick={()=>{if(month===11){setMonth(0);setYear(y=>y+1);}else{setMonth(m=>m+1);}}}>›</NavBtn>
      </div>

      <div style={{display:"grid",gridTemplateColumns:"repeat(7,1fr)",gap:3,marginBottom:4}}>
        {DAY_NAMES_SHORT.map(d=>(
          <div key={d} style={{textAlign:"center",fontSize:9,fontWeight:600,color:"#ccc",letterSpacing:"0.07em",textTransform:"uppercase",padding:"3px 0"}}>{d}</div>
        ))}
      </div>

      <div style={{display:"flex",flexDirection:"column",gap:3}}>
        {weeks.map((week,wi)=>(
          <div key={wi} style={{display:"grid",gridTemplateColumns:"repeat(7,1fr)",gap:3}}>
            {week.map((date,di)=>{
              const key=fmtKey(date);
              const day=data[key]||dayDefault();
              const otherMonth=date.getMonth()!==month;
              const today=isToday(date);
              const owner=getDayOwner(day,date);
              const hasNote=(day.notes||"").length>0;
              const bg=owner?(C[owner]?.light||"#f0ecfa"):(otherMonth?"#fafafa":"#f7f7f7");
              const textColor=owner?(C[owner]?.text||"#311B92"):(otherMonth?"#ccc":"#555");

              return (
                <div key={di} onClick={()=>onDayClick(date)}
                  style={{
                    borderRadius:8,padding:"7px 4px 8px",background:bg,
                    border:today?`2px solid ${owner?C[owner]?.dot:"#185FA5"}`:"1.5px solid transparent",
                    cursor:"pointer",minHeight:54,display:"flex",flexDirection:"column",
                    alignItems:"center",justifyContent:"flex-start",gap:3,
                    opacity:otherMonth?0.35:1,transition:"transform 0.08s",position:"relative",
                  }}
                  onMouseEnter={e=>e.currentTarget.style.transform="scale(1.06)"}
                  onMouseLeave={e=>e.currentTarget.style.transform="scale(1)"}
                >
                  <span style={{fontSize:13,fontWeight:today?600:400,color:textColor,fontFamily:"monospace"}}>{date.getDate()}</span>
                  {owner&&<div style={{width:8,height:8,borderRadius:"50%",background:C[owner].dot,opacity:0.85}}/>}
                  <div style={{display:"flex",gap:2,position:"absolute",bottom:4,left:0,right:0,justifyContent:"center"}}>
                    {day.wildcard&&<div style={{width:5,height:5,borderRadius:"50%",background:C.wildcard.dot}}/>}
                    {hasNote&&<div style={{width:5,height:5,borderRadius:"50%",background:"#185FA5"}}/>}
                  </div>
                </div>
              );
            })}
          </div>
        ))}
      </div>

      <div style={{display:"flex",gap:12,marginTop:14,flexWrap:"wrap",borderTop:"0.5px solid #eee",paddingTop:12,alignItems:"center"}}>
        {[["father","Dad — green"],["mother","Mom — pink"],["alternate","Sitter — teal"],["together","Together — purple"]].map(([k,label])=>(
          <div key={k} style={{display:"flex",alignItems:"center",gap:5}}>
            <div style={{width:13,height:13,borderRadius:3,background:C[k].light,border:`1.5px solid ${C[k].dot}`}}/>
            <span style={{fontSize:11,color:"#777"}}>{label}</span>
          </div>
        ))}
        <div style={{display:"flex",alignItems:"center",gap:5}}>
          <div style={{width:7,height:7,borderRadius:"50%",background:C.wildcard.dot}}/>
          <span style={{fontSize:11,color:"#777"}}>Flag</span>
        </div>
        <div style={{display:"flex",alignItems:"center",gap:5}}>
          <div style={{width:7,height:7,borderRadius:"50%",background:"#185FA5"}}/>
          <span style={{fontSize:11,color:"#777"}}>Note</span>
        </div>
        <span style={{fontSize:10,color:"#ccc",marginLeft:"auto"}}>Tap any day → detail view</span>
      </div>
    </div>
  );
}

// ── ROOT ──────────────────────────────────────────────────────────────────────
export default function App() {
  const [view,setView]=useState("weekly");
  const [data,setData]=useState({});
  const [wildcardLabel,setWildcardLabel]=useState("Flag");
  const [loading,setLoading]=useState(true);
  const [saveStatus,setSaveStatus]=useState("");

  const [dailyDate,setDailyDate]=useState(new Date(TODAY));
  const [weekStart,setWeekStart]=useState(startOfWeek(TODAY));
  const [monthYear,setMonthYear]=useState(TODAY.getFullYear());
  const [monthMonth,setMonthMonth]=useState(TODAY.getMonth());

  // load data for a set of dates from localStorage
  const loadDates=useCallback((dates)=>{
    const newData={};
    for(const d of dates){
      const val=store.get(fmtKey(d));
      if(val) newData[fmtKey(d)]=val;
    }
    setData(prev=>({...prev,...newData}));
  },[]);

  // initial boot
  useEffect(()=>{
    const settings=store.get("famplan:settings");
    if(settings?.wildcardLabel) setWildcardLabel(settings.wildcardLabel);
    loadDates(getMonthWeeks(monthYear,monthMonth).flat());
    setLoading(false);
  },[]);

  // reload when navigating months
  useEffect(()=>{
    loadDates(getMonthWeeks(monthYear,monthMonth).flat());
  },[monthYear,monthMonth]);

  // write a day update
  const updateDay=useCallback((date,updates)=>{
    const key=fmtKey(date);
    setData(prev=>{
      const cur=prev[key]||dayDefault();
      const updated={...cur,...updates};
      const ok=store.set(key,updated);
      setSaveStatus(ok?"saved ✓":"error");
      setTimeout(()=>setSaveStatus(""),1400);
      return{...prev,[key]:updated};
    });
  },[]);

  const handleWildcardLabel=(label)=>{
    setWildcardLabel(label);
    store.set("famplan:settings",{wildcardLabel:label});
  };

  function getStats(){
    const s={father:0,mother:0,alternate:0,together:0,wildcard:0};
    for(const w of getMonthWeeks(monthYear,monthMonth)) for(const d of w){
      if(d.getMonth()!==monthMonth) continue;
      const day=data[fmtKey(d)]||dayDefault();
      if(isWeekend(d)){ if(day.custody) s[day.custody]++; }
      else{ if(day.dropoff) s[day.dropoff]++; if(day.pickup) s[day.pickup]++; }
      if(day.wildcard) s.wildcard++;
    }
    return s;
  }

  function exportCSV(){
    const rows=[["Date","Day","Type","Drop-off","Pick-up","Custody","Flag","Notes"]];
    for(const w of getMonthWeeks(monthYear,monthMonth)) for(const d of w){
      if(d.getMonth()!==monthMonth) continue;
      const day=data[fmtKey(d)]||dayDefault();
      rows.push([
        fmtKey(d).replace("famplan:",""),
        DAY_NAMES_SHORT[d.getDay()],
        isWeekend(d)?"Weekend":"Weekday",
        day.dropoff||"", day.pickup||"", day.custody||"",
        day.wildcard?wildcardLabel:"",
        `"${(day.notes||"").replace(/"/g,'""')}"`
      ]);
    }
    const csv=rows.map(r=>r.join(",")).join("\n");
    const blob=new Blob([csv],{type:"text/csv"});
    const url=URL.createObjectURL(blob);
    const a=document.createElement("a");
    a.href=url; a.download=`famplan-${monthYear}-${String(monthMonth+1).padStart(2,"0")}.csv`;
    a.click(); URL.revokeObjectURL(url);
  }

  return (
    <div style={{fontFamily:"system-ui,sans-serif",padding:"14px 16px",maxWidth:860,margin:"0 auto"}}>

      <div style={{display:"flex",alignItems:"center",gap:10,marginBottom:14,flexWrap:"wrap"}}>
        <span style={{fontWeight:700,fontSize:15,color:"#1a1a1a",letterSpacing:"-0.02em"}}>FamPlan</span>
        <ViewToggle view={view} setView={setView}/>
        <StatPills stats={getStats()}/>
        {saveStatus&&<span style={{fontSize:10,color:"#aaa"}}>{saveStatus}</span>}
        <button onClick={exportCSV} style={{marginLeft:"auto",fontSize:11,padding:"5px 12px",
          border:"0.5px solid #ddd",borderRadius:6,background:"none",cursor:"pointer",color:"#888"}}>CSV ↓</button>
      </div>

      {view!=="monthly"&&(
        <div style={{display:"flex",alignItems:"center",gap:6,marginBottom:12}}>
          <span style={{fontSize:11,color:"#ccc"}}>★ label:</span>
          <input type="text" value={wildcardLabel} onChange={e=>handleWildcardLabel(e.target.value)}
            placeholder="No-show, Late…"
            style={{fontSize:11,padding:"3px 8px",border:"0.5px solid #ddd",borderRadius:6,width:150,outline:"none",color:"#555"}}/>
        </div>
      )}

      {loading?(
        <div style={{textAlign:"center",padding:"3rem",color:"#ccc",fontSize:13}}>Loading…</div>
      ):(
        <>
          {view==="daily"&&<DailyView date={dailyDate} setDate={setDailyDate} data={data} onUpdate={updateDay} wildcardLabel={wildcardLabel}/>}
          {view==="weekly"&&<WeeklyView weekStart={weekStart} setWeekStart={setWeekStart} data={data} onUpdate={updateDay} wildcardLabel={wildcardLabel}/>}
          {view==="monthly"&&<MonthlyView year={monthYear} month={monthMonth} setYear={setMonthYear} setMonth={setMonthMonth} data={data}
            onDayClick={(date)=>{setDailyDate(date);setView("daily");}}/>}
        </>
      )}
    </div>
  );
}
