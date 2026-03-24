// ═══════════════════════════════════════════════════════════════
// LEAV · Module Gestion des Véhicules
// Application React — Python + React full stack
// ═══════════════════════════════════════════════════════════════
const { useState, useEffect, useCallback, useRef, useMemo } = React;

// ── API ──────────────────────────────────────────────────────
const API_BASE = window.location.origin;
const api = {
  data:   `${API_BASE}/api/data`,
  stats:  `${API_BASE}/api/stats`,
  update: `${API_BASE}/api/assignment/update`,
  reset:  `${API_BASE}/api/assignment/reset`,
  csv:    `${API_BASE}/api/export/csv`,
};

// ── Constantes ───────────────────────────────────────────────
const M_NAMES = {
  "2025-10": "Octobre 2025",
  "2025-11": "Novembre 2025",
  "2025-12": "Décembre 2025",
  "2026-01": "Janvier 2026",
};
const FR_D  = {Mon:"Lun",Tue:"Mar",Wed:"Mer",Thu:"Jeu",Fri:"Ven",Sat:"Sam",Sun:"Dim"};
const FR_DL = {Mon:"Lundi",Tue:"Mardi",Wed:"Mercredi",Thu:"Jeudi",Fri:"Vendredi",Sat:"Samedi",Sun:"Dimanche"};
const FR_M  = ["","Jan","Fév","Mar","Avr","Mai","Jun","Jul","Aoû","Sep","Oct","Nov","Déc"];
const COLS  = ["#007A4D","#1A3A5C","#009960","#244e7a","#00796B",
               "#005E3B","#112840","#00B872","#0369A1","#D97706",
               "#7C3AED","#DC2626","#0891B2","#059669","#9333EA",
               "#2563EB","#C2410C","#0F766E","#1D4ED8"];
const OBL = [
  {kw:"SAUR",    req:["ATTELAGE"],          label:"Attelage requis"},
  {kw:"APSC",    req:["TRAFIC","3PLACES"],  label:"TRAFIC 3P requis"},
  {kw:"CUIS",    req:["KANGOO"],            label:"Kangoo requis"},
  {kw:"CUISINE", req:["KANGOO"],            label:"Kangoo requis"},
  {kw:"LAV",     req:["KANGOO_R"],          label:"Kangoo R requis"},
  {kw:"THM",     req:["3PLACES"],           label:"3 places min."},
];

// ── Helpers ──────────────────────────────────────────────────
const prColor  = pr => COLS[(parseInt(pr.replace("PR",""))-1) % COLS.length];
const parseDate = ds => {
  const d = new Date(ds+"T00:00:00");
  const e = d.toLocaleDateString("en-US",{weekday:"short"});
  return { day:d.getDate(), month:FR_M[d.getMonth()+1], dayFr:FR_D[e]||e, dayFrL:FR_DL[e]||e };
};
const shortT = t => {
  const u=t.toUpperCase();
  if(u.includes("TRAFIC")&&u.includes("ATTEL"))return"TRAFIC+ATT";
  if(u.includes("TRAFIC"))return u.includes("2 PLACES")?"TRAFIC 2P":"TRAFIC 3P";
  if(u.includes("KANGOO R"))return"KANGOO R";
  if(u.includes("KANGOO")&&u.includes("ATTEL"))return"KANGOO+ATT";
  if(u.includes("KANGOO"))return"KANGOO";
  if(u.includes("EXPERT"))return"EXPERT";
  if(u.includes("CLIO"))return"CLIO";
  return t.split(" ").slice(0,2).join(" ");
};
const getLabels = tts => {
  const s=new Set();
  tts.forEach(tt=>{ const u=tt.toUpperCase(); OBL.forEach(o=>{ if(u.includes(o.kw)&&o.label)s.add(o.label); }); });
  return [...s];
};
const getReq = tts => {
  const s=new Set();
  tts.forEach(tt=>{ const u=tt.toUpperCase(); OBL.forEach(o=>{ if(u.includes(o.kw))o.req.forEach(r=>s.add(r)); }); });
  return [...s];
};
const vehOk = (v,req,vdata) => {
  if(!req.length) return true;
  const c=new Set(vdata[v]?.categories||[]);
  for(const r of req){
    if(r==="ATTELAGE"&&!c.has("ATTELAGE"))return false;
    if(r==="TRAFIC"  &&!c.has("TRAFIC"))  return false;
    if(r==="KANGOO"  &&!c.has("KANGOO"))  return false;
    if(r==="KANGOO_R"&&!c.has("KANGOO_R")&&!c.has("KANGOO"))return false;
    if(r==="3PLACES" &&!c.has("3PLACES")) return false;
  }
  return true;
};

// ── Hook: données API ────────────────────────────────────────
function useLeav() {
  const [data,    setData]    = useState(null);
  const [loading, setLoading] = useState(true);
  const [error,   setError]   = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const r = await fetch(api.data);
      if(!r.ok) throw new Error(`HTTP ${r.status}: ${r.statusText}`);
      setData(await r.json());
      setError(null);
    } catch(e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(()=>{ load(); },[load]);

  const updateAssignment = useCallback(async (date,pr,vehicle) => {
    const r = await fetch(api.update,{
      method:"POST",
      headers:{"Content-Type":"application/json"},
      body:JSON.stringify({date,pr,vehicle}),
    });
    const json = await r.json();
    if(json.ok) await load();
    return json;
  },[load]);

  const resetAll = useCallback(async () => {
    await fetch(api.reset,{method:"POST"});
    await load();
  },[load]);

  return {data,loading,error,updateAssignment,resetAll};
}

// ── Hook: toast ──────────────────────────────────────────────
function useToast(){
  const [toast,setToast] = useState(null);
  const t = useRef(null);
  const show = useCallback((msg,type="ok",ms=2800)=>{
    if(t.current) clearTimeout(t.current);
    setToast({msg,type});
    t.current = setTimeout(()=>setToast(null),ms);
  },[]);
  return {toast,show};
}

// ════════════════════════════════════════════════════════════
// COMPOSANTS
// ════════════════════════════════════════════════════════════

function Toast({toast}){
  if(!toast) return null;
  const pfx = {ok:"✓ ",bad:"✗ ",wa:"⚠ "}[toast.type]||"";
  return <div className={`toast ${toast.type}`}>{pfx}{toast.msg}</div>;
}

function Spinner({msg="Chargement des données LEAV..."}){
  return <div className="spinner"><div className="spin"/><span>{msg}</span></div>;
}

// ── Topbar ──────────────────────────────────────────────────
function Topbar({stats}){
  return (
    <header className="tb">
      <div className="tb-stripe"/>
      <div className="tb-brand">
        <div className="tb-logo">LEAV</div>
        <div className="tb-ltext">
          <span className="l1">Laboratoire de la Vendée</span>
          <span className="l2">Environnement · Alimentation</span>
        </div>
      </div>
      <div className="tb-mod">
        <div className="tb-mod-ic">🚐</div>
        <div>
          <div className="tb-mod-mt">Gestion des Véhicules</div>
          <div className="tb-mod-ms">Module Tournées · Q4 2025 – Q1 2026</div>
        </div>
      </div>
      {stats && (
        <div className="tb-kpis">
          <div className="tkpi ok"><span className="tv">{stats.total}</span><span className="tl">associations</span></div>
          <div className="tkpi ok"><span className="tv">{stats.pct_preferred}%</span><span className="tl">préférentiel</span></div>
          <div className="tkpi er"><span className="tv">{stats.no_vehicle}</span><span className="tl">sans véhicule</span></div>
          <div className="tkpi wa"><span className="tv">{stats.indispo}</span><span className="tl">indisponibilités</span></div>
        </div>
      )}
      <div className="tb-user">
        <div className="tb-av">GC</div>
        <div className="tb-un">G. Ceuterickx</div>
      </div>
    </header>
  );
}

// ── Sidebar ─────────────────────────────────────────────────
function Sidebar({page,setPage,curMonth,setCurMonth,months,countByMonth,stats,onReset}){
  const NAV = [
    {id:"calendar",   ic:"📅", lbl:"Calendrier"},
    {id:"vehicles",   ic:"🚐", lbl:"Véhicules",  bx:"19"},
    {id:"preleveurs", ic:"👥", lbl:"Préleveurs",  bx:"19"},
    {id:"conflicts",  ic:"⚠️", lbl:"Conflits",   bx: stats?String(stats.no_vehicle+stats.indispo):"—", danger:true},
  ];
  return (
    <nav className="sb">
      <div className="sb-top">
        <div className="sb-period">
          <div className="pt">Période analysée</div>
          <div className="pv">Q4 2025 – Q1 2026</div>
          <div className="ps">67 jours ouvrés · 19 préleveurs</div>
        </div>
        {stats && (
          <div className="sb-scores">
            <div className="sb-sc">
              <div className="sv" style={{color:"var(--g)"}}>{stats.total}</div>
              <div className="sl">Assignés</div>
            </div>
            <div className="sb-sc">
              <div className="sv" style={{color:"var(--err)"}}>{stats.no_vehicle}</div>
              <div className="sl">Conflits</div>
            </div>
          </div>
        )}
      </div>
      <div className="sb-nav">
        <span className="sb-lbl">Navigation</span>
        {NAV.map(({id,ic,lbl,bx,danger})=>(
          <button key={id} className={`sb-btn${page===id?" active":""}`} onClick={()=>setPage(id)}>
            <span className="ic">{ic}</span>{lbl}
            {bx && <span className="bx" style={danger&&stats?.no_vehicle>0?{background:"rgba(220,38,38,.1)",borderColor:"rgba(220,38,38,.2)",color:"var(--err)"}:{}}>{bx}</span>}
          </button>
        ))}
        <hr className="sb-hr"/>
        <span className="sb-lbl">Période</span>
        {months.map(m=>(
          <button key={m} className={`sb-mth${curMonth===m?" active":""}`}
                  onClick={()=>{ setCurMonth(m); setPage("calendar"); }}>
            <span>{M_NAMES[m]||m}</span>
            <span className={`mc${(countByMonth[m]||0)>0?" has":""}`}>
              {countByMonth[m]??0}
            </span>
          </button>
        ))}
        <hr className="sb-hr"/>
        <span className="sb-lbl">Actions</span>
        <a href={api.csv} download className="sb-btn"><span className="ic">⬇</span>Exporter CSV complet</a>
        <button className="sb-btn" onClick={onReset}><span className="ic">↺</span>Réinitialiser</button>
      </div>
      <div className="sb-foot">
        <div className="sb-fcard">
          <div className="ft">📍 LEAV · La Roche-sur-Yon</div>
          <div className="fs">Rond-point Georges Duval<br/>85000 Vendée<br/>SAE Niort 2024–2025</div>
        </div>
      </div>
    </nav>
  );
}

// ── Page Calendrier ──────────────────────────────────────────
function CalPage({data,curMonth,onEdit}){
  const [prFilter,setPrFilter] = useState("all");

  const prefVeh = useMemo(()=>{
    const m={};
    Object.entries(data.vehicles||{}).forEach(([v,i])=>{ if(i.pref_pr) m[i.pref_pr]=v; });
    return m;
  },[data]);

  const dates = useMemo(()=>
    (data.work_dates||[]).filter(d=>d.startsWith(curMonth))
  ,[data,curMonth]);

  const prs = useMemo(()=>{
    const all=Object.keys(data.preleveurs||{});
    return prFilter==="all"?all:[prFilter];
  },[data,prFilter]);

  const aCount = useMemo(()=>
    dates.reduce((s,d)=>s+Object.keys(data.assignments?.[d]||{}).length,0)
  ,[dates,data]);

  function Pill({ds,pr}){
    const v  = data.assignments?.[ds]?.[pr];
    const u  = data.unassigned?.[ds]?.[pr];
    const pv = prefVeh[pr];
    const tts= data.tournee_by_pr?.[`${ds}||${pr}`]||[];
    const lbls=getLabels(tts);

    if(v){
      const ip=v===pv;
      return (
        <div className={`pill ${ip?"pp":"ps"}`}
             onClick={()=>onEdit(ds,pr)}
             title={`${v} · ${data.vehicles[v]?.type} · ${ip?"✓ Préférentiel":"Substitution"}`}>
          {ip && <span className="pdot"/>}
          <span className="pv">{v}</span>
          <span className="pt">{shortT(data.vehicles[v]?.type||"")}</span>
          {lbls[0] && <span className="preq">{lbls[0].slice(0,8)}</span>}
        </div>
      );
    }
    if(u){
      if(u.type==="absent")  return <div className="pill pa"><span className="pm pm-g">—</span></div>;
      if(u.type==="indispo") return (
        <div className="pill pi" title={u.reason}>
          <span className="pm pm-p">{(u.reason||"").slice(0,14)}</span>
        </div>
      );
      return (
        <div className="pill pn" onClick={()=>onEdit(ds,pr)} title={u.reason}>
          <span className="pm pm-r">Aucun véhicule</span>
          {lbls[0] && <span className="pt">{lbls[0]}</span>}
        </div>
      );
    }
    return <div className="pill pa"><span className="pm pm-g">—</span></div>;
  }

  return (
    <div className="pg">
      <div className="ph">
        <div>
          <div className="ph-eb">Module tournées</div>
          <div className="ph-title">Calendrier des <em>associations</em></div>
          <div className="ph-sub">Cliquez sur une cellule pour modifier · Contrôle de contraintes automatique</div>
        </div>
        <div className="ph-acts">
          <a href={api.csv} download className="btn btn-outline">⬇ Exporter CSV</a>
        </div>
      </div>

      <div className="fbar">
        <span className="fl">Filtrer :</span>
        <select className="fsel" value={prFilter} onChange={e=>setPrFilter(e.target.value)}>
          <option value="all">Tous les préleveurs (19)</option>
          {Object.keys(data.preleveurs||{}).map(pr=>(
            <option key={pr} value={pr}>{pr} · {data.preleveurs[pr].nom}</option>
          ))}
        </select>
        <div className="lgd">
          {[["ls-p","Préférentiel"],["ls-s","Substitution"],["ls-n","Sans véhicule"],["ls-i","Indisponible"],["ls-a","Absent"]]
            .map(([cls,lbl])=>(
              <div key={cls} className="li"><div className={`ls ${cls}`}/>{lbl}</div>
            ))}
        </div>
      </div>

      <div className="cal-shell">
        <div className="cal-hdr">
          <div>
            <div className="ch">{M_NAMES[curMonth]||curMonth}</div>
            <div className="cs">{dates.length} jours ouvrés · {prs.length} préleveurs</div>
          </div>
          <div className="cb">{aCount} associations</div>
        </div>
        <div className="cal-wrap">
          <table className="cal">
            <thead>
              <tr>
                <th>Préleveur</th>
                {dates.map(d=>{
                  const {day,dayFr}=parseDate(d);
                  return <th key={d}><div className="dh"><span className="dn">{day}</span><span className="dd">{dayFr}</span></div></th>;
                })}
              </tr>
            </thead>
            <tbody>
              {prs.map(pr=>{
                const col=prColor(pr);
                const sn=(data.preleveurs[pr]?.nom||"").replace("PRELEVEUR ","");
                return (
                  <tr key={pr}>
                    <td>
                      <div className="prl">
                        <span className="pc" style={{color:col}}>{pr}</span>
                        <span className="pn">{sn}</span>
                      </div>
                    </td>
                    {dates.map(d=>(
                      <td key={d}><Pill ds={d} pr={pr}/></td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

// ── Page Véhicules ───────────────────────────────────────────
function VehPage({data}){
  const [tab,setTab]=useState("all");
  const vehs=useMemo(()=>{
    const all=Object.values(data.vehicles||{});
    return tab==="all"?all:all.filter(v=>v.logo===tab);
  },[data,tab]);

  const tagCls=c=>{
    if(c==="TRAFIC")return"tag tt";
    if(c.includes("KANGOO"))return"tag tk";
    if(c==="EXPERT")return"tag te";
    if(c==="ATTELAGE")return"tag ta";
    if(c==="CLIO")return"tag tc";
    if(c.includes("PLACES"))return"tag t3";
    return"tag";
  };

  return (
    <div className="pg">
      <div className="ph">
        <div>
          <div className="ph-eb">Flotte</div>
          <div className="ph-title">Parc <em>véhicules</em></div>
          <div className="ph-sub">19 véhicules · LEAV (15) · Prêt CG (2) · Location (2)</div>
        </div>
      </div>

      <div className="banner bn-info">
        <span className="b-ic">ℹ️</span>
        <div>
          <strong>Contraintes de type par tournée : </strong>
          <strong>SAUR</strong> → Attelage ·{" "}
          <strong>APSC</strong> → TRAFIC 3P ·{" "}
          <strong>THM</strong> → 3 places min ·{" "}
          <strong>CUIS</strong> → Kangoo ·{" "}
          <strong>LAV</strong> → Kangoo R.
          Sans contrainte → tout type accepté.
        </div>
      </div>

      <div className="tab-row">
        {[["all","Tous (19)"],["LEAV","LEAV (15)"],["Prêt CG","Prêt CG (2)"],["Location","Location (2)"]].map(([id,lbl])=>(
          <button key={id} className={`tab${tab===id?" active":""}`} onClick={()=>setTab(id)}>{lbl}</button>
        ))}
      </div>

      <div className="vgrid">
        {vehs.map(v=>{
          const col=v.pref_pr?prColor(v.pref_pr):"#94A3B8";
          const bc =v.logo==="LEAV"?"bl":v.logo==="Prêt CG"?"bp":"blo";
          const pr =v.pref_pr;
          const pi =pr&&data.preleveurs?.[pr];
          return (
            <div key={v.immat} className="vc">
              <div className="vc-top">
                <span className="vc-immat">{v.immat}</span>
                <span className={`bdg ${bc}`}>{v.logo}</span>
              </div>
              <div className="vc-type">{v.type}</div>
              <div className="tags">
                {(v.categories||[]).map(c=>(
                  <span key={c} className={tagCls(c)}>{c}</span>
                ))}
              </div>
              <div className="vc-pr">
                {pi ? (
                  <>
                    <div className="vc-av" style={{background:col}}>{pr}</div>
                    <div style={{display:"flex",flexDirection:"column",gap:1,minWidth:0}}>
                      <span className="vc-pc" style={{color:col}}>{pr}</span>
                      <span className="vc-pn">{pi.nom}</span>
                    </div>
                  </>
                ) : <span className="vc-nop">Véhicule de réserve / pool</span>}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ── Page Préleveurs ──────────────────────────────────────────
function PrPage({data}){
  const prefVeh=useMemo(()=>{
    const m={};
    Object.entries(data.vehicles||{}).forEach(([v,i])=>{ if(i.pref_pr)m[i.pref_pr]=v; });
    return m;
  },[data]);

  return (
    <div className="pg">
      <div className="ph">
        <div>
          <div className="ph-eb">Équipe</div>
          <div className="ph-title">Liste des <em>préleveurs</em></div>
          <div className="ph-sub">19 préleveurs actifs · PR1–PR19 · Statistiques Q4 2025 – Q1 2026</div>
        </div>
      </div>
      <div className="plist">
        {Object.keys(data.preleveurs||{}).map(pr=>{
          const info=data.preleveurs[pr];
          const pv=prefVeh[pr];
          const pvi=pv&&data.vehicles[pv];
          let tot=0,pref=0,indC=0;
          (data.work_dates||[]).forEach(d=>{
            const da=data.assignments?.[d]?.[pr];
            const du=data.unassigned?.[d]?.[pr];
            if(da){tot++;if(da===pv)pref++;}
            if(du?.type==="indispo")indC++;
          });
          const pct=tot>0?Math.round(100*pref/tot):0;
          const col=prColor(pr);
          const spark=(data.work_dates||[]).slice(0,22).map((d,i)=>{
            const da=data.assignments?.[d]?.[pr];
            const du=data.unassigned?.[d]?.[pr];
            let bg="var(--bd2)";
            if(da) bg=da===pv?"var(--g)":"var(--warn)";
            else if(du){
              if(du.type==="absent")   bg="var(--bd2)";
              else if(du.type==="indispo") bg="var(--pur)";
              else                     bg="var(--err)";
            }
            return <div key={i} className="sp" style={{background:bg}}/>;
          });
          return (
            <div key={pr} className="pr-row">
              <div className="pr-av" style={{background:col}}>{pr}</div>
              <div className="pr-main">
                <div className="pr-name">{info.nom}</div>
                <div className="pr-meta">Matricule {info.matricule} · {indC} indisponibilité{indC>1?"s":""} · {tot} jours assignés</div>
                <div className="spark">{spark}</div>
              </div>
              {pvi
                ? <div className="pr-vtag">🚐 <strong>{pv}</strong> <span>· {shortT(pvi.type)}</span></div>
                : <div className="pr-vtag"><span style={{color:"var(--tx3)"}}>Pas de véhicule attitré</span></div>}
              <div className="pr-sts">
                <div className="pr-st">
                  <span className="pr-sv" style={{color:col}}>{tot}</span>
                  <span className="pr-sl">jours</span>
                </div>
                <div className="pr-st">
                  <span className="pr-sv" style={{color:pct>=80?"var(--ok)":pct>=50?"var(--warn)":"var(--err)"}}>{pct}%</span>
                  <span className="pr-sl">préférentiel</span>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ── Page Conflits ────────────────────────────────────────────
function ConfPage({data}){
  const [mf,setMf]=useState("all");
  const [tf,setTf]=useState("all");
  const s=data.stats||{};
  const pct=s.total>0?Math.round(100*s.preferred/s.total):0;

  const rows=useMemo(()=>{
    const out=[];
    (data.work_dates||[]).forEach(d=>{
      if(mf!=="all"&&!d.startsWith(mf))return;
      Object.keys(data.unassigned?.[d]||{}).sort().forEach(pr=>{
        const u=data.unassigned[d][pr];
        if(tf!=="all"&&u.type!==tf)return;
        const lbls=getLabels(data.tournee_by_pr?.[`${d}||${pr}`]||[]);
        out.push({d,pr,u,lbls});
      });
    });
    return out;
  },[data,mf,tf]);

  return (
    <div className="pg">
      <div className="ph">
        <div>
          <div className="ph-eb">Analyse</div>
          <div className="ph-title">Conflits &amp; <em>alertes</em></div>
          <div className="ph-sub">Résultat après optimisation maximale</div>
        </div>
        <div className="ph-acts">
          <select className="fsel" value={mf} onChange={e=>setMf(e.target.value)}>
            <option value="all">Toutes périodes</option>
            {(data.months||[]).map(m=><option key={m} value={m}>{M_NAMES[m]||m}</option>)}
          </select>
          <select className="fsel" value={tf} onChange={e=>setTf(e.target.value)}>
            <option value="all">Tous types</option>
            <option value="no_vehicle">Sans véhicule</option>
            <option value="indispo">Indisponible</option>
            <option value="absent">Absent</option>
          </select>
        </div>
      </div>

      <div className="sc-grid">
        {[
          {cls:"cg",ic:"✅",ico:"ig",v:s.total,      l:"Associations réussies",    sub:`${pct}% véh. préférentiel · ${s.preferred}/${s.total}`, bar:pct},
          {cls:"ce",ic:"🚫",ico:"ie",v:s.no_vehicle,  l:"Sans véhicule disponible",  sub:"Conflits structurels inévitables"},
          {cls:"cn",ic:"📅",ico:"iw",v:s.indispo,     l:"Indisponibilités",          sub:"Congés, formations, tournées doubles"},
          {cls:"cw",ic:"👤",ico:"in",v:s.absent,      l:"Absences planifiées",       sub:"Jours non travaillés (présence = 0)"},
        ].map(({cls,ic,ico,v,l,sub,bar})=>(
          <div key={l} className={`sc ${cls}`}>
            <div className={`sc-ic ${ico}`}>{ic}</div>
            <div className="sc-v">{v??0}</div>
            <div className="sc-l">{l}</div>
            {bar!==undefined&&<div className="sc-bar"><div className="sc-bar-fill" style={{width:`${bar}%`}}/></div>}
            <div className="sc-s">{sub}</div>
          </div>
        ))}
      </div>

      {s.no_vehicle>0 ? (
        <div className="banner bn-warn">
          <span className="b-ic">⚠️</span>
          <div>
            <strong>Pourquoi {s.no_vehicle} conflits persistent après optimisation ?</strong><br/>
            Ces cas sont <strong>mathématiquement inévitables</strong> : ils surviennent uniquement
            les jours où le nombre de véhicules disponibles (hors garage/maintenance) est inférieur
            au nombre de préleveurs présents, ou lorsqu'une contrainte de type (Attelage, TRAFIC 3P)
            ne peut être satisfaite car tous les véhicules concernés sont indisponibles ce jour-là.
            L'algorithme a affecté chaque véhicule de manière optimale — aucune réorganisation ne
            permet de résoudre ces {s.no_vehicle} cas résiduels.
          </div>
        </div>
      ) : tf==="no_vehicle" ? (
        <div className="banner bn-ok">
          <span className="b-ic">✅</span>
          <div><strong>Aucun conflit « sans véhicule »</strong> pour ce filtre.</div>
        </div>
      ) : null}

      <div className="ct-card">
        <div className="ct-head">
          <span className="cht">Détail des entrées</span>
          <span className="chc">{rows.length} entrée{rows.length!==1?"s":""}</span>
        </div>
        {rows.length===0 ? (
          <div className="empty"><div className="ei">✅</div><div className="em">Aucune entrée pour ce filtre</div></div>
        ) : (
          <div style={{overflowX:"auto"}}>
            <table className="ctable">
              <thead>
                <tr>
                  <th>Date</th><th>Jour</th><th>Préleveur</th>
                  <th>Type</th><th>Contrainte tournée</th><th>Motif</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(({d,pr,u,lbls},i)=>{
                  const {day,month,dayFrL}=parseDate(d);
                  const col=prColor(pr);
                  const tb=u.type==="no_vehicle"
                    ?<span className="tbdg tb-nv">⚠ Sans véhicule</span>
                    :u.type==="indispo"
                    ?<span className="tbdg tb-in">● Indisponible</span>
                    :<span className="tbdg tb-ab">· Absent</span>;
                  return (
                    <tr key={i}>
                      <td style={{fontFamily:"'Fira Code',monospace",fontWeight:500,color:"var(--n)"}}>{day} {month}</td>
                      <td style={{color:"var(--tx2)"}}>{dayFrL}</td>
                      <td>
                        <span style={{color:col,fontWeight:700,fontFamily:"'Fira Code',monospace"}}>{pr}</span>
                        <br/><span style={{color:"var(--tx2)",fontSize:11}}>{data.preleveurs?.[pr]?.nom||""}</span>
                      </td>
                      <td>{tb}</td>
                      <td>
                        <div className="req-pills">
                          {lbls.length>0
                            ?lbls.map(l=><span key={l} className="rp">{l}</span>)
                            :<span style={{fontSize:11,color:"var(--tx3)"}}>—</span>}
                        </div>
                      </td>
                      <td style={{color:"var(--tx2)",fontSize:12}}>{u.reason||"—"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

// ── Modal édition ────────────────────────────────────────────
function EditModal({data,ctx,onClose,onSave}){
  const {ds,pr}=ctx;
  const {day,month,dayFrL}=parseDate(ds);
  const info   =data.preleveurs?.[pr]||{};
  const curV   =data.assignments?.[ds]?.[pr];
  const prefV  =Object.entries(data.vehicles||{}).find(([_,v])=>v.pref_pr===pr)?.[0];
  const tts    =data.tournee_by_pr?.[`${ds}||${pr}`]||[];
  const lbls   =getLabels(tts);
  const req    =getReq(tts);
  const used   =useMemo(()=>new Set(Object.values(data.assignments?.[ds]||{}).filter(v=>v!==curV)),[data,ds,curV]);
  const [sel,  setSel]  = useState(curV||"");
  const [warn, setWarn] = useState("");
  const [err,  setErr]  = useState("");
  const [busy, setBusy] = useState(false);

  const groups=useMemo(()=>{
    const g={pref:[],match:[],other:[],busy:[]};
    Object.entries(data.vehicles||{}).forEach(([v,vi])=>{
      const avl=(vi.dispo?.[ds]?.dispo??1)===1;
      const inUse=used.has(v);
      const ok=vehOk(v,req,data.vehicles);
      const motif=vi.dispo?.[ds]?.motif||"";
      const lbl=`${v===prefV?"★ ":""}${v} · ${shortT(vi.type)}${!avl?` [${motif||"Indisponible"}]`:inUse?" [Déjà utilisé]":""}${!ok?" ⚠ contrainte":""}`;
      if(inUse)       g.busy.push({v,lbl});
      else if(v===prefV) g.pref.push({v,lbl});
      else if(ok)     g.match.push({v,lbl});
      else            g.other.push({v,lbl});
    });
    return g;
  },[data,ds,req,prefV,used]);

  function handleChange(v){
    setSel(v); setWarn(""); setErr("");
    if(!v) return;
    if(!vehOk(v,req,data.vehicles)){
      setErr(`Ce véhicule ne satisfait pas la contrainte : ${lbls.join(", ")}.`);
    } else if(v!==prefV){
      setWarn(`Véhicule préférentiel de ${pr} : ${prefV||"non défini"}${prefV?` (${shortT(data.vehicles[prefV]?.type||"")})`:""}.`);
    }
  }

  async function save(){
    setBusy(true);
    await onSave(ds,pr,sel||null);
    setBusy(false);
    onClose();
  }

  return (
    <div className="overlay" onClick={e=>e.target===e.currentTarget&&onClose()}>
      <div className="modal">
        <div className="m-hdr">
          <h2>Modifier l'association</h2>
          <p>{dayFrL} {day} {month}</p>
        </div>
        <div className="m-body">
          <div className="mf"><span className="ml">Préleveur</span><div className="mv">{pr} · {info.nom}</div></div>
          <div className="mf">
            <span className="ml">Tournées du jour</span>
            <div className="req-pills">
              {tts.length>0
                ?tts.slice(0,8).map(t=><span key={t} className="rp">{t.slice(0,26)}</span>)
                :<span style={{fontSize:11,color:"var(--tx3)"}}>Aucune tournée renseignée</span>}
              {tts.length>8&&<span className="rp">+{tts.length-8}</span>}
            </div>
          </div>
          <div className="mf">
            <span className="ml">Contrainte véhicule</span>
            <div className="mv" style={{fontSize:12.5,color:"var(--tx2)"}}>
              {lbls.length>0?lbls.join(" · "):"Tout type de véhicule accepté"}
            </div>
          </div>
          <div className="mf">
            <span className="ml">Association actuelle</span>
            <div className="mv">{curV?`${curV} · ${data.vehicles[curV]?.type}`:"Aucune"}</div>
          </div>
          <div className="mf">
            <span className="ml">Sélectionner un véhicule</span>
            <select className="msel" value={sel} onChange={e=>handleChange(e.target.value)}>
              <option value="">— Retirer l'association —</option>
              {groups.pref.length>0&&(
                <optgroup label="★ Véhicule préférentiel">
                  {groups.pref.map(({v,lbl})=><option key={v} value={v}>{lbl}</option>)}
                </optgroup>
              )}
              {groups.match.length>0&&(
                <optgroup label="Disponibles · contrainte satisfaite">
                  {groups.match.map(({v,lbl})=><option key={v} value={v}>{lbl}</option>)}
                </optgroup>
              )}
              {groups.other.length>0&&(
                <optgroup label="Disponibles · contrainte NON satisfaite">
                  {groups.other.map(({v,lbl})=><option key={v} value={v}>{lbl}</option>)}
                </optgroup>
              )}
              {groups.busy.length>0&&(
                <optgroup label="Déjà assignés ce jour">
                  {groups.busy.map(({v,lbl})=><option key={v} value={v} disabled>{lbl}</option>)}
                </optgroup>
              )}
            </select>
            {warn&&<div className="malert warn">ℹ {warn}</div>}
            {err &&<div className="malert err">⚠ {err}</div>}
          </div>
        </div>
        <div className="m-foot">
          <button className="btn btn-ghost" onClick={onClose}>Annuler</button>
          <button className="btn btn-primary" onClick={save} disabled={busy}>
            {busy?"…":"✓ Confirmer l'association"}
          </button>
        </div>
      </div>
    </div>
  );
}

// ── App principale ───────────────────────────────────────────
function App(){
  const {data,loading,error,updateAssignment,resetAll}=useLeav();
  const {toast,show}=useToast();
  const [page,    setPage]    = useState("calendar");
  const [month,   setMonth]   = useState("2025-10");
  const [editCtx, setEditCtx] = useState(null);

  useEffect(()=>{ if(data?.months?.[0]) setMonth(data.months[0]); },[data]);

  const countByMonth=useMemo(()=>{
    if(!data)return{};
    const out={};
    (data.months||[]).forEach(m=>{
      const dates=(data.work_dates||[]).filter(d=>d.startsWith(m));
      out[m]=dates.reduce((s,d)=>s+Object.keys(data.assignments?.[d]||{}).length,0);
    });
    return out;
  },[data]);

  async function handleSave(ds,pr,vehicle){
    const r=await updateAssignment(ds,pr,vehicle);
    if(r?.ok){
      r.warnings?.length>0
        ?show(`Association mise à jour (${r.warnings[0]})`, "wa")
        :show("Association mise à jour","ok");
    } else {
      show(`Erreur : ${r?.error||"inconnue"}`,"bad");
    }
    return r;
  }

  async function handleReset(){
    if(!window.confirm("Réinitialiser toutes les modifications vers l'optimisation automatique ?"))return;
    await resetAll();
    show("Planification réinitialisée","ok");
  }

  if(loading) return (
    <>
      <Topbar stats={null}/>
      <div className="shell">
        <div style={{marginLeft:"var(--sb)",flex:1,display:"flex",alignItems:"center",justifyContent:"center"}}>
          <Spinner/>
        </div>
      </div>
    </>
  );

  if(error) return (
    <div style={{display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center",minHeight:"100vh",gap:16}}>
      <div style={{fontSize:40}}>⚠️</div>
      <div style={{fontSize:16,color:"var(--err)",fontWeight:700}}>Erreur de connexion à l'API Flask</div>
      <div style={{color:"var(--tx2)",fontSize:13,maxWidth:400,textAlign:"center"}}>{error}</div>
      <div style={{color:"var(--tx3)",fontSize:12}}>Vérifiez que <code>python app.py</code> tourne sur le port 5000.</div>
    </div>
  );

  return (
    <>
      <Topbar stats={data.stats}/>
      <div className="shell">
        <Sidebar
          page={page} setPage={setPage}
          curMonth={month} setCurMonth={m=>{ setMonth(m); setPage("calendar"); }}
          months={data.months||[]}
          countByMonth={countByMonth}
          stats={data.stats}
          onReset={handleReset}
        />
        <main className="main">
          {page==="calendar"   && <CalPage  data={data} curMonth={month} onEdit={(ds,pr)=>setEditCtx({ds,pr})}/>}
          {page==="vehicles"   && <VehPage  data={data}/>}
          {page==="preleveurs" && <PrPage   data={data}/>}
          {page==="conflicts"  && <ConfPage data={data}/>}
        </main>
      </div>
      {editCtx&&(
        <EditModal
          data={data} ctx={editCtx}
          onClose={()=>setEditCtx(null)}
          onSave={handleSave}
        />
      )}
      <Toast toast={toast}/>
    </>
  );
}

ReactDOM.createRoot(document.getElementById("root")).render(<App/>);
