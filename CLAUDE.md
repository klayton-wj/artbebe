# Art Bebê — Site + Plataforma de Gestão (single-tenant)

Loja própria (varejo CPF + atacado/revenda CNPJ) e painel da fábrica da **Art Bebê**
(@artbebeenxoval), fabricante e atacadista de enxoval de bebê em São Paulo.
Sistema **exclusivo desta empresa**: não existe `tenant_id`, plano de assinatura nem subdomínio por cliente.

## Arquitetura em uma frase
Next.js exportado como **site estático** (sem servidor) + **Supabase** fazendo tudo que é sensível:
Postgres com RLS, funções SQL (`rpc`) para preço/estoque/pedido, Edge Functions para pagamento, frete e marketplaces.

```
Navegador (Next.js estático)
  ├─ supabase-js (chave anon pública) ──► PostgREST + RLS ──► Postgres
  │                                         └─ RPC: quote_cart, place_order, check_document...
  └─ Edge Functions (Deno) ◄── webhooks Mercado Pago / Mercado Livre / Shopee
         └─ service_role: confirm_order_payment, import_marketplace_order, shipping_quotes
```

- **Hospedagem**: GitHub (código + Actions). GitHub Pages = homologação/demo (os termos do Pages
  proíbem e-commerce). Produção = Cloudflare Pages ligado ao mesmo repositório (grátis, uso comercial ok).
- **Banco**: Supabase. Free para desenvolver; Pro quando houver venda real (backups diários, sem pausa).
- Sem instalar nada no PC: o site sobe pelo workflow `.github/workflows/deploy-pages.yml`; as migrations são
  aplicadas no SQL Editor do Supabase, uma por vez, na ordem dos arquivos (ver README).

## Stack
Next.js 16 (App Router, `output: "export"`) · TypeScript · Tailwind CSS 4 · componentes próprios em
`src/components/ui` (estilo shadcn, sem CLI) · zod · lucide-react · Supabase (Postgres/Auth/Storage/Edge Functions/pg_cron)
· Mercado Pago (Pix/cartão) · Melhor Envio (frete) · APIs Mercado Livre e Shopee Open Platform.

## Regras que NÃO podem ser quebradas
1. **Preço, estoque, cupom e frete são calculados no banco.** O navegador manda só `variant_id`,
   quantidade e personalização. Nunca aceite preço vindo do cliente.
2. **Tudo com RLS ligado.** Tabela nova = `enable row level security` + policies na mesma migration.
3. **Funções internas** (`confirm_order_payment`, `import_marketplace_order`, `deduct_order_stock`...)
   têm `revoke execute ... from public, anon, authenticated` e só são chamadas por Edge Function com service_role.
   O Supabase dá EXECUTE para anon/authenticated por padrão: sempre revogue explicitamente.
4. **Preço de atacado** fica em `wholesale_prices` (RLS: só revendedor aprovado e equipe). Custos em
   `variant_costs`/`inventory_items` (só equipe). Não coloque custo ou preço de atacado em tabela pública.
5. **Dinheiro em centavos (int).** Documentos só com dígitos (CNPJ pode ter letras A-Z desde jul/2026).
6. **Migrations são imutáveis** depois de aplicadas em produção: mudança = nova migration.
7. Static export: **sem** Server Actions, route handlers dinâmicos, middleware/proxy, `cookies()`, ISR, `next/image` otimizado.
   Exceção: arquivos gerados no build com `export const dynamic = "force-static"` (`sitemap.ts`, `feeds/google.xml/route.ts`).
   Rotas dinâmicas precisam de `generateStaticParams` (build) ou query string (`/produto/?slug=`).

## Papéis e áreas
- `ADMIN` = dono: `/painel/` + `/pedidos/`. `ATENDIMENTO` e `PRODUCAO`: só `/pedidos/` (redirecionados pelo `RequireAuth roles`).
- A proteção real é o RLS/RPC: `admin_save_product`, `set_role_by_email` exigem ADMIN; `create_manual_order` ADMIN/ATENDIMENTO.
- IA (Gemini, plano grátis): só recebe dados de PRODUTO, nunca de clientes/pedidos.

## SEO
- `/produto/[slug]/` é gerado no build (`src/lib/catalog-build.ts` lê o Supabase na hora do build) com metadata,
  Open Graph e JSON-LD. Produto criado depois do build abre pela `not-found.tsx` (lê o banco no navegador) até o
  próximo build (workflow roda a cada 6 h). `sitemap.ts` e `robots.ts` são estáticos.

## Convenções
- Interface e mensagens de erro em **pt-BR**; código (tabelas, colunas, funções, variáveis) em **inglês**.
- Valores de status/enums em pt-BR MAIÚSCULO: `AGUARDANDO_PAGAMENTO`, `NA_FILA_BORDADO`, `ATACADO`...
- Erros do banco já saem em pt-BR (`raise exception 'Estoque insuficiente para: %'`): mostre direto ao usuário.
- Links internos com barra final (`/entrar/`) por causa do `trailingSlash: true`.
- Visual: azul-leite `#f6f9fc`, azul elefante `#9ccbeb`, tinta `#1f3354`, rosa algodão `#f4c7d3` (atacado),
  linho `#ede3d6`. Títulos Baloo 2, texto Nunito. Pesponto tracejado (`stitch`) só em destaques.
- Mobile primeiro: botões com no mínimo 48px de altura, inputs com `inputMode` certo, máscaras BR.

## Mapa do repositório
```
supabase/migrations/   0001 core · 0002 marketplaces · 0003 lucro/recompra · 0004 grants · 0005 vitrine · 0006 painel/central/envios
                       · 0008 canal Magalu · 0009 loja+SaaS completo (prioridade, avisos, lista de chá, avaliações, financeiro,
                       clientes, NF-e, histórico) · 0010 segredos no Vault + cron de avisos · 0011 custo do item só para equipe
supabase/seed.sql      categorias e configurações iniciais (produtos de exemplo, desativados pelo catálogo real)
supabase/catalogo_artbebe.sql  catálogo real (6 produtos da loja Nuvemshop) + banners
supabase/functions/    Edge Functions (Deno, arquivo único cada): ai-assistente (Gemini), frete e etiqueta (Melhor Envio),
                       pagamento + mp-webhook (Mercado Pago), notificar (Resend/WhatsApp), nfe (Focus NFe),
                       pedido-externo (Bling/Tiny/Make, segredo x-integration-secret), integracoes (status das chaves)
src/app/               loja (/, produtos, produto/[slug], carrinho = checkout, pedido/?n=, lista/?l=, listas/, trocas, privacidade),
                       conta (entrar, cadastro, minha-conta), feeds/google.xml,
                       painel/ (só ADMIN) e pedidos/ (Central de Pedidos: ADMIN, ATENDIMENTO, PRODUCAO)
src/components/        ui/, auth/, layout/ (consent = aviso de cookies), home/, store/ (vitrine, address-form, reviews, my-orders),
                       painel/ (secoes.tsx, produtos.tsx, gestao.tsx: estoque, produção, financeiro, clientes, avaliações,
                       avisos, histórico, catálogo PDF)
src/lib/               supabase/client.ts, validators/documents.ts (CPF/CNPJ/CEP/telefone), brasil-api.ts
docs/ARQUITETURA.md    fluxos, modelo de dados e plano de sprints
.claude/skills/        regras de domínio: loja-atacado-varejo, fabrica-kits-producao
```

## Página inicial (loja completa)
- `src/app/page.tsx`: faixa de avisos, cabeçalho com busca, menu de categorias, banners do painel (`hero-carousel`)
  + 2 atalhos (bordado, revenda), selos de confiança, categorias, prateleiras (`components/home/shelf.tsx`:
  queridinhos e abas por categoria), bordado com prévia, kits por tema, revenda, Instagram.
- Visual infantil e alegre: Baloo 2 (títulos) + Nunito (texto), cores do logo + rosa algodão, sol (amarelo) e menta,
  ondas entre faixas (`Wave`) e pesponto tracejado (`stitch-in`). Fotos da marca em `public/editorial/` (`lib/editorial.ts`).
- Não prometa o que o banco não diz: frete grátis só se `settings.free_shipping_min_cents` existir; parcelamento só
  depois do Mercado Pago configurado.
## Comandos
`npm run dev` · `npm run build` (gera `out/`) · `npm test` (vitest) · `npm run typecheck`.
Banco: crie uma migration nova em `supabase/migrations/` e rode o conteúdo no SQL Editor do Supabase.

## Antes de entregar qualquer mudança
- `npm run typecheck && npm test && npm run build` sem erro.
- Migration nova: testada (local com `supabase db reset` ou num branch do Supabase) e com RLS + grants.
- Leia a skill do domínio antes de mexer em carrinho/checkout/atacado (`loja-atacado-varejo`) ou
  estoque/produção/lucro (`fabrica-kits-producao`).

## Integrações "prontas, só falta a chave"
- Cada função responde `{configured:false}` ou 503 com a mensagem do segredo que falta; o site cai no WhatsApp.
- Não mostre na loja nada que dependa de chave desligada (parcelamento só com `payments_online_enabled`).
- Avisos: triggers enfileiram em `notification_queue`; o cron `enviar-avisos` chama `notificar` a cada 2 min.
- Ainda não implementados (não ofereça na interface): desconto no Pix e NF-e automática ao pagar
  (colunas `pix_discount_percent` e `nfe_auto_on_paid` existem, sem uso).
