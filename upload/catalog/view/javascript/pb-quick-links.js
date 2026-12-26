// Only store product IDs and public titles in this tab. Never save account URLs or contact fields.
(() => {
  const menu = document.querySelector('#pb-feature-wrap ul');
  if (!menu) return;
  const key = 'poolbuy.history.1';
  let recent = [];
  try {
    const items = JSON.parse(sessionStorage.getItem(key) || '[]');
    if (Array.isArray(items)) recent = items.filter(x=>/^\d+$/.test(x?.id) && typeof x.title==='string').slice(0,6);
  } catch {}
  const link = (route,params={}) => {
    const url = new URL('index.php', document.baseURI);
    url.search = new URLSearchParams({route,language:document.documentElement.lang||'en-gb',...params});
    return url;
  };
  const product = document.querySelector('.pb-pdp-title');
  const id = document.querySelector('#input-product-id')?.value;
  if (product && /^\d+$/.test(id)){
    const title = product.textContent.trim().slice(0,255);
    recent = [{id,title}, ...recent.filter(x=>x.id!==id)].slice(0,6);
    try {sessionStorage.setItem(key,JSON.stringify(recent));}catch{}
    const request = document.createElement('a');
    request.className = 'small text-primary';
    request.textContent = 'Request a quote for this product →';
    const update = () => {
      const quantity = document.querySelector('#input-quantity')?.value;
      const url = link('common/home',{quote:title,qty:quantity||'1'});
      url.hash='pb-rfq-card';
      request.href=url.href;
    };
    update();
    request.addEventListener('click',update);
    product.after(request);
  }
  const args=new URLSearchParams(location.search);
  const field=document.querySelector('#rfq-product');
  if (field && !field.value && args.has('quote')) {
    field.value=args.get('quote').slice(0,255);
    const qty=document.querySelector('#rfq-qty');
    if(qty && /^[1-9]\d{0,6}$/.test(args.get('qty')))qty.value=args.get('qty');
  }
  if (!recent.length) return;
  const section=document.createElement('li');
  const title=document.createElement('h6');
  title.className='dropdown-header';
  title.textContent='Recently viewed';
  section.append(title);
  for(const item of recent){
    const a=document.createElement('a');
    a.className='dropdown-item';
    a.textContent=item.title;
    a.href=link('product/product',{product_id:item.id});
    section.append(a);
  }
  const clear=document.createElement('button');
  clear.type='button';
  clear.className='dropdown-item text-primary';
  clear.textContent='Clear recent products';
  clear.onclick=()=>{try{sessionStorage.removeItem(key)}catch{} section.remove()};
  section.append(clear);
  menu.append(section);
})();
