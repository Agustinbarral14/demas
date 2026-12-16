(async () => {
 const deadline = Date.now()+12000;
 const heading = 'Últimos fichajes desde el portal';
 while (Date.now()<deadline) {
  if ([...document.querySelectorAll('input[type="password"]')].some(el=>el.getClientRects().length)) {
   return {error:'Iniciá sesión en el Portal de Personal, abrí Fichaje remoto y volvé a importar.'};
  }
  const section=[...document.querySelectorAll('section.clock-history')].find(el=>
   el.getClientRects().length && el.querySelector('h2')?.textContent.trim()===heading);
  if (section) {
   const rows=[...section.querySelectorAll('ol > li')];
   if (!rows.length && !section.innerText.includes('Todavía no hay fichajes remotos')) {
    return {error:'El portal no mostró un historial remoto reconocible.'};
   }
   const items=[];
   for (const row of rows) {
    const [when,detail]=row.children;
    const date=when?.textContent.split('·')[0].trim();
    const time=when?.querySelector('b')?.textContent.trim();
    const movement=detail?.textContent.split('·')[0].trim();
    if (!date || !time || !movement) return {error:'Cambió el formato de un fichaje remoto del portal.'};
    items.push({date,time,movement});
   }
   return {items};
  }
  await new Promise(resolve=>setTimeout(resolve,200));
 }
 return {error:'No se encontró «Últimos fichajes desde el portal». Revisá que el portal esté abierto en Fichaje remoto.'};
})();
