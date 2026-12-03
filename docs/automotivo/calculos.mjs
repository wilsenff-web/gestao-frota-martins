export const moeda = centavos => new Intl.NumberFormat('pt-BR', {
  style: 'currency', currency: 'BRL'
}).format(centavos / 100);

export function centavos(valor) {
  const texto = String(valor).trim().replace(',', '.');
  if (!/^\d{1,7}(?:\.\d{1,2})?$/.test(texto)) throw new Error('Informe um valor com até duas casas decimais.');
  const [reais, decimal = ''] = texto.split('.');
  return Number(reais) * 100 + Number(decimal.padEnd(2, '0'));
}

export function totais(itens, tipo, valor) {
  const subtotal = itens.reduce((soma, item) => {
    if (!Number.isInteger(item.quantidade) || item.quantidade < 1 || item.quantidade > 9999 ||
        !Number.isInteger(item.unitario_centavos) || item.unitario_centavos < 0 || item.unitario_centavos > 999999999) {
      throw new Error('Confira a quantidade e o valor unitário.');
    }
    return soma + item.quantidade * item.unitario_centavos;
  }, 0);
  const desconto = tipo === 'percentual'
    ? Number((BigInt(subtotal) * BigInt(valor) + 5000n) / 10000n)
    : valor;
  if (desconto < 0 || desconto > subtotal || (tipo === 'percentual' && valor > 10000)) {
    throw new Error('Confira o desconto informado.');
  }
  return { subtotal, desconto, total: subtotal - desconto };
}

export function numero(valor) {
  return String(valor).padStart(4, '0');
}

export function chavePix(emitente) {
  const contato = String(emitente.contato ?? '').trim();
  return String(emitente.pix ?? '').trim() ||
    (contato.match(/^(?:chave\s+)?pix(?:\s+(?:e|\/)\s*telefone)?(?:\s*[:–-]\s*|\s+)(.+)$/i)?.[1] || '');
}

export function mensagem(doc, titulo = 'ORÇAMENTO', emitente = {}) {
  const cliente = doc.cliente_snapshot;
  const veiculo = doc.veiculo_snapshot;
  const separador = '━━━━━━━━━━━━━━━━━━';
  const campos = (dados, chaves) => chaves.flatMap(([chave, rotulo]) => dados[chave] ? [rotulo + ': ' + dados[chave]] : []);
  const blocos = [['📋 *' + titulo + ' Nº ' + numero(doc.numero) + '*', separador],
    ['👤 *CLIENTE*', ...campos(cliente, [['nome','Nome'],['telefone','Telefone']])],
    ['🚗 *VEÍCULO*', ...campos(veiculo, [['modelo','Modelo'],['placa','Placa'],['ano','Ano'],['cor','Cor']])]];
  for (const [tipo, rotulo] of [['mao_de_obra','🛠️ *SERVIÇOS*'],['peca','🔧 *PEÇAS*'],['outro','*DEMAIS CUSTOS*']]) {
    const itens = doc.itens.filter(item => item.tipo === tipo);
    if (itens.length) blocos.push([rotulo, ...itens.map(item => '• ' + item.descricao + (item.quantidade > 1 ? ' × ' + item.quantidade : '') + ': ' + moeda(item.quantidade * item.unitario_centavos))]);
  }
  blocos.push([separador, ...(doc.desconto_centavos ? ['Desconto: ' + moeda(doc.desconto_centavos)] : []),
    '💰 *TOTAL GERAL: ' + moeda(doc.total_centavos) + '*']);
  blocos.push(['📅 Data: ' + doc.emissao.split('-').reverse().join('/'), '📌 Validade: ' + doc.validade_dias + (doc.validade_dias === 1 ? ' dia' : ' dias'), ...(doc.observacoes ? [doc.observacoes] : [])]);
  const pix = chavePix(emitente);
  const contato = String(emitente.contato ?? '').trim();
  const contatoEhPix = Boolean(chavePix({contato}));
  const dadosEmitente = [emitente.empresa, contatoEhPix ? '' : contato, emitente.endereco, pix ? 'Chave Pix: ' + pix : '']
    .map(valor => String(valor ?? '').trim()).filter(Boolean);
  if (dadosEmitente.length) blocos.push(['🏢 *EMITENTE*', ...dadosEmitente]);
  blocos.push(['Obrigado pela preferência!']);
  return blocos.map(bloco => bloco.join('\n')).join('\n\n');
}

export function whatsapp(texto, telefone = '') {
  const digitos = telefone.replace(/\D/g, '');
  const destino = digitos.length === 10 || digitos.length === 11 ? '55' + digitos : /^55\d{10,11}$/.test(digitos) ? digitos : '';
  return 'https://wa.me/' + destino + (texto ? '?text=' + encodeURIComponent(texto) : '');
}
