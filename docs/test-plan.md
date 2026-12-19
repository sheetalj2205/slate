# Test plan

**Adding a change?** Copy this template to the top of "Changes" (2 minutes):

```
### YYYY-MM-DD: what changed
Owner:
1. Do this -> expect this
2. Do this -> expect this
Result: Pass, Fail or Not run (say why)
```

The 14 must-pass product tests are in [BUILD_PLAN.md](BUILD_PLAN.md). Use their numbers here, such as "Test 09".

## Changes

### 2026-12-18: Arnab creates the app (build plan)
Owner: Sheetal
1. Read the setup steps in BUILD_PLAN.md -> Arnab creates the app and the shared contract, Sheetal reviews
2. Read A2 in BUILD_PLAN.md -> the Arena format is temporary until the real one is known
Result: Pass

### 2026-12-18: empty Next.js app
Owner: Sheetal
1. Run `npm run lint` -> no errors
2. Run `npm run build` -> build finishes
3. Start the app and open the home page -> it loads and says "Slate"
4. Run `git check-ignore .env.local` -> the file is ignored
Result: Pass

### 2026-12-18: build plan version 3 and repo rules
Owner: Sheetal
1. Add up the Northline totals -> $11,900, $11,000, $12,400, $12,000 and $9,200
2. Read the author, committer and message of the new commits -> only sheetalj2205, no AI name
3. List the files in the commits -> only `agent.md` and files in `docs/`, no keys
Result: Pass

**Next:** copy the template for your change.
