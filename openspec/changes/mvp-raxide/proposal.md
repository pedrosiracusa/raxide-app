# Proposal

## Why

Dividir os custos de um churrasco, pizza ou encontro entre amigos costuma virar dor de cabeça com planilhas ou contas manuais no WhatsApp, especialmente quando nem todos participam de todas as despesas ou quando mais de uma pessoa paga algo. O **Raxide** (`raxide.casa199.com.br`) resolve isso com um web app minimalista onde um único administrador cria o evento e a lista de pessoas, compartilha um link privado e cada amigo que quiser lança seus gastos para que o sistema calcule automaticamente o menor número de transferências no fechamento.

## What Changes

- Criação do web app **Raxide** do zero (greenfield), hospedado em `raxide.casa199.com.br` no free tier da Cloudflare (Workers + Static Assets + D1).
- Autenticação de administrador único via Google Identity Services (validação server-side de JWT e whitelist de e-mail).
- Gestão de eventos (criar, editar título/descrição, listar, encerrar/reabrir, apagar) e participantes (nome e chave Pix opcional) pelo administrador, gerando links com identificador longo não enumerável e meta tags Open Graph dinâmicas.
- Acesso dos participantes via link do evento sem necessidade de login, com seleção de identidade salva no navegador (`localStorage`), autocadastro em eventos abertos e cadastro único da própria chave Pix (inclusive em evento fechado).
- Lançamento de despesas em centavos inteiros com escolha de quem entra no rateio daquela despesa (suporte a exceções), com edição/exclusão restrita ao próprio pagador ou ao administrador enquanto o evento estiver aberto.
- Motor de fechamento de contas com algoritmo de menor número de transferências, suporte a chave Pix e marcação de transferências como "Pago", coberto por testes unitários rigorosos.

## Capabilities

### New Capabilities

- `admin-auth`: Autenticação do administrador único via Google Identity Services, validação de token e whitelist de e-mail no backend, e gerenciamento de sessão por cookie `HttpOnly`.
- `event-management`: Ciclo de vida de eventos (criação, listagem, travamento/reabertura, exclusão), geração de link privado de alta entropia e cadastro de participantes com chave Pix opcional.
- `expense-tracking`: Identificação de participante no evento via link e `localStorage`, registro de despesas com seleção de participantes incluídos no rateio (exceções) e controle de permissões de edição/exclusão.
- `settlement-calculation`: Cálculo exato de saldos em centavos, algoritmo de minimização de transferências ("quem paga quanto para quem") com testes unitários e registro de status "Pago".

### Modified Capabilities

## Impact

- Novo repositório com frontend React + Vite + TypeScript + Tailwind CSS, backend Hono em Cloudflare Workers, banco relacional Cloudflare D1 (SQLite) e suíte de testes unitários em Vitest.
- Integração com Google Identity Services (Client ID público no frontend e validação RS256 + `ADMIN_EMAIL` no Worker).
- Domínio `raxide.casa199.com.br` configurado no Cloudflare Workers.
