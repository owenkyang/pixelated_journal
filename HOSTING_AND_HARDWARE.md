# Pixel Room Sanctuary & Desk OS — Hosting & Physical Hardware Guide

This guide walks through running your **Pixel Room Sanctuary** (`/`) and **Desk OS** (`/desk`) locally on macOS, self-hosting 24/7 on a **Raspberry Pi** with a miniature HDMI/touch display, hosting privately in the cloud, and wiring physical buttons, LEDs, or an **ESP32** directly to your companion.

---

## 1. Running Locally on macOS (Development & Everyday Use)

### Prerequisites
- **Node.js 22.5+ / Node 24** (uses Node's built-in `node:sqlite` — zero native compiler headaches on macOS or ARM Raspberry Pi!)

### Quick Start
```bash
# 1. Install dependencies
npm install

# 2. Start both the Vite dev client (5173) and Express + SQLite + WebSocket server (3001)
npm run dev
```

- **Room Sanctuary:** `http://localhost:5173/`
- **Desk OS (full screen / Pi preview):** `http://localhost:5173/desk`
- **Production build (single process on port 3001):**
  ```bash
  npm run build
  npm start
  # Open http://localhost:3001/ or http://localhost:3001/desk
  ```

All your personal data lives in a single portable SQLite file at `data/sanctuary.db` and uploaded mood board images live in `uploads/`. Back up those two paths and your entire sanctuary is safe.

---

## 2. Self-Hosting 24/7 on a Raspberry Pi + Mini Desk Display

A **Raspberry Pi 4 / Pi 5 / Pi Zero 2 W** paired with a **3.5"–7" landscape HDMI or DSI touch display** (e.g. `800×480` or `480×320`) turns Desk OS into a cozy, always-on Pokémon-style desktop companion.

### Step A: Clone & Build on the Pi
```bash
# Install Node 24 (e.g. via nvm or NodeSource)
curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.40.1/install.sh | bash
source ~/.bashrc
nvm install 24

# Copy or clone the repo onto your Pi
cd ~/pixelated_portfolio
npm install
npm run build
```

### Step B: Run the Server Automatically on Boot (`systemd`)
Create `/etc/systemd/system/sanctuary.service`:

```ini
[Unit]
Description=Pixel Room Sanctuary & Desk OS Server
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
User=pi
WorkingDirectory=/home/pi/pixelated_portfolio
Environment=NODE_ENV=production
Environment=PORT=3001
ExecStart=/home/pi/.nvm/versions/node/v24.13.1/bin/npm start
Restart=always
RestartSec=3

[Install]
WantedBy=multi-user.target
```

Enable and start the service:
```bash
sudo systemctl daemon-reload
sudo systemctl enable --now sanctuary.service
sudo systemctl status sanctuary.service
```

### Step C: Boot Straight into Desk OS Kiosk Mode
Make the kiosk launcher executable and add it to your Pi desktop autostart:
```bash
chmod +x ~/pixelated_portfolio/hardware/pi-kiosk.sh
sudo apt update && sudo apt install -y unclutter
```

For LXDE / Raspberry Pi OS (X11), add to `~/.config/lxsession/LXDE-pi/autostart`:
```text
@/home/pi/pixelated_portfolio/hardware/pi-kiosk.sh
```

> **Tip:** Opening `/desk?kiosk=1` automatically hides the viewport preview switcher and "Back to Room" chrome so your mini display stays pure, full-bleed Desk OS!

### Step D: Private Access Anywhere with Tailscale (No Port Forwarding!)
Install [Tailscale](https://tailscale.com/) on your Raspberry Pi, Mac, and phone so your personal journal, tasks, and room stay 100% private on your personal VPN mesh:
```bash
curl -fsSL https://tailscale.com/install.sh | sh
sudo tailscale up
```
Now visit `http://<your-pi-tailscale-name>:3001/` from your phone or laptop anywhere in the world — checking off a task on your phone instantly updates your Pi desk display over WebSockets!

---

## 3. Private Cloud Hosting (Fly.io or Railway with Persistent SQLite)

If you prefer a cloud server instead of a Raspberry Pi while keeping SQLite storage:

### Option A: Fly.io (with Persistent Volume)
1. Install `flyctl` and run `fly launch --no-deploy`.
2. Create a persistent 1 GB volume for SQLite & uploads:
   ```bash
   fly volumes create sanctuary_data --size 1 --region sjc
   ```
3. Mount it in `fly.toml`:
   ```toml
   [mounts]
     source = "sanctuary_data"
     destination = "/app/data"

   [env]
     PORT = "3001"
     NODE_ENV = "production"
   ```
4. Deploy with `fly deploy`. Consider placing Fly private networking, Tailscale, or HTTP Basic Auth in front of it since this is your personal sanctuary.

### Option B: Railway
1. Connect your repository in Railway.
2. Add a **Persistent Volume** mounted at `/app/data`.
3. Set Build Command: `npm install && npm run build`, Start Command: `npm start`, and `PORT=3001`.

---

## 4. Wiring Physical Buttons, LEDs & ESP32 Electronics

Your server exposes two clean hardware-friendly endpoints:
- **`GET /api/desk/summary`** — Lightweight JSON snapshot (`greeting`, `briefing`, `tasks`, `completedToday`, `totalToday`, `characterMood`, `pomodoro`, `ambient`, `lastHardwareEvent`).
- **`POST /api/hardware/event`** — Accepts JSON `{ "action": "<action>", "source": "pi-gpio" }`, mutates state in SQLite, and broadcasts an instant WebSocket update to both `/` and `/desk`.

Supported `action` values:
| Action | What it does |
| --- | --- |
| `complete_top_task` | Marks the highest-priority incomplete task as done and makes your companion celebrate! |
| `next_task` | Highlights / announces the next active task on Desk OS. |
| `toggle_pomodoro` | Starts or pauses the shared 25:00 / 05:00 Pomodoro focus timer. |
| `cycle_mood` | Cycles your companion's current mood (`energized` → `focused` → `cozy` → `happy` → `reflective` → `tired`). |
| `toggle_lamp` | Flips the warm pixel desk lamp in your room & Desk OS. |
| `ping` | Heartbeat check that updates the Hardware Link status pill. |

### A. Raspberry Pi Direct GPIO (`hardware/gpio_bridge.py`)

**Suggested Wiring (BCM Pin Numbers):**
```text
Button 1 (Complete Top Task)  ── GPIO 17 (Pin 11) ──[ Tactile Switch ]── GND (Pin 9)
Button 2 (Toggle Pomodoro)    ── GPIO 27 (Pin 13) ──[ Tactile Switch ]── GND (Pin 14)
Button 3 (Mood / Hold=Lamp)   ── GPIO 22 (Pin 15) ──[ Tactile Switch ]── GND (Pin 20)
Status LED                    ── GPIO 23 (Pin 16) ──[ 330Ω ]──|>|── GND (Pin 6)
```

Run the bridge:
```bash
sudo apt install -y python3-gpiozero python3-requests
python3 ~/pixelated_portfolio/hardware/gpio_bridge.py
```

(Optional) Run `gpio_bridge.py` as a second `systemd` service so your physical desk buttons work immediately on boot.

### B. ESP32 / MicroPython Wireless Desk Macro Pad
Want a wireless 3D-printed tactile button box or rotary encoder sitting next to your keyboard? Flash an **ESP32** with MicroPython and POST straight to your Sanctuary server over Wi-Fi:

```python
import urequests

SANCTUARY_URL = "http://192.168.1.42:3001/api/hardware/event"

def trigger_action(action):
    res = urequests.post(
        SANCTUARY_URL,
        json={"action": action, "source": "esp32-macropad"},
    )
    print(res.status_code, res.text)
    res.close()

# Call trigger_action("complete_top_task") or trigger_action("toggle_pomodoro") on button interrupt!
```

### C. Testing Hardware Events Without Any Hardware
Open `/desk` in your browser and click the **Hardware Link** status pill in the bottom-right corner to open the built-in **Test Button** drawer — you can fire `complete_top_task`, `toggle_pomodoro`, `cycle_mood`, `toggle_lamp`, and `ping` directly and watch both Desk OS and the Pixel Room update live!
