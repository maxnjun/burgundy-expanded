import {cp, mkdir, readFile, writeFile, symlink, rename} from 'node:fs/promises';
import {spawnSync, execFileSync} from 'node:child_process';
import path from 'node:path';
import assert from 'node:assert/strict';

const root = process.cwd();
const git = args => execFileSync('git', args, {encoding: 'utf8'}).trim();
const ref = process.argv.slice(2).find(arg => arg.startsWith('--ref='))?.slice(6);
const sourceCommit = git(['rev-parse', '--verify', '--end-of-options', `${ref || 'HEAD'}^{commit}`]);
const runRoot = path.join(root, '.local-data/android', `export-${Date.now()}`);
const stage = path.join(runRoot,'app');
await mkdir(stage, {recursive: true});
const input = ref ? path.join(runRoot, 'source') : root;
if (ref) {
  // Package exactly this revision even when the developer checkout contains unfinished changes.
  await mkdir(input);
  const archive = path.join(runRoot, 'source.tar');
  git(['archive', '--format=tar', `--output=${archive}`, sourceCommit, 'src', 'public', 'mobile', 'scripts/prepare-runtime-assets.mjs', 'package.json', 'tsconfig.json']);
  execFileSync('tar', ['-xf', archive, '-C', input]);
  await symlink(path.join(root, 'node_modules'), path.join(input, 'node_modules'), process.platform === 'win32' ? 'junction' : 'dir');
  const cache = path.join(root, '.next/cache/runtime-assets');
  await cp(cache, path.join(input, '.next/cache/runtime-assets'), {recursive: true}).catch(error => {if (error.code !== 'ENOENT') throw error;});
}
const assets=spawnSync(process.execPath,["scripts/prepare-runtime-assets.mjs"],{cwd:input,stdio:"inherit"});
if(assets.status!==0)process.exit(assets.status??1);
const runtimeAssets=JSON.parse(await readFile(path.join(input,"src/app/runtime-assets.generated.json"),"utf8"));
const version = JSON.parse(await readFile(path.join(input,'mobile/version.json'), 'utf8'));
assert.deepEqual(version,JSON.parse(await readFile('mobile/version.json','utf8')),'Use the same APK version in the Android checkout and source revision');
assert(Number.isSafeInteger(version.versionCode) && version.versionCode > 0);
assert(version.onlineVersion==='source'||/^[a-f0-9]{40}$/.test(version.onlineVersion), 'Pin a compatible server SHA or use the current source commit');
const onlineVersion=version.onlineVersion==='source'?sourceCommit:version.onlineVersion;
assert(/^[a-f0-9]{40}$/.test(onlineVersion));
await cp(path.join(input,'src'), path.join(stage, 'src'), {recursive: true, filter: source => path.resolve(source) !== path.join(input,'src/app/api')});
const runtimeFiles=new Set(Object.values(runtimeAssets));
await cp(path.join(input,'public'), path.join(stage, 'public'), {recursive: true,filter:source=>{
  const file="/"+path.relative(path.join(input,'public'),source).split(path.sep).join("/");
  if(file.startsWith("/_art/"))return runtimeFiles.has(file);
  return !(file in runtimeAssets)&&!/(?:\/source|\/originals)(?:\/|$)|\/_preview_sheet\.png$/.test(file);
}});
await cp(path.join(input,'package.json'),path.join(stage,'package.json'));
const tsconfig=JSON.parse(await readFile(path.join(input,'tsconfig.json'),'utf8'));
tsconfig.exclude=[...(tsconfig.exclude??[]),'out'];
await writeFile(path.join(stage,'tsconfig.json'),JSON.stringify(tsconfig));
await symlink(path.join(root, 'node_modules'), path.join(stage, 'node_modules'), process.platform === 'win32' ? 'junction' : 'dir');
await writeFile(path.join(stage, 'next.config.mjs'), "export default {output:'export',trailingSlash:true};\n");
await cp(path.join(input,'mobile/runtime.tsx'), path.join(stage, 'src/app/native-runtime.tsx'));
await cp(path.join(input,'mobile/transport.ts'), path.join(stage, 'src/app/transport.ts'));
await cp(path.join(input,'mobile/native.css'), path.join(stage, 'src/app/native.css'));
const layoutFile = path.join(stage, 'src/app/layout.tsx');
const layout = await readFile(layoutFile, 'utf8');
assert(layout.includes('<DesignProvider>{children}'), 'Root layout changed: review Android integration');
await writeFile(layoutFile, 'import NativeRuntime from "./native-runtime";\nimport "./native.css";\n' + layout.replace('<DesignProvider>{children}', '<DesignProvider><NativeRuntime/>{children}'));
// The Android AI worker must be bundled into executable JavaScript for offline play.
const run = spawnSync(process.execPath, [path.join(root, 'node_modules/next/dist/bin/next'), 'build', stage, '--webpack'], {
  cwd: stage, stdio: 'inherit', env: {...process.env, NEXT_PUBLIC_GAME_VERSION: onlineVersion},
});
if (run.status !== 0) process.exit(run.status ?? 1);
// Copy this build only. Capacitor uses this exact directory, avoiding stale assets.
await writeFile(path.join(stage, 'out/android-build.json'), JSON.stringify({
  ...version, onlineVersion, sourceCommit, builtAt: new Date().toISOString(),
}));
const web = path.join(root, '.local-data/android/web');
try {
  await readFile(path.join(web, 'android-build.json'));
  await rename(web, path.join(root, '.local-data/android', `previous-web-${Date.now()}`));
} catch (error) {if (error.code !== 'ENOENT') throw error;}
await cp(path.join(stage, 'out'), web, {recursive: true, errorOnExist: true, force: false});
console.log(`Android offline web export: ${stage}/out`);
