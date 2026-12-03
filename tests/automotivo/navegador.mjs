import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';

const { chromium } = createRequire(import.meta.url)('playwright-core');
const servidor = spawn('python3',['-m','http.server','8807','--bind','127.0.0.1','--directory','docs'],{stdio:'ignore'});
await new Promise((resolve,reject) => {
  const limite = Date.now()+5000;
  async function verificar() {
    try { await fetch('http://127.0.0.1:8807/adm/'); resolve(); }
    catch(e) { if(Date.now()<limite) setTimeout(verificar,50); else reject(e); }
  }
  verificar();
});
const browser = await chromium.launch({executablePath:process.env.FROTA_CHROMIUM || '/usr/bin/chromium',args:['--no-sandbox']})
  .catch(e=>{servidor.kill();throw e;});
const host = 'http://127.0.0.1:8807';
const dados = {
  frota_profiles:[{user_id:'teste',role:'admin',status:'ativo',nome:'Teste isolado'}],
  frota_records:[], auto_clientes:[{id:'cliente',nome:'Dalton',telefone:'22999991234'}],
  auto_veiculos:[{id:'veiculo',cliente_id:'cliente',modelo:'Chevrolet Spin',placa:'ZZZ0Z00'}],
  auto_servicos:[{id:'servico',nome:'Regulagem de porta',categoria:'Portas, vidros e fechaduras',ativo:true,favorito:true}],
  auto_precos:[{servico_id:'servico',complexidade:'padrao',atual:{id:'ref',preco_centavos:10000}}],
  auto_config:[{id:true,empresa:'Gestão de Frota Martins',validade_dias:7}],
  auto_orcamentos:[],auto_ordens:[],auto_manutencoes:[]
};
function mock(dados,role) {
  const perfil = {...dados.frota_profiles[0],role};
  dados.frota_profiles = [perfil];
  class Query {
    constructor(t) { this.t = t; this.filtros = []; }
    select(){return this;}
    order(){return this;}
    range(){return this;}
    limit(){return this;}
    insert(value){this.adicionar=value;return this;}
    eq(k,v){this.filtros.push(([k,v]));return this;}
    single(){this.um=true;return this;}
    then(resolve,reject){
      return Promise.resolve().then(()=>{
        if(this.adicionar) {
          const row = {...this.adicionar,id:'salvo',numero:1,status:'rascunho',emissao:'2026-12-03',
            subtotal_centavos:10000,desconto_centavos:0,total_centavos:10000};
          dados[this.t].push(row);
          return {data:row,error:null};
        }
        const rows=(dados[this.t] || []).filter(r=>this.filtros.every(([k,v])=>r[k]===v));
        return {data:this.um?rows[0]:rows,error:null};
      }).then(resolve,reject);
    }
  }
  window.supabase={createClient:()=>({from:t=>new Query(t),
    auth:{getSession:async()=>({data:{session:{user:{id:'teste'}}}}),signOut:async()=>({})},
    channel:()=>({on(){return this;},subscribe(){return this;}}),removeChannel:async()=>{}
  })};
}
try {
  for (const [role,width,height,theme] of [['admin',1200,900,'escuro'],['admin',390,844,'claro'],['motorista',393,852,'escuro']]) {
    const page = await browser.newPage({ viewport:{width,height},acceptDownloads:true });
    const errors = [];
    page.on('pageerror',e=>errors.push(e.message));
    await page.route('**/*',r=>r.request().url().startsWith(host) ? r.continue() : r.abort());
    await page.route('**/vendor/supabase.js',r=>r.fulfill({contentType:'application/javascript',
      body:'('+mock.toString()+')('+JSON.stringify(dados)+','+JSON.stringify(role)+')'}));
    await page.addInitScript(theme=>localStorage.setItem('frota_glide_tema',theme),theme);
    await page.goto(host+'/'+(role==='admin'?'adm':'motorista')+'/');
    await page.locator('#application:not([hidden])').waitFor();
    if (role==='motorista') {
      assert.equal(await page.getByRole('button',{name:/Orçamentos Automotivos/}).count(),0);
      assert.equal(await page.locator('script[src*="automotivo"]').count(),0);
      await page.close();
      continue;
    }
    const menu=page.locator('#nav [type=button], #mobile [type=button]').filter({hasText:'Orçamentos Automotivos'}).filter({visible:true});
    if (await menu.count() === 0) {
      await page.locator('#nav button').filter({hasText:'Orçamentos Automotivos'}).evaluate(b=>b.click());
    } else await menu.first().click();
    const form = page.locator('[data-form=orcamento]');
    await form.waitFor();
    await form.locator('[name=cliente_id]').selectOption('cliente');
    await form.locator('[name=veiculo]').selectOption('c:veiculo');
    const busca = form.locator('[name=busca]');
    const resultados = form.locator('[data-resultados]');
    await busca.click();
    assert.match(await resultados.textContent(), /Regulagem de porta/);
    await busca.fill('regulagem');
    await busca.fill('');
    assert.equal(await resultados.textContent(), '');
    await busca.fill('regulagem');
    await form.locator('[name=validade_dias]').click();
    assert.equal(await resultados.textContent(), '');
    await busca.click();
    await busca.press('ArrowDown');
    await page.keyboard.press('Escape');
    assert.equal(await busca.inputValue(), '');
    assert.equal(await resultados.textContent(), '');
    await busca.fill('regulagem');
    await form.getByRole('button',{name:'Adicionar',exact:true}).click();
    assert.equal(await form.locator('[name=valor]').inputValue(),'100');
    await form.locator('[name=valor]').fill('125');
    assert.match(await form.locator('[data-total]').textContent(),/125,00/);
    await form.locator('[name=valor]').fill('100');
    await form.getByRole('button',{name:'Salvar',exact:true}).click();
    await page.getByRole('button',{name:'Ver documento'}).click();
    const dialog = page.getByRole('dialog');
    await dialog.waitFor();
    assert.match(await dialog.locator('pre').textContent(),/Regulagem de porta/);
    const link = new URL(await dialog.getByRole('link',{name:'Enviar pelo WhatsApp'}).getAttribute('href'));
    assert.match(link.searchParams.get('text'),/TOTAL GERAL/);
    const [download] = await Promise.all([page.waitForEvent('download'),dialog.getByRole('button',{name:'Gerar PDF',exact:true}).click()]);
    assert.equal(download.suggestedFilename(),'orcamento-0001.pdf');
    assert.equal(await download.failure(),null);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    assert.deepEqual(errors,[]);
    await page.close();
  }
  console.log('Chromium: painel ADM desktop e móvel, orçamento, preço fixo, prévia, download PDF, e ausência do módulo no portal motorista.');
} finally {
  await browser.close();
  servidor.kill();
  await once(servidor,'exit');
}
