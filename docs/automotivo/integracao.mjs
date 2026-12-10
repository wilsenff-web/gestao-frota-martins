import { montar } from './painel.mjs?v=busca-fechar-1';

const nome = 'Orçamentos Automotivos';
const renderOriginal = render;
let aberto = false;
let dono;
let modulo;

function temAcesso() {
  return myProfile?.role === 'admin' && myProfile.status === 'ativo' && !myProfile.must_change_password;
}

render = function () {
  renderOriginal();
  if (!temAcesso() || document.querySelector('#application').hidden) {
    aberto = false;
    modulo = undefined;
    dono = undefined;
    return;
  }
  if (dono !== sessionUser.id) {
    dono = sessionUser.id;
    modulo = undefined;
    aberto = false;
  }
  for (const seletor of ['#nav','#mobile']) {
    const nav = document.querySelector(seletor);
    if (!nav) continue;
    if (aberto) nav.querySelectorAll('.active').forEach(el => el.classList.remove('active'));
    const botao = document.createElement('button');
    botao.type = 'button';
    botao.className = 'nav' + (aberto ? ' active' : '');
    botao.textContent = '📋  ' + nome;
    botao.addEventListener('click', () => {
      if (!temAcesso()) return;
      aberto = true;
      render();
      document.querySelector('#main').scrollIntoView({block:'start'});
    });
    nav.append(botao);
    const sair = nav.querySelector('[data-online="signout"]');
    if (sair) nav.append(sair);
  }
  if (!aberto) return;
  if (!modulo) {
    modulo = document.createElement('div');
    modulo.className = 'auto-modulo';
    montar({host:modulo,api,frota:()=>db.veiculos,esc,empresa:()=>db.config.empresa});
  }
  document.querySelector('#main').replaceChildren(modulo);
};
document.addEventListener('pointerdown', e => {
  if (modulo?.isConnected && !modulo.querySelector('[data-busca-servicos]')?.contains(e.target)) {
    modulo.dispatchEvent(new Event('fechar-busca-servicos'));
  }
}, true);

document.addEventListener('click',e => {
  if (e.target.closest('#nav [data-page],#mobile [data-page]')) {
    aberto = false;
    modulo = undefined;
  }
},true);

if (temAcesso() && !document.querySelector('#application').hidden) render();
