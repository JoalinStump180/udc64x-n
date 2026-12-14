
my-py-keylogger:

- jcxkeylog2_exe.py ¡ª captures keyboard input and clipboard pastes, tracks the active window title, and writes timestamped records to a daily log.
- echtok3.py ¡ª captures text from focused UI Automation controls, tracks changes per control, and can save a full-text snapshot when a control or its window becomes unavailable.




--Installation--: 
just install python 3.12 and all the requirements package ,and run: python XXX.py 


use this command line to build them to bin : 
pyinstaller  --noconsole   --onefile --exclude-module PyQt5 --exclude-module PyQt6 --exclude-module PySide2 --exclude-module PySide6 echtok3_exe.py


goto :eof

old-versions dir :

.py files in these dir 's  _script_log_dir() can only used in case of python XXX.py,  but not the pyinstaller gen'd exe files. 