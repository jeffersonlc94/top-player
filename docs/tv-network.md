# Acesso pelo celular hospedado na TV — 1.8.0

O TOP PLAYER abre um servidor HTTP na própria televisão, na porta 8791, usando `SocketsManager` da extensão de sockets Samsung em um Worker. O processamento não bloqueia a interface e não depende de Node, PC, serviço externo ou instalação de FFmpeg na TV. Foi verificado em UN43DU7700/Tizen 9, pela rede, com resposta de `http://IP_DA_TV:8791/api/health`. Outros aparelhos sem essa extensão mostram indisponibilidade e não geram um endereço fictício.

Em Configurações → Dispositivo, “Permitir acesso pelo celular nesta rede” liga/desliga o serviço. O padrão é desligado; a escolha é salva. O TOP PLAYER precisa permanecer aberto. O QR Code aponta ao IP da televisão e leva um convite aleatório de 192 bits no fragmento da URL, válido por dois minutos e de uso único. O navegador pede o MAC e a Device Key de oito caracteres (letras e números, exibida como XXXX-XXXX). O painel nunca recebe as senhas das listas: ele só informa que existe uma senha salva, e um campo em branco mantém a atual. A sessão expira em 30 minutos e é revogada ao desligar o acesso. Se as tentativas pelo endereço manual estiverem bloqueadas, um QR Code válido permite iniciar uma sessão com os dados corretos.

O painel funciona no navegador do celular na mesma rede. Permite consultar, cadastrar e editar fontes M3U/Xtream e EPG. Os detalhes com credenciais são devolvidos somente para uma sessão autenticada. Fontes novas são validadas na TV e importadas pelo fluxo existente. O tráfego é HTTP local, sem criptografia de transporte; não deve haver encaminhamento dessa porta no roteador para a internet.

O servidor aceita no máximo oito conexões simultâneas, limita cabeçalhos/corpos e encerra clientes parados. Exige Host correspondente à TV, recusa Origin de outro site, não habilita CORS e protege as páginas contra incorporação em frames. Segredos não entram em logs e a página não utiliza serviços externos. Não há descoberta SSDP/mDNS: a descoberta do endereço é feita pelo QR Code.

Referências oficiais:
- [Tizen Sockets Extension](https://developer.samsung.com/smarttv/develop/extension-libraries/webassembly/tizen-sockets-extension/tizen-sockets-extension.html)
- [API de sockets — bind, listen e accept](https://developer.samsung.com/smarttv/develop/api-references/webassembly-api-references/tizen-sockets-extension-api-references.html)

A prévia das legendas também foi reduzida, permanece visível mesmo com legendas desativadas e recebe foco pelas setas. A navegação vertical das Configurações permanece na coluna atual, sem abrir opções automaticamente.
