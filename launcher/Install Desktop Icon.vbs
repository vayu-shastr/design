Option Explicit
Dim fso, shell, folder, link
Set fso = CreateObject("Scripting.FileSystemObject")
Set shell = CreateObject("WScript.Shell")
folder = fso.GetParentFolderName(WScript.ScriptFullName)
Set link = shell.CreateShortcut(shell.SpecialFolders("Desktop") & "\Vayu Engineering Workbench.lnk")
link.TargetPath = shell.ExpandEnvironmentStrings("%SystemRoot%") & "\System32\wscript.exe"
link.Arguments = """" & folder & "\Vayu Workbench.vbs"""
link.WorkingDirectory = folder
link.IconLocation = folder & "\workbench.ico,0"
link.Description = "Open the Vayu engineering workbench"
link.Save
MsgBox "Desktop icon installed. Keep this folder in its current location, then double-click Vayu Engineering Workbench.", 64, "Vayu Workbench"
