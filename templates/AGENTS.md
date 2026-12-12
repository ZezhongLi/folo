# Folo study folder

This is a Folo study folder. Say "start studying" (or use the `learn` skill: `/learn`, in Codex `$learn`) to start or continue. You then open the study page in the learner's browser and keep responding to what they do there.

- The data is under `topics/<topic>/` (topics map, plan, mastery, question sets and answers, conversations, notes).
- Do not edit the data files in `topics/` by hand. Read and write them through the `folo` MCP tools (`get_context`, `get_detail`, `save_plan` and so on).
- To look at progress, call `get_context` first.
