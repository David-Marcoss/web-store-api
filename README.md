# Web Store API

API de loja virtual com autenticação, gestão de usuários, produtos, pedidos e
pagamentos por cartão via Stripe. Desenvolvida com NestJS, Prisma e PostgreSQL.

## Principais tecnologias

- Node.js e TypeScript
- NestJS
- PostgreSQL e Prisma ORM
- JWT e bcrypt
- Stripe
- Swagger / OpenAPI
- Docker e Docker Compose
- Vitest e Supertest

## Documentação da API

Com a aplicação em execução, acesse o Swagger em
[http://localhost:3000/docs](http://localhost:3000/docs).
O documento OpenAPI em JSON está disponível em
[http://localhost:3000/docs-json](http://localhost:3000/docs-json).

## Regras de negócio

### Usuários e acesso

- O login é feito em `POST /api/v1/auth`, com `email` e `password`. O campo
  `authToken` retornado deve ser enviado como `Authorization: Bearer <authToken>`.
- O cadastro público exige nome, email e senha de pelo menos seis caracteres.
  Todo novo cadastro recebe o perfil `CLIENT`; não é possível cadastrar um
  administrador por essa rota.
- Clientes consultam, editam e excluem somente o próprio cadastro.
  Administradores podem gerenciar os demais usuários e atribuir o perfil `ADMIN`.
- O email é único, inclusive para contas excluídas. Senhas são armazenadas como
  hash e não são expostas nas respostas.
- A exclusão de usuários é lógica. Contas inativas ou excluídas não podem fazer
  login nem acessar rotas protegidas com tokens anteriores.
- Para alterar somente a senha, envie `{"newPassword":"novaSenha123"}` para
  `PUT /api/v1/user/reset-password/:id`, autenticado como o próprio usuário ou admin.
- A listagem de usuários aceita `page`, `perPage`, `search`, `status` e
  `userPermissionPreset`. Clientes continuam restritos ao próprio cadastro;
  `GET /api/v1/user/clients` é exclusivo de administradores.

### Produtos

- A consulta do catálogo é pública. Somente administradores podem criar,
  editar ou excluir produtos em `/api/v1/products`.
- O cadastro exige `name`, `priceCents` e `quantity`. O status padrão é `ACTIVE`.
- O preço é um inteiro positivo em centavos: `5990` representa R$ 59,90.
- O estoque inicial deve ser um inteiro positivo. Na edição, pode ser zero;
  valores negativos são rejeitados. A edição é parcial e não aceita valores nulos.
- A listagem aceita `search` por nome e `status`, sem paginação. Sem filtro de
  status, retorna produtos ativos e inativos, ordenados por nome.
- A exclusão é física. Produtos vinculados a pedidos não podem ser excluídos;
  a tentativa retorna `409` para preservar o histórico.

### Pedidos e estoque

- Usuários autenticados, clientes ou administradores, criam pedidos para si
  mesmos em `POST /api/v1/orders`.
- O pedido deve conter pelo menos um item, sem produtos repetidos e com
  quantidades inteiras positivas:

```json
{
  "items": [{ "productId": "id-do-produto", "quantity": 2 }]
}
```

- Os produtos precisam existir, estar ativos e ter estoque suficiente na criação.
  Preços, proprietário e status são definidos pela API.
- Nome e preço de cada produto são registrados no pedido. Alterações posteriores
  no catálogo não modificam esse histórico.
- O total é calculado em centavos, sem frete, descontos ou impostos. Quantidade
  de cada item e total devem ser positivos e não ultrapassar `2147483647`.
- O pedido nasce como `PENDING`. Pedido e itens são gravados juntos;
  uma falha impede a gravação parcial.
- O estoque é validado na criação, sem reserva, e baixado somente na confirmação
  do pagamento. Se o saldo tiver diminuído, ele fica no mínimo em zero, e o
  pagamento é aprovado normalmente. Webhooks repetidos não repetem a baixa.
- Clientes consultam somente os próprios pedidos; administradores consultam todos.
  A listagem aceita `page`, `perPage`, `status` e `userId`. Clientes não podem
  filtrar pedidos de outro usuário.
- Cada criação gera um novo pedido. Se o checkout falhar, reutilize o ID salvo
  para tentar o pagamento novamente, evitando criar outro pedido.

As listagens paginadas de usuários e pedidos retornam `{ data, meta }`.
A página inicial é `1`, o tamanho padrão é `10` e o máximo é `100` registros.

### Pagamentos

- Após salvar o pedido, a API tenta criar uma Checkout Session do Stripe para
  pagamento único por cartão em BRL, usando os valores históricos do pedido.
- Se o Stripe estiver indisponível ou não configurado, a criação ainda retorna
  `201`, com o pedido salvo, `checkout: null` e
  `checkoutError: "CHECKOUT_UNAVAILABLE"`.
- Para tentar novamente, envie `POST /api/v1/orders/:id/checkout`, sem corpo,
  com o token do proprietário ou de um administrador. A resposta contém
  `paymentId`, `sessionId`, `url` e `expiresAt`.
- Sessões abertas são reutilizadas; sua duração inicial é de 24 horas. Uma sessão
  expirada permite nova tentativa. Sessões concluídas aguardam o webhook.
- Tentativas de resultado incerto são reconciliadas com o Stripe para evitar
  sessões duplicadas. Há no máximo uma tentativa pendente e uma paga por pedido.
- Somente um webhook assinado, com sessão, referências, valor e moeda corretos,
  confirma o pagamento. Pagamento e pedido passam a `PAID`, junto com a baixa
  de estoque, em uma única transação.
- Eventos duplicados são idempotentes. Expiração mantém o pedido pendente e não
  altera o estoque. Retornar à URL de sucesso ou cancelamento não muda o pedido.

Esta versão não oferece edição, exclusão ou cancelamento de pedidos, reembolsos,
frete, cupons ou assinaturas. Os estados `CANCELED` e `REFUNDED` existem no modelo,
mas não possuem operações públicas.

## Execução passo a passo

É necessário ter Docker e Docker Compose v2 instalados. Execute os comandos
abaixo na raiz do projeto.

### 1. Criar e configurar o `.env` manualmente

```bash
cp .env.example .env
```

Se o `.env` já existir, edite-o sem substituir suas configurações.

- Preencha `JWT_SECRET`, que vem vazio no arquivo de exemplo. Esse valor é
  obrigatório e deve ser definido manualmente.
- Confira `PORT` e `JWT_EXPIRES_IN`; os valores de exemplo são `3000` e `3600`.
- As configurações Stripe são opcionais para iniciar o sistema.
- No Docker, a API usa o PostgreSQL do próprio Compose. `DATABASE_URL` do `.env`
  é usada pelos comandos executados diretamente na máquina.

Nenhum valor de configuração é gerado automaticamente. Sem um `JWT_SECRET`
preenchido, o Compose interrompe a inicialização.

### 2. Construir e iniciar os serviços

Após salvar o `.env`, execute:

```bash
docker compose up --build
```

O comando prepara o banco e a aplicação automaticamente:

- Constrói a imagem, instala dependências, gera o client e compila a API.
- Inicia o PostgreSQL e aguarda sua disponibilidade.
- Aplica as migrations e cadastra o administrador e os produtos iniciais,
  preservando cadastros existentes.
- Inicia a API compilada e verifica se o servidor HTTP está respondendo.

Aguarde a API ficar disponível em [http://localhost:3000/docs](http://localhost:3000/docs).
Para executar em segundo plano e aguardar a inicialização:

```bash
docker compose up --build -d --wait
```

Para consultar os logs ou parar os serviços:

```bash
docker compose logs -f api
docker compose stop api database
```

O banco é preservado no volume `postgres_db_volume`. Reiniciar ou recriar os
containers não redefine a senha do admin. O segredo JWT é o valor configurado
manualmente no `.env`. Falhas em migrations ou seed interrompem a inicialização
da API.

O Compose executa a versão compilada do código. Após alterações, rode novamente
`docker compose up --build`. Para desenvolver com recarga automática, use a
alternativa com Node.js local abaixo.

### 3. Acessar a documentação e autenticar

- API: [http://localhost:3000](http://localhost:3000).
- Swagger: [http://localhost:3000/docs](http://localhost:3000/docs).
- OpenAPI: [http://localhost:3000/docs-json](http://localhost:3000/docs-json).

O administrador inicial é **admin@email.com**, com senha **admin123**.
Novas execuções preservam o cadastro e a senha existentes. Altere a senha após
o primeiro acesso.

O seed também cadastra cinco produtos ativos:

| Produto         | Preço     | Estoque inicial |
| --------------- | --------- | --------------- |
| Camiseta básica | R$ 59,90  | 50              |
| Calça jeans     | R$ 149,90 | 30              |
| Tênis casual    | R$ 199,90 | 20              |
| Mochila         | R$ 129,90 | 25              |
| Boné            | R$ 39,90  | 40              |

Novas execuções não duplicam os produtos nem redefinem nomes, preços, status ou
estoque dos registros existentes. O seed roda automaticamente no Compose ou,
manualmente, com `npm run seed` (`docker compose exec api npm run seed` no Docker).

```bash
curl -X POST http://localhost:3000/api/v1/auth \
  -H 'Content-Type: application/json' \
  -d '{"email":"admin@email.com","password":"admin123"}'
```

Copie o `authToken` retornado para o botão **Authorize** do Swagger.

### Variáveis de ambiente

Configure os valores manualmente no `.env`. Stripe é opcional; `JWT_SECRET`
é obrigatório para iniciar a API.

| Variável                | Configuração                                                                                   |
| ----------------------- | ---------------------------------------------------------------------------------------------- |
| `PORT`                  | Porta da API; padrão `3000`                                                                    |
| `DATABASE_PORT`         | Porta do PostgreSQL publicada na máquina; padrão `5432`                                        |
| `TEST_DATABASE_PORT`    | Porta do banco de testes na máquina; padrão `5433`                                             |
| `DATABASE_URL`          | Conexão para execução local com Node; no Compose, a API usa o banco `database` automaticamente |
| `JWT_SECRET`            | Segredo obrigatório, configurado manualmente no `.env`                                         |
| `JWT_EXPIRES_IN`        | Validade do token em segundos; padrão `3600`, inteiro positivo                                 |
| `SEED_ADMIN`            | `true` por padrão no Compose; use `false` para desabilitar o seed automático                   |
| `STRIPE_SECRET_KEY`     | Chave privada de teste para habilitar pagamentos                                               |
| `STRIPE_WEBHOOK_SECRET` | Segredo fornecido pelo listener ou endpoint Stripe                                             |
| `STRIPE_SUCCESS_URL`    | URL HTTP/HTTPS de retorno após o checkout                                                      |
| `STRIPE_CANCEL_URL`     | URL HTTP/HTTPS de retorno ao sair do checkout                                                  |

Após alterar `.env`, recrie a API para carregar as novas variáveis:

```bash
docker compose up -d --force-recreate api
```

Stripe é opcional para iniciar a aplicação e criar pedidos.

### Alternativa: API na máquina

Instale Node.js e npm; a imagem do projeto usa Node.js `26.12.0`.
Crie `.env`, configure `DATABASE_URL` para `localhost:5432` e defina um
`JWT_SECRET` próprio manualmente. Depois execute:

```bash
npm ci
docker compose up -d --wait database
npm run prisma:generate
npm run migrate
npm run seed
npm run start:dev
```

Se a API do Docker já estiver usando a porta `3000`, pare-a com
`docker compose stop api`. Se alterar `DATABASE_PORT`, ajuste também a porta em
`DATABASE_URL` para os comandos executados na máquina.

### Habilitar pagamentos com Stripe (opcional)

Configure uma chave de teste e as duas URLs de retorno no `.env`:

```dotenv
STRIPE_SECRET_KEY="sk_test_..."
STRIPE_SUCCESS_URL="http://localhost:5173/payment/success?session_id={CHECKOUT_SESSION_ID}"
STRIPE_CANCEL_URL="http://localhost:5173/payment/cancel"
```

As URLs precisam apontar para páginas da sua integração; esta API não fornece
front-end. Ambas são obrigatórias para criar novas sessões de checkout.

Com a API no Docker, inicie o encaminhamento dos eventos:

```bash
docker compose --profile stripe up -d stripe-webhook
docker compose logs -f stripe-webhook
```

Copie o segredo `whsec_...` exibido nos logs para `STRIPE_WEBHOOK_SECRET` no `.env`
e recrie a API:

```bash
docker compose up -d --force-recreate api
```

Se a API estiver na máquina, use a Stripe CLI instalada localmente:

```bash
stripe listen --events checkout.session.completed,checkout.session.expired --forward-to localhost:3000/api/v1/payments/stripe/webhook
```

Copie o segredo informado pela CLI para `.env` e reinicie a API.
O webhook é `POST /api/v1/payments/stripe/webhook`; ele exige `Stripe-Signature`,
sem JWT. Cadastre os eventos `checkout.session.completed` e
`checkout.session.expired` ao configurar um endpoint no Stripe.

Para conferir o fluxo, crie um produto, crie um pedido, abra a `url` do checkout
e conclua o pagamento em modo de teste. Após o webhook, o pedido deve estar
`PAID` e o estoque deve refletir a quantidade comprada.

## Testes e compilação

Com as dependências instaladas e o client gerado:

```bash
npm test
npm run lint
npm run build
```

Para os e2e com PostgreSQL real:

```bash
cp .env.test.example .env.test
npm run test:db:up
npm run test:e2e
npm run test:db:down
```

O `.env.test` usa `TEST_DATABASE_URL`, com banco terminado em `_test`, separado
do desenvolvimento na porta `5433`. Se alterar `TEST_DATABASE_PORT`, ajuste
também a conexão de `.env.test`. Chamadas remotas ao Stripe são substituídas
nos testes, sem cobranças externas.

Com a API no Docker, use `docker compose exec api` antes dos comandos de testes
e lint. O build da imagem já compila a aplicação. Para executar os e2e sem
instalar Node.js na máquina, inicie o banco de testes e rode a suíte no container:

```bash
docker compose --profile test up -d --wait database-test
docker compose exec -e TEST_DATABASE_URL=postgresql://root:123456@database-test:5432/webstore_test api npm run test:e2e
docker compose --profile test rm -sf database-test
```

Para executar o código compilado, configure o banco e as variáveis do destino:

```bash
npm ci
npm run prisma:generate
npm run build
npm run migrate
npm run start:prod
```
