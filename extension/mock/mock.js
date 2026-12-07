// Behaviour of the MOCK page. Not part of the extension.
(function () {
  const $ = (s, r = document) => r.querySelector(s);
  const getCredits = () => Number(localStorage.getItem('mockCredits') ?? 25);
  const setCredits = (n) => { localStorage.setItem('mockCredits', String(n)); $('#credits').textContent = n; };
  setCredits(getCredits());

  // Contact Buyer Now: spend a credit, add the buyer to the mock Lead Manager, change the card.
  document.addEventListener('click', (e) => {
    const btn = e.target.closest('.cbn');
    if (!btn) return;
    if (getCredits() <= 0) {
      const o = document.createElement('div');
      o.className = 'overlay';
      o.innerHTML = '<div><h3>Insufficient BuyLead credits</h3><p>Please renew your plan to contact more buyers.</p><button>OK</button></div>';
      o.querySelector('button').onclick = () => o.remove();
      document.body.append(o);
      return;
    }
    const card = btn.closest('.bl-card');
    setCredits(getCredits() - 1);
    const list = JSON.parse(localStorage.getItem('mockLeadManager') ?? '[]');
    list.unshift({
      title: card.querySelector('.bl-title').textContent,
      country: card.querySelector('.country')?.textContent ?? '',
      at: new Date().toLocaleString(),
    });
    localStorage.setItem('mockLeadManager', JSON.stringify(list));
    // Simulate a slow response, like the real site.
    btn.disabled = true;
    btn.textContent = 'Please wait…';
    setTimeout(() => {
      const done = document.createElement('div');
      done.className = 'contacted';
      done.textContent = '✔ Buyer details sent to Lead Manager';
      btn.replaceWith(done);
    }, 800);
  });

  const POOL = [
    { t: 'Abiraterone Acetate 250mg Tablets', c: 'USA', cat: ['Anti Cancer Drugs', 'Abiraterone Tablets'], q: '20 Box', i: 'Business Use', ic: ['m', 'e', 'w'] },
    { t: 'Ivermectin 12mg Tablets', c: 'Peru', cat: ['Anthelmintic Drugs', 'Ivermectin Tablets'], q: '500 Strip', i: 'Resale', ic: ['e'] },
    { t: 'Clenbuterol 40mcg', c: 'Germany', cat: ['Bronchodilators', 'Clenbuterol Tablets'], q: '1 Box', i: 'Personal Use', ic: ['m'] },
    { t: 'Collagen Peptides Powder', c: 'Canada', cat: ['Nutraceuticals', 'Collagen Peptides'], q: '100 Kg', i: 'Business Use', ic: ['m', 'e'] },
    { t: 'Letrozole 2.5mg Tablets', c: 'Australia', cat: ['Anti Cancer Drugs', 'Letrozole Tablets'], q: '50 Strip', i: 'Business Use', ic: ['m', 'w'] },
  ];
  const ICONS = { m: ['Mobile Number Available', '📱'], e: ['Email Available', '✉️'], w: ['WhatsApp Available', '💬'] };
  let next = 0;

  function cardHtml(l) {
    const icons = l.ic.map((k) => `<span class="ic" title="${ICONS[k][0]}">${ICONS[k][1]}</span>`).join('');
    return `<div class="bl-left">
        <h2 class="bl-title">${l.t}</h2>
        <div class="bl-meta"><span class="age">0 sec</span><span class="country">${l.c}</span></div>
        <div class="bl-cat"><a>${l.cat[0]}</a> &gt; <a>${l.cat[1]}</a></div>
        <table class="bl-details"><tr><td>Quantity</td><td>: ${l.q}</td></tr><tr><td>I want this for</td><td>: ${l.i}</td></tr></table>
      </div>
      <div class="bl-right">
        <div class="actions"><span>View Similar</span><span>Shortlist</span><span>Hide</span><span>Not Relevant</span></div>
        <div class="buyer"><b>Buyer Details</b> <span class="member">Member since 1 year</span>
          <table><tr><td>Available</td><td>: ${icons}</td></tr></table></div>
        <button class="cbn">Contact Buyer Now</button>
      </div>`;
  }

  const actions = {
    new() {
      const l = POOL[next++ % POOL.length];
      const card = document.createElement('div');
      card.className = 'bl-card';
      card.innerHTML = cardHtml(l);
      $('#leads').prepend(card);
    },
    login() {
      $('#main').innerHTML = '<div class="login-box"><h2>Sign In to IndiaMART</h2><input placeholder="Mobile number" /><input type="password" placeholder="Password" /><button>Sign In</button><a href="buyleads.html">(mock) back to BuyLeads</a></div>';
    },
    verify() {
      const o = document.createElement('div');
      o.className = 'overlay';
      o.innerHTML = '<div><h3>Please verify you are human</h3><div class="g-recaptcha" style="height:60px;background:#eee;margin:12px 0"></div><button>Done</button></div>';
      o.querySelector('button').onclick = () => o.remove();
      document.body.append(o);
    },
    credits0() { setCredits(0); },
    reset() { localStorage.removeItem('mockCredits'); localStorage.removeItem('mockLeadManager'); location.reload(); },
  };
  $('#mock-toolbar').addEventListener('click', (e) => {
    const act = e.target.dataset?.act;
    if (act) actions[act]();
  });
})();
