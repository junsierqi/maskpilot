import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import test from "node:test";
import ts from "typescript";
import { artifactDirectory, artifactPath, engineeringEnvironment, resolveEngineeringOutput } from "../scripts/artifacts/paths.mjs";

test("engineering environment canonicalizes relative output overrides before child consumption", () => {
  const root = mkdtempSync(join(artifactDirectory("tests"), "relative-environment-"));
  const moduleUrl = new URL("../scripts/artifacts/environment.mjs", import.meta.url).href;
  const keys = ["MASKPILOT_APP_DATA", "MASKPILOT_ELECTRON_USER_DATA", "MASKPILOT_DESKTOP_READY_FILE", "MASKPILOT_DESKTOP_PHASE_FILE", "MASKPILOT_LOCAL_API_READY_FILE"];
  const expected = Object.fromEntries(keys.map((key, index) => [key, join(root, "output-" + index)]));
  const env = engineeringEnvironment();
  for (const key of keys) env[key] = relative(process.cwd(), expected[key]);
  const script = `import ${JSON.stringify(moduleUrl)};
    import { mkdirSync, writeFileSync } from 'node:fs';
    console.log(JSON.stringify(Object.fromEntries(${JSON.stringify(keys)}.map(key => [key, process.env[key]]))));
    mkdirSync(process.env.MASKPILOT_APP_DATA); writeFileSync(process.env.MASKPILOT_APP_DATA + '/marker', 'owned');`;
  try {
    const child = spawnSync(process.execPath, ["--input-type=module", "-e", script], {
      cwd: root, env, encoding: "utf8", windowsHide: true, timeout: 10000
    });
    assert.equal(child.status, 0, child.stderr);
    assert.deepEqual(JSON.parse(child.stdout), expected);
    assert.equal(readFileSync(join(expected.MASKPILOT_APP_DATA, "marker"), "utf8"), "owned");
    assert.equal(existsSync(join(root, "artifacts")), false);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test("maintained native fixtures do not write to runtime-relative literal or embedded paths", () => {
  const writers=new Set(["writeFile","writeFileSync","mkdir","mkdirSync","publishAcceptanceJson"]),hits=[];
  function oldRoot(node){
    if(!node)return false;
    if(ts.isStringLiteral(node)||ts.isNoSubstitutionTemplateLiteral(node))return node.text==="runtime"||node.text.startsWith("runtime/");
    if(ts.isTemplateExpression(node))return node.head.text.startsWith("runtime/");
    if(ts.isBinaryExpression(node))return oldRoot(node.left);
    if(ts.isCallExpression(node)&&ts.isIdentifier(node.expression)&&["join","resolve"].includes(node.expression.text))return oldRoot(node.arguments[0]);
    return false;
  }
  for(const name of readdirSync("tests").filter(name=>name.endsWith("-product.mjs"))){
    const file=join("tests",name),source=ts.createSourceFile(file,readFileSync(file,"utf8"),ts.ScriptTarget.Latest,true);
    function visit(node){
      if(ts.isCallExpression(node)){
        const called=ts.isIdentifier(node.expression)?node.expression.text:ts.isPropertyAccessExpression(node.expression)?node.expression.name.text:"";
        if(writers.has(called)&&oldRoot(node.arguments[0]))hits.push(file+":"+node.getStart(source));
      }
      if((ts.isStringLiteral(node)||ts.isNoSubstitutionTemplateLiteral(node))&&/writeFile\(['"`]runtime\//u.test(node.text))hits.push(file+":embedded");
      ts.forEachChild(node,visit);
    }
    visit(source);
  }
  assert.deepEqual(hits,[],"Source-only writer inventory includes template expressions and embedded child scripts");
});

test("engineering outputs reject outside paths, traversal and linked ancestors before writing", () => {
  const fixture=mkdtempSync(join(artifactDirectory("tests"),"output-confinement-")),repo=join(fixture,"project"),outside=join(fixture,"outside");
  mkdirSync(repo);mkdirSync(outside);mkdirSync(join(repo,"artifacts/tests"),{recursive:true});
  try {
    for(const value of [outside,join(repo,"random"),"../outside","artifacts/tests/../packages/candidate","artifacts/other/candidate",""])assert.throws(()=>resolveEngineeringOutput(value,{repository:repo}),/Engineering output/);
    const expected=join(repo,"artifacts/tests/space and unicode-测试/new/result.json");
    assert.equal(resolveEngineeringOutput("artifacts/tests/space and unicode-测试/new/result.json",{repository:repo}),expected);
    assert.equal(existsSync(dirname(expected)),false,"validation must not create output");
    if(process.platform==="win32"){
      const caseVariant=join(repo.toUpperCase(),"ARTIFACTS","TESTS","case-valid.json");
      assert.equal(resolveEngineeringOutput(caseVariant,{repository:repo,category:"tests"}),caseVariant);
      assert.equal(existsSync(caseVariant),false);
    }
    symlinkSync(outside,join(repo,"artifacts/tests/escaped"),process.platform==="win32"?"junction":"dir");
    assert.throws(()=>resolveEngineeringOutput("artifacts/tests/escaped/new/result.json",{repository:repo}),/symbolic link|junction|escapes/);
    assert.equal(existsSync(join(outside,"new")),false);
  }finally{rmSync(fixture,{recursive:true,force:true})}
});

test("patch export confines explicit destinations and preserves binary diff bytes", {skip:process.platform!=="win32",timeout:45000}, () => {
  const root=mkdtempSync(join(artifactDirectory("tests"),"patch-export-")),source=join(root,"source"),destination=join(root,"artifacts/evidence/export"),config=join(root,"config.json");
  const sibling=resolve("../maskpilot-patch-output-refusal-control"),script=resolve("scripts/chromium/export-patches.ps1");
  assert.equal(existsSync(sibling),false);
  mkdirSync(source);
  const git=args=>execFileSync("git",args,{cwd:source,encoding:"utf8",windowsHide:true});
  try {
    git(["init","--quiet"]);writeFileSync(join(source,"sample.bin"),Buffer.from([0,1,2]));git(["add","sample.bin"]);writeFileSync(join(source,"sample.bin"),Buffer.from([0,3,4]));
    writeFileSync(config,JSON.stringify({sourceDir:source,patchDir:source}));
    const run=output=>spawnSync("powershell.exe",["-NoProfile","-NonInteractive","-File",script,"-ConfigPath",relative(process.cwd(),config),"-OutputDir",output],{encoding:"utf8",windowsHide:true,timeout:20000});
    const rejected=run(sibling);assert.notEqual(rejected.status,0);assert.match(rejected.stderr,/Engineering output/);assert.equal(existsSync(sibling),false);
    const accepted=run(destination);assert.equal(accepted.status,0,accepted.stdout+accepted.stderr);
    const files=readdirSync(destination);assert.equal(files.length,1);
    assert.equal(readFileSync(join(destination,files[0]),"utf8"),git(["diff","--binary"]));
    assert.deepEqual(readdirSync(source).sort(),[".git","sample.bin"]);
  }finally{rmSync(root,{recursive:true,force:true})}
});

test("engineering child temporary paths are confined without changing the supplied environment", () => {
  assert.throws(()=>artifactPath("tests","nested/../escape.json"),/traversal/);
  assert.throws(()=>artifactDirectory("tests","nested/../escape"),/traversal/);
  const supplied={PATH:process.env.PATH,MARKER:"preserved",TEMP:"untrusted"},before={...supplied},environment=engineeringEnvironment(supplied);
  assert.deepEqual(supplied,before);
  const actual=JSON.parse(execFileSync(process.execPath,["--input-type=module","-e","import {tmpdir} from 'node:os'; console.log(JSON.stringify({temporary:tmpdir(),marker:process.env.MARKER}));"],{env:environment,encoding:"utf8",windowsHide:true}));
  assert.equal(actual.temporary,artifactDirectory("scratch"));assert.equal(actual.marker,"preserved");
});

test("an embedded engineering child writes its actual report inside the managed root from another cwd", () => {
  const root=mkdtempSync(join(artifactDirectory("tests"),"embedded-writer-")),name=root.slice(root.lastIndexOf(process.platform==="win32"?"\\":"/")+1);
  const helper=new URL("../scripts/artifacts/paths.mjs",import.meta.url).href;
  try{
    const script=`import {writeFileSync} from 'node:fs';import {tmpdir} from 'node:os';import {artifactPath} from ${JSON.stringify(helper)};const file=artifactPath('tests',${JSON.stringify(name)},'report.json');writeFileSync(file,JSON.stringify({marker:'actual-child',temporary:tmpdir()}),{flag:'wx'});`;
    const result=spawnSync(process.execPath,["--input-type=module","-e",script],{cwd:artifactDirectory("scratch"),env:engineeringEnvironment(),encoding:"utf8",windowsHide:true,timeout:10000});
    assert.equal(result.status,0,result.stderr);
    assert.deepEqual(JSON.parse(readFileSync(join(root,"report.json"),"utf8")),{marker:"actual-child",temporary:artifactDirectory("scratch")});
  }finally{rmSync(root,{recursive:true,force:true})}
});

test("engineering output CLI rejects a sibling output from another working directory", () => {
  const sibling=resolve("../maskpilot-output-refusal-control");
  assert.equal(existsSync(sibling),false);
  const result=spawnSync(process.execPath,[resolve("scripts/artifacts/paths.mjs"),"validate",sibling],{cwd:artifactDirectory("scratch"),encoding:"utf8",windowsHide:true});
  assert.equal(result.status,1);assert.match(result.stderr,/Engineering output/);assert.equal(existsSync(sibling),false);
});

test("standalone package dependency, manifest, protection and icon writers refuse external outputs", {skip:process.platform!=="win32",timeout:45000}, () => {
  const outside=resolve("../maskpilot-helper-output-refusal-control");
  assert.equal(existsSync(outside),false);
  const entries=[
    [process.execPath,["scripts/chromium/copy-runtime-dependencies.mjs","missing-source","missing-build",outside,"win"]],
    [process.execPath,["--import","./scripts/artifacts/temporary-environment.mjs","--import","tsx","scripts/chromium/verify-package-runtime.ts",outside,"missing.exe"]],
    [process.execPath,["--import","./scripts/artifacts/temporary-environment.mjs","--import","tsx","scripts/persistence/secure-windows-directory.ts","installation",outside]],
    ["powershell.exe",["-NoProfile","-NonInteractive","-File","scripts/desktop/set-windows-icon.ps1","-Executable",join(outside,"app.exe"),"-Icon","apps/desktop/assets/maskpilot.ico"]]
  ];
  for(const [command,args] of entries){
    const result=spawnSync(command,args,{encoding:"utf8",windowsHide:true,timeout:10000});
    assert.notEqual(result.status,0,args.join(" "));
    assert.match(result.stderr,/Engineering output/);
    assert.equal(existsSync(outside),false);
  }
});

test("PowerShell output guard resolves spaces under restricted executable extensions", {skip:process.platform!=="win32"}, () => {
  const fixture=mkdtempSync(join(artifactDirectory("tests"),"node-path-order-")),first=join(fixture,"first node"),second=join(fixture,"second node");
  symlinkSync(dirname(process.execPath),first,"junction");symlinkSync(dirname(process.execPath),second,"junction");
  const output=join(artifactDirectory("tests"),"guard consumer","build output"),script=resolve("scripts/artifacts/engineering-output.ps1");
  const code="$ErrorActionPreference='Stop'; if(@(Get-Command node.exe -CommandType Application).Count -lt 2){throw 'Multiple Node control missing'}; $before=$env:PATH; . $env:MP_GUARD_SCRIPT; if($script:MaskPilotEngineeringNode -isnot [string] -or $script:MaskPilotEngineeringNode -ine $env:MP_FIRST_NODE){throw 'First Node was not selected'}; $value=Get-EngineeringOutputPath $env:MP_GUARD_OUTPUT; if($env:PATHEXT -cne '.CPL' -or $env:PATH -cne $before){throw 'Caller environment changed'}; [Console]::Out.Write($value)";
  try {
  const result=spawnSync("powershell.exe",["-NoProfile","-NonInteractive","-EncodedCommand",Buffer.from(code,"utf16le").toString("base64")],{env:{...process.env,PATH:first+';'+second+';'+process.env.PATH,PATHEXT:".CPL",MP_FIRST_NODE:join(first,"node.exe"),MP_GUARD_SCRIPT:script,MP_GUARD_OUTPUT:output},windowsHide:true,encoding:"utf8",timeout:10000});
  assert.equal(result.status,0,result.stderr);assert.equal(result.stdout,output);
  }finally{rmSync(fixture,{recursive:true,force:true})}
});


test("npm bootstrap preserves command output and failure without global or scattered debug files", {timeout:30000}, () => {
  const root=mkdtempSync(join(artifactDirectory("tests"),"npm-bootstrap-")),project=join(root,"project"),alternate=join(root,"alternate"),cache=join(root,"cache"),globalLogs=join(cache,"_logs");
  const npmCli=process.env.npm_execpath || (process.platform==="win32" ? join(dirname(process.execPath),"node_modules/npm/bin/npm-cli.js") : realpathSync(execFileSync("which",["npm"],{encoding:"utf8"}).trim()));
  assert.ok(existsSync(npmCli),"The actual package-manager entry must be available");
  for(const directory of[project,alternate,globalLogs])mkdirSync(directory,{recursive:true});
  const sentinel=join(globalLogs,"2000-01-01T00_00_00_000Z-debug-0.log");writeFileSync(sentinel,"retained external log");
  writeFileSync(join(root,"empty.npmrc"),"");writeFileSync(join(root,"empty-global.npmrc"),"");
  writeFileSync(join(project,"package.json"),JSON.stringify({name:"output-bootstrap-fixture",version:"1.0.0",private:true,scripts:{probe:"node probe.cjs",fail:"node fail.cjs"}}));
  writeFileSync(join(project,"probe.cjs"),"process.stdout.write('bootstrap-stdout');process.stderr.write('bootstrap-stderr');");
  writeFileSync(join(project,"fail.cjs"),"process.stderr.write('bootstrap-failure');process.exit(7);");
  const env=engineeringEnvironment();for(const key of Object.keys(env))if(/^npm_config_/iu.test(key))delete env[key];
  Object.assign(env,{npm_config_cache:cache,npm_config_userconfig:join(root,"empty.npmrc"),npm_config_globalconfig:join(root,"empty-global.npmrc")});
  const run=(cwd,script)=>spawnSync(process.execPath,[npmCli,"--prefix",project,"run",script],{cwd,env,encoding:"utf8",windowsHide:true,timeout:10000});
  try{
    const original=run(project,"probe");assert.equal(original.status,0,original.stderr);const before=readdirSync(globalLogs).sort();assert.ok(before.length>1,"Positive control must reproduce npm debug publication without the project setting");
    writeFileSync(join(project,".npmrc"),readFileSync(resolve(".npmrc")));
    for(const cwd of[project,alternate]){
      const accepted=run(cwd,"probe");assert.equal(accepted.status,0,accepted.stderr);assert.match(accepted.stdout,/bootstrap-stdout/);assert.match(accepted.stderr,/bootstrap-stderr/);
      const rejected=run(cwd,"fail");assert.equal(rejected.status,7,rejected.stderr);assert.match(rejected.stderr,/bootstrap-failure/);
      assert.deepEqual(readdirSync(globalLogs).sort(),before);assert.equal(readFileSync(sentinel,"utf8"),"retained external log");
      assert.equal(existsSync(join(cwd,"artifacts")),false,"Disabled bootstrap logging must not allocate a cwd-relative output");
    }
  }finally{rmSync(root,{recursive:true,force:true,maxRetries:5,retryDelay:100})}
});

test("patch export restores caller location when temporary setup rejects", {skip:process.platform!=="win32",timeout:15000}, () => {
  const root=mkdtempSync(join(artifactDirectory("tests"),"export-setup-refusal-")),scripts=join(root,"scripts"),source=join(root,"source"),target=join(root,"output");
  mkdirSync(join(scripts,"chromium"),{recursive:true});mkdirSync(join(scripts,"artifacts"));mkdirSync(source);
  const entry=join(scripts,"chromium/export-patches.ps1");
  writeFileSync(entry,readFileSync("scripts/chromium/export-patches.ps1"));
  // Explicit fault injection qualifies wrapper cleanup, not the replaced provider.
  writeFileSync(join(scripts,"artifacts/engineering-output.ps1"),"function Get-EngineeringOutputPath($Value) { return $env:MP_EXPORT_FIXTURE_TARGET }; function Set-EngineeringTemporaryEnvironment { throw 'controlled-temporary-setup-refusal' }; function Restore-EngineeringTemporaryEnvironment($Previous) { }");
  writeFileSync(join(root,"config.json"),JSON.stringify({sourceDir:source}));
  const code="$ErrorActionPreference='Stop'; $before=(Get-Location).Path; $rejected=$false; try { & $env:MP_EXPORT_FIXTURE_ENTRY -ConfigPath config.json -OutputDir $env:MP_EXPORT_FIXTURE_TARGET } catch { if($_.Exception.Message -notlike '*controlled-temporary-setup-refusal*'){throw}; $rejected=$true }; if(!$rejected){throw 'Setup failure was lost'}; if((Get-Location).Path -cne $before){throw 'Caller location changed after setup refusal'}; [Console]::Out.Write('caller-location-restored')";
  try{
    const result=spawnSync("powershell.exe",["-NoProfile","-NonInteractive","-EncodedCommand",Buffer.from(code,"utf16le").toString("base64")],{cwd:root,env:{...process.env,MP_EXPORT_FIXTURE_ENTRY:entry,MP_EXPORT_FIXTURE_TARGET:target},encoding:"utf8",windowsHide:true,timeout:10000});
    assert.equal(result.status,0,result.stderr);assert.match(result.stdout,/caller-location-restored/);assert.deepEqual(readdirSync(target),[]);
  }finally{rmSync(root,{recursive:true,force:true,maxRetries:5,retryDelay:100})}
});
