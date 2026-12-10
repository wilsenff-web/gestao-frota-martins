# Gestão de Frota Martins

Sistema web com acesso individual para administrador e motoristas. Os dados continuam no mesmo projeto Supabase, protegidos por autenticação e políticas de acesso.

## Publicação

O GitHub Pages publica a pasta `/docs` da branch `main`. O `build.py` interrompe sem alterar arquivos quando detecta que `src/index.html` está atrás do shell administrativo e do PWA publicados. Até sincronizar a origem com os arquivos de publicação, atualize `/docs` de forma controlada; não execute o build antigo sobre o painel.

Endereço previsto: https://wilsenff-web.github.io/gestao-frota-martins/

O repositório contém somente o aplicativo estático, sem backups, registros de viagens, senhas ou chaves administrativas. A chave publishable é pública por definição; a autorização é feita no servidor.

Para testar o fechamento semanal sem acessar o Supabase, abra `Demonstracao-Fechamento-KM.html` ou clique em `Abrir-Demonstracao.bat`. A demonstração usa apenas dados fictícios no navegador.

A função frota-accounts deve aceitar as origens exatas do endereço anterior e de https://wilsenff-web.github.io antes da migração. Mantenha o endereço anterior durante a validação.
