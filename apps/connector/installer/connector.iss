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
; The Munaxa Work look (owner, 22 Dec 2026): maroon side picture and band, white Munaxa logo.
; The pictures come from brand\make-images.py; Windows picks the size that fits the screen.
WizardImageFile=brand\wizard-100.bmp,brand\wizard-125.bmp,brand\wizard-150.bmp,brand\wizard-175.bmp,brand\wizard-200.bmp,brand\wizard-250.bmp
WizardSmallImageFile=brand\wizard-small-100.bmp,brand\wizard-small-125.bmp,brand\wizard-small-150.bmp,brand\wizard-small-175.bmp,brand\wizard-small-200.bmp,brand\wizard-small-250.bmp
WizardImageStretch=no
SetupIconFile=brand\munaxa-connector.ico
UninstallDisplayIcon={app}\MunaxaAttendanceConnector.exe
UninstallDisplayName=Munaxa Attendance Connector
CloseApplications=no

[Languages]
Name: "en"; MessagesFile: "compiler:Default.isl"
Name: "ar"; MessagesFile: "compiler:Languages\Arabic.isl"

[CustomMessages]
en.OpenSettings=Open the settings page
ar.OpenSettings=افتح صفحة الإعدادات

[Files]
Source: "..\dist\MunaxaAttendanceConnector.exe"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\dist\MunaxaAttendanceConnectorService.exe"; DestDir: "{app}"; Flags: ignoreversion
Source: "connector-service.xml"; DestDir: "{app}"; DestName: "MunaxaAttendanceConnectorService.xml"; Flags: ignoreversion
Source: "README.txt"; DestDir: "{app}"; Flags: ignoreversion isreadme
Source: "database-view-guide.txt"; DestDir: "{app}"; DestName: "DATABASE-VIEW-GUIDE.txt"; Flags: ignoreversion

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
Filename: "http://localhost:8765"; Description: "{cm:OpenSettings}"; Flags: postinstall shellexec nowait skipifsilent

[UninstallRun]
Filename: "{app}\MunaxaAttendanceConnectorService.exe"; Parameters: "stop"; Flags: runhidden waituntilterminated; RunOnceId: "StopService"
Filename: "{app}\MunaxaAttendanceConnectorService.exe"; Parameters: "uninstall"; Flags: runhidden waituntilterminated; RunOnceId: "RemoveService"

[Code]
// Work colours (Inno takes them as $BBGGRR): maroon #370B1F, deep maroon #511531,
// brand #6E1E43, rose #F0D6DE, page grey #F6F4F5, pale rose #FBF2F6.
procedure InitializeWizard;
begin
  WizardForm.Color := $F5F4F6;
  // The band at the top of the middle screens: maroon, white title.
  WizardForm.MainPanel.Color := $1F0B37;
  WizardForm.PageNameLabel.Font.Color := clWhite;
  WizardForm.PageDescriptionLabel.Font.Color := $DED6F0;
  WizardForm.InnerPage.Color := clWhite;
  // The first and last screens: pale rose beside the maroon picture, maroon heading.
  WizardForm.WelcomePage.Color := $F6F2FB;
  WizardForm.WelcomeLabel1.Font.Color := $1F0B37;
  WizardForm.FinishedPage.Color := $F6F2FB;
  WizardForm.FinishedHeadingLabel.Font.Color := $1F0B37;
  WizardForm.FinishedLabel.Font.Color := $261043;
  WizardForm.RunList.Color := $F6F2FB;
  WizardForm.ReadyLabel.Font.Color := $261043;
  WizardForm.StatusLabel.Font.Color := $431E6E;
end;
