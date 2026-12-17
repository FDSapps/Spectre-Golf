# Deacon runner (your Mac)

Pulls each course's green tests from USGA Deacon into Spectre every day, at
the time that course picked on its Spectre Integrations page. It is the
"Pull from Deacon" bookmark, run for you.

Deacon logins stay on this Mac. They live in `courses.env` here or in the
macOS Keychain. The runner signs in to Deacon in a Chrome window that only
it uses, and it sends Spectre only the test results, never a password.

## What it needs

- A Mac that is on and awake at the run times (it runs as you, signed in).
- Google Chrome and Node.js 20 or later.
- For each course: its Deacon sign-in (email and password) and its Spectre
  Deacon token.

## Set up

1. Copy this folder to the Mac, for example to `~/spectre-deacon-runner`.
2. In Terminal, in that folder: `./install.sh`. It installs what the runner
   needs, makes `courses.env` from the example, and starts the runner every
   15 minutes.
3. Fill in `courses.env`, one block per course (the example explains each
   line). Get each course's token from its Spectre Integrations page:
   Deacon card, "Make a new bookmark", "Copy token for the Mac runner".
4. Passwords: safer in the Keychain than in the file. Leave `_PASSWORD`
   empty and add each one once:

   ```
   security add-generic-password -s spectre-deacon -a <deacon email> -w
   ```

   It asks for the password, so it never shows on screen or in your
   Terminal history.
5. Try a course now, in a visible window: `node run.mjs --show tt`. Then try
   it without a window: `node run.mjs --now tt`.

Each course's superintendent (or Spectre staff) sets its run time on the
Deacon card in Spectre. The runner asks Spectre every 15 minutes which
courses are due, so a new time applies the same day.

## When something goes wrong

- The log is `~/.spectre-deacon/runner.log`.
- If a pull fails, the course's Deacon card in Spectre shows the problem
  and "Missed today's run".
- A course is tried at most twice a day, so a wrong password can't lock its
  Deacon account. To try again sooner, run `node run.mjs --now <key>`.
- If Deacon asks for an extra sign-in step (a code), the runner can't do it.
  Run `node run.mjs --show <key>` and finish the sign-in by hand. The
  runner's Chrome remembers it until Deacon signs it out again.
- To stop the runner:
  `launchctl bootout gui/$(id -u) ~/Library/LaunchAgents/com.spectre.deacon-runner.plist`
