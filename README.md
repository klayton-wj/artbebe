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

Já rodou os primeiros numa versão anterior? Rode só os que faltam (ex.: 4, 5, 6 e 8).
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

## 5. Equipe

A pessoa cria conta no site (como cliente) → **Painel → Equipe e acessos** → e-mail + tipo de acesso.

## 6. Google (SEO)

- Cada produto tem página própria com título, descrição, foto de compartilhamento e dados estruturados.
- `sitemap.xml` e `robots.txt` são gerados sozinhos.
- Com domínio próprio: **search.google.com/search-console** → adicionar o domínio → enviar `https://SEU-DOMINIO/sitemap.xml`.

---

## O que já funciona

- Loja: banner em tela cheia, categorias, vitrine, página de produto, busca, carrinho com frete, pedido pelo WhatsApp.
- Cadastro CPF/CNPJ, login, recuperação de senha, aprovação de revendedores, preço de atacado.
- Painel do dono: produtos com fotos e IA, banners com IA, cupons com sugestões da IA, equipe, configurações.
- Central de Pedidos: organizada por prazo de postagem (atrasados, hoje, amanhã) e por estado de destino; endereço
  para copiar, WhatsApp do cliente, nome bordado em destaque, etapas da produção, etiqueta, rastreio,
  pedido manual para vendas do WhatsApp, impressão da lista.

## Próximas etapas

1. **Pagamento no site** (Pix e cartão pelo Mercado Pago): pedido entra pago na Central sozinho.
2. **Mercado Livre** → **Shopee** → **Magazine Luiza**: pedidos na Central e estoque sincronizado (estrutura pronta no banco).
3. **Lucro real por canal** no painel (as contas já existem no banco).

## Antes de vender de verdade

- **Produção fora do GitHub Pages** (os termos do Pages não permitem loja): Cloudflare Pages ligado ao mesmo
  repositório, build `npm run build`, saída `out`, mesmas variáveis. Depois aponte o domínio e atualize as URLs no Supabase.
- **E-mails**: SMTP próprio (Resend, Brevo...) em Authentication → Emails.
- **Supabase Pro** quando houver pedidos reais (backups diários, projeto não pausa).
- **Fotos**: os produtos importados usam fotos hospedadas na Nuvemshop. Antes de cancelar a loja antiga,
  envie as fotos pelo Painel → Produtos (passam a ficar no Supabase).
- Textos de **/termos** e **/privacidade** (LGPD).
