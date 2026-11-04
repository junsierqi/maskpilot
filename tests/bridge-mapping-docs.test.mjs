import { execFileSync } from "node:child_process";
import test from "node:test";

test("documented policy carriers agree with actual audio speech PDF and device execution plans", () => {
  execFileSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", String.raw`
    import assert from "node:assert/strict";
    import {readFileSync} from "node:fs";
    import {createFingerprint} from "./src/fingerprint-core/index.ts";
    import {createExecutionPlan} from "./src/browser-bridge/index.ts";
    const document=readFileSync("docs/engineering/chromium-bridge-architecture.md","utf8");
    const selections=[
      ["graphics.audioNoise","graphics","audioNoise",["off","stable"]],
      ["media.speechVoices","media","speechVoices",["real","empty","custom"]],
      ["media.plugins","media","plugins",["real","hidden"]],
      ["media.pdfViewer","media","pdfViewer",["real","hidden"]],
      ["media.mediaDevices","media","mediaDevices",["real","empty","metadata"]]
    ];
    for(const [id,group,key,policies] of selections) {
      const rows=document.split(/\r?\n/).filter(line=>line.startsWith("|")&&line.split("|")[1]?.includes(id));
      assert.equal(rows.length,1,"Require exactly one current mapping row for "+id);
      const clauses=rows[0].split("|").at(-2).split(",").map(value=>value.trim());
      for(const policy of policies) {
        const fingerprint=createFingerprint({id:"mapping",name:"Mapping",schema:{[group]:{[key]:policy}}});
        const plan=createExecutionPlan({profileId:"profile",fingerprint,runtimeSettings:{id:"settings",target:"chromium",headless:true}});
        const kind=plan.requirements.find(requirement=>requirement.id===id).kind;
        const clause=clauses.find(value=>value.endsWith("when "+policy));assert.ok(clause,id+" must describe policy "+policy);
        const description=clause.startsWith("native ")?clause.slice(7):clause;
        assert.equal(description.split(" ")[0],kind,id+"/"+policy+" must document its actual planned carrier");
      }
    }
  `], { encoding: "utf8", windowsHide: true, timeout: 20000 });
});
