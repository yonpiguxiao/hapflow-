import { ArkInvokeStmt, Stmt } from "@ArkAnalyzer/src/core/base/Stmt";
import { DataflowProblem, FlowFunction } from "@ArkAnalyzer/src/core/dataflow/DataflowProblem";
import { PathEdge, PathEdgePoint } from "@ArkAnalyzer/src/core/dataflow/Edge";
import { Scene } from "@ArkAnalyzer/src/Scene";
import { DataflowSolver } from "./DataflowSolver";
import { TaintAnalysisChecker } from "./TaintAnalysis";
import { TaintFact } from "./TaintFact";
import { Local } from "@ArkAnalyzer/src/core/base/Local";
import { ArkArrayRef, ArkInstanceFieldRef } from "@ArkAnalyzer/src/core/base/Ref";
import { FunctionType } from "@ArkAnalyzer/src/core/base/Type";
import { PointerAnalysis } from "@ArkAnalyzer/src/callgraph/pointerAnalysis/PointerAnalysis";
import { LightTaintAnalysisChecker } from "./LightTaintAnalysis";

export class TaintAnalysisSolver extends DataflowSolver<TaintFact> {
    protected problem: TaintAnalysisChecker;
    constructor(problem: TaintAnalysisChecker | LightTaintAnalysisChecker, scene: Scene, pta?: PointerAnalysis, entryFact?: TaintFact) {
        super(problem, scene, pta, entryFact);
    }
}

export class LightTaintAnalysisSolver extends TaintAnalysisSolver {
    constructor(problem: TaintAnalysisChecker | LightTaintAnalysisChecker, scene: Scene, pta?: PointerAnalysis, entryFact?: TaintFact) {
        super(problem, scene, pta, entryFact);
    }


    protected getCallEdgePoints(edge: PathEdge<TaintFact>): Set<PathEdgePoint<TaintFact>> {
        let startEdgePoint = edge.edgeStart;
        let exitEdgePoint = edge.edgeEnd;
        let callEdgePoints = this.inComing.get(startEdgePoint);
        if (callEdgePoints == undefined) {
            const mtd = exitEdgePoint.node.getCfg().getDeclaringMethod();
            callEdgePoints = new Set();
            for (const stmt of this.CG.getCallGraph().getInvokeStmtByMethod(mtd.getSignature())) {
                let edgePoint = new PathEdgePoint<TaintFact>(stmt, this.zeroFact);
                callEdgePoints.add(edgePoint);
            }
        }
        return callEdgePoints;
    }

    protected propagateIfExitCalled(callEdgePoint: PathEdgePoint<TaintFact>, returnSitePoint: PathEdgePoint<TaintFact>): void {
        let propagated = false;
        let startOfCaller: Stmt = this.getStartStmt(callEdgePoint.node);
        for (let pathEdge of this.pathEdgeSet) {
            if (pathEdge.edgeStart.node == startOfCaller && pathEdge.edgeEnd == callEdgePoint) {
                this.propagate(new PathEdge<TaintFact>(pathEdge.edgeStart, returnSitePoint));
                propagated = true;
            }
        }
        if (!propagated) {
            this.propagate(new PathEdge<TaintFact>(callEdgePoint, returnSitePoint));
        }
    }
}