const stages = ['Verified request','Suppliers matched','Quotes received','Quote accepted','Quality passed','Shipment booked','In transit','Delivered'];

async function loadTrades() {
  const list = document.getElementById('trade-list');
  const response = await fetch('/api/v1/trades');
  const data = await response.json();
  if (!data.items.length) {
    list.innerHTML = '<div class="phase-empty">No accepted trades yet.</div>';
    return;
  }
  list.innerHTML = data.items.map(trade => `<button class="phase-table-row" data-trade-id="${trade.id}"><span><strong>${trade.request?.product || 'Trade'}</strong><small>${trade.buyer?.name || 'Buyer'} → ${trade.supplier?.name || 'Supplier'}</small></span><span class="phase-status phase-status-${trade.status}">${trade.stage.replaceAll('_',' ')}</span><b>${trade.quote?.currency || 'USD'} ${trade.quote?.pricePerTonne || ''}/t</b></button>`).join('');
  list.querySelectorAll('[data-trade-id]').forEach(button => button.addEventListener('click', () => loadTrade(button.dataset.tradeId)));
}

async function loadTrade(id) {
  const response = await fetch(`/api/v1/trades/${id}`);
  const data = await response.json();
  const trade = data.item;
  const detail = document.getElementById('trade-detail');
  detail.hidden = false;
  const stageIndex = trade.stageIndex ?? 3;
  detail.innerHTML = `<article class="phase-panel phase-panel-wide"><div class="phase-panel-heading"><div><p class="phase-kicker">Trade ${trade.id.slice(-8)}</p><h2>${trade.request?.product || 'Trade'}</h2></div><span class="phase-status">${trade.status}</span></div><div class="trade-stage-bar">${stages.map((stage, index) => `<div class="${index < stageIndex ? 'done' : index === stageIndex ? 'active' : ''}"><span>${index + 1}</span><strong>${stage}</strong></div>`).join('')}</div><div class="phase-detail-meta"><span>${trade.buyer?.name}</span><span>${trade.supplier?.name}</span><strong>${trade.quote?.volume || trade.request?.volume} tonnes</strong></div><h3>Documents & timeline</h3><div class="phase-message-list">${trade.timeline.map(event => `<div><strong>${event.actor}</strong><p>${event.detail}</p><small>${new Date(event.createdAt).toLocaleString()}</small></div>`).join('') || '<div class="phase-empty">No events yet.</div>'}</div></article><aside class="phase-panel"><p class="phase-kicker">Partner services</p><h2>Trade services</h2><div class="phase-checklist">${['logistics','quality','payments','finance'].map(type => `<button type="button" class="phase-service-button" data-service="${type}"><span>${type[0].toUpperCase()}</span><div><strong>${type[0].toUpperCase()+type.slice(1)}</strong><small>Request partner support</small></div><b>→</b></button>`).join('')}</div><div id="service-list" class="phase-message-list">${trade.services.map(service => `<div><strong>${service.type}</strong><p>${service.status}</p></div>`).join('') || ''}</div></aside>`;
  detail.querySelectorAll('[data-service]').forEach(button => button.addEventListener('click', async () => {
    await fetch(`/api/v1/trades/${id}/services`, {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({type:button.dataset.service,requestedBy:'Buyer'})});
    loadTrade(id);
  }));
}

loadTrades();
