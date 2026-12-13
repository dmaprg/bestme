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

### GitHub Copilot

You need a GitHub account with Copilot CLI access. An organization's Copilot
policy can disable CLI access or particular models. BestMe does not require
an OpenAI or Anthropic key when using GitHub Copilot.

1. Choose **GitHub Copilot subscription** and click **Open Copilot sign-in
   terminal**. BestMe launches only its bundled CLI's device-code login, not an
   interactive coding session.
2. Follow the URL and code shown in the terminal. Authorize the CLI in your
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
