
import { PointerAnalysis } from "@ArkAnalyzer/src/callgraph/pointerAnalysis/PointerAnalysis";
import { PointerAnalysisConfig } from "@ArkAnalyzer/src/callgraph/pointerAnalysis/PointerAnalysisConfig";
import { SceneConfig, Sdk } from "@ArkAnalyzer/src/Config";
import { DummyMainCreater } from "@ArkAnalyzer/src/core/common/DummyMainCreater";
import { Scene } from "@ArkAnalyzer/src/Scene";
import fs from 'fs';
import * as path from 'path';
import { LightTaintAnalysis } from "src/LightTaintAnalysis";
import { TaintAnalysisChecker } from "src/TaintAnalysis";
import { TaintAnalysisSolver } from "src/TaintAnalysisSolver";

//  ts-node -r tsconfig-paths/register  .\tests\BenchTest.ts
const config_path = "tests/resources/ArkDroidbench.json";


let allPaths: string[] = []

// 使用示例：列举当前目录下的所有文件
listFilesInDirectorySync('../HapBench');
const outputFile = 'out/BenchOutput.txt'
fs.writeFileSync(outputFile, '');
// fs.writeFileSync(outputFile, '');
let begin = true
const sdks :Sdk[] = [
    {
      "name": "ohosSdk",
      "path": "../sdk/default/openharmony/ets",
      "moduleName": ""
    },
    {
      "name": "hmsSdk",
      "path": "../sdk/default/hms/ets",
      "moduleName": ""
    }
  ]
for (const name of allPaths) {
        try {
            // changeJson(name);
            // testAPI(name);
            testPerformance(name);
        } catch (err) {
            console.error(name);
            console.error(err)
        }
}

debugger

function listFilesInDirectorySync(dirPath: string): void {
    const files = fs.readdirSync(dirPath);
    files.forEach(file => {
        try {
            if (file == '.git') {
                return;
            }
            const fullPath = path.join(dirPath, file);
            const finalFiles = fs.readdirSync(fullPath);
            finalFiles.forEach(ff => {
                allPaths.push(path.join(fullPath, ff));
            });
        } catch(err) {}
        
    });
}


function testPerformance(name: string) {
    const startTime = new Date().getTime();
    const num = tiantTest(name)
    const endTime = new Date().getTime();
    const usedTime = (endTime - startTime) / 1000;
    const content = `${name} , ${num}\n`;
    fs.appendFileSync(outputFile, content, 'utf8');
}


function tiantTest(name: string): number {

    let config: SceneConfig = new SceneConfig();
    config.buildConfig(name, name, sdks);
    config.buildFromProjectDir(name);
    let scene = new Scene();
    scene.buildSceneFromProjectDir(config);
    scene.inferTypes();
    const creater = new DummyMainCreater(scene);
    creater.createDummyMain();
    const dummyMain = creater.getDummyMain();

    let ptaConfig = PointerAnalysisConfig.create(1, "./out");
    let pta = PointerAnalysis.pointerAnalysisForWholeProject(scene, ptaConfig);

    const problem = new TaintAnalysisChecker([...dummyMain.getCfg()!.getBlocks()][0].getStmts()[dummyMain.getParameters().length], dummyMain, pta);
problem.addSinksFromJson("tests/resources/sinks.json");
problem.addSourcesFromJson("tests/resources/sources.json");
    const solver = new TaintAnalysisSolver(problem, scene, pta);
    solver.solve();
    const o = problem.getOutcome();
    if (o.length < 1) {
        console.log('cannot find leak in ' + name);
    }
    return o.length;
    return 0
}
