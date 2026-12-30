JCXKEYLOG2 + ECHTOK3
====================

Two Windows text-capture utilities. They use different capture methods.

1) jcxkeylog2_exe.py
--------------------
Captures keyboard input and clipboard pastes. It also records the active
window title when the foreground window changes.

Output:
  jcxkeylog2_exe.py_output\
    keyfile-YYYYMMDD.txt
    hash---YYYYMMDD.txt

The log is written as UTF-8. Long pasted text is limited/truncated, and
large code/function blocks may be shortened by the built-in formatter.

2) echtok3.py
-------------
Uses Windows UI Automation (UIA) to read the currently focused control's
text. It keeps a separate text baseline and change-segment list for each
tracked control. It samples after relevant keyboard/caret activity and
mouse clicks.

Shortcuts / automatic dumps:
  Ctrl+Enter  - print/log the current control's recorded change segments.
  Window close - save the last captured full text for controls belonging
                 to the closed top-level window.

Output:
  echtok3.py_output\
    keyfile.txt
    YYYYMMDD_HHMMSS_microseconds.txt

The timestamped dump contains the last captured full text and, when
available, the recorded change segments. UIA support varies by application;
some controls (especially browser/web composers) may expose incomplete or
unavailable text.

REQUIREMENTS
------------
- Windows 10/11, 64-bit Python 3.9.
- jcxkeylog2_exe.py:
    pip install pyperclip pynput pywin32
- echtok3.py:
    pip install pywin32 uiautomation comtypes
    pip install psutil     (optional; improves process-name detection)

RUNNING
-------
Run the desired script from a terminal, preferably elevated
(Run as Administrator):

  python jcxkeylog2_exe.py
  python echtok3.py

Keep the terminal open while the program is running. Press Ctrl+C to stop.

IMPORTANT NOTES
---------------
- Both scripts install system-wide keyboard hooks and can capture sensitive
  text. Use them only on your own computer and only where you have permission.
  Protect the output folders; logs may contain passwords, private messages,
  or other confidential information.
- The current source versions use the SAME Windows single-instance mutex
  name. Consequently, running one can prevent the other from starting.
  To run both at once, give each script a different mutex name.
- Output folders are created beside the script (or beside the executable
  when packaged). Keep backups if the logs are important.
