(() => {
 // The bundled PDF.js uses these APIs on older WebKit and Chromium versions.
 const defineMissing = (target, key, value) => {
  if (typeof target[key] !== 'function') Object.defineProperty(target, key, { value, configurable: true, writable: true });
 };
 for (const Type of [Map, WeakMap]) defineMissing(Type.prototype, 'getOrInsertComputed', function (key, compute) {
  if (!this.has(key)) {
   const value = compute(key);
   this.set(key, value);
  }
  return this.get(key);
 });
 defineMissing(Promise, 'withResolvers', function () {
  let resolve, reject;
  const promise = new this((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
 });
 defineMissing(Math, 'sumPrecise', function (values) {
  let sum = 0, correction = 0;
  for (const value of values) {
   const next = sum + value;
   if (Number.isFinite(next)) correction += Math.abs(sum) >= Math.abs(value) ? (sum - next) + value : (value - next) + sum;
   sum = next;
  }
  return sum + correction;
 });
 defineMissing(Uint8Array, 'fromBase64', value => Uint8Array.from(atob(value), c => c.charCodeAt(0)));
 defineMissing(Uint8Array.prototype, 'toBase64', function () {
  let binary = '';
  for (let i = 0; i < this.length; i += 8192) binary += String.fromCharCode(...this.subarray(i, i + 8192));
  return btoa(binary);
 });
 defineMissing(Uint8Array.prototype, 'toHex', function () {
  return Array.from(this, value => value.toString(16).padStart(2, '0')).join('');
 });
 const cdn = 'https://cdn.jsdelivr.net/npm/';
 const ocrPackage = cdn + 'tesseract.js@5.1.1/dist/';
 let ocrLibrary;
 const paymentForms = new WeakMap();

 function driverTripCard(trip) {
  const active = trip.status === 'Em andamento';
  const pending = !active && (+trip.valor > paidTrip(trip) || ['Pendente', 'Correção solicitada'].includes(trip.comprovante_status));
  const state = active ? 'active' : pending ? 'pending' : 'done';
  const label = active ? 'Em andamento' : pending ? 'Pendente' : 'Finalizada';
  const indicator = active ? '◷' : pending ? '!' : '✓';
  const driver = name('motoristas', trip.motorista_id) || myProfile.nome || 'Motorista';
  const icon = key => typeof tripCardIcon === 'function' ? tripCardIcon(key) : driverIcon({calendar:'pending',gauge:'km'}[key] || key);
  const km = value => value !== '' && value != null && Number.isFinite(Number(value)) ? Number(value).toLocaleString('pt-BR') : '—';
  const metric = (label, value, key) => `<div class="trip-card-metric"><span>${icon(key)} ${label}</span><strong>${value}</strong></div>`;
  const actions = btn('Detalhes', 'details', trip.id, 'btn')
   + (receiptDocuments(trip).length ? receiptButton('trip', trip.id, 'Ver recibo', 'btn') : '');
  return `<article class="frota-driver-trip">
   <div class="frota-trip-header">
    <span class="trip-card-avatar" aria-hidden="true">${esc(driver.slice(0, 2).toLocaleUpperCase('pt-BR'))}</span>
    <div class="frota-trip-identity">
     <div class="trip-card-title">${icon('user')}<strong>${esc(driver)}</strong></div>
     <div class="trip-card-line">${icon('car')}<span>${esc(tripVehicleLabel(trip))}</span></div>
    </div>
   </div>
   <div class="frota-trip-route">
    <div class="trip-card-line">${icon('route')}<span>${esc(trip.origem || '—')} → ${esc(trip.destino || '—')}</span></div>
    <div class="trip-card-line">${icon('calendar')}<span>${esc(date(trip.data))}</span></div>
   </div>
   <div class="frota-trip-km">
    ${metric('KM inicial', km(trip.km_inicial), 'gauge')}
    ${metric('KM final', km(trip.km_final), 'gauge')}
    ${metric('Total KM rodado', active ? '—' : km(tripKm(trip)), 'route')}
   </div>
   <div class="frota-trip-summary">
    <strong class="frota-trip-value">${money(trip.valor)}</strong>
    <strong class="frota-trip-type">${esc(usage(trip))}</strong>
    <strong class="frota-trip-state ${state}"><span aria-hidden="true">${indicator}</span> ${label}</strong>
   </div>
   <div class="frota-trip-actions">
    ${active ? btn('Concluir viagem', 'finish', trip.id, 'btn frota-trip-finish') : ''}
    ${actions}
   </div>
  </article>`;
 }

 if (typeof tripCard === 'function') {
  const existingCard = tripCard;
  tripCard = trip => isDriver() ? driverTripCard(trip) : existingCard(trip);
 } else {
  const existingTrips = trips;
  trips = function () {
   const content = existingTrips();
   if (!isDriver()) return content;
   const rows = newestTrips(db.viagens.filter(v => v.motorista_id === myProfile.motorista_id && (tripCategory === 'Todas' || tripCategoryOf(v) === tripCategory) && (tripTab === 'Todas' || v.status === tripTab) && matchesTripSearch(v, query)));
   return content.slice(0, content.lastIndexOf('<div class="panel">')) + '<div class="trip-card-list">' + (rows.map(driverTripCard).join('') || '<div class="empty">Nenhuma viagem encontrada nesta categoria.</div>') + '</div>';
  };
 }

 const existingHome = driverHome;
 driverHome = function () {
  const content = existingHome();
  const active = newestTrips(db.viagens.filter(v => v.status === 'Em andamento' && v.motorista_id === myProfile.motorista_id));
  const oldPanel = content.indexOf('<div class="panel driver-active">');
  return oldPanel < 0 ? content : content.slice(0, oldPanel) + '<div class="trip-card-list">' + active.map(driverTripCard).join('') + '</div></div>';
 };

 function receiptButton(kind, recordId, label, style = 'mini') {
  return '<button type="button" class="' + style + '" data-frota-receipt="' + kind + '" data-id="' + esc(recordId) + '">' + esc(label) + '</button>';
 }

 function receiptDocuments(trip) {
  const documents = [];
  for (const p of newestRecords(db.pagamentos.filter(p => p.viagem_id === trip.id))) {
   if (p.recibo) documents.push(['digital', p.id, 'Recibo · ' + date(p.recibo.data) + ' · ' + money(p.recibo.valor)]);
   const label = 'Comprovante · ' + date(p.data) + ' · ' + money(p.valor);
   if (p.arquivo_path || p.arquivo) documents.push(['pagamentos', p.id, label]);
   for (const [index, file] of (p.comprovantes || []).entries()) {
    documents.push(['pagamento-anexo-' + index, p.id, label + ' · ' + file.nome]);
   }
  }
  if (trip.arquivo) documents.push(['viagens', trip.id, 'Comprovante da viagem']);
  return documents;
 }

 const existingPaymentModal = paymentModal;
 paymentModal = function (tripId, recordId) {
  const prior = document.querySelector('#form');
  existingPaymentModal(tripId, recordId);
  const form = document.querySelector('#form');
  if (form && form !== prior && current?.isPayment) setupPayment(form, 'pagamentos', recordId);
 };

 const existingModal = modal;
 modal = function (table, recordId, isBaixa) {
  const prior = document.querySelector('#form');
  existingModal(table, recordId, isBaixa);
  const form = document.querySelector('#form');
  if (table === 'pendencias' && isBaixa && form && form !== prior) setupPayment(form, 'baixas', '');
 };

 const existingDetails = tripDetails;
 tripDetails = function (recordId) {
  existingDetails(recordId);
  const dialog = document.querySelector('#modal .modal');
  if (!dialog) return;
  const trip = get('viagens', recordId);
  const documents = receiptDocuments(trip);
  const hasDigital = documents.some(([kind]) => kind === 'digital');
  const hasPaymentFile = documents.some(([kind]) => kind === 'pagamentos' || kind.startsWith('pagamento-anexo-'));
  const proof = dialog.querySelector('.detail-proof');
  const actions = proof?.querySelector('.detail-proof-actions');
  const missing = proof?.querySelector('[data-trip-proof-missing]');
  const attach = actions?.querySelector('[data-act="attachproof"]');
  const confirm = actions?.querySelector('[data-act="paytrip"]');

  if (hasDigital || hasPaymentFile) {
   if (missing) missing.textContent = hasDigital ? 'Recibo digital registrado.' : 'Comprovante do pagamento registrado.';
   attach?.remove();
   actions?.insertAdjacentHTML('afterbegin', receiptButton('trip', recordId, 'Ver recibo'));
   if (proof) proof.open = true;
  } else if (attach) {
   proof.open = true;
   attach.textContent = 'Anexar original';
   if (confirm && !isDriver()) {
    const scan = document.createElement('button');
    scan.type = 'button';
    scan.className = 'btn';
    scan.textContent = 'Escanear comprovante';
    scan.addEventListener('click', () => {
     paymentModal(recordId);
     const form = document.querySelector('#modal #form[data-receipt-payment="pagamentos"]');
     const mode = form?.querySelector('#payment-proof-mode');
     if (!mode) return;
     mode.value = 'digital';
     mode.dispatchEvent(new Event('change'));
     form.querySelector('#payment-proof-file')?.focus();
    });
    actions.prepend(scan);
   }
  }
  if (confirm && proof) {
   const payment = document.createElement('div');
   payment.className = 'frota-trip-actions';
   payment.append(confirm);
   proof.after(payment);
  }
  if (documents.length && !(hasDigital || hasPaymentFile)) {
   dialog.querySelector('.head')?.insertAdjacentHTML('afterend', '<div class="frota-trip-actions">' + receiptButton('trip', recordId, 'Ver recibo') + '</div>');
  }
 };

 function pendingReceipts() {
  const docs = newestRecords(db.baixas).flatMap(p => {
   const label = ' · ' + date(p.data) + ' · ' + money(p.valor);
   return [
    p.recibo && receiptButton('baixa-digital', p.id, 'Recibo' + label),
    p.arquivo && receiptButton('baixas', p.id, 'Comprovante' + label)
   ].filter(Boolean);
  });
  return docs.length ? '<section class="panel"><h2>Recibos de pendências</h2><div class="frota-receipt-list">' + docs.join('') + '</div></section>' : '';
 }
 const existingPending = driverPending;
 driverPending = () => existingPending() + pendingReceipts();
 const existingFinance = finance;
 finance = () => existingFinance() + (tab === 'Pendências' && pendenciaTab === 'Outras pendências' ? pendingReceipts() : '');

 function setupPayment(form, table, recordId) {
  if (table === 'baixas' && !form.elements.forma) form.querySelector('.grid').insertAdjacentHTML('beforeend', select('Forma de pagamento', 'forma', paymentMethods, 'Pix'));
  form.dataset.receiptPayment = table;
  if (table === 'pagamentos') {
   form.querySelector('.grid').insertAdjacentHTML('beforeend',
    '<div class="field"><label for="payment-payer">Pagador</label><input id="payment-payer" name="pagador" class="control" maxlength="120" value="'
    + esc(get(table, recordId).pagador || '') + '"></div>');
  }
  const existing = get(table, recordId);
  paymentForms.set(form, { id: recordId || crypto.randomUUID(), recordId, parentId: current.recordId });
  form.querySelector('.grid').insertAdjacentHTML('beforeend',
   '<fieldset class="field wide frota-ocr"><legend>Comprovante do pagamento</legend>'
   + '<label for="payment-proof-mode">Como registrar</label><select class="control" id="payment-proof-mode">'
   + '<option value="">Sem novo comprovante</option><option value="original">Anexar original</option>'
   + '<option value="digital">Escanear e gerar recibo digital</option><option value="both">Escanear, gerar recibo e preservar original</option></select>'
   + '<div data-payment-files hidden><label for="payment-proof-file">Escolher arquivo (JPEG, PNG ou PDF)</label><input class="control" id="payment-proof-file" type="file" accept="image/jpeg,image/png,application/pdf,.jpg,.jpeg,.png,.pdf">'
   + '<label for="payment-proof-camera">Fotografar com a câmera</label><input class="control" id="payment-proof-camera" type="file" accept="image/*" capture="environment">'
   + '<button class="mini" data-scan-proof type="button" hidden>Escanear comprovante</button></div>'
   + '<label for="payment-bank">Banco ou instituição (opcional)</label><input class="control" id="payment-bank" maxlength="120" value="' + esc(existing.banco_pagamento || '') + '">'
   + '<details><summary>Referência do pagamento (opcional)</summary><label for="payment-reference">Identificador da transação</label>Referência do pagamento (opcional)</label><input class="control" id="payment-reference" maxlength="120" value="' + esc(existing.referencia_pagamento || '') + '"></details>'
   + '<p data-scan-feedback role="status" class="muted"></p><section data-scan-review hidden><label for="payment-review-text">Editar texto do comprovante</label><textarea id="payment-review-text" class="control" rows="8" maxlength="2000"></textarea><label class="frota-include-review"><input id="payment-review-include" type="checkbox"> Incluir o texto editado no recibo digital</label><small>Apague as informações que não quer incluir. Valor, data, forma e banco continuam nos campos do pagamento.</small></section>'
   + '<small>Pagamentos em dinheiro geram recibo digital automaticamente, inclusive quando parciais.</small>'
   + (existing.recibo ? '<p>' + receiptButton(table === 'baixas' ? 'baixa-digital' : 'digital', existing.id, 'Abrir recibo emitido') + '</p>' : '') + '</fieldset>');
  const mode = form.querySelector('#payment-proof-mode');
  const ref = form.querySelector('#payment-reference');
  const bank = form.querySelector('#payment-bank');
  const inputs = [...form.querySelectorAll('.frota-ocr input[type=file]')];
  const state = paymentForms.get(form);
  if (table === 'pagamentos') {
   const saved = (existing.comprovantes || []).map((file, index) =>
    receiptButton('pagamento-anexo-' + index, existing.id, file.nome));
   mode.closest('fieldset').insertAdjacentHTML('beforeend', '<small>Até cinco comprovantes vinculados aos pagamentos desta viagem. Para anexar vários de uma vez, escolha Anexar original.</small>'
    + '<div class="frota-receipt-list">' + saved.join('') + '</div>');
  }
  const scan = form.querySelector('[data-scan-proof]');
  const feedback = form.querySelector('[data-scan-feedback]');
  const review = form.querySelector('[data-scan-review]');
  const reviewText = form.querySelector('#payment-review-text');
  const includeReview = form.querySelector('#payment-review-include');
  const resetScan = () => {
   state.scanned = null;
   review.hidden = true;
   reviewText.value = '';
   includeReview.checked = false;
   feedback.textContent = '';
  };
  mode.addEventListener('change', () => {
   form.querySelector('[data-payment-files]').hidden = !mode.value;
   scan.hidden = !['digital', 'both'].includes(mode.value);
   const multiple = table === 'pagamentos' && mode.value === 'original';
   if (!multiple && inputs[0].files.length > 1) {
    inputs[0].value = '';
    state.files = [];
    state.file = null;
   }
   inputs[0].multiple = multiple;
   resetScan();
  });
  for (const input of inputs) input.addEventListener('change', () => {
   for (const other of inputs) if (other !== input) other.value = '';
   state.files = [...input.files];
   state.file = state.files[0];
   resetScan();
  });
  scan.addEventListener('click', async () => {
   if (!state.file) { feedback.textContent = 'Escolha um arquivo ou tire uma foto.'; return; }
   const controls = [form.querySelector('.foot button:not([data-act])'), mode, scan, ...inputs].filter(Boolean);
   state.scanning = true;
   for (const control of controls) control.disabled = true;
   try {
    const type = await proofFileType(state.file, 20 * 1024 * 1024);
    const text = await scanProof(state.file, type, message => { feedback.textContent = message; });
    if (!form.isConnected) return;
    const result = extractPayment(text);
    if (result.amount !== null) form.elements.valor.value = result.amount;
    if (result.day) form.elements.data.value = result.day;
    if (result.method) form.elements.forma.value = result.method;
    if (result.reference) ref.value = result.reference;
    if (result.bank) bank.value = result.bank;
    state.scanned = state.file;
    reviewText.value = (text || '').trim().slice(0, 2000);
    includeReview.checked = false;
    review.hidden = false;
    feedback.textContent = 'Confira os dados do pagamento. Você pode apagar ou corrigir o texto reconhecido no campo abaixo.';
   } catch (error) {
    feedback.textContent = error.message || 'Não foi possível escanear. Tente outra imagem ou anexe o original.';
   } finally {
    state.scanning = false;
    for (const control of controls) control.disabled = false;
   }
  });
 }

 async function proofFileType(file, limit) {
  if (!file || !file.size || file.size > limit) throw Error('Escolha um comprovante de até ' + Math.round(limit / 1048576) + ' MB.');
  const h = new Uint8Array(await file.slice(0, 8).arrayBuffer());
  if (String.fromCharCode(...h.slice(0, 5)) === '%PDF-') return 'application/pdf';
  if (h[0] === 255 && h[1] === 216 && h[2] === 255) return 'image/jpeg';
  if (h.join(',') === '137,80,78,71,13,10,26,10') return 'image/png';
  throw Error('Selecione um JPEG, PNG ou PDF válido. Se a câmera salvar em HEIC, exporte a foto como JPEG.');
 }

 function loadOcr() {
  if (!ocrLibrary) ocrLibrary = new Promise((resolve, reject) => {
   const script = document.createElement('script');
   script.src = ocrPackage + 'tesseract.min.js';
   script.integrity = 'sha384-GJqSu7vueQ9qN0E9yLPb3Wtpd7OrgK8KmYzC8T1IysG1bcvxvIO4qtYR/D3A991F';
   script.crossOrigin = 'anonymous';
   script.onload = () => resolve(window.Tesseract);
   script.onerror = () => { script.remove(); reject(Error('O leitor OCR não carregou. Confira a conexão e tente novamente.')); };
   document.head.append(script);
  }).catch(error => { ocrLibrary = null; throw error; });
  return ocrLibrary;
 }

 async function scanProof(file, type, feedback) {
  let worker, pdfTask;
  try {
   feedback('Preparando o leitor…');
   const recognize = async image => {
    if (!worker) {
     const tesseract = await loadOcr();
     worker = await tesseract.createWorker('por', 1, {
      workerPath: ocrPackage + 'worker.min.js',
      corePath: cdn + 'tesseract.js-core@5.1.1',
      langPath: cdn + '@tesseract.js-data/por@1.0.0/4.0.0_best_int',
      logger: step => { if (step.status === 'recognizing text') feedback('Lendo comprovante… ' + Math.round(step.progress * 100) + '%'); }
     });
    }
    return (await worker.recognize(image)).data.text;
   };
   if (type !== 'application/pdf') {
    const image = await createImageBitmap(file);
    try {
     const scale = Math.min(1, 2400 / Math.max(image.width, image.height));
     const canvas = document.createElement('canvas');
     canvas.width = Math.max(1, Math.round(image.width * scale));
     canvas.height = Math.max(1, Math.round(image.height * scale));
     const context = canvas.getContext('2d');
     context.fillStyle = 'white';
     context.fillRect(0, 0, canvas.width, canvas.height);
     context.drawImage(image, 0, 0, canvas.width, canvas.height);
     return await recognize(canvas);
    } finally { image.close(); }
   }
   const engine = await getPdfEngine();
   pdfTask = engine.getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false, useSystemFonts: true });
   const pdf = await pdfTask.promise;
   if (pdf.numPages > 10) throw Error('Para escanear, selecione um PDF de até 10 páginas.');
   const pages = [];
   for (let number = 1; number <= pdf.numPages; number++) {
    feedback('Lendo página ' + number + ' de ' + pdf.numPages + '…');
    const page = await pdf.getPage(number);
    const content = await page.getTextContent();
    const text = content.items.map(item => (item.str || '') + (item.hasEOL ? '\n' : ' ')).join('').trim();
    if (/\d{1,3}(?:\.\d{3})*,\d{2}\b/.test(text)) {
     pages.push(text);
    } else {
     const base = page.getViewport({ scale: 1 });
     const viewport = page.getViewport({ scale: 2000 / Math.max(base.width, base.height) });
     const canvas = document.createElement('canvas');
     canvas.width = Math.ceil(viewport.width);
     canvas.height = Math.ceil(viewport.height);
     await page.render({ canvasContext: canvas.getContext('2d'), viewport }).promise;
     pages.push(await recognize(canvas));
    }
    page.cleanup();
   }
   return pages.join('\n');
  } finally {
   if (worker) await worker.terminate();
   if (pdfTask) await pdfTask.destroy();
  }
 }

 function extractPayment(text) {
  const currency = /(?:R\$\s*)?(\d{1,3}(?:\.\d{3})+,\d{2}|\d+,\d{2})\b/;
  const lines = text.split(/\r?\n/);
  const valueLine = lines.findIndex(line => /\bvalor(?:\s+(?:pago|total|da transa[çc][ãa]o|do pagamento))?\b/i.test(line) && !/\b(taxa|tarifa|desconto)\b/i.test(line));
  const prioritized = valueLine < 0 ? '' : lines.slice(valueLine, valueLine + 2).join('\n');
  const match = currency.exec(prioritized) || new RegExp('R\\$\\s*' + currency.source.replace('(?:R\\$\\s*)?', ''), 'i').exec(text);
  const amount = match ? Number(match[1].replace(/\./g, '').replace(',', '.')) : null;
  const dmy = /\b(\d{2})[/. -](\d{2})[/. -](20\d{2})\b/.exec(text);
  const iso = /\b20\d{2}-\d{2}-\d{2}\b/.exec(text);
  let day = dmy ? dmy[3] + '-' + dmy[2] + '-' + dmy[1] : iso?.[0];
  if (day) {
   const dateValue = new Date(day + 'T00:00:00Z');
   if (!Number.isFinite(+dateValue) || dateValue.toISOString().slice(0, 10) !== day) day = '';
  }
  const method = /\bpix\b/i.test(text) ? 'Pix' : /\b(cart[aã]o|cr[eé]dito|d[eé]bito)\b/i.test(text) ? 'Cartão' : /\bdinheiro\b/i.test(text) ? 'Dinheiro' : /\b(ted|transfer[eê]ncia)\b/i.test(text) ? 'Transferência' : '';
  const reference = /\bE[A-Z0-9]{31}\b/i.exec(text)?.[0] || '';
  const bankLine = /^\s*(?:institui[çc][ãa]o(?:\s+financeira)?|banco(?=\s*[:\-]))[ \t]*[:\-]?[ \t]*(.*)$/im.exec(text);
  const bank = bankLine?.[1]?.trim().slice(0, 120) || '';
  return { amount, day, method, reference, bank };
 }

 document.addEventListener('submit', async event => {
  const form = event.target;
  const state = paymentForms.get(form);
  if (!state) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  if (state.busy || state.scanning) return;
  if (!myProfile || myProfile.status !== 'ativo' || isDriver()) return;
  const table = form.dataset.receiptPayment;
  const controls = [...form.querySelectorAll('button')];
  const feedback = form.querySelector('[data-scan-feedback]');
  state.busy = true;
  for (const control of controls) control.disabled = true;
  try {
   const cash = form.elements.forma.value === 'Dinheiro';
   const mode = form.querySelector('#payment-proof-mode').value;
   const editing = Boolean(state.recordId);
   const old = get(table, state.recordId);
   const value = Number(form.elements.valor.value);
   const day = form.elements.data.value;
   const reference = form.querySelector('#payment-reference').value.trim();
   const bank = form.querySelector('#payment-bank').value.trim();
   const parentField = table === 'pagamentos' ? 'viagem_id' : 'pendencia_id';
   const parent = table === 'pagamentos' ? form.elements.viagem_id.value : state.parentId;
   if (!Number.isFinite(value) || value <= 0 || !day || !parent) throw Error('Confira a origem, a data e o valor do pagamento.');
   if (state.unconfirmed) {
    const { data, error } = await api.from('frota_records').select('id,version').eq('kind', table).eq('id', state.id).maybeSingle();
    if (error) throw error;
    if (data && data.version > state.expected) {
     await finishPayment(form, 'O pagamento já foi registrado.');
     return;
    }
    state.unconfirmed = false;
   }
   const source = get(table === 'pagamentos' ? 'viagens' : 'pendencias', parent);
   if (!source.id) throw Error('A origem do pagamento não está disponível. Atualize os dados.');
   const available = table === 'baixas'
    ? balance(source)
    : (+source.valor || 0) - sum(db.pagamentos.filter(p => p.viagem_id === parent && p.id !== state.recordId));
   if (Math.round(value * 100) > Math.round(available * 100)) throw Error('O valor é maior que o saldo a receber.');
   if (table === 'pagamentos' && source.status !== 'Concluída') throw Error('Selecione uma viagem concluída.');
   const file = state.file;
   const preserve = mode === 'original' || mode === 'both';
   const digital = mode === 'digital' || mode === 'both';
   const includeReview = form.querySelector('#payment-review-include').checked;
   const reviewedText = includeReview && digital ? form.querySelector('#payment-review-text').value.trim() : '';
   if (includeReview && old.recibo) throw Error('Este recibo já foi emitido. O texto editado pode ser incluído em um novo recibo.');
   if (digital && (!file || state.scanned !== file)) throw Error('Escaneie o comprovante e confira os dados antes de confirmar.');
   if (table === 'baixas' && preserve && old.recibo && old.arquivo) throw Error('O comprovante original deste recibo já está salvo e será preservado.');
   const proof = {};
   if (table === 'pagamentos' && preserve) {
    const selected = state.files || [];
    const total = db.pagamentos.filter(p => p.viagem_id === parent).reduce((count, p) =>
     count + Number(Boolean(p.arquivo_path || p.arquivo)) + (p.comprovantes || []).length, 0);
    if (!selected.length) throw Error('Escolha pelo menos um comprovante.');
    if (total + selected.length > 5) throw Error('A viagem pode ter até cinco comprovantes vinculados aos pagamentos.');
    state.uploads ||= new Map();
    const prepared = await Promise.all(selected.map(async item => {
     const type = await proofFileType(item, 2 * 1024 * 1024);
     const digest = await crypto.subtle.digest('SHA-256', await item.arrayBuffer());
     return { item, type, hash: Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('') };
    }));
    if (new Set(prepared.map(item => item.hash)).size !== prepared.length) throw Error('Selecione arquivos diferentes.');
    const added = [];
    for (const { item, type, hash } of prepared) {
     if (!state.uploads.has(hash)) {
      const uploaded = {};
      await uploadFile(await blobUrl(new Blob([item], { type })), uploaded, 'arquivo');
      state.uploads.set(hash, uploaded.arquivo_path);
     }
     added.push({ path: state.uploads.get(hash), nome: item.name.slice(0, 255), sha256: hash });
    }
    proof.comprovantes = [...(old.comprovantes || []), ...added];
   } else if (mode) {
    const type = await proofFileType(file, preserve ? 2 * 1024 * 1024 : 20 * 1024 * 1024);
    const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
    proof.comprovante_sha256 = Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
    if (old.comprovante_sha256 && old.comprovante_sha256 !== proof.comprovante_sha256) throw Error('Já existe um comprovante associado a este pagamento.');
    if (preserve) {
     if (state.upload?.file !== file) {
      const uploaded = {};
      await uploadFile(await blobUrl(new Blob([file], { type })), uploaded, 'arquivo');
      state.upload = { file, path: uploaded.arquivo_path };
     }
     proof.arquivo_path = state.upload.path;
     proof.arquivo_nome = file.name;
    }
   }
   const data = { ...cleanRecord(old), ...auditStamp(old), ...proof, id: state.id, [parentField]: parent,
    ...(table === 'pagamentos' ? { pagador: form.elements.pagador.value.trim() } : {}),
    valor: value, data: day, forma: form.elements.forma.value, referencia_pagamento: reference, banco_pagamento: bank, ...(reviewedText ? { texto_recibo: reviewedText } : {}), recibo_digital: digital || cash };
   state.expected = editing ? recordVersions.get(table + ':' + state.id) : 0;
   const changes = [{ kind: table, id: state.id, op: 'upsert', version: state.expected, data }];
   if (table === 'pagamentos') {
    const trip = get('viagens', parent);
    if (trip.comprovante_status === 'Pendente') {
     changes.push({ kind: 'viagens', id: parent, op: 'upsert', version: recordVersions.get('viagens:' + parent),
      data: { ...cleanRecord(trip), comprovante_status: 'Conferido', comprovante_conferido_em: new Date().toISOString() } });
    }
   }
   state.unconfirmed = true;
   const { error } = await api.rpc('frota_commit', { changes });
   if (error) {
    if (error.code && error.code !== 'PGRST000') state.unconfirmed = false;
    throw error;
   }
   await finishPayment(form, 'Pagamento registrado.');
  } catch (error) {
   feedback.textContent = friendly(error);
  } finally {
   state.busy = false;
   for (const control of controls) control.disabled = false;
  }
 }, true);

 async function finishPayment(form, message) {
  form.closest('.overlay')?.remove();
  try { await loadOnline(true); } catch { /* The transaction already succeeded. */ }
  notify(message);
 }

 function receiptPdf(r) {
  const western = value => Array.from(String(value ?? '').replaceAll('→', '>').normalize('NFC'), c => {
   const code = c.charCodeAt(0);
   return code > 255 || code < 32 ? '3f' : code.toString(16).padStart(2, '0');
  }).join('');
  const normalize = value => String(value ?? '').normalize('NFC').toLowerCase().replace(/\s+/g, '');
  const known = [date(r.data), money(r.valor), r.referencia].filter(Boolean).map(normalize);
  const revised = String(r.texto_revisado || '').split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  const fields = /^(?:data(?: do pagamento)?|valor(?: da transferência| do pagamento| recebido)?|referência)\s*:?\s*$/iu;
  const references = /^(?:data(?: do pagamento)?|valor(?: da transferência| do pagamento| recebido)?|referência)\s*:\s*/iu;
  const notes = revised.filter((line, index) => {
   if (fields.test(line) && known.includes(normalize(revised[index + 1]))) return false;
   return !known.includes(normalize(line.replace(references, '')));
  });
  const rows = [
   [18, r.empresa], [13, 'Recibo de pagamento'], [9, r.numero],
   [9, 'Emitido em ' + new Date(r.emitido_em).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })],
   [17, 'Valor recebido: ' + money(r.valor)],
   [10, 'Motorista: ' + (r.motorista || '—')], [10, 'Trajeto: ' + (r.descricao || r.origem_id || '—')],
   [10, 'Pagamento em ' + date(r.data) + ' · ' + (r.forma || '—')],
   [10, 'Valor de origem: ' + money(r.valor_total)],
   ...(r.banco ? [[10, 'Banco: ' + r.banco]] : []),
   ...(r.referencia ? [[10, 'Referência: ' + r.referencia]] : []),
   ...(notes.length ? [[11, 'Dados revisados do comprovante'], ...notes.map(line => [9, line])] : [])
  ];
  const lines = rows.flatMap(([size, value]) => {
   const columns = Math.floor(500 / (size * 0.72));
   return (String(value || '').match(new RegExp('.{1,' + columns + '}(?:\\s|$)|.{1,' + columns + '}', 'gu')) || [])
    .map(line => [size, line.trim()]);
  });
  const pages = [[]];
  let top = 773;
  for (const [size, line] of lines) {
   if (top < 48) {
    pages.push([]);
    top = 773;
   }
   pages.at(-1).push([size, line, top]);
   top -= size + (size >= 13 ? 9 : 4);
  }
  const objects = [
   '<< /Type /Catalog /Pages 2 0 R >>',
   '<< /Type /Pages /Count ' + pages.length + ' /Kids [' + pages.map((_, i) => (4 + 2*i) + ' 0 R').join(' ') + '] >>',
   '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>'
  ];
  for (const [i, page] of pages.entries()) {
   const stream = '0.9 0.67 0.05 rg 46 794 503 4 re f\n0 0 0 rg\n' + page.map(([size, line, y]) => 'BT /F1 ' + size + ' Tf 46 ' + y + ' Td <' + western(line) + '> Tj ET').join('\n') + '\n';
   objects.push('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> >> /Contents ' + (5 + 2*i) + ' 0 R >>');
   objects.push('<< /Length ' + stream.length + ' >>\nstream\n' + stream + 'endstream');
  }
  let pdf = '%PDF-1.4\n';
  const offsets = ['0000000000 65535 f \n'];
  for (const [i, object] of objects.entries()) {
   offsets.push(String(pdf.length).padStart(10, '0') + ' 00000 n \n');
   pdf += (i + 1) + ' 0 obj\n' + object + '\nendobj\n';
  }
  const start = pdf.length;
  pdf += 'xref\n0 ' + offsets.length + '\n' + offsets.join('') + 'trailer\n<< /Size ' + offsets.length + ' /Root 1 0 R >>\nstartxref\n' + start + '\n%%EOF\n';
  return new Blob([pdf], { type: 'application/pdf' });
 }

 async function displayReceipt(title, file) {
  closeProof();
  const viewer = document.createElement('div');
  viewer.id = 'proof-viewer';
  viewer.className = 'overlay frota-receipt-overlay';
  proofObjectUrl = URL.createObjectURL(file);
  viewer.innerHTML = '<div class="modal frota-receipt-viewer" role="dialog" aria-modal="true" aria-label="Visualizar recibo"><div class="head"><h2>' + esc(title) + '</h2><button type="button" class="mini" data-receipt-close>Fechar</button></div>'
   + '<div class="frota-receipt-scroll"><div data-receipt-zoom>' + (file.type === 'application/pdf' ? '<div data-pdf-pages aria-live="polite">Carregando PDF…</div>' : '<img src="' + proofObjectUrl + '" alt="' + esc(title) + '">') + '</div></div>'
   + '<div class="foot"><button type="button" class="mini" aria-label="Diminuir" data-zoom-out>−</button><button type="button" class="mini" aria-label="Ampliar" data-zoom-in>+</button><a class="mini" download="' + esc(file.name) + '" href="' + proofObjectUrl + '">Baixar</a><button type="button" class="mini" data-share>Compartilhar</button></div></div>';
  const zoomArea = viewer.querySelector('[data-receipt-zoom]');
  let zoom = 1;
  const scale = amount => { zoom = Math.max(1, Math.min(3, zoom + amount)); zoomArea.style.width = (zoom * 100) + '%'; };
  viewer.querySelector('[data-zoom-out]').onclick = () => scale(-.25);
  viewer.querySelector('[data-zoom-in]').onclick = () => scale(.25);
  viewer.querySelector('[data-share]').onclick = async () => {
   try {
    if (navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file] });
    else {
     viewer.querySelector('[download]').click();
     notify('Arquivo baixado para compartilhar pelo aplicativo de sua preferência.');
    }
   } catch (error) { if (error.name !== 'AbortError') notify(friendly(error), true); }
  };
  attachReceiptViewer(viewer);
  if (file.type === 'application/pdf') {
   const bytes = await file.arrayBuffer();
   if (viewer.isConnected) await renderProofPdf(new Uint8Array(bytes), viewer);
  }
 }

 function attachReceiptViewer(viewer) {
  const opener = document.activeElement;
  const close = () => { closeProof(); if (opener?.isConnected) opener.focus(); };
  viewer.querySelector('[data-receipt-close]').onclick = close;
  viewer.addEventListener('click', event => { if (event.target === viewer) close(); });
  viewer.addEventListener('keydown', event => {
   if (event.key !== 'Escape') return;
   event.stopPropagation();
   close();
  });
  document.body.append(viewer);
  viewer.querySelector('[data-receipt-close]').focus();
 }

 document.addEventListener('click', async event => {
  const button = event.target.closest('[data-frota-receipt]');
  if (!button) return;
  const kind = button.dataset.frotaReceipt;
  const recordId = button.dataset.id;
  try {
   if (kind === 'trip') {
    const trip = get('viagens', recordId);
    if (!trip.id || (isDriver() && trip.motorista_id !== myProfile.motorista_id)) return;
    const docs = receiptDocuments(trip);
    if (docs.length === 1) return await openReceipt(docs[0][0], docs[0][1]);
    closeProof();
    const viewer = document.createElement('div');
    viewer.id = 'proof-viewer';
    viewer.className = 'overlay frota-receipt-overlay';
    viewer.innerHTML = '<div class="modal" role="dialog" aria-modal="true" aria-label="Recibos e comprovantes"><div class="head"><h2>Recibos e comprovantes</h2><button type="button" class="mini" data-receipt-close>Fechar</button></div><div class="frota-receipt-list">' + docs.map(doc => receiptButton(...doc)).join('') + '</div></div>';
    attachReceiptViewer(viewer);
   } else await openReceipt(kind, recordId);
  } catch (error) { notify(friendly(error), true); }
 });

 async function openReceipt(kind, recordId) {
  const digital = kind === 'digital' || kind === 'baixa-digital';
  const attachment = /^pagamento-anexo-(\d+)$/.exec(kind);
  const table = kind === 'digital' || attachment ? 'pagamentos' : kind === 'baixa-digital' ? 'baixas' : kind;
  const row = get(table, recordId);
  if (digital) {
   if (!row.recibo) throw Error('Recibo indisponível.');
   const name = row.recibo.numero + '.pdf';
   return displayReceipt('Recibo ' + row.recibo.numero, new File([receiptPdf(row.recibo)], name, { type: 'application/pdf' }));
  }
  const entry = attachment ? row.comprovantes?.[Number(attachment[1])] : null;
  if (attachment && !entry) throw Error('Comprovante indisponível.');
  const path = entry?.path || row.arquivo_path;
  if (!path && !row.arquivo) throw Error('Comprovante indisponível.');
  let blob;
  if (path) {
   const { data, error } = await api.storage.from('frota-documentos').download(path);
   if (error) throw error;
   blob = data;
  } else blob = await (await fetch(row.arquivo)).blob();
  const type = await proofFileType(blob, 2 * 1024 * 1024).catch(() => blob.type);
  const fallback = type === 'application/pdf' ? 'comprovante.pdf' : 'comprovante';
  if (type !== 'application/pdf' && !['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/bmp'].includes(type)) throw Error('Formato do comprovante indisponível.');
  const file = new File([blob], entry?.nome || row.arquivo_nome || fallback, { type });
  return displayReceipt(file.name, file);
 }
})();
