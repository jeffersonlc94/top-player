# TOP PLAYER

Aplicativo pessoal para Samsung Smart TV, construído com React, TypeScript, Vite, Zustand e IndexedDB/Dexie. Identidade própria em português, foco visível e navegação por controle. Nenhuma fonte, conta, playlist ou vídeo de terceiros é incluído.

## Recursos

- Canais ao vivo, filmes e séries com fontes M3U, Xtream Codes e links diretos.
- Guia de programação, favoritos, histórico e retomada da reprodução.
- Navegação por controle remoto e teclado virtual.
- Controle dos pais com PIN e seleção de pastas bloqueadas.
- Administração pela interface web da TV e integração opcional com TMDB.

## Executar no Windows

Requer Node.js 22.12+.

```powershell
npm ci
npm run dev
```

Abra [o aplicativo local](http://127.0.0.1:5173) e cadastre uma fonte em **Configurações → Listas IPTV**.

## Testar e gerar o aplicativo

```powershell
npm test
npx playwright install chromium
npm run test:browser
npm run build:tizen
npm run package:tizen -- -Profile "SeuPerfilSamsung"
```

O empacotamento exige Tizen CLI no PATH e certificado Samsung previamente configurado. Consulte o [guia de instalação na TV](docs/INSTALACAO_TIZEN.md).

## Documentação

- [Instalação e compatibilidade com Samsung Tizen](docs/INSTALACAO_TIZEN.md)
- [Cadastro e configuração de fontes](docs/CONFIGURACAO_FONTES.md)
- [Controle remoto](docs/CONTROLE_REMOTO.md)
- [Acesso web pela rede local](docs/tv-network.md)
- [Gateway e WireGuard](docs/VPN_GATEWAY.md)
- [Gerenciador externo](manager/README.md)
- [Solução de problemas](docs/TROUBLESHOOTING.md)
- [Créditos e licenças de terceiros](THIRD_PARTY_NOTICES.md)
- [Histórico de alterações e validações](CHANGELOG.md)
