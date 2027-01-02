# BestMe AI and Brave Search setup

Open **Settings → AI connection**. Local Ollama is the initial provider, with the
standard loopback address and no preselected model. BestMe does not silently
switch to a cloud model if your selected provider is unavailable.

Choose the provider and connection profile you want BestMe to use. You can save
several named profiles for Ollama or compatible servers, OpenAI-compatible APIs,
and Anthropic. Each keeps its own endpoint, model, key (if needed), and sharing
preferences. **Save & list models** saves the active connection and queries its
catalog; it does not send a generation prompt. Pick an available **text chat**
model, or enter its exact ID when a compatible server does not list models.
Save again after choosing it. A model listing does not verify how well the
selected model can produce structured text.

### Ollama or another local server

1. Install and start [Ollama](https://ollama.com/download) yourself. BestMe does
   not install, launch, or download models for it.
2. In your terminal, run `ollama pull qwen2.5:3b` (or choose another text model
   that fits your hardware).
3. Keep `http://127.0.0.1:11434/v1` as the API base URL, then use **Save & list
   models**, choose the pulled model, and save. No API key is needed.

For another server or port, set its OpenAI-compatible base URL (typically
ending in `/v1`, without `/models` or `/chat/completions`). BestMe sends requests
to the specified address. Local use stays on your device only when the endpoint
and model run locally; a remote server or an Ollama cloud model can send your
data off-device. Use this provider option for trusted local infrastructure.

### OpenAI-compatible and Anthropic APIs

- The OpenAI-compatible provider defaults to `https://api.openai.com/v1` and
  uses Chat Completions. Use a key issued by the selected API service.
- The Anthropic provider defaults to `https://api.anthropic.com/v1` and uses
  Messages. Use an Anthropic Console API key.

ChatGPT and Claude web subscriptions are separate from API access and billing.
Custom cloud endpoints need HTTPS. Changing a saved profile to a different API
origin clears its old key if you don't provide a replacement. BestMe saves API
keys with the OS-backed credential encryption available to Electron and does
not return saved keys to the settings page.

Cloud generation is off by default. Allow manual matching/drafting and automatic
matching/search interpretation separately, only on the profiles you want to use.
Matching can send job descriptions and relevant resume sections. BestMe excludes
dedicated contact fields, but free-text sections may still contain personal details.

**AI Grammar Check & Repair** and **AI optimization** use the manual drafting permission.
They send only the current step's editable writing (headline, summary and skills;
roles and highlights; or qualifications, majors, details and Other), not the original import,
photo, contact fields, employer or school fields. Choose optimization goals in
**Settings → Resume Elements**. Check the proposed text against the original;
applying selected changes updates the draft, not a saved version.

**AI-assisted import** (checkbox next to the import buttons, on by default) uses
the same manual permission. It sends the resume text with email, phone and links
replaced by placeholders. The name is replaced too when it matches the email or
LinkedIn address; otherwise it is included so the AI can identify it. The reply
must quote the resume and use valid line numbers, or BestMe keeps the local result.

**Learn to Improve** uses the manual permission too. The job title and unmet
requirements are sent first, so the AI can keep learnable skills that suit the role
and split long sentences. Searches then send only the skill, its requirement
text and, for training, the city. **Comprehensive training** looks for structured
courses, online or in person. Requirements that were split also appear in full,
marked **[Not split]** and not selected by default. Selecting one searches for
training close to the overall need: the AI names its topic and themes, and a course
need not cover every theme. The AI suggests pages and ranks them, but
BestMe opens every link first and drops missing, unrelated, login-only or
robots-restricted pages. Skill names also go to the public MIT Learn, Microsoft Learn and
DEV search services. A Brave key adds web, video and event search. Rankings rely on page titles and
descriptions, so confirm course dates, prices and seats with the provider.

Manual matching includes an AI review. **Settings → Match analysis language**
controls the feedback and follow-up questions independently of the interface.
It defaults to the interface language until saved. Existing history is not translated.
Saving profile or language changes alone does not restart the AI status check.
It sends the filtered posting and saved resume body (not contact fields or the raw
import) to your selected model without the evidence check's excerpt limits.
Review the imported sections before saving. Large documents need a model with
enough context. **Evaluate match** runs both checks. Evidence is grouped into
supported and not evidenced; conflicting evidence remains explicitly marked.

On first review, BestMe creates `~/BestMe/prompts/resume-match.txt` from the
[default prompt](../src/main/ai/resume-match.txt). Edit it as UTF-8; each review
reads it again. Delete it to restore defaults on the next review. Do not put
secrets in it: the prompt goes to the model. The app supplies the JSON format.
The app upgrades unedited six-rating and combined review/draft prompts on the next review.
Personalized prompts are preserved. To adopt the new rubric after customization,
back up your edits, delete the saved prompt, run a review and reapply your preferences.

The review compares the role's essential profile with the evidence visible in
the original resume. Hard requirements and ATS text diagnostics appear separately:
a high total cannot override an unmet requirement. The app multiplies each
0–100 rating by its weight and sums the contributions: relevant experience 10%,
technical or professional skills 30%, delivery and outcomes 40%, English and
professional writing 10%, recruiter impression and profile fit 10%. For example,
83/100 in skills contributes 24.9 points. This estimate is not a probability of
passing screening and does not change the archived evidence score or alerts.
Answer any follow-up questions with specific facts, not just “yes”.
**Settings → Resume Elements → Optional: Add an additional AI prompt file** takes a
plain UTF-8 text file of up to 20,000 characters. Choose it or type its path; a name
without a folder is looked up next to the program. Save settings afterwards. It applies
only to **Generate resume**, where it is added to the built-in prompt, and its text goes
to your selected model. BestMe first asks the model whether the file conflicts with the
built-in rules. If so, choose your file or the built-in rule for each conflict. Rules that
protect facts, the chosen language and contact details always stay. Decisions are kept
until the file, model, language or writing goals change, or BestMe restarts.

Write the file as a method: how to read the job, compare it with the resume and rewrite
it. You need not paste either text. BestMe supplies the job description and the saved
resume, and maps the result to the resume fields. Analysis that the file asks for appears
in short form under **Revision notes**. Requests about page layout are handled by templates.

**Generate resume** separately sends the filtered resume, job, answered questions, the
selected **AI optimization** goals and the match findings (role and candidate profile, ATS
notes, ratings with reasons, priorities, supported and unsupported requirements) to your
chosen model. Requirements decided from your profile are left out. Findings guide emphasis
only and are not evidence. Technology names missing from the resume and your answers cause
one automatic retry, then an error. Work and school locations are copied back on this device. **Settings → Generated Resume language**
controls the structured draft independently of the interface (default English).
Verify every claim. **Open in Resumes** adds saved contact fields locally, not
street address or application answers. Save a new version of any pending edits,
discard them or cancel. Save the new draft and rerun to update the score.
**Save match** stores a local snapshot including answers and the current draft.
Save again after changes. Switching pages keeps the active match until exit.
Scheduled checks do not request reviews or drafts.

**HTTP 503 during matching** comes from the AI endpoint or its gateway, even
when pasting a posting. BestMe retries only the affected manual generation once
unless the server requests a wait longer than 10 seconds. If the evidence check
is unavailable, the completed review remains visible. If the review
itself returns 503 after retry, BestMe displays a warning and reuses the matching
evidence score, or attempts the smaller evidence requests with the same model
unless the server has asked it to wait. These are not the five weighted ratings.
If the whole service is unavailable, retry later or select a different model. For
consistent failures near one minute, check the provider's service status and
gateway request limits, or try another configured text model.

### GitHub Copilot

You need a GitHub account with Copilot CLI access. An organization's Copilot
policy can disable CLI access or particular models. BestMe does not require
an OpenAI or Anthropic key when using GitHub Copilot.

1. Choose **GitHub Copilot subscription** and click **Open Copilot sign-in
   terminal**. BestMe launches only its bundled CLI's login, not an
   interactive coding session.
2. On Windows, keep PowerShell open and approve the browser sign-in. The CLI
   uses a local callback (`--web-flow`), not a device code. Close any old device
   login tab first. PowerShell stays open so you can check the result. On macOS
   or with the Windows fallback script below, use the code shown in the terminal.
   Authorize the CLI in your
   browser using the GitHub account with CLI access. The CLI normally uses the
   OS credential store. If that store is unavailable, the bundled CLI may
   write its token to BestMe's local Copilot configuration in plaintext.
3. Return to BestMe and use **Save & list models**. Choose a model, enable only
   the cloud sharing options you intend to use, and save.

BestMe keeps a separate Copilot CLI configuration under its app data, ignores
inherited GitHub tokens, and does not use a `gh` login for inference. Signing in
to GitHub in a browser, VS Code or the ordinary Copilot CLI is not a substitute
for this setup. Copilot is a cloud service and may use your plan allowance or
incur plan charges. BestMe disables Copilot agent tools and session sync; the
CLI may still maintain local session data in its app data folder.

If models cannot be listed after sign-in, retry the connection and verify your
GitHub account, network, plan, and organization policy. The bundled CLI is
unpacked next to the app resources. The Windows portable `.exe` extracts these
files at runtime, so **keep BestMe open while you sign in**.

Manual Windows fallback from a source checkout after `npm ci`:

```powershell
& .\scripts\copilot-login.ps1
```

For a running packaged app, pass `-ResourcesPath 'C:\path\to\BestMe\resources'`.
Use the *running app's* `resources` folder (the extracted folder for the
portable build, not the folder containing the downloaded `.exe`). Its
`app.asar.unpacked\node_modules\@github\copilot-win32-x64\copilot.exe` must exist.
If you started BestMe with a custom app data directory, also pass `-AppDataPath`
with that same directory. The regular Windows default is `%APPDATA%\BestMe`.
On macOS, the Settings button opens Terminal.app. For CLI details, see
[GitHub's Copilot CLI documentation](https://docs.github.com/copilot/how-tos/copilot-cli).

### Optional Brave Search key

The Brave Search API is independent of your AI provider. In the
[Brave Search API dashboard](https://api-dashboard.search.brave.com/), create
an account, select a plan that includes Web Search, and copy a subscription key.
Paste it in **Settings → Search and background**, save, then click **Check saved
Brave key**. The check makes one generic web search and may count toward your
plan quota. If it reports unavailable, check your key, quota, or connectivity.

Brave adds cross-company discovery on public job sites and web learning-resource
search. It does not provide complete coverage or privileged access to job sites.
Company-board discovery and built-in learning resources work without a Brave
key, provided the relevant sites are reachable. Search terms and requested
skills are sent to Brave, never the resume itself; avoid entering private
details as search terms. Brave's quotas, pricing, and data handling depend on
the plan and its terms.
