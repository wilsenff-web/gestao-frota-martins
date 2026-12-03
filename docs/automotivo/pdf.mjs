import { moeda, numero } from './calculos.mjs';

let biblioteca;
function carregarBiblioteca() {
  biblioteca ??= new Promise((resolve,reject) => {
    const script = document.createElement('script');
    script.src = new URL('./vendor/pdf-lib.min.js',import.meta.url);
    script.onload = () => resolve(window.PDFLib);
    script.onerror = () => { biblioteca = undefined; script.remove(); reject(new Error('Não foi possível carregar o gerador de PDF.')); };
    document.head.append(script);
  });
  return biblioteca;
}

export async function gerarPdf(arquivo, empresa, ordem = false, lib, obterLogo = fetch) {
  const { PDFDocument, StandardFonts, rgb } = lib || await carregarBiblioteca();
  const pdf = await PDFDocument.create();
  const fonte = await pdf.embedFont(StandardFonts.Helvetica);
  const negrito = await pdf.embedFont(StandardFonts.HelveticaBold);
  const ouro = rgb(.58,.40,.05);
  const preto = rgb(.11,.10,.08);
  const tipo = ordem ? 'Ordem de serviço' : 'Orçamento';
  const titulo = tipo + ' nº ' + numero(arquivo.numero);
  pdf.setTitle(titulo);
  let logo;
  if (/^https:\/\//i.test(empresa.logotipo || '')) {
    try {
      const resposta = await obterLogo(empresa.logotipo,{signal:AbortSignal.timeout(5000)});
      if (resposta.ok) {
        const tipoImagem = resposta.headers.get('Content-Type') || '';
        const dados = await resposta.arrayBuffer();
        if (dados.byteLength <= 2_000_000) {
          if (tipoImagem.includes('png')) logo = await pdf.embedPng(dados);
          if (tipoImagem.includes('jpeg')) logo = await pdf.embedJpg(dados);
        }
      }
    } catch { /* O documento pode ser emitido com o nome da empresa. */ }
  }
  let pagina;
  let y;
  const limpar = value => Array.from(String(value ?? ''),char => {
    try { fonte.encodeText(char); return char; } catch { return '?'; }
  }).join('');
  function novaPagina() {
    pagina = pdf.addPage([595.28,841.89]);
    y = 792;
    if (logo) {
      const dim = logo.scaleToFit(90,40);
      pagina.drawImage(logo,{x:44,y:y-22,width:dim.width,height:dim.height});
      y -= 48;
    }
    linha(empresa.empresa || 'Gestão de Frota Martins', 14, negrito);
    linha(titulo, 17, negrito, ouro);
    pagina.drawLine({start:{x:44,y:y+1},end:{x:551,y:y+1},thickness:1,color:ouro});
    y -= 10;
  }
  function linha(value, size = 10, font = fonte, color = preto) {
    for (const paragrafo of String(value ?? '').split(/\r?\n/)) {
      const limpo = limpar(paragrafo);
      let trecho = '';
      const escrever = () => {
        if (y < 48) novaPagina();
        pagina.drawText(trecho,{x:44,y,size,font,color});
        y -= size + 6;
        trecho = '';
      };
      for (const palavra of limpo.split(/\s+/)) {
        if (trecho && font.widthOfTextAtSize(trecho+' '+palavra,size) > 502) escrever();
        if (trecho) trecho += ' ';
        for (const letra of palavra) {
          if (font.widthOfTextAtSize(trecho+letra,size) > 502) escrever();
          trecho += letra;
        }
      }
      escrever();
    }
  }
  function dados(rotulo, objeto, campos) {
    linha(rotulo,12,negrito,ouro);
    for (const [chave,nome] of campos) if (objeto[chave] !== undefined && objeto[chave] !== null && objeto[chave] !== '') {
      linha(nome+': '+objeto[chave]);
    }
    y -= 6;
  }
  novaPagina();
  const contato = [empresa.documento,empresa.contato,empresa.endereco].filter(Boolean).join(' · ');
  if (contato) linha(contato);
  linha('Emissão: ' + arquivo.emissao.split('-').reverse().join('/') + '   Validade: ' + arquivo.validade_dias + ' dia(s)');
  y -= 8;
  dados('Cliente',arquivo.cliente_snapshot,[['nome','Nome'],['documento','CPF/CNPJ'],['telefone','Telefone'],
    ['endereco','Endereço'],['cidade','Cidade'],['uf','UF']]);
  dados('Veículo',arquivo.veiculo_snapshot,[['modelo','Modelo'],['placa','Placa'],['ano','Ano'],['cor','Cor'],['km','KM']]);
  for (const [tipo,rotulo] of [['mao_de_obra','Serviços e mão de obra'],['peca','Peças'],['outro','Demais custos']]) {
    const itens = arquivo.itens.filter(x => x.tipo === tipo);
    if (!itens.length) continue;
    if (y < 100) novaPagina();
    linha(rotulo,12,negrito,ouro);
    for (const item of itens) {
      if (y < 90) novaPagina();
      linha(item.descricao,10,negrito);
      linha('Quantidade: '+item.quantidade+'   Unitário: '+moeda(item.unitario_centavos)+'   Total: '+moeda(item.quantidade*item.unitario_centavos));
    }
    y -= 7;
  }
  if (y < 135) novaPagina();
  linha('Subtotal: '+moeda(arquivo.subtotal_centavos)+'   Desconto: '+moeda(arquivo.desconto_centavos));
  linha('Total geral: '+moeda(arquivo.total_centavos),13,negrito);
  if (arquivo.observacoes) dados('Observações',arquivo,[['observacoes','Observações']]);
  if (y < 90) novaPagina();
  y -= 18;
  linha('________________________________________');
  linha('Aprovação ou assinatura');
  return pdf.save();
}
