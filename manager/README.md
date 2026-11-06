# Painel local de gerenciamento

Execute `npm run manager` no computador da mesma rede. Porta padrão: 8790; abra o endereço HTTP desse computador no navegador. No app, Configurações → Dispositivo, informe esse endereço e selecione Conectar painel. O primeiro registro é permitido nos dez minutos após iniciar o serviço. Reinicie o serviço para abrir outra janela de pareamento.

Entre com o identificador e a Device Key mostrados pela TV. A chave não vai na URL nem fica salva no navegador. As configurações, credenciais das fontes, playlists enviadas e perfis WireGuard são cifrados com AES-256-GCM em `~/.top-player-manager`, fora do repositório. A chave de cifra fica na mesma conta do computador; proteja essa conta e seus backups. HTTP na rede local não cifra o tráfego. Para HTTPS, configure `MANAGER_TLS_CERT`, `MANAGER_TLS_KEY` e `MANAGER_PUBLIC_URL` com um certificado confiável pela TV. Não exponha este serviço na Internet.

Variáveis opcionais: `MANAGER_HOST`, `MANAGER_PORT`, `MANAGER_STATE_DIR`, `MANAGER_PUBLIC_URL`. Permita a porta somente na rede privada se o firewall solicitar. O computador deve permanecer ligado para usar o painel e atualizar arquivos M3U nele hospedados. Fontes remotas e catálogo já salvo continuam funcionando com o painel desligado.

Mudanças são aplicadas a cada cinco segundos quando a TV está livre. Preferências não reimportam o catálogo. Remover uma fonte no painel remove também seu catálogo e dados locais associados. Conflitos de versão pedem recarregar antes de salvar. Dados do catálogo e progresso ficam na TV; o painel recebe contagens, versão, IP e MAC disponível.

WireGuard: o importador rejeita diretivas de execução de scripts. Chaves privadas e pré-compartilhadas não são devolvidas pelo painel. Importar não ativa VPN. Ativação exige gateway HTTPS autorizado com `WIREGUARD_CONTROL=true`, `WG_INTERFACE` e `WG_PROFILE_DIR` absoluto, WireGuard/wg-quick instalado e permissões de rede no servidor. O gateway é um serviço separado, não um túnel na TV. Veja `gateway/README.md`. O estado conectado exige handshake recente; não basta receber um pedido de ativação.
