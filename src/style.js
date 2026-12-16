export const style = `
:root{--ink:#142340;--muted:#53637d;--line:#dce3ef;--blue:#2457e5;--rail:252px;color-scheme:light}
*{box-sizing:border-box}
body{margin:0;padding-left:var(--rail);color:var(--ink);background:#f6f8fc;font:16px/1.55 system-ui,-apple-system,Segoe UI,sans-serif}
a{color:#194ecf;text-underline-offset:3px}
header{position:fixed;inset:0 auto 0 0;width:var(--rail);padding:34px 18px;background:white;border-right:1px solid var(--line);overflow:auto}
header a,.field,.brand,button,.guide h3,.hint{display:flex;align-items:center;gap:12px}
header a{text-decoration:none;color:#485872;padding:12px 14px;border-radius:10px;font-size:15px;font-weight:500}
.brand{font-size:21px;letter-spacing:-.8px;font-weight:750;color:var(--ink);padding:0 10px;gap:9px}
.category,.kicker{text-transform:uppercase;font-size:11px;letter-spacing:1.55px;font-weight:700}
.category{color:#65738c;margin:36px 14px 12px}
nav a{margin:4px 0}
nav a:hover{background:#f4f7fc}
nav a[aria-current]{background:#eaf0ff;color:#1d50d6;font-weight:650}
#menu{display:none}
.shell{width:min(100% - 88px,1040px);margin:auto}
main{padding:40px 0 56px;overflow-wrap:anywhere}
.hero{position:relative;isolation:isolate;background:linear-gradient(105deg,#edf4ff 26%,#dce9ff);border:1px solid #d3e2fc;border-radius:20px;padding:36px 4%}
.hero:before{content:"";position:absolute;inset:0;z-index:-1;border-radius:inherit;background-image:linear-gradient(#8ab3fb36 1px,transparent 1px),linear-gradient(90deg,#8ab3fb36 1px,transparent 1px);background-size:30px 30px;mask-image:linear-gradient(90deg,transparent 42%,black)}
.art{position:absolute;width:37%;height:100%;top:0;right:2%;z-index:-1}
.hero:has(.art){padding-right:39%}
.kicker{color:#2256d7;display:flex;gap:9px;align-items:center}
.kicker:before{content:"";width:22px;height:2px;background:currentColor}
h1,h2,h3{line-height:1.2;letter-spacing:-.035em;margin:0 0 14px}
h1{font-size:clamp(34px,3.6vw,50px);letter-spacing:-.05em;margin:9px 0 12px}
h2{font-size:24px;margin-bottom:18px}
h3{font-size:18px;letter-spacing:-.02em}
p,li{margin:0 0 14px;color:var(--muted)}
p:last-child{margin-bottom:0}
.lead{font-size:17px;max-width:68ch;color:#415372}
.box,.card,.help{background:white;border:1px solid var(--line);border-radius:16px;box-shadow:0 2px 4px #1e438108}
.box{padding:28px 32px;margin:24px 0}
label{display:block;font-weight:650;margin-bottom:10px}
input,textarea,select{min-width:0;font:inherit;color:inherit;border:1px solid #bfcbdd;border-radius:10px;padding:13px 16px}
.field input{flex:1;width:100%;height:54px}
.domain{position:relative;flex:1;min-width:0}
.domain svg{position:absolute;left:17px;top:17px;color:#62728d}
.domain input{padding-left:48px}
:focus-visible{outline:3px solid #699bff;outline-offset:3px}
button{justify-content:center;border:0;border-radius:10px;background:var(--blue);color:white;font:600 16px/1.4 system-ui;padding:13px 23px;min-height:48px;cursor:pointer}
.field button{min-height:54px}
button:hover{background:#1543c3}
button:disabled{opacity:.65;cursor:wait}
.small,.hint{font-size:14px;color:var(--muted);margin:12px 0 0}
.hint{justify-content:space-between;flex-wrap:wrap;gap:4px 10px}
.hint span{display:flex;align-items:center;gap:6px}
.hint svg{width:16px}
#example{display:inline;padding:0;background:none;color:#2054d9;font-size:inherit;min-height:30px}
#example:hover{text-decoration:underline}
.grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:18px}
.mail-grid{grid-template-columns:repeat(3,minmax(0,1fr))}
.card{padding:24px;min-width:0;font-size:15px}
.guide h3{font-size:19px}
.guide svg{width:42px;height:42px;padding:10px;background:#e9f1ff;color:#255eef;border-radius:12px}
.guide article:nth-child(2) svg{background:#f1ecff;color:#7347dc}
.guide article:last-child svg{background:#def7f4;color:#007e78}
section{margin-top:34px}
#result .small+.grid{margin-top:18px}
.status,.state{color:#855008;background:#fff3d8;padding:12px 16px;border-radius:9px}
.state{display:inline-block;text-transform:capitalize;font-size:13px;padding:4px 10px;font-weight:650;margin-bottom:14px}
.good{color:#096249;background:#ddf8ed}
.problem,.error{color:#a52c28;background:#ffeae6}
pre,code{display:block;white-space:pre-wrap;overflow-wrap:anywhere;background:#172641;color:#f3f6ff;border-radius:9px;padding:16px;max-height:450px;overflow:auto;font-size:13px;margin:12px 0}
.card code{background:#edf3fc;color:#213963;padding:12px}
.help details{padding:0 24px}
.help details+details{border-top:1px solid var(--line)}
.help summary{display:flex;justify-content:space-between;align-items:center;cursor:pointer;font-weight:600;list-style:none;padding:18px 0}
.help summary::-webkit-details-marker{display:none}
.help summary:after{content:"";width:8px;height:8px;flex:none;border:solid #60708b;border-width:0 2px 2px 0;transform:rotate(45deg);margin:0 4px 4px 14px}
.help details[open] summary:after{transform:rotate(225deg)}
.help details[open]{padding-bottom:20px}
footer{padding-bottom:30px;color:var(--muted);font-size:14px}
@media(max-width:1120px){
  :root{--rail:224px}
  header{padding:28px 10px}
  .shell{width:calc(100% - 48px)}
  .card{padding:18px}
  .grid{gap:12px}
}
@media(max-width:960px){
  body{padding:0}
  header{position:static;width:100%;display:flex;align-items:center;justify-content:space-between;padding:14px 24px;flex-wrap:wrap;border:0;border-bottom:1px solid var(--line)}
  .brand{padding:0;font-size:19px}
  #menu{display:flex;gap:7px;color:var(--ink);background:white;border:1px solid var(--line);font-size:14px;padding:8px 12px;min-height:44px}
  #menu[aria-expanded=false]+nav{display:none}
  nav{width:100%}
  .category{margin-top:18px}
  main{padding-top:24px}
}
@media(max-width:700px){
  header{padding:10px 16px}
  .shell{width:calc(100% - 32px)}
  main{padding:16px 0 32px}
  .hero,.hero:has(.art){padding:24px 20px;border-radius:15px}
  .art{width:90px;height:62px;top:2px;right:6px}
  h1{font-size:clamp(27px,7.7vw,36px);margin:14px 0 8px}
  h2{font-size:21px;margin-bottom:14px}
  .lead{font-size:15px}
  .field{flex-direction:column;align-items:stretch}
  .field input,.domain{flex:auto}
  .grid{grid-template-columns:1fr}
  .box{padding:18px;margin:16px 0}
  .hint{font-size:13px}
  .help details{padding:0 18px}
  section{margin-top:26px}
  .guide h3{margin-bottom:8px}
  .guide svg{width:34px;height:34px;padding:7px}
}
`;
