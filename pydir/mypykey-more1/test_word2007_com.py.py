
import sys
import traceback
import winreg

print("=" * 65)
print(" Microsoft Word 2007 COM diagnostic")
print("=" * 65)

# ------------------------------------------------------------
# TEST 1: Check Word.Application ProgID in Windows registry
# ------------------------------------------------------------

print("\n[TEST 1] Checking COM registration...")

try:
    with winreg.OpenKey(
        winreg.HKEY_CLASSES_ROOT,
        r"Word.Application\CLSID"
    ) as key:
        clsid = winreg.QueryValue(key, None)

    print("[PASS] Word.Application is registered.")
    print("       CLSID:", clsid)

except Exception as e:
    print("[FAIL] Word.Application registration not found.")
    print("       Error:", repr(e))
    sys.exit(1)


# ------------------------------------------------------------
# TEST 2: Check COM activation
# ------------------------------------------------------------

print("\n[TEST 2] Creating Word COM instance...")

try:
    import pythoncom
    import win32com.client

    word = win32com.client.DispatchEx("Word.Application")

    print("[PASS] Word COM instance created.")

except Exception as e:
    print("[FAIL] COM activation failed.")
    print("       Error:", repr(e))
    traceback.print_exc()
    sys.exit(2)


# ------------------------------------------------------------
# TEST 3: Query Word Automation properties
# ------------------------------------------------------------

print("\n[TEST 3] Testing Automation communication...")

try:
    print("Name:", word.Name)
    print("Version:", word.Version)
    print("Documents.Count:", word.Documents.Count)

    print("[PASS] Word Automation is responding.")

except Exception as e:
    print("[FAIL] Automation call failed.")
    print("       Error:", repr(e))
    traceback.print_exc()


# ------------------------------------------------------------
# TEST 4: Retrieve document text
# ------------------------------------------------------------

print("\n[TEST 4] Testing document text retrieval...")

try:
    doc = word.Documents.Add()

    doc.Content.Text = (
        "WORD2007 COM TEST\r\n"
        "English test\r\n"
        "Chinese test: 中文测试\r\n"
    )

    result = doc.Content.Text

    print("[PASS] Document text retrieved.")
    print("Length:", len(result))
    print("Content:", repr(result))

except Exception as e:
    print("[FAIL] Document text retrieval failed.")
    print("Error:", repr(e))
    traceback.print_exc()


# ------------------------------------------------------------
# CLEANUP
# ------------------------------------------------------------

print("\n[CLEANUP] Closing test instance...")

try:
    word.Quit(SaveChanges=0)
    print("[PASS] Closed.")

except Exception as e:
    print("[WARNING] Cleanup failed:", repr(e))


print("\nDiagnostic finished.")
