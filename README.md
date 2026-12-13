# Meu Fluxo

Aplicação web responsiva de planejamento financeiro pessoal. Organiza contas pelo recebimento que vai financiá-las, mantendo o vencimento real de cada conta.

O diretório inicial estava vazio: não havia código, tecnologias preexistentes nem planilhas anexadas disponíveis no repositório. A referência descrita no pedido orientou a organização por mês e recebimento.

## Executar

Requer **Node.js 20.11 ou superior**. Não é necessário instalar dependências.

```powershell
npm start
```

Abra **http://localhost:3000**. Se o PowerShell bloquear `npm.ps1`, use `npm.cmd start` ou `node server.mjs`. Para outra porta: `$env:PORT=3001`, seguido de `npm start`. O servidor aceita conexões somente da própria máquina. Encerre com `Ctrl+C`.

```powershell
npm test
```

Os testes usam o executor nativo do Node. Para acesso aos módulos e ao armazenamento de forma consistente, use o servidor HTTP; não abra `index.html` diretamente.

## Funcionalidades

- Aba **WhatsApp** com simulador local e revisão de contas/salários enviados em formato de texto. Receptor opcional da WhatsApp Cloud API em porta separada, com assinatura, remetente autorizado, fila persistente e prevenção de importação repetida no mesmo navegador. A conexão real depende de configuração manual na Meta e de túnel HTTPS. Consulte [WHATSAPP.md](WHATSAPP.md) para os exemplos, limites e instalação. Não há envio de respostas ou processamento de áudio.

- Aba **Salários** com valor recebido na competência em destaque, previsto, valor ainda sem confirmação e total confirmado nas últimas 12 competências. Gráfico de barras compara previsto e recebido, com navegação por mês e tabela acessível dos valores. Inclui somente entradas do tipo Salário, inclusive adiantamentos; benefícios e entradas eventuais ficam separados.
- Filtro de mês inicial e final em Salários, com aplicação do período e retorno aos últimos 12 meses. O total recebido em destaque, o gráfico e a tabela mostram exatamente as competências selecionadas, incluindo meses sem confirmações com valor zero. As dicas sobre o gráfico exibem previsto e recebido ao passar o mouse ou focar pelo teclado. Abrir detalhes de um mês mantém o período aplicado; a soma usa a competência das confirmações, não a data efetiva do depósito.
- Confirmação manual de salário por competência, com valor efetivamente recebido e data (DD/MM/AAAA ou DDMMAAAA), edição e opção de desfazer. Nenhum salário é presumido como recebido pela passagem da data. Confirmações preservam nome, valor previsto e valor recebido mesmo após editar ou remover a entrada de origem. O histórico usa a competência selecionada, e a data efetiva pode pertencer a outro mês. Os cadastros anteriores são preservados.

- Aba **Empréstimos**, com cadastro, edição e exclusão de contratos de todos os meses. Tipos: trabalhador, FGTS e **pessoal** (antes chamado normal). Datas digitadas em DD/MM/AAAA ou DDMMAAAA, sem alterar o texto durante a digitação. Campos de instituição, contratação, primeira parcela, valores, quantidade, frequência mensal/anual, parcelas iniciais já pagas, recebimento vinculado e taxa de juros opcional.
- Filtros combináveis em Empréstimos: situação (todos, pagos ou pendentes) e tipo (FGTS, pessoal ou crédito do trabalhador). Pago significa todas as parcelas baixadas; pendente inclui contratos parcialmente pagos e com parcelas vencidas. Os quadros acompanham os filtros, incluindo o **Total de parcelas pagas**, que soma baixas iniciais, manuais e automáticas presumidas. Limpar filtros restaura a lista completa; uma combinação sem resultados exibe um estado vazio específico e totais zerados.
- Total contratado calculado por valor da parcela × quantidade para trabalhador e pessoal. No **FGTS**, informar a quantidade gera um campo de valor para cada parcela; o total é a soma dos valores individuais. Alterar a quantidade preserva os valores digitados durante a edição, inclusive ao reduzir e aumentar novamente. Contratos FGTS antigos continuam funcionando com o valor fixo anterior; ao editar, os campos individuais são preenchidos com os valores existentes para revisão. A taxa informada não é aplicada novamente. Saldo restante por contrato e total em destaque somam apenas parcelas em aberto, com atualização da próxima parcela pelo histórico. Estes valores não estimam descontos de quitação antecipada: consulte a instituição para o valor exato.
- Trabalhador e FGTS têm baixa **presumida** no dia seguinte à data prevista, sem conexão bancária. A frequência sugerida é mensal para trabalhador/pessoal e anual para FGTS, inclusive ao ler contratos antigos sem frequência; confira e ajuste conforme o contrato. O histórico permite marcar como pendente um desconto que não ocorreu e confirmar/corrigir qualquer parcela. A correção manual tem prioridade sobre a baixa automática. Estes contratos não reduzem novamente o dinheiro no painel mensal, evitando duplicar descontos já feitos na origem.
- Empréstimo pessoal gera parcelas em **Contas e dívidas**, nos meses do cronograma, até a última parcela. Marcar/desmarcar pagamento em qualquer uma das telas atualiza o mesmo histórico, saldo e próxima parcela. Não são criadas cópias de contas no armazenamento. Cadastros antigos pessoais começam sem pagamentos confirmados; informe as parcelas iniciais já pagas ou ajuste o histórico. O antigo campo manual de próxima parcela é preservado na leitura, mas a exibição passa a usar o cronograma. Ao editar, parcelas com registro individual mantêm valor e data. Excluir o contrato remove também seu histórico e as parcelas vinculadas.

- Visão mensal com entradas previstas, total de contas, total pago, total a pagar e saldo previsto.
- Quantas datas de recebimento forem necessárias, incluindo uma, duas, três ou quatro por mês; edição e exclusão.
- Recebimentos mensais ou eventuais; datas como dia 31 são ajustadas para o último dia do mês sem perder a configuração original.
- Tipos distintos para salário, benefício e entrada eventual, incluindo férias, bônus, comissão e 13º por descrição.
- Benefícios separados do dinheiro para contas por padrão; inclusão no saldo somente por opção explícita.
- Contas com nome, valor, vencimento, categoria, recebimento vinculado e observações.
- Contas eventuais ou recorrentes mensais, bimestrais, trimestrais, semestrais e anuais; valores fixos ou estimados variáveis.
- Duração opcional das contas recorrentes em meses, contando desde o primeiro mês. Deixe vazia para repetir sem prazo. Com frequência mensal, uma duração de 12 meses gera 12 contas; em outras frequências, as cobranças respeitam o intervalo dentro desse período. Para alterar a duração de uma conta existente, selecione “Toda a recorrência” na edição. O último mês de cobrança aparece na lista.
- Botão **Gerenciar recorrências** em Contas e dívidas: lista todas as séries, mesmo fora do mês selecionado, e destaca as que não têm data final. Permite definir primeiro/último mês, remover ou restaurar meses de um intervalo com prévia de quantidade e valor, e excluir a série inteira com confirmação. A remoção por intervalo preserva contas pagas por padrão; marque a opção específica para incluí-las. Ajustar o início/fim mantém pagamentos fora do período, mas oculta pendências fora dele. A remoção por intervalo é reversível pelo mesmo gerenciador; excluir toda a série é definitivo.
- Edição e exclusão de uma competência ou de uma série. Cada ocorrência possui seu próprio estado de pagamento.
- Marcação como paga/pendente e detecção automática de vencimento após a data real. Contas pendentes antigas tornam-se vencidas.
- Grupos por recebimento, saldo por grupo, alerta de saldo insuficiente e alerta de recebimento posterior ao vencimento.
- Contas sem vínculo disponível continuam visíveis e entram nos totais.
- Busca, filtro por situação, estados vazios, mensagens de conclusão e validações dos formulários.
- Demonstração inicial identificada em cada registro, removível sem apagar cadastros próprios. A remoção também apaga ajustes dos registros demo.
- Layout para celular e computador, rótulos acessíveis, foco visível, navegação por teclado e modais nativos fecháveis com Escape.

## Regras e limites da versão

As entradas e o saldo da **Visão geral** são **previstos**. A aba **Salários** mantém confirmações manuais do recebido, sem consulta bancária nem alteração automática das previsões do painel. Marcar como paga registra a organização da conta; nenhuma transação financeira é executada. O total a pagar inclui pendentes e vencidas; o saldo previsto desconta todas as contas, inclusive as já pagas. Benefícios separados não aumentam esse saldo.

Uma conta recorrente existe uma vez por competência. Repetir a marcação de paga não cria outro pagamento. No mês seguinte, há uma nova ocorrência pendente, até completar a duração configurada, se houver. Contas com valor variável repetem a última estimativa da série até você ajustar uma competência. A frequência é contada a partir do mês inicial. Ao encurtar a duração, ajustes pendentes fora do prazo deixam de aparecer, mas pagamentos já registrados são preservados. A primeira versão trabalha com competências mensais e não inclui recorrência semanal nem divisão automática de um valor total em parcelas.

Ao editar uma conta recorrente, a opção inicial modifica **somente o mês selecionado**. Editar toda a série muda os meses sem ajustes individuais; ajustes e pagamentos salvos em outros meses são preservados, inclusive quando a frequência muda. Alterar uma entrada mensal modifica a configuração em todos os meses, conforme aviso no formulário. Excluir uma série remove também seu histórico, com confirmação na interface.

Os cadastros financeiros são persistidos em `localStorage`, chave `meu-fluxo:v1`, e ficam restritos à origem (endereço e porta) e ao perfil do navegador. Não há conta de usuário ou sincronização entre dispositivos. A integração opcional do WhatsApp recebe mensagens da Meta e guarda a fila em `.data/whatsapp-inbox.json`; o usuário revisa e importa os dados no navegador local. Não há envio de mensagens pelo sistema. Limpar os dados do navegador remove cadastros e IDs de importação. Não há fontes, bibliotecas ou análises externas. Uma aba recebe alterações salvas em outra aba e fecha a edição para evitar salvar um formulário desatualizado. Falhas ao salvar não substituem o estado em memória; falhas de leitura não sobrescrevem os dados existentes.

## Estrutura

| Arquivo | Responsabilidade |
| --- | --- |
| `index.html` | Entrada acessível, estilos e módulo principal |
| `styles.css` | Identidade visual e responsividade |
| `src/app.js` | Telas, formulários, validações e ações |
| `src/domain.js` | Datas civis, recorrências, centavos inteiros, grupos e totais; dados demo |
| `src/storage.js` | Adaptador de persistência, isolado para futura API |
| `server.mjs` | Painel HTTP local e inicialização do receptor opcional WhatsApp |
| `lib/whatsapp.mjs` | Webhook separado, validação de assinatura e fila local |
| `src/message-entry.js` | Leitura de mensagens e importação de conta/salário |
| `WHATSAPP.md` | Configuração manual da integração oficial e teste local |
| `tests/domain.test.js` | Testes de cálculos, datas, recorrências e armazenamento |
| `package.json` | Comandos e requisitos de execução |

Não houve deploy nem publicação.
