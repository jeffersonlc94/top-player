# Serviço TOP PLAYER Gateway

Este módulo não é empacotado no Tizen. Requer Node 22.12+, terminador TLS e WireGuard externo opcional. Usa somente módulos nativos Node.

PowerShell, na raiz do projeto:

```powershell
$env:GATEWAY_TOKEN = 'SUBSTITUA_POR_SEGREDO_ALEATORIO_DE_PELO_MENOS_24_CARACTERES'
$env:ALLOWED_HOSTS = 'media.seu-dominio.example,segmentos.seu-dominio.example'
$env:PUBLIC_URL = 'https://gateway.seu-dominio.example'
$env:APP_ORIGIN = 'null'
$env:REQUIRE_VPN = 'true'
$env:WG_INTERFACE = 'wg0'
$env:PORT = '8787'
npm run gateway
```

Os domínios de exemplo não fornecem conteúdo. Em Linux use as variáveis equivalentes no gerenciador de serviço. A consulta wg exige permissão de leitura da interface. APP_ORIGIN deve corresponder à origem real do aplicativo; “null” costuma ser usado para apps locais, confirme na TV.

Coloque um proxy reverso HTTPS apontando para 127.0.0.1:8787. Desative logs de caminhos e headers sensíveis. Limite conexões, taxa e tamanho de requisição no proxy. Configure rotas e firewall para impedir saída direta das conexões do processo quando o WireGuard cair. REQUIRE_VPN não substitui um kill switch do sistema.

Configure URL HTTPS e token no aplicativo. Verifique saúde e marque Exigir gateway em cada fonte desejada. O proxy encaminha reprodução; importação de catálogos e EPG ainda é direta.

Endpoints: GET /health, POST /session e GET /stream/TICKET. Os dois primeiros exigem Bearer token; streams usam ticket aleatório temporário pois AVPlay precisa de URL diretamente acessível. Até 10.000 tickets em memória; limite de manifesto HLS 2 MB. Reiniciar o serviço invalida tickets.

Restrições e segurança: [VPN_GATEWAY.md](../docs/VPN_GATEWAY.md). Não é um proxy aberto. Não há instalação automática de WireGuard nem configuração de rotas pelo aplicativo.

## Controle opcional WireGuard

Por padrão o gateway apenas consulta handshakes. Para permitir gerenciamento pelo painel, configure `WIREGUARD_CONTROL=true`, `WG_INTERFACE` (até 15 letras/números/_/-) e `WG_PROFILE_DIR` absoluto. O administrador deve instalar WireGuard e wg-quick e conceder as permissões de rede necessárias. Mantenha o serviço em loopback atrás de TLS. Não habilite controle em um servidor compartilhado sem isolamento.

As rotas autenticadas POST `/vpn/profile`, `/vpn/connect` e `/vpn/disconnect` validam o perfil, gravam um arquivo fixo com modo 0600 e executam wg-quick sem shell. Diretivas como PostUp/PreDown são recusadas. `/health` informa `controlSupported` e estado baseado em handshake recente. `REQUIRE_VPN` bloqueia novas sessões quando não há handshake; o bloqueio de tráfego em nível de sistema exige firewall/kill switch próprio do administrador.
