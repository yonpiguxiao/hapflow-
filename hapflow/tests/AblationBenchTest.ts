import { PointerAnalysis } from "@ArkAnalyzer/src/callgraph/pointerAnalysis/PointerAnalysis";
import { PointerAnalysisConfig } from "@ArkAnalyzer/src/callgraph/pointerAnalysis/PointerAnalysisConfig";
import { SceneConfig, Sdk } from "@ArkAnalyzer/src/Config";
import { DummyMainCreater } from "@ArkAnalyzer/src/core/common/DummyMainCreater";
import { Scene } from "@ArkAnalyzer/src/Scene";
import fs from "fs";
import path from "path";
import { TaintAnalysisChecker } from "src/TaintAnalysis";
import { TaintAnalysisSolver } from "src/TaintAnalysisSolver";

declare const process: {
  argv: string[];
  env: { [key: string]: string | undefined };
  exitCode?: number;
};

type Variant = "HapFlow" | "hf1" | "hf2" | "hf3";

const variants: Variant[] = ["HapFlow", "hf1", "hf2", "hf3"];
const selected = process.argv[2] ? [process.argv[2] as Variant] : variants;
const sampleRoot = "../HapBench";
const outputDir = "out";

const sdks: Sdk[] = [
  { name: "ohosSdk", path: "../sdk/default/openharmony/ets", moduleName: "" },
  { name: "hmsSdk", path: "../sdk/default/hms/ets", moduleName: "" },
];

const negativeCases = new Set<string>([
  "Aliasing/Inter",
  "Anonymous Constructs/AnonymousClass2",
  "Anonymous Constructs/AnonymousMethod4",
  "Anonymous Constructs/AnonymousMethod5",
  "Array-Like Structures/ArrayIndexNoLeak",
  "Field And Object Sensitivity/FieldSensitivity1",
  "Field And Object Sensitivity/FieldSensitivity2",
  "Field And Object Sensitivity/FieldSensitivity4",
  "Field And Object Sensitivity/ObjectSensitivity1",
  "General Language Features/Exceptions4",
  "General Language Features/Param2",
  "General Language Features/UnreachableMethod",
  "Lifecycle Modeling/UnreachableFlow",
  "OpenHarmony Specific APIs/NoLeak",
]);

const projects = findBenchProjects(sampleRoot);
fs.mkdirSync(outputDir, { recursive: true });

for (const variant of selected) {
  if (!variants.includes(variant)) {
    console.error(`Unknown variant: ${variant}`);
    process.exitCode = 1;
    continue;
  }
  runVariant(variant);
}

function runVariant(variant: Variant): void {
  process.env.HAPFLOW_ABLATION = variant === "hf2" || variant === "hf3" ? variant : "";
  const outputFile = `${outputDir}/Experiment3_${variant}.csv`;
  const logFile = `${outputDir}/Experiment3_${variant}.log`;
  fs.writeFileSync(outputFile, "project,category,case,expectedLeak,flows,predictedLeak,status,timeSeconds,error\n", "utf8");
  fs.writeFileSync(logFile, "", "utf8");

  const counts = { tp: 0, tn: 0, fp: 0, fn: 0, errors: 0 };
  console.log(`Running ${variant} on ${projects.length} HapBench cases`);

  for (const project of projects) {
    const started = Date.now();
    const rel = normalizeCaseName(path.relative(sampleRoot, project));
    const [category, caseName] = rel.split("/");
    const expectedLeak = !negativeCases.has(rel);
    try {
      const flows = analyze(project, variant);
      const predictedLeak = flows > 0;
      updateCounts(counts, expectedLeak, predictedLeak);
      const seconds = ((Date.now() - started) / 1000).toFixed(2);
      fs.appendFileSync(outputFile, `${project},${category},${caseName},${expectedLeak},${flows},${predictedLeak},ok,${seconds},\n`, "utf8");
      console.log(`${variant}: ${rel} , ${flows} , ok , ${seconds}s`);
    } catch (err) {
      counts.errors++;
      const seconds = ((Date.now() - started) / 1000).toFixed(2);
      const message = sanitize(err);
      fs.appendFileSync(outputFile, `${project},${category},${caseName},${expectedLeak},0,false,error,${seconds},${message}\n`, "utf8");
      fs.appendFileSync(logFile, `\n===== ${variant}: ${project} =====\n${err instanceof Error ? err.stack : String(err)}\n`, "utf8");
      console.error(`${variant}: ${rel} , error , ${seconds}s , ${message}`);
    }
  }

  const precision = percent(counts.tp, counts.tp + counts.fp);
  const recall = percent(counts.tp, counts.tp + counts.fn);
  const summary = { variant, total: projects.length, ...counts, precision, recall };
  fs.writeFileSync(`${outputDir}/Experiment3_${variant}_summary.json`, JSON.stringify(summary, null, 2), "utf8");
  console.log(`${variant} summary: ${JSON.stringify(summary)}`);
}

function analyze(projectPath: string, variant: Variant): number {
  const config = new SceneConfig();
  config.buildConfig(projectPath, projectPath, sdks);
  config.buildFromProjectDir(projectPath);

  const scene = new Scene();
  scene.buildSceneFromProjectDir(config);
  scene.inferTypes();

  const creater = new DummyMainCreater(scene);
  if (variant === "hf1") {
    const entry = scene.getClasses().find((c) => c.getName() === "EntryAbility")?.getMethodWithName("onCreate");
    if (entry) {
      creater.setEntryMethods([entry]);
    }
  }
  creater.createDummyMain();
  const dummyMain = creater.getDummyMain();

  const pta = PointerAnalysis.pointerAnalysisForWholeProject(scene, PointerAnalysisConfig.create(1, "./out"));
  const entryStmt = [...dummyMain.getCfg()!.getBlocks()][0].getStmts()[dummyMain.getParameters().length];
  const problem = new TaintAnalysisChecker(entryStmt, dummyMain, pta);
  problem.addSinksFromJson("tests/resources/sinks.json");
  problem.addSourcesFromJson("tests/resources/sources.json");

  const solver = new TaintAnalysisSolver(problem, scene, pta);
  solver.solve();
  return problem.getOutcome().length;
}

function findBenchProjects(root: string): string[] {
  const result: string[] = [];
  for (const category of fs.readdirSync(root)) {
    const categoryPath = path.join(root, category);
    if (!fs.statSync(categoryPath).isDirectory() || category === ".git") {
      continue;
    }
    for (const caseName of fs.readdirSync(categoryPath)) {
      const projectPath = path.join(categoryPath, caseName);
      if (fs.statSync(projectPath).isDirectory()) {
        result.push(projectPath);
      }
    }
  }
  return result.sort((a, b) => normalizeCaseName(path.relative(root, a)).localeCompare(normalizeCaseName(path.relative(root, b))));
}

function normalizeCaseName(name: string): string {
  return name.replace(/\\/g, "/");
}

function updateCounts(counts: { tp: number; tn: number; fp: number; fn: number }, expectedLeak: boolean, predictedLeak: boolean): void {
  if (expectedLeak && predictedLeak) counts.tp++;
  else if (!expectedLeak && !predictedLeak) counts.tn++;
  else if (!expectedLeak && predictedLeak) counts.fp++;
  else counts.fn++;
}

function percent(numerator: number, denominator: number): number {
  return denominator === 0 ? 0 : Number(((numerator / denominator) * 100).toFixed(2));
}

function sanitize(err: unknown): string {
  const message = err instanceof Error ? err.message : String(err);
  return message.replace(/[\r\n,]+/g, " ");
}