import { PointerAnalysis } from "@ArkAnalyzer/src/callgraph/pointerAnalysis/PointerAnalysis";
import { PointerAnalysisConfig } from "@ArkAnalyzer/src/callgraph/pointerAnalysis/PointerAnalysisConfig";
import { SceneConfig, Sdk } from "@ArkAnalyzer/src/Config";
import { DummyMainCreater } from "@ArkAnalyzer/src/core/common/DummyMainCreater";
import { Scene } from "@ArkAnalyzer/src/Scene";
import fs from "fs";
import path from "path";
import { TaintAnalysisChecker } from "src/TaintAnalysis";
import { TaintAnalysisSolver } from "src/TaintAnalysisSolver";

type MemoryUsage = { rss: number; heapTotal: number };

declare const process: { argv: string[]; memoryUsage: () => MemoryUsage };

const usePointerAnalysis = process.argv.includes("--pta");
const sampleRoot = "../datasets/app_samples";
const outputFile = usePointerAnalysis ? "out/Experiment4_AppSamples_performance_pta.csv" : "out/Experiment4_AppSamples_performance.csv";
const logFile = usePointerAnalysis ? "out/Experiment4_AppSamples_performance_pta.log" : "out/Experiment4_AppSamples_performance.log";

const sdks: Sdk[] = [
  { name: "ohosSdk", path: "../sdk/default/openharmony/ets", moduleName: "" },
  { name: "hmsSdk", path: "../sdk/default/hms/ets", moduleName: "" },
];

const projects = findAppSampleProjects(sampleRoot);

fs.mkdirSync("out", { recursive: true });
fs.writeFileSync(
  outputFile,
  "project,category,loc,files,flows,status,timeSeconds,rssStartMB,rssEndMB,rssDeltaMB,heapStartMB,heapEndMB,heapDeltaMB,error\n",
  "utf8",
);
fs.writeFileSync(logFile, "", "utf8");
console.log(`Found ${projects.length} app sample projects under ${sampleRoot}`);

for (const project of projects) {
  const started = Date.now();
  const startMem = process.memoryUsage();
  const size = countSourceLines(project);

  try {
    const flows = analyze(project);
    const endMem = process.memoryUsage();
    const seconds = ((Date.now() - started) / 1000).toFixed(2);
    fs.appendFileSync(outputFile, row(project, size, flows, "ok", seconds, startMem, endMem, ""), "utf8");
    console.log(`${project} , loc=${size.loc} , flows=${flows} , ok , ${seconds}s , rssDelta=${mb(endMem.rss - startMem.rss)}MB`);
  } catch (err) {
    const endMem = process.memoryUsage();
    const seconds = ((Date.now() - started) / 1000).toFixed(2);
    const message = sanitize(err);
    fs.appendFileSync(outputFile, row(project, size, 0, "error", seconds, startMem, endMem, message), "utf8");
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

function countSourceLines(projectPath: string): { loc: number; files: number } {
  let loc = 0;
  let files = 0;
  const sourceExts = new Set([".ets", ".ts", ".js", ".json5", ".json"]);

  const visit = (dir: string) => {
    for (const name of fs.readdirSync(dir)) {
      if (name === ".git" || name === "node_modules" || name === "oh_modules" || name === "build") {
        continue;
      }
      const filePath = path.join(dir, name);
      const stat = fs.statSync(filePath);
      if (stat.isDirectory()) {
        visit(filePath);
        continue;
      }
      if (!sourceExts.has(path.extname(name))) {
        continue;
      }
      files++;
      const code = fs.readFileSync(filePath, "utf8");
      loc += code.split(/\r\n|\r|\n/).length;
    }
  };

  visit(projectPath);
  return { loc, files };
}

function row(
  project: string,
  size: { loc: number; files: number },
  flows: number,
  status: string,
  seconds: string,
  startMem: MemoryUsage,
  endMem: MemoryUsage,
  error: string,
): string {
  const category = normalize(path.relative(sampleRoot, project)).split("/")[0] ?? "";
  return [
    project,
    category,
    size.loc,
    size.files,
    flows,
    status,
    seconds,
    mb(startMem.rss),
    mb(endMem.rss),
    mb(endMem.rss - startMem.rss),
    mb(startMem.heapTotal),
    mb(endMem.heapTotal),
    mb(endMem.heapTotal - startMem.heapTotal),
    error,
  ].join(",") + "\n";
}

function mb(bytes: number): string {
  return (bytes / 1024 / 1024).toFixed(2);
}

function normalize(name: string): string {
  return name.replace(/\\/g, "/");
}

function sanitize(err: unknown): string {
  const message = err instanceof Error ? err.message : String(err);
  return message.replace(/[\r\n,]+/g, " ");
}