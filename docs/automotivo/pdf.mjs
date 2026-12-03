import { chavePix, moeda, numero } from './calculos.mjs';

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
  const verde = rgb(.055,.45,.415);
  const claro = rgb(.932,.95,.969);
  const cinza = rgb(.34,.39,.44);
  const preto = rgb(.10,.13,.16);
  const branco = rgb(1,1,1);
  const largura = 595.28, altura = 841.89, margem = 27, direita = largura - margem;
  const miolo = direita - margem;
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
    pagina = pdf.addPage([largura,altura]);
    pagina.drawRectangle({x:0,y:altura-76,width:largura,height:76,color:verde});
    pagina.drawText(tipo.toLocaleUpperCase('pt-BR'),{x:margem,y:altura-39,size:23,font:negrito,color:branco});
    pagina.drawText('Serviços automotivos · Nº ' + numero(arquivo.numero),
      {x:margem,y:altura-58,size:11,font:fonte,color:branco});
    if (logo) {
      const dim = logo.scaleToFit(78,42);
      pagina.drawImage(logo,{x:direita-dim.width,y:altura-38-dim.height/2,width:dim.width,height:dim.height});
    }
    y = altura-101;
  }
  function manter(espaco) {
    if (y - espaco < margem && y < altura-101) novaPagina();
  }
  function linhas(value,font,size,max) {
    const resultado = [];
    for (const paragrafo of String(value ?? '').split(/\r?\n/)) {
      let trecho = '';
      for (const palavra of limpar(paragrafo).split(/\s+/)) {
        if (trecho && font.widthOfTextAtSize(trecho+' '+palavra,size)>max) {
          resultado.push(trecho); trecho='';
        }
        if (trecho) trecho+=' ';
        for (const letra of palavra) {
          if (font.widthOfTextAtSize(trecho+letra,size)>max) {
            resultado.push(trecho); trecho='';
          }
          trecho+=letra;
        }
      }
      resultado.push(trecho);
    }
    return resultado;
  }
  function linha(value,{x=margem,size=10,font=fonte,color=preto,max=direita-x}={}) {
    for (const texto of linhas(value,font,size,max)) {
      manter(size+5);
      pagina.drawText(texto,{x,y:y-size,size,font,color});
      y-=size+5;
    }
  }
  function faixa(rotulo) {
    manter(50);
    pagina.drawRectangle({x:margem,y:y-23,width:miolo,height:23,color:claro});
    pagina.drawText(rotulo,{x:margem+10,y:y-16,size:12,font:negrito,color:verde});
    y-=31;
  }
  function dados(rotulo,objeto,campos) {
    faixa(rotulo);
    for (const [chave,nome] of campos) {
      const valor=objeto[chave];
      if (valor==null || valor==='') continue;
      manter(16);
      pagina.drawText(nome+':',{x:margem+10,y:y-10,size:10,font:fonte,color:cinza});
      linha(valor,{x:margem+140,max:miolo-150});
    }
    y-=7;
  }
  novaPagina();
  dados('CLIENTE',arquivo.cliente_snapshot,[['nome','Nome'],['documento','CPF/CNPJ'],['telefone','Telefone'],
    ['endereco','Endereço'],['cidade','Cidade'],['uf','UF']]);
  dados('VEÍCULO',arquivo.veiculo_snapshot,[['modelo','Modelo'],['placa','Placa'],['ano','Ano'],['cor','Cor'],['chassi','Chassi'],['km','KM']]);
  for (const [tipoItem,rotulo] of [['mao_de_obra','SERVIÇOS'],['peca','PEÇAS'],['outro','DEMAIS CUSTOS']]) {
    const itens = arquivo.itens.filter(x => x.tipo === tipoItem);
    if (!itens.length) continue;
    faixa(rotulo);
    for (const item of itens) {
      const descricao=linhas(item.descricao,fonte,11,miolo-132);
      const valor=limpar(moeda(item.quantidade*item.unitario_centavos));
      manter(descricao.length*16+(item.quantidade!==1?18:0)+9);
      pagina.drawText(valor,{x:direita-12-negrito.widthOfTextAtSize(valor,11),y:y-11,size:11,font:negrito,color:preto});
      linha(item.descricao,{x:margem+10,size:11,max:miolo-132});
      if (item.quantidade!==1) linha(item.quantidade+' un. × '+moeda(item.unitario_centavos),{x:margem+10,size:9,color:cinza});
      pagina.drawLine({start:{x:margem,y},end:{x:direita,y},thickness:.6,color:claro});
      y-=9;
    }
  }
  if (arquivo.observacoes) { faixa('OBSERVAÇÕES'); linha(arquivo.observacoes,{x:margem+10,max:miolo-20}); y-=6; }
  manter(76);
  if (Number(arquivo.desconto_centavos)) linha('Subtotal: '+moeda(arquivo.subtotal_centavos)+'   Desconto: '+moeda(arquivo.desconto_centavos),{color:cinza});
  const total = limpar(moeda(arquivo.total_centavos));
  pagina.drawRectangle({x:margem,y:y-40,width:miolo,height:40,color:verde});
  pagina.drawText('TOTAL GERAL:',{x:margem+10,y:y-25,size:14,font:negrito,color:branco});
  pagina.drawText(total,{x:direita-12-negrito.widthOfTextAtSize(total,14),y:y-25,size:14,font:negrito,color:branco});
  y-=57;
  linha('Data: '+arquivo.emissao.split('-').reverse().join('/')+' · Validade: '+arquivo.validade_dias+' dia(s)',{color:cinza});
  linha('Obrigado pela preferência!',{size:12,color:verde});
  const pix=chavePix(empresa);
  const contato=[empresa.empresa || 'Gestão de Frota Martins',empresa.documento,
    chavePix({contato:empresa.contato}) ? '' : empresa.contato,empresa.endereco,pix ? 'Chave Pix: '+pix : ''].filter(Boolean);
  manter(52+contato.length*15);
  y-=19;
  pagina.drawLine({start:{x:margem+70,y},end:{x:direita-70,y},thickness:.6,color:cinza});
  const assinatura='Assinatura';
  y-=4;
  linha(assinatura,{x:(largura-fonte.widthOfTextAtSize(assinatura,9))/2,size:9,color:cinza});
  y-=12;
  const alturaContato=contato.reduce((n,texto,i)=>n+linhas(texto,i?fonte:negrito,10,miolo-20).length*15,12);
  manter(alturaContato);
  pagina.drawRectangle({x:margem,y:y-alturaContato,width:miolo,height:alturaContato,color:claro});
  y-=6;
  contato.forEach((texto,i)=>linha(texto,{x:margem+10,max:miolo-20,font:i?fonte:negrito,color:i?cinza:preto}));
  return pdf.save();
}
