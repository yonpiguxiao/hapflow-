import { PointerAnalysis } from "@ArkAnalyzer/src/callgraph/pointerAnalysis/PointerAnalysis";
import { PointerAnalysisConfig } from "@ArkAnalyzer/src/callgraph/pointerAnalysis/PointerAnalysisConfig";
import { SceneConfig, Sdk } from "@ArkAnalyzer/src/Config";
import { DummyMainCreater } from "@ArkAnalyzer/src/core/common/DummyMainCreater";
import { Scene } from "@ArkAnalyzer/src/Scene";
import fs from "fs";
import { TaintAnalysisChecker } from "src/TaintAnalysis";
import { TaintAnalysisSolver } from "src/TaintAnalysisSolver";

declare const process: { argv: string[] };

const usePointerAnalysis = process.argv.includes("--pta");
const sampleRoot = "../datasets/app_samples";
const outputFile = usePointerAnalysis ? "out/Experiment2_AppSamples_pta.csv" : "out/Experiment2_AppSamples_nopta.csv";
const logFile = usePointerAnalysis ? "out/Experiment2_AppSamples_pta.log" : "out/Experiment2_AppSamples_nopta.log";

const sdks: Sdk[] = [
  { name: "ohosSdk", path: "../sdk/default/openharmony/ets", moduleName: "" },
  { name: "hmsSdk", path: "../sdk/default/hms/ets", moduleName: "" },
];

const projects = findAppSampleProjects(sampleRoot);

fs.writeFileSync(outputFile, "project,flows,status,timeSeconds,error\n", "utf8");
fs.writeFileSync(logFile, "", "utf8");
console.log(`Found ${projects.length} app sample projects under ${sampleRoot}`);

for (const project of projects) {
  const start = Date.now();
  try {
    const flows = analyze(project);
    const seconds = ((Date.now() - start) / 1000).toFixed(2);
    fs.appendFileSync(outputFile, `${project},${flows},ok,${seconds},\n`, "utf8");
    console.log(`${project} , ${flows} , ok , ${seconds}s`);
  } catch (err) {
    const seconds = ((Date.now() - start) / 1000).toFixed(2);
    const message = err instanceof Error ? err.message.replace(/[\r\n,]+/g, " ") : String(err);
    fs.appendFileSync(outputFile, `${project},0,error,${seconds},${message}\n`, "utf8");
    fs.appendFileSync(logFile, `\n===== ${project} =====\n${err instanceof Error ? err.stack : String(err)}\n`, "utf8");
    console.error(`${project} , error , ${seconds}s , ${message}`);
  }
}

function findAppSampleProjects(root: string): string[] {
  const result: string[] = [];
  const visit = (dir: string) => {
    if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) {
      return;
    }

    if (fs.existsSync(`${dir}/entry`) && fs.existsSync(`${dir}/build-profile.json5`)) {
      result.push(dir);
      return;
    }

    for (const name of fs.readdirSync(dir)) {
      if (name === ".git" || name === "node_modules" || name === "oh_modules" || name === "build") {
        continue;
      }
      const child = `${dir}/${name}`;
      if (fs.statSync(child).isDirectory()) {
        visit(child);
      }
    }
  };

  visit(root);
  return result.sort();
}

function analyze(projectPath: string): number {
  const config = new SceneConfig();
  config.buildConfig(projectPath, projectPath, sdks);
  config.buildFromProjectDir(projectPath);

  const scene = new Scene();
  scene.buildSceneFromProjectDir(config);
  scene.inferTypes();

  const creater = new DummyMainCreater(scene);
  creater.createDummyMain();
  const dummyMain = creater.getDummyMain();

  const pta = usePointerAnalysis ? PointerAnalysis.pointerAnalysisForWholeProject(scene, PointerAnalysisConfig.create(1, "./out")) : undefined;

  const entryStmt = [...dummyMain.getCfg()!.getBlocks()][0].getStmts()[dummyMain.getParameters().length];
  const problem = new TaintAnalysisChecker(entryStmt, dummyMain, pta);
  problem.addSinksFromJson("tests/resources/sinks.json");
  problem.addSourcesFromJson("tests/resources/sources.json");

  const solver = new TaintAnalysisSolver(problem, scene, pta);
  solver.solve();
  return problem.getOutcome().length;
}