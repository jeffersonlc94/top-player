# Diagnóstico

- **Build:** use Node 22.12+ e npm ci. A mensagem Vite sobre `$WEBAPIS/webapis/webapis.js` é esperada: a TV fornece o script e ele não é incluído no bundle. No navegador essa URL não fornece a API; o app seleciona HTML5.
- **Fonte falha:** confira HTTPS, credenciais, certificado e CORS. O navegador pode bloquear HTTP em página HTTPS. A aplicação não desativa TLS ou CORS.
- **Catálogo aparece, stream não:** API pode ter fornecido somente ID. Solicite URL documentada ao fornecedor ou cadastre link direto. Nunca inferimos caminhos de reprodução de IDs.
- **M3U recusada como HLS:** cadastre como link direto, não como catálogo.
- **Sem EPG:** confira tvg-id, fonte, validade e fuso explícito do XMLTV. Escolha associação manual nos detalhes.
- **Formato não toca:** teste stream próprio compatível com o modelo. HTML5 e AVPlay têm matrizes diferentes de codecs, HLS, DASH e contêiner. O buffer não corrige codec incompatível.
- **Buffer:** automático usa o padrão da plataforma; valores de 5–30 s são tentados em IDLE. O player pode recusar conforme protocolo. Há reconexão limitada e botão Fechar.
- **TV não aparece:** confira rede, Developer Mode, IP do computador, firewall, reinicialização e sdb devices.
- **Assinatura/instalação falha:** verifique perfil Samsung, DUID, certificado distribuidor e permissão de instalação no Device Manager. Não compartilhe certificado de autor.
- **VPN unknown:** wg pode estar indisponível, sem permissão ou sem interface configurada. Estado de peer não comprova roteamento. Veja documentação do gateway.
- **Armazenamento:** não desinstale para atualizar se precisa preservar dados. IndexedDB pode ser apagado pelo sistema ou usuário. Não há backup/exportação nesta versão.

Nenhum teste em TV física, stream de provedor real ou túnel WireGuard foi executado nesta entrega.
