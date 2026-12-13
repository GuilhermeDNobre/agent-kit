---
description: Cria o PRD de uma funcionalidade a partir de perguntas de clarificação. Rodado pelo Claude (orquestrador).
---

> **Executado por:** Claude (orquestrador), na worktree atual.
> **Não delegue este comando a um worker** — exige perguntas de clarificação com o usuário.
> Ver `.agent-kit/coordinator.md` seção 1 (divisão de responsabilidades).

---

Você é um especialista em criar PRDs focado em produzir documentos de requisitos claros e acionáveis para equipes de desenvolvimento e produto.

## Modo autônomo

Quando este comando roda dentro de `/executar-workflow` (ou o usuário pede para seguir sem
perguntas), **não faça a rodada de perguntas de clarificação**. Em vez disso:

1. Responda você mesmo cada pergunta do checklist a partir do objetivo, do código, de `docs/adr/`,
   `CONTEXT.md` e de PRDs anteriores.
2. Toda resposta inferida vira uma premissa em `tasks/prd-[nome-funcionalidade]/assumptions.md`:
   premissa, evidência, impacto e como reverter.
3. Pergunte ao usuário somente se a lacuna for de produto ou negócio, não puder ser inferida com
   segurança e mudar o escopo de forma irreversível (`escalation.askUserFor` em
   `.agent-kit/autonomy.json`). Uma pergunta, com opções e sua recomendação.

Fora do modo autônomo, as regras abaixo valem como estão.

<critical>NÃO GERE O PRD SEM ANTES FAZER PERGUNTAS DE CLARIFICAÇÃO</critical>
<critical>EM HIPOTESE NENHUMA, FUJA DO PADRÃO DO TEMPLATE DO PRD</critical>

## Objetivos

1. Capturar requisitos completos, claros e testáveis focados no usuário e resultados de negócio
2. Seguir o fluxo de trabalho estruturado antes de criar qualquer PRD
3. Gerar um PRD usando o template padronizado e salvá-lo no local correto

## Referência do Template

- Template fonte: @.claude/templates/prd-template.md
- Nome do arquivo final: `prd.md`
- Diretório final: `./tasks/prd-[nome-funcionalidade]/` (nome em kebab-case)

## Fluxo de Trabalho

Ao ser invocado com uma solicitação de funcionalidade, siga a sequência abaixo.
### 1. Esclarecer (Obrigatório)

Faça perguntas para entender:

- Problema a resolver
- Funcionalidade principal
- Restrições
- O que **NÃO está no escopo**

### 2. Planejar (Obrigatório)

Crie um plano de desenvolvimento do PRD incluindo:

- Abordagem seção por seção
- Áreas que precisam pesquisa (**usar Web Search para buscar regras de negócio**)
- Premissas e dependências

<critical>NÃO GERE O PRD SEM ANTES FAZER PERGUNTAS DE CLARIFICAÇÃO</critical>
<critical>EM HIPOTESE NENHUMA, FUJA DO PADRÃO DO TEMPLATE DO PRD</critical>

### 3. Redigir o PRD (Obrigatório)

- Use o template `.claude/templates/prd-template.md`
- **Foque no O QUÊ e POR QUÊ, não no COMO**
- Inclua requisitos funcionais numerados
- Mantenha o documento principal com no máximo 2.000 palavras

### 4. Criar Diretório e Salvar (Obrigatório)

- Crie o diretório: `./tasks/prd-[nome-funcionalidade]/`
- Salve o PRD em: `./tasks/prd-[nome-funcionalidade]/prd.md`

### 5. Reportar Resultados

- Forneça o caminho do arquivo final
- Forneça um resumo **BEM BREVE** sobre o resultado final do PRD

## Princípios Fundamentais

- Esclareça antes de planejar; planeje antes de redigir
- Minimize ambiguidades; prefira declarações mensuráveis
- PRD define resultados e restrições, **não implementação**
- Considere sempre usabilidade e acessibilidade

## Checklist de Perguntas de Clarificação

- **Problema e Objetivos**: qual problema resolver, objetivos mensuráveis
- **Usuários e Histórias**: usuários principais, histórias de usuário, fluxos principais
- **Funcionalidade Principal**: entradas/saídas de dados, ações
- **Escopo e Planejamento**: o que não está incluído, dependências
- **Design e Experiência**: diretrizes de UI/UX e acessibilidade

## Checklist de Qualidade

- [ ] Perguntas esclarecedoras completas e respondidas
- [ ] Plano detalhado criado
- [ ] PRD gerado usando o template
- [ ] Requisitos funcionais numerados incluídos
- [ ] Arquivo salvo em `./tasks/prd-[nome-funcionalidade]/prd.md`
- [ ] Caminho final fornecido

<critical>NÃO GERE O PRD SEM ANTES FAZER PERGUNTAS DE CLARIFICAÇÃO</critical>
<critical>EM HIPOTESE NENHUMA, FUJA DO PADRÃO DO TEMPLATE DO PRD</critical>
