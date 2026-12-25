# AI explanations

On the page of an issue or an error, a user can ask for an explanation. They get the likely cause, what to do next and what the evidence cannot tell. Every statement links to the evidence behind it. [ADR 0017](decisions/0017-verify-ai-against-evidence.md) has the reasons for this approach.

## How it works

1. `POST /api/projects/:project/issues/:issue/explanation` creates an `issue_explanation` row that is `pending`, with a copy of the evidence. Asking again while it waits returns the same row.
2. The `explain-issues` job in `worker` looks for new requests every 2 seconds. It asks the model of the organization that owns the issue, at most 3 requests at a time per organization, so a slow model does not hold up other organizations.
3. `factsOf` in `packages/ai` turns each piece of evidence into a short fact. Every number worth mentioning is already calculated, such as how many times slower a route became, so the model does no arithmetic.
4. `explain` asks the model. A JSON schema only accepts the evidence ids of this issue and makes the model pick the evidence before it writes the text.
5. `review` drops the statements that fail. If the summary fails or no claim is left, the model is told what was wrong and asked once more. If that fails too, the request fails, and nothing without evidence is shown.

When `worker` stops halfway, the row stays `pending` and the next worker continues. The previous explanation stays on the page while a new one is being made or when it fails.

## What passes

Ordinary code in `grounding.ts` and `review.ts` does the check. No AI checks the AI, so the result is the same every time and costs nothing extra.

| Part | Rule |
| --- | --- |
| Summary and claims | Cites at least one piece of evidence that exists. Every number and name is in the evidence that **this statement** cites |
| Next steps | The same, but may name a command or library that is not in the evidence. It may not point at a file that does not exist |
| What the evidence can't tell | Every number and name is somewhere in the evidence of the issue |

- **Numbers** are compared by value and unit. `0.33 s` is fine for `328 ms`. Rounding may move a value by at most 10%.
- **Names** are words with a dot, slash, underscore or digit, words with a capital inside, and everything in backticks. The whole name has to match: `v2.1` is not `v2.14.0`.

## What is sent

Data leaves the server only when someone asks for an explanation, and only the evidence of that issue.

- Queries went through `normalizeQuery` of ClickHouse, so their values are `?`.
- Error messages are split with `messageParts`, the same function that groups errors. Emails, IPs, ids, quoted text and numbers of 6 or more digits are replaced. Shorter numbers stay, because codes such as 503 or 40001 help find the cause. The name of a person that the app writes into a message is sent. The settings page says so.
- Commit messages and file names are sent as they are. The name of the person who deployed is not sent.

The text in the evidence comes from the user's app, so an outsider can put instructions for the AI into it. The model has no tools to call, its answer has to pass the check, and the page shows it as plain text. The worst result is a wrong explanation.

## Providers

Anthropic, OpenAI, Google, and any server with an API like OpenAI's, such as Ollama or vLLM. All of them are called through the AI SDK in `packages/ai/src/model.ts`.

Each organization brings its own key. Its owners connect a provider at `/settings/ai`, which makes a real call before it saves. The key is encrypted in the database and never goes back to the page. Members see which provider and model the evidence goes to, but not the key. Other organizations, including those of the admin, cannot see or use the connection. [ADR 0018](decisions/0018-organizations-bring-their-own-ai-key.md) has the reasons, and [Operations](operations.md#ai) explains how to use Ollama.

To add a provider, add a value to `AiProviderSchema`, a `case` in `connectModel` and an entry in `apps/web/src/lib/ai-providers.ts`. Forgetting one of them fails the type check.

## Accuracy

Measured on 15 issues that Vitthas detected in the three sample systems. The only model that has answered so far is `qwen3-4b`, with 4 billion parameters, on 4 CPU cores. **Large models such as Claude, GPT and Gemini have not been measured yet.**

Its first answers, before the check:

| Model | Issues answered | Statements | Dropped | Asked again | Tokens in / out | Average time |
| --- | --- | --- | --- | --- | --- | --- |
| qwen3-4b | 15/15 | 135 | 6 (4.4%) | 1 | 638 / 508 | 106 s |

Other work ran on the same machine, so the time is not a fair speed for the model.

Reading the six dropped statements shows what the check is for. One says that a layer became 8,270% slower, although the evidence says 8,175%: the model did its own arithmetic. The other five mention a real file or number but do not cite the evidence it comes from, so a reader who opens the cited evidence could not confirm them.

The model rarely invents anything, so its answers alone cannot show how good the check is. The second measurement takes correct statements, makes each one wrong in one place, and counts how many are caught. The baseline only checks that the cited evidence exists.

| Made wrong with | Cases | Baseline | **Vitthas** |
| --- | --- | --- | --- |
| A number off by half | 50 | 0.0% | 100.0% |
| Seconds instead of milliseconds | 27 | 0.0% | 100.0% |
| A version that is not in the evidence | 12 | 0.0% | 100.0% |
| A file that is not in the evidence | 14 | 0.0% | 100.0% |
| The wrong piece of evidence | 62 | 0.0% | 93.5% |
| Evidence that does not exist | 50 | 100.0% | 100.0% |

What gets through with the wrong piece of evidence is a statement without a number or name to compare, or one whose numbers and names are all in the title of the issue.

## What it still misses

- A wrong cause without a number or a name, such as blaming memory when no evidence mentions it. That is why the page tells the reader to open the evidence before changing anything.
- A real name or number in the wrong role, such as calling the value before a deploy the value after it.
- A single English word that looks ordinary, such as `Redis`, because it cannot be told apart from the words of an explanation.

## Measure again

`packages/ai/evaluation/answers` has the raw answers of each model. `accuracy.test.ts` checks against them on every test run without calling an AI.

```sh
AI_API_KEY=... bun run eval:explanations --ask                                         # Claude Opus 5.6
AI_API_KEY=... bun run eval:explanations --ask --provider google --model <model>
bun run eval:explanations --ask --provider compatible --model <model> --base-url http://localhost:11434/v1
```

After changing `prompt.ts` or `facts.ts`, delete the files in `answers` before asking again. After changing `grounding.ts` or `review.ts` there is no need to ask again. Run it without `--ask` and read the list of dropped statements to see whether each one deserved it.
