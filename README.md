# NVIDIA GPU Stats Revived

A lightweight, non-blocking GNOME Shell extension that displays live NVIDIA GPU metrics in the top bar for **GNOME 45 through 51** (Wayland and X11).

Inspired by [NVIDIA GPU Stats Tool](https://github.com/ethanwharris/gnome-nvidia-extension), rebuilt from the ground up to fix desktop/gaming micro-stutters, prevent Optimus laptop battery drain, and follow modern GNOME Shell & EGO review guidelines.

## Key Features

- **Zero UI-Thread Stutter:** Uses asynchronous `Gio.Subprocess` (`communicate_utf8_async`) with a single-flight guard and `Gio.Cancellable` cleanup—no blocking calls on GNOME Shell's main thread.
- **Single-Call Polling:** Fetches GPU utilization, temperature, VRAM used/total, power draw, power limit, fan speed, and GPU name in **one** `nvidia-smi` invocation per refresh interval.
- **Optimus / Hybrid Laptop D3cold Protection:** Checks `/sys/bus/pci/devices/<slot>/power/runtime_status` asynchronously before spawning `nvidia-smi`. When the discrete GPU is `suspended`, polling is skipped so your laptop battery isn't drained by waking the dGPU.
- **VRAM in GB or %:** Defaults to human-readable gigabytes (e.g., `11.2 / 16 GB`), with options for `GB (Used)` and `%`—ideal for local AI models, rendering, and gaming.
- **Power Draw, Temperature Alerts & Opt-In Usage Color Coding:** Displays live wattage (e.g., `185W`) with configurable temperature alert thresholds (default `75°C` / `85°C`), plus an optional muted green / orange / red color scale across GPU %, VRAM, Fan %, Power (% of TDP), and Temperature.
- **Astra-Style Vertical Bars (Optional):** Switch the top bar between **Numbers only (Bars off)**, **Vertical Bars (Astra-style)**, or **Vertical Bars + Numbers** in Preferences—rendered natively with HiDPI Cairo gauges.
- **Graceful Driver-Update Handling:** Clears live metrics to `N/A` if `nvidia-smi` fails (for example, after a driver update before rebooting) instead of freezing stale readings on screen.
- **Modern Libadwaita Preferences & Quick Dropdown Toggles:** Pin or unpin any metric directly from the top-bar dropdown or customize polling, layout, formatting, thresholds, and Optimus behavior in Preferences.
- **Multi-GPU Ready:** Parses `nvidia-smi` row-by-row for single- and multi-GPU machines.

## Requirements

- GNOME Shell **45 – 51**
- Proprietary or open-kernel NVIDIA drivers providing `nvidia-smi` on `PATH`

*(Legacy `nvidia-settings` and Bumblebee/`optirun` hooks have been intentionally dropped for Wayland reliability and simplicity.)*

## Installation

### From Source (Local Testing)

```bash
git clone https://github.com/MTGMAD/nvidia-gpu-stats-revived.git
cd nvidia-gpu-stats-revived
make install
```

Then restart your GNOME session (log out and back in on Wayland) and enable the extension:

```bash
gnome-extensions enable nvidia-gpu-stats-revived@mtgmad.github.io
```

### Build an EGO Upload Package

```bash
make pack
```

This runs schema validation, EGO static checks, and unit tests, then outputs `dist/nvidia-gpu-stats-revived@mtgmad.github.io.zip` (excluding `gschemas.compiled` as required by extensions.gnome.org for GNOME 45+).

## Development & Verification

```bash
npm test              # Run unit tests (parser, PCI power helpers, formatters)
npm run check         # Run static EGO / GNOME 45-51 compliance checks
npm run validate-schema
make pack             # Build upload-ready EGO zip
```

## License

Licensed under the [GNU General Public License v3.0 or later](LICENSE).

Credits to the contributors of [`ethanwharris/gnome-nvidia-extension`](https://github.com/ethanwharris/gnome-nvidia-extension) for the original concept.
