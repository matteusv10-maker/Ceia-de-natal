/* DIM · monta uma planilha do Excel (.xlsx) no próprio aparelho, sem biblioteca e sem mandar nada para fora.
 * Um .xlsx é um .zip com arquivos XML dentro. Todo texto entra como texto (nunca vira fórmula).
 * Uso: PlanilhaDIM.montar([{ nome, larguras, linhas, congelar, filtro, juntar, larga }]) devolve os bytes do arquivo.
 * linhas: lista de linhas; cada célula é null ou { v: valor, e: estilo } (estilos: ver ESTILOS).
 * juntar: lista de [linha, primeira coluna, última coluna], contadas do 0. larga: imprime em várias páginas, sem encolher.
 * graficos: lista de barras deitadas { linha, altura, colunas: onde fica; de, ate: linhas dos números (os nomes estão na 1ª coluna);
 * valor: coluna dos números; cores: uma por linha; max: o tamanho da barra cheia; descricao }. Leem as próprias células da página. */
(function (raiz) {
  'use strict';
  const MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  const te = new TextEncoder();
  // a posição na lista é o número do estilo dentro do arquivo; o primeiro vale para toda célula vazia (sem linha)
  const ESTILOS = ['vazia', 'txt', 'titulo', 'sub', 'secao', 'cab', 'longo', 'num', 'pct', 'data', 'cabnum', 'dia'];

  const xml = s => String(s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const CAB = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
  const NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
  const NSR = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';

  // 0 vira A, 25 vira Z, 26 vira AA
  function coluna(i) {
    let s = '';
    for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + (n - 1) % 26) + s;
    return s;
  }
  // o Excel conta os dias desde 30/12/1899; vale o dia no relógio de quem exporta
  function serial(ms) {
    const d = new Date(ms);
    return Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5) + 25569;
  }

  function folha(f, textos) {
    const maior = f.linhas.reduce((m, l) => Math.max(m, l.length), 1);
    const corpo = f.linhas.map((l, i) => {
      const cels = l.map((c, j) => {
        if (!c || c.v == null || c.v === '') return c && c.e === 'cab' ? '<c r="' + coluna(j) + (i + 1) + '" s="' + ESTILOS.indexOf('cab') + '"/>' : '';
        const e = Math.max(0, ESTILOS.indexOf(c.e || 'txt'));
        const r = '<c r="' + coluna(j) + (i + 1) + '" s="' + e + '"';
        if (c.e === 'data') return r + '><v>' + serial(c.v) + '</v></c>';
        if (typeof c.v === 'number' && isFinite(c.v)) return r + '><v>' + c.v + '</v></c>';
        const t = String(c.v).slice(0, 32000);
        if (!textos.onde.has(t)) { textos.onde.set(t, textos.lista.length); textos.lista.push(t); }
        textos.usos++;
        return r + ' t="s"><v>' + textos.onde.get(t) + '</v></c>';
      }).join('');
      return cels ? '<row r="' + (i + 1) + '">' + cels + '</row>' : '';
    }).join('');
    const n = f.congelar || 0;
    return CAB + '<worksheet xmlns="' + NS + '" xmlns:r="' + NSR + '"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>' +
      '<dimension ref="A1:' + coluna(maior - 1) + Math.max(1, f.linhas.length) + '"/>' +
      '<sheetViews><sheetView showGridLines="' + (n ? 1 : 0) + '" workbookViewId="0">' +
      (n ? '<pane ySplit="' + n + '" topLeftCell="A' + (n + 1) + '" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft"/>' : '') +
      '</sheetView></sheetViews><sheetFormatPr defaultRowHeight="15"/>' +
      '<cols>' + (f.larguras || [20]).map((w, i) => '<col min="' + (i + 1) + '" max="' + (i + 1) + '" width="' + w + '" customWidth="1"/>').join('') + '</cols>' +
      '<sheetData>' + corpo + '</sheetData>' +
      (f.filtro && n ? '<autoFilter ref="A' + n + ':' + coluna(maior - 1) + Math.max(n, f.linhas.length) + '"/>' : '') +
      (f.juntar && f.juntar.length ? '<mergeCells count="' + f.juntar.length + '">' + f.juntar.map(j =>
        '<mergeCell ref="' + coluna(j[1]) + (j[0] + 1) + ':' + coluna(j[2]) + (j[0] + 1) + '"/>').join('') + '</mergeCells>' : '') +
      '<pageMargins left="0.5" right="0.5" top="0.6" bottom="0.6" header="0.3" footer="0.3"/>' +
      '<pageSetup paperSize="9" orientation="' + (maior > 5 ? 'landscape' : 'portrait') + '"' + (f.larga ? ' fitToWidth="0"' : '') + ' fitToHeight="0"/>' + (f.graficos ? '<drawing r:id="rId1"/>' : '') + '</worksheet>';
  }

  /* ---------------- gráficos do Excel: ficam soltos em cima das células, na página que os pediu ---------------- */
  const NSC = 'http://schemas.openxmlformats.org/drawingml/2006/chart';
  const NSA = 'http://schemas.openxmlformats.org/drawingml/2006/main';
  function desenho(graficos) {
    const ponto = (c, l) => '<xdr:col>' + c + '</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>' + l + '</xdr:row><xdr:rowOff>0</xdr:rowOff>';
    return CAB + '<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="' + NSA + '">' + graficos.map((g, i) => '<xdr:twoCellAnchor>' +
      '<xdr:from>' + ponto(0, g.linha) + '</xdr:from><xdr:to>' + ponto(g.colunas, g.linha + g.altura) + '</xdr:to>' +
      '<xdr:graphicFrame macro=""><xdr:nvGraphicFramePr><xdr:cNvPr id="' + (i + 2) + '" name="Gráfico ' + (i + 1) + '" descr="' + xml(g.descricao || '') + '"/><xdr:cNvGraphicFramePr/></xdr:nvGraphicFramePr>' +
      '<xdr:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></xdr:xfrm><a:graphic><a:graphicData uri="' + NSC + '"><c:chart xmlns:c="' + NSC + '" xmlns:r="' + NSR + '" r:id="rId' + (i + 1) + '"/></a:graphicData></a:graphic>' +
      '</xdr:graphicFrame><xdr:clientData/></xdr:twoCellAnchor>').join('') + '</xdr:wsDr>';
  }
  function grafico(f, aba, g) {
    const ref = c => "'" + aba.replace(/'/g, "''") + "'!$" + coluna(c) + '$' + (g.de + 1) + ':$' + coluna(c) + '$' + (g.ate + 1);
    const pontos = c => '<c:ptCount val="' + (g.ate - g.de + 1) + '"/>' + f.linhas.slice(g.de, g.ate + 1).map((l, i) => '<c:pt idx="' + i + '"><c:v>' + xml(l[c].v) + '</c:v></c:pt>').join('');
    const cor = c => '<a:solidFill><a:srgbClr val="' + c + '"/></a:solidFill>';
    const letra = (c, negrito) => '<c:txPr><a:bodyPr/><a:lstStyle/><a:p><a:pPr><a:defRPr sz="1000" b="' + (negrito ? 1 : 0) + '">' + cor(c) + '</a:defRPr></a:pPr><a:endParaRPr lang="pt-BR"/></a:p></c:txPr>';
    return CAB + '<c:chartSpace xmlns:c="' + NSC + '" xmlns:a="' + NSA + '" xmlns:r="' + NSR + '"><c:roundedCorners val="0"/><c:chart><c:autoTitleDeleted val="1"/><c:plotArea><c:layout/>' +
      '<c:barChart><c:barDir val="bar"/><c:grouping val="clustered"/><c:varyColors val="0"/>' +
      '<c:ser><c:idx val="0"/><c:order val="0"/><c:tx><c:v>' + xml(g.descricao || '') + '</c:v></c:tx><c:spPr>' + cor(g.cores[0]) + '</c:spPr><c:invertIfNegative val="0"/>' +
      g.cores.map((c, i) => '<c:dPt><c:idx val="' + i + '"/><c:invertIfNegative val="0"/><c:bubble3D val="0"/><c:spPr>' + cor(c) + '</c:spPr></c:dPt>').join('') +
      '<c:dLbls><c:spPr><a:noFill/><a:ln><a:noFill/></a:ln></c:spPr>' + letra('1D1D1F', true) + '<c:dLblPos val="outEnd"/><c:showLegendKey val="0"/><c:showVal val="1"/><c:showCatName val="0"/><c:showSerName val="0"/><c:showPercent val="0"/><c:showBubbleSize val="0"/></c:dLbls>' +
      '<c:cat><c:strRef><c:f>' + ref(0) + '</c:f><c:strCache>' + pontos(0) + '</c:strCache></c:strRef></c:cat>' +
      '<c:val><c:numRef><c:f>' + ref(g.valor) + '</c:f><c:numCache><c:formatCode>General</c:formatCode>' + pontos(g.valor) + '</c:numCache></c:numRef></c:val></c:ser>' +
      '<c:gapWidth val="55"/><c:axId val="111111111"/><c:axId val="222222222"/></c:barChart>' +
      // de cima para baixo na ordem da tabela
      '<c:catAx><c:axId val="111111111"/><c:scaling><c:orientation val="maxMin"/></c:scaling><c:delete val="0"/><c:axPos val="l"/><c:numFmt formatCode="General" sourceLinked="0"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/>' +
      '<c:spPr><a:ln w="9525">' + cor('C9CCD6') + '</a:ln></c:spPr>' + letra('1D1D1F') + '<c:crossAx val="222222222"/><c:crosses val="autoZero"/><c:auto val="0"/><c:lblAlgn val="ctr"/><c:lblOffset val="100"/><c:noMultiLvlLbl val="1"/></c:catAx>' +
      '<c:valAx><c:axId val="222222222"/><c:scaling><c:orientation val="minMax"/><c:max val="' + g.max + '"/><c:min val="0"/></c:scaling><c:delete val="1"/><c:axPos val="t"/><c:numFmt formatCode="#,##0" sourceLinked="0"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/>' +
      '<c:crossAx val="111111111"/><c:crosses val="autoZero"/><c:crossBetween val="between"/></c:valAx>' +
      '</c:plotArea><c:plotVisOnly val="1"/><c:dispBlanksAs val="gap"/></c:chart><c:spPr>' + cor('FFFFFF') + '<a:ln><a:noFill/></a:ln></c:spPr></c:chartSpace>';
  }

  const FONTE = (tam, cor, negrito) => '<font>' + (negrito ? '<b/>' : '') + '<sz val="' + tam + '"/><color rgb="FF' + cor + '"/><name val="Calibri"/><family val="2"/></font>';
  const xf = (num, fonte, fundo, borda, alinha) => '<xf numFmtId="' + num + '" fontId="' + fonte + '" fillId="' + fundo + '" borderId="' + borda +
    '" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment ' + alinha + '/></xf>';
  const ESTILO = CAB + '<styleSheet xmlns="' + NS + '">' +
    '<numFmts count="1"><numFmt numFmtId="164" formatCode="dd/mm/yyyy"/></numFmts>' +
    '<fonts count="5">' + FONTE(11, '1D1D1F') + FONTE(16, '1D1D1F', 1) + FONTE(10, '6E6E73') + FONTE(12, '1D1D1F', 1) + FONTE(11, 'FFFFFF', 1) + '</fonts>' +
    '<fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>' +
    '<fill><patternFill patternType="solid"><fgColor rgb="FF2B3A8C"/><bgColor indexed="64"/></patternFill></fill>' +
    '<fill><patternFill patternType="solid"><fgColor rgb="FFE4E8FB"/><bgColor indexed="64"/></patternFill></fill></fills>' +
    '<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border>' +
    '<border><left/><right/><top/><bottom style="thin"><color rgb="FFE3E3E8"/></bottom><diagonal/></border></borders>' +
    '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
    '<cellXfs count="' + ESTILOS.length + '">' + [
      xf(0, 0, 0, 0, 'vertical="top"'), // vazia
      xf(0, 0, 0, 1, 'vertical="top"'), // txt
      xf(0, 1, 0, 0, 'vertical="center"'), // titulo
      xf(0, 2, 0, 0, 'vertical="center"'), // sub
      xf(0, 3, 0, 0, 'vertical="center"'), // secao
      xf(0, 4, 2, 0, 'vertical="center" wrapText="1"'), // cab
      xf(0, 0, 0, 1, 'vertical="top" wrapText="1"'), // longo
      xf(3, 0, 0, 1, 'vertical="top" horizontal="right"'), // num
      xf(9, 0, 0, 1, 'vertical="top" horizontal="right"'), // pct
      xf(164, 0, 0, 1, 'vertical="top" horizontal="left"'), // data
      xf(0, 4, 2, 0, 'vertical="center" horizontal="right" wrapText="1"'), // cabnum
      xf(0, 3, 3, 0, 'vertical="center" horizontal="left"'), // dia
    ].join('') + '</cellXfs>' +
    '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';

  /* ---------------- o .zip (sem compressão: a planilha é pequena) ---------------- */
  const TAB = new Uint32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  function crc(b) {
    let c = 0xFFFFFFFF;
    for (let i = 0; i < b.length; i++) c = TAB[(c ^ b[i]) & 255] ^ (c >>> 8);
    return (c ^ 0xFFFFFFFF) >>> 0;
  }
  function zip(arquivos) {
    const agora = new Date();
    const hora = agora.getHours() << 11 | agora.getMinutes() << 5 | agora.getSeconds() >> 1;
    const dia = (agora.getFullYear() - 1980) << 9 | (agora.getMonth() + 1) << 5 | agora.getDate();
    const partes = [];
    const central = [];
    let pos = 0;
    const bloco = campos => {
      const b = new Uint8Array(campos.reduce((s, c) => s + c[1], 0));
      const v = new DataView(b.buffer);
      let i = 0;
      campos.forEach(([valor, tam]) => { if (tam === 4) v.setUint32(i, valor, true); else v.setUint16(i, valor, true); i += tam; });
      return b;
    };
    arquivos.forEach(([nome, texto]) => {
      const n = te.encode(nome);
      const d = te.encode(texto);
      const comum = [[20, 2], [0, 2], [0, 2], [hora, 2], [dia, 2], [crc(d), 4], [d.length, 4], [d.length, 4], [n.length, 2], [0, 2]];
      const local = bloco([[0x04034b50, 4]].concat(comum));
      central.push(bloco([[0x02014b50, 4], [20, 2]].concat(comum, [[0, 2], [0, 2], [0, 2], [0, 4], [pos, 4]])), n);
      partes.push(local, n, d);
      pos += local.length + n.length + d.length;
    });
    const tam = central.reduce((s, b) => s + b.length, 0);
    const tudo = partes.concat(central, bloco([[0x06054b50, 4], [0, 2], [0, 2], [arquivos.length, 2], [arquivos.length, 2], [tam, 4], [pos, 4], [0, 2]]));
    const out = new Uint8Array(tudo.reduce((s, b) => s + b.length, 0));
    let i = 0;
    tudo.forEach(b => { out.set(b, i); i += b.length; });
    return out;
  }

  function montar(folhas) {
    const textos = { onde: new Map(), lista: [], usos: 0 };
    const nomes = folhas.map(f => xml(f.nome.replace(/[\\/?*[\]:]/g, ' ').slice(0, 31)));
    const abas = folhas.map(f => folha(f, textos));
    const filtros = folhas.map((f, i) => (f.filtro && f.congelar ? '<definedName name="_xlnm._FilterDatabase" localSheetId="' + i + '" hidden="1">\'' + nomes[i] + '\'!$A$' +
      f.congelar + ':$' + coluna(f.linhas.reduce((m, l) => Math.max(m, l.length), 1) - 1) + '$' + Math.max(f.congelar, f.linhas.length) + '</definedName>' : '')).join('');
    const TIPO = 'application/vnd.openxmlformats-officedocument.spreadsheetml.';
    const DES = 'application/vnd.openxmlformats-officedocument.drawing';
    let quantos = 0; // gráficos no arquivo inteiro: cada um tem o seu número
    const comGraf = folhas.map((f, i) => ({ i, g: (f.graficos || []).map(g => ({ g, n: ++quantos })) })).filter(x => x.g.length);
    const ligas = l => CAB + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + l.map(([tipo, alvo], i) => '<Relationship Id="rId' + (i + 1) + '" Type="' + NSR + '/' + tipo + '" Target="' + alvo + '"/>').join('') + '</Relationships>';
    return zip([
      ['[Content_Types].xml', CAB + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>' +
        '<Override PartName="/xl/workbook.xml" ContentType="' + TIPO + 'sheet.main+xml"/>' +
        abas.map((a, i) => '<Override PartName="/xl/worksheets/sheet' + (i + 1) + '.xml" ContentType="' + TIPO + 'worksheet+xml"/>').join('') +
        '<Override PartName="/xl/styles.xml" ContentType="' + TIPO + 'styles+xml"/><Override PartName="/xl/sharedStrings.xml" ContentType="' + TIPO + 'sharedStrings+xml"/>' +
        comGraf.map(x => '<Override PartName="/xl/drawings/drawing' + (x.i + 1) + '.xml" ContentType="' + DES + '+xml"/>' + x.g.map(y => '<Override PartName="/xl/charts/chart' + y.n + '.xml" ContentType="' + DES + 'ml.chart+xml"/>').join('')).join('') + '</Types>'],
      ['_rels/.rels', CAB + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        '<Relationship Id="rId1" Type="' + NSR + '/officeDocument" Target="xl/workbook.xml"/></Relationships>'],
      ['xl/workbook.xml', CAB + '<workbook xmlns="' + NS + '" xmlns:r="' + NSR + '"><sheets>' +
        nomes.map((n, i) => '<sheet name="' + n + '" sheetId="' + (i + 1) + '" r:id="rId' + (i + 1) + '"/>').join('') + '</sheets>' +
        (filtros ? '<definedNames>' + filtros + '</definedNames>' : '') + '</workbook>'],
      ['xl/_rels/workbook.xml.rels', CAB + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        abas.map((a, i) => '<Relationship Id="rId' + (i + 1) + '" Type="' + NSR + '/worksheet" Target="worksheets/sheet' + (i + 1) + '.xml"/>').join('') +
        '<Relationship Id="rId' + (abas.length + 1) + '" Type="' + NSR + '/styles" Target="styles.xml"/>' +
        '<Relationship Id="rId' + (abas.length + 2) + '" Type="' + NSR + '/sharedStrings" Target="sharedStrings.xml"/></Relationships>'],
      ['xl/styles.xml', ESTILO],
      ['xl/sharedStrings.xml', CAB + '<sst xmlns="' + NS + '" count="' + textos.usos + '" uniqueCount="' + textos.lista.length + '">' +
        textos.lista.map(t => '<si><t xml:space="preserve">' + xml(t) + '</t></si>').join('') + '</sst>'],
    ].concat(abas.map((a, i) => ['xl/worksheets/sheet' + (i + 1) + '.xml', a]), ...comGraf.map(x => [
      ['xl/worksheets/_rels/sheet' + (x.i + 1) + '.xml.rels', ligas([['drawing', '../drawings/drawing' + (x.i + 1) + '.xml']])],
      ['xl/drawings/drawing' + (x.i + 1) + '.xml', desenho(folhas[x.i].graficos)],
      ['xl/drawings/_rels/drawing' + (x.i + 1) + '.xml.rels', ligas(x.g.map(y => ['chart', '../charts/chart' + y.n + '.xml']))],
    ].concat(x.g.map(y => ['xl/charts/chart' + y.n + '.xml', grafico(folhas[x.i], nomes[x.i], y.g)])))));
  }

  raiz.PlanilhaDIM = { montar: montar, MIME: MIME };
})(typeof window !== 'undefined' ? window : globalThis);
