import { gerarPdf } from './pdf.mjs';
import { centavos, chavePix, mensagem, moeda, numero, totais, whatsapp } from './calculos.mjs';

const rotulos = {
  rascunho:'Rascunho', aguardando_aprovacao:'Aguardando aprovação', aprovado:'Aprovado',
  em_execucao:'Em execução', concluido:'Concluído', cancelado:'Cancelado'
};
const tipos = {mao_de_obra:'Mão de obra', peca:'Peça', outro:'Demais custos'};
const telas = ['Novo orçamento','Ordens de serviço','Clientes','Veículos de clientes','Catálogo de serviços',
  'Tabela de preços','Histórico de orçamentos','Configurações do módulo'];
const categorias = ['Motor e retífica','Óleos e filtros','Sistema de freios','Suspensão e direção',
  'Câmbio e embreagem','Elétrica e eletrônica','Sistema de arrefecimento','Ar-condicionado',
  'Funilaria e pintura','Portas, vidros e fechaduras','Pneus e rodas','Injeção e alimentação',
  'Escapamento','Diagnósticos e revisões','Estética automotiva','Outros serviços'];

export function montar({ host, api, frota, esc, empresa }) {
  const state = { tela:0, itens:[], doc:null, busca:'' };
  const clientes = () => state.clientes || [];
  const veiculos = () => state.veiculos || [];
  const servicos = () => state.servicos || [];
  const byId = (lista, id) => lista.find(x => x.id === id);
  const opcao = (v, t, selecionado) => `<option value="${esc(v)}" ${v === selecionado ? 'selected' : ''}>${esc(t)}</option>`;
  const input = (rotulo, name, val = '', extra = '') =>
    `<label>${rotulo}<input class="control" name="${name}" value="${esc(val ?? '')}" ${extra}></label>`;
  const select = (rotulo, name, options, required = false) => `<label>${rotulo}<select class="control" name="${name}" ${required ? 'required' : ''}>${options}</select></label>`;
  const botao = (txt, acao, id = '') => `<button type="button" class="mini" data-auto="${acao}" data-id="${esc(id)}">${txt}</button>`;
  const salvar = '<button type="submit" class="btn">Salvar</button>';
  const campoObservacoes = value => `<label>Observações<textarea class="control" name="observacoes">${esc(value || '')}</textarea></label>`;
  const preco = (id, nivel = 'padrao') => state.precos.find(x => x.servico_id === id && x.complexidade === nivel);
  const consulta = async query => {
    const {data,error} = await query;
    if (error) throw Object.assign(new Error(error.message),{code:error.code});
    return data;
  };
  const contextoManutencao = veiculo => consulta(api.rpc('auto_contexto_manutencao',{p_veiculo:veiculo}));
  async function mostrarKm(form) {
    const campo = form.elements.veiculo;
    const selecao = campo.value;
    const aviso = form.querySelector('[data-km-frota]');
    if (!selecao.startsWith('f:')) { aviso.textContent = ''; return; }
    aviso.textContent = 'Consultando o KM da frota…';
    try {
      const {km} = await contextoManutencao(selecao.slice(2));
      if (campo.value === selecao) aviso.textContent = km == null ? 'Veículo sem KM registrado.' :
        'KM atual da frota: ' + Number(km).toLocaleString('pt-BR') + ' km.';
    } catch {
      if (campo.value === selecao) aviso.textContent = 'Não foi possível consultar o KM da frota.';
    }
  }
  async function carregar() {
    const tabelas = { clientes:'clientes', veiculos:'veiculos', servicos:'servicos', precos:'precos',
      config:'config', orcamentos:'orcamentos', ordens:'ordens', manutencoes:'manutencoes' };
    await Promise.all(Object.entries(tabelas).map(async ([key, table]) => {
      const query = api.from('auto_' + table);
      if (key === 'precos') {
        const rows = [];
        for (let pos = 0;; pos += 500) {
          const lote = await consulta(api.from('auto_precos').select('*, atual:auto_referencias!auto_precos_servico_id_referencia_id_fkey(*)')
            .order('servico_id').order('complexidade').range(pos,pos+499));
          rows.push(...lote);
          if (lote.length < 500) break;
        }
        state.precos = rows;
      }
      else if (key === 'config') state.config = await consulta(query.select('*').single());
      else if (key === 'manutencoes') state[key] = await consulta(query.select('ordem_id'));
      else if (key === 'ordens') {
        const rows = [];
        for (let pos = 0;; pos += 500) {
          const lote = await consulta(api.from('auto_ordens').select('*').order('numero',{ascending:false}).range(pos,pos+499));
          rows.push(...lote);
          if (lote.length < 500) break;
        }
        state.ordens = rows;
      }
      else if (key === 'orcamentos') state.orcamentos = await consulta(query.select('*').order('numero',{ascending:false}).limit(100));
      else state[key] = await consulta(query.select('*').order(key === 'veiculos' ? 'modelo' : 'nome').limit(1000));
    }));
  }
  function editor() {
    const d = state.doc || {};
    const car = d.veiculo_frota_id ? 'f:' + d.veiculo_frota_id : d.veiculo_cliente_id ? 'c:' + d.veiculo_cliente_id : '';
    return `<form data-form="orcamento" class="auto-form">
      <div class="auto-grid">
      ${select('Cliente','cliente_id',opcao('','Selecione',d.cliente_id) + clientes().map(x => opcao(x.id,x.nome,d.cliente_id)).join(''),true)}
      ${select('Veículo','veiculo',opcao('','Selecione',car) + frota().map(x => opcao('f:' + x.id,'Frota · ' + x.modelo + ' · ' + x.placa,car)).join('') +
        veiculos().filter(x => x.cliente_id === d.cliente_id).map(x => opcao('c:' + x.id,x.modelo + ' · ' + (x.placa || 'Sem placa'),car)).join(''),true)}
      ${input('Validade em dias','validade_dias',d.validade_dias ?? state.config.validade_dias,'type="number" min="1" max="365" required')}
      ${select('Complexidade','complexidade',[['padrao','Padrão'],['intermediaria','Intermediária'],['alta','Alta']].map(([v,t]) => opcao(v,t,d.complexidade ?? 'padrao')).join(''))}
      </div>
      <div data-km-frota role="status"></div>
      <div class="auto-actions">${botao('Cadastrar cliente','atalho','2')}${botao('Cadastrar veículo de cliente','atalho','3')}</div>
      <div data-busca-servicos>
        ${input('Buscar serviços','busca',state.busca,'type="search" autocomplete="off"')}
        <div data-adicao role="status"></div>
        <div data-resultados></div>
      </div>
      <div class="auto-actions">${botao('Adicionar peça','item','peca')}${botao('Adicionar outro custo','item','outro')}${botao('Adicionar serviço manual','item','mao_de_obra')}</div>
      <div data-itens></div>
      <div class="auto-grid">
      ${select('Tipo de desconto','desconto_tipo',opcao('centavos','Em reais',d.desconto_tipo ?? 'centavos')+opcao('percentual','Percentual',d.desconto_tipo))}
      ${input('Desconto','desconto',d.desconto_valor ? (d.desconto_tipo === 'percentual' ? d.desconto_valor : d.desconto_valor / 100) : '0','inputmode="decimal" required')}
      </div>
      ${campoObservacoes(d.observacoes)}
      <output data-total aria-live="polite"></output>
      <div data-erro-orcamento role="alert"></div>
      ${salvar}
      </form>`;
  }
  function atualizarItens() {
    host.querySelector('[data-itens]').innerHTML = state.itens.map((x,i) =>
      `<fieldset><legend>${tipos[x.tipo]}</legend><div class="auto-grid">
      ${input('Descrição','descricao',x.descricao,'required maxlength="220"')}
      ${input('Quantidade','quantidade',x.quantidade,'type="number" min="1" max="9999" required')}
      ${input('Valor unitário (R$)','valor',x.valor,'inputmode="decimal" required')}
      </div><div class="auto-actions">${botao('Remover','remover',String(i))}
      ${x.servico_id ? botao('Salvar valor como padrão','padrao',String(i)) : ''}</div></fieldset>`).join('');
    atualizarTotal();
  }
  function lerItens() {
    return Array.from(host.querySelectorAll('[data-itens] fieldset'), (el,i) => ({
      ...state.itens[i], descricao:el.querySelector('[name=descricao]').value,
      quantidade:Number(el.querySelector('[name=quantidade]').value), valor:el.querySelector('[name=valor]').value
    }));
  }
  const itensEnvio = () => lerItens().map(({valor,...item}) => ({...item,unitario_centavos:centavos(valor)}));
  function atualizarTotal() {
    const form = host.querySelector('[data-form=orcamento]');
    const output = form.querySelector('[data-total]');
    try {
      const t = totais(itensEnvio(),form.elements.desconto_tipo.value,centavos(form.elements.desconto.value));
      output.textContent = 'Subtotal ' + moeda(t.subtotal) + ' · Desconto ' + moeda(t.desconto) + ' · Total ' + moeda(t.total);
    } catch (e) { output.textContent = e.message; }
  }
  function guardarRascunho() {
    const form = host.querySelector('[data-form=orcamento]');
    if (!form) return;
    const values = Object.fromEntries(new FormData(form));
    state.itens = lerItens();
    state.doc = {...state.doc, cliente_id:values.cliente_id, complexidade:values.complexidade,
      observacoes:values.observacoes, validade_dias:values.validade_dias, desconto_tipo:values.desconto_tipo,
      desconto_valor:values.desconto_tipo === 'percentual' ? Number(values.desconto) : Number(values.desconto) * 100,
      veiculo_frota_id:values.veiculo.startsWith('f:') ? values.veiculo.slice(2) : null,
      veiculo_cliente_id:values.veiculo.startsWith('c:') ? values.veiculo.slice(2) : null};
  }
  function pesquisa(valor) {
    const destino = host.querySelector('[data-resultados]');
    if (!destino) return;
    destino.scrollTop = 0;
    if (!state.buscaAberta) {
      destino.replaceChildren();
      return;
    }
    const normalizar = texto => texto.toLocaleLowerCase('pt-BR').normalize('NFD')
      .replace(/\p{Diacritic}/gu,'').replace(/[^a-z0-9]+/g,' ').trim();
    const busca = normalizar(valor);
    const palavras = busca.split(' ').filter(t => t && !['e','de','do','da','o','a','dos','das','para'].includes(t));
    // Cada termo digitado, inclusive "substituir", participa da busca.
    // Assim, "SU" encontra "Substituir" e a palavra completa não vira busca vazia.
    const termos = [...new Set(palavras)];
    const pontuar = nome => {
      const tokens = nome.split(' ');
      let pontuacao = 0;
      for (const termo of termos) {
        if (tokens.includes(termo)) pontuacao += 3;
        else if (tokens.some(t => t.startsWith(termo))) pontuacao += 2;
        else if (nome.includes(termo)) pontuacao++;
      }
      return pontuacao;
    };
    const disponiveis = servicos().filter(x => x.ativo).map(item => {
      const nome = normalizar(item.nome);
      return {item, prefixo: busca && nome.startsWith(busca) ? 1 : 0, pontos:pontuar(nome)};
    })
      .filter(({prefixo,pontos}) => !termos.length || prefixo || pontos > 0)
      .sort((a,b) => b.prefixo-a.prefixo || b.pontos-a.pontos || a.item.nome.localeCompare(b.item.nome,'pt-BR'));
    const complexidade = host.querySelector('[name=complexidade]').value;
    destino.innerHTML = disponiveis.map(({item:x}) => {
      const atual = preco(x.id,complexidade)?.atual;
      return `<div class="auto-linha"><span>${esc(x.nome)} · ${atual ? moeda(atual.preco_centavos) : 'Sob consulta'}</span>${botao('Adicionar','servico',x.id)}</div>`;
    }).join('') || '<p>Nenhum serviço encontrado.</p>';
  }
  function cadastros(veiculo) {
    const row = state.editar || {};
    const form = veiculo ?
      select('Cliente','cliente_id',opcao('','Selecione',row.cliente_id)+clientes().map(x=>opcao(x.id,x.nome,row.cliente_id)).join('')) +
      input('Modelo','modelo',row.modelo,'required') + input('Placa','placa',row.placa) +
      input('Ano','ano',row.ano,'type="number" min="1886" max="2200"') + input('Cor','cor',row.cor) +
      input('Chassi','chassi',row.chassi) + input('Quilometragem','km',row.km,'type="number" min="0"') :
      input('Nome','nome',row.nome,'required') + input('CPF/CNPJ','documento',row.documento) +
      input('Telefone','telefone',row.telefone,'type="tel"') + input('Endereço','endereco',row.endereco) +
      input('Cidade','cidade',row.cidade) + input('UF','uf',row.uf,'maxlength="2"');
    return `<form class="auto-form" data-form="${veiculo?'veiculo':'cliente'}"><div class="auto-grid">${form}</div>
      ${campoObservacoes(row.observacoes)}${salvar} ${state.editar ? botao('Cancelar edição','cancelar-edicao') : ''}</form>` +
      (veiculo ? veiculos() : clientes()).map(x => `<div class="auto-linha"><span>${esc(x.nome || x.modelo + ' · ' + (x.placa || 'Sem placa'))}</span>${botao('Editar','cadastro',x.id)}</div>`).join('');
  }
  function catalogo() {
    const row = state.editar || {};
    return `<form class="auto-form" data-form="servico"><div class="auto-grid">
      ${input('Nome','nome',row.nome,'required')}${select('Categoria','categoria',categorias.map(x=>opcao(x,x,row.categoria)).join(''))}</div>
      ${salvar} ${state.editar ? botao('Cancelar edição','cancelar-edicao') : ''}</form>
      ${categorias.map(c => {
        const rows = servicos().filter(x => x.categoria === c).sort((a,b)=>a.nome.localeCompare(b.nome,'pt-BR'));
        return rows.length ? `<details><summary>${c} · ${rows.length}</summary>${rows.map(x =>
          `<div class="auto-linha"><span>${esc(x.nome)}${x.ativo?'':' · Inativo'}</span><div class="auto-actions">
          ${botao(x.favorito?'Remover favorito':'Favoritar','favorito',x.id)}${botao(x.ativo?'Desativar':'Ativar','ativo',x.id)}
          ${botao('Editar','editar-servico',x.id)}${botao('Excluir','excluir-servico',x.id)}</div></div>`).join('')}</details>` : '';
      }).join('')}`;
  }
  function precos() {
    return `<details><summary>Reajustar ou restaurar preços</summary><form class="auto-form" data-form="reajuste">
      <div class="auto-grid">
      ${select('Ação','acao',[['percentual','Reajuste percentual'],['originais','Restaurar preços originais']].map(([v,t])=>opcao(v,t,'percentual')).join(''))}
      ${select('Categoria','categoria',opcao('','Todas','')+categorias.map(x=>opcao(x,x,'')).join(''))}
      ${input('Percentual','percentual','','type="number" step="0.01" min="-100" max="1000"')}</div>
      <button type="submit" class="btn">Aplicar</button></form></details>
      <form class="auto-form" data-form="preco"><div class="auto-grid">
      ${select('Serviço','servico_id',opcao('','Selecione','')+servicos().map(x=>opcao(x.id,x.nome,'')).join(''))}
      ${select('Complexidade','complexidade',[['padrao','Padrão'],['intermediaria','Intermediária'],['alta','Alta']].map(([v,t])=>opcao(v,t,'padrao')).join(''))}
      ${select('Natureza','natureza',[['ajuste_administrativo','Preço definido pela oficina'],['cotacao_local','Cotação local'],['referencia_publica','Referência pública']].map(([v,t])=>opcao(v,t,'ajuste_administrativo')).join(''))}
      ${input('Preço fixo por serviço (R$)','preco','','inputmode="decimal" required')}
      ${input('Fonte','fonte','','required')}${input('Endereço da fonte','url','','type="url"')}
      ${input('Região','regiao','','required')}${input('Data da referência','data_referencia','','type="date" required')}</div>
      ${campoObservacoes('')}${salvar}</form>` + servicos().map(x => {
        const p = preco(x.id)?.atual;
        const referencia = p?.natureza === 'referencia_publica';
        const fonte = referencia && /^https?:\/\//i.test(p.url || '')
          ? ` <a href="${esc(p.url)}" target="_blank" rel="noopener noreferrer">Ver fonte</a>` : '';
        return `<div class="auto-linha"><span>${esc(x.nome)}</span><span>${p ? moeda(p.preco_centavos) + (referencia ? ' · Sugestão de mão de obra' : ' · ' + esc(p.natureza.replaceAll('_',' '))) : 'Preço sob consulta'}${fonte}</span></div>`;
      }).join('');
  }
  function historico(ordem) {
    const convertidos = new Set(state.ordens.map(x => x.orcamento_id));
    const rows = ordem ? state.ordens : state.orcamentos.filter(x => !convertidos.has(x.id));
    const acoes = {aguardando_aprovacao:'Aguardar aprovação',aprovado:'Aprovar e gerar ordem',
      em_execucao:'Iniciar execução',concluido:'Concluir',cancelado:'Cancelar'};
    return rows.map(d => {
      const doc = ordem ? d.snapshot : d;
      const proximos = ordem ? {aprovado:['em_execucao','cancelado'],em_execucao:['concluido','cancelado']} :
        {rascunho:['aguardando_aprovacao','aprovado','cancelado'],aguardando_aprovacao:['aprovado','cancelado'],aprovado:['cancelado']};
      return `<article class="auto-documento" data-documento-id="${esc(d.id)}"><header><strong>Nº ${numero(d.numero)} · ${esc(doc.cliente_snapshot.nome)}</strong>
        <span>${rotulos[d.status]} · ${moeda(doc.total_centavos)}</span></header><div class="auto-actions">
        ${botao(ordem ? 'Ver ordem de serviço' : 'Ver documento','ver',d.id)}
        ${ordem && d.status === 'concluido' && doc.veiculo_frota_id ?
          (state.manutencoes.some(x=>x.ordem_id===d.id) ? '<span>Registrada na manutenção</span>' : botao('Registrar na manutenção da frota','manutencao',d.id)) : ''}
        ${ordem ? '' : botao('Duplicar','duplicar',d.id) + (d.status === 'aprovado' ? botao('Gerar ordem de serviço','converter',d.id) :
           d.status !== 'cancelado' ? botao('Editar','editar',d.id) : '')}
        ${(proximos[d.status] || []).map(s=>botao(acoes[s],'status',d.id + ':' + s)).join('')}
        </div></article>`;
    }).join('') || (ordem ? '<p>Nenhuma ordem de serviço registrada.</p>' : '<p>Nenhum orçamento sem ordem de serviço.</p>');
  }
  function config() {
    if (state.configEdicaoFechada) return botao('Editar configurações','editar-config');
    const d = state.config;
    return `<form class="auto-form" data-form="config"><div class="auto-grid">
      ${input('Empresa','empresa',d.empresa || empresa(),'required')}${input('CPF/CNPJ','documento',d.documento)}
      ${input('Contato','contato',chavePix({contato:d.contato}) ? '' : d.contato)}${input('Chave Pix','pix',chavePix(d))}${input('Endereço','endereco',d.endereco)}
      ${input('URL do logotipo','logotipo',d.logotipo,'type="url"')}
      ${input('Validade padrão em dias','validade_dias',d.validade_dias,'type="number" min="1" max="365" required')}</div>${salvar}</form>`;
  }
  function desenhar(aviso = '') {
    const render = [editor,()=>historico(true),()=>cadastros(false),()=>cadastros(true),catalogo,precos,()=>historico(false),config];
    host.innerHTML = `<h1>Orçamentos Automotivos</h1><nav class="auto-actions" aria-label="Orçamentos Automotivos">${telas.map((t,i) =>
      `<button type="button" class="mini" data-auto="tela" data-id="${i}" aria-pressed="${i===state.tela}">${t}</button>`).join('')}</nav>
      <section><h2>${telas[state.tela]}</h2><div data-aviso role="status"${state.tela === 7 && aviso === 'Configurações salvas.' ? ' class="auto-aviso-sucesso"' : ''}>${esc(aviso)}</div>${render[state.tela]()}</section>`;
    if (state.tela === 0) { atualizarItens(); pesquisa(state.busca); void mostrarKm(host.querySelector('[data-form=orcamento]')); }
  }
  async function enviar(form) {
    const values = Object.fromEntries(new FormData(form));
    const kind = form.dataset.form;
    if (kind === 'orcamento') {
      const itens = itensEnvio();
      if (!itens.length) throw new Error('Adicione pelo menos um item.');
      const cliente = byId(clientes(), values.cliente_id);
      const [origem, id] = values.veiculo.split(':');
      const carro = byId(origem === 'f' ? frota() : veiculos(),id);
      if (!cliente || !carro) throw new Error('Selecione cliente e veículo.');
      const desconto = centavos(values.desconto);
      totais(itens,values.desconto_tipo,desconto);
      const {nome,telefone,cidade,uf,endereco,documento} = cliente;
      const {modelo,placa,ano,cor,chassi} = carro;
      const km = origem === 'f' ? (await contextoManutencao(id)).km : carro.km;
      const row = { cliente_id:cliente.id, veiculo_cliente_id:origem==='c'?id:null, veiculo_frota_id:origem==='f'?id:null,
        cliente_snapshot:{nome,telefone,cidade,uf,endereco,documento},
        veiculo_snapshot:{modelo,placa,ano,cor,km,chassi},
        itens, desconto_tipo:values.desconto_tipo, desconto_valor:values.desconto_tipo==='centavos'?desconto:desconto/100,
        validade_dias:Number(values.validade_dias), observacoes:values.observacoes };
      const table = api.from('auto_orcamentos');
      const salvo = await consulta((state.doc?.id ? table.update(row).eq('id',state.doc.id) : table.insert(row)).select().single());
      state.doc = null; state.itens = []; state.tela = 6;
      return 'Orçamento nº ' + numero(salvo.numero) + ' salvo.';
    }
    if (kind === 'reajuste') {
      if (values.acao === 'percentual' && values.percentual === '') throw new Error('Informe o percentual.');
      if (!confirm('Aplicar a alteração aos preços padrão selecionados?')) return '';
      const alterados = await consulta(api.rpc('auto_reajustar_precos',{p_acao:values.acao,
        p_categoria:values.categoria || null,p_percentual:values.percentual ? Number(values.percentual) : null}));
      return alterados + ' preços atualizados.';
    }
    if (kind === 'preco') {
      if (!values.servico_id) throw new Error('Selecione o serviço.');
      const {complexidade,preco:valor,...row} = values;
      row.preco_centavos = centavos(valor);
      await consulta(api.rpc('auto_salvar_preco',{p_referencia:row,p_complexidade:complexidade}));
      return 'Preço salvo.';
    }
    if (kind === 'config') {
      await consulta(api.from('auto_config').update(values).eq('id',true).select('id').single());
      state.configEdicaoFechada = true;
      return 'Configurações salvas.';
    }
    const table = api.from('auto_' + ({cliente:'clientes',veiculo:'veiculos',servico:'servicos'})[kind]);
    if (kind === 'veiculo') {
      if (!values.cliente_id) throw new Error('Selecione o cliente.');
      for (const campo of ['ano','km']) values[campo] = values[campo] === '' ? null : Number(values[campo]);
    }
    if (kind === 'cliente') values.uf = values.uf.trim().toUpperCase() || null;
    const query = state.editar ? table.update(values).eq('id',state.editar.id) : table.insert(values);
    const item = await consulta(query.select('id').single());
    state.editar = null;
    if (state.retorno) {
      state.doc = {...state.doc,...(kind === 'cliente' ? {cliente_id:item.id,veiculo_cliente_id:null} :
        {cliente_id:values.cliente_id,veiculo_cliente_id:item.id,veiculo_frota_id:null})};
      state.tela = 0;
      state.retorno = false;
    }
    return 'Cadastro salvo.';
  }
  function documento(doc, ordem, numeroOrigem) {
    const texto = mensagem(doc, ordem ? 'ORDEM DE SERVIÇO' : 'ORÇAMENTO', state.config);
    const el = document.createElement('dialog');
    el.innerHTML = `<h2>${ordem?'Ordem de serviço':'Orçamento'} nº ${numero(doc.numero)}</h2>
      ${numeroOrigem == null ? '' : `<p>Orçamento de origem nº ${esc(numero(numeroOrigem))}</p>`}
      <pre>${esc(texto)}</pre>
      <div class="auto-actions"><button type="button" class="btn" data-whatsapp>Copiar e abrir WhatsApp</button>
      <a class="mini" data-abrir-whatsapp href="${esc(whatsapp('',doc.cliente_snapshot.telefone || ''))}" target="_blank" rel="noopener noreferrer" hidden>Abrir WhatsApp</a>
      <button type="button" class="mini" data-copiar>Copiar mensagem</button>
      <button type="button" class="mini" data-imprimir>Imprimir</button>
      <button type="button" class="mini" data-pdf>Gerar PDF</button>
      <button type="button" class="mini" data-compartilhar>Compartilhar PDF</button>
      <button type="button" class="mini" data-fechar>Fechar</button></div><p data-msg role="status"></p>`;
    host.append(el);
    el.addEventListener('close',()=>el.remove(),{once:true});
    el.querySelector('[data-fechar]').onclick = () => el.close();
    const aviso = el.querySelector('[data-msg]');
    const abrirWhatsapp = el.querySelector('[data-abrir-whatsapp]');
    async function copiarMensagem() {
      try {
        await navigator.clipboard.writeText(texto);
        return true;
      } catch {
        const selecao = window.getSelection();
        const intervalo = document.createRange();
        intervalo.selectNodeContents(el.querySelector('pre'));
        selecao?.removeAllRanges();
        selecao?.addRange(intervalo);
        return false;
      }
    }
    el.querySelector('[data-copiar]').onclick = async () => {
      aviso.textContent = await copiarMensagem() ? 'Mensagem copiada.' : 'Texto selecionado. Pressione Ctrl+C para copiar.';
    };
    el.querySelector('[data-whatsapp]').onclick = async () => {
      if (!await copiarMensagem()) {
        aviso.textContent = 'Texto selecionado. Pressione Ctrl+C, abra o WhatsApp e cole na conversa.';
        abrirWhatsapp.hidden = false;
        return;
      }
      aviso.textContent = 'Mensagem copiada com os emojis. Cole na conversa do WhatsApp (Ctrl+V no computador).';
      abrirWhatsapp.hidden = false;
      const janela = window.open(abrirWhatsapp.href,'_blank');
      if (janela) janela.opener = null;
    };
    const gerar = el.querySelector('[data-pdf]');
    const compartilhar = el.querySelector('[data-compartilhar]');
    let arquivo;
    let preparando;
    let baixado = false;
    function prepararPdf() {
      preparando ??= gerarPdf(doc,state.config,ordem).then(bytes => {
        arquivo = new File([bytes],(ordem?'ordem-':'orcamento-')+numero(doc.numero)+'.pdf',{type:'application/pdf'});
        return arquivo;
      }).catch(e => { preparando = undefined; throw e; });
      return preparando;
    }
    function baixarPdf() {
      const url = URL.createObjectURL(arquivo);
      const link = document.createElement('a');
      link.download = arquivo.name;
      link.href = url;
      link.click();
      baixado = true;
      setTimeout(()=>URL.revokeObjectURL(url),60000);
    }
    function orientarAnexo() {
      if (!baixado) baixarPdf();
      aviso.textContent = 'O compartilhamento direto está indisponível aqui. Abra a pasta Downloads e anexe ' + arquivo.name + ' no WhatsApp ou em outro aplicativo.';
    }
    function aceitaArquivo() {
      try { return typeof navigator.share === 'function' && navigator.canShare?.({files:[arquivo]}); }
      catch { return false; }
    }
    gerar.onclick = async () => {
      gerar.disabled = true;
      try {
        await prepararPdf();
        baixarPdf();
        aviso.textContent = 'PDF gerado.';
      } catch (e) { aviso.textContent = e.message; }
      finally { gerar.disabled = false; }
    };
    compartilhar.onclick = async () => {
      compartilhar.disabled = true;
      try {
        if (!arquivo) {
          aviso.textContent = 'Preparando o PDF…';
          await prepararPdf();
        }
        if (!aceitaArquivo()) { orientarAnexo(); return; }
        if (navigator.userActivation?.isActive === false) {
          aviso.textContent = 'PDF pronto. Clique novamente em Compartilhar PDF.';
          return;
        }
        try {
          await navigator.share({files:[arquivo]});
          aviso.textContent = 'Compartilhamento concluído.';
        } catch (e) {
          if (e.name === 'AbortError') aviso.textContent = 'Compartilhamento cancelado.';
          else orientarAnexo();
        }
      } catch (e) { aviso.textContent = e.message; }
      finally { compartilhar.disabled = false; }
    };
    el.querySelector('[data-imprimir]').onclick = () => {
      const w = window.open('','_blank');
      if (!w) { el.querySelector('[data-msg]').textContent = 'Permita a janela de impressão.'; return; }
      w.opener = null;
      const config = state.config;
      const pix = chavePix(config);
      const logo = /^https:\/\//i.test(config.logotipo || '') ? `<img src="${esc(config.logotipo)}" alt="" height="42">` : '';
      const dados = (titulo,objeto,campos) => `<section><h2>${titulo}</h2><dl>${campos.filter(([k])=>objeto[k]!=null && objeto[k]!=='')
        .map(([k,label])=>`<dt>${label}:</dt><dd>${esc(objeto[k])}</dd>`).join('')}</dl></section>`;
      const secoes = [['mao_de_obra','Serviços'],['peca','Peças'],['outro','Demais custos']].map(([tipo,titulo])=>{
        const itens = doc.itens.filter(x=>x.tipo===tipo);
        return itens.length ? `<section><h2>${titulo}</h2><table><tbody>${itens.map(x=>`<tr><td>${esc(x.descricao)}
          ${x.quantidade!==1 ? `<small>${x.quantidade} un. × ${moeda(x.unitario_centavos)}</small>` : ''}</td>
          <td>${moeda(x.unitario_centavos*x.quantidade)}</td></tr>`).join('')}</tbody></table></section>` : '';
      }).join('');
      w.document.write(`<!doctype html><html lang="pt-BR"><meta charset="utf-8"><title>Documento nº ${numero(doc.numero)}</title>
      <style>
      *{box-sizing:border-box}html{-webkit-print-color-adjust:exact;print-color-adjust:exact}
      body{font:14px system-ui,sans-serif;color:#192129;margin:0}header{background:#0e736a;color:white;padding:20px;display:flex;justify-content:space-between;align-items:center}
      h1{margin:0 0 4px;font-size:24px;text-transform:uppercase}main{padding:20px}section{margin-bottom:12px}
      h2{margin:0 0 5px;padding:5px 10px;background:#eef2f7;color:#0e736a;font-size:15px;text-transform:uppercase;break-after:avoid}
      dl{display:grid;grid-template-columns:minmax(90px,24%) 1fr;margin:0;padding:3px 10px;gap:3px 10px}
      dt,.muted{color:#576470}dd{margin:0;overflow-wrap:anywhere}
      table{border-collapse:collapse;width:100%}td{border-bottom:1px solid #e5e9ed;padding:7px 10px}td:last-child{text-align:right;font-weight:700;white-space:nowrap}
      tr{break-inside:avoid}small{display:block;color:#576470}.total{display:flex;justify-content:space-between;gap:12px;background:#0e736a;color:white;padding:12px 10px;font-size:16px}
      .assinatura{border-top:1px solid #576470;text-align:center;color:#576470;margin:34px auto 20px;padding-top:4px;width:74%}
      .fim{break-inside:avoid}.agradecimento{color:#0e736a;margin-top:5px}footer{background:#eef2f7;padding:9px 10px;overflow-wrap:anywhere}
      .observacao{white-space:pre-wrap;margin:8px 10px}@media print{button{display:none}}@page{size:A4;margin:8mm}
      </style>
      <header><div><h1>${ordem?'Ordem de serviço':'Orçamento'}</h1>Serviços automotivos · Nº ${numero(doc.numero)}</div>${logo}</header><main>
      ${dados('Cliente',doc.cliente_snapshot,[['nome','Nome'],['documento','CPF/CNPJ'],['telefone','Telefone'],['endereco','Endereço'],['cidade','Cidade'],['uf','UF']])}
      ${dados('Veículo',doc.veiculo_snapshot,[['modelo','Modelo'],['placa','Placa'],['ano','Ano'],['cor','Cor'],['chassi','Chassi'],['km','KM']])}
      ${secoes}
      ${doc.observacoes ? `<section><h2>Observações</h2><p class="observacao">${esc(doc.observacoes)}</p></section>` : ''}
      <div class="fim">
      ${Number(doc.desconto_centavos) ? `<p class="muted">Subtotal: ${moeda(doc.subtotal_centavos)} · Desconto: ${moeda(doc.desconto_centavos)}</p>` : ''}
      <div class="total"><strong>TOTAL GERAL:</strong><strong>${moeda(doc.total_centavos)}</strong></div>
      <p class="muted">Data: ${esc(doc.emissao.split('-').reverse().join('/'))} · Validade: ${doc.validade_dias} dia(s)</p>
      <p class="agradecimento">Obrigado pela preferência!</p>
      <div class="assinatura">Assinatura</div>
      <footer><strong>${esc(config.empresa || 'Gestão de Frota Martins')}</strong>
      ${[config.documento,chavePix({contato:config.contato}) ? '' : config.contato,config.endereco,pix ? 'Chave Pix: '+pix : ''].filter(Boolean).map(p=>`<div>${esc(p)}</div>`).join('')}</footer></div>
      <p><button type="button" onclick="window.print()">Imprimir / Salvar PDF</button></p></main></html>`);
      w.document.close();
    };
    el.showModal();
  }
  async function confirmarManutencao(row) {
    const {km,planos} = await contextoManutencao(row.snapshot.veiculo_frota_id);
    const opcoes = opcao('','Serviço avulso', '') + planos.map(p=>opcao(p.id,p.servico,'')).join('');
    const vinculos = planos.length ? row.snapshot.itens.map((item,i) => item.tipo === 'mao_de_obra' ?
      select(esc(item.descricao),'plano_' + i,opcoes) : '').join('') : '';
    const hoje = new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo'}).format(new Date(row.conclusao_em));
    const el = document.createElement('dialog');
    el.innerHTML = `<form class="auto-form"><h2>Registrar na manutenção da frota</h2>
      <p>Confirme a data e a quilometragem do serviço realizado. Será registrada uma despesa de ${moeda(row.snapshot.total_centavos)}.</p>
      ${input('Data do serviço','data',hoje,'type="date" required')}
      ${input('KM na data do serviço','km',km ?? '','type="number" min="0" step="1" required')}
      ${vinculos ? `<fieldset><legend>Planos periódicos</legend><p>Vincule somente os serviços que foram realizados e devem renovar um plano.</p>${vinculos}</fieldset>` : ''}
      <div class="auto-actions"><button class="btn">Confirmar registro</button><button class="mini" type="button" data-fechar>Cancelar</button></div>
      <p role="status"></p></form>`;
    host.append(el);
    el.addEventListener('close',()=>el.remove(),{once:true});
    el.querySelector('[data-fechar]').onclick = () => el.close();
    el.querySelector('form').onsubmit = async event => {
      event.preventDefault();
      const b = event.submitter;
      if (b.disabled) return;
      b.disabled = true;
      const form = new FormData(event.currentTarget);
      try {
        const planosSelecionados = Object.fromEntries([...form].filter(([k,v])=>k.startsWith('plano_') && v)
          .map(([k,v])=>[k.slice(6),v]));
        await consulta(api.rpc('auto_registrar_manutencao_com_planos',{
          p_ordem:row.id,p_km:Number(form.get('km')),p_data:form.get('data'),p_vinculos:planosSelecionados
        }));
        el.close();
        await carregar(); desenhar('Serviço registrado na manutenção.');
      } catch (e) {
        const status = el.querySelector('[role=status]');
        if (el.isConnected) status.textContent = e.message; else erro(e);
      } finally { b.disabled = false; }
    };
    el.showModal();
  }
  async function acao(a,id) {
    if (a === 'tela' || a === 'atalho') {
      guardarRascunho(); state.tela = Number(id); state.editar = null; state.retorno = a === 'atalho';
      desenhar(); return;
    }
    if (a === 'recarregar') { await carregar(); desenhar(); return; }
    if (a === 'padrao') {
      const item = lerItens()[Number(id)];
      const valor = centavos(item.valor);
      if (!confirm('Salvar ' + moeda(valor) + ' como preço padrão para este serviço?')) return;
      const regiao = 'Silva Jardim/RJ';
      const data = new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo'}).format(new Date());
      const ref = await consulta(api.rpc('auto_salvar_preco',{p_referencia:{servico_id:item.servico_id,
        natureza:'ajuste_administrativo',fonte:'Preço definido pela oficina',regiao,data_referencia:data,preco_centavos:valor},
        p_complexidade:item.complexidade || 'padrao'}));
      state.itens = lerItens();
      state.itens[Number(id)].referencia_id = ref;
      await carregar();
      host.querySelector('[data-aviso]').textContent = 'Preço padrão salvo.';
      return;
    }
    if (a === 'item' || a === 'remover' || a === 'servico') {
      state.itens = lerItens();
      if (a === 'remover') state.itens.splice(Number(id),1);
      else if (a === 'item') state.itens.push({tipo:id,descricao:'',quantidade:1,valor:''});
      else {
        const nivel = host.querySelector('[name=complexidade]').value;
        const s = byId(servicos(),id);
        const p = preco(id,nivel)?.atual;
        state.itens.push({tipo:'mao_de_obra',descricao:s.nome,quantidade:1,servico_id:id,
          referencia_id:p?.id,complexidade:nivel,valor:p ? String(p.preco_centavos/100) : ''});
      }
      atualizarItens();
      if (a === 'servico') {
        state.busca = '';
        state.buscaAberta = false;
        const busca = host.querySelector('[name=busca]');
        busca.value = '';
        host.querySelector('[data-resultados]').replaceChildren();
        busca.focus({preventScroll:true});
        const item = state.itens.at(-1);
        host.querySelector('[data-adicao]').textContent = item.descricao + ' adicionado ao orçamento. ' +
          (item.valor === '' ? 'Informe o valor unitário abaixo.' : 'Valor sugerido: ' + moeda(centavos(item.valor)) + '.');
      }
      return;
    }
    if (a === 'editar-config') {
      state.configEdicaoFechada = false;
      desenhar();
      host.querySelector('[name=empresa]')?.focus();
      return;
    }
    if (a === 'cadastro' || a === 'editar-servico' || a === 'cancelar-edicao') {
      state.editar = a === 'cancelar-edicao' ? null : byId(state.tela === 2 ? clientes() : state.tela === 3 ? veiculos() : servicos(),id);
      desenhar(); host.querySelector('form input')?.focus(); return;
    }
    if (['favorito','ativo','excluir-servico'].includes(a)) {
      const s = byId(servicos(),id);
      const table = api.from('auto_servicos');
      if (a === 'excluir-servico' && !confirm('Excluir este serviço do catálogo?')) return;
      await consulta((a === 'excluir-servico' ? table.delete() : table.update({[a]:!s[a]})).eq('id',id).select('id').single());
      await carregar(); desenhar('Catálogo atualizado.'); return;
    }
    const ordem = state.tela === 1;
    const row = byId(ordem ? state.ordens : state.orcamentos, id.split(':')[0]);
    if (a === 'manutencao') { await confirmarManutencao(row); return; }
    if (a === 'ver') {
      documento(ordem ? {...row.snapshot,numero:row.numero} : row, ordem, ordem ? row.snapshot.numero : null);
      return;
    }
    if (a === 'editar' || a === 'duplicar') {
      state.doc = {...row,id:a==='editar'?row.id:null};
      state.itens = row.itens.map(({unitario_centavos,...x})=>({...x,valor:unitario_centavos/100}));
      state.tela = 0; desenhar(); return;
    }
    if (a === 'converter' || (!ordem && a === 'status' && id.endsWith(':aprovado'))) {
      const vinculada = await consulta(api.rpc('auto_aprovar_e_gerar_ordem',{p_orcamento:row.id}));
      await carregar();
      if (!state.ordens.some(x => x.id === vinculada.id)) state.ordens.unshift(vinculada);
      state.tela = 1;
      desenhar('Ordem de serviço nº ' + numero(vinculada.numero) + ' vinculada ao orçamento.');
      const cartao = Array.from(host.querySelectorAll('[data-documento-id]')).find(el => el.dataset.documentoId === vinculada.id);
      cartao?.querySelector('button')?.focus();
      return;
    }
    if (a === 'status') {
      const status = id.split(':')[1];
      if (status === 'cancelado' && !confirm('Cancelar este documento?')) return;
      await consulta(api.from(ordem?'auto_ordens':'auto_orcamentos').update({status}).eq('id',row.id).select('id').single());
    }
    await carregar(); desenhar('Status atualizado.');
  }
  const erro = e => {
    const alvo = host.querySelector('[data-aviso]');
    if (alvo) alvo.textContent = e.message;
  };
  let ocupado = false;
  async function executar(tarefa) {
    if (ocupado) return;
    ocupado = true;
    try { await tarefa(); } catch(e) { erro(e); } finally { ocupado = false; }
  }
  host.addEventListener('focusin', e => {
    if (e.target.name === 'busca') {
      state.buscaAberta = true;
      pesquisa(e.target.value);
    }
  });
  host.addEventListener('click', e => {
    if (e.target.name === 'busca' && !state.buscaAberta) {
      state.buscaAberta = true;
      pesquisa(e.target.value);
    }
    const b = e.target.closest('[data-auto]');
    if (b) executar(async () => { b.disabled = true; try { await acao(b.dataset.auto,b.dataset.id); } finally { b.disabled = false; } });
  });
  function fecharBusca() {
    if (!state.buscaAberta && !state.busca) return;
    state.buscaAberta = false;
    state.busca = '';
    const campo = host.querySelector('[name=busca]');
    if (campo) campo.value = '';
    const adicao = host.querySelector('[data-adicao]');
    if (adicao) adicao.textContent = '';
    pesquisa('');
  }
  host.addEventListener('fechar-busca-servicos', fecharBusca);
  host.addEventListener('focusout', e => {
    const busca = e.target.closest('[data-busca-servicos]');
    if (busca && e.relatedTarget && !busca.contains(e.relatedTarget)) fecharBusca();
  });
  host.addEventListener('invalid', e => {
    const alerta = e.target.closest('[data-form=orcamento]')?.querySelector('[data-erro-orcamento]');
    if (!alerta || alerta.textContent) return;
    const mensagens = {cliente_id:'Selecione o cliente.',veiculo:'Selecione o veículo.',valor:'Informe o valor unitário do serviço ou da peça.',
      quantidade:'Informe uma quantidade válida.',descricao:'Preencha a descrição do item.',validade_dias:'Informe uma validade entre 1 e 365 dias.',desconto:'Informe o desconto. Use 0 se não houver desconto.'};
    alerta.textContent = mensagens[e.target.name] || e.target.validationMessage;
  }, true);
  host.addEventListener('input', e => {
    const alerta = e.target.closest('[data-form=orcamento]')?.querySelector('[data-erro-orcamento]');
    if (alerta) alerta.textContent = '';
    if (e.target.name === 'busca') {
      state.busca = e.target.value;
      state.buscaAberta = Boolean(state.busca.trim());
      host.querySelector('[data-adicao]').textContent = '';
      pesquisa(state.busca);
    }
    if (e.target.closest('[data-form=orcamento]')) atualizarTotal();
  });
  host.addEventListener('change', e => {
    if(e.target.name === 'veiculo' && e.target.closest('[data-form=orcamento]')) void mostrarKm(e.target.form);
    if (e.target.name === 'complexidade' && e.target.closest('[data-form=orcamento]')) pesquisa(state.busca);
    if (e.target.name === 'cliente_id' && e.target.closest('[data-form=orcamento]')) {
      guardarRascunho(); state.doc.veiculo_cliente_id = null; desenhar();
    }
  });
  host.addEventListener('keydown', e => {
    const busca = e.target.closest('[data-busca-servicos]');
    if (!busca || e.isComposing) return;
    const campo = busca.querySelector('[name=busca]');
    if (e.key === 'Escape') {
      e.preventDefault();
      state.busca = campo.value = '';
      state.buscaAberta = false;
      pesquisa(state.busca);
      campo.focus({preventScroll:true});
      return;
    }
    if (e.target !== campo || !['Enter','ArrowDown'].includes(e.key)) return;
    e.preventDefault();
    if (!state.buscaAberta) {
      state.buscaAberta = true;
      pesquisa(state.busca);
      return;
    }
    const encontrados = host.querySelectorAll('[data-resultados] [data-auto=servico]');
    if (e.key === 'Enter' && encontrados.length === 1) encontrados[0].click();
    else encontrados[0]?.focus();
  });
  host.addEventListener('submit', e => {
    if (!e.target.matches('[data-form]')) return;
    e.preventDefault();
    executar(async () => {
      const button = e.submitter;
      if (button) button.disabled = true;
      try {
        const aviso = await enviar(e.target);
        await carregar();
        desenhar(aviso);
        if (e.target.dataset.form === 'config') host.querySelector('[data-auto=editar-config]')?.focus();
      }
      catch (e) {
        const alerta = e.target.querySelector('[data-erro-orcamento]');
        if (!alerta || !alerta.isConnected) throw e;
        alerta.textContent = e.message;
      }
      finally { if (button) button.disabled = false; }
    });
  });
  host.innerHTML = '<div data-aviso role="status">Carregando orçamentos…</div>' + botao('Tentar novamente','recarregar');
  executar(async () => { await carregar(); desenhar(); });
}
