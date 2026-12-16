/** Aparência dos blocos. A tela e o PDF usam exatamente este texto. */
export const REPORT_CSS = `
.paper{font:400 12.5px/1.4 Barlow,"DejaVu Sans",sans-serif;font-variant-numeric:tabular-nums;color:#1b1f24;--soft:color-mix(in srgb,var(--c) 11%,#fff)}
.paper *{box-sizing:border-box}
.paper .head{display:flex;justify-content:space-between;align-items:center;gap:20px;border-bottom:2.5px solid var(--c);padding-bottom:10px}
.paper .head .grow{flex:1;min-width:0}
.paper .head .t{font-size:23px;font-weight:700;line-height:1.15;color:var(--c)}
.paper .head .s{color:#4b5560;margin-top:2px}
.paper .head .d{text-align:right}
.paper .logo{max-height:58px;max-width:170px}
.paper .txt{white-space:pre-wrap;overflow-wrap:anywhere}
.paper .txt.title{font-size:17px;font-weight:700}
.paper .txt.small{font-size:10.5px}
.paper .grid{display:grid;gap:8px}
.paper .grid>div{border:1px solid #c3cacf;border-radius:4px;padding:6px 9px;min-width:0;overflow-wrap:anywhere}
.paper .grid small{display:block;color:#55606a;font-size:10.5px}
.paper .grid b{font-size:13.5px}
.paper .tb{width:100%;border-collapse:collapse}
.paper .tb th{background:var(--c);color:#fff;text-align:left;font-weight:700}
.paper .tb td,.paper .tb th{border:1px solid #c9cfd3;padding:4px 7px;overflow-wrap:anywhere}
.paper .tb .n{text-align:right;white-space:nowrap}
.paper .tb .gr td{background:var(--soft);font-weight:700}
.paper .tb .st td,.paper .tb .tt td{font-weight:700}
.paper .tb .st td{border-top:1.5px solid #4b5560}
.paper .tb .tt td{border-top:2.5px solid #1b1f24}
.paper .ct{font-weight:700;margin-bottom:6px}
.paper .bar{display:flex;gap:9px;align-items:center;margin:5px 0}
.paper .bar>span{width:130px;flex:none;overflow-wrap:anywhere}
.paper .bar>div{flex:1}
.paper .bar i{display:block;height:17px;background:var(--c);border-radius:0 2px 2px 0}
.paper .bar b{width:100px;flex:none;text-align:right;font-weight:400}
.paper .vbars{display:flex;gap:10px;align-items:flex-end;padding-top:4px}
.paper .vbars>div{flex:1;min-width:0;text-align:center;font-size:10.5px;line-height:1.25}
.paper .vbars i{display:block;background:var(--c);border-radius:2px 2px 0 0;margin:3px auto 0;max-width:64px}
.paper .vbars em{display:block;font-style:normal;border-top:1px solid #8d979e;padding-top:4px;overflow-wrap:anywhere}
.paper .cols{display:grid;grid-template-columns:1fr 1fr;gap:24px}
.paper .sign{display:flex;gap:36px;padding-top:44px}
.paper .sign>div{flex:1;border-top:1px solid #1b1f24;text-align:center;padding-top:5px}
.paper .code{text-align:center}
.paper .code svg{display:inline-block;max-width:100%}
.paper .code.left{text-align:left}
.paper .code.right{text-align:right}
.paper .img img{display:block;max-width:100%}
`;

/** Regras que só existem no papel: margens, numeração e onde a página pode quebrar. */
export const PRINT_CSS = `
html,body{margin:0}
/* Os motores cortam no pixel inteiro: sem esta folga, a borda da direita some. */
.paper{padding:0 1px}
.blk{padding-bottom:14px}
.keep,.paper .tb tr{break-inside:avoid}
.paper thead{display:table-header-group}
.paper .tb .gr{break-after:avoid}
.paper .tb .st,.paper .tb .tt{break-before:avoid}
.new-page{break-before:page}
`;
