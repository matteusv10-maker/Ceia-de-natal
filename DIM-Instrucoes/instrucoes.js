/* DIM · Como usar o sistema
   Cada cena é o sistema de verdade, em miniatura, dentro de um celular (e uma, num MacBook). A cena só roda quando
   está na tela, repete com calma e acende, ao lado, o passo que está sendo mostrado. Tocar num passo mostra só ele,
   com calma, e a cena para ali. No computador, duas cenas trocam de passo conforme a página rola.
   Sem bibliotecas e sem dados de ninguém. */
(() => {
  'use strict';
  const doc = document.documentElement;
  doc.classList.add('js');
  const calmo = window.matchMedia('(prefers-reduced-motion: reduce)');
  const largo = window.matchMedia('(min-width:900px)');

  /* ---------------- nenhuma palavra sozinha na última linha (igual ao sistema) ---------------- */
  const LETRA = 'A-Za-zÀ-ÖØ-öø-ÿ';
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
  function semViuvas(raiz) {
    const w = document.createTreeWalker(raiz, NodeFilter.SHOW_TEXT);
    const nos = [];
    for (let n = w.nextNode(); n; n = w.nextNode()) {
      if (n.data.trim() && !n.parentElement.closest('script, style, title')) nos.push(n);
    }
    nos.forEach(n => {
      const ini = /^\s/.test(n.data) ? ' ' : '', fim = /\s$/.test(n.data) ? ' ' : '';
      const novo = ini + sv(n.data.trim().replace(/[ \t]+/g, ' ').replace(/\s*\n\s*/g, n.parentElement.closest('.m-area') ? '\n' : ' ')) + fim;
      if (novo !== n.data) n.data = novo;
    });
  }
  // se um par colado não cabe (coluna estreita), ele volta a poder quebrar
  function blocoDe(el) {
    while (el && el !== document.body && /^(inline|contents)$/.test(getComputedStyle(el).display)) el = el.parentElement;
    return el;
  }
  function soltarSeNaoCabe() {
    const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, { acceptNode: n => (/\u00a0/.test(n.data) ? 1 : 3) });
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
  let pedido = 0;
  const pedirSoltar = () => { if (!pedido) pedido = requestAnimationFrame(() => { pedido = 0; soltarSeNaoCabe(); }); };

  /* ---------------- entrada suave ao rolar ---------------- */
  function revelar() {
    const alvos = document.querySelectorAll('.heroi-txt, .heroi .palco, .jornada .cab, .etapas, .secao-tit, .cena-txt, .cena .palco, .regras .cab, .regras-grade, .duvidas, .fim');
    if (calmo.matches || !('IntersectionObserver' in window)) return;
    // o que já aparece ao abrir fica parado; só o que está mais abaixo entra suave
    const abaixo = Array.from(alvos).filter(el => el.getBoundingClientRect().top > innerHeight * 0.9);
    abaixo.forEach(el => el.classList.add('revela'));
    const io = new IntersectionObserver(es => es.forEach(e => {
      if (e.isIntersecting) { e.target.classList.add('visto'); io.unobserve(e.target); }
    }), { rootMargin: '0px 0px -8% 0px', threshold: 0.12 });
    abaixo.forEach(el => io.observe(el));
  }

  /* ---------------- motor das cenas ---------------- */
  const PAROU = {};
  const PAUSA = {}; // chegou ao fim do passo escolhido: a cena para ali
  class Cena {
    constructor(sec, roteiro) {
      this.sec = sec;
      this.tela = sec.querySelector('.tela');
      this.passos = Array.from(sec.querySelectorAll('.passos li'));
      this.roteiro = roteiro;
      this.original = this.tela.innerHTML;
      this.vivo = false;
      this.volta = 0;
      this.timers = new Set();
      this.alvo = 0;        // passo escolhido (0 = a cena roda inteira, em volta)
      this.rapido = false;  // passa direto pelo que vem antes do passo escolhido
      this.pausada = false;
    }
    $(id) { return this.tela.querySelector('#' + id); }
    espera(ms) {
      const volta = this.volta;
      // passando direto: tudo acontece no mesmo instante, sem pintar a tela no meio do caminho
      if (this.rapido) return this.vivo && this.volta === volta ? Promise.resolve() : Promise.reject(PAROU);
      // não é cancelado: quando a cena para, o tempo vence e o roteiro sai pelo PAROU
      return new Promise((ok, falha) => setTimeout(() => (this.vivo && this.volta === volta ? ok() : falha(PAROU)), ms));
    }
    passo(n) {
      if (this.alvo) {
        if (n > this.alvo) throw PAUSA;
        if (n === this.alvo && this.rapido && !calmo.matches) {
          // chegou no passo escolhido: daqui em diante a cena anda no tempo normal
          void this.tela.offsetWidth;
          this.rapido = false;
          this.tela.classList.remove('rapido', 'trocando');
        }
      }
      this.acender(n);
    }
    acender(n) {
      this.passos.forEach(li => {
        const k = +li.dataset.p;
        li.classList.toggle('feito', k < n);
        li.classList.toggle('ativo', k === n);
      });
    }
    centro(el) {
      const t = this.tela.getBoundingClientRect(), r = el.getBoundingClientRect();
      const s = t.width / this.tela.offsetWidth || 1;
      return { x: (r.left - t.left + r.width / 2) / s, y: (r.top - t.top + r.height / 2) / s };
    }
    async mover(el) {
      if (this.rapido) return;
      const d = this.tela.querySelector('.dedo');
      const c = this.centro(el);
      d.style.transform = 'translate(' + c.x.toFixed(1) + 'px,' + (c.y + 6).toFixed(1) + 'px)';
      d.classList.add('on');
      await this.espera(800);
    }
    async toque(el) {
      if (this.rapido) return;
      const d = this.tela.querySelector('.dedo');
      const c = this.centro(el);
      d.style.transform = 'translate(' + c.x.toFixed(1) + 'px,' + (c.y + 6).toFixed(1) + 'px)';
      d.classList.add('on');
      await this.espera(800);
      d.classList.remove('toca'); void d.offsetWidth; d.classList.add('toca');
      el.classList.add('apertado');
      await this.espera(190);
      el.classList.remove('apertado');
      await this.espera(260);
    }
    some() { const d = this.tela.querySelector('.dedo'); if (d) d.classList.remove('on'); }
    async digita(el, texto, ms) {
      if (this.rapido) { el.textContent = texto; return; }
      el.classList.add('foco', 'digitando');
      el.textContent = '';
      for (const ch of texto) {
        el.textContent += ch;
        await this.espera(ch === '\n' ? 260 : (ms || 70));
      }
      await this.espera(250);
      el.classList.remove('digitando', 'foco');
    }
    aviso(txt, ms) {
      if (this.rapido) return;
      const a = this.tela.querySelector('.m-aviso');
      const s = a.querySelector('span');
      s.textContent = sv(txt);
      a.classList.add('on');
      const volta = this.volta;
      const t = setTimeout(() => { this.timers.delete(t); if (this.volta === volta) a.classList.remove('on'); }, ms || 2300);
      this.timers.add(t);
    }
    limpar() {
      this.timers.forEach(t => clearTimeout(t));
      this.timers.clear();
      this.tela.innerHTML = this.original;
      this.passo(0);
    }
    // sem alvo: a cena roda inteira, em volta. Com alvo: passa direto até o passo escolhido,
    // mostra só ele no tempo normal e para no fim dele.
    async rodar(alvo) {
      alvo = alvo || 0;
      if (!alvo && this.vivo) return;
      const seguindo = alvo && this.pausada && alvo === this.alvo + 1; // o próximo passo: continua sem piscar
      this.vivo = true;
      const volta = ++this.volta;
      this.alvo = alvo;
      this.pausada = false;
      this.rapido = false;
      this.sec.classList.add('anima');
      this.sec.classList.remove('pausa');
      try {
        if (alvo) {
          if (!seguindo && this.sujo && !calmo.matches) {
            this.tela.classList.add('trocando');
            await this.espera(380);
          }
          this.limpar();
          this.rapido = true;
          this.tela.classList.add('rapido');
          if (!seguindo && !calmo.matches) this.tela.classList.add('trocando');
          this.sujo = true;
          await this.roteiro(this);
          throw PAUSA;
        }
        while (this.vivo && this.volta === volta) {
          if (this.sujo) {
            this.tela.classList.add('trocando');
            await this.espera(480);
            this.limpar();
            this.tela.classList.remove('trocando');
          }
          this.sujo = true;
          await this.espera(700);
          await this.roteiro(this);
          this.some();
          await this.espera(2600);
        }
      } catch (e) {
        if (e === PAUSA && this.volta === volta) { this.pausar(); return; }
        if (e !== PAROU && e !== PAUSA) throw e;
      }
    }
    pausar() {
      this.rapido = false;
      this.tela.classList.remove('rapido', 'trocando');
      this.some();
      this.pausada = true;
      this.acender(this.alvo);
      this.sec.classList.add('pausa');
    }
    parar() {
      if (!this.vivo) return;
      this.vivo = false;
      this.volta++;
      this.alvo = 0;
      this.rapido = false;
      this.pausada = false;
      this.tela.classList.remove('trocando', 'rapido');
      this.limpar();
      this.sujo = false;
      this.sec.classList.remove('anima', 'pausa'); // parada, a lista de passos fica toda acesa para ler
    }
  }

  /* ---------------- roteiros ---------------- */
  function filtrar(c, f) {
    ['todos', 'meus', 'livres'].forEach(k => c.$('l-' + k).classList.toggle('on', k === f));
    c.tela.querySelectorAll('.m-col').forEach(col => {
      let n = 0;
      col.querySelectorAll('.m-kc').forEach(l => {
        const a = l.dataset.a;
        const mostra = f === 'todos' || (f === 'meus' && a === 'vb') || (f === 'livres' && a === '');
        l.classList.toggle('m-some', !mostra);
        if (mostra) n++;
      });
      col.querySelector('.m-n2').textContent = String(n);
    });
  }
  // as setas do quadro: o trilho anda uma coluna e a barra mostra onde a pessoa está
  function coluna(c, i) {
    const cols = Array.from(c.tela.querySelectorAll('.m-col'));
    const passo = cols[1].offsetLeft - cols[0].offsetLeft;
    c.$('k-trilho').style.transform = 'translateX(' + (-i * passo) + 'px)';
    const nome = c.$('k-nome');
    nome.textContent = sv(cols[i].querySelector('.m-col-nome').textContent);
    nome.style.setProperty('--kc', getComputedStyle(cols[i]).getPropertyValue('--kc').trim());
    c.$('k-pos').textContent = (i + 1) + ' de 6';
    c.$('k-ant').classList.toggle('off', i === 0);
  }
  function contar(c, el, para, ms) {
    if (c.rapido) { el.textContent = String(para); return; }
    const de = +el.textContent || 0;
    const ini = performance.now();
    const volta = c.volta;
    const passo = agora => {
      if (c.volta !== volta) return;
      const t = Math.min(1, (agora - ini) / ms);
      const e = 1 - Math.pow(1 - t, 3);
      el.textContent = String(Math.round(de + (para - de) * e));
      if (t < 1) requestAnimationFrame(passo);
    };
    requestAnimationFrame(passo);
  }

  const ROTEIROS = {
    async chega(c) {
      const nova = c.$('h-nova');
      await c.espera(900);
      nova.classList.remove('m-some');
      nova.classList.add('recem');
      c.$('h-todos').textContent = '42';
      c.$('h-novos').textContent = '3';
      await c.espera(2400);
      nova.classList.remove('recem');
      await c.espera(1600);
    },
    async entrar(c) {
      c.passo(1);
      await c.toque(c.$('e-u'));
      await c.digita(c.$('e-u'), 'vania.barreto');
      c.passo(2);
      await c.toque(c.$('e-s'));
      await c.digita(c.$('e-s'), '••••••••••••', 55);
      await c.toque(c.$('e-entrar'));
      c.some();
      await c.espera(350);
      c.$('e-t1').classList.add('m-sai');
      c.$('e-t2').classList.remove('m-fora');
      c.passo(3);
      await c.espera(900);
      await c.toque(c.$('e-n'));
      await c.digita(c.$('e-n'), '••••••••••••••', 50);
      await c.toque(c.$('e-r'));
      await c.digita(c.$('e-r'), '••••••••••••••', 50);
      await c.toque(c.$('e-salvar'));
      c.some();
      c.aviso('Senha criada, Vânia. Tudo pronto!', 2600);
      c.passo(4);
      await c.espera(2800);
    },
    async lista(c) {
      c.passo(1);
      await c.toque(c.$('l-meus'));
      filtrar(c, 'meus');
      await c.espera(1900);
      await c.toque(c.$('l-livres'));
      filtrar(c, 'livres');
      await c.espera(1900);
      await c.toque(c.$('l-todos'));
      filtrar(c, 'todos');
      await c.espera(800);
      c.passo(2);
      await c.toque(c.$('k-prox'));
      coluna(c, 1);
      await c.espera(1500);
      await c.toque(c.$('k-prox'));
      coluna(c, 2);
      await c.espera(1500);
      await c.toque(c.$('k-ant'));
      coluna(c, 1);
      await c.espera(600);
      await c.toque(c.$('k-ant'));
      coluna(c, 0);
      await c.espera(900);
      c.passo(3);
      await c.toque(c.$('l-mariana'));
      c.$('l-mariana').classList.add('recem');
      c.some();
      await c.espera(250);
      c.tela.querySelector('.m-pop').classList.add('on');
      await c.espera(2800);
      c.passo(4);
    },
    async ficha(c) {
      c.passo(1);
      await c.toque(c.$('f-wa'));
      c.some();
      c.tela.querySelector('.m-wa').classList.add('on');
      await c.espera(1300);
      await c.toque(c.$('f-env'));
      c.tela.querySelector('.m-wa-txt').classList.add('vazio');
      c.$('f-balao').classList.add('on');
      c.some();
      await c.espera(1900);
      c.tela.querySelector('.m-wa').classList.remove('on');
      await c.espera(900);
      c.passo(2);
      await c.toque(c.$('f-sim'));
      c.some();
      const q = c.$('f-q');
      q.classList.add('troca');
      await c.espera(300);
      q.textContent = sv('A pessoa respondeu a mensagem?');
      const anel = c.tela.querySelector('.m-prox-rot .anel');
      if (anel) anel.className = 'anel p1';
      q.classList.remove('troca');
      const at = c.$('f-atend');
      const av = at.querySelector('.m-av2');
      av.classList.remove('ninguem');
      av.classList.add('eu');
      av.textContent = 'VB';
      at.querySelector('b').textContent = 'Você';
      at.querySelector('small').textContent = sv('está atendendo');
      at.classList.add('pulsa');
      c.aviso('Salvo. Agora você atende Mariana', 2600);
      c.passo(3);
      await c.espera(3000);
    },
    async repassar(c) {
      c.passo(1);
      c.$('r-atend').classList.add('pulsa');
      await c.espera(1700);
      c.passo(2);
      await c.toque(c.$('r-repassar'));
      c.some();
      c.tela.querySelector('.m-folha').classList.add('on');
      await c.espera(1000);
      c.passo(3);
      await c.toque(c.$('r-ana'));
      c.some();
      c.tela.querySelector('.m-folha').classList.remove('on');
      await c.espera(350);
      c.$('r-av').textContent = 'AP';
      c.$('r-nome').textContent = sv('Ana Paula');
      const at = c.$('r-atend');
      at.classList.remove('pulsa'); void at.offsetWidth; at.classList.add('pulsa');
      c.aviso('Repassado para Ana Paula', 2600);
      await c.espera(2800);
      c.passo(4);
    },
    async dep(c) {
      c.passo(1);
      await c.toque(c.$('d-jovens'));
      c.$('d-jovens').classList.add('sel');
      c.some();
      await c.espera(600);
      c.$('d-p1').classList.add('m-fora');
      c.$('d-p2').classList.remove('m-fora');
      c.$('d-val').textContent = 'Jovens';
      const ic = c.$('d-ic');
      ic.classList.add('ok');
      ic.querySelector('use').setAttribute('href', '#i-circle-check');
      c.aviso('Salvo', 1600);
      await c.espera(900);
      c.passo(2);
      await c.toque(c.$('d-resp'));
      await c.digita(c.$('d-resp'), 'Pr. André', 85);
      await c.toque(c.$('d-salvar'));
      c.some();
      c.$('d-p2').classList.add('m-fora');
      c.$('d-p3').classList.remove('m-fora');
      c.passo(3);
      c.aviso('Salvo', 2200);
      await c.espera(3000);
    },
    async obs(c) {
      c.passo(1);
      const area = c.$('o-area');
      await c.toque(area);
      c.some();
      await c.digita(area, 'Mora no Belém, perto do metrô.\nMelhor falar depois das 18h.', 48);
      c.passo(2);
      const b = c.$('o-salvar');
      await c.toque(b);
      c.some();
      b.textContent = 'Salvando…';
      await c.espera(800);
      b.textContent = 'Salvar';
      c.aviso('Salvo', 2400);
      c.passo(3);
      await c.espera(2600);
    },
    async painel(c) {
      c.passo(1);
      const nums = Array.from(c.tela.querySelectorAll('[data-conta]'));
      const card = c.tela.querySelector('.m-card');
      nums.forEach(b => { b.textContent = '0'; });
      card.classList.add('zera');
      await c.espera(400);
      nums.forEach(b => contar(c, b, +b.dataset.conta, 1300));
      card.classList.remove('zera');
      await c.espera(2600);
      c.passo(2);
      await c.toque(c.$('p-filtro'));
      c.some();
      c.$('p-per').textContent = sv('Últimos 30 dias');
      c.$('p-sub').textContent = sv('Nos últimos 30 dias');
      nums.forEach(b => contar(c, b, +b.dataset.conta2, 1000));
      await c.espera(3200);
      c.passo(3);
    },
  };

  ROTEIROS.mac = async c => {
    c.passo(1);
    for (const id of ['w-c1', 'w-c2', 'w-c3', 'w-c4']) {
      await c.mover(c.$(id));
      await c.espera(450);
    }
    c.passo(2);
    const cartao = c.$('w-mariana');
    await c.toque(cartao);
    cartao.classList.add('realce');
    c.tela.querySelector('.w-pop').classList.add('on');
    await c.espera(3000);
    c.passo(3);
    await c.toque(c.$('w-fora'));
    c.tela.querySelector('.w-pop').classList.remove('on');
    await c.espera(1400);
    c.passo(4);
  };

  /* ---------------- liga tudo ---------------- */
  function iniciar() {
    semViuvas(document.body);
    new MutationObserver(pedirSoltar).observe(document.body, { childList: true, subtree: true, characterData: true });
    window.addEventListener('resize', pedirSoltar);
    pedirSoltar();

    const heroi = document.querySelector('.heroi .palco');
    const cenas = [];
    if (heroi) {
      // a pessoa nova começa escondida e chega na lista
      const nova = heroi.querySelector('#h-nova');
      if (nova && !calmo.matches) nova.classList.add('m-some');
      if (!calmo.matches) {
        heroi.querySelector('#h-todos').textContent = '41';
        heroi.querySelector('#h-novos').textContent = '2';
      }
      cenas.push(new Cena(heroi, ROTEIROS.chega));
    }
    document.querySelectorAll('section.cena[data-cena]').forEach(sec => {
      const r = ROTEIROS[sec.dataset.cena];
      if (r) cenas.push(new Cena(sec, r));
    });

    // cenas que trocam de passo com a rolagem (só no computador): a cena fica parada e a página corre por trás
    const rolaveis = [];
    if (!calmo.matches) cenas.forEach(c => {
      if (!c.sec.dataset.rolar) return;
      c.rolavel = true;
      const fixa = document.createElement('div');
      fixa.className = 'cena-fixa';
      while (c.sec.firstChild) fixa.appendChild(c.sec.firstChild);
      c.sec.appendChild(fixa);
      c.sec.classList.add('rolar', 'n' + c.passos.length);
      rolaveis.push(c);
    });
    const porRolagem = c => c.rolavel && largo.matches;

    // cada passo vira um botão: tocar mostra só aquele passo, com calma, e a cena para ali
    const svg = (nome, classe) => {
      const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      s.setAttribute('class', classe || 'ic');
      s.setAttribute('aria-hidden', 'true');
      const u = document.createElementNS('http://www.w3.org/2000/svg', 'use');
      u.setAttribute('href', '#i-' + nome);
      s.appendChild(u);
      return s;
    };
    function verPasso(c, k) {
      if (porRolagem(c)) {
        // a rolagem manda nesta cena: vai até o ponto da página em que esse passo aparece
        const r = c.sec.getBoundingClientRect();
        const total = Math.max(1, r.height - innerHeight);
        window.scrollTo({ top: window.scrollY + r.top + total * (k - 0.5) / c.passos.length, behavior: 'auto' });
        return;
      }
      c.rodar(k);
      if (!largo.matches) c.tela.closest('.palco').scrollIntoView({ block: 'nearest', behavior: calmo.matches ? 'auto' : 'smooth' });
    }
    function textosDica() {
      cenas.forEach(c => {
        if (!c.dica) return;
        c.dica.textContent = sv(porRolagem(c) ? 'Role a página para seguir os passos, ou clique num passo.'
          : largo.matches ? 'Clique num passo para ver com calma o que acontece nele.' : 'Toque num passo para ver com calma o que acontece nele.');
      });
    }
    cenas.forEach(c => {
      const ol = c.sec.querySelector('.passos');
      if (!ol) return;
      ol.querySelectorAll('li').forEach(li => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'passo-btn';
        while (li.firstChild) b.appendChild(li.firstChild);
        li.appendChild(b);
        b.addEventListener('click', () => verPasso(c, +li.dataset.p));
      });
      c.dica = document.createElement('p');
      c.dica.className = 'passos-dica';
      ol.after(c.dica);
      const ver = document.createElement('button');
      ver.type = 'button';
      ver.className = 'ver-tudo';
      ver.append(svg('refresh-cw'), document.createTextNode(sv('Ver a cena inteira')));
      ver.addEventListener('click', () => { c.parar(); c.rodar(); });
      c.dica.after(ver);
    });
    textosDica();
    revelar();
    if (calmo.matches || !('IntersectionObserver' in window)) return; // sem movimento: parado e legível (o passo tocado aparece pronto)

    const porPalco = new Map(cenas.map(c => [c.tela.closest('.palco'), c]));
    const io = new IntersectionObserver(es => es.forEach(e => {
      const c = porPalco.get(e.target);
      if (!c || porRolagem(c)) return;
      if (e.isIntersecting) c.rodar(); else c.parar();
    }), { threshold: 0.45 });
    porPalco.forEach((c, palco) => io.observe(palco));

    let pedidoRola = 0;
    function rolagem() {
      pedidoRola = 0;
      rolaveis.forEach(c => {
        if (!largo.matches) return;
        const r = c.sec.getBoundingClientRect();
        if (!(r.top < innerHeight * 0.5 && r.bottom > innerHeight * 0.5)) {
          if (c.passoRolado) { c.passoRolado = 0; c.parar(); }
          return;
        }
        const total = Math.max(1, r.height - innerHeight);
        const p = Math.min(0.999, Math.max(0, -r.top / total));
        const k = 1 + Math.floor(p * c.passos.length);
        if (k !== c.passoRolado) { c.passoRolado = k; c.rodar(k); }
      });
    }
    window.addEventListener('scroll', () => { if (!pedidoRola) pedidoRola = requestAnimationFrame(rolagem); }, { passive: true });
    largo.addEventListener('change', () => {
      rolaveis.forEach(c => { c.passoRolado = 0; c.parar(); });
      textosDica();
      if (largo.matches) rolagem();
      else rolaveis.forEach(c => {
        const r = c.tela.closest('.palco').getBoundingClientRect();
        if (r.bottom > 0 && r.top < innerHeight) c.rodar();
      });
    });
    rolagem();
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) { cenas.forEach(c => { c.passoRolado = 0; c.parar(); }); return; }
      rolagem();
      porPalco.forEach((c, palco) => {
        if (porRolagem(c)) return;
        const r = palco.getBoundingClientRect();
        if (r.bottom > 0 && r.top < innerHeight) c.rodar();
      });
    });
  }
  /* ---------------- a barra do topo sai ao descer e volta ao subir ---------------- */
  function barraTopo() {
    const topo = document.querySelector('.topo');
    if (!topo) return;
    let ultimo = window.scrollY, pedido = 0;
    function olha() {
      pedido = 0;
      const y = window.scrollY, dy = y - ultimo;
      if (y < 120) { topo.classList.remove('some'); ultimo = y; return; }
      if (Math.abs(dy) < 8) return;
      topo.classList.toggle('some', dy > 0 && !topo.contains(document.activeElement));
      ultimo = y;
    }
    window.addEventListener('scroll', () => { if (!pedido) pedido = requestAnimationFrame(olha); }, { passive: true });
    topo.addEventListener('focusin', () => topo.classList.remove('some'));
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', barraTopo); else barraTopo();
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar);
  else iniciar();
})();
