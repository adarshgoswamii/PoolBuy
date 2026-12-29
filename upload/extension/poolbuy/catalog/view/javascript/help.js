// PoolBuy help uses nearest-neighbour classification over reviewed examples.
// Only the question is processed. No account lookups, model downloads or chat history.
(() => {
  'use strict';
  const script = document.currentScript;
  const admin = script.dataset.workspace === 'console';
  if (!window.HTMLDialogElement || !HTMLDialogElement.prototype.showModal || document.getElementById('pb-help')) return;

  const topics = [];
  function topic(group, title, examples, answer, route, label) {
    topics.push({group, title, examples: [title, ...examples.split('|')], answer, route, label});
  }

  if (admin) {
    topic('Console', 'Where do I review sellers?', 'seller approval|verify supplier|approve vendor|pending applications',
      'Open Sellers in the management menu. Check the application and supporting information before changing approval status. This assistant cannot approve accounts.');
    topic('Console', 'How do I review settlements?', 'payments|seller payout|reconcile revenue|paid transaction',
      'Open Payments & Settlements. Compare the transaction and settlement records before taking action. Use fictional payments in the demo.');
    topic('Console', 'What does the lifecycle action do?', 'run lifecycle|automation|scheduled tasks|pool expiry',
      'It processes pool state changes. Check the target environment, deadlines and current pool status first. Opening help never runs this action.');
    topic('Console', 'Where are the gateway settings?', 'configure payments|gateway keys|payment provider|test mode',
      'Use the payments section of the settings form. Keep the demo in test mode. Never paste provider credentials or tokens into help.');
    topic('Console', 'How do I moderate reviews?', 'review moderation|customer feedback|reported review',
      'Open Reviews from the management menu and inspect the relevant entry before making a moderation decision.');
  } else {
    topic('Buyer', 'How do I join a pool?', 'group buying|buy together|reserve units|place group order|पूल में कैसे जुड़ें|join buying group',
      'Open a pool in Marketplace. Check its closing time, available units and price tiers. Choose your quantity and review the commitment before confirming.', 'extension/poolbuy/pool', 'Browse pools');
    topic('Buyer', 'What is MOQ?', 'minimum order quantity|minimum units|threshold|pool does not fill|target missed|न्यूनतम मात्रा',
      'MOQ means minimum order quantity. Buyers combine commitments to reach that target. If a pool closes below the minimum, check Not fulfilled in your pool history.', 'extension/poolbuy/account', 'My pools');
    topic('Buyer', 'Can I withdraw a commitment?', 'cancel reservation|leave buying group|cancel my pool|withdraw units|रद्द करना|cancel order',
      'You can withdraw a commitment while the pool is still filling. Open your pool history and look for the withdrawal action. For a completed order, contact support instead.', 'extension/poolbuy/account', 'My pools');
    topic('Buyer', 'How do I request a quote?', 'quotation|request pricing|rfq|bulk quote|get supplier prices|कोटेशन',
      'Open the quotation form, describe the product, quantity and delivery needs, then review the details. Use fictional contact details in the demo.', 'common/home#pb-rfq-card', 'Request a quote');
    topic('Buyer', 'Where are my quotations?', 'track rfq|quote history|view my quotes|find submitted quotation',
      'Sign in and open My RFQs. If you received a private tracking link, keep it confidential. Never paste it into help.', 'extension/poolbuy/rfq', 'My RFQs');
    topic('Buyer', 'How do I track an order?', 'where is my order|shipping|delivery status|order history|ऑर्डर कहाँ है|mera order kahan hai',
      'Sign in to the purchasing account and open the order details for the latest recorded status. A pool commitment may still be in My pools before an order is created.', 'account/order', 'Order history');
    topic('Buyer', 'How do I compare offers?', 'compare prices|compare suppliers|ai sourcing|find best deal|best price',
      'Open Features and choose Compare offers with AI. Filter listings before comparing. Check the quantity, freight and taxes separately. A suggestion does not reserve stock.', 'extension/poolbuy/pool', 'Browse offers');
    topic('Buyer', 'How do nearby groups work?', 'local demand|nearby buyers|neighbourhood|local groups',
      'Choose an area, product and buying window. The demo counts participating sessions. When enough buyers join, review the prefilled quotation request before submitting.', 'extension/poolbuy/nearby', 'Nearby groups');
    topic('Seller', 'How do I become a seller?', 'seller registration|start selling|apply as supplier|seller approval|register vendor|विक्रेता',
      'Sign in and open Seller Hub. Complete the seller application if prompted. Registration and approval are separate steps.', 'extension/poolbuy/seller', 'Seller Hub');
    topic('Seller', 'How do I list a product?', 'add product|edit inventory|stock|update listing|change price|product description',
      'Open Products in Seller Hub. Add or edit the listing, check its price, stock and description, then run Review listing before saving.', 'extension/poolbuy/seller_product', 'Manage products');
    topic('Seller', 'How do I start a pool?', 'create pool|new campaign|launch offer|seller pool',
      'In Seller Hub, choose Create New Pool. Check the product, minimum quantity, pricing and closing time before saving.', 'extension/poolbuy/seller', 'Seller Hub');
    topic('Seller', 'Where are my seller orders?', 'fulfil orders|orders received|seller shipments|incoming orders',
      'Choose Orders in Seller Hub to see orders associated with your seller account. Your personal purchases are separate.', 'extension/poolbuy/seller_order', 'Seller orders');
    topic('Seller', 'How do I check payouts?', 'settlements|commission|net payable|seller earnings|fees',
      'Find Settlements on the Seller Hub pools screen. Compare gross amounts, platform fees and net payable. Demo entries do not represent transfers.', 'extension/poolbuy/seller', 'Seller Hub');
    topic('Seller', 'Can I draft a supplier reply?', 'reply to enquiry|respond to buyer|draft message',
      'Open the product editor and expand Draft a supplier reply. Enter the requested quantity and confirmed terms. Check the draft yourself. It is never sent automatically.', 'extension/poolbuy/seller_product', 'Manage products');
    topic('General', 'How do I reset my password?', 'forgot password|cannot log in|sign in problem|locked account|पासवर्ड',
      'Use the forgotten password option for the email on your account. Outbound email is disabled in the hosted demo. Never share a password or OTP.', 'account/forgotten', 'Forgotten password');
    topic('General', 'How do I reach support?', 'human agent|customer care|contact support|complaint|refund|return product|सहायता',
      'Use the contact page for issues that need a person. Demo email delivery is disabled. Do not include private payment information.', 'information/contact', 'Contact page');
  }
  topic('General', 'Is this a live store?', 'demo|real money|payment safety|data reset|lost data|database restart',
    'This is a demonstration. Use fictional information only. Payments are simulated and data may reset when the demo restarts.');

  // TF-IDF weights give rare terms more influence. Include word pairs to
  // distinguish similar questions such as requesting and tracking a quote.
  const stop = new Set('a an the to in for with is are my can do i me how what where does on of and please you help want need'.split(' '));
  function features(text) {
    const words = (text.normalize('NFKC').toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) || [])
      .filter(word => !stop.has(word)).map(word => word.replace(/^([a-z]{4,})s$/, '$1'));
    return new Set([...words, ...words.slice(1).map((word, i) => words[i] + ' ' + word)]);
  }
  const samples = topics.flatMap(item => item.examples.map(example => ({item, terms: features(example)})));
  const counts = new Map();
  for (const {terms} of samples) for (const term of terms) counts.set(term, 1 + (counts.get(term) || 0));
  const weight = term => Math.log(1 + samples.length / (counts.get(term) || 1)) ** 2;
  const norm = terms => Math.sqrt([...terms].reduce((n, term) => n + weight(term), 0)) || 1;
  for (const sample of samples) sample.length = norm(sample.terms);
  function classify(question) {
    const query = features(question);
    const length = norm(query);
    const scores = new Map();
    for (const {item, terms, length: size} of samples) {
      let overlap = 0;
      for (const term of terms) if (query.has(term)) overlap += weight(term);
      scores.set(item, Math.max(scores.get(item) || 0, overlap / (length * size)));
    }
    return [...scores].filter(([, score]) => score >= 0.24).sort((a, b) => b[1] - a[1]);
  }

  const host = document.createElement('div');
  host.id = 'pb-help';
  const root = host.attachShadow({mode: 'open'});
  root.innerHTML = `
    <style>
      *{box-sizing:border-box}
      dialog{background:white;color:#173831;border:0;border-radius:18px;padding:0;width:min(440px,94vw);max-height:89vh;max-height:89dvh;box-shadow:0 20px 80px #061d4340;font:15px/1.5 system-ui;text-align:left}
      dialog::backdrop{background:#071d3d70}
      header,form,nav{display:flex;align-items:center;gap:8px}
      header{position:sticky;top:0;justify-content:space-between;padding:14px 18px;background:#163f35;color:white}
      h2,h3,p{margin:0}h2{font-size:19px}h3{font-size:16px}
      main{padding:18px}p{margin:8px 0}small{display:block;color:#52665f;font-size:13px}
      input,button,a{font:inherit;border-radius:10px;padding:10px;min-height:44px}
      button,a{cursor:pointer;color:#175645;background:#edf4ee;border:0;font-weight:600;text-align:left}
      input{flex:1;min-width:0;border:1px solid #879ab1;background:white;color:#173831}
      form{margin:10px 0}form button,button[aria-pressed=true]{background:#19604e;color:white}
      :focus-visible{outline:3px solid #de8800;outline-offset:2px}
      nav{flex-wrap:wrap;margin:10px 0}
      section:not(:empty){background:#f0f5ed;border-left:3px solid #aa522d;padding:12px;margin:14px 0}
      a{display:inline-block;padding-left:0;text-decoration:underline}
      ul{list-style:none;margin:0;padding:0}li button{width:100%;background:white;border-bottom:1px solid #dae4f3;border-radius:0;padding:12px 0}
      header button{background:#ffffff21;color:white}
    </style>
    <dialog aria-labelledby="title">
      <header><h2 id="title">PoolBuy AI · Help</h2><button type="button" aria-label="Close help">Close</button></header>
      <main>
        <label for="question">What can we help you with?</label>
        <form autocomplete="off">
          <input id="question" placeholder="Ask a question" maxlength="240" required spellcheck="false" aria-describedby="privacy">
          <button>Ask</button>
        </form>
        <small id="privacy">Matches FAQs on this device. No account access. Leave out personal details, passwords and codes.</small>
        <section tabindex="-1" role="status" aria-live="polite" aria-atomic="true"></section>
        <h3>Frequently asked questions</h3>
        <nav aria-label="FAQ topics"></nav>
        <ul></ul>
      </main>
    </dialog>`;
  document.body.append(host);
  if (admin) document.querySelectorAll("[data-pb-help-open]").forEach(button => { button.hidden = false; });
  const find = selector => root.querySelector(selector);
  const dialog = find('dialog');
  const input = find('input');
  const result = find('section');
  const list = find('ul');
  function add(parent, tag, text, action) {
    const node = document.createElement(tag);
    node.textContent = text;
    if (action) node.addEventListener('click', action);
    parent.append(node);
    return node;
  }
  function link(route, label) {
    const anchor = add(result, 'a', label);
    anchor.href = 'index.php?route=' + route;
  }
  function show(item) {
    result.replaceChildren();
    add(result, 'h3', item.title);
    add(result, 'p', item.answer);
    if (item.route) link(item.route, item.label);
    result.focus({preventScroll: true});
    dialog.scrollTop = 0;
  }
  function group(name) {
    for (const button of find('nav').children) button.setAttribute('aria-pressed', String(button.textContent === name));
    list.replaceChildren();
    result.replaceChildren();
    for (const item of topics.filter(t => t.group === name)) {
      add(add(list, 'li', ''), 'button', item.title, () => show(item));
    }
  }
  for (const name of new Set(topics.map(item => item.group))) add(find('nav'), 'button', name, () => group(name));
  find('form').addEventListener('submit', event => {
    event.preventDefault();
    const matches = classify(input.value);
    input.value = '';
    result.replaceChildren();
    dialog.scrollTop = 0;
    if (!matches.length) {
      add(result, 'p', 'No close match. Try a shorter question or browse the topics below.');
      if (!admin) link('information/contact', 'Contact support');
    } else if (matches[0][1] < 0.44 || (matches[1] && matches[0][1] - matches[1][1] < 0.10)) {
      add(result, 'p', 'Did you mean one of these questions?');
      for (const [item] of matches.slice(0, 3)) add(result, 'button', item.title, () => show(item));
    } else {
      show(matches[0][0]);
    }
  });
  find('header button').onclick = () => dialog.close();
  dialog.onclose = () => {
    input.value = '';
    result.replaceChildren();
  };
  document.addEventListener('click', event => {
    const opener = event.target.closest('[data-pb-help-open]');
    if (!opener || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    group(admin ? 'Console' : document.querySelector('[data-pb-seller-hub]') ? 'Seller' : 'Buyer');
    dialog.showModal();
    dialog.scrollTop = 0;
    input.focus();
  });
})();
