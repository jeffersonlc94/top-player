> [!IMPORTANT]
> **O TOP PLAYER é apenas um reprodutor de mídia M3U.** Ele não vende assinaturas e não fornece, hospeda nem indica canais, listas, filmes ou vídeos. Quem usa adiciona as próprias fontes e é responsável por ter direito de acesso ao conteúdo.

[![Bugs e PRs: leia antes de abrir](https://img.shields.io/badge/Bugs%20e%20PRs-leia%20antes%20de%20abrir-e11d48?style=for-the-badge)](#bugs-e-prs)

<p align="center">
  <img src="public/icon.svg" alt="TOP PLAYER" width="180">
</p>

# TOP PLAYER

**Reprodutor de mídia M3U para Samsung Smart TV, gratuito e de código aberto.**

O TOP PLAYER organiza as listas que você já tem em TV ao vivo, filmes e séries, com guia de programação, favoritos e retomada de onde parou. Foi feito para o controle remoto e guarda seus dados na própria TV.

[![Licença MIT](https://img.shields.io/badge/licen%C3%A7a-MIT-16a34a?style=flat-square)](LICENSE.md)
[![Samsung Tizen](https://img.shields.io/badge/Samsung-Tizen%208%2B-1428a0?style=flat-square&logo=samsung&logoColor=white)](docs/INSTALACAO_TIZEN.md)
[![Node 22.12+](https://img.shields.io/badge/Node-22.12%2B-339933?style=flat-square&logo=nodedotjs&logoColor=white)](https://nodejs.org)
[![React 19](https://img.shields.io/badge/React-19-61dafb?style=flat-square&logo=react&logoColor=black)](https://react.dev)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178c6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org)

[![Como instalar na TV](https://img.shields.io/badge/Como%20instalar-na%20TV-16a34a?style=for-the-badge)](docs/INSTALACAO_TIZEN.md)
[![Configurar fontes](https://img.shields.io/badge/Configurar-fontes%20M3U-0f766e?style=for-the-badge)](docs/CONFIGURACAO_FONTES.md)

<p align="center">
  <img src="docs/telas/04-filmes.png" alt="Catálogo de filmes do TOP PLAYER" width="900">
</p>

## Instalação rápida

**Windows (PowerShell), para experimentar no navegador:**

```powershell
git clone https://github.com/jeffersonlc94/top-player.git
cd top-player
npm ci
npm run dev
```

O app abre em `http://127.0.0.1:5173`. Cadastre uma fonte em **Configurações → Listas IPTV**. Para instalar na televisão, siga o [guia de instalação na TV](docs/INSTALACAO_TIZEN.md).

## Atualizações

- **19/12/2026 · Código aberto.** Licença MIT, repositório reorganizado e telas de demonstração.
- **18/12/2026 · Versão 1.11.0.** Classificação indicativa na sinopse, Device Key de 8 caracteres e abertura mais rápida com listas grandes.
- **20/11/2026 · Controle dos pais.** PIN e escolha das pastas bloqueadas.
- **06/11/2026 · Primeira versão.** Reprodução de listas M3U, guia XMLTV, favoritos e histórico.

O detalhamento está no [histórico de alterações](CHANGELOG.md).

## O que o app reúne

- **Fontes do usuário:** listas M3U, servidores compatíveis com Xtream Codes e links diretos de vídeo.
- **TV ao vivo** com prévia, categorias e guia de programação XMLTV.
- **Filmes e séries** com capas, sinopse, temporadas e episódios.
- **Classificação indicativa** (L, 10, 12, 14, 16 e 18) quando a fonte ou o TMDB informam.
- **Favoritos, histórico e retomada** da reprodução.
- **Áudio e legendas:** escolha de faixa, sincronização, cor, tamanho e posição.
- **Controle dos pais** com PIN e seleção de pastas.
- **Acesso pelo celular** na mesma rede, para cadastrar e editar fontes sem digitar na TV.
- **TMDB opcional**, com o seu próprio token, para completar capas e sinopses.

## Telas

| | |
| --- | --- |
| [<img src="docs/telas/01-inicio.png" alt="Início">](docs/telas/01-inicio.png) | [<img src="docs/telas/02-tv-ao-vivo.png" alt="TV ao vivo">](docs/telas/02-tv-ao-vivo.png) |
| **Início** · destaques e itens recentes | **TV ao vivo** · canais, prévia e programa atual |
| [<img src="docs/telas/03-guia.png" alt="Guia de programação">](docs/telas/03-guia.png) | [<img src="docs/telas/04-filmes.png" alt="Filmes">](docs/telas/04-filmes.png) |
| **Guia de programação** · grade por canal e horário | **Filmes** · categorias, busca e ordenação |
| [<img src="docs/telas/05-detalhes.png" alt="Detalhes do filme">](docs/telas/05-detalhes.png) | [<img src="docs/telas/06-series.png" alt="Séries">](docs/telas/06-series.png) |
| **Detalhes** · sinopse e classificação indicativa | **Séries** · catálogo agrupado por série |
| [<img src="docs/telas/07-configuracoes.png" alt="Configurações de aparência">](docs/telas/07-configuracoes.png) | [<img src="docs/telas/08-sobre.png" alt="Sobre">](docs/telas/08-sobre.png) |
| **Configurações** · aparência, player, legendas e listas | **Sobre** · aviso de conteúdo e licenças |

Os canais, títulos e capas das imagens são **fictícios**, criados só para demonstração.

## Tecnologias

- **Interface:** React 19, TypeScript, Vite e Zustand.
- **Reprodução:** AVPlay da Samsung na TV e HTML5 no navegador.
- **Dados:** IndexedDB (Dexie), no próprio aparelho.
- **Testes:** Vitest e Playwright.

## Requisitos

- Samsung Smart TV com Tizen 8 ou superior. Testado em uma TV com Tizen 9; outros modelos podem se comportar de forma diferente.
- Node.js 22.12 ou superior e npm.
- Tizen Studio e um certificado Samsung próprio, para gerar e instalar o pacote na TV.
- Uma fonte M3U, Xtream ou link direto a que você tenha direito de acesso.

## Comandos disponíveis

| Comando | Uso |
| --- | --- |
| `npm run dev` | App no navegador, em modo de desenvolvimento |
| `npm run build` | Verifica os tipos e gera a versão de produção |
| `npm test` | Testes de lógica |
| `npm run test:browser` | Testes de interface (antes: `npx playwright install chromium`) |
| `npm run lint` | Análise do código |
| `npm run build:tizen` | Gera os arquivos para a TV em `dist/` |
| `npm run package:tizen -- -Profile "SeuPerfilSamsung"` | Assina e empacota o `.wgt` |
| `npm run manager` | Gerenciador externo opcional |
| `npm run gateway` | Gateway externo opcional |

## Estrutura do projeto

```text
top-player/
├── src/         aplicativo da TV (telas, player, fontes, guia e banco local)
├── public/      ícones e arquivos estáticos
├── scripts/     compilação, assinatura e instalação na TV
├── tests/       testes de lógica e de interface
├── manager/     gerenciador externo opcional (Node.js)
├── gateway/     gateway externo opcional (Node.js)
├── licenses/    licenças de terceiros
└── docs/        guias e telas
```

## Dados e segurança

- Nenhuma lista, conta, senha, token ou certificado acompanha o repositório.
- Fontes, favoritos e histórico ficam na TV. As credenciais são guardadas **sem criptografia própria**: use o app em um aparelho de confiança.
- O acesso pelo celular vem desligado, exige a Device Key da TV e não devolve as senhas salvas. O tráfego é HTTP na rede local: não exponha a porta na internet.
- Se o TMDB for ativado, os títulos são consultados na API dele com o seu token.
- Nunca publique a URL da sua lista: ela costuma conter usuário e senha.

## Documentação relacionada

- [Instalação na Samsung TV](docs/INSTALACAO_TIZEN.md)
- [Configuração de fontes](docs/CONFIGURACAO_FONTES.md)
- [Controle remoto](docs/CONTROLE_REMOTO.md)
- [Acesso pelo celular](docs/tv-network.md)
- [Gateway e WireGuard](docs/VPN_GATEWAY.md)
- [Gerenciador externo](manager/README.md)
- [Solução de problemas](docs/TROUBLESHOOTING.md)
- [Histórico de alterações](CHANGELOG.md)
- [Licença MIT](LICENSE.md)

## Projeto

Criado e mantido por [Jefferson Leite Costa](https://github.com/jeffersonlc94). Projeto independente, sem vínculo com a Samsung, com o TMDB ou com provedores de conteúdo.

### Créditos

- Parte das melhorias de reprodução e catálogo foi inspirada no [Tizen-IPTV-Player](https://github.com/Rusty24h/Tizen-IPTV-Player), de Rusty24h (licença MIT).
- Este produto usa a API do [TMDB](https://www.themoviedb.org), mas não é endossado nem certificado pelo TMDB.
- Lista completa em [avisos de terceiros](THIRD_PARTY_NOTICES.md).

## Bugs e PRs

🐞 **Encontrou um problema ou tem uma ideia?** Abra uma [issue](https://github.com/jeffersonlc94/top-player/issues/new/choose) descrevendo o que aconteceu. Não inclua URLs de listas, senhas nem tokens. Pedidos de listas ou canais serão fechados.

🚫 **Este repositório não aceita pull requests.** O desenvolvimento é feito por uma pessoa só, e PRs abertos são fechados automaticamente com uma mensagem.

🍴 **Quer adaptar?** Faça um fork: a licença MIT permite usar, modificar e distribuir, mantendo os avisos de autoria.
