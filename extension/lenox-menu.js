(async () => {
 const deadline=Date.now()+25000;
 const label=value=>value?.trim().replace(/\s+/g,' ').toLowerCase();
 const visible=element=>element.getClientRects().length>0;
 while(Date.now()<deadline){
  if(location.pathname.startsWith('/login')||[...document.querySelectorAll('input[type="password"]')].some(visible)){
   return {error:'Iniciá sesión directamente en Lenox y volvé a pulsar Leer fichajes.'};
  }
  if(location.pathname.replace(/\/$/,'')==='/marcaciones')return {opened:true};
  const link=[...document.querySelectorAll('a[href]')].find(element=>{
   const url=new URL(element.href,location.href);
   return visible(element)&&url.origin===location.origin&&url.pathname.replace(/\/$/,'')==='/marcaciones';
  });
  const menuButton=[...document.querySelectorAll('nav button, aside button, [role="navigation"] button, [role="tab"], [role="menuitem"]')].find(element=>
   visible(element)&&!element.disabled&&element.getAttribute('aria-disabled')!=='true'&&
   [element.textContent,element.getAttribute('aria-label')].some(value=>['marcaciones','marcadores'].includes(label(value))));
  const item=link||menuButton;
  if(item){
   item.click();
   return {opened:true};
  }
  await new Promise(resolve=>setTimeout(resolve,150));
 }
 return {error:'No apareció Marcaciones en el menú de Lenox. Revisá que el inicio haya terminado de cargar y que la opción esté disponible para tu cuenta.'};
})();
