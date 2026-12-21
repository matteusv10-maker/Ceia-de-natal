/* DIM · Como usar o sistema
   Cada cena é o sistema de verdade, em miniatura, dentro de um celular. A cena só roda quando está na tela,
   repete com calma e acende, ao lado, o passo que está sendo mostrado. Sem bibliotecas e sem dados de ninguém. */
(() => {
  'use strict';
  const doc = document.documentElement;
  doc.classList.add('js');
  const calmo = window.matchMedia('(prefers-reduced-motion: reduce)');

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
    }
    $(id) { return this.tela.querySelector('#' + id); }
    espera(ms) {
      const volta = this.volta;
      // não é cancelado: quando a cena para, o tempo vence e o roteiro sai pelo PAROU
      return new Promise((ok, falha) => setTimeout(() => (this.vivo && this.volta === volta ? ok() : falha(PAROU)), ms));
    }
    passo(n) {
      this.passos.forEach(li => {
        const k = +li.dataset.p;
        li.classList.toggle('feito', k < n);
        li.classList.toggle('ativo', k === n);
      });
    }
    centro(el) {
      const t = this.tela.getBoundingClientRect(), r = el.getBoundingClientRect();
      const s = t.width / 390 || 1;
      return { x: (r.left - t.left + r.width / 2) / s, y: (r.top - t.top + r.height / 2) / s };
    }
    async toque(el) {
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
    async rodar() {
      if (this.vivo) return;
      this.vivo = true;
      const volta = ++this.volta;
      this.sec.classList.add('anima');
      try {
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
      } catch (e) { if (e !== PAROU) throw e; }
    }
    parar() {
      if (!this.vivo) return;
      this.vivo = false;
      this.volta++;
      this.tela.classList.remove('trocando');
      this.limpar();
      this.sujo = false;
      this.sec.classList.remove('anima'); // parada, a lista de passos fica toda acesa para ler
    }
  }

  /* ---------------- roteiros ---------------- */
  function filtrar(c, f) {
    ['todos', 'meus', 'livres'].forEach(k => c.$('l-' + k).classList.toggle('on', k === f));
    c.tela.querySelectorAll('.m-lista').forEach(lista => {
      let n = 0;
      lista.querySelectorAll('.m-linha').forEach(l => {
        const a = l.dataset.a;
        const mostra = f === 'todos' || (f === 'meus' && a === 'vb') || (f === 'livres' && a === '');
        l.classList.toggle('m-some', !mostra);
        if (mostra) n++;
      });
      const cont = lista.previousElementSibling.querySelector('.m-n2');
      if (!cont.dataset.total) cont.dataset.total = cont.textContent;
      cont.textContent = f === 'todos' ? cont.dataset.total : String(n);
    });
  }
  function contar(c, el, para, ms) {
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
      c.$('h-novos').textContent = '4';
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
      await c.espera(2000);
      c.passo(2);
      await c.toque(c.$('l-livres'));
      filtrar(c, 'livres');
      await c.espera(2000);
      c.passo(3);
      await c.toque(c.$('l-mariana'));
      c.$('l-mariana').classList.add('recem');
      await c.espera(1400);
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

  /* ---------------- liga tudo ---------------- */
  function iniciar() {
    semViuvas(document.body);
    new MutationObserver(pedirSoltar).observe(document.body, { childList: true, subtree: true, characterData: true });
    window.addEventListener('resize', pedirSoltar);
    pedirSoltar();
    revelar();

    const heroi = document.querySelector('.heroi .palco');
    const cenas = [];
    if (heroi) {
      // a pessoa nova começa escondida e chega na lista
      const nova = heroi.querySelector('#h-nova');
      if (nova && !calmo.matches) nova.classList.add('m-some');
      if (!calmo.matches) {
        heroi.querySelector('#h-todos').textContent = '41';
        heroi.querySelector('#h-novos').textContent = '3';
      }
      cenas.push(new Cena(heroi, ROTEIROS.chega));
    }
    document.querySelectorAll('section.cena[data-cena]').forEach(sec => {
      const r = ROTEIROS[sec.dataset.cena];
      if (r) cenas.push(new Cena(sec, r));
    });
    if (calmo.matches || !('IntersectionObserver' in window)) return; // sem movimento: tudo parado e legível

    const porPalco = new Map(cenas.map(c => [c.tela.closest('.palco'), c]));
    const io = new IntersectionObserver(es => es.forEach(e => {
      const c = porPalco.get(e.target);
      if (!c) return;
      if (e.isIntersecting) c.rodar(); else c.parar();
    }), { threshold: 0.45 });
    porPalco.forEach((c, palco) => io.observe(palco));
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) cenas.forEach(c => c.parar());
      else porPalco.forEach((c, palco) => {
        const r = palco.getBoundingClientRect();
        if (r.bottom > 0 && r.top < innerHeight) c.rodar();
      });
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar);
  else iniciar();
})();
