# Acesso pelo celular hospedado na TV — 1.8.0

O TOP PLAYER abre um servidor HTTP na própria televisão, na porta 8791, usando `SocketsManager` da extensão de sockets Samsung em um Worker. O processamento não bloqueia a interface e não depende de Node, PC, serviço externo ou instalação de FFmpeg na TV. Foi verificado em UN43DU7700/Tizen 9, pela rede, com resposta de `http://IP_DA_TV:8791/api/health`. Outros aparelhos sem essa extensão mostram indisponibilidade e não geram um endereço fictício.

Em Configurações → Dispositivo, “Permitir acesso pelo celular nesta rede” liga/desliga o serviço. O padrão é desligado; a escolha é salva. O TOP PLAYER precisa permanecer aberto. O QR Code aponta ao IP da televisão e leva um convite aleatório de 192 bits no fragmento da URL, válido por dois minutos e de uso único. O celular recebe uma sessão pendente e exibe quatro números; o dono confirma esses mesmos números na TV. A sessão só é autorizada após essa confirmação, expira em 30 minutos e é revogada ao desligar o acesso. O código curto sozinho não autentica.

O painel funciona no navegador do celular na mesma rede. Permite consultar os nomes das fontes e adicionar M3U/Xtream/EPG. Senhas e URLs das fontes existentes não são devolvidas pela consulta. Fontes novas são validadas na TV e importadas pelo fluxo existente. O tráfego é HTTP local, sem criptografia de transporte; não deve haver encaminhamento dessa porta no roteador para a internet.

O servidor aceita no máximo oito conexões simultâneas, limita cabeçalhos/corpos e encerra clientes parados. Exige Host correspondente à TV, recusa Origin de outro site, não habilita CORS e protege as páginas contra incorporação em frames. Segredos não entram em logs e a página não utiliza serviços externos. Não há descoberta SSDP/mDNS: a descoberta do endereço é feita pelo QR Code.

Validação real: saúde HTTP retornou `server: tv`; consulta de fontes retornou 403 antes da aprovação e funcionou após ela; o código exibido tinha quatro números; desligar a opção tornou a porta inacessível. O teste não adicionou fontes à biblioteca real do usuário.

Referências oficiais:
- [Tizen Sockets Extension](https://developer.samsung.com/smarttv/develop/extension-libraries/webassembly/tizen-sockets-extension/tizen-sockets-extension.html)
- [API de sockets — bind, listen e accept](https://developer.samsung.com/smarttv/develop/api-references/webassembly-api-references/tizen-sockets-extension-api-references.html)

A prévia das legendas também foi reduzida, permanece visível mesmo com legendas desativadas e recebe foco pelas setas. A navegação vertical das Configurações permanece na coluna atual, sem abrir opções automaticamente.
