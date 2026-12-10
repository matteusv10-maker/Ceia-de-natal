/**
 * ELLO ETERNO · formulários do site (elloeterno.com.br)
 * Planilha dos resultados: "Ello · Cadastros do site"
 *
 * O que faz
 * - POST tipo "cadastro" (topo da home e página /cadastro/): grava nome, WhatsApp e data de nascimento na aba
 *   "Cadastros", uma linha por WhatsApp, e devolve o link do grupo de integração, que fica na aba "Ajustes".
 *   Se o WhatsApp já estava na lista, atualiza nome e nascimento, soma 1 em "Vezes" e devolve o link do mesmo jeito.
 * - GET: responde {"ok":true}. Serve para testar a ligação.
 *
 * Como ligar (uma vez)
 * 1. Crie a planilha "Ello · Cadastros do site" → Extensões → Apps Script.
 * 2. Apague o código de exemplo, cole este arquivo inteiro e salve (ícone de disquete).
 * 3. No alto do editor, escolha a função "instalar" e clique em Executar. Autorize com a sua conta Google.
 *    Ela cria as abas "Cadastros" e "Ajustes".
 * 4. Na aba "Ajustes", cole em B2 o link de convite do grupo do WhatsApp (https://chat.whatsapp.com/...).
 * 5. Implantar → Nova implantação → engrenagem → "App da Web".
 *    Executar como: Eu · Quem pode acessar: Qualquer pessoa → Implantar.
 * 6. Copie a URL que termina em /exec e cole em planilhaEndpoint, em assets/js/config.js do site.
 * Teste: abra a URL /exec no navegador. Deve aparecer {"ok":true}.
 *
 * Trocar o link do grupo (grupo cheio, link novo): mude a célula B2 da aba "Ajustes". Vale em até 1 minuto,
 * sem mexer no site nem no script.
 *
 * Mudou este script? Implantar → Gerenciar implantações → lápis → Versão: Nova versão → Implantar.
 * A URL continua a mesma.
 *
 * Novo formulário (ex.: interessados no batismo): acrescente um item em FORMULARIOS com a aba e as colunas, um
 * trecho em doPost que monte a linha dele, e crie a página no site enviando tipo: "batismo".
 */

const FORMULARIOS = {
  cadastro: {
    aba: "Cadastros",
    cab: ["Cadastrado em", "Nome", "WhatsApp", "Conversar", "Nascimento", "Idade no cadastro", "Origem", "Vezes", "Último envio", "ID"],
  },
};
const ABA_AJUSTES = "Ajustes";

/** Rode uma vez pelo editor: cria as abas e pede a autorização da conta. */
function instalar() {
  aba_(FORMULARIOS.cadastro);
  ajustes_();
}

function doGet() {
  return json_({ ok: true });
}

function doPost(e) {
  let p;
  try {
    p = JSON.parse((e && e.postData && e.postData.contents) || "{}");
  } catch (_) {
    return json_({ ok: false, error: "dados" });
  }
  if (String(p.tipo || "cadastro") !== "cadastro") return json_({ ok: false, error: "tipo" });
  if (p.site) return json_({ ok: true, grupo: "" }); // campo escondido preenchido: robô

  const nome = limpar_(p.nome, 100);
  const zap = digitos_(p.whatsapp).replace(/^55(?=\d{10,11}$)/, "");
  const nasc = nascimento_(p.nascimento);
  const idade = nasc ? idadeEm_(nasc, new Date()) : -1;
  const origem = String(p.origem || "site").toLowerCase().replace(/[^a-z0-9-]/g, "").slice(0, 40) || "site";
  const valido = nome.length >= 3 && (zap.length === 10 || zap.length === 11) && idade >= 12 && idade <= 100 &&
    p.aceite === true;
  if (!valido) return json_({ ok: false, error: "dados" });

  // o mesmo envio chegando de novo (toque duplo, internet caiu) devolve a mesma resposta
  const cache = CacheService.getScriptCache();
  const chaveId = p.id ? "cad_" + String(p.id).replace(/[^\w-]/g, "").slice(0, 60) : "";
  if (chaveId) {
    const anterior = cache.get(chaveId);
    if (anterior) return json_(JSON.parse(anterior));
  }

  const lock = LockService.getScriptLock();
  if (!lock.tryLock(25000)) return json_({ ok: false, error: "ocupado" });
  try {
    const f = FORMULARIOS.cadastro;
    const sh = aba_(f);
    const col = colunas_(f);
    const agora = new Date();

    let linha = 0;
    const n = sh.getLastRow() - 1;
    if (n > 0) {
      const zaps = sh.getRange(2, col["WhatsApp"], n, 1).getValues();
      for (let i = 0; i < n; i++) {
        if (digitos_(zaps[i][0]).slice(-11) === zap) { linha = i + 2; break; }
      }
    }

    const jaEstava = linha > 0;
    if (jaEstava) {
      const vezes = Number(sh.getRange(linha, col["Vezes"]).getValue()) || 1;
      sh.getRange(linha, col["Nome"]).setValue(nome);
      sh.getRange(linha, col["Nascimento"]).setValue(nasc);
      sh.getRange(linha, col["Idade no cadastro"]).setValue(idade);
      sh.getRange(linha, col["Vezes"]).setValue(vezes + 1);
      sh.getRange(linha, col["Último envio"]).setValue(agora);
    } else {
      sh.appendRow([agora, nome, formatarTel_(zap), "", nasc, idade, origem, 1, agora, String(p.id || "").slice(0, 60)]);
      linha = sh.getLastRow();
      sh.getRange(linha, col["Conversar"]).setRichTextValue(SpreadsheetApp.newRichTextValue()
        .setText("Abrir conversa").setLinkUrl("https://wa.me/55" + zap).build());
    }
    SpreadsheetApp.flush();

    const res = { ok: true, grupo: linkGrupo_(), repetido: jaEstava };
    if (chaveId) cache.put(chaveId, JSON.stringify(res), 900);
    return json_(res);
  } catch (err) {
    return json_({ ok: false, error: String(err) });
  } finally {
    lock.releaseLock();
  }
}

/** Link do grupo na aba "Ajustes", célula B2 (guardado por 1 minuto para não ler a planilha a cada cadastro). */
function linkGrupo_() {
  const cache = CacheService.getScriptCache();
  const salvo = cache.get("grupo");
  if (salvo !== null) return salvo;
  const v = String(ajustes_().getRange("B2").getValue() || "").trim();
  const link = /^https:\/\/(chat\.whatsapp\.com|wa\.me|(www\.)?whatsapp\.com)\//.test(v) ? v : "";
  cache.put("grupo", link, 60);
  return link;
}

function aba_(f) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(f.aba);
  if (!sh) {
    sh = ss.insertSheet(f.aba, 0);
    sh.getRange(1, 1, 1, f.cab.length).setValues([f.cab]).setFontWeight("bold")
      .setBackground("#071C38").setFontColor("#EB7221").setHorizontalAlignment("center");
    sh.setFrozenRows(1);
    const col = colunas_(f);
    sh.getRange(2, col["Cadastrado em"], sh.getMaxRows() - 1, 1).setNumberFormat("dd/MM/yyyy HH:mm");
    sh.getRange(2, col["Último envio"], sh.getMaxRows() - 1, 1).setNumberFormat("dd/MM/yyyy HH:mm");
    sh.getRange(2, col["Nascimento"], sh.getMaxRows() - 1, 1).setNumberFormat("dd/MM/yyyy");
    sh.setColumnWidth(col["Nome"], 220);
    sh.setColumnWidth(col["Idade no cadastro"], 130);
    sh.hideColumns(col["ID"]);
  }
  return sh;
}

function ajustes_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(ABA_AJUSTES);
  if (!sh) {
    sh = ss.insertSheet(ABA_AJUSTES);
    sh.getRange("A1:C1").setValues([["Ajuste", "Valor", "Para que serve"]]).setFontWeight("bold")
      .setBackground("#071C38").setFontColor("#EB7221");
    sh.getRange("A2:C2").setValues([["Link do grupo do WhatsApp", "",
      "Cole em B2 o link de convite do grupo (https://chat.whatsapp.com/...). O site mostra esse link para quem acabou de se cadastrar."]]);
    sh.setColumnWidth(1, 210);
    sh.setColumnWidth(2, 360);
    sh.setColumnWidth(3, 520);
    sh.setFrozenRows(1);
  }
  return sh;
}

function colunas_(f) {
  return Object.fromEntries(f.cab.map((h, i) => [h, i + 1]));
}

// "AAAA-MM-DD" vira data (meio-dia, para o fuso não mudar o dia); data que não existe volta null
function nascimento_(v) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(v || ""));
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12);
  return d.getFullYear() === Number(m[1]) && d.getMonth() === Number(m[2]) - 1 && d.getDate() === Number(m[3]) ? d : null;
}

function idadeEm_(nasc, hoje) {
  let anos = hoje.getFullYear() - nasc.getFullYear();
  if (hoje.getMonth() < nasc.getMonth() || (hoje.getMonth() === nasc.getMonth() && hoje.getDate() < nasc.getDate())) anos--;
  return anos;
}

function digitos_(v) {
  return String(v || "").replace(/\D/g, "");
}

function formatarTel_(d) {
  if (d.length === 11) return d.slice(0, 2) + " " + d.slice(2, 7) + "-" + d.slice(7);
  if (d.length === 10) return d.slice(0, 2) + " " + d.slice(2, 6) + "-" + d.slice(6);
  return d;
}

// evita que alguém grave fórmulas na planilha (ex.: "=IMPORTXML(...)")
function limpar_(valor, max) {
  const t = String(valor || "").replace(/\s+/g, " ").trim().slice(0, max);
  return /^[=+\-@]/.test(t) ? "'" + t : t;
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
