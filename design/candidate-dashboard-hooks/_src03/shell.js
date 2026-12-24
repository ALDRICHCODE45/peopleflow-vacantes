/* ---------- product frames (02 shell) and annotation helpers ---------- */
function shell(content,o={}){
  const cls=['frame',o.dark?'dark':'light',o.phone?'phone':'',o.w360?'w360':'',o.t115?'t115':'',o.rm?'rm':''].filter(Boolean).join(' ');
  return `<div class="${cls}" role="region" aria-label="${esc(o.label)}">
  <div class="app">
    <aside class="side" aria-label="Barra lateral">
      <a class="brand-row" href="#" aria-label="PeopleFlow"><span class="brand-mark" aria-hidden="true"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="var(--primary-foreground)" stroke-width="2.4" stroke-linecap="round"><circle cx="8" cy="8" r="3"/><circle cx="16" cy="16" r="3"/><path d="M10.5 10.5l3 3"/></svg></span><span class="wordmark" aria-hidden="true">people<span>flow</span></span></a>
      <nav aria-label="Principal">
        <div class="side-group"><a class="nav" href="#">${ic('i-search')}Vacantes</a></div>
        <div class="side-group"><p class="side-label">Mi búsqueda</p><a class="nav" href="#" aria-current="page">${ic('i-dash')}Dashboard</a><a class="nav" href="#">${ic('i-brief')}Postulaciones</a><a class="nav" href="#">${ic('i-bookmark')}Vacantes guardadas</a></div>
        <div class="side-group"><p class="side-label">Mi perfil</p><a class="nav" href="#">${ic('i-user')}Perfil</a><a class="nav" href="#">${ic('i-cv')}CVs</a><a class="nav" href="#">${ic('i-cog')}Configuración</a></div>
      </nav>
      <button class="side-user" type="button" aria-label="Menú de Valeria Mendoza"><span class="avatar" aria-hidden="true">VM</span><span><b>Valeria Mendoza</b><span class="mail">valeria.mendoza@correo.mx</span></span></button>
    </aside>
    <div class="inset">
      <header class="top"><button class="ghost-ic" type="button" aria-label="${o.phone?'Abrir menú':'Contraer barra lateral'}">${ic(o.phone?'i-menu':'i-panel')}</button><span class="sep" aria-hidden="true"></span><h1>Dashboard</h1>
        <div class="end"><button class="ghost-ic" type="button" data-theme aria-label="${o.dark?'Cambiar a tema claro':'Cambiar a tema oscuro'}">${ic(o.dark?'i-sun':'i-moon')}</button></div></header>
      <main>${content}</main>
    </div>
  </div>${o.overlay||''}<div class="sr" aria-live="polite" data-live></div></div>`}
/* desktop page: greeting + «Novedades» (8 cols) + the unchanged side column (02) */
const ASIDE=`<div class="aside"><div class="card ph" aria-hidden="true"><p>«Este mes», «Perfil» y «Guardadas»<br>no cambian (ver 02)</p></div></div>`;
const page=(card,o={})=>`<div class="page"><header class="greet"><h2>Hola, Valeria</h2><p>Miércoles 16 de diciembre</p></header>${o.phone?card:`<div class="row2">${card}${ASIDE}</div>`}</div>`;
const desk=(card,o={})=>shell(page(card),o);
const mob=(card,o={})=>shell(page(card,{phone:true}),{phone:true,...o});
const sec=(title,text,html)=>`<section aria-label="${esc(title)}"><div class="note"><h2>${title}</h2>${text?`<p>${text}</p>`:''}</div>${html}</section>`;
const col=(cap,html)=>`<div><p class="cap-out">${cap}</p>${html}</div>`;
const row=(...cols)=>`<div class="row-frames">${cols.join('')}</div>`;
/* bare product surface (no shell) for focused cases */
function pane(content,o={}){
  const cls=['frame','pane',o.dark?'dark':'light',o.phone?'phone':'',o.w360?'w360':'',o.t115?'t115':''].filter(Boolean).join(' ');
  return `<div class="${cls}" role="region" aria-label="${esc(o.label)}" style="${o.w?`width:${o.w}px`:''}"><div class="pane-in"${o.overlay&&o.overlay.includes('toast')?' style="padding-bottom:96px"':''}>${content}</div>${o.overlay||''}<div class="sr" aria-live="polite" data-live></div></div>`}
const P360={phone:true,w360:true,t115:true};
