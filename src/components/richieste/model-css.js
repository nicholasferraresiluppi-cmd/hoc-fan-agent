// Palette fissa chiara, come la scheda numeri: la modella la apre da un messaggio, sul telefono.
export const MODEL_CSS = `
body { background: #F5F4F0; }
.ric { --bg:#F5F4F0; --surface:#FFFFFF; --ink:#16161A; --muted:#6A6A72; --line:#E4E2DC; --soft:#F0EFEA;
  --accent:#2F54D6; --accent-soft:#EAEFFD; --ok:#1F7A4D; --ok-soft:#E7F3EC; --warn:#9A5B00; --warn-soft:#FBF1DF; --bad:#B4332E;
  min-height:100vh; background:var(--bg); color:var(--ink); color-scheme: light;
  font-family: var(--cp-font), Inter, -apple-system, system-ui, "Segoe UI", sans-serif; font-size:16px; line-height:1.55; -webkit-font-smoothing:antialiased; }
.ric *{ box-sizing:border-box; }
.ric .wrap{ max-width:720px; margin:0 auto; padding: 18px max(16px, env(safe-area-inset-right,0px)) 120px max(16px, env(safe-area-inset-left,0px)); display:grid; gap:18px; }
.ric h1,.ric h2{ margin:0; letter-spacing:-0.015em; text-wrap:balance; }
.ric h1{ font-size:clamp(1.7rem,6vw,2.3rem); line-height:1.1; font-weight:650; }
.ric h2{ font-size:1.25rem; font-weight:650; line-height:1.25; }
.ric p{ margin:0; }
.ric a{ color:var(--accent); }
.ric .brand{ display:flex; justify-content:center; padding:2px 0 4px; }
.ric .wordmark{ font-size:.74rem; letter-spacing:.22em; text-transform:uppercase; color:var(--muted); font-weight:600; }
.ric .eyebrow{ font-size:.74rem; letter-spacing:.08em; text-transform:uppercase; color:var(--muted); font-weight:600; }
.ric .muted{ color:var(--muted); }
.ric .small{ font-size:.88rem; }
.ric .center{ text-align:center; }
.ric .err{ color:var(--bad); }
.ric .pre{ white-space:pre-wrap; }
.ric .card{ background:var(--surface); border:1px solid var(--line); border-radius:18px; padding:20px; min-width:0; }
.ric .msg{ display:grid; gap:10px; text-align:center; padding:40px 22px; justify-items:center; }
.ric .head{ display:grid; gap:10px; padding:6px 0 2px; }
.ric .due{ font-size:1.02rem; }
.ric .due.late{ color:var(--warn); }
.ric .progress{ display:grid; gap:6px; }
.ric .bar{ height:6px; border-radius:9px; background:var(--line); overflow:hidden; }
.ric .bar span{ display:block; height:100%; background:var(--ink); border-radius:9px; transition:width .25s ease; }
.ric .done{ border-color:var(--ok); background:var(--ok-soft); display:grid; gap:4px; }
.ric .note{ display:grid; gap:6px; }
.ric .rule-line{ padding:0 4px; }
.ric .shots{ list-style:none; margin:0; padding:0; display:grid; gap:16px; }
.ric .shot{ display:grid; gap:14px; }
.ric .shot.st-approvata{ opacity:.86; }
.ric .shot-head{ display:flex; justify-content:space-between; align-items:center; gap:10px; flex-wrap:wrap; }
.ric .chip{ font-size:.8rem; font-weight:600; border-radius:999px; padding:4px 10px; border:1px solid var(--line); background:var(--soft); color:var(--muted); white-space:nowrap; }
.ric .chip.c-da_rifare{ background:var(--warn-soft); border-color:var(--warn); color:var(--warn); }
.ric .chip.c-da_vedere{ background:var(--accent-soft); border-color:var(--accent); color:var(--accent); border-style:dashed; }
.ric .chip.c-approvata{ background:var(--ok-soft); border-color:var(--ok); color:var(--ok); }
.ric .redo{ background:var(--warn-soft); border:1px solid var(--warn); color:#5c3700; border-radius:12px; padding:12px 14px; }
.ric .ref{ display:grid; gap:10px; }
.ric .ref video, .ric .ref img{ width:100%; max-height:70vh; border-radius:14px; background:#111; object-fit:contain; display:block; }
.ric .brief{ margin:0; display:grid; gap:4px 0; }
.ric .brief dt{ font-size:.74rem; letter-spacing:.08em; text-transform:uppercase; color:var(--muted); font-weight:600; margin-top:8px; }
.ric .brief dt:first-child{ margin-top:0; }
.ric .brief dd{ margin:0; }
.ric .quote{ font-size:1.08rem; font-weight:500; }
.ric .voice{ display:grid; gap:6px; }
.ric .voice audio{ width:100%; }
.ric .takes{ display:grid; gap:8px; border-top:1px solid var(--line); padding-top:12px; }
.ric .takes ul{ list-style:none; margin:0; padding:0; display:grid; grid-template-columns:repeat(auto-fill,minmax(140px,1fr)); gap:10px; }
.ric .takes li{ display:grid; gap:4px; min-width:0; }
.ric .takes video, .ric .takes img{ width:100%; aspect-ratio:9/16; object-fit:cover; border-radius:10px; background:#111; display:block; }
.ric .noprev{ aspect-ratio:9/16; border-radius:10px; background:var(--soft); display:grid; place-items:center; text-align:center; padding:8px; }
.ric .take-meta{ display:flex; justify-content:space-between; gap:6px; flex-wrap:wrap; }
.ric .link{ font:inherit; background:none; border:0; color:var(--accent); padding:0; cursor:pointer; text-decoration:underline; }
.ric .tap{ min-height:40px; padding:6px 8px; }
.ric .bad{ color:var(--bad); }
.ric .sure{ display:inline-flex; align-items:center; flex-wrap:wrap; gap:2px; }
.ric .stale{ background:var(--warn-soft); border-color:var(--warn); color:#5c3700; padding:12px 16px; }
.ric .queue{ list-style:none; margin:0; padding:0; display:grid; gap:10px; }
.ric .qi{ display:grid; gap:6px; border:1px solid var(--line); border-radius:12px; padding:12px 14px; min-width:0; }
.ric .qi .bar span{ background:var(--accent); }
.ric .qh{ display:flex; justify-content:space-between; align-items:center; gap:10px; min-width:0; }
.ric .qn{ overflow:hidden; text-overflow:ellipsis; white-space:nowrap; min-width:0; }
.ric .qa{ display:flex; flex-wrap:wrap; gap:8px; align-items:center; }
.ric .inapp{ background:var(--warn-soft); border-color:var(--warn); color:#5c3700; display:grid; gap:10px; }
.ric .upbar{ position:fixed; left:0; right:0; bottom:0; z-index:5; background:var(--ink); color:#fff; padding:12px 16px max(12px, env(safe-area-inset-bottom,0px)); display:grid; gap:2px; text-align:center; }
.ric .upbar .small{ opacity:.8; }
.ric .btn{ font:inherit; font-weight:600; font-size:1rem; background:var(--ink); color:#fff; border:1px solid var(--ink); border-radius:12px; padding:13px 20px; cursor:pointer; min-height:50px; display:inline-flex; align-items:center; justify-content:center; text-decoration:none; text-align:center; }
.ric .btn.big{ width:100%; min-height:58px; font-size:1.08rem; border-radius:16px; }
.ric .btn.ghost{ background:transparent; color:var(--ink); border-color:var(--line); }
.ric a.btn{ font-weight:600; color:#fff; }
.ric a.btn.ghost, .ric .hero a.btn{ color:var(--ink); }
.ric .small-btn{ min-height:42px; font-size:.92rem; justify-self:start; }
.ric .howto{ background:var(--surface); }
.ric .upload{ position:relative; width:100%; }
.ric .upload input{ position:absolute; inset:0; opacity:0; cursor:pointer; width:100%; }
.ric .toast{ position:fixed; z-index:6; left:16px; right:16px; bottom:max(16px, env(safe-area-inset-bottom,0px)); background:var(--ink); color:#fff; border-radius:12px; padding:12px 16px; max-width:688px; margin:0 auto; }
.ric .toast.up{ bottom:calc(84px + env(safe-area-inset-bottom,0px)); }
.ric button:focus-visible, .ric a:focus-visible, .ric .upload:focus-within{ outline:2px solid var(--accent); outline-offset:2px; }
/* una ripresa alla volta */
.ric .steps{ position:sticky; top:0; z-index:4; display:flex; gap:8px; overflow-x:auto; scrollbar-width:none; margin:0 -16px; padding:10px 16px; background:var(--bg); }
.ric .steps::-webkit-scrollbar{ display:none; }
.ric .step{ font:inherit; font-weight:600; flex:1 0 46px; max-width:96px; min-height:46px; border-radius:12px; border:1.5px solid var(--line); background:var(--surface); color:var(--muted); cursor:pointer; padding:4px 6px; display:inline-flex; align-items:center; justify-content:center; gap:5px; }
.ric .step[aria-current="step"]{ border-color:var(--ink); color:var(--ink); box-shadow:inset 0 0 0 1px var(--ink); }
.ric .step.s-da_vedere{ background:var(--accent-soft); color:var(--accent); }
.ric .step.s-approvata{ background:var(--ok-soft); color:var(--ok); }
.ric .step.s-da_rifare{ background:var(--warn-soft); color:var(--warn); border-color:var(--warn); }
.ric .stepnav{ display:flex; gap:10px; justify-content:space-between; }
.ric .stepnav .btn{ flex:1; }
.ric .back{ justify-self:start; display:inline-flex; align-items:center; gap:4px; min-height:40px; text-decoration:none; font-size:.94rem; color:var(--ink); font-weight:600; }
/* la sua pagina */
.ric .hero{ background:var(--ink); color:#fff; border-color:var(--ink); display:grid; gap:14px; padding:24px 22px; }
.ric .hero h2{ font-size:1.5rem; }
.ric .hero .eyebrow, .ric .hero .muted{ color:rgba(255,255,255,.72); }
.ric .hero .bar{ background:rgba(255,255,255,.22); }
.ric .hero .bar span{ background:#fff; }
.ric .hero .btn{ background:#fff; color:var(--ink); border-color:#fff; width:100%; }
.ric .sect{ display:grid; gap:10px; }
.ric .sect > h3{ margin:0; font-size:.74rem; letter-spacing:.08em; text-transform:uppercase; color:var(--muted); font-weight:600; padding:0 4px; }
.ric .rows{ list-style:none; margin:0; padding:0; display:grid; gap:10px; }
.ric .row{ display:flex; gap:12px; align-items:center; justify-content:space-between; text-decoration:none; color:var(--ink); padding:16px 18px; }
.ric .row > span{ min-width:0; display:grid; gap:2px; }
.ric .row strong{ font-weight:600; }
.ric .row.still{ padding:13px 18px; }
.ric .arrow{ color:var(--muted); font-size:1.2rem; }
.ric .push{ display:grid; gap:10px; }
.ric .push ol{ margin:0; padding-left:20px; list-style:decimal; display:grid; gap:6px; }
.ric .push.on{ border-color:var(--ok); background:var(--ok-soft); }
.ric .empty{ text-align:center; display:grid; gap:6px; padding:32px 22px; }
`;
