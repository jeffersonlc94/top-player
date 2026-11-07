# Separação automática do catálogo — 1.10.0

## Problemas corrigidos

A fonte instalada é M3U. O classificador anterior priorizava nomes de grupos sobre alguns caminhos explícitos e a extensão de vídeo sobre alguns indícios de série. Também havia normalização de categorias de canais aplicada indiscriminadamente a registros vindos de endpoints Xtream. Essa etapa podia desfazer o tipo correto fornecido pela API. Os IDs originais das categorias não eram preservados nos registros.

## Importação e persistência

- Xtream usa os seis endpoints separados de categorias e catálogos. O endpoint determina o tipo, independentemente do nome da categoria ou do link direto. IDs de conteúdo, episódios e categorias são delimitados por fonte e tipo; IDs de categorias permanecem disponíveis em `categoryId` e `categoryKey`.
- Uma falha de endpoint impede substituir o catálogo salvo por uma importação parcial. Categorias ausentes ou registros inválidos geram ocorrências no diagnóstico.
- M3U usa caminhos, atributos de tipo, informações de série/temporada/episódio, estrutura de grupos e formato. Caminhos explícitos são avaliados antes de rótulos de grupos; URLs antigas de canais autenticados sem `/live/` também são reconhecidas. O tipo global legado da fonte não classifica a lista inteira.
- Grupos genéricos de plataformas não são prova de que o conteúdo seja uma série. Na ausência de evidências suficientes, o registro fica em Não identificados, acessível pelo filtro de Pesquisar, em vez de ser arbitrariamente colocado em Filmes, Séries ou TV ao Vivo.
- Famílias de séries são delimitadas por fonte e grupo/identificador de série. Séries homônimas em grupos diferentes não compartilham episódios automaticamente.
- Banco atualizado para versão 6, com índices compostos por fonte, tipo e identificador. A atualização do catálogo migra favoritos, histórico e progresso pelos IDs ou pela identidade do recurso; reúne sobreposições antigas sem manter cópias duplicadas. Metadados obtidos para um tipo anterior incorreto são invalidados.
- Classificação versionada impede que a normalização no próximo início desfaça os resultados da importação. Catálogos antigos são reconstruídos automaticamente; novas atualizações reutilizam a mesma lógica.
- Capas e metadados enriquecidos são incorporados aos blocos compactados na reconstrução; as sobreposições mantêm favoritos, histórico e progresso. Limites de cache não apagam automaticamente partes do catálogo válido.
- Listas grandes liberam a cópia antiga em RAM e exibem lotes do novo catálogo. O catálogo salvo permanece disponível para recuperação se a atualização falhar. Categorias e identificadores de série são compartilhados durante o processamento, evitando criar centenas de milhares de objetos temporários equivalentes.

## Diagnóstico

Configurações → Listas IPTV → Diagnóstico da importação apresenta protocolo, entradas recebidas, canais, filmes, séries, episódios, categorias, contagens salvas, repetições, entradas inválidas e amostra de itens não identificados. Os logs resumidos não incluem URLs IPTV ou credenciais.

## Comparação com a fonte real

| Conteúdo | Lista M3U | Categorias |
| --- | ---: | ---: |
| TV ao Vivo | 1.460 | 32 |
| Filmes | 14.171 | 17 |
| Séries agrupadas | 6.161 | 15 |
| Episódios | 189.850 | — |
| Não identificados | 0 | 0 |

A lista fornece 205.481 entradas reproduzíveis; o aplicativo deriva 6.161 registros de séries a partir dos episódios, totalizando 211.642 registros. Nenhuma entrada inválida ou repetida foi encontrada nessa leitura, e nenhum caminho explícito de filme/série ficou classificado em outro tipo.

Os endpoints do próprio provedor retornaram os mesmos 1.460 canais e 14.171 filmes. `get_series` retornou 6.162 séries: a diferença é “A Escolhida do Dragão: Sem Saída”, cujo `get_series_info` retornou zero episódios e que não consta da playlist M3U. O aplicativo mantém o protocolo configurado, sem inventar episódios nem tratar essa diferença entre respostas da fonte como perda do importador.

O M3U não possui um padrão universal para distinguir todos esses tipos. As regras cobrem as evidências disponíveis; para outras fontes ambíguas, o diagnóstico permanece explícito em vez de prometer identificação perfeita.

## Validação concluída

- Compilação TypeScript/Vite, assinatura e instalação Tizen 1.10.0 concluídas.
- 83 testes unitários e 22 testes de interface passaram. Os casos incluem IDs de categorias repetidos entre endpoints, nomes de grupos conflitantes, itens ambíguos, famílias de séries separadas, migração de IDs, falha de gravação com recuperação, preservação de metadados compactados e reinício sem sobrescrever a configuração existente.
- Na Samsung UN43DU7700GXZD, a importação M3U real concluiu a transação e a releitura. As contagens importadas e salvas coincidiram integralmente com a tabela acima, sem ocorrências de importação.
- Após reinstalar/reabrir a versão final, permaneceram 211.642 registros e classificação versão 2. A conferência dos 27 registros com dados pessoais não encontrou ausência de registros nem perda de favorito, posição ou histórico; permaneceram um favorito e oito itens com progresso.
- Conferência das telas na TV: 36 cartões visíveis em Filmes, 36 em Séries e 30 canais visíveis em TV ao Vivo; todos pertenciam ao tipo correto. Nenhum caminho explícito de filme/série foi encontrado em outro tipo.
- O diagnóstico foi conferido na própria televisão com os valores reais. A configuração inicial de instalação não substitui fontes e diagnósticos já salvos em atualizações posteriores.

Durante os testes iniciais, o processo encerrou em tentativas de reconstrução com excesso de dados simultâneos. Foram reduzidas as cópias e tabelas de comparação em RAM, os metadados foram incorporados ao catálogo compacto e a recuperação de falhas passou a liberar a importação antes de recarregar os dados anteriores. A conclusão acima se refere à importação e reabertura verificadas após essas correções.

![Diagnóstico na TV com as contagens reais](screenshots/diagnostico-importacao.png)
