# Ello Eterno · elloeterno.com.br

Site do **Ello Eterno**, o ministério de jovens da AD Brás. Serve para três coisas:

1. **Cadastro** (no topo da home e em `/cadastro/`): a pessoa deixa nome, WhatsApp e data de nascimento, e na hora recebe o link do **grupo de integração do Ello** no WhatsApp. O QR code dos eventos aponta para `/cadastro/`.
2. **Apresentar o Ello**: Agenda Ello (os destaques do ano e os encontros da semana), quem somos, fotos de 2026, a liderança e o Instagram.
3. **Crescer com os eventos**: cada evento ou formulário novo (outro E-Power, interessados no batismo...) ganha a sua página dentro deste mesmo site.

A ID visual é a do E-Power sem os elementos de mar: azul-noite `#071C38`, laranja `#EB7221` de destaque, azul-céu `#57CAFF` nos rótulos, papel `#F1F0EC`, títulos em **Anton** e textos em **Archivo**, com o grão por cima.

## Páginas

| Endereço | Arquivo | O que tem |
|---|---|---|
| `/` | `index.html` | Início: topo com o cadastro ("Faça parte do Ello"), palco, Agenda Ello (Janeiro Profético, UMADESP 2027 e "Toda semana"), quem somos (com o vídeo da amizade), Fique por dentro (as 8 últimas publicações do @elloeterno), Nossas lideranças, chamada que leva ao cadastro do topo |
| `/cadastro/` | `cadastro/index.html` | O mesmo formulário, numa página só dele (QR code dos eventos) |
| `/santa-ceia/` | `santa-ceia/index.html` | Santa Ceia com a Família (1 a 5/12/2026, agendamentos encerrados) |
| qualquer outro | `404.html` | Página não encontrada, com links para o início e o cadastro |

Arquivos de apoio: `assets/css/ello.css` (visual do site novo), `assets/js/config.js` (endereço da planilha, vale para os dois formulários), `assets/js/ello.js` (entrada e fotos do topo, botão da barra, revelação ao rolar, palco, pilha dos destaques, selo "Hoje/Próximo" da agenda, carrossel e vídeo da amizade), `assets/js/cadastro.js` (formulário). A Santa Ceia continua com os arquivos dela (`style.css`, `main.js`).

## 1. Ligar o cadastro na planilha (uma vez)

Enquanto `planilhaEndpoint` estiver vazio, o formulário não envia nada: no site publicado ele avisa que o cadastro abre em instantes, e no computador (localhost) simula o envio para teste.

Depois do envio aparece a tela "Pronto, Nome!" com um botão só, "Entrar no grupo", o texto "Falta um toque: entre no grupo. É lá que sai a agenda de cada semana." e o link "Ver a agenda" (o "Seguir @elloeterno" saiu dessa tela em 10/12/2026, para não abrir outra saída na hora do toque no grupo). No celular ela fica no meio, como o resto do site.

1. Crie a planilha **Ello · Cadastros do site** → **Extensões → Apps Script**.
2. Apague o código de exemplo, cole o conteúdo de `integracoes/ello-site.gs` e salve.
3. Escolha a função **instalar** e clique em **Executar**. Autorize com a sua conta Google. Ela cria as abas **Cadastros** e **Ajustes**.
4. Na aba **Ajustes**, cole em **B2** o link de convite do grupo (`https://chat.whatsapp.com/...`).
5. **Implantar → Nova implantação →** engrenagem → **App da Web**.
   - Executar como: **Eu**
   - Quem pode acessar: **Qualquer pessoa**
6. Copie a URL que termina em `/exec` e cole em `planilhaEndpoint`, no arquivo `assets/js/config.js`. Vale para o topo da home e para `/cadastro/`.
7. Teste: abra a URL `/exec` no navegador. Deve aparecer `{"ok":true}`.

**A aba Cadastros** tem uma linha por WhatsApp: Cadastrado em, Nome, WhatsApp, Conversar (link "Abrir conversa"), Nascimento, Idade no cadastro, Origem, Vezes, Último envio e ID (oculta). Se a pessoa se cadastra de novo com o mesmo número, a linha é atualizada e "Vezes" sobe, sem duplicar.

**Origem**: `home` (topo do site), `pagina-cadastro` (`/cadastro/` sem parâmetro) ou o que vier em `?origem=` (ex.: `janeiro-profetico`, `qr`).

**Idade**: o cadastro aceita de 12 a 100 anos. Abaixo de 12 a LGPD pede o consentimento de um responsável, e o formulário não coleta isso. Para mudar, troque o 12 em `assets/js/cadastro.js` (função `lerData`) e em `integracoes/ello-site.gs` (linha do `valido`).

**Consentimento**: em vez de caixa para marcar, o aviso fica logo abaixo do botão ("Ao enviar, você aceita receber mensagens do Ello no WhatsApp..."), e o envio leva `aceite: true`.

**Trocar o link do grupo** (grupo cheio, link novo): mude a célula B2 da aba Ajustes. Vale em até 1 minuto, sem mexer no site.

**Mudou o script?** Implantar → Gerenciar implantações → lápis → Versão: **Nova versão** → Implantar. A URL continua a mesma.

## 2. QR codes e de onde a pessoa veio

O cadastro guarda a **Origem** de cada pessoa, lida do endereço: `elloeterno.com.br/cadastro/?origem=janeiro-profetico` grava "janeiro-profetico". Sem `?origem=`, grava "site". Só vale letra minúscula, número e hífen.

Em `material/qr/` (azul-noite sobre branco, correção de erro alta, testados com leitor):

| Arquivo | Leva para | Uso |
|---|---|---|
| `qr-janeiro-profetico.svg` / `.png` (2120 px) | `/cadastro/?origem=janeiro-profetico` | Janeiro Profético |
| `qr-cadastro.svg` / `.png` (1960 px) | `/cadastro/?origem=qr` | Qualquer outro material impresso |

Para outro evento, gere um QR novo com outra origem (ex.: `?origem=epower-2027`). Imprima com pelo menos 3 cm de lado e deixe a margem branca em volta.

## 3. Mudar a agenda, as fotos e as redes

- **Destaques da Agenda Ello** (`index.html`, `ol.destaques` dentro de `#agenda`): um `<li class="destaque">` por evento grande; hoje são Janeiro Profético e UMADESP 2027.
  - Cada cartão tem `style="--n:0"`, `--n:1`, `--n:2`... na ordem (é o degrau da pilha), e a foto tem `--foco`, o ponto que não pode ser cortado (ex.: `--foco:50% 34%`).
  - Cartão laranja: `destaque destaque--chama`, com `chip--noite` e `botao--noite`. Cartão azul: `chip--chama` e `botao--chama`.
  - Quando sair a data, troque "Datas em breve" e a linha ao lado (ex.: "Janeiro de 2027") pela data. No máximo 3 destaques; evento que passou sai da lista.
- **Toda semana** (`.semana`, logo abaixo dos destaques): cada encontro é um `<li class="dia">`. Troque o texto e os campos `data-dia` (0 = domingo … 6 = sábado) e `data-fim` (até que horas aparece "Hoje"). O selo "Hoje", "Amanhã" ou "Próximo" aparece sozinho no encontro mais perto, pelo horário de São Paulo.
  - A **Sexta Jovem** não é toda semana. Quando tiver data, coloque `data-data="AAAA-MM-DD"` e `data-fim="22:30"` no `<li>` dela e troque "Sextas especiais" pela data e hora (ex.: "Sexta · 23/01 · 19h30").
- **Endereço:** Av. Celso Garcia, 560, Brás, no rodapé da home e do cadastro e no JSON-LD do `index.html` (pedido em 10/12/2026). O "Toda semana" da agenda ainda diz "Na sede da AD Brás: Rua Coimbra, 343" (com o Como chegar para lá), até a liderança confirmar onde são a oração e o ensaio.
- **Fotos** (`assets/img/fotos/`): WebP sem a marca d'água, só com as fotos que a liderança mandou em 09/12/2026. O nome diz onde cada uma entra: `topo-NN` nas colunas de fotos do topo (4:5, 400 e 720 px, com o rosto no meio), `palco-equipe` com `palco-coral`, `palco-bateria`, `palco-paz` e `palco-vozes` na cena que cresce, `jp-arte` e `umadesp-arte` nos destaques, `semana-*` no "Toda semana", `amizade-720` (capa do vídeo de Quem somos), `ig-*` nas capas do Fique por dentro e `cadastro-*` na página `/cadastro/`. Para trocar uma foto, salve a nova com o mesmo nome e a mesma proporção. As fotos originais, os scripts dos recortes (`centra_rostos.py` para o topo, `exporta_fotos_v5.py` e `exporta_fotos_v6.py` para as outras) e as fotos que saíram do site (`fora-do-site/`) ficam fora do repositório, em `_pesquisa/site-ello-fotos` (pasta do projeto no PC).
- **Fotos do topo** (`.vitrine`): três colunas de fotos em carrossel vertical sem fim. Cada coluna traz duas fotos no HTML e as outras no `<template>` dela; o `ello.js` acrescenta as do `<template>` e copia a coluna para o loop emendar. A coluna com `data-sentido="desce"` desce e as outras sobem. No começo, as fotos das cinco lideranças (Bispo Samuel Ferreira, Bruno Villas, Ellen Villas, Vânia Barretos e Pastor Cleiton) ficam no meio da faixa: o `data-ancora` da coluna diz qual foto começa no centro. Cada foto tem `object-position: 50% Y%`, com Y = a altura do rosto no recorte, para o rosto ficar no meio de qualquer quadro; o `centra_rostos.py` calcula esse número e grava em `topo-v7.json`. Para pôr uma foto nova, acrescente um `<figure class="vitrine__foto">` igual aos outros no `<template>` de uma coluna. Ao trocar o arquivo de uma foto, suba o `?v=` dela.
- As fotos antigas (`heroi-*`, `palco-a` a `palco-d`, `quem-somos` e a pasta `assets/img/site/`) saíram do repositório em 09/12/2026 e estão guardadas em `_pesquisa/site-ello-fotos/fora-do-site/`.
- **Vídeo da amizade** (Quem somos, `[data-video]`): `assets/video/amizade.mp4` (H.264, 1,3 MB, 720x720, 30 quadros por segundo), sem som, em loop, com a capa `amizade-720.webp`. São quatro trechos de três takes do E-Power (MVI_2674, MVI_2764 e MVI_2737) em velocidade normal levemente acelerada (1,25x); o último trecho termina no quadro em que o primeiro começa, então o loop emenda sem pulo. Para trocar, salve o vídeo e a capa com os mesmos nomes e suba o `?v=` do vídeo no `index.html`. O script é o `_pesquisa/site-ello-fotos/gif-amizade/monta_video_v2.sh` (pasta do projeto no PC).
- **Lideranças** (`#liderancas`): fotos redondas em `assets/img/liderancas/` (360x360, as mesmas do site do E-Power). Para trocar alguém, salve a foto nova com o mesmo nome e mude o nome e o cargo no `<li class="lider">`.
- **Rodapé** (`.rodape`, refeito em 10/12/2026 com as refs Kelvin, Hillsong e Builders Table): duas zonas. De um lado a marca, a frase "Ministério de jovens da AD Brás." e o "Faça parte" ("Entre no grupo do WhatsApp." e o botão de contorno "Quero participar do Ello", que leva ao formulário do topo, `#cadastro`); do outro, Onde (endereço e Como chegar), Siga (os @ direto, com o ícone do Instagram, sem a palavra "Instagram" na frente) e Veja também. Links com 44 px de toque e sublinhado só no hover. No celular fica tudo no eixo do meio (os @ num bloco centralizado, com os ícones um embaixo do outro); de 760 a 1099 px a marca fica em cima e os três grupos lado a lado; desde 1100 px as duas zonas ficam lado a lado. No cadastro o rodapé é o mesmo, sem o "Faça parte" (o formulário já está na página) e com "No site: Agenda da semana".

**Página nova** (evento, batismo...): crie a pasta (ex.: `batismo/index.html`) copiando `cadastro/index.html`, que já tem barra, rodapé e formulário no visual do site; ponha o link no rodapé, em "Veja também" (onde já estão o E-Power e a Santa Ceia), ou num destaque da agenda, e o endereço no `sitemap.xml`. Para um formulário com outra planilha ou outra aba, acrescente o item em `FORMULARIOS` no `ello-site.gs` e envie `tipo: "batismo"` no JS da página.

### Como a home se mexe

O ritmo segue o do Nubank Ultravioleta, com a ID do Ello: blocos de cor chapada, fotos grandes e animações presas à rolagem (`assets/js/ello.js`).

- **Topo:** três colunas de fotos em carrossel vertical sem fim: a do meio desce e as dos lados sobem, cada uma num ritmo (10, 12,5 e 11,25 s por foto, `SEG_POR_FOTO` no `ello.js`). As fotos somem aos poucos em cima e embaixo da faixa (máscara da `.vitrine__janela`: no computador `--fade`, 24% da altura; abaixo de 900 px uma curva em S mais suave, 14% em cima e 26% embaixo, pedida em 10/12/2026 porque o degradê do celular estava forte): é o único degradê sobre foto do site, pedido em 10/12/2026. O carrossel para com o mouse em cima, com o foco no formulário e fora da tela (o botão de pausa do canto saiu em 10/12/2026, a pedido do usuário). A entrada (título, texto, formulário e colunas subindo) espera a página aparecer na tela e a primeira foto de cada coluna carregar (no máximo 1,2 s), para não acontecer escondida. No tablet em pé (600 a 899 px) a faixa fica um pouco mais alta e as fotos deitadas (5:4).
- **Palco** (`[data-palco]`): a seção tem 2,6 telas de altura e a cena fica presa. A rolagem vira três números de 0 a 1: `--e` (a foto do meio cresce até a tela inteira e as dos lados saem), `--t` (o título some) e `--c` (o cartão "Agenda Ello" entra).
- **Agenda Ello:** os destaques ficam presos um sobre o outro; o de baixo sobe e cobre o de cima, que encolhe e escurece (`[data-pilha]`, número `--p` de 0 a 1 em cada cartão). Só acontece com movimento liberado e tela com 600 px de altura ou mais; senão viram uma lista comum. No "Toda semana", no computador, a foto da esquerda fica presa e troca conforme o encontro que está no meio da tela; no celular, cada encontro mostra a foto dele em cima do texto.
- **Fique por dentro** (`#momentos`, as capas das 8 últimas publicações do @elloeterno): carrossel que só anda quando a pessoa quer (pedido em 10/12/2026): setas, pontos ou arrastando. Não avança sozinho e não tem botão de pausa; no primeiro post a seta de voltar fica apagada e no último a de avançar. No celular, o post da vez para no meio da tela, com os vizinhos aparecendo dos dois lados.
- **Vídeo da amizade:** só baixa quando aparece e só toca enquanto está na tela (sem som, em loop), com botão de pausa; se a pessoa pausar, ele não volta sozinho.
- **Barra no celular:** enquanto o formulário do topo está na tela, o lugar do "Faça parte" mostra "Ver agenda", porque a pessoa já está no formulário.
- **Alinhamento no celular e no tablet em pé (abaixo de 900 px):** tudo no eixo do meio, a pedido do usuário em 10/12/2026: rótulos (com o traço dos dois lados), títulos, textos, botões, os campos do formulário (WhatsApp e nascimento com a mesma largura a partir de 360 px), o "Toda semana", o carrossel e o rodapé. A barra do topo continua com a marca de um lado e o botão do outro, e os botões de pausa seguem no canto das fotos e do vídeo. Do computador para cima (900 px ou mais) tudo segue alinhado à esquerda. Essas regras ficam no fim do `ello.css`.
- Com "reduzir movimento" ligado no aparelho, ou sem JavaScript, nada se mexe: o palco vira título, foto e cartão, os destaques viram lista, as fotos do topo não trocam e o carrossel não avança sozinho. Com "reduzir movimento" ou economia de dados, o vídeo não baixa e só toca quando a pessoa aperta o botão.
- Ao mudar o CSS ou o JS, suba o `?v=` deles no `index.html`, no `cadastro/index.html` e no `404.html`, para ninguém ficar com a versão velha guardada.

## 4. Compartilhamento e SEO

- Título, descrição e tags de compartilhamento em cada página, com a imagem `assets/img/og-ello.jpg` (1200×630: as logos do Ello e da AD Brás sobre a foto dos jovens, desfocada e apagada no azul; montada pelo `monta_og.mjs`, em `_pesquisa/site-ello-fotos`). Ao trocar essa imagem, mude o `?v=` dela nas tags, para o WhatsApp buscar a nova.
- `index.html` tem os dados da organização em JSON-LD (nome, Instagram, endereço).
- `robots.txt` e `sitemap.xml` na raiz.

## 5. Publicação

Cada `git push` na `main` atualiza o site (GitHub Pages: *Deploy from a branch* → `main` / raiz). O domínio **elloeterno.com.br** está no `CNAME` e em *Settings → Pages → Custom domain*:

- domínio raiz: registros A 185.199.108.153 a 185.199.111.153;
- `www`: CNAME para `matteusv10-maker.github.io`.

A página do E-Power continua em https://matteusv10-maker.github.io/Epower/.

Para rodar localmente (no computador o cadastro simula o envio):

```bash
python -m http.server 5181
```

## Santa Ceia com a Família (arquivo)

A página da Santa Ceia ocupava a raiz do site e passou para `/santa-ceia/` quando o site do Ello entrou. **Agendamentos encerrados em 03/12/2026**: a página mostra só o aviso, com o formulário guardado no código (`encerrado: true` no `window.CEIA`).

- Planilha **Ceia - Natal 2026**: https://docs.google.com/spreadsheets/d/1hIeWo5zZPacSsMYuxGCj9LpRy6RbJsFIrjsrriclG1c (aba Agendamentos).
- Script: `integracoes/santa-ceia.gs`, projeto **Santa Ceia - agendamentos do site**, implantado como App da Web.
- Imagens da campanha: `banner-*.webp`, `fundo-desktop.webp`, `heroi-santa-ceia.webp` e `og-santa-ceia.jpg`. A versão anterior do banner foi estendida no Gemini (conversa "Expansão horizontal de banner", https://gemini.google.com/app/5c4eef646eeb6c64, versão 1, 19/11/2026).

## Créditos

- **Fotos:** E-Power 2026 (Tha e Rafa), Ensaios do Ello e Encontro Jovem de março (Instagram @elloeterno).
- **Logos:** `ello-adbras.svg` (Ello | AD Brás) e `ello-eterno.svg` (só a marca Ello Eterno, recortada do primeiro).
- **Fontes:** Anton, Archivo e Raleway, licença SIL OFL 1.1 (`assets/fonts/LICENSE-OFL.txt`). A Archivo foi reduzida para os caracteres do português (pesos 400 a 800).
