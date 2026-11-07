# EPG e guia interativo — versão 1.9.0

## Diagnóstico observado na TV

O guia anterior ficava abaixo da área principal de TV ao Vivo. Ao rolar a página até ele, a prévia enviou ao Samsung AVPlay um retângulo com Y = -1003; foi registrado um erro de JavaScript. Essa geometria inválida foi reproduzida, mas não é evidência de que todo erro de reprodução tenha a mesma causa.

A correção mantém o guia na área visível, reutiliza a prévia e limita os retângulos enviados ao AVPlay às dimensões da tela. Mudanças transitórias de layout não propagam exceções nativas para a interface.

## Implementação

- Lista de Canais e Guia de Programação na mesma tela; último modo e posição guardados durante a sessão.
- Categorias do próprio catálogo, Todos e Favoritos; canais sem EPG permanecem disponíveis.
- Grade de duas horas, horários de meia em meia hora, indicador de agora, programa atual e progresso, logos, informações e sinopse quando fornecidas.
- Setas verticais percorrem canais; horizontais percorrem programas/horários. OK no programa atual sintoniza; programa futuro/anterior abre detalhes, sem antecipar a sintonia. Voltar fecha os detalhes antes de retornar à lista.
- Entre três e oito canais no DOM, conforme o espaço; consultas apenas das janelas necessárias. Uma sessão de reprodução, sem players por linha.
- XMLTV processado progressivamente em lotes de até 256 programas. Cache IndexedDB em blocos compactados quando disponível; troca atômica de geração preserva o EPG anterior em caso de importação incompleta ou falha de armazenamento.
- Arquivo XMLTV manual usa o mesmo importador progressivo. A atualização automática existente e a atualização curta da fonte continuam disponíveis.
- Associação por ID exato; alternativa por identificador normalizado ou nome somente se única. Nomes ambíguos e programas conflitantes não recebem associação arbitrária.
- Datas inválidas são descartadas; horários respeitam o deslocamento XMLTV e a apresentação no fuso do dispositivo. Cache de janelas limitado a 128 entradas e de blocos decodificados a 32; até 128 programas por consulta. O estado geral não carrega todo o EPG na memória.
- Exclusão/limpeza da fonte também remove blocos, índices e geração. A configuração aceita alterações parciais sem apagar outras preferências.

## Validação

- Compilação TypeScript/Vite e pacote Tizen assinado.
- 72 testes unitários: XML fragmentado, canais vazios, datas, lotes grandes, falha com preservação da geração, nomes ambíguos, cache, retângulos AVPlay inválidos e preservação de preferências.
- 21 testes de interface: mil canais com poucas linhas renderizadas, navegação e restauração de posição, programa futuro sem sintonia, mesma sessão AVPlay, além das regressões de catálogo, legendas e configurações.
- Samsung UN43DU7700GXZD, Tizen 9: catálogo real com 1.460 canais; guia com seis linhas e programação real. Navegação por 24 canais, detalhes de programa futuro, Voltar e alternância Lista/Guia mantiveram AVPlay em PLAYING, uma abertura e nenhum fechamento; zero erros capturados. Retângulos observados permaneceram dentro da tela e scrollY permaneceu zero.

A disponibilidade e a abrangência da programação dependem da fonte. Canais sem dados mostram “Sem informações de programação”; não são preenchidos com programação fictícia. A verificação nativa confirma os fluxos descritos, sem representar teste prolongado de todos os canais ou de todos os provedores.
O teste nativo de continuidade usou temporariamente Player Automático/AVPlay. Ao finalizar, a preferência anterior HTML5 foi restaurada, assim como a aparência verde recuperada do backup local. O teste não alterou fontes, favoritos ou histórico. Para reprodução de TS pelo motor Samsung, selecione Automático nas Configurações do Player.
