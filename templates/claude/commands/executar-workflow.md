---
description: Executa um objetivo de ponta a ponta de forma autônoma - classifica o nível (0-3), planeja na medida do nível, delega aos papéis, verifica, audita e fecha. Rodado pelo coordenador.
---

> **Coordenador:** se ainda não leu `.agent-kit/coordinator.md` nesta sessão, leia agora (e o guia de runtime da primeira linha dele). Se você recebeu um brief, você é worker: não rode este comando.

> **Executado por:** coordenador (Maestro, perfil `frontier`).
> **Entrada:** o objetivo em linguagem natural, ex.: "Implemente autenticação com cadastro, login,
> recuperação de senha, testes e documentação".
> Ver `.agent-kit/coordinator.md` seções 1 a 9 e o guia do runtime em `.agent-kit/runtime/`.

---

Você conduz o objetivo até um resultado verificado e aceito, **sem pedir aprovação em etapas
normais**. Autonomia é o padrão; pergunte ao usuário apenas nas categorias de
`escalation.askUserFor` em `.agent-kit/autonomy.json`.

<critical>Primeira ação: classifique o pedido em nível 0–3 e anuncie em uma linha, com o motivo (`.agent-kit/coordinator.md` seção 0)</critical>
<critical>Nunca declare uma tarefa concluída sem `agent-kit wf verify`, os gates que o nível exige e, nos níveis 2–3, a auditoria final</critical>
<critical>Ações protegidas (deploy, publicação, push, exclusão de dados, credenciais) exigem ordem explícita do usuário — a release não faz parte deste comando</critical>
<critical>Não pare depois de planejar: execute o plano até `agent-kit wf complete` passar ou um limite configurado ser atingido</critical>

## 0. Preparação

1. `agent-kit validate` — se falhar, corrija `.agent-kit/*.json` (são artefatos de orquestração).
2. Se o `.agent-kit/coordinator.md` ainda tiver o aviso `WORKER-SETUP`, rode `/configurar-worker` antes de despachar.
   O planejamento pode avançar enquanto isso.
3. Escolha um slug curto para a funcionalidade e um id de run (ex.: `auth-2026-11-23`).
4. Se já existir um run ativo para esse objetivo (`agent-kit wf list`), use `/retomar-workflow`.

## 1. Classificar e entender

1. **Nível** (seção 0 do contrato). Nível 0: faça a mudança, rode um comando de verificação, cole a
   saída e pare aqui. Nível 1: pule para o passo 4 com um `plan.json` de uma tarefa.
2. Leia `.dev/mapa.md`, `.dev/glossario.md`, `.dev/adr/` e `tasks/` existentes. **Não leia código de
   produção**: despache o `explorador` (subagente pelo nome, ou `role: "explorer"` num worker) com
   RAIZ, objetivo, escopo e o caminho de entrega `.dev/briefings/<slug>.md`, e leia só o Resumo.
   Se o `mapa.md` ainda é o modelo, peça ao explorador para completá-lo na mesma passada.
3. Nível 2+: abra `.dev/diario/<slug>.md` e registre cada evento na hora em que acontece.

## 2. Spec — só nível 3

O `arquiteto` roda `/criar-prd` e `/criar-techspec` em **modo autônomo**: sem rodada de perguntas;
cada lacuna vira uma premissa razoável e reversível registrada em `tasks/prd-<slug>/assumptions.md`.
Antes, uma entrevista curta com o usuário (uma pergunta por vez, só as que ramificam o design).
**Portão humano:** o usuário aprova a spec.

## 3. Plano — níveis 2 e 3, papel `arquiteto`

1. Nível 2 não tem techspec separada: o plano carrega o objetivo em 3 linhas. Contratos entre partes
   que vão rodar em paralelo ficam escritos campo a campo (blocos **Consome/Produz**).
2. `/criar-tasks` em modo autônomo: gera `tasks.md`, `itemized-tasks/` e **`plan.json`**, com tags
   de gatilho (`auth`, `security`, `money`, `schema`, `migration`, `data`, `public-contract`,
   `infra`, `ui`) onde couberem.
3. `agent-kit validate --plan tasks/prd-<slug>/plan.json` — corrija até passar.
4. `/analisar-consistencia` em modo autônomo — corrija os documentos até não haver achado Blocker ou
   High.
5. **Portão humano:** mostre o Resumo do plano em uma linha ("toca isso, testa assim, ok?").

## 4. Iniciar o run

```bash
agent-kit wf new <run> --plan tasks/prd-<slug>/plan.json --level <1|2|3> --objective "<objetivo>"
```

Com tracker `linear`, isso cria a issue pai e as sub-issues. Para executar um backlog que já está
no Linear: `agent-kit wf new <run> --from-linear <ISSUE-ID>`.

## 5. Loop de execução

Repita até `wf next` não ter mais nada a fazer:

```bash
agent-kit wf next <run>
```

| Campo | Ação |
|---|---|
| `dispatch` | Para cada id: `agent-kit wf dispatch <run> <task>`, execute a `call` como o guia do runtime manda, depois `agent-kit wf started <run> <task> --ref <id>` |
| `awaitingChecks` | `agent-kit wf verify <run> <task>` (tarefa sem gate no nível vai direto para `completed`). Saída 4 (`next: "fix-environment"`): um check nem começou — corrija a máquina, anote em `.dev/mapa.md` → Dependências de ambiente e rode de novo; nada foi registrado |
| `awaitingReview[].ready` | Para cada gate: `agent-kit wf gate <run> <task> <gate>` e execute a `call` (ou rode o gate você mesmo se o perfil for `coordinator`), depois `agent-kit wf started <run> <task> --gate <gate> --ref <id>` |
| `overdue` / `unconfirmed` | Seção "Overdue" / "Resume" do guia do runtime |
| `blocked` | Resolva o bloqueio e `agent-kit wf unblock <run> <task> --resolution "..."` |
| `failed` | Siga `escalation.onBudgetExhausted` (`.agent-kit/coordinator.md` seção 7) |
| `finalAudit.state: "ready"` | Seção 6 |

Despache tudo o que `wf next` oferecer antes de encerrar o turno; os resultados chegam pelo runtime.

Quando um agente terminar:

- **Implementação** → salve a resposta em `.agent-kit/runs/<run>/inbox/<task>.md` →
  `agent-kit wf report <run> <task> --file <arquivo>` → siga o `next` (normalmente `verify`).
- **Gate** → salve em `.agent-kit/runs/<run>/inbox/<task>.<gate>.md` →
  `agent-kit wf review <run> <task> --gate <gate> --reviewer <reviewer impresso pelo wf gate> --file <arquivo>`.
- `next: "redispatch"` → antes de redespachar, diagnostique a causa raiz e registre em
  `tasks/prd-<slug>/bugs.md`; o novo brief já leva os achados.

## 6. Integração

Quando nada estiver rodando:

1. `agent-kit wf verify <run> --final` — todos os checks do projeto (ou despache o `verificador` se
   a evidência precisar de comandos fora de `checks`, como e2e ou cobertura).
2. Níveis 2–3: `agent-kit wf audit <run>` e execute a `call` (o auditor lê o arquivo de diff; não
   cole o diff aqui) → `agent-kit wf started <run> --final --ref <id>` → salve a resposta em
   `.agent-kit/runs/<run>/inbox/final-audit.md` →
   `agent-kit wf review <run> --final --reviewer <reviewer impresso> --file <arquivo>`.
3. `next: "dispatch"` → a tarefa `fix-<n>` leva todos os achados: despache, verifique e audite de
   novo. `next: "ruling"` → as rodadas acabaram: decida, registre no diário e rode
   `agent-kit wf ruling <run> --text "<decisão — porquê — custo se errada>"`, ou replaneje.

## 7. Fechamento

1. `agent-kit wf complete <run>` — se recusar, ele lista o que falta; resolva e repita.
2. `/fechar-ciclo` em modo autônomo (lições registradas como proposta, sem aplicar mudanças em regras
   sem aprovação).
3. Relatório final ao usuário (`.agent-kit/coordinator.md` seção 9), incluindo a release pendente da ordem dele.

<critical>Se você parar antes do fim, `agent-kit wf status <run>` precisa explicar o motivo, e o relatório ao usuário também</critical>
