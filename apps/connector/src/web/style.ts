/** The settings website's one style sheet (served as /app.css): Work maroon, light pages. */
export const STYLE = `
:root{--p:#6e1e43;--ph:#8c2c58;--tint:#fbf2f6;--tint2:#f6e6ee;--ink:#3d1026}
*{box-sizing:border-box}html,body{margin:0}
body{font:15px/1.5 "Segoe UI",Tahoma,system-ui,sans-serif;color:#101828;background:#fff;min-height:100vh}
p,h1,h2,h3{margin:0}a{color:var(--p)}
.muted{color:#667085}.small{font-size:13px}
.mono{font-family:Consolas,ui-monospace,Menlo,monospace;font-size:13.5px;direction:ltr;unicode-bidi:isolate}
.split{display:grid;grid-template-columns:1.05fr 1fr;min-height:100vh}
.brand{background:linear-gradient(160deg,var(--tint) 0%,#fff 72%);padding:44px 60px;display:flex;flex-direction:column}
.word{font-size:26px;font-weight:700;color:var(--p);letter-spacing:-.01em;direction:ltr;unicode-bidi:isolate}
.prod{margin-top:6px;font-size:15px;font-weight:600;color:var(--p)}
.brand h2{font-size:38px;line-height:1.15;margin:auto 0 26px;max-width:500px;color:var(--ink);font-weight:700}
.facts{display:flex;flex-direction:column;gap:12px;margin-bottom:20px}
.facts div{display:flex;gap:10px;align-items:center;color:#344054}
.facts span{width:26px;height:26px;border-radius:8px;background:#fff;border:1px solid #f0dce6;color:var(--p);display:grid;place-items:center;flex:none}
.auth{display:flex;flex-direction:column;padding:28px 60px}
.top{display:flex;justify-content:flex-end}
.inner{width:100%;max-width:400px;margin:auto}
.badge{width:52px;height:52px;border-radius:14px;background:var(--tint);color:var(--p);display:grid;place-items:center;margin-bottom:22px}
.inner h1{font-size:30px;font-weight:700}
.lead{margin-top:8px;color:#667085}
.foot{text-align:center;font-size:12.5px;color:#98a2b3}
.chip{font-size:14px;font-weight:500;padding:6px 14px;border:1px solid #eaecf0;border-radius:999px;color:#344054;text-decoration:none;background:#fff}
.app{display:flex;min-height:100vh}
.side{width:260px;flex:none;border-inline-end:1px solid #eaecf0;display:flex;flex-direction:column;padding:22px 16px;background:#fcfcfd}
.side .prod{margin:4px 4px 22px;font-size:13px}.side .word{padding:0 4px}
.nav a,.nav button{display:flex;align-items:center;gap:12px;padding:10px 12px;border-radius:10px;color:#344054;font:inherit;font-weight:500;margin-bottom:2px;text-decoration:none;background:none;border:0;width:100%;cursor:pointer;text-align:start}
.nav a svg,.nav button svg{color:#667085}
.nav a.on{background:var(--tint);color:var(--p)}.nav a.on svg{color:var(--p)}
.cnt{margin-inline-start:auto;background:#fef3f2;color:#b42318;border-radius:999px;font-size:12px;font-weight:600;padding:1px 8px}
.side .bottom{margin-top:auto;border-top:1px solid #eaecf0;padding-top:12px}
.ver{font-size:12px;color:#98a2b3;padding:10px 12px 0}
.main{flex:1;min-width:0;display:flex;flex-direction:column}
.bar{height:64px;display:flex;align-items:center;justify-content:space-between;padding:0 36px;border-bottom:1px solid #f2f4f7}
.pill{display:inline-flex;align-items:center;gap:8px;font-size:13.5px;font-weight:600;padding:5px 12px;border-radius:999px;background:#ecfdf3;color:#067647}
.pill i{width:8px;height:8px;border-radius:50%;background:#17b26a}
.pill.off{background:#fffaeb;color:#b54708}.pill.off i{background:#f79009}
.content{padding:28px 36px 40px;max-width:1240px}
.hd{display:flex;justify-content:space-between;align-items:flex-end;margin-bottom:22px;gap:20px}
.hd h1{font-size:28px;font-weight:700}.hd p{color:#667085;margin-top:4px}
.acts{display:flex;gap:10px;flex-wrap:wrap}.acts form{display:inline}
.b{height:40px;padding:0 16px;border-radius:10px;border:1px solid #d0d5dd;background:#fff;display:inline-flex;align-items:center;gap:8px;font:inherit;font-weight:600;font-size:14px;color:#344054;cursor:pointer;text-decoration:none}
.b.p{background:var(--p);border-color:var(--p);color:#fff}.b.p:hover{background:var(--ph)}
.b.s{background:var(--tint);border-color:var(--tint2);color:var(--p)}
.wide{width:100%;justify-content:center;height:48px;font-size:16px;margin-top:24px}
.card{background:#fff;border:1px solid #eaecf0;border-radius:14px;padding:20px 22px;margin-bottom:16px}
.card h3{font-size:16px;font-weight:600;margin-bottom:12px}
.grid{display:grid;gap:16px}.g2{grid-template-columns:1fr 1fr}.g3{grid-template-columns:repeat(3,1fr)}.g4{grid-template-columns:repeat(4,1fr)}
.stat .k{font-size:13.5px;color:#667085;font-weight:500}.stat .v{font-size:26px;font-weight:700;margin-top:6px}.stat .s{font-size:13px;color:#667085}
.tbl{border:1px solid #eaecf0;border-radius:12px;overflow:auto}
table{width:100%;border-collapse:collapse;font-size:14px}
th{font-size:12.5px;color:#667085;font-weight:500;text-align:start;padding:10px 12px;background:#f9fafb;border-bottom:1px solid #eaecf0}
td{padding:11px 12px;border-bottom:1px solid #f2f4f7;text-align:start;vertical-align:top}
tr:last-child td{border-bottom:0}
.tag{display:inline-flex;align-items:center;gap:6px;font-size:12.5px;font-weight:600;padding:2px 10px;border-radius:999px;white-space:nowrap}
.tag.ok{background:#ecfdf3;color:#067647}.tag.warn{background:#fffaeb;color:#b54708}.tag.bad{background:#fef3f2;color:#b42318}.tag.set{background:#f2f4f7;color:#344054}
.f{margin-bottom:14px}.f label{display:block;font-size:14px;font-weight:500;color:#344054}
.in{display:block;width:100%;margin-top:6px;height:44px;border:1px solid #d0d5dd;border-radius:10px;padding:0 14px;font:inherit;color:#101828;background:#fff}
.in:focus{outline:none;border-color:var(--p);box-shadow:0 0 0 4px var(--tint2)}
textarea.in{height:auto;min-height:200px;padding:12px 14px;line-height:1.6;direction:ltr;text-align:left;font-family:Consolas,ui-monospace,monospace;font-size:13px}
.hint{font-size:13px;color:#667085;margin-top:6px}
.box{display:flex;gap:10px;align-items:flex-start;padding:12px 14px;border-radius:10px;font-size:14px;font-weight:500;margin-bottom:16px}
.box svg{flex:none;margin-top:1px}
.box.ok{background:#ecfdf3;color:#05603a;border:1px solid #abefc6}
.box.bad{background:#fef3f2;color:#912018;border:1px solid #fecdca}
.box.info{background:var(--tint);color:var(--ink);border:1px solid var(--tint2)}
.warn-box{display:flex;gap:14px;align-items:center;padding:16px 18px;border-radius:12px;background:#fffaeb;border:1px solid #fedf89;margin-bottom:16px}
.warn-box b{display:block;color:#7a2e0e}.warn-box span{font-size:13.5px;color:#93370d}.warn-box .b{margin-inline-start:auto}
.tog-row{display:flex;gap:12px;align-items:flex-start;padding:10px 0;border-top:1px solid #f2f4f7;cursor:pointer}
.tog-row input,.choice input{margin-top:4px;accent-color:var(--p);width:16px;height:16px;flex:none}
.tog-row b,.choice b{display:block;font-size:14px;font-weight:500;color:#344054}.tog-row small,.choice small{display:block;color:#667085;font-size:12.5px}
.choices{display:flex;gap:8px;margin-bottom:14px}
.choice{flex:1;display:flex;gap:10px;padding:10px 12px;border:1px solid #eaecf0;border-radius:10px;cursor:pointer}
.choice:has(input:checked){border:2px solid var(--p);background:var(--tint)}
.tabs{display:flex;gap:4px;padding:4px;background:#f2f4f7;border-radius:10px;width:max-content;margin-bottom:16px;flex-wrap:wrap}
.tabs a,.tabs button{padding:6px 14px;border-radius:8px;font-size:14px;font-weight:500;color:#475467;text-decoration:none;border:0;background:none;font-family:inherit;cursor:pointer}
.tabs a.on,.tabs button.on{background:#fff;color:var(--p);font-weight:600;box-shadow:0 1px 2px rgb(16 24 40/.1)}
ol.steps{margin:0;padding-inline-start:20px;color:#344054}ol.steps li{margin-bottom:6px}
.row{display:flex;gap:12px;align-items:flex-end;flex-wrap:wrap}.row .f{flex:1;min-width:160px}
@media (max-width:900px){.split{grid-template-columns:1fr}.brand{display:none}.side{width:220px}.g2,.g3,.g4{grid-template-columns:1fr}}
`;
