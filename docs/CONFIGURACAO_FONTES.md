# Configuração de fontes

Em Configurações > Fontes, adicione um nome, tipo e URL HTTPS.

- **M3U:** URL de catálogo com EXTINF e endereços de streams. URL `.m3u8` contendo EXT-X-TARGETDURATION ou EXT-X-STREAM-INF é HLS e deve ser cadastrada como link direto. tvg-id, tvg-logo e group-title são lidos. Nome S01E02 identifica episódio; uma entrada pai de série reúne os episódios. Grupos com “filme”, “movie” ou “vod” são filmes; o restante usa classificação padrão. Detalhes permitem correção manual.
- **Xtream:** informe base HTTP(S), usuário e senha. Testar verifica autenticação e operações disponíveis; falhas de uma operação não impedem outras categorias. Respostas com direct_source ou stream_url permitem reprodução. IDs sem URL não geram caminhos presumidos. Atualizar episódios consulta get_series_info. Categorias são consultadas separadamente para cada mídia.
- **Direto:** endereço de um vídeo seu, tipo, categoria, imagem e descrição opcionais.

A opção HTTP permite tráfego sem criptografia e deve ser aceita explicitamente. HTTPS mantém validação TLS do sistema; não há opção de ignorar certificados.

XMLTV pode ser configurado por fonte. Associação automática usa tvg-id; em detalhes do canal use Associar EPG para escolher outro ID da mesma fonte. Sem programação válida, o app mostra “Programação indisponível”. Atualizações ocorrem a cada número configurado de horas, enquanto o aplicativo estiver visível; 0 desativa a atualização agendada. Atualizar agora é manual.

Listas grandes são processadas com pausas de execução e exibidas em páginas. Trocas de favoritos e progresso permanecem após reimportar IDs iguais. Remover e recriar uma fonte gera novos IDs; editar a fonte preserva a identidade.

Credenciais são mantidas no IndexedDB local sem criptografia própria. Não exporte o banco e não compartilhe URLs de reprodução que contenham dados de acesso. Não há cadastro de fontes externas incluído.
