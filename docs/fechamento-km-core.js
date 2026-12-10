(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.FrotaFechamentoKm = api;
})(typeof globalThis === 'undefined' ? this : globalThis, function () {
  'use strict';

  const TRABALHO = 'Viagem de trabalho';
  const ORIGEM = 'fechamento_km_semanal';
  const TIPO = 'Fechamento semanal de KM';
  const positive = value => Number.isFinite(Number(value)) && Number(value) > 0 ? Number(value) : 0;
  const cents = value => Math.round((Number(value) || 0) * 100);
  const money = value => cents(value) / 100;
  const tripDay = trip => trip.data_fim || trip.data || '';

  function validDay(value) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value || ''))) return false;
    const date = new Date(value + 'T00:00:00Z');
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
  }

  function addDays(day, amount) {
    if (!validDay(day)) throw new Error('Informe uma data válida.');
    const date = new Date(day + 'T00:00:00Z');
    date.setUTCDate(date.getUTCDate() + amount);
    return date.toISOString().slice(0, 10);
  }

  function weekStart(day) {
    if (!validDay(day)) throw new Error('Informe uma data válida.');
    const date = new Date(day + 'T00:00:00Z');
    const weekday = (date.getUTCDay() + 6) % 7;
    return addDays(day, -weekday);
  }

  function tripKilometers(trip) {
    const initial = Number(trip?.km_inicial);
    const final = Number(trip?.km_final);
    if (!Number.isFinite(initial) || !Number.isFinite(final) || final < initial) return 0;
    return final - initial;
  }

  function deduplicateTrips(trips) {
    const ids = new Set();
    const readings = new Set();
    const unique = [];
    let duplicateCount = 0;
    for (const trip of trips || []) {
      if (!trip || typeof trip !== 'object') continue;
      const id = String(trip.id || '');
      if (id && ids.has(id)) { duplicateCount++; continue; }
      if (id) ids.add(id);
      const initial = Number(trip.km_inicial), final = Number(trip.km_final);
      if (trip.veiculo_id && validDay(tripDay(trip)) && Number.isFinite(initial) &&
          Number.isFinite(final) && final > initial) {
        const reading = [trip.motorista_id, trip.veiculo_id, tripDay(trip), initial, final].join('|');
        if (readings.has(reading)) { duplicateCount++; continue; }
        readings.add(reading);
      }
      unique.push(trip);
    }
    return { trips:unique, duplicateCount };
  }

  function dailyAmount(trip, driver, vehicle, splitVehicleDay) {
    const saved = positive(trip.valor);
    if (trip.modalidade_diaria === 'combinada') return saved;
    const daily = positive(trip.diaria_veiculo_snapshot) || positive(vehicle?.diaria_trabalho) ||
      positive(driver.diaria_padrao);
    if (trip.modalidade_diaria === 'meia') return saved || money(daily / 2);
    const amount = saved || daily;
    return splitVehicleDay ? money(amount / 2) : amount;
  }

  function aggregateDaily(trips, driver, vehiclesById) {
    const byDay = new Map();
    for (const trip of trips) {
      const day = tripDay(trip);
      if (!byDay.has(day)) byDay.set(day, []);
      byDay.get(day).push(trip);
    }
    const daily = [];
    let totalCents = 0;
    for (const [day, rows] of byDay) {
      const vehicles = new Set(rows.map(row => row.veiculo_id).filter(Boolean));
      const byVehicle = new Map();
      let unlinkedCents = 0;
      for (const trip of rows) {
        const vehicle = vehiclesById.get(trip.veiculo_id) || {};
        if (trip.modalidade_diaria === 'combinada') {
          unlinkedCents += cents(positive(trip.valor));
          continue;
        }
        const amountCents = cents(dailyAmount(trip, driver, vehicle, vehicles.size > 1));
        if (!trip.veiculo_id) unlinkedCents += amountCents;
        else byVehicle.set(trip.veiculo_id, Math.max(byVehicle.get(trip.veiculo_id) || 0, amountCents));
      }
      const amountCents = unlinkedCents + [...byVehicle.values()].reduce((sum, value) => sum + value, 0);
      totalCents += amountCents;
      daily.push({ day, amount:amountCents / 100, vehicleCount:vehicles.size });
    }
    return { amount:totalCents / 100, days:daily };
  }

  function calculate({ trips = [], driver = {}, vehicles = [], start }) {
    const firstDay = weekStart(start);
    const lastDay = addDays(firstDay, 5);
    const vehiclesById = new Map((vehicles || []).map(vehicle => [vehicle.id, vehicle]));
    const selected = (trips || []).filter(trip => trip?.status === 'Concluída' &&
      (trip.tipo_uso || TRABALHO) === TRABALHO && trip.motorista_id === driver.id &&
      validDay(tripDay(trip)) && tripDay(trip) >= firstDay && tripDay(trip) <= lastDay);
    const deduped = deduplicateTrips(selected);
    const rows = deduped.trips.sort((a,b) => tripDay(a).localeCompare(tripDay(b)) ||
      String(a.hora_fim || a.hora || '').localeCompare(String(b.hora_fim || b.hora || '')) ||
      String(a.veiculo_id || '').localeCompare(String(b.veiculo_id || '')) || String(a.id || '').localeCompare(String(b.id || '')));
    const daily = aggregateDaily(rows, driver, vehiclesById);
    const km = rows.reduce((sum, trip) => sum + tripKilometers(trip), 0);
    const rate = positive(driver.excedente_valor_km);
    const goal = positive(driver.meta_diaria_km);
    const workdays = new Set(rows.map(tripDay));
    const allowance = goal ? goal * workdays.size : rate ? daily.amount / rate : 0;
    const excess = Math.max(0, km - allowance);
    const extra = rate ? money(excess * rate) : 0;
    const total = rate ? money(daily.amount + extra) : 0;
    const missingCombined = rows.filter(trip => trip.modalidade_diaria === 'combinada' && !positive(trip.valor));
    const vehicleIds = new Set(rows.map(trip => trip.veiculo_id).filter(Boolean));
    const readings = rows.map(trip => ({
      viagem_id:trip.id || null,
      data:tripDay(trip),
      veiculo_id:trip.veiculo_id || null,
      veiculo:(vehiclesById.get(trip.veiculo_id)?.modelo || vehiclesById.get(trip.veiculo_id)?.placa || 'Veículo'),
      km_inicial:Number.isFinite(Number(trip.km_inicial)) ? Number(trip.km_inicial) : null,
      km_final:Number.isFinite(Number(trip.km_final)) ? Number(trip.km_final) : null,
      km_rodados:tripKilometers(trip)
    }));
    const first = readings[0], last = readings[readings.length - 1];
    return {
      start:firstDay, end:lastDay, trips:rows, readings, daily:daily.days,
      duplicateCount:deduped.duplicateCount, workdays:workdays.size,
      km, allowance, excess, rate, dailyTotal:daily.amount, extraTotal:extra, total,
      kmInitial:vehicleIds.size === 1 ? first?.km_inicial ?? null : null,
      kmFinal:vehicleIds.size === 1 ? last?.km_final ?? null : null,
      missingCombined:missingCombined.length,
      canGenerate:rows.length > 0 && !missingCombined.length && rate > 0 && total > 0
    };
  }

  function chargeKey(driverId, start) { return String(driverId || '') + ':' + weekStart(start); }

  function findCharge(pendencias, driverId, start) {
    const key = chargeKey(driverId, start);
    return (pendencias || []).find(item => item.origem === ORIGEM && item.fechamento_km_chave === key);
  }

  function createCharge({ id, driver, result, createdAt }) {
    if (!id || !driver?.id || !result?.canGenerate) throw new Error('Este fechamento ainda não pode gerar uma cobrança.');
    const snapshot = {
      versao:1, periodo_inicio:result.start, periodo_fim:result.end,
      km_inicial:result.kmInitial, km_final:result.kmFinal,
      km_rodados:result.km, franquia_km:result.allowance, km_excedente:result.excess,
      valor_km:result.rate, valor_diarias:result.dailyTotal,
      valor_excedente:result.extraTotal, valor_total:result.total,
      dias_trabalhados:result.workdays, leituras:result.readings.map(row => ({...row})),
      diarias_por_dia:result.daily.map(row => ({...row})),
      fechada_em:createdAt
    };
    const period = result.start.split('-').reverse().join('/') + ' a ' + result.end.split('-').reverse().join('/');
    return {
      id, motorista_id:driver.id, tipo:TIPO,
      descricao:`Semana ${period} · ${result.km.toLocaleString('pt-BR')} km · ${result.excess.toLocaleString('pt-BR')} km excedentes × ${result.rate.toLocaleString('pt-BR',{style:'currency',currency:'BRL'})}/km`,
      vencimento:result.end, data_lancamento:createdAt,
      valor:result.total, origem:ORIGEM,
      fechamento_km_chave:chargeKey(driver.id,result.start),
      fechamento_km_snapshot:snapshot,
      criado_em:createdAt, alterado_em:createdAt
    };
  }

  function paymentStats(charge, baixas = []) {
    const rows = (baixas || []).filter(item => item.pendencia_id === charge.id);
    const discount = rows.filter(item => item.tipo_lancamento === 'desconto_produtividade')
      .reduce((sum,item) => sum + positive(item.valor),0);
    const paid = rows.filter(item => item.tipo_lancamento !== 'desconto_produtividade')
      .reduce((sum,item) => sum + positive(item.valor),0);
    const balance = Math.max(0, money(positive(charge.valor) - paid - discount));
    return { paid:money(paid), discount:money(discount), balance,
      status:balance === 0 ? (discount > 0 && paid === 0 ? 'Quitada com desconto' : 'Quitada') : paid > 0 ? 'Pagamento parcial' : 'Pendente' };
  }

  function weeksFor(driverId, trips = [], pendencias = []) {
    const weeks = new Set();
    for (const trip of trips) {
      if (trip?.motorista_id !== driverId || trip.status !== 'Concluída' ||
          (trip.tipo_uso || TRABALHO) !== TRABALHO || !validDay(tripDay(trip))) continue;
      weeks.add(weekStart(tripDay(trip)));
    }
    for (const charge of pendencias) {
      if (charge?.origem !== ORIGEM || charge.motorista_id !== driverId) continue;
      const start = charge.fechamento_km_snapshot?.periodo_inicio;
      if (validDay(start)) weeks.add(weekStart(start));
    }
    return [...weeks].sort((a,b) => b.localeCompare(a));
  }

  return Object.freeze({ TRABALHO, ORIGEM, TIPO, validDay, addDays, weekStart, tripDay,
    tripKilometers, deduplicateTrips, aggregateDaily, calculate, chargeKey, findCharge,
    createCharge, paymentStats, weeksFor });
});
