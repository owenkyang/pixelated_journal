#!/usr/bin/env python3
"""
Pixel Room Sanctuary & Desk OS — Raspberry Pi GPIO Hardware Bridge

Maps 3 physical tactile momentary buttons and 1 status LED on a Raspberry Pi
directly to the local Desk OS REST API:

  - Button 1 (GPIO 17): Complete Top Task       -> POST /api/hardware/event { action: "complete_top_task" }
  - Button 2 (GPIO 27): Toggle Pomodoro Timer   -> POST /api/hardware/event { action: "toggle_pomodoro" }
  - Button 3 (GPIO 22): Cycle Mood / Desk Lamp  -> short press: "cycle_mood", long press (1.2s): "toggle_lamp"
  - Status LED (GPIO 23):
      * Solid ON  = All today's tasks complete!
      * Slow pulse = Pomodoro Focus session active
      * Off       = Idle / tasks remaining

Wiring (BCM numbering, internal pull-ups enabled):
  Each button connects between its GPIO pin and any GND pin.
  Status LED anode (+) -> 330 ohm resistor -> GPIO 23; cathode (-) -> GND.

Dependencies:
  pip3 install gpiozero requests
"""

from __future__ import annotations

import os
import signal
import sys
import threading
import time
from typing import Optional

import requests

try:
    from gpiozero import Button, LED
except ImportError:
    print(
        "[GPIO Bridge] 'gpiozero' is not installed. Run: sudo apt install python3-gpiozero "
        "or pip3 install gpiozero",
        file=sys.stderr,
    )
    sys.exit(1)


API_BASE = os.environ.get("SANCTUARY_API_URL", "http://localhost:3001").rstrip("/")
PIN_BTN_COMPLETE = int(os.environ.get("PIN_BTN_COMPLETE", "17"))
PIN_BTN_POMODORO = int(os.environ.get("PIN_BTN_POMODORO", "27"))
PIN_BTN_MOOD_LAMP = int(os.environ.get("PIN_BTN_MOOD_LAMP", "22"))
PIN_STATUS_LED = int(os.environ.get("PIN_STATUS_LED", "23"))
POLL_INTERVAL_SECONDS = float(os.environ.get("POLL_INTERVAL_SECONDS", "5.0"))


def send_hardware_event(action: str, source: str = "pi-gpio") -> Optional[dict]:
    """POST a physical hardware event to the Pixel Sanctuary server."""
    url = f"{API_BASE}/api/hardware/event"
    try:
        resp = requests.post(
            url,
            json={"action": action, "source": source},
            timeout=4,
        )
        resp.raise_for_status()
        data = resp.json()
        detail = data.get("detail") or data.get("message", "synced")
        print(f"[GPIO Bridge] Event '{action}' OK -> {detail}")
        return data
    except requests.RequestException as exc:
        print(f"[GPIO Bridge] Failed to send '{action}' to {url}: {exc}", file=sys.stderr)
        return None


def fetch_desk_summary() -> Optional[dict]:
    """Fetch current Desk OS summary to drive the physical status LED."""
    url = f"{API_BASE}/api/desk/summary"
    try:
        resp = requests.get(url, timeout=4)
        resp.raise_for_status()
        return resp.json()
    except requests.RequestException:
        return None


class DeskHardwareBridge:
    def __init__(self) -> None:
        self._stop = threading.Event()
        self._mood_btn_held = False

        # Active-low buttons using Raspberry Pi internal pull-up resistors
        self.btn_complete = Button(PIN_BTN_COMPLETE, pull_up=True, bounce_time=0.12)
        self.btn_pomodoro = Button(PIN_BTN_POMODORO, pull_up=True, bounce_time=0.12)
        self.btn_mood_lamp = Button(
            PIN_BTN_MOOD_LAMP, pull_up=True, bounce_time=0.12, hold_time=1.2
        )
        self.status_led = LED(PIN_STATUS_LED)

        # Bind button callbacks
        self.btn_complete.when_pressed = self._on_complete_pressed
        self.btn_pomodoro.when_pressed = self._on_pomodoro_pressed
        self.btn_mood_lamp.when_held = self._on_mood_lamp_held
        self.btn_mood_lamp.when_released = self._on_mood_lamp_released

    def _blink_ack(self, times: int = 2) -> None:
        """Quick tactile visual feedback on the status LED when a button triggers."""
        for _ in range(times):
            self.status_led.on()
            time.sleep(0.08)
            self.status_led.off()
            time.sleep(0.08)

    def _on_complete_pressed(self) -> None:
        print("[GPIO Bridge] Button 1 pressed -> complete_top_task")
        send_hardware_event("complete_top_task")
        self._blink_ack(2)

    def _on_pomodoro_pressed(self) -> None:
        print("[GPIO Bridge] Button 2 pressed -> toggle_pomodoro")
        send_hardware_event("toggle_pomodoro")
        self._blink_ack(1)

    def _on_mood_lamp_held(self) -> None:
        self._mood_btn_held = True
        print("[GPIO Bridge] Button 3 held -> toggle_lamp")
        send_hardware_event("toggle_lamp")
        self._blink_ack(3)

    def _on_mood_lamp_released(self) -> None:
        if self._mood_btn_held:
            self._mood_btn_held = False
            return
        print("[GPIO Bridge] Button 3 pressed -> cycle_mood")
        send_hardware_event("cycle_mood")
        self._blink_ack(1)

    def _poll_led_loop(self) -> None:
        """Keep the status LED synced with Pomodoro and task completion state."""
        while not self._stop.is_set():
            summary = fetch_desk_summary()
            if summary:
                pomodoro = summary.get("pomodoro") or {}
                total = int(summary.get("totalToday", 0))
                done = int(summary.get("completedToday", 0))

                if pomodoro.get("active"):
                    # Gentle blink while focus timer is active
                    self.status_led.blink(on_time=0.6, off_time=0.6, background=True)
                elif total > 0 and done >= total:
                    # Solid glow when all quests are complete
                    self.status_led.on()
                else:
                    self.status_led.off()
            self._stop.wait(POLL_INTERVAL_SECONDS)

    def run(self) -> None:
        print(
            f"[GPIO Bridge] Connected to {API_BASE} | "
            f"Complete=GPIO{PIN_BTN_COMPLETE}, Pomodoro=GPIO{PIN_BTN_POMODORO}, "
            f"Mood/Lamp=GPIO{PIN_BTN_MOOD_LAMP}, LED=GPIO{PIN_STATUS_LED}"
        )
        send_hardware_event("ping")

        poller = threading.Thread(target=self._poll_led_loop, daemon=True)
        poller.start()

        def handle_signal(_signum: int, _frame: object) -> None:
            print("\n[GPIO Bridge] Shutting down...")
            self._stop.set()
            self.status_led.off()

        signal.signal(signal.SIGINT, handle_signal)
        signal.signal(signal.SIGTERM, handle_signal)

        while not self._stop.is_set():
            time.sleep(0.5)


if __name__ == "__main__":
    DeskHardwareBridge().run()
