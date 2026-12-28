# Confamily · eventos, financeiro e chat da família

Frontend em HTML, CSS e JavaScript puro; API em Node.js + Express; banco MySQL.

## Requisitos
- Node.js 18 ou superior
- MySQL 8

## Instalação
1. Crie o banco e um usuário (no console do MySQL, como root), escolhendo sua própria senha:
   ```sql
   CREATE DATABASE confamily CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
   CREATE USER 'confamily'@'localhost' IDENTIFIED BY 'SUA_SENHA';
   GRANT ALL PRIVILEGES ON confamily.* TO 'confamily'@'localhost';
   ```
2. Na raiz do projeto, copie `.env.example` para `.env` e coloque a senha em `DB_PASSWORD`.
3. Rode:
   ```bash
   cd backend
   npm install
   npm run migrate              # cria as tabelas
   npm run criar-organizador    # primeiro acesso
   npm start
   ```
4. Abra http://localhost:3000

`database/schema.sql` é a alternativa manual ao `npm run migrate` (use um ou outro, em banco vazio).
`npm test` confere as divisões de parcelas, datas e valores.

## Primeiro uso
1. **Família › Participantes**: cadastre os familiares, vincule dependentes e gere os acessos.
2. **Eventos**: crie o evento. Se exigir contribuição, toque em "Encaminhar para o financeiro do evento".
3. Na página do evento, adicione imagens (a primeira é a capa) e o cronograma.
4. **Cobranças** (escolhendo o evento), depois **Pagamentos** e **Despesas**.

## Regras implementadas
- Login por e-mail para todos os perfis; participante não acessa nada financeiro.
- Valor definido na cobrança, ajustável por pessoa. Parcelas mensais iguais, sobra na última.
- Pagamento parcial permitido; nunca acima do saldo. Sem multa nem juros.
- Sem responsável vinculado, a própria pessoa consta como responsável.
- Ao trocar o responsável, as parcelas em aberto passam ao novo; pagamentos antigos ficam com quem pagou.
- Pagamentos não são editados nem apagados: estorno do valor total, com motivo.
- Parcela com pagamento só pode ser cancelada após o estorno. Despesa errada pode ser editada (com motivo) ou cancelada.
- No relatório por responsável, o valor pago de uma parcela transferida aparece com o responsável atual.
- No gráfico mensal, pagamento estornado deixa de contar no mês original.

## Segurança
Senhas com bcrypt; sessão no banco com cookie HttpOnly e SameSite=Strict; permissões conferidas no backend;
consultas parametrizadas; histórico na tabela `auditoria` (ainda sem tela).

## Para publicar na internet (não coberto nesta etapa)
Use HTTPS e `NODE_ENV=production`, faça backup do MySQL e, se houver proxy na frente, configure
`TRUST_PROXY=1` no `.env` (sem isso o limite de tentativas de login vale para todos juntos).

## Estrutura
`backend/src` (rotas → controllers → services), `frontend` (páginas, css, js), `database` (migrations).
Não há pasta `models`: sem ORM, as consultas ficam junto das regras nos services.

## Atualizando da versão anterior
1. Faça backup do banco (ajuste a versão no caminho, se preciso):
   `"C:\Program Files\MySQL\MySQL Server 8.0\bin\mysqldump.exe" -u root -p confamily -r backup-confamily.sql`
2. Pare o sistema (`Ctrl+C`) e extraia o zip por cima da pasta antiga (o `.env` é preservado).
3. Em `backend`: `npm run migrate` (aplica o que faltar, inclusive `003_eventos_chat.sql`) e `npm start`.
4. Cobranças antigas aparecem como "Sem evento": em **Cobranças**, use "Vincular a evento".

## Fotos da tela inicial (opcional)
Coloque as imagens em `frontend/assets/images` e edite `inicio.json`, por exemplo:
`{ "fundo": "fundo.jpg", "carrossel": ["foto1.jpg", "foto2.jpg"] }`
As imagens dessa pasta ficam acessíveis sem login.

## Edições e PDF
- Editar despesa, parcela ou cobrança exige motivo e fica no histórico. Pagamentos só por estorno.
- O número de parcelas de uma cobrança já criada não pode ser alterado.
- Os PDFs são gerados em `backend/src/services/pdf.js`, sem bibliotecas externas.

## Eventos
- Encerramento automático: depois da data final (no horário de check-out; sem check-out, ao virar o dia),
  no fuso de `APP_TIMEZONE`. O servidor confere a cada minuto. Nada financeiro é alterado.
- Parcelas vencem no máximo até 5 dias antes do início. Passado esse dia, não se criam cobranças no evento.
- Evento com registro financeiro não pode ser excluído, apenas finalizado.

## Chat e arquivos
- Tempo real por Server-Sent Events (recurso do navegador). Funciona com **um** processo do servidor.
- Arquivos ficam em `backend/uploads` (mude com `UPLOAD_DIR` no `.env`). **Inclua essa pasta no backup.**
- Limites: foto 8 MB, áudio 10 MB, vídeo 50 MB. Documentos (PDF etc.) não são aceitos.
- Gravar áudio pelo microfone exige `https://` ou `http://localhost`. Pelo IP da rede local em `http`, o
  navegador bloqueia o microfone; texto e envio de arquivos continuam funcionando.
- Em hospedagem com proxy, confira o limite de tamanho de envio e se conexões longas são permitidas.
