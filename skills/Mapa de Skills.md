---
title: Mapa de Skills — Inteligência do Projeto
tags:
  - skill
  - hub
---

# Mapa de Skills (Cluster Roxo)

Voltar para [[00 - Inicio (Resolve Chapadao)]] · Ver [[Codigo/Arquitetura e Codigo]] · Ver [[AGENTS|Regras Raiz (AGENTS.md)]].

Todas as skills abaixo ficam organizadas em pastas próprias dentro de `skills/` e são carregadas automaticamente pelo Antigravity via `.agents/skills.json`.

## Coleções Instaladas

| Coleção | Entrada Principal | Papel na Operação |
|---|---|---|
| **Ponytail** | [[skills/ponytail/SKILL\|Ponytail]] | Código enxuto, YAGNI, menor diff funcional, reviews (`ponytail-review`, `ponytail-audit`) |
| **Graphify** | [[skills/graphify/SKILL\|Graphify]] | Grafo de conhecimento do código e documentos + exportação Obsidian |
| **Agent Skills** | [[skills/agent-skills/SKILL\|Agent Skills]] | Ciclo completo de engenharia: `interview-me`, `spec-driven-development`, `planning-and-task-breakdown`, `incremental-implementation`, `frontend-ui-engineering` |
| **Paperclip** | [[skills/paperclip/SKILL\|Paperclip]] | Orquestração de times de agentes, `company-creator`, memória `para-memory-files` e LLM Wiki |
| **Obsidian Skills** | [[skills/obsidian-skills/SKILL\|Obsidian Skills]] | Markdown Obsidian (`obsidian-markdown`), bancos `.base` (`obsidian-bases`) e mapas `.canvas` (`json-canvas`) |

## Como essas Skills Foram Usadas no Resolve Chapadão

- `interview-me` + `spec-driven-development` → geraram [[docs/intent/resolve-chapadao|Declaração de Intenção]] e [[SPEC]]
- `planning-and-task-breakdown` → gerou [[tasks/plan]] e [[tasks/todo]]
- `ponytail` + `incremental-implementation` + `frontend-ui-engineering` → guiaram [[Codigo/Arquitetura e Codigo]]
- `obsidian-skills` + `para-memory-files` → estruturaram este cofre e [[Mapa da Operacao.canvas]]
