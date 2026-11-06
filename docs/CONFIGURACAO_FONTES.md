# Configuração de fontes

Em Configurações > Fontes, adicione um nome, tipo e URL HTTPS.

- **M3U:** URL de catálogo com EXTINF e endereços de streams. URL `.m3u8` contendo EXT-X-TARGETDURATION ou EXT-X-STREAM-INF é HLS e deve ser cadastrada como link direto. tvg-id, tvg-logo e group-title são lidos. Nome S01E02 identifica episódio; uma entrada pai de série reúne os episódios. Grupos com “filme”, “movie” ou “vod” são filmes; o restante usa classificação padrão. Detalhes permitem correção manual.
- **Xtream:** informe base HTTP(S), usuário e senha. Testar verifica autenticação e operações disponíveis; falhas de uma operação não impedem outras categorias. Respostas com direct_source ou stream_url permitem reprodução. IDs sem URL não geram caminhos presumidos. Atualizar episódios consulta get_series_info. Categorias são consultadas separadamente para cada mídia.
- **Direto:** endereço de um vídeo seu, tipo, categoria, imagem e descrição opcionais.

A opção HTTP permite tráfego sem criptografia e deve ser aceita explicitamente. HTTPS mantém validação TLS do sistema; não há opção de ignorar certificados.

XMLTV pode ser configurado por fonte. Associação automática usa tvg-id; em detalhes do canal use Associar EPG para escolher outro ID da mesma fonte. Sem programação válida, o app mostra “Programação indisponível”. Atualizações ocorrem a cada número configurado de horas, enquanto o aplicativo estiver visível; 0 desativa a atualização agendada. Atualizar agora é manual.

Listas grandes são processadas com pausas de execução e exibidas em páginas. Trocas de favoritos e progresso permanecem após reimportar IDs iguais. Remover e recriar uma fonte gera novos IDs; editar a fonte preserva a identidade.

Credenciais são mantidas no IndexedDB local sem criptografia própria. Não exporte o banco e não compartilhe URLs de reprodução que contenham dados de acesso. Não há cadastro de fontes externas incluído.

## Cadastro local assistido

Uma compilação de uso pessoal pode receber uma fonte M3U por um endereço temporário definido em `VITE_SETUP_URL`. Sem essa variável, o recurso fica inativo. O aplicativo valida a configuração, persiste a fonte no IndexedDB e não a inclui no código-fonte. O comprovante de recebimento contém somente estado e contagens, nunca a configuração ou suas credenciais.

O envio deve usar um serviço temporário restrito à TV autorizada, com endereço aleatório e expiração. Após confirmar o cadastro, o serviço deve descartar a configuração e encerrar. O aplicativo marca cada envio aplicado para não repetir o cadastro em reinicializações. Uma conexão HTTP na rede local não oferece criptografia; use somente em rede confiável e com consentimento do proprietário.

Credenciais de fontes, certificados e pacotes pessoais devem permanecer fora do repositório, mesmo quando ele for privado.

## Listas grandes

A importação grava o catálogo em lotes de até 5.000 entradas e informa o progresso. A gravação entre lotes não é atômica: se o aplicativo for fechado durante a importação, pode haver catálogo parcial; atualizar novamente conclui a normalização sem apagar favoritos/histórico de IDs preservados. O catálogo é disponibilizado antes da atualização do EPG. Falha no EPG mantém o catálogo e a programação anterior.

Bibliotecas de centenas de milhares de registros podem exigir um limite de metadados maior em Configurações > Cache. A navegação continua paginada; o carregamento completo do estado ainda depende da memória e do armazenamento do modelo da TV.

O catálogo é armazenado em blocos JSON compactados com gzip (quando CompressionStream está disponível). Favoritos, progresso e correções pessoais permanecem em registros separados. A migração da base antiga preserva esses registros. O limite configurado mede os dados armazenados e não amplia a quota real concedida pelo Web Engine; na TV validada, essa quota foi de aproximadamente 80 MB. O catálogo ainda é descompactado em memória para navegação.

Em Configurações > Cache e EPG, **Atualizar somente EPG** atualiza a programação da primeira fonte ativa com EPG, sem baixar o catálogo novamente. Declarações XMLTV de DTD externo são toleradas sem acessar o DTD. Entidades declaradas e subconjuntos internos de DTD continuam bloqueados.
