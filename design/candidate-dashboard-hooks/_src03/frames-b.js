/* ---------- 2 · requirement chips: 0 · 1 · 3 · 6 · 12 · long text ---------- */
function ladderCard(o={}){
  const items=[...LADDER].sort((a,b)=>(!a.v.reqs.length)-(!b.v.reqs.length)).map(x=>[x.v,{open:o.openLast&&x.n==='12 requisitos'}]);
  return `<section class="card" aria-label="Para ti esta semana">${paraGrp(items,{cap:'<b>6 vacantes nuevas</b> desde el lunes · una por caso'})}</section>`}
const ladderTable=`<table class="spec" aria-label="Qué se ve según la cantidad de requisitos">
  <thead><tr><th>Caso</th><th>Escritorio (1 fila)</th><th>Celular (2 filas)</th><th>Nivel y lector de pantalla</th></tr></thead><tbody>
  <tr><td>0 requisitos</td><td colspan="2">Sin chips ni nivel: «La empresa no publicó requisitos». Va al final de la lista</td><td>«La empresa no publicó requisitos.»</td></tr>
  <tr><td>1</td><td colspan="2">El chip solo</td><td>«Encaje alto: cumples el único requisito.»</td></tr>
  <tr><td>3</td><td colspan="2">Los 3, el ✗ primero</td><td>«Encaje medio: cumples 2 de 3 requisitos. Te falta: 3 años de experiencia.»</td></tr>
  <tr><td>6</td><td>Los que caben + «+N más»</td><td>Caben en 2 filas</td><td>Con un «?» no hay nivel: «Encaje sin calcular: falta tu nivel de inglés. Cumples 4 de 6. Te falta: R.»</td></tr>
  <tr><td>12</td><td>4–5 + «+8 más»</td><td>Hasta 6 + «+6 más»</td><td>Se calcula con los 12: 3 ✗ → «Encaje bajo: cumples 9 de 12 requisitos. Te faltan: Power BI, Certificación…, SAP.»</td></tr>
  <tr><td>Chip largo</td><td colspan="2">Se corta a los 28 caracteres con «…»; el chip guarda el texto completo para el lector de pantalla</td><td>«No cumples: Certificación en Gestión de Proyectos (PMP) vigente»</td></tr>
  </tbody></table>`;
const FRAMES_B=()=>[
  sec('2 · Requisitos en «Para ti» · escritorio',
    'Orden: ✗ lo que no cumples, ✓ lo que cumples, ? lo que no sabemos. Una fila en escritorio; lo que no cabe se resume en «+N más», que abre la lista ahí mismo. Debajo, el caso de 12 ya abierto.',
    row(col('Claro · cerrados',pane(ladderCard(),{w:768,label:'Requisitos, escritorio claro'})),
        col('Claro · «+N más» abierto en la de 12',pane(ladderCard({openLast:true}),{w:768,label:'Requisitos abiertos, escritorio claro'})))),
  sec('Requisitos · escritorio oscuro','',row(col('Oscuro',pane(ladderCard(),{w:768,dark:true,label:'Requisitos, escritorio oscuro'})))),
  sec('Requisitos · celular','Dos filas como máximo; los chips empiezan en el borde del contenido, no bajo el título. «+N más» siempre es el último lugar de la segunda fila.',
    row(col('390, claro',pane(ladderCard(),{phone:true,label:'Requisitos, 390'})),
        col('360 · texto 115 %',pane(ladderCard(),{...P360,label:'Requisitos, 360 al 115 %'})),
        col('360 · 115 %, «+N más» abierto, oscuro',pane(ladderCard({openLast:true}),{...P360,dark:true,label:'Requisitos abiertos, 360 al 115 %, oscuro'})))),
  sec('Requisitos · resumen por caso','',ladderTable)
];
