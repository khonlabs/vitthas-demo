# 0017 Check AI answers against the evidence with code

Status: accepted (2026-12-25)

## Context

Language models invent numbers, versions and file names that look right. A developer in a hurry believes them, and one wrong explanation is enough to stop trusting the whole product. Telling the model not to invent things helps but guarantees nothing. Teams also use different providers, and some cannot send data out at all.

## Decision

- The AI only gets the evidence that the detectors measured. It does not search traces itself.
- Every statement has to cite evidence ids. Code then checks that each number and name is in the evidence that the statement cites. A statement that fails never reaches the user.
- The evidence is copied and stored with the explanation. When the issue changes, an old explanation can still be checked, and the page can say that there is newer evidence.
- An explanation is only made when someone asks for it, so the team controls the cost and what leaves the server.
- Every provider is called through the AI SDK. Only the connection differs. The prompt and the checker are the same for all of them.

The rules and the measured results are in [AI explanations](../explanations.md).

## Alternatives

| Alternative | Why not |
| --- | --- |
| Only force the format with a JSON schema | It guarantees that the cited evidence exists, but not that the text agrees with it. See the table in [AI explanations](../explanations.md#accuracy) |
| Let a second AI check the answer | It catches some wrong reasoning, but the result changes from run to run, costs twice as much, and the checker can invent things too |
| Let the AI search traces and logs as an agent | It could answer more questions, but nobody controls what leaves the server. It is slow and expensive, and small self-hosted models cannot do it |
| Use the SDK of one provider | Less code, but teams with another provider or their own model could not use it |

## Consequences

- The checker compares text, so it cannot catch wrong reasoning that has no number or name in it. The page always has to say so.
- A correct statement that spells a name differently is dropped too. Losing some good statements is better than showing an invented one.
- An explanation is only as good as the evidence. To get better answers, add evidence in the detectors, not instructions in the prompt.
