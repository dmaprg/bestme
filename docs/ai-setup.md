# BestMe AI and Brave Search setup

Open **Settings → AI connections**. Local Ollama is the initial provider, with the
standard loopback address and no preselected model. BestMe does not silently
switch to a cloud model if your selected provider is unavailable.

Choose a provider card, then choose or create a named connection profile. Each
profile keeps its own endpoint, model, key (if needed), and sharing
preferences. **Save & list models** saves the active connection and queries its
catalog; it does not send a generation prompt. Pick an available **text chat**
model, or enter its exact ID when a compatible server does not list models.
Save again after choosing it in Settings. Or use the bottom status bar to
choose a discovered model and save it immediately for the active connection.
The bar shows the saved connection name and whether its catalog is reachable.
Use **Check connection** after changes outside BestMe and **View → Status
Bar** to show or hide the bar. A model listing does not verify how well
the selected model can produce structured text.

### Ollama or another local server

1. In **Settings → Local AI / Ollama**, choose **Download & run** next to one of
   the four recommended models. The 2B option needs the least disk space and
   memory. No terminal or API key is needed.
2. BestMe reuses Ollama if it is already running. Otherwise it starts an
   installed copy or downloads and verifies the official Windows/macOS runtime.
   The initial runtime and model downloads require internet access and several
   GB of disk space. Progress appears in Settings.
3. When the model is ready, select **Save settings** to use it in BestMe. On
   subsequent launches, BestMe can start the saved Ollama connection without
   downloading it again. It stops only the Ollama process it started.

The runtime downloaded by BestMe stores its models in `local-ai` under the
BestMe data directory. An existing Ollama service keeps its own storage.
If the model registry returns HTTP 403, check whether your network permits
`registry.ollama.ai` or use a model that is already downloaded.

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

1. If you have already signed in with `copilot login`, pick **GitHub Copilot**
   and **Use my existing Copilot CLI login**, then **Save & list models**.
   The bundled CLI reads the standard Copilot sign-in for your desktop user.
2. To use a separate account, pick **Use the separate BestMe login**, open the
   **Copilot sign-in terminal**, and authorize the displayed device code in
   your browser. The CLI normally uses the OS credential store; if unavailable,
   it may save the token in plaintext under the local Copilot configuration.
3. Use **Save & list models** after signing in. The result identifies the login
   source. Choose a model and enable only the cloud sharing options you intend
   to use. **Automatic** keeps using the separate BestMe login if present,
   otherwise tries the existing CLI login.

BestMe ignores inherited GitHub tokens and does not use a `gh` login for
inference. A browser or VS Code login alone is not a Copilot CLI login.
Copilot may use your plan allowance or incur plan charges. BestMe disables
Copilot agent tools and session sync; the CLI may still maintain local data
under its selected Copilot configuration.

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
