# Art Bebê — site e painel

Loja da Art Bebê (varejo com CPF, atacado com CNPJ) + painel da fábrica.
Código no GitHub, banco no Supabase, site publicado pelo GitHub Actions. Nada para instalar no computador.

> Visão técnica completa e regras para a IA: [`CLAUDE.md`](CLAUDE.md).

---

## Como colocar no ar (passo a passo, só pelo navegador)

Tempo estimado: 40 minutos. Você vai precisar de um e-mail e de uma conta no GitHub.

### Parte 1 — Banco de dados (Supabase)

1. Acesse **supabase.com** → **Start your project** → entre com sua conta do GitHub.
2. **New project**:
   - Name: `artbebe`
   - Database Password: clique em **Generate a password** e **guarde essa senha** (num gerenciador de senhas).
   - Region: **South America (São Paulo)**.
   - Plano: Free.
   - Clique em **Create new project** e espere uns 2 minutos.
3. (Recomendado) Menu **Database → Extensions** → procure `pg_cron` → ligue. Isso cancela sozinho pedidos não pagos.
4. Menu **SQL Editor** → **New query**. Rode os arquivos **nesta ordem**, um de cada vez:
   1. `supabase/migrations/20261209000100_core.sql`
   2. `supabase/migrations/20261209000200_marketplaces.sql`
   3. `supabase/migrations/20261209000300_lucro_recompra.sql`
   4. `supabase/seed.sql` (produtos de exemplo, preços fictícios)

   Para cada um: abra o arquivo no GitHub (ou no seu computador), copie tudo, cole no editor, clique **Run**.
   Tem que aparecer **Success. No rows returned**. Se der erro, pare e anote a mensagem.
   **Não rode o mesmo arquivo duas vezes** (dá erro de "already exists").
5. Confira: menu **Table Editor** deve listar tabelas como `products`, `orders`, `profiles`.
6. Pegue as chaves: engrenagem **Project Settings → API Keys** (ou **Data API**):
   - **Project URL**: algo como `https://abcdxyz.supabase.co`
   - **Publishable key** (ou **anon public** na aba *Legacy API keys*)
   
   Essas duas são públicas, podem ir no site. **Nunca** use a `service_role`/`secret` no site.

### Parte 2 — Código no GitHub

7. Em **github.com** → **+** (canto superior direito) → **New repository**:
   - Repository name: `artbebe`
   - **Public** (o GitHub Pages grátis exige repositório público; não há senha no código, a segurança está no Supabase)
   - Não marque README nem .gitignore → **Create repository**.
8. Descompacte o `artbebe.zip` no seu computador (só extrair, não instala nada).
9. Na página do repositório vazio, clique no link **uploading an existing file**.
   Abra a pasta `artbebe` descompactada, **selecione tudo que está dentro dela** e arraste para a página.
   - Atenção às pastas que começam com ponto: **`.github`** e **`.claude`**. No Windows elas aparecem normal;
     no Mac aperte `Cmd + Shift + .` no Finder para mostrar.
   - Escreva "Primeira versão" em *Commit changes* → **Commit changes**.
10. Confira se existe o arquivo `.github/workflows/deploy-pages.yml` no repositório.
    Se não subiu: **Add file → Create new file**, nome `.github/workflows/deploy-pages.yml`,
    cole o conteúdo do arquivo do zip e salve.

### Parte 3 — Ligar a publicação

11. No repositório: **Settings → Pages** → em *Build and deployment*, **Source = GitHub Actions**.
12. **Settings → Secrets and variables → Actions** → aba **Variables** → **New repository variable**. Crie:

    | Name | Value |
    |---|---|
    | `NEXT_PUBLIC_SUPABASE_URL` | a Project URL do passo 6 |
    | `NEXT_PUBLIC_SUPABASE_ANON_KEY` | a Publishable/anon key do passo 6 |
    | `NEXT_PUBLIC_WHATSAPP` | `5511963248173` |

13. Aba **Actions** → clique em **Publicar site (GitHub Pages)** → **Run workflow** → **Run workflow**.
    Espere ficar com o ✓ verde (uns 2 a 3 minutos). Se ficar vermelho, clique nele e veja qual etapa falhou.
14. O endereço aparece no resumo da execução e em **Settings → Pages**:
    `https://SEU-USUARIO.github.io/artbebe/`

### Parte 4 — Ligar o login ao endereço do site

15. Volte ao Supabase → **Authentication → URL Configuration**:
    - **Site URL**: `https://SEU-USUARIO.github.io/artbebe/`
    - **Redirect URLs** → **Add URL**: `https://SEU-USUARIO.github.io/artbebe/**` → Save.

    Sem isso, os links de "confirmar e-mail" e "recuperar senha" levam para o lugar errado.

### Parte 5 — Criar o administrador e testar

16. Abra o site → **Criar cadastro → Comprar para mim** → faça seu cadastro com seu CPF e e-mail.
17. Abra o e-mail de confirmação e clique no link (olhe o spam).
18. No Supabase → **SQL Editor** → rode (trocando o e-mail):
    ```sql
    update public.profiles set role = 'ADMIN' where email = 'seu@email.com';
    ```
19. Entre no site com seu e-mail e senha → aparece o link **Painel**.
20. Teste o atacado: em outra janela anônima, faça um cadastro **Revender na minha loja** com um CNPJ válido
    (pode ser o de uma empresa sua). Ele aparece no **Painel → Revendedores → Aguardando** para você aprovar.

Pronto: a cada alteração enviada para a branch `main`, o site se publica sozinho de novo.

---

## Antes de vender de verdade

- **GitHub Pages é só para homologação**: os termos do GitHub não permitem loja virtual no Pages.
  Para produção use **Cloudflare Pages** (grátis, uso comercial permitido): *Workers & Pages → Create → Pages →
  Connect to Git* → escolha o repositório → Build command `npm run build`, Output `out`, e as mesmas variáveis
  do passo 12 (sem `NEXT_PUBLIC_BASE_PATH`). Depois aponte o domínio próprio (ex.: `artbebe.com.br`) e atualize
  o passo 15 com o domínio.
- **E-mails**: o envio padrão do Supabase serve para testes, com limite baixo por hora. Para clientes reais,
  configure um SMTP próprio em *Authentication → Emails → SMTP Settings* (Resend, Brevo etc.).
- **Supabase Pro** (US$ 25/mês) quando houver pedidos reais: backups diários e o projeto não pausa.
  No plano grátis, projeto sem atividade por 7 dias é pausado e não há backup.
- Troque `public/logo-artbebe.png` pelo logo original em alta (o atual foi recortado do Instagram).
- Preencha os textos de **/termos** e **/privacidade** (LGPD).

## Desenvolvimento

```bash
npm install
cp .env.example .env.local   # preencha URL e chave do Supabase
npm run dev                  # http://localhost:3000
npm test && npm run build    # o build gera a pasta out/
```
Ou abra o repositório num **GitHub Codespace** (botão *Code → Codespaces*) para programar no navegador.

## O que já existe (Sprint 1)

- Cadastro varejo (CPF) e atacado (CNPJ, inclusive alfanumérico) em 3 etapas, com busca de CEP e CNPJ.
- Login, recuperar e redefinir senha, minha conta.
- Painel com aprovação de revendedores.
- Banco completo: catálogo com kits, estoque por ficha técnica, pedidos com preço de atacado automático,
  fila de produção com prazo, marketplaces e lucro real por canal (telas nas próximas sprints).

Próximas: Sprint 2 catálogo + cadastro de produtos/estoque no painel · Sprint 3 carrinho, checkout Pix/cartão
(Mercado Pago), frete e fila de produção · Fase 2 Shopee/Mercado Livre · Fase 3 lucro real e QR de recompra.
