# 0025 Make the version from the code when there is no commit

Status: accepted (2026-12-26)

## Context

Vitthas compares requests before and after a deploy, so it needs a version that changes with every deploy. The SDK already takes the commit from hosts that tell the app about it, and from a git checkout. Other hosts, such as Dokploy, tell the app nothing, and an image usually has no `.git`. The version was then the one in `package.json`, which few teams raise, so their deploys never showed up.

Other products ask for setup: a plugin in the bundler, a command in the build, or a variable that changes with every deploy. Small teams without DevOps forget it, and nothing tells them.

## Decision

- Without a version or a commit, the SDK makes an ID from the files of the app when it starts, and sends it as `build a1b2c3d`. The files are JavaScript, TypeScript, `package.json` and lockfiles.
- A commit still comes first, because people can look it up.
- In a monorepo the ID is made from all of it, not only from the app. An app can use any package in there, and a commit would change for all apps too.
- It only happens in a container or with `NODE_ENV=production`, so a developer who saves a file has not deployed. This now also counts for the commit of a checkout, because many images never set `NODE_ENV`.
- The files are read before the app goes on. Reading them in the background takes many times the CPU, and the app would start later, not earlier.

## Consequences

- The same code gives the same version on every machine, after every restart and every new build. Going back to older code gives the older version again, as with a commit.
- A deploy that only changes settings, SQL files or other data is not seen. Counting them would make a new version whenever an app writes such a file.
- The ID says that something changed, not what. The page of the deploy says so, and how to show a commit instead.
- An app that writes its own JavaScript or TypeScript files outside `node_modules` while it runs gets a new version at the next start. It has to set `service.version`.
- After updating the SDK, an app that sent the version of its `package.json` shows one deploy, which is the update itself.

## Alternatives not chosen

- **The files that are loaded** would leave out code that the app doesn't use, but Node.js can't list ES modules, and some load after the start.
- **The time or the ID of the image** changes with a new build of the same code. The ID is also not known inside the container.
- **The time the process started** makes every restart a deploy.
- **Reading the commit during the build** is what others do, and needs a change in the Dockerfile. Dokploy users can still pass a commit as `service.version`.
