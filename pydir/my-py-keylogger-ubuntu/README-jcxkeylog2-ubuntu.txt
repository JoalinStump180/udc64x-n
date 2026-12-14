jcxkeylog2_ubuntu.py — Ubuntu X11 adaptation
============================================

Target
------
Ubuntu running an Xorg/X11 desktop session. This script is not a Wayland
implementation. It must be started manually in the logged-in user's desktop
session; it is not configured as a service or hidden background process.

Ubuntu system packages
----------------------
sudo apt update
sudo apt install python3 python3-venv python3-pip python3-xlib xclip

Python environment
------------------
python3 -m venv ~/venvs/jcxkeylog2
source ~/venvs/jcxkeylog2/bin/activate
python -m pip install -r requirements-ubuntu.txt

If requirements-ubuntu.txt is in a different directory, pass its full path.

Run
---
python jcxkeylog2_ubuntu.py

Stop with Ctrl+C in the terminal.

Behavior retained from the Windows source
------------------------------------------
- In-memory typed-text buffer and backspace/space handling.
- Ctrl+V clipboard-paste capture and paste sanitization/truncation.
- Daily UTF-8 files in jcxkeylog2_ubuntu.py_output/:
    keyfile---YYYYMMDD.txt
    hash---YYYYMMDD.txt (path helper retained from source)
- Window-change flushes and timestamp/title prefixes.
- Existing text truncation/formatting functions.

Linux-specific changes
----------------------
- Removed unconditional pywin32 imports.
- X11 active-window title lookup uses _NET_ACTIVE_WINDOW and _NET_WM_NAME,
  with a WM_NAME/input-focus fallback.
- Single-instance protection uses fcntl.flock() on a per-user runtime lock.

Important privacy note
----------------------
This is a system-wide keyboard/clipboard capture utility. It can record
passwords, private messages, and other sensitive information. Use it only on
your own computer/session, with the desktop user's knowledge and permission.
Protect the output directory and do not run it on shared/public machines.
