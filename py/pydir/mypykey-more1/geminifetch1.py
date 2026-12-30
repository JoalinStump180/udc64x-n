import time
import pythoncom
import win32com.client
import win32gui


from typing import Optional

def fetch_current_word2007_text(target_hwnd: Optional[int] = None):
    """Fetch (text, caret_pos, doc_title) from Word 2007 via COM.

    If target_hwnd is None, uses the current foreground window.
    Returns None if COM is unavailable or no matching Word window is active.
    """
    hwnd = target_hwnd or win32gui.GetForegroundWindow()
    win_title = win32gui.GetWindowText(hwnd) if hwnd else ""

    com_inited = False
    try:
        pythoncom.CoInitialize()
        com_inited = True

        for _ in range(3):
            try:
                app = win32com.client.GetActiveObject("Word.Application")
                if app.Documents.Count <= 0:
                    return None

                doc = app.ActiveDocument
                doc_name = doc.Name or ""

                # Word 2007 has no ActiveWindow.Hwnd; match window caption against doc name
                # when a foreground title is available.
                if win_title and doc_name and doc_name not in win_title:
                    return None

                text = doc.Content.Text or ""
                caret = None
                try:
                    caret = int(app.Selection.Start)
                except Exception:
                    pass

                return text, caret, doc_name

            except pythoncom.com_error as exc:
                hr = getattr(exc, "hresult", None)
                # Retry briefly on RPC busy / call-rejected errors
                if hr in (-2147418111, -2147417846, -2147352567):
                    time.sleep(0.06)
                    continue
                raise
            except Exception:
                return None

        return None
    finally:
        if com_inited:
            try:
                pythoncom.CoUninitialize()
            except Exception:
                pass


if __name__ == "__main__":
    time.sleep(1.5)  # Switch to your Word 2007 window after running
    result = fetch_current_word2007_text()
    if result is None:
        print("Could not fetch text from current Word 2007 window via COM.")
    else:
        text, caret, doc_name = result
        print(f"Document : {doc_name}")
        print(f"Caret    : {caret}")
        print(f"Length   : {len(text)}")
        print(f"Preview  : {text[:200]!r}")