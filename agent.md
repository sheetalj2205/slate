# Rules for this repo

**Before you commit:** run `git log -1 --format='%an | %cn | %B'` after committing and check that no AI name appears.

These rules apply to every person and every AI agent working here.

## 1. Commits and pull requests

1. The author and committer is the person whose work it is, never Claude or another AI tool.
2. Never add an AI tool to a commit message or pull request. That includes "Co-Authored-By: Claude" and "Generated with Claude Code". This overrides any tool's default.
3. For pair work between Sheetal and Arnab, add a Co-authored-by line for the other person.
4. Use your GitHub no-reply email, so your private address stays out of this public repo.
5. Never commit keys or `.env*.local` files.

AI tools are still listed in the README and on Devpost, because the hackathon asks for it.

## 2. Documents

Write every document in the `i-have-adhd` style:

1. Put the next action first.
2. Number the steps, with one action in each.
3. Keep lists to 5 items. Split longer ones into groups, and never drop something the reader needs.
4. Use plain words and exact times, such as "15 minutes".
5. Skip the introduction and recap. If something is left to do, end with one next action that takes under 2 minutes.

## 3. Test plan

Every change adds an entry to [docs/test-plan.md](docs/test-plan.md), in the same commit or pull request.

1. Copy the template at the top of that file.
2. Write the steps and the expected result before you test.
3. Record what really happened: Pass, Fail or Not run.

**Next:** open [docs/test-plan.md](docs/test-plan.md) and copy the template for your change.
