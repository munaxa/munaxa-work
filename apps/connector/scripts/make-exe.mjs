// Puts dist/connector.cjs inside a copy of the node.exe running this script, as one file:
// dist/MunaxaAttendanceConnector.exe (Node "single executable application"). Run on Windows,
// with the same Node version the connector is tested on. The file is not code-signed (owner,
// 15 Dec 2026): Windows shows "Unknown publisher" once, at install.
import { execFileSync } from 'node:child_process';
import { copyFileSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { Data, NtExecutable, NtExecutableResource, Resource } from 'resedit';

const require = createRequire(import.meta.url);
const blob = 'dist/connector.blob';
const exe =
  process.platform === 'win32'
    ? 'dist/MunaxaAttendanceConnector.exe'
    : 'dist/munaxa-attendance-connector';

writeFileSync(
  'dist/sea-config.json',
  JSON.stringify({
    main: 'dist/connector.cjs',
    output: blob,
    disableExperimentalSEAWarning: true,
    useSnapshot: false,
    // Embed the V8 code cache: the .exe carries the compiled (bytecode) form of the bundle, not
    // only its text. This also makes the program start a little faster.
    useCodeCache: true,
  }),
);
execFileSync(process.execPath, ['--experimental-sea-config', 'dist/sea-config.json'], {
  stdio: 'inherit',
});
copyFileSync(process.execPath, exe);
execFileSync(
  process.execPath,
  [
    require.resolve('postject/dist/cli.js'),
    exe,
    'NODE_SEA_BLOB',
    blob,
    '--sentinel-fuse',
    'NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2',
    '--overwrite',
  ],
  { stdio: 'inherit' },
);
// After the code is in: postject cannot read a file that resedit has rewritten.
if (process.platform === 'win32') brand(exe);
process.stdout.write(`${exe} written\n`);

/**
 * The Munaxa Work icon and name on the program, in place of Node's (owner, 22 Dec 2026), so
 * Explorer, Task Manager and the file's Properties say Munaxa. Done after the code is in; resedit keeps every resource, the code's own included.
 * Node's own signature is dropped here; the file was never going to be signed (see above).
 */
function brand(file) {
  const pe = NtExecutable.from(readFileSync(file), { ignoreCert: true });
  const res = NtExecutableResource.from(pe);
  const icon = Data.IconFile.from(readFileSync('installer/brand/munaxa-connector.ico'));
  const groups = Resource.IconGroupEntry.fromEntries(res.entries);
  if (groups.length === 0) throw new Error('node.exe has no icon to replace.');
  for (const g of groups) {
    Resource.IconGroupEntry.replaceIconsForResource(
      res.entries,
      g.id,
      g.lang,
      icon.icons.map((i) => i.data),
    );
  }
  const version = (process.env.CONNECTOR_VERSION ?? '1.0.0').split('.').map(Number);
  for (const info of Resource.VersionInfo.fromEntries(res.entries)) {
    info.setFileVersion(version[0] ?? 1, version[1] ?? 0, version[2] ?? 0, 0);
    info.setProductVersion(version[0] ?? 1, version[1] ?? 0, version[2] ?? 0, 0);
    for (const lang of info.getAllLanguagesForStringValues()) {
      info.setStringValues(lang, {
        CompanyName: 'Munaxa',
        FileDescription: 'Munaxa Attendance Connector',
        ProductName: 'Munaxa Attendance Connector',
        InternalName: 'MunaxaAttendanceConnector',
        OriginalFilename: 'MunaxaAttendanceConnector.exe',
        LegalCopyright: 'Munaxa',
        FileVersion: version.join('.'),
        ProductVersion: version.join('.'),
      });
    }
    info.outputToResourceEntries(res.entries);
  }
  res.outputResource(pe);
  writeFileSync(file, Buffer.from(pe.generate()));
}
