Option Explicit
Dim fso, shell, folder, port, req, attempt, started, ready
Set fso = CreateObject("Scripting.FileSystemObject")
Set shell = CreateObject("WScript.Shell")
folder = fso.GetParentFolderName(WScript.ScriptFullName)
port = 8793
started = False
ready = False
For attempt = 8793 To 8803
  On Error Resume Next
  Set req = CreateObject("MSXML2.ServerXMLHTTP.6.0")
  req.setTimeouts 300,300,500,500
  req.open "GET", "http://127.0.0.1:" & attempt & "/", False
  req.send
  If Err.Number <> 0 Then
    Err.Clear
    port = attempt
    started = True
    Exit For
  End If
  If InStr(1,req.responseText,"VAEA Engineering Workbench",vbTextCompare)>0 Then
    port = attempt
    ready = True
    Exit For
  End If
  On Error GoTo 0
Next
If Not started And Not ready Then
  MsgBox "Ports 8793–8803 are occupied. Close an unused local server and try again.", 48, "Vayu Workbench"
  WScript.Quit 1
End If
If started Then
  shell.Run "cmd.exe /c " & Chr(34) & Chr(34) & folder & "\START_WINDOWS.bat" & Chr(34) & " " & port & Chr(34), 7, False
  For attempt = 1 To 30
    WScript.Sleep 300
    On Error Resume Next
    req.open "GET", "http://127.0.0.1:" & port & "/", False
    req.send
    If Err.Number = 0 Then
      If req.Status=200 Then
        ready = True
        Exit For
      End If
    End If
    Err.Clear
    On Error GoTo 0
  Next
End If
If ready Then
  shell.Run "http://127.0.0.1:" & port & "/", 1, False
Else
  MsgBox "The local workbench server did not start. Check that Node.js or Python 3 is installed; then open START_WINDOWS.bat for the error message.", 48, "Vayu Workbench"
End If
