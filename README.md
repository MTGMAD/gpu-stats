# GPU Stats

A lightweight, non-blocking GPU monitor for the GNOME top bar supporting **GNOME Shell 45 through 51** (Wayland and X11).

> **Note:** Currently supports **NVIDIA GPUs only** (via `nvidia-smi`). Vendor-neutral naming and modular architecture are in place for future AMD and Intel GPU support.

Inspired by [NVIDIA GPU Stats Tool](https://github.com/ethanwharris/gnome-nvidia-extension), rewritten from scratch to eliminate desktop/gaming micro-stutters, prevent Optimus laptop battery drain, and follow modern GNOME Shell & EGO review guidelines.

## Screenshots

### Desktop Top Bar & Dropdown
![GPU Stats on GNOME Desktop](screenshots/01%20-%20GPU%20Stats.png)

### Dropdown Menu & Preferences
| Dropdown (Metrics, Clocks/P-State & Top VRAM Processes) | Preferences (Libadwaita) |
| :---: | :---: |
| ![GPU Stats Dropdown](screenshots/02%20-%20GPU%20Stats%20Drop%20down.png) | ![GPU Stats Preferences](screenshots/03%20-%20GPU%20Stats%20Settings.png) |

## Key Features

- **Zero UI-Thread Stutter:** Uses asynchronous `Gio.Subprocess` (`communicate_utf8_async`) with a single-flight guard and `Gio.Cancellable` cleanup—no blocking calls on GNOME Shell's main thread.
- **Single-Call Polling:** Fetches GPU utilization, temperature, VRAM used/total, power draw, power limit, fan speed, clocks, P-state, driver version, and GPU name in **one** `nvidia-smi` invocation per refresh interval.
- **Optimus / Hybrid Laptop D3cold Protection:** Checks `/sys/bus/pci/devices/<slot>/power/runtime_status` asynchronously before spawning `nvidia-smi`. When the discrete GPU is `suspended`, polling is skipped so your laptop battery isn't drained by waking the dGPU.
- **On-Demand Top VRAM Processes:** Opening the dropdown menu displays the top GPU processes (both Graphics and Compute apps like Ollama, ComfyUI, games, and browsers) with their live VRAM usage—queried **only when the menu opens**, adding zero background overhead and never waking a suspended laptop GPU.
- **Clocks, P-State & Driver Info:** Displays live GPU/VRAM MHz clocks, power state (`P0`–`P8`), and driver version directly inside the dropdown header.
- **VRAM in GB or %:** Defaults to human-readable gigabytes (e.g., `11.2 / 16 GB`), with options for `GB (Used)` and `%`.
- **Astra-Style Vertical Bars (Optional):** Switch the top bar between **Numbers only (Bars off)**, **Vertical Bars (Astra-style)**, or **Vertical Bars + Numbers** in Preferences—rendered natively with HiDPI Cairo gauges.
- **Power Draw, Temperature Alerts & Opt-In Usage Color Coding:** Displays live wattage (e.g., `185W`) with configurable temperature alert thresholds (default `75°C` / `85°C`), plus an opt-in muted green / orange / red color scale across GPU %, VRAM, Fan %, Power (% of TDP), and Temperature.
- **Graceful Driver-Update Handling:** Clears live metrics to `N/A` if `nvidia-smi` fails (for example, after a driver update before rebooting) instead of freezing stale readings on screen.
- **Multi-GPU Ready:** Parses `nvidia-smi` row-by-row for single- and multi-GPU machines.

## Requirements

- GNOME Shell **45 – 51**
- **NVIDIA GPU** with proprietary or open-kernel drivers providing `nvidia-smi` on `PATH`

## Installation

### From Source (Local Testing)

```bash
cd ~/Downloads
git clone https://github.com/MTGMAD/gpu-stats.git
cd gpu-stats
make install
```

Then restart your GNOME session (log out and back in on Wayland) and enable the extension:

```bash
gnome-extensions enable gpu-stats@mtgmad.github.io
```

*(If you previously installed the earlier `nvidia-gpu-stats-revived@mtgmad.github.io` build, remove the old copy so you don't see duplicates: `gnome-extensions disable nvidia-gpu-stats-revived@mtgmad.github.io && rm -rf ~/.local/share/gnome-shell/extensions/nvidia-gpu-stats-revived@mtgmad.github.io`.)*

### Build an EGO Upload Package

```bash
make pack
```

This runs schema validation, EGO static checks, and unit tests, then outputs `dist/gpu-stats@mtgmad.github.io.zip` (excluding `gschemas.compiled` as required by extensions.gnome.org for GNOME 45+).

## Development & Verification

```bash
npm test              # Run unit tests (parser, pmon, PCI power helpers, formatters)
npm run check         # Run static EGO / GNOME 45-51 & dead-code checks
npm run validate-schema
make pack             # Build upload-ready EGO zip
```

## License

Licensed under the [GNU General Public License v3.0 or later](LICENSE).

Credits to the contributors of [`ethanwharris/gnome-nvidia-extension`](https://github.com/ethanwharris/gnome-nvidia-extension) for the original concept.
