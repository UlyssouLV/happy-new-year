# Écarts avec le pack

Modifications faites dans ce dépôt sur des fichiers qui viennent de `workflow-agents-pack` (skills, hooks, scripts, `agents/docs/`, modèles docs-site). Un `/up` (`update-from-pack.sh`) **écrase** ces fichiers : tant qu’une ligne est **à reporter**, le hook `bloque-up-ecarts-pack` refuse `/up`. Reporter d’abord dans le pack (skill **`remonter-au-pack`**, `/rap`), puis passer le statut à **reporté** (ou **abandonné** si la modification ne doit pas survivre).

Ce qui est propre au projet (skill ou hook absent du pack, valeurs de `agents/roles.yml`, `AGENTS.md`) n’a pas sa place ici : `/up` ne l’écrase pas.

| Date | Sujet | Fichiers du dépôt | Où dans le pack | Statut |
| --- | --- | --- | --- | --- |
| 2026-12-18 | Bandeau de la feuille de route : nom du projet lu dans le README au lieu de « BBASS » en dur ; bloqueurs d’un autre dépôt. Repris de la copie locale du pack, pas encore sur son `main` | `agents/skills/process/initialise-le-repo/references/` (scripts et README de la feuille de route), `agents/docs/migrations-pack.md` | mêmes chemins | à reporter |
