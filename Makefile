# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Contributors to NVIDIA GPU Stats Revived

UUID := nvidia-gpu-stats-revived@mtgmad.github.io
INSTALL_DIR := $(HOME)/.local/share/gnome-shell/extensions/$(UUID)

.PHONY: test check validate-schema pack install uninstall clean

test:
	npm test

check: validate-schema
	npm run check

validate-schema:
	glib-compile-schemas --strict --dry-run extension/schemas

pack: check test
	bash scripts/pack.sh

install: validate-schema
	rm -rf "$(INSTALL_DIR)"
	mkdir -p "$(INSTALL_DIR)"
	cp -r extension/* "$(INSTALL_DIR)/"
	glib-compile-schemas "$(INSTALL_DIR)/schemas"
	@echo "Installed to $(INSTALL_DIR)"
	@echo "Enable with: gnome-extensions enable $(UUID)"

uninstall:
	rm -rf "$(INSTALL_DIR)"
	@echo "Removed $(INSTALL_DIR)"

clean:
	rm -rf dist extension/schemas/gschemas.compiled
