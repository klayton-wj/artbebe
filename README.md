# Art Bebê — loja, painel do dono e central de pedidos

Loja da Art Bebê (varejo com CPF, atacado com CNPJ), painel do dono com IA e Central de Pedidos para a equipe.
Código no GitHub, banco no Supabase, site publicado pelo GitHub Actions. Nada para instalar no computador.

> Visão técnica e regras para a IA: [`CLAUDE.md`](CLAUDE.md).

## Quem acessa o quê

| Quem | Onde entra | O que vê |
|---|---|---|
| Cliente (CPF) | `/minha-conta/` | Dados, endereços, pedidos |
| Revendedor (CNPJ) | `/minha-conta/` | Igual ao cliente + preço de atacado depois de aprovado |
| **Dono** (ADMIN) | `/painel/` | Tudo: produtos com IA, banners, cupons, revendedores, equipe, integrações, configurações + Central de Pedidos |
| **Atendimento** | `/pedidos/` | Central de Pedidos, pedido manual, cancelar |
| **Produção** | `/pedidos/` | Central de Pedidos (fila, etiquetas, envio). Sem preços de custo nem configurações |

---

## 1. Banco de dados (Supabase → SQL Editor)

Rode cada arquivo **uma vez**, nesta ordem (copiar tudo → colar → **Run** → "Success"):

1. `supabase/migrations/20261209000100_core.sql`
2. `supabase/migrations/20261209000200_marketplaces.sql`
3. `supabase/migrations/20261209000300_lucro_recompra.sql`
4. `supabase/migrations/20261209000400_grants.sql` — sem ela o login fica carregando
5. `supabase/migrations/20261209000500_vitrine.sql` — banners
6. `supabase/migrations/20261209000600_saas_painel.sql` — painel, central de pedidos, etiquetas
7. `supabase/seed.sql` — só na primeira vez (cria categorias e configurações)
8. `supabase/catalogo_artbebe.sql` — **os 6 produtos reais da loja**, fotos e banners
9. `supabase/migrations/20261210000800_canal_magalu.sql` — canal Magalu (rode sozinho, antes do 10)
10. `supabase/migrations/20261210000900_loja_saas_completo.sql` — prioridade, avisos, lista de chá, avaliações,
    financeiro, clientes, NF-e, histórico
11. `supabase/migrations/20261210001000_segredos_agendamentos.sql` — segredos no Vault e envio automático de avisos
12. `supabase/migrations/20261210001100_custo_item_privado.sql` — esconde o custo das peças dos clientes
13. `supabase/migrations/20261210001200_estoque_motivos.sql` — motivos de entrada/saída (rode sozinho, antes do 14)
14. `supabase/migrations/20261210001300_erp_estoque.sql` — código de barras (EAN interno), fornecedores, entradas/saídas/inventário, NF de compra
15. `supabase/migrations/20261210001400_erp_financeiro_ia.sql` — contas bancárias, DRE, fluxo de caixa, buscas e visitas da loja, IA, conferência
16. `supabase/migrations/20261210001500_lucro_funcao_protegida.sql` — troca as views de lucro por função protegida (recomendação de segurança do Supabase)
17. `supabase/migrations/20261210001600_producao_sem_dados_clientes.sql` — Produção deixa de ver CPF, telefone e endereço dos clientes

Já rodou os primeiros numa versão anterior? Rode só os que faltam. (No projeto atual, 1 a 17 já estão aplicados.)
Se aparecer "already exists", aquele arquivo já tinha sido aplicado: pule para o próximo.

**Virar dono do painel** (troque pelo e-mail da sua conta no site):
```sql
update public.profiles set role = 'ADMIN' where email = 'seu@email.com';
```

## 2. Código no GitHub

Repositório → **Add file → Upload files** → arraste o conteúdo da pasta `artbebe` (inclusive `.github`)
→ **Commit changes**. Arquivos com o mesmo nome são substituídos. O site se publica sozinho em ~3 min
e se republica a cada 6 horas (para produtos novos ganharem página no Google).

Variáveis em **Settings → Secrets and variables → Actions → Variables**:
`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `NEXT_PUBLIC_WHATSAPP`.

Supabase → **Authentication → URL Configuration**: Site URL e Redirect URL `https://SEU-USUARIO.github.io/artbebe/**`.

## 3. IA grátis (Google Gemini) — preencher produtos, banners e cupons

1. Acesse **aistudio.google.com** → **Get API key** → **Create API key** → copie.
2. Supabase → **Edge Functions → Secrets** → **Add new secret**: `GEMINI_API_KEY` = a chave.
   (Opcional: `GEMINI_MODEL` para trocar o modelo; padrão `gemini-2.5-flash`.)
3. **Edge Functions → Deploy a new function → Via Editor** → nome **`ai-assistente`** →
   apague o exemplo, cole o conteúdo de `supabase/functions/ai-assistente/index.ts` → **Deploy**.
4. Teste: Painel → Produtos → Novo produto → envie uma foto → **Preencher com IA**.

> Plano gratuito: o Google pode usar o conteúdo enviado para melhorar os produtos dele. Por isso a IA recebe só
> fotos e dados de produto, nunca dados de clientes. Há limite de uso por minuto/dia; se estourar, espere e tente de novo.

## 4. Frete no carrinho e etiquetas (Melhor Envio)

1. Crie conta em **melhorenvio.com.br** (para testes existe **sandbox.melhorenvio.com.br**).
2. Em **Integrações → Permissões de acesso → Gerar novo token**, marque as permissões de cotação, carrinho,
   compra, geração e impressão de etiquetas. Copie o token.
3. Supabase → **Edge Functions → Secrets**:

   | Segredo | Valor |
   |---|---|
   | `MELHOR_ENVIO_TOKEN` | o token |
   | `MELHOR_ENVIO_CEP_ORIGEM` | CEP da fábrica, só números |
   | `MELHOR_ENVIO_EMAIL` | e-mail de contato da loja |
   | `MELHOR_ENVIO_REMETENTE` | `{"name":"Art Bebê","phone":"11963248173","email":"...","company_document":"35248741000170","address":"Rua ...","number":"...","complement":"","district":"...","city":"São Paulo","state_abbr":"SP","postal_code":"..."}` |
   | `MELHOR_ENVIO_SANDBOX` | `true` enquanto testa; apague para valer |

4. Publique **`frete`** (desmarque **Verify JWT**: o carrinho calcula sem login) e **`etiqueta`** (Verify JWT ligado),
   colando os arquivos de `supabase/functions/`.
5. Teste: carrinho → CEP → aparecem as transportadoras. Central de Pedidos → pedido → **Ver fretes e gerar etiqueta**.
   A etiqueta é paga com o saldo da carteira do Melhor Envio.

## 4b. Chaves das integrações (tudo já está pronto, só falta a conta)

As chaves ficam em **Supabase → Edge Functions → Secrets** (nunca no código, nunca no chat).
O **Painel → Integrações** mostra o que já está conectado e o passo a passo de cada uma.

| Integração | Secrets | Depois |
|---|---|---|
| Mercado Pago (Pix, cartão, boleto) | `MP_ACCESS_TOKEN`, `SITE_URL`, `MP_WEBHOOK_SECRET` | Webhook do MP → função `mp-webhook`. Ligar "Pagamento online" em Configurações |
| E-mails automáticos (Resend) | `RESEND_API_KEY`, `EMAIL_FROM` | Ligar "Avisos por e-mail" |
| WhatsApp oficial (Meta) | `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_ID` | Criar os 7 modelos: `pedido_recebido`, `pagamento_aprovado`, `pedido_pronto`, `pedido_enviado`, `avaliar`, `carrinho_abandonado`, `revenda_aprovada` |
| Nota fiscal (Focus NFe) | `FOCUS_NFE_TOKEN`, `FOCUS_NFE_CNPJ`, `FOCUS_NFE_AMBIENTE` (`homologacao`/`producao`); opcionais `NFE_CSOSN`, `NFE_UF_EMITENTE`, `NFE_NATUREZA` | Conferir NCM e CSOSN com o contador; ligar NF-e em Configurações |
| Marketplaces (Bling, Tiny ou Make) | — (segredo já gerado no Vault) | Painel → Integrações → "Mercado Livre, Shopee e Magalu" mostra o endereço e o segredo para o integrador |
| IA grátis (análise e assistente) | `GEMINI_API_KEY` e, de reserva, `GROQ_API_KEY` e `OPENROUTER_API_KEY` (opcionais: `GEMINI_MODEL`, `GROQ_MODEL`, `OPENROUTER_MODEL`) | Se uma estiver no limite do plano grátis, o sistema usa a próxima. A IA recebe só números por produto, nunca dados de clientes |
| Google Analytics / Pixel da Meta | — | IDs em Configurações; só ligam depois do aceite de cookies |
| Google Shopping / catálogo do Instagram | — | Cadastrar o feed `https://SEU-DOMINIO/feeds/google.xml` no Merchant Center e no Commerce Manager |

Funções publicadas: `pagamento`, `mp-webhook`, `notificar`, `nfe`, `pedido-externo`, `integracoes`, `ia-analise`, `frete`, `etiqueta`, `ai-assistente`.

## 5. Equipe

A pessoa cria conta no site (como cliente) → **Painel → Equipe e acessos** → e-mail + tipo de acesso.

## 6. Google (SEO)

- Cada produto tem página própria com título, descrição, foto de compartilhamento e dados estruturados.
- `sitemap.xml` e `robots.txt` são gerados sozinhos.
- Com domínio próprio: **search.google.com/search-console** → adicionar o domínio → enviar `https://SEU-DOMINIO/sitemap.xml`.

---

## O que já funciona

- **Loja**: banners, prateleiras, busca, página de produto com avaliações, carrinho com preço do banco, barra do
  atacado, cupom, frete por endereço, retirada na fábrica, confirmação do bordado e fechamento do pedido.
  Sem Mercado Pago configurado, o pedido fica "aguardando pagamento" e o cliente combina pelo WhatsApp.
- **Lista de chá de bebê** (`/listas/` para montar, `/lista/?l=...` para os convidados): mostra o que já foi presenteado.
- **Minha conta**: pedidos com andamento, rastreio e nota fiscal, avaliação depois da entrega, endereços.
- **LGPD**: aviso de cookies (Analytics e Pixel só depois do aceite), `/privacidade/` e `/trocas/`.
- **Sistema de gestão** (`/painel/`, menu por módulo; Atendimento e Produção veem só o que é deles):
  - **Visão geral**: vendas do dia e do mês, o que fazer hoje, gráfico de 30 dias, mais vendidos, últimos pedidos.
  - **Estoque**: posição com valor, giro e "dá para quantos dias", kardex por item, local na prateleira, fornecedores,
    ficha técnica, etiquetas com código de barras + QR (A4 3×8 ou térmica 50×30). EAN interno gerado sozinho
    (prefixo 20); quando tiver o EAN da GS1, troque em Estoque → Etiquetas.
  - **Entradas e NF**: entrada por XML da NF-e (cadastra fornecedor, reconhece itens, custo real com IPI e frete,
    custo médio, parcelas no contas a pagar), entrada manual, saída (perda, consumo, amostra), inventário por contagem;
    tudo com número de documento e cancelamento que desfaz o movimento.
  - **Leitor de código**: câmera do celular, leitor USB/Bluetooth ou digitado, em qualquer tela ("Ler código").
  - **Financeiro**: resumo com 12 meses, DRE explicada, fluxo de caixa previsto, contas bancárias; contas a pagar
    e receber com contas repetidas, baixa em lote e planilha.
  - **Análise com IA**: diagnóstico de cada produto (curva ABC, crescendo, caindo, visto e não vende...), buscas da
    loja sem resultado e relatório da IA com o que fazer.
  - **Catálogo de revenda** em A4 com a cara da loja: como funciona, "você paga / sugestão de venda / você ganha", QR.
  - Produtos, banners, cupons, revendedores, clientes, avaliações, avisos, equipe, integrações, configurações e histórico.
- **Pedidos**: abas por canal (Site, Atacado, Mercado Livre, Shopee, Magalu, WhatsApp), situação, filtros, ordem por
  data, prazo, entrega, prioridade e valor; cartões ou tabela; seleção em lote (situação, prioridade, lista de
  separação, impressão de pedidos); conferência da embalagem lendo os códigos; histórico do pedido; NF-e.

## Antes de vender de verdade

- **Produção fora do GitHub Pages** (os termos do Pages não permitem loja): Cloudflare Pages ligado ao mesmo
  repositório, build `npm run build`, saída `out`, mesmas variáveis. Depois aponte o domínio e atualize as URLs no Supabase.
- **E-mails de login**: SMTP próprio (pode ser o mesmo Resend) em Authentication → Emails.
- **Senhas vazadas**: ligar em Authentication → Policies → "Leaked password protection" (plano Pro).
- **Supabase Pro** quando houver pedidos reais (backups diários, projeto não pausa).
- **Fotos**: os produtos importados usam fotos hospedadas na Nuvemshop. Antes de cancelar a loja antiga,
  envie as fotos pelo Painel → Produtos (passam a ficar no Supabase).
- Revisar com o contador/advogado os textos de **/termos**, **/privacidade** e **/trocas**.

## Teste de carga e de permissões
A função `teste-carga` simula, ao mesmo tempo, 10 donos usando todas as telas do sistema, 2 do atendimento, 2 da produção,
3 clientes e 2 visitantes tentando abrir o que não podem. As contas de teste (`carga-*@teste.artbebe.com.br`) têm senha
aleatória que nunca sai do Supabase e ficam BLOQUEADAS no fim; os rascunhos e contas criados no teste são apagados.
Para rodar de novo (SQL Editor), e ler o resultado uns 90 segundos depois:
```sql
select net.http_post(url := 'https://SEU-PROJETO.supabase.co/functions/v1/teste-carga',
  body := '{"duracao":60,"donos":10}'::jsonb,
  headers := jsonb_build_object('Content-Type','application/json','x-cron-secret', public.internal_secret('cron_secret')),
  timeout_milliseconds := 145000);
select content::jsonb - 'linhas' from net._http_response order by id desc limit 1;
```
Observação: a checagem "status das integrações" pode acusar "Rate limit" (limite do Supabase para uma função chamar
outra) e a de "dados de todos os clientes" acusa o próprio cadastro dos clientes 2 e 3; os dois não são vazamento.

## E-mail de confirmação com código (Gmail)
1. Na conta Google que vai enviar: ative a verificação em duas etapas e crie uma **senha de app** em myaccount.google.com/apppasswords.
2. Supabase → Authentication → Emails → **SMTP Settings**: ligar Custom SMTP; host `smtp.gmail.com`, porta `465`,
   usuário = o Gmail, senha = a senha de app, remetente = o mesmo Gmail, nome do remetente `Art Bebê`.
3. Authentication → Emails → Templates → **Confirm sign up**: assunto `Seu código da Art Bebê`; corpo = conteúdo de
   `supabase/templates/confirmacao.html`.
4. Authentication → Emails → Templates → **Reset password**: assunto `Código para criar sua senha nova`; corpo = conteúdo de
   `supabase/templates/recuperar-senha.html`.
5. Authentication → Sign In / Providers → Email: **Confirm email** ligado, **Email OTP Length** = 6.
6. Authentication → Rate Limits: envio de e-mails, por exemplo, 60 por hora (o Gmail aceita cerca de 500 por dia).
