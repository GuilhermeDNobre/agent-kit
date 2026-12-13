# `.dev/` — memória do projeto

Agentes conversam por **arquivo**, não por transcrição. Versione esta pasta no git (menos
`trabalho/`): é a memória que faz a próxima feature custar menos que a anterior, e o que permite
retomar um trabalho em outra sessão, outra ferramenta (T3, Orca) ou outro agente.

```
.dev/
  mapa.md                       mapa do repositório (comandos, territórios, armadilhas)
  glossario.md                  termos do domínio
  adr/AAAA-MM-DD-<decisao>.md   decisões de arquitetura
  briefings/<slug>.md           explorador
  revisoes/<slug>-<n>.md        auditor
  evidencias/<slug>.md          verificador
  diario/<slug>.md              maestro (nível 2+), append-only
  trabalho/                     rascunho de execução — ignorado pelo git
```

Planos, specs e `plan.json` ficam em `tasks/prd-<slug>/`; o estado dos runs em `.agent-kit/runs/`.

## Cabeçalho de todo artefato

```markdown
---
agente: explorador | arquiteto | auditor | verificador | maestro
slug: nome-curto
nivel: 1 | 2 | 3
data: AAAA-MM-DD
estado: rascunho | pronto | superado
---

## Resumo

<no máximo 10 linhas — a ÚNICA parte que o maestro lê. Fatos e decisões, sem preâmbulo.>

## <corpo do agente>
```

## Regras

1. **Tetos:** briefing 150 linhas · plano 400 · revisão 200 · evidência 120. Estourou? Corte detalhe, nunca o Resumo.
2. **Sem código colado:** cite `arquivo:linha`.
3. **Sem elogio:** "bem estruturado", "boa cobertura" não mudam decisão e custam tokens.
4. **Superado, não apagado:** `estado: superado` e uma linha dizendo qual o substituiu.
5. **Diário é append-only**, uma linha por evento, escrita na hora:
   `HH:MM · <evento> · Ruling: <decisão> — <porquê> — <custo se estiver errada>`
