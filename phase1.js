const phaseState = {
  businesses: [],
  opportunities: [],
  selectedOpportunity: null,
};

if (!document.querySelector('script[src="theme.js"]')) {
  const themeScript = document.createElement('script');
  themeScript.src = 'theme.js';
  document.head.appendChild(themeScript);
}

document.addEventListener('DOMContentLoaded', () => {
  setupPhaseGroups();
  setupDashboard();
  setupBusinessDirectory();
  setupProfile();
  setupOpportunities();
  setupAdmin();
  setupOnboarding();
  setupProductListing();
  setupRfqCreation();
});

function setupPhaseGroups() {
  document.querySelectorAll('[data-phase-group]').forEach((group) => {
    group.addEventListener('click', (event) => {
      const button = event.target.closest('button[data-phase-filter]');
      if (!button) return;
      group.querySelectorAll('button').forEach((item) => item.classList.remove('active'));
      button.classList.add('active');
    });
  });
}

async function getJson(url, options) {
  const response = await fetch(url, options);
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Request failed.');
  return data;
}

function setText(selector, value) {
  const element = document.querySelector(selector);
  if (element) element.textContent = value;
}

async function setupDashboard() {
  const dashboard = document.querySelector('[data-phase-dashboard]');
  if (!dashboard) return;
  try {
    const data = await getJson('/api/dashboard');
    Object.entries(data.stats).forEach(([key, value]) => setText(`[data-stat="${key}"]`, value));
    const opportunityList = document.querySelector('[data-dashboard-opportunities]');
    if (opportunityList) opportunityList.innerHTML = data.opportunities.map(renderOpportunityRow).join('');
    const productList = document.querySelector('[data-dashboard-products]');
    if (productList) productList.innerHTML = data.latestProducts.map(renderProductRow).join('');
  } catch (error) {
    setText('[data-phase-error]', error.message);
  }
}

async function setupBusinessDirectory() {
  const directory = document.querySelector('[data-business-directory]');
  if (!directory) return;
  const search = document.querySelector('[data-business-search]');
  const role = document.querySelector('[data-business-role]');
  const status = document.querySelector('[data-business-status]');
  const render = async () => {
    const params = new URLSearchParams({ q: search?.value || '', role: role?.value || 'all', status: status?.value || 'all' });
    try {
      const data = await getJson(`/api/businesses?${params}`);
      phaseState.businesses = data.items;
      directory.innerHTML = data.items.map(renderBusinessCard).join('') || '<div class="phase-empty">No businesses match those filters.</div>';
    } catch (error) { directory.innerHTML = `<div class="phase-empty">${error.message}</div>`; }
  };
  [search, role, status].forEach((control) => control?.addEventListener('input', render));
  [role, status].forEach((control) => control?.addEventListener('change', render));
  render();
}

async function setupProfile() {
  const profile = document.querySelector('[data-phase-profile]');
  if (!profile) return;
  const businessId = new URLSearchParams(window.location.search).get('business') || profile.dataset.businessId || 'b1';
  const status = document.querySelector('[data-profile-status]');
  const form = document.querySelector('[data-verification-form]');
  try {
    const data = await getJson(`/api/businesses/${businessId}`);
    const business = data.item;
    document.querySelectorAll('[data-profile-field]').forEach((element) => {
      const key = element.dataset.profileField;
      if (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement) element.value = business[key] || '';
      else element.textContent = business[key] || '';
    });
    if (status) { status.textContent = business.verificationStatus; status.className = `phase-status phase-status-${business.verificationStatus}`; }
    const verificationMessage = document.querySelector('[data-phase-success]');
    if (form && ['verified', 'pending'].includes(business.verificationStatus)) {
      form.hidden = true;
      if (verificationMessage) verificationMessage.textContent = business.verificationStatus === 'verified'
        ? 'This company is verified. No further action is needed.'
        : 'Verification is already with Borderless ops. We will update this status after review.';
    } else if (form && business.verificationStatus === 'rejected') {
      const submit = form.querySelector('[type="submit"]');
      if (submit) submit.textContent = 'Resubmit for verification';
    }
    const products = document.querySelector('[data-profile-products]');
    if (products) products.innerHTML = (business.products || []).map(renderProductRow).join('') || '<div class="phase-empty">No products listed yet.</div>';
  } catch (error) { setText('[data-phase-error]', error.message); }
  form?.addEventListener('submit', async (event) => {
    event.preventDefault();
    try {
      const data = await getJson(`/api/businesses/${businessId}/verification`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
      if (status) { status.textContent = data.item.verificationStatus; status.className = 'phase-status phase-status-pending'; }
      form.hidden = true;
      setText('[data-phase-success]', data.message);
    } catch (error) { setText('[data-phase-error]', error.message); }
  });
}

async function setupOpportunities() {
  const board = document.querySelector('[data-opportunity-board]');
  if (!board) return;
  const statusFilter = document.querySelector('[data-opportunity-status]');
  const render = async () => {
    try {
      const data = await getJson('/api/opportunities');
      phaseState.opportunities = statusFilter?.value && statusFilter.value !== 'all' ? data.items.filter((item) => normalizeTradeStatus(item.status) === statusFilter.value) : data.items;
      board.innerHTML = phaseState.opportunities.map(renderOpportunityCard).join('') || '<div class="phase-empty">No opportunities in this stage.</div>';
      board.querySelectorAll('[data-opportunity-id]').forEach((card) => card.addEventListener('click', () => loadOpportunity(card.dataset.opportunityId)));
    } catch (error) { board.innerHTML = `<div class="phase-empty">${error.message}</div>`; }
  };
  statusFilter?.addEventListener('change', render);
  await render();
  const opportunityId = new URLSearchParams(window.location.search).get('opportunity');
  if (opportunityId) await loadOpportunity(opportunityId);
  const form = document.querySelector('[data-message-form]');
  form?.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!phaseState.selectedOpportunity) return;
    const input = form.querySelector('input');
    if (!input.value.trim()) return;
    try { await getJson(`/api/opportunities/${phaseState.selectedOpportunity.id}/messages`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: input.value }) }); input.value = ''; await loadOpportunity(phaseState.selectedOpportunity.id); }
    catch (error) { setText('[data-phase-error]', error.message); }
  });
}

async function loadOpportunity(id) {
  try {
    const data = await getJson(`/api/opportunities/${id}`);
    phaseState.selectedOpportunity = data.item;
    const detail = document.querySelector('[data-opportunity-detail]');
    if (!detail) return;
    const stages = [
      { id: 'quote_accepted', label: 'Quote accepted' },
      { id: 'contracting', label: 'Contract & terms' },
      { id: 'inspection', label: 'Inspection' },
      { id: 'cargo_ready', label: 'Cargo ready' },
      { id: 'in_transit', label: 'In transit' },
      { id: 'arrived', label: 'At destination' },
      { id: 'delivered', label: 'Delivered' },
      { id: 'settled', label: 'Settled' },
    ];
    const statusLabels = {
      quote_accepted: 'Quote accepted', contracting: 'Contract and terms', inspection: 'Inspection',
      cargo_ready: 'Cargo ready', in_transit: 'In transit', arrived: 'At destination', delivered: 'Delivered',
      settled: 'Settled', matching: 'Back to matching', cancelled: 'Cancelled',
    };
    const legacyStatuses = { matched: 'quote_accepted', rfq: 'quote_accepted', qualified: 'contracting', shipped: 'in_transit', sourcing: 'matching', closed: 'cancelled' };
    const tradeStatus = legacyStatuses[data.item.status] || data.item.status;
    const statuses = [...stages.map((stage) => stage.id), 'matching', 'cancelled'];
    const milestones = data.item.milestones || [];
    const services = data.item.services || [];
    const activeIndex = stages.findIndex((stage) => stage.id === tradeStatus);
    const stageBar = stages.map((stage, index) => `<li class="phase-stage-step ${index < activeIndex ? 'is-complete' : ''} ${index === activeIndex ? 'is-current' : ''}"><span>${String(index + 1).padStart(2, '0')}</span><strong>${escapePhaseHtml(stage.label)}</strong></li>`).join('');
    const serviceStatusOptions = (selected) => [
      ['not_requested', 'Not requested'], ['requested', 'Requested'], ['quoted', 'Partner quoted'], ['accepted', 'Accepted'], ['delivered', 'Delivered'],
    ].map(([value, label]) => `<option value="${value}" ${selected === value ? 'selected' : ''}>${label}</option>`).join('');
    const eventRows = (data.item.events || []).slice().reverse().slice(0, 12).map((entry) => `<li><strong>${escapePhaseHtml(entry.actor || 'Borderless ops')}</strong><span>${escapePhaseHtml(entry.note || entry.type)}</span><time>${escapePhaseHtml(entry.at ? new Date(entry.at).toLocaleString() : 'Just now')}</time></li>`).join('');
    detail.innerHTML = `
      <div class="phase-detail-kicker">Trade ${escapePhaseHtml(data.item.id.toUpperCase())} · shared tracker</div>
      <h2>${escapePhaseHtml(data.item.title)}</h2>
      <div class="phase-detail-meta"><span class="phase-status phase-status-${escapePhaseHtml(tradeStatus)}">${escapePhaseHtml(statusLabels[tradeStatus] || tradeStatus)}</span><strong>${escapePhaseHtml(data.item.value)}</strong></div>
      <p>${escapePhaseHtml(data.item.buyer?.name || 'Buyer')} · ${escapePhaseHtml(data.item.supplier?.name || 'Verified exporter')} · ${escapePhaseHtml(data.item.rfq?.locationLabel || '')}</p>
      ${data.item.quote ? `<div class="phase-trade-quote-summary"><span>Accepted offer</span><strong>${escapePhaseHtml(data.item.quote.currency)} ${Number(data.item.quote.price).toLocaleString()} / MT · ${Number(data.item.quote.qty).toLocaleString()} MT</strong><small>${escapePhaseHtml(data.item.quote.incoterm)} · Ready ${escapePhaseHtml(data.item.quote.readyDate || data.item.quote.leadTime || 'date pending')}</small></div>` : ''}
      <section class="phase-stage-panel"><div class="phase-section-heading"><h3>Trade progress</h3><span>${activeIndex >= 0 ? `${activeIndex + 1} of ${stages.length}` : escapePhaseHtml(statusLabels[tradeStatus] || tradeStatus)}</span></div><ol class="phase-stage-bar">${stageBar}</ol><p class="phase-next-actor"><strong>Next action</strong>${escapePhaseHtml(data.item.nextAction || 'Borderless ops will update the next step.')}</p></section>
      <form class="phase-trade-stage-form" data-trade-stage-form><label>Ops stage<select data-opportunity-status-edit>${statuses.map((status) => `<option value="${status}" ${tradeStatus === status ? 'selected' : ''}>${escapePhaseHtml(statusLabels[status] || status)}</option>`).join('')}</select></label><label>Change reason<input name="reason" placeholder="Required for a return or cancellation" /></label><button class="phase-button phase-button-secondary" type="submit">Record stage</button></form>
      <form class="phase-trade-execution" data-trade-execution-form>
        <section class="phase-trade-section"><h3>Stage evidence</h3>${milestones.map((milestone) => `<label class="phase-trade-row"><span><strong>${escapePhaseHtml(milestone.label)}</strong><small>${escapePhaseHtml(milestone.owner || 'Trade participants')}</small></span><select data-milestone-id="${escapePhaseHtml(milestone.id)}"><option value="pending" ${milestone.status === 'pending' ? 'selected' : ''}>Pending</option><option value="in_progress" ${milestone.status === 'in_progress' ? 'selected' : ''}>In progress</option><option value="complete" ${milestone.status === 'complete' ? 'selected' : ''}>Complete</option></select></label>`).join('')}<label class="phase-quality-result">Inspection result<select data-quality-result><option value="pending" ${data.item.qualityResult === 'passed' || data.item.qualityResult === 'failed' ? '' : 'selected'}>Pending</option><option value="passed" ${data.item.qualityResult === 'passed' ? 'selected' : ''}>Passed</option><option value="failed" ${data.item.qualityResult === 'failed' ? 'selected' : ''}>Failed · return to matching</option></select></label><label class="phase-quality-note">Inspection note<textarea data-quality-note placeholder="Record lab findings; required for a failed result"></textarea></label></section>
        <section class="phase-trade-section"><div class="phase-section-heading"><h3>Partner services</h3><span>Partner-delivered · no Borderless-held funds</span></div>${services.map((service, index) => `<div class="phase-trade-service"><div class="phase-service-title"><strong>${escapePhaseHtml(service.name)}</strong><small>${escapePhaseHtml(service.requestedBy ? `Requested by ${service.requestedBy}` : service.type === 'payment' ? 'Licensed partner referral only' : 'Requested by either trade party')}</small></div><select data-service-status="${index}" aria-label="${escapePhaseHtml(service.name)} status">${serviceStatusOptions(service.status)}</select><input data-service-provider="${index}" value="${escapePhaseHtml(service.provider || '')}" placeholder="Partner / provider" aria-label="${escapePhaseHtml(service.name)} partner" /><input data-service-quote="${index}" value="${escapePhaseHtml(service.partnerQuote || '')}" placeholder="Partner quote / terms" aria-label="${escapePhaseHtml(service.name)} partner quote" /><input data-service-fee="${index}" value="${escapePhaseHtml(service.feeEarned || '')}" placeholder="Borderless fee earned" aria-label="${escapePhaseHtml(service.name)} Borderless fee earned" /></div>`).join('')}</section>
        <button class="phase-button phase-button-primary" type="submit">Save trade updates</button>
      </form>
      <section class="phase-trade-section phase-trade-history"><h3>Trade record</h3><ol>${eventRows || '<li><span>No updates recorded yet.</span></li>'}</ol></section>
      <div class="phase-message-list">${(data.item.messages || []).map((message) => `<div><strong>${escapePhaseHtml(message.from)}</strong><p>${escapePhaseHtml(message.text)}</p><small>${escapePhaseHtml(message.time)}</small></div>`).join('') || '<div class="phase-empty">No messages yet. Start the conversation.</div>'}</div>
      <form class="phase-message-form" data-message-form><input placeholder="Add a trade update or note" aria-label="Trade update or note" /><button type="submit">Add update</button></form>`;
    detail.querySelector('[data-trade-stage-form]')?.addEventListener('submit', async (event) => {
      event.preventDefault();
      const form = event.currentTarget;
      const submit = form.querySelector('[type="submit"]');
      submit.disabled = true;
      try {
        await getJson(`/api/opportunities/${id}/status`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status: form.querySelector('[data-opportunity-status-edit]').value, reason: form.querySelector('[name="reason"]').value }) });
        await loadOpportunity(id);
      } catch (error) { setText('[data-phase-error]', error.message); submit.disabled = false; }
    });
    detail.querySelector('[data-trade-execution-form]')?.addEventListener('submit', async (event) => {
      event.preventDefault();
      const form = event.currentTarget;
      const execution = {
        milestones: Array.from(form.querySelectorAll('[data-milestone-id]'), (select) => ({ id: select.dataset.milestoneId, status: select.value })),
        services: services.map((service, index) => ({
          name: service.name,
          status: form.querySelector(`[data-service-status="${index}"]`).value,
          provider: form.querySelector(`[data-service-provider="${index}"]`).value,
          partnerQuote: form.querySelector(`[data-service-quote="${index}"]`).value,
          feeEarned: form.querySelector(`[data-service-fee="${index}"]`).value,
          requestedBy: service.requestedBy || '',
        })),
        qualityResult: form.querySelector('[data-quality-result]').value,
        qualityNote: form.querySelector('[data-quality-note]').value,
      };
      try {
        await getJson(`/api/opportunities/${id}/execution`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(execution) });
        await loadOpportunity(id);
      } catch (error) { setText('[data-phase-error]', error.message); }
    });
    detail.querySelector('[data-message-form]')?.addEventListener('submit', async (event) => {
      event.preventDefault();
      const input = event.currentTarget.querySelector('input');
      if (!input.value.trim()) return;
      await getJson(`/api/opportunities/${id}/messages`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: input.value }) });
      await loadOpportunity(id);
    });
  } catch (error) { setText('[data-phase-error]', error.message); }
}

function escapePhaseHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[character]);
}

async function setupAdmin() {
  const admin = document.querySelector('[data-phase-admin]');
  if (!admin) return;
  const heading = admin.querySelector('.phase-page-heading');
  if (heading) {
    const kicker = heading.querySelector('.phase-kicker');
    const title = heading.querySelector('h1');
    const description = heading.querySelector('p:not(.phase-kicker)');
    if (kicker) kicker.textContent = 'Borderless operations';
    if (title) title.textContent = 'Run the first trades by hand. Record every step.';
    if (description) description.textContent = 'Review real buyer demand, verify counterparties, manually match exporters, and keep each accepted trade moving.';
  }
  const watchGrid = admin.querySelector('.phase-watch-grid');
  if (watchGrid) watchGrid.innerHTML = '<div><strong>Buyer requests verified</strong><span>Real demand entering the funnel</span></div><div><strong>Quotes per request</strong><span>Supplier response and choice</span></div><div><strong>Time to accepted quote</strong><span>Where manual operations slow down</span></div><div><strong>Trades and tonnes shipped</strong><span>Proof of completed execution</span></div><div><strong>Partner services per trade</strong><span>Adoption across the service pillars</span></div><div><strong>Repeat buyers</strong><span>Trust earned through delivery</span></div>';
  const watchHeading = admin.querySelector('.phase-content-grid .phase-panel-wide .phase-panel-heading h2');
  if (watchHeading) watchHeading.textContent = 'Trade success measures';
  const render = async () => {
    try {
      const data = await getJson('/api/admin/overview');
      Object.entries(data.stats).forEach(([key, value]) => setText(`[data-admin-stat="${key}"]`, value));
      const statLabels = [
        ['underReview', 'Requests to review', 'buyer demand'],
        ['awaitingMatch', 'Ready to match', 'ops action'],
        ['verified', 'Verified exporters', 'eligible to quote'],
        ['opportunities', 'Active trades', 'accepted quotes'],
        ['rfqs', 'Open requests', 'review to quotes'],
      ];
      admin.querySelectorAll('.phase-admin-stats article').forEach((card, index) => {
        const [key, label, caption] = statLabels[index] || [];
        if (!key) return;
        card.querySelector('span').textContent = label;
        card.querySelector('strong').textContent = data.stats[key] ?? 0;
        card.querySelector('small').textContent = caption;
      });
      let rfqQueue = document.querySelector('[data-admin-rfq-queue]');
      if (!rfqQueue) {
        const panel = document.createElement('section');
        panel.className = 'phase-panel phase-rfq-operations';
        panel.id = 'request-queue';
        panel.innerHTML = '<div class="phase-panel-heading"><div><p class="phase-kicker">Buyer demand</p><h2>Request review and matching</h2></div><span class="phase-panel-caption">Approve serious requests, then record why each verified exporter is selected.</span></div><div class="phase-queue" data-admin-rfq-queue></div>';
        admin.querySelector('.phase-admin-stats')?.insertAdjacentElement('afterend', panel);
        rfqQueue = panel.querySelector('[data-admin-rfq-queue]');
      }
      if (rfqQueue) {
        const suppliers = data.verifiedSuppliers || [];
        rfqQueue.innerHTML = (data.requestQueue || []).map((request) => {
          const commercialTerms = `${Number(request.qty).toLocaleString()} MT · ${escapePhaseHtml(request.locationLabel || '')} · ${escapePhaseHtml(request.incoterm || 'Terms pending')} · ${escapePhaseHtml(request.currency || 'USD')} ${Number(request.targetPrice || 0).toLocaleString()} / MT`;
          let action = '';
          if (request.status === 'under_review') {
            action = `<form class="phase-rfq-review-form" data-rfq-review="${escapePhaseHtml(request.id)}"><label>Free price benchmark (optional)<div class="phase-benchmark-inputs"><input name="priceBenchmark" type="number" min="0.01" step="0.01" placeholder="Price / MT"><select name="benchmarkCurrency" aria-label="Benchmark currency"><option value="${escapePhaseHtml(request.currency || 'USD')}">${escapePhaseHtml(request.currency || 'USD')}</option><option value="USD">USD</option><option value="EUR">EUR</option><option value="AED">AED</option><option value="NGN">NGN</option></select></div></label><label>Benchmark source<input name="benchmarkSource" value="${escapePhaseHtml(request.priceBenchmark?.source || 'Public data')}" placeholder="Public data source"></label><label>Review note<textarea name="note" placeholder="Why is this request ready, or what must the buyer clarify?"></textarea></label><div class="phase-queue-actions"><button class="phase-button phase-button-primary" type="submit" name="decision" value="approve">Approve for matching</button><button class="phase-button phase-button-muted" type="submit" name="decision" value="reject">Return to buyer</button></div></form>`;
          } else if (request.status === 'awaiting_match') {
            action = `<form class="phase-rfq-match-form" data-rfq-match="${escapePhaseHtml(request.id)}"><fieldset><legend>Select verified exporters (1–5)</legend><div class="phase-match-options">${suppliers.map((supplier) => `<label><input type="checkbox" name="supplierIds" value="${escapePhaseHtml(supplier.id)}"><span><strong>${escapePhaseHtml(supplier.name)}</strong><small>${escapePhaseHtml(supplier.country)} · ${escapePhaseHtml((supplier.categories || []).join(', '))}</small></span></label>`).join('')}</div></fieldset><label>Reason for selection<textarea name="reason" required placeholder="Record capacity, product fit, route, or verification evidence"></textarea></label><button class="phase-button phase-button-primary" type="submit">Match and publish request</button></form>`;
          } else {
            const matchedNames = (request.matchedSuppliers || []).map((entry) => entry.business?.name || entry.name).join(', ');
            action = `<div class="phase-rfq-match-summary"><strong>${(request.quotes || []).length} quote${(request.quotes || []).length === 1 ? '' : 's'} received</strong><span>Matched: ${escapePhaseHtml(matchedNames || 'No supplier recorded')}</span><a href="rfqs.html">Open buyer request board</a></div>`;
          }
          return `<article class="phase-rfq-ops-item"><div class="phase-rfq-ops-summary"><div><div class="phase-card-top"><strong>${escapePhaseHtml(request.title)}</strong><span class="phase-status phase-status-${escapePhaseHtml(request.status)}">${escapePhaseHtml(request.status.replaceAll('_', ' '))}</span></div><p>${commercialTerms}</p><p>${escapePhaseHtml(request.description || '')}</p><small>${escapePhaseHtml(request.buyer?.name || request.buyerName || 'Buyer')} · ${escapePhaseHtml(request.id)}${request.destinationPort ? ` · ${escapePhaseHtml(request.destinationPort)}` : ''}${request.packaging ? ` · ${escapePhaseHtml(request.packaging)}` : ''}</small></div></div>${action}</article>`;
        }).join('') || '<div class="phase-empty">No buyer requests need operations attention.</div>';
        rfqQueue.querySelectorAll('[data-rfq-review]').forEach((form) => form.addEventListener('submit', async (event) => {
          event.preventDefault();
          const button = event.submitter;
          button.disabled = true;
          try {
            await getJson(`/api/admin/rfqs/${encodeURIComponent(form.dataset.rfqReview)}/review`, {
              method: 'POST', headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ ...Object.fromEntries(new FormData(form).entries()), decision: button.value }),
            });
            await render();
          } catch (error) { setText('[data-phase-error]', error.message); button.disabled = false; }
        }));
        rfqQueue.querySelectorAll('[data-rfq-match]').forEach((form) => form.addEventListener('submit', async (event) => {
          event.preventDefault();
          const button = form.querySelector('[type="submit"]');
          const supplierIds = Array.from(form.querySelectorAll('[name="supplierIds"]:checked'), (input) => input.value);
          button.disabled = true;
          try {
            await getJson(`/api/admin/rfqs/${encodeURIComponent(form.dataset.rfqMatch)}/match`, {
              method: 'POST', headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ supplierIds, reason: new FormData(form).get('reason') }),
            });
            await render();
          } catch (error) { setText('[data-phase-error]', error.message); button.disabled = false; }
        }));
      }
      const researchQueue = document.querySelector('[data-admin-research-queue]');
      if (researchQueue) {
        let researchFilter = researchQueue.closest('.phase-panel')?.querySelector('[data-admin-research-filter]');
        if (!researchFilter) {
          researchFilter = document.createElement('select');
          researchFilter.className = 'phase-research-queue-filter';
          researchFilter.dataset.adminResearchFilter = '';
          researchFilter.setAttribute('aria-label', 'Filter research queue');
          researchFilter.innerHTML = '<option value="all">All active requests</option><option value="researching">Researching</option><option value="review">Ready for review</option>';
          researchQueue.closest('.phase-panel-heading')?.appendChild(researchFilter);
        }
        if (!researchFilter.dataset.bound) {
          researchFilter.addEventListener('change', () => render());
          researchFilter.dataset.bound = 'true';
        }
        const businessesData = await getJson('/api/businesses');
        const visibleRequests = (data.researchQueue || []).filter((request) => researchFilter.value === 'all' || request.status === researchFilter.value);
        researchQueue.innerHTML = visibleRequests.map((request) => `<article class="phase-research-queue-item">
          <div class="phase-research-queue-summary"><div><strong>${escapePhaseHtml(request.product)} in ${escapePhaseHtml(request.market)}</strong><p>${request.type === 'buyers' ? 'Find buyers' : 'Find suppliers'}${request.origin ? ` · Origin: ${escapePhaseHtml(request.origin)}` : ''}${request.hsCode ? ` · HS ${escapePhaseHtml(request.hsCode)}` : ''}</p><small>${escapePhaseHtml(request.id)} · ${escapePhaseHtml(request.requester?.name || 'Member')} · Due ${new Date(request.expectedResponseAt).toLocaleDateString()}</small></div><span class="research-status research-status-${escapePhaseHtml(request.status)}">${escapePhaseHtml(request.status)}</span></div>
          <form class="phase-research-review-form" data-review-research="${escapePhaseHtml(request.id)}"><label>Assigned to<input name="assignedTo" value="${escapePhaseHtml(request.assignedTo || 'Borderless research team')}" /></label><label>Stage<select name="status"><option value="researching" ${request.status === 'researching' ? 'selected' : ''}>Researching</option><option value="review" ${request.status === 'review' ? 'selected' : ''}>Ready for review</option></select></label><label class="phase-research-note-field">Internal note<textarea name="internalNote" placeholder="Research notes for the team only"></textarea></label><button class="phase-button phase-button-secondary" type="submit">Save review update</button></form>
          <form class="phase-research-publish-form" data-publish-research="${escapePhaseHtml(request.id)}"><fieldset><legend>Select researched companies</legend><div class="phase-research-company-options">${businessesData.items.filter((business) => business.role === (request.type === 'buyers' ? 'buyer' : 'supplier')).map((business) => `<label><input type="checkbox" name="businessIds" value="${escapePhaseHtml(business.id)}" /><span><strong>${escapePhaseHtml(business.name)}</strong><small>${escapePhaseHtml(business.role)} · ${escapePhaseHtml(business.country)} · ${escapePhaseHtml((business.categories || []).join(', '))}</small></span></label>`).join('')}</div></fieldset><button class="phase-button phase-button-primary" type="submit">Publish matches</button></form>
        </article>`).join('') || '<div class="phase-empty">No research requests are waiting for review.</div>';
        researchQueue.querySelectorAll('[data-review-research]').forEach((form) => form.addEventListener('submit', async (event) => {
          event.preventDefault();
          const formData = new FormData(form);
          const submitButton = form.querySelector('[type="submit"]');
          submitButton.disabled = true;
          try {
            await getJson(`/api/admin/research-requests/${encodeURIComponent(form.dataset.reviewResearch)}`, {
              method: 'PATCH',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(Object.fromEntries(formData.entries())),
            });
            await render();
          } catch (error) {
            setText('[data-phase-error]', error.message);
            submitButton.disabled = false;
          }
        }));
        researchQueue.querySelectorAll('[data-publish-research]').forEach((form) => form.addEventListener('submit', async (event) => {
          event.preventDefault();
          const button = form.querySelector('[type="submit"]');
          const businessIds = Array.from(form.querySelectorAll('input[name="businessIds"]:checked'), (input) => input.value);
          button.disabled = true;
          try {
            await getJson(`/api/research-requests/${encodeURIComponent(form.dataset.publishResearch)}/results`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ businessIds }),
            });
            await render();
          } catch (error) {
            setText('[data-phase-error]', error.message);
            button.disabled = false;
          }
        }));
      }
      let introductionQueue = document.querySelector('[data-admin-introduction-queue]');
      if (!introductionQueue && researchQueue) {
        const introductionPanel = document.createElement('section');
        introductionPanel.className = 'phase-panel';
        introductionPanel.id = 'introduction-queue';
        introductionPanel.innerHTML = '<div class="phase-panel-heading"><div><p class="phase-kicker">Member follow-up</p><h2>Introduction requests</h2></div><span class="phase-panel-caption">Record follow-up with interested counterparties</span></div><div class="phase-queue" data-admin-introduction-queue><div class="phase-empty">Loading introduction requests...</div></div>';
        researchQueue.closest('.phase-panel')?.insertAdjacentElement('afterend', introductionPanel);
        introductionQueue = introductionPanel.querySelector('[data-admin-introduction-queue]');
      }
      if (introductionQueue) {
        introductionQueue.innerHTML = (data.introductionQueue || []).map((entry) => `<article class="phase-queue-item"><div><strong>${escapePhaseHtml(entry.company?.name || 'Company')}</strong><p>${escapePhaseHtml(entry.requester?.name || 'Member')} (${escapePhaseHtml(entry.requester?.email || 'No email')})</p><p>${escapePhaseHtml(entry.message)}</p><small>Request ${escapePhaseHtml(entry.requestId)} · ${new Date(entry.createdAt).toLocaleDateString()}</small></div><div class="phase-queue-actions"><button data-intro-status="reviewing" data-introduction-id="${escapePhaseHtml(entry.id)}">Mark reviewing</button><button data-intro-status="introduced" data-introduction-id="${escapePhaseHtml(entry.id)}">Mark introduced</button><button class="phase-button-muted" data-intro-status="closed" data-introduction-id="${escapePhaseHtml(entry.id)}">Close</button></div></article>`).join('') || '<div class="phase-empty">No introduction requests are waiting.</div>';
        introductionQueue.querySelectorAll('[data-introduction-id]').forEach((button) => button.addEventListener('click', async () => {
          await getJson(`/api/admin/research-introductions/${encodeURIComponent(button.dataset.introductionId)}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ status: button.dataset.introStatus }),
          });
          await render();
        }));
      }
      const queue = document.querySelector('[data-verification-queue]');
      const verificationChecks = [
        ['cacRegistration', 'Company registration checked'],
        ['exportRegistration', 'Export registration checked'],
        ['warehouseVisit', 'Site or warehouse visit completed'],
        ['references', 'Business references checked'],
        ['documentsSeen', 'Supporting documents reviewed'],
      ];
      if (queue) queue.innerHTML = data.verificationQueue.map((entry) => {
        const checks = entry.business.verificationChecklist || {};
        const complete = verificationChecks.every(([key]) => checks[key] === true);
        return `<article class="phase-queue-item phase-verification-item"><div><strong>${escapePhaseHtml(entry.business.name)}</strong><p>${escapePhaseHtml(entry.reason)}</p><small>${escapePhaseHtml(entry.requestedAt)} · ${escapePhaseHtml(entry.business.country)} · ${escapePhaseHtml(entry.business.role)}</small><div class="phase-verification-checklist">${verificationChecks.map(([key, defaultLabel]) => { const label = key === 'exportRegistration' && entry.business.role === 'buyer' ? 'Importer licence checked' : defaultLabel; return `<label><input type="checkbox" data-verification-check="${key}" data-business-id="${escapePhaseHtml(entry.business.id)}" ${checks[key] ? 'checked' : ''}><span>${label}</span></label>`; }).join('')}</div></div><div class="phase-queue-actions"><button data-decision="verified" data-verification-id="${escapePhaseHtml(entry.id)}" ${complete ? '' : 'disabled'}>Approve verified company</button><button class="phase-button-muted" data-decision="rejected" data-verification-id="${escapePhaseHtml(entry.id)}">Request changes</button></div></article>`;
      }).join('') || '<div class="phase-empty">Verification queue is clear.</div>';
      queue?.querySelectorAll('[data-verification-check]').forEach((input) => input.addEventListener('change', async () => {
        input.disabled = true;
        try {
          await getJson(`/api/admin/businesses/${encodeURIComponent(input.dataset.businessId)}/verification-checklist`, {
            method: 'PATCH', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ check: input.dataset.verificationCheck, complete: input.checked }),
          });
          await render();
        } catch (error) { setText('[data-phase-error]', error.message); input.disabled = false; }
      }));
      queue?.querySelectorAll('[data-verification-id]').forEach((button) => button.addEventListener('click', async () => {
        button.disabled = true;
        try {
          await getJson(`/api/admin/verifications/${button.dataset.verificationId}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ decision: button.dataset.decision }) });
          await render();
        } catch (error) { setText('[data-phase-error]', error.message); button.disabled = false; }
      }));
    } catch (error) { setText('[data-phase-error]', error.message); }
  };
  render();
}

function setupOnboarding() {
  const form = document.querySelector('[data-onboarding-form]');
  if (!form) return;
  const roleSelect = form.querySelector('[name="role"]');
  const requestedRole = new URLSearchParams(window.location.search).get('role');
  if (roleSelect) {
    roleSelect.innerHTML = '<option value="supplier">Supplier / exporter</option><option value="buyer">Buyer / importer</option>';
    roleSelect.value = ['buyer', 'supplier'].includes(requestedRole) ? requestedRole : 'supplier';
  }
  const companyFields = document.createElement('div');
  companyFields.className = 'phase-form-wide phase-onboarding-company-fields';
  companyFields.innerHTML = '<label>Company registration number<input name="registrationNumber" required placeholder="CAC or local company registration" /></label><label data-supplier-field>Export registration<input name="exportRegistration" placeholder="NEPC / export licence number" /></label><label data-supplier-field>Warehouse location<input name="warehouseLocation" placeholder="City, state, country" /></label><label data-supplier-field>Monthly export capacity<input name="monthlyCapacity" type="number" min="0" step="0.01" placeholder="Metric tons" /></label><label data-supplier-field>Past export markets<input name="pastExportMarkets" placeholder="UAE, India, Netherlands" /></label><p class="phase-form-wide">Borderless ops checks company records, export credentials, operating location, references, and supporting documents before verification.</p>';
  const descriptionField = form.querySelector('[name="description"]')?.closest('label');
  descriptionField?.before(companyFields);
  const updateCompanyFields = () => {
    companyFields.querySelectorAll('[data-supplier-field]').forEach((field) => {
      field.hidden = roleSelect?.value !== 'supplier';
      const input = field.querySelector('input');
      if (input?.name === 'exportRegistration') input.required = roleSelect?.value === 'supplier';
    });
  };
  roleSelect?.addEventListener('change', updateCompanyFields);
  updateCompanyFields();
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const formData = new FormData(form);
    try {
      const data = await getJson('/api/businesses', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(Object.fromEntries(formData.entries())) });
      setText('[data-phase-success]', `${data.item.name} is registered and pending verification.`);
      form.reset();
    } catch (error) { setText('[data-phase-error]', error.message); }
  });
}

function setupProductListing() {
  const form = document.querySelector('[data-product-listing-form]');
  if (!form) return;
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const formData = new FormData(form);
    try {
      const data = await getJson('/api/marketplace', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(Object.fromEntries(formData.entries())) });
      setText('[data-phase-success]', `${data.item.name} is now listed in the marketplace.`);
      form.reset();
    } catch (error) { setText('[data-phase-error]', error.message); }
  });
}

function setupRfqCreation() {
  const form = document.querySelector('[data-rfq-creation-form]');
  if (!form) return;
  const requestedProduct = new URLSearchParams(window.location.search).get('product');
  if (requestedProduct && form.elements.title) form.elements.title.value = requestedProduct;
  const buyerSelect = form.querySelector('[name="buyerBusinessId"]');
  getJson('/api/businesses?role=buyer&status=verified').then((data) => {
    buyerSelect.innerHTML = '<option value="">Select verified buyer</option>';
    data.items.forEach((business) => {
      const option = document.createElement('option');
      option.value = business.id;
      option.textContent = `${business.name} · ${business.country}`;
      buyerSelect.append(option);
    });
    if (!data.items.length) buyerSelect.innerHTML = '<option value="">No verified buyers available</option>';
  }).catch((error) => {
    buyerSelect.innerHTML = '<option value="">Unable to load verified buyers</option>';
    setText('[data-phase-error]', error.message);
  });
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const formData = new FormData(form);
    try {
      const data = await getJson('/api/rfqs', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(Object.fromEntries(formData.entries())) });
      setText('[data-phase-success]', `Request ${data.item.id} submitted. Borderless ops will review the details before matching verified exporters.`);
      form.reset();
    } catch (error) { setText('[data-phase-error]', error.message); }
  });
}

function renderBusinessCard(business) {
  const category = (business.categories[0] || '').toLowerCase();
  const image = category.includes('coffee') ? 'assets/coffee.jpg'
    : category.includes('cocoa') ? 'assets/cocoa.jpg'
      : category.includes('cashew') || category.includes('nuts') ? 'assets/cashew.jpg'
        : category.includes('avocado') || category.includes('produce') ? 'assets/avocado.jpg'
          : category.includes('sesame') ? 'assets/sesame.jpg'
            : category.includes('maize') || category.includes('corn') ? 'assets/maize.jpg'
              : category.includes('rice') ? 'assets/rice.jpg'
                : category.includes('pulse') || category.includes('bean') ? 'assets/pulses.jpg'
                  : 'assets/market.jpg';
  return `<a class="phase-business-card" href="company.html?business=${encodeURIComponent(business.id)}"><div class="phase-avatar phase-avatar-image"><img src="${image}" alt="${escapePhaseHtml(business.categories[0] || 'Agricultural trade')}" /></div><div><div class="phase-card-top"><strong>${escapePhaseHtml(business.name)}</strong><span class="phase-status phase-status-${escapePhaseHtml(business.verificationStatus)}">${escapePhaseHtml(business.verificationStatus)}</span></div><p>${escapePhaseHtml(business.role)} · ${escapePhaseHtml(business.country)}</p><small>${escapePhaseHtml(business.categories.join(', '))}</small></div><span class="phase-business-link">View profile</span></a>`;
}
function normalizeTradeStatus(status) {
  return ({ matched: 'quote_accepted', rfq: 'quote_accepted', qualified: 'contracting', shipped: 'in_transit', sourcing: 'matching', closed: 'cancelled' })[status] || status;
}

function renderOpportunityCard(item) {
  const status = normalizeTradeStatus(item.status);
  const label = { quote_accepted: 'Quote accepted', contracting: 'Contract and terms', inspection: 'Inspection', cargo_ready: 'Cargo ready', in_transit: 'In transit', arrived: 'At destination', delivered: 'Delivered', settled: 'Settled', matching: 'Back to matching', cancelled: 'Cancelled' }[status] || status;
  return `<article class="phase-opportunity-card" data-opportunity-id="${escapePhaseHtml(item.id)}"><div class="phase-card-top"><span class="phase-status phase-status-${escapePhaseHtml(status)}">${escapePhaseHtml(label)}</span><span class="phase-priority phase-priority-${escapePhaseHtml(item.priority)}">${escapePhaseHtml(item.priority)}</span></div><h3>${escapePhaseHtml(item.title)}</h3><p>${escapePhaseHtml(item.nextAction)}</p><div class="phase-card-bottom"><span>${escapePhaseHtml(item.updatedAt)}</span><strong>${escapePhaseHtml(item.value)}</strong></div></article>`;
}
function renderOpportunityRow(item) { return `<a class="phase-table-row" href="opportunities.html?opportunity=${item.id}"><span><strong>${item.title}</strong><small>${item.nextAction}</small></span><span class="phase-status phase-status-${item.status}">${item.status}</span><b>${item.value}</b></a>`; }
function renderProductRow(item) { return `<a class="phase-product-row" href="index.html#marketplace"><img src="${item.image}" alt="${item.name}" /><span><strong>${item.name}</strong><small>${item.exporter} · ${item.country}</small></span><b>USD ${Number(item.price).toLocaleString()} / MT</b></a>`; }

window.loadPhaseOpportunity = loadOpportunity;
