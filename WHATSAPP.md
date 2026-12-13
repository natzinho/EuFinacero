# WhatsApp: teste local

Esta primeira versão recebe **texto**, prepara o lançamento e permite revisar/salvar na aba WhatsApp. Não envia respostas nem lê seu histórico de conversas. Não há conexão ativa com a Meta até você preencher e validar a configuração abaixo. Nenhum serviço foi contratado ou publicado automaticamente.

## 1. Testar sem configurar conta externa

Inicie com `npm.cmd start`, atualize o navegador e abra a aba **WhatsApp**. No simulador, use:

```text
conta; Luz; 180,50; 15/11/2026
salario; 2500,00; 05/11/2026
salario; Adiantamento; 1000,00; 05/11/2026
```

O formato usa ponto e vírgula. Valores: `180,50` ou `2.500,00`; informe sempre uma data válida. Contas são eventuais, sem repetição mensal. Salários são efetivamente recebidos, sem data futura. Áudio, imagem, linguagem livre e criação de empréstimos por mensagem não são processados nesta versão.

Clique em **Preparar lançamento de teste**, confira e use **Salvar no meu sistema**. Para salário já planejado, selecione a entrada existente em vez de criar outra. A competência será o mês da data enviada. Confirmação já existente não é sobrescrita por mensagem.

## 2. Criar o ambiente oficial de teste

Abra o [Developer Hub do WhatsApp](https://whatsappbusiness.com/developers/developer-hub/) e siga o guia atual de início da plataforma Meta, criando um aplicativo com o produto WhatsApp e um número de teste. Faça as verificações solicitadas na sua conta. Use seu WhatsApp pessoal para **enviar ao número de teste**, não para automatizar conversas existentes.

Copie o modelo de configuração no terminal, dentro do projeto:

```powershell
Copy-Item -LiteralPath .env.example -Destination .env
```

Se `.env` já existir, edite-o sem substituí-lo. Preencha localmente:

- `WHATSAPP_APP_SECRET`: segredo do aplicativo (App Secret) no painel Meta.
- `WHATSAPP_VERIFY_TOKEN`: texto aleatório de verificação criado por você, com pelo menos 16 caracteres. Use o mesmo na configuração do webhook.
- `WHATSAPP_ALLOWED_SENDER`: seu número autorizado com país e DDD, somente dígitos. Apenas mensagens desse remetente serão aceitas.
- `WHATSAPP_PHONE_NUMBER_ID`: **ID** do número de teste no painel Meta, não o número de telefone.
- `WHATSAPP_PORT`: mantenha `3001`, salvo conflito de porta.

Não coloque segredos no chat, código ou repositório. O `.env` é ignorado pelo Git e não é servido pelo aplicativo. Para esta recepção de mensagens não é necessário configurar envio nem token de acesso de envio.

Encerre o servidor antigo com Ctrl+C e inicie:

```powershell
npm.cmd run start:whatsapp
```

## 3. Conectar um endereço HTTPS ao receptor

O painel continua em **http://localhost:3000**. O receptor separado atende somente a rota **http://127.0.0.1:3001/webhooks/whatsapp**. Use um serviço de túnel HTTPS, por exemplo o [guia oficial do ngrok](https://ngrok.com/docs/getting-started/), configurado no seu computador.

Após instalar e autenticar o túnel conforme o guia do fornecedor, encaminhe **somente a porta 3001**. Exemplo com ngrok:

```powershell
ngrok http 3001
```

**Não encaminhe a porta 3000**: ela é o painel financeiro local. O receptor 3001 não oferece acesso aos arquivos ou à fila de mensagens.

No painel Meta:

1. Configure como URL de retorno a URL HTTPS do túnel seguida de `/webhooks/whatsapp`.
2. Use o mesmo token preenchido em `WHATSAPP_VERIFY_TOKEN` para verificar a URL.
3. Assine o evento de mensagens (`messages`) do WhatsApp Business Account e confirme que o aplicativo está associado ao número de teste correto.
4. Envie uma mensagem no formato acima, do seu número autorizado para o número de teste.
5. Abra a aba WhatsApp no painel local e clique em **Buscar mensagens**. Confira a prévia e salve.

O servidor, o túnel e o computador precisam permanecer ligados. Se a URL do túnel mudar, atualize o webhook. Esta configuração não disponibiliza o painel pelo celular e não faz sincronização entre navegadores.

## Dados, revisão e recuperação

O receptor confere a assinatura HMAC da Meta e valida remetente e número de destino configurados. Mensagens são persistidas em `.data/whatsapp-inbox.json`, protegidas da rota de arquivos estáticos; trate esse arquivo como dados financeiros locais e inclua-o no seu cuidado com backups. A API de revisão fica apenas no servidor local e exige cabeçalho próprio e origem local.

Os cadastros financeiros continuam em `localStorage` no navegador que importa. O ID da mensagem é guardado com o cadastro para evitar duplicação quando uma confirmação ao receptor falha. A marcação de importada ocorre depois de salvar no navegador. Use sempre o mesmo perfil para importar: não há sincronização nem proteção transacional entre navegadores diferentes. Limpar os dados do navegador remove cadastros e o histórico local de importações.

Mensagens fora do formato aparecem com orientação e podem ser dispensadas. Mensagens repetidas pelo webhook não criam novas entradas na fila. Remetentes não autorizados, assinatura inválida e outro número de destino não são aceitos como lançamentos.

Se aparecer configuração pendente, confira `.env` e reinicie com `start:whatsapp`. Se a verificação na Meta falhar, confira URL, token e túnel. Se não chegar mensagem, confira a assinatura do evento, o número de teste e o remetente autorizado. A indicação “Receptor configurado” só verifica se as variáveis foram preenchidas, não comprova conexão externa.
