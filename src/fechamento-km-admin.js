(() => {
  const km = window.FrotaFechamentoKm;
  if (!km || typeof finance !== 'function') return;
  let motoristaSelecionado = '';
  let diaSelecionado = '';
  let aviso = '';
  const value = number => Number(number || 0).toLocaleString('pt-BR',{maximumFractionDigits:2});
  const dinheiro = number => money(number);
  const statusCharge = (charge, baixas) => km.paymentStats(charge,baixas);

  function financialFields(result, charge) {
    if (charge) {
      const saved = charge.fechamento_km_snapshot || {};
      const stats = statusCharge(charge,db.baixas);
      return { km:saved.km_rodados, allowance:saved.franquia_km, excess:saved.km_excedente,
        rate:saved.valor_km, daily:saved.valor_diarias, extra:saved.valor_excedente,
        total:charge.valor, paid:stats.paid, discount:stats.discount, balance:stats.balance,
        status:stats.status, saved };
    }
    return { km:result.km, allowance:result.allowance, excess:result.excess,
      rate:result.rate, daily:result.dailyTotal, extra:result.extraTotal,
      total:result.total, paid:0, discount:0, balance:result.total,
      status:result.canGenerate ? 'Prévia' : 'Sem cobrança disponível', saved:null };
  }

  function mileageTable(result, snapshot) {
    const readings = snapshot?.leituras || result.readings;
    if (!readings.length) return '<p class="muted">Nenhuma viagem de trabalho concluída nesta semana.</p>';
    const body = readings.map(item => `<tr><td>${esc(date(item.data))}</td><td>${esc(item.veiculo||'Veículo')}</td><td>${item.km_inicial==null?'—':value(item.km_inicial)+' km'}</td><td>${item.km_final==null?'—':value(item.km_final)+' km'}</td><td>${value(item.km_rodados)} km</td></tr>`).join('');
    return `<p class="muted">A cobrança soma somente os KM das viagens de trabalho listadas. Deslocamentos sem receita e outros tipos de uso não entram nessa soma; por isso, a diferença entre as leituras inicial e final do odômetro pode ser maior.</p><div style="overflow-x:auto"><table class="report-table"><thead><tr><th>Data</th><th>Veículo</th><th>Odômetro inicial</th><th>Odômetro final</th><th>KM de trabalho</th></tr></thead><tbody>${body}</tbody></table></div>`;
  }

  function historyTable(driver) {
    const weeks = km.weeksFor(driver.id,db.viagens,db.pendencias);
    if (!weeks.length) return '<p class="muted">Ainda não há semanas de trabalho concluídas para este motorista.</p>';
    const rows = weeks.map(start => {
      const charge = km.findCharge(db.pendencias,driver.id,start);
      const result = charge ? null : km.calculate({trips:db.viagens,driver,vehicles:db.veiculos,start});
      const fields = financialFields(result || {},charge);
      return `<tr><td>${esc(date(start))} a ${esc(date(km.addDays(start,5)))}</td><td>${fields.km==null?'—':value(fields.km)+' km'}</td><td>${fields.allowance==null?'—':value(fields.allowance)+' km'}</td><td>${fields.excess==null?'—':value(fields.excess)+' km'}</td><td>${dinheiro(fields.total)}</td><td>${dinheiro(fields.paid)}</td><td>${dinheiro(fields.balance)}</td><td>${esc(fields.status)}</td><td><button type="button" class="mini" data-fechamento-semana="${start}">Consultar</button></td></tr>`;
    }).join('');
    return `<div style="overflow-x:auto"><table class="report-table"><thead><tr><th>Semana</th><th>KM de trabalho</th><th>Franquia</th><th>Excedentes</th><th>Total</th><th>Pago</th><th>Saldo</th><th>Situação</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>`;
  }

  function painelSemanal() {
    if (myProfile?.role !== 'admin') return '';
    const drivers = db.motoristas || [];
    if (!drivers.length) return '<section class="panel"><h2>Fechamento semanal de KM</h2><p class="muted">Cadastre um motorista para consultar os fechamentos.</p></section>';
    if (!drivers.some(driver => driver.id === motoristaSelecionado)) motoristaSelecionado = drivers[0].id;
    if (!diaSelecionado) diaSelecionado = agoraLocal().data;
    const driver = drivers.find(item => item.id === motoristaSelecionado);
    const start = km.weekStart(diaSelecionado);
    diaSelecionado = start;
    const end = km.addDays(start,5);
    const result = km.calculate({trips:db.viagens,driver,vehicles:db.veiculos,start});
    const charge = km.findCharge(db.pendencias,driver.id,start);
    const fields = financialFields(result,charge);
    const metrics = `<div class="detail-grid">${detailCell('Odômetro inicial (1ª viagem de trabalho)',result.kmInitial==null?'Vários veículos':value(result.kmInitial)+' km')}${detailCell('Odômetro final (última viagem de trabalho)',result.kmFinal==null?'Vários veículos':value(result.kmFinal)+' km')}${detailCell('KM em viagens de trabalho',value(fields.km)+' km')}${detailCell('Franquia permitida',value(fields.allowance)+' km')}${detailCell('KM excedentes',value(fields.excess)+' km')}${detailCell('Diárias usadas na franquia',dinheiro(fields.daily))}${detailCell('Valor por KM excedente',dinheiro(fields.rate))}${detailCell('Valor do excedente',dinheiro(fields.extra))}${detailCell('Total da cobrança',dinheiro(fields.total))}${detailCell('Valor pago',dinheiro(fields.paid))}${detailCell('Saldo restante',dinheiro(fields.balance))}${detailCell('Situação',fields.status)}</div>`;
    const missing = result.missingCombined ? `<p class="muted">Há ${result.missingCombined} viagem(ns) combinada(s) sem valor informado. Complete o acerto antes de fechar.</p>` : '';
    const duplicate = result.duplicateCount ? `<p class="muted">${result.duplicateCount} registro(s) duplicado(s) foram ignorados no cálculo.</p>` : '';
    const noRate = !fields.rate ? '<p class="muted">Cadastre a tarifa de KM excedente do motorista para liberar a cobrança.</p>' : '';
    const button = !charge && result.canGenerate ? '<button type="button" class="btn" data-fechamento-gerar>Gerar cobrança em Pendências</button>' : '';
    const saved = charge ? '<p class="muted">Fechamento salvo. Os valores desta cobrança não mudam quando as tarifas futuras forem atualizadas.</p>' : '';
    const selected = drivers.map(item=>`<option value="${esc(item.id)}" ${item.id===driver.id?'selected':''}>${esc(item.nome||'Motorista')}</option>`).join('');
    const shift = n => km.addDays(start,n*7);
    return `<section class="panel" id="fechamento-km-semanal"><h2>Consulta e fechamento semanal de KM</h2><p class="muted">Apenas viagens concluídas de trabalho, de segunda a sábado. A franquia e o valor seguem as diárias e tarifas salvas nas viagens e no cadastro do motorista.</p><div class="filters"><label>Motorista<select class="control" data-fechamento-motorista>${selected}</select></label><label>Data da semana<input class="control" type="date" data-fechamento-data value="${start}"></label><button type="button" class="mini km-week-button" data-fechamento-deslocar="-1">← Semana anterior</button><button type="button" class="mini km-week-button" data-fechamento-deslocar="1" ${shift(1)>km.weekStart(agoraLocal().data)?'disabled':''}>Próxima semana →</button></div><p><strong>Período:</strong> ${esc(date(start))} a ${esc(date(end))}</p>${aviso?`<p class="muted" role="status">${esc(aviso)}</p>`:''}${metrics}${missing}${noRate}${duplicate}${saved}${mileageTable(result,fields.saved)}${button}<h3>Histórico de fechamentos</h3>${historyTable(driver)}</section>`;
  }

  const financeAnterior = finance;
  finance = function () {
    const html = financeAnterior();
    return tab === 'Pendências' && myProfile?.role === 'admin' ? html + painelSemanal() : html;
  };

  document.addEventListener('change',event=>{
    if (event.target.matches('[data-fechamento-motorista]')) {
      motoristaSelecionado = event.target.value; aviso=''; render();
    } else if (event.target.matches('[data-fechamento-data]')) {
      diaSelecionado = event.target.value; aviso=''; render();
    }
  });
  document.addEventListener('click',async event=>{
    const consult = event.target.closest('[data-fechamento-semana]');
    if (consult) { diaSelecionado=consult.dataset.fechamentoSemana; aviso=''; render(); document.querySelector('#fechamento-km-semanal')?.scrollIntoView({block:'start'}); return; }
    const move = event.target.closest('[data-fechamento-deslocar]');
    if (move) { diaSelecionado=km.addDays(km.weekStart(diaSelecionado),Number(move.dataset.fechamentoDeslocar)*7); aviso=''; render(); return; }
    const generate = event.target.closest('[data-fechamento-gerar]');
    if (!generate) return;
    if (myProfile?.role !== 'admin' || isDriver()) return;
    generate.disabled=true;
    const driver=db.motoristas.find(item=>item.id===motoristaSelecionado);
    const start=km.weekStart(diaSelecionado);
    try {
      if (!driver) throw new Error('Selecione um motorista.');
      const existing=km.findCharge(db.pendencias,driver.id,start);
      if (existing) throw new Error('Esta cobrança desta semana já existe.');
      const result=km.calculate({trips:db.viagens,driver,vehicles:db.veiculos,start});
      if (!result.canGenerate) throw new Error(result.missingCombined ? 'Informe o valor das viagens combinadas antes de gerar a cobrança.' : 'Esta semana ainda não pode gerar uma cobrança. Confira as viagens e a tarifa do motorista.');
      const createdAt=new Date().toISOString();
      const charge=km.createCharge({id:id(),driver,result,createdAt});
      db.pendencias.push(charge);
      try { await save(); aviso='Cobrança semanal salva em Financeiro → Pendências.'; }
      catch (error) { db.pendencias=db.pendencias.filter(item=>item.id!==charge.id); throw error; }
    } catch (error) {
      aviso=error.message || 'Não foi possível salvar a cobrança.';
      if (/duplicate|unique|frota_records_weekly_km_charge_unique/i.test(aviso)) {
        try { await loadOnline(true); } catch { /* Preserva o aviso se a sincronização estiver indisponível. */ }
        aviso='Outra sessão já gerou esta cobrança. O histórico foi atualizado.';
      }
      render();
    } finally { generate.disabled=false; }
  });
})();
