# Instalação na Samsung TV

Alvo: TVs 2024/2025/2026 e APIs Tizen 8+. Compatibilidade declarada como alvo de desenvolvimento, ainda não certificada em aparelhos.

1. Instale VS Code e Node.js 22.12+.
2. Instale Tizen Studio com ferramentas CLI, Samsung TV Extension e Samsung Certificate Extension, ou a extensão oficial Tizen TV no VS Code com seus componentes solicitados. Consulte a documentação Samsung para a versão disponível.
3. Abra esta pasta no VS Code. Execute `npm ci` e `npm test`.
4. No Certificate Manager, crie um perfil Samsung TV com certificados de autor e distribuidor. Inclua o DUID da TV no certificado de distribuidor. Guarde o certificado de autor para futuras atualizações; nunca o copie para o repositório.
5. Ative Developer Mode na TV pela tela Apps (a sequência de teclas depende do firmware; em modelos compatíveis use 1,2,3,4,5), informe o IP do computador e reinicie a TV.
6. Mantenha computador e TV na mesma rede. No Device Manager conecte o IP da TV e use Permit to install applications quando necessário. Pela CLI:

```powershell
sdb connect IP_DA_TV:26101
sdb devices
```

7. Compile e empacote com seu perfil real:

```powershell
powershell -ExecutionPolicy Bypass -File scripts/build-tizen.ps1
powershell -ExecutionPolicy Bypass -File scripts/package-tizen.ps1 -Profile "SeuPerfilSamsung"
```

Se a CLI não estiver no PATH:

```powershell
powershell -ExecutionPolicy Bypass -File scripts/package-tizen.ps1 -Profile "SeuPerfilSamsung" -Tizen "C:\tizen-studio\tools\ide\bin\tizen.bat"
```

O script copia config.xml e o ícone para dist e executa `tizen package -t wgt -s PERFIL -- dist`. A ferramenta gera o pacote conforme a versão do SDK; localize o `.wgt` em dist.

8. Instale pelo nome real do pacote e pelo serial exibido em `sdb devices`:

```powershell
tizen install -n "NOME_DO_PACOTE.wgt" -s "IP_DA_TV:26101" -- dist
tizen run -p TopPlayer1.TopPlayer -s "IP_DA_TV:26101"
```

9. Valide cadastro M3U, XMLTV, navegação sem mouse, stream autorizado compatível, buffer, pause/retomada, erro, sair/reabrir, favoritos e episódios. Não habilite uma fonte real antes de conferir as condições de acesso.
10. Atualize preservando ID do aplicativo e certificado de autor, aumentando version em config.xml e package.json. Desinstalar ou limpar dados da TV pode apagar o IndexedDB.

## Rede e privilégios

`internet` é usado para fontes e gateway; `tv.inputdevice` registra teclas extras. Não há privilégios de VPN nem acesso privado Samsung. A origem de rede `*` é necessária para fontes configuradas em tempo de execução. A CSP restringe scripts ao pacote e `$WEBAPIS`, bloqueia eval e permite rede/mídia/imagens HTTP(S); HTTP é condicionado à aceitação explícita na fonte. Em um uso com provedores fixos, restrinja ainda mais os domínios em config.xml. A linha webapis no HTML é carregada pela TV e permanece externa ao bundle por design.

Referências oficiais verificadas:
- [CLI Samsung](https://developer.samsung.com/smarttv/develop/getting-started/using-sdk/command-line-interface.html)
- [AVPlay](https://developer.samsung.com/smarttv/develop/api-references/samsung-product-api-references/avplay-api.html)
- [Ciclo de reprodução](https://developer.samsung.com/smarttv/develop/guides/multimedia/media-playback/using-avplay.html)

- [Grupos de modelos e plataformas Samsung](https://developer.samsung.com/smarttv/develop/specifications/tv-model-groups.html)


## Instalação executada

O pacote foi assinado com o perfil Samsung TopPlayer, instalado na TV Samsung UN43DU7700GXZD com Tizen 9.0 e aberto com confirmação da CLI. A execução visual e a reprodução ainda precisam ser verificadas na tela da TV.

O nome do arquivo usado na instalação deve ser `TopPlayer.wgt`, sem espaços. O script abaixo compila, assina, normaliza o nome, instala e abre:

```powershell
powershell -ExecutionPolicy Bypass -File scripts/install-tizen.ps1 -TvIp IP_DA_TV -Profile TopPlayer
```

O perfil e suas chaves permanecem fora do repositório. Mantenha o certificado de autor para assinar futuras atualizações.
