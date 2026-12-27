// Search stays usable before, during and after optional local inference.
(() => {
  const inputs = document.querySelectorAll('.pb-ei-search-input');
  if (!inputs.length || !window.HTMLDialogElement) return;
  const dialog = document.createElement('dialog');
  dialog.id = 'pb-assist';
  dialog.setAttribute('aria-labelledby','pb-assist-title');
  dialog.innerHTML = `
    <style>
      #pb-assist{box-sizing:border-box;width:min(560px,94vw);max-height:90dvh;border:0;border-radius:18px;padding:20px;color:#112945;background:white;box-shadow:0 18px 80px #00142a55}
      #pb-assist::backdrop{background:#061a32a8}
      #pb-assist .pb-ai-head,#pb-assist article{display:flex;align-items:center;gap:12px;justify-content:space-between}
      #pb-assist article{padding:13px 0;border-top:1px solid #dde6f1;overflow-wrap:anywhere}
      #pb-assist small{display:block;color:#52657b}
      #pb-assist input[type=search]{width:100%;padding:12px;border:1px solid #92aace;border-radius:10px;font-size:16px;margin:12px 0}
      #pb-assist button,.pb-ai-open{border:0;border-radius:12px;background:#e8efff;color:#164fc7;font-weight:600;padding:6px 10px;white-space:nowrap}
      #pb-assist a{color:#154db8;font-weight:600}
      #pb-assist [role=status]{margin:10px 0}
      #pb-assist [data-rank]{background:#174fc8;color:white;margin:8px 0}
      #pb-assist [hidden]{display:none}
    </style>
    <div class="pb-ai-head"><strong id="pb-assist-title">PoolBuy · Smart sourcing</strong><button aria-label="Close">✕</button></div>
    <input type="search" maxlength="160" aria-label="Describe a product" placeholder="Try cotton T-shirts or running shoes">
    <div style="display:flex;gap:10px;flex-wrap:wrap">
      <label style="flex:1">Quantity<input class="form-control" id="pb-amount" type="number" min="1" max="1000000" placeholder="Minimum"></label>
      <label style="flex:1">Total budget ₹<input class="form-control" id="pb-budget" type="number" min="1" placeholder="Optional"></label>
    </div>
    <label style="display:block;margin:8px 0">Required title phrases<input class="form-control" id="pb-required" maxlength="120" placeholder="cotton, 240 GSM"></label>
    <label hidden><input type="checkbox"> Only in this category</label>
    <div role="status"></div>
    <button data-rank hidden>Rank with AI</button>
    <small hidden>Optional SmolLM2 download · about 150 MB. Ranking runs on this device. Check product terms before ordering.</small>
    <section></section>`;
  document.body.append(dialog);
  const find = s => dialog.querySelector(s);
  const amount = find('#pb-amount'), budget = find('#pb-budget'), required = find('#pb-required');
  const query = find('input'), status = find('[role=status]'), results = find('section');
  const rank = find('[data-rank]'), scope = find('[type=checkbox]');
  const current = new URLSearchParams(location.search);
  const category = current.get('path')?.split('_').at(-1);
  let catalog, matches = [], worker, timer;
  const words = s => [...new Set(s.toLowerCase().replace(/t[ -]?shirts?/g,'tshirt')
    .split(/[^a-z0-9]+/).filter(w => w.length >= 2 && !/^(the|and|of|for|in|to|with|wholesale|buy|need|bulk|please|under|units|pack|lot|box|pieces)$/.test(w))
    .map(w => w.length > 3 ? w.replace(/([^s])s$/, '$1') : w))];
  function link(route, params, title) {
    const a = document.createElement('a');
    const url = new URL('index.php',document.baseURI);
    url.search = new URLSearchParams({route,language:current.get('language') || 'en-gb',...params});
    if (params.quote) url.hash = 'pb-rfq-card';
    a.href = url.href;
    a.textContent = title;
    return a;
  }
  function draw(rows) {
    results.replaceChildren();
    for (const {id,title,unit,min,hits,qty,estimate} of rows) {
      const row = document.createElement('article'), info = document.createElement('div');
      const detail = document.createElement('small');
      detail.textContent = 'Minimum ' + min + ' ' + unit + ' · Matched ' + hits.join(', ');
      const cost = document.createElement('small');
      cost.textContent = estimate;
      info.append(link('product/product',{product_id:id},title),detail,cost);
      row.append(info,link('common/home',{quote:title,qty},'Quote →'));
      results.append(row);
    }
  }
  function stop() {
    clearTimeout(timer);
    worker?.terminate();
    worker = null;
    rank.textContent = 'Rank with AI';
  }
  function search() {
    stop();
    rank.hidden = rank.nextElementSibling.hidden = true;
    if (!catalog) return;
    const terms = words(query.value);
    matches = [];
    if (!amount.checkValidity() || !budget.checkValidity()) {
      draw([]);
      status.textContent = 'Enter positive whole quantities and rupee amounts.';
      return;
    }
    const phrases = required.value.toLowerCase().split(',').map(s=>s.trim()).filter(Boolean);
    for (const [id,title,sku,unit,min,parent,leaf,price,tax,available] of catalog) {
      if (scope.checked && category !== parent && category !== leaf) continue;
      const tokens = words(title + ' ' + sku);
      const hits = terms.filter(t => tokens.some(w => w === t || (t.length >= 3 && w.startsWith(t))));
      if (!hits.length || !phrases.every(p=>title.toLowerCase().includes(p))) continue;
      const qty = amount.valueAsNumber || min;
      const subtotal = Math.round(qty * price);
      const fee = Math.round(subtotal * .02), gst = Math.round(subtotal * tax / 100);
      const total = subtotal + fee + gst;
      if (amount.value && (qty < min || qty > available)) continue;
      if (budget.value && total > budget.valueAsNumber) continue;
      const estimate = qty > available ? 'Pool full or below minimum capacity · Request a fresh quote' :
        qty + ' × ₹' + price + ' + ₹' + fee + ' fee + ₹' + gst + ' GST = ₹' + total.toLocaleString('en-IN');
      matches.push({id,title,unit,min,hits,qty,estimate});
    }
    matches = matches.sort((a,b)=>b.hits.length-a.hits.length).slice(0,5);
    draw(matches);
    status.textContent = !terms.length ? 'Describe what you need.' : matches.length ?
      'Top keyword matches · Sample catalog' : 'No match. Check your product, quantity or budget.';
    rank.hidden = rank.nextElementSibling.hidden = matches.length < 2 || !window.Worker;
  }
  rank.onclick = () => {
    if (worker) { search(); return; }
    const fail = () => { stop(); status.textContent = 'AI unavailable. Keyword results are still ready.'; };
    try {
      const active = worker = new Worker(new URL('extension/poolbuy/catalog/view/javascript/poolbuy-ranker.js',document.baseURI),{type:'module'});
      rank.textContent = 'Cancel AI';
      status.textContent = 'Starting local model…';
      timer = setTimeout(fail,180000);
      active.onerror = () => { if (worker === active) fail(); };
      active.onmessage = ({data}) => {
        if (worker !== active) return;
        if (typeof data?.status === 'string') { status.textContent = data.status; return; }
        const ids = data?.ids;
        if (!Array.isArray(ids) || ids.length !== matches.length ||
            !matches.every(m => ids.includes(m.id))) return fail();
        draw(ids.map(id => matches.find(m => m.id === id)));
        stop();
        status.textContent = 'Ranked by SmolLM2 on this device';
        rank.hidden = rank.nextElementSibling.hidden = true;
      };
      active.postMessage({brief:query.value.trim(),items:matches.map(({id,title})=>({id,passage:title}))});
    } catch { fail(); }
  };
  amount.oninput = budget.oninput = required.oninput = query.oninput = scope.onchange = search;
  find('.pb-ai-head button').onclick = () => dialog.close();
  dialog.onkeydown = event => {
    if (event.key === 'Escape') { event.preventDefault(); dialog.close(); }
  };
  dialog.onclose = stop;
  for (const input of inputs) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'pb-ai-open';
    button.textContent = '✦ AI';
    button.setAttribute('aria-label','Find products with AI');
    input.after(button);
    button.onclick = async () => {
      query.value = (input.value || document.querySelector('.pb-pdp-title')?.textContent.trim() || '').slice(0,160);
      dialog.showModal();
      query.focus();
      if (!catalog) {
        status.textContent = 'Loading catalog…';
        try {
          const response = await fetch(new URL('catalog/view/javascript/pb-assist.json?v=2',document.baseURI),{signal:AbortSignal.timeout(12000)});
          if (!response.ok) throw Error();
          const rows = await response.json();
          if (!Array.isArray(rows) || !rows.every(row=>Array.isArray(row) && row.length===10)) throw Error();
          catalog = rows;
        } catch { status.textContent = 'Catalog unavailable. Close and retry or use standard search.'; return; }
      }
      scope.checked = !!category && catalog.some(row => row.slice(5).includes(category));
      scope.parentElement.hidden = !scope.checked;
      search();
    };
  }
})();

(() => {
  for (const trigger of document.querySelectorAll('[data-smart-search]')) {
    trigger.addEventListener('click', () => {
      const button = [...document.querySelectorAll('.pb-ei-search-input + .pb-ai-open')]
        .find(el => el.getClientRects().length);
      if (button) button.click();
      else document.querySelector('.pb-ei-search-input + .pb-ai-open')?.click();
    });
  }
  if (new URLSearchParams(location.search).get('sourcing') === '1') {
    document.querySelector('[data-smart-search]')?.click();
  }
  const panel = document.getElementById('pb-savings');
  if (!panel) return;
  const reveal = () => {
    if (location.hash === '#pb-savings') panel.open = true;
  };
  reveal();
  window.addEventListener('hashchange', reveal);
  document.querySelector('a[href="#pb-savings"]')?.addEventListener('click', event => {
    event.preventDefault();
    panel.open = true;
    panel.scrollIntoView({block:'center'});
  });
  const form = panel.querySelector('form');
  const output = form.querySelector('output');
  const money = new Intl.NumberFormat('en-IN', {style:'currency', currency:'INR'});
  form.onsubmit = event => event.preventDefault();
  form.oninput = () => {
    if (!form.checkValidity()) { output.textContent = 'Enter two positive prices and a whole quantity.'; return; }
    const paise = name => Math.round(form.elements.namedItem(name).valueAsNumber * 100);
    const units = form.elements.namedItem('units').valueAsNumber;
    const group = paise('group');
    const delta = (paise('regular') - group) * units;
    output.textContent = 'Group total ' + money.format(group * units / 100) +
      (delta === 0 ? ' · Same cost' : (delta > 0 ? ' · You save ' : ' · Extra cost ') + money.format(Math.abs(delta) / 100));
  };
})();
