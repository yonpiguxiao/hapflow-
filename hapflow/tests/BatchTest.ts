
import { SceneConfig } from "@ArkAnalyzer/src/Config";
import { Scene } from "@ArkAnalyzer/src/Scene";
import { DummyMainCreater } from "@ArkAnalyzer/src/core/common/DummyMainCreater";
import { ArkMethod } from "@ArkAnalyzer/src/core/model/ArkMethod";
// import { DummyMainCreater } from "../src/DummyMainCreater";
import { TaintAnalysisChecker} from "src/TaintAnalysis";
import fs from 'fs';
import { Source } from "src/Source";
import * as path from 'path';
import { execSync } from 'child_process';
import { TaintAnalysisSolver } from "src/TaintAnalysisSolver";
import { PointerAnalysis } from "@ArkAnalyzer/src/callgraph/pointerAnalysis/PointerAnalysis";
import { PointerAnalysisConfig } from "@ArkAnalyzer/src/callgraph/pointerAnalysis/PointerAnalysisConfig";
/**
 * applications_call
applications_camera
applications_contacts 
applications_notes
applications_filepicker
applications_settings *
 */
// ts-node -r tsconfig-paths/register  ./tests/BatchTest.ts    

const config_path = "tests/resources/BatchTest.json";
const allPaths: string[] = []
function batchTest() {
    // 使用示例：列举当前目录下的所有文件
    listFilesInDirectorySync('/home/haonan/hdd/Data/OHApps250220');
    const skipNames = ['/home/haonan/hdd/Data/OHApps250220/openharmony/components', '/home/haonan/hdd/Data/OHApps250220/openharmony/ActsCrossplatformAbilityTest', '/home/haonan/hdd/Data/OHApps250220/openharmony/resource_interception_cloudservice_webController_four', '/home/haonan/hdd/Data/OHApps250220/openharmony/BluetoothSocketTest', '/home/haonan/hdd/Data/OHApps250220/openharmony-sig/sockettest']
    let stop = '/home/haonan/hdd/Data/OHApps250220/openharmony/ActsCrossplatformAbilityTest';
    let begin = true
    for (const name of allPaths) {
        // if (skipNames.includes(name)) continue
        console.log(name)
        if (name == skipNames[skipNames.length - 1]) {
            begin = true
        }
        if (skipNames.includes(name)) continue;
        if (begin) {
            try {
                changeJson(name);
                // testAPI(name);
                execSync('ts-node -r tsconfig-paths/register  ./tests/TaintAnalysisTest.ts')
                // testTaintAnalysis(name);
            } catch (err) {
                console.error(name);
                console.error(err)
            }
        }
    }
}
batchTest()
debugger

function listFilesInDirectorySync(dirPath: string): void {
    const files = fs.readdirSync(dirPath);
    files.forEach(file => {
        const fullPath = path.join(dirPath, file);
        const finalFiles = fs.readdirSync(fullPath);
        finalFiles.forEach(ff => {
            allPaths.push(path.join(fullPath, ff));
        });
    });
}
function changeJson(name: string) {
    let data = JSON.parse(fs.readFileSync(config_path, "utf8"));
      data!.targetProjectDirectory = name;
      
      const updatedContent = JSON.stringify(data, null, 2);
  
      // 写入文件
      fs.writeFileSync(config_path, updatedContent, 'utf8');
}
