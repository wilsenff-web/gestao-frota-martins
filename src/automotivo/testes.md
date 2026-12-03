# Orçamentos Automotivos — validação da versão candidata 2026.12.03.55

A base de publicação é a versão 2026.12.02.54. A versão candidata separa a interface administrativa, as tabelas de orçamentos e a migração de catálogo. O catálogo contém 510 nomes distribuídos em 16 categorias. O preço é fixo por serviço e a carga inicial oferece 82 sugestões com faixas editoriais publicadas e preserva preços já cadastrados. A configuração de preço usa o valor aprovado pela oficina ou uma referência documentada, com data, região e fonte.

## Resultados no ambiente isolado

| Validação | Resultado |
| --- | --- |
| Migrações, catálogo e políticas de acesso | Aplicadas em PostgreSQL/PGlite com tabelas simuladas para a frota. Administrador permitido. Motorista e acesso anônimo bloqueados. |
| Clientes, veículos e orçamentos | Cadastro, vínculos, numeração, subtotal, desconto percentual e bloqueio de desconto inválido passaram. |
| Preço fixo e reajustes | Preço da oficina, reajuste por categoria e restauração passaram. Histórico mantém o valor original salvo. |
| Ordem de serviço | Aprovação obrigatória, cópia dos itens, sequência de estados e bloqueio de conversão duplicada passaram. |
| Manutenção | Registro permitido após conclusão para veículo da frota. Despesa e KM registrados. Duplicidade e veículo de terceiro bloqueados. |
| PDF e WhatsApp | PDF de orçamento e de ordem aberto pelo leitor de testes. No Chromium, prévia e download funcionaram. A mensagem preservou acentos, formatação, emojis e quebras de linha no link. |
| Interface | Chromium em 1200 e 390 px com navegação administrativa, busca, preço automático de R$ 100 em dados de teste e edição na proposta. Portal do motorista sem módulo. |

Execução, com PGlite 0.6.1, pdf-lib 1.17.1 e Playwright Core 1.58.2 instalados em um diretório separado e apontado por `NODE_PATH`:

```sh
node tests/automotivo/isolado.mjs
FROTA_CHROMIUM=/caminho/para/chromium node tests/automotivo/navegador.mjs
```

## Pendências para publicar

- Confirmar backup restaurável do Supabase, incluindo os arquivos armazenados separadamente.
- Aplicar as migrações em homologação com o mesmo esquema e regras da frota oficial. Repetir o teste de manutenção com os gatilhos oficiais e verificar viagens, metas, pagamentos, pendências e dashboards.
- Testar instalação e atualização do PWA, tema claro/escuro e envio/compartilhamento no Android e no iPhone. A versão do service worker está alinhada com os três pontos de entrada.
- Os 428 itens sem faixa correspondente ficam sob consulta. Nenhum valor fictício de teste foi carregado como referência.
- Completar exibição de histórico detalhado de alterações e lista de serviços mais utilizados.
