# Amplivo

Plataforma para vender assinaturas de criação e manutenção de sites: site público, área do cliente e painel administrativo.

React, TypeScript, Tailwind CSS, Supabase (Auth, Postgres com RLS, Storage, Edge Functions) e Mercado Pago.

## Rodar neste computador, sem nuvem

```bash
npm install
npm run local
```

Abra http://localhost:5173. **A primeira conta criada vira administradora**; as próximas são clientes.
Os dados ficam em `.local/`. Neste modo não há confirmação de e-mail, envio de mensagens nem pagamento online. Para simular um pagamento, crie a assinatura pelo painel e use "Registrar pagamento".

O servidor local (`scripts/local`) imita o Supabase só para desenvolvimento. Nunca use em produção.

## Publicar

### 1. Banco

Crie um projeto no Supabase e aplique, em ordem, os arquivos de `supabase/migrations` (SQL Editor ou `supabase db push`).

### 2. Funções

Publique as funções de `supabase/functions` (`supabase functions deploy`) e cadastre os segredos em Edge Functions > Secrets:

| Segredo | Para quê |
|---|---|
| `APP_URL` | Endereço do site, sem barra no final |
| `MP_ACCESS_TOKEN` | Access Token de produção do Mercado Pago |
| `MP_WEBHOOK_SECRET` | Assinatura secreta do webhook |
| `CRON_SECRET` | Texto longo e aleatório, protege o envio de mensagens e o monitor dos sites |
| `RESEND_API_KEY`, `EMAIL_FROM` | E-mails automáticos (resend.com, com domínio verificado) |
| `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_ID`, `WHATSAPP_TEMPLATE` | Opcional: API oficial da Meta, com um modelo aprovado de duas variáveis no corpo (título e mensagem) |

### 3. Mercado Pago

Em Suas integrações > Webhooks, use a URL `https://SEU-PROJETO.supabase.co/functions/v1/mp-webhook` e marque **Pagamentos** e **Planos e assinaturas**.
Teste antes com as credenciais e contas de teste do Mercado Pago.

### 4. Login

Em Authentication > URL Configuration, informe o endereço do site e adicione `https://SEU-SITE/**` aos redirecionamentos. Mantenha a confirmação de e-mail ligada e configure um SMTP próprio.

### 5. Site

Copie `.env.example` para `.env`, preencha, rode `npm run build` e publique a pasta `dist`. No Netlify, basta arrastar a pasta em https://app.netlify.com/drop (as rotas já estão em `public/_redirects`). Na Vercel, o `vercel.json` cuida das rotas.

Preencha também `VITE_SITE_URL` no `.env` com o endereço do site: sem ele, a imagem de compartilhamento não aparece no WhatsApp. Para refazer essa imagem: `npm run imagem -- "Nome" "#2b3fe0" "Frase" "#ff7a59"`.

As fotos dos modelos de demonstração, em `public/modelos`, são do Unsplash, que libera o uso comercial sem crédito obrigatório.

### 6. Administrador

Crie a sua conta pelo site, confirme o e-mail e rode uma vez no SQL Editor:

```sql
select private.promote_admin('voce@exemplo.com');
```

### 7. Agendamentos

As rotinas diárias (cobrança, relatórios, aviso de domínios) são criadas pelas migrations. Para as mensagens e o monitor dos sites, rode `supabase/agendar-mensagens.sql` com os seus valores.

### 8. Antes de vender

No painel: preços dos planos, WhatsApp, dados comerciais, termos de serviço e política de privacidade.

## Como funciona a cobrança

- O pagamento só é aprovado pela função `mp-webhook`, que valida a assinatura e consulta o Mercado Pago. Voltar da página de pagamento não ativa nada.
- **Cartão**: assinatura recorrente no Mercado Pago.
- **Pix**: uma fatura por período, gerada com antecedência, que o cliente paga pelo painel.
- Pagamento com valor menor que a fatura, ou em duplicidade, não é aplicado: gera um aviso para conferência.
- Mudanças em assinaturas no cartão passam pela função `manage-subscription`, que altera primeiro o Mercado Pago.

## Recursos de venda e atendimento

| Recurso | Onde | Como funciona |
|---|---|---|
| Pedido de orçamento | Interessados | O formulário do site cai na lista. Dá para responder pelo WhatsApp e cadastrar como cliente |
| Cupons | Cupons e indicação | Porcentagem ou valor, na primeira cobrança (só Pix) ou em todas. O link `/?cupom=CODIGO` já aplica |
| Indicação | Cupons e indicação | Desligada até você definir os valores. O crédito entra depois do primeiro pagamento do indicado |
| Serviços extras | Serviços extras | O cliente contrata e paga por Pix. A assinatura não muda |
| Prévia comentada | Dentro do projeto | Envie imagens das telas. O cliente marca o ponto e a equipe resolve |
| Tarefas | Dentro do projeto | Responsável e prazo. Só a equipe vê |
| Contrato | Configurações > Documentos | Com texto preenchido, ninguém assina sem aceitar. O texto aceito, a data e o IP ficam guardados |
| Limite de alterações | Planos | Vazio é sem limite. O contador zera no dia 1º |
| Resultados | Dentro do projeto | Cole o código de medição no site do cliente. Todo mês ele recebe um resumo |

## Testes

```bash
npm test           # permissões, cobrança e webhooks, com as migrations e funções reais
npm run test:e2e   # percurso completo no navegador (usa o Microsoft Edge)
```
