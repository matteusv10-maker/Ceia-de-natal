/* Ello Eterno · cadastro (topo da home e página /cadastro/ do QR code).
   Confere nome, WhatsApp e data de nascimento, envia para a planilha (Apps Script) e entrega o link do grupo do WhatsApp. */
(() => {
  "use strict";
  const C = window.ELLO || {};
  const endpoint = String(C.planilhaEndpoint || "").trim();
  const local = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
  const reduz = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const $ = (s, el = document) => el.querySelector(s);

  const form = $("#ficha");
  if (!form) return;
  const nome = $("#nome");
  const whats = $("#whats");
  const nasc = $("#nascimento");
  const botao = $('button[type="submit"]', form);
  const status = $(".ficha__status", form);
  const pronto = $(".pronto");
  const textoBotao = botao.textContent.trim();

  // de onde a pessoa veio: elloeterno.com.br/cadastro/?origem=janeiro-profetico
  // sem ?origem, vale o data-origem do formulário ("home" no topo do site, "pagina-cadastro" em /cadastro/)
  const limpaOrigem = (v) => String(v || "").toLowerCase().replace(/[^a-z0-9-]/g, "").slice(0, 40);
  const params = new URLSearchParams(location.search);
  const origem = limpaOrigem(params.get("origem") || params.get("utm_source")) || limpaOrigem(form.dataset.origem) || "site";

  const novoId = () => (window.crypto && crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
  let idEnvio = novoId(); // o mesmo envio repetido (internet caiu, toque duplo) não vira duas linhas

  const CHAVE = "ello.cadastro";
  const linkValido = (u) => /^https:\/\/(chat\.whatsapp\.com|wa\.me|(www\.)?whatsapp\.com)\//.test(String(u || ""));
  const lerSalvo = () => { try { return JSON.parse(localStorage.getItem(CHAVE) || "null"); } catch (_) { return null; } };
  const salvar = (v) => { try { localStorage.setItem(CHAVE, JSON.stringify(v)); } catch (_) { /* navegação privada */ } };

  // ---------- quem já se cadastrou neste celular vê o botão do grupo de novo ----------
  const ja = $("[data-ja]");
  const salvo = lerSalvo();
  if (ja && salvo && linkValido(salvo.grupo) && Date.now() - (salvo.em || 0) < 90 * 86400000) {
    $("[data-ja-nome]", ja).textContent = salvo.nome || "Oi";
    $("[data-ja-grupo]", ja).href = salvo.grupo;
    ja.hidden = false;
  }

  // ---------- máscaras ----------
  whats.addEventListener("input", () => {
    let d = whats.value.replace(/\D/g, "");
    if (d.length > 11 && d.startsWith("55")) d = d.slice(2); // colou com +55
    d = d.slice(0, 11);
    let out = d;
    if (d.length > 2) out = `(${d.slice(0, 2)}) ${d.slice(2)}`;
    if (d.length > 6) {
      const corte = d.length === 11 ? 7 : 6;
      out = `(${d.slice(0, 2)}) ${d.slice(2, corte)}-${d.slice(corte)}`;
    }
    whats.value = out;
  });

  nasc.addEventListener("input", () => {
    let v = nasc.value.trim();
    const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v); // preenchimento automático no formato AAAA-MM-DD
    if (iso) v = iso[3] + iso[2] + iso[1];
    const d = v.replace(/\D/g, "").slice(0, 8);
    nasc.value = d.length > 4 ? `${d.slice(0, 2)}/${d.slice(2, 4)}/${d.slice(4)}`
      : d.length > 2 ? `${d.slice(0, 2)}/${d.slice(2)}` : d;
  });

  // "14/05/2006" vira { iso: "2006-05-14" } ou { erro } com o motivo
  const lerData = (txt) => {
    const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(String(txt).trim());
    if (!m) return { erro: "formato" };
    const [d, mes, ano] = [Number(m[1]), Number(m[2]), Number(m[3])];
    const dt = new Date(ano, mes - 1, d, 12);
    if (dt.getFullYear() !== ano || dt.getMonth() !== mes - 1 || dt.getDate() !== d) return { erro: "inexistente" };
    const hoje = new Date();
    let idade = hoje.getFullYear() - ano;
    if (hoje.getMonth() < mes - 1 || (hoje.getMonth() === mes - 1 && hoje.getDate() < d)) idade--;
    if (idade < 12) return { erro: "idade" }; // abaixo de 12 anos a LGPD pede o consentimento de um responsável
    if (idade > 100) return { erro: "ano" };
    return { iso: `${m[3]}-${m[2]}-${m[1]}` };
  };
  const ERRO_DATA = {
    formato: "Escreva dia, mês e ano, assim: 14/05/2006.",
    inexistente: "Essa data não existe. Confira o dia e o mês.",
    ano: "Confira o ano em que você nasceu.",
    idade: "Confira o ano. O cadastro do Ello é a partir de 12 anos.",
  };

  // ---------- validação ----------
  const regras = [
    { el: nome, erro: $("#nome-erro"), ok: () => { const n = nome.value.trim().replace(/\s+/g, " "); return n.length >= 5 && n.includes(" "); } },
    { el: whats, erro: $("#whats-erro"), ok: () => { const d = whats.value.replace(/\D/g, "").length; return d === 10 || d === 11; } },
    { el: nasc, erro: $("#nascimento-erro"), ok: () => !lerData(nasc.value).erro, msg: () => ERRO_DATA[lerData(nasc.value).erro] },
  ];
  const marcar = (r, ruim) => {
    r.el.setAttribute("aria-invalid", ruim ? "true" : "false");
    if (ruim && r.msg) r.erro.textContent = r.msg();
    r.erro.hidden = !ruim;
  };
  regras.forEach((r) => {
    // o erro some assim que a pessoa corrige
    r.el.addEventListener("input", () => { if (r.el.getAttribute("aria-invalid") === "true" && r.ok()) marcar(r, false); });
    // ao sair de um campo preenchido, já avisa se algo está errado (campo vazio só reclama no envio)
    r.el.addEventListener("blur", () => { if (r.el.value.trim() && !r.ok()) marcar(r, true); });
  });
  const validar = () => regras.filter((r) => { const ruim = !r.ok(); marcar(r, ruim); return ruim; });

  const carregando = (sim) => {
    botao.setAttribute("aria-busy", sim ? "true" : "false");
    if (sim) {
      botao.textContent = "";
      const giro = document.createElement("span");
      giro.className = "giro";
      giro.setAttribute("aria-hidden", "true");
      botao.append(giro, " Enviando…");
    } else {
      botao.textContent = textoBotao;
    }
  };
  const mostrarStatus = (msg) => {
    status.textContent = msg;
    status.hidden = false;
  };

  // ---------- envio ----------
  form.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    if (botao.getAttribute("aria-busy") === "true") return;
    status.hidden = true;

    const erros = validar();
    if (erros.length) { erros[0].el.focus(); return; }

    const primeiroNome = nome.value.trim().split(/\s+/)[0];
    const zap = whats.value.replace(/\D/g, "");
    const dados = {
      tipo: "cadastro",
      id: `${idEnvio}-${zap}`, // trocou o número depois de um erro: conta como envio novo
      nome: nome.value.trim().replace(/\s+/g, " "),
      whatsapp: zap,
      nascimento: lerData(nasc.value).iso,
      aceite: true, // o aviso fica logo abaixo do botão
      origem,
      site: form.elements.site.value, // campo escondido: só robô preenche
      pagina: location.origin + location.pathname,
      enviadoEm: new Date().toISOString(),
    };
    if (dados.site) { mostrarOk({ primeiroNome, grupo: "" }); return; }

    if (!endpoint) {
      if (local) { // teste no computador, sem planilha ligada
        carregando(true);
        setTimeout(() => { carregando(false); mostrarOk({ primeiroNome, grupo: C.grupoWhatsApp, teste: true }); }, 700);
        return;
      }
      mostrarStatus("O cadastro abre em instantes. Tente de novo daqui a pouco ou chame a gente no Instagram @elloeterno.");
      return;
    }

    carregando(true);
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 25000);
    try {
      // text/plain evita a pré-verificação de CORS, que o Apps Script não responde
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify(dados),
        signal: ctrl.signal,
      });
      const j = await res.json().catch(() => null);
      if (!j) throw new Error("sem resposta");
      if (j.ok) {
        mostrarOk({ primeiroNome, grupo: j.grupo || C.grupoWhatsApp, repetido: j.repetido });
        idEnvio = novoId();
        return;
      }
      if (j.error === "dados") { mostrarStatus("Confira o nome, o WhatsApp e a data de nascimento e tente de novo."); return; }
      if (j.error === "ocupado") { mostrarStatus("Muita gente se cadastrando agora. Espere uns segundos e toque de novo."); return; }
      throw new Error(j.error || "erro");
    } catch (_) {
      mostrarStatus("Não conseguimos enviar agora. Confira sua internet e tente de novo. O que você escreveu continua aqui.");
    } finally {
      clearTimeout(t);
      carregando(false);
    }
  });

  // ---------- confirmação ----------
  const botaoGrupo = $("[data-grupo]");
  botaoGrupo.addEventListener("click", (ev) => { if (botaoGrupo.getAttribute("href") === "#") ev.preventDefault(); });

  function mostrarOk({ primeiroNome, grupo, repetido, teste }) {
    const link = linkValido(grupo) ? grupo : "";
    const texto = $("[data-pronto-texto]");
    $("#pronto-titulo").textContent = primeiroNome ? `Pronto, ${primeiroNome}!` : "Pronto!";

    if (link || teste) {
      botaoGrupo.href = link || "#";
      botaoGrupo.hidden = false;
      texto.textContent = repetido
        ? "Você já estava na nossa lista e seus dados foram atualizados. Se ainda não entrou no grupo, é só tocar no botão."
        : "Falta um toque: entre no grupo. É lá que sai a agenda de cada semana.";
    } else {
      botaoGrupo.hidden = true;
      texto.textContent = "Recebemos seu cadastro. A liderança do Ello vai te chamar no WhatsApp para entrar no grupo.";
    }
    $("[data-pronto-teste]").hidden = !teste;
    if (link && !teste) salvar({ nome: primeiroNome, grupo: link, em: Date.now() });

    form.hidden = true;
    if (ja) ja.hidden = true;
    pronto.hidden = false;
    pronto.focus({ preventScroll: true });
    const r = pronto.getBoundingClientRect();
    if (r.top < 0 || r.top > innerHeight * 0.6) pronto.scrollIntoView({ behavior: reduz ? "auto" : "smooth", block: "center" });
  }

  // ---------- botões "Faça parte" do resto da página levam ao formulário ----------
  document.addEventListener("click", (ev) => {
    const a = ev.target.closest('a[href="#cadastro"]');
    if (!a) return;
    ev.preventDefault();
    const alvo = form.hidden ? pronto : form;
    alvo.scrollIntoView({ behavior: reduz ? "auto" : "smooth", block: "center" });
    if (!form.hidden) setTimeout(() => nome.focus({ preventScroll: true }), reduz ? 0 : 500);
    history.replaceState(null, "", "#cadastro");
  });
})();
