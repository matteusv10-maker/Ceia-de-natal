/* DIM · Acompanhamento de novos membros da AD Brás (versão 8)
   Os dados ficam no servidor do DIM (Cloudflare); as planilhas de decisões só mandam as
   pessoas para lá. Cada pessoa da equipe entra com o próprio usuário e senha; quem é quem
   vem da sessão, conferida no servidor. Tudo que vem do servidor entra na tela como texto
   (textContent), nunca como HTML, e nada além da sessão e do usuário fica no aparelho. */
(function () {
  'use strict';

  // não abre dentro de outro site (evita página falsa por cima)
  if (window.top !== window.self) { document.documentElement.hidden = true; return; }

  const API = 'https://dim-sistema.dim-sistema.workers.dev/';
  const K_SESSAO = 'dim-acomp-sessao';
  const K_EU = 'dim-acomp-eu'; // da versão 3 (nome escolhido na mão): só é apagado
  const K_LEMBRETE = 'dim-acomp-lembrete-'; // + usuário: o dia em que a pessoa viu o lembrete dos comentários
  const K_USUARIO = 'dim-acomp-usuario';
  const DIA = 864e5;
  const TOKEN_OK = /^\d{13}\.[0-9a-f]{32}\.[A-Za-z0-9_-]{43}$/;
  const ID_OK = /^[0-9a-f]{32}$/;
  const NS = 'http://www.w3.org/2000/svg';
  const SIM_NAO = ['Sim', 'Não'];
  const [ACEITOU, RECONCILIOU, QUER_SER, VISITA] = ['Aceitei a Jesus', 'Me reconciliei', 'Quero ser membro', 'Sou visitante'];
  const DECISOES = [ACEITOU, RECONCILIOU, QUER_SER, VISITA];
  const DECISAO_CURTA = { 'Aceitei a Jesus': 'Aceitou Jesus', 'Me reconciliei': 'Reconciliou', 'Quero ser membro': 'Quer ser membro', 'Sou visitante': 'Visitante' };
  const SEM_DECISAO = 'Sem decisão';
  const CAMPOS_TEXTO = ['nome', 'whats', 'fone', 'decisao', 'boas', 'resposta', 'fica', 'batizado', 'membro', 'quer', 'discipulado', 'depto', 'resp', 'integrado', 'opiniao', 'aula', 'disc_resp', 'sec_resp', 'membrada', 'segue', 'motivo', 'mora', 'igreja', 'atendente', 'atualizado', 'nasc', 'editado', 'vem', 'genero'];
  const COMENTARIO_MAX = 1000;
  const NINGUEM = '\u0000ninguem';
  const SEM_DEP = '\u0000sem';
  // a opção de quem não vai para um departamento. Se a pessoa quer se tornar membro, fica só com a Secretaria; se não, o
  // atendimento termina ali
  const CONGREGA = 'Só quer congregar na AD Brás';
  const SECRETARIA = 'Secretaria';
  const DISCIPULADO = 'Discipulado/Batismo';
  // quem da equipe atende cada pessoa (Comigo, Sem atendente, passar o atendimento, números por pessoa da equipe).
  // Com false, tudo isso some da tela, sem apagar nada no servidor. Quem é de um departamento não vê
  const ATENDIMENTO = true;
  const atende = () => ATENDIMENTO && S.geral;
  // acesso de quem faz o atendimento geral: vê todas as pessoas e preenche a ficha até escolher o departamento
  // (dali em diante, só visualiza), sem painel, equipe nem apagar
  const ATENDE = 'Atendimento';
  // a Secretaria vê quem marcou que quer ser membro, em qualquer etapa, e preenche a ficha como o Atendimento. De quem já está
  // com ela, cuida como os outros departamentos (o servidor também confere)
  const ehSecretaria = () => S.geral && !S.admin && !!S.depto;
  const noMeuQuadro = () => !S.geral || (ehSecretaria() && S.aba === 'deps');
  const daCasa = p => !S.admin && !!S.depto && (ehSecretaria() ? temSec(p) : meuDisc() ? temDisc(p) : encaminhada(p) && p.depto === S.depto);
  // A Secretaria é um fluxo à parte: aguardando atendimento, em atendimento (agora já é membro?) e Já Membros, que fica como
  // histórico. Quem quer se tornar membro pode ir também para um departamento: aparece nos dois, cada um com as respostas dele.
  // temSec: está ou esteve com ela; emOutro: também está em um departamento; naSec: o que vale na tela é o fluxo dela
  const temSec = p => p.fica !== 'Não' && (p.depto === SECRETARIA || !!p.sec_resp || !!p.membrada || (p.quer === 'Sim' && !!p.depto));
  const emOutro = p => temSec(p) && !!p.depto && p.depto !== SECRETARIA;
  const naSec = p => !meuDisc() && temSec(p) && (!emOutro(p) || ehSecretaria());
  // o Discipulado tem o ícone de um livro, a Secretaria o de uma prancheta com a ficha, e os outros o de um prédio
  const icDepto = d => (d === DISCIPULADO ? 'book-open' : d === SECRETARIA ? 'clipboard-list' : 'building-2');
  // O Discipulado é outro fluxo à parte: iniciar, em aula, pronto para batizar, batizados e não continuaram. Com o atendimento
  // finalizado em Batizados, a pessoa volta ao DIM, que encaminha para um departamento, e fica lá como histórico (foiDisc)
  const BATIZADO = 'Batizado';
  const meuDisc = () => !S.geral && !S.admin && S.depto === DISCIPULADO;
  const temDisc = p => p.fica !== 'Não' && (p.depto === DISCIPULADO || p.aula === BATIZADO);
  const foiDisc = p => temDisc(p) && p.depto !== DISCIPULADO;
  const naDisc = p => temDisc(p) && (p.depto === DISCIPULADO || meuDisc());
  const ehBatizado = p => p.batizado === 'Sim' || p.aula === BATIZADO;
  const naoBatizado = p => p.batizado === 'Não' && !ehBatizado(p);
  // qual dos fluxos vale: o da pessoa, para quem está olhando, e o de cada departamento
  const fluxoDe = p => (naSec(p) ? 'sec' : naDisc(p) ? 'disc' : 'dep');
  const fluxoDep = dep => (dep === SECRETARIA ? 'sec' : dep === DISCIPULADO ? 'disc' : 'dep');
  const estaEm = (p, dep) => (dep === SECRETARIA ? temSec(p) : dep === DISCIPULADO ? temDisc(p) : encaminhada(p) && p.depto === dep);
  // voltou ao DIM para entrar em um departamento: terminou o Discipulado ou já é membro pela Secretaria
  const doDisc = p => (p.depto === DISCIPULADO ? p.integrado === 'Sim' : !p.depto && p.aula === BATIZADO);
  const voltou = p => S.geral && !ehSecretaria() && p.fica === 'Sim' && !p.segue && (doDisc(p) || (p.membrada === 'Sim' && (!p.depto || p.depto === SECRETARIA)));
  // o admin principal pode ver o sistema como outro acesso vê (S.como). As regras são as daquele acesso, e quem confere é o
  // servidor; Equipe e acessos continua à mão dele em qualquer visualização
  const veEquipe = () => S.admin || S.mestre;
  const soAtende = () => S.geral && !S.admin && !S.depto; // o acesso Atendimento: só os seus e quem está sem ninguém
  const soEquipe = () => S.mestre && !S.admin && S.geral && !S.depto; // vendo como Atendimento, que não tem painel
  const COM_VISAO = ['dados', 'salvar', 'editar', 'juntar', 'separar', 'comentario'];
  // boas-vindas: o texto oficial, no masculino e no feminino, igual para todas as listas (Entrevistas e Decisões).
  // É a única etapa com mensagem pronta, e quem envia não se identifica
  const boasVindas = f => [
    'Seja bem-vind' + (f ? 'a' : 'o') + ' ao Janeiro Profético!',
    (f ? 'Querida irmã' : 'Querido irmão') + '\nA paz do Senhor!',
    'É uma grande alegria recebê-l' + (f ? 'a' : 'o') + ' em nossa casa, ADBrás. Sua presença enche o nosso coração de gratidão.',
    'O Janeiro Profético será um tempo especial de fé, oração e consagração para um ano de bênçãos e vitórias sob a proteção do Senhor Jesus.\n' +
      'Que o Senhor abençoe a sua vida, a sua família e a sua casa.\nViva e desfrute conosco cada momento deste propósito.',
    'Aguardamos você e sua família também nos próximos cultos!',
    'Com carinho e em Cristo,',
    'Bispo Samuel Ferreira',
    '*Rompendo limites, conquistando promessas.*\n*Josué 1:3*',
  ].join('\n\n');
  // de onde a pessoa veio, quando a planilha não diz
  const ORIGEM_PADRAO = 'Janeiro Profético 2027';
  const LARGO = window.matchMedia('(min-width:1024px)');
  const largo = () => LARGO.matches;

  // As etapas seguem as perguntas da planilha do DIM, nesta ordem. Quem chega entra em uma das duas primeiras:
  // Entrevistas (formulário do QR Code) ou Decisões (página de decisões); depois das boas-vindas, o caminho é um só
  const ETAPAS = [
    { k: 'entrevistas', nome: 'Entrevistas', enche: 0, vazia: 'Quem preencher o formulário do QR Code aparece aqui.' },
    { k: 'decisoes', nome: 'Decisões', enche: 0, vazia: 'Quem registrar uma decisão aparece aqui.' },
    { k: 'aguardando', nome: 'Aguardando resposta', enche: 0.25 },
    { k: 'conversa', nome: 'Em conversa', enche: 0.5 },
    { k: 'encaminhar', nome: 'Encaminhar ao departamento', enche: 0.75, vazia: 'Quem termina o Discipulado, ou já é membro pela Secretaria, aparece aqui.' },
    { k: 'dep', nome: 'No departamento', enche: 1 },
    { k: 'nao', nome: 'Não vão ficar', enche: -1 },
  ];
  const SEM_RESP = 'Sem resposta'; // no departamento: parou de responder, depois de 7 dias e de outras mensagens
  const PASSOS = [
    { k: 'boas', curto: 'Boas-vindas enviadas', q: 'A mensagem de boas-vindas foi enviada?', tipo: 'simnao' },
    { k: 'resposta', curto: 'Obteve resposta', q: 'A pessoa respondeu a mensagem ou atendeu a ligação?', tipo: 'simnao' },
    { k: 'fica', curto: 'Ficará na AD Brás', q: 'A pessoa vai ficar na AD Brás?', tipo: 'simnao' },
    { k: 'batizado', curto: 'Já é batizada', q: 'A pessoa já é batizada?', tipo: 'simnao', se: p => p.fica === 'Sim' && p.aula !== BATIZADO }, // depois do batismo no Discipulado, vale o que foi marcado lá
    { k: 'discipulado', curto: 'Precisa do discipulado', q: 'A pessoa precisa passar pelo discipulado?', tipo: 'simnao', se: p => p.fica === 'Sim' && p.decisao === RECONCILIOU },
    { k: 'membro', curto: 'Já é membro da AD Brás', q: 'A pessoa já é membro da AD Brás?', tipo: 'simnao', se: p => p.fica === 'Sim' && p.membrada !== 'Sim' }, // depois que a Secretaria membra, vale a resposta dela
    { k: 'quer', curto: 'Quer se tornar membro', q: p => quemE(p) + ' quer se tornar um membro?', tipo: 'simnao', se: p => p.fica === 'Sim' && p.membro === 'Não' && p.membrada !== 'Sim' },
    { k: 'depto', curto: 'Departamento', q: 'Qual o departamento de interesse?', tipo: 'depto', se: p => p.fica === 'Sim' },
    { k: 'resp', curto: p => (daCasa(p) ? 'Quem atende' : 'Atende no departamento'), q: 'Quem está atendendo a pessoa no departamento?', tipo: 'texto', max: 80, dica: 'Nome de quem atende', se: p => p.fica === 'Sim' && !naSec(p) && !(meuDisc() && foiDisc(p)) && !!(p.depto || p.resp) },
    { k: 'aula', curto: 'Etapa do discipulado', q: 'Em que etapa a pessoa está?', tipo: 'simnao', rot: { 'Em aula': 'Em aula', 'Pronto para batizar': 'Pronto para batizar', [BATIZADO]: 'Batizados' }, se: p => temDisc(p) && !!p.aula },
    { k: 'sec_resp', curto: 'Quem atende', q: 'Quem está atendendo a pessoa na Secretaria?', tipo: 'texto', max: 80, dica: 'Nome de quem atende', se: p => temSec(p) },
    { k: 'membrada', curto: 'Agora já é membro', q: p => quemE(p) + ' agora já é membro?', tipo: 'simnao', se: p => temSec(p) },
    { k: 'segue', curto: 'Vai entrar em departamento', q: p => quemE(p) + ' vai entrar em algum departamento?', tipo: 'encaminhar', se: p => (naSec(p) && p.membrada === 'Sim') || (S.geral && p.depto === DISCIPULADO && doDisc(p)) },
    { k: 'integrado', curto: 'Integração', q: 'Como ficou a integração?', tipo: 'simnao', ops: ['Sim', SEM_RESP, 'Não'], rot: { 'Sim': 'Integrado', [SEM_RESP]: 'Atendimento sem resposta', 'Não': 'Não vai continuar' }, se: p => p.fica === 'Sim' && fluxoDe(p) === 'dep' && !!(p.depto || p.integrado) },
    { k: 'opiniao', curto: 'Por quê', q: 'Por quê?', tipo: 'texto', max: 500, multi: true, dica: 'Escreva o porquê', se: p => p.fica === 'Sim' && !(meuDisc() && foiDisc(p)) && !!((p.integrado === 'Não' && !naSec(p)) || p.opiniao) },
    { k: 'motivo', curto: 'Motivo', q: 'Se não vai ficar, qual o motivo?', tipo: 'texto', max: 300, multi: true, dica: 'Escreva o motivo', se: p => p.fica === 'Não' },
    { k: 'mora', curto: 'Onde mora', q: 'Onde a pessoa mora?', tipo: 'texto', max: 120, dica: 'Bairro e cidade', se: p => p.fica === 'Não' },
    { k: 'igreja', curto: 'Igreja para onde vai', q: 'Para qual igreja a pessoa vai?', tipo: 'texto', max: 120, dica: 'Igreja e bairro', se: p => p.fica === 'Não' },
  ];

  // o departamento inicia o atendimento (o nome de quem tocou fica anotado) e diz se a pessoa foi integrada ou não vai continuar;
  // nesse caso, escreve o porquê. Também completa o
  // batismo e se já é membro; as outras respostas ele só vê (o servidor também confere)
  const PASSOS_DEPTO = ['aula', 'integrado', 'opiniao'];
  const ANTERIORES = ['boas', 'resposta', 'fica', 'batizado', 'discipulado', 'membro', 'quer', 'depto'];
  // as perguntas da Secretaria. O departamento que ela escolheu só muda enquanto ninguém de lá recebeu a pessoa
  const PASSOS_SEC = ['sec_resp', 'membrada', 'segue'];
  const deptoMuda = p => ['batizado', 'membro', 'quer'].concat(!naSec(p) ? ['resp'].concat(PASSOS_DEPTO) : emOutro(p) && p.resp ? ['sec_resp', 'membrada'] : PASSOS_SEC);
  const passoDe = k => PASSOS.find(q => q.k === k);
  const pergunta = (p, q) => (typeof q.q === 'function' ? q.q(p) : q.q);
  // homem ou mulher é marcado pela equipe; sem a marca, o sistema não adivinha
  const quemE = p => ({ Homem: 'Ele', Mulher: 'Ela' })[p.genero] || 'A pessoa';

  const PAINEL_PADRAO = { periodo: 'tudo', de: '', ate: '', mom: '', pessoa: '', dec: '', dep: '' };
  const S = {
    token: '', tentou: 0, mexeu: Date.now(), gravou: 0, levou: null, contato: null, eu: '', usuario: '', admin: false, geral: false, depto: '', mestre: false, como: '', pessoas: [], equipe: [], deps: [], depsTodos: [], curto: {}, ultima: 0, offline: false, versao: '',
    modo: 'numeros', eq: null, eqErro: '', eqCarregando: false, eqAberto: '', eqNovo: false, eqNome: '',
    eqAdminNovo: false, eqDepNovo: '', eqEnviando: false, acessoNovo: null,
    aba: 'pessoas', filtro: 'todos', tag: '', busca: '', painel: Object.assign({}, PAINEL_PADRAO),
    aberta: '', editando: '', enc: null, comAberto: '', rascunhos: {}, esperando: [], carregando: false, pendentes: 0, salvando: {},
    fila: Promise.resolve(), desce: null, recarregarDepois: false, rolagem: {}, integrados: {},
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

  // ícones do sprite da página (Lucide)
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
    .replace(/[^\S\n]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{3,}/g, '\n\n').trim().slice(0, max || COMENTARIO_MAX);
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

  /* ---------------- regras da jornada ---------------- */

  // veio do formulário do QR Code (Entrevistas); todas as outras listas são de decisões
  const daEntrevista = p => /qr code/i.test(p.etiqueta + ' ' + (p.origem || ''));
  function etapa(p) {
    if (saiu(p)) return 'nao';
    if (!S.geral) return p.resp ? 'dep' : 'encaminhar'; // no departamento, a jornada começa quando a pessoa chega
    // a aba Encaminhar é só de quem voltou do Discipulado ou da Secretaria. Quem ainda está com o atendimento fica em Em conversa
    // até ser encaminhado, direto pela ficha
    if (p.fica === 'Sim') return voltou(p) ? 'encaminhar' : p.depto || soCongrega(p) ? 'dep' : 'conversa';
    if (p.resposta === 'Sim') return 'conversa';
    if (p.boas === 'Sim') return 'aguardando';
    return daEntrevista(p) ? 'entrevistas' : 'decisoes';
  }
  // a próxima pergunta sem resposta ('' = jornada concluída)
  function falta(p) {
    const doDepto = () => (naSec(p) ? faltaSec(p) : naDisc(p) ? faltaDisc(p) : p.integrado === SEM_RESP ? 'retomar' : p.integrado ? '' : p.resp ? 'integrado' : 'resp');
    if (!S.geral || daCasa(p)) return doDepto();
    if (p.fica === 'Não') return !p.motivo ? 'motivo' : !p.mora ? 'mora' : !p.igreja ? 'igreja' : '';
    if (p.fica === 'Sim') {
      if (p.depto) return voltou(p) ? 'segue' : doDepto(); // batismo e membro que ficaram sem resposta se completam na jornada
      if (soCongrega(p)) return '';
      if (!p.batizado && !ehBatizado(p)) return 'batizado';
      if (p.decisao === RECONCILIOU && !p.discipulado) return 'discipulado';
      return !p.membro ? 'membro' : p.membro === 'Não' && !p.quer ? 'quer' : 'depto';
    }
    if (p.resposta === 'Sim') return 'fica';
    if (p.boas === 'Sim') return 'resposta';
    return 'boas';
  }
  function proximoTexto(p) {
    if (p.depto && voltou(p)) return doDisc(p) ? 'Veio do Discipulado' : 'Veio da Secretaria';
    if (soVer(p) && falta(p)) return naSec(p) || naDisc(p) || p.resp ? situacaoDep(p) : 'Esperando o departamento';
    switch (falta(p)) {
      case 'boas': return 'Enviar boas-vindas';
      case 'resposta': return p.resposta === 'Não' ? 'Sem resposta: tentar de novo' : 'Ver se respondeu';
      case 'fica': return 'Perguntar se vai ficar';
      case 'batizado': return 'Perguntar se é batizada';
      case 'discipulado': return 'Ver se precisa do discipulado';
      case 'membro': return 'Perguntar se já é membro';
      case 'quer': return 'Perguntar se quer ser membro';
      case 'depto': return 'Escolher o departamento';
      case 'resp': return 'Integre ao Departamento';
      case 'aula': return etapaDisc(p) === 'batizados' ? 'Finalizar o atendimento' : SITUACAO_DISC[etapaDisc(p)];
      case 'sec_resp': return 'Anotar quem atende';
      case 'membrada': return p.membrada ? 'Ainda não é membro' : 'Ver se agora já é membro';
      case 'segue': return 'Ver se vai entrar em departamento';
      case 'integrado': return 'Em atendimento';
      case 'retomar': return 'Atendimento sem resposta';
      case 'motivo': return 'Anotar o motivo';
      case 'mora': return 'Anotar onde mora';
      case 'igreja': return 'Anotar para qual igreja vai';
      default: return p.fica === 'Não' ? 'Não vai ficar' : soCongrega(p) ? 'Só quer congregar' : saiu(p) ? naDisc(p) ? 'Não continuou' : 'Não vai continuar' : naSec(p) ? 'Já é membro' : naDisc(p) ? 'Discipulado concluído' : 'Integrado em ' + p.depto;
    }
  }
  const concluida = p => falta(p) === '';
  // não vai ficar: disse à equipe geral ou, depois, o departamento anotou
  const saiu = p => p.fica === 'Não' || (!!p.depto && !naSec(p) && !(meuDisc() && foiDisc(p)) && p.integrado === 'Não');
  // o Atendimento só visualiza quem já está com um departamento; a Secretaria, quem está com outro (o servidor também confere)
  // e o Discipulado, quem já terminou lá
  const soVer = p => (S.geral ? !S.admin && encaminhada(p) && !daCasa(p) : p.depto !== S.depto);
  // ainda espera alguém da equipe geral: quem já foi para um departamento é cuidado por lá
  const semAtendente = p => !p.atendente && !concluida(p) && !encaminhada(p);
  // não vai para um departamento: o atendimento terminou em "Só quer congregar"
  const soCongrega = p => p.fica === 'Sim' && !p.depto && p.segue === 'Não';
  // a opção da lista em que a pessoa está, e para onde cada opção leva ('' = termina sem encaminhar)
  const opcaoDe = p => (p.depto === SECRETARIA || soCongrega(p) ? CONGREGA : p.depto);
  const destino = (p, d) => (d !== CONGREGA ? d : p.quer === 'Sim' ? SECRETARIA : '');
  // continua com a Secretaria ao entrar em um departamento. Quem marcou no cadastro que quer ser membro e já está lá, também
  const ficaSec = p => p.quer === 'Sim' || !!p.sec_resp || !!p.membrada || (p.depto === SECRETARIA && !p.quer && p.membro !== 'Sim' && p.decisao === QUER_SER);
  // o departamento sugerido na hora de escolher, e o porquê; a equipe pode escolher outro
  function recomendado(p) {
    const r = p.decisao === ACEITOU && p.aula !== BATIZADO ? [DISCIPULADO, 'Recomendado para quem aceitou Jesus']
      : naoBatizado(p) ? [DISCIPULADO, 'Recomendado para quem não é batizado']
        : p.decisao === RECONCILIOU && p.discipulado === 'Sim' && p.aula !== BATIZADO ? [DISCIPULADO, 'Recomendado: precisa do discipulado'] : null;
    return r && S.deps.indexOf(r[0]) >= 0 ? { dep: r[0], txt: r[1] } : null;
  }
  const atrasado = p => !!p.quando && diasDesde(p.quando) >= 30 && !concluida(p);
  const porData = (a, b) => (a.quando || 0) - (b.quando || 0) || a.nome.localeCompare(b.nome, 'pt-BR');
  const porNome = (a, b) => a.nome.localeCompare(b.nome, 'pt-BR');
  // em todo quadro, o card atualizado por último vem primeiro: a chegada da pessoa (também quando preenche de novo), uma resposta,
  // uma correção nos dados ou um comentário
  const recente = p => Math.max(p.mudou || 0, p.adicionado || 0, p.quando || 0, ...p.antes.map(a => a.quando || 0), ...p.comentarios.map(c => c.quando));
  const porRecente = (a, b) => recente(b) - recente(a) || (b.quando || 0) - (a.quando || 0) || porNome(a, b);
  // a ordem de DECISOES: aceitou a Jesus, reconciliou, quer ser membro e visitante (outra decisão fica no fim)
  const relevancia = p => { const i = DECISOES.indexOf(p.decisao); return i < 0 ? DECISOES.length : i; };
  const nomeEtapa = k => ETAPAS.find(e => e.k === k).nome;

  /* a mesma pessoa que preencheu duas vezes no mesmo culto tem um card só; os outros cadastros dela ficam em p.antes */
  const jaTinha = p => p.antes.filter(a => !p.quando || !a.quando || a.quando < p.quando);
  function notaAntes(p) {
    if (!p.antes.length) return '';
    const qr = p.antes.filter(daEntrevista);
    if (daEntrevista(p)) return qr.length === p.antes.length ? 'Preencheu o QR Code ' + (qr.length + 1) + ' vezes' : 'Também está na lista de decisões';
    if (!qr.length) return 'Preencheu a decisão ' + (p.antes.length + 1) + ' vezes';
    return jaTinha(p).some(daEntrevista) ? 'Já tinha preenchido o QR Code' : 'Também preencheu o QR Code';
  }
  const quandoAntes = a => (a.quando ? dataBr(a.quando) + ', às ' + horaMin(a.quando) : 'Sem data');
  const marcouAntes = a => DECISAO_CURTA[a.decisao] || a.decisao || SEM_DECISAO;
  // as respostas do formulário do QR Code: as do próprio card ou as do cadastro que veio junto
  const formDe = p => p.form || (p.antes.find(a => a.form) || {}).form || null;
  // com o mesmo WhatsApp e nome parecido, no mesmo culto: pode ser a mesma pessoa, e quem é da equipe decide
  const parecidos = p => (!S.geral || ehSecretaria() || !p.fone || !p.quando ? [] : S.pessoas.filter(q => q.id !== p.id && q.fone === p.fone && q.quando &&
    diaCulto(q.quando) === diaCulto(p.quando) && semAcento(q.nome)[0] === semAcento(p.nome)[0] && !soVer(q)));

  // onde a pessoa está: o departamento e, se também está na Secretaria, as duas etiquetas (nada enquanto ninguém escolheu)
  function tagsDepto(p) {
    return !(p.fica === 'Sim' || !S.geral) || !p.depto ? [] : [p.depto].concat(emOutro(p) ? SECRETARIA : [], meuDisc() && foiDisc(p) ? DISCIPULADO : []).map(d =>
      h('span', { class: 'tag tag-dep', title: d }, [icone(icDepto(d)), h('span', { text: d })]));
  }
  // o que a pessoa marcou no cadastro e de onde ela veio. Ficam no cartão até ela ir para um departamento: dali em diante o
  // cartão só tem a etiqueta do departamento, e as duas continuam dentro da ficha
  function tagsCadastro(p) {
    if (encaminhada(p)) return [];
    // a cor de cada opção é a mesma do Painel (dc0 a dc3); a origem fica neutra
    const c = DECISOES.indexOf(p.decisao);
    return [p.decisao ? h('span', { class: 'tag tag-marcou' + (c < 0 ? '' : ' tm' + c) }, [c < 0 ? null : h('span', { class: 'sw dc' + c, 'aria-hidden': 'true' }), h('span', { text: DECISAO_CURTA[p.decisao] || p.decisao })]) : null,
      h('span', { class: 'tag tag-origem', title: p.origem, text: p.etiqueta })];
  }
  // filtro por tags da tela inicial: m = o que marcou, o = de onde veio, d = o departamento em que está
  const temTag = (p, t) => { const v = t.slice(2); return t[0] === 'm' ? p.decisao === v : t[0] === 'o' ? p.etiqueta === v : estaEm(p, v); };
  function prepararTags() {
    const enc = encaminhados();
    const marcou = DECISOES.filter(d => !ehSecretaria() || S.pessoas.some(p => p.decisao === d));
    const origens = Array.from(new Set(S.pessoas.map(p => p.etiqueta))).sort((a, b) => a.localeCompare(b, 'pt-BR'));
    const sel = $('f-tag');
    S.tag = opcoes(sel, [['', 'Todas as tags']].concat(marcou.map(d => ['m|' + d, DECISAO_CURTA[d]]), origens.map(o => ['o|' + o, o]),
      nomesDeps(enc).filter(d => enc.some(p => estaEm(p, d))).map(d => ['d|' + d, d])), S.tag);
    const f = $('filtro-tag');
    f.classList.toggle('ativo', !!S.tag);
    tx(f.querySelector('.filtro-val'), sel.selectedOptions[0].text);
  }
  // o andamento dentro do departamento e a data em que a pessoa chegou lá (sem ela, vale a data da decisão)
  // (sec: pelo fluxo da Secretaria ou pelo do departamento; sem dizer, vale o que aparece na tela de quem está olhando)
  const etapaSec = p => (p.membrada === 'Sim' ? 'membros' : p.sec_resp ? 'atendimento' : 'aguardando');
  const SITUACAO_SEC = { aguardando: 'Aguardando atendimento', atendimento: 'Em atendimento', membros: 'Já é membro' };
  const faltaSec = p => ({ aguardando: 'sec_resp', atendimento: 'membrada', membros: emOutro(p) || p.segue ? '' : 'segue' })[etapaSec(p)];
  const textoMembro = p => (emOutro(p) ? 'Também em ' + p.depto.replace('/', '/\u200b') : p.segue ? 'Não vai entrar em departamento' : 'Ver se vai entrar em departamento');
  const SITUACAO_DISC = { iniciar: 'Iniciar discipulado', aula: 'Em aula', pronto: 'Pronto para batizar', batizados: 'Batizados', nao: 'Não continuou' };
  const etapaDisc = p => (p.depto === DISCIPULADO && p.integrado === 'Não' ? 'nao' : p.aula === BATIZADO || (p.depto === DISCIPULADO && p.integrado === 'Sim') ? 'batizados' : p.aula === 'Pronto para batizar' ? 'pronto' : p.aula ? 'aula' : 'iniciar');
  const faltaDisc = p => (p.depto !== DISCIPULADO || p.integrado ? '' : 'aula');
  const textoBatizado = p => (p.depto && p.depto !== DISCIPULADO ? 'Agora em ' + p.depto.replace('/', '/\u200b') : faltaDisc(p) ? 'Falta finalizar o atendimento' : p.segue ? 'Não vai entrar em departamento' : 'Com o DIM para encaminhar');
  // f: 'sec', 'disc' ou 'dep' (fluxoDe e fluxoDep)
  const integradaEm = (p, f) => p.fica !== 'Não' && (f === 'disc' ? etapaDisc(p) === 'batizados' : !!p.depto && (f === 'sec' ? etapaSec(p) === 'membros' : p.integrado === 'Sim'));
  const aguardaEm = (p, f) => (f === 'sec' ? etapaSec(p) !== 'membros' : f === 'disc' ? ['batizados', 'nao'].indexOf(etapaDisc(p)) < 0 : !p.integrado);
  const semRespEm = (p, f) => f === 'dep' && p.fica !== 'Não' && !!p.depto && p.integrado === SEM_RESP;
  const foraEm = (p, f) => p.fica === 'Não' || (f === 'disc' ? etapaDisc(p) === 'nao' : f === 'dep' && p.integrado === 'Não');
  const situacaoEm = (p, f) => (f === 'sec' ? SITUACAO_SEC[etapaSec(p)] : f === 'disc' ? SITUACAO_DISC[etapaDisc(p)] : p.integrado === 'Sim' ? 'Integrado' : p.integrado === SEM_RESP ? 'Atendimento sem resposta' : p.integrado ? 'Não vai continuar' : p.resp ? 'Em atendimento' : 'Integre ao Departamento');
  // o andamento no departamento em uma frase, para quem está de fora
  const andaDep = p => (p.depto === DISCIPULADO ? SITUACAO_DISC[etapaDisc(p)].toLowerCase() : p.integrado === 'Sim' ? 'integrado' : p.integrado === SEM_RESP ? 'atendimento sem resposta' : p.integrado ? 'não vai continuar' : p.resp ? 'em atendimento com ' + p.resp : 'esperando o atendimento começar');
  const respEm = (p, f) => (f === 'sec' ? p.sec_resp : f === 'disc' && foiDisc(p) ? p.disc_resp : p.resp);
  const desdeEm = (p, f) => (f === 'sec' && emOutro(p) ? p.secEm : f === 'disc' && foiDisc(p) ? p.discEm : p.deptoEm);
  const integrada = p => integradaEm(p, fluxoDe(p));
  const aguarda = p => aguardaEm(p, fluxoDe(p));
  const situacaoDep = p => situacaoEm(p, fluxoDe(p));
  // quem ainda não é batizado já vem com o discipulado marcado na hora de escolher o departamento; dá para trocar
  const recSec = p => (naoBatizado(p) && !doDisc(p) && S.deps.indexOf(DISCIPULADO) >= 0 ? DISCIPULADO : '');
  const escolhaSec = p => (S.enc && S.enc.id === p.id ? S.enc : emOutro(p) && !doDisc(p) ? { id: p.id, abre: true, dep: p.depto } : { id: p.id, abre: !p.segue && !!recSec(p), dep: p.segue ? '' : recSec(p) });
  // já é membro: respondeu antes que sim, ou a Secretaria membrou depois
  const ehMembro = p => p.membro === 'Sim' || p.membrada === 'Sim';
  const querMembro = p => p.quer === 'Sim' || (p.decisao === QUER_SER && p.quer !== 'Não'); // respondeu à equipe ou marcou no cadastro
  const chegadaEm = (p, f) => desdeEm(p, f) || p.quando;
  // o evento em que a pessoa chegou: todo mundo até o fim de janeiro de 2027, pelo QR Code ou pela lista de decisões.
  // Quando vier outro evento, ele entra aqui com as datas dele; quem chegar fora de um evento não mostra a linha
  const EVENTO = { nome: 'Janeiro Profético 2027', ate: new Date(2027, 1, 1).getTime() };
  const eventoDe = p => (p.origem === EVENTO.nome || diaCulto(p.quando || p.adicionado || 0) < EVENTO.ate ? EVENTO.nome : '');
  function textoChegada(p) {
    const ms = desdeEm(p, fluxoDe(p));
    if (!ms) return 'Sem data de chegada';
    const d = diasDesde(ms);
    return 'Chegou ' + (d <= 0 ? 'hoje' : d === 1 ? 'ontem' : 'há ' + d + ' dias');
  }
  function rotuloAcessivel(p) {
    const marcou = encaminhada(p) ? '' : (p.decisao ? 'marcou ' + (DECISAO_CURTA[p.decisao] || p.decisao) + ', ' : '') + 'lista ' + p.etiqueta;
    return [p.nome, textoDias(p), marcou, concluida(p) ? proximoTexto(p) : 'próximo passo: ' + proximoTexto(p),
      p.fica === 'Sim' && p.depto && !concluida(p) ? 'departamento: ' + p.depto : '', encaminhada(p) ? '' : notaAntes(p),
      !atende() ? '' : p.atendente ? 'atendimento com ' + p.atendente : semAtendente(p) ? 'sem ninguém atendendo' : ''].filter(Boolean).join(', ');
  }

  /* ---------------- dados ---------------- */

  function normalizar(p) {
    if (!p || typeof p !== 'object' || typeof p.id !== 'string' || !ID_OK.test(p.id)) return null;
    const o = { id: p.id, quando: typeof p.quando === 'number' && isFinite(p.quando) ? p.quando : null };
    CAMPOS_TEXTO.forEach(k => { o[k] = typeof p[k] === 'string' ? p[k] : ''; });
    // os dados como estão no servidor: é o que vai junto quando alguém corrige (confere se ninguém mudou antes).
    // o nascimento não aparece mais em lugar nenhum, mas o servidor ainda espera o campo nessa conferência
    o.cru = { nome: o.nome, whats: o.whats, nasc: o.nasc, decisao: o.decisao };
    if (!/^\d{10,11}$/.test(o.fone)) o.fone = '';
    o.origem = typeof p.origem === 'string' && p.origem.trim() ? limpar(p.origem, 60) : ORIGEM_PADRAO;
    o.etiqueta = typeof p.etiqueta === 'string' && p.etiqueta.trim() ? limpar(p.etiqueta, 30) : o.origem.toUpperCase();
    o.adicionado = typeof p.adicionado === 'number' && isFinite(p.adicionado) ? p.adicionado : null;
    o.mudou = typeof p.mudou === 'number' && isFinite(p.mudou) ? p.mudou : null;
    o.deptoEm = typeof p.deptoEm === 'number' && isFinite(p.deptoEm) ? p.deptoEm : null;
    o.secEm = typeof p.secEm === 'number' && isFinite(p.secEm) ? p.secEm : null;
    o.discEm = typeof p.discEm === 'number' && isFinite(p.discEm) ? p.discEm : null;
    o.naPlanilha = p.naPlanilha !== false;
    // do mais novo para o mais antigo
    o.comentarios = (Array.isArray(p.comentarios) ? p.comentarios : []).filter(c => c && typeof c.id === 'string' && ID_OK.test(c.id) && typeof c.texto === 'string')
      .map(c => ({ id: c.id, texto: c.texto, por: typeof c.por === 'string' ? c.por : '', quando: Number(c.quando) || 0, editado: !!c.editado, resumo: typeof c.resumo === 'string' ? c.resumo : '' })).sort((a, b) => b.quando - a.quando);
    // formulário do QR Code: as outras respostas chegam juntas
    o.form = lerForm(o.vem);
    // os outros cadastros da mesma pessoa no mesmo culto, do mais antigo para o mais novo
    o.antes = (Array.isArray(p.antes) ? p.antes : []).filter(a => a && typeof a.id === 'string' && ID_OK.test(a.id)).map(a => {
      const x = { id: a.id, quando: typeof a.quando === 'number' && isFinite(a.quando) ? a.quando : null };
      ['nome', 'decisao', 'vem', 'etiqueta'].forEach(k => { x[k] = typeof a[k] === 'string' ? a[k] : ''; });
      x.form = lerForm(x.vem);
      return x;
    }).sort((a, b) => (a.quando || 0) - (b.quando || 0));
    return o.nome ? o : null;
  }
  // "primeira vez|departamento"; quem respondeu traz mais duas: "|já aceitou a Jesus|igreja"
  function lerForm(vem) {
    const r = vem.split('|');
    if (r.length < 2) return null;
    const dep = limpar(r[1], 40);
    return { vez: limpar(r[0], 40), dep, qual: dep === 'Não' || dep.indexOf('Sim') === 0 ? '' : dep, aceitou: limpar(r[2], 10), igreja: limpar(r.slice(3).join(' '), 80) };
  }
  const achar = id => S.pessoas.find(p => p.id === id);
  function trocar(pessoa) {
    const nova = normalizar(pessoa);
    if (!nova) return;
    const i = S.pessoas.findIndex(p => p.id === nova.id);
    if (i >= 0) S.pessoas[i] = nova; else S.pessoas.push(nova);
  }
  // r.igual: nada mudou desde a última leitura deste aparelho (o servidor nem manda a lista de novo).
  // r.parcial: só quem mudou, e quem saiu da lista deste aparelho. Devolve quem mexeu (null: a lista toda)
  function aplicarDados(r) {
    let quais = r.igual === true ? new Set() : null;
    if (r.igual !== true) {
      const vieram = Array.isArray(r.pessoas) ? r.pessoas : [];
      if (r.parcial === true) {
        const sairam = (Array.isArray(r.sairam) ? r.sairam : []).filter(x => x && typeof x.id === 'string' && achar(x.id));
        sairam.forEach(x => { if (x.id === S.aberta && x.com) S.levou = { id: x.id, msg: curto(x.com) + ' já está com este atendimento.' }; });
        quais = new Set(sairam.map(x => x.id));
        if (sairam.length) S.pessoas = S.pessoas.filter(p => !quais.has(p.id));
        vieram.forEach(p => { trocar(p); if (p && typeof p.id === 'string') quais.add(p.id); });
      } else S.pessoas = vieram.map(normalizar).filter(Boolean);
      // o que a pessoa respondeu enquanto a lista vinha ainda está na fila: a lista não pode apagar isso da tela
      S.esperando.forEach(x => { const q = achar(x.id); if (q) q[x.campo] = x.para; });
      S.equipe = (Array.isArray(r.equipe) ? r.equipe : []).filter(n => typeof n === 'string' && n);
      S.deps = (Array.isArray(r.departamentos) ? r.departamentos : []).filter(n => typeof n === 'string' && n);
      S.curto = apelidos(S.equipe);
    }
    S.versao = typeof r.versao === 'string' ? r.versao : '';
    if (r.eu && typeof r.eu.nome === 'string' && r.eu.nome) {
      S.eu = r.eu.nome;
      S.usuario = typeof r.eu.usuario === 'string' ? r.eu.usuario : '';
      S.admin = r.eu.admin === true;
      S.geral = S.admin || r.eu.geral === true;
      S.depto = !S.admin && typeof r.eu.depto === 'string' ? limpar(r.eu.depto, 60) : '';
      S.mestre = r.eu.mestre === true;
      if (S.admin) S.depsTodos = S.deps.slice();
      S.desde = Number(r.eu.desde) > 1.7e12 ? Number(r.eu.desde) : 0; // conta sem data certa: não mostra
    }
    ajustarAcesso();
    S.ultima = Date.now();
    S.offline = false;
    return quais;
  }
  // atendimento: Pessoas e Departamentos, sem o painel. Quem é de um departamento: só ele e os números dele
  const ABAS = ['pessoas', 'deps', 'painel'];
  const minhasAbas = () => (S.admin || ehSecretaria() || soEquipe() ? ABAS : S.geral ? ['pessoas', 'deps'] : S.depto ? ['deps', 'painel'] : ['deps']);
  function ajustarAcesso() {
    const abas = minhasAbas();
    if (abas.indexOf(S.aba) < 0) S.aba = abas[0];
    if (soEquipe()) S.modo = 'equipe';
    if (veEquipe()) return; // só admin vê a equipe
    S.modo = 'numeros';
    S.eq = null;
    S.acessoNovo = null;
  }

  /* ---------------- conversa com o servidor do DIM ---------------- */

  function erroRede() { const e = new Error('rede'); e.rede = true; return e; }

  async function api(corpo) {
    if (S.como && corpo.como === undefined && COM_VISAO.indexOf(corpo.acao) >= 0) corpo = Object.assign({ como: S.como }, corpo);
    const ctrl = new AbortController();
    const relogio = setTimeout(() => ctrl.abort(), 30000);
    let r;
    try {
      const resp = await fetch(API, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(corpo),
        credentials: 'omit', cache: 'no-store', redirect: 'error', referrerPolicy: 'no-referrer',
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
  function esquecerSessao() {
    S.versao = '';
    S.eq = null;
    S.eqErro = '';
    S.eqAberto = '';
    S.eqNovo = false;
    S.eqNome = '';
    S.eqDepNovo = '';
    S.acessoNovo = null;
    S.modo = 'numeros';
    S.tag = '';
    S.mestre = false;
    S.como = '';
    S.depsTodos = [];
    fecharDialogo();
  }
  function sessaoCaiu(msg) {
    S.token = '';
    esquecerSessao();
    apagar(K_SESSAO);
    fecharFicha(true);
    S.pessoas = [];
    S.rascunhos = {};
    mostrarEntrar(msg || 'Sua sessão terminou. Entre de novo com seu usuário e senha.');
  }

  /* ---------------- telas ---------------- */

  function tela(nome) {
    ['carregando', 'falhou', 'entrar', 'senha', 'app'].forEach(t => { $('tela-' + t).hidden = t !== nome; });
    document.body.dataset.tela = nome;
    // a cor do topo do navegador acompanha: claro no sistema, azul escuro na entrada
    document.querySelector('meta[name="theme-color"]').setAttribute('content', nome === 'app' ? '#f8fbff' : '#1a2c7a');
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
    lembrar();
  }

  // o lembrete dos comentários: na primeira vez que a pessoa abre o sistema em cada dia. Só o botão conta como visto
  let lembrou = '';
  function lembrar() {
    const dia = dataBr(Date.now());
    const chave = K_LEMBRETE + S.usuario;
    if (document.body.dataset.tela !== 'app' || !S.usuario || S.aberta || $('dlg').open || lembrou === chave + dia || ler(chave) === dia) return;
    lembrou = chave + dia;
    dialogo({
      ic: 'message-circle', tit: 'Lembre-se de informar informações importantes que a pessoa falou na parte de comentários.',
      so: true, sim: 'Vou lembrar sempre!', acao: async () => ({ ok: true }), feito: () => gravar(chave, dia),
    });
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
      if (!e.sessao) mostrarFalha('Não deu para falar com o sistema. Confira a internet e tente de novo.');
    }
  }

  // devolve true se a lista ficou em dia. Com uma busca em andamento, quem pede espera a mesma
  let buscando = null;
  function recarregar(manual, ja) {
    if (!S.token || document.body.dataset.tela !== 'app') return Promise.resolve(false);
    if (buscando) return buscando;
    if (S.pendentes) { S.recarregarDepois = true; return Promise.resolve(false); }
    if (!manual && !ja && editandoTexto()) return Promise.resolve(false);
    buscando = buscar(manual).finally(() => { buscando = null; });
    return buscando;
  }
  async function buscar(manual) {
    let certo = false;
    S.carregando = true;
    S.tentou = Date.now();
    if (manual) { $('btn-atualizar').classList.add('girando'); status('Atualizando…'); }
    try {
      // se algo foi salvo enquanto a lista vinha, ela já chegou velha: pede de novo
      let r;
      let g;
      for (let i = 0; i < 3; i++) {
        g = S.gravou;
        r = await api({ acao: 'dados', token: S.token, desde: S.versao, parcial: true });
        if (g === S.gravou) break;
      }
      if (r.ok) {
        const acesso = () => [S.admin, S.geral, S.depto, S.mestre].join('|');
        const era = acesso();
        const quais = aplicarDados(r);
        certo = true;
        atualizarEu();
        // a ficha aberta só é redesenhada se foi ela que mudou: quem está lendo ou escrevendo não perde o lugar
        if (era !== acesso() || !quais) render(); else if (quais.size) render(!quais.has(S.aberta)); else status();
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
    return certo;
  }
  // de quanto em quanto tempo a lista se atualiza com a tela aberta: 5 segundos para quem está usando, mais devagar com a tela
  // parada e no Painel. É o que mantém o sistema dentro do plano grátis
  function intervalo() {
    const parado = Date.now() - S.mexeu;
    if (parado > 10 * 6e4 || (S.aba === 'painel' && !S.aberta)) return 6e4;
    return parado > 2 * 6e4 || S.offline ? 15000 : 5000;
  }

  function editandoTexto() {
    const a = document.activeElement;
    return !!(a && a.dataset && a.dataset.texto);
  }

  /* ---------------- status e avisos ---------------- */

  function status(txt) {
    const meu = noMeuQuadro();
    const el = $(meu ? 'deps-topo' : 'status'); // o departamento tem o aviso no topo do próprio quadro
    if (!S.geral && !S.depto) { tx(el, ''); return; }
    el.classList.toggle('alerta', !txt && S.offline);
    if (txt) { tx(el, txt); return; }
    if (S.pendentes) { tx(el, 'Salvando…'); return; }
    if (S.offline) { tx(el, 'Sem conexão. As mudanças só são salvas com internet.'); return; }
    if (!S.ultima) { tx(el, ''); return; }
    const min = Math.floor((Date.now() - S.ultima) / 6e4);
    const n = meu ? S.pessoas.filter(daCasa).length : S.pessoas.length;
    tx(el, (!meu && S.tag ? visiveis().length + ' de ' : '') + n + (n === 1 ? ' pessoa' : ' pessoas') + ' · atualizado ' +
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
      const f = atende() && !noMeuQuadro() ? filtro || S.filtro : 'todos';
      if (f === 'meus' && (!S.eu || p.atendente !== S.eu)) return false;
      if (f === 'livres' && !semAtendente(p)) return false;
      if (S.tag && !noMeuQuadro() && !temTag(p, S.tag)) return false;
      if (q) {
        const nomeOk = semAcento(p.nome).indexOf(q) >= 0;
        const foneOk = qd.length >= 3 && p.fone.indexOf(qd) >= 0;
        if (!nomeOk && !foneOk) return false;
      }
      return true;
    });
  }
  const encaminhados = () => S.pessoas.filter(p => p.depto && p.fica !== 'Não');
  // todos os departamentos, na ordem da lista, mais algum antigo que ainda tenha gente
  function nomesDeps(enc) {
    const nomes = S.deps.slice();
    enc.forEach(p => { if (nomes.indexOf(p.depto) < 0) nomes.push(p.depto); });
    return nomes;
  }

  function render(semFicha) {
    if (document.body.dataset.tela !== 'app') return;
    ajustarAcesso();
    const meuDep = !S.geral || ehSecretaria(); // só o próprio departamento
    const abas = minhasAbas();
    tx($('aba-deps').querySelector('.aba-rot'), meuDep ? 'Departamento' : 'Departamentos');
    $('aba-deps').querySelector('use').setAttribute('href', '#i-' + (meuDep ? icDepto(S.depto) : 'building-2'));
    const itens = document.querySelector('.abas-itens');
    itens.classList.toggle('tres', abas.length === 3);
    itens.classList.toggle('uma', abas.length === 1);
    ABAS.forEach(a => {
      const b = $('aba-' + a);
      b.hidden = abas.indexOf(a) < 0;
      b.setAttribute('aria-selected', String(S.aba === a));
      b.tabIndex = S.aba === a ? 0 : -1;
      $('painel-' + a).hidden = S.aba !== a;
    });
    tx($('aba-painel').querySelector('.aba-rot'), soEquipe() ? 'Equipe' : 'Painel');
    $('aba-painel').querySelector('use').setAttribute('href', soEquipe() ? '#i-user-check' : '#i-chart-column');
    $('visao').hidden = !S.como;
    tx($('visao-nome'), S.como);
    $('tela-app').dataset.aba = S.aba;
    posicionarLente();
    tx($('titulo'), S.aba === 'pessoas' ? 'Pessoas' : S.aba === 'painel' ? soEquipe() ? 'Equipe' : 'Painel' : meuDep ? S.depto || 'Departamento' : 'Departamentos');
    $('ferramentas').hidden = S.aba !== 'pessoas' && !(S.depto && S.aba !== 'painel');
    $('filtro-atend').hidden = !atende() || S.aba !== 'pessoas';
    $('filtro-tag').hidden = S.aba !== 'pessoas';
    $('filtro-pessoa').hidden = !atende() || meuDep;
    $('filtro-dep').hidden = meuDep;
    $('painel-modo').hidden = S.aba !== 'painel' || !veEquipe() || soEquipe();
    $('filtros').hidden = S.aba !== 'painel' || S.modo === 'equipe';
    tx($('n-pessoas'), String(S.pessoas.length));
    tx($('n-deps'), String((meuDep ? S.pessoas.filter(daCasa) : encaminhados()).length));
    if (S.aba === 'pessoas') renderPessoas();
    else if (S.aba === 'deps') renderDeps();
    else renderPainel();
    if (semFicha !== true) renderFicha();
    status();
  }

  // cartão do kanban: nome, próximo passo e etiquetas; embaixo, há quanto tempo e quem atende
  // status: a primeira etiqueta do cartão (o departamento em Pessoas, o andamento em Departamentos)
  function cartao(p, sub, subClasse, status) {
    const minha = !!S.eu && p.atendente === S.eu;
    const quem = !atende() ? null : p.atendente
      ? h('span', { class: 'kc-quem' + (minha ? ' minha' : ''), title: p.atendente }, [
        h('span', { class: 'av av-mini' + (minha ? ' av-eu' : ''), 'aria-hidden': 'true', text: iniciais(p.atendente) }),
        h('span', { text: minha ? 'Você' : curto(p.atendente) })])
      : semAtendente(p) ? h('span', { class: 'kc-quem livre' }, [icone('circle-user'), h('span', { text: 'Ninguém' })]) : null;
    const atraso = atrasado(p);
    const tags = [].concat(status || [], tagsCadastro(p)).filter(Boolean);
    return h('button', { type: 'button', class: 'kc', 'data-id': p.id, 'aria-label': rotuloAcessivel(p), 'aria-haspopup': 'dialog' }, [
      h('span', { class: 'kc-nome', text: p.nome }),
      h('span', { class: 'kc-sub' + (subClasse ? ' ' + subClasse : ''), text: sub }),
      tags.length ? h('span', { class: 'kc-tags' }, tags) : null,
      !encaminhada(p) && p.antes.length ? h('span', { class: 'kc-nota' }, [icone('copy'), h('span', { text: notaAntes(p) })]) : null,
      h('span', { class: 'kc-pe' }, [
        p.quando ? h('span', { class: 'kc-dias' + (atraso ? ' atraso' : '') }, [icone(atraso ? 'triangle-alert' : 'clock'), h('span', { text: noMeuQuadro() ? 'Decidiu ' + textoDias(p) : textoDias(p) })]) : h('span'),
        quem,
      ]),
    ]);
  }

  // uma coluna do kanban
  // fim: o que vai depois dos cartões (a lista de integrados); total: quantas pessoas a coluna tem ao todo
  function coluna(k, nome, ic, cartoes, vazia, fim, total) {
    const n = total == null ? cartoes.length : total;
    const barra = nome.indexOf('/'); // nome comprido em tela estreita: a linha quebra depois da barra
    return h('section', { class: 'kcol kcol-' + k, 'aria-labelledby': 'kcol-' + k }, [
      h('h2', { class: 'kcab', id: 'kcol-' + k }, [
        ic, h('span', { class: 'kcab-nome' }, barra > 0 ? [nome.slice(0, barra + 1), h('wbr'), nome.slice(barra + 1)] : nome),
        h('span', { class: 'kcab-n', text: String(n), 'aria-label': plural(n, 'pessoa', 'pessoas') }),
      ]),
      h('div', { class: 'kcorpo' }, [].concat(cartoes.length ? cartoes : h('p', { class: 'kcol-vazia', text: vazia }), fim || [])),
    ]);
  }
  // quem atende a pessoa, em destaque no cartão. Na Secretaria, em amarelo enquanto ninguém começou
  function tagRecebeu(p, f) {
    const nome = respEm(p, f);
    if (!nome && f !== 'sec') return null;
    return h('span', { class: 'tag tag-st tag-rec' + (nome ? '' : ' st-conferir') }, [icone(nome ? 'user-check' : 'circle-user'),
      h('span', { text: nome ? 'Atendimento com ' + nome : 'Ninguém atendendo ainda' })]);
  }
  // quem já terminou no departamento fica em uma lista fechada no fim da coluna, para não encher o quadro
  function listaFechada(chave, lid, k, rot, ic, gente, sub, f) {
    if (!gente.length) return null;
    const aberto = !!S.integrados[chave];
    return h('div', { class: 'kint kint-' + k + (aberto ? ' aberto' : '') }, [
      h('button', { type: 'button', class: 'kint-btn', 'data-integrados': chave, 'aria-expanded': String(aberto), 'aria-controls': lid }, [
        icone(ic), h('span', { class: 'kint-rot', text: rot }),
        h('span', { class: 'kint-n', text: String(gente.length) }), icone('chevron-down', 'kint-chev'),
      ]),
      h('div', { class: 'kint-lista', id: lid, hidden: !aberto }, gente.map(p => cartao(p, sub(p), '', tagRecebeu(p, f)))),
    ]);
  }

  // No celular o quadro ganha uma barra com setas: passa de uma coluna à outra sem arrastar e mostra
  // em qual coluna a pessoa está. O quadro guarda a posição, então atualizar a lista não volta ao começo.
  function montarQuadro(el, quadro, chave) {
    const velho = el.querySelector('.quadro');
    if (velho) S.rolagem[chave] = velho.scrollLeft;
    const onde = h('p', { class: 'knav-onde', 'aria-live': 'polite' });
    const ant = h('button', { type: 'button', class: 'knav-seta', 'aria-label': 'Coluna anterior', 'aria-controls': el.id }, icone('chevron-left'));
    const prox = h('button', { type: 'button', class: 'knav-seta', 'aria-label': 'Próxima coluna', 'aria-controls': el.id }, icone('chevron-right'));
    const nav = h('div', { class: 'knav' }, [ant, onde, prox]);
    el.replaceChildren(nav, quadro);
    const cols = Array.from(quadro.children);
    let atual = -1;
    const indice = () => {
      if (cols.length < 2) return 0;
      if (quadro.scrollLeft >= quadro.scrollWidth - quadro.clientWidth - 2) return cols.length - 1;
      const passo = cols[1].offsetLeft - cols[0].offsetLeft;
      return Math.max(0, Math.min(cols.length - 1, Math.round(quadro.scrollLeft / passo)));
    };
    function mostrar() {
      const i = indice();
      if (i === atual) return;
      atual = i;
      const col = cols[i];
      const nome = col ? col.querySelector('.kcab-nome').textContent : '';
      onde.replaceChildren(h('span', { class: 'knav-nome', text: nome }),
        h('span', { class: 'knav-pos', text: (i + 1) + ' de ' + cols.length }));
      if (col) nav.style.setProperty('--kc', getComputedStyle(col).getPropertyValue('--kc').trim());
      ant.setAttribute('aria-disabled', String(i === 0));
      prox.setAttribute('aria-disabled', String(i >= cols.length - 1));
    }
    function ir(passo) {
      const i = Math.max(0, Math.min(cols.length - 1, indice() + passo));
      if (!cols[i]) return;
      const suave = !window.matchMedia('(prefers-reduced-motion:reduce)').matches;
      quadro.scrollTo({ left: cols[i].offsetLeft - cols[0].offsetLeft, behavior: suave ? 'smooth' : 'auto' });
      // se a pessoa desceu numa coluna longa, sobe até o começo do quadro para a coluna nova aparecer do topo
      const topo = quadro.getBoundingClientRect().top - nav.offsetHeight - 22;
      if (topo < 0) window.scrollTo({ top: window.scrollY + topo, behavior: suave ? 'smooth' : 'auto' });
    }
    ant.addEventListener('click', () => { if (ant.getAttribute('aria-disabled') !== 'true') ir(-1); });
    prox.addEventListener('click', () => { if (prox.getAttribute('aria-disabled') !== 'true') ir(1); });
    let quadroPedido = 0;
    quadro.addEventListener('scroll', () => {
      S.rolagem[chave] = quadro.scrollLeft;
      if (!quadroPedido) quadroPedido = requestAnimationFrame(() => { quadroPedido = 0; mostrar(); });
    }, { passive: true });
    if (S.rolagem[chave]) quadro.scrollLeft = S.rolagem[chave];
    mostrar();
  }

  function renderPessoas() {
    prepararTags();
    document.querySelectorAll('[data-filtro]').forEach(b => {
      b.setAttribute('aria-pressed', String(b.dataset.filtro === S.filtro));
      const n = b.querySelector('.n');
      if (n) tx(n, String(visiveis(b.dataset.filtro).length));
    });
    const lista = visiveis();
    const vazio = $('vazio');
    const el = $('lista');
    if (!lista.length && S.pessoas.length) {
      el.replaceChildren();
      vazio.hidden = false;
      if (S.busca.trim()) {
        vazio.replaceChildren(icone('search'), h('h2', { text: 'Ninguém encontrado' }),
          h('p', { text: 'Nenhum nome ou telefone com “' + S.busca.trim() + '”' + (S.tag ? ' nesta tag.' : '.') }),
          h('button', { type: 'button', class: 'btn-sec', 'data-acao': 'limpar-filtros', text: S.tag ? 'Limpar a busca e a tag' : 'Limpar a busca' }));
      } else if (S.tag) {
        vazio.replaceChildren(icone('tag'), h('h2', { text: 'Ninguém com esta tag' }),
          h('p', { text: 'Nenhuma pessoa ' + (S.filtro === 'meus' ? 'com você ' : S.filtro === 'livres' ? 'sem atendente ' : '') + 'tem a tag ' + $('f-tag').selectedOptions[0].text + '.' }),
          h('button', { type: 'button', class: 'btn-sec', 'data-acao': 'limpar-filtros', text: 'Ver todos' }));
      } else {
        vazio.replaceChildren(icone('user-check'), h('h2', { text: S.filtro === 'meus' ? 'Ninguém com você' : 'Todo mundo tem alguém' }),
          h('p', { text: S.filtro === 'meus' ? 'Abra uma pessoa e toque em "Iniciar o atendimento" ou "Continuar o atendimento".' : 'Todas as pessoas já têm alguém da equipe atendendo.' }),
          h('button', { type: 'button', class: 'btn-sec', 'data-acao': 'limpar-filtros', text: 'Ver todos' }));
      }
      return;
    }
    vazio.hidden = true;
    const quadro = h('div', { class: 'quadro' });
    ETAPAS.filter(et => et.k !== 'encaminhar' || !ehSecretaria()).forEach(et => {
      const doGrupo = lista.filter(p => etapa(p) === et.k).sort(porRecente);
      const pronto = p => et.k === 'dep' && !soCongrega(p) && integrada(p) && !(naDisc(p) && faltaDisc(p)) && (concluida(p) || soVer(p));
      const cartoes = doGrupo.map(p => pronto(p) ? cartao(p, naSec(p) ? 'Já é membro' : naDisc(p) ? 'Discipulado concluído' : 'Integrado', 'feito', tagsDepto(p)) : cartao(p, proximoTexto(p), soCongrega(p) ? 'feito' : '', tagsDepto(p)));
      quadro.append(coluna(et.k, et.nome, iconeEtapa(et.k), cartoes,
        (!S.tag && !ehSecretaria() && et.vazia) || 'Ninguém nesta etapa'));
    });
    montarQuadro(el, quadro, 'pessoas');
  }

  // o quadro de quem é do departamento, só com as pessoas dele: integre ao departamento, em atendimento, integrado, atendimento sem resposta e não vai continuar.
  // O da Secretaria: aguardando atendimento, em atendimento e Já Membros. O do Discipulado: iniciar, em aula, pronto para batizar, batizados e não continuaram
  function renderMeuDep() {
    const el = $('deps');
    const vazio = (ic, tit, txt, rot, acao) => el.replaceChildren(h('div', { class: 'vazio' }, [
      icone(ic), h('h2', { text: tit }), h('p', { text: txt }), rot ? h('button', { type: 'button', class: 'btn-sec', 'data-acao': acao, text: rot }) : null]));
    if (!S.depto) { vazio('building-2', 'Falta escolher o seu departamento', 'Peça a um admin do DIM para escolher. Depois, toque em Atualizar.', 'Atualizar', 'atualizar'); return; }
    if (!S.pessoas.some(daCasa)) { vazio('users', 'Ninguém por aqui ainda', 'Quando o DIM encaminhar alguém para este departamento, a pessoa aparece aqui.'); return; }
    const lista = visiveis().filter(daCasa);
    if (!lista.length) { vazio('search', 'Ninguém encontrado', 'Nenhum nome ou telefone com “' + S.busca.trim() + '”.', 'Limpar a busca', 'limpar-filtros'); return; }
    const sec = S.depto === SECRETARIA;
    const quadro = h('div', { class: 'quadro quadro-meu' });
    const parte = (k, nome, ic, quem, vazia, sub) => quadro.append(coluna(k, nome, icone(ic, 'kcab-ic'), lista.filter(quem).sort(porRecente)
      .map(p => cartao(p, (sub || textoChegada)(p), '', tagRecebeu(p, fluxoDep(S.depto)))), vazia));
    if (sec) {
      parte('m-aguardando', 'Aguardando atendimento', 'circle-dashed', p => etapaSec(p) === 'aguardando', 'Ninguém aguardando agora', p => (emOutro(p) ? textoMembro(p) : textoChegada(p)));
      parte('m-atendimento', 'Em atendimento', 'message-circle', p => etapaSec(p) === 'atendimento', 'Ninguém em atendimento agora', p => (p.membrada ? 'Ainda não é membro' : emOutro(p) ? textoMembro(p) : textoChegada(p)));
      parte('m-membros', 'Já Membros', 'circle-check', p => etapaSec(p) === 'membros', 'Ninguém por aqui ainda', textoMembro);
    } else if (S.depto === DISCIPULADO) {
      const na = k => p => etapaDisc(p) === k;
      parte('m-aguardando', 'Iniciar discipulado', 'circle-dashed', na('iniciar'), 'Ninguém esperando agora');
      parte('m-atendimento', 'Em aula', 'graduation-cap', na('aula'), 'Ninguém em aula agora');
      parte('m-pronto', 'Pronto para batizar', 'droplet', na('pronto'), 'Ninguém pronto agora');
      parte('m-integrado', 'Batizados', 'circle-check', na('batizados'), 'Ninguém por aqui ainda', textoBatizado);
      parte('m-nao', 'Não continuaram', 'circle-x', na('nao'), 'Ninguém marcado até agora');
    } else {
      parte('m-aguardando', 'Integre ao Departamento', 'circle-dashed', p => aguarda(p) && !p.resp, 'Ninguém esperando agora');
      parte('m-atendimento', 'Em atendimento', 'message-circle', p => aguarda(p) && !!p.resp, 'Ninguém em atendimento agora');
      parte('m-integrado', 'Integrado', 'circle-check', integrada, 'Ninguém integrado ainda');
      parte('m-semresp', 'Atendimento sem resposta', 'clock', p => semRespEm(p, 'dep'), 'Ninguém sem resposta agora');
      parte('m-nao', 'Não vai continuar', 'circle-x', p => p.integrado === 'Não', 'Ninguém marcado até agora');
    }
    montarQuadro(el, quadro, 'meu');
  }

  function renderDeps() {
    const enc = encaminhados();
    $('d-exportar').hidden = !S.admin || !enc.length;
    if (noMeuQuadro()) { renderMeuDep(); return; }
    const semResp = enc.filter(p => aguarda(p) && !respEm(p, fluxoDe(p))).length;
    const esperando = enc.filter(aguarda).length;
    const prontos = enc.filter(integrada).length;
    const foram = enc.filter(saiu).length;
    const calados = enc.filter(p => semRespEm(p, fluxoDe(p))).length;
    tx($('deps-topo'), enc.length
      ? [enc.length + (enc.length === 1 ? ' pessoa encaminhada' : ' pessoas encaminhadas'),
        semResp ? semResp + ' esperando atendimento' : '',
        esperando > semResp ? esperando - semResp + ' em atendimento' : '',
        prontos ? prontos + (prontos === 1 ? ' integrada' : ' integradas') : '',
        calados ? calados + ' sem resposta' : '',
        foram ? foram + (foram === 1 ? ' não vai continuar' : ' não vão continuar') : ''].filter(Boolean)
        .map(x => x.replace(/ /g, '\u00a0')).join('\u00a0· ') // a linha só quebra entre um número e outro
      : 'Quem escolher um departamento aparece aqui.');
    const nomes = nomesDeps(enc);
    // uma coluna por departamento, na ordem da lista; vazia mostra que ainda não chegou ninguém
    const quadro = h('div', { class: 'quadro quadro-deps' });
    nomes.forEach((dep, i) => {
      const f = fluxoDep(dep);
      const sec = f === 'sec';
      const disc = f === 'disc';
      const doDep = (disc ? S.pessoas : enc).filter(p => estaEm(p, dep)).sort(porRecente);
      const ativos = doDep.filter(p => (disc ? !!faltaDisc(p) : aguardaEm(p, f)));
      const fechada = (k, rot, ic, gente, sub) => listaFechada(dep + '|' + k, 'kint-' + i + '-' + k, k, rot, ic, gente, p => (sec ? textoMembro(p) : disc && k === 'sim' ? textoBatizado(p) : sub), f);
      const fim = [fechada('sim', sec ? 'Já Membros' : disc ? 'Batizados' : 'Integrados', 'circle-check', doDep.filter(p => integradaEm(p, f) && !(disc && faltaDisc(p))), 'Integrado'),
        fechada('sr', 'Sem resposta', 'clock', doDep.filter(p => semRespEm(p, f)), 'Atendimento sem resposta'),
        sec ? null : fechada('nao', disc ? 'Não continuaram' : 'Não vai continuar', 'circle-x', doDep.filter(p => foraEm(p, f)), disc ? 'Não continuou' : 'Não vai continuar')].filter(Boolean);
      quadro.append(coluna('d' + i, dep, icone(icDepto(dep), 'kcab-ic'), ativos.map(p => cartao(p, disc && etapaDisc(p) === 'batizados' ? 'Batizados: falta finalizar' : situacaoEm(p, f), '', tagRecebeu(p, f))),
        fim.length ? 'Ninguém aguardando agora' : 'Ninguém ainda', fim, doDep.length));
    });
    montarQuadro($('deps'), quadro, 'deps');
  }

  /* ---------------- ficha da pessoa ---------------- */

  // sem texto, a conversa abre em branco: depois das boas-vindas, cada conversa é pessoal
  function linkWhats(p, texto) {
    return 'https://wa.me/55' + p.fone + (texto ? '?text=' + encodeURIComponent(texto) : '');
  }
  const GENEROS = ['Homem', 'Mulher'];
  // a etapa inicial, uma coisa de cada vez: homem ou mulher (o sistema não sabe e não tenta adivinhar pelo nome); com a escolha,
  // os botões grandes de mandar a mensagem certa e de ligar; e, mandada a mensagem, passar para a próxima etapa
  let generoNovo = false; // acabou de escolher: o resto entra com movimento só nessa hora
  function etapaInicial(p, q) {
    const g = GENEROS.indexOf(p.genero);
    const novo = generoNovo ? ' entra' : '';
    return [
      h('h3', { class: 'proximo-q', id: 'q-genero' }, [h('b', { text: 'Antes de entrar em contato' }), ', esta pessoa é:']),
      h('div', { class: 'simnao', role: 'group', 'aria-labelledby': 'q-genero' }, GENEROS.map((v, i) => h('button', {
        type: 'button', class: 'op op-gen', 'aria-pressed': String(g === i), 'data-genero': v, 'data-foco': 'gen-' + v,
      }, [g === i ? icone('check') : null, h('span', { text: v })]))),
    ].concat(g < 0 ? [] : [
      p.fone ? h('div', { class: 'boas-ops' + novo }, [
        h('a', { class: 'boas-op boas-msg', href: linkWhats(p, boasVindas(g === 1)), target: '_blank', rel: 'noopener noreferrer', 'data-foco': 'boas-msg', 'data-contato': 'msg' },
          [icone('whatsapp'), h('span', { text: 'Enviar mensagem' })]),
        h('a', { class: 'boas-op', href: 'tel:+55' + p.fone, 'data-foco': 'boas-tel', 'data-contato': 'tel' }, [icone('phone'), h('span', { text: 'Ligar' })]),
      ]) : null,
      p.fone ? h('p', { class: 'boas-dica', text: 'O WhatsApp abre com a mensagem pronta para ' + (g === 1 ? 'irmã' : 'irmão') + '.' })
        : h('p', { class: 'boas-dica boas-sem', text: 'Falta um WhatsApp completo para mandar a mensagem ou ligar. Corrija em Editar dados.' }),
      h('div', { class: 'boas-fim' + novo }, [
        h('h3', { class: 'proximo-q', id: 'q-prox-' + q.k, text: q.q }),
        h('button', { type: 'button', class: 'passar', 'data-campo': 'boas', 'data-valor': 'Sim', 'data-foco': 'passar' }, [h('span', { text: 'Passar para a próxima etapa' }), icone('chevron-right')]),
      ]),
    ]);
  }

  // controles de uma pergunta; "onde" separa o cartão do próximo passo da linha aberta
  function controle(p, q, onde) {
    const rot = 'q-' + onde + '-' + q.k;
    if (q.tipo === 'simnao') {
      return h('div', { class: 'simnao' + (q.ops ? ' simnao-3' : ''), role: 'group', 'aria-labelledby': rot }, (q.ops || SIM_NAO).map(v =>
        h('button', {
          type: 'button', class: 'op ' + (v === 'Sim' ? 'op-sim' : 'op-nao'), 'aria-pressed': String(p[q.k] === v), // sem resposta tem o mesmo peso do não
          'data-campo': q.k, 'data-valor': v, 'data-foco': onde + '-' + q.k + '-' + v, text: q.rot ? q.rot[v] : v,
        })));
    }
    // quem já é membro entra em um departamento em dois toques: marca (o recomendado já vem marcado) e confirma
    if (q.tipo === 'encaminhar') {
      const e = escolhaSec(p);
      const bloco = h('div', { class: 'enc' }, h('div', { class: 'simnao', role: 'group', 'aria-labelledby': rot }, [
        h('button', { type: 'button', class: 'op op-sim', 'aria-pressed': String(e.abre), 'data-acao': 'enc-sim', 'data-foco': onde + '-enc-sim', text: 'Sim' }),
        h('button', { type: 'button', class: 'op op-nao', 'aria-pressed': String(!e.abre && p.segue === 'Não'), 'data-campo': 'segue', 'data-valor': 'Não', 'data-foco': onde + '-segue-Não', text: 'Não' }),
      ]));
      if (!e.abre) return bloco;
      const rec = recSec(p);
      const doD = doDisc(p); // veio do Discipulado: ele sai da lista, e a Secretaria entra
      const nome = d => d.replace('/', '/\u200b');
      const g = h('div', { class: 'deps-ops', role: 'group', 'aria-labelledby': rot + '-dep' }, S.deps.filter(d => d !== (doD ? DISCIPULADO : SECRETARIA) && d !== rec).map(d => [d, S.deps.indexOf(d)]).concat(rec ? [[rec, -1]] : [])
        .sort((x, y) => x[1] - y[1]).map(([d, i]) => h('button', { type: 'button', class: 'dep-op' + (d === rec ? ' dep-largo dep-rec' : ''), 'aria-pressed': String(e.dep === d), 'data-acao': 'enc-dep', 'data-valor': d, 'data-foco': onde + '-enc-' + i },
          d === rec ? [h('span', { text: nome(d) }), h('small', { text: 'Recomendado para quem não é batizado' })] : nome(d))));
      const comuns = g.querySelectorAll('.dep-op:not(.dep-largo)');
      if (comuns.length % 2) comuns[comuns.length - 1].classList.add('dep-fim');
      const igual = !!e.dep && e.dep === p.depto;
      bloco.append(h('p', { class: 'proximo-pq', id: rot + '-dep', text: 'Qual departamento?' }), g);
      // só depois de marcar o departamento aparece o resumo, com o botão
      if (igual) bloco.append(h('button', { type: 'button', class: 'passar passar-cta', disabled: true, text: 'Já está em ' + nome(e.dep) }));
      else if (e.dep) bloco.append(passoResumo(p, onde, 'enc-ir', doD ? 'A pessoa aparece no departamento e continua no Discipulado, em Batizados.' : 'A pessoa aparece no departamento e continua na Secretaria, em Já Membros.'));
      return bloco;
    }
    if (q.tipo === 'depto') {
      const g = h('div', { class: 'deps-ops', role: 'group', 'aria-labelledby': rot });
      // o recomendado vem primeiro e "Só quer congregar" por último, os dois na largura toda
      const rec = recomendado(p);
      const atual = opcaoDe(p);
      const marcado = S.dest && S.dest.id === p.id && S.dest.dep !== atual ? S.dest.dep : '';
      const peso = d => (rec && d === rec.dep ? 0 : d === CONGREGA ? 2 : 1);
      S.deps.filter(d => d !== SECRETARIA).concat(CONGREGA).map((d, i) => [d, i]).sort((x, y) => peso(x[0]) - peso(y[0]) || x[1] - y[1]).forEach(([d, i]) => {
        const nota = rec && d === rec.dep ? rec.txt : d !== CONGREGA ? '' : p.quer === 'Sim' || p.depto === SECRETARIA ? 'Fica só com a Secretaria' : 'Fica sem departamento';
        const nome = d.replace('/', '/\u200b'); // nome com barra pode quebrar depois dela
        g.append(h('button', {
          type: 'button', class: 'dep-op' + (nota ? ' dep-largo' : '') + (rec && d === rec.dep ? ' dep-rec' : ''), 'aria-pressed': String((marcado || atual) === d),
          'data-acao': 'dep-marca', 'data-valor': d, 'data-foco': onde + '-dep-' + i,
        }, nota ? [h('span', { text: nome }), h('small', { text: nota })] : nome));
      });
      // quantidade ímpar em duas colunas: o último ocupa a linha toda, sem deixar um buraco ao lado
      const comuns = g.querySelectorAll('.dep-op:not(.dep-largo)');
      if (comuns.length % 2) comuns[comuns.length - 1].classList.add('dep-fim');
      // valor escrito direto na planilha, fora da lista: aparece, mas não se escolhe por aqui
      if (p.depto && S.deps.indexOf(p.depto) < 0) g.append(h('span', { class: 'dep-op fora', 'aria-pressed': 'true', text: p.depto }));
      if (!marcado) return g;
      // marcou: aparece o resumo, com o botão. Quem só quer congregar não vai para ninguém, e o atendimento termina ali
      const vai = destino(p, marcado);
      const nomeVai = comArtigo(vai).replace('/', '/\u200b');
      return h('div', null, [g, vai ? passoResumo(p, onde, 'dep-ir', vai === SECRETARIA ? 'A pessoa vai para a Secretaria, para se tornar membro.'
        : !ficaSec(p) ? '' : p.depto === SECRETARIA ? 'A pessoa vai para ' + nomeVai + ' e continua na Secretaria.' : 'A pessoa vai para ' + nomeVai + ' e também para a Secretaria.')
        : h('div', { class: 'passo-resumo' }, [
          h('button', { type: 'button', class: 'passar passar-cta', 'data-acao': 'dep-ir', 'data-foco': onde + '-dep-ir' }, [h('span', { text: 'Finalizar atendimento' }), icone('check')]),
          h('p', { class: 'proximo-dica enc-dica', text: 'A pessoa fica na AD Brás, sem ir para um departamento.' }),
        ])]);
    }
    const multi = !!q.multi;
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

  const valorPasso = (p, q) => (q.k === 'depto' && soCongrega(p) ? 'Só quer congregar' : q.k === 'aula' && foiDisc(p) ? 'Batizados' + (p.disc_resp ? ', com ' + p.disc_resp : '') : q.rot ? q.rot[p[q.k]] || '' : q.k === 'segue' && emOutro(p) && !doDisc(p) ? p.depto : p[q.k]);
  function iconePasso(p, q, agora) {
    if (agora) return iconeEtapa(etapa(p), 'p-ic agora');
    const v = q.rot ? p[q.k] : valorPasso(p, q);
    if (!v) return icone('circle-dashed', 'p-ic pend');
    if ((q.tipo === 'simnao' || q.tipo === 'encaminhar') && v === 'Não') return icone('circle-x', 'p-ic nao');
    if (v === SEM_RESP) return icone('clock', 'p-ic espera');
    return icone('circle-check', 'p-ic sim');
  }

  // encaminhar pede um breve resumo para quem vai receber. É a última pergunta, na própria ficha: aparece depois de marcar o
  // departamento, e o botão só libera com ele escrito
  const RESUMO_MAX = 600;
  const FALTA_RESUMO = 'Escreva o resumo antes de encaminhar.';
  const textoResumo = p => { const v = S.rascunhos[p.id + '|resumo']; const c = v === undefined && p.comentarios.find(x => x.resumo); return v !== undefined ? v : c ? c.texto : ''; };
  const temResumo = p => escrito(textoResumo(p));
  function campoResumo(p, onde) {
    const id = 'resumo-' + onde;
    const campo = h('textarea', { id, rows: '3', maxlength: String(RESUMO_MAX), 'data-resumo': '1', 'data-foco': id, 'aria-required': 'true', 'aria-describedby': id + '-dica', autocomplete: 'off', autocapitalize: 'sentences', enterkeyhint: 'enter' });
    campo.value = textoResumo(p);
    return h('div', { class: 'resumo-enc' }, [
      h('label', { class: 'proximo-pq', for: id, text: 'Resumo da pessoa (obrigatório)' }),
      h('div', { class: 'texto' }, campo),
      h('p', { class: 'resumo-dica', id: id + '-dica', text: 'Escreva um breve resumo do que o departamento precisa saber sobre a pessoa. (ninguém tem acesso ao que vocês conversaram)' }),
    ]);
  }
  function passoResumo(p, onde, acao, dica) {
    const trava = !temResumo(p);
    return h('div', { class: 'passo-resumo' }, [
      campoResumo(p, onde),
      h('button', { type: 'button', class: 'passar passar-cta', 'data-acao': acao, 'data-foco': onde + '-' + acao, 'data-trava': '1', 'aria-disabled': trava ? 'true' : null }, [h('span', { text: trava ? 'Escreva o resumo' : 'Encaminhar' }), icone('chevron-right')]),
      dica ? h('p', { class: 'proximo-dica enc-dica', text: dica }) : null,
    ]);
  }
  // escreveu (ou apagou) o resumo: libera (ou trava) o botão sem redesenhar a ficha, para não atrapalhar quem digita
  function liberarEnc(p) {
    const ok = temResumo(p);
    $('ficha').querySelectorAll('[data-trava]').forEach(b => {
      if (ok) b.removeAttribute('aria-disabled'); else b.setAttribute('aria-disabled', 'true');
      tx(b.querySelector('span'), ok ? 'Encaminhar' : 'Escreva o resumo');
    });
  }

  // o próximo passo no Discipulado: uma etapa de cada vez, com o caminho de volta e o de quem não vai continuar
  function passoDisc(p) {
    const e = etapaDisc(p);
    const ja = p.batizado === 'Sim';
    const [tit, dica, vai, rot, volta] = {
      iniciar: ['Iniciar discipulado', 'Chame a pessoa e combine as aulas. Quando ela começar, passe para a próxima aba.', 'Em aula', 'Passar para Em aula'],
      aula: ja ? ['Em aula', 'No cadastro, a pessoa já é batizada. Quando terminar as aulas, passe para Batizados.', BATIZADO, 'Passar para Batizados']
        : ['Em aula', 'Quando terminar as aulas, passe para a próxima aba.', 'Pronto para batizar', 'Passar para Pronto para batizar'],
      pronto: ['Pronto para batizar', 'Depois do batismo, passe para a próxima aba.', BATIZADO, 'Passar para Batizados', 'Em aula'],
      batizados: ['Finalizar o atendimento?', 'A pessoa fica em Batizados, como histórico, e volta ao DIM para ser encaminhada a um departamento.', '', 'Finalizar atendimento', ja ? 'Em aula' : 'Pronto para batizar'],
    }[e];
    return [
      h('h3', { class: 'proximo-q', text: tit }),
      h('p', { class: 'proximo-dica', text: dica }),
      h('button', { type: 'button', class: 'passar passar-cta', 'data-acao': vai ? 'disc-ir' : 'disc-fim', 'data-valor': vai || null, 'data-foco': 'disc-ir' }, [h('span', { text: rot }), icone(vai ? 'chevron-right' : 'check')]),
      h('div', { class: 'simnao disc-ops' + (volta && e !== 'batizados' ? '' : ' disc-um') }, [
        volta ? h('button', { type: 'button', class: 'op op-nao', 'data-acao': 'disc-ir', 'data-valor': volta, 'data-foco': 'disc-volta', text: 'Voltar para ' + volta }) : null,
        e === 'batizados' ? null : h('button', { type: 'button', class: 'op op-nao', 'data-acao': 'disc-nao', 'data-foco': 'disc-nao', text: 'Não\u00a0vai continuar' }),
      ]),
    ];
  }

  function montarFicha(p) {
    const frag = document.createDocumentFragment();
    frag.append(h('div', { class: 'ficha-barra' }, [
      h('span', { class: 'ficha-barra-nome', 'aria-hidden': 'true', text: p.nome }),
      h('button', { type: 'button', class: 'fechar', 'data-acao': 'fechar', 'data-foco': 'fechar', 'aria-label': 'Fechar a ficha' }, icone('x')),
    ]));
    const corpo = h('div', { class: 'ficha-corpo' });
    const ver = soVer(p); // só para visualizar: nenhum campo, nenhum botão que muda a ficha

    const prox = falta(p);
    const inicial = prox === 'boas' && !ver; // ainda sem boas-vindas: conversa e ligação ficam no próximo passo, não aqui em cima

    corpo.append(h('header', { class: 'pessoa-cab' }, [
      h('h2', { id: 'ficha-nome', tabindex: '-1', text: p.nome }),
      h('p', { class: 'pessoa-meta' }, tagsDepto(p).concat(h('span', { class: 'tag tag-origem', title: p.origem, text: p.etiqueta }))),
    ]));
    // os dados, um por linha: o que é à esquerda, o valor à direita. Editar fica junto do que ele corrige
    const dado = (rot, v, cor) => h('div', { class: 'pd' }, [h('dt', { text: rot }), h('dd', null, [
      cor >= 0 ? h('span', { class: 'sw dc' + cor, 'aria-hidden': 'true' }) : null, h('span', { text: v }),
    ])]);
    corpo.append(h('div', { class: 'g pessoa-dados' }, [
      h('dl', null, [
        dado('WhatsApp', p.whats || 'Sem número'),
        p.genero && !inicial ? dado('Homem ou mulher', p.genero) : null, // na etapa inicial, a escolha está logo abaixo
        p.decisao ? dado('Cadastro inicial', p.decisao, DECISOES.indexOf(p.decisao)) : null,
        p.quando ? dado(p.decisao === VISITA ? 'Visitou em' : p.decisao ? 'Decidiu em' : 'Preencheu em', dataBr(p.quando) + ' · ' + textoDias(p)) : null,
        eventoDe(p) ? dado('Evento', eventoDe(p)) : null,
        !daCasa(p) && p.adicionado ? dado('No sistema desde', dataBr(p.adicionado)) : null,
        daCasa(p) && desdeEm(p, fluxoDe(p)) ? dado(naSec(p) ? 'Na Secretaria desde' : naDisc(p) ? 'No Discipulado desde' : 'No departamento desde', dataBr(desdeEm(p, fluxoDe(p)))) : null,
      ]),
      ver ? null : h('button', { type: 'button', class: 'pd-editar', id: 'ficha-editar', 'data-acao': 'editar', 'data-foco': 'editar' }, [icone('user-pen'), h('span', { text: 'Editar dados' })]),
    ]));
    if (!p.naPlanilha) corpo.append(h('p', { class: 'pessoa-fora', text: 'Esta linha saiu da planilha. A cópia continua guardada no sistema.' }));
    if (p.editado) corpo.append(h('p', { class: 'pessoa-editado', text: textoEditado(p.editado) }));
    // a observação de quem preencheu duas vezes; os dados do outro cadastro ficam mais abaixo, com as respostas do formulário
    if (p.antes.length) {
      const a = p.antes[0];
      corpo.append(h('p', { class: 'pessoa-nota' }, [icone('copy'), h('span', null, [h('b', { text: notaAntes(p) }),
        h('span', { text: p.antes.length > 1 ? 'Os dados estão mais abaixo' : quandoAntes(a) + ' · ' + marcouAntes(a) })])]));
    }
    if (p.fone && !inicial) {
      corpo.append(h('div', { class: 'acoes' }, [
        h('a', { class: 'acao acao-wa', href: linkWhats(p), target: '_blank', rel: 'noopener noreferrer', 'data-foco': 'wa', 'data-contato': 'wa' }, [icone('whatsapp'), h('span', { text: 'Acessar Conversa' })]),
        h('a', { class: 'acao', href: 'tel:+55' + p.fone, 'data-foco': 'tel', 'data-contato': 'tel' }, [icone('phone'), h('span', { text: 'Ligar' })]),
      ]));
    }

    corpo.append(...blocoResumo(p, ver));

    // próximo passo: só a pergunta que falta, em destaque
    // uma pergunta e a resposta à direita; toque para mudar. fixo: só para ver
    const linhaPasso = (k, fixo) => {
      const q = passoDe(k);
      const agora = q.k === prox;
      const aberto = !agora && !fixo && S.editando === q.k;
      const v = valorPasso(p, q);
      const li = h('li', { class: 'passo', 'aria-busy': S.salvando[p.id + '|' + q.k] ? 'true' : null });
      li.append(h(fixo ? 'div' : 'button', fixo ? { class: 'passo-btn passo-fixo' } : {
        type: 'button', class: 'passo-btn', 'data-editar': q.k, 'data-foco': 'passo-' + q.k,
        'aria-expanded': agora ? null : String(aberto),
      }, [
        iconePasso(p, q, agora),
        h('span', { class: 'p-meio' }, [
          h('span', { class: 'p-txt', id: 'q-ed-' + q.k, text: typeof q.curto === 'function' ? q.curto(p) : q.curto }),
          h('span', { class: 'p-val' + (agora ? ' agora' : '') + (!agora && q.multi && v ? ' p-longo' : ''), text: agora ? 'Agora' : v || 'Sem resposta' }),
        ]),
        agora || fixo ? null : icone('chevron-right', 'chev'),
      ]));
      if (aberto) li.append(h('div', { class: 'passo-editor' }, controle(p, q, 'ed')));
      return li;
    };
    // no departamento, quem recebeu a pessoa abre a ficha; na Secretaria, quem atende
    if (daCasa(p) && respEm(p, fluxoDe(p)) && !(meuDisc() && foiDisc(p))) corpo.append(h('ol', { class: 'g passos g-recebeu' }, linhaPasso(naSec(p) ? 'sec_resp' : 'resp')));
    if (prox && ver && !voltou(p)) {
      corpo.append(h('section', { class: 'proximo so-ver', 'aria-label': 'Só para visualizar' }, [
        h('p', { class: 'proximo-rot' }, [icone('eye'), 'Só para visualizar']),
        h('h3', { class: 'proximo-q', text: (p.depto.indexOf('/') < 0 ? 'Com o departamento ' : 'A pessoa está com ') + p.depto }), // nome comprido não sobra sozinho na linha
        h('p', { class: 'proximo-dica', text: naSec(p) ? p.sec_resp ? 'Atendimento com ' + p.sec_resp : 'A Secretaria ainda não começou o atendimento.' : p.resp ? 'Atendimento com ' + p.resp : 'O departamento ainda não começou o atendimento.' }),
        respEm(p, fluxoDe(p)) || naDisc(p) ? h('p', { class: 'proximo-dica', text: 'Situação: ' + situacaoDep(p).toLowerCase() }) : null,
        emOutro(p) ? h('p', { class: 'proximo-dica', text: 'Na Secretaria: ' + SITUACAO_SEC[etapaSec(p)].toLowerCase() + (p.sec_resp ? ', com ' + p.sec_resp : '') }) : null,
        h('p', { class: 'proximo-dica', text: 'Daqui em diante, só o departamento ou um ADM muda esta ficha.' }),
      ]));
    } else if (prox === 'resp') {
      // acabou de chegar ao departamento: quem toca em iniciar (ou abre a conversa) fica anotado, sem digitar nada
      corpo.append(h('section', { class: 'proximo', 'aria-label': 'Próximo passo', 'aria-busy': S.salvando[p.id + '|resp'] ? 'true' : null }, [
        h('p', { class: 'proximo-rot' }, [iconeEtapa(etapa(p)), 'Próximo passo']),
        h('h3', { class: 'proximo-q', text: 'Integre ao Departamento' }),
        h('p', { class: 'proximo-dica', text: 'Chame a pessoa e comece o atendimento. O seu nome fica anotado na ficha.' }),
        h('button', { type: 'button', class: 'passar passar-cta', 'data-acao': 'dep-iniciar', 'data-foco': 'dep-iniciar' }, [h('span', { text: 'Iniciar atendimento' }), icone('chevron-right')]),
      ]));
    } else if (prox === 'aula') {
      corpo.append(h('section', { class: 'proximo', 'aria-label': 'Próximo passo', 'aria-busy': S.salvando[p.id + '|aula'] || S.salvando[p.id + '|integrado'] ? 'true' : null },
        [h('p', { class: 'proximo-rot' }, [iconeEtapa(etapa(p)), 'Próximo passo'])].concat(passoDisc(p))));
    } else if (prox === 'integrado') {
      const q = passoDe('integrado');
      corpo.append(h('section', { class: 'proximo', 'aria-label': 'Próximo passo', 'aria-busy': S.salvando[p.id + '|integrado'] ? 'true' : null }, [
        h('p', { class: 'proximo-rot' }, [iconeEtapa(etapa(p)), 'Próximo passo']),
        h('h3', { class: 'proximo-q', id: 'q-prox-integrado', text: q.q }),
        controle(p, q, 'prox'),
      ]));
    } else if (prox === 'retomar') {
      corpo.append(h('section', { class: 'proximo', 'aria-label': 'Próximo passo', 'aria-busy': S.salvando[p.id + '|integrado'] ? 'true' : null }, [
        h('p', { class: 'proximo-rot' }, [icone('clock'), 'Atendimento sem resposta']),
        h('h3', { class: 'proximo-q', text: quemE(p) + ' respondeu?' }),
        h('p', { class: 'proximo-dica', text: 'Se respondeu, volte ao atendimento. Até lá, a pessoa fica na aba Atendimento sem resposta.' }),
        h('button', { type: 'button', class: 'passar passar-cta', 'data-acao': 'dep-voltar', 'data-foco': 'dep-voltar' }, [h('span', { text: 'Voltar ao atendimento' }), icone('chevron-right')]),
      ]));
    } else if (prox) {
      const q = passoDe(prox);
      corpo.append(h('section', { class: 'proximo', 'aria-label': 'Próximo passo', 'aria-busy': S.salvando[p.id + '|' + q.k] || (q.k === 'segue' && S.salvando[p.id + '|depto']) ? 'true' : null }, [
        h('p', { class: 'proximo-rot' }, [iconeEtapa(etapa(p)), 'Próximo passo']),
      ].concat(prox === 'boas' ? etapaInicial(p, q) : [
        prox === 'depto' && p.quer === 'Sim' ? h('p', { class: 'vai-sec' }, [icone('clipboard-list'), h('span', { text: 'A pessoa será encaminhada para a Secretaria' })]) : null,
        h('h3', { class: 'proximo-q', id: 'q-prox-' + q.k, text: pergunta(p, q) }),
        prox === 'resposta' && p.resposta === 'Não' ? h('p', { class: 'proximo-dica', text: 'Ainda sem resposta. Vale tentar de novo pelo WhatsApp ou ligar.' }) : null,
        prox === 'membrada' && p.membrada ? h('p', { class: 'proximo-dica', text: 'Ainda não é membro. Quando for, toque em Sim.' }) : null,
        prox === 'quer' && p.decisao === QUER_SER ? h('p', { class: 'proximo-dica', text: 'No cadastro, a pessoa marcou que quer ser membro.' }) : null,
        voltou(p) ? h('p', { class: 'proximo-dica', text: doDisc(p) ? 'Veio do Discipulado, com o batismo concluído.' : 'Veio da Secretaria: já é membro.' }) : null,
        (prox === 'depto' || prox === 'segue') && formDe(p) && formDe(p).qual ? h('p', { class: 'proximo-dica', text: 'No formulário, a pessoa escolheu: ' + formDe(p).qual + '.' }) : null,
        controle(p, q, 'prox'),
      ])));
    } else {
      const nao = saiu(p);
      const daIgreja = p.fica === 'Não'; // disse à equipe geral, antes de ir para um departamento
      corpo.append(h('section', { class: 'proximo feito' + (nao ? ' nao' : '') }, [
        icone(nao ? 'circle-x' : 'circle-check'),
        h('div', null, daIgreja ? [
          h('b', { text: 'Não vai ficar na AD Brás' }), h('span', { text: p.motivo }),
          h('span', { text: 'Mora em ' + p.mora }), h('span', { text: 'Vai para ' + p.igreja }),
        ] : soCongrega(p) ? [
          h('b', { text: CONGREGA }), h('span', { text: 'Não vai entrar em um departamento' }),
        ] : naSec(p) ? [
          h('b', { text: 'Já é membro' }), p.sec_resp ? h('span', { text: 'Atendimento com ' + p.sec_resp }) : null,
          h('span', { text: textoMembro(p) + (emOutro(p) && p.deptoEm ? ', desde ' + dataBr(p.deptoEm) : '') }),
          emOutro(p) ? h('span', { text: 'No departamento: ' + andaDep(p) }) : null,
        ] : naDisc(p) ? [
          h('b', { text: nao ? 'Não continuou' : 'Discipulado concluído' }),
          respEm(p, 'disc') ? h('span', { text: 'Atendimento com ' + respEm(p, 'disc') }) : null,
          nao ? null : h('span', { text: textoBatizado(p) + (foiDisc(p) && p.depto && p.deptoEm ? ', desde ' + dataBr(p.deptoEm) : '') }),
          nao && p.opiniao ? h('span', { class: 'feito-pq', text: 'Por quê: ' + p.opiniao }) : null,
        ] : [
          h('b', { text: nao ? 'Não vai continuar' : 'Integrado' }),
          h('span', { text: (nao ? '' : 'Em ') + p.depto + (p.resp ? ', atendimento com ' + p.resp : '') }),
          p.opiniao ? h('span', { class: 'feito-pq', text: 'Por quê: ' + p.opiniao }) : null,
        ]),
      ]));
    }

    if (!prox && !ver && p.depto === DISCIPULADO && p.integrado && naDisc(p)) corpo.append(h('button', { type: 'button', class: 'passar feito-volta', 'data-acao': 'dep-voltar', 'data-foco': 'dep-voltar' }, [h('span', { text: 'Voltar ao atendimento' }), icone('rotate-ccw')]));

    // o que a própria pessoa respondeu no formulário do QR Code
    const linha = (rot, v) => h('div', { class: 'celula' }, h('span', { class: 'cel-txt' }, [h('small', { text: rot }), v]));
    const linhasForm = f => [
      f.vez ? linha('É a primeira vez na AD Brás?', f.vez) : null,
      f.aceitou ? linha('Já aceitou a Jesus?', f.aceitou) : null,
      f.igreja ? linha('De qual igreja é?', f.igreja) : null,
      linha('Quer participar de algum departamento?', f.dep || 'Não marcou'),
    ];
    if (p.form) corpo.append(h('h3', { class: 'g-rot', text: 'Respostas no formulário' }), h('div', { class: 'g g-form' }, linhasForm(p.form)));
    // os outros cadastros da mesma pessoa, com tudo o que ela preencheu neles
    const junta = S.geral && !ver;
    p.antes.forEach(a => corpo.append(h('h3', { class: 'g-rot', text: daEntrevista(a) ? 'No QR Code' : 'Na lista de decisões' }), h('div', { class: 'g g-form g-antes' }, [
      linha('Preencheu em', quandoAntes(a)), linha('Cadastro inicial', marcouAntes(a)),
      semAcento(a.nome) !== semAcento(p.nome) ? linha('Nome que escreveu', a.nome) : null,
    ].concat(a.form ? linhasForm(a.form) : [], [
      junta ? h('button', { type: 'button', class: 'celula acao-linha', 'data-acao': 'separar', 'data-outro': a.id, 'data-foco': 'separar-' + a.id }, [icone('arrow-right-left'), h('span', { class: 'cel-txt', text: 'Não é a mesma pessoa? Separar' })]) : null,
    ]))));
    if (junta) parecidos(p).forEach((q, i) => {
      if (!i) corpo.append(h('h3', { class: 'g-rot', text: 'Com o mesmo WhatsApp' }));
      corpo.append(h('div', { class: 'g g-form g-antes' }, [
        linha((daEntrevista(q) ? 'QR Code' : 'Decisões') + ' · ' + quandoAntes(q) + ' · ' + marcouAntes(q), q.nome),
        h('button', { type: 'button', class: 'celula acao-linha', 'data-acao': 'juntar', 'data-outro': q.id, 'data-foco': 'juntar-' + q.id }, [icone('copy'), h('span', { class: 'cel-txt', text: 'É a mesma pessoa? Juntar' })]),
      ]));
    });

    // atendimento: qualquer pessoa da equipe continua o atendimento (mesmo que seja de outra) ou repassa
    const minha = !!S.eu && p.atendente === S.eu;
    const fim = concluida(p);
    const possoAgir = !!S.eu && !fim && !ver;
    const g = h('div', { class: 'g' });
    g.append(h('div', { class: 'celula' }, [
      p.atendente
        ? h('span', { class: 'av' + (minha ? ' av-eu' : ''), 'aria-hidden': 'true', text: iniciais(p.atendente) })
        : h('span', { class: 'av ninguem', 'aria-hidden': 'true' }, icone('circle-user')),
      h('span', { class: 'cel-txt' + (p.atendente ? '' : ' ninguem') }, p.atendente
        ? [minha ? 'Você' : p.atendente, h('small', { text: fim || ver ? 'atendeu esta pessoa' : 'está atendendo' })]
        : fim ? ['Ninguém marcado', h('small', { text: 'A jornada terminou sem atendente anotado' })]
          : encaminhada(p) ? ['Ninguém marcado', h('small', { text: 'Agora quem cuida é o departamento' })]
          : ['Ninguém atendendo', h('small', { text: 'Esta pessoa ainda espera alguém da equipe' })]),
    ]));
    if (possoAgir && !minha) {
      g.append(h('button', { type: 'button', class: 'celula acao-linha', 'data-acao': 'assumir', 'data-foco': 'assumir' }, [
        icone('user-check'),
        h('span', { class: 'cel-txt', text: p.atendente ? 'Continuar o atendimento' : 'Iniciar o atendimento' }),
        icone('chevron-right', 'chev'),
      ]));
    }
    const outros = fim || ver ? [] : S.equipe.filter(n => n !== p.atendente && n !== S.eu);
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
    } else if (!fim && !ver && !S.equipe.length) {
      g.append(h('p', { class: 'celula cel-txt ninguem', text: S.admin ? 'Para marcar quem atende, cadastre a equipe no Painel, em Equipe e acessos.' : 'Ainda não há equipe cadastrada. Peça a um admin do DIM.' }));
    }
    const atendimento = [h('h3', { class: 'g-rot', text: 'Atendimento' }), g];

    const visivel = k => { const q = passoDe(k); return !q.se || q.se(p); };
    const grupo = (tit, ks) => { if (ks.length) corpo.append(h('h3', { class: 'g-rot', text: tit }), h('ol', { class: 'g passos' }, ks.map(k => linhaPasso(k, ver || k === 'aula' || (daCasa(p) && deptoMuda(p).indexOf(k) < 0))))); };
    // no departamento, tudo o que já foi respondido vem antes das observações. As duas respostas dele só entram aqui
    // depois de prontas, para poder mudar; até lá, estão no próximo passo
    if (daCasa(p)) {
      if (naSec(p)) grupo('Na Secretaria', ['membrada', 'segue'].filter(k => k !== prox && visivel(k) && valorPasso(p, passoDe(k))));
      else if (!prox || prox === 'retomar') grupo(naDisc(p) ? 'No Discipulado' : 'No departamento', PASSOS_DEPTO.filter(visivel));
      if (!naSec(p) && temSec(p)) grupo('Na Secretaria', ['sec_resp', 'membrada'].filter(k => p[k])); // o departamento só vê
      grupo('Respostas anteriores', ANTERIORES.filter(k => visivel(k) && !(k === 'depto' && naSec(p) && emOutro(p) && p.membrada === 'Sim')));
    }

    corpo.append(...blocoComentarios(p, ver));

    if (!daCasa(p)) {
      grupo('Jornada', PASSOS.map(q => q.k).filter(k => visivel(k) && (PASSOS_SEC.indexOf(k) < 0 || (k === 'segue' && !temSec(p)))));
      if (temSec(p)) grupo('Na Secretaria', PASSOS_SEC.filter(visivel));
    }
    // jornada: as perguntas do acompanhamento, com a resposta à direita. O atendimento fecha a ficha: tudo o mais vem antes
    if (atende() && !daCasa(p) && (p.atendente || !ver)) corpo.append(...atendimento);
    if (p.atualizado) corpo.append(h('p', { class: 'ficha-rodape', text: 'Última mudança: ' + p.atualizado }));
    // apagar fica por último, longe do resto, e só para admin (vai para a lixeira)
    if (S.admin) {
      corpo.append(h('div', { class: 'g g-apagar' }, h('button', {
        type: 'button', class: 'celula acao-linha perigo', id: 'ficha-apagar', 'data-acao': 'apagar', 'data-foco': 'apagar',
      }, [icone('trash-2'), h('span', { class: 'cel-txt', text: 'Apagar ficha' })])));
    }
    frag.append(corpo);
    return frag;
  }

  /* ---------------- comentários ---------------- */

  const dataHoraCurta = ms => { const d = diasDesde(ms); return (d === 0 ? 'hoje' : d === 1 ? 'ontem' : dataBr(ms)) + ', às ' + horaMin(ms); };
  const rascunho = (p, k, padrao) => { const v = S.rascunhos[p.id + '|' + k]; return v === undefined ? padrao : v; };
  const podeSalvarCom = (valor, c) => { const v = limparLongo(valor, COMENTARIO_MAX); return !!v && !(c && v === c.texto); };
  // k: 'novo' ou o comentário que está sendo editado. O que foi digitado fica guardado até salvar, mesmo que a ficha feche
  function campoComentario(p, c) {
    const k = c ? c.id : 'novo';
    const campo = h('textarea', {
      rows: '3', maxlength: String(COMENTARIO_MAX), placeholder: c ? null : 'Escreva um comentário', 'data-coment': k, 'data-foco': 'com-' + k,
      'aria-label': c ? 'Editar o comentário' : 'Novo comentário', 'aria-describedby': c ? null : 'com-dica', autocomplete: 'off', autocapitalize: 'sentences', enterkeyhint: 'enter',
    });
    campo.value = rascunho(p, k, c ? c.texto : '');
    const ocupado = !!S.salvando[p.id + '|com|' + k];
    return h('div', { class: 'texto obs', 'aria-busy': ocupado ? 'true' : null }, [campo, h('div', { class: 'obs-pe' }, [
      c ? h('button', { type: 'button', class: 'com-acao com-cancelar', 'data-acao': 'com-cancelar', 'data-com': k, 'data-foco': 'com-cancelar', text: 'Cancelar' })
        : h('p', { class: 'obs-dica', id: 'com-dica', text: 'O DIM e o departamento da pessoa veem. Enter pula linha.' }),
      h('button', { type: 'button', class: 'btn-salvar', 'data-acao': 'com-salvar', 'data-com': k, 'data-foco': 'com-salvar-' + k, disabled: ocupado || !podeSalvarCom(campo.value, c), text: ocupado ? 'Salvando' : 'Salvar' }),
    ])]);
  }
  // edita quem escreveu; apaga quem escreveu ou um ADM
  function itemComentario(p, c, ver) {
    const meu = !!S.eu && c.por === S.eu;
    const editando = !ver && meu && S.comAberto === c.id;
    const oQue = c.resumo ? 'resumo' : 'comentário';
    const acao = (a, txt) => h('button', { type: 'button', class: 'com-acao', 'data-acao': a, 'data-com': c.id, 'data-foco': a + '-' + c.id, 'aria-label': txt + (meu ? ' o seu ' + oQue : ' o ' + oQue + (c.por ? ' de ' + c.por : '')), text: txt });
    const quando = (c.quando ? dataHoraCurta(c.quando) : 'Sem data') + (c.editado ? ' · editado' : '');
    return h('li', { class: 'com', 'aria-busy': S.salvando[p.id + '|com|' + c.id] ? 'true' : null }, [
      h('span', { class: 'av av-com' + (meu ? ' av-eu' : ''), 'aria-hidden': 'true' }, c.por ? iniciais(c.por) : icone('circle-user')),
      h('div', { class: 'com-meio' }, [
        h('p', { class: 'com-cab' }, [h('b', { text: c.por || 'Sem nome anotado' }), h('span', { text: quando })]),
        c.resumo ? h('p', { class: 'com-para', text: 'Resumo para ' + comArtigo(c.resumo) }) : null,
        editando ? campoComentario(p, c) : h('p', { class: 'com-txt', text: c.texto }),
        ver || editando || !(meu || S.admin) ? null : h('div', { class: 'com-acoes' }, [meu ? acao('com-editar', 'Editar') : null, acao('com-apagar', 'Apagar')]),
      ]),
    ]);
  }
  // o resumo que quem encaminhou escreveu para o departamento em que a pessoa está: fica no alto da ficha
  const resumoDe = p => (p.depto && p.comentarios.find(c => c.resumo === p.depto)) || null;
  function blocoResumo(p, ver) {
    const c = resumoDe(p);
    return c ? [h('h3', { class: 'g-rot', text: 'Resumo da pessoa' }), h('ul', { class: 'coms coms-resumo' }, itemComentario(p, c, ver))] : [];
  }
  // escreve em cima e o que foi salvo aparece embaixo, do mais novo para o mais antigo
  function blocoComentarios(p, ver) {
    const r = resumoDe(p);
    const L = p.comentarios.filter(c => c !== r);
    if (ver && !L.length) return [];
    return [
      h('h3', { class: 'g-rot', text: 'Comentários' + (L.length ? ' (' + L.length + ')' : '') }),
      ver ? null : campoComentario(p, null),
      !L.length ? null : h('ul', { class: 'coms' }, L.map(c => itemComentario(p, c, ver))),
    ].filter(Boolean);
  }
  // o mesmo texto mandado de novo depois de uma falha de conexão leva o mesmo número: o servidor guarda uma vez só
  let ultimoNovo = { chave: '', cid: '' };
  function numeroDoNovo(id, texto) {
    const chave = id + '|' + texto;
    if (ultimoNovo.chave !== chave) ultimoNovo = { chave, cid: Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('') };
    return ultimoNovo.cid;
  }
  function comentar(p, faz, k, texto) {
    const id = p.id;
    const chave = id + '|com|' + k;
    if (S.salvando[chave]) return;
    S.salvando[chave] = 1;
    S.pendentes++;
    renderFicha();
    S.fila = S.fila.then(async () => {
      try {
        const cid = faz === 'novo' ? numeroDoNovo(id, texto) : k;
        const r = await api({ acao: 'comentario', token: S.token, id, faz, cid, texto: texto || '' });
        if (r.ok && r.pessoa) {
          S.gravou++;
          receber(r.pessoa, id);
          if (faz === 'novo' || faz === 'editar') { delete S.rascunhos[id + '|' + k]; delete S.rascunhos[r.pessoa.id + '|' + k]; ultimoNovo = { chave: '', cid: '' }; if (S.comAberto === k) S.comAberto = ''; }
          if (faz === 'apagar') aviso('Comentário apagado', 'Desfazer', () => { const q = achar(r.pessoa.id); if (q) comentar(q, 'voltar', k); });
          else aviso(faz === 'voltar' ? 'O comentário voltou' : 'Comentário salvo');
        } else {
          if (r.erro === 'conflito' && r.pessoa) trocar(r.pessoa);
          if (r.erro === 'sumiu') { S.pessoas = S.pessoas.filter(x => x.id !== id); S.levou = { id, msg: msgDe(r, 'Esta pessoa não está mais na lista.') }; }
          aviso(msgDe(r, 'Não deu para salvar. Tente de novo.'), null, null, 5000);
        }
      } catch (e) {
        if (!e.sessao) { S.offline = true; aviso('Sem conexão: nada foi salvo. Tente de novo.', null, null, 5000); }
      } finally {
        S.pendentes--;
        delete S.salvando[chave];
        render();
        if (!S.pendentes && S.recarregarDepois) { S.recarregarDepois = false; recarregar(false); }
      }
    });
  }

  // "21/12/2026 14:03 · Mateus Vieira" vira "Dados corrigidos em 21/12/2026 por Mateus Vieira"
  function textoEditado(t) {
    const i = t.indexOf(' · ');
    return i > 0 ? 'Dados corrigidos em ' + t.slice(0, 10) + ' por ' + t.slice(i + 3) : 'Dados corrigidos no sistema';
  }

  // corrige nome, WhatsApp e decisão. Vale para toda a equipe; a planilha continua como está
  function editarDados(p) {
    const c = p.cru;
    const fixaDecisao = ehSecretaria() && !daCasa(p); // é a decisão que põe a pessoa na lista da Secretaria: ela não muda
    const ops = DECISOES.slice();
    if (c.decisao && ops.indexOf(c.decisao) < 0) ops.push(c.decisao);
    dialogo({
      ic: 'user-pen', tit: 'Editar dados', txt: 'A correção vale para toda a equipe. A planilha de decisões continua como está.',
      sim: 'Salvar', volta: 'ficha-editar',
      campos: [
        { k: 'nome', rot: 'Nome e sobrenome', tipo: 'text', valor: c.nome, max: 80 },
        { k: 'whats', rot: 'WhatsApp', tipo: 'text', valor: c.whats, max: 20, modo: 'tel', cap: 'off', mascara: 'fone', dica: '(11) 91234-5678' },
        { k: 'genero', rot: 'Homem ou mulher', tipo: 'escolha', valor: p.genero, opcoes: GENEROS.map(v => ({ v, t: v })) },
        fixaDecisao ? null : { k: 'decisao', rot: 'Decisão', tipo: 'escolha', valor: c.decisao, opcoes: ops.map(v => ({ v, t: DECISAO_CURTA[v] || v })) },
      ].filter(Boolean),
      validar: v => {
        if (fixaDecisao) v[3] = c.decisao;
        const nome = limpar(v[0], 80);
        if (nome !== c.nome && (nome.split(' ').length < 2 || !/\p{L}/u.test(nome))) return ['Escreva o nome e o sobrenome.', 'nome'];
        if (v[1] !== c.whats && v[1]) {
          let d = digitos(v[1]);
          if (d.length > 11 && d.indexOf('55') === 0) d = d.slice(2);
          if (!/^[1-9][1-9]\d{8,9}$/.test(d)) return ['Confira o WhatsApp: DDD e número, como (11) 91234-5678.', 'whats'];
        }
        if (!v[3] && c.decisao && !fixaDecisao) return ['Escolha a decisão.', 'decisao'];
        if (nome === c.nome && v[1] === c.whats && v[3] === c.decisao && (!v[2] || v[2] === p.genero)) return ['Nenhum dado mudou. Corrija o que precisar ou toque em Cancelar.', 'nome'];
        return '';
      },
      acao: async v => {
        const nome = limpar(v[0], 80);
        const antes = achar(p.id) || p;
        let r = { ok: true, pessoa: antes };
        if (v[2] && v[2] !== antes.genero) { // fica no acompanhamento, não nos dados que vieram da planilha
          r = await api({ acao: 'salvar', token: S.token, id: p.id, campo: 'genero', de: antes.genero, para: v[2] });
          if (r.ok && r.pessoa) trocar(r.pessoa);
        }
        if (r.ok && (nome !== c.nome || v[1] !== c.whats || v[3] !== c.decisao)) {
          r = await api({ acao: 'editar', token: S.token, id: p.id, de: c, para: { nome, whats: v[1], nasc: c.nasc, decisao: v[3] } });
        }
        if (r.ok && r.pessoa) { if (r.pessoa !== antes) trocar(r.pessoa); return r; }
        // alguém mudou antes: mostra como ficou, e a pessoa edita de novo em cima do certo
        if (r.erro === 'conflito' && r.pessoa) { trocar(r.pessoa); render(); aviso(msgDe(r, 'Alguém da equipe mudou isto agora.')); return null; }
        if (r.erro === 'sumiu') { aviso(msgDe(r, 'Esta pessoa não está mais na lista.')); recarregar(false); return null; }
        return r;
      },
      feito: () => { render(); aviso('Dados salvos'); focarDepois('ficha-editar'); },
    });
  }

  // um card só, ou dois de novo. Nada é apagado: o servidor só liga ou desliga um cadastro do outro
  function juntarCards(p, q) {
    if (!q) return;
    dialogo({
      ic: 'users', tit: 'É a mesma pessoa?', txt: p.nome + ' e ' + q.nome + ' viram um card só, com os dados dos dois cadastros. Fica a decisão mais importante. Nada é apagado, e dá para separar depois.',
      sim: 'Juntar', volta: 'ficha-nome',
      acao: async () => {
        const r = await api({ acao: 'juntar', token: S.token, id: p.id, outro: q.id });
        if (r.erro === 'sumiu') { aviso(msgDe(r, 'A lista foi atualizada.')); recarregar(false); return null; }
        if (r.ok && r.pessoa) ficarCom(r.pessoa, r.saiu);
        return r;
      },
      feito: () => { render(); aviso('Agora é um card só'); recarregar(false); },
    });
  }
  function separarCard(p, a) {
    if (!a) return;
    dialogo({
      ic: 'arrow-right-left', tit: 'Separar os dois cadastros?', txt: 'O cadastro de ' + a.nome + ' volta para a lista com o próprio card. Nada é apagado.',
      sim: 'Separar', volta: 'ficha-nome',
      acao: async () => {
        const r = await api({ acao: 'separar', token: S.token, id: a.id });
        if (r.erro === 'sumiu') { aviso(msgDe(r, 'A lista foi atualizada.')); recarregar(false); return null; }
        if (r.ok && r.pessoa) { trocar(r.pessoa); if (r.outra) trocar(r.outra); }
        return r;
      },
      feito: () => { render(); aviso('Agora são dois cards'); recarregar(false); },
    });
  }
  // o card que ficou no lugar do que saiu: a ficha aberta passa para ele
  // o comentário que estava sendo escrito vai junto para o card que ficou
  function levarRascunho(de, para) {
    const v = S.rascunhos[de + '|novo'];
    if (v === undefined) return;
    if (!S.rascunhos[para + '|novo']) S.rascunhos[para + '|novo'] = v;
    delete S.rascunhos[de + '|novo'];
  }
  function ficarCom(pessoa, saiu) {
    trocar(pessoa);
    if (!saiu || saiu === pessoa.id) return;
    S.pessoas = S.pessoas.filter(x => x.id !== saiu);
    levarRascunho(saiu, pessoa.id);
    if (S.aberta === saiu) S.aberta = pessoa.id;
  }

  // a resposta de uma gravação. O que foi respondido logo depois ainda está na fila: ela não pode apagar isso da tela
  function receber(pessoa, id) {
    ficarCom(pessoa, id);
    const q = achar(pessoa.id);
    S.esperando.forEach(x => { if (q && x.id === id) q[x.campo] = x.para; });
  }

  // apagar = mandar para a lixeira (só admin, com a própria senha); dá para desfazer na hora
  function apagarFicha(p) {
    const id = p.id;
    dialogo({
      ic: 'trash-2', tit: 'Apagar a ficha de ' + primeiroNome(p.nome) + '?',
      txt: 'A ficha sai da lista de toda a equipe e vai para a lixeira, no Painel, em Equipe e acessos. De lá, um admin pode restaurar. Para confirmar, digite a sua senha.',
      sim: 'Apagar ficha', perigo: true, volta: 'ficha-apagar',
      campos: [{ rot: 'Sua senha', auto: 'current-password' }],
      validar: v => (!v[0] ? 'Digite a sua senha.' : ''),
      acao: async v => {
        const r = await api({ acao: 'apagar', token: S.token, id, senha: v[0] });
        if (r.erro === 'sumiu') { aviso(msgDe(r, 'Esta ficha já não está na lista.')); recarregar(false); return null; }
        return r;
      },
      feito: () => {
        // fecha a ficha antes de tirar a pessoa da lista (o voltar do navegador não fecha nada depois)
        const comHistorico = !!(history.state && history.state.ficha);
        if (S.aberta === id) { fecharFicha(); if (comHistorico) history.back(); }
        S.pessoas = S.pessoas.filter(x => x.id !== id);
        if (S.eq) S.eq = null; // a lixeira do painel carrega de novo
        render();
        aviso('Ficha apagada. Ela fica na lixeira do Painel.', 'Desfazer', () => restaurarFicha(id), 8000);
        recarregar(false);
      },
    });
  }

  async function restaurarFicha(id, nome) {
    let r = null;
    try { r = await api({ acao: 'restaurar', token: S.token, id }); } catch (e) { if (!e.sessao) aviso('Sem conexão. Confira a internet e tente de novo.'); return; }
    if (!r.ok) { aviso(msgDe(r, 'Não deu para restaurar agora. Tente de novo.')); return; }
    if (Array.isArray(r.membros)) S.eq = lerEquipe(r);
    if (S.aba === 'painel' && S.modo === 'equipe') renderEquipe();
    await recarregar(false);
    aviso(nome ? 'A ficha de ' + primeiroNome(nome) + ' voltou para a lista' : 'A ficha voltou para a lista');
  }

  function renderFicha() {
    const f = $('ficha');
    if (!S.aberta) return;
    let p = achar(S.aberta);
    if (!p) { // chegou outro cadastro da mesma pessoa: a ficha continua aberta, no card que ficou
      p = S.pessoas.find(x => x.antes.some(a => a.id === S.aberta));
      if (p) { levarRascunho(S.aberta, p.id); S.aberta = p.id; aviso('Esta pessoa preencheu de novo. Agora é um card só.', null, null, 5000); }
    }
    if (!p) {
      const msg = S.levou && S.levou.id === S.aberta ? S.levou.msg : 'Esta pessoa não está mais na lista.';
      if (msg) aviso(msg, null, null, 5000);
      S.levou = null;
      pedirFechar();
      return;
    }
    // guarda o que está sendo digitado e onde estava o foco
    const ativo = f.contains(document.activeElement) ? document.activeElement : null;
    const foco = ativo && ativo.dataset ? ativo.dataset.foco : '';
    const texto = ativo && ativo.dataset && (ativo.dataset.texto || ativo.dataset.coment || ativo.dataset.resumo)
      ? { valor: ativo.value, ini: ativo.selectionStart, fim: ativo.selectionEnd } : null;
    const antes = f.querySelector('.ficha-caixa');
    const rolagem = antes ? antes.scrollTop : 0;
    const caixa = h('div', { class: 'ficha-caixa' + (rolagem > 120 ? ' rolou' : '') }, montarFicha(p));
    f.replaceChildren(caixa);
    caixa.scrollTop = rolagem;
    descer();
    f.querySelectorAll('[data-texto]').forEach(atualizarSujo);
    if (foco) {
      const alvo = f.querySelector('[data-foco="' + CSS.escape(foco) + '"]');
      if (alvo) {
        if (texto && alvo.dataset.texto) { alvo.value = texto.valor; atualizarSujo(alvo); } // o comentário já volta com o rascunho
        alvo.focus({ preventScroll: true });
        if (texto) { try { alvo.setSelectionRange(texto.ini, texto.fim); } catch (e) { /* sem seleção */ } }
      }
    }
  }

  // depois de marcar homem ou mulher, a ficha desce até o botão de passar de etapa (se a pessoa rolar por conta própria, para)
  function descer() {
    const fim = S.desce && S.desce.id === S.aberta && Date.now() < S.desce.ate && $('ficha').querySelector('.boas-fim');
    if (fim) fim.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth', block: 'nearest' });
  }
  ['wheel', 'touchmove', 'keydown'].forEach(ev => document.addEventListener(ev, () => { S.desce = null; }, { passive: true }));

  function abrirFicha(id) {
    if (!achar(id)) return;
    fecharMenu();
    const trocando = !!S.aberta;
    S.aberta = id;
    S.editando = '';
    S.comAberto = '';
    S.enc = null;
    S.dest = null;
    const f = $('ficha');
    f.replaceChildren(); // a ficha nova abre do começo
    render();
    f.classList.add('aberta');
    f.setAttribute('role', 'dialog');
    f.setAttribute('aria-modal', 'true');
    document.body.classList.add('travado');
    document.body.dataset.ficha = 'aberta';
    if (!trocando) { try { history.pushState({ ficha: id }, ''); } catch (e) { /* sem histórico */ } }
    setTimeout(() => { const t = $('ficha-nome'); if (t) t.focus({ preventScroll: true }); }, 60);
  }

  function pedirFechar() {
    if (history.state && history.state.ficha) history.back(); // o voltar do navegador e do celular também fecha
    else fecharFicha();
  }

  function fecharFicha(semAnimacao) {
    if (!S.aberta) return;
    // texto digitado e não salvo é salvo antes de fechar
    const a = document.activeElement;
    if (a && a.dataset && a.dataset.texto && $('ficha').contains(a)) salvarTexto(a);
    const origem = S.aberta;
    const falta1 = S.pendentes ? '' : limparLongo(S.rascunhos[origem + '|novo'] || '', COMENTARIO_MAX);
    S.aberta = '';
    S.editando = '';
    S.comAberto = '';
    S.enc = null;
    S.dest = null;
    if (falta1 && achar(origem) && document.body.dataset.tela === 'app') aviso('Falta salvar o comentário. Ele continua na ficha.', 'Abrir', () => abrirFicha(origem), 6000);
    const f = $('ficha');
    f.classList.remove('aberta');
    f.removeAttribute('role');
    f.removeAttribute('aria-modal');
    document.body.classList.remove('travado');
    delete document.body.dataset.ficha;
    setTimeout(() => { if (!S.aberta) f.replaceChildren(); }, semAnimacao ? 0 : 240);
    if (document.body.dataset.tela === 'app') {
      const volta = document.querySelector('.kc[data-id="' + CSS.escape(origem) + '"]');
      if (volta) volta.focus({ preventScroll: true });
    }
  }

  // passou de celular para computador (ou o contrário): a ficha é pop-up nos dois, só redesenha
  function ajustarLargura() { render(); }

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

  const textoLimpo = c => c.dataset.longo ? limparLongo(c.value, COMENTARIO_MAX) : limpar(c.value, c.maxLength > 0 ? c.maxLength : 400);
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
    if (v !== (campo.dataset.longo ? limparLongo(p[k]) : p[k])) responder(p, k, v);
    else atualizarSujo(campo);
  }

  /* ---------------- salvar ---------------- */

  // resposta de uma pergunta da jornada: se ninguém atende a pessoa, quem respondeu passa a atender
  const livreParaMim = p => atende() && !p.atendente && !encaminhada(p) && !!S.eu && S.equipe.indexOf(S.eu) >= 0;
  function responder(p, campo, para, extra) {
    // (quem já está com um departamento é cuidado por lá)
    const assumir = !!para && livreParaMim(p);
    // escolher o departamento encerra o atendimento: quem atendeu é anotado antes, e o Desfazer é o da escolha
    if (assumir && campo === 'depto') { salvar(p, 'atendente', S.eu); salvar(p, campo, para, false, undefined, extra); return; }
    salvar(p, campo, para, false, undefined, extra);
    if (assumir) salvar(p, 'atendente', S.eu, false, 'Salvo. Agora você atende ' + primeiroNome(p.nome));
  }

  // extra: o que vai junto no mesmo pedido (o resumo de quem encaminha ou o porquê de quem não vai continuar). Devolve true (salvou), false (não) ou null (sem conexão)
  function salvar(p, campo, para, desfazendo, msgOk, extra) {
    const de = p[campo];
    if (de === para) return Promise.resolve(true);
    const id = p.id;
    let certo = false;
    const chave = id + '|' + campo;
    const recomeca = campo === 'depto' && !!de && !!p.resp; // mudou de departamento: quem recebeu e a integração eram do outro
    const tambem = campo === 'depto' && de === SECRETARIA && !!para && ficaSec(p); // continua na Secretaria
    const nosDois = campo === 'depto' && !de && !!para && para !== SECRETARIA && p.quer === 'Sim'; // vai para o departamento e para a Secretaria
    const vaiSec = campo === 'quer' && para === 'Sim' && !!p.depto && !temSec(p); // já está em um departamento, e agora também com a Secretaria
    const veioDisc = campo === 'depto' && !!para && de === DISCIPULADO && voltou(p); // terminou o Discipulado, e o DIM encaminhou
    p[campo] = para; // a tela já mostra a mudança; se não salvar, volta
    if (S.editando === campo) S.editando = '';
    S.pendentes++;
    S.salvando[chave] = (S.salvando[chave] || 0) + 1;
    const pedido = { id, campo, para };
    S.esperando.push(pedido);
    render();
    S.fila = S.fila.then(async () => {
      try {
        const r = await api(Object.assign({ acao: 'salvar', token: S.token, id: id, campo: campo, de: de, para: para }, extra)).finally(() => { S.esperando = S.esperando.filter(x => x !== pedido); });
        if (r.ok) {
          certo = true;
          S.gravou++;
          if (extra && extra.resumo) { delete S.rascunhos[id + '|resumo']; ultimoNovo = { chave: '', cid: '' }; }
          if (r.foi === true) tirar(id); // repassou o atendimento: o card agora é de outra pessoa
          else if (r.pessoa) receber(r.pessoa, id);
          if (r.foi === true) aviso(msgOk || 'Salvo', null, null, 5000);
          else if (desfazendo) aviso('Mudança desfeita');
          else if (veioDisc) aviso('Salvo. A pessoa foi para ' + comArtigo(para), 'Desfazer', () => { const q = achar(id); if (q && q.depto === para) salvar(q, 'depto', '', true); });
          else if (tambem && soAtende()) aviso('Salvo. A pessoa está também em ' + para, null, null, 5000); // dali em diante, só o departamento ou um ADM muda
          else if (recomeca) aviso(!para ? 'Salvo. A pessoa saiu do departamento' : para === SECRETARIA ? 'Salvo. Agora a pessoa está com a Secretaria' : 'Salvo. Em ' + para + ', a integração começa do zero', null, null, 6000);
          else if (msgOk !== false) aviso(msgOk || (tambem ? 'Salvo. A pessoa está também em ' + para : nosDois ? 'Salvo. A pessoa foi para ' + comArtigo(para) + ' e para a Secretaria' : vaiSec ? 'Salvo. A pessoa está também na Secretaria' : 'Salvo'), 'Desfazer', () => { const q = achar(id); if (q && q[campo] === para) salvar(q, campo, de, true); });
        } else if (r.erro === 'conflito' && r.pessoa) {
          trocar(r.pessoa);
          const outro = campo === 'atendente' && para === S.eu && typeof r.pessoa.atendente === 'string' && r.pessoa.atendente !== S.eu ? r.pessoa.atendente : '';
          if (outro) jaEmAtendimento(outro, id);
          else aviso(msgDe(r, 'Alguém mudou isto agora. Veja como ficou.'), null, null, 5000);
        } else if (r.erro === 'sumiu') {
          S.pessoas = S.pessoas.filter(x => x.id !== id);
          const com = campo === 'atendente' && para === S.eu && typeof r.com === 'string' ? r.com : '';
          S.levou = { id, msg: com ? '' : msgDe(r, 'Esta pessoa não está mais na lista.') };
          if (com) jaEmAtendimento(com, id); // tentou assumir, e alguém assumiu antes
          else aviso(S.levou.msg, null, null, 5000);
        } else {
          const q = achar(id);
          if (q && q[campo] === para) q[campo] = de;
          aviso(msgDe(r, 'Não deu para salvar. Tente de novo.'), null, null, 5000);
        }
      } catch (e) {
        certo = null;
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
    return S.fila.then(() => certo);
  }
  // a pessoa saiu da lista deste aparelho: fecha a ficha dela antes (o voltar do navegador não fecha nada depois)
  function tirar(id) {
    const comHistorico = !!(history.state && history.state.ficha);
    if (S.aberta === id) { fecharFicha(); if (comHistorico) history.back(); }
    S.pessoas = S.pessoas.filter(x => x.id !== id);
  }
  // no Atendimento, quem repassa deixa de ver a pessoa: confirma antes
  function repassar(p, nome) {
    const id = p.id;
    dialogo({
      ic: 'arrow-right-left', tit: 'Repassar ' + primeiroNome(p.nome) + ' para ' + nome + '?', txt: 'O card sai da sua lista e passa para a lista de ' + nome + '.',
      sim: 'Repassar', volta: 'ficha-nome', acao: async () => ({ ok: true }),
      feito: () => { const q = achar(id); if (q) salvar(q, 'atendente', nome, false, 'Repassado para ' + curto(nome)); },
    });
  }

  /* ---------------- falar com a pessoa ---------------- */

  // antes de abrir a conversa ou a ligação, confere se a pessoa continua como está na tela. Quem ainda não tem ninguém já fica com
  // quem tocou: se dois tocarem juntos, o servidor só deixa um, e o outro é avisado antes de mandar a mensagem
  const LISTA_FRESCA = 8000;
  const retrato = p => ['atendente', 'boas', 'resposta', 'fica', 'depto', 'resp', 'integrado', 'aula', 'quer', 'sec_resp', 'membrada'].map(k => p[k]).join('|');
  let liberado = { id: '', ate: 0 };
  // ainda no atendimento geral, com outra pessoa da equipe (quem já foi para um departamento é cuidado por lá)
  const comOutro = p => atende() && !!p.atendente && p.atendente !== S.eu && !encaminhada(p) && !concluida(p);
  // no lugar de abrir a conversa. A Secretaria pode seguir para os assuntos dela; o ADM, enviar mesmo assim
  function jaEmAtendimento(nome, id, url) {
    const link = url || (S.contato && S.contato.id === id ? S.contato.url : '');
    const abre = link && (S.admin ? (link.indexOf('tel:') === 0 ? 'Ligar' : 'Enviar mensagem') + ' mesmo assim' : ehSecretaria() ? 'Iniciar assuntos da Secretaria' : '');
    dialogo({
      ic: 'circle-user', cor: 'aviso', tit: 'Esta pessoa já está em atendimento com ' + nome, so: !abre, nao: 'Voltar', sim: abre || 'Entendi', volta: 'ficha-nome',
      txt: abre && !S.admin ? 'Para a pessoa não receber mensagem repetida, fale só do que é da Secretaria.' : 'Para a pessoa não receber mensagem repetida, a conversa continua com ' + nome + '.',
      acao: async () => ({ ok: true }), feito: () => { if (abre) abrirFora(link, id); },
    });
  }
  function abrirFora(url, id) {
    if (url.indexOf('tel:') === 0) { location.href = url; return true; }
    const w = window.open(url, '_blank');
    if (!w) { liberado = { id, ate: Date.now() + 20000 }; aviso('Toque de novo para abrir a conversa.', null, null, 6000); return false; }
    try { w.opener = null; } catch (x) { /* a conversa não alcança esta página */ }
    return true;
  }
  function contato(e, a, p) {
    const id = p.id;
    if (liberado.id === id && Date.now() < liberado.ate) { liberado.id = ''; return; } // segundo toque: já foi avisado
    if (comOutro(p)) { e.preventDefault(); jaEmAtendimento(p.atendente, id, a.href); return; }
    const pega = livreParaMim(p) && !concluida(p);
    const pegaDep = !pega && !S.geral && daCasa(p) && (falta(p) === 'resp' || (falta(p) === 'aula' && !p.resp)) && !!S.eu; // no departamento, falar com a pessoa inicia o atendimento
    if (!pega && !pegaDep && !S.pendentes && (Date.now() - S.ultima < LISTA_FRESCA || (atende() && p.atendente === S.eu))) return; // está em dia: o link abre sozinho
    e.preventDefault();
    if (S.contato) return;
    const url = a.href;
    S.contato = { id, url };
    a.setAttribute('aria-busy', 'true');
    const era = retrato(Object.assign({}, p, pega ? { atendente: S.eu } : pegaDep ? { resp: S.eu } : null));
    const libera = (txt) => { liberado = { id, ate: Date.now() + 20000 }; aviso(txt, null, null, 6000); };
    (pega ? salvar(p, 'atendente', S.eu, false, false) : pegaDep ? salvar(p, 'resp', S.eu, false, false) : S.fila.then(() => recarregar(false, true).then(ok => ok || null))).then(certo => {
      const q = achar(id);
      if (certo === false || !q) return; // quem assumiu antes já apareceu no pop-up
      if (certo === null) { libera('Não deu para conferir agora. Toque de novo para seguir mesmo assim.'); return; }
      if (comOutro(q)) { jaEmAtendimento(q.atendente, id, url); return; }
      if (retrato(q) !== era) { libera('Esta ficha acabou de mudar. Confira antes de falar com a pessoa.'); return; }
      if (abrirFora(url, id) && pega) aviso('Agora você atende ' + primeiroNome(q.nome), 'Desfazer', () => { const z = achar(id); if (z && z.atendente === S.eu) salvar(z, 'atendente', '', true); });
    }).finally(() => { S.contato = null; if (a.isConnected) a.removeAttribute('aria-busy'); });
  }

  /* ---------------- encaminhar para um departamento ---------------- */

  // parou de responder: só vai para a aba depois de confirmar os 7 dias e as outras mensagens
  function semResposta(p) {
    const id = p.id;
    dialogo({
      ic: 'clock', cor: 'aviso', tit: 'Enviar para Atendimento sem resposta?', txt: 'Envie apenas se já passaram 7 dias desde a última resposta e você já enviou outras mensagens tentando contato.',
      sim: 'Enviar', volta: 'ficha-nome', acao: async () => ({ ok: true }),
      feito: () => {
        const q = achar(id);
        if (q) salvar(q, 'integrado', SEM_RESP, false, 'Salvo. A pessoa está em Atendimento sem resposta');
      },
    });
  }
  // não vai continuar no departamento: escreve o porquê antes, e só então a pessoa muda de coluna. Depois, corrige por aqui também
  function naoContinua(p) {
    const id = p.id;
    const ja = p.integrado === 'Não';
    const k = id + '|porque';
    dialogo({
      ic: 'circle-x', cor: 'perigo', tit: 'Por que ' + primeiroNome(p.nome) + ' não vai continuar?', txt: ja ? 'O porquê fica guardado na ficha.' : 'Depois de escrever, a pessoa passa para ' + (p.depto === DISCIPULADO ? 'Não continuaram' : 'Não vai continuar') + '. A ficha fica guardada.',
      sim: ja ? 'Salvar' : 'Enviar', volta: 'ficha-nome',
      campos: [{ tipo: 'longo', obriga: true, rot: 'Por quê', max: 500, valor: S.rascunhos[k] !== undefined ? S.rascunhos[k] : p.opiniao, muda: v => { S.rascunhos[k] = v; } }],
      validar: v => (escrito(v[0]) ? '' : 'Escreva o porquê para continuar.'),
      acao: async v => ({ ok: true, texto: limparLongo(v[0], 500) }),
      feito: r => {
        const q = achar(id);
        if (!q) return;
        const era = q.opiniao;
        const fim = certo => {
          if (certo) { delete S.rascunhos[k]; return; }
          const x = achar(id);
          if (x && x.integrado !== 'Não' && x.opiniao === r.texto) { x.opiniao = era; render(); }
        };
        if (q.integrado === 'Não') { salvar(q, 'opiniao', r.texto).then(fim); return; }
        q.opiniao = r.texto; // vai no mesmo pedido: a pessoa só muda de coluna com o porquê
        salvar(q, 'integrado', 'Não', false, 'Salvo. A pessoa está em ' + (q.depto === DISCIPULADO ? 'Não continuaram' : 'Não vai continuar'), { porque: r.texto }).then(fim);
      },
    });
  }
  const comArtigo = d => ({ 'Mecria/Infantil': 'o ', 'Primeiro Amor': 'o ', 'Ello Eterno': 'o ', 'Coral e orquestra': 'o ', 'Aliança': 'a ', [DISCIPULADO]: 'o ', [SECRETARIA]: 'a ' }[d] || '') + d;
  // quem ainda não é batizado: confirma antes, com o Discipulado em destaque. Nos outros casos, encaminha direto (e dá para desfazer).
  // O resumo já está escrito na ficha e vai no mesmo pedido
  function encaminhar(p, dep, segue) {
    const id = p.id;
    const resumo = limparLongo(textoResumo(p), RESUMO_MAX);
    if (!escrito(resumo)) return;
    const ir = para => { const q = achar(id); if (q && q.depto !== para) segue(q, para, { resumo, cid: numeroDoNovo(id + '|' + para, resumo) }); };
    if (!naoBatizado(p) || dep === DISCIPULADO) { ir(dep); return; }
    const paraDep = 'Encaminhar para ' + comArtigo(dep);
    const jaLa = p.depto === DISCIPULADO; // já está no Discipulado: sobra a escolha feita
    dialogo({
      ic: 'triangle-alert', cor: 'aviso', tit: 'Vai encaminhar mesmo sem a pessoa ser batizada?', txt: 'Para quem ainda não é batizado, o recomendado é o Discipulado/Batismo.',
      nao: 'Voltar', volta: 'ficha-nome', acao: async () => ({ ok: true }),
      sim: jaLa ? paraDep : 'Encaminhar para o Discipulado', feito: () => ir(jaLa ? dep : DISCIPULADO),
      outro: jaLa ? null : { txt: paraDep, faz: () => ir(dep) },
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
      h('p', { class: 'menu-quem' }, ['Você é', h('b', { text: S.eu || 'Equipe do DIM' }), S.usuario ? h('span', { class: 'menu-usuario', text: S.usuario + (S.admin || S.mestre ? ' · admin' : S.depto ? ' · ' + S.depto : S.geral ? ' · atendimento' : '') }) : null]),
      h('button', { type: 'button', 'data-menu': 'perfil' }, [icone('circle-user'), 'Meu perfil']),
      S.mestre ? h('button', { type: 'button', 'data-menu': 'visao' }, [icone('eye'), S.como ? 'Trocar a visualização' : 'Ver como outro acesso']) : '',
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
  // Meu perfil: os dados da própria pessoa e a troca do nome, confirmada com a senha dela
  function abrirPerfil(volta) {
    const meus = S.pessoas.filter(p => p.atendente === S.eu);
    const agora = meus.filter(p => !concluida(p) && !soVer(p)).length;
    const feitos = meus.length - agora;
    const dado = (rot, v) => h('div', { class: 'perfil-dado' }, [h('dt', { text: rot }), h('dd', { text: v })]);
    const topo = h('div', { class: 'perfil' }, [
      h('div', { class: 'perfil-quem' }, [
        h('span', { class: 'av av-perfil', 'aria-hidden': 'true', text: iniciais(S.eu) }),
        h('div', { class: 'perfil-nome' }, [
          h('p', { class: 'perfil-n', text: S.eu }),
          h('p', { class: 'perfil-papel', text: S.admin || S.mestre ? 'Admin do DIM' : S.depto || (S.geral ? 'Atendimento do DIM' : 'Sem departamento ainda') }),
        ]),
      ]),
      h('dl', { class: 'perfil-dados' }, [
        dado('Usuário para entrar', S.usuario),
        S.desde ? dado('Na equipe desde', dataBr(S.desde)) : null,
        !atende() ? null : dado('Atendendo agora', agora === 1 ? '1 pessoa' : fmt(agora) + ' pessoas'),
        !atende() ? null : dado('Já atendeu', feitos === 1 ? '1 pessoa' : fmt(feitos) + ' pessoas'),
      ]),
      h('button', { type: 'button', class: 'perfil-senha', 'data-perfil': 'senha' }, [icone('key-round'), h('span', { text: 'Trocar minha senha' }), icone('chevron-right', 'chev')]),
    ]);
    dialogo({
      tit: 'Meu perfil', topo, nao: 'Fechar',
      txt: 'Escreva o nome novo e confirme com a sua senha. O usuário de entrar não muda.',
      sim: 'Salvar o nome', volta,
      campos: [{ rot: 'Seu nome e sobrenome', tipo: 'text', valor: S.eu }, { rot: 'Sua senha, para confirmar', auto: 'current-password' }],
      validar: v => {
        const n = limpar(v[0], 60);
        if (n.split(' ').filter(Boolean).length < 2 || !/\p{L}/u.test(n)) return 'Escreva o seu nome e sobrenome.';
        if (n === S.eu) return 'O nome continua o mesmo. Escreva o nome novo.';
        if (!v[1]) return 'Digite a sua senha para confirmar.';
        return '';
      },
      acao: v => api({ acao: 'meuNome', token: S.token, nome: limpar(v[0], 60), senha: v[1] }),
      feito: r => {
        if (r.eu && typeof r.eu.nome === 'string' && r.eu.nome) S.eu = r.eu.nome;
        atualizarEu();
        aviso('Nome trocado');
        focarDepois(volta);
        recarregar(false);
      },
    });
  }

  // trocar a visualização: espera o que estiver salvando, busca a lista do acesso escolhido e começa a tela do zero.
  // Sair da conta ou abrir a página de novo volta para a visão de admin
  async function pedirVisao(como) {
    while (S.carregando || S.pendentes) await new Promise(ok => setTimeout(ok, 80));
    S.carregando = true;
    try {
      const r = await api({ acao: 'dados', token: S.token, como });
      if (!r.ok) return r;
      fecharFicha(true);
      S.como = como;
      S.filtro = 'todos';
      S.tag = '';
      S.busca = '';
      $('busca').value = '';
      S.painel = Object.assign({}, PAINEL_PADRAO);
      S.modo = 'numeros';
      S.rolagem = {};
      relatorio = null;
      aplicarDados(r);
      S.aba = minhasAbas()[0];
      render();
      document.querySelector('.conteudo').scrollTop = 0;
      window.scrollTo(0, 0);
      return r;
    } finally {
      S.carregando = false;
    }
  }
  const MINHA_VISAO = 'minha';
  function escolherVisao(volta) {
    if (!S.mestre) return;
    const agora = S.como || MINHA_VISAO;
    dialogo({
      ic: 'eye', tit: 'Ver como outro acesso', sim: 'Ver assim', volta,
      txt: 'O sistema aparece como aparece para quem tem esse acesso. O que você mudar nas fichas vale de verdade, no seu nome.',
      campos: [{ k: 'visao', rot: 'Visualização', tipo: 'escolha', valor: agora, opcoes: [{ v: MINHA_VISAO, t: 'Minha visão' }].concat(acessos().map(d => ({ v: d, t: d }))) }],
      validar: v => (!v[0] ? ['Escolha uma visualização.', 'visao'] : v[0] === agora ? ['Você já está vendo assim. Escolha outra ou toque em Cancelar.', 'visao'] : ''),
      acao: v => pedirVisao(v[0] === MINHA_VISAO ? '' : v[0]),
      feito: () => { aviso(S.como ? 'Agora você vê como ' + S.como : 'De volta à sua visão'); focarDepois('btn-eu'); },
    });
  }
  async function voltarVisao() {
    const b = $('visao-sair');
    if (b.disabled) return;
    b.disabled = true;
    try {
      const r = await pedirVisao('');
      aviso(r.ok ? 'De volta à sua visão' : msgDe(r, 'Não deu certo. Tente de novo.'));
      if (r.ok) focarDepois('btn-eu');
    } catch (e) { if (!e.sessao) aviso('Sem conexão. Confira a internet e tente de novo.'); }
    b.disabled = false;
  }

  function sair() {
    esquecerSessao();
    S.token = '';
    S.eu = '';
    S.usuario = '';
    S.admin = false;
    S.geral = false;
    S.depto = '';
    S.busca = '';
    $('busca').value = '';
    S.pessoas = [];
    S.rascunhos = {};
    S.aba = 'pessoas';
    relatorio = null;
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

  // sem limite de data entra todo mundo; com limite, só quem tem data dentro dele
  const noPeriodo = (ms, per) => (per.de == null && per.ate == null) || (!!ms && (per.de == null || ms >= per.de) && (per.ate == null || ms <= per.ate));
  // o departamento do painel: o de quem está usando, ou o que o admin escolheu no filtro ('' = painel geral)
  const depDoPainel = () => (S.admin ? (S.painel.dep === SEM_DEP ? '' : S.painel.dep) : S.depto);

  /* início e final do culto, com a divisão fixa: até as 20h30 é o início; das 20h30 em diante, o final. Os cultos são à noite, e
     quem preenche antes das 19h (chegou cedo) também conta no início, para ninguém ficar de fora */
  const HORA = 36e5;
  const DIVISAO = 20.5 * HORA;
  const MOMENTO = { ini: 'Início do culto', ape: 'Final do culto' };
  const NOTA_CULTO = '* Início do culto: das 19h às 20h30. Final do culto: das 20h30 até o último horário.';
  const horaMin = ms => new Date(ms).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  const diaCulto = ms => diaIni(ms - 4 * HORA).getTime(); // a madrugada ainda é do culto da noite
  const momento = p => (!p.quando ? '' : p.quando - diaCulto(p.quando) >= DIVISAO ? 'ape' : 'ini');

  // as decisões, e mais "Sem decisão" quando alguém não marcou nenhuma (no QR Code, quem respondeu que sempre vem)
  const tiposDe = F => DECISOES.concat(F.some(p => DECISOES.indexOf(p.decisao) < 0) ? [''] : []).map(d => ({ d, rot: DECISAO_CURTA[d] || SEM_DECISAO, n: G => G.filter(p => (d ? p.decisao === d : DECISOES.indexOf(p.decisao) < 0)).length }));
  // preencheu no início do culto e, no final do mesmo culto, tomou uma decisão
  const decidiuNoFinal = p => relevancia(p) < DECISOES.indexOf(VISITA) && momento(p) === 'ape' && p.antes.some(a => a.quando && momento(a) === 'ini' && diaCulto(a.quando) === diaCulto(p.quando));
  const VIROU = 'Preencheram no início e decidiram no final';
  const NOTA_VIROU = 'Cada pessoa conta uma vez só, no momento em que decidiu.';

  // quantas pessoas preencheram no início e no final do culto, e o que marcaram. F: as pessoas do painel, sem o filtro de momento
  function cardCulto(F) {
    const C = F.filter(p => p.quando);
    if (!C.length) return null;
    const L = { ini: C.filter(p => momento(p) === 'ini'), ape: C.filter(p => momento(p) === 'ape') };
    const dias = Array.from(new Set(C.map(p => diaCulto(p.quando)))).sort((a, b) => a - b);
    const varios = dias.length > 1;
    // as palavras em destaque; embaixo, a quantidade e o que marcaram, em barras (a barra cheia é todo mundo daquele momento)
    const parte = k => h('li', { class: 'dado parte' }, [
      h('h3', { class: 'parte-nome' }, [MOMENTO[k], h('span', { 'aria-hidden': 'true', text: '*' })]),
      h('p', { class: 'parte-n', text: plural(L[k].length, 'pessoa', 'pessoas') + ' · ' + pct(L[k].length, C.length) + '%' }),
      dec.length && L[k].length ? barras(dec.map((l, i) => {
        const n = l[k === 'ini' ? 2 : 3];
        const p = pct(n, L[k].length) + '%';
        return { rot: l[0], n, sub: p, cor: i, dica: MOMENTO[k] + ', ' + l[0] + ': ' + plural(n, 'pessoa', 'pessoas') + ' · ' + p };
      }), L[k].length) : null,
    ]);
    const dec = S.painel.dec ? [] : tiposDe(C).map(x => [x.rot, x.n(C), x.n(L.ini), x.n(L.ape)]);
    const V = C.filter(decidiuNoFinal);
    const virou = !V.length || S.painel.dec ? [] : tiposDe(V).filter(x => x.d && x.d !== VISITA).map(x => [x.rot, x.n(V)]);
    const parteVirou = !V.length ? null : h('li', { class: 'dado parte parte-virou' }, [
      h('h3', { class: 'parte-nome', text: VIROU }),
      h('p', { class: 'parte-n', text: plural(V.length, 'pessoa', 'pessoas') }),
      virou.length ? barras(virou.map((l, i) => { const p = pct(l[1], V.length) + '%'; return { rot: l[0], n: l[1], sub: p, cor: i, dica: l[0] + ': ' + plural(l[1], 'pessoa', 'pessoas') + ' · ' + p }; }), V.length) : null,
      h('p', { class: 'parte-dica', text: NOTA_VIROU }),
    ]);
    const porCulto = dias.map(d => {
      const n = G => G.filter(p => diaCulto(p.quando) === d).length;
      return [dataBr(d), n(C), n(L.ini), n(L.ape)];
    });
    const emNumeros = l => l.map((x, i) => (i ? fmt(x) : x));
    return {
      card: card('Início e final do culto', dec.length ? 'Quantas pessoas preencheram e o que marcaram em cada momento' : 'Quantas pessoas preencheram em cada momento', h('div', null, [
        h('ul', { class: 'nums partes' }, [parte('ini'), parte('ape'), parteVirou]),
        h('p', { class: 'partes-total', text: (varios ? 'Nos ' + fmt(dias.length) + ' cultos: ' : 'No culto inteiro: ') + plural(C.length, 'pessoa', 'pessoas') }),
      ]), {
        id: 'c-culto', largo: true, nota: NOTA_CULTO.replace(/(das|às) (\d)/g, '$1\u00a0$2') + ' A planilha sai com a visão escolhida no filtro do culto.',
        tabela: !dec.length && !varios && !virou.length ? null : h('div', null, [
          dec.length ? tabela(['Decisão', 'Geral', 'Início', 'Final'], dec.map(emNumeros)) : null,
          virou.length ? tabela([VIROU, 'Pessoas'], virou.map(emNumeros)) : null,
          varios ? tabela(['Culto', 'Geral', 'Início', 'Final'], porCulto.map(emNumeros)) : null,
        ]),
      }),
      // o que a página do culto da planilha mostra
      dados: { C, L, dec, porCulto, V, virou },
      resumo: { tit: 'Início e final do culto', cab: ['Momento', 'Pessoas', '% do total'], linhas: [
        [MOMENTO.ini, L.ini.length, { pct: L.ini.length / C.length }], [MOMENTO.ape, L.ape.length, { pct: L.ape.length / C.length }],
      ].concat(V.length ? [[VIROU, V.length, { pct: V.length / C.length }]] : []) },
    };
  }

  function filtradas(per, semMomento) {
    const P = S.painel;
    return S.pessoas.filter(p => {
      if (!noPeriodo(p.quando, per)) return false;
      if (P.mom && !semMomento && momento(p) !== P.mom) return false;
      if (P.pessoa === NINGUEM ? !semAtendente(p) : P.pessoa && p.atendente !== P.pessoa) return false;
      if (P.dec && p.decisao !== P.dec) return false;
      if (P.dep === SEM_DEP ? encaminhada(p) : P.dep && !estaEm(p, P.dep)) return false;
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
    if (!atende() || S.depto) P.pessoa = '';
    $('filtro-mom').hidden = !S.admin; // só quem vê todo mundo sabe onde está a pausa
    if (!S.admin) P.mom = '';
    P.mom = opcoes($('f-mom'), [['', 'Geral do culto'], ['ini', MOMENTO.ini], ['ape', MOMENTO.ape]], P.mom);
    P.pessoa = opcoes($('f-pessoa'), [['', 'Toda a equipe']].concat(equipePainel().map(n => [n, n]), [[NINGUEM, 'Sem atendente']]), P.pessoa);
    P.dec = opcoes($('f-dec'), [['', 'Todas as decisões']].concat(DECISOES.map(d => [d, DECISAO_CURTA[d]])), P.dec);
    P.dep = opcoes($('f-dep'), [['', 'Todos os departamentos']].concat(depsPainel().map(n => [n, n]), [[SEM_DEP, 'Sem departamento ainda']]), P.dep);
    $('f-periodo').value = P.periodo;
    $('f-datas').hidden = P.periodo !== 'datas';
    $('f-de').value = P.de;
    $('f-ate').value = P.ate;
    const hoje = isoDia(new Date());
    $('f-de').max = hoje;
    $('f-ate').max = hoje;
    if (!S.admin) P.dep = ''; // o departamento de quem não é admin vem da conta, não do filtro
    $('f-limpar').hidden = P.periodo === 'tudo' && !P.mom && !P.pessoa && !P.dec && !P.dep;
    [['f-periodo', P.periodo !== 'tudo'], ['f-mom', !!P.mom], ['f-pessoa', !!P.pessoa], ['f-dec', !!P.dec], ['f-dep', !!P.dep]].forEach(x => {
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
      const v = h('span', { class: 'barra-v' + (it.cor == null ? '' : ' dc' + it.cor) });
      v.style.setProperty('--w', (max ? (it.n ? Math.max(1.5, it.n * 100 / max) : 0) : 0) + '%');
      return h('div', { class: 'barra', tabindex: '0', 'data-dica': it.dica }, [
        h('span', { class: 'barra-rot', text: it.rot }),
        h('span', { class: 'barra-n' }, [fmt(it.n), it.sub ? h('span', { class: 'barra-sub', text: ' · ' + it.sub }) : null]),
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
  function serieTempo(F, per, data) {
    const datas = F.map(data).filter(Boolean);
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
    F.forEach(p => { const q = data(p); if (q) { const i = onde[chave(q)]; if (i != null) baldes[i].n++; } });
    const anos = new Set(baldes.map(b => new Date(b.t).getFullYear())).size > 1;
    baldes.forEach(b => {
      const d = new Date(b.t);
      b.rot = modo === 'mes' ? MES[d.getMonth()] + (anos ? '/' + String(d.getFullYear()).slice(2) : '') : ddmm(d);
      b.longo = modo === 'dia' ? dataBr(d) : modo === 'semana' ? 'Semana de ' + ddmm(d) : MES[d.getMonth()] + '/' + d.getFullYear();
    });
    return { modo: modo, baldes: baldes };
  }

  function colunas(serie, um, varios, tit) {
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
      const c = h('div', { class: 'col', 'data-dica': b.longo + ': ' + plural(b.n, um, varios) }, [
        h('span', { class: 'col-b' + (b.n ? '' : ' zero') }),
        i === pico && b.n ? h('span', { class: 'col-pico', text: fmt(b.n) }) : null,
        (i % cada === 0 || i === B.length - 1 && B.length <= 7) ? h('span', { class: 'col-x', text: b.rot }) : null,
      ]);
      c.style.setProperty('--h', (b.n * 100 / topo) + '%');
      return c;
    }));
    const nome = { dia: 'por dia', semana: 'por semana', mes: 'por mês' }[serie.modo];
    return h('div', {
      class: 'colunas', role: 'img',
      'aria-label': tit + ' ' + nome + ', o maior número foi ' + fmt(B[pico].n) + ' em ' + B[pico].longo + '. Os números estão em Ver em tabela.',
    }, [eixo, area]);
  }

  let relatorio = null; // o que está no painel agora; é isso que a planilha leva

  function resumoPainel(txt) {
    const min = Math.floor((Date.now() - S.ultima) / 6e4);
    const el = $('painel-resumo');
    el.classList.toggle('alerta', S.offline);
    tx(el, S.offline ? 'Sem conexão. Os números são da última vez que a lista carregou.'
      : txt + ' · atualizado ' + (min < 1 ? 'agora' : min === 1 ? 'há 1 minuto' : 'há ' + min + ' minutos'));
  }

  // pessoas por dia, semana ou mês: o cartão da tela e a tabela da planilha
  function cardTempo(F, per, data, tit, um, varios, semData) {
    const serie = serieTempo(F, per, data);
    const modo = serie ? { dia: 'dia', semana: 'semana', mes: 'mês' }[serie.modo] : 'dia';
    const cab = serie ? [serie.modo === 'semana' ? 'Semana de' : serie.modo === 'mes' ? 'Mês' : 'Dia', tit] : null;
    return {
      card: card(tit + ' por ' + modo, serie ? 'Passe o dedo ou o mouse nas colunas para ver cada ' + modo : '',
        serie ? colunas(serie, um, varios, tit) : vazioCard(semData), {
          id: 'c-tempo',
          tabela: serie ? tabela(cab, serie.baldes.map(b => [serie.modo === 'semana' ? ddmm(new Date(b.t)) : b.longo, fmt(b.n)])) : null,
        }),
      tabela: serie ? { tit: tit + ' por ' + modo, cab, linhas: serie.baldes.map(b => [serie.modo === 'mes' ? b.longo : { data: b.t }, b.n]) } : null,
    };
  }

  // números lado a lado dentro de um cartão: rótulo, número grande e o que ele representa
  function numeros(itens, classe) {
    return h('ul', { class: 'nums' + (classe ? ' ' + classe : '') }, itens.map(x => h('li', { class: 'dado' }, [
      h('span', { class: 'dado-rot' }, [x.cor == null ? null : h('span', { class: 'sw dc' + x.cor, 'aria-hidden': 'true' }), h('span', { text: x.rot })]),
      h('b', { class: 'dado-v', text: fmt(x.n) }),
      h('span', { class: 'dado-sub', text: x.sub }),
    ])));
  }
  // decisões: quantas pessoas marcaram cada uma, em número, e a barra que compara as quatro
  function cardTipo(F) {
    const tipos = tiposDe(F).map((x, i) => ({ rot: x.rot, n: x.n(F), c: i }));
    const soma = tipos.reduce((s, t) => s + t.n, 0);
    const barra = h('div', { class: 'seg-barra' }, tipos.filter(t => t.n).map(t => {
      const s = h('span', { class: 'seg-b dc' + t.c, 'data-dica': t.rot + ': ' + plural(t.n, 'pessoa', 'pessoas') + ' · ' + pct(t.n, soma) + '%' },
        pct(t.n, soma) >= 18 ? h('span', { class: 'seg-pct', 'aria-hidden': 'true', text: pct(t.n, soma) + '%' }) : null);
      s.style.setProperty('flex-grow', String(t.n));
      return s;
    }));
    return {
      card: card('Decisões', 'Quantas pessoas marcaram cada uma', h('div', { class: 'decs' }, [
        numeros(tipos.map(t => ({ rot: t.rot, n: t.n, sub: pct(t.n, soma) + '%', cor: t.c })), 'nums-4'), barra,
      ]), { id: 'c-tipo', largo: true }),
      tabela: { tit: 'Decisões', cab: ['Decisão', 'Pessoas', '%'], linhas: tipos.map(t => [t.rot, t.n, { pct: soma ? t.n / soma : 0 }]) },
    };
  }

  // membros: quem quer ser (marcou no cadastro ou respondeu à equipe), em que departamento está, e quem já é membro ou batizado (perguntas da ficha)
  function cardMembros(F, geral) {
    const dec = S.painel.dec;
    const comQuer = !dec || dec === QUER_SER; // com o filtro em outra decisão, ninguém aqui quer ser membro
    const quer = F.filter(querMembro);
    const ficam = F.filter(p => !saiu(p));
    const ja = ficam.filter(ehMembro);
    const bat = ficam.filter(ehBatizado);
    const deTodos = n => pct(n, F.length) + '% das pessoas';
    const topo = numeros([
      comQuer ? { rot: 'Querem ser membros', n: quer.length, sub: deTodos(quer.length) } : null,
      { rot: 'Já são membros', n: ja.length, sub: deTodos(ja.length) }, { rot: 'Já são batizados', n: bat.length, sub: deTodos(bat.length) },
    ].filter(Boolean), comQuer ? 'nums-3' : 'nums-2');
    const conta = (rot, quem) => ({ rot, quer: quer.filter(quem).length, ja: ja.filter(quem).length, bat: bat.filter(quem).length });
    const linhas = !geral ? [] : depsPainel().map(d => conta(d, p => encaminhada(p) && !saiu(p) && p.depto === d))
      .sort((a, b) => b.quer - a.quer || a.rot.localeCompare(b.rot, 'pt-BR'))
      .concat([conta('Ainda sem departamento', p => !saiu(p) && !encaminhada(p)), conta('Não vão ficar', saiu)])
      .filter(x => x.quer || x.ja || x.bat);
    const comBarra = linhas.filter(x => x.quer);
    const cab = ['Departamento', 'Querem ser membros', 'Já são membros', 'Já são batizados'];
    const tab = linhas.map(x => [x.rot, x.quer, x.ja, x.bat]);
    if (linhas.length) tab.push(['Total', quer.length, ja.length, bat.length]);
    return {
      card: card('Membros', geral ? 'Quem quer ser membro, no total e em cada departamento' : 'Quem quer ser membro, quem já é e quem já é batizado', h('div', null, [
        topo,
        !comBarra.length ? null : h('h3', { class: 'card-sec', text: 'Querem ser membros, por departamento' }),
        !comBarra.length ? null : barras(comBarra.map(x => ({ rot: x.rot, n: x.quer, dica: x.rot + ': ' + plural(x.quer, 'pessoa quer ser membro', 'pessoas querem ser membros') + ' · ' + pct(x.quer, quer.length) + '%' })), Math.max.apply(null, comBarra.map(x => x.quer))),
      ]), { id: 'c-membros', largo: true, tabela: tab.length ? tabela(cab, tab.map(l => l.map((c, i) => (i ? fmt(c) : c)))) : null }),
      tabela: { tit: 'Membros', cab: geral ? cab : ['Situação', 'Pessoas'], linhas: geral ? tab
        : [comQuer ? ['Querem ser membros', quer.length] : null, ['Já são membros', ja.length], ['Já são batizados', bat.length]].filter(Boolean) },
    };
  }

  const NOTA_DISC = 'Quem terminou o Discipulado e foi para um departamento conta nos dois.';
  const NOTA_DOIS = 'Quem está na Secretaria e também em um departamento conta nos dois.';

  // painel de um departamento: só as pessoas dele, contadas pela data em que chegaram. Nada do total da igreja aparece.
  function renderPainelDep(dep, per) {
    const f = fluxoDep(dep);
    const sec = f === 'sec';
    const disc = f === 'disc';
    const todos = S.pessoas.filter(p => estaEm(p, dep));
    const chegou = p => chegadaEm(p, f);
    const dec = S.painel.dec;
    const mom = S.painel.mom;
    const F = todos.filter(p => noPeriodo(chegou(p), per) && (!dec || p.decisao === dec) && (!mom || momento(p) === mom));
    const total = F.length;
    const m = $('metricas');
    relatorio = null;
    $('f-exportar').hidden = !total;
    resumoPainel(dep + ' · ' + plural(total, 'pessoa', 'pessoas') + (S.painel.periodo === 'tudo' ? '' : ' no período') + (mom ? ' · ' + MOMENTO[mom] : '') + (dec ? ' · ' + DECISAO_CURTA[dec] : ''));
    const feita = p => integradaEm(p, f); // no departamento, integrada; na Secretaria, já é membro; no Discipulado, batizada
    const integ = F.filter(feita).length;
    const espera = F.filter(p => aguardaEm(p, f)).length;
    const novos = F.filter(p => aguardaEm(p, f) && !respEm(p, f)).length;
    const calados = F.filter(p => semRespEm(p, f)).length;
    const nDisc = k => F.filter(p => etapaDisc(p) === k).length;
    const parte = (n, sem) => (n ? pct(n, total) + '% dos encaminhados' : sem);
    const foram = total - integ - espera - calados;
    const nSec = k => F.filter(p => etapaSec(p) === k).length;
    const nosDois = sec ? F.filter(emOutro).length : 0;
    const membrosDois = sec ? F.filter(p => feita(p) && emOutro(p)).length : 0;
    const semDizer = sec ? F.filter(p => faltaSec(p) === 'segue').length : 0;
    const kpis = h('div', { class: 'kpis ' + (sec ? 'kpis-4' : 'kpis-6') }, sec ? [
      kpi('Encaminhados à Secretaria', total, 'heroi', null, per.txt),
      kpi('Aguardando atendimento', nSec('aguardando'), nSec('aguardando') ? 'alerta' : '', nSec('aguardando') ? 'triangle-alert' : null, nSec('aguardando') ? 'sem quem atende anotado' : 'ninguém esperando'),
      kpi('Em atendimento', nSec('atendimento'), '', null, 'ver se agora já é membro'),
      kpi('Já Membros', integ, '', null, semDizer ? semDizer + ' sem dizer se vai entrar em departamento' : membrosDois ? membrosDois + ' também em um departamento' : integ ? 'histórico da Secretaria' : 'ninguém ainda'),
    ] : disc ? [
      kpi('Encaminhados ao Discipulado', total, 'heroi', null, per.txt),
      kpi('Iniciar discipulado', nDisc('iniciar'), nDisc('iniciar') ? 'alerta' : '', nDisc('iniciar') ? 'triangle-alert' : null, nDisc('iniciar') ? 'esperando começar' : 'ninguém esperando'),
      kpi('Em aula', nDisc('aula'), '', null, parte(nDisc('aula'), 'ninguém agora')),
      kpi('Pronto para batizar', nDisc('pronto'), '', null, parte(nDisc('pronto'), 'ninguém agora')),
      kpi('Batizados', integ, '', null, parte(integ, 'ninguém ainda')),
      kpi('Não continuaram', foram, '', null, parte(foram, 'ninguém até agora')),
    ] : [
      kpi('Encaminhados ao departamento', total, 'heroi', null, per.txt),
      kpi('Integre ao Departamento', novos, novos ? 'alerta' : '', novos ? 'triangle-alert' : null, novos ? 'esperando atendimento' : 'ninguém esperando'),
      kpi('Em atendimento', espera - novos, '', null, espera > novos ? 'dizer como ficou' : 'ninguém agora'),
      kpi('Integrados', integ, '', null, total ? pct(integ, total) + '% dos encaminhados' : 'ninguém ainda'),
      kpi('Atendimento sem resposta', calados, '', null, calados ? pct(calados, total) + '% dos encaminhados' : 'ninguém agora'),
      kpi('Não vão continuar', foram, '', null, foram ? pct(foram, total) + '% dos encaminhados' : 'ninguém até agora'),
    ]);
    if (!total) {
      m.replaceChildren(kpis, h('div', { class: 'vazio' }, [
        icone('chart-column'),
        h('h2', { text: todos.length ? 'Ninguém com esses filtros' : 'Ninguém neste departamento ainda' }),
        h('p', { text: todos.length ? S.admin ? 'Mude o período, o momento do culto ou a decisão para ver os números.' : 'Mude o período ou a decisão para ver os números.' : 'Quando o DIM encaminhar alguém, os números aparecem aqui.' }),
        todos.length ? h('button', { type: 'button', class: 'btn-sec', 'data-acao': 'limpar-painel', text: 'Limpar filtros' }) : null,
      ]));
      return;
    }
    const passos = sec ? [['Encaminhados à Secretaria', total], ['Com o atendimento iniciado', total - nSec('aguardando')], ['Já são membros', integ], ['Também em um departamento', nosDois]]
      : disc ? [['Encaminhados ao Discipulado', total], ['Começaram as aulas', F.filter(p => p.aula).length], ['Prontos para batizar', nDisc('pronto') + integ], ['Batizados', integ]]
        : [['Encaminhados ao departamento', total], ['Com o atendimento iniciado', total - novos], ['Integrados', integ]];
    const cPassos = card(sec ? 'Atendimento' : disc ? 'Discipulado' : 'Integração', 'Até onde cada pessoa chegou', barras(passos.map(x => ({
      rot: x[0], n: x[1], dica: x[0] + ': ' + plural(x[1], 'pessoa', 'pessoas') + ' · ' + pct(x[1], total) + '%',
    })), total), {
      id: 'c-jornada',
      tabela: tabela(['Etapa', 'Pessoas', '% dos encaminhados'], passos.map(x => [x[0], fmt(x[1]), pct(x[1], total) + '%'])),
    });
    const tempo = cardTempo(F, per, chegou, 'Encaminhados', 'pessoa', 'pessoas', 'Quem não tem data não entra aqui.');
    const tipo = dec ? null : cardTipo(F);
    const membros = cardMembros(F, false);
    // quem atende: o nome pode ser escrito à mão, então maiúscula, acento e espaço não separam a mesma pessoa
    const grupos = new Map();
    F.filter(p => respEm(p, f)).forEach(p => {
      const nome = limpar(respEm(p, f));
      const k = semAcento(nome);
      const g = grupos.get(k) || { rot: nome, n: 0, integ: 0 };
      g.n++;
      if (feita(p)) g.integ++;
      grupos.set(k, g);
    });
    const receb = Array.from(grupos.values()).sort((a, b) => b.n - a.n || a.rot.localeCompare(b.rot, 'pt-BR'));
    const [umaF, maisF] = sec ? ['já é membro', 'já são membros'] : disc ? ['batizada', 'batizadas'] : ['integrada', 'integradas'];
    const Feitas = sec ? 'Já são membros' : disc ? 'Batizadas' : 'Integradas';
    const cReceb = card('Quem atende', 'Pessoas com cada responsável', receb.length
      ? barras(receb.map(x => ({ rot: x.rot, n: x.n, dica: x.rot + ': ' + plural(x.n, 'pessoa', 'pessoas') + ' · ' + plural(x.integ, umaF, maisF) })), receb[0].n)
      : vazioCard(sec ? 'Ninguém anotado ainda. Abra a pessoa e escreva quem atende.' : 'Ninguém em atendimento ainda. Abra a pessoa e toque em Iniciar atendimento.'), {
      id: 'c-receb',
      tabela: receb.length ? tabela(['Responsável', 'Pessoas', Feitas], receb.map(x => [x.rot, fmt(x.n), fmt(x.integ)])) : null,
    });
    m.replaceChildren(kpis, h('div', { class: 'cards' }, [tipo && tipo.card, cPassos, tempo.card, membros.card, cReceb]));
    relatorio = {
      nome: dep + (mom ? ', ' + MOMENTO[mom] : '') + (dec ? ', ' + DECISAO_CURTA[dec] : ''), per: per, total: total, fluxo: f, pessoas: F.slice().sort(porChegada(f)),
      tabelas: [
        { tit: 'Resumo', cab: ['Indicador', 'Pessoas', '% dos encaminhados'], linhas: sec ? [['Encaminhados à Secretaria', total], [SITUACAO_SEC.aguardando, nSec('aguardando')], [SITUACAO_SEC.atendimento, nSec('atendimento')], ['Já Membros', integ], ['Também em um departamento', nosDois]].map(l => [l[0], l[1], { pct: l[1] / total }]) : disc ? [['Encaminhados ao Discipulado', total], [SITUACAO_DISC.iniciar, nDisc('iniciar')], [SITUACAO_DISC.aula, nDisc('aula')], [SITUACAO_DISC.pronto, nDisc('pronto')], ['Batizados', integ], ['Não continuaram', foram]].map(l => [l[0], l[1], { pct: l[1] / total }]) : [
          ['Encaminhados ao departamento', total, { pct: 1 }], ['Integrados', integ, { pct: integ / total }],
          ['Integre ao Departamento', novos, { pct: novos / total }], ['Em atendimento', espera - novos, { pct: (espera - novos) / total }], ['Atendimento sem resposta', calados, { pct: calados / total }], ['Não vão continuar', foram, { pct: foram / total }],
        ] },
        tempo.tabela, tipo && tipo.tabela, membros.tabela,
        receb.length ? { tit: 'Quem atende', cab: ['Responsável', 'Pessoas', Feitas], linhas: receb.map(x => [x.rot, x.n, x.integ]) } : null,
      ].filter(Boolean),
    };
  }

  /* ---------------- exportar em planilha ---------------- */

  const cel = (v, e) => (v && typeof v === 'object' ? 'pct' in v ? { v: v.pct, e: 'pct' } : { v: v.data, e: 'data' } : { v, e: e || (typeof v === 'number' ? 'num' : 'txt') });
  const celData = ms => (ms ? { v: ms, e: 'data' } : cel(''));
  function exportadoEm() {
    const agora = new Date();
    return cel('Exportado em ' + dataBr(agora) + ' às ' + agora.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) + ' por ' + S.eu, 'sub');
  }
  const porChegada = f => (a, b) => (chegadaEm(b, f) || 0) - (chegadaEm(a, f) || 0) || porNome(a, b); // quem chegou por último vem primeiro
  // os comentários em um texto só, do primeiro ao último
  const comentariosTexto = p => p.comentarios.slice().reverse().map(c => [c.quando ? dataBr(c.quando) + ' ' + horaMin(c.quando) : '', c.por, c.resumo ? 'Resumo para ' + c.resumo : ''].filter(Boolean).join(' · ') + ': ' + c.texto).join('\n');

  // as pessoas de um departamento, uma por linha; comDep: com a coluna do nome do departamento
  // f: na Secretaria e no Discipulado, as colunas são as do fluxo de lá, e o departamento é aquele em que a pessoa entrou depois
  function tabelaDep(pessoas, comDep, f) {
    const sec = f === 'sec';
    const disc = f === 'disc';
    const cab = [['Nome', 30], ['WhatsApp', 18], ['Homem ou mulher', 12], ['Decisão', 18], ['Data da decisão', 13], ['Chegou ao departamento', 16], comDep || sec || disc ? [sec ? 'Também em' : disc ? 'Depois foi para' : 'Departamento', 22] : null,
      ['Quem atende', 24], ['Batizado', 11], ['Membro da AD Brás', 13], ['Situação', 26], sec ? null : ['Por quê', 40], ['Comentários', 44], ['Lista', 26]].filter(Boolean);
    return {
      larguras: cab.map(c => c[1]), cab: cab.map(c => cel(c[0], 'cab')),
      linhas: pessoas.map(p => [
        cel(p.nome, 'longo'), cel(p.whats), cel(p.genero), cel(DECISAO_CURTA[p.decisao] || p.decisao), celData(p.quando), celData(desdeEm(p, f)), comDep || sec || disc ? cel(!sec && !disc ? p.depto : (sec ? emOutro(p) : foiDisc(p)) ? p.depto : p.segue ? 'Nenhum' : '') : null,
        cel(respEm(p, f), 'longo'), cel(ehBatizado(p) ? 'Sim' : p.batizado), cel(ehMembro(p) ? 'Sim' : p.membro), cel(situacaoEm(p, f)), sec ? null : cel(disc && foiDisc(p) ? '' : p.opiniao, 'longo'), cel(comentariosTexto(p), 'longo'), cel(p.origem, 'longo'),
      ].filter(Boolean)),
    };
  }

  function folhasDe(R) {
    const per = R.per.txt + (S.painel.periodo !== 'datas' && R.per.de != null ? ' (de ' + dataBr(R.per.de) + ' a ' + dataBr(R.per.ate) + ')' : '');
    const linhas = [
      [cel('DIM · ' + (R.pessoas ? R.nome : 'Painel geral' + (R.nome === 'Geral' ? '' : ': ' + R.nome)), 'titulo')],
      [cel((R.pessoas ? 'Encaminhamento ao departamento: ' : 'Data da decisão: ') + per.charAt(0).toLowerCase() + per.slice(1), 'sub')],
      [exportadoEm()],
    ];
    R.tabelas.forEach(t => {
      linhas.push([], [cel(t.tit, 'secao')], t.cab.map((c, i) => ({ v: c, e: i ? 'cabnum' : 'cab' })));
      t.linhas.forEach(l => linhas.push(l.map(c => cel(c))));
    });
    const folhas = [{ nome: 'Resumo', larguras: [38, 16, 20, 20], linhas }];
    if (R.culto) folhas.push(folhaCulto(R.culto, R.mom, linhas.slice(1, 3)));
    if (R.pessoas) {
      const t = tabelaDep(R.pessoas, true, R.fluxo);
      folhas.push({ nome: 'Pessoas', larguras: t.larguras, congelar: 1, filtro: true, linhas: [t.cab].concat(t.linhas) });
    }
    if (R.gente) folhas.push(folhaPorDia(R.gente), folhaPessoas(R.gente));
    return folhas;
  }

  /* início e final do culto, como no Painel: quantas pessoas, o que marcaram e cada culto. Com um momento escolhido no filtro, a
     página (e a lista de pessoas) traz só ele */
  const CORES_DECISAO = ['DF4252', '0A9E7F', 'D97706', '8B93B0', 'C4C7D0']; // as mesmas das tags; a última, de quem não marcou
  function folhaCulto(D, mom, cab) {
    const grupos = [['', 'Geral', D.C], ['ini', MOMENTO.ini, D.L.ini], ['ape', MOMENTO.ape, D.L.ape]].filter(x => !mom || x[0] === mom);
    const nomes = mom ? ['Pessoas'] : grupos.map(x => x[1]);
    const pos = mom === 'ape' ? [3] : mom ? [2] : [1, 2, 3]; // as colunas de D.dec e D.porCulto: geral, início e final
    const linhas = [[cel('DIM · ' + (mom ? MOMENTO[mom] : 'Início e final do culto'), 'titulo')]].concat(cab);
    const secao = (tit, c) => linhas.push([], [cel(tit, 'secao')], c.map((x, i) => cel(x, i ? 'cabnum' : 'cab')));
    const linha = l => linhas.push([cel(l[0])].concat(pos.map(i => cel(l[i]))));
    const graficos = [];

    secao('Quantas pessoas em cada momento', ['Momento', 'Pessoas', '% do total']);
    grupos.forEach(x => linhas.push([cel(x[1]), cel(x[2].length), cel({ pct: x[2].length / D.C.length })]));
    if (D.dec.length) {
      secao('O que marcaram' + (mom ? '' : ' em cada momento'), ['Decisão'].concat(nomes));
      const de = linhas.length;
      D.dec.forEach(linha);
      linhas.push([cel('Total')].concat(grupos.map(x => cel(x[2].length))));
      // o que marcaram em barras, um gráfico por momento, com as cores das tags
      grupos.forEach((x, i) => {
        if (!x[0] || !x[2].length) return;
        linhas.push([], [cel(x[1] + ' · ' + plural(x[2].length, 'pessoa', 'pessoas'), 'secao')]);
        graficos.push({ linha: linhas.length, altura: 7, colunas: 4, de, ate: de + D.dec.length - 1, valor: i + 1, cores: CORES_DECISAO.slice(0, D.dec.length), max: x[2].length, descricao: 'O que marcaram, ' + x[1] });
        for (let j = 0; j < 7; j++) linhas.push([]);
      });
    }
    // quem estava no começo e decidiu no fim (com o início escolhido no filtro, não entra)
    if (D.V.length && mom !== 'ini') {
      secao(VIROU, ['Decisão no final', 'Pessoas', '% delas']);
      const de = linhas.length;
      D.virou.forEach(l => linhas.push([cel(l[0]), cel(l[1]), cel({ pct: l[1] / D.V.length })]));
      linhas.push([cel('Total'), cel(D.V.length), cel({ pct: 1 })], [cel(NOTA_VIROU, 'sub')]);
      if (D.virou.length) {
        graficos.push({ linha: linhas.length, altura: 6, colunas: 4, de, ate: de + D.virou.length - 1, valor: 1, cores: CORES_DECISAO.slice(0, D.virou.length), max: D.V.length, descricao: VIROU });
        for (let j = 0; j < 6; j++) linhas.push([]);
      }
    }
    secao('Por culto', ['Culto'].concat(nomes));
    D.porCulto.forEach(linha);
    linhas.push([], [cel(NOTA_CULTO, 'sub')]);
    return { nome: mom ? MOMENTO[mom] : 'Início e final do culto', larguras: [32, 16, 18, 18], linhas, graficos: graficos.length ? graficos : null };
  }

  // aba Departamentos (admin): uma página por departamento, com as pessoas dele, e um resumo na primeira
  function folhasDeps(enc) {
    const grupos = nomesDeps(enc).map(dep => ({ dep, f: fluxoDep(dep), gente: (dep === DISCIPULADO ? S.pessoas : enc).filter(p => estaEm(p, dep)).sort(porChegada(fluxoDep(dep))) }));
    const conta = (g, f) => [g.length, g.filter(p => aguardaEm(p, f(p)) && !respEm(p, f(p))).length, g.filter(p => aguardaEm(p, f(p)) && respEm(p, f(p))).length, g.filter(p => integradaEm(p, f(p))).length, g.filter(p => semRespEm(p, f(p))).length, g.filter(p => foraEm(p, f(p))).length];
    const dois = [enc.some(emOutro) ? NOTA_DOIS : '', S.pessoas.some(foiDisc) ? NOTA_DISC : ''].filter(Boolean).join(' ');
    const resumo = {
      nome: 'Resumo', larguras: [38, 14, 22, 16, 14, 14, 18],
      linhas: [
        [cel('DIM · Departamentos', 'titulo')],
        [cel('Todas as pessoas encaminhadas, uma página por departamento', 'sub')],
        [exportadoEm()], [],
        ['Departamento', 'Encaminhados', 'Esperando atendimento', 'Em atendimento', 'Integrados', 'Sem resposta', 'Não vão continuar'].map((c, i) => cel(c, i ? 'cabnum' : 'cab')),
      ].concat(grupos.map(g => [cel(g.dep)].concat(conta(g.gente, () => g.f).map(n => cel(n)))), [[cel(dois ? 'Total de pessoas' : 'Total')].concat(conta(enc, fluxoDe).map(n => cel(n)))],
        dois ? [[], [cel(dois + ' No total, cada pessoa conta uma vez.', 'sub')]] : []),
    };
    return [resumo].concat(grupos.map(g => {
      const t = tabelaDep(g.gente, false, g.f);
      return {
        nome: g.dep, larguras: t.larguras, congelar: 2, filtro: g.gente.length > 0, juntar: [[0, 0, t.cab.length - 1]],
        linhas: [[cel(g.dep + ' · ' + plural(g.gente.length, 'pessoa', 'pessoas'), 'dia')], t.cab].concat(g.gente.length ? t.linhas : [[cel('Ninguém ainda')]]),
      };
    }));
  }

  // painel geral: cada dia (data da decisão) é um bloco de colunas, um ao lado do outro, com as pessoas daquele dia embaixo
  function folhaPorDia(gente) {
    const cab = [['Nome', 30], ['WhatsApp', 18], ['Decisão', 17], ['Etapa', 27], ['Departamento', 21], ['Atende no departamento', 24]];
    const dias = new Map();
    gente.forEach(p => {
      const k = p.quando ? diaIni(p.quando).getTime() : 0;
      if (!dias.has(k)) dias.set(k, []);
      dias.get(k).push(p);
    });
    // do primeiro dia para o último; quem não tem data fica no fim
    const ordem = Array.from(dias.keys()).sort((a, b) => (a || Infinity) - (b || Infinity));
    const linhas = [[], []];
    const larguras = [];
    const juntar = [];
    ordem.forEach((k, i) => {
      const c0 = i * (cab.length + 1); // uma coluna estreita separa um dia do outro
      const lista = dias.get(k);
      if (i) larguras[c0 - 1] = 3;
      const semana = k ? new Date(k).toLocaleDateString('pt-BR', { weekday: 'long' }) : '';
      linhas[0][c0] = cel((k ? dataBr(k) + ' · ' + semana : 'Sem data') + ' · ' + plural(lista.length, 'pessoa', 'pessoas'), 'dia');
      juntar.push([0, c0, c0 + cab.length - 1]);
      cab.forEach((c, j) => { linhas[1][c0 + j] = cel(c[0], 'cab'); larguras[c0 + j] = c[1]; });
      lista.forEach((p, n) => {
        const l = linhas[n + 2] || (linhas[n + 2] = []);
        [cel(p.nome, 'longo'), cel(p.whats), cel(DECISAO_CURTA[p.decisao] || p.decisao), cel(nomeEtapa(etapa(p)), 'longo'),
          cel(p.fica === 'Sim' ? p.depto : ''), cel(p.fica === 'Sim' ? respEm(p, fluxoDe(p)) : '', 'longo')].forEach((c, j) => { l[c0 + j] = c; });
      });
    });
    // Array.from preenche os espaços entre os blocos (map pula posição vazia)
    return { nome: 'Pessoas por dia', larguras: Array.from(larguras), linhas: linhas.map(l => Array.from(l)), juntar, congelar: 2, larga: true };
  }

  // as mesmas pessoas em lista, uma por linha, com todas as respostas e filtro em cada coluna
  function folhaPessoas(gente) {
    const cab = [['Nome', 30], ['WhatsApp', 18], ['Homem ou mulher', 12], ['Decisão', 17], ['Data da decisão', 13], ['Horário', 10], ['Momento do culto', 18], ['Também preencheu', 38], ['Etapa', 27], ['Boas-vindas', 13], ['Respondeu', 12], ['Vai ficar', 10],
      ['Batizado', 11], ['Precisa do discipulado', 14], ['Membro da AD Brás', 13], ['Quer ser membro', 13], ['Departamento', 22], ['Atende no departamento', 24], ['Integração', 24], ['Por quê (integração)', 40], ['Na Secretaria', 34], ['Por que não vai ficar', 34], ['Onde mora', 24], ['Para qual igreja vai', 26], ['Já aceitou a Jesus (visitante)', 16], ['De qual igreja é (visitante)', 26], ['Comentários', 44], ['Lista', 26]];
    return {
      nome: 'Lista completa', larguras: cab.map(c => c[1]), congelar: 1, filtro: true,
      linhas: [cab.map(c => cel(c[0], 'cab'))].concat(gente.map(p => {
        const fica = p.fica === 'Sim';
        const nao = p.fica === 'Não';
        const f = formDe(p) || {};
        return [cel(p.nome, 'longo'), cel(p.whats), cel(p.genero), cel(DECISAO_CURTA[p.decisao] || p.decisao), celData(p.quando), cel(p.quando ? horaMin(p.quando) : ''), cel(MOMENTO[momento(p)] || ''), cel(p.antes.map(a => (daEntrevista(a) ? 'QR Code, ' : 'Decisões, ') + quandoAntes(a) + ', ' + marcouAntes(a)).join('; '), 'longo'), cel(nomeEtapa(etapa(p)), 'longo'),
          cel(p.boas), cel(p.resposta), cel(p.fica), cel(fica ? ehBatizado(p) ? 'Sim' : p.batizado : ''), cel(fica && p.decisao === RECONCILIOU ? p.discipulado : ''), cel(fica ? ehMembro(p) ? 'Sim' : p.membro : ''), cel(fica && !ehMembro(p) ? p.quer : ''), cel(!fica ? '' : soCongrega(p) ? 'Só quer congregar' : p.depto), cel(fica ? p.resp : '', 'longo'), cel(fica && p.depto && !naSec(p) ? situacaoDep(p) : ''), cel(fica ? p.opiniao : '', 'longo'), cel(fica && temSec(p) ? SITUACAO_SEC[etapaSec(p)] + (p.sec_resp ? ', com ' + p.sec_resp : '') : '', 'longo'),
          cel(nao ? p.motivo : '', 'longo'), cel(nao ? p.mora : '', 'longo'), cel(nao ? p.igreja : '', 'longo'), cel(f.aceitou || ''), cel(f.igreja || '', 'longo'), cel(comentariosTexto(p), 'longo'), cel(p.origem, 'longo')];
      })),
    };
  }

  async function exportar() {
    const R = relatorio;
    if (!R || !R.total) return;
    await baixar(R.nome, () => folhasDe(R), R.pessoas || R.gente ? R.total : 0);
  }
  async function exportarDeps() {
    const enc = S.admin ? encaminhados() : [];
    if (enc.length) await baixar('Departamentos', () => folhasDeps(enc), enc.length);
  }

  // pessoas: quantas vão na planilha (0 = só números)
  async function baixar(titulo, folhas, pessoas) {
    const nome = ('DIM - ' + titulo + ' - ' + dataBr(Date.now())).replace(/[\\/:*?"<>|]/g, '-') + '.xlsx';
    let arq;
    try { arq = new File([window.PlanilhaDIM.montar(folhas())], nome, { type: window.PlanilhaDIM.MIME }); } catch (e) {
      aviso('Não deu para montar a planilha. Atualize a página e tente de novo.');
      return;
    }
    const pronto = () => aviso(pessoas ? 'Planilha pronta com ' + plural(pessoas, 'pessoa', 'pessoas') + '. Tem dados pessoais: guarde com cuidado.' : 'Planilha pronta com os números do painel.', null, null, 6000);
    // no iPhone, abre a folha de compartilhar do aparelho (salvar em Arquivos, abrir no app de planilhas)
    if (!listaPropria() && navigator.canShare && navigator.canShare({ files: [arq] })) {
      try { await navigator.share({ files: [arq] }); pronto(); return; } catch (e) { if (e && e.name === 'AbortError') return; }
    }
    const url = URL.createObjectURL(arq);
    const a = h('a', { href: url, download: nome, hidden: true });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    pronto();
  }

  function renderPainel() {
    const eq = S.modo === 'equipe';
    $('painel-modo').querySelectorAll('[data-modo]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.modo === S.modo)));
    $('metricas').hidden = eq;
    $('painel-resumo').hidden = eq;
    $('equipe-painel').hidden = !eq;
    if (eq) { renderEquipe(); return; }
    prepararFiltros();
    const per = periodo();
    const dep = depDoPainel();
    if (dep) { renderPainelDep(dep, per); return; }
    const F = filtradas(per);
    const total = F.length;
    const P = S.painel;
    relatorio = null;
    $('f-exportar').hidden = !total;
    const filtrando = P.periodo !== 'tudo' || !!P.mom || !!P.pessoa || !!P.dec || !!P.dep;
    resumoPainel((filtrando ? 'Com os filtros: ' + plural(total, 'pessoa', 'pessoas') + ' de ' + fmt(S.pessoas.length)
        : plural(total, 'pessoa', 'pessoas') + ' no sistema'));

    const noDep = F.filter(p => encaminhada(p) && p.fica === 'Sim').length;
    const andamento = F.filter(p => !concluida(p)).length;
    const livres = F.filter(semAtendente).length;
    const paradas = F.filter(atrasado).length;
    const kpis = h('div', { class: 'kpis' + (ATENDIMENTO ? '' : ' kpis-4') }, [
      kpi('Pessoas', total, 'heroi', null, per.txt),
      kpi('Chegaram ao departamento', noDep, '', null, total ? pct(noDep, total) + '% das pessoas' : 'ninguém ainda'),
      kpi('Em andamento', andamento, '', null, 'jornada ainda aberta'),
      !ATENDIMENTO ? null : kpi('Sem atendente', livres, livres ? 'alerta' : '', livres ? 'triangle-alert' : null, livres ? (livres === 1 ? 'precisa' : 'precisam') + ' de alguém da equipe' : 'todas com alguém'),
      kpi('Paradas há 30 dias ou mais', paradas, paradas ? 'alerta' : '', paradas ? 'clock' : null, paradas ? 'jornada sem terminar' : 'nenhuma parada'),
    ]);
    const m = $('metricas');
    if (!total) {
      m.replaceChildren(kpis, h('div', { class: 'vazio' }, [
        icone('chart-column'),
        h('h2', { text: S.pessoas.length ? 'Nada com esses filtros' : 'Ainda não há ninguém' }),
        h('p', { text: S.pessoas.length ? ATENDIMENTO ? 'Mude o período, o momento do culto, a pessoa, a decisão ou o departamento.' : 'Mude o período, o momento do culto, a decisão ou o departamento.' : 'Quando alguém preencher a página, os números aparecem aqui.' }),
        S.pessoas.length ? h('button', { type: 'button', class: 'btn-sec', 'data-acao': 'limpar-painel', text: 'Limpar filtros' }) : null,
      ]));
      return;
    }

    // 1. jornada
    const passos = [
      ['Pessoas registradas', total],
      ['Boas-vindas enviadas', F.filter(p => p.boas === 'Sim').length],
      ['Responderam', F.filter(p => p.resposta === 'Sim').length],
      ['Vão ficar na AD Brás', F.filter(p => p.fica === 'Sim').length],
      ['Chegaram ao departamento', noDep],
      ['Integrados', F.filter(integrada).length],
    ];
    const naoFicam = F.filter(saiu).length;
    const cJornada = card('Jornada', 'Quantas pessoas passaram por cada etapa', barras(passos.map(x => ({
      rot: x[0], n: x[1], dica: x[0] + ': ' + plural(x[1], 'pessoa', 'pessoas') + ' · ' + pct(x[1], total) + '% das pessoas',
    })), total), {
      id: 'c-jornada',
      nota: naoFicam ? (naoFicam === 1 ? '1 pessoa não vai ficar.' : fmt(naoFicam) + ' pessoas não vão ficar.') : '',
      tabela: tabela(['Etapa', 'Pessoas', '% do total'], passos.map(x => [x[0], fmt(x[1]), pct(x[1], total) + '%'])),
    });

    // 2. ao longo do tempo, 3. decisões (com o filtro numa só, o número já está no topo) e membros
    const tempo = cardTempo(F, per, p => p.quando, 'Pessoas', 'pessoa', 'pessoas', 'Quem não tem data não entra aqui.');
    const tipo = P.dec ? null : cardTipo(F);
    const membros = cardMembros(F, true);
    const culto = cardCulto(filtradas(per, true)); // compara os dois momentos, mesmo com um deles escolhido no filtro

    // 4. por departamento
    const porDep = depsPainel().map(d => {
      const L = F.filter(p => estaEm(p, d));
      return { rot: d, n: L.length, sem: L.filter(p => aguardaEm(p, fluxoDep(d)) && !respEm(p, fluxoDep(d))).length };
    });
    const comGente = porDep.filter(x => x.n).sort((a, b) => b.n - a.n || a.rot.localeCompare(b.rot, 'pt-BR'));
    const vazios = porDep.filter(x => !x.n && S.deps.indexOf(x.rot) >= 0).map(x => x.rot);
    const maxD = comGente.length ? comGente[0].n : 0;
    const cDep = card('Por departamento', 'Pessoas encaminhadas a cada departamento', comGente.length
      ? barras(comGente.map(x => ({ rot: x.rot, n: x.n, dica: x.rot + ': ' + plural(x.n, 'pessoa', 'pessoas') + (x.sem ? ' · ' + fmt(x.sem) + ' esperando atendimento' : '') })), maxD)
      : vazioCard('Ninguém foi encaminhado a um departamento com esses filtros.'), {
      id: 'c-dep', largo: true,
      nota: [F.some(emOutro) ? NOTA_DOIS : '', F.some(foiDisc) ? NOTA_DISC : '', comGente.length && vazios.length && !P.dep ? 'Ainda sem ninguém: ' + vazios.join(', ') + '.' : ''].filter(Boolean).join(' '),
      tabela: comGente.length ? tabela(['Departamento', 'Pessoas', 'Esperando atendimento'], comGente.map(x => [x.rot, fmt(x.n), fmt(x.sem)])) : null,
    });

    // 5. por pessoa da equipe: tabela no computador, lista no celular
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
    if (!P.pessoa || P.pessoa === NINGUEM) gente.push(contas('Sem atendente', F.filter(semAtendente), true));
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

    m.replaceChildren(kpis, h('div', { class: 'cards' }, [culto && culto.card, tipo && tipo.card, cJornada, tempo.card, membros.card, cDep, ATENDIMENTO ? cEquipe : null]));
    // vão para a planilha os números da tela e, para o admin (o único que vê este painel), as pessoas que eles contam
    relatorio = {
      nome: [P.mom ? MOMENTO[P.mom] : '', P.dep === SEM_DEP ? 'Sem departamento ainda' : '', P.dec ? DECISAO_CURTA[P.dec] : ''].filter(Boolean).join(', ') || 'Geral', per: per, total: total, pessoas: null, gente: S.admin ? F.slice().sort(porData) : null,
      culto: culto && culto.dados, mom: P.mom,
      tabelas: [
        { tit: 'Resumo', cab: ['Indicador', 'Pessoas', '% do total'], linhas: [
          ['Pessoas registradas', total, { pct: 1 }], ['Chegaram ao departamento', noDep, { pct: noDep / total }],
          ['Em andamento', andamento, { pct: andamento / total }], ['Paradas há 30 dias ou mais', paradas, { pct: paradas / total }],
        ] },
        { tit: 'Jornada', cab: ['Etapa', 'Pessoas', '% do total'], linhas: passos.map(x => [x[0], x[1], { pct: x[1] / total }]).concat([['Não vão ficar', naoFicam, { pct: naoFicam / total }]]) },
        culto && !P.mom ? culto.resumo : null, tempo.tabela, tipo && tipo.tabela, membros.tabela,
        comGente.length ? { tit: 'Por departamento', cab: ['Departamento', 'Pessoas', 'Esperando atendimento'], linhas: comGente.map(x => [x.rot, x.n, x.sem]) } : null,
      ].filter(Boolean),
    };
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
    $('f-mom').addEventListener('change', e => { P().mom = e.target.value; renderPainel(); });
    $('f-pessoa').addEventListener('change', e => { P().pessoa = e.target.value; renderPainel(); });
    $('f-dec').addEventListener('change', e => { P().dec = e.target.value; renderPainel(); });
    $('f-dep').addEventListener('change', e => { P().dep = e.target.value; renderPainel(); });
    $('f-de').addEventListener('change', e => { P().de = lerDataCampo(e.target.value) ? e.target.value : ''; renderPainel(); });
    $('f-ate').addEventListener('change', e => { P().ate = lerDataCampo(e.target.value) ? e.target.value : ''; renderPainel(); });
    const limparPainel = () => { S.painel = Object.assign({}, PAINEL_PADRAO); renderPainel(); $('f-periodo').focus(); };
    $('f-limpar').addEventListener('click', limparPainel);
    $('f-exportar').addEventListener('click', exportar);
    $('d-exportar').addEventListener('click', exportarDeps);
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


  /* ---------------- equipe e acessos (só admin) ---------------- */

  const numero = v => (typeof v === 'number' && isFinite(v) && v > 0 ? Math.round(v) : 0);
  function haQuanto(ms) {
    const min = Math.floor((Date.now() - ms) / 6e4);
    if (min < 1) return 'agora';
    if (min < 60) return 'há ' + plural(min, 'minuto', 'minutos');
    const hs = Math.floor(min / 60);
    if (hs < 24) return 'há ' + plural(hs, 'hora', 'horas');
    return 'em ' + dataBr(ms);
  }

  function lerEquipe(r) {
    return {
      membros: (Array.isArray(r.membros) ? r.membros : [])
        .filter(m => m && typeof m.usuario === 'string' && /^[a-z0-9.]{3,40}$/.test(m.usuario) && typeof m.nome === 'string')
        .map(m => ({ usuario: m.usuario, nome: limpar(m.nome, 60), admin: m.admin === true, mestre: m.mestre === true,
          depto: m.admin !== true && typeof m.depto === 'string' ? limpar(m.depto, 60) : '',
          acesso: ['sem', 'provisoria', 'ativo'].indexOf(m.acesso) >= 0 ? m.acesso : 'sem' })),
      planilhas: (Array.isArray(r.planilhas) ? r.planilhas : []).filter(x => x && typeof x.nome === 'string').map(x => ({
        nome: limpar(x.nome, 60), etiqueta: typeof x.etiqueta === 'string' ? limpar(x.etiqueta, 30) : '',
        ultima: typeof x.ultima === 'number' && isFinite(x.ultima) ? x.ultima : null,
        pessoas: numero(x.pessoas), fora: numero(x.fora), repetidas: numero(x.repetidas), juntas: numero(x.juntas),
      })),
      lixeira: (Array.isArray(r.lixeira) ? r.lixeira : []).filter(x => x && typeof x.id === 'string' && ID_OK.test(x.id) && typeof x.nome === 'string').map(x => ({
        id: x.id, nome: limpar(x.nome, 80), decisao: typeof x.decisao === 'string' ? x.decisao : '',
        etiqueta: typeof x.etiqueta === 'string' ? limpar(x.etiqueta, 30) : '',
        apagado: typeof x.apagado === 'number' && isFinite(x.apagado) ? x.apagado : null, por: typeof x.por === 'string' ? limpar(x.por, 60) : '',
      })),
    };
  }

  async function carregarEquipe() {
    if (S.eqCarregando || !S.token) return;
    S.eqCarregando = true;
    if (!S.eq) renderEquipe();
    try {
      const r = await api({ acao: 'equipe', token: S.token });
      if (r.ok) { S.eq = lerEquipe(r); S.eqErro = ''; } else S.eqErro = msgDe(r, 'Não deu para carregar a equipe.');
    } catch (e) {
      if (e.sessao) { S.eqCarregando = false; return; }
      S.eqErro = 'Sem conexão. Confira a internet e tente de novo.';
    }
    S.eqCarregando = false;
    if (S.aba === 'painel' && S.modo === 'equipe' && document.body.dataset.tela === 'app') renderEquipe();
  }

  // pedido de admin: a resposta já traz a equipe atualizada (e a senha provisória, quando há)
  async function acaoEquipe(corpo) {
    const r = await api(Object.assign({ token: S.token }, corpo));
    if (r.ok && Array.isArray(r.membros)) S.eq = lerEquipe(r);
    const a = r.ok && r.acesso;
    if (a && typeof a.usuario === 'string' && typeof a.senha === 'string' && /^[a-z0-9-]{8,40}$/.test(a.senha)) {
      S.acessoNovo = { nome: limpar(a.nome, 60), usuario: a.usuario, senha: a.senha };
    }
    return r;
  }

  // o que estava em foco volta para o mesmo lugar depois de desenhar de novo
  function focarDepois(id) {
    setTimeout(() => { const el = $(id); if (el) el.focus({ preventScroll: false }); }, 0);
  }

  function renderEquipe() {
    const box = $('equipe-painel');
    const ativo = document.activeElement && box.contains(document.activeElement) ? document.activeElement.id : '';
    if (!S.eq) {
      box.replaceChildren(S.eqErro
        ? h('div', { class: 'vazio' }, [icone('triangle-alert'), h('h2', { text: 'Não deu para carregar' }), h('p', { text: S.eqErro }),
          h('button', { type: 'button', class: 'btn-sec', id: 'eq-tentar', 'data-eq': 'recarregar', text: 'Tentar de novo' })])
        : h('p', { class: 'status', text: 'Carregando a equipe…' }));
      if (S.eqErro && ativo) focarDepois(ativo);
      return;
    }
    // no computador, duas colunas: a equipe de um lado; planilhas e segurança do outro
    box.replaceChildren(
      h('div', { class: 'eq-col' }, [S.acessoNovo ? cardAcesso(S.acessoNovo) : null, cardEquipe()]),
      h('div', { class: 'eq-col' }, [cardPlanilhas(), cardLixeira(), cardSeguranca()]));
    if (ativo && $(ativo)) $(ativo).focus({ preventScroll: true });
  }

  function cardAcesso(a) {
    const usuario = h('dd');
    usuario.textContent = a.usuario; // sem troca de hífen nem espaço: é para copiar igual
    const senha = h('dd', { class: 'eq-senha' });
    senha.textContent = a.senha;
    return h('section', { class: 'card eq-novo-acesso', 'aria-labelledby': 'eq-acesso-tit' }, [
      h('div', { class: 'card-cab' }, [
        h('h2', { class: 'card-tit', id: 'eq-acesso-tit', text: 'Acesso de ' + a.nome }),
        h('p', { class: 'card-sub', text: 'Mande em mensagem particular. Esta senha só aparece agora.' }),
      ]),
      h('dl', { class: 'eq-cred' }, [h('dt', { text: 'Usuário' }), usuario, h('dt', { text: 'Senha provisória' }), senha]),
      h('div', { class: 'eq-botoes' }, [
        h('button', { type: 'button', class: 'btn-sec', id: 'eq-pronto', 'data-eq': 'fechar-acesso', text: 'Pronto' }),
        h('button', { type: 'button', class: 'pill', id: 'eq-copiar', 'data-eq': 'copiar' }, [icone('copy'), h('span', { text: 'Copiar usuário e senha' })]),
      ]),
      h('p', { class: 'card-nota', text: 'No primeiro acesso, a pessoa cria a própria senha e esta deixa de valer.' }),
    ]);
  }

  const TXT_ACESSO = { sem: 'Sem acesso', provisoria: 'Senha provisória, ainda não entrou', ativo: 'Com acesso' };
  function cardEquipe() {
    const E = S.eq;
    const filhos = [h('div', { class: 'card-cab eq-cab' }, [
      h('div', null, [
        h('h2', { class: 'card-tit', id: 'eq-tit', text: 'Equipe' }),
        h('p', { class: 'card-sub', text: plural(E.membros.length, 'pessoa', 'pessoas') + ' com acesso ou à espera dele' }),
      ]),
      S.eqNovo ? null : h('button', { type: 'button', class: 'pill', id: 'eq-add', 'data-eq': 'novo' }, [icone('user-plus'), h('span', { text: 'Adicionar' })]),
    ])];
    if (S.eqNovo) filhos.push(formNovo());
    const sem = E.membros.filter(m => !m.admin && !m.depto);
    if (sem.length) {
      filhos.push(h('p', { class: 'eq-aviso' }, [icone('triangle-alert'), h('span', { text: (sem.length === 1 ? sem[0].nome + ' está sem acesso escolhido e ainda não vê ninguém.'
        : fmt(sem.length) + ' pessoas estão sem acesso escolhido e ainda não veem ninguém.') + ' Toque no nome e escolha o acesso.' })]));
    }
    // uma seção para cada tipo de acesso; quem ainda não tem acesso escolhido vem antes, porque pede uma decisão
    const ordemDep = m => { const i = acessos().indexOf(m.depto); return i < 0 ? 99 : i; };
    const secoes = [
      ['sem', 'Falta escolher o acesso', sem],
      ['adm', 'ADM', E.membros.filter(m => m.admin)],
      ['atende', 'Atendimento', E.membros.filter(m => !m.admin && m.depto === ATENDE)],
      ['deps', 'Departamentos', E.membros.filter(m => !m.admin && m.depto && m.depto !== ATENDE).sort((a, b) => ordemDep(a) - ordemDep(b) || a.nome.localeCompare(b.nome, 'pt-BR'))],
    ].filter(s => s[2].length);
    const linha = m => {
      const eu = m.usuario === S.usuario;
      const aberto = S.eqAberto === m.usuario;
      const li = h('li', { class: 'eq-item' });
      li.append(h('button', {
        type: 'button', class: 'eq-btn', id: 'eq-m-' + m.usuario, 'data-membro': m.usuario,
        'aria-expanded': String(aberto), 'aria-controls': 'eq-ac-' + m.usuario,
      }, [
        h('span', { class: 'av' + (eu ? ' av-eu' : ''), 'aria-hidden': 'true', text: iniciais(m.nome) }),
        h('span', { class: 'l-txt' }, [
          h('span', { class: 'l-nome', text: m.nome }),
          h('span', { class: 'l-sub' }, [m.usuario, h('span', { class: 'eq-ponto', text: ' · ' }), h('span', { class: 'eq-st eq-st-' + m.acesso, text: TXT_ACESSO[m.acesso] })]),
          // o tipo de acesso é o título da seção; aqui só o departamento, quando o nome da conta já não diz qual é
          !m.admin && m.depto && m.depto !== ATENDE && m.depto !== m.nome ? h('span', { class: 'eq-dep' }, [icone(icDepto(m.depto)), h('span', { text: m.depto })]) : null,
        ]),
        h('span', { class: 'eq-tags' }, eu ? h('span', { class: 'tag tag-origem', text: 'Você' }) : null),
        icone('chevron-right', 'chev'),
      ]));
      if (aberto) li.append(acoesDe(m, eu));
      return li;
    };
    secoes.forEach(([k, tit, gente]) => filhos.push(h('section', { class: 'eq-secao', 'aria-labelledby': 'eq-sec-' + k }, [
      h('h3', { class: 'eq-sec' + (k === 'sem' ? ' sem' : ''), id: 'eq-sec-' + k }, [h('span', { text: tit }), h('span', { class: 'kcab-n', text: String(gente.length), 'aria-label': plural(gente.length, 'pessoa', 'pessoas') })]),
      h('ul', { class: 'g eq-lista', 'aria-labelledby': 'eq-sec-' + k }, gente.map(linha)),
    ])));
    filhos.push(h('p', { class: 'card-nota', text: 'Alguém esqueceu a senha? Toque na pessoa e escolha "Dar uma senha provisória nova". A senha antiga para de valer na hora e, no próximo acesso, a pessoa cria a dela.' }));
    return h('section', { class: 'card', 'aria-labelledby': 'eq-tit' }, filhos);
  }

  // o que uma conta que não é admin pode ver: todas as pessoas (atendimento) ou um departamento
  const acessos = () => [ATENDE].concat(S.admin ? S.deps : S.depsTodos);
  const dicaAcesso = d => (d === SECRETARIA ? 'Vê quem marcou que quer ser membro, em qualquer etapa, e quem foi mandado para a Secretaria. Preenche as fichas e vê o painel dela.' : d === ATENDE ? 'Vê quem está atendendo e quem ainda está sem atendente. Preenche as fichas e passa de etapa. Não vê o painel, não mexe na equipe e não apaga fichas.'
    : d ? 'Vê só as fichas e o painel deste departamento.' : 'Atendimento vê todo mundo. Um departamento vê só as pessoas dele. A Secretaria vê também quem quer ser membro.');

  function formNovo() {
    const nome = h('input', {
      id: 'eq-nome', class: 'campo', type: 'text', maxlength: '60', autocomplete: 'off', autocapitalize: 'words', spellcheck: 'false',
      enterkeyhint: 'done', placeholder: 'Ex.: Maria Souza', 'aria-describedby': 'eq-nome-dica eq-form-erro',
    });
    nome.value = S.eqNome;
    const adm = h('input', { type: 'checkbox', id: 'eq-admin' });
    adm.checked = S.eqAdminNovo;
    const dep = h('select', { id: 'eq-depto', 'aria-label': 'Acesso', 'aria-describedby': 'eq-depto-dica eq-form-erro' });
    dep.append(h('option', { value: '', disabled: true, text: 'Escolha o acesso' }));
    acessos().forEach(d => dep.append(h('option', { value: d, text: d })));
    dep.value = acessos().indexOf(S.eqDepNovo) >= 0 ? S.eqDepNovo : '';
    return h('form', { class: 'eq-form', id: 'eq-form', novalidate: true, 'aria-label': 'Adicionar pessoa à equipe' }, [
      h('label', { class: 'rot', for: 'eq-nome', text: 'Nome e sobrenome' }),
      nome,
      h('p', { class: 'nota-campo', id: 'eq-nome-dica', text: 'O usuário sai do nome, no formato nome.sobrenome.' }),
      h('label', { class: 'eq-check', for: 'eq-admin' }, [adm, h('span', { text: 'Admin: vê todos os departamentos e dá acessos' })]),
      S.eqAdminNovo ? null : h('div', { class: 'eq-depto' }, [
        h('span', { class: 'rot', 'aria-hidden': 'true', text: 'Acesso' }),
        h('label', { class: 'filtro' }, [icone(dep.value === ATENDE ? 'users' : icDepto(dep.value)), h('span', { class: 'filtro-val' + (dep.value ? '' : ' vaga'), 'aria-hidden': 'true', text: dep.value || 'Escolha o acesso' }), dep, icone('chevron-down', 'seta')]),
        h('p', { class: 'nota-campo', id: 'eq-depto-dica', text: dicaAcesso(dep.value) }),
      ]),
      h('p', { class: 'erro', id: 'eq-form-erro', role: 'alert' }),
      h('div', { class: 'eq-botoes' }, [
        h('button', { type: 'button', class: 'btn-sec', id: 'eq-cancelar', 'data-eq': 'cancelar-novo', text: 'Cancelar' }),
        h('button', { type: 'submit', class: 'pill', id: 'eq-enviar', disabled: S.eqEnviando || null, text: S.eqEnviando ? 'Adicionando…' : 'Adicionar e criar senha' }),
      ]),
    ]);
  }

  function acoesDe(m, eu) {
    const box = h('div', { class: 'eq-acoes', id: 'eq-ac-' + m.usuario });
    const b = (ic, txt, acao, perigo) => h('button', {
      type: 'button', class: 'eq-ac' + (perigo ? ' perigo' : ''), id: 'eq-a-' + acao + '-' + m.usuario, 'data-acao-eq': acao, 'data-usuario': m.usuario,
    }, [icone(ic), h('span', { text: txt })]);
    if (eu) {
      box.append(b('circle-user', 'Abrir o meu perfil', 'perfil'));
      box.append(h('p', { class: 'eq-nota', text: 'Esta é a sua conta. No seu perfil você muda o seu nome, e a senha fica no menu da sua conta, no alto.' }));
      return box;
    }
    if (m.mestre) { // o admin mestre: os outros só dão uma senha provisória nova (se ele esquecer a dele)
      box.append(b('key-round', m.acesso === 'sem' ? 'Criar senha provisória' : 'Dar uma senha provisória nova', 'senha'));
      box.append(h('p', { class: 'eq-nota', text: 'Esta é a conta do admin principal. O resto dela só muda por quem usa esta conta.' }));
      return box;
    }
    box.append(...[
      b('user-pen', 'Mudar o nome', 'nome'),
      b('key-round', m.acesso === 'sem' ? 'Criar senha provisória' : 'Dar uma senha provisória nova', 'senha'),
      m.admin ? null : b('arrow-right-left', m.depto ? 'Mudar o acesso' : 'Escolher o acesso', 'depto'),
      b('user-check', m.admin ? 'Deixar de ser admin' : 'Tornar admin', 'admin'),
      m.acesso === 'sem' ? null : b('log-out', 'Tirar o acesso', 'tirar', true),
      b('x', 'Tirar da equipe', 'remover', true),
    ].filter(Boolean));
    return box;
  }

  function cardPlanilhas() {
    const P = S.eq.planilhas;
    const linha = x => {
      const partes = [plural(x.pessoas, 'pessoa', 'pessoas')];
      partes.push(x.ultima ? 'lista recebida ' + haQuanto(x.ultima) : 'ainda não mandou a lista');
      if (x.fora) partes.push(plural(x.fora, 'saiu da planilha', 'saíram da planilha') + ' (a cópia fica)');
      if (x.repetidas) partes.push(plural(x.repetidas, 'linha repetida ignorada', 'linhas repetidas ignoradas'));
      if (x.juntas) partes.push(plural(x.juntas, 'cadastro está no card da mesma pessoa', 'cadastros estão no card da mesma pessoa'));
      return partes.join(' · ');
    };
    const parada = x => !x.ultima || Date.now() - x.ultima > DIA;
    return h('section', { class: 'card', 'aria-labelledby': 'pl-tit' }, [
      h('div', { class: 'card-cab' }, [
        h('h2', { class: 'card-tit', id: 'pl-tit', text: 'Planilhas de decisões' }),
        h('p', { class: 'card-sub', text: 'De onde chegam as pessoas. O sistema guarda uma cópia: se a linha ou a planilha for apagada, a pessoa continua aqui.' }),
      ]),
      P.length
        ? h('ul', { class: 'g eq-pl' }, P.map(x => h('li', { class: 'celula' }, [
          icone('sheet', 'eq-ic'),
          h('span', { class: 'cel-txt' }, [
            h('span', { class: 'eq-pl-nome', text: x.nome }),
            h('small', { class: parada(x) ? 'alerta' : null, text: linha(x) + (parada(x) && x.ultima ? '. Faz mais de um dia que a planilha não manda a lista.' : '') }),
            x.etiqueta ? h('span', { class: 'tag tag-origem eq-pl-tag', text: x.etiqueta }) : null,
          ]),
        ])))
        : h('p', { class: 'card-vazio', text: 'Nenhuma planilha ligada ainda. Quem cuida do sistema faz essa ligação.' }),
    ]);
  }

  function cardSeguranca() {
    return h('section', { class: 'card', 'aria-labelledby': 'seg-tit' }, [
      h('div', { class: 'card-cab' }, [
        h('h2', { class: 'card-tit', id: 'seg-tit', text: 'Segurança' }),
        h('p', { class: 'card-sub', text: 'Para quando um aparelho for perdido ou uma senha vazar.' }),
      ]),
      h('div', { class: 'g eq-seg' }, [
        h('button', { type: 'button', class: 'celula acao-linha', id: 'eq-desconectar', 'data-eq': 'desconectar' }, [
          icone('log-out'), h('span', { class: 'cel-txt' }, ['Desconectar todos os aparelhos', h('small', { text: 'Todo mundo entra de novo, inclusive você.' })]),
        ]),
      ]),
    ]);
  }

  // fichas apagadas: nada some de vez; um toque em Restaurar e a ficha volta para a lista como estava
  function cardLixeira() {
    const L = S.eq.lixeira;
    return h('section', { class: 'card', 'aria-labelledby': 'lx-tit' }, [
      h('div', { class: 'card-cab' }, [
        h('h2', { class: 'card-tit', id: 'lx-tit', text: 'Lixeira' }),
        h('p', { class: 'card-sub', text: 'Fichas apagadas ficam guardadas aqui. Restaurar devolve a ficha para a lista, com todo o acompanhamento.' }),
      ]),
      L.length
        ? h('ul', { class: 'g eq-lx' }, L.map(x => h('li', { class: 'celula' }, [
          h('span', { class: 'cel-txt' }, [
            h('span', { class: 'eq-pl-nome', text: x.nome }),
            h('small', { text: (x.apagado ? 'Apagada em ' + dataBr(x.apagado) : 'Apagada') + (x.por ? ' por ' + x.por : '') }),
          ]),
          h('button', {
            type: 'button', class: 'btn-sec eq-restaurar', id: 'lx-' + x.id, 'data-eq': 'restaurar', 'data-lx': x.id, 'aria-label': 'Restaurar a ficha de ' + x.nome,
          }, [icone('rotate-ccw'), h('span', { text: 'Restaurar' })]),
        ])))
        : h('p', { class: 'card-vazio', text: 'Nenhuma ficha apagada.' }),
    ]);
  }

  async function adicionarMembro() {
    if (S.eqEnviando) return;
    const nome = limpar($('eq-nome').value, 60);
    const erro = $('eq-form-erro');
    if (nome.split(' ').filter(Boolean).length < 2 || !/\p{L}/u.test(nome)) {
      tx(erro, 'Escreva o nome e o sobrenome.');
      $('eq-nome').focus();
      return;
    }
    S.eqNome = nome;
    S.eqAdminNovo = $('eq-admin').checked;
    if (!S.eqAdminNovo && acessos().indexOf(S.eqDepNovo) < 0) {
      tx(erro, 'Escolha o acesso desta pessoa.');
      $('eq-depto').focus();
      return;
    }
    S.eqEnviando = true;
    renderEquipe();
    let r = null;
    try { r = await acaoEquipe({ acao: 'equipeNova', nome, admin: S.eqAdminNovo, depto: S.eqAdminNovo ? '' : S.eqDepNovo }); } catch (e) { if (e.sessao) { S.eqEnviando = false; return; } }
    S.eqEnviando = false;
    if (r && r.ok) {
      S.eqNovo = false;
      S.eqNome = '';
      S.eqAdminNovo = false;
      S.eqDepNovo = '';
      renderEquipe();
      focarDepois('eq-copiar');
      recarregar(false);
      return;
    }
    renderEquipe();
    tx($('eq-form-erro'), r ? msgDe(r, 'Não deu para adicionar.') : 'Sem conexão. Confira a internet e tente de novo.');
    focarDepois('eq-nome');
  }

  async function acaoMembro(acao, usuario) {
    const m = S.eq && S.eq.membros.find(x => x.usuario === usuario);
    if (!m) return;
    const nome = primeiroNome(m.nome);
    const volta = 'eq-m-' + usuario;
    if (acao === 'nome') { mudarNome(m, volta); return; }
    if (acao === 'perfil') { abrirPerfil('eq-a-perfil-' + usuario); return; }
    let o = null;
    if (acao === 'senha' && m.acesso === 'sem') {
      try {
        const r = await acaoEquipe({ acao: 'equipeSenha', usuario });
        if (r.ok) { renderEquipe(); focarDepois('eq-copiar'); } else aviso(msgDe(r, 'Não deu certo. Tente de novo.'));
      } catch (e) { if (!e.sessao) aviso('Sem conexão. Confira a internet e tente de novo.'); }
      return;
    }
    if (acao === 'senha') {
      o = { tit: m.acesso === 'sem' ? 'Criar a senha de ' + nome + '?' : 'Dar uma senha provisória nova a ' + nome + '?',
        txt: m.acesso === 'sem' ? 'A senha aparece uma vez, para você mandar.' : 'A senha de agora deixa de valer e a conta sai de todos os aparelhos.',
        sim: 'Criar a senha', corpo: { acao: 'equipeSenha' }, foco: 'eq-copiar' };
    } else if (acao === 'admin' && !m.admin) {
      o = { tit: 'Tornar ' + nome + ' admin?', txt: 'Admins veem todos os departamentos, dão acessos e mexem na equipe.', sim: 'Tornar admin',
        corpo: { acao: 'equipeAdmin', admin: true }, ok: nome + ' agora é admin' };
    } else if (acao === 'admin') {
      o = { tit: 'Tirar o admin de ' + nome + '?', txt: 'Escolha o que ' + nome + ' vai ver: ' + ATENDE + ' (quem está atendendo e quem está sem ninguém) ou um departamento.',
        sim: 'Tirar o admin', corpo: { acao: 'equipeAdmin', admin: false }, ok: nome + ' não é mais admin', dep: '' };
    } else if (acao === 'depto') {
      o = { tit: m.depto ? 'Mudar o acesso de ' + nome : 'Escolher o acesso de ' + nome, txt: dicaAcesso(''),
        sim: 'Salvar', corpo: { acao: 'equipeDepto' }, ok: 'Acesso salvo', dep: m.depto };
    } else if (acao === 'tirar') {
      o = { tit: 'Tirar o acesso de ' + nome + '?', txt: 'A conta sai de todos os aparelhos e a senha deixa de valer. Dá para criar outra depois.',
        sim: 'Tirar o acesso', perigo: true, corpo: { acao: 'equipeTirar' }, ok: nome + ' está sem acesso' };
    } else if (acao === 'remover') {
      o = { tit: 'Tirar ' + nome + ' da equipe?', txt: ATENDIMENTO ? 'Sai da lista de quem atende e perde o acesso. Os atendimentos e o histórico ficam guardados.' : 'Perde o acesso ao sistema. O histórico fica guardado.',
        sim: 'Tirar da equipe', perigo: true, corpo: { acao: 'equipeRemover' }, ok: nome + ' saiu da equipe', fecha: true };
    }
    if (!o) return;
    dialogo({
      ic: o.ic || (o.perigo ? '' : 'shield-check'), tit: o.tit, txt: o.txt, sim: o.sim, perigo: o.perigo, volta,
      campos: o.dep == null ? [] : [{ k: 'depto', rot: 'Acesso', tipo: 'escolha', valor: o.dep, opcoes: acessos().map(d => ({ v: d, t: d })) }],
      validar: v => (o.dep == null ? '' : !v[0] ? ['Escolha o acesso.', 'depto'] : v[0] === o.dep ? ['Este já é o acesso da pessoa. Escolha outro ou toque em Cancelar.', 'depto'] : ''),
      acao: v => acaoEquipe(Object.assign({ usuario }, o.corpo, o.dep == null ? null : { depto: v[0] })),
      feito: () => {
        if (o.fecha) S.eqAberto = '';
        renderEquipe();
        if (o.ok) aviso(o.ok);
        focarDepois(o.foco || (o.fecha ? 'eq-add' : volta));
        if (o.fecha) recarregar(false);
      },
    });
  }

  // o nome que aparece no sistema muda; o usuário de entrar continua o mesmo
  function mudarNome(m, volta) {
    const eu = m.usuario === S.usuario;
    const campos = [{ rot: 'Nome e sobrenome', tipo: 'text', valor: m.nome }];
    dialogo({
      ic: 'user-pen', tit: eu ? 'Mudar o seu nome' : 'Mudar o nome de ' + primeiroNome(m.nome),
      txt: 'O nome novo aparece em todo o sistema' + (ATENDIMENTO ? ', inclusive nas fichas que ' + (eu ? 'você atende' : 'a pessoa atende') : '') +
        '. Para entrar, o usuário continua ' + m.usuario + '.',
      sim: 'Salvar o nome', volta, campos,
      validar: v => {
        const n = limpar(v[0], 60);
        if (n.split(' ').filter(Boolean).length < 2 || !/\p{L}/u.test(n)) return 'Escreva o nome e o sobrenome.';
        if (n === m.nome) return 'O nome continua o mesmo. Escreva o nome novo.';
        return '';
      },
      acao: v => acaoEquipe({ acao: 'equipeNome', usuario: m.usuario, nome: limpar(v[0], 60) }),
      feito: () => {
        renderEquipe();
        aviso('Nome trocado');
        focarDepois(volta);
        recarregar(false);
      },
    });
  }

  function copiarAcesso() {
    const a = S.acessoNovo;
    if (!a) return;
    const texto = 'Acesso ao sistema do DIM\nhttps://elloeterno.com.br/DIM/\nUsuário: ' + a.usuario + '\nSenha provisória: ' + a.senha +
      '\nNo primeiro acesso, você cria a sua senha.';
    const ok = () => aviso('Copiado. Agora é só colar na conversa com ' + primeiroNome(a.nome) + '.');
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(texto).then(ok, () => aviso('Não deu para copiar. Selecione o usuário e a senha na tela.'));
    else aviso('Não deu para copiar. Selecione o usuário e a senha na tela.');
  }

  function ligarEquipe() {
    $('painel-modo').addEventListener('click', e => {
      const b = e.target.closest('[data-modo]');
      if (!b || b.dataset.modo === S.modo) return;
      S.modo = b.dataset.modo;
      render();
      if (S.modo === 'equipe') carregarEquipe();
    });
    const box = $('equipe-painel');
    box.addEventListener('click', e => {
      const t = e.target.closest('button');
      if (!t || !box.contains(t)) return;
      if (t.dataset.membro) {
        S.eqAberto = S.eqAberto === t.dataset.membro ? '' : t.dataset.membro;
        renderEquipe();
        $('eq-m-' + t.dataset.membro).focus({ preventScroll: true });
        return;
      }
      if (t.dataset.acaoEq) { acaoMembro(t.dataset.acaoEq, t.dataset.usuario); return; }
      const q = t.dataset.eq;
      if (q === 'novo') { S.eqNovo = true; renderEquipe(); focarDepois('eq-nome'); }
      else if (q === 'cancelar-novo') { S.eqNovo = false; S.eqNome = ''; S.eqAdminNovo = false; S.eqDepNovo = ''; renderEquipe(); focarDepois('eq-add'); }
      else if (q === 'copiar') copiarAcesso();
      else if (q === 'fechar-acesso') { S.acessoNovo = null; renderEquipe(); focarDepois('eq-tit'); }
      else if (q === 'recarregar') carregarEquipe();
      else if (q === 'desconectar') {
        dialogo({
          ic: 'log-out', tit: 'Desconectar todos os aparelhos?', txt: 'Todo mundo, inclusive você, vai precisar entrar de novo com usuário e senha.',
          sim: 'Desconectar todos', perigo: true, volta: 'eq-desconectar',
          acao: () => api({ acao: 'desconectarTodos', token: S.token }),
          feito: () => sessaoCaiu('Todos os aparelhos saíram, inclusive este. Entre de novo.'),
        });
      } else if (q === 'restaurar' && t.dataset.lx && !t.disabled) {
        const x = S.eq.lixeira.find(y => y.id === t.dataset.lx);
        t.disabled = true;
        restaurarFicha(t.dataset.lx, x && x.nome).then(() => focarDepois('lx-tit'));
      }
    });
    box.addEventListener('submit', e => { if (e.target.id === 'eq-form') { e.preventDefault(); adicionarMembro(); } });
    box.addEventListener('input', e => {
      if (e.target.id === 'eq-nome') { S.eqNome = e.target.value; tx($('eq-form-erro'), ''); }
      if (e.target.id === 'eq-admin') S.eqAdminNovo = e.target.checked;
    });
    box.addEventListener('change', e => {
      if (e.target.id === 'eq-admin') { S.eqAdminNovo = e.target.checked; renderEquipe(); } // admin não tem departamento: o campo sai
      if (e.target.id === 'eq-depto') { S.eqDepNovo = e.target.value; renderEquipe(); }
    });
    box.addEventListener('keydown', e => {
      if (e.key === 'Escape' && S.eqNovo && e.target.closest && e.target.closest('#eq-form')) { S.eqNovo = false; renderEquipe(); focarDepois('eq-add'); }
    });
  }

  /* ---------------- listas de escolha no estilo do sistema ---------------- */
  // No computador (mouse), um <select> abre esta lista em vez da lista do Windows. No celular fica a do
  // próprio aparelho (no iPhone, a roleta). O <select> continua guardando o valor e avisando a mudança.
  const LISTA = { sel: null, el: null, itens: [], ativo: -1, busca: '', buscaAte: 0 };
  const listaPropria = () => window.matchMedia('(pointer: fine)').matches;
  const separaAntes = v => v === NINGUEM || v === SEM_DEP || v === 'datas';
  const grupoTag = v => (/^[od]\|/.test(v) ? v[0] : ''); // no filtro por tags, uma linha separa o que marcou, de onde veio e o departamento

  function abrirLista(sel) {
    fecharLista(false);
    const el = h('div', { class: 'lista-op', id: 'lista-op', role: 'listbox', tabindex: '-1', 'aria-label': sel.getAttribute('aria-label') || '' });
    const itens = [];
    const ops = Array.from(sel.options);
    ops.forEach((o, i) => {
      if (o.disabled) { if (o.text) el.append(h('p', { class: 'lista-cab', 'aria-hidden': 'true', text: o.text })); return; }
      const primeiroTudo = i === 1 && ops[0].value === '' && !ops[0].disabled;
      if (itens.length && (separaAntes(o.value) || primeiroTudo || grupoTag(o.value) !== grupoTag(ops[i - 1].value))) el.append(h('div', { class: 'lista-sep', role: 'separator' }));
      const it = h('div', { class: 'lista-item', role: 'option', id: 'lista-op-' + itens.length, 'aria-selected': String(o.selected) },
        [icone('check', 'lista-ok'), o.value.indexOf('m|') === 0 ? h('span', { class: 'sw dc' + DECISOES.indexOf(o.value.slice(2)), 'aria-hidden': 'true' }) : null, h('span', { class: 'lista-txt', text: o.text })]);
      it.dataset.v = o.value;
      it.dataset.n = String(itens.length);
      itens.push(it);
      el.append(it);
    });
    if (!itens.length) return;
    document.body.append(el);
    // embaixo do campo; se não couber, em cima; nunca sai da tela
    const r = (sel.closest('.filtro, .trocar') || sel).getBoundingClientRect();
    const m = 8;
    el.style.minWidth = Math.max(r.width, 180) + 'px';
    const alto = el.scrollHeight;
    const embaixo = window.innerHeight - r.bottom - 4 - m;
    const emCima = r.top - 4 - m;
    if (alto > embaixo && emCima > embaixo) {
      const hMax = Math.min(alto, emCima);
      el.style.maxHeight = hMax + 'px';
      el.style.top = (r.top - 4 - hMax) + 'px';
    } else {
      el.style.maxHeight = Math.max(120, embaixo) + 'px';
      el.style.top = (r.bottom + 4) + 'px';
    }
    el.style.left = Math.max(m, Math.min(r.left, window.innerWidth - el.offsetWidth - m)) + 'px';
    sel.setAttribute('aria-expanded', 'true');
    LISTA.sel = sel;
    LISTA.el = el;
    LISTA.itens = itens;
    const atual = itens.findIndex(x => x.getAttribute('aria-selected') === 'true');
    marcarOp(atual >= 0 ? atual : 0);
    el.addEventListener('mousemove', e => { const it = e.target.closest('.lista-item'); if (it && Number(it.dataset.n) !== LISTA.ativo) marcarOp(Number(it.dataset.n)); });
    el.addEventListener('click', e => { const it = e.target.closest('.lista-item'); if (it) escolherOp(Number(it.dataset.n)); });
    el.addEventListener('keydown', teclaLista);
    el.focus({ preventScroll: true });
    requestAnimationFrame(() => el.classList.add('aberta'));
  }
  function marcarOp(i) {
    const L = LISTA;
    if (!L.el || !L.itens.length) return;
    i = Math.max(0, Math.min(L.itens.length - 1, i));
    if (L.itens[L.ativo]) L.itens[L.ativo].classList.remove('ativa');
    L.ativo = i;
    L.itens[i].classList.add('ativa');
    L.el.setAttribute('aria-activedescendant', L.itens[i].id);
    L.itens[i].scrollIntoView({ block: 'nearest' });
  }
  function escolherOp(i) {
    const it = LISTA.itens[i];
    let sel = LISTA.sel;
    if (!it || !sel) return;
    const v = it.dataset.v;
    // a tela pode ter sido desenhada de novo com a lista aberta: acha o campo atual
    if (!sel.isConnected) sel = (sel.id && $(sel.id)) || (sel.dataset.acao && document.querySelector('select[data-acao="' + sel.dataset.acao + '"]'));
    fecharLista(true);
    if (!sel || sel.value === v) return;
    sel.value = v;
    sel.dispatchEvent(new Event('change', { bubbles: true }));
  }
  function fecharLista(voltar) {
    const L = LISTA;
    if (!L.el) return;
    const sel = L.sel;
    if (sel) sel.removeAttribute('aria-expanded');
    L.el.remove();
    L.el = null;
    L.sel = null;
    L.itens = [];
    L.ativo = -1;
    if (voltar && sel && sel.isConnected) sel.focus({ preventScroll: true });
  }
  function teclaLista(e) {
    const L = LISTA;
    const k = e.key;
    if (k === 'ArrowDown') marcarOp(L.ativo + 1);
    else if (k === 'ArrowUp') marcarOp(L.ativo - 1);
    else if (k === 'Home' || k === 'PageUp') marcarOp(0);
    else if (k === 'End' || k === 'PageDown') marcarOp(L.itens.length - 1);
    else if (k === 'Enter' || k === ' ') escolherOp(L.ativo);
    else if (k === 'Escape' || k === 'Tab') fecharLista(true);
    else if (k.length === 1 && /\S/.test(k)) {
      // digitar as primeiras letras pula para a opção
      const agora = Date.now();
      L.busca = (agora < L.buscaAte ? L.busca : '') + k.toLowerCase();
      L.buscaAte = agora + 700;
      const tira = t => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
      const b = tira(L.busca);
      const i = L.itens.findIndex(x => tira(x.textContent).indexOf(b) === 0);
      if (i >= 0) marcarOp(i);
    } else return;
    e.preventDefault();
    e.stopPropagation();
  }
  function ligarListas() {
    document.addEventListener('mousedown', e => {
      if (LISTA.el && LISTA.el.contains(e.target)) { e.preventDefault(); return; } // o foco fica na lista
      const sel = e.target.closest ? e.target.closest('select') : null;
      const mesma = sel && sel === LISTA.sel;
      if (LISTA.el) fecharLista(mesma);
      if (!sel || mesma || sel.disabled || e.button !== 0 || !listaPropria()) { if (mesma) e.preventDefault(); return; }
      e.preventDefault(); // não abre a lista do Windows
      sel.focus({ preventScroll: true });
      abrirLista(sel);
    }, true);
    document.addEventListener('keydown', e => {
      const sel = e.target;
      if (!(sel instanceof HTMLSelectElement) || LISTA.el || sel.disabled || !listaPropria()) return;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Enter' || e.key === ' ' || e.key === 'F4') { e.preventDefault(); abrirLista(sel); }
    }, true);
    window.addEventListener('resize', () => fecharLista(false));
    document.addEventListener('scroll', e => { if (LISTA.el && !LISTA.el.contains(e.target)) fecharLista(false); }, true);
    window.addEventListener('blur', () => fecharLista(false));
  }

  /* ---------------- janela de confirmação (com senha, quando precisa) ---------------- */

  let dlgAtual = null;
  let dlgEnviando = false;
  // o que não pode ficar em branco precisa ter ao menos uma letra; até lá, o botão de enviar fica apagado
  const escrito = v => /\p{L}/u.test(v);
  function liberarDlg() {
    const e = Array.from($('dlg-campos').querySelectorAll('[data-obriga]'));
    if (e.length && !dlgEnviando) $('dlg-sim').disabled = e.some(x => !escrito(x.value));
  }
  function dialogo(o) {
    const d = $('dlg');
    if (d.open) return;
    // o ícone diz do que se trata; a cor, se é um aviso ou algo que tira a pessoa do lugar
    const ic = o.ic || (o.perigo ? 'triangle-alert' : '');
    $('dlg-ic').replaceChildren(...(ic ? [icone(ic)] : []));
    $('dlg-ic').hidden = !ic;
    $('dlg-ic').className = 'dlg-ic' + (o.cor || o.perigo ? ' cor-' + (o.cor || 'perigo') : '');
    tx($('dlg-tit'), o.tit);
    tx($('dlg-txt'), o.txt || '');
    $('dlg-txt').hidden = !o.txt;
    $('dlg-topo').replaceChildren(...(o.topo ? [o.topo] : []));
    $('dlg-topo').hidden = !o.topo;
    tx($('dlg-nao'), o.nao || 'Cancelar');
    $('dlg-nao').hidden = !!o.so; // só para avisar: um botão, e tudo no meio
    tx($('dlg-outro'), o.outro ? o.outro.txt : '');
    $('dlg-outro').hidden = !o.outro;
    d.classList.toggle('dlg-tres', !!o.outro);
    d.classList.toggle('dlg-so', !!o.so);
    d.classList.toggle('dlg-pilha', !o.so && (!!o.outro || Math.max((o.sim || '').length, (o.nao || '').length) > 16)); // texto comprido: um botão embaixo do outro
    const campos = o.campos || [];
    $('dlg-campos').replaceChildren(...campos.map((c, i) => campoDlg(c, i, i === campos.length - 1)));
    tx($('dlg-erro'), '');
    const sim = $('dlg-sim');
    tx($('dlg-sim-txt'), o.sim || 'Confirmar');
    sim.classList.toggle('perigo', !!o.perigo);
    sim.disabled = false;
    dlgEnviando = false;
    dlgAtual = o;
    liberarDlg();
    d.showModal();
    const prim = $('dlg-campos').querySelector('input, textarea');
    (prim || $(o.so ? 'dlg-sim' : 'dlg-nao')).focus();
  }
  function campoDlg(c, i, ultimo) {
    const id = 'dlg-c' + i;
    if (c.tipo === 'escolha') { // poucas opções: botões de rádio no visual do sistema
      return h('fieldset', { class: 'dlg-campo dlg-escolha', 'data-k': c.k || null }, [
        h('legend', { class: 'rot', text: c.rot }),
        h('div', { class: 'escolhas' }, c.opcoes.map((op, j) => {
          const r = h('input', { type: 'radio', name: id, id: id + '-' + j, value: op.v, 'aria-describedby': 'dlg-erro' });
          r.checked = op.v === c.valor;
          return h('label', { class: 'escolha', for: id + '-' + j }, [r, h('span', { text: op.t })]);
        })),
      ]);
    }
    if (c.tipo === 'longo') {
      const e = h('textarea', { id, class: 'campo', rows: '4', maxlength: String(c.max || 600), autocomplete: 'off', autocapitalize: 'sentences', 'aria-describedby': 'dlg-erro', 'data-obriga': c.obriga ? '' : null, 'aria-required': c.obriga ? 'true' : null });
      e.value = c.valor || '';
      if (c.muda) e.addEventListener('input', () => c.muda(e.value));
      return h('div', { class: 'dlg-campo', 'data-k': c.k || null }, [h('label', { class: 'rot', for: id, text: c.rot + (c.obriga ? ' (obrigatório)' : '') }), e]);
    }
    if (c.tipo === 'text') {
      const e = h('input', {
        id, class: 'campo', type: 'text', autocomplete: 'off', maxlength: String(c.max || 60), autocapitalize: c.cap || 'words', spellcheck: 'false',
        inputmode: c.modo || null, placeholder: c.dica || null, 'data-mascara': c.mascara || null,
        enterkeyhint: ultimo ? 'go' : 'next', 'aria-describedby': 'dlg-erro',
      });
      e.value = c.valor || '';
      return h('div', { class: 'dlg-campo', 'data-k': c.k || null }, [h('label', { class: 'rot', for: id, text: c.rot }), e]);
    }
    return h('div', { class: 'dlg-campo', 'data-k': c.k || null }, [
      h('label', { class: 'rot', for: id, text: c.rot }),
      h('div', { class: 'campo-senha' }, [h('input', {
        id, type: 'password', autocomplete: c.auto || 'off', maxlength: '200', autocapitalize: 'off', autocorrect: 'off',
        spellcheck: 'false', enterkeyhint: ultimo ? 'go' : 'next', 'aria-describedby': 'dlg-erro',
      })]),
    ]);
  }
  // valor de cada campo, na ordem (a escolha marcada, ou o texto)
  function valoresDlg() {
    return Array.from($('dlg-campos').children).map(div => {
      if (div.classList.contains('dlg-escolha')) { const r = div.querySelector('input:checked'); return r ? r.value : ''; }
      const i = div.querySelector('input, textarea');
      return i ? i.value.normalize('NFC').trim() : '';
    });
  }
  function focarCampoDlg(k) {
    const div = k && $('dlg-campos').querySelector('[data-k="' + CSS.escape(k) + '"]');
    const i = div && (div.querySelector('input:checked') || div.querySelector('input'));
    if (i) i.focus();
    return !!i;
  }
  // o WhatsApp ganha a pontuação enquanto a pessoa digita (só digitando no fim, para o cursor não pular)
  function mascarar(el, tipo) {
    if (/^delete/.test(tipo || '') || el.selectionStart !== el.value.length) return;
    let d = el.value.replace(/\D/g, '');
    if (d.length > 11 && d.indexOf('55') === 0) d = d.slice(2);
    d = d.slice(0, 11);
    const v = !d ? '' : d.length <= 2 ? '(' + d : d.length <= 6 ? '(' + d.slice(0, 2) + ') ' + d.slice(2)
      : d.length <= 10 ? '(' + d.slice(0, 2) + ') ' + d.slice(2, 6) + '-' + d.slice(6) : '(' + d.slice(0, 2) + ') ' + d.slice(2, 7) + '-' + d.slice(7);
    if (v !== el.value) el.value = v;
  }

  function fecharDialogo() {
    const d = $('dlg');
    if (!d) return;
    $('dlg-campos').replaceChildren(); // as senhas digitadas somem junto
    $('dlg-topo').replaceChildren();
    tx($('dlg-erro'), '');
    if (d.open) d.close();
    const o = dlgAtual;
    dlgAtual = null;
    if (o && o.volta && document.body.dataset.tela === 'app') focarDepois(o.volta);
  }
  function ligarDialogo() {
    const d = $('dlg');
    $('dlg-nao').addEventListener('click', fecharDialogo);
    $('dlg-outro').addEventListener('click', () => { const o = dlgAtual; if (!o || !o.outro || dlgEnviando) return; o.volta = ''; fecharDialogo(); o.outro.faz(); });
    $('dlg-topo').addEventListener('click', e => {
      const b = e.target.closest('[data-perfil="senha"]');
      if (!b || dlgEnviando) return;
      if (dlgAtual) dlgAtual.volta = '';
      fecharDialogo();
      mostrarSenha(false);
    });
    $('dlg-campos').addEventListener('input', e => {
      if (e.target.dataset && e.target.dataset.mascara) mascarar(e.target, e.inputType);
      tx($('dlg-erro'), '');
      liberarDlg();
    });
    d.addEventListener('cancel', e => { e.preventDefault(); if (!dlgEnviando) fecharDialogo(); });
    d.addEventListener('click', e => { if (e.target === d && !dlgEnviando) fecharDialogo(); });
    $('dlg-form').addEventListener('submit', async e => {
      e.preventDefault();
      const o = dlgAtual;
      const sim = $('dlg-sim');
      if (!o || sim.disabled) return;
      const v = valoresDlg();
      const ruim = o.validar ? o.validar(v) : '';
      const [msg, k] = Array.isArray(ruim) ? ruim : [ruim, ''];
      if (msg) { tx($('dlg-erro'), msg); focarCampoDlg(k); return; }
      sim.disabled = true;
      dlgEnviando = true;
      tx($('dlg-erro'), '');
      tx($('dlg-sim-txt'), 'Aguarde…');
      const entradas = Array.from($('dlg-campos').querySelectorAll('input, textarea'));
      entradas.forEach(i => { if (i.type === 'radio') i.disabled = true; else i.readOnly = true; });
      let r;
      try { r = await o.acao(v); } catch (err) { r = err.sessao ? null : { ok: false, msg: 'Sem conexão. Confira a internet e tente de novo.' }; }
      if (dlgAtual !== o) return;
      dlgEnviando = false;
      if (!r) { fecharDialogo(); return; }
      if (r.ok) { const feito = o.feito; o.volta = ''; fecharDialogo(); if (feito) feito(r); return; }
      sim.disabled = false;
      entradas.forEach(i => { if (i.type === 'radio') i.disabled = false; else i.readOnly = false; });
      tx($('dlg-sim-txt'), o.sim || 'Confirmar');
      tx($('dlg-erro'), msgDe(r, 'Não deu certo. Tente de novo.'));
      const c = $('dlg-campos').querySelector('input[type="password"]');
      if (c && (r.erro === 'bloqueado' || r.erro === 'senha')) { c.value = ''; c.focus(); }
      else if (typeof r.campo === 'string' && focarCampoDlg(r.campo)) { /* foco no campo do erro */ }
      else if (r.erro === 'nome' && $('dlg-c0')) $('dlg-c0').focus();
    });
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
      else if (nova.trim().length < 6) msg = 'A senha nova precisa ter pelo menos 6 caracteres.';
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
    const todas = ABAS.map(a => $('aba-' + a));
    todas.forEach(b => {
      b.addEventListener('click', () => {
        if (S.aberta) pedirFechar();
        S.aba = b.dataset.aba;
        render();
        if (S.aba === 'painel' && S.modo === 'equipe' && !S.eq) carregarEquipe();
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
      if (b.dataset.menu === 'perfil') abrirPerfil('btn-eu');
      if (b.dataset.menu === 'visao') escolherVisao('btn-eu');
      if (b.dataset.menu === 'sair') sair();
    });
    document.addEventListener('click', e => {
      if (!$('menu-eu').hidden && !$('menu-eu').contains(e.target)) fecharMenu();
    });

    $('visao-trocar').addEventListener('click', () => escolherVisao('visao-trocar'));
    $('visao-sair').addEventListener('click', voltarVisao);

    // busca e filtro
    $('f-tag').addEventListener('change', e => { S.tag = e.target.value; render(); });
    const limparBusca = () => { S.filtro = 'todos'; S.tag = ''; S.busca = ''; $('busca').value = ''; render(); };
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
      const t = e.target.closest('[data-integrados]');
      if (t) {
        const dep = t.dataset.integrados;
        S.integrados[dep] = !S.integrados[dep];
        const caixa = t.parentElement;
        caixa.classList.toggle('aberto', S.integrados[dep]);
        t.setAttribute('aria-expanded', String(S.integrados[dep]));
        $(t.getAttribute('aria-controls')).hidden = !S.integrados[dep];
        return;
      }
      const b = e.target.closest('[data-id]');
      if (b) { abrirFicha(b.dataset.id); return; }
      if (e.target.closest('[data-acao="atualizar"]')) recarregar(true);
      if (e.target.closest('[data-acao="limpar-filtros"]')) limparBusca();
    }));
    $('vazio').addEventListener('click', e => {
      if (e.target.closest('[data-acao="limpar-filtros"]')) limparBusca();
    });

    // ficha
    const ficha = $('ficha');
    // cada resposta leva à pergunta seguinte: primeiro os departamentos, depois o resumo com o botão
    const mostrar = (p, sel, block) => { const el = S.aberta === p.id && ficha.querySelector(sel); if (el) el.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth', block }); };
    const mostrarEnc = p => mostrar(p, '.enc .deps-ops' + (ficha.querySelector('.passo-editor .enc') ? '' : ', .proximo .enc'), 'center');
    const mostrarResumo = p => mostrar(p, '.passo-resumo', 'center');
    ficha.addEventListener('click', e => {
      if (e.target === ficha) { pedirFechar(); return; } // clicar fora da caixa fecha
      const alvo = e.target.closest('button, a');
      if (!alvo || !ficha.contains(alvo)) return;
      const p = achar(S.aberta);
      const acao = alvo.dataset.acao;
      if (acao === 'fechar') { pedirFechar(); return; }
      if (!p) return;
      if (alvo.dataset.contato) { contato(e, alvo, p); return; }
      // botão travado: falta o resumo
      if (alvo.getAttribute('aria-disabled') === 'true') {
        const c = ficha.querySelector('[data-resumo]');
        if (c) { c.focus({ preventScroll: true }); c.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth', block: 'center' }); }
        aviso(FALTA_RESUMO, null, null, 4000);
        return;
      }
      if (acao === 'dep-voltar') { salvar(p, 'integrado', '', false, naDisc(p) ? 'O atendimento foi reaberto' : 'A pessoa voltou para Em atendimento'); return; }
      if (acao === 'disc-ir') {
        const v = alvo.dataset.valor;
        if (!p.resp && S.eu) salvar(p, 'resp', S.eu, false, false); // quem começa fica anotado
        salvar(p, 'aula', v, false, 'Salvo. A pessoa está em ' + (v === BATIZADO ? 'Batizados' : v));
        return;
      }
      if (acao === 'disc-fim') { salvar(p, 'integrado', 'Sim', false, 'Atendimento finalizado. A pessoa voltou ao DIM'); return; }
      if (acao === 'disc-nao') { naoContinua(p); return; }
      if (acao === 'dep-iniciar') { salvar(p, 'resp', S.eu, false, 'Atendimento iniciado'); return; }
      if (acao === 'assumir') { salvar(p, 'atendente', S.eu, false, 'Agora você atende ' + primeiroNome(p.nome)); return; }
      if (acao === 'editar') { editarDados(p); return; }
      if (acao === 'apagar') { if (S.admin) apagarFicha(p); return; }
      if (acao === 'separar') { separarCard(p, p.antes.find(a => a.id === alvo.dataset.outro)); return; }
      if (acao === 'juntar') { juntarCards(p, achar(alvo.dataset.outro)); return; }
      if (alvo.dataset.genero) {
        if (p.genero === alvo.dataset.genero) return;
        // é o primeiro passo antes de falar com a pessoa: quem marca já fica com o atendimento, e ela sai da lista dos outros
        if (livreParaMim(p)) salvar(p, 'atendente', S.eu, false, 'Agora você atende ' + primeiroNome(p.nome));
        generoNovo = !p.genero;
        salvar(p, 'genero', alvo.dataset.genero, false, false); // o visto no botão já mostra que salvou
        generoNovo = false;
        // desce até o botão de passar de etapa. Ao salvar e ao atualizar a lista a ficha é redesenhada, e a rolagem para no meio:
        // por uns segundos, cada vez que ela é redesenhada, continua descendo (renderFicha)
        S.desce = { id: p.id, ate: Date.now() + 2500 };
        descer();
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
          if (c) { c.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); const b = c.querySelector('button, input, textarea'); if (b) b.focus({ preventScroll: true }); }
          return;
        }
        if (k === 'opiniao') { naoContinua(p); return; } // sempre em pop-up
        S.editando = S.editando === k ? '' : k;
        renderFicha();
        return;
      }
      if (acao === 'com-editar') { S.comAberto = alvo.dataset.com; renderFicha(); const c = ficha.querySelector('.com textarea'); if (c) { c.focus(); c.setSelectionRange(c.value.length, c.value.length); } return; }
      if (acao === 'com-cancelar') { S.comAberto = ''; delete S.rascunhos[p.id + '|' + alvo.dataset.com]; renderFicha(); return; }
      if (acao === 'com-apagar') { comentar(p, 'apagar', alvo.dataset.com); return; }
      if (acao === 'com-salvar') {
        const k = alvo.dataset.com;
        const campo = ficha.querySelector('[data-coment="' + CSS.escape(k) + '"]');
        const v = campo ? limparLongo(campo.value, COMENTARIO_MAX) : '';
        if (v) comentar(p, k === 'novo' ? 'novo' : 'editar', k, v);
        return;
      }
      // escolhendo o departamento de quem já é membro: nada é salvo até confirmar
      if (acao === 'enc-sim') { const e = escolhaSec(p); S.enc = { id: p.id, abre: !e.abre, dep: e.abre ? '' : emOutro(p) && !doDisc(p) ? p.depto : recSec(p) }; renderFicha(); mostrarEnc(p); return; }
      if (acao === 'enc-dep') { S.enc = { id: p.id, abre: true, dep: alvo.dataset.valor }; renderFicha(); mostrarResumo(p); return; }
      // o Atendimento (e o ADM) escolhe o departamento do mesmo jeito: marca, escreve o resumo e encaminha
      if (acao === 'dep-marca') {
        const d = alvo.dataset.valor;
        const atual = opcaoDe(p);
        const marcado = S.dest && S.dest.id === p.id ? S.dest.dep : '';
        if (d === atual && !marcado) { responder(p, p.depto ? 'depto' : 'segue', ''); return; } // tocar de novo na opção em que a pessoa já está desmarca
        S.dest = d === atual || d === marcado ? null : { id: p.id, dep: d };
        renderFicha(); mostrarResumo(p);
        return;
      }
      if (acao === 'dep-ir') {
        const d = S.dest && S.dest.id === p.id ? S.dest.dep : '';
        const vai = d && destino(p, d);
        if (vai && vai !== p.depto) encaminhar(p, vai, (q, para, extra) => { S.dest = null; responder(q, 'depto', para, extra); });
        else if (d && !vai) { // só quer congregar: sai do departamento, se estava em um, e termina
          S.dest = null;
          if (p.depto) salvar(p, 'depto', '', false, false);
          responder(p, 'segue', 'Não');
        }
        return;
      }
      if (acao === 'enc-ir') {
        const x = escolhaSec(p);
        if ((temSec(p) || doDisc(p)) && x.abre && x.dep && x.dep !== p.depto) encaminhar(p, x.dep, (q, para, extra) => { S.enc = null; salvar(q, 'depto', para, false, undefined, extra); });
        return;
      }
      if (alvo.dataset.campo) {
        const c = alvo.dataset.campo;
        const v = alvo.dataset.valor;
        if (c === 'integrado' && v === 'Não' && p.integrado !== 'Não') { naoContinua(p); return; }
        if (c === 'integrado' && v === SEM_RESP && p.integrado !== SEM_RESP) { semResposta(p); return; }
        if (c === 'segue') {
          const abria = escolhaSec(p).abre;
          S.enc = null;
          if (abria && p.segue === v) { renderFicha(); return; } // já estava em Não: só fecha a lista de departamentos
          if (emOutro(p) && !doDisc(p)) salvar(p, 'depto', SECRETARIA, false, false); // tinha entrado em um, e ninguém de lá recebeu ainda
        }
        const naLinha = !!alvo.closest('.passo-editor');
        responder(p, c, p[c] === v ? '' : v); // tocar de novo na escolha desmarca
        // mudando uma resposta na lista, a pergunta que vem por causa dela já abre: não é membro, quer se tornar?, e em qual departamento fica
        const abre = !naLinha || soVer(p) ? '' : c === 'membro' && p.membro === 'Não' && !p.quer ? 'quer' : c === 'quer' && p.quer === 'Sim' && !daCasa(p) && !emOutro(p) ? 'depto' : '';
        if (abre) {
          const noAlto = (abre === 'depto' && !p.depto) || falta(p) === abre; // a pergunta virou o próximo passo: a ficha sobe até ele
          if (!noAlto) { S.editando = abre; renderFicha(); }
          const ir = () => mostrar(p, noAlto ? '.proximo' : '.passo-editor', noAlto ? 'start' : 'center');
          ir();
          S.fila.then(ir);
        }
        if (c === 'membrada') { mostrarEnc(p); S.fila.then(() => mostrarEnc(p)); }
        // saiu da etapa inicial: volta ao topo, onde agora estão homem ou mulher, a conversa e a ligação
        if (alvo.classList.contains('passar')) {
          const subir = () => { const cx = S.aberta === p.id && ficha.querySelector('.ficha-caixa'); if (cx) cx.scrollTo({ top: 0, behavior: 'smooth' }); };
          subir();
          S.fila.then(subir);
        }
      }
    });
    ficha.addEventListener('change', e => {
      const t = e.target;
      const p = achar(S.aberta);
      if (!p) return;
      if (t.dataset.acao === 'atendente') {
        const nome = t.value;
        t.value = '';
        if (nome && soAtende()) repassar(p, nome);
        else if (nome) salvar(p, 'atendente', nome, false, 'Repassado para ' + curto(nome));
      }
      else if (t.dataset.texto) salvarTexto(t);
    });
    ficha.addEventListener('input', e => {
      const t = e.target;
      if (t.dataset.texto) atualizarSujo(t);
      if (t.dataset.resumo) { const q = achar(S.aberta); if (q) { S.rascunhos[q.id + '|resumo'] = t.value; liberarEnc(q); if (temResumo(q) && $('aviso-txt').textContent.replace(/\u00a0/g, ' ') === FALTA_RESUMO) esconderAviso(); } return; }
      const p = t.dataset.coment ? achar(S.aberta) : null;
      if (!p) return;
      S.rascunhos[p.id + '|' + t.dataset.coment] = t.value;
      t.parentElement.querySelector('[data-acao="com-salvar"]').disabled = !podeSalvarCom(t.value, p.comentarios.find(c => c.id === t.dataset.coment));
    });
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
    ficha.addEventListener('scroll', e => {
      if (e.target.classList && e.target.classList.contains('ficha-caixa')) e.target.classList.toggle('rolou', e.target.scrollTop > 120);
    }, { capture: true, passive: true });
    window.addEventListener('popstate', () => { if (S.aberta) fecharFicha(); });
    document.addEventListener('keydown', e => { if (e.key === 'Escape') fecharMenu(); });
    if (LARGO.addEventListener) LARGO.addEventListener('change', ajustarLargura);
    else if (LARGO.addListener) LARGO.addListener(ajustarLargura);

    ligarPainel();

    // mantém a lista em dia quando a equipe mexe ao mesmo tempo
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState !== 'visible') return;
      S.mexeu = Date.now(); // voltou (do WhatsApp, por exemplo): atualiza na hora
      if (Date.now() - S.tentou > 2000) recarregar(false);
      lembrar(); // o sistema ficou aberto de um dia para o outro
    });
    ['pointerdown', 'keydown', 'wheel', 'touchmove'].forEach(x => document.addEventListener(x, () => { S.mexeu = Date.now(); }, { capture: true, passive: true }));
    setInterval(() => {
      if (document.visibilityState === 'visible' && Date.now() - Math.max(S.tentou, S.ultima) >= intervalo()) recarregar(false);
    }, 1000);
    setInterval(() => { if (document.body.dataset.tela === 'app' && !S.carregando) status(); }, 20000);
    // sessão que venceu com a página aberta
    setInterval(() => { if (S.token && !lerSessao()) sessaoCaiu(); }, 60000);
  }

  function iniciar() {
    // Liquid Glass: a refração do que fica atrás (filtro SVG no backdrop-filter) só existe nos navegadores Chromium;
    // nos outros fica o vidro com desfoque, saturação e aro de luz
    try {
      const ua = navigator.userAgentData;
      if (ua && Array.isArray(ua.brands) && ua.brands.some(b => /Chromium/i.test(b.brand))) document.documentElement.classList.add('lg-refr');
    } catch (e) { /* sem refração */ }
    apagar(K_EU);
    semViuvasNaPagina();
    new MutationObserver(pedirSoltar).observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['hidden', 'class'] });
    window.addEventListener('resize', pedirSoltar);
    pedirSoltar();
    ligar();
    ligarEquipe();
    ligarDialogo();
    ligarListas();
    S.token = lerSessao();
    if (S.token) primeiraCarga(); else mostrarEntrar();
  }

  iniciar();
})();
