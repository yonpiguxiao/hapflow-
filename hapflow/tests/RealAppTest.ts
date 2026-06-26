
import { SceneConfig, Sdk } from "@ArkAnalyzer/src/Config";
import { Scene } from "@ArkAnalyzer/src/Scene";
import { DummyMainCreater } from "@ArkAnalyzer/src/core/common/DummyMainCreater";
// import { DummyMainCreater } from "../src/DummyMainCreater";
import { TaintAnalysisChecker} from "src/TaintAnalysis";
import * as fs from 'fs';
import { TaintAnalysisSolver } from "src/TaintAnalysisSolver";
import Logger, { LOG_MODULE_TYPE, LOG_LEVEL } from '@ArkAnalyzer/src/utils/logger';
import { PointerAnalysisConfig } from "@ArkAnalyzer/src/callgraph/pointerAnalysis/PointerAnalysisConfig";
import { PointerAnalysis } from "@ArkAnalyzer/src/callgraph/pointerAnalysis/PointerAnalysis";
Logger.configure('out/HapFlow.log', LOG_LEVEL.ERROR)
const logger = Logger.getLogger(LOG_MODULE_TYPE.ARKANALYZER, 'HapFlow');


const projectPath = "..\\HapBench\\Lifecycle\\EventOdering";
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
let config: SceneConfig = new SceneConfig();
config.buildConfig(projectPath, projectPath, sdks);
config.buildFromProjectDir(projectPath);
let scene = new Scene();
scene.buildSceneFromProjectDir(config);
scene.inferTypes();

const creater = new DummyMainCreater(scene);
creater.createDummyMain();
const entry = creater.getDummyMain();

let ptaConfig = PointerAnalysisConfig.create(2, "./out");
let pta : PointerAnalysis | undefined = PointerAnalysis.pointerAnalysisForWholeProject(scene, ptaConfig);
// let pta = undefined

const problem = new TaintAnalysisChecker([...entry.getCfg()!.getBlocks()][0].getStmts()[entry.getParameters().length], entry, pta);
problem.addSinksFromJson("tests/resources/sinks.json");
problem.addSourcesFromJson("tests/resources/sources.json");
const solver = new TaintAnalysisSolver(problem, scene, pta);
solver.solve();
const o = problem.getOutcome()
logger.info('====== Taint Analysis Done');
debugger

