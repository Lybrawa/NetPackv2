// Pone el tema antes de pintar la página (evita el destello). Va en un archivo y no en línea
// para que la Content-Security-Policy no tenga que permitir scripts en línea.
(function(){ try{ var t = localStorage.getItem('np-theme') || (matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark'); document.documentElement.dataset.theme = t; }catch(e){ document.documentElement.dataset.theme = 'dark'; } })();
