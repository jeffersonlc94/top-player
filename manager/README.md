# Painel local de gerenciamento

Execute `npm run manager` no computador da mesma rede. Porta padrão: 8790; abra o endereço HTTP desse computador no navegador. No app, Configurações → Dispositivo, informe esse endereço e selecione Conectar painel. O primeiro registro é permitido nos dez minutos após iniciar o serviço. Reinicie o serviço para abrir outra janela de pareamento.

Entre com o identificador e a Device Key mostrados pela TV. A chave não vai na URL nem fica salva no navegador. As configurações, credenciais das fontes, playlists enviadas e perfis WireGuard são cifrados com AES-256-GCM em `~/.top-player-manager`, fora do repositório. A chave de cifra fica na mesma conta do computador; proteja essa conta e seus backups. HTTP na rede local não cifra o tráfego. Para HTTPS, configure `MANAGER_TLS_CERT`, `MANAGER_TLS_KEY` e `MANAGER_PUBLIC_URL` com um certificado confiável pela TV. Não exponha este serviço na Internet.

Variáveis opcionais: `MANAGER_HOST`, `MANAGER_PORT`, `MANAGER_STATE_DIR`, `MANAGER_PUBLIC_URL`. Permita a porta somente na rede privada se o firewall solicitar. O computador deve permanecer ligado para usar o painel e atualizar arquivos M3U nele hospedados. Fontes remotas e catálogo já salvo continuam funcionando com o painel desligado.

Mudanças são aplicadas a cada cinco segundos quando a TV está livre. Preferências não reimportam o catálogo. Remover uma fonte no painel remove também seu catálogo e dados locais associados. Conflitos de versão pedem recarregar antes de salvar. Dados do catálogo e progresso ficam na TV; o painel recebe contagens, versão, IP e MAC disponível.

WireGuard: o importador rejeita diretivas de execução de scripts. Chaves privadas e pré-compartilhadas não são devolvidas pelo painel. Importar não ativa VPN. Ativação exige gateway HTTPS autorizado com `WIREGUARD_CONTROL=true`, `WG_INTERFACE` e `WG_PROFILE_DIR` absoluto, WireGuard/wg-quick instalado e permissões de rede no servidor. O gateway é um serviço separado, não um túnel na TV. Veja `gateway/README.md`. O estado conectado exige handshake recente; não basta receber um pedido de ativação.

## Pareamento por QR Code

Com o painel conectado, abra Configurações → Dispositivo na TV. O QR contém apenas o endereço LAN configurado e um token temporário de 120 segundos. Abra pelo celular, confira o código de quatro dígitos e escolha Autorizar celular na TV. A sessão concedida dura duas horas e não permite autorizar outros celulares. A Device Key não faz parte do QR e não precisa ser digitada nesse fluxo. Reiniciar o serviço invalida tokens e sessões.

O endereço deve usar o IP/nome acessível do computador, não localhost. O computador precisa estar ligado. O painel mostra status, IP e MAC quando informados pelo dispositivo, oferece copiar essas informações e mantém entrada manual com identificador e Device Key; IP/MAC opcionais não substituem a autenticação. Se o Tizen não fornecer MAC, o campo permanece indisponível.

Na versão 1.4.2, a TV mostra Device Key temporária de quatro números (120 segundos). A entrada manual usa esse código e o identificador da TV e exige a mesma confirmação explícita na televisão. São permitidas cinco tentativas por endereço IP a cada dois minutos. A credencial interna de autenticação continua longa e não aparece na interface normal. O indicador verde exige contato bem-sucedido; vermelho indica que não há conexão confirmada.

## FFprobe opcional para idiomas (1.6.0)

No computador do painel, instale um FFprobe confiável e defina `FFPROBE_PATH` com o caminho absoluto. No Windows, o padrão alternativo é `~/.top-player-manager/tools/ffprobe.exe`. Nesta instalação local o executável portátil e sua licença foram colocados nesse diretório; não há FFmpeg/FFprobe na televisão. Binários FFmpeg/FFprobe têm licença própria conforme o build; mantenha a licença junto da instalação. O repositório não redistribui esse executável.

A consulta `POST /api/devices/:id/probe` exige a credencial interna da TV; sessões de celular não podem disparar análises. Recebe a URL original, fonte, duração e descrição das faixas do AVPlay, retornando apenas associações de idioma ao índice do AVPlay. A URL precisa pertencer ao hostname da fonte cadastrada. Todos os acessos à mídia e redirecionamentos passam por validação de endereços públicos e DNS fixado; HTTPS não é rebaixado para HTTP. Não há consulta a serviços externos de análise. O servidor de entrega indicado pelo provedor continua sendo acessado normalmente. Para fontes em redes privadas ou que exigem gateway, a consulta é recusada e a TV mantém as faixas originais.

São aceitos inicialmente contêineres Matroska/WebM, MP4/MOV, MPEG-TS e AVI, condicionados à leitura de metadados e duração. Não há transcodificação. Ausência do executável, falta de acesso, formatos não aceitos ou associação ambígua preservam o comportamento anterior. Falhas ficam em cache por 15 minutos; resultados por uma hora. HTTP na LAN tem a mesma limitação do painel existente; use HTTPS para proteger o tráfego na rede.

Para reverter o recurso, desative Configurações → Player → Identificar idiomas pelo painel local na TV. Isso interrompe novas solicitações e retira os rótulos complementares sem reiniciar o vídeo.

## Capas persistentes e navegação (1.7.0)

O painel guarda as capas em cache privado criptografado, com nomes HMAC e limite de 2 GB. As rotas `artwork` e `artworkwarm` exigem a credencial interna da TV, recusando sessões de celular. As imagens são obtidas somente nos endereços já fornecidos pela fonte, com validação DNS/IP público e de cada redirecionamento; nenhum serviço de análise externo recebe os endereços. Duas transferências de antecipação funcionam em segundo plano, com pausa renovada durante a reprodução e fila limitada. A indisponibilidade do painel preserva o carregamento direto. Capas não expiram por tempo; alterações de URL geram uma nova entrada, e o limite de espaço remove entradas antigas.

Na TV, o cache de capas é limitado a 8 MB para respeitar a quota do aparelho; não cabe uma biblioteca inteira de milhares de imagens nessa quota. Ao abrir, o aplicativo consulta os catálogos de filmes/séries do próprio provedor para corrigir capas em lote por título/ano inequívocos. Metadados são persistidos em transações pequenas. A antecipação de todas as capas ocorre no PC conectado, sem bloquear a navegação; o primeiro preenchimento leva tempo e depende da fonte/rede. Sem painel, antecipa-se uma primeira tela limitada.

A versão também abre as abas das Configurações somente por OK, fecha primeiro a aba ao pressionar Voltar, aplica a cor salva antes da primeira pintura, separa componentes dos episódios e pagina temporadas longas. Os controles do vídeo somem após seis segundos sem atividade, inclusive com foco na linha do tempo. O teste real na DU7700/Tizen 9 constatou que `setSilentSubtitle(true)` suprimia os eventos das faixas internas de Zona de Combate; a seleção ativada agora usa `false`, mantendo o callback DOM quando o firmware entrega texto. Em engines que renderizam nativamente e não enviam eventos, a legenda permanece a cargo do AVPlay.

## Atualização 1.7.1 — cache somente na TV

O cache de capas do PC e suas rotas foram removidos. Ao entrar em Séries ou Filmes, a TV consulta o catálogo de capas da própria fonte e antecipa a página atual e a próxima (até 72 itens), com duas transferências simultâneas. As capas são reduzidas a até 400 × 600 pixels, preservando proporção, salvas localmente sem expiração automática e reutilizadas ao voltar. O limite de 8 MB remove as menos usadas quando necessário. Não é preciso manter um computador ligado para carregar ou guardar capas. O FFprobe continua sendo uma opção independente de identificação de idiomas; ele não participa do carregamento das capas.

Categorias iniciadas por 24H/24HS/24 HORAS/24/7 ou Canal/Canais passam a TV ao vivo, inclusive ao abrir o catálogo já salvo. A pesquisa e os comandos do catálogo ficam fixos no topo durante a navegação.

## Layout 1.7.2

Listas de categorias em Filmes, Séries e TV ao vivo passam a medir a altura disponível e rolar por linhas completas. A borda de foco fica dentro do botão para não ser recortada pelo painel. O foco por setas ou Tab revela o componente inteiro, incluindo os cartões horizontais da Home. “Continuar assistindo” recebe espaço para a seleção e títulos em até duas linhas; os detalhes recebem margem de rolagem nas ações inferiores.
Para inscrever uma nova TV, inicie o serviço com `MANAGER_ENROLLMENT_CODE` definido como um código aleatório de 32 caracteres hexadecimais. Na configuração de URL do gerenciador na TV, use `https://painel.exemplo:8790/#inscricao=CODIGO`. O código vale para uma inscrição nos primeiros dez minutos de execução. Dispositivos cadastrados continuam usando a própria chave. Para controle WireGuard pelo painel, defina `MANAGER_GATEWAY_ORIGIN` com a origem HTTPS exata do gateway, incluindo a porta quando aplicável.
