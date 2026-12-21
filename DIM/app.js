/* DIM · Acompanhamento de novos membros da AD Brás (versão 4)
   Os dados ficam na planilha da equipe; esta página só conversa com o Apps Script
   do DIM. Cada pessoa da equipe entra com o próprio usuário e senha; quem é quem vem
   da sessão, conferida no servidor. Tudo que vem da planilha entra na tela como texto
   (textContent), nunca como HTML, e nada além da sessão e do usuário fica no aparelho. */
(function () {
  'use strict';

  // não abre dentro de outro site (evita página falsa por cima)
  if (window.top !== window.self) { document.documentElement.hidden = true; return; }

  const API = 'https://script.google.com/macros/s/AKfycbxU1m-BUkKANdtvatbQ6t6a3LjEuMpaw-TN1CzXVx9cDVhMVtsIV8DgVqcvkFs6Wua01w/exec';
  const K_SESSAO = 'dim-acomp-sessao';
  const K_EU = 'dim-acomp-eu'; // da versão 3 (nome escolhido na mão): só é apagado
  const K_USUARIO = 'dim-acomp-usuario';
  const DIA = 864e5;
  const TOKEN_OK = /^\d{13}\.[0-9a-f]{32}\.[A-Za-z0-9_-]{43}$/;
  const ID_OK = /^[0-9a-f]{32}$/;
  const NS = 'http://www.w3.org/2000/svg';
  const SIM_NAO = ['Sim', 'Não'];
  const DECISOES = ['Aceitei a Jesus', 'Me reconciliei', 'Quero ser membro'];
  const DECISAO_CURTA = { 'Aceitei a Jesus': 'Aceitou Jesus', 'Me reconciliei': 'Reconciliou', 'Quero ser membro': 'Quer ser membro' };
  const CAMPOS_TEXTO = ['nome', 'whats', 'fone', 'decisao', 'boas', 'resposta', 'fica', 'depto', 'resp', 'motivo', 'atendente', 'atualizado', 'nasc', 'obs'];
  const OBS_MAX = 1000;
  const NINGUEM = '\u0000ninguem';
  const SEM_DEP = '\u0000sem';
  // de onde a pessoa veio; por enquanto todas chegam pela página de decisões do Janeiro Profético
  const ORIGEM_PADRAO = 'Janeiro Profético 2027';
  const LARGO = window.matchMedia('(min-width:1200px)');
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

  const PAINEL_PADRAO = { periodo: 'tudo', de: '', ate: '', pessoa: '', dep: '' };
  const S = {
    token: '', eu: '', usuario: '', admin: false, pessoas: [], equipe: [], deps: [], curto: {}, ultima: 0, offline: false,
    aba: 'pessoas', filtro: 'todos', busca: '', painel: Object.assign({}, PAINEL_PADRAO),
    aberta: '', editando: '', carregando: false, pendentes: 0, salvando: {},
    fila: Promise.resolve(), recarregarDepois: false,
  };
  const $ = id => document.getElementById(id);

  /* ---------------- utilidades ---------------- */

  // Texto sem palavra viúva nem palavra partida: as duas últimas palavras ficam juntas, número fica
  // com a palavra seguinte, palavra de 1 ou 2 letras fica com a seguinte, o "·" fica com a anterior
  // e o hífen não quebra a palavra (espaço e hífen que não quebram linha).
  const LETRA = 'A-Za-z\u00C0-\u00D6\u00D8-\u00F6\u00F8-\u00FF';
  const HIFEN = new RegExp('([' + LETRA + '])-(?=[' + LETRA + '])', 'g');
  const CURTA = new RegExp('^[' + LETRA + ']{1,2}$');
  function colar(linha) {
    const p = linha.split(' ');
    const idx = [];
    p.forEach((t, i) => { if (t) idx.push(i); });
    if (idx.length < 2) return linha;
    const junta = [];
    for (let k = 1; k < idx.length; k++) {
      const i = idx[k];
      if (idx[k - 1] !== i - 1) continue;
      const ant = p[i - 1];
      if (/^\d/.test(ant) || p[i] === '·' || CURTA.test(ant)) junta[i] = true;
    }
    const a = idx[idx.length - 2], b = idx[idx.length - 1];
    if (b === a + 1 && p[a].length + p[b].length <= 24) junta[b] = true;
    // bloco colado comprido não cabe em coluna estreita: solta as colagens da esquerda (o par final fica)
    for (let k = 0; k < p.length;) {
      let f = k;
      while (f + 1 < p.length && junta[f + 1]) f++;
      let tam = 0;
      for (let i = k; i <= f; i++) tam += p[i].length + (i > k ? 1 : 0);
      if (tam > 16 && f > k && !(k === a && f === b)) { junta[k + 1] = false; k++; continue; }
      k = f + 1;
    }
    return p.reduce((o, t, i) => (i === 0 ? t : o + (junta[i] ? '\u00a0' : ' ') + t), '');
  }
  function sv(texto) {
    const s = String(texto == null ? '' : texto);
    if (s.indexOf(' ') < 0 && s.indexOf('-') < 0) return s;
    return s.replace(HIFEN, '$1\u2011').split('\n').map(colar).join('\n');
  }
  function tx(el, texto) { el.textContent = sv(texto); }
  // textos fixos da página (uma vez, ao abrir)
  function semViuvasNaPagina() {
    const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const nos = [];
    for (let n = w.nextNode(); n; n = w.nextNode()) {
      if (n.data.trim() && !n.parentElement.closest('script, style, option, textarea, title')) nos.push(n);
    }
    nos.forEach(n => {
      const ini = /^\s/.test(n.data) ? ' ' : '', fim = /\s$/.test(n.data) ? ' ' : '';
      const novo = ini + sv(n.data.trim().replace(/\s+/g, ' ')) + fim;
      if (novo !== n.data) n.data = novo;
    });
  }

  // rede de segurança: se um par colado não cabe na largura (coluna estreita), ele volta a poder quebrar
  const LIVRE = /\u00a0/;
  function blocoDe(el) {
    while (el && el !== document.body && /^(inline|contents)$/.test(getComputedStyle(el).display)) el = el.parentElement;
    return el;
  }
  function soltarSeNaoCabe() {
    const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, { acceptNode: n => (LIVRE.test(n.data) ? 1 : 3) });
    const nos = [];
    for (let n = w.nextNode(); n; n = w.nextNode()) nos.push(n);
    const estoura = new Map();
    nos.forEach(n => {
      const b = blocoDe(n.parentElement);
      if (!b || b === document.body) return;
      if (!estoura.has(b)) estoura.set(b, b.clientWidth > 0 && b.scrollWidth > b.clientWidth + 1);
      if (estoura.get(b)) n.data = n.data.replace(/\u00a0/g, ' ');
    });
  }
  let soltarPedido = 0;
  function pedirSoltar() {
    if (soltarPedido) return;
    soltarPedido = requestAnimationFrame(() => { soltarPedido = 0; soltarSeNaoCabe(); });
  }

  function h(tag, props, filhos) {
    const e = document.createElement(tag);
    if (props) {
      for (const k in props) {
        const v = props[k];
        if (v == null || v === false) continue;
        if (k === 'class') e.className = v;
        else if (k === 'text') e.textContent = tag === 'option' ? v : sv(v);
        else e.setAttribute(k, v === true ? '' : String(v));
      }
    }
    if (filhos != null) {
      (Array.isArray(filhos) ? filhos : [filhos]).forEach(c => {
        if (c == null || c === false) return;
        e.append(c instanceof Node ? c : document.createTextNode(tag === 'option' ? String(c) : sv(c)));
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
  // texto de várias linhas (observações): o mesmo que o servidor faz
  const limparLongo = (v, max) => String(v == null ? '' : v).replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, ' ')
    .replace(/[^\S\n]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{3,}/g, '\n\n').trim().slice(0, max || OBS_MAX);
  const fmt = n => n.toLocaleString('pt-BR');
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
  function lerNasc(t) {
    const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(t || '');
    if (!m) return null;
    const d = new Date(+m[3], +m[2] - 1, +m[1]);
    return d.getFullYear() === +m[3] && d.getMonth() === +m[2] - 1 && d.getDate() === +m[1] ? d : null;
  }
  function idade(t) {
    const d = lerNasc(t);
    if (!d) return null;
    const hoje = new Date();
    let a = hoje.getFullYear() - d.getFullYear();
    if (hoje.getMonth() < d.getMonth() || (hoje.getMonth() === d.getMonth() && hoje.getDate() < d.getDate())) a--;
    return a >= 0 && a < 120 ? a : null;
  }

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
    if (!lerNasc(o.nasc)) o.nasc = '';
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
    if (r.eu && typeof r.eu.nome === 'string' && r.eu.nome) {
      S.eu = r.eu.nome;
      S.usuario = typeof r.eu.usuario === 'string' ? r.eu.usuario : '';
      S.admin = r.eu.admin === true;
    }
    if (!S.admin && S.aba === 'painel') S.aba = 'pessoas';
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
    if (r.ok === false && r.erro === 'trocar' && corpo.acao !== 'novaSenha') {
      mostrarSenha(true);
      const e = new Error('trocar'); e.sessao = true; throw e;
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
    mostrarEntrar(msg || 'Sua sessão terminou. Entre de novo com seu usuário e senha.');
  }

  /* ---------------- telas ---------------- */

  function tela(nome) {
    ['carregando', 'falhou', 'entrar', 'senha', 'app'].forEach(t => { $('tela-' + t).hidden = t !== nome; });
    document.body.dataset.tela = nome;
    document.body.classList.toggle('azul', nome !== 'app');
    fecharMenu();
  }

  function mostrarEntrar(msg) {
    tela('entrar');
    tx($('erro-entrar'), msg || '');
    const u = $('usuario');
    if (!u.value) u.value = ler(K_USUARIO) || '';
    setTimeout(() => (u.value ? $('senha') : u).focus(), 60);
  }
  function mostrarFalha(msg) {
    tela('falhou');
    tx($('falhou-msg'), msg);
  }

  // primeiro acesso (senha provisória) ou "trocar minha senha"
  function mostrarSenha(primeiro) {
    tela('senha');
    S.senhaPrimeira = !!primeiro;
    tx($('senha-tit'), primeiro ? 'Crie a sua senha' : 'Trocar a senha');
    tx($('senha-sub'), primeiro
      ? 'É o seu primeiro acesso. Quando você criar a sua senha, a provisória deixa de valer.'
      : 'Digite a senha de agora e a nova. Os outros aparelhos em que você entrou saem.');
    $('campo-atual').hidden = !!primeiro;
    $('senha-voltar').hidden = !!primeiro;
    $('senha-usuario').value = S.usuario || ler(K_USUARIO) || '';
    ['senha-atual', 'senha-nova', 'senha-repetir'].forEach(id => { $(id).value = ''; });
    tx($('erro-senha'), '');
    setTimeout(() => $(primeiro ? 'senha-nova' : 'senha-atual').focus(), 60);
  }

  function mostrarApp() {
    tela('app');
    atualizarEu();
    render();
  }

  function depoisDeCarregar() {
    mostrarApp();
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
        atualizarEu();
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
    if (txt) { tx(el, txt); return; }
    if (S.pendentes) { tx(el, 'Salvando…'); return; }
    if (S.offline) { tx(el, 'Sem conexão. As mudanças só são salvas com internet.'); return; }
    if (!S.ultima) { tx(el, ''); return; }
    const min = Math.floor((Date.now() - S.ultima) / 6e4);
    const n = S.pessoas.length;
    tx(el, n + (n === 1 ? ' pessoa' : ' pessoas') + ' · atualizado ' +
      (min < 1 ? 'agora' : min === 1 ? 'há 1 minuto' : 'há ' + min + ' minutos'));
  }

  let avisoRelogio = 0;
  function aviso(txt, acaoTxt, acaoFn, ms) {
    const a = $('aviso');
    const b = $('aviso-acao');
    tx($('aviso-txt'), txt);
    b.hidden = !acaoTxt;
    tx(b, acaoTxt || '');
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
      if (f === 'livres' && (p.atendente || concluida(p))) return false;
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
    if (!S.admin && S.aba === 'painel') S.aba = 'pessoas';
    $('aba-painel').hidden = !S.admin;
    document.querySelector('.abas-itens').classList.toggle('tres', S.admin);
    ['pessoas', 'deps', 'painel'].forEach(a => {
      const b = $('aba-' + a);
      b.setAttribute('aria-selected', String(S.aba === a));
      b.tabIndex = S.aba === a ? 0 : -1;
      $('painel-' + a).hidden = S.aba !== a;
    });
    $('tela-app').dataset.aba = S.aba;
    posicionarLente();
    tx($('titulo'), S.aba === 'pessoas' ? 'Pessoas' : S.aba === 'deps' ? 'Departamentos' : 'Painel');
    $('ferramentas').hidden = S.aba !== 'pessoas';
    $('filtros').hidden = S.aba !== 'painel';
    tx($('n-pessoas'), String(S.pessoas.length));
    tx($('n-deps'), String(encaminhados().length));
    if (S.aba === 'pessoas') renderPessoas();
    else if (S.aba === 'deps') renderDeps();
    else renderPainel();
    renderFicha();
    status();
  }

  // linha de pessoa: nome e próximo passo; dias e quem acompanha à direita
  function linha(p, sub, subClasse) {
    const minha = !!S.eu && p.atendente === S.eu;
    const quem = p.atendente
      ? h('span', { class: 'l-quem' + (minha ? ' minha' : ''), title: p.atendente }, [
        h('span', { class: 'av av-mini' + (minha ? ' av-eu' : ''), 'aria-hidden': 'true', text: iniciais(p.atendente) }),
        h('span', { text: minha ? 'Você' : curto(p.atendente) })])
      : h('span', { class: 'l-quem livre', text: 'Ninguém' });
    return h('button', {
      type: 'button', class: 'linha', 'data-id': p.id, 'aria-label': rotuloAcessivel(p),
      'aria-current': largo() && S.aberta === p.id ? 'true' : null,
    }, [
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
      if (n) tx(n, String(visiveis(b.dataset.filtro).length));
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
    tx($('deps-topo'), enc.length
      ? enc.length + (enc.length === 1 ? ' pessoa encaminhada' : ' pessoas encaminhadas') + (semResp ? ' · ' + semResp + ' sem responsável anotado' : ' · todas com responsável')
      : 'Quem escolher um departamento aparece aqui.');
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
      h('h2', { id: 'ficha-nome', tabindex: '-1', text: p.nome }),
      h('p', { class: 'pessoa-meta' }, [tagDecisao(p.decisao), h('span', { class: 'tag tag-origem', text: p.origem })]),
      p.quando ? h('p', { class: 'pessoa-data', text: 'Decidiu em ' + dataBr(p.quando) + ' · ' + textoDias(p) }) : null,
      p.nasc ? h('p', { class: 'pessoa-nasc', text: 'Nasceu em ' + p.nasc + (idade(p.nasc) != null ? ' · ' + idade(p.nasc) + (idade(p.nasc) === 1 ? ' ano' : ' anos') : '') }) : null,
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
        prox === 'boas' && p.fone ? h('p', { class: 'proximo-dica', text: 'O botão WhatsApp acima já abre a conversa com a mensagem de boas-vindas escrita.' }) : null,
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
    const fim = concluida(p);
    const possoAgir = !!S.eu && !fim;
    const g = h('div', { class: 'g' });
    g.append(h('div', { class: 'celula' }, [
      p.atendente
        ? h('span', { class: 'av' + (minha ? ' av-eu' : ''), 'aria-hidden': 'true', text: iniciais(p.atendente) })
        : h('span', { class: 'av ninguem', 'aria-hidden': 'true' }, icone('circle-user')),
      h('span', { class: 'cel-txt' + (p.atendente ? '' : ' ninguem') }, p.atendente
        ? [minha ? 'Você' : p.atendente, h('small', { text: fim ? (minha ? 'atendeu esta pessoa' : 'atendeu') : 'está atendendo' })]
        : fim ? ['Ninguém marcado', h('small', { text: 'A jornada terminou sem atendente anotado' })]
          : ['Ninguém atendendo', h('small', { text: 'Esta pessoa ainda espera alguém da equipe' })]),
    ]));
    if (possoAgir && !minha) {
      g.append(h('button', { type: 'button', class: 'celula acao-linha', 'data-acao': 'assumir', 'data-foco': 'assumir' }, [
        icone('user-check'),
        h('span', { class: 'cel-txt', text: p.atendente ? 'Continuar o atendimento' : 'Iniciar o atendimento' }),
        icone('chevron-right', 'chev'),
      ]));
    }
    const outros = fim ? [] : S.equipe.filter(n => n !== p.atendente);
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
    } else if (!fim && !S.equipe.length) {
      g.append(h('p', { class: 'celula cel-txt ninguem', text: 'Para marcar quem atende, coloque os nomes da equipe na aba Equipe da planilha.' }));
    }
    corpo.append(h('h3', { class: 'g-rot', text: 'Atendimento' }), g);

    // observações: endereço, recados, o que a equipe quiser anotar (coluna Observações da planilha)
    const obs = h('textarea', {
      rows: '3', maxlength: String(OBS_MAX), placeholder: 'Endereço, melhor horário para falar, recados…',
      'data-texto': 'obs', 'data-longo': '1', 'data-foco': 'obs', 'aria-labelledby': 'rot-obs', 'aria-describedby': 'obs-dica',
      autocomplete: 'off', autocapitalize: 'sentences', enterkeyhint: 'enter',
    });
    obs.value = p.obs;
    corpo.append(h('h3', { class: 'g-rot', id: 'rot-obs', text: 'Observações' }),
      h('div', { class: 'texto obs', 'aria-busy': S.salvando[p.id + '|obs'] ? 'true' : null }, [
        obs,
        h('div', { class: 'obs-pe' }, [
          h('p', { class: 'obs-dica', id: 'obs-dica', text: 'Vai para a coluna Observações da planilha. Enter pula linha.' }),
          h('button', { type: 'button', class: 'btn-salvar', 'data-acao': 'salvar-texto', 'data-alvo': 'obs', 'data-foco': 'salvar-obs', disabled: true, text: 'Salvar' }),
        ]),
      ]));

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
        h('span', { class: 'p-meio' }, [
          h('span', { class: 'p-txt', id: 'q-ed-' + q.k, text: q.curto }),
          h('span', { class: 'p-val' + (agora ? ' agora' : ''), text: agora ? 'Agora' : v || 'Sem resposta' }),
        ]),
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

  const textoLimpo = c => c.dataset.longo ? limparLongo(c.value, OBS_MAX) : limpar(c.value, c.maxLength > 0 ? c.maxLength : 400);
  function atualizarSujo(campo) {
    const p = achar(S.aberta);
    const botao = campo.parentElement && campo.parentElement.querySelector('[data-acao="salvar-texto"]');
    if (!p || !botao) return;
    botao.disabled = textoLimpo(campo) === (campo.dataset.longo ? limparLongo(p[campo.dataset.texto]) : p[campo.dataset.texto]);
  }

  function salvarTexto(campo) {
    const p = achar(S.aberta);
    if (!p || !campo) return;
    const k = campo.dataset.texto;
    const v = textoLimpo(campo);
    if (v !== (campo.dataset.longo ? limparLongo(p[k]) : p[k])) (k === 'obs' ? salvar(p, k, v) : responder(p, k, v));
    else atualizarSujo(campo);
  }

  /* ---------------- salvar ---------------- */

  // resposta de uma pergunta da jornada: se ninguém atende a pessoa, quem respondeu passa a atender
  function responder(p, campo, para) {
    const assumir = !!para && !p.atendente && !!S.eu && S.equipe.indexOf(S.eu) >= 0;
    salvar(p, campo, para);
    if (assumir) salvar(p, 'atendente', S.eu, false, 'Salvo. Agora você atende ' + primeiroNome(p.nome));
  }

  function salvar(p, campo, para, desfazendo, msgOk) {
    const de = p[campo];
    if (de === para) return;
    const id = p.id;
    const chave = id + '|' + campo;
    p[campo] = para; // a tela já mostra a mudança; se não salvar, volta
    if (S.editando === campo) S.editando = '';
    S.pendentes++;
    S.salvando[chave] = (S.salvando[chave] || 0) + 1;
    render();
    S.fila = S.fila.then(async () => {
      try {
        const r = await api({ acao: 'salvar', token: S.token, id: id, campo: campo, de: de, para: para });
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
    tx($('eu-ini'), S.eu ? iniciais(S.eu) : '?');
    $('btn-eu').setAttribute('aria-label', S.eu ? 'Sua conta: ' + S.eu : 'Sua conta');
  }
  function abrirMenu() {
    const m = $('menu-eu');
    m.replaceChildren(
      h('p', { class: 'menu-quem' }, ['Você é', h('b', { text: S.eu || 'Equipe do DIM' }), S.usuario ? h('span', { class: 'menu-usuario', text: S.usuario + (S.admin ? ' · admin' : '') }) : null]),
      h('a', { href: '/DIM-Instrucoes/' }, [icone('list-checks'), 'Como usar o sistema']),
      h('button', { type: 'button', 'data-menu': 'senha' }, [icone('key-round'), 'Trocar minha senha']),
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
    S.usuario = '';
    S.admin = false;
    S.pessoas = [];
    S.aba = 'pessoas';
    S.painel = Object.assign({}, PAINEL_PADRAO);
    apagar(K_SESSAO);
    fecharFicha(true);
    mostrarEntrar('Você saiu. Para voltar, entre com seu usuário e senha.');
  }

  // a lente de vidro da barra de abas acompanha a aba escolhida (as abas têm o tamanho do nome)
  function posicionarLente() {
    const itens = document.querySelector('.abas-itens');
    const sel = $('aba-' + S.aba);
    if (!itens || !sel || sel.hidden || !sel.offsetWidth) return;
    itens.style.setProperty('--lx', sel.offsetLeft + 'px');
    itens.style.setProperty('--lw', sel.offsetWidth + 'px');
    itens.classList.add('lente');
  }

  /* ---------------- painel (só para quem é admin na aba Equipe) ---------------- */

  const FAIXAS = [
    { rot: 'Até 11', ate: 11 }, { rot: '12 a 17', ate: 17 }, { rot: '18 a 29', ate: 29 },
    { rot: '30 a 44', ate: 44 }, { rot: '45 a 59', ate: 59 }, { rot: '60 ou mais', ate: 999 },
  ];
  const MES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
  const pct = (n, t) => (t ? Math.round(n * 100 / t) : 0);
  const plural = (n, um, varios) => fmt(n) + ' ' + (n === 1 ? um : varios);
  const diaIni = ms => { const d = new Date(ms); d.setHours(0, 0, 0, 0); return d; };
  const ddmm = d => String(d.getDate()).padStart(2, '0') + '/' + String(d.getMonth() + 1).padStart(2, '0');
  const isoDia = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  const encaminhada = p => !!p.depto && p.fica !== 'Não';
  const tabelasAbertas = new Set(); // "Ver em tabela" continua aberto quando a lista atualiza sozinha
  function lerDataCampo(v) { // aaaa-mm-dd do campo de data
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v || '');
    if (!m) return null;
    const d = new Date(+m[1], +m[2] - 1, +m[3]);
    return d.getMonth() === +m[2] - 1 && d.getDate() === +m[3] ? d : null;
  }

  // período escolhido: limites em ms (null = sem limite) e o texto que o descreve
  function periodo() {
    const P = S.painel;
    const hoje = diaIni(Date.now());
    const fimHoje = hoje.getTime() + DIA - 1;
    if (P.periodo === '7' || P.periodo === '30' || P.periodo === '90') {
      const n = +P.periodo;
      return { de: new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() - n + 1).getTime(), ate: fimHoje, txt: 'Nos últimos ' + n + ' dias' };
    }
    if (P.periodo === 'mes') return { de: new Date(hoje.getFullYear(), hoje.getMonth(), 1).getTime(), ate: fimHoje, txt: 'Neste mês' };
    if (P.periodo === 'mes-ant') {
      const ini = new Date(hoje.getFullYear(), hoje.getMonth() - 1, 1);
      return { de: ini.getTime(), ate: new Date(hoje.getFullYear(), hoje.getMonth(), 1).getTime() - 1, txt: 'Em ' + MES[ini.getMonth()] + '/' + ini.getFullYear() };
    }
    if (P.periodo === 'datas') {
      let a = lerDataCampo(P.de);
      let b = lerDataCampo(P.ate);
      if (a && b && a > b) { const t = a; a = b; b = t; }
      const txt = a && b ? 'De ' + dataBr(a) + ' a ' + dataBr(b) : a ? 'Desde ' + dataBr(a) : b ? 'Até ' + dataBr(b) : 'Desde o início';
      return { de: a ? a.getTime() : null, ate: b ? new Date(b.getFullYear(), b.getMonth(), b.getDate() + 1).getTime() - 1 : null, txt: txt };
    }
    return { de: null, ate: null, txt: 'Desde o início' };
  }

  function filtradas(per) {
    const P = S.painel;
    return S.pessoas.filter(p => {
      if (per.de != null || per.ate != null) {
        if (!p.quando || (per.de != null && p.quando < per.de) || (per.ate != null && p.quando > per.ate)) return false;
      }
      if (P.pessoa === NINGUEM ? !!p.atendente : P.pessoa && p.atendente !== P.pessoa) return false;
      if (P.dep === SEM_DEP ? encaminhada(p) : P.dep && p.depto !== P.dep) return false;
      return true;
    });
  }

  // quem aparece no painel: a equipe de agora e quem ainda está anotado em alguma pessoa
  function equipePainel() {
    const nomes = S.equipe.slice();
    S.pessoas.forEach(p => { if (p.atendente && nomes.indexOf(p.atendente) < 0) nomes.push(p.atendente); });
    return nomes.sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }
  function depsPainel() {
    const d = S.deps.slice();
    S.pessoas.forEach(p => { if (p.depto && d.indexOf(p.depto) < 0) d.push(p.depto); });
    return d;
  }
  function opcoes(sel, lista, valor) {
    const atual = lista.some(o => o[0] === valor) ? valor : '';
    sel.replaceChildren.apply(sel, lista.map(o => { const e = h('option', { text: o[1] }); e.value = o[0]; return e; }));
    sel.value = atual;
    return atual;
  }
  function prepararFiltros() {
    const P = S.painel;
    P.pessoa = opcoes($('f-pessoa'), [['', 'Toda a equipe']].concat(equipePainel().map(n => [n, n]), [[NINGUEM, 'Sem atendente']]), P.pessoa);
    P.dep = opcoes($('f-dep'), [['', 'Todos os departamentos']].concat(depsPainel().map(n => [n, n]), [[SEM_DEP, 'Sem departamento ainda']]), P.dep);
    $('f-periodo').value = P.periodo;
    $('f-datas').hidden = P.periodo !== 'datas';
    $('f-de').value = P.de;
    $('f-ate').value = P.ate;
    const hoje = isoDia(new Date());
    $('f-de').max = hoje;
    $('f-ate').max = hoje;
    $('f-limpar').hidden = P.periodo === 'tudo' && !P.pessoa && !P.dep;
    [['f-periodo', P.periodo !== 'tudo'], ['f-pessoa', !!P.pessoa], ['f-dep', !!P.dep]].forEach(x => {
      const sel = $(x[0]);
      const f = sel.closest('.filtro');
      f.classList.toggle('ativo', x[1]);
      tx(f.querySelector('.filtro-val'), sel.selectedOptions[0] ? sel.selectedOptions[0].text : '');
    });
  }

  /* peças do painel */
  function kpi(rot, v, classe, ic, sub) {
    return h('div', { class: 'kpi' + (classe ? ' ' + classe : '') }, [
      h('p', { class: 'kpi-rot' }, [ic ? icone(ic, 'kpi-ic') : null, h('span', { text: rot })]),
      h('p', { class: 'kpi-v', text: fmt(v) }),
      sub ? h('p', { class: 'kpi-sub', text: sub }) : null,
    ]);
  }
  function tabela(cab, linhas) {
    return h('div', { class: 'tab-rolar' }, h('table', { class: 'tab' }, [
      h('thead', null, h('tr', null, cab.map((c, i) => h('th', { scope: 'col', class: i ? 'num' : null, text: c })))),
      h('tbody', null, linhas.map(l => h('tr', null, l.map((c, i) => (i
        ? h('td', { class: 'num' + (c && c.classe ? ' ' + c.classe : '') }, c && c.no ? c.no : String(c))
        : h('th', { scope: 'row' }, c instanceof Node ? c : String(c))))))),
    ]));
  }
  function card(tit, sub, corpo, extra) {
    extra = extra || {};
    return h('section', { class: 'card' + (extra.largo ? ' largo' : ''), 'aria-labelledby': extra.id }, [
      h('div', { class: 'card-cab' }, [
        h('h2', { class: 'card-tit', id: extra.id, text: tit }),
        sub ? h('p', { class: 'card-sub', text: sub }) : null,
      ]),
      corpo,
      extra.nota ? h('p', { class: 'card-nota', text: extra.nota }) : null,
      extra.tabela ? h('details', { class: 'ver-tabela', 'data-card': extra.id, open: tabelasAbertas.has(extra.id) }, [
        h('summary', null, [h('span', { text: 'Ver em tabela' }), icone('chevron-down')]),
        extra.tabela,
      ]) : null,
    ]);
  }
  // barras deitadas: rótulo e número em cima, barra fina embaixo
  function barras(itens, max) {
    return h('div', { class: 'barras' }, itens.map(it => {
      const v = h('span', { class: 'barra-v' });
      v.style.setProperty('--w', (max ? (it.n ? Math.max(1.5, it.n * 100 / max) : 0) : 0) + '%');
      return h('div', { class: 'barra', tabindex: '0', 'data-dica': it.dica }, [
        h('span', { class: 'barra-rot', text: it.rot }),
        h('span', { class: 'barra-n', text: fmt(it.n) }),
        h('span', { class: 'barra-trilho', 'aria-hidden': 'true' }, v),
      ]);
    }));
  }
  function vazioCard(txt) { return h('p', { class: 'card-vazio', text: txt }); }

  // marcas do eixo: 0, passo, 2 passos… até passar do maior valor (no máximo 5 linhas)
  function escala(max) {
    if (max <= 0) return [0, 1];
    const passo = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000].find(s => max / s <= 4) || Math.ceil(max / 4);
    const out = [];
    for (let v = 0; ; v += passo) { out.push(v); if (v >= max) break; }
    return out;
  }

  // decisões por dia, semana ou mês, conforme o tamanho do período
  function serieTempo(F, per) {
    const datas = F.map(p => p.quando).filter(Boolean);
    if (!datas.length) return null;
    const ini = diaIni(per.de != null ? per.de : Math.min.apply(null, datas));
    const fim = diaIni(per.ate != null ? Math.min(per.ate, Date.now()) : Date.now());
    const dias = Math.round((fim - ini) / DIA) + 1;
    const modo = dias <= 31 ? 'dia' : dias <= 26 * 7 ? 'semana' : 'mes';
    const chave = ms => {
      const d = diaIni(ms);
      if (modo === 'dia') return d.getTime();
      if (modo === 'semana') return new Date(d.getFullYear(), d.getMonth(), d.getDate() - (d.getDay() + 6) % 7).getTime();
      return new Date(d.getFullYear(), d.getMonth(), 1).getTime();
    };
    const baldes = [];
    const ultimo = chave(fim.getTime());
    for (let c = new Date(chave(ini.getTime())); c.getTime() <= ultimo && baldes.length < 400;) {
      baldes.push({ t: c.getTime(), n: 0 });
      c = modo === 'dia' ? new Date(c.getFullYear(), c.getMonth(), c.getDate() + 1)
        : modo === 'semana' ? new Date(c.getFullYear(), c.getMonth(), c.getDate() + 7)
          : new Date(c.getFullYear(), c.getMonth() + 1, 1);
    }
    const onde = {};
    baldes.forEach((b, i) => { onde[b.t] = i; });
    F.forEach(p => { if (p.quando) { const i = onde[chave(p.quando)]; if (i != null) baldes[i].n++; } });
    const anos = new Set(baldes.map(b => new Date(b.t).getFullYear())).size > 1;
    baldes.forEach(b => {
      const d = new Date(b.t);
      b.rot = modo === 'mes' ? MES[d.getMonth()] + (anos ? '/' + String(d.getFullYear()).slice(2) : '') : ddmm(d);
      b.longo = modo === 'dia' ? dataBr(d) : modo === 'semana' ? 'Semana de ' + ddmm(d) : MES[d.getMonth()] + '/' + d.getFullYear();
    });
    return { modo: modo, baldes: baldes };
  }

  function colunas(serie) {
    const B = serie.baldes;
    const ticks = escala(Math.max.apply(null, B.map(b => b.n)));
    const topo = ticks[ticks.length - 1];
    let pico = 0;
    B.forEach((b, i) => { if (b.n > B[pico].n) pico = i; });
    const cada = Math.ceil(B.length / 6);
    const eixo = h('div', { class: 'col-eixo', 'aria-hidden': 'true' }, ticks.map(t => {
      const l = h('span', { class: 'col-linha' + (t === 0 ? ' base' : '') }, h('span', { class: 'col-y', text: fmt(t) }));
      l.style.setProperty('--y', (t * 100 / topo) + '%');
      return l;
    }));
    const area = h('div', { class: 'col-area' }, B.map((b, i) => {
      const c = h('div', { class: 'col', 'data-dica': b.longo + ': ' + plural(b.n, 'decisão', 'decisões') }, [
        h('span', { class: 'col-b' + (b.n ? '' : ' zero') }),
        i === pico && b.n ? h('span', { class: 'col-pico', text: fmt(b.n) }) : null,
        i % cada === 0 || i === B.length - 1 && B.length <= 7 ? h('span', { class: 'col-x', text: b.rot }) : null,
      ]);
      c.style.setProperty('--h', (b.n * 100 / topo) + '%');
      return c;
    }));
    const nome = { dia: 'por dia', semana: 'por semana', mes: 'por mês' }[serie.modo];
    return h('div', {
      class: 'colunas', role: 'img',
      'aria-label': 'Decisões ' + nome + ', o maior número foi ' + fmt(B[pico].n) + ' em ' + B[pico].longo + '. Os números estão em Ver em tabela.',
    }, [eixo, area]);
  }

  function renderPainel() {
    prepararFiltros();
    const per = periodo();
    const F = filtradas(per);
    const total = F.length;
    const P = S.painel;
    const filtrando = P.periodo !== 'tudo' || !!P.pessoa || !!P.dep;
    const min = Math.floor((Date.now() - S.ultima) / 6e4);
    const resumo = $('painel-resumo');
    resumo.classList.toggle('alerta', S.offline);
    tx(resumo, S.offline ? 'Sem conexão. Os números são da última vez que a lista carregou.'
      : (filtrando ? 'Com os filtros: ' + plural(total, 'decisão', 'decisões') + ' de ' + fmt(S.pessoas.length)
        : plural(total, 'decisão', 'decisões') + ' na planilha') +
      ' · atualizado ' + (min < 1 ? 'agora' : min === 1 ? 'há 1 minuto' : 'há ' + min + ' minutos'));

    const noDep = F.filter(p => etapa(p) === 'dep').length;
    const andamento = F.filter(p => !concluida(p)).length;
    const livres = F.filter(p => !concluida(p) && !p.atendente).length;
    const paradas = F.filter(atrasado).length;
    const kpis = h('div', { class: 'kpis' }, [
      kpi('Decisões', total, 'heroi', null, per.txt),
      kpi('Chegaram ao departamento', noDep, '', null, total ? pct(noDep, total) + '% das decisões' : 'nenhuma decisão'),
      kpi('Em andamento', andamento, '', null, 'jornada ainda aberta'),
      kpi('Sem atendente', livres, livres ? 'alerta' : '', livres ? 'triangle-alert' : null, livres ? 'precisam de alguém da equipe' : 'todas com alguém'),
      kpi('Paradas há 30 dias ou mais', paradas, paradas ? 'alerta' : '', paradas ? 'clock' : null, paradas ? 'jornada sem terminar' : 'nenhuma parada'),
    ]);
    const m = $('metricas');
    if (!total) {
      m.replaceChildren(kpis, h('div', { class: 'vazio' }, [
        icone('chart-column'),
        h('h2', { text: S.pessoas.length ? 'Nada com esses filtros' : 'Ainda não há decisões' }),
        h('p', { text: S.pessoas.length ? 'Mude o período, a pessoa ou o departamento.' : 'Quando alguém enviar uma decisão pela página, os números aparecem aqui.' }),
        S.pessoas.length ? h('button', { type: 'button', class: 'btn-sec', 'data-acao': 'limpar-painel', text: 'Limpar filtros' }) : null,
      ]));
      return;
    }

    // 1. jornada
    const passos = [
      ['Decisões', total],
      ['Boas-vindas enviadas', F.filter(p => p.boas === 'Sim').length],
      ['Responderam', F.filter(p => p.resposta === 'Sim').length],
      ['Vão ficar na AD Brás', F.filter(p => p.fica === 'Sim').length],
      ['Chegaram ao departamento', noDep],
    ];
    const naoFicam = F.filter(p => p.fica === 'Não').length;
    const cJornada = card('Jornada', 'Quantas pessoas passaram por cada etapa', barras(passos.map(x => ({
      rot: x[0], n: x[1], dica: x[0] + ': ' + plural(x[1], 'pessoa', 'pessoas') + ' · ' + pct(x[1], total) + '% das decisões',
    })), total), {
      id: 'c-jornada',
      nota: naoFicam ? (naoFicam === 1 ? '1 pessoa disse que não vai ficar na AD Brás.' : fmt(naoFicam) + ' pessoas disseram que não vão ficar na AD Brás.') : '',
      tabela: tabela(['Etapa', 'Pessoas', '% das decisões'], passos.map(x => [x[0], fmt(x[1]), pct(x[1], total) + '%'])),
    });

    // 2. ao longo do tempo
    const serie = serieTempo(F, per);
    const nomeModo = serie ? { dia: 'dia', semana: 'semana', mes: 'mês' }[serie.modo] : 'dia';
    const cTempo = card('Decisões por ' + nomeModo, serie ? 'Passe o dedo ou o mouse nas colunas para ver cada ' + nomeModo : '',
      serie ? colunas(serie) : vazioCard('As decisões sem data não entram aqui.'), {
        id: 'c-tempo',
        tabela: serie ? tabela([serie.modo === 'semana' ? 'Semana de' : serie.modo === 'mes' ? 'Mês' : 'Dia', 'Decisões'],
          serie.baldes.map(b => [serie.modo === 'semana' ? ddmm(new Date(b.t)) : b.longo, fmt(b.n)])) : null,
      });

    // 3. tipo de decisão: uma barra dividida, com legenda
    const tipos = DECISOES.map((d, i) => ({ rot: DECISAO_CURTA[d], n: F.filter(p => p.decisao === d).length, c: i }));
    const somaT = tipos.reduce((s, t) => s + t.n, 0);
    const barraTipos = h('div', { class: 'seg-barra' }, tipos.filter(t => t.n).map(t => {
      const s = h('span', { class: 'seg-b dc' + t.c, 'data-dica': t.rot + ': ' + plural(t.n, 'pessoa', 'pessoas') + ' · ' + pct(t.n, somaT) + '%' },
        pct(t.n, somaT) >= 18 ? h('span', { class: 'seg-pct', 'aria-hidden': 'true', text: pct(t.n, somaT) + '%' }) : null);
      s.style.setProperty('flex-grow', String(t.n));
      return s;
    }));
    const cTipo = card('Tipo de decisão', 'O que cada pessoa marcou na página', h('div', null, [
      barraTipos,
      h('ul', { class: 'legenda' }, tipos.map(t => h('li', null, [
        h('span', { class: 'sw dc' + t.c, 'aria-hidden': 'true' }),
        h('span', { class: 'leg-rot', text: t.rot }),
        h('span', { class: 'leg-n', text: fmt(t.n) + ' · ' + pct(t.n, somaT) + '%' }),
      ]))),
    ]), { id: 'c-tipo', largo: true });

    // 4. idade de quem decidiu
    const idades = F.map(p => idade(p.nasc)).filter(a => a != null);
    const semData = total - idades.length;
    const faixas = FAIXAS.map((f, i) => ({ rot: f.rot, n: idades.filter(a => a <= f.ate && (i === 0 || a > FAIXAS[i - 1].ate)).length }));
    const maxF = Math.max.apply(null, faixas.map(f => f.n));
    const cIdade = card('Idade', 'Em anos, de quem informou a data de nascimento', idades.length
      ? barras(faixas.map(f => ({ rot: f.rot, n: f.n, dica: f.rot + ' anos: ' + plural(f.n, 'pessoa', 'pessoas') + ' · ' + pct(f.n, idades.length) + '%' })), maxF)
      : vazioCard('Ainda não há datas de nascimento. Elas chegam com as decisões novas, pela página do Janeiro Profético.'), {
      id: 'c-idade',
      nota: idades.length && semData ? plural(semData, 'pessoa', 'pessoas') + ' sem data de nascimento (decidiram antes de a página pedir).' : '',
      tabela: idades.length ? tabela(['Idade', 'Pessoas', '%'], faixas.map(f => [f.rot, fmt(f.n), pct(f.n, idades.length) + '%'])) : null,
    });

    // 5. por departamento
    const porDep = depsPainel().map(d => {
      const L = F.filter(p => encaminhada(p) && p.depto === d);
      return { rot: d, n: L.length, sem: L.filter(p => !p.resp).length };
    });
    const comGente = porDep.filter(x => x.n).sort((a, b) => b.n - a.n || a.rot.localeCompare(b.rot, 'pt-BR'));
    const vazios = porDep.filter(x => !x.n && S.deps.indexOf(x.rot) >= 0).map(x => x.rot);
    const maxD = comGente.length ? comGente[0].n : 0;
    const cDep = card('Por departamento', 'Pessoas encaminhadas a cada departamento', comGente.length
      ? barras(comGente.map(x => ({ rot: x.rot, n: x.n, dica: x.rot + ': ' + plural(x.n, 'pessoa', 'pessoas') + (x.sem ? ' · ' + fmt(x.sem) + ' sem quem recebeu anotado' : '') })), maxD)
      : vazioCard('Ninguém foi encaminhado a um departamento com esses filtros.'), {
      id: 'c-dep',
      nota: comGente.length && vazios.length && !P.dep ? 'Ainda sem ninguém: ' + vazios.join(', ') + '.' : '',
      tabela: comGente.length ? tabela(['Departamento', 'Pessoas', 'Sem quem recebeu'], comGente.map(x => [x.rot, fmt(x.n), fmt(x.sem)])) : null,
    });

    // 6. por pessoa da equipe: tabela no computador, lista no celular
    const contas = (nome, L, livre) => ({
      nome: nome, livre: livre, total: L.length, atendendo: L.filter(p => !concluida(p)).length,
      concluidas: L.filter(concluida).length, paradas: L.filter(atrasado).length,
    });
    const avatar = x => h('span', { class: 'av av-mini' + (x.livre ? ' ninguem' : x.nome === S.eu ? ' av-eu' : ''), 'aria-hidden': 'true' },
      x.livre ? icone('circle-dashed') : iniciais(x.nome));
    let nomes = equipePainel();
    if (P.pessoa === NINGUEM) nomes = [];
    else if (P.pessoa) nomes = [P.pessoa];
    const gente = nomes.map(n => contas(n, F.filter(p => p.atendente === n), false))
      .sort((a, b) => b.total - a.total || a.nome.localeCompare(b.nome, 'pt-BR'));
    if (!P.pessoa || P.pessoa === NINGUEM) gente.push(contas('Sem atendente', F.filter(p => !p.atendente), true));
    const tabEquipe = tabela(['Pessoa', 'Atendendo', 'Concluídas', 'Paradas', 'Total'], gente.map(x => [
      h('span', { class: 'tab-pessoa' }, [avatar(x), h('span', { text: x.nome })]),
      fmt(x.atendendo), fmt(x.concluidas),
      x.paradas ? { classe: 'alerta', no: [icone('clock', 'tab-ic'), fmt(x.paradas)] } : '0',
      fmt(x.total),
    ]));
    tabEquipe.classList.add('so-largo');
    const listaEquipe = h('ul', { class: 'eq-lista so-celular' }, gente.map(x => h('li', { class: 'eq' }, [
      avatar(x),
      h('span', { class: 'eq-txt' }, [
        h('b', { class: 'eq-nome', text: x.nome }),
        h('span', { class: 'eq-sub' }, [h('span', { text: fmt(x.atendendo) + ' atendendo' }), ' · ', h('span', { text: plural(x.concluidas, 'concluída', 'concluídas') })]),
        x.paradas ? h('span', { class: 'eq-alerta' }, [icone('clock'), plural(x.paradas, 'parada', 'paradas')]) : null,
      ]),
      h('span', { class: 'eq-total' }, [h('b', { text: fmt(x.total) }), h('small', { text: 'no total' })]),
    ])));
    const cEquipe = card('Por pessoa da equipe', 'Paradas: jornada aberta há 30 dias ou mais',
      gente.length ? h('div', null, [tabEquipe, listaEquipe]) : vazioCard('Ninguém da equipe ainda.'),
      { id: 'c-equipe', largo: true });

    m.replaceChildren(kpis, h('div', { class: 'cards' }, [cJornada, cTempo, cTipo, cIdade, cDep, cEquipe]));
  }

  // balão com o número exato: mouse em cima, toque ou foco do teclado
  function mostrarDica(el) {
    const d = $('dica');
    if (!el || !el.dataset.dica) { d.hidden = true; return; }
    tx(d, el.dataset.dica);
    d.hidden = false;
    const ref = el.querySelector('.col-b') || el.querySelector('.barra-trilho') || el;
    const r = ref.getBoundingClientRect();
    const w = d.offsetWidth;
    const a = d.offsetHeight;
    const x = Math.max(8, Math.min(r.left + r.width / 2 - w / 2, window.innerWidth - w - 8));
    let y = r.top - a - 10;
    if (y < 8) y = r.bottom + 10;
    d.style.left = Math.round(x) + 'px';
    d.style.top = Math.round(y) + 'px';
  }

  function ligarPainel() {
    const P = () => S.painel;
    $('f-periodo').addEventListener('change', e => {
      P().periodo = e.target.value;
      if (P().periodo === 'datas' && !P().de && !P().ate) {
        P().ate = isoDia(new Date());
        P().de = isoDia(new Date(Date.now() - 29 * DIA));
      }
      renderPainel();
    });
    $('f-pessoa').addEventListener('change', e => { P().pessoa = e.target.value; renderPainel(); });
    $('f-dep').addEventListener('change', e => { P().dep = e.target.value; renderPainel(); });
    $('f-de').addEventListener('change', e => { P().de = lerDataCampo(e.target.value) ? e.target.value : ''; renderPainel(); });
    $('f-ate').addEventListener('change', e => { P().ate = lerDataCampo(e.target.value) ? e.target.value : ''; renderPainel(); });
    const limparPainel = () => { S.painel = Object.assign({}, PAINEL_PADRAO); renderPainel(); $('f-periodo').focus(); };
    $('f-limpar').addEventListener('click', limparPainel);
    const m = $('metricas');
    const alvo = e => { const el = e.target.closest && e.target.closest('[data-dica]'); return el && m.contains(el) ? el : null; };
    m.addEventListener('pointerover', e => { if (e.pointerType !== 'touch') { const el = alvo(e); if (el) mostrarDica(el); } });
    m.addEventListener('pointerout', e => {
      if (e.pointerType === 'touch') return;
      const el = alvo(e);
      if (el && !(e.relatedTarget && el.contains(e.relatedTarget))) mostrarDica(null);
    });
    m.addEventListener('focusin', e => mostrarDica(alvo(e)));
    m.addEventListener('focusout', () => mostrarDica(null));
    m.addEventListener('click', e => {
      if (e.target.closest('[data-acao="limpar-painel"]')) { limparPainel(); return; }
      mostrarDica(alvo(e));
    });
    m.addEventListener('toggle', e => {
      const d = e.target;
      if (!d.dataset || !d.dataset.card) return;
      if (d.open) tabelasAbertas.add(d.dataset.card); else tabelasAbertas.delete(d.dataset.card);
    }, true);
    document.addEventListener('click', e => { if (!m.contains(e.target)) mostrarDica(null); });
    window.addEventListener('scroll', () => mostrarDica(null), { passive: true, capture: true });
    window.addEventListener('resize', () => { mostrarDica(null); posicionarLente(); });
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(posicionarLente);
  }

  /* ---------------- eventos ---------------- */

  function ligar() {
    // entrar
    $('form-entrar').addEventListener('submit', async ev => {
      ev.preventDefault();
      const btn = $('btn-entrar');
      if (btn.disabled) return;
      const usuario = $('usuario').value.trim().toLowerCase();
      const senha = $('senha').value;
      if (!usuario) { tx($('erro-entrar'), 'Digite o seu usuário.'); $('usuario').focus(); return; }
      if (!senha.trim()) { tx($('erro-entrar'), 'Digite a sua senha.'); $('senha').focus(); return; }
      tx($('erro-entrar'), '');
      btn.disabled = true;
      btn.classList.add('ocupado');
      try {
        const r = await api({ acao: 'entrar', usuario: usuario, senha: senha });
        if (!r.ok || typeof r.token !== 'string' || !TOKEN_OK.test(r.token)) {
          tx($('erro-entrar'), msgDe(r, 'Não deu para entrar.'));
          $('senha').select();
          return;
        }
        $('senha').value = '';
        gravar(K_USUARIO, usuario);
        $('usuario').value = usuario;
        guardarSessao(r.token, r.horas);
        if (r.eu && typeof r.eu.usuario === 'string') S.usuario = r.eu.usuario;
        if (r.trocar) mostrarSenha(true);
        else await primeiraCarga();
      } catch (e) {
        tx($('erro-entrar'), 'Sem conexão. Confira a internet e tente de novo.');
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

    // criar ou trocar a senha
    $('form-senha').addEventListener('submit', async ev => {
      ev.preventDefault();
      const btn = $('btn-senha');
      if (btn.disabled) return;
      const atual = $('senha-atual').value;
      const nova = $('senha-nova').value;
      const erro = $('erro-senha');
      let msg = '';
      if (!S.senhaPrimeira && !atual.trim()) msg = 'Digite a senha de agora.';
      else if (nova.trim().length < 10) msg = 'A senha nova precisa ter pelo menos 10 caracteres.';
      else if (nova !== $('senha-repetir').value) msg = 'As duas senhas novas não estão iguais.';
      if (msg) { tx(erro, msg); return; }
      tx(erro, '');
      btn.disabled = true;
      btn.classList.add('ocupado');
      try {
        const r = await api({ acao: 'novaSenha', token: S.token, senha: nova, atual: S.senhaPrimeira ? '' : atual });
        if (!r.ok || typeof r.token !== 'string' || !TOKEN_OK.test(r.token)) {
          tx(erro, msgDe(r, 'Não deu para salvar a senha.'));
          return;
        }
        ['senha-atual', 'senha-nova', 'senha-repetir'].forEach(id => { $(id).value = ''; });
        guardarSessao(r.token, r.horas);
        const primeira = S.senhaPrimeira;
        await primeiraCarga();
        if (document.body.dataset.tela === 'app') aviso(primeira ? 'Senha criada, ' + primeiroNome(S.eu) + '. Tudo pronto!' : 'Senha trocada');
      } catch (e) {
        if (!e.sessao) tx(erro, 'Sem conexão. Confira a internet e tente de novo.');
      } finally {
        btn.disabled = false;
        btn.classList.remove('ocupado');
      }
    });
    $('ver-nova').addEventListener('click', () => {
      const ver = $('senha-nova').type === 'password';
      ['senha-atual', 'senha-nova', 'senha-repetir'].forEach(id => { $(id).type = ver ? 'text' : 'password'; });
      $('ver-nova').setAttribute('aria-pressed', String(ver));
      $('ver-nova').setAttribute('aria-label', ver ? 'Esconder as senhas' : 'Mostrar as senhas');
      $('senha-nova').focus();
    });
    $('senha-voltar').addEventListener('click', mostrarApp);
    $('senha-sair').addEventListener('click', sair);

    // abas (embaixo no celular, ao lado no computador)
    const todas = [$('aba-pessoas'), $('aba-deps'), $('aba-painel')];
    todas.forEach(b => {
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
        const abas = todas.filter(x => !x.hidden);
        const outra = abas[(abas.indexOf(b) + (vai ? 1 : abas.length - 1)) % abas.length];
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
      if (b.dataset.menu === 'senha') mostrarSenha(false);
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
        responder(p, c, p[c] === v ? '' : v); // tocar de novo na escolha desmarca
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
      if (e.key === 'Enter' && e.target.dataset && e.target.dataset.texto && !e.target.dataset.longo && !e.isComposing && !(e.target.tagName === 'TEXTAREA' && e.shiftKey)) {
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

    ligarPainel();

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
    apagar(K_EU);
    semViuvasNaPagina();
    new MutationObserver(pedirSoltar).observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['hidden', 'class'] });
    window.addEventListener('resize', pedirSoltar);
    pedirSoltar();
    ligar();
    S.token = lerSessao();
    if (S.token) primeiraCarga(); else mostrarEntrar();
  }

  iniciar();
})();
