import { spawnSync } from 'node:child_process';

/**
 * On Windows, the data folder holds the key that opens the saved passwords. The installer makes it
 * owned by Administrators and open only to Windows itself, Administrators and this service. If
 * someone made the folder before the install, or loosened it later, the service refuses to start
 * rather than keep secrets in a folder others can change (review L-2).
 */

/** Everyone, Users, Authenticated Users, Interactive, Guests. */
const BROAD = new Set(['S-1-1-0', 'S-1-5-32-545', 'S-1-5-11', 'S-1-5-4', 'S-1-5-32-546']);
/** SYSTEM, Administrators, TrustedInstaller. */
const OWNERS = new Set([
  'S-1-5-18',
  'S-1-5-32-544',
  'S-1-5-80-956008885-3418522649-1831038044-1853292631-2271478464',
]);
const WRITES =
  /(FullControl|Modify|Write|CreateFiles|AppendData|ChangePermissions|TakeOwnership|Delete)/;

const SCRIPT = String.raw`
$ErrorActionPreference = 'Stop'
$acl = Get-Acl -LiteralPath $env:MUNAXA_DATA
$sid = { param($n) try { $n.Translate([System.Security.Principal.SecurityIdentifier]).Value } catch { $n.Value } }
'owner|' + (& $sid ([System.Security.Principal.NTAccount]$acl.Owner))
foreach ($a in $acl.Access) { 'ace|' + (& $sid $a.IdentityReference) + '|' + $a.AccessControlType + '|' + $a.FileSystemRights }
`;

/** Answers why the folder is unsafe, or undefined when it is locked as the installer leaves it. */
export const judgeFolder = (lines: readonly string[]): string | undefined => {
  for (const line of lines) {
    const [kind, sid = '', type = '', rights = ''] = line.trim().split('|');
    if (kind === 'owner' && !OWNERS.has(sid)) return `owner ${sid}`;
    if (kind === 'ace' && type === 'Allow' && BROAD.has(sid) && WRITES.test(rights)) {
      return `${sid} can ${rights}`;
    }
  }
  return undefined;
};

export const checkDataFolder = (dataDir: string): string | undefined => {
  if (process.platform !== 'win32') return undefined;
  const shell = `${process.env['SystemRoot'] ?? 'C:\\Windows'}\\System32\\WindowsPowerShell\\v1.0\\powershell.exe`;
  const result = spawnSync(shell, ['-NoProfile', '-NonInteractive', '-Command', SCRIPT], {
    env: { ...process.env, MUNAXA_DATA: dataDir },
    encoding: 'utf8',
    windowsHide: true,
    timeout: 30_000,
  });
  if (result.status !== 0) return 'the folder permissions could not be read';
  return judgeFolder(result.stdout.split(/\r?\n/));
};
