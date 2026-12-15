; Munaxa Attendance Connector installer (Inno Setup 6). Not code-signed (owner, 15 Dec 2026):
; Windows SmartScreen shows "Unknown publisher" once; choose "More info", then "Run anyway".
;
; It installs the program, makes the data folder readable only by Windows itself (SYSTEM) and
; administrators, registers the Windows service, starts it, and opens the settings page.

#ifndef AppVersion
  #define AppVersion "1.0.0"
#endif

[Setup]
AppId={{6F0C5E52-3B5D-4E8B-9B7E-2C6A4D1F8A31}
AppName=Munaxa Attendance Connector
AppVersion={#AppVersion}
AppPublisher=Munaxa
DefaultDirName={autopf}\Munaxa\Attendance Connector
DisableProgramGroupPage=yes
DisableDirPage=yes
PrivilegesRequired=admin
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
OutputDir=..\dist
OutputBaseFilename=MunaxaAttendanceConnectorSetup-{#AppVersion}
Compression=lzma2
SolidCompression=yes
WizardStyle=modern
UninstallDisplayName=Munaxa Attendance Connector
CloseApplications=no

[Languages]
Name: "en"; MessagesFile: "compiler:Default.isl"
Name: "ar"; MessagesFile: "compiler:Languages\Arabic.isl"

[Files]
Source: "..\dist\MunaxaAttendanceConnector.exe"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\dist\MunaxaAttendanceConnectorService.exe"; DestDir: "{app}"; Flags: ignoreversion
Source: "connector-service.xml"; DestDir: "{app}"; DestName: "MunaxaAttendanceConnectorService.xml"; Flags: ignoreversion
Source: "README.txt"; DestDir: "{app}"; Flags: ignoreversion isreadme

[Dirs]
Name: "{commonappdata}\Munaxa\Attendance Connector"

[Run]
; The service first, so its own account exists; then it runs as that virtual account
; (NT SERVICE\MunaxaAttendanceConnector), not as SYSTEM (review M-1).
Filename: "{app}\MunaxaAttendanceConnectorService.exe"; Parameters: "stop"; Flags: runhidden waituntilterminated
Filename: "{app}\MunaxaAttendanceConnectorService.exe"; Parameters: "uninstall"; Flags: runhidden waituntilterminated
Filename: "{app}\MunaxaAttendanceConnectorService.exe"; Parameters: "install"; Flags: runhidden waituntilterminated
Filename: "{sys}\sc.exe"; Parameters: "config MunaxaAttendanceConnector obj= ""NT SERVICE\MunaxaAttendanceConnector"""; Flags: runhidden waituntilterminated
; The folders: owned by Administrators, nothing inherited (review L-2). The parent is readable by
; users and changeable only by Windows and Administrators; the data folder is open only to Windows,
; Administrators and the service.
Filename: "{sys}\icacls.exe"; Parameters: """{commonappdata}\Munaxa"" /setowner *S-1-5-32-544 /C"; Flags: runhidden waituntilterminated
Filename: "{sys}\icacls.exe"; Parameters: """{commonappdata}\Munaxa"" /inheritance:r /grant:r *S-1-5-18:(OI)(CI)F *S-1-5-32-544:(OI)(CI)F *S-1-5-32-545:RX"; Flags: runhidden waituntilterminated
Filename: "{sys}\icacls.exe"; Parameters: """{commonappdata}\Munaxa\Attendance Connector"" /setowner *S-1-5-32-544 /T /C"; Flags: runhidden waituntilterminated
Filename: "{sys}\icacls.exe"; Parameters: """{commonappdata}\Munaxa\Attendance Connector"" /inheritance:r /grant:r *S-1-5-18:(OI)(CI)F *S-1-5-32-544:(OI)(CI)F ""NT SERVICE\MunaxaAttendanceConnector:(OI)(CI)M"" /T /C"; Flags: runhidden waituntilterminated
Filename: "{app}\MunaxaAttendanceConnectorService.exe"; Parameters: "start"; Flags: runhidden waituntilterminated
Filename: "http://localhost:8765"; Description: "Open the settings page"; Flags: postinstall shellexec nowait skipifsilent

[UninstallRun]
Filename: "{app}\MunaxaAttendanceConnectorService.exe"; Parameters: "stop"; Flags: runhidden waituntilterminated; RunOnceId: "StopService"
Filename: "{app}\MunaxaAttendanceConnectorService.exe"; Parameters: "uninstall"; Flags: runhidden waituntilterminated; RunOnceId: "RemoveService"
