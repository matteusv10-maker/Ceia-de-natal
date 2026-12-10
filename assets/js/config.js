/* Ajustes do cadastro do Ello. Valem para o topo da home e para a página /cadastro/ (QR code dos eventos).
   planilhaEndpoint: URL que termina em /exec do Apps Script da planilha (integracoes/ello-site.gs).
                     Vazio: o formulário avisa que o cadastro abre em instantes. No computador local, ele simula o envio.
   grupoWhatsApp:    reserva. O link certo do grupo fica na aba "Ajustes" da planilha e volta junto com a resposta.
                     Este só é usado se a planilha não mandar nenhum. */
window.ELLO = {
  planilhaEndpoint: "",
  grupoWhatsApp: "",
};
