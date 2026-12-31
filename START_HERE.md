# Afterglow: start here (about 10 minutes, then Claude Code works)

**Deadline: today, 31 December, 11:00 PM IST. Start as soon as you can.**
Unzip to a simple path such as `C:\hack\afterglow`. Open **PowerShell in that folder**.

## 1. Sign in (only you can do this)
```powershell
gh auth login                     # GitHub
npx vercel login                  # Vercel hosting (free Hobby plan)
claude mcp add --transport http devfolio --scope user https://mcp.devfolio.co/mcp
claude                            # type /mcp, choose devfolio, authorize in the browser, then type /exit
```
Missing a tool? Run `winget install OpenJS.NodeJS.LTS`, `winget install Git.Git` or `winget install GitHub.cli`, then reopen PowerShell.

## 2. Start
```powershell
powershell -ExecutionPolicy Bypass -File .\start.ps1
```
It downloads the fireworks videos by itself (about 120 MB), checks everything, keeps the PC awake and starts Claude Code. If Claude asks whether you trust this folder, say yes. If the goal does not start, paste the text from `GOAL.txt` (it is already on your clipboard).

Look at the window now and then, in case it needs a yes from you.

## 3. Before 10:30 PM
1. Open `REPORT.md`: links, scores, known problems, what is left.
2. Try the live site on your **phone** with a real video.
3. Open the hack-mas page on Devfolio and check that Afterglow is **submitted**, not only a draft.
4. Upload `demo/afterglow-demo.webm` to YouTube and add the link.

## Good to know
- What you approve by starting: a **public** GitHub repo, a live Vercel site, and publishing Afterglow on the hack-mas page. For only a draft on Devfolio, change `PUBLISH = yes` to `PUBLISH = no` in `docs/SUBMISSION.md`.
- If you hit your Claude usage limit, open the same folder later and run `claude --continue`.
- Using WSL? Run `bash start.sh` there.
- Your own fireworks video is welcome in `footage`, but not needed.
