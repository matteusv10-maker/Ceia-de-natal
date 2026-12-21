/* DIM · Acompanhamento de novos membros da AD Brás (versão 3)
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
  const DIA = 864e5;
  const TOKEN_OK = /^\d{13}\.[0-9a-f]{32}\.[A-Za-z0-9_-]{43}$/;
  const ID_OK = /^[0-9a-f]{32}$/;
  const NS = 'http://www.w3.org/2000/svg';
  const SIM_NAO = ['Sim', 'Não'];
  const DECISOES = ['Aceitei a Jesus', 'Me reconciliei', 'Quero ser membro'];
  const DECISAO_CURTA = { 'Aceitei a Jesus': 'Aceitou Jesus', 'Me reconciliei': 'Reconciliou', 'Quero ser membro': 'Quer ser membro' };
  const CAMPOS_TEXTO = ['nome', 'whats', 'fone', 'decisao', 'boas', 'resposta', 'fica', 'depto', 'resp', 'motivo', 'atendente', 'atualizado'];
  // de onde a pessoa veio; por enquanto todas chegam pela página de decisões do Janeiro Profético
  const ORIGEM_PADRAO = 'Janeiro Profético 2027';
  const LARGO = window.matchMedia('(min-width:1024px)');
  const largo = () => LARGO.matches;

  // As etapas seguem as perguntas da planilha do DIM, nesta ordem
  const ETAPAS = [
    { k: 'novos', nome: 'Novos', enche: 0 },
    { k: 'aguardando', nome: 'Aguardando resposta', enche: 0.25 },
    { k: 'conversa', nome: 'Em conversa', enche: 0.5 },
    { k: 'encaminhar', nome: 'Encaminhar ao departamento', enche: 0.75 },
    { k: 'dep', nome: 'No departamento', enche: 1 },
    { k: 'nao', nome: 'Não vão ficar', enche: -1 },
  ];
  const PASSOS = [
    { k: 'boas', curto: 'Boas-vindas enviadas', q: 'O DIM já enviou a mensagem de boas-vindas?', tipo: 'simnao' },
    { k: 'resposta', curto: 'Obteve resposta', q: 'A pessoa respondeu a mensagem?', tipo: 'simnao' },
    { k: 'fica', curto: 'Ficará na AD Brás', q: 'A pessoa vai ficar na AD Brás?', tipo: 'simnao' },
    { k: 'depto', curto: 'Departamento', q: 'Qual o departamento de interesse?', tipo: 'depto', se: p => p.fica === 'Sim' },
    { k: 'resp', curto: 'Quem recebeu no departamento', q: 'Quem é o responsável no departamento?', tipo: 'texto', max: 80, dica: 'Nome de quem recebeu o contato', se: p => p.fica === 'Sim' },
    { k: 'motivo', curto: 'Motivo', q: 'Se não vai ficar, qual o motivo?', tipo: 'texto', max: 300, dica: 'Escreva o motivo', se: p => p.fica === 'Não' },
  ];

  const S = {
    token: '', eu: '', pessoas: [], equipe: [], deps: [], curto: {}, ultima: 0, offline: false,
    aba: 'pessoas', filtro: 'todos', busca: '',
    aberta: '', editando: '', carregando: false, pendentes: 0, salvando: {},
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

  // ícones do sprite da página (Lucide e WhatsApp)
  function icone(nome, classe) {
    const s = document.createElementNS(NS, 'svg');
    s.setAttribute('class', 'ic' + (classe ? ' ' + classe : ''));
    s.setAttribute('aria-hidden', 'true');
    s.setAttribute('focusable', 'false');
    const u = document.createElementNS(NS, 'use');
    u.setAttribute('href', '#i-' + nome);
    s.appendChild(u);
    return s;
  }

  // ícone de etapa: círculo que enche conforme a pessoa avança
  function iconeEtapa(k, classe) {
    const et = ETAPAS.find(e => e.k === k);
    const s = document.createElementNS(NS, 'svg');
    s.setAttribute('viewBox', '0 0 24 24');
    s.setAttribute('class', 'etapa-ic t-' + k + (classe ? ' ' + classe : ''));
    s.setAttribute('aria-hidden', 'true');
    s.setAttribute('focusable', 'false');
    const add = (tag, at) => { const el = document.createElementNS(NS, tag); for (const a in at) { if (at[a] != null) el.setAttribute(a, at[a]); } s.appendChild(el); return el; };
    if (et.enche === 1 || et.enche === -1) {
      add('circle', { cx: 12, cy: 12, r: 10, fill: 'currentColor' });
      add('path', et.enche === 1
        ? { d: 'M7.5 12.3l3 3 6-6.3', fill: 'none', stroke: '#fff', 'stroke-width': 2.4, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }
        : { d: 'M8.5 8.5l7 7M15.5 8.5l-7 7', fill: 'none', stroke: '#fff', 'stroke-width': 2.4, 'stroke-linecap': 'round' });
      return s;
    }
    add('circle', { cx: 12, cy: 12, r: 9.5, fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-dasharray': et.enche === 0 ? '3.2 2.6' : null });
    if (et.enche > 0) {
      const a = et.enche * 2 * Math.PI;
      const x = 12 + 5.5 * Math.sin(a);
      const y = 12 - 5.5 * Math.cos(a);
      add('path', { d: 'M12 12V6.5A5.5 5.5 0 ' + (et.enche > 0.5 ? 1 : 0) + ' 1 ' + x.toFixed(2) + ' ' + y.toFixed(2) + 'Z', fill: 'currentColor' });
    }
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
  // nome curto de quem é da equipe ("Ana"; "Ana P." se houver duas Anas)
  function apelidos(equipe) {
    const m = {};
    const conta = {};
    equipe.forEach(n => { const f = primeiroNome(n); conta[f] = (conta[f] || 0) + 1; });
    equipe.forEach(n => {
      const partes = n.trim().split(/\s+/);
      const f = primeiroNome(n);
      m[n] = conta[f] > 1 && partes[1] ? f + ' ' + partes[1][0].toUpperCase() + '.' : f;
    });
    return m;
  }
  const curto = n => S.curto[n] || primeiroNome(n);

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
  function proximoTexto(p) {
    switch (falta(p)) {
      case 'boas': return 'Enviar boas-vindas';
      case 'resposta': return p.resposta === 'Não' ? 'Sem resposta: tentar de novo' : 'Ver se respondeu';
      case 'fica': return 'Perguntar se vai ficar';
      case 'depto': return 'Escolher o departamento';
      case 'resp': return 'Anotar quem recebeu';
      case 'motivo': return 'Anotar o motivo';
      default: return p.fica === 'Não' ? 'Não vai ficar' : 'Em ' + p.depto;
    }
  }
  const concluida = p => falta(p) === '';
  const atrasado = p => !!p.quando && diasDesde(p.quando) >= 30 && !concluida(p);
  const porData = (a, b) => (a.quando || 0) - (b.quando || 0) || a.nome.localeCompare(b.nome, 'pt-BR');
  const porNome = (a, b) => a.nome.localeCompare(b.nome, 'pt-BR');
  const nomeEtapa = k => ETAPAS.find(e => e.k === k).nome;

  function tagDecisao(dec) {
    const i = DECISOES.indexOf(dec) + 1;
    return h('span', { class: 'tag dec-' + i, text: DECISAO_CURTA[dec] || dec || 'Sem decisão' });
  }
  function rotuloAcessivel(p) {
    return [p.nome, textoDias(p), concluida(p) ? proximoTexto(p) : 'próximo passo: ' + proximoTexto(p),
      p.atendente ? 'atendimento com ' + p.atendente : 'sem ninguém atendendo'].filter(Boolean).join(', ');
  }

  /* ---------------- dados ---------------- */

  function normalizar(p) {
    if (!p || typeof p !== 'object' || typeof p.id !== 'string' || !ID_OK.test(p.id)) return null;
    const o = { id: p.id, quando: typeof p.quando === 'number' && isFinite(p.quando) ? p.quando : null };
    CAMPOS_TEXTO.forEach(k => { o[k] = typeof p[k] === 'string' ? p[k] : ''; });
    if (!/^\d{10,11}$/.test(o.fone)) o.fone = '';
    o.origem = typeof p.origem === 'string' && p.origem.trim() ? limpar(p.origem, 60) : ORIGEM_PADRAO;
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
    S.curto = apelidos(S.equipe);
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
        h('span', { class: 'av', 'aria-hidden': 'true', text: iniciais(n) }),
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
        if (manual) aviso('Lista atualizada');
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
    const n = S.pessoas.length;
    el.textContent = n + (n === 1 ? ' pessoa' : ' pessoas') + ' · atualizado ' +
      (min < 1 ? 'agora' : min === 1 ? 'há 1 minuto' : 'há ' + min + ' minutos');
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
    avisoRelogio = setTimeout(esconderAviso, ms || (acaoTxt ? 6000 : 3000));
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
      if (q) {
        const nomeOk = semAcento(p.nome).indexOf(q) >= 0;
        const foneOk = qd.length >= 3 && p.fone.indexOf(qd) >= 0;
        if (!nomeOk && !foneOk) return false;
      }
      return true;
    });
  }
  const encaminhados = () => S.pessoas.filter(p => p.depto && p.fica !== 'Não');

  function render() {
    if (document.body.dataset.tela !== 'app') return;
    const pessoas = S.aba === 'pessoas';
    ['pessoas', 'deps'].forEach(a => {
      const b = $('aba-' + a);
      b.setAttribute('aria-selected', String(S.aba === a));
      b.tabIndex = S.aba === a ? 0 : -1;
    });
    $('titulo').textContent = pessoas ? 'Pessoas' : 'Departamentos';
    $('ferramentas').hidden = !pessoas;
    $('painel-pessoas').hidden = !pessoas;
    $('painel-deps').hidden = pessoas;
    $('n-pessoas').textContent = String(S.pessoas.length);
    $('n-deps').textContent = String(encaminhados().length);
    if (pessoas) renderPessoas(); else renderDeps();
    renderFicha();
    status();
  }

  // linha de pessoa: nome e próximo passo; dias e quem acompanha à direita
  function linha(p, sub, subClasse) {
    const minha = !!S.eu && p.atendente === S.eu;
    const quem = p.atendente
      ? h('span', { class: 'l-quem' + (minha ? ' minha' : ''), title: p.atendente }, [icone('circle-user'), h('span', { text: minha ? 'Você' : curto(p.atendente) })])
      : h('span', { class: 'l-quem livre', text: 'Ninguém' });
    return h('button', {
      type: 'button', class: 'linha', 'data-id': p.id, 'aria-label': rotuloAcessivel(p),
      'aria-current': largo() && S.aberta === p.id ? 'true' : null,
    }, [
      h('span', { class: 'av', 'aria-hidden': 'true', text: iniciais(p.nome) }),
      h('span', { class: 'l-txt' }, [
        h('span', { class: 'l-nome', text: p.nome }),
        h('span', { class: 'l-sub' + (subClasse ? ' ' + subClasse : ''), text: sub }),
      ]),
      h('span', { class: 'l-dir' }, [
        p.quando ? h('span', { class: 'l-dias' + (atrasado(p) ? ' atraso' : ''), text: textoDias(p) }) : null,
        quem,
      ]),
      icone('chevron-right', 'chev'),
    ]);
  }

  function renderPessoas() {
    document.querySelectorAll('[data-filtro]').forEach(b => {
      b.setAttribute('aria-pressed', String(b.dataset.filtro === S.filtro));
      const n = b.querySelector('.n');
      if (n) n.textContent = String(visiveis(b.dataset.filtro).length);
    });
    const lista = visiveis();
    const vazio = $('vazio');
    const el = $('lista');
    if (!lista.length) {
      el.replaceChildren();
      vazio.hidden = false;
      if (!S.pessoas.length) {
        vazio.replaceChildren(icone('users'), h('h2', { text: 'Ninguém por aqui ainda' }),
          h('p', { text: 'Quando alguém registrar uma decisão, a pessoa aparece nesta lista.' }));
      } else if (S.busca.trim()) {
        vazio.replaceChildren(icone('search'), h('h2', { text: 'Ninguém encontrado' }),
          h('p', { text: 'Nenhum nome ou telefone com “' + S.busca.trim() + '”.' }),
          h('button', { type: 'button', class: 'btn-sec', 'data-acao': 'limpar-filtros', text: 'Limpar a busca' }));
      } else {
        vazio.replaceChildren(icone('user-check'), h('h2', { text: S.filtro === 'meus' ? 'Ninguém com você' : 'Todo mundo tem alguém' }),
          h('p', { text: S.filtro === 'meus' ? 'Abra uma pessoa e toque em "Iniciar o atendimento" ou "Continuar o atendimento".' : 'Todas as pessoas já têm alguém da equipe atendendo.' }),
          h('button', { type: 'button', class: 'btn-sec', 'data-acao': 'limpar-filtros', text: 'Ver todos' }));
      }
      return;
    }
    vazio.hidden = true;
    const blocos = [];
    ETAPAS.forEach(et => {
      const doGrupo = lista.filter(p => etapa(p) === et.k).sort(porData);
      if (!doGrupo.length) return;
      blocos.push(h('h2', { class: 'sec' }, [
        iconeEtapa(et.k), h('span', { class: 'sec-txt', text: et.nome }),
        h('span', { class: 'sec-n', text: String(doGrupo.length), 'aria-label': doGrupo.length + (doGrupo.length === 1 ? ' pessoa' : ' pessoas') }),
      ]));
      const g = h('div', { class: 'grupo' });
      doGrupo.forEach(p => g.append(linha(p, proximoTexto(p), concluida(p) ? (et.k === 'dep' ? 'feito' : '') : '')));
      blocos.push(g);
    });
    el.replaceChildren(...blocos);
  }

  function renderDeps() {
    const enc = encaminhados();
    const semResp = enc.filter(p => !p.resp).length;
    $('deps-topo').textContent = enc.length
      ? enc.length + (enc.length === 1 ? ' pessoa encaminhada' : ' pessoas encaminhadas') + (semResp ? ' · ' + semResp + ' sem responsável anotado' : ' · todas com responsável')
      : 'Quem escolher um departamento aparece aqui.';
    const nomes = S.deps.slice();
    enc.forEach(p => { if (nomes.indexOf(p.depto) < 0) nomes.push(p.depto); });
    const blocos = [];
    const vazios = [];
    nomes.forEach(dep => {
      const doDep = enc.filter(p => p.depto === dep).sort(porNome);
      if (!doDep.length) { vazios.push(dep); return; }
      blocos.push(h('h2', { class: 'sec' }, [h('span', { class: 'sec-txt', text: dep }), h('span', { class: 'sec-n', text: String(doDep.length) })]));
      const g = h('div', { class: 'grupo' });
      doDep.forEach(p => g.append(p.resp ? linha(p, 'Recebido por ' + p.resp, '') : linha(p, 'Falta anotar quem recebeu', 'falta')));
      blocos.push(g);
    });
    if (vazios.length) {
      blocos.push(h('h2', { class: 'sec' }, [h('span', { class: 'sec-txt', text: 'Ainda sem ninguém' })]));
      blocos.push(h('div', { class: 'grupo' }, h('p', { class: 'sem-ninguem', text: vazios.join(', ') })));
    }
    $('deps').replaceChildren(...blocos);
  }

  /* ---------------- ficha da pessoa ---------------- */

  function linkWhats(p) {
    const quem = S.eu ? 'Aqui é ' + S.eu + ', da equipe de integração (DIM) da AD Brás.' : 'Aqui é da equipe de integração (DIM) da AD Brás.';
    const evento = p.origem ? ' no ' + p.origem.replace(/\s+\d{4}$/, '') : '';
    const msg = 'Olá, ' + primeiroNome(p.nome) + '! ' + quem + ' Ficamos muito felizes com a sua decisão' + evento + '. Podemos conversar um pouquinho?';
    return 'https://wa.me/55' + p.fone + '?text=' + encodeURIComponent(msg);
  }

  // controles de uma pergunta; "onde" separa o cartão do próximo passo da linha aberta
  function controle(p, q, onde) {
    const rot = 'q-' + onde + '-' + q.k;
    if (q.tipo === 'simnao') {
      return h('div', { class: 'simnao', role: 'group', 'aria-labelledby': rot }, SIM_NAO.map(v =>
        h('button', {
          type: 'button', class: 'op ' + (v === 'Sim' ? 'op-sim' : 'op-nao'), 'aria-pressed': String(p[q.k] === v),
          'data-campo': q.k, 'data-valor': v, 'data-foco': onde + '-' + q.k + '-' + v, text: v,
        })));
    }
    if (q.tipo === 'depto') {
      const g = h('div', { class: 'deps-ops', role: 'group', 'aria-labelledby': rot });
      S.deps.forEach((d, i) => g.append(h('button', {
        type: 'button', class: 'dep-op', 'aria-pressed': String(p.depto === d),
        'data-campo': 'depto', 'data-valor': d, 'data-foco': onde + '-dep-' + i, text: d,
      })));
      // valor escrito direto na planilha, fora da lista: aparece, mas não se escolhe por aqui
      if (p.depto && S.deps.indexOf(p.depto) < 0) g.append(h('span', { class: 'dep-op fora', 'aria-pressed': 'true', text: p.depto }));
      return g;
    }
    const multi = q.k === 'motivo';
    const campo = h(multi ? 'textarea' : 'input', {
      type: multi ? null : 'text', rows: multi ? '2' : null, maxlength: q.max, placeholder: q.dica,
      'data-texto': q.k, 'data-foco': onde + '-txt-' + q.k, 'aria-labelledby': rot,
      autocomplete: 'off', autocapitalize: 'sentences', enterkeyhint: 'done',
    });
    campo.value = p[q.k];
    return h('div', { class: 'texto' }, [
      campo,
      h('button', { type: 'button', class: 'btn-salvar', 'data-acao': 'salvar-texto', 'data-alvo': q.k, 'data-foco': onde + '-salvar-' + q.k, disabled: true, text: 'Salvar' }),
    ]);
  }

  function valorPasso(p, q) {
    if (q.tipo === 'simnao') return p[q.k];
    return p[q.k];
  }
  function iconePasso(p, q, agora) {
    if (agora) return iconeEtapa(etapa(p), 'p-ic agora');
    const v = p[q.k];
    if (!v) return icone('circle-dashed', 'p-ic pend');
    if (q.tipo === 'simnao' && v === 'Não') return icone('circle-x', 'p-ic nao');
    return icone('circle-check', 'p-ic sim');
  }

  function montarFicha(p) {
    const frag = document.createDocumentFragment();
    frag.append(h('div', { class: 'ficha-barra' }, [
      h('button', { type: 'button', class: 'voltar', 'data-acao': 'fechar', 'data-foco': 'fechar', 'aria-label': 'Voltar para ' + (S.aba === 'deps' ? 'Departamentos' : 'Pessoas') }, icone('chevron-left')),
      h('span', { class: 'ficha-barra-nome', 'aria-hidden': 'true', text: p.nome }),
    ]));
    const corpo = h('div', { class: 'ficha-corpo' });

    corpo.append(h('header', { class: 'pessoa-cab' }, [
      h('span', { class: 'av av-g', 'aria-hidden': 'true', text: iniciais(p.nome) }),
      h('h2', { id: 'ficha-nome', tabindex: '-1', text: p.nome }),
      h('p', { class: 'pessoa-meta' }, [tagDecisao(p.decisao), h('span', { class: 'tag tag-origem', text: p.origem })]),
      p.quando ? h('p', { class: 'pessoa-data', text: 'Decidiu em ' + dataBr(p.quando) + ' · ' + textoDias(p) }) : null,
      p.whats ? h('p', { class: 'pessoa-fone', text: p.whats }) : null,
    ]));
    if (p.fone) {
      corpo.append(h('div', { class: 'acoes' }, [
        h('a', { class: 'acao acao-wa', href: linkWhats(p), target: '_blank', rel: 'noopener noreferrer', 'data-acao': 'whats', 'data-foco': 'wa' }, [icone('whatsapp'), 'WhatsApp']),
        h('a', { class: 'acao', href: 'tel:+55' + p.fone, 'data-foco': 'tel' }, [icone('phone'), 'Ligar']),
      ]));
    }

    // próximo passo: só a pergunta que falta, em destaque
    const prox = falta(p);
    if (prox) {
      const q = PASSOS.find(x => x.k === prox);
      corpo.append(h('section', { class: 'proximo', 'aria-label': 'Próximo passo', 'aria-busy': S.salvando[p.id + '|' + q.k] ? 'true' : null }, [
        h('p', { class: 'proximo-rot' }, [iconeEtapa(etapa(p)), 'Próximo passo']),
        h('h3', { class: 'proximo-q', id: 'q-prox-' + q.k, text: q.q }),
        prox === 'resposta' && p.resposta === 'Não' ? h('p', { class: 'proximo-dica', text: 'Ainda sem resposta. Vale tentar de novo pelo WhatsApp ou ligar.' }) : null,
        controle(p, q, 'prox'),
      ]));
    } else {
      const nao = p.fica === 'Não';
      corpo.append(h('section', { class: 'proximo feito' + (nao ? ' nao' : '') }, [
        icone(nao ? 'circle-x' : 'circle-check'),
        h('div', null, [
          h('b', { text: nao ? 'Não vai ficar na AD Brás' : 'Jornada concluída' }),
          h('span', { text: nao ? p.motivo : 'Em ' + p.depto + ', recebido por ' + p.resp }),
        ]),
      ]));
    }

    // atendimento: qualquer pessoa da equipe continua o atendimento (mesmo que seja de outra) ou repassa
    const minha = !!S.eu && p.atendente === S.eu;
    const possoAgir = !!S.eu && S.equipe.indexOf(S.eu) >= 0;
    const g = h('div', { class: 'g' });
    g.append(h('div', { class: 'celula' }, [
      p.atendente
        ? h('span', { class: 'av' + (minha ? ' av-eu' : ''), 'aria-hidden': 'true', text: iniciais(p.atendente) })
        : h('span', { class: 'av ninguem', 'aria-hidden': 'true' }, icone('circle-user')),
      h('span', { class: 'cel-txt' + (p.atendente ? '' : ' ninguem') }, p.atendente
        ? [minha ? 'Você' : p.atendente, h('small', { text: 'está atendendo' })]
        : ['Ninguém atendendo', h('small', { text: 'Esta pessoa ainda espera alguém da equipe' })]),
    ]));
    if (possoAgir && !minha) {
      g.append(h('button', { type: 'button', class: 'celula acao-linha', 'data-acao': 'assumir', 'data-foco': 'assumir' }, [
        icone('user-check'),
        h('span', { class: 'cel-txt', text: p.atendente ? 'Continuar o atendimento' : 'Iniciar o atendimento' }),
        icone('chevron-right', 'chev'),
      ]));
    }
    const outros = S.equipe.filter(n => n !== p.atendente);
    if (outros.length) {
      const sel = h('select', { 'data-acao': 'atendente', 'data-foco': 'atend', 'aria-label': 'Repassar o atendimento para outra pessoa da equipe' });
      sel.append(h('option', { value: '', disabled: true, text: 'Escolha quem vai atender' }));
      outros.forEach(n => sel.append(h('option', { value: n, text: n })));
      sel.value = '';
      g.append(h('label', { class: 'celula trocar' }, [
        icone('arrow-right-left'),
        h('span', { class: 'cel-txt', text: p.atendente ? 'Repassar para outra pessoa' : 'Passar para alguém da equipe' }),
        icone('chevron-right', 'chev'), sel,
      ]));
    } else if (!S.equipe.length) {
      g.append(h('p', { class: 'celula cel-txt ninguem', text: 'Para marcar quem atende, coloque os nomes da equipe na aba Equipe da planilha.' }));
    }
    corpo.append(h('h3', { class: 'g-rot', text: 'Atendimento' }), g);

    // jornada: as perguntas da planilha, com a resposta à direita; toque para mudar
    const ol = h('ol', { class: 'g passos' });
    PASSOS.forEach(q => {
      if (q.se && !q.se(p)) return;
      const agora = q.k === prox;
      const aberto = !agora && S.editando === q.k;
      const v = valorPasso(p, q);
      const li = h('li', { class: 'passo', 'aria-busy': S.salvando[p.id + '|' + q.k] ? 'true' : null });
      li.append(h('button', {
        type: 'button', class: 'passo-btn', 'data-editar': q.k, 'data-foco': 'passo-' + q.k,
        'aria-expanded': agora ? null : String(aberto),
      }, [
        iconePasso(p, q, agora),
        h('span', { class: 'p-txt', id: 'q-ed-' + q.k, text: q.curto }),
        h('span', { class: 'p-val' + (agora ? ' agora' : ''), text: agora ? 'Agora' : v || 'Sem resposta' }),
        agora ? null : icone('chevron-right', 'chev'),
      ]));
      if (aberto) li.append(h('div', { class: 'passo-editor' }, controle(p, q, 'ed')));
      ol.append(li);
    });
    corpo.append(h('h3', { class: 'g-rot', text: 'Jornada' }), ol);
    if (p.atualizado) corpo.append(h('p', { class: 'ficha-rodape', text: 'Última mudança: ' + p.atualizado }));
    frag.append(corpo);
    return frag;
  }

  function renderFicha() {
    const f = $('ficha');
    if (!S.aberta) {
      if (largo()) f.replaceChildren(h('div', { class: 'ficha-vazia' }, [icone('users'), h('p', { text: 'Escolha uma pessoa na lista para ver a jornada dela.' })]));
      return;
    }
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
    f.querySelectorAll('[data-texto]').forEach(atualizarSujo);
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
    const trocando = !!S.aberta;
    S.aberta = id;
    S.editando = '';
    const f = $('ficha');
    f.scrollTop = 0;
    render();
    if (!largo()) {
      f.classList.add('aberta');
      f.setAttribute('role', 'dialog');
      f.setAttribute('aria-modal', 'true');
      document.body.classList.add('travado');
      document.body.dataset.ficha = 'aberta';
      if (!trocando) { try { history.pushState({ ficha: id }, ''); } catch (e) { /* sem histórico */ } }
    }
    setTimeout(() => { const t = $('ficha-nome'); if (t) t.focus({ preventScroll: true }); }, largo() ? 0 : 80);
  }

  function pedirFechar() {
    if (!largo() && history.state && history.state.ficha) history.back(); // o voltar do celular também fecha
    else fecharFicha();
  }

  function fecharFicha(semAnimacao) {
    if (!S.aberta) return;
    // texto digitado e não salvo é salvo antes de fechar
    const a = document.activeElement;
    if (a && a.dataset && a.dataset.texto && $('ficha').contains(a)) salvarTexto(a);
    const origem = S.aberta;
    S.aberta = '';
    S.editando = '';
    const f = $('ficha');
    f.classList.remove('aberta', 'rolou');
    f.removeAttribute('role');
    f.removeAttribute('aria-modal');
    document.body.classList.remove('travado');
    delete document.body.dataset.ficha;
    if (largo()) render();
    else setTimeout(() => { if (!S.aberta) f.replaceChildren(); }, semAnimacao ? 0 : 360);
    if (document.body.dataset.tela === 'app') {
      const volta = document.querySelector('.linha[data-id="' + CSS.escape(origem) + '"]');
      if (volta) volta.focus({ preventScroll: true });
    }
  }

  // passou de celular para computador (ou o contrário) com a ficha aberta
  function ajustarLargura() {
    const f = $('ficha');
    if (largo()) {
      f.classList.remove('aberta');
      f.removeAttribute('role');
      f.removeAttribute('aria-modal');
      document.body.classList.remove('travado');
      delete document.body.dataset.ficha;
    } else if (S.aberta) {
      f.classList.add('aberta');
      f.setAttribute('role', 'dialog');
      f.setAttribute('aria-modal', 'true');
      document.body.classList.add('travado');
      document.body.dataset.ficha = 'aberta';
    } else {
      f.replaceChildren();
    }
    render();
  }

  // mantém o Tab dentro da ficha aberta no celular
  function prenderFoco(e) {
    if (largo()) return;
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
    botao.disabled = limpar(campo.value, campo.maxLength > 0 ? campo.maxLength : 400) === p[campo.dataset.texto];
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

  function salvar(p, campo, para, desfazendo, msgOk) {
    const de = p[campo];
    if (de === para) return;
    if (S.equipe.length && S.equipe.indexOf(S.eu) < 0) {
      aviso('Escolha quem você é antes de mudar algo.');
      return;
    }
    const id = p.id;
    const chave = id + '|' + campo;
    p[campo] = para; // a tela já mostra a mudança; se não salvar, volta
    if (S.editando === campo) S.editando = '';
    S.pendentes++;
    S.salvando[chave] = (S.salvando[chave] || 0) + 1;
    render();
    S.fila = S.fila.then(async () => {
      try {
        const r = await api({ acao: 'salvar', token: S.token, id: id, campo: campo, de: de, para: para, por: S.eu || '' });
        if (r.ok) {
          if (r.pessoa) trocar(r.pessoa);
          if (desfazendo) aviso('Mudança desfeita');
          else aviso(msgOk || 'Salvo', 'Desfazer', () => { const q = achar(id); if (q && q[campo] === para) salvar(q, campo, de, true); });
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
    m.replaceChildren(
      h('p', { class: 'menu-quem' }, S.eu ? ['Você é', h('b', { text: S.eu })] : 'Nenhum nome escolhido'),
      h('button', { type: 'button', 'data-menu': 'trocar' }, [icone('user-pen'), S.eu ? 'Trocar meu nome' : 'Escolher meu nome']),
      h('button', { type: 'button', 'data-menu': 'sair', class: 'perigo' }, [icone('log-out'), 'Sair deste aparelho']));
    m.hidden = false;
    // abre logo abaixo do botão da conta, alinhado pela direita
    const r = $('btn-eu').getBoundingClientRect();
    m.style.top = Math.round(r.bottom + 6) + 'px';
    m.style.left = Math.round(Math.max(8, Math.min(r.right, window.innerWidth - 8) - m.offsetWidth)) + 'px';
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

    // abas (embaixo no celular, ao lado no computador)
    const abas = [$('aba-pessoas'), $('aba-deps')];
    abas.forEach((b, i) => {
      b.addEventListener('click', () => {
        if (S.aberta && !largo()) pedirFechar();
        S.aba = b.dataset.aba;
        render();
        window.scrollTo(0, 0);
        document.querySelector('.conteudo').scrollTop = 0;
      });
      b.addEventListener('keydown', e => {
        const volta = e.key === 'ArrowLeft' || e.key === 'ArrowUp';
        const vai = e.key === 'ArrowRight' || e.key === 'ArrowDown';
        if (!volta && !vai) return;
        e.preventDefault();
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
      const b = e.target.closest('[data-menu]');
      if (!b) return;
      fecharMenu();
      if (b.dataset.menu === 'trocar') mostrarQuem();
      if (b.dataset.menu === 'sair') sair();
    });
    document.addEventListener('click', e => {
      if (!$('menu-eu').hidden && !$('menu-eu').contains(e.target)) fecharMenu();
    });

    // busca e filtro
    let espera = 0;
    $('busca').addEventListener('input', e => {
      clearTimeout(espera);
      espera = setTimeout(() => { S.busca = e.target.value; render(); }, 120);
    });
    document.querySelectorAll('[data-filtro]').forEach(b => b.addEventListener('click', () => {
      if (b.dataset.filtro === 'meus' && !S.eu) { aviso('Escolha seu nome no menu do canto para ver quem está com você.'); return; }
      S.filtro = b.dataset.filtro;
      render();
    }));

    // abrir uma pessoa
    ['lista', 'deps'].forEach(id => $(id).addEventListener('click', e => {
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
    ficha.addEventListener('click', e => {
      const alvo = e.target.closest('button, a');
      if (!alvo || !ficha.contains(alvo)) return;
      const p = achar(S.aberta);
      const acao = alvo.dataset.acao;
      if (acao === 'fechar') { pedirFechar(); return; }
      if (!p) return;
      if (acao === 'assumir') { salvar(p, 'atendente', S.eu, false, 'Agora você atende ' + primeiroNome(p.nome)); return; }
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
      if (alvo.dataset.editar) {
        const k = alvo.dataset.editar;
        if (k === falta(p)) { // a pergunta da vez já está no cartão de cima
          const c = ficha.querySelector('.proximo');
          if (c) { c.scrollIntoView({ behavior: 'smooth', block: 'center' }); const b = c.querySelector('button, input, textarea'); if (b) b.focus({ preventScroll: true }); }
          return;
        }
        S.editando = S.editando === k ? '' : k;
        renderFicha();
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
      if (t.dataset.acao === 'atendente') { if (t.value) salvar(p, 'atendente', t.value, false, 'Repassado para ' + curto(t.value)); }
      else if (t.dataset.texto) salvarTexto(t);
    });
    ficha.addEventListener('input', e => { if (e.target.dataset.texto) atualizarSujo(e.target); });
    ficha.addEventListener('keydown', e => {
      if (e.key === 'Enter' && e.target.dataset && e.target.dataset.texto && !e.isComposing && !(e.target.tagName === 'TEXTAREA' && e.shiftKey)) {
        e.preventDefault();
        e.target.blur(); // salva
      } else if (e.key === 'Escape') {
        e.preventDefault();
        pedirFechar();
      } else if (e.key === 'Tab') {
        prenderFoco(e);
      }
    });
    ficha.addEventListener('scroll', () => { ficha.classList.toggle('rolou', ficha.scrollTop > 120); }, { passive: true });
    window.addEventListener('popstate', () => { if (S.aberta && !largo()) fecharFicha(); });
    document.addEventListener('keydown', e => { if (e.key === 'Escape') fecharMenu(); });
    if (LARGO.addEventListener) LARGO.addEventListener('change', ajustarLargura);
    else if (LARGO.addListener) LARGO.addListener(ajustarLargura);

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
    ligar();
    S.token = lerSessao();
    if (S.token) primeiraCarga(); else mostrarEntrar();
  }

  iniciar();
})();
