
import { SceneConfig } from "@ArkAnalyzer/src/Config";
import { Scene } from "@ArkAnalyzer/src/Scene";
import { DummyMainCreater } from "@ArkAnalyzer/src/core/common/DummyMainCreater";
// import { DummyMainCreater } from "../src/DummyMainCreater";
import { TaintAnalysisChecker} from "src/TaintAnalysis";
import * as fs from 'fs';
import { TaintAnalysisSolver } from "src/TaintAnalysisSolver";
import { ArkMethod } from "@ArkAnalyzer/src/core/model/ArkMethod";
import { Source } from "src/Source";
import { PointerAnalysisConfig } from "@ArkAnalyzer/src/callgraph/pointerAnalysis/PointerAnalysisConfig";
import { PointerAnalysis } from "@ArkAnalyzer/src/callgraph/pointerAnalysis/PointerAnalysis";
import path from "path/win32";
import { MethodSignature } from "@ArkAnalyzer/src/core/model/ArkSignature";
import { callSource, classInheritsAbility, Json2ArkMethod } from "src/Util";
import { CallGraph } from "@ArkAnalyzer/src/callgraph/model/CallGraph";
import { CallGraphBuilder } from "@ArkAnalyzer/src/callgraph/model/builder/CallGraphBuilder";

// 根据指针图pag两种选择：1、指针完全一样视为等价，同时被污染；2、指针有交集就视为等价
// tests/resources/typeInference/multi_module/main_module
// out/ets2ts/applications_photos/common/src/main/ets/default/model/browser/photo
// const config_path = "tests/resources/typeInference/ProjectTypeInferenceTestConfig.json";
let outputFile = 'APIoutputNoWant.txt'
const config_path = "tests/resources/BatchTest.json";

// testCreate()
// testAPI(JSON.parse(fs.readFileSync(config_path, "utf8")).targetProjectDirectory)
testTiant()
// testSource(JSON.parse(fs.readFileSync(config_path, "utf8")).targetProjectDirectory)

function testTiant() {
    outputFile = 'out/TiantOutput.txt'
    // const config_path = "tests/resources/typeInference/ohapps.json";
    const startMemUsage = process.memoryUsage();
    const startTime = new Date().getTime();
    let config: SceneConfig = new SceneConfig();
    config.buildFromJson(config_path);
    // config.buildFromProjectDir("tests/resources")
    const scene = new Scene();
    scene.buildBasicInfo(config);
    scene.buildScene4HarmonyProject();
    // scene.buildSceneFromProjectDir(config);
    scene.inferTypes()

    const cls = scene.getClasses().find((c) => c.getName() == 'EntryAbility');
    if (!cls) return 0;
    let entry = cls.getMethodWithName('onCreate');
    if (!entry) return 0;

    const creater = new DummyMainCreater(scene);
    creater.setEntryMethods([entry]);
    creater.createDummyMain();
    entry = creater.getDummyMain();

    

    let ptaConfig = PointerAnalysisConfig.create(1, "./out");
    let pta = PointerAnalysis.pointerAnalysisForWholeProject(scene, ptaConfig);
    
    const problem = new TaintAnalysisChecker([...entry.getCfg()!.getBlocks()][0].getStmts()[entry.getParameters().length], entry, pta);
problem.addSinksFromJson("tests/resources/sinks.json");
problem.addSourcesFromJson("tests/resources/sources.json");
    problem.addSantizationsFromJson("tests/resources/santizationPath.json")
    // for (const s of problem.getSources()) {
    //     content += s.method.getSignature().toString().replace('@etsSdk/api/', '') + '\n'
    // }
    // fs.writeFileSync('t.txt', content)
    const solver = new TaintAnalysisSolver(problem, scene);
    solver.solve();
    const endTime = new Date().getTime();
    const endMemUsage = process.memoryUsage();
    const usedTime = (endTime - startTime) / 1000;
    const rssUsed = Number(endMemUsage.rss - startMemUsage.rss)  / Number(1024 * 1024);
    const heapUsed = Number(endMemUsage.heapTotal - startMemUsage.heapTotal)  / Number(1024 * 1024);

    const sourceNum = testSource(scene, problem.getSources());
    
    const o = problem.getOutcome()
    let codeLines = 0;
    for (const file of scene.getFiles()) {
        codeLines += file.getCode().split(/\r\n|\r|\n/).length
    }
    let content = `${JSON.parse(fs.readFileSync(config_path, "utf8")).targetProjectDirectory}, lines: ${codeLines}, time: ${usedTime}, edgeNum: ${solver.getPathEdgeSet().size}, sourceNum: ${sourceNum}, rss: ${rssUsed}, heap: ${heapUsed}\n`;
    let con1 = '';
    if (o.length > 0) {
        for (const t of o) {
            for (const stmt of t.getPath()) {
                let text = stmt.getOriginalText();
                if (text?.includes('\n')) {
                    text = text.split('\n')[0];
                }
                content += text + ',  ';
                con1 += stmt.toString() + ', ';
            }
            content += '\n';
            con1 += '\n';
        }
        content += con1;
        content += '\n';
    }
    fs.appendFileSync("out/TaintOutputHF2.txt", content, 'utf8');
    

}

function getScene() : Scene {
    let config: SceneConfig = new SceneConfig();
    config.buildFromJson(config_path);
    // config.buildFromProjectDir("tests/resources")
    const scene = new Scene();
    scene.buildBasicInfo(config);
    scene.buildScene4HarmonyProject();
    // scene.buildSceneFromProjectDir(config);
    scene.inferTypes();
    return scene;
}

function testSource(scene : Scene, sources: Map<string, Source>) : number {
    let num = 0;
    for (const cls of scene.getClasses()) {
      if (classInheritsAbility(cls)) {
        num++;
      }
    }
    for (const method of scene.getMethods()) {
      if (!method.getCfg()) {
        continue;
      }
      for (const stmt of method.getCfg()!.getStmts()) {
        const invokeExpr = stmt.getInvokeExpr();
        if (invokeExpr && callSource(invokeExpr, sources, scene)) {
          num++;
        }
      }
    }
    return num;
}

debugger

