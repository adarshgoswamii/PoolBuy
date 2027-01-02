// Search stays usable before, during and after optional local inference.
(() => {
  // Canonicalise explicit measurements as a single token. In particular, 5 HP
  // must never be treated as the same evidence as 15 HP or 5 mm.
  const unitPattern = 'gsm|kilograms?|kg|grams?|g|mm|cm|m|ml|litres?|liters?|l|inch(?:es)?|hp|kw|w|volts?|v|amps?|mah|gb|tb|ply|bar|rpm|tons?|mil';
  const measure = new RegExp('\\b(\\d+(?:\\.\\d+)?)\\s*-?\\s*(' + unitPattern + ')\\b','gi');
  const measureToken = /^\d+(?:\.\d+)?(?:gsm|kg|g|mm|cm|m|ml|l|inch|hp|kw|w|v|amp|mah|gb|tb|ply|bar|rpm|ton|mil)$/;
  const unitAliases = {kilogram:'kg',kilograms:'kg',gram:'g',grams:'g',litre:'l',litres:'l',liter:'l',liters:'l',inches:'inch',volt:'v',volts:'v',amps:'amp',tons:'ton'};
  const pluralAliases = {boxes:'box',batteries:'battery',accessories:'accessory',shoes:'shoe',series:'series',glass:'glass',brass:'brass'};
  const words = value => [...new Set((value.normalize('NFKC').toLowerCase()
    .replace(/\bt[ -]?shirts?\b/g,'tshirt')
    .replace(measure,(_, n, unit) => n.replace(/(\.\d*?[1-9])0+$|\.0+$/,'$1') + (unitAliases[unit] || unit))
    .match(/[a-z0-9]+(?:\.\d+[a-z0-9]*)?/g) || [])
    .filter(w => (w.length >= 2 || /^\d$/.test(w)) && !/^(the|and|of|for|in|to|with|wholesale|buy|need|bulk|please|under|units|pack|lot|pieces)$/.test(w))
    .map(w => Object.hasOwn(pluralAliases,w) ? pluralAliases[w] : (w.length > 3 && !/\d/.test(w) ? w.replace(/([^s])s$/, '$1') : w)))];
  const rangedSpec = new RegExp('(?:\\b(?:under|below|over|above|less than|more than|at least|at most|up to|minimum|maximum|between)\\s+|[<>≤≥]=?\\s*|(?:^|\\s)-)\\d+(?:\\.\\d+)?\\s*-?\\s*(?:' + unitPattern + ')\\b|\\b\\d+(?:\\.\\d+)?\\s*(?:[-–]|to)\\s*\\d+(?:\\.\\d+)?\\s*(?:' + unitPattern + ')\\b','i');
  const unsupportedSpec = value => rangedSpec.test(value);
  const skuKey = value => value.trim().toLowerCase();
  function buildIndex(rows) {
    const byId = new Map(), skus = new Set(), frequency = new Map();
    for (const [id,title,sku] of rows) {
      const titleWords = new Set(words(title));
      const skuWords = words(sku);
      byId.set(id,{titleWords,tokens:new Set([...titleWords,...skuWords]),sku:skuKey(sku)});
      skus.add(skuKey(sku));
      for (const term of titleWords) frequency.set(term,(frequency.get(term) || 0) + 1);
    }
    return {byId,skus,frequency,size:rows.length};
  }
  const unsupportedNegative = value => /\b(?:not|without|exclude|avoid|except|bina|nahi|nahin)\b|\bno\s+(?!\d)|बिना|नहीं/.test(value.toLowerCase());
  function makeQuery(value,index) {
    const explicit = /^sku\s*[:#]?\s+/i.test(value) || /^sku[:#]/i.test(value);
    const code = skuKey(value.replace(/^sku(?:\s+|[:#]\s*)/i,'').replace(/^[:#]\s*/,''));
    return {terms:words(value),sku:explicit || index.skus.has(code) ? code : null};
  }
  function assess(index,id,request,strict) {
    const entry = index.byId.get(id);
    if (!entry) return null;
    if (request.sku !== null) return request.sku === entry.sku ?
      {hits:['SKU ' + entry.sku.toUpperCase()],missing:[],score:0} : null;
    // A requested numeric measurement needs explicit title evidence, not a
    // partial prefix or an unrelated SKU fragment. Keep the other caveats visible.
    if (request.terms.some(t => measureToken.test(t) && !entry.titleWords.has(t))) return null;
    const hits = request.terms.filter(t => entry.tokens.has(t) ||
      (t.length >= 3 && !/\d/.test(t) && [...entry.tokens].some(w => w.startsWith(t))));
    const missing = request.terms.filter(t => !entry.tokens.has(t));
    if (!hits.length || (strict && missing.length)) return null;
    if (request.terms.some(t => !measureToken.test(t)) &&
        !hits.some(t => !measureToken.test(t))) return null;
    // Weight exact title evidence by rarity; prefix and SKU-fragment evidence
    // cannot outrank a listing with more exact requested terms.
    const score = request.terms.reduce((sum,t)=>sum + (entry.titleWords.has(t) ?
      1 + Math.log((index.size + 1) / ((index.frequency.get(t) || 0) + 1)) : 0),0);
    return {hits,missing,score};
  }
  const compare = (a,b) => a.missing.length-b.missing.length || b.score-a.score ||
    b.hits.length-a.hits.length || a.id-b.id;
  // A language model may distinguish equally supported titles, but it cannot
  // turn an unconfirmed term into evidence or outrank a better-supported title.
  // Stable sorting preserves the model order within the same evidence tier.
  function evidenceOrder(items,ids) {
    if (!Array.isArray(ids) || ids.length !== items.length ||
        new Set(ids).size !== ids.length) return null;
    const byId = new Map(items.map(item=>[item.id,item]));
    if (!ids.every(id=>byId.has(id))) return null;
    return ids.map(id=>byId.get(id)).sort((a,b)=>a.missing.length-b.missing.length);
  }
  const facetKey = (parent,leaf) => parent + '_' + leaf;
  // Rows are already ranked and eligible. Calculate counts before truncating
  // to the five visible offers, and never broaden the active price/stock filters.
  function categoryView(rows,labels,selected) {
    const counts = new Map();
    for (const row of rows) {
      const key = row.categoryKey;
      if (!labels.has(key)) continue;
      if (!counts.has(key)) counts.set(key,{key,name:labels.get(key),count:0});
      counts.get(key).count++;
    }
    // Insertion order follows the best matching eligible listing per category.
    const ranked = [...counts.values()];
    const options = ranked.slice(0,4);
    if (selected && labels.has(selected) && !options.some(option=>option.key === selected)) {
      options.push(counts.get(selected) || {key:selected,name:labels.get(selected),count:0});
    }
    const more = ranked.slice(4).filter(option=>option.key !== selected);
    const narrowed = selected ? rows.filter(row=>row.categoryKey === selected) : rows;
    return {options,more,total:rows.length,count:narrowed.length,visible:narrowed.slice(0,5)};
  }
  const comparisonReasons = {
    BELOW_MINIMUM:'Below minimum quantity', ABOVE_BUYER_LIMIT:'Above buyer limit',
    INSUFFICIENT_CAPACITY:'Insufficient remaining capacity',
    SELLER_VERIFICATION_REQUIRED:'Seller verification required', OVER_BUDGET:'Over merchandise budget'
  };
  function comparisonRequest(picks, rows, rupees, verifiedOnly) {
    const budgetPaise = Number(rupees) * 100;
    if (!/^[1-9]\d*$/.test(rupees) || !Number.isSafeInteger(budgetPaise)) return null;
    if (picks.size < 2 || picks.size > 5) return null;
    const items = [...picks].map(([id,qty]) => ({item:rows.find(row=>row[0]===id),qty}));
    const first = items[0];
    if (items.some(({item,qty})=>!item || !Number.isSafeInteger(item[0]) || item[0]<1 ||
        item[0]>2147483647 || !Number.isSafeInteger(qty) || qty<1 || qty>1000000 ||
        qty!==first.qty || item[3]!==first.item[3] || item[5]!==first.item[5] || item[6]!==first.item[6])) return null;
    return {items,body:{productIds:items.map(({item})=>item[0]),quantity:first.qty,budgetPaise,verifiedOnly}};
  }
  function validatedComparison(value, request) {
    if (!value || value.sameSellingUnit !== true || !Array.isArray(value.offers) ||
        value.offers.length !== request.items.length) return null;
    const ids = new Set();
    for (const offer of value.offers) {
      if (!offer || ids.has(offer.productId)) return null;
      const selected = request.items.find(({item})=>item[0]===offer.productId);
      if (!selected || offer.unit!==selected.item[3] || offer.quantity!==request.body.quantity ||
          !Number.isSafeInteger(offer.totalPaise) || offer.totalPaise<1 ||
          !['VERIFIED','UNVERIFIED','UNKNOWN'].includes(offer.sellerVerification) ||
          typeof offer.eligible!=='boolean' || !Array.isArray(offer.reasons) ||
          new Set(offer.reasons).size!==offer.reasons.length ||
          !offer.reasons.every(reason=>Object.hasOwn(comparisonReasons,reason)) ||
          offer.eligible!==(offer.reasons.length===0) ||
          offer.reasons.includes('OVER_BUDGET')!==(offer.totalPaise>request.body.budgetPaise) ||
          offer.reasons.includes('SELLER_VERIFICATION_REQUIRED')!==
            (request.body.verifiedOnly && offer.sellerVerification!=='VERIFIED')) return null;
      ids.add(offer.productId);
    }
    // Preserve the shortlist order, even if the API reorders its results.
    return request.body.productIds.map(id=>value.offers.find(row=>row.productId===id));
  }
  function merchandiseMoney(paise) {
    const cents = paise % 100;
    return '₹' + ((paise-cents)/100).toLocaleString('en-IN') + '.' + String(cents).padStart(2,'0');
  }
  if (typeof document === 'undefined' && typeof module === 'object') {
    module.exports = {words,buildIndex,makeQuery,assess,compare,unsupportedNegative,unsupportedSpec,facetKey,categoryView,evidenceOrder,comparisonRequest,validatedComparison,merchandiseMoney};
    return;
  }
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
      #pb-assist [data-category-options]{display:flex;gap:6px;flex-wrap:wrap;margin-top:6px}
      #pb-assist [data-category-facet]{white-space:normal;overflow-wrap:anywhere;max-width:100%;text-align:left;min-height:44px}
      #pb-assist [data-category-facet][aria-pressed=true]{background:#174fc8;color:white}
      #pb-assist [data-batch-check]{white-space:normal;max-width:100%;min-height:44px}
      #pb-assist [data-batch-results]{overflow-wrap:anywhere;padding-left:20px}
      #pb-assist [data-rank]{background:#174fc8;color:white;margin:8px 0}
      #pb-assist [hidden]{display:none}
    </style>
    <div class="pb-ai-head"><strong id="pb-assist-title">PoolBuy · Smart sourcing</strong><button aria-label="Close">✕</button></div>
    <input type="search" maxlength="160" aria-label="Describe a product" placeholder="Try 50 cotton T-shirts under ₹25,000">
    <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px">
      <button type="button" data-apply>Apply request</button>
      <button type="button" data-reset>Start over</button>
    </div>
    <button type="button" data-check>Check live pools</button>
    <small data-source aria-live="polite">Sample catalog · Check live pools before requesting a quote.</small>
    <small data-summary aria-live="polite">Try “५० सूती टी-शर्ट ₹२५,००० तक” and press Apply request. Follow up with “make it 40” or “budget ₹20,000”.</small>
    <div style="display:flex;gap:10px;flex-wrap:wrap">
      <label style="flex:1">Quantity<input class="form-control" id="pb-amount" type="number" min="1" max="1000000" placeholder="Minimum"></label>
      <label style="flex:1">Budget ₹<input class="form-control" id="pb-budget" type="number" min="1" max="9007199254740991" placeholder="Optional"></label>
    </div>
    <div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:8px">
      <label style="flex:1">Selling unit<select class="form-select" id="pb-unit">
        <option value="">Any listing unit</option><option>Units</option><option>Packs</option><option>Boxes</option><option>Lots</option><option>Cartons</option><option>Crates</option><option>Rolls</option><option>Cases</option><option>Drums</option><option>Sets</option><option>Pairs</option><option>Pails</option><option>Bundles</option><option>Coils</option>
      </select></label>
      <label style="flex:1">Budget applies to<select class="form-select" id="pb-budget-kind">
        <option value="total">Whole order</option><option value="piece">Each piece (units only)</option>
      </select></label>
    </div>
    <small>Budget includes estimated fees and GST; shipping is extra. Quantity counts the selected selling unit.</small>
    <label style="display:block;margin:8px 0">Required title phrases<input class="form-control" id="pb-required" maxlength="120" placeholder="cotton, 240 GSM"></label>
    <label hidden><input type="checkbox"> Only in this category</label>
    <label style="display:block;margin:8px 0"><input type="checkbox" id="pb-strict"> Require every search term in the title or SKU</label>
    <div data-category-panel hidden role="group" aria-label="Matching categories" style="margin:10px 0">
      <strong>Matching categories</strong>
      <small>Category assignments use the sample catalog. Counts reflect current filters; confirm product terms with the seller.</small>
      <div data-category-options></div>
    </div>
    <div role="status" aria-live="polite"></div>
    <button data-rank hidden>Rank with AI</button>
    <small hidden>Optional SmolLM2 download · about 150 MB. Ranking runs on this device. Check product terms before ordering.</small>
    <details id="pb-saved" style="padding:10px;background:#eff5ff;border-radius:10px">
      <summary style="cursor:pointer;font-weight:600">Compare saved offers (<span>0</span>/5)</summary>
      <small>Saved in this browser. Totals use the selected pricing source. Compare like quantities and units.</small>
      <p data-comparison aria-live="polite" style="margin:8px 0;overflow-wrap:anywhere"></p>
      <div data-batch hidden style="margin:12px 0;padding:10px;background:white;border-radius:8px">
        <strong>Recheck shortlisted offers</strong>
        <label style="display:block">Merchandise budget per offer ₹
          <input class="form-control" data-batch-budget type="number" min="1" max="90071992547409" step="1" placeholder="Whole order">
        </label>
        <label><input type="checkbox" data-batch-verified> Require verified sellers</label>
        <small>Current pool terms only. Merchandise excludes fees, GST and shipping. A check cannot reserve stock or confirm product fit.</small>
        <button type="button" data-batch-check>Recheck saved offers</button>
        <p data-batch-status aria-live="polite"></p>
        <ul data-batch-results></ul>
      </div>
      <div data-fit-panel hidden>
        <label>What must the product do?
          <input class="form-control" data-fit maxlength="120" placeholder="e.g. submersible drainage pump">
        </label>
        <small>Check title terms below. Optional AI ranks available titles on this device (SmolLM2, about 150 MB). Verify technical suitability with the seller.</small>
        <button type="button" data-fit-rank hidden>Rank saved titles with AI</button>
        <p data-fit-status aria-live="polite"></p>
      </div>
      <div data-draft hidden style="margin:12px 0">
        <label style="width:100%">Review your supplier enquiry
          <textarea class="form-control" rows="9" maxlength="4000" style="font-size:16px"></textarea>
        </label>
        <small>Private draft on this page only. Nothing is sent. Download your edits before leaving.</small>
        <p data-draft-note role="alert"></p>
        <button type="button" data-download>Download enquiry</button>
        <button type="button" data-discard>Discard draft</button>
      </div>
      <div data-saved></div>
      <button type="button" data-export>Download comparison</button>
      <button type="button" data-clear>Clear saved</button>
    </details>
    <small role="alert" data-feedback></small>
    <section></section>`;
  document.body.append(dialog);
  const find = s => dialog.querySelector(s);
  const amount = find('#pb-amount'), budget = find('#pb-budget'), required = find('#pb-required');
  const sellingUnit = find('#pb-unit'), budgetKind = find('#pb-budget-kind');
  const query = find('input'), status = find('[role=status]'), results = find('section');
  const strict = find('#pb-strict');
  const rank = find('[data-rank]'), scope = find('[type=checkbox]');
  const current = new URLSearchParams(location.search);
  const canonical = new URL(document.querySelector('link[rel="canonical"]')?.href || location.href).searchParams;
  const category = (canonical.get('path') || current.get('path'))?.split('_').at(-1);
  let catalog, index, matches = [], worker, timer, selectedCategory = null;
  const facetPanel = find('[data-category-panel]'), facetOptions = find('[data-category-options]');
  // Labels come from OpenCart's rendered menu, not a separate guessed taxonomy.
  // Explicit category IDs avoid depending on URL shape (including SEO URLs).
  const categoryLabels = new Map();
  for (const item of document.querySelectorAll('.pb-mega-subcard-link[data-pb-sourcing-category]')) {
    const parent = item.closest('.pb-mega-pane')?.dataset.catId;
    const leaf = item.dataset.pbSourcingCategory;
    const name = item.getAttribute('title')?.trim();
    if (/^\d+$/.test(parent || '') && /^\d+$/.test(leaf || '') && name) {
      categoryLabels.set(facetKey(parent,leaf),name);
    }
  }
  function renderCategories(view) {
    if (!view.options.length && !selectedCategory) return;
    facetPanel.hidden = false;
    const options = [{key:'all',name:'All matches',count:view.total},...view.options];
    function choose(key) {
      selectedCategory = key === 'all' || key === selectedCategory ? null : key;
      search();
      // Rendering replaces the clicked control; restore keyboard focus.
      const replacement = [...facetOptions.children].find(el=>el.dataset.categoryFacet === (selectedCategory || 'all'));
      (replacement || query).focus();
    }
    for (const {key,name,count} of options) {
      const button = document.createElement('button');
      const active = key === (selectedCategory || 'all');
      button.type = 'button';
      button.dataset.categoryFacet = key;
      button.setAttribute('aria-pressed',String(active));
      button.textContent = name + ' (' + count + ')';
      button.onclick = () => choose(key);
      facetOptions.append(button);
    }
    if (view.more.length) {
      const more = document.createElement('select');
      more.className = 'form-select';
      more.setAttribute('aria-label','More matching categories');
      more.dataset.moreCategories = '';
      const placeholder = new Option('More matching categories…','');
      more.append(placeholder);
      for (const {key,name,count} of view.more) more.append(new Option(name + ' (' + count + ')',key));
      more.onchange = () => { if (more.value) choose(more.value); };
      facetOptions.append(more);
    }
  }
  function link(route, params, title) {
    const a = document.createElement('a');
    const url = new URL('index.php',document.baseURI);
    url.search = new URLSearchParams({route,language:current.get('language') || 'en-gb',...params});
    if (params.quote) url.hash = 'pb-rfq-card';
    a.href = url.href;
    a.textContent = title;
    return a;
  }
  const shelf = find('#pb-saved');
  const feedback = find('[data-feedback]');
  const storageKey = 'poolbuy.shortlist.v1';
  const picks = new Map();
  try {
    const data = JSON.parse(localStorage.getItem(storageKey) || '[]');
    if (Array.isArray(data)) for (const pair of data.slice(0,5)) {
      if (Array.isArray(pair) && pair.length === 2 && pair.every(Number.isSafeInteger) &&
          pair[1] > 0 && pair[1] <= 1000000) picks.set(...pair);
    }
  } catch { /* Storage may be disabled. */ }
  function persist(message) {
    feedback.textContent = message;
    try { localStorage.setItem(storageKey,JSON.stringify([...picks])); }
    catch { feedback.textContent = 'Storage unavailable. Changes only apply on this page.'; }
    refreshSaved();
  }
  function comparisonGuide(rows) {
    if (picks.size < 2) return 'Save two offers to compare estimated costs.';
    if (rows.length !== picks.size) return 'Remove unavailable offers or update quantities before comparing.';
    const [first] = rows;
    if (rows.some(row => row.category !== first.category || row.unit !== first.unit))
      return 'Choose offers in the same subcategory and selling unit to compare prices.';
    if (rows.some(row => row.qty !== first.qty))
      return 'Save each offer with the same quantity to compare order totals.';
    const money = value => '₹' + value.toLocaleString('en-IN');
    rows.sort((a,b) => a.total - b.total);
    const [low, next] = rows;
    const gap = next.total - low.total;
    const advice = ' Confirm specifications, pack size and delivery charges before ordering.';
    if (!gap) return 'Lowest estimated total is tied at ' + money(low.total) + ' before shipping.' + advice;
    return 'Lowest estimate for ' + low.qty + ' ' + low.unit + ': ' + low.title + ' at ' +
      money(low.total) + ' including fees and GST. It costs ' + money(gap) + ' less than ' +
      next.title + ' before shipping. Extra freight of ' + money(gap) + ' would erase the difference.' + advice;
  }
  const fit = find('[data-fit]'), fitButton = find('[data-fit-rank]'), fitStatus = find('[data-fit-status]');
  const editor = find('[data-draft]'), message = editor.querySelector('textarea');
  const draftNote = find('[data-draft-note]');
  let draftId, original;
  function openDraft(item,qty,missing) {
    const [id,title,sku,unit] = item;
    if (!editor.hidden && message.value !== original) {
      draftNote.textContent = 'Download or discard your edited draft before starting another.';
      message.focus();
      return;
    }
    const lines = ['Hello,', '', 'Please quote for ' + qty + ' ' + unit + ' of ' + title + ' (SKU ' + sku + ').'];
    if (fit.value.trim()) lines.push('Our requirement is “' + fit.value.trim() + '”. Can this product meet it?');
    if (missing.length) lines.push('Please specifically confirm these terms missing from the title: ' + missing.join(', ') + '.');
    lines.push('', 'Please include the minimum order, pack size, unit price, GST, freight and total payable.',
      'Can you confirm stock, dispatch time and quote validity?', '', 'Thank you.');
    draftId = id;
    original = message.value = lines.join('\\n');
    draftNote.textContent = '';
    editor.hidden = false;
    message.focus();
  }
  find('[data-discard]').onclick = () => {
    editor.hidden = true;
    original = message.value = '';
    draftId = null;
  };
  find('[data-download]').onclick = () => {
    if (!message.value.trim()) { draftNote.textContent = 'Enter an enquiry first.'; return; }
    const file = document.createElement('a');
    file.href = URL.createObjectURL(new Blob([message.value],{type:'text/plain;charset=utf-8'}));
    file.download = 'PoolBuy-RFQ-' + draftId + '.txt';
    file.click();
    setTimeout(()=>URL.revokeObjectURL(file.href),30000);
  };
  const batchPanel = find('[data-batch]'), batchBudget = find('[data-batch-budget]');
  const batchVerified = find('[data-batch-verified]'), batchButton = find('[data-batch-check]');
  const batchStatus = find('[data-batch-status]'), batchResults = find('[data-batch-results]');
  let batchGeneration = 0, batchController, batchExpiry;
  function clearBatch(note = '') {
    ++batchGeneration;
    batchController?.abort();
    batchController = null;
    clearTimeout(batchExpiry);
    batchResults.replaceChildren();
    batchStatus.textContent = note;
    batchButton.disabled = false;
  }
  batchBudget.oninput = batchVerified.onchange = () => clearBatch();
  dialog.addEventListener('close', () => clearBatch());
  batchButton.onclick = async () => {
    clearBatch();
    const request = comparisonRequest(picks,[...catalog,...(snapshot || [])],batchBudget.value,batchVerified.checked);
    if (!request) {
      batchStatus.textContent = 'Save two to five offers in one subcategory with the same selling unit and quantity. Enter a positive whole rupee merchandise budget.';
      return;
    }
    const generation = batchGeneration;
    const controller = batchController = new AbortController();
    batchButton.disabled = true;
    batchStatus.textContent = 'Rechecking current OpenCart pool terms…';
    const deadline = setTimeout(()=>controller.abort(),12000);
    try {
      const response = await fetch(new URL('/api/v1/offers/compare',location.origin),{
        method:'POST',headers:{'Content-Type':'application/json','Accept':'application/json'},
        body:JSON.stringify(request.body),cache:'no-store',credentials:'omit',redirect:'error',signal:controller.signal
      });
      if (!response.ok) throw Error();
      const offers = validatedComparison(await response.json(),request);
      if (!offers) throw Error();
      if (generation!==batchGeneration) return;
      // Do not leave an older estimate or quote link actionable when the more
      // recent snapshot has changed the known price, unit or quantity limit.
      const stale = offers.some(offer=>{
        const row = catalog.find(item=>item[0]===offer.productId);
        return row && (row[3]!==offer.unit ||
          offer.reasons.some(reason=>['BELOW_MINIMUM','ABOVE_BUYER_LIMIT','INSUFFICIENT_CAPACITY'].includes(reason)) ||
          Math.round(offer.totalPaise/100)!==Math.round(row[7]*offer.quantity));
      });
      if (stale) {
        liveRequested = true;
        resetSource('Pool terms changed · Previous estimates hidden. Check live pools again.');
      }
      const eligible = offers.filter(offer=>offer.eligible).sort((a,b)=>a.totalPaise-b.totalPaise);
      batchStatus.textContent = 'Checked at ' + new Date().toLocaleTimeString() + '. ' + eligible.length +
        ' of ' + offers.length + ' meet the merchandise limits. ' +
        (eligible.length>1 ? 'Lowest eligible merchandise total: ' + merchandiseMoney(eligible[0].totalPaise) + '. ' : '') +
        'No stock reserved. Confirm all charges and specifications.';
      for (const offer of offers) {
        const title = request.items.find(({item})=>item[0]===offer.productId).item[1];
        const line = document.createElement('li');
        const reasons = offer.reasons.map(reason=>comparisonReasons[reason]).join('; ');
        line.textContent = title + ' · ' + offer.quantity + ' ' + offer.unit + ' · ' +
          merchandiseMoney(offer.totalPaise) + ' merchandise · ' +
          (offer.eligible ? 'Meets merchandise limits' : reasons) + ' · Seller: ' +
          offer.sellerVerification.toLowerCase();
        batchResults.append(line);
      }
      batchExpiry = setTimeout(()=>clearBatch('Comparison expired. Recheck current terms.'),60000);
    } catch {
      if (generation!==batchGeneration) return;
      liveRequested = true;
      resetSource('Comparison unavailable · Previous estimates hidden. Check live pools again.');
      clearBatch('Current comparison unavailable. No current prices shown. Recheck or inspect individual listings.');
    } finally {
      clearTimeout(deadline);
      if (generation===batchGeneration) {
        batchButton.disabled = false;
        batchController = null;
      }
    }
  };
  let fitting = false;
  fit.oninput = refreshSaved;
  function refreshSaved() {
    clearBatch();
    batchPanel.hidden = picks.size < 2;
    if (!editor.hidden) draftNote.textContent = 'Comparison refreshed. Check the draft quantity, requirements and availability before sharing.';
    if (fitting) stop();
    fitStatus.textContent = '';
    find('[data-fit-panel]').hidden = !picks.size;
    if (!picks.size) fit.value = '';
    const brief = normalizeRequest(fit.value);
    const terms = words(brief);
    const candidates = [];
    const list = find('[data-saved]');
    list.replaceChildren();
    const rows = [];
    const lines = [catalog === snapshot ? 'PoolBuy sample estimates' : 'PoolBuy open pool estimates',
      'Shipping excluded · ' + source.textContent];
    for (const [id,qty] of picks) {
      const item = catalog.find(row => row[0] === id);
      const entry = document.createElement('article');
      const info = document.createElement('div');
      const detail = document.createElement('small');
      const remove = document.createElement('button');
      const title = item?.[1] || 'Listing unavailable';
      const eligible = item && qty >= item[4] && qty <= item[9];
      const price = eligible ? priceFor(qty,item[7],item[8]) : null;
      if (price) rows.push({title,qty,unit:item[3],category:item[6],total:price.total});
      const estimate = price ? price.estimate : 'Quantity unavailable';
      detail.textContent = qty + ' ' + (item?.[3] || 'units') + ' · ' + estimate;
      lines.push(title, detail.textContent, '');
      info.append(item ? link('product/product',{product_id:id},title) : title,detail);
      let questions = [];
      if (eligible && brief) {
        const tokens = words(title);
        const hits = terms.filter(term => tokens.includes(term));
        const missing = terms.filter(term => !tokens.includes(term));
        questions = missing;
        candidates.push({id,title,missing,draft:() => openDraft(item,qty,missing)});
        const evidence = document.createElement('small');
        evidence.textContent = /[\u0900-\u097f]/.test(brief) || !terms.length ?
          'Ask the seller about: ' + fit.value :
          'Title terms: ' + (hits.join(', ') || 'none') +
          (missing.length ? ' · Ask the seller about: ' + missing.join(', ') : ' · Verify specifications with the seller.');
        info.append(evidence);
        lines.push(evidence.textContent);
      }
      if (eligible) {
        const draft = document.createElement('button');
        draft.type = 'button';
        draft.textContent = 'Draft enquiry';
        draft.onclick = () => openDraft(item,qty,questions);
        info.append(link('common/home',{quote:title,qty},'Request quote'),draft);
      }
      remove.type = 'button';
      remove.textContent = 'Remove';
      remove.setAttribute('aria-label','Remove ' + title);
      remove.onclick = () => { picks.delete(id); persist('Removed from comparison.'); };
      entry.append(info,remove);
      list.append(entry);
    }
    fitButton.hidden = candidates.length < 2 || !window.Worker || !terms.length || /[\u0900-\u097f]/.test(brief);
    fitButton.onclick = () => {
      if (fitting) { stop(); return; }
      fitting = true;
      rank.disabled = true;
      fitButton.textContent = 'Cancel AI';
      rankTitles(brief,candidates,fitStatus,'AI unavailable. Review the title terms below.', ordered => {
        fitStatus.textContent = 'Closest title within the best-supported matches: ' + ordered[0].title +
          '. This ranks wording only. Check missing requirements below.';
        const draft = document.createElement('button');
        draft.type = 'button';
        draft.textContent = 'Draft for AI match';
        draft.onclick = ordered[0].draft;
        fitStatus.append(' ',draft);
      });
    };
    const guide = comparisonGuide(rows);
    find('[data-comparison]').textContent = guide;
    if (picks.size >= 2) lines.push(guide);
    find('#pb-saved summary span').textContent = picks.size;
    find('[data-export]').hidden = find('[data-clear]').hidden = !picks.size;
    find('[data-export]').onclick = () => {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([lines.join('\n')],{type:'text/plain;charset=utf-8'}));
      a.download = 'PoolBuy-comparison.txt';
      a.click();
      setTimeout(()=>URL.revokeObjectURL(a.href),30000);
    };
    find('[data-clear]').onclick = () => { picks.clear(); persist('Comparison cleared.'); };
  }
  function priceFor(qty,price,tax) {
    const subtotal = Math.round(qty * price);
    const fee = Math.round(subtotal * .02), gst = Math.round(subtotal * tax / 100);
    const total = subtotal + fee + gst;
    const estimate = qty + ' × ₹' + price + ' + ₹' + fee + ' fee + ₹' + gst + ' GST = ₹' + total.toLocaleString('en-IN');
    return {estimate,total};
  }
  const check = find('[data-check]'), source = find('[data-source]');
  let snapshot, expiry, notifyPanel = () => {};
  let liveRequested = false;
  check.disabled = true;
  function resetSource(message) {
    clearTimeout(expiry);
    // Never reinstate sample prices after the buyer requests verified stock.
    catalog = [];
    source.textContent = message;
    notifyPanel();
    refreshSaved();
    search();
  }
  check.onclick = async () => {
    if (check.disabled) return;
    liveRequested = true;
    check.disabled = true;
    resetSource('Checking OpenCart pool prices and capacity…');
    try {
      const url = new URL('index.php?route=extension/poolbuy/pool.sourcing&language=en-gb',document.baseURI);
      const response = await fetch(url,{cache:'no-store',signal:AbortSignal.timeout(12000)});
      if (!response.ok) throw Error();
      const {offers} = await response.json();
      if (!Array.isArray(offers) || !offers.every(o => Number.isSafeInteger(o.id) &&
          Number.isSafeInteger(o.min) && o.min > 0 && Number.isSafeInteger(o.capacity) &&
          o.capacity >= o.min && Number.isFinite(o.price) && o.price > 0 && typeof o.unit === 'string' && o.unit.trim())) throw Error();
      const current = new Map(offers.map(o=>[o.id,o]));
      if (current.size !== offers.length) throw Error();
      catalog = snapshot.filter(row=>current.has(row[0])).map(row=>{
        const o = current.get(row[0]);
        const updated = row.slice();
        updated[3] = o.unit;
        updated[4] = o.min;
        updated[7] = o.price;
        updated[9] = o.capacity;
        return updated;
      });
      clearTimeout(expiry);
      source.textContent = catalog.length + ' listings with open pools checked at ' +
        new Date().toLocaleTimeString() + '. Fees and GST estimated. Capacity is not reserved.';
      refreshSaved();
      search();
      expiry = setTimeout(()=>resetSource('Live check expired · Offers hidden. Check again.'),60000);
    } catch {
      resetSource('Live check unavailable · Offers hidden. Please retry.');
    } finally { check.disabled = false; notifyPanel(); }
  };
  function draw(rows) {
    results.replaceChildren();
    for (const {id,title,unit,min,hits,qty,estimate,missing} of rows) {
      const row = document.createElement('article'), info = document.createElement('div');
      const detail = document.createElement('small');
      detail.textContent = 'Minimum ' + min + ' ' + unit + ' · ' + (hits.every(t=>missing.includes(t)) ? 'Prefix suggestion' : 'Matched ' + hits.filter(t=>!missing.includes(t)).join(', '));
      const cost = document.createElement('small');
      cost.textContent = estimate;
      info.append(link('product/product',{product_id:id},title),detail,cost);
      if (missing.length) {
        const warning = document.createElement('small');
        warning.style.color = '#894300';
        warning.textContent = 'Not confirmed by title or SKU: ' + missing.join(', ');
        info.append(warning);
      }
      const save = document.createElement('button');
      save.type = 'button';
      save.textContent = 'Save to compare';
      save.onclick = () => {
        if (!picks.has(id) && picks.size >= 5) {
          feedback.textContent = 'Remove a saved offer before adding another.';
          shelf.open = true;
          return;
        }
        picks.set(id,qty);
        persist('Saved ' + qty + ' ' + unit + ' of ' + title);
      };
      info.append(save);
      row.append(info,link('common/home',{quote:title,qty},'Quote →'));
      results.append(row);
    }
  }
  function stop() {
    clearTimeout(timer);
    worker?.terminate();
    worker = null;
    if (fitting) fitStatus.textContent = '';
    fitting = false;
    rank.disabled = fitButton.disabled = false;
    fitButton.textContent = 'Rank saved titles with AI';
    rank.textContent = 'Rank with AI';
  }
  function search() {
    stop();
    rank.hidden = rank.nextElementSibling.hidden = true;
    facetPanel.hidden = true;
    facetOptions.replaceChildren();
    if (!catalog) return;
    feedback.textContent = '';
    if (liveRequested && !catalog.length) {
      matches = [];
      draw([]);
      status.textContent = check.disabled ? 'Checking availability…' : 'No verified offers. Check live pools again.';
      return;
    }
    const normalized = normalizeRequest(query.value);
    if (unsupportedNegative(normalized)) {
      matches = [];
      draw([]);
      status.textContent = 'Exclusions are not supported. Enter positive product terms and ask the seller to confirm exclusions.';
      return;
    }
    if (/[\u0900-\u097f]/.test(normalized)) {
      matches = [];
      draw([]);
      status.textContent = 'Please rephrase unfamiliar terms in English. अनजान शब्द अंग्रेज़ी में लिखें।';
      return;
    }
    if (unsupportedSpec(normalized)) {
      matches = [];
      draw([]);
      status.textContent = 'Measurement ranges are not supported. Enter one exact measurement such as 5 HP.';
      return;
    }
    const cap = parseBudget(normalized);
    if (cap === false) {
      matches = [];
      draw([]);
      status.textContent = 'Enter one whole rupee budget, for example ₹25,000 or ₹500 per piece.';
      return;
    }
    const request = parseCount(cleanRequest(cap ? cap.rest : normalized));
    if (request === false || (query.value !== previous && (cap || request))) {
      matches = [];
      draw([]);
      status.textContent = request === false ? 'Enter one positive whole quantity (up to 1,000,000).' :
        'Apply request to confirm the quantity and budget before comparing offers.';
      return;
    }
    const criteria = makeQuery(normalized,index);
    matches = [];
    if (!amount.checkValidity() || !budget.checkValidity()) {
      draw([]);
      status.textContent = 'Enter positive whole quantities and rupee amounts.';
      return;
    }
    if (budget.value && budgetKind.value === 'piece' && sellingUnit.value && sellingUnit.value !== 'Units') {
      draw([]);
      status.textContent = 'A per-piece budget requires a listing sold in units. Change the selling unit or use a whole-order budget.';
      return;
    }
    const phrases = required.value.toLowerCase().split(',').map(s=>s.trim()).filter(Boolean);
    for (const [id,title,sku,unit,min,parent,leaf,price,tax,available] of catalog) {
      if (scope.checked && category !== parent && category !== leaf) continue;
      if (sellingUnit.value && sellingUnit.value !== unit) continue;
      if (budgetKind.value === 'piece' && budget.value && unit !== 'Units') continue;
      const evidence = assess(index,id,criteria,strict.checked);
      if (!evidence || !phrases.every(p=>title.toLowerCase().includes(p))) continue;
      const qty = amount.valueAsNumber || min;
      if (qty < min || qty > available) continue;
      const {estimate,total} = priceFor(qty,price,tax);
      if (!Number.isSafeInteger(total)) continue;
      if (budget.value && (budgetKind.value === 'piece' ? total / qty : total) > budget.valueAsNumber) continue;
      matches.push({id,title,unit,min,qty,estimate,categoryKey:facetKey(parent,leaf),...evidence});
    }
    const view = categoryView(matches.sort(compare),categoryLabels,selectedCategory);
    renderCategories(view);
    matches = view.visible;
    draw(matches);
    status.textContent = !criteria.terms.length && criteria.sku === null ? 'Describe what you need.' : matches.length ?
      (catalog === snapshot ? 'Sample catalog' : 'Open pools checked') + ' · Showing ' + matches.length + ' of ' + view.count + ' matches' :
      selectedCategory && view.total ? 'No matches in this category with current filters. Choose All matches to widen the category only.' :
      criteria.sku !== null ? 'No eligible listing with that SKU. Check the code, quantity and budget.' :
      criteria.terms.some(t=>measureToken.test(t)) ? 'No eligible listing confirms that measurement in its title. Check the specification and filters.' :
      'No match. Check your product, quantity or budget.';
    rank.hidden = rank.nextElementSibling.hidden = matches.length < 2 || !window.Worker;
  }
  rank.onclick = () => {
    if (worker) { search(); return; }
    fitButton.disabled = true;
    rank.textContent = 'Cancel AI';
    rankTitles(query.value.trim(),matches,status,'AI unavailable. Keyword results are still ready.', ordered => {
      draw(ordered);
      status.textContent = 'Ranked by SmolLM2 on this device · stronger title evidence first';
      rank.hidden = rank.nextElementSibling.hidden = true;
    });
  };
  function rankTitles(brief,items,output,fallback,done) {
    const fail = () => { stop(); output.textContent = fallback; };
    try {
      const active = worker = new Worker(new URL('extension/poolbuy/catalog/view/javascript/poolbuy-ranker.js',document.baseURI),{type:'module'});
      output.textContent = 'Starting local model…';
      timer = setTimeout(fail,180000);
      active.onerror = () => { if (worker === active) fail(); };
      active.onmessage = ({data}) => {
        if (worker !== active) return;
        if (typeof data?.status === 'string') { output.textContent = data.status; return; }
        const ordered = evidenceOrder(items,data?.ids);
        if (!ordered) return fail();
        stop();
        done(ordered);
      };
      active.postMessage({brief,items:items.map(({id,title})=>({id,passage:title}))});
    } catch { fail(); }
  }
  // Parse explicit instructions locally. Keep numeric filters editable and inspectable.
  const summary = find('[data-summary]');
  const hint = summary.textContent;
  let previous = '';
  const vocabulary = new Map([
    ['मुझे',''], ['mujhe',''], ['चाहिए',''], ['chahiye',''], ['चाहिये',''],
    ['सूती','cotton'], ['कॉटन','cotton'], ['suti','cotton'], ['टीशर्ट','T-shirts'],
    ['काली','black'], ['काला','black'], ['काले','black'], ['सफेद','white'],
    ['जूते','shoes'], ['जूता','shoes'], ['पंप','pump'], ['पम्प','pump'], ['पीस','pieces'], ['बजट','budget'],
    ['पानी','water'], ['बोतल','bottle'], ['बोतलें','bottles'], ['स्टील','steel'], ['दस्ताने','gloves'],
    ['सुरक्षा','safety'], ['सीमेंट','cement'], ['का',''], ['की',''],
    ['paani','water'], ['pani','water'], ['botal','bottle'], ['botel','bottle'], ['dastane','gloves'],
    ['sooti','cotton'], ['kapas','cotton'], ['kaala','black'], ['kala','black'], ['safed','white']
  ]);
  function normalizeRequest(value) {
    return value.trim().replace(/[०-९]/g, d => String(d.charCodeAt(0) - 0x966))
      .replace(/(\d)\s*(?:लाख|हजार|हज़ार)(?=\s|$)/g, token => token[0] + (token.includes('लाख') ? ' lakh' : ' k'))
      .replace(/टी[ -]+शर्ट/g,'टीशर्ट').replace(/के लिए|\bke liye\b/gi,'for')
      .split(/\s+/).map(word => vocabulary.get(word.toLowerCase()) ?? word)
      .filter(Boolean).join(' ')
      .replace(/^(\d+) (?:कर दो|kar do)$/i,'make it $1')
      .replace(/(^|\s)(?:budget\s+)?(?:₹|rs\.?|inr)?\s*(\d[\d,.]*)\s*(k|hazar|hazaar|thousand|हजार|हज़ार|लाख|lakh)?\s*(?:(?:रुपये|रुपए|rupees|rs)\s+)?(?:तक|के अंदर|tak|ke andar)(?=\s|$)/i,
        (_, space, number, scale) => space + 'budget ' + number +
          (!scale ? '' : /^(लाख|lakh)$/i.test(scale) ? ' lakh' : ' k'));
  }
  // Pad the fractional digits before conversion so a budget never rounds up.
  function parseBudget(text) {
    const cost = /(?:\b(?:under|below|budget(?: of)?|up to|max(?:imum)?|within)\s*(?:₹|rs\.?|inr)?|₹)\s*([-+.,]?\d[\d,.]*)\s*(lakhs?|k|hazaar|hazar|thousand)?\b/gi;
    const amounts = [...text.matchAll(cost)];
    if (!amounts.length) return null;
    const [match] = amounts;
    let remaining = text.slice(match.index + match[0].length);
    if (/^[-+.,]/.test(match[1]) || amounts.length > 1 || /^[.,]\d/.test(remaining)) return false;
    const piece = remaining.match(/^\s*(?:per\s+(?:pieces?|units?|pcs?)|each|\/\s*(?:pieces?|units?|pcs?))\b/i);
    if (piece) remaining = remaining.slice(piece[0].length);
    // Never silently treat another selling unit or an unrecognised scale as a total.
    if (/^\s*(?:per\b|\/|millions?\b|crores?\b|billions?\b)/i.test(remaining)) return false;
    const parts = match[1].split('.');
    const [whole, fraction = ''] = parts;
    const places = !match[2] ? 0 : /^lakh/i.test(match[2]) ? 5 : 3;
    if (parts.length > 2 || fraction.length > places ||
        !/^(?:\d+|\d{1,3}(?:,\d{3})+|\d{1,2}(?:,\d{2})+,\d{3})$/.test(whole)) return false;
    const rupees = Number(whole.replaceAll(',', '') + fraction.padEnd(places, '0'));
    if (!Number.isSafeInteger(rupees) || rupees < 1) return false;
    return {rupees, perPiece:!!piece, rest:(text.slice(0, match.index) + ' ' + remaining).trim()};
  }
  function cleanRequest(text) {
    return text.replace(/^(?:find|show me|i need|i want|buy|please find)\s+/i,'')
      .replace(/\s*(?:including gst|with gst)$/i,'').trim();
  }
  const unitNames = {
    unit:'Units', piece:'Units', pc:'Units', pack:'Packs', box:'Boxes', lot:'Lots',
    carton:'Cartons', crate:'Crates', roll:'Rolls', case:'Cases', drum:'Drums',
    set:'Sets', pair:'Pairs', pail:'Pails', bundle:'Bundles', coil:'Coils'
  };
  function parseCount(text) {
    // Explicit selling units can appear before or after the product description.
    const explicit = [...text.matchAll(/(?:^|\s)([-+]?\d[\d,.]*)\s+(units?|pieces?|pcs|pc|packs?|box(?:es)?|lots?|cartons?|crates?|rolls?|cases?|drums?|sets?|pairs?|pails?|bundles?|coils?)(?=\s|$)/gi)];
    const leading = text.match(/^(?:(?:make it|quantity|qty)\s+)?([-+]?\d[\d,.]*)(?=\s|$)(?!\s+(?:gsm|kg|g|grams?|kilograms?|mm|cm|m|ml|l|litres?|liters?|inch(?:es)?|hp|w|kw|v|volts?|amps?|mah|gb|tb|ply|bar|rpm|tons?|mil)\b)/i);
    if (explicit.length > 1) return false;
    // A quantity prefix and an explicit unit may describe the same number.
    if (explicit.length && leading &&
        explicit[0].index + explicit[0][0].indexOf(explicit[0][1]) !== leading[0].indexOf(leading[1])) return false;
    const match = explicit[0] || leading;
    if (!match) return null;
    if (!/^(?:\d+|\d{1,3}(?:,\d{3})+|\d{1,2}(?:,\d{2})+,\d{3})$/.test(match[1])) return false;
    const qty = Number(match[1].replaceAll(',',''));
    if (!Number.isSafeInteger(qty) || qty < 1 || qty > 1000000) return false;
    const singular = match[2]?.toLowerCase().replace(/boxes$/,'box').replace(/s$/,'');
    return {qty, unit:unitNames[singular] || '', rest:(text.slice(0,match.index) + ' ' +
      text.slice(match.index + match[0].length)).replace(/^(?:make it|quantity|qty)\s*$/i,'').trim()};
  }
  function applyRequest() {
    let text = normalizeRequest(query.value);
    if (/[\u0900-\u097f]/.test(text) || unsupportedNegative(text) || unsupportedSpec(text)) return search();
    const cap = parseBudget(text);
    if (cap === false) return search();
    text = cleanRequest(cap ? cap.rest : text);
    const count = parseCount(text);
    if (count === false) return search();
    if (cap) {
      budget.value = cap.rupees;
      budgetKind.value = cap.perPiece ? 'piece' : 'total';
    }
    if (count) {
      amount.value = count.qty;
      if (count.unit) sellingUnit.value = count.unit;
      text = count.rest;
    }
    if (text) {
      if (text !== previous) selectedCategory = null;
      previous = text;
    }
    query.value = previous;
    summary.textContent = previous ?
      'Looking for ' + previous + ' · ' + (amount.value || 'minimum') + ' ' + (sellingUnit.value || 'per listing') + ' · ' +
      (budget.value ? 'up to ₹' + Number(budget.value).toLocaleString('en-IN') + (budgetKind.value === 'piece' ? ' per piece' : ' total') : 'no budget cap') +
      '. Check sizes and colours with the seller.' : 'Add a product name to continue.';
    search();
  }
  find('[data-apply]').onclick = applyRequest;
  query.onkeydown = event => {
    if (event.key === 'Enter' && !event.isComposing) { event.preventDefault(); applyRequest(); }
  };
  find('[data-reset]').onclick = () => {
    strict.checked = false;
    selectedCategory = null;
    previous = query.value = required.value = amount.value = budget.value = sellingUnit.value = '';
    budgetKind.value = 'total';
    summary.textContent = hint;
    search();
    query.focus();
  };
  dialog.addEventListener('input', () => { summary.textContent = hint; });
  strict.onchange = amount.oninput = budget.oninput = required.oninput = query.oninput = scope.onchange = sellingUnit.onchange = budgetKind.onchange = search;
  find('.pb-ai-head button').onclick = () => dialog.close();
  dialog.onkeydown = event => {
    if (event.key === 'Escape') { event.preventDefault(); dialog.close(); }
  };
  dialog.onclose = stop;
  let loading;
  async function loadCatalog() {
    if (snapshot) return;
    if (!loading) loading = (async () => {
      const response = await fetch(new URL('catalog/view/javascript/pb-assist.json?v=2',document.baseURI),{signal:AbortSignal.timeout(12000)});
      if (!response.ok) throw Error();
      const rows = await response.json();
      if (!Array.isArray(rows) || !rows.every(row=>Array.isArray(row) && row.length===10)) throw Error();
      index = buildIndex(rows);
      catalog = snapshot = rows;
      check.disabled = false;
    })().finally(() => { loading = null; });
    await loading;
  }
  const productHeading = document.querySelector('.pb-pdp-title');
  const header = productHeading || document.querySelector('.pb-cathead-card');
  const productId = Number(document.querySelector('#input-product-id')?.value || canonical.get('product_id'));
  if (header && (productHeading ? productId : category)) {
    const panel = document.createElement('details');
    panel.dataset.suggestions = '';
    panel.style.cssText = 'margin:12px 0;padding:12px 16px;background:#eff5ff;border-radius:12px;overflow-wrap:anywhere;color:#112c50';
    panel.innerHTML = `
      <summary style="cursor:pointer;font-weight:600">${productHeading ? 'Explore related products' : 'Find low minimum orders in this category'}</summary>
      <small>Estimates include GST and fees. Shipping is extra.</small>
      <button type="button" data-refresh-pools disabled class="btn btn-sm btn-link">Check live pools</button>
      <small data-pool-status style="display:block" aria-live="polite"></small>
      <label style="display:block;margin:8px 0">Product terms
        <input type="text" class="form-control" maxlength="80" placeholder="Optional, e.g. cotton">
      </label>
      <div aria-live="polite"></div>
      <button type="button" class="btn btn-outline-primary btn-sm">Review saved offers</button>`;
    header.after(panel);
    const filter = panel.querySelector('input'), output = panel.querySelector('div');
    const review = panel.querySelector('button:last-child');
    const refresh = panel.querySelector('[data-refresh-pools]');
    refresh.onclick = () => check.click();
    notifyPanel = suggest;
    review.onclick = async () => {
      await inputs[0].nextElementSibling.onclick();
      shelf.open = true;
      shelf.querySelector('summary').focus();
    };
    function suggest() {
      if (!snapshot) return;
      refresh.disabled = check.disabled;
      panel.querySelector('[data-pool-status]').textContent = source.textContent;
      if (liveRequested && (check.disabled || !catalog.length)) {
        output.textContent = check.disabled ? '' : 'Refresh to see current offers. Sample recommendations are hidden.';
        return;
      }
      const base = productHeading && snapshot.find(row => row[0] === productId);
      if (productHeading && !base) { output.textContent = 'This listing is outside the sample catalog.'; return; }
      const text = normalizeRequest(filter.value);
      const terms = words(text);
      if (text && (!terms.length || /[\u0900-\u097f]/.test(text))) {
        output.textContent = 'Try a product term in English.';
        return;
      }
      const baseUnit = base && (catalog.find(row => row[0] === productId) || base)[3];
      const reference = base ? words(base[1]) : [];
      const options = [];
      for (const [id,title,sku,unit,min,parent,leaf,price,tax,available] of catalog) {
        if (min < 1 || min > available || price <= 0) continue;
        if (base ? id === productId || leaf !== base[6] || unit !== baseUnit : category !== parent && category !== leaf) continue;
        const tokens = words(title);
        if (!terms.every(term => tokens.includes(term))) continue;
        const shared = reference.filter(term => tokens.includes(term));
        if (base && !shared.length) continue;
        options.push({id,title,unit,min,shared,total:priceFor(min,price,tax).total});
      }
      options.sort((a,b) => b.shared.length-a.shared.length || a.total-b.total || a.id-b.id);
      output.textContent = !options.length ? 'No matching offers here. Try fewer terms or browse the catalog.' :
        base ? 'Related by title and subcategory. Check specifications.' : 'Lowest estimated starting totals across different order sizes.';
      for (const {id,title,unit,min,shared,total} of options.slice(0,3)) {
        const card = document.createElement('div');
        card.style.cssText = 'padding:10px 0;border-top:1px solid #ccdaef';
        const detail = document.createElement('div');
        detail.textContent = min + ' ' + unit + ' · ₹' + total.toLocaleString('en-IN') +
          (base ? ' · Shared terms: ' + shared.join(', ') : '');
        const save = document.createElement('button');
        save.type = 'button';
        save.className = 'btn btn-sm btn-link';
        save.textContent = picks.has(id) ? 'Already saved' : 'Save minimum order';
        save.onclick = () => {
          if (picks.has(id)) { save.textContent = 'Already saved'; return; }
          if (picks.size >= 5) { save.textContent = 'Remove a saved offer first'; return; }
          picks.set(id,min);
          persist('Saved minimum order.');
          save.textContent = 'Saved';
        };
        card.append(link('product/product',{product_id:id},title),detail,save);
        output.append(card);
      }
    }
    dialog.addEventListener('close',suggest);
    filter.oninput = suggest;
    panel.ontoggle = async () => {
      if (!panel.open) return;
      output.textContent = 'Loading offers…';
      try { await loadCatalog(); suggest(); }
      catch { output.textContent = 'Offers unavailable. Close and reopen to retry.'; }
    };
  }
  for (const input of inputs) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'pb-ai-open';
    button.textContent = '✦ AI';
    button.setAttribute('aria-label','Find products with AI');
    input.after(button);
    button.onclick = async () => {
      query.value = (input.value || document.querySelector('.pb-pdp-title')?.textContent.trim() || '').slice(0,160);
      strict.checked = false;
      selectedCategory = null;
      previous = '';
      summary.textContent = hint;
      amount.value = budget.value = required.value = sellingUnit.value = '';
      budgetKind.value = 'total';
      dialog.showModal();
      query.focus();
      if (!catalog) {
        status.textContent = 'Loading catalog…';
        try {
          await loadCatalog();
        } catch { status.textContent = 'Catalog unavailable. Close and retry or use standard search.'; return; }
      }
      refreshSaved();
      scope.checked = !!category && catalog.some(row => row.slice(5,7).includes(category));
      scope.parentElement.hidden = !scope.checked;
      if (input.value) applyRequest(); else search();
    };
  }
})();

(() => {
  if (typeof document === 'undefined') return;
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
