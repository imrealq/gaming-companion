# Changelog

All notable changes to this project will be documented in this file. See [commit-and-tag-version](https://github.com/absolute-version/commit-and-tag-version) for commit guidelines.

## [0.1.3](///compare/companion-v0.1.2...companion-v0.1.3) (2026-11-09)

### Bug Fixes

* **companion:** let a launch of another version replace the running instance 62bb9cc

## [0.1.2](///compare/companion-v0.1.1...companion-v0.1.2) (2026-11-09)

## [0.1.1](///compare/companion-v0.1.0...companion-v0.1.1) (2026-11-09)

### Features

* **companion:** choose the game during setup, DST by default 73c0ec9

## 0.1.0 (2026-11-09)

### Features

* **companion:** add answer evaluation harness, CLI and question set 50a23d5
* **companion:** add app package, card schema, model seam and answer loop 2b34dd3
* **companion:** add AppImage packaging, secrets test, README and task status 1441c78
* **companion:** add key setup, overlay shell, renderer states and follow-ups fdf6b8c
* **companion:** show the last card again when the overlay reopens 1317eab
* **companion:** version releases from commits and show the version in the overlay and log c7cdbba

### Bug Fixes

* **companion:** build follow-ups from item names without drop rates or counts c0230cb
* **companion:** check a new key before saving it and let it replace OLLAMA_API_KEY 1944f8a
* **companion:** let Esc and the hotkey hide the key screen 2bb106c
* **companion:** poll the cursor so a pinned card takes clicks on Linux fad399a
* **companion:** relaunch with --ozone-platform=x11 so the AppImage runs on XWayland fa17a43
* **companion:** run a single instance and keep the relaunched app off the terminal e67857d
* **companion:** tell the model the card language detected from the question 3036d6d
* **companion:** use gemma4:31b with explicit card shapes after spike S2 4705906
