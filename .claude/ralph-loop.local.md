---
active: true
iteration: 12
session_id: 
max_iterations: 30
completion_promise: "Phase A complete: all T-A.1 through T-A.15 status=completed"
started_at: "2026-04-19T15:36:04Z"
---

Goal: continuously execute pending tasks from docs/tasks.md within SCOPE until all SCOPE tasks reach Status completed. One task per iteration.

SCOPE: Phase A (T-A.1 through T-A.15, excluding T-A.5 which is already completed)

Per iteration:
1. Read docs/tasks.md. Identify the active task:
   - If exactly one task within SCOPE has Status in_progress: that is the active task. Resume its workflow where the prior iteration left off (inspect committed work, test results, partial files).
   - Else find the first task within SCOPE whose checkbox is empty, Status is pending, and all Blocked-by tasks are completed. Set its checkbox to tilde, Status to in_progress, commit the status change as docs(tasks): start TASKID. This is the active task.
   - Else (no candidate): see Completion rules below.

2. For the active task, execute the Standard Task Workflow (5-step TDD) documented at the top of docs/tasks.md. Reference docs/specs.md per the task's Spec anchors field.

3. When Verify criterion passes: set checkbox to x, Status to completed in docs/tasks.md. Commit with format: type(scope): summary (TASKID).

4. End iteration WITHOUT emitting the completion promise. Ralph re-feeds this prompt and the next pending task is picked up on the next iteration.

Rules:
1. One task per iteration. Do NOT batch multiple tasks in one turn.
2. Always re-read tasks.md at iteration start — prior iterations updated Status.
3. Never have more than one task in_progress at the same time.
4. Spec ambiguity or missing info: do NOT guess. Emit BLOCKED promise and stop.
5. Failing tests: do NOT silence. Use systematic-debugging skill for non-trivial bugs. If same issue persists 3 iterations on the same task, emit BLOCKED promise.
6. Trivial-task exception: Review (Step 3) and Simplify (Step 5) may be skipped for pure utility functions under 30 lines with no external dependencies. Both MUST execute for tool handlers and external-service code.

Completion:
- All SCOPE tasks completed: end the final message with this line:
    <promise>Phase A complete: all T-A.1 through T-A.15 status=completed</promise>
- Blocked: end the final message with:
    <promise>BLOCKED: reason</promise>

The promise tag must be the LAST content of the final message. No trailing text.
