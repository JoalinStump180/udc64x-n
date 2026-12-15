import time
import pythoncom
import win32com.client
import win32gui


def fetch_word_text_com(target_hwnd=None, debug=True):
    hwnd = target_hwnd or win32gui.GetForegroundWindow()
    win_title = win32gui.GetWindowText(hwnd) if hwnd else ""

    com_inited = False
    try:
        pythoncom.CoInitialize()
        com_inited = True

        for attempt in range(3):
            try:
                app = win32com.client.GetActiveObject("Word.Application")
                if app.Documents.Count <= 0:
                    if debug:
                        print("[DBG] Documents.Count == 0")
                    return None

                doc = app.ActiveDocument
                doc_name = doc.Name or ""
                text = doc.Content.Text or ""

                caret = None
                try:
                    caret = int(app.Selection.Start)
                except Exception:
                    pass

                if debug:
                    print(f"[DBG] win_title={win_title!r} doc_name={doc_name!r} len={len(text)}")

                return text, caret, doc_name

            except pythoncom.com_error as exc:
                hr = getattr(exc, "hresult", None)
                if debug:
                    print(f"[DBG] com_error attempt={attempt} hr={hr} exc={exc!r}")
                if hr in (-2147418111, -2147417846, -2147352567):
                    time.sleep(0.06)
                    continue
                return None
            except Exception as exc:
                if debug:
                    print(f"[DBG] error attempt={attempt}: {type(exc).__name__}: {exc}")
                return None

        return None
    finally:
        if com_inited:
            try:
                pythoncom.CoUninitialize()
            except Exception:
                pass


if __name__ == "__main__":
    time.sleep(1.5)  # Switch to Word after starting
    res = fetch_word_text_com(debug=True)
    if res is None:
        print("Could not fetch text via COM.")
    else:
        text, caret, doc_name = res
        print(f"Document : {doc_name}")
        print(f"Caret    : {caret}")
        print(f"Length   : {len(text)}")
        print(f"Preview  : {text[:200]!r}")