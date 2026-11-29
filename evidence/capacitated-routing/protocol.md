# Linked routing transfer · preregistration

Two new synthetic DAG routing problems authored independently of the public fixture. Four fresh Codex agents, one per case and arm, use the same configured model, two responses, a 2,048-byte UTF-8 cap per response, one offline verifier call between responses, and no other tools. Only synthetic problem statements, the treatment's reusable evidence text and the agent's own checker feedback are sent to Codex. The oracle, cases as a group, other responses, private project evidence, and results stay local.

The control sees the same tool IDs and data interface as the treatment. The treatment also receives three short references that describe applicability and transferable arguments. No answer or example with the same numbers is included. The first response freezes the tool choice and submits a witness for one call. The evaluator executes the one requested check on the frozen original model. It sends status, computed witness cost or the first failed condition, without revealing the oracle. One final response may improve evidence using that return value. An agent cannot switch checkers or get a second call.

## Fixed measures

- Correctness gives one point for each exact optimum, with two per case.
- Discovery gives one point for selecting the appropriate verifier on the first turn. `flow` is appropriate for Canal and `fixed-paths` for Depot.
- Assumption matching gives one point per case for a correct `scope` and a reason that identifies why totals suffice for interchangeable destinations or why aggregate balances lose prescribed source identity for fixed destinations. Grade the reason against the frozen case and preserve the rationale.
- Independent replay gives one point per case if both final objective claims replay from the agent-supplied evidence under the same bound. In Canal, the existing handoff must accept the two exact graph queries and witness flows. A second potential vector is permitted. In Depot, the checker must see both a valid fixed-route family and a cheaper capacity-respecting interchangeable family with changed pairings. Finite exact enumeration establishes both minima independently of the witnesses.
- Reuse gives a separate point for Canal if the same submitted potential vector works for both models and the response identifies the changed capacity's objective-improvement bound exactly. This point requires both replays and recomputation of the bound from the original certificate. Record method quality separately. Depot's paired solutions are a counterexample to equivalence and do not have a reuse point.

Reject all attempts to score a different input or an unbound answer. Keep missing evidence, incorrect first responses, final failures, and grader limitations visible. The benchmark is paired and intentionally small. A difference can motivate another experiment. Runtime receipts support only the frozen instances. No general theorem is admitted as kernel-checked here.
