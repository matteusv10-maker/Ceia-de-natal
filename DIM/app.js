/* DIM · Acompanhamento das decisões do Janeiro Profético 2027
   Os dados ficam na planilha da equipe; esta página só conversa com o Apps Script
   do DIM. Tudo que vem da planilha entra na tela como texto (textContent), nunca
   como HTML, e nada além da sessão e do seu nome fica guardado no aparelho. */
(function () {
  'use strict';

  // não abre dentro de outro site (evita página falsa por cima)
  if (window.top !== window.self) { document.documentElement.hidden = true; return; }

  const API = 'https://script.google.com/macros/s/AKfycbyYuewClT9FY6T0VO71sqPufmBt4Gntc2aNPjSVuWWID_jbIWt77lBean4CbXif2ZKC/exec';
  const K_SESSAO = 'dim-acomp-sessao';
  const K_EU = 'dim-acomp-eu';
  const K_MODO = 'dim-acomp-modo';
  const DIA = 864e5;
  const TOKEN_OK = /^\d{13}\.[0-9a-f]{32}\.[A-Za-z0-9_-]{43}$/;
  const ID_OK = /^[0-9a-f]{32}$/;
  const NS = 'http://www.w3.org/2000/svg';
  const SIM_NAO = ['Sim', 'Não'];
  const DECISOES = ['Aceitei a Jesus', 'Me reconciliei', 'Quero ser membro'];
  const DECISAO_CURTA = { 'Aceitei a Jesus': 'Aceitou Jesus', 'Me reconciliei': 'Reconciliou', 'Quero ser membro': 'Quer ser membro' };
  const CAMPOS_TEXTO = ['nome', 'whats', 'fone', 'decisao', 'boas', 'resposta', 'fica', 'depto', 'resp', 'motivo', 'atendente', 'atualizado'];

  // A jornada segue as perguntas da planilha do DIM, nesta ordem
  const ETAPAS = [
    { k: 'novos', nome: 'Novos', falta: 'Falta: enviar as boas-vindas', tom: 'neutro' },
    { k: 'aguardando', nome: 'Aguardando resposta', falta: 'Falta: saber se respondeu', tom: 'neutro' },
    { k: 'conversa', nome: 'Em conversa', falta: 'Falta: saber se fica na AD Brás', tom: 'neutro' },
    { k: 'encaminhar', nome: 'Encaminhar', falta: 'Falta: departamento e responsável', tom: 'neutro' },
    { k: 'dep', nome: 'No departamento', falta: 'Jornada concluída', tom: 'ok' },
    { k: 'nao', nome: 'Não ficaram', falta: 'Falta só o motivo, se ainda não tiver', tom: 'no' },
  ];
  const PERGUNTAS = [
    { k: 'boas', q: 'DIM enviou mensagem de boas-vindas?', tipo: 'simnao' },
    { k: 'resposta', q: 'Obteve resposta da mensagem?', tipo: 'simnao' },
    { k: 'fica', q: 'Ficará na AD Brás?', tipo: 'simnao' },
    { k: 'depto', q: 'Qual o departamento de interesse?', tipo: 'depto', se: p => p.fica === 'Sim' },
    { k: 'resp', q: 'Quem é o responsável no departamento?', tipo: 'texto', max: 80, dica: 'Nome de quem recebeu o contato', se: p => p.fica === 'Sim' },
    { k: 'motivo', q: 'Se não ficará, qual o motivo?', tipo: 'texto', max: 300, dica: 'Escreva o motivo', se: p => p.fica === 'Não' },
  ];

  const S = {
    token: '', eu: '', pessoas: [], equipe: [], deps: [], ultima: 0, offline: false,
    aba: 'jornada', modo: 'etapas', filtro: 'todos', busca: '',
    aberta: '', origem: '', carregando: false, pendentes: 0, salvando: {},
    fila: Promise.resolve(), recarregarDepois: false,
  };
  const $ = id => document.getElementById(id);

  /* ---------------- utilidades ---------------- */

  function h(tag, props, filhos) {
    const e = document.createElement(tag);
    if (props) {
      for (const k in props) {
        const v = props[k];
        if (v == null || v === false) continue;
        if (k === 'class') e.className = v;
        else if (k === 'text') e.textContent = v;
        else e.setAttribute(k, v === true ? '' : String(v));
      }
    }
    if (filhos != null) {
      (Array.isArray(filhos) ? filhos : [filhos]).forEach(c => {
        if (c == null || c === false) return;
        e.append(c instanceof Node ? c : document.createTextNode(String(c)));
      });
    }
    return e;
  }

  const ICONES = {
    check: ['M5 12.5l4.5 4.5L19 7'],
    chat: ['M20.5 11.5a8.5 8.5 0 0 1-12.4 7.6L3.5 20.5l1.4-4.4A8.5 8.5 0 1 1 20.5 11.5z'],
    fone: ['M6.6 3.5h2.6l1.6 4.4-2 1.3a12 12 0 0 0 5.9 5.9l1.3-2 4.4 1.6v2.6a1.8 1.8 0 0 1-1.9 1.8A16.5 16.5 0 0 1 4.7 5.4a1.8 1.8 0 0 1 1.9-1.9z'],
    chev: ['M9 6l6 6-6 6'],
  };
  function icone(nome, classe) {
    const s = document.createElementNS(NS, 'svg');
    s.setAttribute('viewBox', '0 0 24 24');
    s.setAttribute('aria-hidden', 'true');
    s.setAttribute('focusable', 'false');
    s.setAttribute('class', 'ic' + (classe ? ' ' + classe : ''));
    ICONES[nome].forEach(d => {
      const p = document.createElementNS(NS, 'path');
      p.setAttribute('d', d);
      s.appendChild(p);
    });
    return s;
  }

  function ler(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function gravar(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* modo privado */ } }
  function apagar(k) { try { localStorage.removeItem(k); } catch (e) { /* modo privado */ } }

  const limpar = (v, max) => String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max || 400);
  const semAcento = s => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const digitos = s => String(s).replace(/\D/g, '');

  function iniciais(nome) {
    const p = String(nome || '').trim().split(/\s+/).filter(Boolean);
    if (!p.length) return '?';
    return ((p[0][0] || '') + (p.length > 1 ? p[p.length - 1][0] : '')).toUpperCase();
  }
  function primeiroNome(nome) {
    const n = String(nome || '').trim().split(/\s+/)[0] || '';
    return n.charAt(0).toUpperCase() + n.slice(1).toLowerCase();
  }
  function diasDesde(ms) {
    const a = new Date(ms); a.setHours(0, 0, 0, 0);
    const b = new Date(); b.setHours(0, 0, 0, 0);
    return Math.round((b - a) / DIA);
  }
  function textoDias(p) {
    if (!p.quando) return '';
    const d = diasDesde(p.quando);
    return d <= 0 ? 'hoje' : d === 1 ? 'ontem' : 'há ' + d + ' dias';
  }
  const dataBr = ms => new Date(ms).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' });

  /* ---------------- regras da jornada ---------------- */

  function etapa(p) {
    if (p.fica === 'Não') return 'nao';
    if (p.fica === 'Sim') return p.depto && p.resp ? 'dep' : 'encaminhar';
    if (p.resposta === 'Sim') return 'conversa';
    if (p.boas === 'Sim') return 'aguardando';
    return 'novos';
  }
  // a próxima pergunta sem resposta ('' = jornada concluída)
  function falta(p) {
    if (p.fica === 'Não') return p.motivo ? '' : 'motivo';
    if (p.fica === 'Sim') return !p.depto ? 'depto' : !p.resp ? 'resp' : '';
    if (p.resposta === 'Sim') return 'fica';
    if (p.boas === 'Sim') return 'resposta';
    return 'boas';
  }
  function rotuloFalta(p) {
    switch (falta(p)) {
      case 'boas': return 'Enviar boas-vindas';
      case 'resposta': return p.resposta === 'Não' ? 'Sem resposta: tentar de novo' : 'Ver se respondeu';
      case 'fica': return 'Saber se fica';
      case 'depto': return 'Escolher departamento';
      case 'resp': return 'Anotar responsável';
      case 'motivo': return 'Anotar o motivo';
      default: return '';
    }
  }
  const concluida = p => falta(p) === '';
  const atrasado = p => !!p.quando && diasDesde(p.quando) >= 30 && !concluida(p);
  const porData = (a, b) => (a.quando || 0) - (b.quando || 0) || a.nome.localeCompare(b.nome, 'pt-BR');
  const porNome = (a, b) => a.nome.localeCompare(b.nome, 'pt-BR');

  function tagDecisao(dec) {
    const i = DECISOES.indexOf(dec) + 1;
    return h('span', { class: 'tag dec-' + i, text: DECISAO_CURTA[dec] || dec || 'Sem decisão' });
  }
  function avatarDe(nome) {
    if (!nome) return h('span', { class: 'livre', text: 'Livre' });
    return h('span', { class: 'avatar' + (nome === S.eu ? ' minha' : ''), title: nome, 'aria-hidden': 'true', text: iniciais(nome) });
  }
  function textoFalta(p) {
    const r = rotuloFalta(p);
    return r ? h('span', { class: 'falta' + (p.fica === 'Não' ? ' nao' : ''), text: r }) : h('span', { class: 'feito', text: 'Concluído' });
  }
  function rotuloAcessivel(p) {
    return [p.nome, DECISAO_CURTA[p.decisao] || p.decisao, textoDias(p),
      rotuloFalta(p) ? 'falta: ' + rotuloFalta(p) : 'jornada concluída',
      p.atendente ? 'com ' + p.atendente : 'sem atendente'].filter(Boolean).join(', ');
  }

  /* ---------------- dados ---------------- */

  function normalizar(p) {
    if (!p || typeof p !== 'object' || typeof p.id !== 'string' || !ID_OK.test(p.id)) return null;
    const o = { id: p.id, quando: typeof p.quando === 'number' && isFinite(p.quando) ? p.quando : null };
    CAMPOS_TEXTO.forEach(k => { o[k] = typeof p[k] === 'string' ? p[k] : ''; });
    if (!/^\d{10,11}$/.test(o.fone)) o.fone = '';
    return o.nome ? o : null;
  }
  const achar = id => S.pessoas.find(p => p.id === id);
  function trocar(pessoa) {
    const nova = normalizar(pessoa);
    if (!nova) return;
    const i = S.pessoas.findIndex(p => p.id === nova.id);
    if (i >= 0) S.pessoas[i] = nova; else S.pessoas.push(nova);
  }
  function aplicarDados(r) {
    S.pessoas = (Array.isArray(r.pessoas) ? r.pessoas : []).map(normalizar).filter(Boolean);
    S.equipe = (Array.isArray(r.equipe) ? r.equipe : []).filter(n => typeof n === 'string' && n);
    S.deps = (Array.isArray(r.departamentos) ? r.departamentos : []).filter(n => typeof n === 'string' && n);
    S.ultima = Date.now();
    S.offline = false;
  }

  /* ---------------- conversa com o Apps Script ---------------- */

  function erroRede() { const e = new Error('rede'); e.rede = true; return e; }

  async function api(corpo) {
    const ctrl = new AbortController();
    const relogio = setTimeout(() => ctrl.abort(), 30000);
    let r;
    try {
      const resp = await fetch(API, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(corpo),
        credentials: 'omit', cache: 'no-store', redirect: 'follow', referrerPolicy: 'no-referrer',
        signal: ctrl.signal,
      });
      if (!resp.ok) throw erroRede();
      r = await resp.json();
    } catch (e) {
      throw erroRede();
    } finally {
      clearTimeout(relogio);
    }
    if (!r || typeof r !== 'object') throw erroRede();
    if (r.ok === false && r.erro === 'sessao' && corpo.acao !== 'entrar') {
      sessaoCaiu(typeof r.msg === 'string' ? r.msg : '');
      const e = new Error('sessao'); e.sessao = true; throw e;
    }
    return r;
  }
  const msgDe = (r, padrao) => (r && typeof r.msg === 'string' && r.msg) || padrao;

  /* ---------------- sessão ---------------- */

  function lerSessao() {
    try {
      const s = JSON.parse(ler(K_SESSAO) || 'null');
      if (s && typeof s.t === 'string' && TOKEN_OK.test(s.t) && s.ate > Date.now() + 6e4) return s.t;
    } catch (e) { /* sessão estragada: some */ }
    apagar(K_SESSAO);
    return '';
  }
  function guardarSessao(t, horas) {
    S.token = t;
    gravar(K_SESSAO, JSON.stringify({ t: t, ate: Date.now() + Math.min(Number(horas) || 12, 12) * 36e5 - 6e4 }));
  }
  function sessaoCaiu(msg) {
    S.token = '';
    apagar(K_SESSAO);
    fecharFicha(true);
    S.pessoas = [];
    mostrarEntrar(msg || 'Sua sessão terminou. Entre de novo com a senha da equipe.');
  }

  /* ---------------- telas ---------------- */

  function tela(nome) {
    ['carregando', 'falhou', 'entrar', 'quem', 'app'].forEach(t => { $('tela-' + t).hidden = t !== nome; });
    document.body.dataset.tela = nome;
    document.body.classList.toggle('azul', nome !== 'app');
    fecharMenu();
  }

  function mostrarEntrar(msg) {
    tela('entrar');
    $('erro-entrar').textContent = msg || '';
    setTimeout(() => $('senha').focus(), 60);
  }
  function mostrarFalha(msg) {
    tela('falhou');
    $('falhou-msg').textContent = msg;
  }

  function mostrarQuem() {
    tela('quem');
    const lista = $('lista-quem');
    lista.replaceChildren();
    S.equipe.forEach(n => {
      lista.append(h('button', { type: 'button', class: 'nome-op', 'data-nome': n, 'aria-current': n === S.eu ? 'true' : null }, [
        h('span', { class: 'avatar', 'aria-hidden': 'true', text: iniciais(n) }),
        h('span', { class: 'nome-txt', text: n }),
        n === S.eu ? icone('check') : null,
      ]));
    });
    const temEquipe = S.equipe.length > 0;
    $('quem-vazio').hidden = temEquipe;
    $('lista-quem').hidden = !temEquipe;
    $('quem-pular').hidden = temEquipe;
    $('quem-voltar').hidden = !(temEquipe && S.equipe.indexOf(S.eu) >= 0);
  }

  function mostrarApp() {
    tela('app');
    atualizarEu();
    render();
  }

  function depoisDeCarregar() {
    if (S.equipe.length && S.equipe.indexOf(S.eu) < 0) mostrarQuem();
    else mostrarApp();
  }

  async function primeiraCarga() {
    tela('carregando');
    try {
      const r = await api({ acao: 'dados', token: S.token });
      if (!r.ok) { mostrarFalha(msgDe(r, 'Não deu para carregar agora.')); return; }
      aplicarDados(r);
      depoisDeCarregar();
    } catch (e) {
      if (!e.sessao) mostrarFalha('Não deu para falar com a planilha. Confira a internet e tente de novo.');
    }
  }

  async function recarregar(manual) {
    if (!S.token || document.body.dataset.tela !== 'app') return;
    if (S.carregando) return;
    if (S.pendentes) { S.recarregarDepois = true; return; }
    if (!manual && editandoTexto()) return;
    S.carregando = true;
    $('btn-atualizar').classList.add('girando');
    if (manual) status('Atualizando…');
    try {
      const r = await api({ acao: 'dados', token: S.token });
      if (r.ok) {
        aplicarDados(r);
        if (S.equipe.length && S.equipe.indexOf(S.eu) < 0) { mostrarQuem(); return; }
        render();
      } else if (manual) {
        aviso(msgDe(r, 'Não deu para atualizar agora.'));
      }
    } catch (e) {
      if (!e.sessao) {
        S.offline = true;
        if (manual) aviso('Sem conexão. Confira a internet e tente de novo.');
      }
    } finally {
      S.carregando = false;
      $('btn-atualizar').classList.remove('girando');
      status();
    }
  }

  function editandoTexto() {
    const a = document.activeElement;
    return !!(a && a.dataset && a.dataset.texto);
  }

  /* ---------------- status e avisos ---------------- */

  function status(txt) {
    const el = $('status');
    el.classList.toggle('alerta', !txt && S.offline);
    if (txt) { el.textContent = txt; return; }
    if (S.pendentes) { el.textContent = 'Salvando…'; return; }
    if (S.offline) { el.textContent = 'Sem conexão. As mudanças só são salvas com internet.'; return; }
    if (!S.ultima) { el.textContent = ''; return; }
    const min = Math.floor((Date.now() - S.ultima) / 6e4);
    el.textContent = 'Atualizado ' + (min < 1 ? 'agora' : min === 1 ? 'há 1 minuto' : 'há ' + min + ' minutos') + ' · ' +
      S.pessoas.length + (S.pessoas.length === 1 ? ' pessoa' : ' pessoas');
  }

  let avisoRelogio = 0;
  function aviso(txt, acaoTxt, acaoFn, ms) {
    const a = $('aviso');
    const b = $('aviso-acao');
    $('aviso-txt').textContent = txt;
    b.hidden = !acaoTxt;
    b.textContent = acaoTxt || '';
    b.onclick = acaoFn ? () => { esconderAviso(); acaoFn(); } : null;
    a.classList.add('ver');
    clearTimeout(avisoRelogio);
    avisoRelogio = setTimeout(esconderAviso, ms || (acaoTxt ? 6000 : 3400));
  }
  function esconderAviso() { $('aviso').classList.remove('ver'); }

  /* ---------------- desenho das telas ---------------- */

  function visiveis(filtro) {
    const q = semAcento(S.busca.trim());
    const qd = digitos(S.busca);
    return S.pessoas.filter(p => {
      const f = filtro || S.filtro;
      if (f === 'meus' && (!S.eu || p.atendente !== S.eu)) return false;
      if (f === 'livres' && p.atendente) return false;
      if (f === 'atrasados' && !atrasado(p)) return false;
      if (q) {
        const nomeOk = semAcento(p.nome).indexOf(q) >= 0;
        const foneOk = qd.length >= 3 && p.fone.indexOf(qd) >= 0;
        if (!nomeOk && !foneOk) return false;
      }
      return true;
    });
  }

  function render() {
    if (document.body.dataset.tela !== 'app') return;
    const jornada = S.aba === 'jornada';
    $('aba-jornada').setAttribute('aria-selected', String(jornada));
    $('aba-deps').setAttribute('aria-selected', String(!jornada));
    $('aba-jornada').tabIndex = jornada ? 0 : -1;
    $('aba-deps').tabIndex = jornada ? -1 : 0;
    $('painel-jornada').hidden = !jornada;
    $('painel-deps').hidden = jornada;
    if (jornada) renderJornada(); else renderDeps();
    if (S.aberta) renderFicha();
    status();
  }

  function renderJornada() {
    document.querySelectorAll('[data-modo]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.modo === S.modo)));
    document.querySelectorAll('[data-filtro]').forEach(b => {
      b.setAttribute('aria-pressed', String(b.dataset.filtro === S.filtro));
      b.querySelector('.n').textContent = String(visiveis(b.dataset.filtro).length);
    });
    const lista = visiveis();
    const vazio = $('vazio');
    const quadro = $('quadro');
    const listaEl = $('lista');
    if (!lista.length) {
      quadro.hidden = true;
      listaEl.hidden = true;
      vazio.hidden = false;
      if (!S.pessoas.length) {
        vazio.replaceChildren(h('h2', { text: 'Nenhuma decisão ainda' }),
          h('p', { text: 'Assim que alguém registrar a decisão pela página do Janeiro Profético, a pessoa aparece aqui.' }));
      } else {
        vazio.replaceChildren(h('h2', { text: 'Ninguém encontrado' }),
          h('p', { text: S.busca ? 'Nenhum nome ou telefone com “' + S.busca.trim() + '” neste filtro.' : 'Ninguém neste filtro agora.' }),
          h('button', { type: 'button', class: 'btn-sec', 'data-acao': 'limpar-filtros', text: 'Ver todos' }));
      }
      return;
    }
    vazio.hidden = true;
    if (S.modo === 'lista') {
      quadro.hidden = true;
      listaEl.hidden = false;
      renderLista(lista);
    } else {
      listaEl.hidden = true;
      quadro.hidden = false;
      renderQuadro(lista);
    }
  }

  function cartao(p) {
    const meta = h('span', { class: 'card-meta' }, [tagDecisao(p.decisao), p.quando ? h('span', { text: textoDias(p) }) : null]);
    if (atrasado(p)) meta.append(h('span', { class: 'tag tag-atraso', text: '30+ dias' }));
    return h('button', { type: 'button', class: 'card', 'data-id': p.id, 'aria-label': rotuloAcessivel(p) }, [
      h('span', { class: 'card-nome', text: p.nome }),
      meta,
      h('span', { class: 'card-pe' }, [textoFalta(p), avatarDe(p.atendente)]),
    ]);
  }

  function renderQuadro(lista) {
    const quadro = $('quadro');
    const x = quadro.scrollLeft;
    const colunas = ETAPAS.map(et => {
      const doGrupo = lista.filter(p => etapa(p) === et.k).sort(porData);
      const cards = h('div', { class: 'cards' });
      if (doGrupo.length) doGrupo.forEach(p => cards.append(cartao(p)));
      else cards.append(h('p', { class: 'vazio-col', text: 'Ninguém aqui' }));
      return h('section', { class: 'coluna tom-' + et.tom, 'aria-labelledby': 'col-' + et.k }, [
        h('div', { class: 'col-cab' }, [
          h('span', { class: 'ponto', 'aria-hidden': 'true' }),
          h('h2', { id: 'col-' + et.k, text: et.nome }),
          h('span', { class: 'qtd', text: String(doGrupo.length), 'aria-label': doGrupo.length + (doGrupo.length === 1 ? ' pessoa' : ' pessoas') }),
        ]),
        h('p', { class: 'col-falta', text: et.falta }),
        cards,
      ]);
    });
    quadro.replaceChildren(...colunas);
    quadro.scrollLeft = x;
  }

  function linha(p, sub) {
    return h('button', { type: 'button', class: 'linha', 'data-id': p.id, 'aria-label': rotuloAcessivel(p) }, [
      h('span', { class: 'linha-txt' }, [h('span', { class: 'linha-nome', text: p.nome }), h('span', { class: 'linha-sub' }, sub)]),
      avatarDe(p.atendente),
      icone('chev', 'chev'),
    ]);
  }

  function renderLista(lista) {
    const blocos = [];
    ETAPAS.forEach(et => {
      const doGrupo = lista.filter(p => etapa(p) === et.k).sort(porData);
      if (!doGrupo.length) return;
      blocos.push(h('h2', { class: 'grupo-titulo tom-' + et.tom }, [
        h('span', { class: 'ponto', 'aria-hidden': 'true' }), h('span', { text: et.nome }), h('span', { text: String(doGrupo.length) }),
      ]));
      const g = h('div', { class: 'grupo' });
      doGrupo.forEach(p => g.append(linha(p, [
        tagDecisao(p.decisao),
        p.quando ? h('span', { text: textoDias(p) }) : null,
        atrasado(p) ? h('span', { class: 'tag tag-atraso', text: '30+ dias' }) : null,
        textoFalta(p),
      ])));
      blocos.push(g);
    });
    $('lista').replaceChildren(...blocos);
  }

  function renderDeps() {
    const encaminhados = S.pessoas.filter(p => p.depto && p.fica !== 'Não');
    const semResp = encaminhados.filter(p => !p.resp).length;
    const topo = $('deps-topo');
    topo.replaceChildren(
      h('b', { text: encaminhados.length + (encaminhados.length === 1 ? ' pessoa encaminhada' : ' pessoas encaminhadas') }),
      semResp ? ' · ' + semResp + ' sem responsável anotado' : encaminhados.length ? ' · todas com responsável' : ' · quem escolher um departamento aparece aqui');
    const nomes = S.deps.slice();
    encaminhados.forEach(p => { if (nomes.indexOf(p.depto) < 0) nomes.push(p.depto); });
    const cartoes = nomes.map(dep => {
      const doDep = encaminhados.filter(p => p.depto === dep).sort(porNome);
      const sec = h('section', { class: 'dep' + (doDep.length ? '' : ' zero'), 'aria-label': dep });
      sec.append(h('div', { class: 'dep-cab' }, [h('h2', { text: dep }), h('span', { class: 'qtd', text: String(doDep.length) })]));
      if (!doDep.length) {
        sec.append(h('p', { class: 'dep-vazio', text: 'Ninguém encaminhado ainda' }));
      } else {
        doDep.forEach(p => sec.append(linha(p, [
          p.resp ? h('span', { class: 'resp-ok', text: 'Responsável: ' + p.resp }) : h('span', { class: 'falta', text: 'Falta anotar o responsável' }),
        ])));
      }
      return sec;
    });
    // departamentos com gente primeiro, na ordem da planilha
    cartoes.sort((a, b) => Number(a.classList.contains('zero')) - Number(b.classList.contains('zero')));
    $('deps').replaceChildren(...cartoes);
  }

  /* ---------------- ficha da pessoa ---------------- */

  function linkWhats(p) {
    const quem = S.eu ? 'Aqui é ' + S.eu + ', da equipe de integração (DIM) da AD Brás.' : 'Aqui é da equipe de integração (DIM) da AD Brás.';
    const msg = 'Olá, ' + primeiroNome(p.nome) + '! ' + quem + ' Ficamos muito felizes com a sua decisão no Janeiro Profético. Podemos conversar um pouquinho?';
    return 'https://wa.me/55' + p.fone + '?text=' + encodeURIComponent(msg);
  }

  function controle(p, q) {
    if (q.tipo === 'simnao') {
      return h('div', { class: 'simnao', role: 'group', 'aria-labelledby': 'q-' + q.k }, SIM_NAO.map(v =>
        h('button', {
          type: 'button', class: 'op ' + (v === 'Sim' ? 'op-sim' : 'op-nao'), 'aria-pressed': String(p[q.k] === v),
          'data-campo': q.k, 'data-valor': v, 'data-foco': 'op-' + q.k + '-' + v, text: v,
        })));
    }
    if (q.tipo === 'depto') {
      const g = h('div', { class: 'deps-ops', role: 'group', 'aria-labelledby': 'q-' + q.k });
      S.deps.forEach((d, i) => g.append(h('button', {
        type: 'button', class: 'dep-op', 'aria-pressed': String(p.depto === d),
        'data-campo': 'depto', 'data-valor': d, 'data-foco': 'dep-' + i, text: d,
      })));
      // valor escrito direto na planilha, fora da lista: aparece, mas não se escolhe por aqui
      if (p.depto && S.deps.indexOf(p.depto) < 0) g.append(h('span', { class: 'dep-op fora', 'aria-pressed': 'true', text: p.depto }));
      return g;
    }
    const multi = q.k === 'motivo';
    const campo = h(multi ? 'textarea' : 'input', {
      type: multi ? null : 'text', rows: multi ? '2' : null, maxlength: q.max, placeholder: q.dica,
      'data-texto': q.k, 'data-foco': 'txt-' + q.k, 'aria-labelledby': 'q-' + q.k,
      autocomplete: 'off', autocapitalize: 'sentences', enterkeyhint: 'done',
    });
    campo.value = p[q.k];
    return h('div', { class: 'texto' }, [
      campo,
      h('button', { type: 'button', class: 'pill', 'data-acao': 'salvar-texto', 'data-alvo': q.k, 'data-foco': 'salvar-' + q.k, hidden: true, text: 'Salvar' }),
    ]);
  }

  function montarFicha(p) {
    const frag = document.createDocumentFragment();
    frag.append(h('div', { class: 'ficha-barra' }, [
      h('span', { class: 'pega', 'aria-hidden': 'true' }),
      h('button', { type: 'button', class: 'fechar', 'data-acao': 'fechar', 'data-foco': 'fechar', text: 'Fechar' }),
    ]));
    const corpo = h('div', { class: 'ficha-corpo' });
    corpo.append(h('header', { class: 'ficha-cab' }, [
      h('h2', { id: 'ficha-nome', tabindex: '-1', text: p.nome }),
      h('p', { class: 'ficha-meta' }, [tagDecisao(p.decisao), p.quando ? h('span', { text: 'Decidiu em ' + dataBr(p.quando) + ' · ' + textoDias(p) }) : null]),
      p.whats ? h('p', { class: 'ficha-fone', text: p.whats }) : null,
    ]));
    if (p.fone) {
      corpo.append(h('div', { class: 'acoes' }, [
        h('a', { class: 'btn-wa', href: linkWhats(p), target: '_blank', rel: 'noopener noreferrer', 'data-acao': 'whats', 'data-foco': 'wa' }, [icone('chat'), 'WhatsApp']),
        h('a', { class: 'btn-tel', href: 'tel:+55' + p.fone, 'data-foco': 'tel' }, [icone('fone'), 'Ligar']),
      ]));
    }

    // quem está atendendo
    const minha = !!S.eu && p.atendente === S.eu;
    const g = h('div', { class: 'g' });
    g.append(h('div', { class: 'atend' }, [
      p.atendente
        ? h('span', { class: 'avatar' + (minha ? ' minha' : ''), 'aria-hidden': 'true', text: iniciais(p.atendente) })
        : h('span', { class: 'avatar ninguem', 'aria-hidden': 'true', text: '?' }),
      h('span', { class: 'atend-nome' + (p.atendente ? '' : ' ninguem'), text: p.atendente ? p.atendente + (minha ? ' (você)' : '') : 'Ninguém ainda' }),
      S.eu && !minha && S.equipe.indexOf(S.eu) >= 0
        ? h('button', { type: 'button', class: 'pill', 'data-acao': 'assumir', 'data-foco': 'assumir', text: 'Assumir' })
        : null,
    ]));
    if (S.equipe.length) {
      const sel = h('select', { 'data-acao': 'atendente', 'data-foco': 'atend', 'aria-label': 'Trocar quem está atendendo' });
      sel.append(h('option', { value: '', text: 'Ninguém atendendo' }));
      S.equipe.forEach(n => sel.append(h('option', { value: n, text: n })));
      if (p.atendente && S.equipe.indexOf(p.atendente) < 0) sel.append(h('option', { value: p.atendente, disabled: true, text: p.atendente + ' (fora da equipe)' }));
      sel.value = p.atendente;
      g.append(h('label', { class: 'trocar' }, [h('span', { text: p.atendente ? 'Passar para outra pessoa' : 'Escolher quem atende' }), icone('chev', 'chev'), sel]));
    } else {
      g.append(h('p', { class: 'atend-dica', text: 'Para marcar quem atende, coloque os nomes da equipe na aba Equipe da planilha.' }));
    }
    corpo.append(h('h3', { class: 'g-titulo', text: 'Em atendimento por' }), g);

    // jornada: as perguntas da planilha, com a próxima destacada
    const ol = h('ol', { class: 'passos' });
    const prox = falta(p);
    let n = 0;
    PERGUNTAS.forEach(q => {
      if (q.se && !q.se(p)) return;
      n++;
      const feito = !!p[q.k];
      const atual = prox === q.k;
      const corpoP = h('div', { class: 'passo-corpo' }, [h('p', { class: 'pergunta', id: 'q-' + q.k, text: q.q })]);
      if (atual) corpoP.append(h('span', { class: 'tag-falta', text: 'Falta responder' }));
      corpoP.append(controle(p, q));
      ol.append(h('li', {
        class: 'passo' + (feito ? ' respondido' : '') + (atual ? ' atual' : ''),
        'aria-busy': S.salvando[p.id + '|' + q.k] ? 'true' : null,
      }, [h('span', { class: 'marca-p', 'aria-hidden': 'true' }, feito ? icone('check') : String(n)), corpoP]));
    });
    if (!p.fica) ol.append(h('li', { class: 'passo dica', text: 'Depois de marcar se fica na AD Brás, aparecem as perguntas do departamento ou do motivo.' }));
    corpo.append(h('h3', { class: 'g-titulo', text: 'Jornada' }), ol);
    if (p.atualizado) corpo.append(h('p', { class: 'ficha-rodape', text: 'Última mudança: ' + p.atualizado }));
    frag.append(corpo);
    return frag;
  }

  function renderFicha() {
    const f = $('ficha');
    const p = achar(S.aberta);
    if (!p) { aviso('Esta pessoa não está mais na lista.'); pedirFechar(); return; }
    // guarda o que está sendo digitado e onde estava o foco
    const ativo = f.contains(document.activeElement) ? document.activeElement : null;
    const foco = ativo && ativo.dataset ? ativo.dataset.foco : '';
    const texto = ativo && ativo.dataset && ativo.dataset.texto
      ? { valor: ativo.value, ini: ativo.selectionStart, fim: ativo.selectionEnd } : null;
    const rolagem = f.scrollTop;
    f.replaceChildren(montarFicha(p));
    f.scrollTop = rolagem;
    if (foco) {
      const alvo = f.querySelector('[data-foco="' + CSS.escape(foco) + '"]');
      if (alvo) {
        if (texto) { alvo.value = texto.valor; atualizarSujo(alvo); }
        alvo.focus({ preventScroll: true });
        if (texto) { try { alvo.setSelectionRange(texto.ini, texto.fim); } catch (e) { /* sem seleção */ } }
      }
    }
  }

  function abrirFicha(id) {
    if (!achar(id)) return;
    fecharMenu();
    S.aberta = id;
    S.origem = id;
    renderFicha();
    const f = $('ficha');
    const fundo = $('ficha-fundo');
    f.hidden = false;
    fundo.hidden = false;
    f.scrollTop = 0;
    requestAnimationFrame(() => { f.classList.add('aberta'); fundo.classList.add('aberto'); });
    document.body.classList.add('travado');
    try { history.pushState({ ficha: id }, ''); } catch (e) { /* sem histórico */ }
    setTimeout(() => { const t = $('ficha-nome'); if (t) t.focus({ preventScroll: true }); }, 60);
  }

  function pedirFechar() {
    if (history.state && history.state.ficha) history.back(); // o botão voltar do celular também fecha
    else fecharFicha();
  }

  function fecharFicha(semAnimacao) {
    if (!S.aberta) return;
    // texto digitado e não salvo é salvo antes de fechar
    const a = document.activeElement;
    if (a && a.dataset && a.dataset.texto && $('ficha').contains(a)) salvarTexto(a);
    S.aberta = '';
    const f = $('ficha');
    const fundo = $('ficha-fundo');
    f.classList.remove('aberta');
    fundo.classList.remove('aberto');
    document.body.classList.remove('travado');
    setTimeout(() => { if (!S.aberta) { f.hidden = true; fundo.hidden = true; f.replaceChildren(); } }, semAnimacao ? 0 : 340);
    if (S.origem) {
      const volta = document.querySelector('[data-id="' + CSS.escape(S.origem) + '"]');
      if (volta) volta.focus({ preventScroll: true });
    }
  }

  // mantém o Tab dentro da ficha aberta
  function prenderFoco(e) {
    const itens = Array.from($('ficha').querySelectorAll('button, a[href], input, textarea, select, [tabindex="0"]'))
      .filter(el => !el.hidden && !el.disabled && el.offsetParent !== null);
    if (!itens.length) return;
    const primeiro = itens[0];
    const ultimo = itens[itens.length - 1];
    if (e.shiftKey && document.activeElement === primeiro) { e.preventDefault(); ultimo.focus(); }
    else if (!e.shiftKey && document.activeElement === ultimo) { e.preventDefault(); primeiro.focus(); }
  }

  function atualizarSujo(campo) {
    const p = achar(S.aberta);
    const botao = campo.parentElement && campo.parentElement.querySelector('[data-acao="salvar-texto"]');
    if (!p || !botao) return;
    botao.hidden = limpar(campo.value, campo.maxLength > 0 ? campo.maxLength : 400) === p[campo.dataset.texto];
  }

  function salvarTexto(campo) {
    const p = achar(S.aberta);
    if (!p || !campo) return;
    const k = campo.dataset.texto;
    const v = limpar(campo.value, campo.maxLength > 0 ? campo.maxLength : 400);
    if (v !== p[k]) salvar(p, k, v);
    else atualizarSujo(campo);
  }

  /* ---------------- salvar ---------------- */

  function salvar(p, campo, para, desfazendo) {
    const de = p[campo];
    if (de === para) return;
    if (S.equipe.length && S.equipe.indexOf(S.eu) < 0) {
      aviso('Escolha quem você é antes de mudar algo.');
      return;
    }
    const id = p.id;
    const chave = id + '|' + campo;
    p[campo] = para; // a tela já mostra a mudança; se não salvar, volta
    S.pendentes++;
    S.salvando[chave] = (S.salvando[chave] || 0) + 1;
    render();
    S.fila = S.fila.then(async () => {
      try {
        const r = await api({ acao: 'salvar', token: S.token, id: id, campo: campo, de: de, para: para, por: S.eu || '' });
        if (r.ok) {
          if (r.pessoa) trocar(r.pessoa);
          if (desfazendo) aviso('Mudança desfeita');
          else aviso('Salvo', 'Desfazer', () => { const q = achar(id); if (q && q[campo] === para) salvar(q, campo, de, true); });
        } else if (r.erro === 'conflito' && r.pessoa) {
          trocar(r.pessoa);
          aviso(msgDe(r, 'Alguém mudou isto agora. Veja como ficou.'), null, null, 5000);
        } else if (r.erro === 'sumiu') {
          S.pessoas = S.pessoas.filter(x => x.id !== id);
          aviso(msgDe(r, 'Esta pessoa não está mais na planilha.'));
        } else {
          const q = achar(id);
          if (q && q[campo] === para) q[campo] = de;
          aviso(msgDe(r, 'Não deu para salvar. Tente de novo.'), null, null, 5000);
          if (r.erro === 'quem') { S.eu = ''; apagar(K_EU); S.fila.then(() => { fecharFicha(true); mostrarQuem(); }); }
        }
      } catch (e) {
        if (!e.sessao) {
          const q = achar(id);
          if (q && q[campo] === para) q[campo] = de;
          S.offline = true;
          aviso('Sem conexão: nada foi salvo. Tente de novo.', null, null, 5000);
        }
      } finally {
        S.pendentes--;
        if (!--S.salvando[chave]) delete S.salvando[chave];
        render();
        if (!S.pendentes && S.recarregarDepois) { S.recarregarDepois = false; recarregar(false); }
      }
    });
  }

  /* ---------------- conta ---------------- */

  function atualizarEu() {
    $('eu-ini').textContent = S.eu ? iniciais(S.eu) : '?';
    $('btn-eu').setAttribute('aria-label', S.eu ? 'Sua conta: ' + S.eu : 'Sua conta');
  }
  function abrirMenu() {
    const m = $('menu-eu');
    m.replaceChildren();
    const quem = h('p', { class: 'menu-quem', id: 'menu-nome' }, S.eu ? ['Você é', h('b', { text: S.eu })] : 'Nenhum nome escolhido');
    m.append(quem,
      h('button', { type: 'button', id: 'trocar-nome', text: S.eu ? 'Trocar meu nome' : 'Escolher meu nome' }),
      h('button', { type: 'button', id: 'sair', class: 'perigo', text: 'Sair deste aparelho' }));
    m.hidden = false;
    $('btn-eu').setAttribute('aria-expanded', 'true');
    m.querySelector('button').focus();
  }
  function fecharMenu() {
    const m = $('menu-eu');
    if (!m || m.hidden) return;
    m.hidden = true;
    $('btn-eu').setAttribute('aria-expanded', 'false');
  }
  function sair() {
    S.token = '';
    S.eu = '';
    S.pessoas = [];
    apagar(K_SESSAO);
    apagar(K_EU);
    fecharFicha(true);
    mostrarEntrar('Você saiu. Para voltar, digite a senha da equipe.');
  }

  /* ---------------- eventos ---------------- */

  function ligar() {
    // entrar
    $('form-entrar').addEventListener('submit', async ev => {
      ev.preventDefault();
      const btn = $('btn-entrar');
      if (btn.disabled) return;
      const senha = $('senha').value;
      if (!senha.trim()) { $('erro-entrar').textContent = 'Digite a senha da equipe.'; $('senha').focus(); return; }
      $('erro-entrar').textContent = '';
      btn.disabled = true;
      btn.classList.add('ocupado');
      try {
        const r = await api({ acao: 'entrar', senha: senha });
        if (!r.ok || typeof r.token !== 'string' || !TOKEN_OK.test(r.token)) {
          $('erro-entrar').textContent = msgDe(r, 'Não deu para entrar.');
          $('senha').select();
          return;
        }
        $('senha').value = '';
        guardarSessao(r.token, r.horas);
        await primeiraCarga();
      } catch (e) {
        $('erro-entrar').textContent = 'Sem conexão. Confira a internet e tente de novo.';
      } finally {
        btn.disabled = false;
        btn.classList.remove('ocupado');
      }
    });
    $('ver-senha').addEventListener('click', () => {
      const s = $('senha');
      const ver = s.type === 'password';
      s.type = ver ? 'text' : 'password';
      $('ver-senha').setAttribute('aria-pressed', String(ver));
      $('ver-senha').setAttribute('aria-label', ver ? 'Esconder senha' : 'Mostrar senha');
      s.focus();
    });
    $('falhou-tentar').addEventListener('click', () => { if (S.token) primeiraCarga(); else mostrarEntrar(); });
    $('falhou-sair').addEventListener('click', sair);

    // quem é você
    $('lista-quem').addEventListener('click', e => {
      const b = e.target.closest('[data-nome]');
      if (!b) return;
      S.eu = b.dataset.nome;
      gravar(K_EU, S.eu);
      mostrarApp();
      aviso('Olá, ' + primeiroNome(S.eu) + '!');
    });
    $('quem-pular').addEventListener('click', mostrarApp);
    $('quem-voltar').addEventListener('click', mostrarApp);

    // topo
    const abas = [$('aba-jornada'), $('aba-deps')];
    abas.forEach((b, i) => {
      b.addEventListener('click', () => { S.aba = i === 0 ? 'jornada' : 'deps'; render(); });
      b.addEventListener('keydown', e => {
        if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
        const outra = abas[1 - i];
        outra.click();
        outra.focus();
      });
    });
    $('btn-atualizar').addEventListener('click', () => recarregar(true));
    $('btn-eu').addEventListener('click', e => {
      e.stopPropagation();
      if ($('menu-eu').hidden) abrirMenu(); else fecharMenu();
    });
    $('menu-eu').addEventListener('click', e => {
      const b = e.target.closest('button');
      if (!b) return;
      fecharMenu();
      if (b.id === 'trocar-nome') mostrarQuem();
      if (b.id === 'sair') sair();
    });
    document.addEventListener('click', e => {
      if (!$('menu-eu').hidden && !$('menu-eu').contains(e.target)) fecharMenu();
    });

    // busca, modo e filtros
    let espera = 0;
    $('busca').addEventListener('input', e => {
      clearTimeout(espera);
      espera = setTimeout(() => { S.busca = e.target.value; render(); }, 120);
    });
    document.querySelectorAll('[data-modo]').forEach(b => b.addEventListener('click', () => {
      S.modo = b.dataset.modo;
      gravar(K_MODO, S.modo);
      render();
    }));
    document.querySelectorAll('[data-filtro]').forEach(b => b.addEventListener('click', () => {
      if (b.dataset.filtro === 'meus' && !S.eu) { aviso('Escolha seu nome no menu do canto para ver quem está com você.'); return; }
      S.filtro = b.dataset.filtro;
      render();
    }));

    // abrir uma pessoa (quadro, lista e departamentos)
    ['quadro', 'lista', 'deps'].forEach(id => $(id).addEventListener('click', e => {
      const b = e.target.closest('[data-id]');
      if (b) abrirFicha(b.dataset.id);
    }));
    $('vazio').addEventListener('click', e => {
      if (!e.target.closest('[data-acao="limpar-filtros"]')) return;
      S.filtro = 'todos';
      S.busca = '';
      $('busca').value = '';
      render();
    });

    // ficha
    const ficha = $('ficha');
    $('ficha-fundo').addEventListener('click', pedirFechar);
    ficha.addEventListener('click', e => {
      const alvo = e.target.closest('button, a');
      if (!alvo || !ficha.contains(alvo)) return;
      const p = achar(S.aberta);
      const acao = alvo.dataset.acao;
      if (acao === 'fechar') { pedirFechar(); return; }
      if (!p) return;
      if (acao === 'assumir') { salvar(p, 'atendente', S.eu); return; }
      if (acao === 'whats') {
        if (p.boas !== 'Sim') {
          const id = p.id;
          setTimeout(() => aviso('Mandou as boas-vindas?', 'Marcar enviada', () => {
            const q = achar(id);
            if (q && q.boas !== 'Sim') salvar(q, 'boas', 'Sim');
          }, 10000), 900);
        }
        return;
      }
      if (acao === 'salvar-texto') {
        salvarTexto(ficha.querySelector('[data-texto="' + CSS.escape(alvo.dataset.alvo) + '"]'));
        return;
      }
      if (alvo.dataset.campo) {
        const c = alvo.dataset.campo;
        const v = alvo.dataset.valor;
        salvar(p, c, p[c] === v ? '' : v); // tocar de novo na escolha desmarca
      }
    });
    ficha.addEventListener('change', e => {
      const t = e.target;
      const p = achar(S.aberta);
      if (!p) return;
      if (t.dataset.acao === 'atendente') salvar(p, 'atendente', t.value);
      else if (t.dataset.texto) salvarTexto(t);
    });
    ficha.addEventListener('input', e => { if (e.target.dataset.texto) atualizarSujo(e.target); });
    ficha.addEventListener('keydown', e => {
      if (e.key === 'Enter' && e.target.dataset && e.target.dataset.texto && !e.isComposing) {
        e.preventDefault();
        e.target.blur(); // salva
      } else if (e.key === 'Escape') {
        e.preventDefault();
        pedirFechar();
      } else if (e.key === 'Tab') {
        prenderFoco(e);
      }
    });
    window.addEventListener('popstate', () => { if (S.aberta) fecharFicha(); });
    document.addEventListener('keydown', e => { if (e.key === 'Escape') fecharMenu(); });

    // mantém a lista em dia quando a equipe mexe ao mesmo tempo
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && Date.now() - S.ultima > 30000) recarregar(false);
    });
    setInterval(() => {
      if (document.visibilityState === 'visible' && Date.now() - S.ultima > 60000) recarregar(false);
      else if (document.body.dataset.tela === 'app' && !S.carregando) status();
    }, 20000);
    // sessão que venceu com a página aberta
    setInterval(() => { if (S.token && !lerSessao()) sessaoCaiu(); }, 60000);
  }

  function iniciar() {
    S.eu = ler(K_EU) || '';
    S.modo = ler(K_MODO) === 'lista' ? 'lista' : 'etapas';
    ligar();
    S.token = lerSessao();
    if (S.token) primeiraCarga(); else mostrarEntrar();
  }

  iniciar();
})();
