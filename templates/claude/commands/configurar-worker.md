---
description: Confirma o runtime pela sessão atual (Orca ou T3), escolhe os modelos secundários por perfil (fast, standard, advanced, validator), verifica que respondem, prepara o projeto do Linear e grava em .agent-kit/config.json. Rodado pelo coordenador na primeira sessão.
---

> **Coordenador:** se ainda não leu `.agent-kit/coordinator.md` nesta sessão, leia agora (e o guia de runtime da primeira linha dele). Se você recebeu um brief, você é worker: não rode este comando.

> **Executado por:** coordenador (Claude Opus), na worktree atual.
> **Quando:** na primeira sessão (o `.agent-kit/coordinator.md` traz o aviso `WORKER-SETUP`), ao mudar de runtime
> (abriu o projeto no T3 depois de usar no Orca, ou o contrário), ou para trocar modelos ou tracker.

---

O coordenador é sempre o agente principal. Este comando define **onde** os workers rodam (o
runtime) e **quem faz o resto**: cada papel do pipeline (`roles` em `.agent-kit/config.json`) aponta
para um perfil, e cada perfil aponta para um provider/agente e um modelo.

<critical>O runtime é o da sessão em que este comando roda: terminal do Orca → `orca`; sessão do T3 Code → `t3`; qualquer outro terminal → `orca`</critical>
<critical>NÃO ESCOLHA os modelos pelo usuário. Liste o que existe e pergunte, com uma recomendação</critical>
<critical>Nunca grave um identificador de modelo que não apareceu na listagem real do runtime nesta sessão</critical>
<critical>Nada é gravado sem um teste real: o modelo precisa responder antes de virar configuração</critical>

## 0. Runtime: a sessão é a fonte da verdade

1. Veja se esta sessão tem a ferramenta `orchestrator_capabilities` (ferramentas MCP do T3 Code).
2. Rode `agent-kit runtime detect` — acrescente `--t3-tools` se a ferramenta existe. A saída traz
   `runtime`, `evidence` e `configured` (o que está em `.agent-kit/config.json`).
3. Se `matches` for `false`, rode `agent-kit runtime set <runtime>`: atualiza `config.json`, o import
   do guia no `.agent-kit/coordinator.md` e a rota do Linear (`tracker.linear.via`). Avise o usuário da troca e da
   evidência, e siga com a seção do runtime detectado. Não pergunte: a sessão decide.

## 1. Listar e perguntar

### T3 Code

1. Chame `orchestrator_capabilities`. Anote, para cada provider com `canRunChildTask: true`, o
   `providerInstanceId`, os modelos (`id`) e as opções de cada modelo (ex.: `effort`,
   `thought_level`).
2. Se o provider desejado estiver desabilitado, diga isso ao usuário: ele habilita nas configurações
   do T3. Não troque de provider por conta própria.

### Orca

1. Agentes: o `--agent` do `orca orchestration worker-start` aceita os ids de agente do Orca
   (`orca orchestration worker-start --help` lista os conhecidos: `antigravity`, `claude`, `codex`,
   `cursor`, `opencode`, …). Pergunte quais o usuário tem instalados e logados.
2. Modelos: liste com a ferramenta do agente (tabela abaixo). `--model` vale para Claude, Codex,
   Cursor, Antigravity, Grok e Muse; outros agentes usam o modelo da própria configuração — nesse
   caso grave `options.agentDefaultModel: true` e `model: null`.

| Agente | Listar modelos |
|---|---|
| `antigravity` | `agy models` |
| `opencode` | `opencode models <provider> --verbose` |
| `codex` | documentação do provedor |
| `claude` | `claude --help` |

### Níveis de capacidade e sugestão de modelos

Os perfis não nomeiam modelos: cada um tem um **nível** (`tier`). Rode `agent-kit roles` para ver
papel → perfil → nível. Sua tarefa é **sugerir**, a partir da listagem real desta máquina (e só
dela), o modelo e o esforço de cada perfil — o usuário confirma. Nunca proponha um modelo que a
listagem não mostrou.

| Nível | Perfis (padrão) | Papéis | O que pede | Exemplos de escolha (se existirem na listagem) |
|---|---|---|---|---|
| `frontier` | `coordinator`, `advanced` | maestro, arquiteto, debug difícil, topo da escada de retry | julgamento, trade-offs, causa raiz | Claude Opus com esforço medium; Gemini da linha mais forte com raciocínio high |
| `strong` | `validator` | auditor (gates e auditoria final) | achar o bug que passou pelos testes | Claude Sonnet ou Opus; Gemini forte com raciocínio high — **de família ou modelo diferente dos construtores** |
| `standard` | `standard` | construtor | implementar com plano detalhado | Claude Sonnet; Gemini intermediário com raciocínio medium/high |
| `fast` | `fast` | explorador, verificador, docs, mecânico | ler, rodar comando, colar saída | Claude Haiku; Gemini rápido/leve (ex.: linha Hydrogen/Flash) com raciocínio low |

Para orientar a ordem dentro de uma família (do mais forte e caro ao mais leve; confira sempre a
listagem, que muda): **Claude** Opus > Sonnet > Haiku; **Gemini 4** Carbon > Neon > Hydrogen.
O usuário pode excluir um modelo (ex.: "nunca Carbon"): nesse caso o próximo da família assume o
nível, e a exclusão fica registrada na escolha mostrada no passo 4.

Critérios para sugerir:

1. **Disponibilidade:** só modelos que a listagem mostrou e que passaram no teste (seção 2).
2. **Necessidade do projeto:** projeto com segurança, dinheiro ou dados sensíveis → suba o
   `validator` para `frontier`. Projeto pequeno → `standard` pode ir para um modelo `fast`.
3. **Cota:** distribua entre provedores. Se a cota do coordenador (Claude) é a mais apertada, ponha
   construtores e explorador em outro provedor e deixe Claude para maestro e auditor.
4. **Independência:** o `validator` precisa ser um modelo diferente do `standard` e do `advanced`
   (de preferência outra família), senão a revisão não é independente.

### Checks por tarefa e checks finais

Confira `checks` em `.agent-kit/config.json`. `perTask: true` só para checks que rodam **sem
serviços externos** (lint, tipos, testes unitários do pacote): a verificação de cada tarefa não pode
depender de banco, fila ou navegador headless. Testes de integração ficam sem `perTask` e rodam só
no `wf verify --final`; anote o que eles exigem em `.dev/mapa.md` → Dependências de ambiente. Use os
comandos pelo nome (`pnpm test`), nunca por caminho absoluto: o config vai para o git.

### Perguntas (ambos os runtimes)

Faça as perguntas de uma vez, com opções e a sua sugestão marcada (use a ferramenta de perguntas se houver):

1. **Modelo e esforço por perfil** (`fast`, `standard`, `advanced`, `validator`), com a sugestão da
   tabela acima já preenchida a partir da listagem.
2. **Subagentes Claude** (`.claude/agents/`): quando a sessão do coordenador é Claude, os papéis
   explorador, arquiteto, construtor, auditor e verificador também rodam como subagentes. Pergunte
   se o usuário quer fixar o modelo deles (`opus`, `sonnet`, `haiku` ou `inherit`) conforme o nível
   do papel — isso vai no campo `model:` do frontmatter de cada arquivo.
3. **Papéis no coordenador**: confirme que `pm`, `architect` e `release` ficam em `coordinator` e
   se algum gate deve rodar no coordenador (ex.: quando só o coordenador tem browser).
4. **Limite de uso**: se o plano do provider tiver cota (por hora, dia ou semana), qual é — ajuste
   `maxWorkers` em `.agent-kit/autonomy.json` de acordo.
5. **Só no Orca — workspace dos workers**: `current` (padrão: todos na worktree atual; o scheduler
   já impede dois workers no mesmo arquivo) ou `new-child` (uma worktree filha por tarefa; o
   trabalho precisa ser integrado antes da revisão). Grave em `runtimes.orca.worktree`.
6. **Tracker**: `local` ou `linear` (seção 3).

## 2. Verificar os modelos

- **T3:** para cada modelo, um `delegate_task` com `mode: "wait"`, `role: "general"`, o `target`
  do perfil e a tarefa `Reply with one word: ready`. Aprovado só se o resultado voltar com a palavra.
- **Orca:** para cada perfil, um worker de teste na worktree atual:
  `orca orchestration worker-start --environment local --spec "Reply with one word: ready, then send worker_done." --task-title "agent-kit smoke <perfil>" --agent <agente> [--model <modelo>] [--effort <nível>] --worktree current --json`.
  Anote o `dispatch_id` e **encerre o turno**: o Orca acorda você com o `worker_done`. Aprovado só
  se o corpo trouxer a palavra. Se o `worker-start` falhar, não repita: leia `failedStage`, mostre o
  erro e não grave aquele perfil.

## 3. Linear: um projeto só deste repositório

Com tracker `linear`, todas as issues deste repositório ficam num **projeto do Linear dedicado**,
isolado das tarefas de outros projetos. Nada é criado fora dele.

1. **Nome do projeto**: o padrão é o nome do projeto (`project.name` em `config.json`). Confirme
   com o usuário e grave em `tracker.linear.project.name`.
2. **Rota** (`tracker.linear.via`), igual ao runtime: `t3` no T3 (usa o Linear conectado ao projeto
   no T3, sem API key) e `orca` no Orca (usa o Linear conectado ao Orca, sem API key). `api` exige
   uma API key pessoal na variável de `tracker.linear.apiKeyEnv` e funciona nos dois.
3. **Time**: no Orca, `orca linear team list --json` lista os times; grave a `key` em
   `tracker.linear.teamKey` (obrigatório em `orca` e `api`).
4. **Garantir que o projeto existe**:
   - Orca: `orca linear project list --query "<nome>" --json`. Se não existir e a variável da API
     key estiver definida, o agent-kit cria o projeto sozinho no primeiro `wf new`. Sem a key, peça
     ao usuário para criar o projeto no Linear (time certo, nome exato) — o CLI do Orca não cria
     projetos — e confira de novo com `project list`.
   - T3: confirme que o projeto do Linear existe e que as issues criadas pelo `create_issue` caem
     nele (crie uma issue de teste só se o usuário quiser; caso contrário, registre que não foi
     testado).
   - API: o agent-kit procura o projeto pelo nome no time e o cria se não existir.
5. Grave o `id` do projeto em `tracker.linear.project.id` quando a listagem o mostrar.

## 4. Gravar

1. Em `.agent-kit/config.json`, para cada perfil:
   - T3: `provider` = `providerInstanceId`, `model` = `id`, `options` = opções escolhidas
     (ex.: `{ "thought_level": "high" }`);
   - Orca: `provider` = id do agente no Orca (ex.: `antigravity`), `model` = id verificado,
     `options.effort` = nível escolhido.
   Mantenha o `tier` de cada perfil (mude só se o usuário pedir). Ajuste `roles` se o usuário
   pediu. Com Linear: `tracker.kind`, `tracker.linear.*` (seção 3).
2. Subagentes Claude: se o usuário escolheu, grave `model: <opus|sonnet|haiku|inherit>` no
   frontmatter de cada `.claude/agents/<papel>.md` (o maestro fica sem `model:` e sem `tools:`).
3. `agent-kit validate` — precisa passar sem erros.
4. No `.agent-kit/coordinator.md`, apague o bloco entre `<!--WORKER-SETUP-->` e `<!--/WORKER-SETUP-->`, marcadores
   incluídos.
5. Mostre ao usuário o runtime (com a evidência), a tabela papel → perfil → nível → modelo
   (`agent-kit roles`), o diff de `.agent-kit/config.json` e a data da escolha.

## Notas por agente (Orca)

Confirme na verificação; ferramentas mudam entre versões.

**Antigravity** — o primeiro lançamento numa pasta pode mostrar um prompt de confiança; o
`worker-show` indica um worker parado num prompt humano (`observation.agentWait`): resolva-o e o
worker segue.

**Claude Code como worker** — o brief já diz que ele segue `docs/agents/worker.md`, não o papel de
coordenador.

**opencode** — a seleção de modelo exige uma worktree existente e o CLI verificado no host; esforço
não é suportado.
