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
7. Static export: **sem** Server Actions, route handlers, middleware/proxy, `cookies()`, ISR, `next/image` otimizado.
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
  linho `#ede3d6`. Títulos Fraunces (SOFT 100), texto Nunito. Pesponto tracejado (`stitch`) só em destaques.
- Mobile primeiro: botões com no mínimo 48px de altura, inputs com `inputMode` certo, máscaras BR.

## Mapa do repositório
```
supabase/migrations/   0001 core · 0002 marketplaces · 0003 lucro/recompra · 0004 grants · 0005 vitrine · 0006 painel/central/envios
supabase/seed.sql      categorias e configurações iniciais (produtos de exemplo, desativados pelo catálogo real)
supabase/catalogo_artbebe.sql  catálogo real (6 produtos da loja Nuvemshop) + banners
supabase/functions/    Edge Functions (Deno, arquivo único cada): ai-assistente (Gemini), frete e etiqueta (Melhor Envio)
src/app/               loja (/, produtos, produto/[slug], carrinho, revenda), conta (entrar, cadastro, minha-conta),
                       painel/ (só ADMIN) e pedidos/ (Central de Pedidos: ADMIN, ATENDIMENTO, PRODUCAO)
src/components/        ui/, auth/, layout/, home/, store/ (vitrine), painel/ (seções do painel)
src/lib/               supabase/client.ts, validators/documents.ts (CPF/CNPJ/CEP/telefone), brasil-api.ts
docs/ARQUITETURA.md    fluxos, modelo de dados e plano de sprints
.claude/skills/        regras de domínio: loja-atacado-varejo, fabrica-kits-producao
```

## Página inicial (Taste Skill)
- `/` NÃO é React: é `public/index.html`, gerado por `scripts/build-home.mjs` (roda antes do `next build`,
  lê o menor preço de cada categoria no Supabase). Edite o script, nunca o HTML gerado.
- Segue a skill `design-taste-frontend` (tasteskill 2.5): kit copiado SEM alteração em `public/assets/`,
  fontes em `public/fonts/`, fotos em `public/editorial/`. Deal: hero photo, nav-split, close-word, footer-dark,
  dark-band, botões arrow, cores da marca, Fraunces/Figtree, momentos word-highlight e picture-develops.
- Depois de mudar: `npm run build` e `node .claude/skills/design-taste-frontend/scripts/gate.mjs --start out/index.html --root out --kind product --new`,
  depois `gate.mjs out/index.html --root out` até `GATE: PASS`. Dispensas justificadas em `.taste-skill/waivers.json` (máx. 5).

## Comandos
`npm run dev` · `npm run build` (gera `out/`) · `npm test` (vitest) · `npm run typecheck`.
Banco: crie uma migration nova em `supabase/migrations/` e rode o conteúdo no SQL Editor do Supabase.

## Antes de entregar qualquer mudança
- `npm run typecheck && npm test && npm run build` sem erro.
- Migration nova: testada (local com `supabase db reset` ou num branch do Supabase) e com RLS + grants.
- Leia a skill do domínio antes de mexer em carrinho/checkout/atacado (`loja-atacado-varejo`) ou
  estoque/produção/lucro (`fabrica-kits-producao`).
