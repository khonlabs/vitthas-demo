# First run

The goal is to get from `docker compose up -d` to the first trace of your own app without reading any docs.

## The person who installs it

1. Open `http://localhost:4319` and get a single form: name, email, password and organization name
2. Name a project, one field, or press **Try the sample data** to see first what you get
3. Pick a framework (Elysia, NestJS, Hono or other). You get an `.env` file with the real API key and the address of this machine already in it, a one-line install command, and the code to add
4. Call your app's API once. The page changes on its own when the trace arrives, with a button to open it. If it takes long, the page says what to check from what the system knows, such as a key that has never been used
5. The overview suggests next steps that are not done yet, such as inviting the team and setting up alerts. They can be hidden

## People who are invited

1. An organization owner adds an email at **Settings > Members**, and only then does the button to copy the link appear. They send the link in chat. No SMTP needed
2. The friend opens the link, picks a name and password, and lands on the organization's overview. An email that already has an account signs in and presses join

Anyone can create another organization from the project menu, and invite people before it has a project. The reasons are in [ADR 0016](decisions/0016-organizations-own-projects.md).

## Sample data

- The button creates a project with `sample` set to `preparing`. The worker then sends a simulated system through the real `ingest` and finishes detecting issues before changing it to `ready`. This takes about 15 seconds
- No new data comes in. A bar on every page of the sample project says that it is simulated, and lets you create a fresh set, delete it, or go connect a real app
- An organization can have one set. The button goes away once there is real data

## Rules that must not get worse

- Nobody has to edit a file or set a variable before the first start
- The code on the page works when copied. `tests/e2e/first-run.test.ts` reads it from the page and runs it with real Elysia, NestJS, Hono and Express apps every time. The same file tests invitations, sample data and password resets
- Commands are for Bun, and Node.js is in a note
- You can leave halfway and come back. A project without data shows the same steps again, but the API key has to be created again from that page, because only its hash is stored
- An app without an adapter still gets the framework name and the layers that OpenTelemetry reports (`packages/core/src/infer-layer.ts`)
