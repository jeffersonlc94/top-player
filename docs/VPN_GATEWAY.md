# Gateway externo opcional

O aplicativo Tizen não cria VPN. O módulo gateway é um serviço Node.js separado. Direto é o padrão; fontes marcadas Exigir gateway falham se o gateway não estiver habilitado/acessível. Nunca há fallback direto para essas reproduções.

Veja [gateway/README.md](../gateway/README.md) para iniciar. WireGuard precisa estar instalado/configurado no sistema externo antes de iniciar o serviço.

`GET /health` exige Bearer token. O estado “connected” significa que pelo menos um peer da interface configurada teve handshake nos últimos 180 segundos, conforme `wg show`. **Isso não verifica o roteamento dos streams pelo túnel nem constitui teste de IP de saída.** Sem interface ou permissão de consulta, retorna unknown. A política de rotas e kill switch deve ser imposta pelo firewall do servidor. Com REQUIRE_VPN=true, novos pedidos são bloqueados se não houver handshake recente. Uma transferência já aberta precisa do kill switch do SO para ser interrompida quando o túnel cair.

`POST /session` recebe JSON com url autorizada e retorna uma URL-capacidade temporária para AVPlay, que não depende de headers JavaScript. Essa URL funciona por até quatro horas e deve ser tratada como segredo. URLs-capacidade e fontes só ficam na memória do gateway, sem logs de requisição no serviço; configure também o terminador TLS para não registrar caminhos sensíveis.

O proxy exige HTTPS upstream, host exato na allowlist e DNS com todos os endereços IPv4 públicos. IPv6 é recusado nesta versão. IP conectado é fixado ao resultado validado, preservando hostname para TLS. Cada manifesto, segmento e URI HLS é validado; Range e status 206 são preservados. Redirecionamentos são bloqueados e DASH via gateway é recusado. Segmentos não são gravados em disco e proteções DRM não são removidas.

Não expor o serviço sem TLS, token forte, allowlist e limites de conexão no proxy reverso. O gateway escuta somente 127.0.0.1. Validação real de HLS, Range e queda de WireGuard está pendente.
