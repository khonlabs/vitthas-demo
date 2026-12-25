# Study: finding a root cause with Vitthas and with logs

Answers objective 4: do developers find a root cause faster with Vitthas than with logs alone? The tools here prepare the data, keep time and compute the result. What needs people is finding participants, sitting with them, and grading their answers.

## What participants do

Each participant finds the cause of four real problems, two with logs and two with Vitthas. The problems happened in the online shop in [`evaluation/shop`](../shop), where a NestJS service calls an Elysia service. They were recorded from the running apps, so everyone sees the same data.

| | With logs | With Vitthas |
| --- | --- | --- |
| Code and git history | yes | yes |
| JSON logs of both services with time, version, route, status, duration, a request id shared between the services, and errors with their stack | yes, with `grep`, `jq` or any editor | no |
| Vitthas web app | no | yes |

These logs are better than what most small teams have. That is on purpose: Vitthas should not win because the alternative is weak.

The first tool, the set of problems and the order inside the set alternate and cover every combination every 8 participants. Aim for a multiple of 8, or at least a multiple of 4.

## How many participants

16 is a good number and 12 is the minimum. This comes from comparing each participant with themselves: if Vitthas is 40% faster and the difference in ln(time) has a standard deviation of 0.5 to 0.7, that many give about an 80% chance of a significant result. The standard deviation is an assumption, so try the study with 2 people first and adjust. If you change the method after that, do not include their results.

Participants should be able to write backends in TypeScript or JavaScript and must not have worked on Vitthas. With fewer people than recommended, report the confidence interval as it is and do not conclude more than it says.

## Before the first participant

1. Ask the advisor whether the department needs an ethics form for research with people.
2. Run `bun run dev` and create the first account in the web app.
3. Do the whole study yourself once as number 99, then delete `sessions/P99.json`.

## With each participant, about 75 minutes

1. Run `bun run study <number>` before they arrive. It prepares the data for up to two minutes, then waits.
2. Read this to them:

   > เรากำลังทดสอบเครื่องมือ ไม่ได้ทดสอบคุณ คุณจะหาสาเหตุของปัญหาใน backend สี่เรื่อง เรื่องละไม่เกิน 15 นาที เราเก็บเวลา คำตอบ ความเห็น และจำนวนปีที่เขียน backend โดยใช้หมายเลขแทนชื่อ หยุดได้ทุกเมื่อโดยไม่ต้องบอกเหตุผล และขอให้ลบข้อมูลได้ คุณตกลงเข้าร่วมหรือไม่

3. Teach both tools with the practice incident shown on screen, at most 10 minutes each. With logs, let them find a failed request and follow its request id across services. With Vitthas, let them open an issue, its example trace and the deploy page. Continue until they can do both alone.
4. Run the four tasks as the screen says. Participants press Enter themselves, once to start and once when they know the cause. The questions come after that and are not timed.
5. While the clock runs, only help with using the computer. Give no hints, and do not say whether an answer is right until all four tasks are done.
6. No AI assistants with either tool. Ask them not to open the Vitthas repository, which contains the answers, and not to tell others about the problems.

If the computer fails or someone interrupts before the first task starts, start over with the same number. After that, drop the participant, write down why, and give their number to a new one so the order stays complete.

The answers are saved in `sessions`, which git ignores because the repository is public. Keep a copy somewhere private.

## Grading

When everyone is done, run `bun run study:grade`. It shows the answers in random order without the participant or the tool. Someone who did not sit with the participants should grade.

Say yes when the answer describes the same mechanism as the answer key. It does not need the same words.

| Problem | Right | Not enough |
| --- | --- | --- |
| Slow order history | Loads the items order by order, or queries in a loop | "The query is slow", without saying it repeats |
| Placing an order takes seconds | The payment provider answers slowly | "The orders service is slow", or blaming a deploy |
| Every orders page is slower | The session check hashes slowly on every request | "The guard is slow", without saying why |
| Placing an order takes longer | catalog reads the price history without an index, or reads the whole table | "catalog is slow", without saying why |

The service and the deploy are checked automatically. An answer counts as right when all three are right and it came in time.

## Reading the result

`bun run eval:report` adds the tables and the chart to [`results/report.md`](../results/report.md). The calculation was fixed before any data was collected and must not change after seeing the results.

- The main result is the time to a correct cause. A wrong or late answer counts as 15 minutes, so quick guesses do not help.
- Each participant gets the geometric mean of their two tasks per tool, compared as the ratio of Vitthas to logs. Report the mean ratio with its 95% confidence interval and p from a Wilcoxon signed-rank test at the 0.05 level.
- Accuracy, ease, confidence and the preferred tool are secondary. Describe them without testing significance.

## Limits to state in the thesis

- The team that built Vitthas wrote the four problems, although each is a common mistake.
- Participants have never seen the shop's code, unlike people who look after their own system.
- Participants know which tool belongs to the researchers, so their opinions may be biased. Time and accuracy are harder to bias.
- The system is small, with two services. Larger systems may give a different result.

## Recording the incidents again

The files in `recordings` come from `bun run infra` and then `bun run eval:detection --record`. Record again after changing the shop or an incident, but never while collecting data, or participants would see different things.
