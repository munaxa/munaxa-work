Munaxa Attendance Connector
===========================

What it does
  Reads fingerprint punches from your attendance software's database (it only reads, it never
  writes) and sends them to Munaxa Work over HTTPS. It runs as the Windows service
  "Munaxa Attendance Connector" and starts with Windows, even when nobody is signed in.

Settings
  Open http://localhost:8765 on this computer. The page opens only on this computer.
  The first time, choose a password (at least 10 characters).

  1. Database: where your fingerprint software keeps its punches (ZKTime / ZKTime.NET,
     ZKBio Time, a view or table your IT made, or your own SELECT), or ZKBio Time / BioStar 2
     through their web address. Press "Save and test".
     For a view of your own database, DATABASE-VIEW-GUIDE.txt in this folder has the SQL to
     create the view and a read-only login, and the exact settings to type.
  2. Munaxa connection: paste the connection key. Make it in Munaxa Work:
     Attendance > Fingerprint devices > Connection keys > New key. Press "Save and test".
  3. Sync settings: how often to send (5 minutes by default) and from which date.
  4. Employees check: every person on the devices needs their employee number from Munaxa
     Work, as it is (EMP-222 or 222) or without letters and dashes (EMP-2023-000004 is
     2023000004).

Forgot the password?
  An administrator on this computer opens Command Prompt as administrator and runs:
    "C:\Program Files\Munaxa\Attendance Connector\MunaxaAttendanceConnector.exe" reset-password
    sc stop MunaxaAttendanceConnector
    sc start MunaxaAttendanceConnector
  Then open http://localhost:8765 straight away and choose a new password.

Where things are kept
  C:\ProgramData\Munaxa\Attendance Connector
    config.json    settings (passwords and the key are encrypted)
    secret.key     the key that opens them (only Windows itself and administrators can read
                   this folder)
    connector.db   punches waiting to be sent, and the activity log (90 days)
    logs\          the service's own log

Access files
  The service runs as its own Windows account (NT SERVICE\MunaxaAttendanceConnector), not as
  SYSTEM. An Access file under C:\Program Files can be read as it is. If the file is in a
  person's own folder, give that account Read on it, or move it. Network paths are refused.

Install note
  The installer is not code-signed. If Windows says "Windows protected your PC", choose
  "More info", then "Run anyway".
