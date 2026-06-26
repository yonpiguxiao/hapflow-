import { PointerAnalysis } from "@ArkAnalyzer/src/callgraph/pointerAnalysis/PointerAnalysis";
import { ArkAssignStmt, Stmt } from "@ArkAnalyzer/src/core/base/Stmt";
import { ArkMethod } from "@ArkAnalyzer/src/core/model/ArkMethod";
import { TaintAnalysisChecker } from "./TaintAnalysis";
import { TaintFact } from "./TaintFact";
import { PathEdgePoint } from "@ArkAnalyzer/src/core/dataflow/Edge";
import { CallGraphBuilder } from "@ArkAnalyzer/src/callgraph/model/builder/CallGraphBuilder";
import { CallGraph } from "@ArkAnalyzer/src/callgraph/model/CallGraph";
import { PointerAnalysisConfig } from "@ArkAnalyzer/src/callgraph/pointerAnalysis/PointerAnalysisConfig";
import { ClosureType, FunctionType, LexicalEnvType, VoidType } from "@ArkAnalyzer/src/core/base/Type";
import { Scene } from "@ArkAnalyzer/src/Scene";
import logger from "@ArkAnalyzer/src/utils/logger";
import { Source } from "./Source";
import { LightTaintAnalysisSolver } from "./TaintAnalysisSolver";
import { Json2ArkMethod, Json2ArkMethod_LLM, classInheritsAbility, getThisAssignStmt } from "./Util";
import * as fs from 'fs';

export class LightTaintAnalysisChecker extends TaintAnalysisChecker {
    constructor(stmt: Stmt, method: ArkMethod, pta?: PointerAnalysis) {
        super(stmt, method, pta);
    }

    protected addTaintFromSourceAssgin(dataFact: TaintFact, stmt: ArkAssignStmt, ret: Set<TaintFact>): void {}

    protected addTaintFromSourceCall(stmt: Stmt, method: ArkMethod, ret: Set<TaintFact>): void {}
}

export class LightTaintAnalysis {
    private scene: Scene;
    private outcome: TaintFact[] = [];
    constructor(scene: Scene) {
        this.scene = scene;
    }

    private getNextStmt(stmt: Stmt): Stmt[] {
        const ret: Stmt[] = []
        for (const block of stmt.getCfg().getBlocks()) {
            const stmts = block.getStmts();
            for (let i = 0; i < stmts.length; i++) {
                if (stmt == stmts[i]) {
                    if (i == stmts.length - 1){
                        for (const successor of block.getSuccessors()) {
                            ret.push(successor.getStmts()[0]);
                        }
                    } else {
                        return [stmts[i + 1]];
                    }
                }
            }
        }
        return ret;
    }
    
    
    private taintStart(stmt: Stmt, scene: Scene, entry: TaintFact) {
    
        let ptaConfig = PointerAnalysisConfig.create(1, "./out");
        let pta : PointerAnalysis | undefined = PointerAnalysis.pointerAnalysisForWholeProject(scene, ptaConfig);
        // let pta = undefined
    
        const problem = new LightTaintAnalysisChecker(stmt, stmt.getCfg().getDeclaringMethod(), pta);
        problem.addSinksFromJson("tests/resources/sink_gpt4.jsonl");
        problem.addSourcesFromJson("tests/resources/source_gpt4.jsonl");
        problem.addSantizationsFromJson("tests/resources/santizationPath.json")
        const solver = new LightTaintAnalysisSolver(problem, scene, pta, entry);
        solver.solve();
        const o = problem.getOutcome()
        this.outcome.push(...o);

        // hapbench测试用
        // const content = `${scene.getRealProjectDir()} , ${o.length}\n`;
        // fs.appendFileSync('out/ArkDroidbenchOutputLight.txt', content, 'utf8');
    }

    public begin() {
        let sources: Map<string, Source> = new Map();
        const data = fs.readFileSync("tests/resources/source_gpt4.jsonl", 'utf-8');
        const objects = JSON.parse(data)
        for (const object of objects) {
            const methodSignatures = Json2ArkMethod_LLM(object.module, object.api_name, this.scene);
            for (const ms of methodSignatures) {
                let sourceType = 'return', sourceIndex = -1, callbackIndex = -1;
                if (ms.getType() instanceof VoidType) {
                    for (let i = 0; i < ms.getParamLength(); i++) {
                        const paramType = ms.getMethodSubSignature().getParameterTypes()[i];
                        if (paramType.getTypeString().includes('Want')) {
                            sourceType = 'ArgIn';
                            sourceIndex = i + 1;
                            break;
                        }
                        if (paramType.getTypeString().includes('AsyncCallback<')) {
                            sourceType = 'callback';
                            sourceIndex = 2;
                            callbackIndex = i + 1;
                            break;
                        }
                    }
                }
                // sources.set(ms.toString(), new Source(ms, sourceType, sourceIndex.toString(), callbackIndex.toString()));
            }
        }
        
        let callGraph = new CallGraph(this.scene)
        let callGraphBuilder = new CallGraphBuilder(callGraph, this.scene)
        callGraphBuilder.buildCHA4WholeProject();
        
        for (const source of sources.values()) {
            const m = source.methodSignature;
            const stmts = callGraph.getInvokeStmtByMethod(m);
            for (const stmt of stmts) {
                let entry: TaintFact | undefined = undefined;
                if (source.sourceType == "return" && stmt instanceof ArkAssignStmt) {
                    entry = new TaintFact(stmt.getLeftOp(), [stmt]);
                    for (const nextStmt of this.getNextStmt(stmt)) {
                        this.taintStart(nextStmt, this.scene, entry);
                    }
                } else if (source.sourceType == "callback" && stmt.getInvokeExpr()) {
                    const arg = stmt.getInvokeExpr()!.getArgs()[source.callbackIndex];
                    const methodSignature = (arg.getType() as ClosureType).getMethodSignature();
                    const callbackMethod = stmt.getCfg()?.getDeclaringMethod().getDeclaringArkClass().getMethod(methodSignature);
                    if (callbackMethod) { 
                        entry = new TaintFact(callbackMethod.getParameterInstances()[source.sourceIndex + (callbackMethod.getParameters()[0].getType() instanceof LexicalEnvType ? 1 : 0)], [stmt]);
                    this.taintStart(stmt, this.scene, entry);
                    }
                }
            }
        
            if (source.sourceType == "ArgIn") {
                for (const cls of this.scene.getClasses().filter((c) => classInheritsAbility(c))) {
                    for (const mtd of cls.getMethods()) {
                        if (mtd.getName() == "onCreate") {
                            const stmts = callGraph.getInvokeStmtByMethod(mtd.getSignature());
                            // console.log(stmts)
                        }
        
                        if (source.methodSignature.getMethodSubSignature().toString() == mtd.getSignature().getMethodSubSignature().toString()) {
                            const param = mtd.getParameterInstances()[source.sourceIndex + (mtd.getParameters()[0].getType() instanceof LexicalEnvType ? 1 : 0)];
                            const stmt = getThisAssignStmt(mtd);
                            this.taintStart(stmt, this.scene, new TaintFact(param, [stmt]));
                        }
                    }
                }
            }
        }
    }

    public getOutcome(): TaintFact[] {
        return this.outcome;
    }
}