# Histórico do TOP PLAYER

Registros de implementação, atualizações e validações do projeto. As descrições e os resultados correspondem ao estágio registrado em cada seção.

[Voltar à apresentação do projeto](README.md)

## Implementado

- Múltiplas fontes M3U, Xtream compatível e links diretos, teste de conexão, edição, ativação, atualização por fonte e exclusão.
- Parser M3U tolerante a entradas inválidas, atributos em ordem variável, vírgulas em atributos, deduplicação e distinção de HLS. Episódios SxxExx agrupados por série.
- API Xtream com consulta de capacidades de TV, filmes, séries, categorias e episódios. URLs de reprodução somente quando fornecidas explicitamente pela resposta; não há geração presumida de endereços de streams.
- Catálogo com classificação corrigível, busca com debounce, categorias, ordenação, páginas de 40 cards e imagens lazy.
- Favoritos, progresso periódico e ao sair, continuar assistindo, histórico, marcação de assistidos e próximo episódio.
- XMLTV por URL, datas com offset explícito, programa atual/próximo, progresso e associação manual por canal. Parsing por blocos com pausas para liberar a UI.
- AVPlay prioritário na Samsung; HTML5 em navegador; mock para testes. Preparação assíncrona, buffer em IDLE, faixas disponíveis, seek somente VOD, liberação e reconexão com limite.
- Setas, OK, Voltar, teclas de mídia/canal, foco espacial e teclado virtual aberto com OK em campos de texto.
- Gateway externo opcional com autenticação, allowlist, validação DNS e IP, proxy HTTPS/Range/HLS, estado de peer WireGuard e bloqueio quando VPN é exigida.
- Persistência de catálogo em blocos JSON compactados com gzip quando disponível, importação em lotes de até 5.000 entradas, progresso visível e limpeza por idade/limite preservando favoritos e histórico. Atualizações periódicas apenas com aplicativo visível.

## Validação executada

- TypeScript e build Vite: aprovados.
- 26 testes Vitest: aprovados; parsers, normalização, XMLTV/fuso/associação, persistência, foco, backoff, mock e ciclo AVPlay simulado, URLs, autenticação e bloqueio de destinos, LRU de imagens e integração HTTP real da saúde/autenticação do gateway e recebimento único de configuração local.
- 3 testes Playwright Chromium: aprovados; cadastro de fonte direta, favorito após recarregar, navegação/saída, teclado virtual, importação M3U/XMLTV, grade EPG e agrupamento de séries.
- Captura de tela em `docs/screenshots/inicio.png`, inspecionada visualmente em 1920 px.
- Auditoria npm sem vulnerabilidades conhecidas no momento da execução.

## Limitações e pendências reais

Esta entrega é uma implementação inicial funcional, **não uma versão com todos os critérios de aceitação homologados**.

- Pacote assinado com o perfil Samsung TopPlayer e instalado na Samsung UN43DU7700GXZD, que informou Tizen 9.0. A CLI confirmou a abertura do app. Navegação visual, codecs, AVPlay real, teclas, TLS/CORS e desempenho ainda precisam de validação na TV; os demais modelos não foram testados. SDK em `C:\Users\Jefferson\tizen-studio`; pacote em `dist/TopPlayer.wgt`.
- Navegador usa somente codecs/HLS/DASH suportados nativamente; não inclui hls.js/dash.js. Samsung depende da compatibilidade AVPlay de cada modelo e fonte.
- Muitos servidores Xtream retornam apenas IDs. Nesses casos o catálogo aparece, mas a reprodução exige uma URL explícita/documentada fornecida pela fonte. O botão Atualizar detalhes do filme consulta `get_vod_info` quando disponível.
- A grade EPG cobre janelas navegáveis de 6 horas, com 20 canais por página; também permite arquivo XMLTV local de até 64 MB associado à primeira fonte ativa. Datas sem offset explícito são ignoradas para evitar atribuir fuso incorreto.
- Posters elegíveis são guardados como blobs no IndexedDB, com LRU, até três requisições simultâneas e orçamento de até metade do limite configurado (máximo 40 MB). Hosts sem CORS usam carregamento remoto e não entram no cache. Favoritos/histórico são preservados ao limpar catálogo. O limite não é uma quota rígida de todos os bancos; EPG e dados pessoais não são descartados somente por tamanho.
- As listas são paginadas no DOM, mas o catálogo completo reside em memória; listas excepcionalmente grandes ainda exigem benchmark/otimização e processamento em worker.
- Credenciais locais não possuem criptografia própria. O token de gateway e fontes ficam no armazenamento do dispositivo. O diagnóstico não expõe esses valores.
- Gateway é implementação inicial separada, com testes de segurança unitários e teste HTTP real de saúde/autenticação. Proxy HLS/Range e WireGuard reais precisam de testes de integração no servidor; DASH via gateway, redirects e autenticação upstream por cabeçalhos não são suportados.
- Não há download de vídeos, VPN de sistema Tizen, DRM bypass ou promessa de eliminar travamentos.

Detalhes: [instalação](docs/INSTALACAO_TIZEN.md), [fontes](docs/CONFIGURACAO_FONTES.md), [controle](docs/CONTROLE_REMOTO.md), [gateway](docs/VPN_GATEWAY.md), [diagnóstico](docs/TROUBLESHOOTING.md).

## Validação de catálogo na TV

A importação de uma biblioteca com 205.469 entradas M3U resultou em 210.617 registros normalizados, incluindo agrupamentos de séries. Na mesma TV, 1.567 programas XMLTV foram importados e a quota informada pelo Web Engine foi de 80 MB, com uso observado de aproximadamente 51 MB após a migração. Esses números são uma verificação pontual de persistência/importação, não garantia para outras fontes ou modelos. As credenciais e os endereços da fonte pessoal não fazem parte do repositório. Reprodução audiovisual em AVPlay ainda exige validação separada.

## Atualização 1.1.0

Interface própria preta/vermelha com fontes maiores, nove abas de configurações, cores por paleta/hexadecimal e legendas estilizadas. TV ao vivo possui categorias e canais separados, prévia persistente e tela cheia sem reabrir o stream. Filmes e séries têm categorias próprias, detalhes e retomada. Metadados externos exigem token TMDB e seleção explícita; dados da fonte têm prioridade. Formatos usam somente URLs reais fornecidas pela fonte, sujeitos aos codecs do dispositivo.

O painel para computador/celular é um serviço local separado: [instruções](manager/README.md). Os certificados, credenciais pessoais e pacotes assinados não fazem parte do repositório. A instalação de desenvolvimento não fixa automaticamente o aplicativo na barra Home da Samsung: use Apps → TOP PLAYER → Adicionar à Página Inicial, se essa opção estiver disponível no modelo.

## Interface 1.2.0

Filmes e Séries abrem com categorias legíveis e as recolhem após a seleção. A grade usa seis capas em Full HD (cinco em áreas menores), pesquisa recolhível, ordenação compacta e restauração de categoria, página e foco durante a sessão. Voltar ou seta esquerda na primeira coluna reabre as categorias.

TV ao Vivo alterna categorias e canais em uma única coluna, preservando a prévia ao lado. O guia usa identificadores XMLTV e nomes exatos não ambíguos, possui seleção de dias conforme os dados recebidos, ajuste manual de horário e atualização independente do catálogo a cada quatro horas enquanto o app está aberto. Canais sem dados exibem Programação indisponível.

Detalhes consultam metadados sob demanda na API da fonte quando disponível, incluindo fontes M3U exportadas por get.php com credenciais configuradas. Um identificador explícito de filme no link permite consulta direta; em outros casos, é exigida correspondência única por título/ano. Não há associação automática a resultados ambíguos ou pesquisa automática no TMDB. Capas e sinopses ficam em cache; imagens são carregadas com concorrência limitada e renovadas após sete dias.

O menu Áudio e legendas usa informações reais de idioma de AVPlay/HTML5, diferencia regiões quando informadas e salva a preferência. Faixas sem idioma usam rótulo genérico. HTML5 oferece seleção apenas das faixas expostas pelo navegador; codecs e disponibilidade continuam sujeitos à TV e à mídia.

## Melhorias 1.3.0 — desempenho e reprodução

- O progresso é gravado por ID em uma fila própria, sem clonar ou publicar o array do catálogo a cada cinco segundos. Ao fechar a reprodução, a biblioteca recebe a posição final.
- Abertura progressiva do cache compactado, publicando histórico e primeiros blocos enquanto os demais são lidos. O catálogo completo ainda é mantido em memória ao final; esta versão não implementa um repositório exclusivamente sob demanda.
- M3U com leitura incremental de bytes/linhas quando o navegador oferece response.body, tratamento UTF-8 e lotes com orçamento de tempo. Importações novas mostram resultados parciais; atualizações preservam o catálogo antigo até concluir. O cancelamento interrompe download/análise/preparação antes da transação de publicação.
- Catálogos são preparados em blocos gzip e publicados em uma transação IndexedDB, evitando mistura de versões após falha de gravação. A compactação e os registros pessoais foram preservados.
- Categorias fornecidas por Xtream aparecem antes dos canais; consultas por categoria usam mapas em memória. Correções para epg_channel_id e URLs de reprodução baseadas no protocolo/formatos fornecidos pela API.
- Descoberta de EPG por cabeçalho M3U e consulta curta por canal com cache de cinco minutos quando não há programação válida. Não são inventados horários ausentes.
- AVPlay com isolamento de tentativas, descoberta tardia de faixas, reconexão em EOF ao vivo e watchdog de reprodução sem avanço. Preferências de áudio/legenda por conteúdo ou série e ajuste de sincronia quando suportado.
- Manutenção do cache de imagens amortizada; um erro de quota não impede exibir a imagem já baixada.
- Identidade visual mantida. Técnicas inspiradas em Rusty24h/Tizen-IPTV-Player com crédito e licença MIT no pacote e na tela Sobre. Ver THIRD_PARTY_NOTICES.md.

Validação automatizada inclui 210 mil registros para verificar que progresso não notifica a biblioteca, rollback após falha de gravação, leitura M3U fragmentada, cancelamento, faixas tardias, identificação XMLTV e reconexão de TV ao vivo no navegador. Os testes no navegador usam mídias e APIs sintéticas; codecs e decodificação devem ser verificados na TV real.

## Correções 1.4.0

- Canais com o mesmo nome ou identificador EPG mantêm links distintos. A atualização da fonte migra favoritos e histórico pelo link/categoria exatos; é necessário atualizar a lista para recuperar canais descartados por versões anteriores.
- Configurações abrem sem varrer todos os formatos do catálogo. Essa análise ocorre em lotes somente na aba Player. O foco inicial fica na primeira aba, a navegação principal se recolhe e os seletores próprios permitem setas, OK e Voltar sem alterar o valor.
- Pesquisa de canais pelo botão de lupa; setas permanecem na lista, inclusive entre páginas. Classificação de conteúdo automática, sem campo manual.
- Destaques da Home alternam filmes reais da biblioteca, com intervalo configurável, controles, detalhes, favoritos e imagens em cache. Ícones próprios padronizados preservam a identidade visual.
- Idiomas usam metadados reais das faixas, incluindo informações adicionais da faixa ativa no AVPlay. Ausência de metadados resulta em “Idioma não identificado”; não é possível deduzir o idioma pela posição da faixa.
- Pareamento do celular por QR temporário, sem Device Key no código e com autorização explícita na TV. O painel continua sendo um serviço no computador da mesma rede; consulte manager/README.md.

Verificação na Samsung Tizen 9: reimportação concluída com 211.642 registros normalizados, 1.341 canais ao vivo (antes 433), 300 canais nas categorias esportivas e 1.558 programas EPG. Esportes TV: 70; Esportes PPV: 77; Premiere: 36. Após reinstalação, os 1.341 canais permaneceram no cache e um canal real reproduziu em AVPlay PLAYING. Configurações abriu com foco em Geral, os seletores próprios e o QR temporário foram verificados no aparelho. A quota continuou em 80 MiB, com uso observado de cerca de 39,4 MiB. Resultados pontuais desta fonte/modelo; idiomas dependem dos metadados efetivamente fornecidos. A validação automatizada desta versão passou em 48 testes de lógica e 11 de navegador.

## Ajustes 1.4.1

Capas e sinopses são consultadas automaticamente na fonte para a página visível, com duas consultas simultâneas, cache de uma hora e espera entre lotes. A biblioteca inteira não é consultada em segundo plano. Episódios são atualizados ao abrir uma série compatível (M3U com API da fonte ou Xtream), mantendo os episódios salvos e o histórico. Correspondências ambíguas continuam sem associação automática.

Detalhes de filmes abrem com foco em Assistir. Geral exibe preferências básicas; cores e tema ficam na nova aba Aparência. O menu de áudio/legendas ficou menor, com navegação restrita às opções e ajuste de tempo recolhido. Adiantar/atrasar legenda usa passos de 0,25 segundo; não altera o áudio. A Home enquadra a capa vertical inteira e usa fundos horizontais quando disponíveis.

Na TV real, os 36 títulos da página Netflix consultada receberam 36 capas distintas automaticamente, e Cerco ao Palácio abriu com oito episódios sem atualização manual. O episódio reproduziu via AVPlay; foco inicial do filme e abertura de Geral sem controles de cores foram confirmados. Validação: 48 testes de lógica e 12 de navegador.

## Ajustes 1.4.2

Dispositivo usa duas colunas com QR menor, identificador com quebra de linha e Device Key temporária de quatro números. O painel aceita os quatro números na entrada manual, com expiração, limite de tentativas e autorização obrigatória na TV; a credencial interna permanece protegida. A conexão mostra indicador verde/vermelho e um único botão conforme a configuração.

Séries mantêm o cabeçalho e a capa fixos enquanto temporadas/episódios rolam em uma área própria. A capa deixa de esticar para acompanhar a altura do texto. O destaque da Home mantém o mesmo filme durante a chegada dos metadados, evitando que a atualização da sinopse troque o título. Consultas sem sinopse podem ser tentadas novamente. Ícone atualizado em PNG e fonte SVG própria.

Validação automatizada: 48 testes de lógica e 13 de navegador.

O monitor de conexão com o painel inicia em paralelo à leitura do catálogo. Durante importação/carregamento, envia apenas o estado de conexão, sem aplicar alterações de fontes.

## Player 1.5.0

A barra de progresso recebe foco pelo controle remoto. Esquerda/direita preparam um destino em passos de 10 segundos; segurar a seta acelera para passos de 30 e 120 segundos. Apenas OK executa uma busca AVPlay, aguardando confirmação. Voltar cancela o destino sem buscar; fora da seleção, Voltar sai da reprodução. O controle Reproduzir/Pausar é único; os atalhos −10/+30 segundos permanecem disponíveis.

Áudio e Legendas têm seções separadas e recolhíveis. Sincronização fica recolhida, com adiantar, atrasar e restaurar. A lista interna rola sem crescer além da tela, mantém o foco visível e fecha por Voltar sem reabrir o vídeo. As faixas são reconsultadas após carregamento e com o menu aberto; um valor indefinido não encobre outro campo com idioma válido.

Na Samsung Tizen 9, Zona de Combate (2021) reportou `por` no primeiro áudio e idioma vazio no segundo áudio e nas três legendas, tanto em getTotalTrackInfo quanto em getCurrentStreamInfo. Não é possível deduzir esses idiomas a partir dos índices; a interface informa a limitação do retorno da fonte/AVPlay. Isso não comprova que o arquivo original não contenha tags que o AVPlay deixa de expor. A documentação oficial descreve language/track_lang e as restrições por estado e formato: https://developer.samsung.com/smarttv/develop/guides/multimedia/subtitles.html e https://developer.samsung.com/smarttv/develop/api-references/samsung-product-api-references/avplay-api.html.

Verificações nativas: seis movimentos do marcador preservaram a posição de reprodução antes de OK; destino de 91 segundos confirmado, seguido por PLAYING com avanço normal. Cancelamento preservou a posição; troca real de áudio 1→2→1 e legenda index 5 confirmada pelo AVPlay. Menu com uma seção visível e fechamento por Voltar sem interromper o vídeo. Testes: 52 de lógica e 13 no navegador. Os demais formatos dependem dos arquivos e do suporte do aparelho; não há garantia de metadados ausentes.

## Idiomas complementares na TV

Em Configurações → Player → Identificar idiomas diretamente na TV, o TOP PLAYER usa os idiomas do AVPlay e consulta os cabeçalhos de MKV/WebM ou MP4/MOV pela própria TV quando falta um idioma. A leitura é limitada a até dois trechos de 256 KiB e depende de a fonte permitir o acesso ao arquivo pela TV.

A associação verifica a duração, a quantidade de faixas por tipo e os metadados disponíveis. Um idioma só é aplicado se houver uma associação única ou se todos os candidatos possíveis concordarem. O número da faixa continua sendo o índice do AVPlay.

## Versão 1.11.0

As versões 1.6 a 1.10 estão registradas em `docs/` (por exemplo, `docs/epg-guide-1.9.0.md` e `docs/content-separation-1.10.0.md`). A partir desta versão, o número vem só do `package.json`: o app, o painel web e o `config.xml` empacotado o leem dali.

- **Classificação indicativa:** selo colorido (L, 10, 12, 14, 16, 18) na sinopse. A classificação vem da lista ou do TMDB (Brasil e, na falta dela, EUA, convertida para a escala brasileira). Quando a lista informa o `tmdb_id`, ele é usado direto, sem busca por título.
- **Controle dos pais:** conteúdo classificado como 18 (inclusive pelo TMDB) é bloqueado mesmo fora das pastas escolhidas. O bloqueio após 5 PINs errados fica salvo no aparelho e a espera dobra a cada nova sequência de erros, até 60 minutos.
- **Acesso pela rede:** Device Key com 8 caracteres no lugar de 4 dígitos. Ao conectar com a versão nova, a TV gera uma chave nova. A API não devolve mais senhas de listas, nem dentro da URL.
- **Desempenho:** busca de itens por índice, telas que assinam só os dados que usam e projeções de catálogo reaproveitadas entre alterações. O guia em memória prioriza os programas atuais. O servidor de rede consulta conexões a cada 250 ms quando está ocioso.
- **Abertura mais rápida (medida na TV, 211 mil itens):** de 46–47 s para 4 s. Os episódios (90% do catálogo) ficam em blocos próprios, achados pela série, e só são lidos ao abrir a série (cerca de 2 s na primeira vez) ou ao tocar um episódio. A capa conferida passou para dentro do catálogo, o que eliminou 19 mil registros pessoais duplicados. Catálogos antigos são convertidos sozinhos, em segundo plano, na primeira abertura.
- **Qualidade:** ESLint com regras dos hooks do React (`npm run lint`) e CI no GitHub rodando lint, testes e build.
