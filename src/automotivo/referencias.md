# Pesquisa preliminar de mão de obra automotiva

Consulta em 03/12/2026. A oficina pratica preço fixo por serviço. As referências de horas e tempos documentadas abaixo servem apenas para contextualizar a pesquisa inicial. O sistema usa apenas faixas publicadas por serviço como referência de preço.

| Fonte | Data | Região | Natureza e uso |
| --- | --- | --- | --- |
| [Prefeitura de Silva Jardim, PE-SRP 90020](https://www.silvajardim.rj.gov.br/index.php/download/936/pe-srp-90020/23501/pe-srp-90020-locacao-de-veiculo-retificado.pdf) | Processo 3580/24 | Silva Jardim/RJ | Edital de locação. Não fornece tarifa avulsa de oficina. |
| [Credenciamento 02/2026](https://ganhalicita.com.br/contratacao/a80293ab-8683-4ca7-8b45-fe7079ec0a4a/) | 07/08/2026 | Rio Bonito/RJ | Indexador de contratação pública. A unidade do valor exibido não foi verificada. |
| [Dispensa 2/2026](https://pncp.gov.br/app/editais/13839157000157/2026/3) | 16/03/2026 | Casimiro de Abreu/RJ | Contratação de manutenção corretiva. Pesquisa não confirmou hora técnica de balcão. |
| [Prefeitura de Tanguá, PPE 077/2018](https://tangua.rj.gov.br/transparencia/licitacao/2018/PREGAO/EDITAL/PPE077-18.pdf#page=24) | 2018 | Tanguá/RJ | Edital histórico que usa hora contratual e tabelas de tempos dos fabricantes. Sem uso como preço vigente. |
| [Loqal](https://loqal.com.br/servicos/mecanica-geral/rj/tangua) | Consulta em 03/12/2026 | Tanguá/RJ e região | Diretório comercial. Faixas divulgadas por serviço sem separação comprovada de materiais. |
| [CNJ, Contrato 08/2024, Anexo D](https://www.cnj.jus.br/wp-content/uploads/2024/02/documentacao-contrato-08-2024.pdf#page=138) | 2024 | Contratação institucional, fora da região-alvo | Referências máximas de automóveis. R$ 105,52/h para mecânica, lataria e elétrica; R$ 122,52/h para injeção. |
| [Wüst](https://wustsoftware.com.br/tabela-mao-de-obra-oficina-mecanica) | Novembro de 2026 | Brasil | Referência comercial. R$ 80–140/h para oficinas de bairro. |
| [Mestre Oficina](https://mestreoficina.com.br/ferramentas/tabela-mao-de-obra-mecanica) | Agosto de 2026 | Brasil | Referência comercial de faixas e tempos para serviços comuns. |
| [Gestão Mecânica](https://gestaomecanica.com.br/blog/tabela-de-mao-de-obra-oficina-mecanica) | 16/11/2026 | Brasil | Método de precificação por tempo padrão × hora técnica. |
| [Centro Automotivo Porto Serviço, Araruama](https://www.portoseguro.com.br/centro-automotivo/oficinas/638) | Consulta em 03/12/2026 | Araruama/RJ | Preços comerciais anunciados a partir de R$ 199,90 para alinhamento e balanceamento e R$ 99,90 para higienização de ar-condicionado. Valores de entrada da loja, sujeitos ao veículo e à confirmação. |
| [Edumar Auto Peças](https://www.edumarautopecas.com.br/) | Consulta em 03/12/2026 | Araruama/RJ | Catálogo local de serviços, sem tarifa pública para os itens pesquisados. |

As ofertas locais identificadas não determinam o preço fixo da oficina Martins. A carga inicial inclui 82 sugestões de mão de obra para veículos comuns, sem peças ou insumos. As sugestões usam o ponto médio de uma faixa editorial ou o valor médio publicado pela oficina para um serviço equivalente. As fontes são nacionais e de São Paulo, com data de consulta de 03/12/2026. Nos 428 itens restantes, o preço fica sob consulta.

As sugestões são editáveis no orçamento. A carga conserva preços padrão já cadastrados pela oficina. A [migração de referências](../../supabase/migrations/20261203135000_automotive_price_references.sql) registra cada correspondência, faixa e fonte, incluindo as páginas de [auto elétrica](https://mestreoficina.com.br/ferramentas/tabela-mao-de-obra-auto-eletrica), [ar-condicionado](https://mestreoficina.com.br/ferramentas/tabela-mao-de-obra-ar-condicionado-automotivo) e [preços por serviço](https://mestreoficina.com.br/ferramentas/mao-de-obra).

O [segundo lote](../../supabase/migrations/20261203140000_automotive_additional_prices.sql) inclui 25 sugestões. Usa 22 preços médios publicados pela [Agury Auto Center, São Paulo/SP](https://aguryautocenter.com/servicos), com peças à parte, e três valores baseados nas faixas do [guia de borracharia do TorqueApp](https://torqueapp.com.br/guias/borracharia/como-precificar). Para a borracharia, confira a elegibilidade do reparo e a unidade de cobrança.
