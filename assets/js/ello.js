/* Ello Eterno · site: botão da barra, revelação ao rolar, cenas presas à rolagem (palco e pilha de destaques
   da agenda), a semana com "Hoje/Próximo", o carrossel dos posts do Instagram, a entrada do topo com as colunas
   de fotos que rolam em loop e o vídeo da amizade. */
(() => {
  "use strict";
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => Array.from(el.querySelectorAll(s));
  const reduz = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const temIO = "IntersectionObserver" in window;
  const economia = !!(navigator.connection && navigator.connection.saveData); // "economia de dados" ligada no celular
  const limita = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const suave = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

  // ---------- barra: o botão "Faça parte" some enquanto o formulário do topo está na tela ----------
  const barra = $(".barra");
  const sentinela = $(".heroi__sentinela");
  if (barra && sentinela && temIO) {
    const marcar = (topo) => barra.classList.toggle("barra--topo", topo);
    marcar(true);
    new IntersectionObserver(([e]) => marcar(e.isIntersecting), {
      rootMargin: `-${barra.offsetHeight}px 0px 0px 0px`,
    }).observe(sentinela);
  }

  // ---------- revelação ao rolar: texto sobe, foto abre de baixo para cima ----------
  const revelar = $$(".revela, .revela-foto");
  if (revelar.length) {
    if (reduz || !temIO) {
      revelar.forEach((el) => el.classList.add("revela--in"));
    } else {
      const io = new IntersectionObserver((entradas) => {
        entradas.forEach((e) => {
          if (!e.isIntersecting) return;
          e.target.classList.add("revela--in");
          io.unobserve(e.target);
        });
      }, { rootMargin: "0px 0px -8% 0px", threshold: 0.12 });
      revelar.forEach((el) => io.observe(el));
    }
  }

  // ---------- cenas presas à rolagem: palco e pilha da agenda ----------
  // Só transform e opacidade, um quadro de animação por rolagem e só nas cenas que estão na tela.
  // Cada cena primeiro mede e devolve o que vai escrever: todas as medidas vêm antes de qualquer escrita.
  // Com "menos movimento" nada disso roda: o palco fica no modo parado e a pilha vira lista comum (pelo CSS).
  const palco = $("[data-palco]");
  const cena = palco && $(".palco__cena", palco);
  const pilha = $("[data-pilha]");
  const cartoes = pilha ? $$(".destaque", pilha) : [];
  if (!reduz) {
    const cenas = new Map();
    if (palco) {
      palco.classList.add("palco--anima");
      cenas.set(palco, () => {
        const r = palco.getBoundingClientRect();
        const p = limita(-r.top / (palco.offsetHeight - cena.offsetHeight || 1));
        const c = suave(limita((p - 0.62) / 0.18));
        return () => {
          palco.style.setProperty("--e", suave(limita((p - 0.06) / 0.54)).toFixed(4));
          palco.style.setProperty("--t", limita((p - 0.02) / 0.3).toFixed(4));
          palco.style.setProperty("--c", c.toFixed(4));
          palco.classList.toggle("palco--cartao", c > 0.5);
        };
      });
    }
    if (cartoes.length > 1) {
      // o cartão i encolhe e escurece enquanto o i+1 sobe da base da tela até o ponto onde para
      let paradas = null; // topo de parada de cada cartão; null quando a pilha está desligada (tela baixa)
      const medirPilha = () => {
        const cs = cartoes.map((c) => getComputedStyle(c));
        paradas = cs[0].position === "sticky" ? cs.map((c) => parseFloat(c.top) || 0) : null;
        pilha.classList.toggle("pilha--anima", !!paradas);
        if (!paradas) cartoes.forEach((c) => c.style.setProperty("--p", "0"));
      };
      medirPilha();
      addEventListener("resize", medirPilha);
      cenas.set(pilha, () => {
        if (!paradas) return null;
        const vh = innerHeight;
        const topos = cartoes.map((c) => c.getBoundingClientRect().top);
        const ps = cartoes.map((_, i) => (i + 1 < cartoes.length ? limita((vh - topos[i + 1]) / ((vh - paradas[i + 1]) || 1)) : 0));
        return () => cartoes.forEach((c, i) => c.style.setProperty("--p", ps[i].toFixed(4)));
      });
    }

    const ativos = new Set();
    let pedido = 0;
    const atualizar = () => {
      pedido = 0;
      const escritas = [];
      ativos.forEach((el) => escritas.push(cenas.get(el)()));
      escritas.forEach((w) => w && w());
    };
    const pedir = () => { if (!pedido) pedido = requestAnimationFrame(atualizar); };
    if (temIO) {
      const io = new IntersectionObserver((entradas) => {
        entradas.forEach((e) => { if (e.isIntersecting) ativos.add(e.target); else ativos.delete(e.target); });
        pedir();
      });
      cenas.forEach((_, el) => io.observe(el));
    } else {
      cenas.forEach((_, el) => ativos.add(el));
    }
    addEventListener("scroll", pedir, { passive: true });
    addEventListener("resize", pedir);
    pedir();
  }

  // ---------- agenda: no computador, o encontro no meio da tela acende e a foto da esquerda troca ----------
  const dias = $$(".agenda__lista .dia");
  const quadros = $$(".agenda__quadro");
  if (dias.length && quadros.length && temIO) {
    $(".agenda").classList.add("agenda--anima");
    const ativar = (i) => {
      dias.forEach((d) => d.classList.toggle("ativo", d.dataset.item === String(i)));
      quadros.forEach((q) => q.classList.toggle("ativo", q.dataset.quadro === String(i)));
    };
    ativar(0);
    const io = new IntersectionObserver((entradas) => {
      entradas.forEach((e) => { if (e.isIntersecting) ativar(e.target.dataset.item); });
    }, { rootMargin: "-46% 0px -46% 0px" });
    dias.forEach((d) => io.observe(d));
  }

  // ---------- agenda: "Hoje", "Amanhã" ou "Próximo" no encontro mais perto, no horário de São Paulo ----------
  const encontros = $$(".dia[data-dia], .dia[data-data]");
  if (encontros.length) {
    const partes = Object.fromEntries(
      new Intl.DateTimeFormat("en-CA", {
        timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit",
        hour: "2-digit", minute: "2-digit", hourCycle: "h23", weekday: "short",
      }).formatToParts(new Date()).map((p) => [p.type, p.value])
    );
    const hoje = Date.UTC(+partes.year, +partes.month - 1, +partes.day);
    const semana = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(partes.weekday);
    const agora = (+partes.hour % 24) * 60 + +partes.minute;
    const DIA = 86400000;

    let melhor = null;
    encontros.forEach((el) => {
      const [fh, fm] = (el.dataset.fim || "23:59").split(":").map(Number);
      const passou = agora > fh * 60 + fm;
      let falta;
      if (el.dataset.data) { // data marcada (ex.: Encontro Jovem)
        const [a, m, d] = el.dataset.data.split("-").map(Number);
        falta = Math.round((Date.UTC(a, m - 1, d) - hoje) / DIA);
        if (falta < 0 || (falta === 0 && passou)) return;
      } else { // toda semana
        falta = (Number(el.dataset.dia) - semana + 7) % 7;
        if (falta === 0 && passou) falta = 7;
      }
      if (!melhor || falta < melhor.falta) melhor = { el, falta };
    });

    if (melhor && semana >= 0) {
      const texto = melhor.falta === 0 ? "Hoje" : melhor.falta === 1 ? "Amanhã" : "Próximo";
      const alvos = [$(".dia__foto", melhor.el) || melhor.el, $(`.agenda__quadro[data-quadro="${melhor.el.dataset.item}"]`)];
      alvos.filter(Boolean).forEach((alvo) => {
        const selo = document.createElement("span");
        selo.className = melhor.falta === 0 ? "selo" : "selo selo--proximo";
        selo.textContent = texto;
        alvo.appendChild(selo);
      });
    }
  }

  // ---------- fique por dentro: carrossel dos posts do Instagram ----------
  // Só anda quando a pessoa quer (pedido em 10/12): setas, pontos, arrastar ou rolar o trilho. No primeiro post a seta
  // de voltar fica apagada e no último a de avançar (aria-disabled, para o foco do teclado não se perder).
  const car = $("[data-carrossel]");
  if (car) {
    const trilho = $(".carrossel__trilho", car);
    const itens = $$(".carrossel__item", car);
    const caixaPontos = $("[data-pontos]", car);
    const ant = $("[data-ant]", car);
    const prox = $("[data-prox]", car);
    let atual = 0;
    let pontos = [];

    const passo = () => (itens[1] ? itens[1].offsetLeft - itens[0].offsetLeft : trilho.clientWidth) || 1;
    const posicoes = () => {
      const max = trilho.scrollWidth - trilho.clientWidth;
      return Math.min(itens.length, Math.ceil(max / passo() - 0.02) + 1);
    };
    const marcar = () => {
      pontos.forEach((b, i) => {
        if (i === atual) b.setAttribute("aria-current", "true");
        else b.removeAttribute("aria-current");
      });
      ant.setAttribute("aria-disabled", String(atual <= 0));
      prox.setAttribute("aria-disabled", String(atual >= pontos.length - 1));
    };
    const ir = (i) => {
      const n = posicoes();
      atual = Math.max(0, Math.min(i, n - 1));
      trilho.scrollTo({ left: atual * passo(), behavior: reduz ? "auto" : "smooth" });
      marcar();
    };
    const montarPontos = () => {
      const n = posicoes();
      caixaPontos.textContent = "";
      pontos = Array.from({ length: n }, (_, i) => {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "carrossel__ponto";
        b.setAttribute("aria-label", `Ir para o post ${i + 1}`);
        b.addEventListener("click", () => ir(i));
        caixaPontos.appendChild(b);
        return b;
      });
      atual = Math.min(atual, n - 1);
      marcar();
    };

    montarPontos();
    ant.addEventListener("click", () => { if (atual > 0) ir(atual - 1); });
    prox.addEventListener("click", () => { if (atual < pontos.length - 1) ir(atual + 1); });

    // a pessoa arrastou ou rolou o trilho: o ponto acompanha
    let fimRolagem = 0;
    trilho.addEventListener("scroll", () => {
      clearTimeout(fimRolagem);
      fimRolagem = setTimeout(() => {
        // no fim do trilho vale o último ponto (no computador a última posição é a rolagem máxima, menor que um passo inteiro)
        const fimDoTrilho = trilho.scrollLeft >= trilho.scrollWidth - trilho.clientWidth - 2;
        const i = fimDoTrilho ? pontos.length - 1 : Math.min(Math.round(trilho.scrollLeft / passo()), pontos.length - 1);
        if (i !== atual) { atual = i; marcar(); }
      }, 140);
    }, { passive: true });

    let largura = innerWidth;
    addEventListener("resize", () => {
      if (innerWidth === largura) return;
      largura = innerWidth;
      montarPontos();
      trilho.scrollTo({ left: atual * passo() });
    });
  }

  // ---------- topo: entrada e as colunas de fotos que rolam devagar na vertical, em loop ----------
  // A entrada (texto subindo e colunas chegando, no CSS) só começa quando as fontes e a primeira foto de cada coluna
  // estão prontas (no máximo 1,2 s) e a página já apareceu na tela: a classe "entra" no <html> dispara as animações.
  // Se ela começasse antes, rodaria escondida enquanto a página ainda carrega. O <head> põe a classe sozinho depois de
  // 2,5 s, se isto falhar.
  // As colunas: a do meio desce e as outras sobem, cada uma num ritmo. No começo, as fotos da liderança ficam no meio
  // da faixa (data-ancora diz qual foto fica no centro; na coluna que desce, as de cima entram depois). Cada coluna traz
  // duas fotos; as outras estão no <template> dela e entram aqui, e a coluna é copiada para o loop emendar.
  // O movimento é uma animação de transform do navegador (Web Animations), que roda fora da linha principal.
  // Para com o mouse em cima, enquanto a pessoa preenche o formulário e fora da tela (o botão de pausa saiu em 10/12).
  // Com "menos movimento" ou economia de dados fica parado nas primeiras fotos.
  const raiz = document.documentElement;
  // cumpre quando a primeira pintura com conteúdo já foi para a tela (sem esse dado no navegador, cumpre na hora)
  const pintou = new Promise((ok) => {
    const tipos = (window.PerformanceObserver && PerformanceObserver.supportedEntryTypes) || [];
    if (!tipos.includes("paint") || performance.getEntriesByName("first-contentful-paint").length) return ok();
    const po = new PerformanceObserver((lista) => {
      if (lista.getEntriesByName("first-contentful-paint").length) { po.disconnect(); ok(); }
    });
    po.observe({ type: "paint", buffered: true });
  });
  const vitrine = $("[data-vitrine]");
  if (vitrine) {
    const SEG_POR_FOTO = [10, 12.5, 11.25]; // ritmo de cada coluna: segundos para uma foto passar
    const frac = (x) => x - Math.floor(x);
    const janela = $(".vitrine__janela", vitrine);
    const form = $(".heroi form");
    const anda = !reduz && !economia && typeof vitrine.animate === "function";
    const colunas = $$(".vitrine__col", vitrine).map((col, i) => ({
      col, i, trilho: $(".vitrine__trilho", col), sobe: col.dataset.sentido !== "desce", ancora: +(col.dataset.ancora || 0),
    }));
    let naTela = !temIO, preenchendo = false, emCima = false, rodando = false;
    const aplicar = () => colunas.forEach((c) => {
      if (c.anim) (naTela && !preenchendo && !emCima ? c.anim.play() : c.anim.pause());
    });
    // mede a coluna: L é a altura de uma volta (as fotos originais e os vãos) e W a altura visível
    const medir = (c) => {
      const fotos = c.trilho.children;
      c.L = fotos[c.n].offsetTop - fotos[0].offsetTop;
      c.W = c.col.clientHeight;
      while (c.trilho.children.length < c.n * (Math.ceil(c.W / c.L) + 1)) {
        for (let k = 0; k < c.n; k++) c.trilho.appendChild(fotos[k].cloneNode(true));
      }
    };
    // fase em que o grupo de fotos da âncora fica no meio da parte sem degradê
    const faseInicial = (c) => {
      const fotos = c.trilho.children;
      const h = fotos[0].offsetHeight;
      const g = fotos[1].offsetTop - fotos[0].offsetTop - h;
      const fade = (parseFloat(getComputedStyle(janela).getPropertyValue("--fade")) || 0) / 100;
      const k = Math.max(1, Math.min(c.n, Math.floor((c.W * (1 - 2 * fade) + g) / (h + g))));
      const a = c.sobe ? Math.min(c.ancora, c.n - k) : Math.max(0, c.ancora - k + 1);
      const topo = fotos[a].offsetTop - fotos[0].offsetTop;
      const t = (topo - (c.W - (k * h + (k - 1) * g)) / 2) / c.L;
      return c.sobe ? frac(t) : frac(1 - t);
    };
    const quadros = (c) => {
      const fim = `translate3d(0, ${-c.L}px, 0)`;
      return c.sobe ? [{ transform: "translate3d(0, 0, 0)" }, { transform: fim }] : [{ transform: fim }, { transform: "translate3d(0, 0, 0)" }];
    };
    const rodar = (centrar) => {
      if (rodando) return;
      rodando = true;
      colunas.forEach((c) => {
        const modelo = $("template", c.trilho);
        if (modelo) {
          c.trilho.appendChild(modelo.content.cloneNode(true));
          c.trilho.removeChild(modelo);
        }
        c.n = c.trilho.children.length;
        for (let k = 0; k < c.n; k++) c.trilho.appendChild(c.trilho.children[k].cloneNode(true));
      });
      colunas.forEach((c) => {
        medir(c);
        c.D = c.n * SEG_POR_FOTO[c.i % SEG_POR_FOTO.length] * 1000;
        c.anim = c.trilho.animate(quadros(c), { duration: c.D, iterations: Infinity, easing: "linear" });
        c.anim.currentTime = (centrar ? faseInicial(c) : 0) * c.D;
      });
      aplicar();
      // tamanho da tela mudou: refaz a volta sem perder o ponto em que cada coluna estava
      let espera = 0;
      addEventListener("resize", () => {
        clearTimeout(espera);
        espera = setTimeout(() => colunas.forEach((c) => {
          const f = frac((c.anim.currentTime || 0) / c.D);
          medir(c);
          c.anim.effect.setKeyframes(quadros(c));
          c.anim.currentTime = f * c.D;
        }), 150);
      });
    };
    const entrar = () => {
      if (anda) rodar(!raiz.classList.contains("entra"));
      raiz.classList.add("entra");
    };
    if (raiz.classList.contains("entra") || reduz) entrar(); // o <head> já liberou a entrada (ou não há entrada)
    else {
      const primeiras = colunas.map((c) => $("img", c.trilho)).filter(Boolean);
      const prontas = [document.fonts && document.fonts.ready].concat(primeiras.map((im) => (im.decode ? im.decode().catch(() => {}) : null)));
      Promise.race([Promise.all(prontas), new Promise((ok) => setTimeout(ok, 1200))])
        .then(() => pintou)
        .then(() => requestAnimationFrame(() => requestAnimationFrame(entrar)));
    }
    // com o mouse em cima, as fotos param (dá para olhar uma foto com calma)
    vitrine.addEventListener("pointerenter", (e) => { if (e.pointerType === "mouse") { emCima = true; aplicar(); } });
    vitrine.addEventListener("pointerleave", (e) => { if (e.pointerType === "mouse") { emCima = false; aplicar(); } });
    if (form) {
      form.addEventListener("focusin", () => { preenchendo = true; aplicar(); });
      form.addEventListener("focusout", (e) => { if (!form.contains(e.relatedTarget)) { preenchendo = false; aplicar(); } });
    }
    if (temIO) new IntersectionObserver(([e]) => { naTela = e.isIntersecting; aplicar(); }).observe(vitrine);
  } else pintou.then(() => requestAnimationFrame(() => raiz.classList.add("entra")));

  // ---------- quem somos: o vídeo da amizade (sem som, em loop) toca só quando está na tela ----------
  // O endereço só entra quando ele aparece. Só H.264: todo aparelho decodifica no hardware (o AV1 quase não ficava menor).
  // Para no botão, fora da tela e com a aba escondida. Com "menos movimento" ou economia de dados ele não começa
  // sozinho: fica a capa com o botão de tocar.
  const caixaVideo = $("[data-video]");
  const video = caixaVideo && $("video", caixaVideo);
  const botaoVideo = caixaVideo && $("[data-video-pausa]", caixaVideo);
  if (video && botaoVideo) {
    let querTocar = !reduz && !economia;
    let naTela = !temIO;
    const marcar = () => {
      botaoVideo.classList.toggle("midia__pausa--parado", !querTocar);
      botaoVideo.setAttribute("aria-label", querTocar ? "Pausar o vídeo" : "Tocar o vídeo");
    };
    const carregar = () => { if (!video.getAttribute("src")) video.src = video.dataset.src; };
    const atualizar = () => {
      if (querTocar && naTela && !document.hidden) {
        carregar();
        const p = video.play();
        if (p) p.catch((erro) => {
          if (erro && erro.name === "NotAllowedError") { querTocar = false; marcar(); } // o aparelho bloqueou: fica o botão de tocar
        });
      } else if (!video.paused) video.pause();
    };
    botaoVideo.hidden = false;
    botaoVideo.addEventListener("click", () => { querTocar = !querTocar; marcar(); atualizar(); });
    document.addEventListener("visibilitychange", atualizar);
    if (temIO) new IntersectionObserver(([e]) => { naTela = e.isIntersecting; atualizar(); }, { threshold: 0.25 }).observe(video);
    marcar();
    atualizar();
  }
})();
