# Cadence

Fast, dictation-only voice typing for Windows desktops. Hold a shortcut, speak naturally through background noise and vocal stumbles, release, and watch clean, punctuated text drop straight at your cursor in Outlook, Slack, Teams, Word, VS Code, or any active Windows app.

---

## What You Need

- **Windows 10 or Windows 11** (for global shortcuts and direct pasting into desktop apps)
- **Google Chrome or Microsoft Edge** (recommended for the always-on-top floating Mini Pill)
- **A microphone**
- *(Only if running locally from GitHub)* **Node.js 20+** and a **Gemini API key** from [Google AI Studio](https://aistudio.google.com/apikey)

---

## Part 1: Open Cadence

### Option A — Using a Shared Web Link (Easiest)
If someone shared a live Cadence URL with you, simply open that link in **Chrome** or **Edge** and skip straight to **Part 2**.

### Option B — Running Locally from GitHub
1. Open PowerShell or Command Prompt and clone the repository:
   ```bash
   git clone https://github.com/jasonwherbst27/Cadence.git
   cd Cadence
   ```
2. Install dependencies:
   ```bash
   npm install
   ```
3. Create your environment file by copying `.env.example` to `.env`:
   ```bash
   copy .env.example .env
   ```
4. Open `.env` in Notepad and paste your Gemini API key:
   ```env
   GEMINI_API_KEY="your-gemini-api-key-here"
   ```
5. Start Cadence:
   ```bash
   npm run dev
   ```
6. Open **`http://localhost:3000`** in **Chrome** or **Edge**.

---

## Part 2: First-Time Setup on Windows

### Step 1 — Allow Your Microphone & Tune Ambient Noise
1. On the **Dictate** tab, click the round microphone button once and click **Allow** when the browser asks for microphone access.
2. *(Optional)* Open **Shortcuts & Audio** in the left sidebar:
   - Choose your preferred microphone.
   - Click **Test Mic & Calibrate** and adjust the **Noise Gate** (**Low**, **Medium**, or **High**) so desk fans and keyboard typing stay below the white threshold line while your speaking voice crosses above it.

### Step 2 — Set Up Direct Pasting into Windows Apps
Because browsers are sandboxed, Cadence uses a tiny native Windows PowerShell helper (no extra software installs needed) to listen for global hotkeys and paste straight into your active app.

1. Open the **Windows Bridge** tab in Cadence.
2. Check your preferred global shortcuts (defaults are **Left Ctrl + Win** for Push-to-Talk and **Ctrl + Shift + Space** for Tap-to-Toggle).
3. Create a folder on your PC (for example, `Documents\Cadence`) and download these files into that same folder:
   - **Download `CadenceBridge.ps1`**
   - **Download `Start-CadenceBridge.bat`** *(to launch manually)* **or** **Download `Enable-CadenceStartup.bat`** *(recommended—runs silently in the background every time Windows starts, with no admin permissions needed)*.
4. Double-click **`Enable-CadenceStartup.bat`** (or **`Start-CadenceBridge.bat`**).
   - If Windows SmartScreen displays *"Windows protected your PC"*, click **More info → Run anyway**.
5. Return to the **Windows Bridge** tab in Chrome or Edge:
   - If your browser prompts *"Allow this site to connect to devices on your local network?"*, click **Allow**.
   - Confirm the status changes to **Bridge connected** (click **Check Connection** if needed).
6. Click **Send Test Paste (3s)**, then immediately click inside Notepad, Slack, Word, or Outlook. Within 3 seconds, a test sentence will paste right at your cursor.

*(To stop Cadence from launching at Windows startup later, download and run **`Disable-CadenceStartup.bat`** from the **Windows Bridge** tab.)*

---

## Part 3: Everyday Dictation

1. Click **Launch Mini Pill** in the top-right corner to pop out the tiny always-on-top speaking indicator, then minimize the main Cadence window.
2. Click into any text box in any Windows application and use either trigger:
   - **Push-to-Talk (default `Left Ctrl + Win`)**: Hold both keys, speak naturally, and release to clean and paste immediately.
   - **Tap-to-Toggle (default `Ctrl + Shift + Space`)**: Tap once to start hands-free dictation, tap again when finished.
   - **Cancel (`Esc`)**: Press Escape while recording to discard without pasting.
3. **Personalize accuracy**: Open the **Vocabulary** tab anytime to add custom names, technical acronyms, or spoken text snippets (for example, saying *"my calendar link"* to insert a URL).
4. **Recover a missed paste**: The **Recent Clipboard Ring** on the **Dictate** tab temporarily keeps your last 20 utterances for one-click re-copy or re-paste—without cluttering your workflow with saved notes.
