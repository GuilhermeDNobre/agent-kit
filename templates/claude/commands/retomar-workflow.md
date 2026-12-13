---
description: Retoma um run interrompido reconciliando cada tentativa em andamento com o runtime antes de redespachar. Rodado pelo coordenador.
---

> **Coordenador:** se ainda não leu `.agent-kit/coordinator.md` nesta sessão, leia agora (e o guia de runtime da primeira linha dele). Se você recebeu um brief, você é worker: não rode este comando.

> **Executado por:** coordenador.
> **Quando:** depois de uma sessão encerrada, reinício da máquina, queda do runtime, ou ao trocar de
> runtime (ex.: começou no Orca, continua no T3).

---

<critical>Um timeout não prova que o worker morreu. Consulte o runtime antes de redespachar</critical>
<critical>Nunca despache de novo uma tarefa cujo worker ainda pode estar rodando</critical>

1. `agent-kit wf list` → escolha o run (ou use o id informado).
2. `agent-kit wf resume <run>` e trate cada grupo da saída:

| Grupo | Ação |
|---|---|
| `reconcile` | Execute a `call` de status impressa (uma vez por tarefa). Terminado → registre com `wf report`. Ainda rodando → `wf touch <run> <task> --note "..."`. Morto ou desconhecido → cancele no runtime e `wf lost <run> <task> --reason "<evidência>"` |
| `redispatchSameKey` | T3: `agent-kit wf dispatch <run> <task>` devolve a mesma chamada com a mesma `clientRequestId`; o runtime deduplica. Orca: confira `orca orchestration worker-list` antes — se o worker existe, registre com `wf started`; senão, `wf dispatch` |
| `foreign` | Tentativa iniciada em outro runtime: verifique lá (ou os arquivos no disco). Se não houver como recuperar, `wf lost` com a evidência |
| `gates` | Gates em andamento: consulte o status pela `call`; terminado → `wf review --gate ... --file ...` |

3. Com tracker `linear` (`via: "api"`) e sem `.agent-kit/runs/<run>/` nesta máquina, recrie o run a
   partir do Linear: `agent-kit wf new <run> --from-linear <ISSUE-ID>` (tarefas concluídas no Linear
   entram como concluídas). Com `via: "t3"` ou `via: "orca"` a importação não está disponível:
   retome a partir do run file. `.agent-kit/runs/` fica fora do git (o `.gitignore` de dentro dela);
   para trocar de máquina, copie a pasta do run ou force: `git add -f .agent-kit/runs/<run>`.
4. `agent-kit wf sync <run>` se houver eventos pendentes para o tracker (com `via: "t3"`, execute as
   chamadas impressas e confirme com `--ack`).
5. Continue pelo passo 5 de `/executar-workflow`.
